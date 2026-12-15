import { DomainError } from '@vet/contracts';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { auditEvent } from '../../../shared/events/audit.js';
import { type DuplicateReason, scorePair } from '../domain/duplicates.js';
import type { Product } from '../domain/product.js';
import type { DuplicatesRepository, EventPublisher, ProductsRepository } from './ports.js';

export interface DuplicateListFilter {
  readonly productId?: string | undefined;
  readonly minScore: number;
  /** 1-based. */
  readonly page: number;
  readonly limit: number;
}

export interface ScoredPair {
  readonly product: Product;
  readonly other: Product;
  readonly score: number;
  readonly reasons: readonly DuplicateReason[];
}

export interface DuplicateListPage {
  readonly pairs: readonly ScoredPair[];
  readonly total: number;
}

const ENTITY_TYPE = 'catalog.product';

/**
 * The duplicate finder (spec, "Admin and operations": merge duplicates; plan, Phase 6: duplicate
 * merging). Two live products are a candidate pair when a name of theirs in one language is the
 * same or close (trigram similarity); a shared brand, pack size or category raises the score
 * (`domain/duplicates.ts`). Staff merge a pair or dismiss it as two different products; a
 * dismissal is remembered until it is restored, and both are audited.
 */
export class ProductDuplicates {
  constructor(
    private readonly duplicates: DuplicatesRepository,
    private readonly products: ProductsRepository,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  async list(filter: DuplicateListFilter): Promise<DuplicateListPage> {
    if (filter.productId !== undefined) await this.live(filter.productId);
    const page = await this.duplicates.findPairs({
      productId: filter.productId,
      minScore: filter.minScore,
      offset: (filter.page - 1) * filter.limit,
      limit: filter.limit,
    });
    const ids = [...new Set(page.pairs.flatMap((pair) => [pair.productId, pair.otherId]))];
    const products = new Map<string, Product>();
    if (ids.length > 0) {
      const found = await this.products.list({ includeDeleted: false, ids, limit: ids.length });
      for (const product of found.products) products.set(product.id, product);
    }
    const pairs: ScoredPair[] = [];
    for (const pair of page.pairs) {
      const product = products.get(pair.productId);
      const other = products.get(pair.otherId);
      if (product === undefined || other === undefined) continue;
      const { score, reasons } = scorePair(pair);
      pairs.push({ product, other, score, reasons });
    }
    return { pairs, total: page.total };
  }

  /** Marks the two as different products, so the finder stops listing them. Doing it twice changes nothing. */
  async dismiss(productId: string, otherId: string, actorUserId: string): Promise<void> {
    await this.pair(productId, otherId);
    await this.uow.run(async () => {
      const { id, created } = await this.duplicates.dismiss(productId, otherId, actorUserId);
      if (!created) return;
      await this.events.publish(
        auditEvent({
          module: 'catalog',
          aggregateId: id,
          sequenceNumber: 1,
          record: {
            action: 'duplicates.dismissed',
            entityType: ENTITY_TYPE,
            entityId: productId,
            changedFields: ['dismissedDuplicate'],
            before: { dismissedDuplicate: null },
            after: { dismissedDuplicate: otherId },
          },
        }),
      );
    });
  }

  /** Lists the pair again. 404 when it was not dismissed. */
  async restore(productId: string, otherId: string): Promise<void> {
    await this.pair(productId, otherId);
    await this.uow.run(async () => {
      const id = await this.duplicates.restore(productId, otherId);
      if (id === undefined) throw new DomainError('common.not_found');
      await this.events.publish(
        auditEvent({
          module: 'catalog',
          aggregateId: id,
          sequenceNumber: 2,
          record: {
            action: 'duplicates.restored',
            entityType: ENTITY_TYPE,
            entityId: productId,
            changedFields: ['dismissedDuplicate'],
            before: { dismissedDuplicate: otherId },
            after: { dismissedDuplicate: null },
          },
        }),
      );
    });
  }

  private async pair(productId: string, otherId: string): Promise<void> {
    if (productId === otherId) throw new DomainError('catalog.merge_same_product');
    await this.live(productId);
    await this.live(otherId);
  }

  private async live(id: string): Promise<Product> {
    const product = await this.products.find(id);
    if (product === undefined) throw new DomainError('common.not_found');
    if (product.deletedAt !== null) throw new DomainError('catalog.product_deleted');
    return product;
  }
}
