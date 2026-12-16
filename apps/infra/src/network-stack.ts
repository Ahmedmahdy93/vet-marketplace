import { aws_ec2 as ec2, aws_ecs as ecs, CfnOutput, Fn, Stack, type StackProps } from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import type { EnvironmentConfig } from './config.js';

export interface NetworkStackProps extends StackProps {
  readonly config: EnvironmentConfig;
}

/** AWS's list of the addresses CloudFront connects to origins from, kept by AWS per Region. */
const CLOUDFRONT_ORIGIN_FACING_PREFIX_LIST = 'com.amazonaws.global.cloudfront.origin-facing';

/**
 * The VPC of one environment: public subnets for the load balancer, private ones with NAT for
 * the services and the migration tasks, isolated ones for the database and Redis. Security groups
 * say who talks to whom; the ECS cluster is the compute the other stacks put tasks on. The NAT
 * addresses are fixed, so partners can allow them and the load balancer can let the environment's
 * own tasks in once it only answers CloudFront.
 */
export class NetworkStack extends Stack {
  readonly vpc: ec2.Vpc;
  readonly cluster: ecs.Cluster;
  readonly loadBalancerSecurityGroup: ec2.SecurityGroup;
  readonly appSecurityGroup: ec2.SecurityGroup;
  readonly databaseSecurityGroup: ec2.SecurityGroup;
  readonly redisSecurityGroup: ec2.SecurityGroup;
  /** Metabase, where the environment runs it: its port from the load balancer only. */
  readonly metabaseSecurityGroup: ec2.SecurityGroup | undefined;
  /** The public addresses everything in the app subnets goes out through. */
  readonly natAddresses: readonly string[];

  constructor(scope: Construct, id: string, props: NetworkStackProps) {
    super(scope, id, props);
    const { config } = props;

    const natAddresses = Array.from(
      { length: config.natGateways },
      (_, index) => new ec2.CfnEIP(this, `NatAddress${String(index + 1)}`, { domain: 'vpc' }),
    );
    this.natAddresses = natAddresses.map((address) => address.attrPublicIp);
    this.vpc = new ec2.Vpc(this, 'Vpc', {
      vpcName: `vet-${config.name}`,
      ipAddresses: ec2.IpAddresses.cidr('10.40.0.0/16'),
      maxAzs: 2,
      natGateways: config.natGateways,
      natGatewayProvider: ec2.NatProvider.gateway({
        eipAllocationIds: natAddresses.map((address) => address.attrAllocationId),
      }),
      subnetConfiguration: [
        { name: 'public', subnetType: ec2.SubnetType.PUBLIC, cidrMask: 24 },
        { name: 'app', subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS, cidrMask: 24 },
        { name: 'data', subnetType: ec2.SubnetType.PRIVATE_ISOLATED, cidrMask: 24 },
      ],
      // Uploads and image layers reach S3 without the NAT gateway.
      gatewayEndpoints: { S3: { service: ec2.GatewayVpcEndpointAwsService.S3 } },
    });

    if (config.domain === undefined) {
      // Until the environment has host names, the load balancer is the front door itself.
      this.loadBalancerSecurityGroup = new ec2.SecurityGroup(this, 'LoadBalancerSecurityGroup', {
        vpc: this.vpc,
        description: 'The load balancer: HTTP and HTTPS from anywhere',
      });
      this.loadBalancerSecurityGroup.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(80));
      this.loadBalancerSecurityGroup.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(443));
    } else {
      // With a domain, CloudFront is the front door (the edge stack): the load balancer answers
      // CloudFront and the web app, which calls the API on the load balancer's own name and
      // reaches it through the NAT addresses. Nothing else gets past the firewall this way.
      this.loadBalancerSecurityGroup = new ec2.SecurityGroup(this, 'LoadBalancerSecurityGroup', {
        vpc: this.vpc,
        description: 'The load balancer: HTTPS from CloudFront and from the NAT addresses',
      });
      const cloudFront = ec2.PrefixList.fromLookup(this, 'CloudFrontOriginFacing', {
        prefixListName: CLOUDFRONT_ORIGIN_FACING_PREFIX_LIST,
      });
      this.loadBalancerSecurityGroup.addIngressRule(
        ec2.Peer.prefixList(cloudFront.prefixListId),
        ec2.Port.tcp(443),
        'HTTPS from CloudFront',
      );
      for (const [index, address] of this.natAddresses.entries()) {
        this.loadBalancerSecurityGroup.addIngressRule(
          ec2.Peer.ipv4(`${address}/32`),
          ec2.Port.tcp(443),
          `HTTPS from NAT gateway ${String(index + 1)}: the web app calling the API`,
        );
      }
    }

    this.appSecurityGroup = new ec2.SecurityGroup(this, 'AppSecurityGroup', {
      vpc: this.vpc,
      description: 'API, web, worker and migration tasks',
    });
    this.appSecurityGroup.addIngressRule(
      this.loadBalancerSecurityGroup,
      ec2.Port.tcp(3000),
      'API and web from the load balancer',
    );

    this.databaseSecurityGroup = new ec2.SecurityGroup(this, 'DatabaseSecurityGroup', {
      vpc: this.vpc,
      description: 'PostgreSQL from the app tasks only',
      allowAllOutbound: false,
    });
    this.databaseSecurityGroup.addIngressRule(this.appSecurityGroup, ec2.Port.tcp(5432));

    if (config.metabase !== undefined) {
      this.metabaseSecurityGroup = new ec2.SecurityGroup(this, 'MetabaseSecurityGroup', {
        vpc: this.vpc,
        description: 'Metabase: its port from the load balancer only',
      });
      this.metabaseSecurityGroup.addIngressRule(
        this.loadBalancerSecurityGroup,
        ec2.Port.tcp(3000),
        'Metabase from the load balancer, after the staff sign-in',
      );
      // Its settings database on the primary, and the reports on the replica.
      this.databaseSecurityGroup.addIngressRule(
        this.metabaseSecurityGroup,
        ec2.Port.tcp(5432),
        'PostgreSQL from Metabase',
      );
    }

    this.redisSecurityGroup = new ec2.SecurityGroup(this, 'RedisSecurityGroup', {
      vpc: this.vpc,
      description: 'Redis from the app tasks only',
      allowAllOutbound: false,
    });
    this.redisSecurityGroup.addIngressRule(this.appSecurityGroup, ec2.Port.tcp(6379));

    this.cluster = new ecs.Cluster(this, 'Cluster', {
      vpc: this.vpc,
      clusterName: `vet-${config.name}`,
      containerInsightsV2: ecs.ContainerInsights.DISABLED,
    });

    new CfnOutput(this, 'NatAddresses', { value: Fn.join(',', [...this.natAddresses]) });
  }
}
