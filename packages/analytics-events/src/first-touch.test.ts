import { describe, expect, it } from 'vitest';
import {
  type FirstTouch,
  firstTouchFromLanding,
  parseFirstTouch,
  serializeFirstTouch,
} from './first-touch.js';

const direct: FirstTouch = { source: null, medium: null, campaign: null, referrerDomain: null };

describe('firstTouchFromLanding', () => {
  it('takes the campaign values and the referring site', () => {
    expect(
      firstTouchFromLanding(
        'https://shop.example/ar/products/x?utm_source=Facebook&utm_medium=cpc&utm_campaign=Launch%202027&ref=1',
        'https://l.facebook.com/l.php?u=https%3A%2F%2Fshop.example',
      ),
    ).toEqual({
      source: 'facebook',
      medium: 'cpc',
      campaign: 'launch 2027',
      referrerDomain: 'l.facebook.com',
    });
  });

  it('calls a visit from nowhere, or from the site itself, direct', () => {
    expect(firstTouchFromLanding('https://shop.example/ar', '')).toEqual(direct);
    expect(firstTouchFromLanding('https://www.shop.example/ar', 'https://shop.example/en')).toEqual(
      direct,
    );
  });

  it('drops values that could identify someone', () => {
    expect(
      firstTouchFromLanding(
        'https://shop.example/?utm_source=mail&utm_campaign=hi%20mahdy%40example.com',
        'android-app://com.google.android.gm/',
      ),
    ).toEqual({ ...direct, source: 'mail' });
  });

  it('answers null for an address that does not parse', () => {
    expect(firstTouchFromLanding('not a url', '')).toBeNull();
  });
});

describe('serializeFirstTouch and parseFirstTouch', () => {
  it('round-trips through one ASCII line', () => {
    const touch: FirstTouch = {
      source: 'فيسبوك',
      medium: 'cpc',
      campaign: 'launch, 2027; spring',
      referrerDomain: 'google.com',
    };
    const text = serializeFirstTouch(touch);
    expect(text).toMatch(/^[\x21-\x7e]+$/u);
    expect(text).not.toMatch(/[;,\s"\\]/u);
    expect(parseFirstTouch(text)).toEqual(touch);
    expect(parseFirstTouch(serializeFirstTouch(direct))).toEqual(direct);
    expect(serializeFirstTouch(direct)).toBe('v=1');
  });

  it('scrubs what comes back and refuses anything else', () => {
    expect(parseFirstTouch('v=1&s=a%40b.com&r=evil.com%2Fx')).toEqual(direct);
    expect(parseFirstTouch('s=google')).toBeNull();
    expect(parseFirstTouch('v=2&s=google')).toBeNull();
    expect(parseFirstTouch('')).toBeNull();
    expect(parseFirstTouch(undefined)).toBeNull();
    expect(parseFirstTouch(`v=1&s=${'x'.repeat(3000)}`)).toBeNull();
  });
});
