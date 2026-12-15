import { formatPrice, Money } from '@vet/money';
import { describe, expect, it } from 'vitest';
import {
  compileError,
  messageArguments,
  renderText,
  renderTranslation,
  whatsappValues,
  withAmounts,
  withDates,
} from './render.js';

describe('ICU rendering', () => {
  it('names the values a message uses once each, nested ones included', () => {
    expect(
      messageArguments(
        '{storeName}: {available, plural, one {# unit of {productName}} other {# units of {productName}}} ({storeName})',
      ),
    ).toEqual(['storeName', 'available', 'productName']);
    expect(messageArguments('Nothing to fill in')).toEqual([]);
  });

  it('says why a text does not compile', () => {
    expect(compileError('{storeName', 'en')).toBeDefined();
    expect(compileError('{available, plural, one {# one}}', 'ar')).toBeDefined();
    expect(compileError('{storeName}', 'ar')).toBeUndefined();
  });

  it('renders the six Arabic plural forms with Western digits', () => {
    const source =
      '{available, plural, =0 {لا عبوات} one {عبوة واحدة} two {عبوتان} few {# عبوات} many {# عبوة} other {# عبوة}}';
    expect(renderText(source, 'ar', { available: 0 })).toBe('لا عبوات');
    expect(renderText(source, 'ar', { available: 1 })).toBe('عبوة واحدة');
    expect(renderText(source, 'ar', { available: 2 })).toBe('عبوتان');
    expect(renderText(source, 'ar', { available: 3 })).toBe('3 عبوات');
    expect(renderText(source, 'ar', { available: 11 })).toBe('11 عبوة');
    expect(renderText(source, 'ar', { available: 100 })).toBe('100 عبوة');
  });

  it('renders the subject and the body in the language', () => {
    expect(
      renderTranslation(
        { subject: '{storeName} is approved', body: 'Welcome, {storeName}.' },
        'en',
        { storeName: 'Nile Vet Supplies' },
      ),
    ).toEqual({ subject: 'Nile Vet Supplies is approved', body: 'Welcome, Nile Vet Supplies.' });
    expect(renderTranslation({ subject: null, body: 'Hi' }, 'en', {}).subject).toBeNull();
  });

  it('lists WhatsApp placeholder values in the template order, blank when missing', () => {
    expect(whatsappValues(['storeName', 'reason'], { storeName: 'Nile', available: 3 })).toEqual([
      'Nile',
      '',
    ]);
  });
});

describe('withAmounts', () => {
  const values = { orderNumber: '1042-1', totalDue: '1285.5', lineCount: 3, note: 'abc' };

  it('writes the named amounts as prices in the language, Arabic or English', () => {
    expect(withAmounts(values, ['totalDue'], 'ar')).toEqual({
      ...values,
      totalDue: formatPrice(Money.of('1285.5'), 'ar'),
    });
    expect(withAmounts(values, ['totalDue'], 'en').totalDue).toBe(
      formatPrice(Money.of('1285.50'), 'en'),
    );
    expect(withAmounts(values, ['totalDue'], 'en').totalDue).toMatch(/^EGP\s1,285\.50$/);
    // Any other language gets the English way of writing it.
    expect(withAmounts(values, ['totalDue'], 'fr').totalDue).toBe(
      formatPrice(Money.of('1285.50'), 'en'),
    );
  });

  it('leaves alone what is not a named amount or not a decimal string', () => {
    expect(withAmounts(values, [], 'ar')).toBe(values);
    expect(withAmounts(values, ['note', 'lineCount', 'missing'], 'ar')).toEqual(values);
  });
});

describe('withDates', () => {
  const values = { dueDate: '2027-02-11', month: '2027-01', lineCount: 3, note: '2027' };

  it('writes the named days and months out in the language, with Western digits', () => {
    expect(withDates(values, ['dueDate', 'month'], 'en')).toEqual({
      ...values,
      dueDate: 'February 11, 2027',
      month: 'January 2027',
    });
    const arabic = withDates(values, ['dueDate', 'month'], 'ar');
    expect(arabic.dueDate).toContain('فبراير');
    expect(arabic.dueDate).toContain('2027');
    expect(arabic.dueDate).toMatch(/^11 /);
    expect(arabic.month).toContain('يناير');
    expect(arabic.month).toContain('2027');
  });

  it('leaves alone what is not a named day or month', () => {
    expect(withDates(values, [], 'ar')).toBe(values);
    expect(withDates(values, ['note', 'lineCount', 'missing'], 'en')).toEqual(values);
  });
});
