import { DomainError } from '@vet/contracts';
import { formatMessage, type Language } from '@vet/i18n';
import { timingSafeEqual } from 'node:crypto';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { uuidv7 } from '../../../shared/ids/uuidv7.js';
import { type Identifier, normalizePhone } from '../domain/identifier.js';
import { OTP_POLICY, otpRetryAfter, otpUsable } from '../domain/otp.js';
import type { User } from '../domain/user.js';
import type {
  ClientInfo,
  EventPublisher,
  FeatureSwitchReader,
  OtpCodesRepository,
  SmsSender,
  UsersRepository,
} from './ports.js';
import type { SessionOpener, SignedIn } from './sessions.js';
import { identifierHash, newOtpCode, otpCodeHash } from './tokens.js';

/** What the client is told to wait after a failed send. */
const SEND_RETRY_AFTER_SECONDS = 30;
/** The SMS provider gets this long (architecture doc, "External providers and jobs"). */
const SEND_TIMEOUT_MS = 5_000;

export interface OtpRequested {
  readonly resendAfterSeconds: number;
  readonly expiresInSeconds: number;
}

function phoneIdentifier(raw: string): Identifier {
  const phone = normalizePhone(raw);
  if (phone === undefined) throw new DomainError('identity.invalid_phone');
  return { kind: 'phone', value: phone };
}

async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Timed out after ${String(ms)} ms`));
    }, ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sends a sign-in code to a phone. Answers the same whether or not the phone has an account.
 * The code is saved first and the SMS sent after the transaction, with no retries: a failed
 * send drops the code and answers 503, and the person taps resend.
 */
export class RequestOtp {
  constructor(
    private readonly codes: OtpCodesRepository,
    private readonly sms: SmsSender,
    private readonly features: FeatureSwitchReader,
    private readonly uow: UnitOfWork,
  ) {}

  async run(
    input: { readonly phone: string },
    language: Language,
    now: Date = new Date(),
  ): Promise<OtpRequested> {
    await this.features.assertEnabled('sms_otp');
    const phone = phoneIdentifier(input.phone);
    const key = identifierHash(phone);
    const id = uuidv7();
    const code = newOtpCode();

    await this.uow.run(async () => {
      const recent = await this.codes.sentAtSince(key, new Date(now.getTime() - 60 * 60 * 1000));
      const retryAfterSeconds = otpRetryAfter(recent, now);
      if (retryAfterSeconds > 0) {
        throw new DomainError('identity.otp_requested_too_often', { retryAfterSeconds });
      }
      await this.codes.insert({
        id,
        identifierHash: key,
        codeHash: otpCodeHash(id, code),
        createdAt: now,
        expiresAt: new Date(now.getTime() + OTP_POLICY.ttlSeconds * 1000),
      });
    });

    const text = formatMessage(language, 'sms.otp_code', {
      code,
      minutes: OTP_POLICY.ttlSeconds / 60,
    });
    try {
      await withTimeout(this.sms.send({ to: phone.value, text }), SEND_TIMEOUT_MS);
    } catch {
      await this.uow.run(() => this.codes.delete(id));
      throw new DomainError('identity.otp_send_failed', {
        retryAfterSeconds: SEND_RETRY_AFTER_SECONDS,
      });
    }
    return {
      resendAfterSeconds: OTP_POLICY.resendAfterSeconds,
      expiresInSeconds: OTP_POLICY.ttlSeconds,
    };
  }
}

/**
 * Signs in with the code: opens an account for a new phone, with the phone verified, or signs
 * into the account that has it. Wrong tries are counted in their own transaction, and the
 * fifth kills the code.
 */
export class VerifyOtp {
  constructor(
    private readonly users: UsersRepository,
    private readonly codes: OtpCodesRepository,
    private readonly features: FeatureSwitchReader,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
    private readonly opener: SessionOpener,
  ) {}

  async run(
    input: { readonly phone: string; readonly code: string },
    client: ClientInfo,
    requestLanguage: Language,
    now: Date = new Date(),
  ): Promise<SignedIn> {
    await this.features.assertEnabled('sms_otp');
    const phone = phoneIdentifier(input.phone);
    const latest = await this.codes.findLatest(identifierHash(phone));
    if (!otpUsable(latest, now)) throw new DomainError('identity.invalid_otp');
    const expected = Buffer.from(latest.codeHash, 'hex');
    const given = Buffer.from(otpCodeHash(latest.id, input.code), 'hex');
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
      await this.uow.run(() => this.codes.recordWrongAttempt(latest.id), {
        propagation: 'requires_new',
      });
      throw new DomainError('identity.invalid_otp');
    }

    return this.uow.run(async () => {
      await this.codes.markUsed(latest.id, now);
      let user: User | undefined = await this.users.findByIdentifier(phone);
      if (user === undefined) {
        user = await this.users.insert({
          identifier: phone,
          passwordHash: null,
          name: null,
          preferredLanguage: requestLanguage,
          emailVerifiedAt: null,
          phoneVerifiedAt: now,
        });
        await this.events.publish({
          type: 'identity.UserRegistered',
          aggregateType: 'user',
          aggregateId: user.id,
          sequenceNumber: user.version,
          payload: {
            userId: user.id,
            method: 'otp',
            hasEmail: false,
            hasPhone: true,
            preferredLanguage: user.preferredLanguage,
            platform: client.platform,
          },
        });
      } else {
        await this.users.markPhoneVerified(user.id, now);
      }
      if (user.status === 'suspended') throw new DomainError('identity.account_suspended');
      return this.opener.open(user, client, now);
    });
  }
}
