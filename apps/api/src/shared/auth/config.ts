import { randomBytes } from 'node:crypto';
import { z } from 'zod';

export const AUTH_CONFIG = Symbol('AuthConfig');

const envSchema = z.object({
  NODE_ENV: z.string().optional(),
  AUTH_TOKEN_SECRET: z.string().min(32).optional(),
  AUTH_ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  AUTH_REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  AUTH_SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(730).default(90),
  /** A refresh token used twice within this window is a race, not a theft. */
  AUTH_REFRESH_REUSE_GRACE_SECONDS: z.coerce.number().int().min(0).max(300).default(30),
});

export interface AuthConfig {
  /** Signs access tokens (HS256). */
  readonly tokenSecret: Uint8Array;
  /** True when no AUTH_TOKEN_SECRET was set and a random one was made for this process. */
  readonly secretGenerated: boolean;
  readonly issuer: string;
  readonly accessTokenTtlSeconds: number;
  readonly refreshTokenTtlDays: number;
  readonly sessionTtlDays: number;
  readonly refreshReuseGraceSeconds: number;
}

/** The API's own token settings (see "API" in the architecture doc). */
export function authConfig(env: NodeJS.ProcessEnv = process.env): AuthConfig {
  const parsed = envSchema.parse(env);
  if (parsed.AUTH_TOKEN_SECRET === undefined && parsed.NODE_ENV === 'production') {
    throw new Error('AUTH_TOKEN_SECRET must be set in production (at least 32 characters)');
  }
  const secret = parsed.AUTH_TOKEN_SECRET ?? randomBytes(48).toString('base64url');
  return {
    tokenSecret: new TextEncoder().encode(secret),
    secretGenerated: parsed.AUTH_TOKEN_SECRET === undefined,
    issuer: 'vet-api',
    accessTokenTtlSeconds: parsed.AUTH_ACCESS_TOKEN_TTL_SECONDS,
    refreshTokenTtlDays: parsed.AUTH_REFRESH_TOKEN_TTL_DAYS,
    sessionTtlDays: parsed.AUTH_SESSION_TTL_DAYS,
    refreshReuseGraceSeconds: parsed.AUTH_REFRESH_REUSE_GRACE_SECONDS,
  };
}
