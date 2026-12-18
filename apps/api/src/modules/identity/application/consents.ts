import { CONSENT_POLICY_VERSION } from '@vet/analytics-events';
import type { Principal } from '../../../shared/auth/principal.js';
import type { Platform } from '../../../shared/context/work-context.js';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import type { ConsentPurpose, ConsentRecord } from '../domain/consent.js';
import type { ConsentsRepository } from './ports.js';

export interface ConsentChoice {
  readonly purpose: ConsentPurpose;
  readonly granted: boolean;
  /** The privacy notice's version the person saw. */
  readonly policyVersion: string;
}

/**
 * Consent records (architecture doc, "Privacy and consent"). Part of the module's public
 * interface: the analytics sink asks `isGranted` before each server event.
 */
export class Consents {
  constructor(
    private readonly consents: ConsentsRepository,
    private readonly uow: UnitOfWork,
  ) {}

  /** The banner's choice on a device nobody is signed in on. */
  async recordForVisitor(
    visitorId: string,
    choice: ConsentChoice,
    platform: Platform,
    now: Date = new Date(),
  ): Promise<void> {
    await this.uow.run(() =>
      this.consents.insert({
        subject: { kind: 'visitor', id: visitorId },
        ...choice,
        platform,
        recordedAt: now,
      }),
    );
  }

  /** A signed-in user's choice, from the banner or the account settings. */
  async recordForUser(
    principal: Principal,
    choice: ConsentChoice,
    platform: Platform,
    now: Date = new Date(),
  ): Promise<void> {
    await this.uow.run(() =>
      this.consents.insert({
        subject: { kind: 'user', id: principal.userId },
        ...choice,
        platform,
        recordedAt: now,
      }),
    );
  }

  /** The user's current choice per purpose: the latest record from any device. */
  currentForUser(userId: string): Promise<readonly ConsentRecord[]> {
    return this.consents.current({ kind: 'user', id: userId });
  }

  /**
   * Whether the user's latest record for the purpose grants it under the current privacy notice
   * (`CONSENT_POLICY_VERSION`). No record, or a grant under an older notice, means no.
   */
  async isGranted(userId: string, purpose: ConsentPurpose): Promise<boolean> {
    const current = byPurpose(await this.currentForUser(userId)).get(purpose);
    return current?.granted === true && current.policyVersion === CONSENT_POLICY_VERSION;
  }

  /**
   * At sign-up and sign-in the device's choices become the user's (architecture doc: "copies a
   * visitor's choice to the user at signup and login"), unless the user's current choice already
   * says the same. Runs inside the caller's unit of work.
   */
  async adoptVisitorChoices(
    visitorId: string,
    userId: string,
    platform: Platform,
    now: Date,
  ): Promise<void> {
    const visitor = await this.consents.current({ kind: 'visitor', id: visitorId });
    if (visitor.length === 0) return;
    const user = byPurpose(await this.consents.current({ kind: 'user', id: userId }));
    for (const choice of visitor) {
      const current = user.get(choice.purpose);
      if (current !== undefined && sameChoice(current, choice)) continue;
      await this.consents.insert({
        subject: { kind: 'user', id: userId },
        purpose: choice.purpose,
        granted: choice.granted,
        policyVersion: choice.policyVersion,
        platform,
        recordedAt: now,
      });
    }
  }
}

/** One record per purpose, as `ConsentsRepository.current` returns them. */
function byPurpose(records: readonly ConsentRecord[]): Map<ConsentPurpose, ConsentRecord> {
  return new Map(records.map((record) => [record.purpose, record]));
}

function sameChoice(a: ConsentRecord, b: ConsentRecord): boolean {
  return a.granted === b.granted && a.policyVersion === b.policyVersion;
}
