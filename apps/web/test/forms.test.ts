import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/lib/api/problem';
import { safeNextPath } from '../src/lib/auth/next-path';
import { failed, fieldErrors, IDLE, text, textValues } from '../src/lib/forms';

const problem = {
  status: 422,
  code: 'common.validation_failed',
  title: 'Invalid request',
  requestId: 'req-1',
  errors: [
    { pointer: '/identifier', code: 'validation.invalid_format', detail: 'Not an email or phone' },
    { pointer: '/identifier', code: 'validation.too_short', detail: 'Too short' },
    { pointer: '/lines/0/quantity', code: 'validation.too_small', detail: 'At least 1' },
    { code: 'orders.offer_unavailable', detail: 'Offer gone', offerId: 'o1' },
  ],
};

describe('fieldErrors', () => {
  it('maps JSON pointers to field names, keeping the first message per field', () => {
    expect(fieldErrors(problem)).toEqual({
      identifier: 'Not an email or phone',
      'lines.0.quantity': 'At least 1',
    });
  });

  it('is empty when the problem names no fields', () => {
    expect(fieldErrors({ status: 401, code: 'identity.invalid_credentials' })).toEqual({});
  });
});

describe('form data helpers', () => {
  it('trims the named text fields and leaves out missing ones and files', () => {
    const data = new FormData();
    data.set('identifier', '  someone@example.com ');
    data.set('name', 'Dr. Mona');
    data.set('upload', new Blob(['x']));
    expect(textValues(data, ['identifier', 'name', 'missing', 'upload'] as const)).toEqual({
      identifier: 'someone@example.com',
      name: 'Dr. Mona',
    });
    expect(text(data, 'name')).toBe('Dr. Mona');
    expect(text(data, 'missing')).toBe('');
  });
});

describe('failed', () => {
  it('turns an ApiError into the error state with the values to show again', () => {
    const state = failed(new ApiError(problem), { identifier: 'x' });
    expect(state).toEqual({
      status: 'error',
      problem,
      fields: { identifier: 'Not an email or phone', 'lines.0.quantity': 'At least 1' },
      values: { identifier: 'x' },
    });
  });

  it('carries a message key when the form must say something of its own', () => {
    const state = failed(new ApiError(problem), {}, 'signUp.existingAccount');
    expect(state.status === 'error' && state.messageKey).toBe('signUp.existingAccount');
  });

  it('rethrows anything that is not an API failure, such as a redirect', () => {
    const redirect = new Error('NEXT_REDIRECT');
    expect(() => failed(redirect, {})).toThrow(redirect);
  });

  it('starts idle', () => {
    expect(IDLE).toEqual({ status: 'idle' });
  });
});

describe('safeNextPath', () => {
  it('keeps paths of this site and falls back for anything else', () => {
    expect(safeNextPath('/account/security')).toBe('/account/security');
    expect(safeNextPath('/account?tab=1')).toBe('/account?tab=1');
    expect(safeNextPath(undefined)).toBe('/account');
    expect(safeNextPath('', '/')).toBe('/');
    expect(safeNextPath('account')).toBe('/account');
    expect(safeNextPath('//evil.example')).toBe('/account');
    expect(safeNextPath('/\\evil.example')).toBe('/account');
    expect(safeNextPath('https://evil.example/x')).toBe('/account');
    expect(safeNextPath('/x:y')).toBe('/account');
    expect(safeNextPath('/a b')).toBe('/account');
    expect(safeNextPath(['/a', '/b'])).toBe('/account');
  });
});
