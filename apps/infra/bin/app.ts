import { App, Tags } from 'aws-cdk-lib';
import { AccountStack } from '../src/account-stack.js';
import { AppStack } from '../src/app-stack.js';
import { environmentConfig, isEnvironmentName } from '../src/config.js';
import { DataStack } from '../src/data-stack.js';
import { DbMigrateStack } from '../src/db-migrate-stack.js';
import { NetworkStack } from '../src/network-stack.js';

/**
 * Stacks: `vet-account` once per AWS account, then per environment `vet-<env>-network`,
 * `vet-<env>-data`, `vet-<env>-db-migrate` and `vet-<env>-app`. The deploy script
 * (scripts/deploy.sh) passes the environment, image tag, account and region as context.
 */
const app = new App();
const envContext: unknown = app.node.tryGetContext('env') ?? 'staging';
if (!isEnvironmentName(envContext)) {
  throw new Error(`Unknown environment "${String(envContext)}": use -c env=staging|production`);
}
const config = environmentConfig(envContext, app.node);
const env = { account: config.account, region: config.region };

new AccountStack(app, 'vet-account', {
  env,
  alertEmail: config.alertEmail,
  monthlyBudgetUsd: 150,
  description: 'Image repositories, the GitHub deploy role and the cost budget',
});
const network = new NetworkStack(app, `vet-${config.name}-network`, {
  env,
  config,
  description: `vet ${config.name}: VPC, security groups and the ECS cluster`,
});
const data = new DataStack(app, `vet-${config.name}-data`, {
  env,
  config,
  network,
  description: `vet ${config.name}: PostgreSQL, Redis, the uploads bucket, secrets and alerts`,
});
new DbMigrateStack(app, `vet-${config.name}-db-migrate`, {
  env,
  config,
  network,
  data,
  description: `vet ${config.name}: the db-bootstrap and db-migrate tasks`,
});
new AppStack(app, `vet-${config.name}-app`, {
  env,
  config,
  network,
  data,
  description: `vet ${config.name}: the API and the web app behind the load balancer, and the worker`,
});
for (const stack of [network, data]) {
  Tags.of(stack).add('Environment', config.name);
}
Tags.of(app).add('Project', 'vet-marketplace');
