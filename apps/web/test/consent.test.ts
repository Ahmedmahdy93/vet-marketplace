import { describe, expect, it } from 'vitest';
import {
  CONSENT_POLICY_VERSION,
  isCurrentConsent,
  parseConsent,
  serializeConsent,
} from '../src/lib/consent/policy';
import { isVisitorId, newVisitorId, VISITOR_ID_PATTERN } from '../src/lib/consent/visitor-id';

describe('visitor id', () => {
  it('is 22 URL-safe characters the API accepts, and different every time', () => {
    const ids = new Set(Array.from({ length: 50 }, newVisitorId));
    expect(ids.size).toBe(50);
    for (const id of ids) {
      expect(id).toHaveLength(22);
      expect(id).toMatch(VISITOR_ID_PATTERN);
    }
  });

  it('accepts only what the API accepts', () => {
    expect(isVisitorId('abcdefgh')).toBe(true);
    expect(isVisitorId('short')).toBe(false);
    expect(isVisitorId('has space')).toBe(false);
    expect(isVisitorId('a'.repeat(65))).toBe(false);
    expect(isVisitorId(undefined)).toBe(false);
  });
});

describe('consent cookie', () => {
  it('round-trips a choice', () => {
    const choice = { analytics: true, policyVersion: CONSENT_POLICY_VERSION };
    expect(serializeConsent(choice)).toBe(`1.${CONSENT_POLICY_VERSION}`);
    expect(parseConsent(serializeConsent(choice))).toEqual(choice);
    expect(parseConsent('0.2026-12')).toEqual({ analytics: false, policyVersion: '2026-12' });
  });

  it('ignores anything else', () => {
    expect(parseConsent(undefined)).toBeUndefined();
    expect(parseConsent('')).toBeUndefined();
    expect(parseConsent('2.2026-12')).toBeUndefined();
    expect(parseConsent('1.')).toBeUndefined();
    expect(parseConsent('1.<script>')).toBeUndefined();
  });

  it('asks again when the policy version changed', () => {
    expect(isCurrentConsent({ analytics: false, policyVersion: CONSENT_POLICY_VERSION })).toBe(
      true,
    );
    expect(isCurrentConsent({ analytics: true, policyVersion: '2025-01' })).toBe(false);
    expect(isCurrentConsent(undefined)).toBe(false);
  });
});
