import { Money } from '@vet/money';
import { describe, expect, it } from 'vitest';
import {
  answerByFrom,
  buyerActions,
  effectiveStatus,
  hasPiastres,
  isDue,
  isValidUntilAllowed,
  orderUnitPrice,
  type Quote,
  type QuoteRequest,
  sellerActions,
  totalsOf,
} from './quote.js';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2027-01-14T10:00:00.000Z');
const request: Pick<QuoteRequest, 'answerBy'> = { answerBy: new Date(now.getTime() + 7 * DAY) };

function quote(
  status: Quote['status'],
  validUntil: Date | null = null,
): Pick<Quote, 'status' | 'validUntil'> {
  return { status, validUntil };
}

describe('quote rules', () => {
  it('gives the stores seven days to answer', () => {
    expect(answerByFrom(now).toISOString()).toBe('2027-01-21T10:00:00.000Z');
  });

  it('is due when the store did not answer in time, or the buyer did not accept in time', () => {
    expect(isDue(quote('requested'), request, now)).toBe(false);
    expect(isDue(quote('requested'), request, request.answerBy)).toBe(true);
    const until = new Date(now.getTime() + DAY);
    expect(isDue(quote('submitted', until), request, now)).toBe(false);
    expect(isDue(quote('submitted', until), request, until)).toBe(true);
    // An answered quote holds until its own end, even after the request's answer window.
    const late = new Date(request.answerBy.getTime() + DAY);
    expect(isDue(quote('submitted', new Date(late.getTime() + DAY)), request, late)).toBe(false);
    expect(isDue(quote('declined'), request, late)).toBe(false);
  });

  it('reads an open quote whose time ran out as expired', () => {
    expect(effectiveStatus(quote('requested'), request, request.answerBy)).toBe('expired');
    expect(effectiveStatus(quote('requested'), request, now)).toBe('requested');
    expect(effectiveStatus(quote('accepted'), request, request.answerBy)).toBe('accepted');
  });

  it('lets a quote hold from just after now to thirty days ahead', () => {
    expect(isValidUntilAllowed(now, now)).toBe(false);
    expect(isValidUntilAllowed(new Date(now.getTime() + 1000), now)).toBe(true);
    expect(isValidUntilAllowed(new Date(now.getTime() + 30 * DAY), now)).toBe(true);
    expect(isValidUntilAllowed(new Date(now.getTime() + 30 * DAY + 1), now)).toBe(false);
  });

  it('takes pounds with at most two decimals', () => {
    expect(hasPiastres(Money.of('12.50'))).toBe(true);
    expect(hasPiastres(Money.of('12'))).toBe(true);
    expect(hasPiastres(Money.of('12.505'))).toBe(false);
  });

  it('offers each side the steps that are theirs, until the time runs out', () => {
    const until = new Date(now.getTime() + DAY);
    expect(sellerActions(quote('requested'), request, now)).toEqual(['submit', 'decline']);
    expect(sellerActions(quote('submitted', until), request, now)).toEqual(['submit', 'withdraw']);
    expect(sellerActions(quote('submitted', until), request, until)).toEqual([]);
    expect(sellerActions(quote('requested'), request, request.answerBy)).toEqual([]);
    expect(buyerActions(quote('submitted', until), request, now)).toEqual(['accept', 'reject']);
    expect(buyerActions(quote('requested'), request, now)).toEqual([]);
    expect(buyerActions(quote('submitted', until), request, until)).toEqual([]);
    expect(sellerActions(quote('accepted'), request, now)).toEqual([]);
  });

  it('adds the lines and the delivery fee, once the store answered', () => {
    const lines = [
      { unitPrice: Money.of('120.50'), quantity: 10 },
      { unitPrice: Money.of('35.25'), quantity: 4 },
    ];
    const totals = totalsOf({ deliveryFee: Money.of('50') }, lines);
    expect(totals?.linesTotal.toJSON()).toBe('1346.00');
    expect(totals?.total.toJSON()).toBe('1396.00');
    expect(totalsOf({ deliveryFee: null }, lines)).toBeNull();
  });

  it("charges the quoted price, or the offer's own price when it dropped below it", () => {
    expect(orderUnitPrice(Money.of('100'), Money.of('120'))).toEqual({
      unitPrice: Money.of('100'),
      quoteWins: true,
    });
    expect(orderUnitPrice(Money.of('100'), Money.of('100'))).toEqual({
      unitPrice: Money.of('100'),
      quoteWins: true,
    });
    expect(orderUnitPrice(Money.of('100'), Money.of('95'))).toEqual({
      unitPrice: Money.of('95'),
      quoteWins: false,
    });
  });
});
