import { DomainError } from '@vet/contracts';
import { slugWithSuffix } from '../domain/slug.js';

/** How many `-2`, `-3` suffixes to try before giving up on an automatic slug. */
const SLUG_ATTEMPTS = 50;

/**
 * Reserves `wanted` for one entry in one language through `reserve`, which answers true when the
 * slug now belongs to the entry (new or already its own). A slug made from a name tries `-2`,
 * `-3` and so on when taken; a slug the client chose must be free (409 `catalog.slug_taken`).
 * An empty slug (a name without letters or digits) falls back to `fallback`.
 */
export async function reserveFreeSlug(
  wanted: string,
  languageCode: string,
  fromName: boolean,
  fallback: string,
  reserve: (slug: string) => Promise<boolean>,
): Promise<string> {
  const base = wanted === '' ? fallback : wanted;
  if (await reserve(base)) return base;
  if (fromName) {
    for (let n = 2; n <= SLUG_ATTEMPTS; n += 1) {
      const candidate = slugWithSuffix(base, n);
      if (await reserve(candidate)) return candidate;
    }
  }
  throw new DomainError('catalog.slug_taken', { language: languageCode, slug: base });
}
