import { describe, expect, it } from 'vitest';
import {
  compileError,
  messageArguments,
  renderText,
  renderTranslation,
  whatsappValues,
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
