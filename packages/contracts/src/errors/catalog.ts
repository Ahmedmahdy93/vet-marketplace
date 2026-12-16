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
  /** A field points at a term, pack unit or tax category that does not exist or is deleted; `field` names it. */
  unknown_reference: def<{ field: string; value: string }>(422),
  /** Publishing needs name, slug and description in every required language and a pack size; `errors` lists the gaps. */
  publish_incomplete: def<{ count: number }>(422),
  /** Another live product has this barcode. */
  barcode_taken: def<{ barcode: string }>(409),
  /** A product holds at most `max` images. */
  too_many_images: def<{ max: number }>(422),
  /** No object with the given key was uploaded. */
  image_upload_missing: def(422),
  /** The uploaded object is already an image of a product. */
  image_already_attached: def(409),
  /** The product was deleted and cannot change. */
  product_deleted: def(409),
  /** The product is already published. */
  already_published: def(409),
  /** The product is not published. */
  not_published: def(409),
  /** A cell names a term by a name or slug that several terms share; `field` names the cell. */
  ambiguous_reference: def<{ field: string; value: string }>(422),
  /** The CSV file has cells the import cannot take; `errors` lists them by row and column. Nothing was changed. */
  import_invalid: def<{ count: number }>(422),
  /** No object with the given key was uploaded. */
  import_upload_missing: def(422),
  /** The file is not UTF-8 text in CSV form. */
  import_unreadable: def(422),
  /** The file has no header line. */
  import_empty: def(422),
  /** The header names a column this kind of file does not have. */
  import_unknown_column: def<{ column: string }>(422),
  /** The header names a column twice. */
  import_duplicate_column: def<{ column: string }>(422),
  /** The file has more rows than one import takes. */
  import_too_large: def<{ max: number }>(422),
  /** A product cannot be merged into itself. */
  merge_same_product: def(422),
  /** The product to keep is a draft while the duplicate is published; the storefront would lose the product. */
  merge_target_draft: def(409),
  /** The product request was already approved, rejected or withdrawn. */
  request_not_open: def<{ status: string }>(409),
  /** No object with one of the given keys was uploaded. */
  request_image_upload_missing: def(422),
  /** An import row, or a request, looks like an existing product; `name` and `productId` say which. A warning, never a refusal. */
  possible_duplicate: def<{ name: string; productId: string; score: number }>(422),
} as const;
