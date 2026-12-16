/**
 * The duplicate finder (spec, "Admin and operations": merge duplicates; the first supplier's file
 * may describe products the catalog already has under other names). Two live products are a
 * candidate pair when a name of one is close to a name of the other in the same language
 * (trigram similarity, computed in the database), and the pair scores higher when the products
 * also share a brand, a pack size or a category. Staff merge a pair or dismiss it.
 */
export const DUPLICATE_REASONS = [
  'same_name',
  'similar_name',
  'same_brand',
  'same_pack',
  'same_category',
] as const;
export type DuplicateReason = (typeof DUPLICATE_REASONS)[number];

/** Names closer than this in one language make a pair worth showing. */
export const MIN_NAME_SIMILARITY = 0.45;
/** Pairs scoring below this are left out even when the names are close enough. */
export const DEFAULT_MIN_SCORE = 0.5;
/** An import row whose name is this close to an existing product gets a warning. */
export const WARNING_NAME_SIMILARITY = 0.6;

export interface PairSignals {
  /** The best trigram similarity between a name of each, 0 to 1. */
  readonly nameSimilarity: number;
  /** The same name, case ignored, in some language. */
  readonly sameName: boolean;
  readonly sameBrand: boolean;
  readonly samePack: boolean;
  readonly sameCategory: boolean;
}

export interface PairScore {
  /** 0 to 1, two decimals. */
  readonly score: number;
  readonly reasons: readonly DuplicateReason[];
}

const BRAND_WEIGHT = 0.15;
const PACK_WEIGHT = 0.1;
const CATEGORY_WEIGHT = 0.05;

/** How alike the pair is: the name similarity, lifted by what else the two share, capped at 1. */
export function scorePair(signals: PairSignals): PairScore {
  const reasons: DuplicateReason[] = [];
  let score = signals.sameName ? 1 : signals.nameSimilarity;
  if (signals.sameName) reasons.push('same_name');
  else if (signals.nameSimilarity >= MIN_NAME_SIMILARITY) reasons.push('similar_name');
  if (signals.sameBrand) {
    score += BRAND_WEIGHT;
    reasons.push('same_brand');
  }
  if (signals.samePack) {
    score += PACK_WEIGHT;
    reasons.push('same_pack');
  }
  if (signals.sameCategory) {
    score += CATEGORY_WEIGHT;
    reasons.push('same_category');
  }
  return { score: Math.round(Math.min(1, score) * 100) / 100, reasons };
}

/** The two ids of a pair in the order the dismissals table keeps them. */
export function orderedPair(a: string, b: string): readonly [string, string] {
  return a < b ? [a, b] : [b, a];
}
