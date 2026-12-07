import type { ErrorCode, ErrorParams, ValidationIssueCode } from '@vet/contracts';
import { IntlMessageFormat } from 'intl-messageformat';
import { type DigitStyle, type Language, localeTag } from './languages.js';
import ar from './messages/ar.json' with { type: 'json' };
import en from './messages/en.json' with { type: 'json' };

/**
 * UI and error text, as ICU messages keyed the same way in every language file. Arabic has
 * six plural forms, so counts always go through ICU `plural`, never string concatenation.
 * The web app reads the same files through next-intl; the native apps will get exports.
 */
const MESSAGES: Record<Language, Readonly<Record<string, string>>> = { ar, en };

export type MessageParams = Record<string, string | number | boolean | Date>;

const cache = new Map<string, IntlMessageFormat>();

export function messageKeys(language: Language): string[] {
  return Object.keys(MESSAGES[language]);
}

export function hasMessage(language: Language, key: string): boolean {
  return Object.hasOwn(MESSAGES[language], key);
}

/** Formats one message. Throws on a missing key, so a typo fails in tests rather than in production. */
export function formatMessage(
  language: Language,
  key: string,
  params: MessageParams = {},
  digits: DigitStyle = 'latn',
): string {
  const source = MESSAGES[language][key];
  if (source === undefined) throw new Error(`Missing ${language} message for "${key}"`);
  const locale = localeTag(language, digits);
  const cacheKey = `${locale}\u0000${key}`;
  let format = cache.get(cacheKey);
  if (!format) {
    format = new IntlMessageFormat(source, locale);
    cache.set(cacheKey, format);
  }
  const result = format.format(params);
  return typeof result === 'string' ? result : String(result);
}

export interface ErrorText {
  title: string;
  detail: string;
}

/** The title and detail of a problem, for `ProblemDetails`. */
export function errorText(
  language: Language,
  code: ErrorCode,
  params: ErrorParams = {},
): ErrorText {
  return {
    title: formatMessage(language, `errors.${code}.title`, params),
    detail: formatMessage(language, `errors.${code}.detail`, params),
  };
}

/** The detail of one field-level validation issue. */
export function validationIssueText(
  language: Language,
  code: ValidationIssueCode,
  params: ErrorParams = {},
): string {
  return formatMessage(language, code, params);
}
