/**
 * How reads of translated rows fall back (see "Multilingual data" in the architecture doc):
 * the requested language first, then the default, then the other active languages in their
 * order. A read takes the first whole row in that order; an empty optional field is never
 * filled from another language. Every module's translation tables are read this way.
 */

export interface Translated {
  readonly languageCode: string;
}

/** The languages to try, in order, without repeats. */
export function fallbackOrder(
  requested: string,
  defaultLanguage: string,
  active: readonly string[],
): string[] {
  const order: string[] = [];
  for (const code of [requested, defaultLanguage, ...active]) {
    if (!order.includes(code)) order.push(code);
  }
  return order;
}

/** The first row whose language comes first in `order`; undefined when none of the rows' languages is listed. */
export function pickTranslation<T extends Translated>(
  rows: readonly T[],
  order: readonly string[],
): T | undefined {
  for (const code of order) {
    const row = rows.find((candidate) => candidate.languageCode === code);
    if (row !== undefined) return row;
  }
  return undefined;
}
