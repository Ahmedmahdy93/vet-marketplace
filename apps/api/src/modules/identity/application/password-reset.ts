import { DomainError } from '@vet/contracts';
import { formatMessage, type Language } from '@vet/i18n';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { uuidv7 } from '../../../shared/ids/uuidv7.js';
import { type Identifier, parseIdentifier } from '../domain/identifier.js';
import { OTP_POLICY, otpRetryAfter, otpUsable } from '../domain/otp.js';
import type {
  EmailSender,
  LockoutsRepository,
  OtpCodesRepository,
  PasswordHasher,
  SessionsRepository,
  SmsSender,
  UsersRepository,
} from './ports.js';
import { identifierHash, newOtpCode, otpCodeHash, otpCodeMatches } from './tokens.js';
import { SEND_TIMEOUT_MS, withTimeout } from './with-timeout.js';

const HOUR_MS = 60 * 60 * 1000;

/**
 * Whether the code went out. The route answers 202 in every case, so nobody learns who has an
 * account (architecture doc, "API", account privacy); the API layer logs `not_sent`.
 */
export type ResetDelivery = 'sent' | 'not_sent' | 'no_account';

export interface PasswordResetRequested {
  readonly resendAfterSeconds: number;
  readonly expiresInSeconds: number;
  readonly delivery: ResetDelivery;
}

function identifierOf(raw: string): Identifier {
  const identifier = parseIdentifier(raw);
  if (identifier === undefined) throw new DomainError('identity.invalid_identifier');
  return identifier;
}

/**
 * Sends a reset code: by SMS to a phone, by email to an address. A code row is saved for every
 * request, account or not, so the request limits answer the same for both; the message goes
 * only to an existing active account, after the transaction, and a failed send drops the code
 * (the person asks again) without changing the answer.
 */
export class RequestPasswordReset {
  constructor(
    private readonly users: UsersRepository,
    private readonly codes: OtpCodesRepository,
    private readonly sms: SmsSender,
    private readonly email: EmailSender,
    private readonly uow: UnitOfWork,
  ) {}

  async run(
    input: { readonly identifier: string },
    language: Language,
    now: Date = new Date(),
  ): Promise<PasswordResetRequested> {
    const identifier = identifierOf(input.identifier);
    const key = identifierHash(identifier);
    const id = uuidv7();
    const code = newOtpCode();
    const limits = {
      resendAfterSeconds: OTP_POLICY.resendAfterSeconds,
      expiresInSeconds: OTP_POLICY.ttlSeconds,
    };

    await this.uow.run(async () => {
      const recent = await this.codes.sentAtSince(
        key,
        'password_reset',
        new Date(now.getTime() - HOUR_MS),
      );
      const retryAfterSeconds = otpRetryAfter(recent, now);
      if (retryAfterSeconds > 0) {
        throw new DomainError('identity.otp_requested_too_often', { retryAfterSeconds });
      }
      await this.codes.insert({
        id,
        identifierHash: key,
        purpose: 'password_reset',
        codeHash: otpCodeHash(id, code),
        createdAt: now,
        expiresAt: new Date(now.getTime() + OTP_POLICY.ttlSeconds * 1000),
      });
    });

    const user = await this.users.findByIdentifier(identifier);
    if (user?.status !== 'active') return { ...limits, delivery: 'no_account' };

    const minutes = OTP_POLICY.ttlSeconds / 60;
    try {
      if (identifier.kind === 'phone') {
        const text = formatMessage(language, 'sms.password_reset_code', { code, minutes });
        await withTimeout(this.sms.send({ to: identifier.value, text }), SEND_TIMEOUT_MS);
      } else {
        await withTimeout(
          this.email.send({
            to: identifier.value,
            subject: formatMessage(language, 'email.password_reset_code.subject', {}),
            text: formatMessage(language, 'email.password_reset_code.text', { code, minutes }),
          }),
          SEND_TIMEOUT_MS,
        );
      }
    } catch {
      await this.uow.run(() => this.codes.delete(id));
      return { ...limits, delivery: 'not_sent' };
    }
    return { ...limits, delivery: 'sent' };
  }
}

/**
 * Sets the new password once the code checks out, signs every session of the account out and
 * lifts any sign-in lockout on the identifier. Receiving the code proves the email or phone is
 * the person's, so it is marked verified. Wrong tries are counted in their own transaction, and
 * the fifth kills the code.
 */
export class ConfirmPasswordReset {
  constructor(
    private readonly users: UsersRepository,
    private readonly codes: OtpCodesRepository,
    private readonly lockouts: LockoutsRepository,
    private readonly hasher: PasswordHasher,
    private readonly sessions: SessionsRepository,
    private readonly uow: UnitOfWork,
  ) {}

  async run(
    input: { readonly identifier: string; readonly code: string; readonly newPassword: string },
    now: Date = new Date(),
  ): Promise<void> {
    const identifier = identifierOf(input.identifier);
    const key = identifierHash(identifier);
    const latest = await this.codes.findLatest(key, 'password_reset');
    if (!otpUsable(latest, now)) throw new DomainError('identity.invalid_otp');
    if (!otpCodeMatches(latest, input.code)) {
      await this.uow.run(() => this.codes.recordWrongAttempt(latest.id), {
        propagation: 'requires_new',
      });
      throw new DomainError('identity.invalid_otp');
    }
    const passwordHash = await this.hasher.hash(input.newPassword);

    await this.uow.run(async () => {
      await this.codes.markUsed(latest.id, now);
      const user = await this.users.findByIdentifier(identifier);
      // A code for an identifier without an account was never sent, so this cannot be a real person's code.
      if (user === undefined) throw new DomainError('identity.invalid_otp');
      if (user.status === 'suspended') throw new DomainError('identity.account_suspended');
      await this.users.setPasswordHash(user.id, passwordHash);
      if (identifier.kind === 'email') await this.users.markEmailVerified(user.id, now);
      else await this.users.markPhoneVerified(user.id, now);
      await this.sessions.revokeUserSessions(user.id, 'password_change', now);
      await this.lockouts.clear(key);
    });
  }
}
