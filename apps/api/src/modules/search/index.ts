/**
 * Public interface of the Search module.
 * Other modules may import only from this file. Everything in domain/, application/,
 * infrastructure/ and api/ is private, and the boundary lint rule fails the build if
 * another module reaches into it.
 */
export {
  ProductSearch,
  type SearchFacets,
  type SearchInput,
  type SearchResultItem,
  type SearchResults,
} from './application/product-search.js';
export { SearchModule } from './search.module.js';
