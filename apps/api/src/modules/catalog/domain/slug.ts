/**
 * Slugs (see "SEO" in the architecture doc): one per language, made of the words of the name
 * in that language, so an Arabic page has an Arabic address (percent-encoded on the wire).
 * NFC, lowercase, words joined by single hyphens, no punctuation, symbols or spaces. The
 * database checks the same rules; `*_slugs` tables keep every slug ever used so none is reused.
 */
export const MAX_SLUG_LENGTH = 120;

/** What may stand between words. Arabic diacritics and the tatweel are dropped, not separators. */
const SEPARATORS = /[\s\p{P}\p{S}\p{C}]+/gu;
const ARABIC_MARKS = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/gu;

/** One or more words of letters, digits or marks, joined by single hyphens. */
export const SLUG_PATTERN = /^[^\s\p{P}\p{S}\p{C}]+(?:-[^\s\p{P}\p{S}\p{C}]+)*$/u;

function trimTo(slug: string, max: number): string {
  const characters = Array.from(slug);
  if (characters.length <= max) return slug;
  return characters.slice(0, max).join('').replace(/-+$/u, '');
}

/** The slug of a name: empty when the name holds no letters or digits at all. */
export function slugify(name: string): string {
  const slug = name
    .normalize('NFC')
    .toLowerCase()
    .replace(ARABIC_MARKS, '')
    .replace(SEPARATORS, '-')
    .replace(/^-+|-+$/gu, '');
  return trimTo(slug, MAX_SLUG_LENGTH);
}

export function isValidSlug(slug: string): boolean {
  return (
    slug.length > 0 &&
    Array.from(slug).length <= MAX_SLUG_LENGTH &&
    slug === slug.normalize('NFC') &&
    slug === slug.toLowerCase() &&
    SLUG_PATTERN.test(slug)
  );
}

/** `slug-2`, `slug-3`: the next free address when the plain one is taken. */
export function slugWithSuffix(slug: string, n: number): string {
  const suffix = `-${String(n)}`;
  return `${trimTo(slug, MAX_SLUG_LENGTH - suffix.length)}${suffix}`;
}
