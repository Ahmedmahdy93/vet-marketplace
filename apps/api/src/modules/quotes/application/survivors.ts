import type { ProductSource } from './ports.js';

/** Links of a merge chain followed at most, as Catalog's `follow` does. */
const MAX_MERGE_HOPS = 10;

/**
 * The product each id now stands for: itself, or the product it was merged into, followed to the
 * end. A merge moves the stores' offers to the product that stays, so an item asked for before
 * the merge is priced on the survivor's offer.
 */
export async function survivorsOf(
  products: ProductSource,
  ids: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const mergedInto = new Map<string, string>();
  let pending = [...new Set(ids)];
  for (let hop = 0; hop < MAX_MERGE_HOPS && pending.length > 0; hop += 1) {
    const { products: found } = await products.list({
      ids: pending,
      includeDeleted: true,
      limit: pending.length,
    });
    pending = [];
    for (const product of found) {
      if (product.mergedIntoId === null || mergedInto.has(product.id)) continue;
      mergedInto.set(product.id, product.mergedIntoId);
      if (!mergedInto.has(product.mergedIntoId)) pending.push(product.mergedIntoId);
    }
  }
  return new Map(
    ids.map((id): [string, string] => {
      let current = id;
      for (let hop = 0; hop < MAX_MERGE_HOPS; hop += 1) {
        const next = mergedInto.get(current);
        if (next === undefined) break;
        current = next;
      }
      return [id, current];
    }),
  );
}
