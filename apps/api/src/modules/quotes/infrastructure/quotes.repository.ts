import { isLanguage } from '@vet/i18n';
import { Money } from '@vet/money';
import { type Selectable, sql } from 'kysely';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type {
  DueQuote,
  NewQuoteLine,
  NewQuoteRequest,
  QuoteChange,
  QuotesRepository,
  RequestFilter,
  SellerQuoteFilter,
} from '../application/ports.js';
import {
  isCancelCause,
  isQuoteStatus,
  isRequestStatus,
  type Quote,
  type QuoteLine,
  type QuoteRequest,
  type QuoteStatus,
  type RequestItem,
} from '../domain/quote.js';
import type { DB, QuoteLines, QuoteRequests, Quotes, RequestItems } from './database.types.js';

export class KyselyQuotesRepository implements QuotesRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async insertRequest(request: NewQuoteRequest): Promise<{
    readonly request: QuoteRequest;
    readonly items: readonly RequestItem[];
    readonly quotes: readonly Quote[];
  }> {
    const row = await this.db.query
      .insertInto('quoteRequests')
      .values({
        organizationId: request.organizationId,
        organizationName: request.organizationName,
        requestedBy: request.requestedBy,
        addressId: request.addressId,
        regionCode: request.regionCode,
        note: request.note,
        noteLanguageCode: request.noteLanguage,
        answerBy: request.answerBy,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    const [items, quotes] = await Promise.all([
      this.db.query
        .insertInto('requestItems')
        .values(
          request.items.map((item, at) => ({
            requestId: row.id,
            position: at + 1,
            productId: item.productId,
            quantity: item.quantity,
          })),
        )
        .returningAll()
        .execute(),
      this.db.query
        .insertInto('quotes')
        .values(
          request.sellers.map((seller) => ({
            requestId: row.id,
            organizationId: request.organizationId,
            sellerId: seller.sellerId,
            sellerName: seller.sellerName,
          })),
        )
        .returningAll()
        .execute(),
    ]);
    const asked = request.sellers.map((seller) => seller.sellerId);
    return {
      request: toRequest(row),
      items: items.map(toItem).sort((a, b) => a.position - b.position),
      quotes: quotes
        .map(toQuote)
        .sort((a, b) => asked.indexOf(a.sellerId) - asked.indexOf(b.sellerId)),
    };
  }

  async findRequest(id: string): Promise<QuoteRequest | undefined> {
    const row = await this.db.query
      .selectFrom('quoteRequests')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();
    return row === undefined ? undefined : toRequest(row);
  }

  async findRequests(ids: readonly string[]): Promise<ReadonlyMap<string, QuoteRequest>> {
    if (ids.length === 0) return new Map();
    const rows = await this.db.query
      .selectFrom('quoteRequests')
      .selectAll()
      .where('id', 'in', ids)
      .execute();
    return new Map(rows.map((row) => [row.id, toRequest(row)]));
  }

  async lockRequest(id: string): Promise<QuoteRequest | undefined> {
    const row = await this.db.query
      .selectFrom('quoteRequests')
      .selectAll()
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    return row === undefined ? undefined : toRequest(row);
  }

  async listRequests(filter: RequestFilter): Promise<readonly QuoteRequest[]> {
    let query = this.db.query
      .selectFrom('quoteRequests as r')
      .selectAll('r')
      .orderBy('r.id', 'desc')
      .limit(filter.limit + 1);
    if (filter.organizationId !== undefined) {
      query = query.where('r.organizationId', '=', filter.organizationId);
    }
    if (filter.status !== undefined) query = query.where('r.status', '=', filter.status);
    if (filter.sellerId !== undefined) {
      const sellerId = filter.sellerId;
      query = query.where((eb) =>
        eb.exists(
          eb
            .selectFrom('quotes as q')
            .select(sql<number>`1`.as('one'))
            .whereRef('q.requestId', '=', 'r.id')
            .where('q.sellerId', '=', sellerId),
        ),
      );
    }
    if (filter.cursor !== undefined) query = query.where('r.id', '<', filter.cursor);
    const rows = await query.execute();
    return rows.map(toRequest);
  }

  async closeRequest(id: string, now: Date): Promise<QuoteRequest | undefined> {
    const row = await this.db.query
      .updateTable('quoteRequests')
      .set({
        status: 'closed',
        closedAt: now,
        version: sql`version + 1`,
        updatedAt: sql`now()`,
      })
      .where('id', '=', id)
      .where('status', '=', 'open')
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toRequest(row);
  }

  async touchRequest(id: string): Promise<void> {
    await this.db.query
      .updateTable('quoteRequests')
      .set({ version: sql`version + 1`, updatedAt: sql`now()` })
      .where('id', '=', id)
      .execute();
  }

  async itemsOf(
    requestIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly RequestItem[]>> {
    const items = new Map<string, RequestItem[]>();
    if (requestIds.length === 0) return items;
    const rows = await this.db.query
      .selectFrom('requestItems')
      .selectAll()
      .where('requestId', 'in', requestIds)
      .orderBy('requestId')
      .orderBy('position')
      .execute();
    for (const row of rows) {
      const list = items.get(row.requestId) ?? [];
      list.push(toItem(row));
      items.set(row.requestId, list);
    }
    return items;
  }

  async findQuote(id: string): Promise<Quote | undefined> {
    const row = await this.db.query
      .selectFrom('quotes')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();
    return row === undefined ? undefined : toQuote(row);
  }

  async quotesOf(requestIds: readonly string[]): Promise<ReadonlyMap<string, readonly Quote[]>> {
    const quotes = new Map<string, Quote[]>();
    if (requestIds.length === 0) return quotes;
    const rows = await this.db.query
      .selectFrom('quotes')
      .selectAll()
      .where('requestId', 'in', requestIds)
      .orderBy('requestId')
      .orderBy('id')
      .execute();
    for (const row of rows) {
      const list = quotes.get(row.requestId) ?? [];
      list.push(toQuote(row));
      quotes.set(row.requestId, list);
    }
    return quotes;
  }

  async lockQuotesOf(requestId: string): Promise<readonly Quote[]> {
    const rows = await this.db.query
      .selectFrom('quotes')
      .selectAll()
      .where('requestId', '=', requestId)
      .orderBy('id')
      .forUpdate()
      .execute();
    return rows.map(toQuote);
  }

  async listSellerQuotes(filter: SellerQuoteFilter): Promise<readonly Quote[]> {
    let query = this.db.query
      .selectFrom('quotes')
      .selectAll()
      .where('sellerId', '=', filter.sellerId)
      .orderBy('id', 'desc')
      .limit(filter.limit + 1);
    if (filter.status !== undefined) query = query.where('status', '=', filter.status);
    if (filter.cursor !== undefined) query = query.where('id', '<', filter.cursor);
    const rows = await query.execute();
    return rows.map(toQuote);
  }

  async updateQuote(
    id: string,
    from: readonly QuoteStatus[],
    expectedVersion: number,
    change: QuoteChange,
  ): Promise<Quote | undefined> {
    const row = await this.db.query
      .updateTable('quotes')
      .set({
        status: change.status,
        ...(change.revision === undefined ? {} : { revision: change.revision }),
        ...(change.validUntil === undefined ? {} : { validUntil: change.validUntil }),
        ...(change.deliveryFee === undefined ? {} : { deliveryFee: change.deliveryFee.toJSON() }),
        ...(change.sellerNote === undefined ? {} : { sellerNote: change.sellerNote }),
        ...(change.sellerNoteLanguage === undefined
          ? {}
          : { sellerNoteLanguageCode: change.sellerNoteLanguage }),
        ...(change.submittedAt === undefined ? {} : { submittedAt: change.submittedAt }),
        ...(change.submittedBy === undefined ? {} : { submittedBy: change.submittedBy }),
        ...(change.closedAt === undefined ? {} : { closedAt: change.closedAt }),
        ...(change.closedBy === undefined ? {} : { closedBy: change.closedBy }),
        ...(change.reason === undefined ? {} : { reason: change.reason }),
        ...(change.cancelledBecause === undefined
          ? {}
          : { cancelledBecause: change.cancelledBecause }),
        ...(change.orderId === undefined ? {} : { orderId: change.orderId }),
        version: sql`version + 1`,
        updatedAt: sql`now()`,
      })
      .where('id', '=', id)
      .where('status', 'in', from)
      .where('version', '=', expectedVersion)
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toQuote(row);
  }

  async insertLines(lines: readonly NewQuoteLine[]): Promise<readonly QuoteLine[]> {
    if (lines.length === 0) return [];
    const rows = await this.db.query
      .insertInto('quoteLines')
      .values(
        lines.map((line) => ({
          quoteId: line.quoteId,
          revision: line.revision,
          requestItemId: line.requestItemId,
          position: line.position,
          offerId: line.offerId,
          productId: line.productId,
          quantity: line.quantity,
          unitPrice: line.unitPrice.toJSON(),
          listUnitPrice: line.listUnitPrice.toJSON(),
        })),
      )
      .returningAll()
      .execute();
    return rows.map(toLine).sort((a, b) => a.position - b.position);
  }

  async linesOf(
    quotes: readonly Pick<Quote, 'id' | 'revision'>[],
  ): Promise<ReadonlyMap<string, readonly QuoteLine[]>> {
    const lines = new Map<string, QuoteLine[]>();
    const answered = quotes.filter((quote) => quote.revision > 0);
    if (answered.length === 0) return lines;
    const rows = await this.db.query
      .selectFrom('quoteLines')
      .selectAll()
      .where((eb) =>
        eb.or(
          answered.map((quote) =>
            eb.and([eb('quoteId', '=', quote.id), eb('revision', '=', quote.revision)]),
          ),
        ),
      )
      .orderBy('quoteId')
      .orderBy('position')
      .execute();
    for (const row of rows) {
      const list = lines.get(row.quoteId) ?? [];
      list.push(toLine(row));
      lines.set(row.quoteId, list);
    }
    return lines;
  }

  async due(now: Date, limit: number): Promise<readonly DueQuote[]> {
    const rows = await this.db.query
      .selectFrom('quotes as q')
      .innerJoin('quoteRequests as r', 'r.id', 'q.requestId')
      .select(['q.id as quoteId', 'q.requestId'])
      .where((eb) =>
        eb.or([
          eb.and([eb('q.status', '=', 'requested'), eb('r.answerBy', '<=', now)]),
          eb.and([eb('q.status', '=', 'submitted'), eb('q.validUntil', '<=', now)]),
        ]),
      )
      .orderBy(sql`coalesce(q.valid_until, r.answer_by)`)
      .orderBy('q.id')
      .limit(limit)
      .execute();
    return rows;
  }
}

function toRequest(row: Selectable<QuoteRequests>): QuoteRequest {
  if (!isRequestStatus(row.status)) throw new Error(`Unknown request status ${row.status}`);
  return {
    id: row.id,
    number: row.number,
    organizationId: row.organizationId,
    organizationName: row.organizationName,
    requestedBy: row.requestedBy,
    addressId: row.addressId,
    regionCode: row.regionCode,
    note: row.note,
    noteLanguage: isLanguage(row.noteLanguageCode) ? row.noteLanguageCode : null,
    status: row.status,
    answerBy: row.answerBy,
    closedAt: row.closedAt,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toItem(row: Selectable<RequestItems>): RequestItem {
  return {
    id: row.id,
    requestId: row.requestId,
    position: row.position,
    productId: row.productId,
    quantity: row.quantity,
  };
}

function toQuote(row: Selectable<Quotes>): Quote {
  if (!isQuoteStatus(row.status)) throw new Error(`Unknown quote status ${row.status}`);
  const cause = row.cancelledBecause;
  if (cause !== null && !isCancelCause(cause)) throw new Error(`Unknown cancel cause ${cause}`);
  return {
    id: row.id,
    requestId: row.requestId,
    organizationId: row.organizationId,
    sellerId: row.sellerId,
    sellerName: row.sellerName,
    status: row.status,
    revision: row.revision,
    validUntil: row.validUntil,
    deliveryFee: row.deliveryFee === null ? null : Money.of(row.deliveryFee),
    sellerNote: row.sellerNote,
    sellerNoteLanguage: isLanguage(row.sellerNoteLanguageCode) ? row.sellerNoteLanguageCode : null,
    submittedAt: row.submittedAt,
    submittedBy: row.submittedBy,
    closedAt: row.closedAt,
    closedBy: row.closedBy,
    reason: row.reason,
    cancelledBecause: cause,
    orderId: row.orderId,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toLine(row: Selectable<QuoteLines>): QuoteLine {
  return {
    quoteId: row.quoteId,
    revision: row.revision,
    requestItemId: row.requestItemId,
    position: row.position,
    offerId: row.offerId,
    productId: row.productId,
    quantity: row.quantity,
    unitPrice: Money.of(row.unitPrice),
    listUnitPrice: Money.of(row.listUnitPrice),
    createdAt: row.createdAt,
  };
}
