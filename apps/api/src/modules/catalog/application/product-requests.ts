import { DomainError, type DomainErrorItem } from '@vet/contracts';
import { languageOfText } from '@vet/i18n';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { auditEvent } from '../../../shared/events/audit.js';
import type { Product } from '../domain/product.js';
import {
  assertOpen,
  MAX_REQUEST_IMAGES,
  type ProductRequest,
  productRequestEventPayload,
  type ProductRequestStatus,
} from '../domain/product-request.js';
import type {
  EventPublisher,
  ProductRequestDecision,
  ProductRequestsRepository,
  ProductsRepository,
  TermsRepository,
} from './ports.js';
import { type CatalogProducts, type KnownImage, type NewProductInput } from './products.js';

export const PRODUCT_REQUEST_SUBMITTED_EVENT = 'catalog.ProductRequestSubmitted';
export const PRODUCT_REQUEST_WITHDRAWN_EVENT = 'catalog.ProductRequestWithdrawn';
export const PRODUCT_REQUEST_DECIDED_EVENT = 'catalog.ProductRequestDecided';
const AGGREGATE_TYPE = 'product_request';
const ENTITY_TYPE = 'catalog.product_request';

export interface NewProductRequestInput {
  readonly productName: string;
  readonly brandText?: string | null | undefined;
  readonly barcode?: string | null | undefined;
  readonly packText?: string | null | undefined;
  readonly categoryId?: string | null | undefined;
  readonly details?: string | null | undefined;
  /** Keys of `product_image` uploads, at most `MAX_REQUEST_IMAGES`. */
  readonly imageKeys?: readonly string[] | undefined;
}

/** What approving names: the product it already is, or the draft to create from the request. */
export type ApprovalTarget = { readonly productId: string } | { readonly product: NewProductInput };

export interface ProductRequestListFilter {
  readonly sellerId?: string | undefined;
  readonly status?: ProductRequestStatus | undefined;
  readonly cursor?: string | undefined;
  readonly limit: number;
}

export interface ProductRequestPage {
  readonly requests: readonly ProductRequest[];
  readonly nextCursor: string | null;
}

function clean(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}

/**
 * Product requests (spec, "Catalog": sellers request a product that is missing; admin approves
 * it before it goes live, to keep the catalog clean and avoid duplicates). A seller's team
 * describes the product in their own words, with the language detected from the script and
 * never translated (architecture doc, "Text people write"); staff approve a request by naming
 * the product it is, or by creating the draft from it, which takes the request's photos; or they
 * reject it with a reason the seller reads. Every step is an event of the request, and the
 * decisions are audited.
 */
export class ProductRequests {
  constructor(
    private readonly requests: ProductRequestsRepository,
    private readonly products: CatalogProducts,
    private readonly productsRepository: ProductsRepository,
    private readonly terms: TermsRepository,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  async submit(
    sellerId: string,
    input: NewProductRequestInput,
    actorUserId: string,
    now: Date = new Date(),
  ): Promise<ProductRequest> {
    const categoryId = input.categoryId ?? null;
    if (categoryId !== null) {
      const category = await this.terms.find('category', categoryId);
      if (category?.deletedAt !== null) {
        const params = { field: 'categoryId', value: categoryId };
        throw new DomainError('catalog.unknown_reference', params, [
          { pointer: '/categoryId', code: 'catalog.unknown_reference', params },
        ]);
      }
    }
    const imageKeys = [...new Set(input.imageKeys ?? [])].slice(0, MAX_REQUEST_IMAGES);
    const missing: DomainErrorItem[] = [];
    for (const [index, key] of imageKeys.entries()) {
      if ((await this.products.describeImage(key)) === undefined) {
        missing.push({
          pointer: `/imageKeys/${String(index)}`,
          code: 'catalog.request_image_upload_missing',
        });
      }
    }
    if (missing.length > 0) {
      throw new DomainError('catalog.request_image_upload_missing', {}, missing);
    }
    const productName = input.productName.trim();
    const details = clean(input.details);
    return this.uow.run(async () => {
      const request = await this.requests.insert(
        {
          sellerId,
          requestedBy: actorUserId,
          productName,
          nameLanguage: languageOfText(productName),
          brandText: clean(input.brandText),
          barcode: clean(input.barcode),
          packText: clean(input.packText),
          categoryId,
          details,
          detailsLanguage: details === null ? null : languageOfText(details),
          imageKeys,
        },
        now,
      );
      await this.publish(request, PRODUCT_REQUEST_SUBMITTED_EVENT);
      return request;
    });
  }

  /** 404 `common.not_found` for an unknown id. */
  async get(id: string): Promise<ProductRequest> {
    const request = await this.requests.find(id);
    if (request === undefined) throw new DomainError('common.not_found');
    return request;
  }

  /** The seller's own request; another seller's answers 404 like an unknown one. */
  async getForSeller(sellerId: string, id: string): Promise<ProductRequest> {
    const request = await this.get(id);
    if (request.sellerId !== sellerId) throw new DomainError('common.not_found');
    return request;
  }

  async list(filter: ProductRequestListFilter): Promise<ProductRequestPage> {
    const rows = await this.requests.list(filter);
    const requests = rows.slice(0, filter.limit);
    const last = requests.at(-1);
    return {
      requests,
      nextCursor: rows.length > filter.limit && last !== undefined ? last.id : null,
    };
  }

  /** The seller takes an open request back. */
  async withdraw(
    sellerId: string,
    id: string,
    expectedVersion: number,
    now: Date = new Date(),
  ): Promise<ProductRequest> {
    return this.uow.run(async () => {
      const current = await this.getForSeller(sellerId, id);
      assertOpen(current);
      const request = await this.decide(current, { status: 'withdrawn' }, expectedVersion, now);
      await this.publish(request, PRODUCT_REQUEST_WITHDRAWN_EVENT);
      return request;
    });
  }

  /**
   * Approves an open request as an existing product (422 `catalog.unknown_reference` for an id of
   * nothing, 409 `catalog.product_deleted` for a deleted one) or as a new draft made from the
   * `product` given, which takes the request's photos as its images as far as the cap allows.
   */
  async approve(
    id: string,
    target: ApprovalTarget,
    expectedVersion: number,
    actorUserId: string,
    now: Date = new Date(),
  ): Promise<{ readonly request: ProductRequest; readonly product: Product }> {
    const current = await this.get(id);
    assertOpen(current);
    const images: KnownImage[] = [];
    if ('product' in target) {
      for (const key of current.imageKeys) {
        const image = await this.products.describeImage(key);
        if (image !== undefined) images.push(image);
      }
    }
    return this.uow.run(async () => {
      const open = await this.get(id);
      assertOpen(open);
      let product: Product;
      if ('productId' in target) {
        const found = await this.productsRepository.find(target.productId);
        if (found === undefined) {
          const params = { field: 'productId', value: target.productId };
          throw new DomainError('catalog.unknown_reference', params, [
            { pointer: '/productId', code: 'catalog.unknown_reference', params },
          ]);
        }
        if (found.deletedAt !== null) throw new DomainError('catalog.product_deleted');
        product = found;
      } else {
        product = await this.products.create(target.product, actorUserId, now);
        for (const image of images) {
          try {
            product = await this.products.attachImage(product.id, image, actorUserId, now);
          } catch (error) {
            if (!(error instanceof DomainError)) throw error;
            if (error.code === 'catalog.too_many_images') break;
            if (error.code !== 'catalog.image_already_attached') throw error;
          }
        }
      }
      const request = await this.decide(
        open,
        { status: 'approved', productId: product.id, decidedBy: actorUserId },
        expectedVersion,
        now,
      );
      await this.publish(request, PRODUCT_REQUEST_DECIDED_EVENT);
      await this.audit(request, 'approved', { productId: product.id });
      return { request, product };
    });
  }

  /** Rejects an open request with a reason the seller reads. */
  async reject(
    id: string,
    reason: string,
    expectedVersion: number,
    actorUserId: string,
    now: Date = new Date(),
  ): Promise<ProductRequest> {
    return this.uow.run(async () => {
      const open = await this.get(id);
      assertOpen(open);
      const request = await this.decide(
        open,
        { status: 'rejected', reason: reason.trim(), decidedBy: actorUserId },
        expectedVersion,
        now,
      );
      await this.publish(request, PRODUCT_REQUEST_DECIDED_EVENT);
      await this.audit(request, 'rejected', {});
      return request;
    });
  }

  private async decide(
    current: ProductRequest,
    decision: ProductRequestDecision,
    expectedVersion: number,
    now: Date,
  ): Promise<ProductRequest> {
    if (current.version !== expectedVersion) throw new DomainError('common.version_conflict');
    const request = await this.requests.decide(current.id, decision, expectedVersion, now);
    if (request === undefined) throw new DomainError('common.version_conflict');
    return request;
  }

  private async publish(request: ProductRequest, type: string): Promise<void> {
    await this.events.publish({
      type,
      aggregateType: AGGREGATE_TYPE,
      aggregateId: request.id,
      sequenceNumber: request.version,
      payload: productRequestEventPayload(request),
    });
  }

  /** The decision in the audit log: the status, and the product it became; never the seller's words. */
  private async audit(
    request: ProductRequest,
    action: 'approved' | 'rejected',
    after: { readonly productId?: string },
  ): Promise<void> {
    await this.events.publish(
      auditEvent({
        module: 'catalog',
        aggregateId: request.id,
        sequenceNumber: request.version,
        record: {
          action: `product_request.${action}`,
          entityType: ENTITY_TYPE,
          entityId: request.id,
          changedFields: ['status', ...(after.productId === undefined ? [] : ['productId'])],
          before: { status: 'open', ...(after.productId === undefined ? {} : { productId: null }) },
          after: { status: request.status, ...after },
        },
      }),
    );
  }
}
