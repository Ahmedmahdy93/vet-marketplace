#!/usr/bin/env bash
# Deploys one environment, in the order of "Deploys on ECS" in the architecture doc:
#   1. the stacks up to the migration tasks, with the new image tag
#   2. the db-bootstrap task, when apps/db-migrate/bootstrap changed since the last deploy
#   3. the db-migrate task (every module, in order); a failure stops here, the old version keeps running
#   4. the App stack: API, worker and web app on the new tag, rolled back by the circuit breaker if unhealthy
#   5. with host names, the edge stack in us-east-1: CloudFront, the web firewall and the public DNS records
# Needs: AWS credentials (the GitHub deploy role), AWS_ACCOUNT_ID, AWS_REGION; optional ALERT_EMAIL,
# SENTRY_DSN_SECRET, HOSTED_ZONE_ID, HOSTED_ZONE_NAME, API_HOST_NAME, WEB_HOST_NAME, ORIGIN_HOST_NAME,
# WEB_ORIGINS, GOOGLE_CLIENT_ID, APPLE_CLIENT_ID and, in production only, POSTHOG_PROJECT_KEY,
# POSTHOG_PROJECT_ID, POSTHOG_API_KEY_SECRET and POSTHOG_RELAY_HOST_NAME (all four or none), and
# METABASE_HOST_NAME, METABASE_GOOGLE_CLIENT_ID, METABASE_GOOGLE_SECRET_NAME and METABASE_ADMIN_EMAIL
# (all four or none) with the optional METABASE_STAFF_EMAILS and METABASE_STAFF_DOMAIN. Nothing here
# prints a value: the addresses reach the template only as hashes.
set -euo pipefail

ENVIRONMENT="${1:?usage: deploy.sh <staging|production> <image tag>}"
TAG="${2:?usage: deploy.sh <staging|production> <image tag>}"
: "${AWS_ACCOUNT_ID:?AWS_ACCOUNT_ID is required}"
: "${AWS_REGION:?AWS_REGION is required}"

cd "$(dirname "$0")/.."
REPO_ROOT="$(cd ../.. && pwd)"
CONTEXT=(-c "env=$ENVIRONMENT" -c "imageTag=$TAG" -c "account=$AWS_ACCOUNT_ID" -c "region=$AWS_REGION")
for pair in "alertEmail=${ALERT_EMAIL:-}" "sentryDsnSecret=${SENTRY_DSN_SECRET:-}" \
  "hostedZoneId=${HOSTED_ZONE_ID:-}" "hostedZoneName=${HOSTED_ZONE_NAME:-}" \
  "apiHostName=${API_HOST_NAME:-}" "webHostName=${WEB_HOST_NAME:-}" \
  "originHostName=${ORIGIN_HOST_NAME:-}" "webOrigins=${WEB_ORIGINS:-}" \
  "googleClientId=${GOOGLE_CLIENT_ID:-}" "appleClientId=${APPLE_CLIENT_ID:-}" \
  "postHogProjectKey=${POSTHOG_PROJECT_KEY:-}" "postHogProjectId=${POSTHOG_PROJECT_ID:-}" \
  "postHogApiKeySecret=${POSTHOG_API_KEY_SECRET:-}" \
  "postHogRelayHostName=${POSTHOG_RELAY_HOST_NAME:-}" \
  "metabaseHostName=${METABASE_HOST_NAME:-}" "metabaseGoogleClientId=${METABASE_GOOGLE_CLIENT_ID:-}" \
  "metabaseGoogleSecretName=${METABASE_GOOGLE_SECRET_NAME:-}" \
  "metabaseAdminEmail=${METABASE_ADMIN_EMAIL:-}" "metabaseStaffEmails=${METABASE_STAFF_EMAILS:-}" \
  "metabaseStaffDomain=${METABASE_STAFF_DOMAIN:-}"; do
  [ -n "${pair#*=}" ] && CONTEXT+=(-c "$pair")
done
OUTPUTS="$(mktemp)"
MIGRATE_STACK="vet-$ENVIRONMENT-db-migrate"
APP_STACK="vet-$ENVIRONMENT-app"
EDGE_STACK="vet-$ENVIRONMENT-edge"

cdk() { pnpm exec cdk "$@" --require-approval never --outputs-file "$OUTPUTS" "${CONTEXT[@]}"; }
output() { jq -r --arg stack "$1" --arg key "$2" '.[$stack][$key]' "$OUTPUTS"; }

echo "== network, data and migration tasks ($TAG)"
cdk deploy "$MIGRATE_STACK"
CLUSTER="$(output "$MIGRATE_STACK" ClusterArn)"
SUBNETS="$(output "$MIGRATE_STACK" SubnetIds)"
SECURITY_GROUP="$(output "$MIGRATE_STACK" SecurityGroupId)"

# Runs a one-off task and waits for it; fails on a non-zero exit code. Its log lines are shown.
run_task() {
  local name="$1" definition="$2"
  local task
  task="$(aws ecs run-task --cluster "$CLUSTER" --task-definition "$definition" --launch-type FARGATE \
    --network-configuration "awsvpcConfiguration={subnets=[$SUBNETS],securityGroups=[$SECURITY_GROUP],assignPublicIp=DISABLED}" \
    --query 'tasks[0].taskArn' --output text)"
  echo "== $name: $task"
  local attempt
  for attempt in 1 2 3; do
    if aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "$task"; then break; fi
    echo "still running after $((attempt * 10)) minutes"
  done
  local status exit_code
  status="$(aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$task" --query 'tasks[0].lastStatus' --output text)"
  exit_code="$(aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$task" --query 'tasks[0].containers[0].exitCode' --output text)"
  aws logs tail "/vet/$ENVIRONMENT/$name" --since 30m --format short || true
  if [ "$status" != "STOPPED" ] || [ "$exit_code" != "0" ]; then
    echo "$name failed: status $status, exit code $exit_code" >&2
    aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$task" --query 'tasks[0].[stoppedReason,containers[0].reason]' --output text >&2 || true
    exit 1
  fi
}

PARAMETER="/vet/$ENVIRONMENT/deployed-sha"
LAST="$(aws ssm get-parameter --name "$PARAMETER" --query Parameter.Value --output text 2>/dev/null || true)"
if [ -z "$LAST" ] || ! git -C "$REPO_ROOT" diff --quiet "$LAST" "$TAG" -- apps/db-migrate/bootstrap 2>/dev/null; then
  echo "== bootstrap changelog is new or changed since ${LAST:-the first deploy}"
  run_task db-bootstrap "$(output "$MIGRATE_STACK" BootstrapTaskDefinitionArn)"
fi
run_task db-migrate "$(output "$MIGRATE_STACK" MigrateTaskDefinitionArn)"

echo "== services ($TAG)"
cdk deploy "$APP_STACK"
aws ssm put-parameter --name "$PARAMETER" --value "$TAG" --type String --overwrite >/dev/null
if [ -n "${WEB_HOST_NAME:-}" ]; then
  echo "== edge: CloudFront and the web firewall (us-east-1)"
  cdk deploy "$EDGE_STACK"
fi
API_URL="$(output "$APP_STACK" ApiUrl)"
WEB_URL="$(output "$APP_STACK" WebUrl)"
echo "== deployed $TAG to $ENVIRONMENT: web $WEB_URL, API $API_URL"
METABASE_URL="$(output "$APP_STACK" MetabaseUrl)"
if [ "$METABASE_URL" != "null" ]; then
  echo "== Metabase: $METABASE_URL"
  echo "== the Google client's redirect URI for the staff gate: $(output "$APP_STACK" MetabaseGoogleRedirectUri)"
fi
# The GitHub environment links to the web app; the API URL is a second output for the summary.
if [ -n "${GITHUB_OUTPUT:-}" ]; then printf 'url=%s\napi_url=%s\n' "$WEB_URL" "$API_URL" >> "$GITHUB_OUTPUT"; fi
