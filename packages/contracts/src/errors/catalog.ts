import { def } from './definition.js';

/** Errors of the Catalog module: products, the terms that describe them, translations and slugs. */
export const catalog = {
  /** The translation names a language the platform does not have. */
  unknown_language: def<{ language: string }>(422),
  /** A term needs a name in at least one language. */
  translation_required: def(422),
  /** Species and pack units need a code. */
  code_required: def(422),
  /** The kind of term has no such field; `field` names it. */
  field_not_allowed: def<{ field: string }>(422),
  /** The parent must be an existing top-level category, and not the category itself. */
  invalid_parent: def(422),
  /** A category that has sub-categories cannot move under another category. */
  has_children: def(422),
  /** Another term of the kind has this code. */
  code_taken: def<{ code: string }>(409),
  /** Another entry has, or once had, this slug in this language; slugs are never reused. */
  slug_taken: def<{ language: string; slug: string }>(409),
  /** Another entry of the kind has this name in this language. */
  name_taken: def<{ language: string; name: string }>(409),
  /** Products or sub-categories still point at the term. */
  term_in_use: def(409),
  /** The term was deleted; restore it first. */
  term_deleted: def(409),
} as const;
