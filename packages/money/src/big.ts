import bigFactory from 'big.js';

/**
 * Our own big.js constructor, configured once and never shared with callers.
 * - strict: refuses JavaScript numbers, so a float can never sneak in.
 * - RM = 1: round half away from zero, matching PostgreSQL round() and Excel.
 * - NE / PE: never print exponent notation.
 */
export const Big = bigFactory();
Big.strict = true;
Big.RM = 1; // roundHalfUp in big.js terms means half away from zero
Big.NE = -20;
Big.PE = 40;

export type BigValue = InstanceType<typeof Big>;
