import { describe, expect, it } from 'vitest';
import { normalizePhone, parseIdentifier } from './identifier.js';

describe('parseIdentifier', () => {
  it('lowercases and trims an email', () => {
    expect(parseIdentifier('  Dr.Mona@Clinic.EG ')).toEqual({
      kind: 'email',
      value: 'dr.mona@clinic.eg',
    });
  });

  it('refuses a malformed email', () => {
    expect(parseIdentifier('mona@clinic')).toBeUndefined();
    expect(parseIdentifier('@clinic.eg')).toBeUndefined();
    expect(parseIdentifier('mona @clinic.eg')).toBeUndefined();
  });

  it('turns Egyptian local numbers and 0020 prefixes into E.164', () => {
    expect(parseIdentifier('01012345678')).toEqual({ kind: 'phone', value: '+201012345678' });
    expect(parseIdentifier('010 1234 5678')).toEqual({ kind: 'phone', value: '+201012345678' });
    expect(parseIdentifier('0020 101 234 5678')).toEqual({ kind: 'phone', value: '+201012345678' });
    expect(parseIdentifier('+20 (10) 1234-5678')).toEqual({
      kind: 'phone',
      value: '+201012345678',
    });
    expect(parseIdentifier('201012345678')).toEqual({ kind: 'phone', value: '+201012345678' });
  });

  it('keeps other countries in E.164 and refuses what is neither', () => {
    expect(normalizePhone('+971501234567')).toBe('+971501234567');
    expect(normalizePhone('12345')).toBeUndefined();
    expect(normalizePhone('+0123456789')).toBeUndefined();
    expect(parseIdentifier('mona')).toBeUndefined();
    expect(parseIdentifier('')).toBeUndefined();
  });
});
