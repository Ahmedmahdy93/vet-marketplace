import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  DomainError,
  ERROR_CODES,
  errorDefinition,
  isErrorCode,
  isValidationIssueCode,
  type ParamsFor,
} from './errors/index.js';
import { ERROR_CODE_PATTERN } from './problem-details.js';

describe('error catalog', () => {
  it('knows its codes and their statuses', () => {
    expect(isErrorCode('common.not_found')).toBe(true);
    expect(errorDefinition('common.not_found').status).toBe(404);
    expect(errorDefinition('common.rate_limited').status).toBe(429);
  });

  it('rejects unknown prefixes, unknown reasons and malformed codes', () => {
    expect(isErrorCode('billing.failed')).toBe(false);
    expect(isErrorCode('common.nope')).toBe(false);
    expect(isErrorCode('common')).toBe(false);
    expect(isErrorCode('Common.Not_Found')).toBe(false);
  });

  it('lists every code in the snake_case shape the API promises', () => {
    expect(ERROR_CODES.length).toBeGreaterThan(10);
    for (const code of ERROR_CODES) expect(code).toMatch(ERROR_CODE_PATTERN);
  });

  it('separates field-level validation reasons from problem codes', () => {
    expect(isValidationIssueCode('validation.required')).toBe(true);
    expect(isValidationIssueCode('validation.whatever')).toBe(false);
    expect(isErrorCode('validation.required')).toBe(false);
  });
});

describe('DomainError', () => {
  it('carries the code and typed params', () => {
    const error = new DomainError('common.rate_limited', { retryAfterSeconds: 2 });
    expect(error.code).toBe('common.rate_limited');
    expect(error.params).toEqual({ retryAfterSeconds: 2 });
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('DomainError');
  });

  it('may name the fields or records it is about', () => {
    const plain = new DomainError('common.not_found');
    expect(plain.errors).toEqual([]);
    const gaps = new DomainError('catalog.publish_incomplete', { count: 1 }, [
      { pointer: '/packQuantity', code: 'validation.required' },
    ]);
    expect(gaps.errors).toEqual([{ pointer: '/packQuantity', code: 'validation.required' }]);
  });

  it('needs no params for codes without any', () => {
    expect(new DomainError('common.not_found').params).toEqual({});
    expectTypeOf<ParamsFor<'common.rate_limited'>>().toEqualTypeOf<{ retryAfterSeconds: number }>();
    // @ts-expect-error a typo in the code fails the build
    expect(() => new DomainError('common.not_fuond')).not.toThrow();
  });
});
