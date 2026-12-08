# Infrastructure

AWS CDK (TypeScript) for staging and production, as "Infrastructure" and "Deploys on ECS" in the
architecture doc describe them: everything in containers on managed services, one region, defined
as code and deployed by GitHub Actions. Nothing here is deployed by hand except the one-time setup.

## Stacks

| Stack                  | Holds                                                                                                                                                                                              | Deployed by                           |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `vet-account`          | The ECR repositories `vet/api`, `vet/web` and `vet/db-migrate`, the `vet-github-deploy` role GitHub assumes through OpenID Connect, a cost budget                                                  | You, once per AWS account             |
| `vet-<env>-network`    | VPC with public, app and data subnets, NAT, the security groups, the ECS cluster                                                                                                                   | `scripts/deploy.sh`                   |
| `vet-<env>-data`       | RDS PostgreSQL 18, ElastiCache Redis (noeviction, TLS, auth token), the uploads bucket, secrets, the alerts topic and database alarms                                                              | `scripts/deploy.sh`                   |
| `vet-<env>-db-migrate` | The `db-bootstrap` and `db-migrate` Fargate task definitions for the current image tag                                                                                                             | `scripts/deploy.sh`, before migrating |
| `vet-<env>-app`        | The API, web and worker services with the circuit breaker, one load balancer that sends the API host name (or `/v1/*` without a domain) to the API and everything else to the web app, plus alarms | `scripts/deploy.sh`, after migrating  |

Secrets live in Secrets Manager under `vet/<env>/…` and reach a process only as an environment
variable injected by ECS: the RDS master goes to `db-bootstrap` alone, `db-migrator` to
`db-migrate`, and the API and worker get `db-app`, `redis-url` and `auth-token-secret`. The web
app has no secrets: it calls the API through the load balancer with each visitor's own tokens, and
reads its settings (`API_URL`, `WEB_URL`, `ALLOW_INDEXING`, the sign-in client ids) from the task's
environment, so one image serves both environments. No secret is ever written into a template or
the repository.

The architecture doc puts CloudFront and the WAF in front of the load balancer; they come before
the public launch, not for staging, which goes straight to the load balancer.

## One-time setup (you, with admin credentials)

1. The region is Stockholm, `eu-north-1`. The AWS account is a project on the new AWS
   experience, which can create resources only in its own Region, so every stack goes there
   (`us-east-1` is allowed only for CloudFront, the WAF and their logs). Sign in on your machine
   with `aws login --region eu-north-1 --profile vet` and run the commands below with
   `AWS_PROFILE=vet`. Set `AWS_REGION=eu-north-1` below.
2. Bootstrap CDK and create the account stack, giving the email that receives the budget and the
   alarms:

   ```bash
   pnpm --filter @vet/infra build
   pnpm --filter @vet/infra cdk bootstrap "aws://<account id>/<region>"
   pnpm --filter @vet/infra cdk deploy vet-account -c account=<account id> -c region=<region> -c alertEmail=<email>
   ```

3. In GitHub, under the repository's settings: create the environments `staging` and
   `production` (give production required reviewers), and add the repository variables
   `AWS_ACCOUNT_ID`, `AWS_REGION` and `ALERT_EMAIL`. No AWS keys go into GitHub: the deploy role
   trusts the repository's `main` branch, `v*` tags and those two environments.
4. Merge to `main`. The CI workflow builds the images, then runs `scripts/deploy.sh staging` under
   the `staging` environment. The first deploy takes about 20 minutes (RDS). The job's summary ends
   with the web URL (the GitHub environment links to it) and the API URL; `GET <api url>/v1/health`
   answers `{"status":"ok"}`, and the web URL shows the Arabic home page. Without a domain both are
   the load balancer's own name over plain HTTP, so the web app's cookies are not marked Secure
   until the host names below exist.

Optional, whenever ready:

- Sentry: `aws secretsmanager create-secret --name vet/staging/sentry-dsn --secret-string '<dsn>'`
  and set the repository variable `SENTRY_DSN_SECRET=vet/staging/sentry-dsn`; the next deploy
  injects it. Nothing else changes: the SDK stays off while the variable is unset.
- Host names and HTTPS: delegate a zone to Route 53 (for staging, a `grepti.com` subdomain), then
  set the environment variables `HOSTED_ZONE_ID`, `HOSTED_ZONE_NAME`, `WEB_HOST_NAME` (such as
  `staging.example.com`) and `API_HOST_NAME` (such as `api.staging.example.com`) on the GitHub
  environment; the four go together. The next deploy adds one certificate for both names, the
  HTTPS listener (HTTP redirects) and the two DNS records, and the web app's cookies become Secure.
  Until then staging answers plain HTTP on the load balancer's own name.
- Web origins: with host names set, only the web app's origin may upload to the bucket from a
  browser; `WEB_ORIGINS=https://staging.example.com,https://…` overrides that list. Staging allows
  any origin until then.
- Google and Apple sign-in: create the web client at Google (authorized JavaScript origin = the
  web URL) and the Services ID at Apple (the web host name and its return URL), then set the
  repository variables `GOOGLE_CLIENT_ID` and `APPLE_CLIENT_ID`. The next deploy shows the buttons
  and makes the API accept tokens for those ids (`GOOGLE_CLIENT_IDS`, `APPLE_CLIENT_IDS`). Unset,
  the buttons stay hidden.

## How a deploy runs

`scripts/deploy.sh <env> <tag>` (the CI deploy jobs call it; it needs the AWS CLI, `jq`, pnpm):

1. `cdk deploy vet-<env>-db-migrate` brings the network, data and migration stacks up to date
   with the image tag.
2. If `apps/db-migrate/bootstrap` changed since the SHA stored in the SSM parameter
   `/vet/<env>/deployed-sha` (or on the first deploy), it runs the `db-bootstrap` task, the only
   one with the master secret, and waits for it.
3. It runs the `db-migrate` task, which applies every module's changelog in order, and waits.
   Its log lines are printed; a non-zero exit stops the deploy and the old version keeps running.
4. `cdk deploy vet-<env>-app` updates the API, worker and web services. ECS replaces tasks one at
   a time; if the new ones fail their health check, the circuit breaker rolls back.
5. The SSM parameter is set to the tag.

Production deploys run the same script from a `v*` tag under the `production` environment.

## Everyday

- Logs: CloudWatch log groups `/vet/<env>/api`, `/vet/<env>/web`, `/vet/<env>/worker`,
  `/vet/<env>/db-migrate`, `/vet/<env>/db-bootstrap`; `aws logs tail /vet/staging/api --follow`.
- A shell in a running task: `aws ecs execute-command --cluster vet-staging --task <task id> --container api --interactive --command sh`.
- Stop staging to save money: `aws ecs update-service --cluster vet-staging --service vet-staging-api --desired-count 0` (and the web and worker services), then `aws rds stop-db-instance --db-instance-identifier vet-staging`. RDS restarts a stopped instance after seven days; the next deploy sets the desired counts again.
- Cost at launch size (estimates, not quotes): NAT gateway and load balancer about 50 USD, RDS
  `db.t4g.micro` with 20 GB about 16 USD, Redis `cache.t4g.micro` about 12 USD, three small
  Fargate tasks about 22 USD, logs and backups a few USD: roughly 105 USD a month per environment
  before free-plan or Activate credits.
- Tests: `pnpm --filter @vet/infra test` synthesises the stacks and checks the rules above (no
  public database, noeviction, no master secret outside db-bootstrap, circuit breakers, and so on).
