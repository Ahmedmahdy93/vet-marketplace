import type { z } from 'zod';
import type { SynonymGroup } from '../application/ports.js';
import type { SearchResults } from '../application/product-search.js';
import type { SearchResponse, SynonymGroupResponse } from './schemas.js';

export function searchBody(results: SearchResults): z.infer<typeof SearchResponse> {
  return {
    query: results.query,
    language: results.language,
    sort: results.sort,
    total: results.total,
    page: results.page,
    limit: results.limit,
    pageCount: results.pageCount,
    products: results.products.map((product) => ({
      id: product.id,
      name: product.name,
      slug: product.slug,
      language: product.language,
      image: product.image,
      category: product.category,
      brand: product.brand,
      pack: product.pack,
      speciesCodes: [...product.speciesCodes],
      offers: {
        count: product.offers.count,
        fromPrice: product.offers.fromPrice?.toJSON() ?? null,
        inStock: product.offers.inStock,
      },
    })),
    facets: {
      categories: results.facets.categories.map((facet) => ({ ...facet })),
      brands: results.facets.brands.map((facet) => ({ ...facet })),
      species: results.facets.species.map((facet) => ({ ...facet })),
    },
  };
}

export function synonymGroupBody(group: SynonymGroup): z.infer<typeof SynonymGroupResponse> {
  return {
    id: group.id,
    language: group.languageCode,
    words: group.words.map((word) => ({ ...word })),
    createdAt: group.createdAt.toISOString(),
  };
}
