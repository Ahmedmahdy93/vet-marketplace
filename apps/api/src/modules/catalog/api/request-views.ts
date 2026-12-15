import { Inject, Injectable } from '@nestjs/common';
import type { z } from 'zod';
import {
  IMAGE_URLS,
  type ImageUrls,
  SELLER_NAMES,
  type SellerNames,
} from '../application/ports.js';
import type { ProductRequest } from '../domain/product-request.js';
import type { ProductRequestResponse } from './schemas.js';

export type ProductRequestBody = z.infer<typeof ProductRequestResponse>;

/** Product request bodies: the request as written, its photos with links, and the seller's store name. */
@Injectable()
export class ProductRequestViews {
  constructor(
    @Inject(SELLER_NAMES) private readonly sellers: SellerNames,
    @Inject(IMAGE_URLS) private readonly imageUrls: ImageUrls,
  ) {}

  async body(request: ProductRequest): Promise<ProductRequestBody> {
    const [body] = await this.bodies([request]);
    if (body === undefined) throw new Error('no body');
    return body;
  }

  async bodies(requests: readonly ProductRequest[]): Promise<ProductRequestBody[]> {
    const sellerIds = [...new Set(requests.map((request) => request.sellerId))];
    const names = new Map(
      (await this.sellers.findMany(sellerIds)).map((seller) => [seller.id, seller.name]),
    );
    return Promise.all(
      requests.map(async (request) => ({
        id: request.id,
        sellerId: request.sellerId,
        sellerName: names.get(request.sellerId) ?? null,
        requestedBy: request.requestedBy,
        status: request.status,
        productName: request.productName,
        nameLanguage: request.nameLanguage,
        brandText: request.brandText,
        barcode: request.barcode,
        packText: request.packText,
        categoryId: request.categoryId,
        details: request.details,
        detailsLanguage: request.detailsLanguage,
        images: await Promise.all(
          request.imageKeys.map(async (key) => ({ key, url: await this.imageUrls.url(key) })),
        ),
        productId: request.productId,
        reason: request.reason,
        decidedBy: request.decidedBy,
        decidedAt: request.decidedAt?.toISOString() ?? null,
        version: request.version,
        createdAt: request.createdAt.toISOString(),
        updatedAt: request.updatedAt.toISOString(),
      })),
    );
  }
}
