import { describe, expect, it } from 'vitest';
import {
  agreementBody,
  cairoDay,
  cairoMidnight,
  categoryNamesOf,
  commissionPath,
  deskStatementPath,
  deskStatementsPath,
  isMonth,
  isWithdrawn,
  MONTH_PATTERN,
  monthDate,
  nextDay,
  PERCENT_PATTERN,
  PERIOD_FIELD_NAMES,
  periodState,
  previousCairoMonth,
  promoBody,
  renameFieldErrors,
  statementFilterFrom,
  statementQuery,
  statementsHref,
} from '../src/lib/commission/forms';

const SELLER = '0193b0a0-1234-7abc-8def-0123456789ab';
const STATEMENT = '0193b0a0-5678-7abc-9def-0123456789ab';
const CATEGORY = '0193b0a0-9abc-7abc-8def-0123456789ab';

/** A winter day in Cairo is UTC+2, a summer day (daylight saving time since 2023) UTC+3. */
const WINTER_NOON = new Date('2027-01-15T10:00:00Z');

describe('statement paths and filters', () => {
  it('name the staff and seller pages', () => {
    expect(commissionPath(SELLER)).toBe(`/admin/sellers/${SELLER}/commission`);
    expect(deskStatementsPath()).toBe('/admin/statements');
    expect(deskStatementPath(STATEMENT)).toBe(`/admin/statements/${STATEMENT}`);
  });

  it('read the filter from the query, dropping what the API would refuse', () => {
    expect(
      statementFilterFrom({
        month: '2027-01',
        status: 'open',
        sellerId: SELLER.toUpperCase(),
        cursor: STATEMENT,
      }),
    ).toEqual({ month: '2027-01', status: 'open', sellerId: SELLER, cursor: STATEMENT });
    expect(statementFilterFrom({ month: '2027-13', status: 'paid', sellerId: 'x' })).toEqual({});
  });

  it('carry the filter and the page in the address, and send the API only what is set', () => {
    expect(statementsHref('/admin/statements', { month: '2027-01' }, STATEMENT)).toBe(
      `/admin/statements?month=2027-01&cursor=${STATEMENT}`,
    );
    expect(statementsHref('/admin/statements', {})).toBe('/admin/statements');
    expect(statementQuery({ status: 'settled', sellerId: SELLER })).toEqual({
      status: 'settled',
      sellerId: SELLER,
    });
  });

  it('checks a month in the browser as the API does', () => {
    const pattern = new RegExp(`^(?:${MONTH_PATTERN})$`, 'v');
    expect(pattern.test('2027-01')).toBe(true);
    expect(pattern.test('2027-1')).toBe(false);
    expect(isMonth('2027-12')).toBe(true);
    expect(isMonth('2027-00')).toBe(false);
    expect(monthDate('2027-02').toISOString()).toBe('2027-02-01T00:00:00.000Z');
  });
});

describe('Cairo days', () => {
  it('reads the calendar day in Cairo, not in UTC', () => {
    expect(cairoDay(new Date('2027-01-15T21:30:00Z'))).toBe('2027-01-15');
    expect(cairoDay(new Date('2027-01-15T22:30:00Z'))).toBe('2027-01-16');
    expect(cairoDay(new Date('2027-07-15T21:30:00Z'))).toBe('2027-07-16');
  });

  it('starts a day at midnight Cairo time, in winter and in summer', () => {
    expect(cairoMidnight('2027-01-15')).toBe('2027-01-14T22:00:00.000Z');
    expect(cairoMidnight('2027-07-15')).toBe('2027-07-14T21:00:00.000Z');
  });

  it('counts days across months and leap years', () => {
    expect(nextDay('2027-01-31')).toBe('2027-02-01');
    expect(nextDay('2028-02-28')).toBe('2028-02-29');
    expect(nextDay('2027-12-31')).toBe('2028-01-01');
  });

  it('defaults the run to the month before the one Cairo is in', () => {
    expect(previousCairoMonth(WINTER_NOON)).toBe('2026-12');
    expect(previousCairoMonth(new Date('2027-03-31T22:30:00Z'))).toBe('2027-03');
    expect(previousCairoMonth(new Date('2027-03-31T21:30:00Z'))).toBe('2027-02');
  });
});

describe('commission periods', () => {
  const period = (startsAt: string, endsAt: string | null) => ({ startsAt, endsAt });

  it('says whether a period is planned, in effect or over', () => {
    expect(periodState(period('2027-02-01T00:00:00Z', null), WINTER_NOON)).toBe('planned');
    expect(periodState(period('2027-01-01T00:00:00Z', null), WINTER_NOON)).toBe('current');
    expect(periodState(period('2027-01-01T00:00:00Z', '2027-01-15T10:00:00Z'), WINTER_NOON)).toBe(
      'ended',
    );
    expect(isWithdrawn(period('2027-02-01T00:00:00Z', '2027-02-01T00:00:00Z'))).toBe(true);
    expect(isWithdrawn(period('2027-01-01T00:00:00Z', null))).toBe(false);
  });

  it('sets a percent from now for today or no day, and from midnight for a later day', () => {
    expect(
      agreementBody(
        { categoryId: '', commissionPercent: ' 7.5 ', startsOn: '2027-01-15', reason: ' ' },
        WINTER_NOON,
      ),
    ).toEqual({ categoryId: null, commissionPercent: '7.5', reason: null });
    expect(
      agreementBody(
        { categoryId: CATEGORY, commissionPercent: '5', startsOn: '2027-02-01', reason: 'Deal' },
        WINTER_NOON,
      ),
    ).toEqual({
      categoryId: CATEGORY,
      commissionPercent: '5',
      startsAt: '2027-01-31T22:00:00.000Z',
      reason: 'Deal',
    });
    // A day behind today keeps its midnight, for the API to refuse as a start in the past.
    expect(agreementBody({ startsOn: '2027-01-14' }, WINTER_NOON).startsAt).toBe(
      '2027-01-13T22:00:00.000Z',
    );
  });

  it('ends a promo at the midnight after its last day, at 0% unless a percent is given', () => {
    expect(promoBody({ commissionPercent: '', lastDay: '2027-03-31' }, WINTER_NOON)).toEqual({
      endsAt: '2027-03-31T22:00:00.000Z',
      reason: null,
    });
    expect(
      promoBody(
        { commissionPercent: '2', startsOn: '2027-07-01', lastDay: '2027-07-31', reason: 'Eid' },
        WINTER_NOON,
      ),
    ).toEqual({
      commissionPercent: '2',
      startsAt: '2027-06-30T21:00:00.000Z',
      endsAt: '2027-07-31T21:00:00.000Z',
      reason: 'Eid',
    });
    expect(promoBody({ lastDay: 'soon' }, WINTER_NOON).endsAt).toBe('');
  });

  it('shows the API errors on the days the forms ask for', () => {
    expect(
      renameFieldErrors(
        { startsAt: 'In the past', endsAt: 'Required', commissionPercent: 'Too big' },
        PERIOD_FIELD_NAMES,
      ),
    ).toEqual({ startsOn: 'In the past', lastDay: 'Required', commissionPercent: 'Too big' });
  });

  it('checks a percent in the browser as the API does', () => {
    const pattern = new RegExp(`^(?:${PERCENT_PATTERN})$`, 'v');
    for (const valid of ['0', '7.5', '12.25', '100', '100.00']) {
      expect(pattern.test(valid), valid).toBe(true);
    }
    for (const invalid of ['101', '7.555', '-1', '1e2', '']) {
      expect(pattern.test(invalid), invalid).toBe(false);
    }
  });

  it('names categories and their children from the public tree', () => {
    const names = categoryNamesOf([
      { id: CATEGORY, name: 'Vaccines', children: [{ id: SELLER, name: 'Poultry vaccines' }] },
    ]);
    expect(names.get(CATEGORY)).toBe('Vaccines');
    expect(names.get(SELLER)).toBe('Poultry vaccines');
  });
});
