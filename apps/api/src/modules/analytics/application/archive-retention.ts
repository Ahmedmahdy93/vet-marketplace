import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { retentionCutoff } from '../domain/archive.js';
import type { ArchiveRepository } from './ports.js';

/** Events deleted per transaction. */
export const RETENTION_BATCH = 1_000;

/**
 * Deletes the projected events older than 25 months (architecture doc, "Privacy and consent").
 * The facts they fed stay as long as their orders; an event never projected stays until it is.
 */
export class ArchiveRetention {
  constructor(
    private readonly archive: ArchiveRepository,
    private readonly uow: UnitOfWork,
  ) {}

  async run(now: Date = new Date()): Promise<number> {
    const cutoff = retentionCutoff(now);
    let deleted = 0;
    for (;;) {
      const batch = await this.uow.run(() =>
        this.archive.deleteProjectedBefore(cutoff, RETENTION_BATCH),
      );
      deleted += batch;
      if (batch < RETENTION_BATCH) return deleted;
    }
  }
}
