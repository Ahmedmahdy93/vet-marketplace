/**
 * Request text is normalised before validation (see "Error handling"): Unicode NFC, and
 * Arabic-Indic (٠١٢) and Persian (۰۱۲) digits become ASCII, with the Arabic decimal
 * separator (٫) becoming a dot. So "٠١٠١٢٣٤٥٦٧٨" validates as a phone number and
 * "١٢٫٥" as the amount 12.5, whatever keyboard the person typed on.
 */

const ARABIC_INDIC_ZERO = 0x0660;
const PERSIAN_ZERO = 0x06f0;
const ARABIC_DECIMAL_SEPARATOR = '٫';
const DIGITS = /[٠-٩۰-۹٫]/g;

function asciiDigit(char: string): string {
  const code = char.codePointAt(0) ?? 0;
  if (char === ARABIC_DECIMAL_SEPARATOR) return '.';
  if (code >= ARABIC_INDIC_ZERO && code <= ARABIC_INDIC_ZERO + 9)
    return String(code - ARABIC_INDIC_ZERO);
  return String(code - PERSIAN_ZERO);
}

export function normalizeText(text: string): string {
  return text.normalize('NFC').replace(DIGITS, asciiDigit);
}

/** Applies normalizeText to every string inside a JSON-like value; keys are left as they are. */
export function normalizeDeep<T>(value: T): T {
  if (typeof value === 'string') return normalizeText(value) as T;
  if (Array.isArray(value)) return value.map((item: unknown) => normalizeDeep(item)) as T;
  if (
    value !== null &&
    typeof value === 'object' &&
    Object.getPrototypeOf(value) === Object.prototype
  ) {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      out[key] = normalizeDeep(item);
    }
    return out as T;
  }
  return value;
}
