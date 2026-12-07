import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { EVENTS_CONFIG, type EventsConfig } from '../../../shared/events/index.js';
import { JobRunner } from '../../../shared/jobs/index.js';
import { CONSENT_RETENTION_DAYS } from '../domain/consent.js';
import {
  CONSENTS_REPOSITORY,
  type ConsentsRepository,
  LOCKOUTS_REPOSITORY,
  type LockoutsRepository,
  OTP_CODES_REPOSITORY,
  type OtpCodesRepository,
} from '../application/ports.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The worker's daily sweep of rows nothing reads any more: one-time codes a day past their
 * expiry, lockouts a day past their last failure, and the consent records of subjects whose last
 * choice is more than three years old (retention). Scheduled at 04:20 Cairo time.
 */
@Injectable()
export class IdentityMaintenance implements OnApplicationBootstrap {
  static readonly QUEUE = 'identity.maintenance';
  private readonly logger = new Logger(IdentityMaintenance.name);

  constructor(
    @Inject(EVENTS_CONFIG) private readonly config: EventsConfig,
    private readonly runner: JobRunner,
    @Inject(OTP_CODES_REPOSITORY) private readonly codes: OtpCodesRepository,
    @Inject(LOCKOUTS_REPOSITORY) private readonly lockouts: LockoutsRepository,
    @Inject(CONSENTS_REPOSITORY) private readonly consents: ConsentsRepository,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.config.process !== 'worker') return;
    this.runner.start({
      queue: IdentityMaintenance.QUEUE,
      process: async () => {
        await this.deleteStaleRows();
      },
    });
    await this.runner.schedule({
      queue: IdentityMaintenance.QUEUE,
      id: 'delete-stale-rows',
      pattern: '20 4 * * *',
    });
  }

  async deleteStaleRows(
    now: Date = new Date(),
  ): Promise<{ codes: number; lockouts: number; consents: number }> {
    const cutoff = new Date(now.getTime() - DAY_MS);
    const consentCutoff = new Date(now.getTime() - CONSENT_RETENTION_DAYS * DAY_MS);
    const deleted = await this.uow.run(async () => ({
      codes: await this.codes.deleteExpiredBefore(cutoff),
      lockouts: await this.lockouts.deleteStaleBefore(cutoff),
      consents: await this.consents.deleteSubjectsInactiveBefore(consentCutoff),
    }));
    this.logger.log({ msg: 'deleted stale identity rows', ...deleted });
    return deleted;
  }
}
