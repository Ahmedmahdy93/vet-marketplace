import type { ProductFormOptions } from '@/components/catalog/product-form';
import { categoryOptions, codeOptions, idOptions } from './options';
import type { ProductOptions } from './server';

/** The loaded terms as the product form's selects and boxes, named in the page's language. */
export function productFormOptions(
  options: ProductOptions,
  locale: string,
  order: readonly string[],
): ProductFormOptions {
  return {
    categories: categoryOptions(options.categories, order),
    brands: idOptions(options.brands, locale, order),
    manufacturers: idOptions(options.manufacturers, locale, order),
    species: codeOptions(options.species, locale, order),
    packUnits: codeOptions(options.packUnits, locale, order),
    ingredients: idOptions(options.ingredients, locale, order),
    taxCategories: options.taxCategories,
  };
}
