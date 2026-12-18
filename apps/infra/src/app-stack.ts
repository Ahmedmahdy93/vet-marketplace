import { createHash } from 'node:crypto';
import {
  aws_certificatemanager as acm,
  aws_cloudwatch as cloudwatch,
  aws_cloudwatch_actions as cloudwatchActions,
  aws_cognito as cognito,
  aws_ecr as ecr,
  aws_ecs as ecs,
  aws_elasticloadbalancingv2 as elbv2,
  aws_elasticloadbalancingv2_actions as elbv2Actions,
  aws_lambda as lambda,
  aws_logs as logs,
  aws_route53 as route53,
  aws_route53_targets as targets,
  aws_secretsmanager as secretsmanager,
  aws_ses as ses,
  CfnOutput,
  Duration,
  RemovalPolicy,
  SecretValue,
  Stack,
  type StackProps,
} from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import {
  type EnvironmentConfig,
  type MetabaseConfig,
  POSTHOG_EU,
  type ServiceSize,
} from './config.js';
import type { DataStack } from './data-stack.js';
import { runtimePlatform } from './db-migrate-stack.js';
import type { NetworkStack } from './network-stack.js';
import { logRetention } from './retention.js';
import { STAFF_GATE_SOURCE, staffEmailHash } from './staff-gate.js';

export interface AppStackProps extends StackProps {
  readonly config: EnvironmentConfig;
  readonly network: NetworkStack;
  readonly data: DataStack;
}

/** The API and the web app both listen here; the app security group lets the load balancer in. */
const CONTAINER_PORT = 3000;

/**
 * Proxies in front of the API: the load balancer and, before it, CloudFront or the web app (which
 * forwards each visitor's address). The API reads the visitor's address that many hops back.
 */
const API_PROXY_HOPS = 2;

/** Metabase's size (architecture doc, "Infrastructure"): its JVM wants the memory. */
const METABASE_SIZE: ServiceSize = { cpu: 1024, memoryMiB: 2048, desiredCount: 1 };

/** The CA bundle the upstream Metabase image keeps (apps/metabase/Dockerfile). */
const METABASE_RDS_CA = '/app/certs/rds-combined-ca-bundle.pem';

/**
 * The running services: the API and the web app behind one load balancer, and the worker from the
 * API's image, every service with the ECS circuit breaker rolling a bad deploy back. The load
 * balancer sends the API's host name (or `/v1/*` while the environment has no domain) to the API
 * and everything else to the web app. With a domain, CloudFront (the edge stack) stands in front
 * and reaches the load balancer on its own origin name; the web app calls the API on that name
 * too, so its calls skip the edge, and `/v1/*` under it goes to the API. Everything a process
 * needs arrives as environment variables; secrets are injected by ECS from Secrets Manager, and
 * the web app has none. In production Metabase runs here too, on its own host name behind the
 * staff gate at the load balancer.
 */
export class AppStack extends Stack {
  readonly apiService: ecs.FargateService;
  readonly workerService: ecs.FargateService;
  readonly webService: ecs.FargateService;
  /** Metabase, where the environment runs it (production). */
  readonly metabaseService: ecs.FargateService | undefined;
  readonly apiUrl: string;
  readonly webUrl: string;

  constructor(scope: Construct, id: string, props: AppStackProps) {
    super(scope, id, props);
    const { config, network, data } = props;

    // The load balancer comes first: without a domain, the services learn their URLs from its name.
    const loadBalancer = new elbv2.ApplicationLoadBalancer(this, 'LoadBalancer', {
      loadBalancerName: `vet-${config.name}`,
      vpc: network.vpc,
      internetFacing: true,
      securityGroup: network.loadBalancerSecurityGroup,
      vpcSubnets: { subnetGroupName: 'public' },
      dropInvalidHeaderFields: true,
      idleTimeout: Duration.seconds(60),
    });
    let listener: elbv2.ApplicationListener;
    let apiConditions: elbv2.ListenerCondition[];
    /** Where the web app calls the API: the load balancer itself, never through the edge. */
    let apiUrlForWeb: string;
    /** Where product images are served from, once CloudFront serves the bucket's public prefix. */
    let publicFilesUrl: string | undefined;
    // Email goes out through SES from the environment's own name once it has one.
    let emailIdentity: ses.EmailIdentity | undefined;
    let emailFrom: string | undefined;
    /** The web app's visitor address is this many proxies back: the load balancer, then CloudFront. */
    let webProxyHops = 1;
    if (config.domain === undefined) {
      // Until the environment has host names: plain HTTP on the load balancer's own name, the API
      // under /v1 and the web app on every other path.
      listener = loadBalancer.addListener('Http', { port: 80, open: false });
      this.apiUrl = `http://${loadBalancer.loadBalancerDnsName}`;
      this.webUrl = this.apiUrl;
      apiUrlForWeb = this.apiUrl;
      apiConditions = [elbv2.ListenerCondition.pathPatterns(['/v1/*'])];
    } else {
      const { apiHostName, webHostName, originHostName } = config.domain;
      const zone = route53.HostedZone.fromHostedZoneAttributes(this, 'Zone', {
        hostedZoneId: config.domain.hostedZoneId,
        zoneName: config.domain.hostedZoneName,
      });
      // One certificate for every name the load balancer answers to: its own, which CloudFront and
      // the web app connect to, and the public names CloudFront forwards in the Host header.
      const certificate = new acm.Certificate(this, 'Certificate', {
        domainName: originHostName,
        subjectAlternativeNames: [
          webHostName,
          apiHostName,
          ...(config.metabase === undefined ? [] : [config.metabase.hostName]),
        ],
        validation: acm.CertificateValidation.fromDns(zone),
      });
      // HTTPS only: CloudFront redirects viewers itself and connects over HTTPS, and the network
      // stack lets nothing but CloudFront and the NAT addresses in.
      listener = loadBalancer.addListener('Https', {
        port: 443,
        open: false,
        certificates: [certificate],
        sslPolicy: elbv2.SslPolicy.RECOMMENDED_TLS,
      });
      // The public names point at CloudFront (the edge stack); only the origin name points here.
      new route53.ARecord(this, 'OriginRecord', {
        zone,
        recordName: originHostName,
        target: route53.RecordTarget.fromAlias(new targets.LoadBalancerTarget(loadBalancer)),
      });
      // Messages come from no-reply@<web host name>: SES verifies the name through DKIM records
      // in the zone, and bounces go to a MAIL FROM subdomain of it (MX and SPF records). The
      // name is per environment, so staging and production never claim the same identity.
      emailIdentity = new ses.EmailIdentity(this, 'EmailIdentity', {
        identity: ses.Identity.domain(webHostName),
        dkimIdentity: ses.DkimIdentity.easyDkim(ses.EasyDkimSigningKeyLength.RSA_2048_BIT),
        mailFromDomain: `mail.${webHostName}`,
      });
      emailIdentity.dkimRecords.forEach((record, index) => {
        new route53.CnameRecord(this, `EmailDkim${String(index + 1)}`, {
          zone,
          recordName: record.name,
          domainName: record.value,
        });
      });
      new route53.MxRecord(this, 'EmailMailFromMx', {
        zone,
        recordName: `mail.${webHostName}`,
        values: [{ priority: 10, hostName: `feedback-smtp.${this.region}.amazonses.com` }],
      });
      new route53.TxtRecord(this, 'EmailMailFromSpf', {
        zone,
        recordName: `mail.${webHostName}`,
        values: ['v=spf1 include:amazonses.com ~all'],
      });
      emailFrom = `no-reply@${webHostName}`;
      this.apiUrl = `https://${apiHostName}`;
      this.webUrl = `https://${webHostName}`;
      apiUrlForWeb = `https://${originHostName}`;
      publicFilesUrl = this.webUrl;
      webProxyHops = 2;
      apiConditions = [elbv2.ListenerCondition.hostHeaders([apiHostName])];
    }

    const image = (name: string): ecs.ContainerImage =>
      ecs.ContainerImage.fromEcrRepository(
        ecr.Repository.fromRepositoryName(this, `${name}Repository`, `vet/${name}`),
        config.imageTag,
      );
    const apiImage = image('api');
    const { google, apple } = config.socialClientIds;
    const environment: Record<string, string> = {
      NODE_ENV: 'production',
      APP_ENV: config.name,
      APP_VERSION: config.imageTag,
      LOG_LEVEL: 'info',
      DB_HOST: data.database.instanceEndpoint.hostname,
      DB_PORT: data.database.dbInstanceEndpointPort,
      DB_NAME: 'vet',
      DB_SSL_CA_FILE: '/app/rds-global-bundle.pem',
      // Store reports read the replica where there is one, else the primary.
      ...(data.replica !== undefined && {
        DB_REPORTING_HOST: data.replica.instanceEndpoint.hostname,
        DB_REPORTING_PORT: data.replica.dbInstanceEndpointPort,
      }),
      AWS_REGION: this.region,
      S3_BUCKET_UPLOADS: data.uploadsBucket.bucketName,
      JOBS_PREFIX: 'vet',
      // Messages: email through SES once the environment has a name, SMS and WhatsApp once a
      // provider is contracted (then the token goes into Secrets Manager like the Sentry DSN).
      SMS_PROVIDER: 'none',
      WHATSAPP_PROVIDER: 'none',
      EMAIL_PROVIDER: emailFrom === undefined ? 'none' : 'ses',
      ...(emailFrom !== undefined && { EMAIL_FROM: emailFrom }),
      TRUST_PROXY_HOPS: String(API_PROXY_HOPS),
      ...(publicFilesUrl !== undefined && { PUBLIC_FILES_URL: publicFilesUrl }),
      // The web app's client ids are the audiences the API accepts; mobile apps add theirs later.
      ...(google !== undefined && { GOOGLE_CLIENT_IDS: google }),
      ...(apple !== undefined && { APPLE_CLIENT_IDS: apple }),
      // Server events (sign-ups, checkouts, accepted quotes) and erasures go to PostHog's EU
      // cloud from the worker; elsewhere they are kept and marked skipped.
      ANALYTICS_SINK: config.postHog === undefined ? 'none' : 'posthog',
      ...(config.postHog !== undefined && {
        POSTHOG_PROJECT_KEY: config.postHog.projectKey,
        POSTHOG_PROJECT_ID: config.postHog.projectId,
        POSTHOG_API_HOST: `https://${POSTHOG_EU.ingestHost}`,
        POSTHOG_HOST: `https://${POSTHOG_EU.appHost}`,
      }),
    };
    const secrets: Record<string, ecs.Secret> = {
      DB_APP_PASSWORD: ecs.Secret.fromSecretsManager(data.appSecret),
      REDIS_URL: ecs.Secret.fromSecretsManager(data.redisUrlSecret),
      AUTH_TOKEN_SECRET: ecs.Secret.fromSecretsManager(data.authTokenSecret),
    };
    if (config.sentryDsnSecretName !== undefined) {
      secrets.SENTRY_DSN = ecs.Secret.fromSecretsManager(
        secretsmanager.Secret.fromSecretNameV2(this, 'SentryDsn', config.sentryDsnSecretName),
      );
    }
    if (config.postHog !== undefined) {
      // Deletes an erased person in PostHog; a personal key limited to person:write.
      secrets.POSTHOG_PERSONAL_API_KEY = ecs.Secret.fromSecretsManager(
        secretsmanager.Secret.fromSecretNameV2(
          this,
          'PostHogApiKey',
          config.postHog.personalApiKeySecretName,
        ),
      );
    }
    const logging = (name: string): ecs.LogDriver =>
      ecs.LogDrivers.awsLogs({
        streamPrefix: name,
        logGroup: new logs.LogGroup(this, `${name}Logs`, {
          logGroupName: `/vet/${config.name}/${name}`,
          retention: logRetention(config.logRetentionDays),
          removalPolicy: RemovalPolicy.DESTROY,
        }),
      });
    const taskDefinition = (
      id: string,
      name: string,
      size: ServiceSize,
    ): ecs.FargateTaskDefinition =>
      new ecs.FargateTaskDefinition(this, id, {
        family: `vet-${config.name}-${name}`,
        cpu: size.cpu,
        memoryLimitMiB: size.memoryMiB,
        runtimePlatform: runtimePlatform(config),
      });

    const apiTask = taskDefinition('ApiTask', 'api', config.api);
    apiTask.addContainer('api', {
      image: apiImage,
      portMappings: [{ containerPort: CONTAINER_PORT }],
      environment: { ...environment, PORT: String(CONTAINER_PORT), DB_POOL_MAX: '10' },
      secrets,
      logging: logging('api'),
    });
    data.uploadsBucket.grantReadWrite(apiTask.taskRole);
    emailIdentity?.grantSendEmail(apiTask.taskRole);

    const workerTask = taskDefinition('WorkerTask', 'worker', config.worker);
    workerTask.addContainer('worker', {
      image: apiImage,
      command: ['node', 'dist/worker.js'],
      environment: { ...environment, DB_POOL_MAX: '5' },
      secrets,
      // The Fargate maximum: a job in flight gets two minutes to finish after SIGTERM.
      stopTimeout: Duration.seconds(120),
      logging: logging('worker'),
    });
    data.uploadsBucket.grantReadWrite(workerTask.taskRole);
    emailIdentity?.grantSendEmail(workerTask.taskRole);

    const webTask = taskDefinition('WebTask', 'web', config.web);
    webTask.addContainer('web', {
      image: image('web'),
      portMappings: [{ containerPort: CONTAINER_PORT }],
      // No secrets: the web app calls the API through the load balancer with each visitor's own
      // tokens, forwarding the visitor's address (TRUST_PROXY_HOPS says where to read it). WEB_URL
      // tells it whether its cookies may be marked Secure (only over https).
      environment: {
        NODE_ENV: 'production',
        APP_ENV: config.name,
        APP_VERSION: config.imageTag,
        PORT: String(CONTAINER_PORT),
        HOSTNAME: '0.0.0.0',
        API_URL: apiUrlForWeb,
        WEB_URL: this.webUrl,
        TRUST_PROXY_HOPS: String(webProxyHops),
        ALLOW_INDEXING: String(config.web.allowIndexing),
        // The Content-Security-Policy lets the browser post uploads to the bucket and show its
        // signed links.
        UPLOADS_ORIGIN: `https://${data.uploadsBucket.bucketRegionalDomainName}`,
        ...(google !== undefined && { GOOGLE_CLIENT_ID: google }),
        ...(apple !== undefined && { APPLE_CLIENT_ID: apple }),
        // The public project key and the relay the browser sends to, once the visitor accepted.
        ...(config.postHog !== undefined && {
          POSTHOG_KEY: config.postHog.projectKey,
          POSTHOG_HOST: `https://${config.postHog.relayHostName}`,
        }),
      },
      logging: logging('web'),
    });

    const service = (
      id: string,
      name: string,
      definition: ecs.FargateTaskDefinition,
      size: ServiceSize,
      behindLoadBalancer: boolean,
    ): ecs.FargateService =>
      new ecs.FargateService(this, id, {
        serviceName: `vet-${config.name}-${name}`,
        cluster: network.cluster,
        taskDefinition: definition,
        desiredCount: size.desiredCount,
        securityGroups: [network.appSecurityGroup],
        vpcSubnets: { subnetGroupName: 'app' },
        circuitBreaker: { enable: true, rollback: true },
        minHealthyPercent: 100,
        maxHealthyPercent: 200,
        ...(behindLoadBalancer && { healthCheckGracePeriod: Duration.seconds(60) }),
        enableExecuteCommand: true,
      });
    this.apiService = service('ApiService', 'api', apiTask, config.api, true);
    this.workerService = service('WorkerService', 'worker', workerTask, config.worker, false);
    this.webService = service('WebService', 'web', webTask, config.web, true);

    const targetGroup = (
      id: string,
      target: ecs.FargateService,
      healthCheckPath: string,
    ): elbv2.ApplicationTargetGroup =>
      new elbv2.ApplicationTargetGroup(this, id, {
        vpc: network.vpc,
        port: CONTAINER_PORT,
        protocol: elbv2.ApplicationProtocol.HTTP,
        targets: [target],
        deregistrationDelay: Duration.seconds(15),
        healthCheck: {
          // Shallow on purpose: a database failover must not make ECS replace every task.
          path: healthCheckPath,
          interval: Duration.seconds(15),
          timeout: Duration.seconds(5),
          healthyThresholdCount: 2,
          unhealthyThresholdCount: 3,
        },
      });
    const apiTargets = targetGroup('ApiTargets', this.apiService, '/v1/health');
    const webTargets = targetGroup('WebTargets', this.webService, '/api/health');
    listener.addTargetGroups('Web', { targetGroups: [webTargets] });
    listener.addTargetGroups('Api', {
      targetGroups: [apiTargets],
      conditions: apiConditions,
      priority: 10,
    });
    if (config.domain !== undefined) {
      // The web app's own calls arrive on the origin name, under /v1.
      listener.addTargetGroups('ApiFromWeb', {
        targetGroups: [apiTargets],
        conditions: [
          elbv2.ListenerCondition.hostHeaders([config.domain.originHostName]),
          elbv2.ListenerCondition.pathPatterns(['/v1/*']),
        ],
        priority: 11,
      });
    }

    let metabaseTargets: elbv2.ApplicationTargetGroup | undefined;
    if (config.metabase !== undefined && config.domain !== undefined) {
      const { service: metabaseService, targets: targetsOfMetabase } = this.metabase(
        config,
        config.metabase,
        props,
        listener,
        logging('metabase'),
        image('metabase'),
      );
      this.metabaseService = metabaseService;
      metabaseTargets = targetsOfMetabase;
    }

    const alarm = (
      alarmId: string,
      metric: cloudwatch.IMetric,
      options: cloudwatch.CreateAlarmOptions,
    ): void => {
      new cloudwatch.Alarm(this, alarmId, { metric, ...options }).addAlarmAction(
        new cloudwatchActions.SnsAction(data.alertsTopic),
      );
    };
    const alarms = (
      prefix: string,
      group: elbv2.ApplicationTargetGroup,
      serverErrors: string,
      unhealthy: string,
    ): void => {
      alarm(
        `${prefix}ServerErrorsAlarm`,
        group.metrics.httpCodeTarget(elbv2.HttpCodeTarget.TARGET_5XX_COUNT, {
          period: Duration.minutes(5),
          statistic: 'Sum',
        }),
        {
          alarmDescription: serverErrors,
          threshold: 10,
          evaluationPeriods: 1,
          treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
        },
      );
      alarm(
        `${prefix}UnhealthyAlarm`,
        group.metrics.unhealthyHostCount({ period: Duration.minutes(1) }),
        {
          alarmDescription: unhealthy,
          threshold: 1,
          evaluationPeriods: 5,
          treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
        },
      );
    };
    alarms(
      'Api',
      apiTargets,
      'The API answered 5xx ten times or more in five minutes',
      'An API task failed its health check for five minutes',
    );
    alarms(
      'Web',
      webTargets,
      'The web app answered 5xx ten times or more in five minutes',
      'A web task failed its health check for five minutes',
    );

    if (metabaseTargets !== undefined) {
      alarm(
        'MetabaseUnhealthyAlarm',
        metabaseTargets.metrics.unhealthyHostCount({ period: Duration.minutes(1) }),
        {
          alarmDescription: 'Metabase failed its health check for ten minutes',
          threshold: 1,
          evaluationPeriods: 10,
          treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
        },
      );
    }

    new CfnOutput(this, 'ApiUrl', { value: this.apiUrl });
    new CfnOutput(this, 'WebUrl', { value: this.webUrl });
    new CfnOutput(this, 'LoadBalancerDnsName', { value: loadBalancer.loadBalancerDnsName });
    if (config.metabase !== undefined) {
      new CfnOutput(this, 'MetabaseUrl', { value: `https://${config.metabase.hostName}` });
    }
  }

  /**
   * Metabase for the owner metrics (architecture doc, "Analytics" and "Infrastructure"): one task
   * in the app subnets with a security group that admits only the load balancer, its settings in
   * the `metabase` database on the primary (verify-full TLS), its own keys and the `metabase`
   * role's password from Secrets Manager. The load balancer answers its host name only after the
   * staff gate (`staffGate`), and Metabase asks for its own sign-in after that. Its telemetry,
   * update checks, public links, X-rays and AI features are off. The questions and the dashboard
   * come from apps/metabase, provisioned through an ECS Exec port forward (apps/metabase/README.md).
   */
  private metabase(
    config: EnvironmentConfig,
    metabase: MetabaseConfig,
    props: AppStackProps,
    listener: elbv2.ApplicationListener,
    logging: ecs.LogDriver,
    image: ecs.ContainerImage,
  ): { service: ecs.FargateService; targets: elbv2.ApplicationTargetGroup } {
    const { network, data } = props;
    const securityGroup = network.metabaseSecurityGroup;
    const keys = data.metabaseKeys;
    if (securityGroup === undefined || keys === undefined) {
      throw new Error(
        'Metabase needs its security group and keys from the network and data stacks',
      );
    }
    const host = data.database.instanceEndpoint.hostname;
    const port = data.database.dbInstanceEndpointPort;
    const task = new ecs.FargateTaskDefinition(this, 'MetabaseTask', {
      family: `vet-${config.name}-metabase`,
      cpu: METABASE_SIZE.cpu,
      memoryLimitMiB: METABASE_SIZE.memoryMiB,
      runtimePlatform: runtimePlatform(config),
    });
    task.addContainer('metabase', {
      image,
      portMappings: [{ containerPort: CONTAINER_PORT }],
      environment: {
        MB_DB_TYPE: 'postgres',
        MB_DB_CONNECTION_URI: `postgres://${host}:${port}/metabase?sslmode=verify-full&sslrootcert=${METABASE_RDS_CA}`,
        MB_DB_USER: 'metabase',
        MB_JETTY_PORT: String(CONTAINER_PORT),
        MB_SITE_URL: `https://${metabase.hostName}`,
        MB_REPORT_TIMEZONE: 'Africa/Cairo',
        MB_ANON_TRACKING_ENABLED: 'false',
        MB_CHECK_FOR_UPDATES: 'false',
        MB_ENABLE_PUBLIC_SHARING: 'false',
        MB_ENABLE_EMBEDDING: 'false',
        MB_ENABLE_XRAYS: 'false',
        MB_SHOW_HOMEPAGE_XRAYS: 'false',
        MB_AI_FEATURES_ENABLED: 'false',
        MB_METABOT_ENABLED: 'false',
        MB_MCP_ENABLED: 'false',
        MB_LOAD_SAMPLE_CONTENT: 'false',
        MB_PASSWORD_COMPLEXITY: 'strong',
        MB_PASSWORD_LENGTH: '12',
        // A Metabase session ends with the browser and after 12 hours at most.
        MB_SESSION_COOKIES: 'true',
        MAX_SESSION_AGE: '720',
        MB_GOOGLE_AUTH_ENABLED: 'true',
        MB_GOOGLE_AUTH_CLIENT_ID: metabase.googleClientId,
        ...(metabase.staffDomain !== undefined && {
          MB_GOOGLE_AUTH_AUTO_CREATE_ACCOUNTS_DOMAIN: metabase.staffDomain,
        }),
        MB_COLORIZE_LOGS: 'false',
        MB_EMOJI_IN_LOGS: 'false',
        JAVA_OPTS: '-XX:MaxRAMPercentage=70 -XX:+ExitOnOutOfMemoryError',
      },
      secrets: {
        MB_DB_PASS: ecs.Secret.fromSecretsManager(data.metabaseSecret),
        MB_ENCRYPTION_SECRET_KEY: ecs.Secret.fromSecretsManager(keys.encryption),
        MB_SESSION_SECRET_KEY: ecs.Secret.fromSecretsManager(keys.session),
      },
      logging,
    });
    const service = new ecs.FargateService(this, 'MetabaseService', {
      serviceName: `vet-${config.name}-metabase`,
      cluster: network.cluster,
      taskDefinition: task,
      desiredCount: METABASE_SIZE.desiredCount,
      securityGroups: [securityGroup],
      vpcSubnets: { subnetGroupName: 'app' },
      circuitBreaker: { enable: true, rollback: true },
      // One version at a time: a new Metabase migrates its settings database before it serves,
      // and the old one must not run against the migrated schema. Staff wait a few minutes.
      minHealthyPercent: 0,
      maxHealthyPercent: 100,
      // Its first start migrates the settings database, which takes minutes.
      healthCheckGracePeriod: Duration.minutes(10),
      // The port forward that provisioning goes through (apps/metabase/README.md).
      enableExecuteCommand: true,
    });
    const targets = new elbv2.ApplicationTargetGroup(this, 'MetabaseTargets', {
      vpc: network.vpc,
      port: CONTAINER_PORT,
      protocol: elbv2.ApplicationProtocol.HTTP,
      targets: [service],
      deregistrationDelay: Duration.seconds(15),
      healthCheck: {
        path: '/api/health',
        interval: Duration.seconds(30),
        timeout: Duration.seconds(10),
        healthyThresholdCount: 2,
        unhealthyThresholdCount: 5,
      },
    });
    const gate = this.staffGate(config, metabase);
    listener.addAction('Metabase', {
      priority: 12,
      conditions: [elbv2.ListenerCondition.hostHeaders([metabase.hostName])],
      action: new elbv2Actions.AuthenticateCognitoAction({
        userPool: gate.userPool,
        userPoolClient: gate.client,
        userPoolDomain: gate.domain,
        scope: 'openid email',
        sessionCookieName: 'vet-staff-sign-in',
        sessionTimeout: Duration.hours(12),
        onUnauthenticatedRequest: elbv2.UnauthenticatedAction.AUTHENTICATE,
        // Straight on to Google: Cognito's own sign-in page never shows.
        authenticationRequestExtraParams: { identity_provider: 'Google' },
        next: elbv2.ListenerAction.forward([targets]),
      }),
    });
    return { service, targets };
  }

  /**
   * The staff gate in front of Metabase: a Cognito user pool (Lite plan) whose only way in is
   * Google, and a function (`src/staff-gate.ts`) that Cognito runs before it makes a user of a
   * Google account and before every sign-in gets its tokens. It admits a checked address that is
   * the owner's or another listed staff address or, once a Workspace domain is set, an account that
   * Workspace manages for it (Google's `hd` claim, mapped to `custom:hd`); the addresses travel as
   * SHA-256 hashes. Anyone else gets the load balancer's 401. The pool keeps
   * no passwords and sends no mail, and nobody signs up to it: a user is a Google account the gate
   * let through once. Google's client secret is a Secrets Manager dynamic reference, which
   * CloudFormation resolves at deploy time, so the template never holds it.
   */
  private staffGate(
    config: EnvironmentConfig,
    metabase: MetabaseConfig,
  ): {
    userPool: cognito.UserPool;
    client: cognito.UserPoolClient;
    domain: cognito.UserPoolDomain;
  } {
    const gate = new lambda.Function(this, 'StaffGate', {
      functionName: `vet-${config.name}-staff-gate`,
      description: 'Admits only staff Google accounts to Metabase (apps/infra/src/staff-gate.ts)',
      runtime: lambda.Runtime.NODEJS_26_X,
      architecture: lambda.Architecture.ARM_64,
      handler: 'index.handler',
      code: lambda.Code.fromInline(STAFF_GATE_SOURCE),
      memorySize: 128,
      // Cognito waits five seconds for a trigger.
      timeout: Duration.seconds(5),
      environment: {
        STAFF_EMAIL_SHA256: [metabase.adminEmail, ...metabase.staffEmails]
          .map(staffEmailHash)
          .join(','),
        ...(metabase.staffDomain !== undefined && { STAFF_DOMAIN: metabase.staffDomain }),
      },
      logGroup: new logs.LogGroup(this, 'StaffGateLogs', {
        logGroupName: `/vet/${config.name}/staff-gate`,
        retention: logRetention(config.logRetentionDays),
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });
    const userPool = new cognito.UserPool(this, 'StaffUserPool', {
      userPoolName: `vet-${config.name}-staff`,
      featurePlan: cognito.FeaturePlan.LITE,
      selfSignUpEnabled: false,
      accountRecovery: cognito.AccountRecovery.NONE,
      lambdaTriggers: { preSignUp: gate, preTokenGeneration: gate },
      // Google's hd claim: the Workspace domain that manages the account, absent for a personal
      // one. Mutable, since Cognito writes mapped attributes again at every sign-in.
      customAttributes: { hd: new cognito.StringAttribute({ mutable: true, maxLen: 253 }) },
      // It holds nothing to keep: the next sign-in makes a staff member's user again.
      removalPolicy: RemovalPolicy.DESTROY,
    });
    const google = new cognito.UserPoolIdentityProviderGoogle(this, 'StaffGoogle', {
      userPool,
      clientId: metabase.googleClientId,
      clientSecretValue: SecretValue.secretsManager(metabase.googleClientSecretName),
      scopes: ['openid', 'email'],
      attributeMapping: {
        email: cognito.ProviderAttribute.GOOGLE_EMAIL,
        emailVerified: cognito.ProviderAttribute.GOOGLE_EMAIL_VERIFIED,
        custom: { 'custom:hd': cognito.ProviderAttribute.other('hd') },
      },
    });
    // A prefix on Cognito's own domain (no certificate, no DNS record), unique to this host name.
    const suffix = createHash('sha256').update(metabase.hostName).digest('hex').slice(0, 8);
    const domain = userPool.addDomain('StaffSignIn', {
      cognitoDomain: { domainPrefix: `vet-${config.name}-staff-${suffix}` },
    });
    const client = userPool.addClient('MetabaseGate', {
      userPoolClientName: 'metabase-load-balancer',
      // The load balancer exchanges the code with this secret, which it reads from Cognito itself.
      generateSecret: true,
      oAuth: {
        flows: { authorizationCodeGrant: true },
        scopes: [cognito.OAuthScope.OPENID, cognito.OAuthScope.EMAIL],
        callbackUrls: [`https://${metabase.hostName}/oauth2/idpresponse`],
      },
      supportedIdentityProviders: [cognito.UserPoolClientIdentityProvider.GOOGLE],
      preventUserExistenceErrors: true,
    });
    client.node.addDependency(google);
    new CfnOutput(this, 'MetabaseGoogleRedirectUri', {
      description: 'An authorized redirect URI of the Google OAuth client staff sign in with',
      value: `${domain.baseUrl()}/oauth2/idpresponse`,
    });
    return { userPool, client, domain };
  }
}
