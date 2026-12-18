import { describe, expect, it } from 'vitest';
import {
  describeError,
  MAX_ATTEMPTS,
  retentionCutoff,
  retryDelaySeconds,
  withoutFreeText,
} from './archive.js';

describe('retryDelaySeconds', () => {
  it('doubles from 5 s up to 30 min, about 40 minutes over every try', () => {
    const waits = Array.from({ length: MAX_ATTEMPTS - 1 }, (_, failed) =>
      retryDelaySeconds(failed),
    );
    expect(waits).toEqual([5, 10, 20, 40, 80, 160, 320, 640, 1280]);
    expect(waits.reduce((sum, wait) => sum + wait, 0) / 60).toBeCloseTo(42.6, 1);
    expect(retryDelaySeconds(9)).toBe(1800);
    expect(retryDelaySeconds(30)).toBe(1800);
  });
});

describe('retentionCutoff', () => {
  it('is 25 months back', () => {
    expect(retentionCutoff(new Date('2029-01-31T10:00:00Z')).toISOString()).toBe(
      '2026-12-31T10:00:00.000Z',
    );
  });
});

describe('describeError', () => {
  it('keeps the name and message, cut at 2,000 characters', () => {
    expect(describeError(new TypeError('boom'))).toBe('TypeError: boom');
    expect(describeError('plain')).toBe('Non-error thrown: plain');
    const long = describeError(new Error('x'.repeat(3000)));
    expect(long).toHaveLength(2000);
    expect(long.endsWith('…')).toBe(true);
  });
});

describe('withoutFreeText', () => {
  it('drops the words people type at any depth and keeps codes, ids and amounts', () => {
    expect(
      withoutFreeText({
        orderId: 'o-1',
        reason: 'Call Mona on 01012345678',
        closedReason: 'order_rejected',
        totalDue: '120.00',
        lines: [{ lineId: 'l-1', note: 'leave it with the guard' }],
        after: { kind: 'correction', amount: '25.00', reason: 'missed fee' },
        translations: [{ languageCode: 'en', name: 'Amoxicillin', description: 'An antibiotic.' }],
        resolutionNote: 'refunded',
        disputeReason: 'not refunded',
        sellerNote: 'thanks',
      }),
    ).toEqual({
      orderId: 'o-1',
      closedReason: 'order_rejected',
      totalDue: '120.00',
      lines: [{ lineId: 'l-1' }],
      after: { kind: 'correction', amount: '25.00' },
      translations: [{ languageCode: 'en', name: 'Amoxicillin' }],
    });
    expect(withoutFreeText(null)).toBeNull();
    expect(withoutFreeText(['a', 1])).toEqual(['a', 1]);
  });
});
