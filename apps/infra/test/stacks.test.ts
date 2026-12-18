import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { AccountStack } from '../src/account-stack.js';
import { AppStack } from '../src/app-stack.js';
import { EDGE_REGION, type EnvironmentName, environmentConfig } from '../src/config.js';
import { DataStack } from '../src/data-stack.js';
import { DbMigrateStack } from '../src/db-migrate-stack.js';
import { EdgeStack } from '../src/edge-stack.js';
import { NetworkStack } from '../src/network-stack.js';
import { STAFF_GATE_SOURCE, staffEmailHash } from '../src/staff-gate.js';

const env = { account: '123456789012', region: 'eu-north-1' };

function synth(context: Record<string, string> = {}, name: EnvironmentName = 'staging') {
  const app = new App({
    context: { imageTag: 'abc123', alertEmail: 'ops@example.com', ...context },
  });
  const config = environmentConfig(name, app.node);
  const account = new AccountStack(app, 'vet-account', {
    env,
    alertEmail: config.alertEmail,
    monthlyBudgetUsd: 150,
  });
  const network = new NetworkStack(app, `vet-${name}-network`, { env, config });
  const data = new DataStack(app, `vet-${name}-data`, { env, config, network });
  const dbMigrate = new DbMigrateStack(app, `vet-${name}-db-migrate`, {
    env,
    config,
    network,
    data,
  });
  const application = new AppStack(app, `vet-${name}-app`, { env, config, network, data });
  const edge =
    config.domain === undefined
      ? undefined
      : new EdgeStack(app, `vet-${name}-edge`, {
          env: { account: env.account, region: EDGE_REGION },
          config,
          domain: config.domain,
        });
  return {
    account: Template.fromStack(account),
    network: Template.fromStack(network),
    data: Template.fromStack(data),
    dbMigrate: Template.fromStack(dbMigrate),
    app: Template.fromStack(application),
    ...(edge !== undefined && { edge: Template.fromStack(edge) }),
  };
}

const DOMAIN_CONTEXT = {
  hostedZoneId: 'Z0123456789',
  hostedZoneName: 'example.com',
  apiHostName: 'api.staging.example.com',
  webHostName: 'staging.example.com',
};

const CACHING_DISABLED = '4135ea2d-6df8-44a3-9df3-4b5a84be39ad';
const CACHING_OPTIMIZED = '658327ea-f89d-4fab-a63d-7e88639e58f6';
const ALL_VIEWER = '216adef6-5c7f-47e4-b989-5492eafa07d3';
const ALL_VIEWER_EXCEPT_HOST = 'b689b0a8-53d0-40ab-baf2-68738e2966ac';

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
    stacks.account.resourceCountIs('AWS::ECR::Repository', 4);
    for (const name of ['api', 'db-migrate', 'metabase', 'web']) {
      stacks.account.hasResourceProperties('AWS::ECR::Repository', {
        RepositoryName: `vet/${name}`,
        ImageTagMutability: 'IMMUTABLE',
      });
    }
    // The edge stacks deploy with the role's own credentials, in us-east-1 only.
    stacks.account.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Sid: 'EdgeStacks',
            Action: 'cloudformation:*',
            Resource: 'arn:aws:cloudformation:us-east-1:123456789012:stack/vet-*-edge/*',
          }),
          Match.objectLike({
            Sid: 'EdgeResources',
            Action: Match.arrayWith(['cloudfront:*', 'wafv2:*', 'acm:*']),
            Resource: '*',
            Condition: { StringEquals: { 'aws:RequestedRegion': 'us-east-1' } },
          }),
        ]),
      },
    });
    stacks.account.hasResourceProperties('AWS::Budgets::Budget', {
      Budget: { BudgetLimit: { Amount: 150, Unit: 'USD' }, TimeUnit: 'MONTHLY' },
    });
  });

  it('keeps the database private, encrypted, small and backed up', () => {
    stacks.network.resourceCountIs('AWS::EC2::NatGateway', 1);
    // The NAT address is a resource of its own, so it is known before anything depends on it.
    stacks.network.resourceCountIs('AWS::EC2::EIP', 1);
    stacks.network.hasResourceProperties('AWS::EC2::NatGateway', {
      AllocationId: { 'Fn::GetAtt': ['NatAddress1', 'AllocationId'] },
    });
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
    // CloudFront may read the public prefix (product images) and nothing else.
    stacks.data.hasResourceProperties('AWS::S3::BucketPolicy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Sid: 'CloudFrontPublicFiles',
            Effect: 'Allow',
            Principal: { Service: 'cloudfront.amazonaws.com' },
            Action: 's3:GetObject',
            Resource: { 'Fn::Join': ['', [Match.anyValue(), '/product-images/*']] },
            Condition: {
              ArnLike: { 'AWS:SourceArn': 'arn:aws:cloudfront::123456789012:distribution/*' },
            },
          }),
        ]),
      },
    });
  });

  it('gives the master secret to db-bootstrap only', () => {
    const [bootstrap] = containers(stacks.dbMigrate, 'vet-staging-db-bootstrap');
    const [migrate] = containers(stacks.dbMigrate, 'vet-staging-db-migrate');
    expect(bootstrap && secretNames(bootstrap)).toEqual([
      'DB_APP_PASSWORD',
      'DB_MASTER_PASSWORD',
      'DB_MASTER_USER',
      'DB_METABASE_PASSWORD',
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
    // The load balancer is the one proxy before the web app; before the API come the load
    // balancer and the web app, which forwards the visitor's address.
    expect(environment.TRUST_PROXY_HOPS).toBe('1');
    expect(environment).not.toHaveProperty('GOOGLE_CLIENT_ID');
    // The Content-Security-Policy lets the browser post to the uploads bucket and show its links.
    const uploadsOrigin = environment.UPLOADS_ORIGIN as {
      'Fn::Join': [string, [string, { 'Fn::ImportValue': string }]];
    };
    const [scheme, bucketHost] = uploadsOrigin['Fn::Join'][1];
    expect(scheme).toBe('https://');
    expect(bucketHost['Fn::ImportValue']).toMatch(/UploadsBucket\w*RegionalDomainName/u);
    const apiEnvironment = environmentOf(stacks.app, 'vet-staging-api');
    expect(apiEnvironment.TRUST_PROXY_HOPS).toBe('2');
    expect(apiEnvironment).not.toHaveProperty('GOOGLE_CLIENT_IDS');
    expect(apiEnvironment).not.toHaveProperty('PUBLIC_FILES_URL');
    // No name of its own yet: nothing is sent, and no provider is contracted.
    expect(apiEnvironment).toMatchObject({
      EMAIL_PROVIDER: 'none',
      SMS_PROVIDER: 'none',
      WHATSAPP_PROVIDER: 'none',
    });
    expect(apiEnvironment).not.toHaveProperty('EMAIL_FROM');
    stacks.app.resourceCountIs('AWS::SES::EmailIdentity', 0);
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

  describe('once a domain is set', () => {
    const withDomain = synth({
      ...DOMAIN_CONTEXT,
      sentryDsnSecret: 'vet/staging/sentry-dsn',
      googleClientId: '1234.apps.googleusercontent.com',
    });
    const edge = (): Template => {
      if (withDomain.edge === undefined) throw new Error('The edge stack was not synthesised');
      return withDomain.edge;
    };

    it('serves HTTPS on the origin name only, for CloudFront and the web app', () => {
      withDomain.app.resourceCountIs('AWS::ElasticLoadBalancingV2::Listener', 1);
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
      // The web app's own calls: the origin name, under /v1.
      withDomain.app.hasResourceProperties('AWS::ElasticLoadBalancingV2::ListenerRule', {
        Priority: 11,
        Conditions: [
          { Field: 'host-header', HostHeaderConfig: { Values: ['lb.staging.example.com'] } },
          { Field: 'path-pattern', PathPatternConfig: { Values: ['/v1/*'] } },
        ],
        Actions: [forwardTo('ApiTargets')],
      });
      withDomain.app.hasResourceProperties('AWS::CertificateManager::Certificate', {
        DomainName: 'lb.staging.example.com',
        SubjectAlternativeNames: ['staging.example.com', 'api.staging.example.com'],
        ValidationMethod: 'DNS',
      });
      // Only the origin name points at the load balancer; the public names point at CloudFront.
      // The other records are email: three DKIM names, and the MAIL FROM subdomain's MX and SPF.
      withDomain.app.resourceCountIs('AWS::Route53::RecordSet', 6);
      withDomain.app.hasResourceProperties('AWS::Route53::RecordSet', {
        Name: 'lb.staging.example.com.',
        Type: 'A',
      });
      expect(environmentOf(withDomain.app, 'vet-staging-web')).toMatchObject({
        API_URL: 'https://lb.staging.example.com',
        WEB_URL: 'https://staging.example.com',
        TRUST_PROXY_HOPS: '2',
        GOOGLE_CLIENT_ID: '1234.apps.googleusercontent.com',
      });
      const [api] = containers(withDomain.app, 'vet-staging-api');
      expect(api && secretNames(api)).toContain('SENTRY_DSN');
      expect(environmentOf(withDomain.app, 'vet-staging-api')).toMatchObject({
        GOOGLE_CLIENT_IDS: '1234.apps.googleusercontent.com',
        PUBLIC_FILES_URL: 'https://staging.example.com',
        TRUST_PROXY_HOPS: '2',
        EMAIL_PROVIDER: 'ses',
        EMAIL_FROM: 'no-reply@staging.example.com',
        WHATSAPP_PROVIDER: 'none',
      });
      // Browser uploads are allowed from the web app's origin only.
      withDomain.data.hasResourceProperties('AWS::S3::Bucket', {
        CorsConfiguration: {
          CorsRules: [Match.objectLike({ AllowedOrigins: ['https://staging.example.com'] })],
        },
      });
    });

    it('sends email from its own name through SES, verified in the zone', () => {
      withDomain.app.hasResourceProperties('AWS::SES::EmailIdentity', {
        EmailIdentity: 'staging.example.com',
        DkimSigningAttributes: { NextSigningKeyLength: 'RSA_2048_BIT' },
        MailFromAttributes: { MailFromDomain: 'mail.staging.example.com' },
      });
      withDomain.app.resourceCountIs('AWS::SES::EmailIdentity', 1);
      withDomain.app.hasResourceProperties('AWS::Route53::RecordSet', {
        Name: 'mail.staging.example.com.',
        Type: 'MX',
        ResourceRecords: ['10 feedback-smtp.eu-north-1.amazonses.com'],
      });
      withDomain.app.hasResourceProperties('AWS::Route53::RecordSet', {
        Name: 'mail.staging.example.com.',
        Type: 'TXT',
        ResourceRecords: ['"v=spf1 include:amazonses.com ~all"'],
      });
      expect(environmentOf(withDomain.app, 'vet-staging-worker')).toMatchObject({
        EMAIL_PROVIDER: 'ses',
        EMAIL_FROM: 'no-reply@staging.example.com',
      });
      // The API (password reset) and the worker (deliveries) may send; the web app may not.
      const sendStatements = withDomain.app.findResources('AWS::IAM::Policy', {
        Properties: {
          PolicyDocument: {
            Statement: Match.arrayWith([
              Match.objectLike({ Action: Match.arrayWith(['ses:SendEmail']) }),
            ]),
          },
        },
      });
      expect(Object.keys(sendStatements)).toHaveLength(2);
    });

    it('lets only CloudFront and the NAT addresses reach the load balancer', () => {
      // The one inline rule is the NAT address; CloudFront's prefix list is a rule of its own.
      withDomain.network.hasResourceProperties('AWS::EC2::SecurityGroup', {
        GroupDescription: 'The load balancer: HTTPS from CloudFront and from the NAT addresses',
        SecurityGroupIngress: [
          Match.objectLike({
            FromPort: 443,
            ToPort: 443,
            CidrIp: { 'Fn::Join': ['', [{ 'Fn::GetAtt': ['NatAddress1', 'PublicIp'] }, '/32']] },
          }),
        ],
      });
      withDomain.network.hasResourceProperties('AWS::EC2::SecurityGroupIngress', {
        FromPort: 443,
        ToPort: 443,
        SourcePrefixListId: 'pl-xxxxxxxx',
      });
      expect(JSON.stringify(withDomain.network.toJSON())).not.toContain('"FromPort":80');
    });

    it('puts CloudFront in front of the load balancer and the images, caching only what the origin allows', () => {
      expect(withDomain.edge).toBeDefined();
      // No bootstrap in us-east-1: no bootstrap version check, and a template small enough to be
      // sent inline (CloudFormation takes up to 51,200 bytes that way).
      const template = edge().toJSON() as { Parameters?: object; Rules?: object };
      expect(template).not.toHaveProperty('Parameters.BootstrapVersion');
      expect(template).not.toHaveProperty('Rules.CheckBootstrapVersion');
      expect(JSON.stringify(template).length).toBeLessThan(45_000);
      edge().hasResourceProperties('AWS::CertificateManager::Certificate', {
        DomainName: 'staging.example.com',
        SubjectAlternativeNames: ['api.staging.example.com'],
        ValidationMethod: 'DNS',
      });
      edge().hasResourceProperties('AWS::CloudFront::Distribution', {
        DistributionConfig: Match.objectLike({
          Aliases: ['staging.example.com', 'api.staging.example.com'],
          Enabled: true,
          HttpVersion: 'http2and3',
          IPV6Enabled: true,
          PriceClass: 'PriceClass_200',
          WebACLId: { 'Fn::GetAtt': [Match.stringLikeRegexp('^WebAcl'), 'Arn'] },
          ViewerCertificate: Match.objectLike({
            MinimumProtocolVersion: 'TLSv1.2_2021',
            SslSupportMethod: 'sni-only',
          }),
          DefaultCacheBehavior: Match.objectLike({
            ViewerProtocolPolicy: 'redirect-to-https',
            AllowedMethods: Match.arrayWith(['POST', 'DELETE']),
            CachePolicyId: CACHING_DISABLED,
            OriginRequestPolicyId: ALL_VIEWER,
          }),
          CacheBehaviors: Match.arrayWith([
            Match.objectLike({
              PathPattern: '/v1/catalog/*',
              AllowedMethods: ['GET', 'HEAD', 'OPTIONS'],
              CachePolicyId: { Ref: Match.stringLikeRegexp('^CatalogCachePolicy') },
              OriginRequestPolicyId: ALL_VIEWER,
            }),
            Match.objectLike({ PathPattern: '/_next/static/*', CachePolicyId: CACHING_OPTIMIZED }),
            Match.objectLike({
              PathPattern: '/product-images/*',
              CachePolicyId: CACHING_OPTIMIZED,
              AllowedMethods: ['GET', 'HEAD'],
            }),
          ]),
          Origins: Match.arrayWith([
            Match.objectLike({
              DomainName: 'lb.staging.example.com',
              CustomOriginConfig: Match.objectLike({
                OriginProtocolPolicy: 'https-only',
                OriginSSLProtocols: ['TLSv1.2'],
              }),
            }),
            Match.objectLike({ OriginAccessControlId: Match.anyValue() }),
          ]),
          CustomErrorResponses: Match.arrayWith([
            { ErrorCode: 404, ErrorCachingMinTTL: 0 },
            { ErrorCode: 503, ErrorCachingMinTTL: 0 },
          ]),
        }),
      });
      edge().hasResourceProperties('AWS::CloudFront::CachePolicy', {
        CachePolicyConfig: Match.objectLike({
          Name: 'vet-staging-catalog',
          MinTTL: 0,
          DefaultTTL: 0,
          MaxTTL: 3600,
          ParametersInCacheKeyAndForwardedToOrigin: Match.objectLike({
            QueryStringsConfig: { QueryStringBehavior: 'all' },
            HeadersConfig: { HeaderBehavior: 'none' },
            CookiesConfig: { CookieBehavior: 'none' },
          }),
        }),
      });
      edge().hasResourceProperties('AWS::CloudFront::ResponseHeadersPolicy', {
        ResponseHeadersPolicyConfig: Match.objectLike({
          SecurityHeadersConfig: Match.objectLike({
            StrictTransportSecurity: Match.objectLike({
              AccessControlMaxAgeSec: 31536000,
              IncludeSubdomains: true,
              Override: true,
            }),
          }),
        }),
      });
      for (const name of ['staging.example.com.', 'api.staging.example.com.']) {
        for (const type of ['A', 'AAAA']) {
          edge().hasResourceProperties('AWS::Route53::RecordSet', {
            Name: name,
            Type: type,
            AliasTarget: Match.objectLike({
              DNSName: { 'Fn::GetAtt': [Match.stringLikeRegexp('^Distribution'), 'DomainName'] },
            }),
          });
        }
      }
    });

    it('blocks floods at the firewall with a 429 in the API error shape, and logs what it blocks', () => {
      edge().hasResourceProperties('AWS::WAFv2::WebACL', {
        Name: 'vet-staging',
        Scope: 'CLOUDFRONT',
        DefaultAction: { Allow: {} },
        Rules: Match.arrayWith([
          Match.objectLike({
            Name: 'AWSManagedRulesAmazonIpReputationList',
            Priority: 1,
            OverrideAction: { None: {} },
          }),
          Match.objectLike({
            Name: 'AWSManagedRulesCommonRuleSet',
            Priority: 2,
            Statement: {
              ManagedRuleGroupStatement: Match.objectLike({
                VendorName: 'AWS',
                RuleActionOverrides: [
                  { Name: 'SizeRestrictions_BODY', ActionToUse: { Count: {} } },
                ],
              }),
            },
          }),
          Match.objectLike({ Name: 'AWSManagedRulesKnownBadInputsRuleSet', Priority: 3 }),
          Match.objectLike({
            Name: 'AuthRequestFlood',
            Statement: {
              RateBasedStatement: Match.objectLike({
                Limit: 100,
                AggregateKeyType: 'IP',
                ScopeDownStatement: {
                  ByteMatchStatement: Match.objectLike({
                    PositionalConstraint: 'STARTS_WITH',
                    SearchString: '/v1/auth/',
                  }),
                },
              }),
            },
          }),
          Match.objectLike({
            Name: 'RequestFlood',
            Statement: {
              RateBasedStatement: Match.objectLike({
                Limit: 2000,
                EvaluationWindowSec: 300,
                AggregateKeyType: 'IP',
                ScopeDownStatement: { NotStatement: Match.anyValue() },
              }),
            },
            Action: {
              Block: {
                CustomResponse: {
                  ResponseCode: 429,
                  CustomResponseBodyKey: 'rateLimited',
                  ResponseHeaders: Match.arrayWith([{ Name: 'Retry-After', Value: '60' }]),
                },
              },
            },
          }),
        ]),
      });
      const [acl] = Object.values(edge().findResources('AWS::WAFv2::WebACL')) as {
        Properties: {
          CustomResponseBodies: { rateLimited: { ContentType: string; Content: string } };
        };
      }[];
      if (acl === undefined) throw new Error('No web ACL');
      expect(acl.Properties.CustomResponseBodies.rateLimited.ContentType).toBe('APPLICATION_JSON');
      expect(JSON.parse(acl.Properties.CustomResponseBodies.rateLimited.Content)).toMatchObject({
        type: '/problems/common.rate_limited',
        status: 429,
        code: 'common.rate_limited',
        params: { retryAfterSeconds: 60 },
      });
      edge().hasResourceProperties('AWS::Logs::LogGroup', {
        LogGroupName: 'aws-waf-logs-vet-staging',
        RetentionInDays: 30,
      });
      const [logging] = Object.values(edge().findResources('AWS::WAFv2::LoggingConfiguration')) as {
        Properties: {
          LogDestinationConfigs: unknown[];
          RedactedFields: unknown;
          LoggingFilter: unknown;
        };
      }[];
      if (logging === undefined) throw new Error('No logging configuration');
      // The destination is the log group's ARN without the `:*` the attribute carries.
      const destination = JSON.stringify(logging.Properties.LogDestinationConfigs);
      expect(destination).toContain(':log-group:');
      expect(destination).not.toContain(':*');
      expect(logging.Properties.RedactedFields).toEqual([
        { SingleHeader: { Name: 'authorization' } },
        { SingleHeader: { Name: 'cookie' } },
      ]);
      expect(logging.Properties.LoggingFilter).toMatchObject({ DefaultBehavior: 'DROP' });
    });

    it('lives in us-east-1 and nowhere else', () => {
      const app = new App({ context: DOMAIN_CONTEXT });
      const config = environmentConfig('staging', app.node);
      const { domain } = config;
      if (domain === undefined) throw new Error('No domain');
      expect(domain.originHostName).toBe('lb.staging.example.com');
      expect(
        () =>
          new EdgeStack(app, 'elsewhere', {
            env: { account: env.account, region: 'eu-north-1' },
            config,
            domain,
          }),
      ).toThrow(/us-east-1/u);
      const custom = new App({
        context: { ...DOMAIN_CONTEXT, originHostName: 'origin.example.com' },
      });
      expect(environmentConfig('staging', custom.node).domain?.originHostName).toBe(
        'origin.example.com',
      );
      const clash = new App({
        context: { ...DOMAIN_CONTEXT, originHostName: 'staging.example.com' },
      });
      expect(() => environmentConfig('staging', clash.node)).toThrow(/originHostName/u);
    });
  });

  describe('PostHog, in production only', () => {
    const POSTHOG_CONTEXT = {
      postHogProjectKey: 'phc_abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG',
      postHogProjectId: '12345',
      postHogApiKeySecret: 'vet/production/posthog-api-key',
      postHogRelayHostName: 'e.example.com',
    };
    const production = synth(
      {
        hostedZoneId: 'Z0123456789',
        hostedZoneName: 'example.com',
        apiHostName: 'api.example.com',
        webHostName: 'example.com',
        ...POSTHOG_CONTEXT,
      },
      'production',
    );

    it('gives the browser the public key and the relay, and the API the sink and its key', () => {
      expect(environmentOf(production.app, 'vet-production-web')).toMatchObject({
        POSTHOG_KEY: POSTHOG_CONTEXT.postHogProjectKey,
        POSTHOG_HOST: 'https://e.example.com',
      });
      const [web] = containers(production.app, 'vet-production-web');
      expect(web && secretNames(web)).toEqual([]);
      for (const family of ['vet-production-api', 'vet-production-worker']) {
        expect(environmentOf(production.app, family)).toMatchObject({
          ANALYTICS_SINK: 'posthog',
          POSTHOG_PROJECT_KEY: POSTHOG_CONTEXT.postHogProjectKey,
          POSTHOG_PROJECT_ID: '12345',
          POSTHOG_API_HOST: 'https://eu.i.posthog.com',
          POSTHOG_HOST: 'https://eu.posthog.com',
        });
        const [container] = containers(production.app, family);
        expect(container && secretNames(container)).toContain('POSTHOG_PERSONAL_API_KEY');
      }
      // Staging keeps its server events and marks them skipped; its browser loads no PostHog.
      expect(environmentOf(stacks.app, 'vet-staging-api')).toMatchObject({
        ANALYTICS_SINK: 'none',
      });
      expect(environmentOf(stacks.app, 'vet-staging-web')).not.toHaveProperty('POSTHOG_KEY');
    });

    it('relays PostHog through its own distribution on the neutral name, without the firewall', () => {
      const edge = production.edge;
      if (edge === undefined) throw new Error('The edge stack was not synthesised');
      edge.resourceCountIs('AWS::CloudFront::Distribution', 2);
      edge.hasResourceProperties('AWS::CloudFront::Distribution', {
        DistributionConfig: Match.objectLike({
          Aliases: ['e.example.com'],
          WebACLId: Match.absent(),
          DefaultCacheBehavior: Match.objectLike({
            AllowedMethods: Match.arrayWith(['POST']),
            CachePolicyId: CACHING_DISABLED,
            OriginRequestPolicyId: ALL_VIEWER_EXCEPT_HOST,
          }),
          CacheBehaviors: [
            Match.objectLike({ PathPattern: '/static/*', CachePolicyId: CACHING_OPTIMIZED }),
          ],
          Origins: Match.arrayWith([
            Match.objectLike({ DomainName: 'eu.i.posthog.com' }),
            Match.objectLike({ DomainName: 'eu-assets.i.posthog.com' }),
          ]),
        }),
      });
      edge.hasResourceProperties('AWS::CertificateManager::Certificate', {
        DomainName: 'e.example.com',
      });
      for (const type of ['A', 'AAAA']) {
        edge.hasResourceProperties('AWS::Route53::RecordSet', {
          Name: 'e.example.com.',
          Type: type,
        });
      }
    });

    it('wants its four values together, a domain, and production', () => {
      const domain = {
        hostedZoneId: 'Z0123456789',
        hostedZoneName: 'example.com',
        apiHostName: 'api.example.com',
        webHostName: 'example.com',
      };
      const config = (name: EnvironmentName, context: Record<string, string>) =>
        environmentConfig(name, new App({ context }).node);
      expect(() =>
        config('production', { ...domain, postHogProjectKey: POSTHOG_CONTEXT.postHogProjectKey }),
      ).toThrow(/go together/u);
      expect(() => config('staging', { ...domain, ...POSTHOG_CONTEXT })).toThrow(/one project/u);
      expect(() => config('production', POSTHOG_CONTEXT)).toThrow(/domain/u);
      expect(() =>
        config('production', { ...domain, ...POSTHOG_CONTEXT, postHogProjectKey: 'phx_personal' }),
      ).toThrow(/phc_/u);
      expect(() =>
        config('production', {
          ...domain,
          ...POSTHOG_CONTEXT,
          postHogRelayHostName: 'example.com',
        }),
      ).toThrow(/differ/u);
      expect(config('production', domain).postHog).toBeUndefined();
    });
  });

  describe('Metabase and the read replica, in production only', () => {
    const PRODUCTION_DOMAIN = {
      hostedZoneId: 'Z0123456789',
      hostedZoneName: 'example.com',
      apiHostName: 'api.example.com',
      webHostName: 'example.com',
    };
    const METABASE_CONTEXT = {
      metabaseHostName: 'dashboards.example.com',
      metabaseGoogleClientId: '123456789012-abcdefghijklmnop.apps.googleusercontent.com',
      metabaseGoogleSecretName: 'vet/production/metabase-google-client-secret',
      metabaseAdminEmail: 'Owner@Example.com',
      metabaseStaffEmails: 'analyst@example.org, desk@example.org analyst@example.org',
      metabaseStaffDomain: 'staff.example.com',
    };
    const production = synth({ ...PRODUCTION_DOMAIN, ...METABASE_CONTEXT }, 'production');

    it('reads reports from a single-AZ replica of the same class, which warns when it lags', () => {
      production.data.resourceCountIs('AWS::RDS::DBInstance', 2);
      production.data.hasResourceProperties('AWS::RDS::DBInstance', {
        DBInstanceIdentifier: 'vet-production-replica',
        SourceDBInstanceIdentifier: Match.anyValue(),
        DBInstanceClass: 'db.t4g.micro',
        MultiAZ: false,
        PubliclyAccessible: false,
      });
      production.data.hasResourceProperties('AWS::RDS::DBParameterGroup', {
        Family: 'postgres18',
        Parameters: { hot_standby_feedback: '1' },
      });
      production.data.hasResourceProperties('AWS::CloudWatch::Alarm', {
        MetricName: 'ReplicaLag',
        Threshold: 300,
        TreatMissingData: 'breaching',
      });
      for (const family of ['vet-production-api', 'vet-production-worker']) {
        const host = environmentOf(production.app, family).DB_REPORTING_HOST as {
          'Fn::ImportValue'?: string;
        };
        expect(host['Fn::ImportValue']).toMatch(/:ExportsOutputFnGetAttReplica\w+EndpointAddress/u);
      }
      // Staging has no replica: reports read its one database.
      stacks.data.resourceCountIs('AWS::RDS::DBInstance', 1);
      expect(environmentOf(stacks.app, 'vet-staging-api')).not.toHaveProperty('DB_REPORTING_HOST');
    });

    it('runs Metabase alone, on ARM with its own keys and the role password, telemetry and sharing off', () => {
      production.app.hasResourceProperties('AWS::ECS::TaskDefinition', {
        Family: 'vet-production-metabase',
        Cpu: '1024',
        Memory: '2048',
        RuntimePlatform: { CpuArchitecture: 'ARM64', OperatingSystemFamily: 'LINUX' },
      });
      const [metabase] = containers(production.app, 'vet-production-metabase');
      expect(metabase && secretNames(metabase)).toEqual([
        'MB_DB_PASS',
        'MB_ENCRYPTION_SECRET_KEY',
        'MB_SESSION_SECRET_KEY',
      ]);
      const environment = environmentOf(production.app, 'vet-production-metabase');
      expect(environment).toMatchObject({
        MB_DB_USER: 'metabase',
        MB_SITE_URL: 'https://dashboards.example.com',
        MB_REPORT_TIMEZONE: 'Africa/Cairo',
        MB_ANON_TRACKING_ENABLED: 'false',
        MB_CHECK_FOR_UPDATES: 'false',
        MB_ENABLE_PUBLIC_SHARING: 'false',
        MB_ENABLE_EMBEDDING: 'false',
        MB_ENABLE_XRAYS: 'false',
        MB_AI_FEATURES_ENABLED: 'false',
        MB_METABOT_ENABLED: 'false',
        MB_MCP_ENABLED: 'false',
        MB_GOOGLE_AUTH_ENABLED: 'true',
        MB_GOOGLE_AUTH_CLIENT_ID: METABASE_CONTEXT.metabaseGoogleClientId,
        MB_GOOGLE_AUTH_AUTO_CREATE_ACCOUNTS_DOMAIN: 'staff.example.com',
      });
      // Its settings live in the metabase database on the primary, over verified TLS.
      expect(JSON.stringify(environment.MB_DB_CONNECTION_URI)).toMatch(
        /\/metabase\?sslmode=verify-full&sslrootcert=\/app\/certs\/rds-combined-ca-bundle\.pem/u,
      );
      production.app.hasResourceProperties('AWS::ECS::Service', {
        ServiceName: 'vet-production-metabase',
        DesiredCount: 1,
        EnableExecuteCommand: true,
        HealthCheckGracePeriodSeconds: 600,
        DeploymentConfiguration: Match.objectLike({
          MinimumHealthyPercent: 0,
          MaximumPercent: 100,
          DeploymentCircuitBreaker: { Enable: true, Rollback: true },
        }),
      });
      production.data.hasResourceProperties('AWS::SecretsManager::Secret', {
        Name: 'vet/production/metabase-encryption-key',
      });
      production.data.hasResourceProperties('AWS::SecretsManager::Secret', {
        Name: 'vet/production/metabase-session-key',
      });
      // The role exists everywhere, so every bootstrap sets its password; only production runs it.
      stacks.data.hasResourceProperties('AWS::SecretsManager::Secret', {
        Name: 'vet/staging/db-metabase',
      });
      stacks.app.resourceCountIs('AWS::ECS::Service', 3);
      expect(
        Object.keys(
          stacks.data.findResources('AWS::SecretsManager::Secret', {
            Properties: { Name: 'vet/staging/metabase-encryption-key' },
          }),
        ),
      ).toEqual([]);
    });

    it("lets only the staff gate's Google accounts reach Metabase, and only through the load balancer", () => {
      production.app.hasResourceProperties('AWS::ElasticLoadBalancingV2::ListenerRule', {
        Priority: 12,
        Conditions: [
          { Field: 'host-header', HostHeaderConfig: { Values: ['dashboards.example.com'] } },
        ],
        Actions: [
          {
            Type: 'authenticate-cognito',
            Order: 1,
            AuthenticateCognitoConfig: {
              UserPoolArn: { 'Fn::GetAtt': [Match.stringLikeRegexp('^StaffUserPool'), 'Arn'] },
              UserPoolClientId: { Ref: Match.stringLikeRegexp('^StaffUserPoolMetabaseGate') },
              UserPoolDomain: { Ref: Match.stringLikeRegexp('^StaffUserPoolStaffSignIn') },
              Scope: 'openid email',
              OnUnauthenticatedRequest: 'authenticate',
              // Straight on to Google, past Cognito's own page.
              AuthenticationRequestExtraParams: { identity_provider: 'Google' },
              SessionCookieName: 'vet-staff-sign-in',
              SessionTimeout: 43200,
            },
          },
          Match.objectLike({
            Type: 'forward',
            Order: 2,
            TargetGroupArn: { Ref: Match.stringLikeRegexp('^MetabaseTargets') },
          }),
        ],
      });
      // Google is the only way in; nobody signs up or keeps a password.
      production.app.hasResourceProperties('AWS::Cognito::UserPool', {
        UserPoolName: 'vet-production-staff',
        UserPoolTier: 'LITE',
        AdminCreateUserConfig: { AllowAdminCreateUserOnly: true },
        LambdaConfig: {
          PreSignUp: { 'Fn::GetAtt': [Match.stringLikeRegexp('^StaffGate'), 'Arn'] },
          PreTokenGeneration: { 'Fn::GetAtt': [Match.stringLikeRegexp('^StaffGate'), 'Arn'] },
        },
        // Google's hd claim, which the gate wants for a Workspace domain; written at every sign-in.
        Schema: [{ Name: 'hd', AttributeDataType: 'String', Mutable: true }],
      });
      production.app.hasResourceProperties('AWS::Cognito::UserPoolIdentityProvider', {
        ProviderName: 'Google',
        ProviderType: 'Google',
        ProviderDetails: {
          client_id: METABASE_CONTEXT.metabaseGoogleClientId,
          // A dynamic reference: the template never holds the client secret.
          client_secret:
            '{{resolve:secretsmanager:vet/production/metabase-google-client-secret:SecretString:::}}',
          authorize_scopes: 'openid email',
        },
        AttributeMapping: {
          email: 'email',
          email_verified: 'email_verified',
          'custom:hd': 'hd',
        },
      });
      production.app.hasResourceProperties('AWS::Cognito::UserPoolClient', {
        GenerateSecret: true,
        AllowedOAuthFlows: ['code'],
        AllowedOAuthScopes: ['openid', 'email'],
        CallbackURLs: ['https://dashboards.example.com/oauth2/idpresponse'],
        SupportedIdentityProviders: ['Google'],
      });
      production.app.hasResourceProperties('AWS::Cognito::UserPoolDomain', {
        Domain: Match.stringLikeRegexp('^vet-production-staff-[0-9a-f]{8}$'),
      });
      expect(JSON.stringify(production.app.findOutputs('MetabaseGoogleRedirectUri'))).toMatch(
        /\.auth\.eu-north-1\.amazoncognito\.com\/oauth2\/idpresponse/u,
      );
      // The gate is the source in src/staff-gate.ts, with the owner and the staff as hashes, once each.
      production.app.hasResourceProperties('AWS::Lambda::Function', {
        FunctionName: 'vet-production-staff-gate',
        Runtime: 'nodejs26.x',
        Architectures: ['arm64'],
        Handler: 'index.handler',
        Code: { ZipFile: STAFF_GATE_SOURCE },
        Environment: {
          Variables: {
            STAFF_EMAIL_SHA256: ['owner@example.com', 'analyst@example.org', 'desk@example.org']
              .map(staffEmailHash)
              .join(','),
            STAFF_DOMAIN: 'staff.example.com',
          },
        },
      });
      production.app.hasResourceProperties('AWS::Logs::LogGroup', {
        LogGroupName: '/vet/production/staff-gate',
      });
      // No address reaches the template.
      expect(JSON.stringify(production.app.toJSON())).not.toMatch(
        /owner@example\.com|analyst@example\.org|desk@example\.org/iu,
      );
      // Until the staff have a Workspace domain, the owner and the listed staff are all who pass.
      const ownerOnly = synth(
        {
          ...PRODUCTION_DOMAIN,
          ...METABASE_CONTEXT,
          metabaseStaffEmails: '',
          metabaseStaffDomain: '',
        },
        'production',
      );
      ownerOnly.app.hasResourceProperties('AWS::Lambda::Function', {
        FunctionName: 'vet-production-staff-gate',
        Environment: { Variables: { STAFF_EMAIL_SHA256: staffEmailHash('owner@example.com') } },
      });
      expect(environmentOf(ownerOnly.app, 'vet-production-metabase')).not.toHaveProperty(
        'MB_GOOGLE_AUTH_AUTO_CREATE_ACCOUNTS_DOMAIN',
      );
      production.app.hasResourceProperties('AWS::ElasticLoadBalancingV2::TargetGroup', {
        HealthCheckPath: '/api/health',
      });
      production.app.hasResourceProperties('AWS::CertificateManager::Certificate', {
        DomainName: 'lb.example.com',
        SubjectAlternativeNames: ['example.com', 'api.example.com', 'dashboards.example.com'],
      });
      production.network.hasResourceProperties('AWS::EC2::SecurityGroupIngress', {
        IpProtocol: 'tcp',
        FromPort: 3000,
        ToPort: 3000,
        Description: Match.stringLikeRegexp('^Metabase from the load balancer'),
        SourceSecurityGroupId: {
          'Fn::GetAtt': [Match.stringLikeRegexp('^LoadBalancerSecurityGroup'), 'GroupId'],
        },
      });
      production.network.hasResourceProperties('AWS::EC2::SecurityGroupIngress', {
        FromPort: 5432,
        Description: 'PostgreSQL from Metabase',
        SourceSecurityGroupId: {
          'Fn::GetAtt': [Match.stringLikeRegexp('^MetabaseSecurityGroup'), 'GroupId'],
        },
      });
    });

    it('puts Metabase behind its own distribution, without the firewall and without caching', () => {
      const edge = production.edge;
      if (edge === undefined) throw new Error('The edge stack was not synthesised');
      edge.resourceCountIs('AWS::CloudFront::Distribution', 2);
      edge.hasResourceProperties('AWS::CloudFront::Distribution', {
        DistributionConfig: Match.objectLike({
          Aliases: ['dashboards.example.com'],
          WebACLId: Match.absent(),
          DefaultCacheBehavior: Match.objectLike({
            AllowedMethods: Match.arrayWith(['POST', 'DELETE']),
            CachePolicyId: CACHING_DISABLED,
            OriginRequestPolicyId: ALL_VIEWER,
            ViewerProtocolPolicy: 'redirect-to-https',
          }),
          Origins: [Match.objectLike({ DomainName: 'lb.example.com' })],
        }),
      });
      edge.hasResourceProperties('AWS::CertificateManager::Certificate', {
        DomainName: 'dashboards.example.com',
      });
      for (const type of ['A', 'AAAA']) {
        edge.hasResourceProperties('AWS::Route53::RecordSet', {
          Name: 'dashboards.example.com.',
          Type: type,
        });
      }
    });

    it('wants its four values together in production, with a domain, a secret name and addresses', () => {
      const config = (name: EnvironmentName, context: Record<string, string>) =>
        environmentConfig(name, new App({ context }).node);
      expect(() =>
        config('production', {
          ...PRODUCTION_DOMAIN,
          metabaseHostName: METABASE_CONTEXT.metabaseHostName,
        }),
      ).toThrow(/go together/u);
      expect(() =>
        config('production', { ...PRODUCTION_DOMAIN, ...METABASE_CONTEXT, metabaseAdminEmail: '' }),
      ).toThrow(/metabaseAdminEmail go together/u);
      expect(() => config('staging', { ...DOMAIN_CONTEXT, ...METABASE_CONTEXT })).toThrow(
        /Only production runs Metabase/u,
      );
      expect(() => config('production', METABASE_CONTEXT)).toThrow(/domain/u);
      expect(() =>
        config('production', {
          ...PRODUCTION_DOMAIN,
          ...METABASE_CONTEXT,
          metabaseGoogleClientId: 'not-a-client-id',
        }),
      ).toThrow(/apps\.googleusercontent\.com/u);
      expect(() =>
        config('production', {
          ...PRODUCTION_DOMAIN,
          ...METABASE_CONTEXT,
          metabaseGoogleSecretName: 'GOCSPX-not-a-real-secret',
        }),
      ).toThrow(/never the secret itself/u);
      expect(() =>
        config('production', {
          ...PRODUCTION_DOMAIN,
          ...METABASE_CONTEXT,
          metabaseHostName: 'api.example.com',
        }),
      ).toThrow(/differ/u);
      // A wrong address is refused without repeating it, since the deploy's log shows the message.
      for (const [key, value, message, given] of [
        ['metabaseAdminEmail', 'boss at example.com', /is one email address/u, 'boss'],
        ['metabaseAdminEmail', 'boss@example.com,b@example.com', /is one email/u, 'boss'],
        ['metabaseStaffEmails', 'analyst@example.org, someone', /lists email/u, 'someone'],
      ] as const) {
        let error: unknown;
        try {
          config('production', { ...PRODUCTION_DOMAIN, ...METABASE_CONTEXT, [key]: value });
        } catch (thrown) {
          error = thrown;
        }
        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toMatch(message);
        expect((error as Error).message).not.toContain(given);
      }
      const tooMany = Array.from({ length: 51 }, (_, index) => `staff${String(index)}@example.org`);
      expect(() =>
        config('production', {
          ...PRODUCTION_DOMAIN,
          ...METABASE_CONTEXT,
          metabaseStaffEmails: tooMany.join(','),
        }),
      ).toThrow(/at most 50 addresses; set metabaseStaffDomain/u);
      // Lowercased, once each, and the owner is not listed twice.
      expect(
        config('production', {
          ...PRODUCTION_DOMAIN,
          ...METABASE_CONTEXT,
          metabaseStaffEmails: ' Desk@Example.org;owner@example.com\nanalyst@example.org ',
        }).metabase,
      ).toMatchObject({
        adminEmail: 'owner@example.com',
        staffEmails: ['desk@example.org', 'analyst@example.org'],
      });
      const withoutDomain = config('production', {
        ...PRODUCTION_DOMAIN,
        ...METABASE_CONTEXT,
        metabaseStaffDomain: '',
      }).metabase;
      expect(withoutDomain?.staffDomain).toBeUndefined();
      const ownerOnly = config('production', {
        ...PRODUCTION_DOMAIN,
        ...METABASE_CONTEXT,
        metabaseStaffEmails: '',
        metabaseStaffDomain: '',
      }).metabase;
      expect(ownerOnly).toMatchObject({ adminEmail: 'owner@example.com', staffEmails: [] });
      expect(config('production', PRODUCTION_DOMAIN).metabase).toBeUndefined();
      expect(config('production', PRODUCTION_DOMAIN).database.readReplica).toBe(true);
      expect(config('staging', DOMAIN_CONTEXT).database.readReplica).toBe(false);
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
