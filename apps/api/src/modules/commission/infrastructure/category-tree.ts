import type { CatalogTerms } from '../../catalog/index.js';
import type { CategoryTree } from '../application/ports.js';

/** Deeper than any real category tree: stops a cycle in the data from looping. */
const MAX_DEPTH = 20;

/** Catalog's live categories, read through its public interface, as the chains the rate lookup walks. */
export class CatalogCategoryTree implements CategoryTree {
  constructor(private readonly terms: CatalogTerms) {}

  async chainsOf(categoryIds: readonly string[]): Promise<ReadonlyMap<string, readonly string[]>> {
    const categories = await this.terms.list('category', { includeDeleted: false });
    const parents = new Map(categories.map((category) => [category.id, category.parentId]));
    const chains = new Map<string, readonly string[]>();
    for (const categoryId of categoryIds) {
      if (!parents.has(categoryId)) continue;
      const chain: string[] = [];
      let next: string | null | undefined = categoryId;
      while (next !== null && next !== undefined && chain.length < MAX_DEPTH) {
        if (chain.includes(next)) break;
        chain.push(next);
        next = parents.get(next);
      }
      chains.set(categoryId, chain);
    }
    return chains;
  }
}
