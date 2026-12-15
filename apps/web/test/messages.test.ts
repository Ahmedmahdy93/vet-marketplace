import { createTranslator, IntlErrorCode } from 'next-intl';
import { describe, expect, it } from 'vitest';
import ar from '../src/messages/ar.json';
import en from '../src/messages/en.json';

type Messages = Record<string, unknown>;

function flatten(messages: Messages, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(messages)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out.set(path, value);
    else if (typeof value === 'object' && value !== null) {
      for (const [k, v] of flatten(value as Messages, path)) out.set(k, v);
    } else throw new Error(`${path} is neither text nor a group`);
  }
  return out;
}

/**
 * The distinct ICU arguments: `{name}` or `{name, type, ...}`. A plural option's text, such as
 * `one {{n} day}`, is not one, and Arabic's six forms may repeat an argument more often than English.
 */
const placeholders = (text: string) =>
  [...new Set([...text.matchAll(/\{\s*(\w+)\s*[,}]/g)].map((m) => m[1]))].sort();

describe('UI messages', () => {
  const arabic = flatten(ar);
  const english = flatten(en);

  it('exist in both languages', () => {
    expect([...english.keys()].sort()).toEqual([...arabic.keys()].sort());
  });

  it('use the same placeholders in both languages', () => {
    for (const [key, text] of arabic) {
      expect(placeholders(english.get(key) ?? ''), key).toEqual(placeholders(text));
    }
  });

  it('are never empty', () => {
    for (const [key, text] of [...arabic, ...english]) expect(text.trim(), key).not.toBe('');
  });

  // A text that does not parse (a brace meant literally must be quoted: '{name}') renders as its
  // key in production and only logs on the server, so nothing else catches it.
  it.each([
    ['ar', ar, arabic],
    ['en', en, english],
  ] as const)('parse as ICU messages (%s)', (locale, messages, flat) => {
    const invalid: string[] = [];
    const t = createTranslator({
      locale,
      messages,
      onError: (error) => {
        if (error.code === IntlErrorCode.INVALID_MESSAGE) invalid.push(error.message);
      },
    });
    // The typed translator knows the keys of the real messages, not an arbitrary string.
    const translate = t as unknown as (key: string, values: Record<string, unknown>) => string;
    for (const key of flat.keys()) translate(key, {});
    expect(invalid).toEqual([]);
  });
});
