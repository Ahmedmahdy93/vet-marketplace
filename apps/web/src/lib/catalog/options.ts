/**
 * Turns the API's terms into what the forms and filters offer: names in the page's language
 * (falling back through the platform's order), sorted the way people read a list. Pure, so the
 * unit tests cover it; the pages call it after loading.
 */
import {
  byName,
  type CatalogTerm,
  categoryTree,
  type Language,
  nameOf,
  type TermKind,
} from './forms';

export interface IdOption {
  readonly id: string;
  readonly name: string;
}

export interface CodeOption {
  readonly code: string;
  readonly name: string;
}

export interface CategoryOption extends IdOption {
  readonly children: readonly IdOption[];
}

/** The languages as editor columns, in `order`. */
export function orderedLanguages(
  languages: readonly Language[],
  order: readonly string[],
): Language[] {
  return order.flatMap((code) => {
    const language = languages.find((candidate) => candidate.code === code);
    return language === undefined ? [] : [language];
  });
}

const live = (terms: readonly CatalogTerm[]): CatalogTerm[] =>
  terms.filter((term) => term.deletedAt === null);

/** Live terms by id, named and sorted. */
export function idOptions(
  terms: readonly CatalogTerm[],
  locale: string,
  order: readonly string[],
): IdOption[] {
  return live(terms)
    .map((term) => ({ id: term.id, name: nameOf(term.translations, order, term.id) }))
    .sort(byName(locale, (option) => option.name));
}

/** Live species and pack units by code, named and sorted; a term without a code is left out. */
export function codeOptions(
  terms: readonly CatalogTerm[],
  locale: string,
  order: readonly string[],
): CodeOption[] {
  return live(terms)
    .flatMap((term) =>
      term.code === null
        ? []
        : [{ code: term.code, name: nameOf(term.translations, order, term.code) }],
    )
    .sort(byName(locale, (option) => option.name));
}

/** Live top-level categories with their live children, in position order, named. */
export function categoryOptions(
  categories: readonly CatalogTerm[],
  order: readonly string[],
): CategoryOption[] {
  return categoryTree(live(categories)).map(({ term, children }) => ({
    id: term.id,
    name: nameOf(term.translations, order, term.id),
    children: children.map((child) => ({
      id: child.id,
      name: nameOf(child.translations, order, child.id),
    })),
  }));
}

/** A category's parents to choose from: the live top-level ones, never the category itself. */
export function parentOptions(
  categories: readonly CatalogTerm[],
  locale: string,
  order: readonly string[],
  selfId?: string,
): IdOption[] {
  return idOptions(
    categories.filter((category) => category.parentId === null && category.id !== selfId),
    locale,
    order,
  );
}

/** Names by id, for lists that show what a product points at. */
export function namesById(
  terms: readonly CatalogTerm[],
  order: readonly string[],
): Map<string, string> {
  return new Map(terms.map((term) => [term.id, nameOf(term.translations, order, term.id)]));
}

/** The singular message key of a kind's items; the plural one is the kind's own. */
export const KIND_OF_ENTITY: Record<string, TermKind> = {
  category: 'categories',
  brand: 'brands',
  manufacturer: 'manufacturers',
  species: 'species',
  active_ingredient: 'active-ingredients',
  pack_unit: 'pack-units',
};
