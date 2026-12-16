import { isLanguage } from '@vet/i18n';
import { Money } from '@vet/money';
import { type Selectable, sql } from 'kysely';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type {
  DeliveryZonesRepository,
  InvitesRepository,
  MembersRepository,
  NewInvite,
  NewSeller,
  NewStatusChange,
  SellerChanges,
  SellerFilter,
  SellersRepository,
  SettlementStandingsRepository,
  StatusChangesRepository,
} from '../application/ports.js';
import type { Invite } from '../domain/invite.js';
import {
  type DeliveryZone,
  isDeliveryMode,
  isMemberRole,
  isSellerStatus,
  isStatusChangeSource,
  type Seller,
  type SellerMembership,
  type SellerStatus,
  type StatusChange,
} from '../domain/seller.js';
import type { DB, DeliveryZones, Invites, Members, StatusChanges } from './database.types.js';

/** Every column of a seller row, with the VAT date as text so no time zone moves it (see tax rates in Platform). */
const SELLER_COLUMNS = [
  'id',
  'name',
  'legalName',
  'commercialRegisterNumber',
  'taxNumber',
  'regionCode',
  'city',
  'addressLine',
  'about',
  'aboutLanguageCode',
  'minOrderValue',
  'score',
  'status',
  'isPlatform',
  'version',
  'createdAt',
] as const;
const VAT_REGISTERED_FROM = sql<string | null>`vat_registered_from::text`.as('vatRegisteredFrom');

interface SellerRow {
  readonly id: string;
  readonly name: string;
  readonly legalName: string;
  readonly commercialRegisterNumber: string;
  readonly taxNumber: string;
  readonly vatRegisteredFrom: string | null;
  readonly regionCode: string;
  readonly city: string;
  readonly addressLine: string;
  readonly about: string | null;
  readonly aboutLanguageCode: string | null;
  readonly minOrderValue: string;
  readonly score: number;
  readonly status: string;
  readonly isPlatform: boolean;
  readonly version: string | number | bigint;
  readonly createdAt: Date;
}

function toSeller(row: SellerRow): Seller {
  return {
    id: row.id,
    name: row.name,
    legalName: row.legalName,
    commercialRegisterNumber: row.commercialRegisterNumber,
    taxNumber: row.taxNumber,
    vatRegisteredFrom: row.vatRegisteredFrom,
    regionCode: row.regionCode,
    city: row.city,
    addressLine: row.addressLine,
    about: row.about,
    aboutLanguage:
      row.aboutLanguageCode !== null && isLanguage(row.aboutLanguageCode)
        ? row.aboutLanguageCode
        : null,
    minOrderValue: Money.of(row.minOrderValue),
    score: row.score,
    status: isSellerStatus(row.status) ? row.status : 'pending',
    isPlatform: row.isPlatform,
    version: Number(row.version),
    createdAt: row.createdAt,
  };
}

function toZone(row: Selectable<DeliveryZones>): DeliveryZone {
  return {
    regionCode: row.regionCode,
    mode: isDeliveryMode(row.mode) ? row.mode : 'courier',
    fee: Money.of(row.fee),
  };
}

function toMembership(row: Selectable<Members>): SellerMembership {
  return {
    sellerId: row.sellerId,
    userId: row.userId,
    role: isMemberRole(row.role) ? row.role : 'member',
    joinedAt: row.joinedAt,
  };
}

function toInvite(row: Selectable<Invites>): Invite {
  return {
    id: row.id,
    sellerId: row.sellerId,
    role: isMemberRole(row.role) ? row.role : 'member',
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    acceptedBy: row.acceptedBy,
    acceptedAt: row.acceptedAt,
    revokedAt: row.revokedAt,
  };
}

function toStatusChange(row: Selectable<StatusChanges>): StatusChange {
  return {
    id: row.id,
    sellerId: row.sellerId,
    fromStatus: isSellerStatus(row.fromStatus) ? row.fromStatus : 'pending',
    toStatus: isSellerStatus(row.toStatus) ? row.toStatus : 'pending',
    source: isStatusChangeSource(row.source) ? row.source : 'staff',
    changedBy: row.changedBy,
    reason: row.reason,
    createdAt: row.createdAt,
  };
}

/** A LIKE pattern that matches the text itself: `%`, `_` and the escape character are quoted. */
function containsPattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

export class KyselySellersRepository implements SellersRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async insert(seller: NewSeller): Promise<Seller> {
    const row = await this.db.query
      .insertInto('sellers')
      .values({
        name: seller.name,
        legalName: seller.legalName,
        commercialRegisterNumber: seller.commercialRegisterNumber,
        taxNumber: seller.taxNumber,
        vatRegisteredFrom: seller.vatRegisteredFrom,
        regionCode: seller.regionCode,
        city: seller.city,
        addressLine: seller.addressLine,
        about: seller.about,
        aboutLanguageCode: seller.aboutLanguage,
        minOrderValue: seller.minOrderValue.toJSON(),
        isPlatform: seller.isPlatform,
      })
      .returning([...SELLER_COLUMNS, VAT_REGISTERED_FROM])
      .executeTakeFirstOrThrow();
    return toSeller(row);
  }

  async findById(id: string): Promise<Seller | undefined> {
    const row = await this.db.query
      .selectFrom('sellers')
      .select([...SELLER_COLUMNS, VAT_REGISTERED_FROM])
      .where('id', '=', id)
      .executeTakeFirst();
    return row === undefined ? undefined : toSeller(row);
  }

  async findByIds(ids: readonly string[]): Promise<readonly Seller[]> {
    if (ids.length === 0) return [];
    const rows = await this.db.query
      .selectFrom('sellers')
      .select([...SELLER_COLUMNS, VAT_REGISTERED_FROM])
      .where('id', 'in', [...ids])
      .execute();
    return rows.map(toSeller);
  }

  async findPlatform(): Promise<Seller | undefined> {
    const row = await this.db.query
      .selectFrom('sellers')
      .select([...SELLER_COLUMNS, VAT_REGISTERED_FROM])
      .where('isPlatform', '=', true)
      .executeTakeFirst();
    return row === undefined ? undefined : toSeller(row);
  }

  async list(filter: SellerFilter): Promise<readonly Seller[]> {
    let query = this.db.query
      .selectFrom('sellers')
      .select([...SELLER_COLUMNS, VAT_REGISTERED_FROM])
      .orderBy('id', 'desc')
      .limit(filter.limit + 1);
    if (filter.status !== undefined) query = query.where('status', '=', filter.status);
    if (filter.cursor !== undefined) query = query.where('id', '<', filter.cursor);
    if (filter.q !== undefined && filter.q !== '') {
      const pattern = containsPattern(filter.q);
      query = query.where((eb) =>
        eb.or([eb('name', 'ilike', pattern), eb('legalName', 'ilike', pattern)]),
      );
    }
    const rows = await query.execute();
    return rows.map(toSeller);
  }

  async update(
    id: string,
    changes: SellerChanges,
    expectedVersion: number,
    now: Date,
  ): Promise<Seller | undefined> {
    const row = await this.db.query
      .updateTable('sellers')
      .set({
        ...(changes.name === undefined ? {} : { name: changes.name }),
        ...(changes.legalName === undefined ? {} : { legalName: changes.legalName }),
        ...(changes.commercialRegisterNumber === undefined
          ? {}
          : { commercialRegisterNumber: changes.commercialRegisterNumber }),
        ...(changes.taxNumber === undefined ? {} : { taxNumber: changes.taxNumber }),
        ...(changes.vatRegisteredFrom === undefined
          ? {}
          : { vatRegisteredFrom: changes.vatRegisteredFrom }),
        ...(changes.regionCode === undefined ? {} : { regionCode: changes.regionCode }),
        ...(changes.city === undefined ? {} : { city: changes.city }),
        ...(changes.addressLine === undefined ? {} : { addressLine: changes.addressLine }),
        ...(changes.about === undefined
          ? {}
          : {
              about: changes.about?.text ?? null,
              aboutLanguageCode: changes.about?.language ?? null,
            }),
        ...(changes.minOrderValue === undefined
          ? {}
          : { minOrderValue: changes.minOrderValue.toJSON() }),
        version: sql`version + 1`,
        updatedAt: now,
      })
      .where('id', '=', id)
      .where('version', '=', String(expectedVersion))
      .returning([...SELLER_COLUMNS, VAT_REGISTERED_FROM])
      .executeTakeFirst();
    return row === undefined ? undefined : toSeller(row);
  }

  async touch(id: string, now: Date): Promise<Seller> {
    const row = await this.db.query
      .updateTable('sellers')
      .set({ version: sql`version + 1`, updatedAt: now })
      .where('id', '=', id)
      .returning([...SELLER_COLUMNS, VAT_REGISTERED_FROM])
      .executeTakeFirstOrThrow();
    return toSeller(row);
  }

  async setStatus(
    id: string,
    from: SellerStatus,
    to: SellerStatus,
    expectedVersion: number,
    now: Date,
  ): Promise<Seller | undefined> {
    const row = await this.db.query
      .updateTable('sellers')
      .set({ status: to, version: sql`version + 1`, updatedAt: now })
      .where('id', '=', id)
      .where('status', '=', from)
      .where('version', '=', String(expectedVersion))
      .returning([...SELLER_COLUMNS, VAT_REGISTERED_FROM])
      .executeTakeFirst();
    return row === undefined ? undefined : toSeller(row);
  }

  async setScore(
    id: string,
    score: number,
    expectedVersion: number,
    now: Date,
  ): Promise<Seller | undefined> {
    const row = await this.db.query
      .updateTable('sellers')
      .set({ score, version: sql`version + 1`, updatedAt: now })
      .where('id', '=', id)
      .where('version', '=', String(expectedVersion))
      .returning([...SELLER_COLUMNS, VAT_REGISTERED_FROM])
      .executeTakeFirst();
    return row === undefined ? undefined : toSeller(row);
  }
}

export class KyselyDeliveryZonesRepository implements DeliveryZonesRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async list(sellerId: string): Promise<readonly DeliveryZone[]> {
    const rows = await this.db.query
      .selectFrom('deliveryZones')
      .selectAll()
      .where('sellerId', '=', sellerId)
      .orderBy('regionCode')
      .execute();
    return rows.map(toZone);
  }

  async listForSellers(
    sellerIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly DeliveryZone[]>> {
    const zones = new Map<string, DeliveryZone[]>();
    if (sellerIds.length === 0) return zones;
    const rows = await this.db.query
      .selectFrom('deliveryZones')
      .selectAll()
      .where('sellerId', 'in', [...sellerIds])
      .orderBy('regionCode')
      .execute();
    for (const row of rows) {
      const list = zones.get(row.sellerId) ?? [];
      list.push(toZone(row));
      zones.set(row.sellerId, list);
    }
    return zones;
  }

  async replace(sellerId: string, zones: readonly DeliveryZone[]): Promise<void> {
    await this.db.query.deleteFrom('deliveryZones').where('sellerId', '=', sellerId).execute();
    if (zones.length === 0) return;
    await this.db.query
      .insertInto('deliveryZones')
      .values(
        zones.map((zone) => ({
          sellerId,
          regionCode: zone.regionCode,
          mode: zone.mode,
          fee: zone.fee.toJSON(),
        })),
      )
      .execute();
  }
}

export class KyselyMembersRepository implements MembersRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async insert(membership: {
    readonly sellerId: string;
    readonly userId: string;
    readonly role: SellerMembership['role'];
  }): Promise<SellerMembership> {
    const row = await this.db.query
      .insertInto('members')
      .values(membership)
      .returningAll()
      .executeTakeFirstOrThrow();
    return toMembership(row);
  }

  async find(sellerId: string, userId: string): Promise<SellerMembership | undefined> {
    const row = await this.db.query
      .selectFrom('members')
      .selectAll()
      .where('sellerId', '=', sellerId)
      .where('userId', '=', userId)
      .executeTakeFirst();
    return row === undefined ? undefined : toMembership(row);
  }

  async listForUser(userId: string): Promise<readonly SellerMembership[]> {
    const rows = await this.db.query
      .selectFrom('members')
      .selectAll()
      .where('userId', '=', userId)
      .orderBy('joinedAt')
      .execute();
    return rows.map(toMembership);
  }

  async list(sellerId: string): Promise<readonly SellerMembership[]> {
    const rows = await this.db.query
      .selectFrom('members')
      .selectAll()
      .where('sellerId', '=', sellerId)
      .orderBy('joinedAt')
      .execute();
    return rows.map(toMembership);
  }

  async countOwners(sellerId: string): Promise<number> {
    const row = await this.db.query
      .selectFrom('members')
      .select((eb) => eb.fn.countAll<string>().as('count'))
      .where('sellerId', '=', sellerId)
      .where('role', '=', 'owner')
      .executeTakeFirstOrThrow();
    return Number(row.count);
  }

  async updateRole(
    sellerId: string,
    userId: string,
    role: SellerMembership['role'],
  ): Promise<SellerMembership | undefined> {
    const row = await this.db.query
      .updateTable('members')
      .set({ role })
      .where('sellerId', '=', sellerId)
      .where('userId', '=', userId)
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toMembership(row);
  }

  async delete(sellerId: string, userId: string): Promise<boolean> {
    const result = await this.db.query
      .deleteFrom('members')
      .where('sellerId', '=', sellerId)
      .where('userId', '=', userId)
      .executeTakeFirst();
    return result.numDeletedRows > 0n;
  }

  async deleteForUser(userId: string): Promise<readonly SellerMembership[]> {
    const rows = await this.db.query
      .deleteFrom('members')
      .where('userId', '=', userId)
      .returningAll()
      .execute();
    return rows.map(toMembership);
  }
}

export class KyselyInvitesRepository implements InvitesRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async insert(invite: NewInvite): Promise<Invite> {
    const row = await this.db.query
      .insertInto('invites')
      .values(invite)
      .returningAll()
      .executeTakeFirstOrThrow();
    return toInvite(row);
  }

  async listOpen(sellerId: string, now: Date): Promise<readonly Invite[]> {
    const rows = await this.openInvites(sellerId, now)
      .selectAll()
      .orderBy('createdAt', 'desc')
      .execute();
    return rows.map(toInvite);
  }

  async countOpen(sellerId: string, now: Date): Promise<number> {
    const row = await this.openInvites(sellerId, now)
      .select((eb) => eb.fn.countAll<string>().as('count'))
      .executeTakeFirstOrThrow();
    return Number(row.count);
  }

  async findByCodeHash(codeHash: string): Promise<Invite | undefined> {
    const row = await this.db.query
      .selectFrom('invites')
      .selectAll()
      .where('codeHash', '=', codeHash)
      .executeTakeFirst();
    return row === undefined ? undefined : toInvite(row);
  }

  async accept(id: string, userId: string, now: Date): Promise<Invite | undefined> {
    const row = await this.db.query
      .updateTable('invites')
      .set({ acceptedBy: userId, acceptedAt: now })
      .where('id', '=', id)
      .where('acceptedAt', 'is', null)
      .where('revokedAt', 'is', null)
      .where('expiresAt', '>', now)
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toInvite(row);
  }

  async revoke(sellerId: string, id: string, now: Date): Promise<boolean> {
    const result = await this.db.query
      .updateTable('invites')
      .set({ revokedAt: now })
      .where('id', '=', id)
      .where('sellerId', '=', sellerId)
      .where('acceptedAt', 'is', null)
      .where('revokedAt', 'is', null)
      .where('expiresAt', '>', now)
      .executeTakeFirst();
    return result.numUpdatedRows > 0n;
  }

  private openInvites(sellerId: string, now: Date) {
    return this.db.query
      .selectFrom('invites')
      .where('sellerId', '=', sellerId)
      .where('acceptedAt', 'is', null)
      .where('revokedAt', 'is', null)
      .where('expiresAt', '>', now);
  }
}

export class KyselyStatusChangesRepository implements StatusChangesRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async insert(change: NewStatusChange): Promise<StatusChange> {
    const row = await this.db.query
      .insertInto('statusChanges')
      .values(change)
      .returningAll()
      .executeTakeFirstOrThrow();
    return toStatusChange(row);
  }

  async list(sellerId: string): Promise<readonly StatusChange[]> {
    const rows = await this.db.query
      .selectFrom('statusChanges')
      .selectAll()
      .where('sellerId', '=', sellerId)
      .orderBy('createdAt')
      .execute();
    return rows.map(toStatusChange);
  }

  async latest(sellerId: string): Promise<StatusChange | undefined> {
    const row = await this.db.query
      .selectFrom('statusChanges')
      .selectAll()
      .where('sellerId', '=', sellerId)
      .orderBy('createdAt', 'desc')
      .orderBy('id', 'desc')
      .limit(1)
      .executeTakeFirst();
    return row === undefined ? undefined : toStatusChange(row);
  }
}

export class KyselySettlementStandingsRepository implements SettlementStandingsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async save(
    sellerId: string,
    overdueCount: number,
    sequence: number,
  ): Promise<number | undefined> {
    const inserted = await this.db.query
      .insertInto('settlementStandings')
      .values({ sellerId, overdueCount, sequenceNumber: sequence })
      .onConflict((conflict) => conflict.column('sellerId').doNothing())
      .returning('sellerId')
      .executeTakeFirst();
    if (inserted !== undefined) return 0;
    const held = await this.db.query
      .selectFrom('settlementStandings')
      .select(['overdueCount', 'sequenceNumber'])
      .where('sellerId', '=', sellerId)
      .forUpdate()
      .executeTakeFirstOrThrow();
    if (held.sequenceNumber >= sequence) return undefined;
    await this.db.query
      .updateTable('settlementStandings')
      .set({ overdueCount, sequenceNumber: sequence, updatedAt: sql<Date>`now()` })
      .where('sellerId', '=', sellerId)
      .execute();
    return held.overdueCount;
  }
}
