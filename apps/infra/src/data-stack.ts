import {
  aws_cloudwatch as cloudwatch,
  aws_cloudwatch_actions as cloudwatchActions,
  aws_ec2 as ec2,
  aws_elasticache as elasticache,
  aws_iam as iam,
  aws_rds as rds,
  aws_s3 as s3,
  aws_secretsmanager as secretsmanager,
  aws_sns as sns,
  aws_sns_subscriptions as subscriptions,
  CfnOutput,
  Duration,
  RemovalPolicy,
  SecretValue,
  Stack,
  type StackProps,
} from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import { type EnvironmentConfig, PUBLIC_FILES_PREFIX, uploadsBucketName } from './config.js';
import type { NetworkStack } from './network-stack.js';
import { logRetention } from './retention.js';

export interface DataStackProps extends StackProps {
  readonly config: EnvironmentConfig;
  readonly network: NetworkStack;
}

const INSTANCE_SIZES = {
  micro: ec2.InstanceSize.MICRO,
  small: ec2.InstanceSize.SMALL,
  medium: ec2.InstanceSize.MEDIUM,
} as const;

/**
 * What keeps state: PostgreSQL 18 on RDS (and, in production, its read replica for reports),
 * Redis on ElastiCache (noeviction, as BullMQ needs), the uploads bucket, the secrets each process
 * reads, and the alerts topic. Nothing here knows the image tag, so a deploy of the services never
 * touches it.
 */
export class DataStack extends Stack {
  readonly database: rds.DatabaseInstance;
  /** Where reports read (the store reports and Metabase), in production; elsewhere the primary. */
  readonly replica: rds.DatabaseInstanceReadReplica | undefined;
  /** The RDS master: only the bootstrap task reads it. */
  readonly masterSecret: secretsmanager.ISecret;
  readonly migratorSecret: secretsmanager.Secret;
  readonly appSecret: secretsmanager.Secret;
  /** The `metabase` role's password: the bootstrap task sets it, Metabase signs in with it. */
  readonly metabaseSecret: secretsmanager.Secret;
  /** Metabase's own keys, where it runs: one encrypts what it stores, one signs its sessions. */
  readonly metabaseKeys:
    { encryption: secretsmanager.Secret; session: secretsmanager.Secret } | undefined;
  readonly authTokenSecret: secretsmanager.Secret;
  readonly redisUrlSecret: secretsmanager.Secret;
  readonly uploadsBucket: s3.Bucket;
  readonly alertsTopic: sns.Topic;

  constructor(scope: Construct, id: string, props: DataStackProps) {
    super(scope, id, props);
    const { config, network } = props;
    const prefix = `vet/${config.name}`;

    this.alertsTopic = new sns.Topic(this, 'Alerts', { topicName: `vet-${config.name}-alerts` });
    if (config.alertEmail !== undefined) {
      this.alertsTopic.addSubscription(new subscriptions.EmailSubscription(config.alertEmail));
    }

    const password = (id: string, name: string, length = 32): secretsmanager.Secret =>
      new secretsmanager.Secret(this, id, {
        secretName: `${prefix}/${name}`,
        description: `vet ${config.name}: ${name}`,
        generateSecretString: { passwordLength: length, excludePunctuation: true },
      });
    this.migratorSecret = password('MigratorSecret', 'db-migrator');
    this.appSecret = password('AppSecret', 'db-app');
    // Every environment has the role (the bootstrap changelog makes it); only production runs
    // Metabase, but one bootstrap task for both keeps the environments alike.
    this.metabaseSecret = password('MetabaseSecret', 'db-metabase');
    this.metabaseKeys =
      config.metabase === undefined
        ? undefined
        : {
            // Losing it means entering the reports connection again; rotating it is a Metabase
            // command, never a new secret value (apps/metabase/README.md).
            encryption: password('MetabaseEncryptionKey', 'metabase-encryption-key', 64),
            session: password('MetabaseSessionKey', 'metabase-session-key', 64),
          };
    this.authTokenSecret = password('AuthTokenSecret', 'auth-token-secret', 64);

    this.database = new rds.DatabaseInstance(this, 'Database', {
      instanceIdentifier: `vet-${config.name}`,
      engine: rds.DatabaseInstanceEngine.postgres({
        version: rds.PostgresEngineVersion.of('18', '18'),
      }),
      instanceType: ec2.InstanceType.of(
        ec2.InstanceClass.T4G,
        INSTANCE_SIZES[config.database.instanceSize],
      ),
      vpc: network.vpc,
      vpcSubnets: { subnetGroupName: 'data' },
      securityGroups: [network.databaseSecurityGroup],
      databaseName: 'vet',
      credentials: rds.Credentials.fromGeneratedSecret('postgres', {
        secretName: `${prefix}/db-master`,
      }),
      allocatedStorage: config.database.storageGb,
      maxAllocatedStorage: config.database.maxStorageGb,
      storageType: rds.StorageType.GP3,
      storageEncrypted: true,
      multiAz: config.database.multiAz,
      backupRetention: Duration.days(config.database.backupDays),
      // 02:00 to 02:30 Cairo for backups, then maintenance early on Friday, the weekend in Egypt.
      preferredBackupWindow: '00:00-00:30',
      preferredMaintenanceWindow: 'fri:01:00-fri:02:00',
      deletionProtection: config.database.deletionProtection,
      removalPolicy: config.database.deletionProtection
        ? RemovalPolicy.RETAIN
        : RemovalPolicy.SNAPSHOT,
      enablePerformanceInsights: config.database.performanceInsights,
      cloudwatchLogsExports: ['postgresql'],
      cloudwatchLogsRetention: logRetention(config.logRetentionDays),
      autoMinorVersionUpgrade: true,
      copyTagsToSnapshot: true,
    });
    // The replica the store reports and Metabase read (architecture doc, "Analytics"): the same
    // class as the primary in one zone, holding nothing the primary does not, so it is replaced
    // rather than kept. hot_standby_feedback keeps the primary from cleaning up rows a running
    // report still reads, so fewer reports are cancelled by replication.
    if (config.database.readReplica) {
      const replica = new rds.DatabaseInstanceReadReplica(this, 'Replica', {
        instanceIdentifier: `vet-${config.name}-replica`,
        sourceDatabaseInstance: this.database,
        instanceType: ec2.InstanceType.of(
          ec2.InstanceClass.T4G,
          INSTANCE_SIZES[config.database.instanceSize],
        ),
        vpc: network.vpc,
        vpcSubnets: { subnetGroupName: 'data' },
        securityGroups: [network.databaseSecurityGroup],
        parameterGroup: new rds.ParameterGroup(this, 'ReplicaParameters', {
          engine: rds.DatabaseInstanceEngine.postgres({
            version: rds.PostgresEngineVersion.of('18', '18'),
          }),
          description: 'Read replica: tell the primary which rows running reports still read',
          parameters: { hot_standby_feedback: '1' },
        }),
        multiAz: false,
        storageType: rds.StorageType.GP3,
        maxAllocatedStorage: config.database.maxStorageGb,
        preferredMaintenanceWindow: 'fri:01:00-fri:02:00',
        deletionProtection: false,
        removalPolicy: RemovalPolicy.DESTROY,
        enablePerformanceInsights: config.database.performanceInsights,
        cloudwatchLogsExports: ['postgresql'],
        cloudwatchLogsRetention: logRetention(config.logRetentionDays),
        autoMinorVersionUpgrade: true,
      });
      this.replica = replica;
    }
    const masterSecret = this.database.secret;
    if (masterSecret === undefined) throw new Error('The database has no generated secret');
    this.masterSecret = masterSecret;

    const alarm = (
      id: string,
      metric: cloudwatch.Metric,
      options: cloudwatch.CreateAlarmOptions,
    ) => {
      new cloudwatch.Alarm(this, id, { metric, ...options }).addAlarmAction(
        new cloudwatchActions.SnsAction(this.alertsTopic),
      );
    };
    alarm('DatabaseCpuAlarm', this.database.metricCPUUtilization({ period: Duration.minutes(5) }), {
      alarmDescription: 'Database CPU over 80% for 15 minutes',
      threshold: 80,
      evaluationPeriods: 3,
    });
    alarm(
      'DatabaseStorageAlarm',
      this.database.metricFreeStorageSpace({ period: Duration.minutes(5) }),
      {
        alarmDescription: 'Database free storage under 2 GiB',
        threshold: 2 * 1024 * 1024 * 1024,
        evaluationPeriods: 1,
        comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
      },
    );

    if (this.replica !== undefined) {
      alarm(
        'ReplicaLagAlarm',
        this.replica.metric('ReplicaLag', { period: Duration.minutes(5), statistic: 'Maximum' }),
        {
          alarmDescription: 'Read replica more than five minutes behind for 15 minutes',
          threshold: 300,
          evaluationPeriods: 3,
          treatMissingData: cloudwatch.TreatMissingData.BREACHING,
        },
      );
    }

    const redisSubnets = new elasticache.CfnSubnetGroup(this, 'RedisSubnetGroup', {
      cacheSubnetGroupName: `vet-${config.name}-redis`,
      description: `vet ${config.name} Redis subnets`,
      subnetIds: network.vpc.selectSubnets({ subnetGroupName: 'data' }).subnetIds,
    });
    const redisParameters = new elasticache.CfnParameterGroup(this, 'RedisParameterGroup', {
      cacheParameterGroupFamily: 'redis7',
      description: 'BullMQ needs noeviction: a full Redis refuses writes instead of dropping jobs',
      properties: { 'maxmemory-policy': 'noeviction' },
    });
    const redisToken = password('RedisToken', 'redis-token', 48);
    const redis = new elasticache.CfnReplicationGroup(this, 'Redis', {
      replicationGroupId: `vet-${config.name}`,
      replicationGroupDescription: `vet ${config.name}: jobs, events and cache`,
      engine: 'redis',
      engineVersion: '7.1',
      cacheNodeType: config.redis.nodeType,
      numCacheClusters: 1,
      automaticFailoverEnabled: false,
      multiAzEnabled: false,
      cacheSubnetGroupName: redisSubnets.ref,
      cacheParameterGroupName: redisParameters.ref,
      securityGroupIds: [network.redisSecurityGroup.securityGroupId],
      transitEncryptionEnabled: true,
      transitEncryptionMode: 'required',
      atRestEncryptionEnabled: true,
      authToken: redisToken.secretValue.unsafeUnwrap(),
      autoMinorVersionUpgrade: true,
      snapshotRetentionLimit: config.redis.snapshotDays,
      preferredMaintenanceWindow: 'fri:02:00-fri:03:00',
    });
    redis.addResourceDependency(redisSubnets);
    // The processes read one URL; the token and the endpoint stay inside Secrets Manager.
    this.redisUrlSecret = new secretsmanager.Secret(this, 'RedisUrlSecret', {
      secretName: `${prefix}/redis-url`,
      description: `vet ${config.name}: REDIS_URL with the auth token`,
      secretStringValue: SecretValue.unsafePlainText(
        `rediss://:${redisToken.secretValue.unsafeUnwrap()}@${redis.attrPrimaryEndPointAddress}:${redis.attrPrimaryEndPointPort}`,
      ),
    });

    this.uploadsBucket = new s3.Bucket(this, 'UploadsBucket', {
      bucketName: uploadsBucketName(config.name, this.account),
      versioned: true,
      encryption: s3.BucketEncryption.S3_MANAGED,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      objectOwnership: s3.ObjectOwnership.BUCKET_OWNER_ENFORCED,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.RETAIN,
      cors: [
        {
          allowedMethods: [s3.HttpMethods.GET, s3.HttpMethods.POST],
          allowedOrigins: [...config.webOrigins],
          allowedHeaders: ['*'],
          maxAge: 300,
        },
      ],
      lifecycleRules: [
        {
          abortIncompleteMultipartUploadAfter: Duration.days(7),
          noncurrentVersionExpiration: Duration.days(30),
        },
      ],
    });

    // CloudFront (the edge stack, in us-east-1) serves the public prefix through an origin access
    // control. The grant names this account's distributions rather than one of them, because the
    // distribution's id lives in another Region; every other prefix stays private.
    this.uploadsBucket.addToResourcePolicy(
      new iam.PolicyStatement({
        sid: 'CloudFrontPublicFiles',
        principals: [new iam.ServicePrincipal('cloudfront.amazonaws.com')],
        actions: ['s3:GetObject'],
        resources: [this.uploadsBucket.arnForObjects(`${PUBLIC_FILES_PREFIX}/*`)],
        conditions: {
          ArnLike: { 'AWS:SourceArn': `arn:aws:cloudfront::${this.account}:distribution/*` },
        },
      }),
    );

    new CfnOutput(this, 'DatabaseEndpoint', { value: this.database.instanceEndpoint.hostname });
    if (this.replica !== undefined) {
      new CfnOutput(this, 'ReplicaEndpoint', { value: this.replica.instanceEndpoint.hostname });
    }
    new CfnOutput(this, 'UploadsBucketName', { value: this.uploadsBucket.bucketName });
    new CfnOutput(this, 'AlertsTopicArn', { value: this.alertsTopic.topicArn });
  }
}
