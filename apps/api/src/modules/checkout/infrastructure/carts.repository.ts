import { Money } from '@vet/money';
import type { Selectable } from 'kysely';
import type { ModuleDatabase } from '../../../shared/database/module-database.js';
import type { CartsRepository, NewCartItem, NewCheckout } from '../application/ports.js';
import { type Cart, type CartItem, isCartStatus } from '../domain/cart.js';
import type { CartItems, Carts, DB } from './database.types.js';

/** Another request may close the cart between the insert and the lock; a fresh one opens then. */
const OPEN_ATTEMPTS = 3;

function toCart(row: Selectable<Carts>): Cart {
  if (!isCartStatus(row.status)) throw new Error(`Unknown cart status ${row.status}`);
  return {
    id: row.id,
    organizationId: row.organizationId,
    userId: row.userId,
    addressId: row.addressId,
    status: row.status,
    checkoutId: row.checkoutId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toItem(row: Selectable<CartItems>): CartItem {
  return {
    id: row.id,
    cartId: row.cartId,
    offerId: row.offerId,
    productId: row.productId,
    sellerId: row.sellerId,
    quantity: row.quantity,
    unitPrice: Money.of(row.unitPrice),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export class KyselyCartsRepository implements CartsRepository {
  constructor(private readonly db: ModuleDatabase<DB>) {}

  async findOpen(organizationId: string, userId: string): Promise<Cart | undefined> {
    const row = await this.openCart(organizationId, userId).executeTakeFirst();
    return row === undefined ? undefined : toCart(row);
  }

  async openForUpdate(organizationId: string, userId: string): Promise<Cart> {
    for (let attempt = 1; attempt <= OPEN_ATTEMPTS; attempt++) {
      await this.db.query
        .insertInto('carts')
        .values({ organizationId, userId })
        .onConflict((oc) =>
          oc.columns(['organizationId', 'userId']).where('status', '=', 'open').doNothing(),
        )
        .execute();
      const cart = await this.lockOpen(organizationId, userId);
      if (cart !== undefined) return cart;
    }
    throw new Error(`No open cart for user ${userId} after ${String(OPEN_ATTEMPTS)} attempts`);
  }

  async lockOpen(organizationId: string, userId: string): Promise<Cart | undefined> {
    const row = await this.openCart(organizationId, userId).forUpdate().executeTakeFirst();
    return row === undefined ? undefined : toCart(row);
  }

  async items(cartId: string): Promise<readonly CartItem[]> {
    const rows = await this.db.query
      .selectFrom('cartItems')
      .selectAll()
      .where('cartId', '=', cartId)
      .orderBy('createdAt')
      .orderBy('id')
      .execute();
    return rows.map(toItem);
  }

  async insertItem(item: NewCartItem): Promise<CartItem> {
    const row = await this.db.query
      .insertInto('cartItems')
      .values({
        cartId: item.cartId,
        offerId: item.offerId,
        productId: item.productId,
        sellerId: item.sellerId,
        quantity: item.quantity,
        unitPrice: item.unitPrice.toJSON(),
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    return toItem(row);
  }

  async updateItem(
    itemId: string,
    changes: { readonly quantity: number; readonly unitPrice: Money },
    now: Date,
  ): Promise<void> {
    await this.db.query
      .updateTable('cartItems')
      .set({ quantity: changes.quantity, unitPrice: changes.unitPrice.toJSON(), updatedAt: now })
      .where('id', '=', itemId)
      .execute();
  }

  async deleteItem(itemId: string): Promise<void> {
    await this.db.query.deleteFrom('cartItems').where('id', '=', itemId).execute();
  }

  async setAddress(cartId: string, addressId: string, now: Date): Promise<void> {
    await this.db.query
      .updateTable('carts')
      .set({ addressId, updatedAt: now })
      .where('id', '=', cartId)
      .execute();
  }

  async touch(cartId: string, now: Date): Promise<void> {
    await this.db.query
      .updateTable('carts')
      .set({ updatedAt: now })
      .where('id', '=', cartId)
      .execute();
  }

  async checkOut(cartId: string, checkoutId: string, now: Date): Promise<void> {
    const result = await this.db.query
      .updateTable('carts')
      .set({ status: 'checked_out', checkoutId, checkedOutAt: now, updatedAt: now })
      .where('id', '=', cartId)
      .where('status', '=', 'open')
      .executeTakeFirst();
    if (result.numUpdatedRows !== 1n) throw new Error(`Cart ${cartId} was not open`);
  }

  async insertCheckout(checkout: NewCheckout): Promise<void> {
    await this.db.query
      .insertInto('checkouts')
      .values({
        id: checkout.id,
        cartId: checkout.cartId,
        organizationId: checkout.organizationId,
        placedBy: checkout.placedBy,
        number: checkout.number,
        orderCount: checkout.orderCount,
        totalDue: checkout.totalDue.toJSON(),
      })
      .execute();
  }

  private openCart(organizationId: string, userId: string) {
    return this.db.query
      .selectFrom('carts')
      .selectAll()
      .where('organizationId', '=', organizationId)
      .where('userId', '=', userId)
      .where('status', '=', 'open');
  }
}
