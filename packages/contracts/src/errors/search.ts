import { def } from './definition.js';

/** Errors of the Search module: the storefront's search and the staff lists behind it. */
export const search = {
  /** Not one of Egypt's active governorate codes. */
  unknown_region: def(422),
  /** The platform has no active language with that code. */
  unknown_language: def<{ language: string }>(422),
  /** The word already belongs to another synonym group of the language. */
  synonym_conflict: def<{ word: string }>(409),
  /** The word has no letters or digits a search could match. */
  invalid_word: def<{ word: string }>(422),
  /** A synonym group needs at least two different words. */
  synonyms_need_two_words: def(422),
  /** A list or group holds more words than allowed. */
  too_many_words: def<{ max: number }>(422),
} as const;
