# Infrastructure

AWS CDK (TypeScript) for staging and production, as "Infrastructure" and "Deploys on ECS" in the
architecture doc describe them: everything in containers on managed services, one region, defined
as code and deployed by GitHub Actions. Nothing here is deployed by hand except the one-time setup.

## Stacks

| Stack                  | Holds                                                                                                                                                                                                                                                                           | Deployed by                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `vet-account`          | The ECR repositories `vet/api`, `vet/web`, `vet/db-migrate` and `vet/metabase`, the `vet-github-deploy` role GitHub assumes through OpenID Connect, a cost budget                                                                                                               | You, once per AWS account             |
| `vet-<env>-network`    | VPC with public, app and data subnets, NAT, the security groups, the ECS cluster                                                                                                                                                                                                | `scripts/deploy.sh`                   |
| `vet-<env>-data`       | RDS PostgreSQL 18 (in production with a read replica for reports), ElastiCache Redis (noeviction, TLS, auth token), the uploads bucket, secrets, the alerts topic and database alarms                                                                                           | `scripts/deploy.sh`                   |
| `vet-<env>-db-migrate` | The `db-bootstrap` and `db-migrate` Fargate task definitions for the current image tag                                                                                                                                                                                          | `scripts/deploy.sh`, before migrating |
| `vet-<env>-app`        | The API, web and worker services with the circuit breaker, one load balancer that sends the API host name (or `/v1/*` without a domain) to the API and everything else to the web app, plus alarms; in production Metabase behind the staff gate (Google sign-in)               | `scripts/deploy.sh`, after migrating  |
| `vet-<env>-edge`       | In `us-east-1`, once the environment has host names: CloudFront in front of the load balancer and the product images, the web firewall (WAF) with its log group, the public certificate and the public DNS records; in production the PostHog relay and Metabase's distribution | `scripts/deploy.sh`, last             |

Secrets live in Secrets Manager under `vet/<env>/…` and reach a process only as an environment
variable injected by ECS: the RDS master goes to `db-bootstrap` alone, `db-migrator` to
`db-migrate`, and the API and worker get `db-app`, `redis-url` and `auth-token-secret`. The
bootstrap task also sets the `metabase` role's password from `db-metabase`, which only Metabase
reads, with its own `metabase-encryption-key` and `metabase-session-key` (production). The web
app has no secrets: it calls the API through the load balancer with each visitor's own tokens, and
reads its settings (`API_URL`, `WEB_URL`, `ALLOW_INDEXING`, `UPLOADS_ORIGIN` for its
Content-Security-Policy, the sign-in client ids) from the task's
environment, so one image serves both environments. No secret is ever written into a template or
the repository.

Without host names, staging goes straight to the load balancer over plain HTTP. With them, CloudFront
is the front door: the public names point at the distribution, which forwards every request (the
`Host` header included, so the load balancer still routes by host) to the load balancer's own name,
`lb.<web host name>` unless `ORIGIN_HOST_NAME` says otherwise. The load balancer then answers only
CloudFront's addresses and the environment's own NAT addresses, through which the web app calls the
API on that origin name (`/v1/*` there goes to the API too), so the web app's calls never pass the
edge or count against the firewall. Nothing is cached at the edge unless the origin says so: the API
marks responses `private` whenever the language did not come from `lang`, public catalog routes get a
cache key of the query string only, and the web app's hashed assets and the product images
(`/product-images/*`, served straight from the bucket through an origin access control) carry long
lifetimes. The firewall runs AWS's reputation, common and known-bad-input rule groups and two
per-address rate limits (2,000 requests in five minutes for pages and API calls, 100 for `/v1/auth/*`),
answering a 429 in the API's problem-details shape with `Retry-After: 60`; blocked and counted
requests go to the log group `aws-waf-logs-vet-<env>` in `us-east-1`, with the authorization and
cookie headers redacted. Both apps read the visitor's address from `X-Forwarded-For`
(`TRUST_PROXY_HOPS`, set by the app stack), so the API's own rate limits count visitors, not the
load balancer or the web server. The edge stack is the one stack deployed with the deploy role's
own credentials and an inline template rather than through CDK bootstrap roles: the account holds
no bootstrap bucket outside its Region, and the stack has nothing to upload. The account stack
grants the role what that takes, in `us-east-1` only.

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

   Run the `cdk deploy vet-account` line again whenever the account stack changes (the deploy
   role's permissions grow with the edge stack, for example); nothing else is deployed by hand.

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
- Host names, HTTPS and the edge: delegate a zone to Route 53 (for staging, a `grepti.com`
  subdomain), then set the environment variables `HOSTED_ZONE_ID`, `HOSTED_ZONE_NAME`,
  `WEB_HOST_NAME` (such as `staging.example.com`) and `API_HOST_NAME` (such as
  `api.staging.example.com`) on the GitHub environment; the four go together, and
  `ORIGIN_HOST_NAME` (default `lb.<web host name>`) is optional. The next deploy gives the load
  balancer a certificate for the origin and public names and an HTTPS-only listener, closes it to
  everything but CloudFront and the NAT addresses, points the origin name at it, and then deploys
  `vet-<env>-edge` in `us-east-1`: the public certificate, the firewall, the distribution and the
  public DNS records (A and AAAA). The web app's cookies become Secure and product images are
  served at `https://<web host name>/product-images/…`. Until then staging answers plain HTTP on
  the load balancer's own name. A certificate validates through DNS records in the zone, which
  CloudFormation adds; the first edge deploy takes a few minutes longer for that and for the
  distribution.
- Email: comes with the host names. The app stack verifies the web host name as an SES identity
  (DKIM records in the zone, MAIL FROM `mail.<web host name>` with its MX and SPF records), and
  the API (password reset codes) and the worker (notifications) send from
  `no-reply@<web host name>` (`EMAIL_PROVIDER=ses`). A new account is in the SES sandbox, which
  sends only to addresses verified in the SES console and 200 messages a day: request production
  access there once (SES, Account dashboard, Request production access). Until the host names
  exist `EMAIL_PROVIDER=none` and nothing is sent. SMS and WhatsApp stay off
  (`SMS_PROVIDER=none`, `WHATSAPP_PROVIDER=none`) until a provider is contracted; the WhatsApp
  access token will then go into Secrets Manager like the Sentry DSN.
- Web origins: with host names set, only the web app's origin may upload to the bucket from a
  browser; `WEB_ORIGINS=https://staging.example.com,https://…` overrides that list. Staging allows
  any origin until then.
- Google and Apple sign-in: create the web client at Google (authorized JavaScript origin = the
  web URL) and the Services ID at Apple (the web host name and its return URL), then set the
  repository variables `GOOGLE_CLIENT_ID` and `APPLE_CLIENT_ID`. The next deploy shows the buttons
  and makes the API accept tokens for those ids (`GOOGLE_CLIENT_IDS`, `APPLE_CLIENT_IDS`). Unset,
  the buttons stay hidden.
- PostHog (production only; the free plan has one project): create the project in PostHog's EU
  cloud and, in its settings, turn on "Discard client IP data" and leave session replay, surveys,
  heatmaps and autocapture off (the web app asks for none of them either). Create a personal API
  key limited to `person:write` on that project and store it in Secrets Manager in the
  environment's Region (for example `vet/production/posthog-api-key`). Then set the repository
  variables `POSTHOG_PROJECT_KEY` (the project API key, `phc_…`, which is public),
  `POSTHOG_PROJECT_ID`, `POSTHOG_API_KEY_SECRET` (the secret's name, never the key) and
  `POSTHOG_RELAY_HOST_NAME`, a neutral name in the zone such as `e.example.com` (no "analytics"
  or "tracking": blockers match those). The next production deploy adds the relay distribution
  (no web firewall, as PostHog's guide has it), gives the web app `POSTHOG_KEY` and `POSTHOG_HOST`
  and turns on the worker's server events (`ANALYTICS_SINK=posthog`). Staging refuses these
  values.
- Metabase (production only, with host names; what staff read there is in
  `apps/metabase/README.md`). Production always has the read replica `vet-production-replica`
  (same size as the database, one zone, an alarm when it is five minutes behind): the API and the
  worker read store reports there (`DB_REPORTING_HOST`) and Metabase reads it too. Nobody reaches
  Metabase without passing the staff gate: the load balancer signs people in with Google through
  a Cognito user pool, and a small function lets through only your own address and the other
  addresses you list, each only if Google has checked it, and, once you set one, the accounts
  your staff's Google Workspace manages for its domain. Everyone else gets the load balancer's
  401 page.
  Metabase needs:
  1. A host name in the zone, such as `metabase.example.com`.
  2. A Google OAuth client. In a Google Cloud project, set up the OAuth consent screen with the
     user type **External** (personal Google accounts such as Gmail addresses can sign in; the
     gate decides who passes) and the publishing status **In production** (`openid` and `email`
     need no Google review; while it says Testing, only the test users listed there get through
     Google). Create an OAuth client ID of type "Web application" with the authorized JavaScript
     origin `https://<host name>`, for Metabase's own Google button. Its redirect URI comes from
     the first deploy (step 6).
  3. Its client secret in Secrets Manager in the Region, as a plain string:
     `aws secretsmanager create-secret --name vet/production/metabase-google-client-secret --secret-string '<client secret>'`.
  4. The repository variables `METABASE_HOST_NAME`, `METABASE_GOOGLE_CLIENT_ID` (the client id,
     `…apps.googleusercontent.com`) and `METABASE_GOOGLE_SECRET_NAME` (the secret's name, never
     the secret). If the account stack was deployed before `vet/metabase` existed, run its
     `cdk deploy vet-account` line again first, or the images job cannot push the Metabase image.
  5. The Actions secrets (repository secrets, or secrets of the `production` environment)
     `METABASE_ADMIN_EMAIL`, your own Google address, which the gate always lets through and
     provisioning keeps a Metabase administrator, and, if others need Metabase,
     `METABASE_STAFF_EMAILS`, their Google addresses separated by commas or spaces (50 at most).
     The addresses are secrets only so that the deploy's log hides them, and GitHub never shows
     a secret again, so keep your own copy of the list. The stacks receive SHA-256 hashes of the
     addresses, never the addresses (a hash still lets anyone who can read the template check an
     address they guess). Add `METABASE_STAFF_EMAILS` (and later `METABASE_STAFF_DOMAIN`) only
     once you have finished Metabase's setup in step 6: until then, the first person through
     makes Metabase's administrator account.
  6. The next production deploy starts Metabase (one ARM task, 1 vCPU and 2 GB, in its own
     security group that only the load balancer reaches; its settings live in the `metabase`
     database on the primary, over verified TLS), adds the gate in front of it (12-hour session)
     and gives the host name its own distribution (no caching, no web firewall: the firewall's
     rules would block the SQL that questions send). Its summary prints `== Metabase:
https://<host name>` and the gate's redirect URI
     (`https://vet-production-staff-<8 characters>.auth.<region>.amazoncognito.com/oauth2/idpresponse`):
     add that URI to the OAuth client's authorized redirect URIs (signing in fails until then).
     Then open Metabase's address, sign in with Google as yourself and finish Metabase's setup
     with the same address: the first person through creates the admin account. Then load the
     owner metrics as `apps/metabase/README.md` ("Production") describes.

  Adding someone: put their Google address in `METABASE_STAFF_EMAILS`, deploy production and
  invite them in Metabase (`apps/metabase/README.md`, "Who signs in"). Removing someone:
  deactivate them in Metabase first, which ends their Metabase sessions at once, then take them
  off the list and deploy; the gate refuses them from their next sign-in, and a gate session they
  already hold lasts up to 12 hours.

  Moving to Google Workspace later: set the repository variable `METABASE_STAFF_DOMAIN` (such as
  `example.com`, the domain of the staff's Workspace addresses) and deploy production. The gate
  then lets through, without a list, every account that the Workspace manages for that domain:
  Google names the domain in such an account's `hd` claim, which Cognito copies into the
  attribute `custom:hd` at each sign-in. An address at the domain is not enough, since anyone may
  make a personal Google account on one (a former employee's stays checked). Try it with one
  Workspace account after the deploy; if the gate refuses it, list the addresses meanwhile.
  Metabase makes an account, without admin rights, at the first sign-in of anyone in it.
  `METABASE_ADMIN_EMAIL` stays your way in, whether it is a Workspace address or a personal one.
  Keep the consent screen External while anyone you rely on signs in with a personal account:
  "Internal" lets only the Workspace's own accounts through Google.

- Docker Hub sign-in: every image CI pulls comes from ECR Public's mirrors (Docker's official
  images, LocalStack's and Liquibase's own), except Metabase, which is published only on Docker
  Hub. Docker Hub refuses anonymous pulls from GitHub's shared runners at times (429 Too Many
  Requests), which fails the images job when it copies Metabase. If that keeps happening, create
  a free Docker Hub account with a read-only personal access token and set the repository
  variable `DOCKERHUB_USERNAME` and the Actions secret `DOCKERHUB_TOKEN` (only CI pulls with it,
  so this one credential is kept in GitHub rather than Secrets Manager); CI then signs in before
  that step.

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
6. With host names, `cdk deploy vet-<env>-edge` updates the distribution and the firewall in
   `us-east-1`.

Production deploys run the same script from a `v*` tag under the `production` environment.

## Everyday

- Logs: CloudWatch log groups `/vet/<env>/api`, `/vet/<env>/web`, `/vet/<env>/worker`,
  `/vet/<env>/db-migrate`, `/vet/<env>/db-bootstrap`; `aws logs tail /vet/staging/api --follow`.
  What the firewall blocked: `aws logs tail aws-waf-logs-vet-staging --region us-east-1 --since 1h`.
- The environment's fixed outgoing addresses (for a partner's allow-list): the `NatAddresses`
  output of `vet-<env>-network`.
- The load balancer's security group holds CloudFront's address list, which counts about 55 rules
  against the default quota of 60 per group; ask for a quota increase before adding rules there.
- A shell in a running task: `aws ecs execute-command --cluster vet-staging --task <task id> --container api --interactive --command sh`.
- Stop staging to save money: `aws ecs update-service --cluster vet-staging --service vet-staging-api --desired-count 0` (and the web and worker services), then `aws rds stop-db-instance --db-instance-identifier vet-staging`. RDS restarts a stopped instance after seven days; the next deploy sets the desired counts again.
- Cost at launch size (estimates, not quotes): NAT gateway and load balancer about 50 USD, RDS
  `db.t4g.micro` with 20 GB about 16 USD, Redis `cache.t4g.micro` about 12 USD, three small
  Fargate tasks about 22 USD, logs and backups a few USD: roughly 105 USD a month per environment
  before free-plan or Activate credits. The edge adds about 10 USD for the firewall (the web ACL
  and its five rules, plus 0.60 USD per million requests); CloudFront itself stays within its
  always-free allowance (1 TB and 10 million requests a month) for a long while.
- Tests: `pnpm --filter @vet/infra test` synthesises the stacks and checks the rules above (no
  public database, noeviction, no master secret outside db-bootstrap, circuit breakers, and so on).
