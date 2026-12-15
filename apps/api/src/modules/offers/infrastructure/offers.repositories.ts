import { DomainError } from '@vet/contracts';
import { isLanguage } from '@vet/i18n';
import { Money } from '@vet/money';
import { type Selectable, sql } from 'kysely';
import { DatabaseQueryError } from '../../../shared/database/index.js';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type {
  NewOffer,
  NewStockReceipt,
  NewStockReservation,
  OfferChanges,
  OfferFilter,
  OffersRepository,
  PriceTiersRepository,
  SellerCopiesRepository,
  StockReceiptFilter,
  StockReceiptsRepository,
  StockRepository,
  StockReservationsRepository,
} from '../application/ports.js';
import {
  isOfferStatus,
  type Offer,
  type OfferStatus,
  type PriceTier,
  type StockLevel,
} from '../domain/offer.js';
import {
  isSellerCopyStatus,
  isZoneMode,
  type SellerCopy,
  type SellerZone,
} from '../domain/seller-copy.js';
import {
  inOfferOrder,
  isReservationStatus,
  type ReservationStatus,
  type StockChange,
  type StockReservation,
} from '../domain/reservation.js';
import type { StockReceipt } from '../domain/stock-receipt.js';
import type {
  DB,
  PriceTiers,
  Sellers,
  SellerZones,
  StockLevels,
  StockReservations as StockReservationRows,
} from './database.types.js';

/** Every column of an offer row, with the expiry dates as text so no time zone moves them. */
const OFFER_COLUMNS = [
  'id',
  'productId',
  'sellerId',
  'status',
  'unitPrice',
  'minOrderQuantity',
  'leadTimeDays',
  'note',
  'noteLanguageCode',
  'version',
  'eventSequence',
  'createdAt',
  'updatedAt',
] as const;
const EXPIRY_FROM = sql<string | null>`expiry_from::text`.as('expiryFrom');
const EXPIRY_TO = sql<string | null>`expiry_to::text`.as('expiryTo');

interface OfferRow {
  readonly id: string;
  readonly productId: string;
  readonly sellerId: string;
  readonly status: string;
  readonly unitPrice: string;
  readonly minOrderQuantity: number;
  readonly leadTimeDays: number;
  readonly expiryFrom: string | null;
  readonly expiryTo: string | null;
  readonly note: string | null;
  readonly noteLanguageCode: string | null;
  readonly version: string | number | bigint;
  readonly eventSequence: string | number | bigint;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

const UNIQUE_LIVE_OFFER = 'offers_product_seller_key';

function toOffer(row: OfferRow): Offer {
  if (!isOfferStatus(row.status)) throw new Error(`Unknown offer status ${row.status}`);
  return {
    id: row.id,
    productId: row.productId,
    sellerId: row.sellerId,
    status: row.status,
    unitPrice: Money.of(row.unitPrice),
    minOrderQuantity: row.minOrderQuantity,
    leadTimeDays: row.leadTimeDays,
    expiryFrom: row.expiryFrom,
    expiryTo: row.expiryTo,
    note: row.note,
    noteLanguage: isLanguage(row.noteLanguageCode) ? row.noteLanguageCode : null,
    version: Number(row.version),
    eventSequence: Number(row.eventSequence),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toTier(row: Selectable<PriceTiers>): PriceTier {
  return { minQuantity: row.minQuantity, unitPrice: Money.of(row.unitPrice) };
}

function toStock(row: Selectable<StockLevels>): StockLevel {
  return {
    onHand: row.onHand,
    reserved: row.reserved,
    averageCost: row.averageCost === null ? null : Money.of(row.averageCost),
    lowStockThreshold: row.lowStockThreshold,
  };
}

function toZone(row: Selectable<SellerZones>): SellerZone {
  if (!isZoneMode(row.mode)) throw new Error(`Unknown delivery mode ${row.mode}`);
  return { regionCode: row.regionCode, mode: row.mode, fee: Money.of(row.fee) };
}

function toCopy(row: Selectable<Sellers>, zones: readonly SellerZone[]): SellerCopy {
  if (!isSellerCopyStatus(row.status)) throw new Error(`Unknown seller status ${row.status}`);
  return {
    sellerId: row.sellerId,
    name: row.name,
    status: row.status,
    score: row.score,
    isPlatform: row.isPlatform,
    regionCode: row.regionCode,
    minOrderValue: Money.of(row.minOrderValue),
    zones,
    sequenceNumber: Number(row.sequenceNumber),
  };
}

function violates(error: unknown, constraint: string): boolean {
  return (
    error instanceof DatabaseQueryError &&
    error.sqlState === '23505' &&
    error.constraint === constraint
  );
}

export class KyselyOffersRepository implements OffersRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async insert(offer: NewOffer): Promise<Offer> {
    try {
      const row = await this.db.query
        .insertInto('offers')
        .values({
          productId: offer.productId,
          sellerId: offer.sellerId,
          unitPrice: offer.unitPrice.toJSON(),
          minOrderQuantity: offer.minOrderQuantity,
          leadTimeDays: offer.leadTimeDays,
          expiryFrom: offer.expiryFrom,
          expiryTo: offer.expiryTo,
          note: offer.note,
          noteLanguageCode: offer.noteLanguage,
        })
        .returning([...OFFER_COLUMNS, EXPIRY_FROM, EXPIRY_TO])
        .executeTakeFirstOrThrow();
      return toOffer(row);
    } catch (error) {
      if (violates(error, UNIQUE_LIVE_OFFER)) throw new DomainError('offers.offer_already_exists');
      throw error;
    }
  }

  async find(id: string): Promise<Offer | undefined> {
    const row = await this.db.query
      .selectFrom('offers')
      .select([...OFFER_COLUMNS, EXPIRY_FROM, EXPIRY_TO])
      .where('id', '=', id)
      .executeTakeFirst();
    return row === undefined ? undefined : toOffer(row);
  }

  async findMany(ids: readonly string[]): Promise<ReadonlyMap<string, Offer>> {
    if (ids.length === 0) return new Map();
    const rows = await this.db.query
      .selectFrom('offers')
      .select([...OFFER_COLUMNS, EXPIRY_FROM, EXPIRY_TO])
      .where('id', 'in', [...new Set(ids)])
      .execute();
    return new Map(rows.map((row) => [row.id, toOffer(row)]));
  }

  async findLive(sellerId: string, productId: string): Promise<Offer | undefined> {
    const row = await this.db.query
      .selectFrom('offers')
      .select([...OFFER_COLUMNS, EXPIRY_FROM, EXPIRY_TO])
      .where('sellerId', '=', sellerId)
      .where('productId', '=', productId)
      .where('status', '<>', 'withdrawn')
      .executeTakeFirst();
    return row === undefined ? undefined : toOffer(row);
  }

  async list(filter: OfferFilter): Promise<readonly Offer[]> {
    let query = this.db.query
      .selectFrom('offers')
      .select([...OFFER_COLUMNS, EXPIRY_FROM, EXPIRY_TO])
      .orderBy('id', 'desc')
      .limit(filter.limit + 1);
    if (filter.sellerId !== undefined) query = query.where('sellerId', '=', filter.sellerId);
    if (filter.productId !== undefined) query = query.where('productId', '=', filter.productId);
    if (filter.status !== undefined) query = query.where('status', '=', filter.status);
    if (filter.live === true) query = query.where('status', '<>', 'withdrawn');
    if (filter.cursor !== undefined) query = query.where('id', '<', filter.cursor);
    const rows = await query.execute();
    return rows.map(toOffer);
  }

  async listActiveByProducts(productIds: readonly string[]): Promise<readonly Offer[]> {
    if (productIds.length === 0) return [];
    const rows = await this.db.query
      .selectFrom('offers')
      .select([...OFFER_COLUMNS, EXPIRY_FROM, EXPIRY_TO])
      .where('productId', 'in', [...productIds])
      .where('status', '=', 'active')
      .orderBy('id')
      .execute();
    return rows.map(toOffer);
  }

  async listAll(cursor: string | null, limit: number): Promise<readonly Offer[]> {
    let query = this.db.query
      .selectFrom('offers')
      .select([...OFFER_COLUMNS, EXPIRY_FROM, EXPIRY_TO])
      .orderBy('id')
      .limit(limit);
    if (cursor !== null) query = query.where('id', '>', cursor);
    return (await query.execute()).map(toOffer);
  }

  async listLiveBySeller(sellerId: string): Promise<readonly Offer[]> {
    const rows = await this.db.query
      .selectFrom('offers')
      .select([...OFFER_COLUMNS, EXPIRY_FROM, EXPIRY_TO])
      .where('sellerId', '=', sellerId)
      .where('status', '<>', 'withdrawn')
      .orderBy('id')
      .execute();
    return rows.map(toOffer);
  }

  async update(
    id: string,
    changes: OfferChanges,
    expectedVersion: number,
    now: Date,
  ): Promise<Offer | undefined> {
    const row = await this.db.query
      .updateTable('offers')
      .set({
        ...(changes.unitPrice === undefined ? {} : { unitPrice: changes.unitPrice.toJSON() }),
        ...(changes.minOrderQuantity === undefined
          ? {}
          : { minOrderQuantity: changes.minOrderQuantity }),
        ...(changes.leadTimeDays === undefined ? {} : { leadTimeDays: changes.leadTimeDays }),
        ...(changes.expiryFrom === undefined ? {} : { expiryFrom: changes.expiryFrom }),
        ...(changes.expiryTo === undefined ? {} : { expiryTo: changes.expiryTo }),
        ...(changes.note === undefined
          ? {}
          : { note: changes.note?.text ?? null, noteLanguageCode: changes.note?.language ?? null }),
        version: sql`version + 1`,
        updatedAt: now,
      })
      .where('id', '=', id)
      .where('version', '=', String(expectedVersion))
      .returning([...OFFER_COLUMNS, EXPIRY_FROM, EXPIRY_TO])
      .executeTakeFirst();
    return row === undefined ? undefined : toOffer(row);
  }

  async setStatus(
    id: string,
    from: readonly OfferStatus[],
    to: OfferStatus,
    expectedVersion: number,
    now: Date,
  ): Promise<Offer | undefined> {
    const row = await this.db.query
      .updateTable('offers')
      .set({ status: to, version: sql`version + 1`, updatedAt: now })
      .where('id', '=', id)
      .where('status', 'in', [...from])
      .where('version', '=', String(expectedVersion))
      .returning([...OFFER_COLUMNS, EXPIRY_FROM, EXPIRY_TO])
      .executeTakeFirst();
    return row === undefined ? undefined : toOffer(row);
  }

  async nextEventSequence(id: string): Promise<number> {
    const row = await this.db.query
      .updateTable('offers')
      .set({ eventSequence: sql`event_sequence + 1` })
      .where('id', '=', id)
      .returning('eventSequence')
      .executeTakeFirstOrThrow();
    return Number(row.eventSequence);
  }

  async listByProduct(productId: string): Promise<readonly Offer[]> {
    const rows = await this.db.query
      .selectFrom('offers')
      .select([...OFFER_COLUMNS, EXPIRY_FROM, EXPIRY_TO])
      .where('productId', '=', productId)
      .orderBy('id')
      .execute();
    return rows.map(toOffer);
  }

  async moveToProduct(id: string, productId: string, now: Date): Promise<Offer | undefined> {
    const row = await this.db.query
      .updateTable('offers')
      .set({ productId, version: sql`version + 1`, updatedAt: now })
      .where('id', '=', id)
      .returning([...OFFER_COLUMNS, EXPIRY_FROM, EXPIRY_TO])
      .executeTakeFirst();
    return row === undefined ? undefined : toOffer(row);
  }
}

export class KyselyPriceTiersRepository implements PriceTiersRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async list(offerId: string): Promise<readonly PriceTier[]> {
    const rows = await this.db.query
      .selectFrom('priceTiers')
      .selectAll()
      .where('offerId', '=', offerId)
      .orderBy('minQuantity')
      .execute();
    return rows.map(toTier);
  }

  async listForOffers(
    offerIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly PriceTier[]>> {
    const tiers = new Map<string, PriceTier[]>();
    if (offerIds.length === 0) return tiers;
    const rows = await this.db.query
      .selectFrom('priceTiers')
      .selectAll()
      .where('offerId', 'in', [...offerIds])
      .orderBy('minQuantity')
      .execute();
    for (const row of rows) {
      const list = tiers.get(row.offerId) ?? [];
      list.push(toTier(row));
      tiers.set(row.offerId, list);
    }
    return tiers;
  }

  async replace(offerId: string, tiers: readonly PriceTier[]): Promise<void> {
    await this.db.query.deleteFrom('priceTiers').where('offerId', '=', offerId).execute();
    if (tiers.length === 0) return;
    await this.db.query
      .insertInto('priceTiers')
      .values(
        tiers.map((tier) => ({
          offerId,
          minQuantity: tier.minQuantity,
          unitPrice: tier.unitPrice.toJSON(),
        })),
      )
      .execute();
  }
}

export class KyselyStockRepository implements StockRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async insert(offerId: string, onHand: number, lowStockThreshold: number): Promise<StockLevel> {
    const row = await this.db.query
      .insertInto('stockLevels')
      .values({ offerId, onHand, lowStockThreshold })
      .returningAll()
      .executeTakeFirstOrThrow();
    return toStock(row);
  }

  async find(offerId: string): Promise<StockLevel | undefined> {
    const row = await this.db.query
      .selectFrom('stockLevels')
      .selectAll()
      .where('offerId', '=', offerId)
      .executeTakeFirst();
    return row === undefined ? undefined : toStock(row);
  }

  async findForOffers(offerIds: readonly string[]): Promise<ReadonlyMap<string, StockLevel>> {
    const stock = new Map<string, StockLevel>();
    if (offerIds.length === 0) return stock;
    const rows = await this.db.query
      .selectFrom('stockLevels')
      .selectAll()
      .where('offerId', 'in', [...offerIds])
      .execute();
    for (const row of rows) stock.set(row.offerId, toStock(row));
    return stock;
  }

  async lock(offerId: string): Promise<StockLevel | undefined> {
    const row = await this.db.query
      .selectFrom('stockLevels')
      .selectAll()
      .where('offerId', '=', offerId)
      .forUpdate()
      .executeTakeFirst();
    return row === undefined ? undefined : toStock(row);
  }

  async setOnHand(offerId: string, onHand: number, now: Date): Promise<StockLevel> {
    const row = await this.db.query
      .updateTable('stockLevels')
      .set({ onHand, updatedAt: now })
      .where('offerId', '=', offerId)
      .returningAll()
      .executeTakeFirstOrThrow();
    return toStock(row);
  }

  async setThreshold(offerId: string, lowStockThreshold: number, now: Date): Promise<StockLevel> {
    const row = await this.db.query
      .updateTable('stockLevels')
      .set({ lowStockThreshold, updatedAt: now })
      .where('offerId', '=', offerId)
      .returningAll()
      .executeTakeFirstOrThrow();
    return toStock(row);
  }

  async receive(
    offerId: string,
    onHand: number,
    averageCost: Money,
    now: Date,
  ): Promise<StockLevel> {
    const row = await this.db.query
      .updateTable('stockLevels')
      .set({ onHand, averageCost: averageCost.toJSON(), updatedAt: now })
      .where('offerId', '=', offerId)
      .returningAll()
      .executeTakeFirstOrThrow();
    return toStock(row);
  }

  async reserve(offerId: string, quantity: number, now: Date): Promise<StockLevel | undefined> {
    const row = await this.db.query
      .updateTable('stockLevels')
      .set({ reserved: sql<number>`reserved + ${quantity}`, updatedAt: now })
      .where('offerId', '=', offerId)
      .where(sql<number>`on_hand - reserved`, '>=', quantity)
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toStock(row);
  }

  async adjust(offerId: string, change: StockChange, now: Date): Promise<StockLevel> {
    const row = await this.db.query
      .updateTable('stockLevels')
      .set({
        onHand: sql<number>`on_hand + ${change.onHand}`,
        reserved: sql<number>`reserved + ${change.reserved}`,
        updatedAt: now,
      })
      .where('offerId', '=', offerId)
      .returningAll()
      .executeTakeFirstOrThrow();
    return toStock(row);
  }
}

export class KyselyStockReservationsRepository implements StockReservationsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async insert(reservation: NewStockReservation): Promise<StockReservation> {
    const row = await this.db.query
      .insertInto('stockReservations')
      .values({
        orderId: reservation.orderId,
        orderLineId: reservation.orderLineId,
        offerId: reservation.offerId,
        quantity: reservation.quantity,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    return toReservation(row);
  }

  async listForOrder(orderId: string): Promise<readonly StockReservation[]> {
    const rows = await this.db.query
      .selectFrom('stockReservations')
      .selectAll()
      .where('orderId', '=', orderId)
      .orderBy('offerId')
      .execute();
    return rows.map(toReservation);
  }

  async move(
    orderId: string,
    from: ReservationStatus,
    to: ReservationStatus,
    now: Date,
  ): Promise<readonly StockReservation[]> {
    const rows = await this.db.query
      .updateTable('stockReservations')
      .set({ status: to, updatedAt: now })
      .where('orderId', '=', orderId)
      .where('status', '=', from)
      .returningAll()
      .execute();
    return inOfferOrder(rows.map(toReservation));
  }
}

function toReservation(row: Selectable<StockReservationRows>): StockReservation {
  if (!isReservationStatus(row.status)) throw new Error(`Unknown reservation status ${row.status}`);
  return {
    id: row.id,
    offerId: row.offerId,
    orderId: row.orderId,
    orderLineId: row.orderLineId,
    quantity: row.quantity,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Every column of a receipt, the day as text so no time zone moves it. */
const RECEIPT_COLUMNS = [
  'stockReceipts.id',
  'stockReceipts.offerId',
  'stockReceipts.quantity',
  'stockReceipts.unitCost',
  'stockReceipts.reference',
  'stockReceipts.onHandAfter',
  'stockReceipts.averageCostAfter',
  'stockReceipts.recordedBy',
  'stockReceipts.createdAt',
] as const;
const RECEIVED_ON = sql<string>`stock_receipts.received_on::text`.as('receivedOn');

interface ReceiptRow {
  readonly id: string;
  readonly offerId: string;
  readonly quantity: number;
  readonly unitCost: string;
  readonly reference: string | null;
  readonly receivedOn: string;
  readonly onHandAfter: number;
  readonly averageCostAfter: string;
  readonly recordedBy: string;
  readonly createdAt: Date;
}

function toReceipt(row: ReceiptRow): StockReceipt {
  return {
    id: row.id,
    offerId: row.offerId,
    quantity: row.quantity,
    unitCost: Money.of(row.unitCost),
    reference: row.reference,
    receivedOn: row.receivedOn,
    onHandAfter: row.onHandAfter,
    averageCostAfter: Money.of(row.averageCostAfter),
    recordedBy: row.recordedBy,
    createdAt: row.createdAt,
  };
}

export class KyselyStockReceiptsRepository implements StockReceiptsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async insert(receipt: NewStockReceipt): Promise<StockReceipt> {
    const row = await this.db.query
      .insertInto('stockReceipts')
      .values({
        offerId: receipt.offerId,
        quantity: receipt.quantity,
        unitCost: receipt.unitCost.toJSON(),
        reference: receipt.reference,
        ...(receipt.receivedOn === null ? {} : { receivedOn: receipt.receivedOn }),
        onHandAfter: receipt.onHandAfter,
        averageCostAfter: receipt.averageCostAfter.toJSON(),
        recordedBy: receipt.recordedBy,
      })
      .returning([...RECEIPT_COLUMNS, RECEIVED_ON])
      .executeTakeFirstOrThrow();
    return toReceipt(row);
  }

  async list(filter: StockReceiptFilter): Promise<readonly StockReceipt[]> {
    let query = this.db.query
      .selectFrom('stockReceipts')
      .innerJoin('offers', 'offers.id', 'stockReceipts.offerId')
      .select([...RECEIPT_COLUMNS, RECEIVED_ON])
      .orderBy('stockReceipts.id', 'desc')
      .limit(filter.limit + 1);
    if (filter.offerId !== undefined) {
      query = query.where('stockReceipts.offerId', '=', filter.offerId);
    }
    if (filter.sellerId !== undefined) query = query.where('offers.sellerId', '=', filter.sellerId);
    if (filter.productId !== undefined) {
      query = query.where('offers.productId', '=', filter.productId);
    }
    if (filter.receivedFrom !== undefined) {
      query = query.where(
        'stockReceipts.receivedOn',
        '>=',
        sql<Date>`${filter.receivedFrom}::date`,
      );
    }
    if (filter.receivedTo !== undefined) {
      query = query.where('stockReceipts.receivedOn', '<=', sql<Date>`${filter.receivedTo}::date`);
    }
    if (filter.cursor !== undefined) query = query.where('stockReceipts.id', '<', filter.cursor);
    const rows = await query.execute();
    return rows.map(toReceipt);
  }
}

export class KyselySellerCopiesRepository implements SellerCopiesRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async find(sellerId: string): Promise<SellerCopy | undefined> {
    const copies = await this.findMany([sellerId]);
    return copies.get(sellerId);
  }

  async findMany(sellerIds: readonly string[]): Promise<ReadonlyMap<string, SellerCopy>> {
    const copies = new Map<string, SellerCopy>();
    if (sellerIds.length === 0) return copies;
    const [sellers, zones] = await Promise.all([
      this.db.query
        .selectFrom('sellers')
        .selectAll()
        .where('sellerId', 'in', [...sellerIds])
        .execute(),
      this.db.query
        .selectFrom('sellerZones')
        .selectAll()
        .where('sellerId', 'in', [...sellerIds])
        .orderBy('regionCode')
        .execute(),
    ]);
    const zonesBySeller = new Map<string, SellerZone[]>();
    for (const row of zones) {
      const list = zonesBySeller.get(row.sellerId) ?? [];
      list.push(toZone(row));
      zonesBySeller.set(row.sellerId, list);
    }
    for (const row of sellers) {
      copies.set(row.sellerId, toCopy(row, zonesBySeller.get(row.sellerId) ?? []));
    }
    return copies;
  }

  async apply(copy: SellerCopy): Promise<boolean> {
    const values = {
      name: copy.name,
      status: copy.status,
      score: copy.score,
      isPlatform: copy.isPlatform,
      regionCode: copy.regionCode,
      minOrderValue: copy.minOrderValue.toJSON(),
      sequenceNumber: String(copy.sequenceNumber),
      updatedAt: new Date(),
    };
    // One statement, so two deliveries of the same seller's events cannot both think they were first.
    const applied = await this.db.query
      .insertInto('sellers')
      .values({ sellerId: copy.sellerId, ...values })
      .onConflict((oc) =>
        oc
          .column('sellerId')
          .doUpdateSet(values)
          .where('sellers.sequenceNumber', '<', String(copy.sequenceNumber)),
      )
      .returning('sellerId')
      .executeTakeFirst();
    if (applied === undefined) return false;
    await this.db.query.deleteFrom('sellerZones').where('sellerId', '=', copy.sellerId).execute();
    if (copy.zones.length > 0) {
      await this.db.query
        .insertInto('sellerZones')
        .values(
          copy.zones.map((zone) => ({
            sellerId: copy.sellerId,
            regionCode: zone.regionCode,
            mode: zone.mode,
            fee: zone.fee.toJSON(),
          })),
        )
        .execute();
    }
    return true;
  }
}
