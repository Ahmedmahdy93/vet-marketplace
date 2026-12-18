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

/**
 * PostHog's EU cloud (Frankfurt): where events go, where its scripts come from, and its own
 * interface, which person deletions call.
 */
export const POSTHOG_EU = {
  ingestHost: 'eu.i.posthog.com',
  assetsHost: 'eu-assets.i.posthog.com',
  appHost: 'eu.posthog.com',
} as const;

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

/**
 * Product analytics in PostHog's EU cloud (architecture doc, "Analytics"). Only production has a
 * project, since the free plan has one; the browser loads PostHog through the relay, and the API's
 * worker sends server events and person deletions straight to PostHog.
 */
export interface PostHogConfig {
  /** The project API key (`phc_…`): public by design, the browser sends it with every event. */
  readonly projectKey: string;
  /** The project's numeric id, which person deletions name. */
  readonly projectId: string;
  /** A Secrets Manager secret holding a personal API key limited to `person:write`, for erasures. */
  readonly personalApiKeySecretName: string;
  /**
   * The relay's host name inside the zone: a neutral name (no "analytics" or "tracking" that
   * blockers match), such as `e.example.com`. CloudFront forwards it to PostHog's EU hosts.
   */
  readonly relayHostName: string;
}

/**
 * Metabase for the staff's owner metrics (architecture doc, "Analytics"), in production only:
 * staging reads its reports from its own database and has no Metabase. It runs behind the load
 * balancer on its own host name, and the load balancer lets nobody reach it who has not passed
 * the staff gate first: a Google sign-in through a Cognito user pool whose function admits the
 * listed addresses and, once set, the staff's Google Workspace domain (`src/staff-gate.ts`).
 */
export interface MetabaseConfig {
  /** Metabase's host name inside the zone, such as `dashboards.example.com`. */
  readonly hostName: string;
  /**
   * The Google OAuth web client staff sign in with, twice: at the gate (redirect URI
   * `<the user pool's domain>/oauth2/idpresponse`, the deploy's `MetabaseGoogleRedirectUri`) and in
   * Metabase's own Google sign-in (JavaScript origin `https://<hostName>`). A client id is public,
   * like the other sign-in client ids.
   */
  readonly googleClientId: string;
  /** The name of a Secrets Manager secret holding that client's secret; Cognito reads it. */
  readonly googleClientSecretName: string;
  /**
   * The owner's Google address: the gate always admits it, and provisioning keeps its Metabase
   * account an active admin (apps/metabase, `METABASE_ADMIN_EMAIL`). Lowercased.
   */
  readonly adminEmail: string;
  /** The other staff the gate admits by address, lowercased and once each; may be empty. */
  readonly staffEmails: readonly string[];
  /**
   * The staff's Google Workspace domain. The gate then admits every account that Workspace
   * manages for it (Google's `hd` claim, never an address alone), and Metabase makes an account
   * at the first sign-in of anyone in it; unset, only the listed addresses pass, and an admin
   * invites each person in Metabase.
   */
  readonly staffDomain: string | undefined;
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
  /** PostHog, in production only; unset: no product analytics in the browser, no server events. */
  readonly postHog: PostHogConfig | undefined;
  /** Metabase, in production only; unset: no Metabase service. */
  readonly metabase: MetabaseConfig | undefined;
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
    /**
     * A read replica in the same class (single-AZ), which the store reports and Metabase read;
     * without one they read the primary.
     */
    readonly readReplica: boolean;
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
  | 'postHog'
  | 'metabase'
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
      readReplica: false,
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
      readReplica: true,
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

const POSTHOG_PROJECT_KEY = /^phc_[A-Za-z0-9_-]{8,100}$/u;

function postHogConfig(
  name: EnvironmentName,
  node: Node,
  domain: DomainConfig | undefined,
): PostHogConfig | undefined {
  const projectKey = contextString(node, 'postHogProjectKey');
  const projectId = contextString(node, 'postHogProjectId');
  const personalApiKeySecretName = contextString(node, 'postHogApiKeySecret');
  const relayHostName = contextString(node, 'postHogRelayHostName');
  const given = [projectKey, projectId, personalApiKeySecretName, relayHostName];
  if (given.every((value) => value === undefined)) return undefined;
  if (
    projectKey === undefined ||
    projectId === undefined ||
    personalApiKeySecretName === undefined ||
    relayHostName === undefined
  ) {
    throw new Error(
      'postHogProjectKey, postHogProjectId, postHogApiKeySecret and postHogRelayHostName go together',
    );
  }
  if (name !== 'production') {
    throw new Error('Only production sends to PostHog: the free plan has one project');
  }
  if (domain === undefined) {
    throw new Error('PostHog needs the domain: its relay is a host name in the zone');
  }
  if (!POSTHOG_PROJECT_KEY.test(projectKey)) {
    throw new Error('postHogProjectKey is the project API key, starting with phc_');
  }
  if (!/^\d{1,12}$/u.test(projectId)) throw new Error('postHogProjectId is a number');
  if ([domain.webHostName, domain.apiHostName, domain.originHostName].includes(relayHostName)) {
    throw new Error('postHogRelayHostName must differ from the other host names');
  }
  return { projectKey, projectId, personalApiKeySecretName, relayHostName };
}

const GOOGLE_CLIENT_ID = /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/u;
const DOMAIN_NAME = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/u;
const EMAIL_ADDRESS = /^[^\s@,;]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/u;

/**
 * The most staff addresses the gate lists by name: their hashes travel in the function's settings,
 * which Lambda caps at 4 KB. A bigger team signs in through its Workspace domain.
 */
export const MAX_STAFF_EMAILS = 50;

/** A list of addresses, separated by commas or spaces, lowercased and once each. */
function emailList(value: string | undefined): string[] {
  const emails = (value ?? '')
    .split(/[\s,;]+/u)
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email !== '');
  return [...new Set(emails)];
}

function metabaseConfig(
  name: EnvironmentName,
  node: Node,
  domain: DomainConfig | undefined,
  postHog: PostHogConfig | undefined,
): MetabaseConfig | undefined {
  const hostName = contextString(node, 'metabaseHostName');
  const googleClientId = contextString(node, 'metabaseGoogleClientId');
  const googleClientSecretName = contextString(node, 'metabaseGoogleSecretName');
  const lowercase = (key: string): string | undefined => {
    const value = contextString(node, key)?.trim().toLowerCase();
    return value === '' ? undefined : value;
  };
  const adminEmail = lowercase('metabaseAdminEmail');
  const staffEmailsValue = contextString(node, 'metabaseStaffEmails');
  const staffDomain = lowercase('metabaseStaffDomain');
  if (
    [
      hostName,
      googleClientId,
      googleClientSecretName,
      adminEmail,
      staffEmailsValue,
      staffDomain,
    ].every((v) => v === undefined)
  ) {
    return undefined;
  }
  if (
    hostName === undefined ||
    googleClientId === undefined ||
    googleClientSecretName === undefined ||
    adminEmail === undefined
  ) {
    throw new Error(
      'metabaseHostName, metabaseGoogleClientId, metabaseGoogleSecretName and metabaseAdminEmail go together',
    );
  }
  if (name !== 'production') {
    throw new Error('Only production runs Metabase: staging reads its reports from its database');
  }
  if (domain === undefined) {
    throw new Error('Metabase needs the domain: it is a host name in the zone');
  }
  if (!GOOGLE_CLIENT_ID.test(googleClientId)) {
    throw new Error(
      'metabaseGoogleClientId is a Google OAuth client id (…apps.googleusercontent.com)',
    );
  }
  // A client secret starts GOCSPX-: it belongs in Secrets Manager, and only its name here.
  if (googleClientSecretName.startsWith('GOCSPX-')) {
    throw new Error(
      'metabaseGoogleSecretName is the name of a Secrets Manager secret, never the secret itself',
    );
  }
  // The messages never repeat an address: the deploy's log is no place for one.
  if (!EMAIL_ADDRESS.test(adminEmail)) {
    throw new Error('metabaseAdminEmail is one email address, such as owner@example.com');
  }
  const staffEmails = emailList(staffEmailsValue).filter((email) => email !== adminEmail);
  if (!staffEmails.every((email) => EMAIL_ADDRESS.test(email))) {
    throw new Error('metabaseStaffEmails lists email addresses, separated by commas or spaces');
  }
  if (staffEmails.length > MAX_STAFF_EMAILS) {
    throw new Error(
      `metabaseStaffEmails lists at most ${String(MAX_STAFF_EMAILS)} addresses; set metabaseStaffDomain for more`,
    );
  }
  if (staffDomain !== undefined && !DOMAIN_NAME.test(staffDomain)) {
    throw new Error('metabaseStaffDomain is a domain name, such as example.com');
  }
  const taken = [domain.webHostName, domain.apiHostName, domain.originHostName];
  if (postHog !== undefined) taken.push(postHog.relayHostName);
  if (taken.includes(hostName)) {
    throw new Error('metabaseHostName must differ from the other host names');
  }
  return { hostName, googleClientId, googleClientSecretName, adminEmail, staffEmails, staffDomain };
}

/**
 * The fixed shape of the environment plus what only the deploy knows: account, region, image
 * tag, alert email, Sentry secret, domain (with the optional `originHostName`), sign-in client
 * ids, PostHog's project and Metabase, all passed as `-c key=value` by the deploy script.
 */
export function environmentConfig(name: EnvironmentName, node: Node): EnvironmentConfig {
  const fixed = ENVIRONMENTS[name];
  const domain = domainConfig(node);
  const webOrigins = contextString(node, 'webOrigins')?.split(',');
  const defaultWebOrigins =
    domain === undefined ? fixed.webOrigins : [`https://${domain.webHostName}`];
  const postHog = postHogConfig(name, node, domain);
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
    postHog,
    metabase: metabaseConfig(name, node, domain, postHog),
  };
}
