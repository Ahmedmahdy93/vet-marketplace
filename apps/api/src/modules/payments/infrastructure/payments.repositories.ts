import { Money } from '@vet/money';
import { type Selectable, sql } from 'kysely';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type {
  InstapayAccountsRepository,
  NewPayment,
  NewProof,
  PaymentChange,
  PaymentFilter,
  PaymentsRepository,
} from '../application/ports.js';
import {
  type InstapayAccount,
  isClosedReason,
  isConfirmedByKind,
  isPaymentMethod,
  isPaymentStatus,
  isProofStatus,
  type Payment,
  type PaymentProof,
  type PaymentStatus,
} from '../domain/payment.js';
import type { DB, InstapayAccounts, PaymentProofs, Payments } from './database.types.js';

export class KyselyPaymentsRepository implements PaymentsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async insert(payment: NewPayment): Promise<Payment> {
    const row = await this.db.query
      .insertInto('payments')
      .values({
        orderId: payment.orderId,
        orderNumber: payment.orderNumber,
        checkoutId: payment.checkoutId,
        organizationId: payment.organizationId,
        sellerId: payment.sellerId,
        sellerIsPlatform: payment.sellerIsPlatform,
        method: payment.method,
        amount: payment.amount.toJSON(),
        instapayAddress: payment.instapayAddress,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    return toPayment(row);
  }

  async forOrder(orderId: string): Promise<Payment | undefined> {
    const row = await this.newestOf(orderId).executeTakeFirst();
    return row === undefined ? undefined : toPayment(row);
  }

  async lockForOrder(orderId: string): Promise<Payment | undefined> {
    const row = await this.newestOf(orderId).forUpdate().executeTakeFirst();
    return row === undefined ? undefined : toPayment(row);
  }

  async update(
    paymentId: string,
    from: PaymentStatus,
    expectedVersion: number,
    change: PaymentChange,
  ): Promise<Payment | undefined> {
    const row = await this.db.query
      .updateTable('payments')
      .set({
        status: change.status,
        ...(change.confirmedAt === undefined ? {} : { confirmedAt: change.confirmedAt }),
        ...(change.confirmedBy === undefined ? {} : { confirmedBy: change.confirmedBy }),
        ...(change.confirmedByKind === undefined
          ? {}
          : { confirmedByKind: change.confirmedByKind }),
        ...(change.closedReason === undefined ? {} : { closedReason: change.closedReason }),
        ...(change.refundedAt === undefined ? {} : { refundedAt: change.refundedAt }),
        ...(change.refundedBy === undefined ? {} : { refundedBy: change.refundedBy }),
        ...(change.refundReference === undefined
          ? {}
          : { refundReference: change.refundReference }),
        version: sql`version + 1`,
        updatedAt: sql`now()`,
      })
      .where('id', '=', paymentId)
      .where('status', '=', from)
      .where('version', '=', expectedVersion)
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toPayment(row);
  }

  async list(filter: PaymentFilter): Promise<readonly Payment[]> {
    let query = this.db.query
      .selectFrom('payments as p')
      .selectAll('p')
      .orderBy('p.id', 'desc')
      .limit(filter.limit + 1);
    if (filter.status !== undefined) query = query.where('p.status', '=', filter.status);
    if (filter.method !== undefined) query = query.where('p.method', '=', filter.method);
    if (filter.sellerId !== undefined) query = query.where('p.sellerId', '=', filter.sellerId);
    if (filter.organizationId !== undefined) {
      query = query.where('p.organizationId', '=', filter.organizationId);
    }
    if (filter.ownStock !== undefined) {
      query = query.where('p.sellerIsPlatform', '=', filter.ownStock);
    }
    if (filter.proofSubmitted !== undefined) {
      const waiting = filter.proofSubmitted;
      query = query.where((eb) => {
        const exists = eb.exists(
          eb
            .selectFrom('paymentProofs as pp')
            .select(sql<number>`1`.as('one'))
            .whereRef('pp.paymentId', '=', 'p.id')
            .where('pp.status', '=', 'submitted'),
        );
        return waiting ? exists : eb.not(exists);
      });
    }
    if (filter.cursor !== undefined) query = query.where('p.id', '<', filter.cursor);
    const rows = await query.execute();
    return rows.map(toPayment);
  }

  async insertProof(proof: NewProof): Promise<PaymentProof | undefined> {
    const row = await this.db.query
      .insertInto('paymentProofs')
      .values({
        paymentId: proof.paymentId,
        reference: proof.reference,
        storageKey: proof.file?.storageKey ?? null,
        contentType: proof.file?.contentType ?? null,
        sizeBytes: proof.file?.sizeBytes ?? null,
        submittedBy: proof.submittedBy,
      })
      .onConflict((oc) => oc.column('storageKey').doNothing())
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toProof(row);
  }

  async proofsOf(
    paymentIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly PaymentProof[]>> {
    const proofs = new Map<string, PaymentProof[]>();
    if (paymentIds.length === 0) return proofs;
    const rows = await this.db.query
      .selectFrom('paymentProofs')
      .selectAll()
      .where('paymentId', 'in', paymentIds)
      .orderBy('createdAt')
      .orderBy('id')
      .execute();
    for (const row of rows) {
      const list = proofs.get(row.paymentId) ?? [];
      list.push(toProof(row));
      proofs.set(row.paymentId, list);
    }
    return proofs;
  }

  async findProof(paymentId: string, proofId: string): Promise<PaymentProof | undefined> {
    const row = await this.db.query
      .selectFrom('paymentProofs')
      .selectAll()
      .where('paymentId', '=', paymentId)
      .where('id', '=', proofId)
      .executeTakeFirst();
    return row === undefined ? undefined : toProof(row);
  }

  async acceptProofs(
    paymentId: string,
    reviewedBy: string | null,
  ): Promise<readonly PaymentProof[]> {
    const rows = await this.db.query
      .updateTable('paymentProofs')
      .set({ status: 'accepted', reviewedAt: sql`now()`, reviewedBy })
      .where('paymentId', '=', paymentId)
      .where('status', '=', 'submitted')
      .returningAll()
      .execute();
    return rows.map(toProof);
  }

  async rejectProof(
    paymentId: string,
    proofId: string,
    reviewedBy: string,
    reason: string,
  ): Promise<PaymentProof | undefined> {
    const row = await this.db.query
      .updateTable('paymentProofs')
      .set({ status: 'rejected', reviewedAt: sql`now()`, reviewedBy, rejectionReason: reason })
      .where('paymentId', '=', paymentId)
      .where('id', '=', proofId)
      .where('status', '=', 'submitted')
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toProof(row);
  }

  private newestOf(orderId: string) {
    return this.db.query
      .selectFrom('payments')
      .selectAll()
      .where('orderId', '=', orderId)
      .orderBy('id', 'desc')
      .limit(1);
  }
}

export class KyselyInstapayAccountsRepository implements InstapayAccountsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async find(sellerId: string): Promise<InstapayAccount | undefined> {
    const row = await this.db.query
      .selectFrom('instapayAccounts')
      .selectAll()
      .where('sellerId', '=', sellerId)
      .executeTakeFirst();
    return row === undefined ? undefined : toAccount(row);
  }

  async findMany(sellerIds: readonly string[]): Promise<ReadonlyMap<string, InstapayAccount>> {
    if (sellerIds.length === 0) return new Map();
    const rows = await this.db.query
      .selectFrom('instapayAccounts')
      .selectAll()
      .where('sellerId', 'in', sellerIds)
      .execute();
    return new Map(rows.map((row) => [row.sellerId, toAccount(row)]));
  }

  async insert(
    sellerId: string,
    address: string | null,
    updatedBy: string,
  ): Promise<InstapayAccount | undefined> {
    const row = await this.db.query
      .insertInto('instapayAccounts')
      .values({ sellerId, address, updatedBy })
      .onConflict((oc) => oc.column('sellerId').doNothing())
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toAccount(row);
  }

  async update(
    sellerId: string,
    address: string | null,
    expectedVersion: number,
    updatedBy: string,
  ): Promise<InstapayAccount | undefined> {
    const row = await this.db.query
      .updateTable('instapayAccounts')
      .set({ address, updatedBy, version: sql`version + 1`, updatedAt: sql`now()` })
      .where('sellerId', '=', sellerId)
      .where('version', '=', expectedVersion)
      .returningAll()
      .executeTakeFirst();
    return row === undefined ? undefined : toAccount(row);
  }
}

function toPayment(row: Selectable<Payments>): Payment {
  if (!isPaymentMethod(row.method)) throw new Error(`Unknown payment method ${row.method}`);
  if (!isPaymentStatus(row.status)) throw new Error(`Unknown payment status ${row.status}`);
  const kind = row.confirmedByKind;
  if (kind !== null && !isConfirmedByKind(kind)) throw new Error(`Unknown confirmer ${kind}`);
  const reason = row.closedReason;
  if (reason !== null && !isClosedReason(reason)) throw new Error(`Unknown reason ${reason}`);
  return {
    id: row.id,
    orderId: row.orderId,
    orderNumber: row.orderNumber,
    checkoutId: row.checkoutId,
    organizationId: row.organizationId,
    sellerId: row.sellerId,
    sellerIsPlatform: row.sellerIsPlatform,
    method: row.method,
    amount: Money.of(row.amount),
    status: row.status,
    instapayAddress: row.instapayAddress,
    confirmedAt: row.confirmedAt,
    confirmedBy: row.confirmedBy,
    confirmedByKind: kind,
    closedReason: reason,
    refundedAt: row.refundedAt,
    refundedBy: row.refundedBy,
    refundReference: row.refundReference,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toProof(row: Selectable<PaymentProofs>): PaymentProof {
  if (!isProofStatus(row.status)) throw new Error(`Unknown proof status ${row.status}`);
  return {
    id: row.id,
    paymentId: row.paymentId,
    reference: row.reference,
    storageKey: row.storageKey,
    contentType: row.contentType,
    sizeBytes: row.sizeBytes,
    submittedBy: row.submittedBy,
    status: row.status,
    reviewedAt: row.reviewedAt,
    reviewedBy: row.reviewedBy,
    rejectionReason: row.rejectionReason,
    createdAt: row.createdAt,
  };
}

function toAccount(row: Selectable<InstapayAccounts>): InstapayAccount {
  return {
    sellerId: row.sellerId,
    address: row.address,
    version: row.version,
    updatedAt: row.updatedAt,
    updatedBy: row.updatedBy,
  };
}
