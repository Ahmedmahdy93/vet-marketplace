import { DomainError } from '@vet/contracts';
import type { Language } from '@vet/i18n';

/**
 * A product request (spec, "Catalog": sellers request a product that is missing; admin approves
 * it before it goes live, to keep the catalog clean and avoid duplicates). A seller's team
 * describes the product as they know it, in the words they write; staff approve the request by
 * naming the product it became, or reject it with a reason the seller reads. The seller may
 * withdraw an open request.
 */
export const PRODUCT_REQUEST_STATUSES = ['open', 'approved', 'rejected', 'withdrawn'] as const;
export type ProductRequestStatus = (typeof PRODUCT_REQUEST_STATUSES)[number];

export const MAX_REQUEST_NAME_LENGTH = 200;
export const MAX_REQUEST_BRAND_LENGTH = 160;
export const MAX_REQUEST_PACK_LENGTH = 80;
export const MAX_REQUEST_DETAILS_LENGTH = 2000;
export const MAX_REQUEST_REASON_LENGTH = 500;
export const MAX_REQUEST_IMAGES = 3;

export function isProductRequestStatus(value: string): value is ProductRequestStatus {
  return (PRODUCT_REQUEST_STATUSES as readonly string[]).includes(value);
}

export interface ProductRequest {
  readonly id: string;
  /** Sellers' seller id. */
  readonly sellerId: string;
  /** The team member who asked. */
  readonly requestedBy: string;
  readonly status: ProductRequestStatus;
  readonly productName: string;
  readonly nameLanguage: Language;
  /** The brand as the seller wrote it; the catalog's brand is chosen by staff. */
  readonly brandText: string | null;
  readonly barcode: string | null;
  /** The pack size as the seller wrote it, such as "100 ml bottle". */
  readonly packText: string | null;
  /** A category the seller picked from the public tree, if any. */
  readonly categoryId: string | null;
  readonly details: string | null;
  readonly detailsLanguage: Language | null;
  /** Keys of `product_image` uploads: photos of the pack. */
  readonly imageKeys: readonly string[];
  /** The product the request became, once approved. */
  readonly productId: string | null;
  /** Why it was rejected, for the seller. */
  readonly reason: string | null;
  readonly decidedBy: string | null;
  readonly decidedAt: Date | null;
  /** Grows with every change; numbers the request's events. */
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** 409 `catalog.request_not_open` unless the request still awaits a decision. */
export function assertOpen(request: ProductRequest): void {
  if (request.status !== 'open') {
    throw new DomainError('catalog.request_not_open', { status: request.status });
  }
}

/** The payload of the request's events: ids, the status and the product's name, never who asked. */
export function productRequestEventPayload(request: ProductRequest): Record<string, unknown> {
  return {
    requestId: request.id,
    sellerId: request.sellerId,
    status: request.status,
    productName: request.productName,
    barcode: request.barcode,
    categoryId: request.categoryId,
    productId: request.productId,
    reason: request.reason,
  };
}
