import {
  aws_certificatemanager as acm,
  aws_cloudwatch as cloudwatch,
  aws_cloudwatch_actions as cloudwatchActions,
  aws_ecr as ecr,
  aws_ecs as ecs,
  aws_elasticloadbalancingv2 as elbv2,
  aws_logs as logs,
  aws_route53 as route53,
  aws_route53_targets as targets,
  aws_secretsmanager as secretsmanager,
  CfnOutput,
  Duration,
  RemovalPolicy,
  Stack,
  type StackProps,
} from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import type { EnvironmentConfig } from './config.js';
import type { DataStack } from './data-stack.js';
import { runtimePlatform } from './db-migrate-stack.js';
import type { NetworkStack } from './network-stack.js';
import { logRetention } from './retention.js';

export interface AppStackProps extends StackProps {
  readonly config: EnvironmentConfig;
  readonly network: NetworkStack;
  readonly data: DataStack;
}

const API_PORT = 3000;

/**
 * The running services: the API behind the load balancer and the worker, both from the same
 * image, with the ECS circuit breaker rolling a bad deploy back. Everything a process needs
 * arrives as environment variables; secrets are injected by ECS from Secrets Manager.
 */
export class AppStack extends Stack {
  readonly apiService: ecs.FargateService;
  readonly workerService: ecs.FargateService;
  readonly apiUrl: string;

  constructor(scope: Construct, id: string, props: AppStackProps) {
    super(scope, id, props);
    const { config, network, data } = props;

    const image = ecs.ContainerImage.fromEcrRepository(
      ecr.Repository.fromRepositoryName(this, 'Repository', 'vet/api'),
      config.imageTag,
    );
    const environment: Record<string, string> = {
      NODE_ENV: 'production',
      APP_ENV: config.name,
      APP_VERSION: config.imageTag,
      LOG_LEVEL: 'info',
      DB_HOST: data.database.instanceEndpoint.hostname,
      DB_PORT: data.database.dbInstanceEndpointPort,
      DB_NAME: 'vet',
      DB_SSL_CA_FILE: '/app/rds-global-bundle.pem',
      AWS_REGION: this.region,
      S3_BUCKET_UPLOADS: data.uploadsBucket.bucketName,
      JOBS_PREFIX: 'vet',
      SMS_PROVIDER: 'none',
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
    const logGroup = (name: string): logs.LogGroup =>
      new logs.LogGroup(this, `${name}Logs`, {
        logGroupName: `/vet/${config.name}/${name}`,
        retention: logRetention(config.logRetentionDays),
        removalPolicy: RemovalPolicy.DESTROY,
      });

    const apiTask = new ecs.FargateTaskDefinition(this, 'ApiTask', {
      family: `vet-${config.name}-api`,
      cpu: config.api.cpu,
      memoryLimitMiB: config.api.memoryMiB,
      runtimePlatform: runtimePlatform(config),
    });
    apiTask.addContainer('api', {
      image,
      portMappings: [{ containerPort: API_PORT }],
      environment: { ...environment, PORT: String(API_PORT), DB_POOL_MAX: '10' },
      secrets,
      logging: ecs.LogDrivers.awsLogs({ streamPrefix: 'api', logGroup: logGroup('api') }),
    });
    data.uploadsBucket.grantReadWrite(apiTask.taskRole);

    const workerTask = new ecs.FargateTaskDefinition(this, 'WorkerTask', {
      family: `vet-${config.name}-worker`,
      cpu: config.worker.cpu,
      memoryLimitMiB: config.worker.memoryMiB,
      runtimePlatform: runtimePlatform(config),
    });
    workerTask.addContainer('worker', {
      image,
      command: ['node', 'dist/worker.js'],
      environment: { ...environment, DB_POOL_MAX: '5' },
      secrets,
      // The Fargate maximum: a job in flight gets two minutes to finish after SIGTERM.
      stopTimeout: Duration.seconds(120),
      logging: ecs.LogDrivers.awsLogs({ streamPrefix: 'worker', logGroup: logGroup('worker') }),
    });
    data.uploadsBucket.grantReadWrite(workerTask.taskRole);

    this.apiService = new ecs.FargateService(this, 'ApiService', {
      serviceName: `vet-${config.name}-api`,
      cluster: network.cluster,
      taskDefinition: apiTask,
      desiredCount: config.api.desiredCount,
      securityGroups: [network.appSecurityGroup],
      vpcSubnets: { subnetGroupName: 'app' },
      circuitBreaker: { enable: true, rollback: true },
      minHealthyPercent: 100,
      maxHealthyPercent: 200,
      healthCheckGracePeriod: Duration.seconds(60),
      enableExecuteCommand: true,
    });
    this.workerService = new ecs.FargateService(this, 'WorkerService', {
      serviceName: `vet-${config.name}-worker`,
      cluster: network.cluster,
      taskDefinition: workerTask,
      desiredCount: config.worker.desiredCount,
      securityGroups: [network.appSecurityGroup],
      vpcSubnets: { subnetGroupName: 'app' },
      circuitBreaker: { enable: true, rollback: true },
      minHealthyPercent: 100,
      maxHealthyPercent: 200,
      enableExecuteCommand: true,
    });

    const loadBalancer = new elbv2.ApplicationLoadBalancer(this, 'LoadBalancer', {
      loadBalancerName: `vet-${config.name}-api`,
      vpc: network.vpc,
      internetFacing: true,
      securityGroup: network.loadBalancerSecurityGroup,
      vpcSubnets: { subnetGroupName: 'public' },
      dropInvalidHeaderFields: true,
      idleTimeout: Duration.seconds(60),
    });
    let listener: elbv2.ApplicationListener;
    if (config.domain === undefined) {
      // Until the environment has a host name: plain HTTP on the load balancer's own name.
      listener = loadBalancer.addListener('Http', { port: 80, open: false });
      this.apiUrl = `http://${loadBalancer.loadBalancerDnsName}`;
    } else {
      const zone = route53.HostedZone.fromHostedZoneAttributes(this, 'Zone', {
        hostedZoneId: config.domain.hostedZoneId,
        zoneName: config.domain.hostedZoneName,
      });
      const certificate = new acm.Certificate(this, 'ApiCertificate', {
        domainName: config.domain.apiHostName,
        validation: acm.CertificateValidation.fromDns(zone),
      });
      listener = loadBalancer.addListener('Https', {
        port: 443,
        open: false,
        certificates: [certificate],
        sslPolicy: elbv2.SslPolicy.RECOMMENDED_TLS,
      });
      loadBalancer.addListener('HttpRedirect', {
        port: 80,
        open: false,
        defaultAction: elbv2.ListenerAction.redirect({
          protocol: 'HTTPS',
          port: '443',
          permanent: true,
        }),
      });
      new route53.ARecord(this, 'ApiRecord', {
        zone,
        recordName: config.domain.apiHostName,
        target: route53.RecordTarget.fromAlias(new targets.LoadBalancerTarget(loadBalancer)),
      });
      this.apiUrl = `https://${config.domain.apiHostName}`;
    }
    const targetGroup = listener.addTargets('Api', {
      port: API_PORT,
      protocol: elbv2.ApplicationProtocol.HTTP,
      targets: [this.apiService],
      deregistrationDelay: Duration.seconds(15),
      healthCheck: {
        // Shallow on purpose: a database failover must not make ECS replace every task.
        path: '/v1/health',
        interval: Duration.seconds(15),
        timeout: Duration.seconds(5),
        healthyThresholdCount: 2,
        unhealthyThresholdCount: 3,
      },
    });

    const alarm = (
      id: string,
      metric: cloudwatch.IMetric,
      options: cloudwatch.CreateAlarmOptions,
    ): void => {
      new cloudwatch.Alarm(this, id, { metric, ...options }).addAlarmAction(
        new cloudwatchActions.SnsAction(data.alertsTopic),
      );
    };
    alarm(
      'ApiServerErrorsAlarm',
      targetGroup.metrics.httpCodeTarget(elbv2.HttpCodeTarget.TARGET_5XX_COUNT, {
        period: Duration.minutes(5),
        statistic: 'Sum',
      }),
      {
        alarmDescription: 'The API answered 5xx ten times or more in five minutes',
        threshold: 10,
        evaluationPeriods: 1,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      },
    );
    alarm(
      'ApiUnhealthyAlarm',
      targetGroup.metrics.unhealthyHostCount({ period: Duration.minutes(1) }),
      {
        alarmDescription: 'An API task failed its health check for five minutes',
        threshold: 1,
        evaluationPeriods: 5,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      },
    );

    new CfnOutput(this, 'ApiUrl', { value: this.apiUrl });
    new CfnOutput(this, 'LoadBalancerDnsName', { value: loadBalancer.loadBalancerDnsName });
  }
}
