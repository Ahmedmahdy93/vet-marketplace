/** Longest query the search accepts; the rest is cut, not refused. */
export const MAX_QUERY_LENGTH = 120;
/** Words of a query that take part in the search; the rest are ignored. */
export const MAX_QUERY_TOKENS = 8;
/** A word this long or longer also matches as a prefix when it is the last one (typing). */
export const MIN_PREFIX_LENGTH = 3;
/** A query this long or longer also matches names by trigram similarity (typos). */
export const MIN_FUZZY_LENGTH = 4;
/** The lowest word similarity between the query and a name that counts as a match. */
export const FUZZY_THRESHOLD = 0.5;

export type Script = 'arabic' | 'latin' | 'other';

const ARABIC_LETTERS = /[ؠ-يٮ-ەۺ-ۿ]/gu;
const LATIN_LETTERS = /[a-z]/giu;

/** Which script carries the text: Arabic letters against Latin ones, the larger count wins. */
export function scriptOf(text: string): Script {
  const arabic = text.match(ARABIC_LETTERS)?.length ?? 0;
  const latin = text.match(LATIN_LETTERS)?.length ?? 0;
  if (arabic === 0 && latin === 0) return 'other';
  return arabic >= latin ? 'arabic' : 'latin';
}

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** The same text with Arabic-Indic and Persian digits as ASCII digits. */
export function asciiDigits(text: string): string {
  return text.replace(/[٠-٩۰-۹]/gu, (digit) => {
    const index = ARABIC_DIGITS.indexOf(digit);
    return String(index === -1 ? PERSIAN_DIGITS.indexOf(digit) : index);
  });
}

/**
 * Whether digits alone are a GTIN barcode: 8, 12, 13 or 14 of them, and not an Egyptian mobile
 * number (11 digits from 01, or 12 from the country code 20), which must never be kept.
 */
export function isBarcode(digits: string): boolean {
  if (!/^[0-9]{8}$|^[0-9]{12,14}$/u.test(digits)) return false;
  return !(digits.length === 12 && digits.startsWith('20'));
}

/** The query as a GTIN barcode when it is only that, else null. */
export function barcodeOf(query: string): string | null {
  const digits = asciiDigits(query.trim());
  return isBarcode(digits) ? digits : null;
}

/** The lists the application applies to a query's stems: Search's tables, per language. */
export interface QueryLexicon {
  isStopWord(language: 'ar' | 'en', stem: string): boolean;
  /** The other stems of the group the stem belongs to, if any. */
  synonymsOf(language: 'ar' | 'en', stem: string): readonly string[] | undefined;
}

/** The lexicon a stem is looked up in: Arabic letters mean the Arabic lists. */
export function lexiconLanguageOf(stem: string): 'ar' | 'en' {
  return scriptOf(stem) === 'arabic' ? 'ar' : 'en';
}

function lexeme(stem: string, prefix: boolean): string {
  const quoted = `'${stem.replaceAll('\\', '\\\\').replaceAll("'", "''")}'`;
  return prefix ? `${quoted}:*` : quoted;
}

/**
 * The tsquery text for the stems `search.normalize_text` made of a query: stop words dropped
 * (unless nothing else is left), each stem joined with its synonyms, the last word also as a
 * prefix when it is long enough, all words required. Null when there is nothing to search for.
 * The same text serves the simple configuration (Arabic documents) and the english one, which
 * stems the Latin words itself.
 */
/** The stems a query keeps: its stop words dropped, unless it holds nothing else, and at most MAX_QUERY_TOKENS. */
export function keptStems(stems: readonly string[], lexicon: QueryLexicon): string[] {
  const words = stems.filter((stem) => stem !== '');
  const kept = words.filter((stem) => !lexicon.isStopWord(lexiconLanguageOf(stem), stem));
  return (kept.length === 0 ? words : kept).slice(0, MAX_QUERY_TOKENS);
}

export function tsqueryOf(stems: readonly string[], lexicon: QueryLexicon): string | null {
  const terms = keptStems(stems, lexicon);
  if (terms.length === 0) return null;
  return terms
    .map((stem, index) => {
      const prefix = index === terms.length - 1 && stem.length >= MIN_PREFIX_LENGTH;
      const synonyms = lexicon.synonymsOf(lexiconLanguageOf(stem), stem) ?? [];
      const alternatives = [stem, ...synonyms.filter((other) => other !== stem)];
      if (alternatives.length === 1) return lexeme(stem, prefix);
      return `(${alternatives.map((alternative) => lexeme(alternative, prefix)).join(' | ')})`;
    })
    .join(' & ');
}

const DIACRITICS = /[ً-ْٰـ]/gu;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/u;
const DIGIT_RUN = /[0-9][0-9\s().-]{4,}[0-9]/u;

/**
 * A search term as the analytics counters may keep it (architecture doc, "Analytics"): trimmed,
 * lower-cased, Arabic letter forms unified. Null for a term over 100 characters or holding an
 * email, a phone number, or a run of 6 or more digits that is not a whole barcode.
 */
export function scrubSearchTerm(term: string): string | null {
  const unified = asciiDigits(term.normalize('NFC'))
    .trim()
    .replaceAll(/\s+/gu, ' ')
    .toLowerCase()
    .replaceAll(DIACRITICS, '')
    .replaceAll(/[أإآٱ]/gu, 'ا')
    .replaceAll('ة', 'ه')
    .replaceAll('ى', 'ي');
  if (unified === '' || unified.length > 100) return null;
  if (EMAIL.test(unified)) return null;
  if (isBarcode(unified)) return unified;
  const digitsOnly = unified.replaceAll(/[^0-9]/gu, '');
  if (DIGIT_RUN.test(unified) && digitsOnly.length >= 6) return null;
  if (/[0-9]{6,}/u.test(unified)) return null;
  return unified;
}
