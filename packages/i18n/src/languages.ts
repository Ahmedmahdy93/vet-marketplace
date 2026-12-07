/**
 * The languages the platform speaks. Arabic is the default; English second.
 * Platform's `languages` table will own activation later; until then this list is the active set.
 */
export const LANGUAGES = ['ar', 'en'] as const;

export type Language = (typeof LANGUAGES)[number];

export const DEFAULT_LANGUAGE: Language = 'ar';

export type TextDirection = 'rtl' | 'ltr';

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value);
}

/** `ar-EG` gives `ar`; `EN` gives `en`. */
export function primarySubtag(tag: string): string {
  return tag.trim().split('-')[0]?.toLowerCase() ?? '';
}

export function directionOf(language: Language): TextDirection {
  return language === 'ar' ? 'rtl' : 'ltr';
}

/**
 * Locale tags for Intl. Egypt's region and an explicit numbering system, so the server and
 * the browser print the same digits. Western digits in Arabic are the current proposal.
 */
export type DigitStyle = 'latn' | 'arab';

export function localeTag(language: Language, digits: DigitStyle = 'latn'): string {
  return `${language}-EG-u-nu-${digits}`;
}
