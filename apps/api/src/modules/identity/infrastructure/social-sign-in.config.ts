import { z } from 'zod';

export const SOCIAL_SIGN_IN_CONFIG = Symbol('SocialSignInConfig');

export interface ProviderSettings {
  /** Accepted `iss` values. */
  readonly issuers: readonly string[];
  /** Where the provider publishes its signing keys. */
  readonly jwksUri: string;
  /** Our client ids at the provider (web, iOS, Android), the accepted `aud` values. Empty: not set up. */
  readonly clientIds: readonly string[];
}

export interface SocialSignInConfig {
  readonly google: ProviderSettings;
  readonly apple: ProviderSettings;
}

const envSchema = z.object({
  GOOGLE_CLIENT_IDS: z.string().default(''),
  APPLE_CLIENT_IDS: z.string().default(''),
});

function list(value: string): string[] {
  return value
    .split(',')
    .map((id) => id.trim())
    .filter((id) => id !== '');
}

/**
 * Google and Apple sign-in settings. GOOGLE_CLIENT_IDS and APPLE_CLIENT_IDS are comma-separated:
 * one Google client id per app (web, iOS, Android); for Apple the Services ID of the web app
 * and the bundle id of the iOS app. A provider with no ids answers 503 until it is set up.
 */
export function socialSignInConfig(env: NodeJS.ProcessEnv = process.env): SocialSignInConfig {
  const parsed = envSchema.parse(env);
  return {
    google: {
      issuers: ['https://accounts.google.com', 'accounts.google.com'],
      jwksUri: 'https://www.googleapis.com/oauth2/v3/certs',
      clientIds: list(parsed.GOOGLE_CLIENT_IDS),
    },
    apple: {
      issuers: ['https://appleid.apple.com'],
      jwksUri: 'https://appleid.apple.com/auth/keys',
      clientIds: list(parsed.APPLE_CLIENT_IDS),
    },
  };
}
