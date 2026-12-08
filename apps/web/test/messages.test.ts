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
});
