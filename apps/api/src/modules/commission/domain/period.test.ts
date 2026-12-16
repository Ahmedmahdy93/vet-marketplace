import { Money, Percent } from '@vet/money';
import { describe, expect, it } from 'vitest';
import {
  type Agreement,
  commissionOn,
  covers,
  endFor,
  hasEnded,
  isWithdrawn,
  monthsAfter,
  type PromoPeriod,
  rateInEffect,
  resolveStart,
} from './period.js';

const at = (iso: string): Date => new Date(iso);

function agreement(
  id: string,
  categoryId: string | null,
  percent: string,
  startsAt: string,
  endsAt: string | null = null,
): Agreement {
  return {
    id,
    sellerId: 'seller',
    categoryId,
    commissionPercent: Percent.of(percent),
    startsAt: at(startsAt),
    endsAt: endsAt === null ? null : at(endsAt),
    reason: null,
    createdAt: at(startsAt),
    createdBy: null,
    updatedBy: null,
    version: 1,
  };
}

function promo(id: string, startsAt: string, endsAt: string): PromoPeriod {
  return {
    id,
    sellerId: 'seller',
    commissionPercent: Percent.zero(),
    startsAt: at(startsAt),
    endsAt: at(endsAt),
    reason: null,
    createdAt: at(startsAt),
    createdBy: null,
    updatedBy: null,
    version: 1,
  };
}

describe('the percent in effect', () => {
  const all = agreement('all', null, '5.00', '2026-01-01T00:00:00Z');
  const medicines = agreement('medicines', 'medicines', '8.00', '2026-01-01T00:00:00Z');
  const antibiotics = agreement('antibiotics', 'antibiotics', '6.50', '2026-03-01T00:00:00Z');
  const launch = promo('launch', '2026-01-01T00:00:00Z', '2026-04-01T00:00:00Z');
  const fallback = Percent.of('7.00');

  it('takes the promo period first, then the nearest category, then all categories', () => {
    const base = {
      agreements: [all, medicines, antibiotics],
      categoryChain: ['antibiotics', 'medicines'],
      fallback,
    };
    expect(rateInEffect({ ...base, promos: [launch], at: at('2026-03-15T00:00:00Z') })).toEqual({
      percent: Percent.zero(),
      source: { kind: 'promo', id: 'launch' },
    });
    expect(rateInEffect({ ...base, promos: [launch], at: at('2026-04-01T00:00:00Z') })).toEqual({
      percent: Percent.of('6.50'),
      source: { kind: 'agreement', id: 'antibiotics' },
    });
    expect(rateInEffect({ ...base, promos: [], at: at('2026-02-01T00:00:00Z') })).toEqual({
      percent: Percent.of('8.00'),
      source: { kind: 'agreement', id: 'medicines' },
    });
    expect(
      rateInEffect({
        ...base,
        promos: [],
        categoryChain: ['food'],
        at: at('2026-02-01T00:00:00Z'),
      }),
    ).toEqual({ percent: Percent.of('5.00'), source: { kind: 'agreement', id: 'all' } });
  });

  it('falls back to the platform default when no agreement covers the time', () => {
    expect(
      rateInEffect({
        promos: [],
        agreements: [
          agreement('old', null, '5.00', '2025-01-01T00:00:00Z', '2025-06-01T00:00:00Z'),
        ],
        categoryChain: [],
        at: at('2026-01-01T00:00:00Z'),
        fallback,
      }),
    ).toEqual({ percent: fallback, source: { kind: 'default', id: null } });
  });

  it('counts a period from its start up to but not including its end', () => {
    expect(covers(launch, at('2026-01-01T00:00:00Z'))).toBe(true);
    expect(covers(launch, at('2026-03-31T23:59:59Z'))).toBe(true);
    expect(covers(launch, at('2026-04-01T00:00:00Z'))).toBe(false);
    expect(covers(launch, at('2025-12-31T23:59:59Z'))).toBe(false);
    expect(covers(all, at('2030-01-01T00:00:00Z'))).toBe(true);
  });
});

describe('period history', () => {
  it('knows a withdrawn period and an ended one', () => {
    const withdrawn = agreement('w', null, '5.00', '2026-02-01T00:00:00Z', '2026-02-01T00:00:00Z');
    expect(isWithdrawn(withdrawn)).toBe(true);
    expect(hasEnded(withdrawn, at('2026-01-01T00:00:00Z'))).toBe(true);
    const ended = agreement('e', null, '5.00', '2026-01-01T00:00:00Z', '2026-02-01T00:00:00Z');
    expect(hasEnded(ended, at('2026-01-31T00:00:00Z'))).toBe(false);
    expect(hasEnded(ended, at('2026-02-01T00:00:00Z'))).toBe(true);
    const open = agreement('o', null, '5.00', '2026-01-01T00:00:00Z');
    expect(isWithdrawn(open)).toBe(false);
    expect(hasEnded(open, at('2030-01-01T00:00:00Z'))).toBe(false);
  });

  it('ends the period in effect where the new one starts and withdraws planned ones', () => {
    const from = at('2026-03-01T00:00:00Z');
    expect(endFor(agreement('current', null, '5.00', '2026-01-01T00:00:00Z'), from)).toEqual(from);
    expect(endFor(agreement('planned', null, '5.00', '2026-06-01T00:00:00Z'), from)).toEqual(
      at('2026-06-01T00:00:00Z'),
    );
    expect(
      endFor(agreement('over', null, '5.00', '2025-01-01T00:00:00Z', '2026-03-01T00:00:00Z'), from),
    ).toBeUndefined();
  });

  it('starts now, at a future time, or within a minute of now, never in the past', () => {
    const now = at('2026-03-01T12:00:00Z');
    expect(resolveStart(null, now)).toEqual(now);
    expect(resolveStart(at('2026-03-02T00:00:00Z'), now)).toEqual(at('2026-03-02T00:00:00Z'));
    expect(resolveStart(at('2026-03-01T11:59:30Z'), now)).toEqual(now);
    expect(() => resolveStart(at('2026-03-01T11:58:00Z'), now)).toThrow(
      expect.objectContaining({ code: 'commission.start_in_past' }) as Error,
    );
  });
});

describe('amounts and months', () => {
  it('rounds the commission of a line to the piastre, half away from zero', () => {
    expect(commissionOn(Money.of('100.33'), Percent.of('5.00')).toJSON()).toBe('5.02');
    expect(commissionOn(Money.of('22.625'), Percent.of('100')).toJSON()).toBe('22.63');
    expect(commissionOn(Money.of('150'), Percent.zero()).toJSON()).toBe('0.00');
  });

  it('adds calendar months, clamping the day to the month', () => {
    expect(monthsAfter(at('2026-01-15T10:30:00Z'), 3)).toEqual(at('2026-04-15T10:30:00Z'));
    expect(monthsAfter(at('2026-01-31T00:00:00Z'), 1)).toEqual(at('2026-02-28T00:00:00Z'));
    expect(monthsAfter(at('2028-01-31T00:00:00Z'), 1)).toEqual(at('2028-02-29T00:00:00Z'));
    expect(monthsAfter(at('2026-11-30T00:00:00Z'), 3)).toEqual(at('2027-02-28T00:00:00Z'));
  });
});
