import type { Node } from 'constructs';

/** The GitHub repository whose Actions may deploy (the OIDC trust in the account stack). */
export const GITHUB_REPOSITORY = 'Ahmedmahdy93/vet-marketplace';

export const ENVIRONMENT_NAMES = ['staging', 'production'] as const;
export type EnvironmentName = (typeof ENVIRONMENT_NAMES)[number];

/** CloudFront keeps its certificates and web ACLs here; the account allows that Region for them. */
export const EDGE_REGION = 'us-east-1';

/**
 * The bucket prefix of the files everyone may see (product images, `product_image` in
 * apps/api/src/shared/storage/upload-kinds.ts). CloudFront serves it; every other prefix stays private.
 */
export const PUBLIC_FILES_PREFIX = 'product-images';

/** The uploads bucket's name is fixed, so the edge stack in another Region can name it without a reference. */
export const uploadsBucketName = (name: EnvironmentName, account: string): string =>
  `vet-${name}-uploads-${account}`;

export interface DomainConfig {
  readonly hostedZoneId: string;
  readonly hostedZoneName: string;
  /** The API's host name inside the zone, such as api.staging.example.com. */
  readonly apiHostName: string;
  /** The web app's host name inside the zone, such as staging.example.com. */
  readonly webHostName: string;
  /**
   * The load balancer's own name inside the zone, where CloudFront and the web app reach it
   * (`lb.<webHostName>` unless set); it only ever sees CloudFront and this environment's tasks.
   */
  readonly originHostName: string;
}

/** The web client ids for Google and Apple sign-in; an unset provider has no button. */
export interface SocialClientIds {
  readonly google: string | undefined;
  readonly apple: string | undefined;
}

export interface ServiceSize {
  readonly cpu: number;
  readonly memoryMiB: number;
  readonly desiredCount: number;
}

export interface EnvironmentConfig {
  readonly name: EnvironmentName;
  readonly account: string | undefined;
  readonly region: string;
  /** The ECR tag of the API, web and migration images, the git SHA in CI. */
  readonly imageTag: string;
  /** Alarms and the budget go there. Unset: alarms exist, nobody is mailed. */
  readonly alertEmail: string | undefined;
  /** A Secrets Manager secret holding the Sentry DSN; unset keeps Sentry off. */
  readonly sentryDsnSecretName: string | undefined;
  readonly domain: DomainConfig | undefined;
  /** Origins that may upload to the bucket from a browser. */
  readonly webOrigins: readonly string[];
  readonly socialClientIds: SocialClientIds;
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
  readonly api: ServiceSize;
  readonly worker: ServiceSize;
  /** The web app; search engines see it only where allowIndexing is set. */
  readonly web: ServiceSize & { readonly allowIndexing: boolean };
  readonly logRetentionDays: 30 | 90;
}

type Fixed = Omit<
  EnvironmentConfig,
  | 'account'
  | 'region'
  | 'imageTag'
  | 'alertEmail'
  | 'sentryDsnSecretName'
  | 'domain'
  | 'webOrigins'
  | 'socialClientIds'
> & { readonly webOrigins: readonly string[] };

/**
 * What each environment is made of (see "Infrastructure" in the architecture doc). Staging is a
 * small copy of production without the replica and Metabase; both start on the smallest sizes.
 */
const ENVIRONMENTS: Record<EnvironmentName, Fixed> = {
  staging: {
    name: 'staging',
    // Any origin until the environment has host names (then the web app's origin); the policy
    // still pins key, type and size.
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
    web: { cpu: 256, memoryMiB: 512, desiredCount: 1, allowIndexing: false },
    logRetentionDays: 30,
  },
  production: {
    name: 'production',
    // The web app's origin once the domain is set; nothing else may upload from a browser.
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
    web: { cpu: 512, memoryMiB: 1024, desiredCount: 1, allowIndexing: true },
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

function domainConfig(node: Node): DomainConfig | undefined {
  const hostedZoneId = contextString(node, 'hostedZoneId');
  const hostedZoneName = contextString(node, 'hostedZoneName');
  const apiHostName = contextString(node, 'apiHostName');
  const webHostName = contextString(node, 'webHostName');
  if (
    hostedZoneId !== undefined &&
    hostedZoneName !== undefined &&
    apiHostName !== undefined &&
    webHostName !== undefined
  ) {
    const originHostName = contextString(node, 'originHostName') ?? `lb.${webHostName}`;
    if (originHostName === webHostName || originHostName === apiHostName) {
      throw new Error('originHostName must differ from the web and API host names');
    }
    return { hostedZoneId, hostedZoneName, apiHostName, webHostName, originHostName };
  }
  if ((hostedZoneId ?? hostedZoneName ?? apiHostName ?? webHostName) !== undefined) {
    throw new Error('hostedZoneId, hostedZoneName, apiHostName and webHostName go together');
  }
  return undefined;
}

/**
 * The fixed shape of the environment plus what only the deploy knows: account, region, image
 * tag, alert email, Sentry secret, domain (with the optional `originHostName`) and sign-in client
 * ids, all passed as `-c key=value` by the deploy script.
 */
export function environmentConfig(name: EnvironmentName, node: Node): EnvironmentConfig {
  const fixed = ENVIRONMENTS[name];
  const domain = domainConfig(node);
  const webOrigins = contextString(node, 'webOrigins')?.split(',');
  const defaultWebOrigins =
    domain === undefined ? fixed.webOrigins : [`https://${domain.webHostName}`];
  return {
    ...fixed,
    account: contextString(node, 'account') ?? process.env.CDK_DEFAULT_ACCOUNT,
    region: contextString(node, 'region') ?? process.env.CDK_DEFAULT_REGION ?? 'eu-north-1',
    imageTag: contextString(node, 'imageTag') ?? 'latest',
    alertEmail: contextString(node, 'alertEmail'),
    sentryDsnSecretName: contextString(node, 'sentryDsnSecret'),
    domain,
    webOrigins: webOrigins ?? defaultWebOrigins,
    socialClientIds: {
      google: contextString(node, 'googleClientId'),
      apple: contextString(node, 'appleClientId'),
    },
  };
}
