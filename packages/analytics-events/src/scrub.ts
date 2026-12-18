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

/**
 * Whether a GTIN's last digit is its check digit: the other digits weighted 3 and 1 alternately
 * from the right, and the total plus the check digit a multiple of ten.
 */
export function hasValidCheckDigit(digits: string): boolean {
  if (!/^[0-9]{8,14}$/u.test(digits)) return false;
  let total = 0;
  for (let index = digits.length - 2, weight = 3; index >= 0; index -= 1) {
    total += Number(digits[index]) * weight;
    weight = weight === 3 ? 1 : 3;
  }
  return (total + Number(digits.at(-1))) % 10 === 0;
}

/**
 * Whether analytics may keep digits alone as a barcode: 12, 13 or 14 digits with a valid check
 * digit that do not start like a phone number written in full (`00` for a call abroad, `20` for
 * Egypt's country code). Eight digits are never kept: a Cairo landline without its area code has
 * eight too, and a scan of a short EAN-8 is no loss to the counts.
 */
function isKeptBarcode(digits: string): boolean {
  return (
    /^[0-9]{12,14}$/u.test(digits) &&
    !digits.startsWith('00') &&
    !digits.startsWith('20') &&
    hasValidCheckDigit(digits)
  );
}

/** The longest term or campaign value kept. */
export const MAX_SCRUBBED_LENGTH = 100;

const DIACRITICS = /[ً-ْٰـ]/gu;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/u;
const DIGIT_RUN = /[0-9][0-9\s().-]{4,}[0-9]/u;

/**
 * A search term as analytics may keep it (architecture doc, "Analytics", "Events"): trimmed,
 * lower-cased, Arabic letter forms unified. Null for a term over 100 characters or holding an
 * email, a phone number, or a run of 6 or more digits that is not a whole barcode with a valid
 * check digit (`isKeptBarcode`). The API's search counters and the browser's `search_performed`
 * event both go through it.
 */
export function scrubSearchTerm(term: string | null | undefined): string | null {
  if (term === null || term === undefined) return null;
  const unified = asciiDigits(term.normalize('NFC'))
    .trim()
    .replaceAll(/\s+/gu, ' ')
    .toLowerCase()
    .replaceAll(DIACRITICS, '')
    .replaceAll(/[أإآٱ]/gu, 'ا')
    .replaceAll('ة', 'ه')
    .replaceAll('ى', 'ي');
  if (unified === '' || unified.length > MAX_SCRUBBED_LENGTH) return null;
  if (EMAIL.test(unified)) return null;
  if (isKeptBarcode(unified)) return unified;
  const digitsOnly = unified.replaceAll(/[^0-9]/gu, '');
  if (DIGIT_RUN.test(unified) && digitsOnly.length >= 6) return null;
  if (/[0-9]{6,}/u.test(unified)) return null;
  return unified;
}

/**
 * A campaign value from a landing address (`utm_source`, `utm_medium`, `utm_campaign`), under the
 * same rules as a search term: links are written by people, and one may carry an email or a
 * phone number.
 */
export function scrubCampaignValue(value: string | null | undefined): string | null {
  return scrubSearchTerm(value);
}

const HOST_NAME =
  /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/u;

/**
 * A referring site as analytics keeps it: its host name only, lower-cased and without `www.`,
 * never the path or query that could say who the visitor is. Null for anything that is not a
 * dotted host name, such as an IP address or `localhost`.
 */
export function scrubDomain(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const host = value
    .trim()
    .toLowerCase()
    .replace(/^www\./u, '');
  if (!HOST_NAME.test(host) || /^[0-9.]+$/u.test(host)) return null;
  return host;
}
