import { Inject, Injectable } from '@nestjs/common';
import { DomainError } from '@vet/contracts';
import { isLanguage } from '@vet/i18n';
import { errors, jwtVerify, SignJWT } from 'jose';
import { uuidv7 } from '../ids/uuidv7.js';
import { AUTH_CONFIG, type AuthConfig } from './config.js';
import { isStaffRole, type Principal } from './principal.js';

export interface IssuedAccessToken {
  readonly token: string;
  readonly expiresAt: Date;
}

/**
 * Short-lived JWT access tokens (see "API" in the architecture doc): HS256 with the API's own
 * secret, about 15 minutes, carrying the user, the session and the staff roles. Only this API
 * verifies them, so a symmetric key is enough; the web keeps them in httpOnly cookies and the
 * apps in the Keychain or Keystore.
 */
@Injectable()
export class AccessTokens {
  constructor(@Inject(AUTH_CONFIG) private readonly config: AuthConfig) {}

  async issue(principal: Principal, now: Date = new Date()): Promise<IssuedAccessToken> {
    const issuedAt = Math.floor(now.getTime() / 1000);
    const expiresAt = issuedAt + this.config.accessTokenTtlSeconds;
    const token = await new SignJWT({
      sid: principal.sessionId,
      roles: [...principal.roles],
      lang: principal.language,
    })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuer(this.config.issuer)
      .setAudience(this.config.issuer)
      .setSubject(principal.userId)
      .setJti(uuidv7())
      .setIssuedAt(issuedAt)
      .setExpirationTime(expiresAt)
      .sign(this.config.tokenSecret);
    return { token, expiresAt: new Date(expiresAt * 1000) };
  }

  /** The principal behind a token. 401 `identity.token_expired` or `common.unauthenticated`. */
  async verify(token: string): Promise<Principal> {
    let payload;
    try {
      ({ payload } = await jwtVerify(token, this.config.tokenSecret, {
        algorithms: ['HS256'],
        issuer: this.config.issuer,
        audience: this.config.issuer,
      }));
    } catch (error) {
      if (error instanceof errors.JWTExpired) throw new DomainError('identity.token_expired');
      throw new DomainError('common.unauthenticated');
    }
    const roles = Array.isArray(payload.roles)
      ? payload.roles.filter((role): role is string => typeof role === 'string').filter(isStaffRole)
      : [];
    if (
      typeof payload.sub !== 'string' ||
      typeof payload.sid !== 'string' ||
      typeof payload.lang !== 'string' ||
      !isLanguage(payload.lang)
    ) {
      throw new DomainError('common.unauthenticated');
    }
    return { userId: payload.sub, sessionId: payload.sid, roles, language: payload.lang };
  }
}
