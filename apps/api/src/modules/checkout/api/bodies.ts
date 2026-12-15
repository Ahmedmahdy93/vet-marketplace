import { pickTranslation, type Language } from '@vet/i18n';
import type { z } from 'zod';
import { problemErrorOf } from '../../../shared/http/problem-errors.js';
import type { CartProduct, CartView, ReorderResult } from '../application/carts.js';
import type { CompletedCheckout } from '../application/checkouts.js';
import type { CartLine } from '../domain/cart.js';
import type {
  CartProductResponse,
  CartReorderResponse,
  CartResponse,
  CheckoutResponse,
} from './schemas.js';

/** The cart in the request's language: product names by the language order, issues' text in `language`. */
export function cartBody(
  view: CartView,
  languages: readonly string[],
  language: Language,
): z.infer<typeof CartResponse> {
  const { summary } = view;
  return {
    id: view.cart?.id ?? null,
    addressId: view.address?.id ?? null,
    regionCode: view.address?.regionCode ?? null,
    groups: summary.groups.map((group) => ({
      seller: {
        id: group.seller.sellerId,
        name: group.seller.name,
        minOrderValue: group.seller.minOrderValue.toJSON(),
      },
      delivery:
        group.seller.delivery === null
          ? null
          : { mode: group.seller.delivery.mode, fee: group.seller.delivery.fee.toJSON() },
      lines: group.lines.map((line) => lineBody(line, view.products, languages)),
      subtotal: group.subtotal.toJSON(),
      total: group.total?.toJSON() ?? null,
      paymentMethods: [...(view.paymentMethods.get(group.seller.sellerId) ?? ['cod'])],
    })),
    lineCount: summary.lineCount,
    itemsTotal: summary.itemsTotal.toJSON(),
    deliveryTotal: summary.deliveryTotal?.toJSON() ?? null,
    total: summary.total?.toJSON() ?? null,
    issues: summary.issues.map((issue) => problemErrorOf(issue, language)),
    canCheckOut: summary.lineCount > 0 && summary.issues.length === 0,
    updatedAt: view.cart?.updatedAt.toISOString() ?? null,
  };
}

function lineBody(
  line: CartLine,
  products: ReadonlyMap<string, CartProduct>,
  languages: readonly string[],
): z.infer<typeof CartResponse>['groups'][number]['lines'][number] {
  const product = products.get(line.facts.productId);
  return {
    id: line.item.id,
    offerId: line.item.offerId,
    productId: line.facts.productId,
    product: product === undefined ? null : productBody(product, languages),
    quantity: line.item.quantity,
    unitPrice: line.unitPrice.toJSON(),
    confirmedUnitPrice: line.item.unitPrice.toJSON(),
    listUnitPrice: line.facts.listUnitPrice?.toJSON() ?? null,
    tierMinQuantity: line.facts.tierMinQuantity,
    lineTotal: line.lineTotal.toJSON(),
    minOrderQuantity: line.facts.minOrderQuantity,
    available: line.facts.available,
    orderable: line.orderable,
  };
}

function productBody(
  product: CartProduct,
  languages: readonly string[],
): z.infer<typeof CartProductResponse> | null {
  const translation = pickTranslation(product.translations, languages) ?? product.translations[0];
  if (translation === undefined) return null;
  return {
    id: product.id,
    name: translation.name,
    language: translation.languageCode,
    slug: translation.slug,
    packQuantity: product.packQuantity,
    packUnit: product.packUnitCode,
    imageUrl: product.imageUrl,
  };
}

export function reorderBody(
  view: CartView,
  result: ReorderResult,
  languages: readonly string[],
  language: Language,
): z.infer<typeof CartReorderResponse> {
  return {
    cart: cartBody(view, languages, language),
    added: result.added.map((line) => ({ ...line })),
    skipped: result.skipped.map((line) =>
      problemErrorOf(
        { code: line.code, records: { productId: line.productId, offerId: line.offerId } },
        language,
      ),
    ),
  };
}

/** Language-neutral, because a retry with the key may come in another language and replays it. */
export function checkoutBody(checkout: CompletedCheckout): z.infer<typeof CheckoutResponse> {
  return {
    id: checkout.checkoutId,
    number: checkout.number,
    orders: checkout.orders.map((order) => ({
      id: order.orderId,
      number: order.number,
      sellerId: order.sellerId,
      sellerName: order.sellerName,
      paymentMethod: order.paymentMethod,
      paymentId: order.paymentId,
      instapayAddress: order.instapayAddress,
      linesTotal: order.linesTotal.toJSON(),
      deliveryFee: order.deliveryFee.toJSON(),
      totalDue: order.totalDue.toJSON(),
      lineCount: order.lineCount,
    })),
    totalDue: checkout.totalDue.toJSON(),
  };
}
