/**
 * Public interface of the Catalog module.
 * Other modules may import only from this file. Everything in domain/, application/,
 * infrastructure/ and api/ is private, and the boundary lint rule fails the build if
 * another module reaches into it.
 */
export { CatalogModule } from './catalog.module.js';
export { CatalogTerms, type ResolvedTerm } from './application/terms.js';
export { TERM_KINDS, type TermKind } from './domain/term.js';
