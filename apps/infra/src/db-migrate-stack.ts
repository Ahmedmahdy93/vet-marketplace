import {
  aws_ecr as ecr,
  aws_ecs as ecs,
  aws_logs as logs,
  CfnOutput,
  RemovalPolicy,
  Stack,
  type StackProps,
} from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import type { EnvironmentConfig } from './config.js';
import type { DataStack } from './data-stack.js';
import type { NetworkStack } from './network-stack.js';
import { logRetention } from './retention.js';

export interface DbMigrateStackProps extends StackProps {
  readonly config: EnvironmentConfig;
  readonly network: NetworkStack;
  readonly data: DataStack;
}

export function runtimePlatform(config: EnvironmentConfig): ecs.RuntimePlatform {
  return {
    operatingSystemFamily: ecs.OperatingSystemFamily.LINUX,
    cpuArchitecture:
      config.cpuArchitecture === 'arm64' ? ecs.CpuArchitecture.ARM64 : ecs.CpuArchitecture.X86_64,
  };
}

/**
 * The one-off migration tasks (see "Deploys on ECS" in the architecture doc): db-bootstrap runs
 * as the RDS master and is the only task that reads its secret (and sets the passwords of
 * `migrator`, `app` and `metabase` from theirs); db-migrate runs every module's changelog as
 * `migrator`. The deploy script runs them between the Data and App deploys.
 */
export class DbMigrateStack extends Stack {
  readonly bootstrapTask: ecs.FargateTaskDefinition;
  readonly migrateTask: ecs.FargateTaskDefinition;

  constructor(scope: Construct, id: string, props: DbMigrateStackProps) {
    super(scope, id, props);
    const { config, network, data } = props;

    const image = ecs.ContainerImage.fromEcrRepository(
      ecr.Repository.fromRepositoryName(this, 'Repository', 'vet/db-migrate'),
      config.imageTag,
    );
    const environment = {
      DB_HOST: data.database.instanceEndpoint.hostname,
      DB_PORT: data.database.dbInstanceEndpointPort,
      DB_NAME: 'vet',
      DB_SSL_MODE: 'verify-full',
      DB_SSL_ROOT_CERT: '/changelogs/rds-global-bundle.pem',
      LIQUIBASE_LOG_LEVEL: 'info',
    };

    const task = (
      name: 'db-bootstrap' | 'db-migrate',
      command: string,
      secrets: Record<string, ecs.Secret>,
    ): ecs.FargateTaskDefinition => {
      const definition = new ecs.FargateTaskDefinition(this, `${name}Task`, {
        family: `vet-${config.name}-${name}`,
        cpu: 256,
        memoryLimitMiB: 512,
        runtimePlatform: runtimePlatform(config),
      });
      definition.addContainer(name, {
        image,
        entryPoint: ['node'],
        command: ['bin/db.js', command],
        environment,
        secrets,
        logging: ecs.LogDrivers.awsLogs({
          streamPrefix: name,
          logGroup: new logs.LogGroup(this, `${name}Logs`, {
            logGroupName: `/vet/${config.name}/${name}`,
            retention: logRetention(config.logRetentionDays),
            removalPolicy: RemovalPolicy.DESTROY,
          }),
        }),
      });
      return definition;
    };

    this.bootstrapTask = task('db-bootstrap', 'bootstrap', {
      DB_MASTER_USER: ecs.Secret.fromSecretsManager(data.masterSecret, 'username'),
      DB_MASTER_PASSWORD: ecs.Secret.fromSecretsManager(data.masterSecret, 'password'),
      DB_MIGRATOR_PASSWORD: ecs.Secret.fromSecretsManager(data.migratorSecret),
      DB_APP_PASSWORD: ecs.Secret.fromSecretsManager(data.appSecret),
      DB_METABASE_PASSWORD: ecs.Secret.fromSecretsManager(data.metabaseSecret),
    });
    this.migrateTask = task('db-migrate', 'migrate-modules', {
      DB_MIGRATOR_PASSWORD: ecs.Secret.fromSecretsManager(data.migratorSecret),
    });

    new CfnOutput(this, 'ClusterArn', { value: network.cluster.clusterArn });
    new CfnOutput(this, 'SubnetIds', {
      value: network.vpc.selectSubnets({ subnetGroupName: 'app' }).subnetIds.join(','),
    });
    new CfnOutput(this, 'SecurityGroupId', { value: network.appSecurityGroup.securityGroupId });
    new CfnOutput(this, 'BootstrapTaskDefinitionArn', {
      value: this.bootstrapTask.taskDefinitionArn,
    });
    new CfnOutput(this, 'MigrateTaskDefinitionArn', { value: this.migrateTask.taskDefinitionArn });
  }
}
