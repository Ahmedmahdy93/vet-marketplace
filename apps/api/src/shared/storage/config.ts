import { z } from 'zod';

export const STORAGE_CONFIG = Symbol('StorageConfig');

const envSchema = z.object({
  /** The uploads bucket. Unset (CI, a fresh checkout): every upload answers 503. */
  S3_BUCKET_UPLOADS: z
    .string()
    .regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/)
    .optional(),
  /** Only for an S3 stand-in such as LocalStack; real S3 needs none. */
  S3_ENDPOINT: z.url().optional(),
  AWS_REGION: z.string().min(1).optional(),
  /** How long a signed upload policy stays valid. */
  UPLOAD_POLICY_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  /** How long a signed download link for a private document stays valid. */
  DOWNLOAD_URL_TTL_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),
  /** The public host in front of the bucket's public objects (product images), once it exists. */
  PUBLIC_FILES_URL: z.url().optional(),
});

export interface ConfiguredStorage {
  readonly configured: true;
  readonly bucket: string;
  readonly region: string;
  readonly endpoint: string | undefined;
  /** Path-style URLs (`endpoint/bucket/key`) for stand-ins that have no per-bucket host names. */
  readonly forcePathStyle: boolean;
  readonly uploadTtlSeconds: number;
  readonly downloadTtlSeconds: number;
  /** Without a trailing slash; undefined until a CDN serves the bucket's public objects. */
  readonly publicBaseUrl: string | undefined;
}

export type StorageConfig = ConfiguredStorage | { readonly configured: false };

/** Credentials come from the default AWS chain: the task role on ECS, AWS_* variables locally. */
export function storageConfig(env: NodeJS.ProcessEnv = process.env): StorageConfig {
  const parsed = envSchema.parse(env);
  if (parsed.S3_BUCKET_UPLOADS === undefined) return { configured: false };
  if (parsed.AWS_REGION === undefined) {
    throw new Error('AWS_REGION is required when S3_BUCKET_UPLOADS is set');
  }
  return {
    configured: true,
    bucket: parsed.S3_BUCKET_UPLOADS,
    region: parsed.AWS_REGION,
    endpoint: parsed.S3_ENDPOINT,
    forcePathStyle: parsed.S3_ENDPOINT !== undefined,
    uploadTtlSeconds: parsed.UPLOAD_POLICY_TTL_SECONDS,
    downloadTtlSeconds: parsed.DOWNLOAD_URL_TTL_SECONDS,
    publicBaseUrl: parsed.PUBLIC_FILES_URL?.replace(/\/+$/u, ''),
  };
}
