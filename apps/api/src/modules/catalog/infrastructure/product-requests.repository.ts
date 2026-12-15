import { isLanguage } from '@vet/i18n';
import { type Selectable, sql } from 'kysely';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type {
  NewProductRequest,
  ProductRequestDecision,
  ProductRequestFilter,
  ProductRequestsRepository,
} from '../application/ports.js';
import { isProductRequestStatus, type ProductRequest } from '../domain/product-request.js';
import type { DB, ProductRequests } from './database.types.js';

function toRequest(row: Selectable<ProductRequests>, imageKeys: readonly string[]): ProductRequest {
  return {
    id: row.id,
    sellerId: row.sellerId,
    requestedBy: row.requestedBy,
    status: isProductRequestStatus(row.status) ? row.status : 'open',
    productName: row.productName,
    nameLanguage: isLanguage(row.nameLanguageCode) ? row.nameLanguageCode : 'ar',
    brandText: row.brandText,
    barcode: row.barcode,
    packText: row.packText,
    categoryId: row.categoryId,
    details: row.details,
    detailsLanguage: isLanguage(row.detailsLanguageCode) ? row.detailsLanguageCode : null,
    imageKeys,
    productId: row.productId,
    reason: row.reason,
    decidedBy: row.decidedBy,
    decidedAt: row.decidedAt,
    version: Number(row.version),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export class KyselyProductRequestsRepository implements ProductRequestsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  private async withImages(
    rows: readonly Selectable<ProductRequests>[],
  ): Promise<ProductRequest[]> {
    if (rows.length === 0) return [];
    const images = await this.db.query
      .selectFrom('productRequestImages')
      .selectAll()
      .where(
        'requestId',
        'in',
        rows.map((row) => row.id),
      )
      .orderBy('position')
      .execute();
    return rows.map((row) =>
      toRequest(
        row,
        images.filter((image) => image.requestId === row.id).map((image) => image.storageKey),
      ),
    );
  }

  async insert(request: NewProductRequest, now: Date): Promise<ProductRequest> {
    const row = await this.db.query
      .insertInto('productRequests')
      .values({
        sellerId: request.sellerId,
        requestedBy: request.requestedBy,
        productName: request.productName,
        nameLanguageCode: request.nameLanguage,
        brandText: request.brandText,
        barcode: request.barcode,
        packText: request.packText,
        categoryId: request.categoryId,
        details: request.details,
        detailsLanguageCode: request.detailsLanguage,
        createdAt: now,
        updatedAt: now,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    if (request.imageKeys.length > 0) {
      await this.db.query
        .insertInto('productRequestImages')
        .values(
          request.imageKeys.map((storageKey, position) => ({
            requestId: row.id,
            storageKey,
            position,
          })),
        )
        .execute();
    }
    return toRequest(row, request.imageKeys);
  }

  async find(id: string): Promise<ProductRequest | undefined> {
    const row = await this.db.query
      .selectFrom('productRequests')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();
    if (row === undefined) return undefined;
    const [request] = await this.withImages([row]);
    return request;
  }

  async list(filter: ProductRequestFilter): Promise<readonly ProductRequest[]> {
    let query = this.db.query
      .selectFrom('productRequests')
      .selectAll()
      .orderBy('id', 'desc')
      .limit(filter.limit + 1);
    if (filter.sellerId !== undefined) query = query.where('sellerId', '=', filter.sellerId);
    if (filter.status !== undefined) query = query.where('status', '=', filter.status);
    if (filter.cursor !== undefined) query = query.where('id', '<', filter.cursor);
    return this.withImages(await query.execute());
  }

  async decide(
    id: string,
    decision: ProductRequestDecision,
    expectedVersion: number,
    now: Date,
  ): Promise<ProductRequest | undefined> {
    const row = await this.db.query
      .updateTable('productRequests')
      .set({
        status: decision.status,
        productId: decision.productId ?? null,
        reason: decision.reason ?? null,
        decidedBy: decision.decidedBy ?? null,
        decidedAt: decision.status === 'withdrawn' ? null : now,
        version: sql`version + 1`,
        updatedAt: now,
      })
      .where('id', '=', id)
      .where('status', '=', 'open')
      .where('version', '=', String(expectedVersion))
      .returningAll()
      .executeTakeFirst();
    if (row === undefined) return undefined;
    const [request] = await this.withImages([row]);
    return request;
  }
}
