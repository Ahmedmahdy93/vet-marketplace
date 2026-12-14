import { pickTranslation } from '@vet/i18n';
import { isLive, type ProductCopy, type TermCopy, type TermKind } from './copies.js';

/** Finds the terms a product names: by id, or by code for species and pack units. */
export interface TermLookup {
  byId(id: string): TermCopy | undefined;
  byCode(kind: TermKind, code: string): TermCopy | undefined;
}

export class TermIndex implements TermLookup {
  private readonly ids = new Map<string, TermCopy>();
  private readonly codes = new Map<string, TermCopy>();

  constructor(terms: readonly TermCopy[]) {
    for (const term of terms) {
      this.ids.set(term.termId, term);
      if (term.code !== null) this.codes.set(`${term.kind}:${term.code}`, term);
    }
  }

  byId(id: string): TermCopy | undefined {
    return this.ids.get(id);
  }

  byCode(kind: TermKind, code: string): TermCopy | undefined {
    return this.codes.get(`${kind}:${code}`);
  }
}

/** The text of one document, in one language; the vectors are generated in the database. */
export interface DocumentFields {
  readonly productId: string;
  readonly languageCode: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string | null;
  readonly brandName: string | null;
  readonly manufacturerName: string | null;
  /** The category's parent and the category, in that order. */
  readonly categoryNames: string;
  readonly speciesNames: string;
  readonly ingredientNames: string;
  /** "50 ml" in the document's language. */
  readonly packText: string | null;
  readonly barcode: string | null;
  readonly publishedAt: Date;
}

/** The languages to read a term's name in, for a document in `language`: it, the default, the rest. */
export type LanguageOrder = (language: string) => readonly string[];

function nameOf(term: TermCopy | undefined, order: readonly string[]): string | undefined {
  if (term === undefined) return undefined;
  return pickTranslation(term.translations, order)?.name;
}

function joinNames(names: readonly (string | undefined)[]): string {
  return names.filter((name): name is string => name !== undefined && name !== '').join(' ');
}

/**
 * The documents of a product: one per language it has text in, each naming its brand,
 * manufacturer, category (with the category's parent), species and active ingredients in that
 * language, falling back by whole row like every read (architecture doc, "Multilingual data").
 * A draft or deleted product has none.
 */
export function buildDocuments(
  product: ProductCopy,
  terms: TermLookup,
  orderFor: LanguageOrder,
): DocumentFields[] {
  if (!isLive(product)) return [];
  const category = terms.byId(product.categoryId);
  const parent =
    category?.parentId === null || category === undefined
      ? undefined
      : terms.byId(category.parentId);
  const brand = product.brandId === null ? undefined : terms.byId(product.brandId);
  const manufacturer =
    product.manufacturerId === null ? undefined : terms.byId(product.manufacturerId);
  const unit =
    product.packUnitCode === null ? undefined : terms.byCode('pack_unit', product.packUnitCode);
  const species = product.speciesCodes.map((code) => terms.byCode('species', code));
  const ingredients = product.ingredientIds.map((id) => terms.byId(id));
  const publishedAt = product.publishedAt ?? new Date(0);
  return product.translations.map((text) => {
    const order = orderFor(text.languageCode);
    const unitName = nameOf(unit, order) ?? product.packUnitCode;
    return {
      productId: product.productId,
      languageCode: text.languageCode,
      name: text.name,
      slug: text.slug,
      description: text.description,
      brandName: nameOf(brand, order) ?? null,
      manufacturerName: nameOf(manufacturer, order) ?? null,
      categoryNames: joinNames([nameOf(parent, order), nameOf(category, order)]),
      speciesNames: joinNames(species.map((term) => nameOf(term, order))),
      ingredientNames: joinNames(ingredients.map((term) => nameOf(term, order))),
      packText:
        product.packQuantity === null
          ? null
          : unitName === null
            ? String(product.packQuantity)
            : `${String(product.packQuantity)} ${unitName}`,
      barcode: product.barcode,
      publishedAt,
    };
  });
}
