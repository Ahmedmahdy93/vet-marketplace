import { Logger } from '@nestjs/common';
import { DomainError } from '@vet/contracts';
import { createHash } from 'node:crypto';
import { errors, type JWTPayload, jwtVerify } from 'jose';
import type { IdentityTokenVerifier } from '../application/ports.js';
import type { SocialProvider, VerifiedIdentity } from '../domain/external-login.js';
import { parseIdentifier } from '../domain/identifier.js';
import {
  SigningKeys,
  type SigningKeysOptions,
  SigningKeysUnavailableError,
} from './signing-keys.js';
import type { SocialSignInConfig } from './social-sign-in.config.js';

/** What the client is told to wait when a provider's keys cannot be fetched. */
const RETRY_AFTER_SECONDS = 30;

/**
 * Checks a Google or Apple ID token: signature against the provider's published keys,
 * issuer, one of our client ids as audience, expiry, and the nonce when the client used one.
 * Apple's native flow puts the SHA-256 of the client's nonce in the token, the web flows the
 * nonce itself, so both forms match.
 */
export class OpenIdTokenVerifier implements IdentityTokenVerifier {
  private readonly logger = new Logger(OpenIdTokenVerifier.name);
  private readonly keys: Record<SocialProvider, SigningKeys>;

  constructor(
    private readonly config: SocialSignInConfig,
    options: SigningKeysOptions = {},
  ) {
    this.keys = {
      google: new SigningKeys(config.google.jwksUri, options),
      apple: new SigningKeys(config.apple.jwksUri, options),
    };
  }

  async verify(
    provider: SocialProvider,
    token: string,
    nonce: string | undefined,
  ): Promise<VerifiedIdentity> {
    const settings = this.config[provider];
    if (settings.clientIds.length === 0) {
      this.logger.warn({ msg: 'Sign-in with this provider has no client ids set', provider });
      throw new DomainError('identity.sign_in_unavailable', {
        retryAfterSeconds: RETRY_AFTER_SECONDS,
      });
    }
    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(token, this.keys[provider].getKey, {
        issuer: [...settings.issuers],
        audience: [...settings.clientIds],
        algorithms: ['RS256'],
        clockTolerance: 60,
      }));
    } catch (error) {
      if (error instanceof SigningKeysUnavailableError) {
        this.logger.warn({ msg: 'Sign-in failed: no signing keys', provider, err: error });
        throw new DomainError('identity.sign_in_unavailable', {
          retryAfterSeconds: RETRY_AFTER_SECONDS,
        });
      }
      if (error instanceof errors.JOSEError) throw new DomainError('identity.invalid_credentials');
      throw error;
    }
    if (!nonceMatches(payload.nonce, nonce)) throw new DomainError('identity.invalid_credentials');
    const subject = payload.sub;
    if (subject === undefined || subject === '') {
      throw new DomainError('identity.invalid_credentials');
    }
    const email = typeof payload.email === 'string' ? parseIdentifier(payload.email) : undefined;
    const name = typeof payload.name === 'string' ? payload.name.trim() : '';
    return {
      provider,
      subject,
      email: email?.kind === 'email' ? email.value : null,
      emailVerified:
        email?.kind === 'email' &&
        (payload.email_verified === true || payload.email_verified === 'true'),
      name: name === '' ? null : name,
    };
  }
}

/** A token with a nonce needs the client's nonce, raw or as its SHA-256 hex; one without needs none. */
function nonceMatches(claim: unknown, nonce: string | undefined): boolean {
  if (claim === undefined) return nonce === undefined;
  if (typeof claim !== 'string' || nonce === undefined) return false;
  return claim === nonce || claim === createHash('sha256').update(nonce, 'utf8').digest('hex');
}
