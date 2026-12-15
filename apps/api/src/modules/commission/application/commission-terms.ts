import { DomainError } from '@vet/contracts';
import { Percent } from '@vet/money';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { auditEvent } from '../../../shared/events/audit.js';
import {
  type Agreement,
  type CommissionPeriod,
  type CommissionRate,
  covers,
  endFor,
  hasEnded,
  monthsAfter,
  type PromoPeriod,
  rateInEffect,
  resolveStart,
} from '../domain/period.js';
import type {
  AgreementsRepository,
  CategoryTree,
  EventPublisher,
  PromoPeriodsRepository,
  SellerLookup,
  SettingsSource,
  TransactionClock,
} from './ports.js';

export interface SellerCommissionTerms {
  readonly agreements: readonly Agreement[];
  readonly promoPeriods: readonly PromoPeriod[];
  /** For a product with no category agreement, now. */
  readonly inEffect: CommissionRate;
}

export interface SetAgreementInput {
  /** null: for all categories. */
  readonly categoryId: string | null;
  readonly commissionPercent: Percent;
  /** null: from now. */
  readonly startsAt: Date | null;
  readonly reason: string | null;
}

export interface AddPromoPeriodInput {
  readonly commissionPercent: Percent;
  readonly startsAt: Date | null;
  readonly endsAt: Date;
  readonly reason: string | null;
}

type PeriodKind = 'agreement' | 'promo_period';

/**
 * A seller's commission terms (architecture doc, "Commission history"): rows are history, never
 * rewritten. Setting a percent from a time ends the row in effect there and withdraws the rows
 * planned after it, then inserts the new row; ending a row leaves whatever stands beneath it (a
 * category's parent, the all-categories row, the platform default). Approving a seller opens its
 * first rows from the platform settings. Every change is an audit entry.
 */
export class CommissionTerms {
  constructor(
    private readonly agreements: AgreementsRepository,
    private readonly promos: PromoPeriodsRepository,
    private readonly clock: TransactionClock,
    private readonly settings: SettingsSource,
    private readonly categories: CategoryTree,
    private readonly sellers: SellerLookup,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  /** 404 `common.not_found` for an unknown seller. */
  async view(sellerId: string, at: Date = new Date()): Promise<SellerCommissionTerms> {
    await this.requireSeller(sellerId);
    const [agreements, promoPeriods, settings] = await Promise.all([
      this.agreements.listBySeller(sellerId),
      this.promos.listBySeller(sellerId),
      this.settings.current(),
    ]);
    return {
      agreements,
      promoPeriods,
      inEffect: rateInEffect({
        promos: promoPeriods,
        agreements,
        categoryChain: [],
        at,
        fallback: settings.defaultCommissionPercent,
      }),
    };
  }

  /**
   * Sets the percent of a category (or of all categories) from now or a later time: the row in
   * effect then ends there, rows planned after it are withdrawn, and the new row is open-ended.
   * 422 `commission.unknown_category` for a category that is not live, 422
   * `commission.start_in_past` for a start behind now.
   */
  async setAgreement(
    sellerId: string,
    input: SetAgreementInput,
    actorUserId: string,
  ): Promise<Agreement> {
    await this.requireSeller(sellerId);
    if (input.categoryId !== null) {
      const chains = await this.categories.chainsOf([input.categoryId]);
      if (!chains.has(input.categoryId)) throw new DomainError('commission.unknown_category');
    }
    return this.uow.run(async () => {
      const now = await this.clock.now();
      const from = resolveStart(input.startsAt, now);
      const sameKey = (await this.agreements.listCurrent([sellerId], from)).filter(
        (agreement) => agreement.categoryId === input.categoryId,
      );
      const before = sameKey.find((agreement) => covers(agreement, from)) ?? null;
      for (const existing of sameKey) {
        const endsAt = endFor(existing, from);
        if (endsAt === undefined) continue;
        const ended = await this.agreements.end(existing.id, endsAt, actorUserId);
        await this.auditEnded('agreement', existing, ended);
      }
      const added = await this.agreements.insert({
        sellerId,
        categoryId: input.categoryId,
        commissionPercent: input.commissionPercent,
        startsAt: from,
        reason: input.reason,
        createdBy: actorUserId,
      });
      await this.auditSet('agreement', before, added, { categoryId: added.categoryId });
      return added;
    });
  }

  /**
   * Adds a promo period: a percent that replaces every agreement of the seller between two times.
   * The promo in effect at its start ends there and promos planned inside it are withdrawn. 422
   * `commission.end_before_start` unless the end lies after the start.
   */
  async addPromoPeriod(
    sellerId: string,
    input: AddPromoPeriodInput,
    actorUserId: string,
  ): Promise<PromoPeriod> {
    await this.requireSeller(sellerId);
    return this.uow.run(async () => {
      const now = await this.clock.now();
      const from = resolveStart(input.startsAt, now);
      if (input.endsAt <= from) throw new DomainError('commission.end_before_start');
      const current = (await this.promos.listCurrent([sellerId], from)).filter(
        (promo) => promo.startsAt < input.endsAt,
      );
      const before = current.find((promo) => covers(promo, from)) ?? null;
      for (const existing of current) {
        const endsAt = endFor(existing, from);
        if (endsAt === undefined) continue;
        const ended = await this.promos.end(existing.id, endsAt, actorUserId);
        await this.auditEnded('promo_period', existing, ended);
      }
      const added = await this.promos.insert({
        sellerId,
        commissionPercent: input.commissionPercent,
        startsAt: from,
        endsAt: input.endsAt,
        reason: input.reason,
        createdBy: actorUserId,
      });
      await this.auditSet('promo_period', before, added, {});
      return added;
    });
  }

  /** Ends an agreement now, or withdraws one that has not begun. 409 `commission.period_closed` once it is over. */
  async endAgreement(sellerId: string, id: string, actorUserId: string): Promise<Agreement> {
    return this.uow.run(async () => {
      const existing = await this.agreements.find(id);
      if (existing?.sellerId !== sellerId) throw new DomainError('common.not_found');
      const now = await this.clock.now();
      if (hasEnded(existing, now)) throw new DomainError('commission.period_closed');
      const ended = await this.agreements.end(
        id,
        existing.startsAt > now ? existing.startsAt : now,
        actorUserId,
      );
      await this.auditEnded('agreement', existing, ended);
      return ended;
    });
  }

  /** Ends a promo period now, or withdraws one that has not begun. 409 `commission.period_closed` once it is over. */
  async endPromoPeriod(sellerId: string, id: string, actorUserId: string): Promise<PromoPeriod> {
    return this.uow.run(async () => {
      const existing = await this.promos.find(id);
      if (existing?.sellerId !== sellerId) throw new DomainError('common.not_found');
      const now = await this.clock.now();
      if (hasEnded(existing, now)) throw new DomainError('commission.period_closed');
      const ended = await this.promos.end(
        id,
        existing.startsAt > now ? existing.startsAt : now,
        actorUserId,
      );
      await this.auditEnded('promo_period', existing, ended);
      return ended;
    });
  }

  /**
   * The first terms of a seller staff just approved (architecture doc: "Approving a seller inserts
   * a promo period and an open-ended agreement from the platform.settings defaults"): the default
   * percent for all categories from the approval, and 0% for the promo months before it. The
   * platform's own store gets 0% and no promo. A seller that already has terms keeps them, so a
   * redelivered event changes nothing.
   */
  async openForSeller(
    sellerId: string,
    isPlatform: boolean,
    approvedAt: Date,
  ): Promise<'opened' | 'kept'> {
    return this.uow.run(async () => {
      if (await this.agreements.hasAny(sellerId)) return 'kept';
      const settings = await this.settings.current();
      const agreement = await this.agreements.insert({
        sellerId,
        categoryId: null,
        commissionPercent: isPlatform ? Percent.zero() : settings.defaultCommissionPercent,
        startsAt: approvedAt,
        reason: null,
        createdBy: null,
      });
      await this.auditSet('agreement', null, agreement, { categoryId: null });
      if (!isPlatform && settings.promoMonths > 0) {
        const promo = await this.promos.insert({
          sellerId,
          commissionPercent: Percent.zero(),
          startsAt: approvedAt,
          endsAt: monthsAfter(approvedAt, settings.promoMonths),
          reason: null,
          createdBy: null,
        });
        await this.auditSet('promo_period', null, promo, {});
      }
      return 'opened';
    });
  }

  private async requireSeller(sellerId: string): Promise<void> {
    if ((await this.sellers.find(sellerId)) === undefined) {
      throw new DomainError('common.not_found');
    }
  }

  private auditSet(
    kind: PeriodKind,
    before: CommissionPeriod | null,
    added: CommissionPeriod,
    extra: Record<string, unknown>,
  ): Promise<string> {
    return this.events.publish(
      auditEvent({
        module: 'commission',
        aggregateId: added.id,
        sequenceNumber: added.version,
        record: {
          action: `${kind}.set`,
          entityType: `commission.${kind}`,
          entityId: added.id,
          changedFields: ['commissionPercent', 'startsAt', 'endsAt'],
          before: before === null ? null : periodFields(before),
          after: { ...periodFields(added), ...extra, reason: added.reason },
        },
      }),
    );
  }

  private auditEnded(
    kind: PeriodKind,
    before: CommissionPeriod,
    after: CommissionPeriod,
  ): Promise<string> {
    return this.events.publish(
      auditEvent({
        module: 'commission',
        aggregateId: after.id,
        sequenceNumber: after.version,
        record: {
          action: `${kind}.ended`,
          entityType: `commission.${kind}`,
          entityId: after.id,
          changedFields: ['endsAt'],
          before: { endsAt: before.endsAt?.toISOString() ?? null },
          after: { endsAt: after.endsAt?.toISOString() ?? null },
        },
      }),
    );
  }
}

function periodFields(period: CommissionPeriod): Record<string, unknown> {
  return {
    commissionPercent: period.commissionPercent.toJSON(),
    startsAt: period.startsAt.toISOString(),
    endsAt: period.endsAt?.toISOString() ?? null,
  };
}
