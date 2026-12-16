import { pickTranslation } from '@vet/i18n';
import type { z } from 'zod';
import type { InvoiceView } from '../application/order-invoices.js';
import type { OrderPage, OrderSummary, OrderView } from '../application/order-reads.js';
import { namesIn } from '../domain/invoice.js';
import { nextStatuses, type OverdueFlag, type Shipment } from '../domain/lifecycle.js';
import type { OrderLine, OrderTotals, StatusChange } from '../domain/order.js';
import type {
  OrderInvoiceResponse,
  OrderLineResponse,
  OrderOverdueResponse,
  OrderResponse,
  OrderShipmentResponse,
  OrderStatusChangeResponse,
  OrderSummaryPageResponse,
  OrderSummaryResponse,
  OrderTotalsResponse,
} from './schemas.js';

/**
 * Who reads: buyers never see the commission or the late flags; the seller's team sees both;
 * staff also see who took each step.
 */
export type Audience = 'buyer' | 'seller' | 'staff';

const seesCommission = (audience: Audience): boolean => audience !== 'buyer';

export function totalsBody(
  totals: OrderTotals,
  audience: Audience,
): z.infer<typeof OrderTotalsResponse> {
  return {
    linesTotal: totals.linesTotal.toJSON(),
    vatTotal: totals.vatTotal.toJSON(),
    deliveryFee: totals.deliveryFee.toJSON(),
    roundingAmount: totals.roundingAmount.toJSON(),
    totalDue: totals.totalDue.toJSON(),
    lineCount: totals.lineCount,
    ...(seesCommission(audience) ? { commissionTotal: totals.commissionTotal.toJSON() } : {}),
  };
}

export function overdueBody(flag: OverdueFlag): z.infer<typeof OrderOverdueResponse> {
  return {
    kind: flag.kind,
    dueAt: flag.dueAt.toISOString(),
    raisedAt: flag.raisedAt.toISOString(),
  };
}

export function shipmentBody(shipment: Shipment): z.infer<typeof OrderShipmentResponse> {
  return {
    courierName: shipment.courierName,
    trackingNumber: shipment.trackingNumber,
    shippedAt: shipment.createdAt.toISOString(),
  };
}

export function summaryBody(
  summary: OrderSummary,
  audience: Audience,
): z.infer<typeof OrderSummaryResponse> {
  const { order } = summary;
  return {
    id: order.id,
    number: order.number,
    status: order.status,
    paymentMethod: order.paymentMethod,
    organizationId: order.organizationId,
    organizationName: order.organizationName,
    sellerId: order.sellerId,
    sellerName: order.sellerName,
    sellerIsPlatform: order.sellerIsPlatform,
    placedAt: order.placedAt.toISOString(),
    version: order.version,
    totals: totalsBody(summary.totals, audience),
    ...(audience === 'buyer'
      ? {}
      : { overdue: summary.overdue === null ? null : overdueBody(summary.overdue) }),
  };
}

export function pageBody(
  page: OrderPage,
  audience: Audience,
): z.infer<typeof OrderSummaryPageResponse> {
  return {
    items: page.items.map((item) => summaryBody(item, audience)),
    nextCursor: page.nextCursor,
  };
}

export function lineBody(
  line: OrderLine,
  audience: Audience,
  languageOrder: readonly string[],
): z.infer<typeof OrderLineResponse> {
  const name = pickTranslation(line.names, languageOrder) ?? line.names[0];
  return {
    id: line.id,
    position: line.position,
    offerId: line.offerId,
    productId: line.productId,
    productName: name?.name ?? '',
    language: name?.languageCode ?? languageOrder[0] ?? 'ar',
    itemCode: line.itemCode,
    packQuantity: line.packQuantity,
    packUnit: line.packUnit,
    quantity: line.quantity,
    listUnitPrice: line.listUnitPrice.toJSON(),
    unitPrice: line.unitPrice.toJSON(),
    tierMinQuantity: line.tierMinQuantity,
    lineTotal: line.lineTotal.toJSON(),
    taxCategory: line.taxCategory,
    vatPercent: line.vatPercent?.toJSON() ?? null,
    vatAmount: line.vatAmount?.toJSON() ?? null,
    ...(seesCommission(audience)
      ? {
          commissionPercent: line.commissionPercent.toJSON(),
          commissionAmount: line.commissionAmount.toJSON(),
          commissionSourceKind: line.commissionSource.kind,
          commissionSourceId: line.commissionSource.id,
        }
      : {}),
  };
}

export function statusChangeBody(
  change: StatusChange,
  audience: Audience,
): z.infer<typeof OrderStatusChangeResponse> {
  return {
    id: change.id,
    fromStatus: change.fromStatus,
    toStatus: change.toStatus,
    actorKind: change.actorKind,
    ...(audience === 'staff' ? { changedBy: change.changedBy } : {}),
    reason: change.reason,
    createdAt: change.createdAt.toISOString(),
  };
}

export function invoiceBody(view: InvoiceView): z.infer<typeof OrderInvoiceResponse> {
  const { order, totals } = view;
  const regionNames = (code: string): Record<string, string> => ({
    ...view.regionNames.get(code),
  });
  if (order.status !== 'delivered' && order.status !== 'closed') {
    throw new Error(`Order ${order.id} is ${order.status}, which has no invoice`);
  }
  return {
    orderId: order.id,
    number: order.number,
    status: order.status,
    placedAt: order.placedAt.toISOString(),
    deliveredAt: view.deliveredAt.toISOString(),
    paymentMethod: order.paymentMethod,
    languages: [...view.languages],
    seller: {
      id: order.sellerId,
      storeName: order.sellerName,
      legalName: order.sellerLegalName,
      taxNumber: order.sellerTaxNumber,
      commercialRegisterNumber: order.sellerCommercialRegisterNumber,
      address:
        order.sellerAddress === null
          ? null
          : {
              regionCode: order.sellerAddress.regionCode,
              regionNames: regionNames(order.sellerAddress.regionCode),
              city: order.sellerAddress.city,
              addressLine: order.sellerAddress.addressLine,
            },
      isPlatform: order.sellerIsPlatform,
    },
    buyer: {
      organizationId: order.organizationId,
      name: order.organizationName,
      taxNumber: order.buyerTaxNumber,
    },
    shipTo: {
      regionCode: order.shipTo.regionCode,
      regionNames: regionNames(order.shipTo.regionCode),
      city: order.shipTo.city,
      addressLine: order.shipTo.addressLine,
      contactName: order.shipTo.contactName,
      phone: order.shipTo.phone,
    },
    lines: view.lines.map((line) => ({
      position: line.position,
      productId: line.productId,
      itemCode: line.itemCode,
      productNames: namesIn(line.names, view.languages),
      packQuantity: line.packQuantity,
      packUnit:
        line.packUnit === null
          ? null
          : { code: line.packUnit, names: { ...view.packUnitNames.get(line.packUnit) } },
      quantity: line.quantity,
      unitPrice: line.unitPrice.toJSON(),
      lineTotal: line.lineTotal.toJSON(),
      vatPercent: line.vatPercent?.toJSON() ?? null,
      vatAmount: line.vatAmount?.toJSON() ?? null,
    })),
    totals: {
      linesTotal: totals.linesTotal.toJSON(),
      vatTotal: totals.vatTotal.toJSON(),
      deliveryFee: totals.deliveryFee.toJSON(),
      roundingAmount: totals.roundingAmount.toJSON(),
      totalDue: totals.totalDue.toJSON(),
    },
    claimWindowDays: view.claimWindowDays,
  };
}

export function orderBody(
  view: OrderView,
  audience: Audience,
  languageOrder: readonly string[],
): z.infer<typeof OrderResponse> {
  const { order } = view;
  return {
    ...summaryBody(view, audience),
    checkoutId: order.checkoutId,
    shipTo: {
      regionCode: order.shipTo.regionCode,
      city: order.shipTo.city,
      addressLine: order.shipTo.addressLine,
      contactName: order.shipTo.contactName,
      phone: order.shipTo.phone,
    },
    sellerTaxNumber: order.sellerTaxNumber,
    buyerTaxNumber: order.buyerTaxNumber,
    lines: view.lines.map((line) => lineBody(line, audience, languageOrder)),
    statusChanges: view.statusChanges.map((change) => statusChangeBody(change, audience)),
    shipment: view.shipment === null ? null : shipmentBody(view.shipment),
    awaitingPayment: view.awaitingPayment,
    nextStatuses: nextStatuses(order.status, audience, view.awaitingPayment),
  };
}
