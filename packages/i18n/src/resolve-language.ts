import {
  DEFAULT_LANGUAGE,
  isLanguage,
  LANGUAGES,
  type Language,
  primarySubtag,
} from './languages.js';

export type LanguageSource = 'query' | 'header' | 'default';

export interface ResolvedLanguage {
  language: Language;
  /** Where the choice came from. A response not chosen by `lang` is sent `Cache-Control: private`. */
  source: LanguageSource;
}

/**
 * Parses an Accept-Language header into tags, best first: by quality, then header order.
 * Tags with q=0 are dropped; `*` is kept so callers can treat it as "anything".
 */
export function parseAcceptLanguage(header: string): string[] {
  const entries = header
    .split(',')
    .map((part, index) => {
      const [tag = '', ...params] = part.trim().split(';');
      let quality = 1;
      for (const param of params) {
        const [key, value] = param.trim().split('=');
        if (key?.trim().toLowerCase() === 'q' && value !== undefined) {
          const parsed = Number(value);
          quality = Number.isFinite(parsed) ? Math.min(Math.max(parsed, 0), 1) : 0;
        }
      }
      return { tag: tag.trim(), quality, index };
    })
    .filter((entry) => entry.tag !== '' && entry.quality > 0);
  entries.sort((a, b) => b.quality - a.quality || a.index - b.index);
  return entries.map((entry) => entry.tag);
}

/**
 * Picks one language for a request, in this order (see "Choosing the language"):
 * 1. the `lang` query parameter, if it names an active language;
 * 2. Accept-Language, by quality, then primary subtag (`ar-EG` gives `ar`);
 * 3. the default, Arabic.
 */
export function resolveLanguage(input: {
  lang?: string | undefined;
  acceptLanguage?: string | undefined;
  active?: readonly Language[];
}): ResolvedLanguage {
  const active = input.active ?? LANGUAGES;
  const isActive = (value: string): value is Language =>
    isLanguage(value) && active.includes(value);

  if (input.lang !== undefined) {
    const lang = primarySubtag(input.lang);
    if (isActive(lang)) return { language: lang, source: 'query' };
  }
  if (input.acceptLanguage) {
    for (const tag of parseAcceptLanguage(input.acceptLanguage)) {
      if (tag === '*') break;
      const primary = primarySubtag(tag);
      if (isActive(primary)) return { language: primary, source: 'header' };
    }
  }
  const fallback = active.includes(DEFAULT_LANGUAGE)
    ? DEFAULT_LANGUAGE
    : (active[0] ?? DEFAULT_LANGUAGE);
  return { language: fallback, source: 'default' };
}
