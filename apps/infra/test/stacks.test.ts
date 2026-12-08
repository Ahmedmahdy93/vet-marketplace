import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { AccountStack } from '../src/account-stack.js';
import { AppStack } from '../src/app-stack.js';
import { environmentConfig } from '../src/config.js';
import { DataStack } from '../src/data-stack.js';
import { DbMigrateStack } from '../src/db-migrate-stack.js';
import { NetworkStack } from '../src/network-stack.js';

const env = { account: '123456789012', region: 'me-south-1' };

function synth(context: Record<string, string> = {}) {
  const app = new App({
    context: { imageTag: 'abc123', alertEmail: 'ops@example.com', ...context },
  });
  const config = environmentConfig('staging', app.node);
  const account = new AccountStack(app, 'vet-account', {
    env,
    alertEmail: config.alertEmail,
    monthlyBudgetUsd: 150,
  });
  const network = new NetworkStack(app, 'vet-staging-network', { env, config });
  const data = new DataStack(app, 'vet-staging-data', { env, config, network });
  const dbMigrate = new DbMigrateStack(app, 'vet-staging-db-migrate', {
    env,
    config,
    network,
    data,
  });
  const application = new AppStack(app, 'vet-staging-app', { env, config, network, data });
  return {
    account: Template.fromStack(account),
    network: Template.fromStack(network),
    data: Template.fromStack(data),
    dbMigrate: Template.fromStack(dbMigrate),
    app: Template.fromStack(application),
  };
}

const secretNames = (container: { Secrets?: { Name: string }[] }): string[] =>
  (container.Secrets ?? []).map((secret) => secret.Name).sort();

function containers(template: Template, family: string): { Secrets?: { Name: string }[] }[] {
  const definitions = template.findResources('AWS::ECS::TaskDefinition', {
    Properties: { Family: family },
  });
  const definition = Object.values(definitions)[0] as
    { Properties: { ContainerDefinitions: { Secrets?: { Name: string }[] }[] } } | undefined;
  if (definition === undefined) throw new Error(`No task definition ${family}`);
  return definition.Properties.ContainerDefinitions;
}

/** The environment variables of the one container of a task definition, by name. */
function environmentOf(template: Template, family: string): Record<string, unknown> {
  const [container] = containers(template, family) as {
    Environment?: { Name: string; Value: unknown }[];
  }[];
  return Object.fromEntries(
    (container?.Environment ?? []).map((variable) => [variable.Name, variable.Value]),
  );
}

const forwardTo = (targetGroup: string) =>
  Match.objectLike({
    Type: 'forward',
    TargetGroupArn: { Ref: Match.stringLikeRegexp(`^${targetGroup}`) },
  });

describe('the staging stacks', () => {
  const stacks = synth();

  it('lets GitHub Actions of this repository deploy, without stored keys', () => {
    stacks.account.hasResourceProperties('AWS::IAM::Role', {
      RoleName: 'vet-github-deploy',
      AssumeRolePolicyDocument: {
        Statement: [
          Match.objectLike({
            Action: 'sts:AssumeRoleWithWebIdentity',
            Condition: {
              StringEquals: { 'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com' },
              StringLike: {
                'token.actions.githubusercontent.com:sub': Match.arrayWith([
                  'repo:Ahmedmahdy93/vet-marketplace:environment:staging',
                ]),
              },
            },
          }),
        ],
      },
    });
    stacks.account.resourceCountIs('AWS::ECR::Repository', 3);
    stacks.account.hasResourceProperties('AWS::Budgets::Budget', {
      Budget: { BudgetLimit: { Amount: 150, Unit: 'USD' }, TimeUnit: 'MONTHLY' },
    });
  });

  it('keeps the database private, encrypted, small and backed up', () => {
    stacks.network.resourceCountIs('AWS::EC2::NatGateway', 1);
    stacks.data.hasResourceProperties('AWS::RDS::DBInstance', {
      Engine: 'postgres',
      EngineVersion: '18',
      DBInstanceClass: 'db.t4g.micro',
      StorageEncrypted: true,
      StorageType: 'gp3',
      MultiAZ: false,
      BackupRetentionPeriod: 7,
      DBName: 'vet',
      EnableCloudwatchLogsExports: ['postgresql'],
    });
    // The rule lives in the network stack with the security groups: only the app tier reaches 5432.
    stacks.network.hasResourceProperties('AWS::EC2::SecurityGroupIngress', {
      FromPort: 5432,
      ToPort: 5432,
      SourceSecurityGroupId: Match.anyValue(),
    });
    stacks.data.hasResource('AWS::RDS::DBInstance', { DeletionPolicy: 'Snapshot' });
  });

  it('runs Redis with noeviction, TLS and an auth token', () => {
    stacks.data.hasResourceProperties('AWS::ElastiCache::ParameterGroup', {
      Properties: { 'maxmemory-policy': 'noeviction' },
    });
    stacks.data.hasResourceProperties('AWS::ElastiCache::ReplicationGroup', {
      Engine: 'redis',
      CacheNodeType: 'cache.t4g.micro',
      NumCacheClusters: 1,
      TransitEncryptionEnabled: true,
      AtRestEncryptionEnabled: true,
      AuthToken: Match.anyValue(),
    });
    const redisUrl = stacks.data.findResources('AWS::SecretsManager::Secret', {
      Properties: { Name: 'vet/staging/redis-url' },
    });
    expect(JSON.stringify(redisUrl)).toContain('rediss://:');
  });

  it('keeps the uploads bucket private, versioned and reachable from the browser', () => {
    stacks.data.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
      VersioningConfiguration: { Status: 'Enabled' },
      CorsConfiguration: {
        CorsRules: [Match.objectLike({ AllowedMethods: ['GET', 'POST'], AllowedOrigins: ['*'] })],
      },
    });
    stacks.data.hasResource('AWS::S3::Bucket', { DeletionPolicy: 'Retain' });
  });

  it('gives the master secret to db-bootstrap only', () => {
    const [bootstrap] = containers(stacks.dbMigrate, 'vet-staging-db-bootstrap');
    const [migrate] = containers(stacks.dbMigrate, 'vet-staging-db-migrate');
    expect(bootstrap && secretNames(bootstrap)).toEqual([
      'DB_APP_PASSWORD',
      'DB_MASTER_PASSWORD',
      'DB_MASTER_USER',
      'DB_MIGRATOR_PASSWORD',
    ]);
    expect(migrate && secretNames(migrate)).toEqual(['DB_MIGRATOR_PASSWORD']);
    stacks.dbMigrate.hasResourceProperties('AWS::ECS::TaskDefinition', {
      Family: 'vet-staging-db-migrate',
      RuntimePlatform: { CpuArchitecture: 'ARM64', OperatingSystemFamily: 'LINUX' },
      ContainerDefinitions: [
        Match.objectLike({
          EntryPoint: ['node'],
          Command: ['bin/db.js', 'migrate-modules'],
          Environment: Match.arrayWith([{ Name: 'DB_SSL_MODE', Value: 'verify-full' }]),
        }),
      ],
    });
  });

  it('runs the API and the worker with a circuit breaker, app secrets only and a shallow health check', () => {
    stacks.app.resourceCountIs('AWS::ECS::Service', 3);
    stacks.app.hasResourceProperties('AWS::ECS::Service', {
      ServiceName: 'vet-staging-api',
      DeploymentConfiguration: Match.objectLike({
        DeploymentCircuitBreaker: { Enable: true, Rollback: true },
      }),
      HealthCheckGracePeriodSeconds: 60,
    });
    stacks.app.hasResourceProperties('AWS::ElasticLoadBalancingV2::TargetGroup', {
      HealthCheckPath: '/v1/health',
      Port: 3000,
    });
    stacks.app.hasResourceProperties('AWS::ElasticLoadBalancingV2::Listener', { Port: 80 });
    const [api] = containers(stacks.app, 'vet-staging-api');
    const [worker] = containers(stacks.app, 'vet-staging-worker');
    expect(api && secretNames(api)).toEqual(['AUTH_TOKEN_SECRET', 'DB_APP_PASSWORD', 'REDIS_URL']);
    expect(worker && secretNames(worker)).toEqual([
      'AUTH_TOKEN_SECRET',
      'DB_APP_PASSWORD',
      'REDIS_URL',
    ]);
    stacks.app.hasResourceProperties('AWS::ECS::TaskDefinition', {
      Family: 'vet-staging-worker',
      ContainerDefinitions: [
        Match.objectLike({
          Command: ['node', 'dist/worker.js'],
          StopTimeout: 120,
          Environment: Match.arrayWith([
            { Name: 'NODE_ENV', Value: 'production' },
            { Name: 'APP_VERSION', Value: 'abc123' },
          ]),
        }),
      ],
    });
    stacks.app.hasResourceProperties('AWS::ECS::TaskDefinition', {
      Family: 'vet-staging-api',
      ContainerDefinitions: [
        Match.objectLike({ PortMappings: [Match.objectLike({ ContainerPort: 3000 })] }),
      ],
    });
  });

  it('serves the web app from the same load balancer, without secrets, and sends /v1 to the API', () => {
    stacks.app.resourceCountIs('AWS::ElasticLoadBalancingV2::LoadBalancer', 1);
    stacks.app.hasResourceProperties('AWS::ECS::Service', {
      ServiceName: 'vet-staging-web',
      DeploymentConfiguration: Match.objectLike({
        DeploymentCircuitBreaker: { Enable: true, Rollback: true },
      }),
      HealthCheckGracePeriodSeconds: 60,
    });
    stacks.app.hasResourceProperties('AWS::ElasticLoadBalancingV2::TargetGroup', {
      HealthCheckPath: '/api/health',
      Port: 3000,
    });
    stacks.app.hasResourceProperties('AWS::ElasticLoadBalancingV2::Listener', {
      Port: 80,
      DefaultActions: [forwardTo('WebTargets')],
    });
    stacks.app.hasResourceProperties('AWS::ElasticLoadBalancingV2::ListenerRule', {
      Priority: 10,
      Conditions: [{ Field: 'path-pattern', PathPatternConfig: { Values: ['/v1/*'] } }],
      Actions: [forwardTo('ApiTargets')],
    });
    const [web] = containers(stacks.app, 'vet-staging-web');
    expect(web && secretNames(web)).toEqual([]);
    const loadBalancerUrl = {
      'Fn::Join': [
        '',
        ['http://', { 'Fn::GetAtt': [expect.stringMatching(/^LoadBalancer/u), 'DNSName'] }],
      ],
    };
    const environment = environmentOf(stacks.app, 'vet-staging-web');
    expect(environment).toMatchObject({
      NODE_ENV: 'production',
      APP_VERSION: 'abc123',
      PORT: '3000',
      ALLOW_INDEXING: 'false',
    });
    expect(environment.API_URL).toEqual(loadBalancerUrl);
    expect(environment.WEB_URL).toEqual(loadBalancerUrl);
    expect(environment).not.toHaveProperty('GOOGLE_CLIENT_ID');
    expect(environmentOf(stacks.app, 'vet-staging-api')).not.toHaveProperty('GOOGLE_CLIENT_IDS');
    stacks.app.hasResourceProperties('AWS::CloudWatch::Alarm', {
      AlarmDescription: 'A web task failed its health check for five minutes',
    });
  });

  it('never writes a password into a template', () => {
    for (const template of Object.values(stacks)) {
      const text = JSON.stringify(template.toJSON());
      expect(text).not.toMatch(/"Password":\s*"[^{]/u);
      expect(text).not.toContain('PasswordLength":0');
    }
  });

  it('serves HTTPS on both host names with one certificate once a domain is set', () => {
    const withDomain = synth({
      hostedZoneId: 'Z0123456789',
      hostedZoneName: 'example.com',
      apiHostName: 'api.staging.example.com',
      webHostName: 'staging.example.com',
      sentryDsnSecret: 'vet/staging/sentry-dsn',
      googleClientId: '1234.apps.googleusercontent.com',
    });
    withDomain.app.hasResourceProperties('AWS::ElasticLoadBalancingV2::Listener', {
      Port: 443,
      Protocol: 'HTTPS',
      DefaultActions: [forwardTo('WebTargets')],
    });
    withDomain.app.hasResourceProperties('AWS::ElasticLoadBalancingV2::ListenerRule', {
      Priority: 10,
      Conditions: [
        { Field: 'host-header', HostHeaderConfig: { Values: ['api.staging.example.com'] } },
      ],
      Actions: [forwardTo('ApiTargets')],
    });
    withDomain.app.hasResourceProperties('AWS::ElasticLoadBalancingV2::Listener', {
      Port: 80,
      DefaultActions: [
        Match.objectLike({ Type: 'redirect', RedirectConfig: Match.objectLike({ Port: '443' }) }),
      ],
    });
    withDomain.app.hasResourceProperties('AWS::CertificateManager::Certificate', {
      DomainName: 'staging.example.com',
      SubjectAlternativeNames: ['api.staging.example.com'],
      ValidationMethod: 'DNS',
    });
    for (const name of ['api.staging.example.com.', 'staging.example.com.']) {
      withDomain.app.hasResourceProperties('AWS::Route53::RecordSet', { Name: name, Type: 'A' });
    }
    expect(environmentOf(withDomain.app, 'vet-staging-web')).toMatchObject({
      API_URL: 'https://api.staging.example.com',
      WEB_URL: 'https://staging.example.com',
      GOOGLE_CLIENT_ID: '1234.apps.googleusercontent.com',
    });
    const [api] = containers(withDomain.app, 'vet-staging-api');
    expect(api && secretNames(api)).toContain('SENTRY_DSN');
    expect(environmentOf(withDomain.app, 'vet-staging-api')).toMatchObject({
      GOOGLE_CLIENT_IDS: '1234.apps.googleusercontent.com',
    });
    // Browser uploads are allowed from the web app's origin only.
    withDomain.data.hasResourceProperties('AWS::S3::Bucket', {
      CorsConfiguration: {
        CorsRules: [Match.objectLike({ AllowedOrigins: ['https://staging.example.com'] })],
      },
    });
  });

  it('wants the four domain values together, and lets search engines into production only', () => {
    const partial = new App({
      context: {
        hostedZoneId: 'Z0123456789',
        hostedZoneName: 'example.com',
        apiHostName: 'api.staging.example.com',
      },
    });
    expect(() => environmentConfig('staging', partial.node)).toThrow(/webHostName/u);
    expect(environmentConfig('staging', new App().node).web.allowIndexing).toBe(false);
    expect(environmentConfig('production', new App().node).web.allowIndexing).toBe(true);
  });
});
