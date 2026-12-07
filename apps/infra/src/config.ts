import type { Node } from 'constructs';

/** The GitHub repository whose Actions may deploy (the OIDC trust in the account stack). */
export const GITHUB_REPOSITORY = 'Ahmedmahdy93/vet-marketplace';

export const ENVIRONMENT_NAMES = ['staging', 'production'] as const;
export type EnvironmentName = (typeof ENVIRONMENT_NAMES)[number];

export interface DomainConfig {
  readonly hostedZoneId: string;
  readonly hostedZoneName: string;
  /** The API's host name inside the zone, such as api.staging.example.com. */
  readonly apiHostName: string;
}

export interface EnvironmentConfig {
  readonly name: EnvironmentName;
  readonly account: string | undefined;
  readonly region: string;
  /** The ECR tag of the API and migration images, the git SHA in CI. */
  readonly imageTag: string;
  /** Alarms and the budget go there. Unset: alarms exist, nobody is mailed. */
  readonly alertEmail: string | undefined;
  /** A Secrets Manager secret holding the Sentry DSN; unset keeps Sentry off. */
  readonly sentryDsnSecretName: string | undefined;
  readonly domain: DomainConfig | undefined;
  /** Origins that may upload to the bucket from a browser. */
  readonly webOrigins: readonly string[];
  readonly natGateways: number;
  readonly cpuArchitecture: 'arm64' | 'x86_64';
  readonly database: {
    readonly instanceSize: 'micro' | 'small' | 'medium';
    readonly multiAz: boolean;
    readonly storageGb: number;
    readonly maxStorageGb: number;
    readonly backupDays: number;
    readonly deletionProtection: boolean;
    readonly performanceInsights: boolean;
  };
  readonly redis: { readonly nodeType: string; readonly snapshotDays: number };
  readonly api: { readonly cpu: number; readonly memoryMiB: number; readonly desiredCount: number };
  readonly worker: {
    readonly cpu: number;
    readonly memoryMiB: number;
    readonly desiredCount: number;
  };
  readonly logRetentionDays: 30 | 90;
}

type Fixed = Omit<
  EnvironmentConfig,
  'account' | 'region' | 'imageTag' | 'alertEmail' | 'sentryDsnSecretName' | 'domain' | 'webOrigins'
> & { readonly webOrigins: readonly string[] };

/**
 * What each environment is made of (see "Infrastructure" in the architecture doc). Staging is a
 * small copy of production without the replica and Metabase; both start on the smallest sizes.
 */
const ENVIRONMENTS: Record<EnvironmentName, Fixed> = {
  staging: {
    name: 'staging',
    // Any origin until the web app has a staging host name; the policy still pins key, type and size.
    webOrigins: ['*'],
    natGateways: 1,
    cpuArchitecture: 'arm64',
    database: {
      instanceSize: 'micro',
      multiAz: false,
      storageGb: 20,
      maxStorageGb: 100,
      backupDays: 7,
      deletionProtection: false,
      performanceInsights: false,
    },
    redis: { nodeType: 'cache.t4g.micro', snapshotDays: 0 },
    api: { cpu: 256, memoryMiB: 512, desiredCount: 1 },
    worker: { cpu: 256, memoryMiB: 512, desiredCount: 1 },
    logRetentionDays: 30,
  },
  production: {
    name: 'production',
    // Set to the real web origins before the first production deploy.
    webOrigins: [],
    natGateways: 2,
    cpuArchitecture: 'arm64',
    database: {
      instanceSize: 'micro',
      multiAz: true,
      storageGb: 20,
      maxStorageGb: 200,
      backupDays: 14,
      deletionProtection: true,
      performanceInsights: false,
    },
    redis: { nodeType: 'cache.t4g.micro', snapshotDays: 1 },
    api: { cpu: 512, memoryMiB: 1024, desiredCount: 1 },
    worker: { cpu: 256, memoryMiB: 512, desiredCount: 1 },
    logRetentionDays: 90,
  },
};

export function isEnvironmentName(value: unknown): value is EnvironmentName {
  return typeof value === 'string' && (ENVIRONMENT_NAMES as readonly string[]).includes(value);
}

function contextString(node: Node, key: string): string | undefined {
  const value: unknown = node.tryGetContext(key);
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/**
 * The fixed shape of the environment plus what only the deploy knows: account, region, image
 * tag, alert email, Sentry secret and domain, all passed as `-c key=value` by the deploy script.
 */
export function environmentConfig(name: EnvironmentName, node: Node): EnvironmentConfig {
  const fixed = ENVIRONMENTS[name];
  const hostedZoneId = contextString(node, 'hostedZoneId');
  const hostedZoneName = contextString(node, 'hostedZoneName');
  const apiHostName = contextString(node, 'apiHostName');
  const domain =
    hostedZoneId !== undefined && hostedZoneName !== undefined && apiHostName !== undefined
      ? { hostedZoneId, hostedZoneName, apiHostName }
      : undefined;
  if (domain === undefined && (hostedZoneId ?? hostedZoneName ?? apiHostName) !== undefined) {
    throw new Error('hostedZoneId, hostedZoneName and apiHostName go together');
  }
  const webOrigins = contextString(node, 'webOrigins');
  return {
    ...fixed,
    account: contextString(node, 'account') ?? process.env.CDK_DEFAULT_ACCOUNT,
    region: contextString(node, 'region') ?? process.env.CDK_DEFAULT_REGION ?? 'me-south-1',
    imageTag: contextString(node, 'imageTag') ?? 'latest',
    alertEmail: contextString(node, 'alertEmail'),
    sentryDsnSecretName: contextString(node, 'sentryDsnSecret'),
    domain,
    webOrigins: webOrigins === undefined ? fixed.webOrigins : webOrigins.split(','),
  };
}
