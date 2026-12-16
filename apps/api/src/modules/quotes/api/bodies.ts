import type { z } from 'zod';
import type { AcceptedQuote } from '../application/quote-acceptance.js';
import type {
  ItemView,
  Page,
  QuoteView,
  RequestView,
  SellerQuoteDetail,
  SellerQuoteView,
} from '../application/quote-reads.js';
import { lineTotal, type QuoteLine, type QuoteRequest } from '../domain/quote.js';
import type {
  AcceptedQuoteResponse,
  QuoteLineResponse,
  QuoteRequestItemResponse,
  QuoteRequestPageResponse,
  QuoteRequestResponse,
  QuoteResponse,
  SellerQuoteDetailResponse,
  SellerQuotePageResponse,
  SellerQuoteResponse,
} from './schemas.js';

export function requestBody(view: RequestView): z.infer<typeof QuoteRequestResponse> {
  const { request } = view;
  return {
    ...requestFields(request),
    addressId: request.addressId,
    items: view.items.map(itemBody),
    quotes: view.quotes.map(quoteBody),
    canCancel: view.canCancel,
    version: request.version,
    updatedAt: request.updatedAt.toISOString(),
  };
}

export function requestPageBody(page: Page<RequestView>): z.infer<typeof QuoteRequestPageResponse> {
  return { items: page.items.map(requestBody), nextCursor: page.nextCursor };
}

export function sellerQuoteBody(view: SellerQuoteView): z.infer<typeof SellerQuoteResponse> {
  return {
    ...quoteBody(view.quote),
    request: requestFields(view.request),
    items: view.items.map(itemBody),
  };
}

export function sellerQuotePageBody(
  page: Page<SellerQuoteView>,
): z.infer<typeof SellerQuotePageResponse> {
  return { items: page.items.map(sellerQuoteBody), nextCursor: page.nextCursor };
}

export function sellerQuoteDetailBody(
  view: SellerQuoteDetail,
): z.infer<typeof SellerQuoteDetailResponse> {
  return {
    ...quoteBody(view.quote),
    request: requestFields(view.request),
    items: view.items.map((item) => ({
      ...itemBody(item),
      offer:
        item.offer === null
          ? null
          : {
              offerId: item.offer.offerId,
              unitPrice: item.offer.unitPrice.toJSON(),
              listUnitPrice: item.offer.listUnitPrice.toJSON(),
              tierMinQuantity: item.offer.tierMinQuantity,
              available: item.offer.available,
              minOrderQuantity: item.offer.minOrderQuantity,
            },
    })),
    defaultDeliveryFee: view.defaultDeliveryFee?.toJSON() ?? null,
  };
}

export function acceptedBody(accepted: AcceptedQuote): z.infer<typeof AcceptedQuoteResponse> {
  return {
    quoteId: accepted.quoteId,
    requestId: accepted.requestId,
    orderId: accepted.orderId,
    orderNumber: accepted.orderNumber,
    sellerId: accepted.sellerId,
    sellerName: accepted.sellerName,
    paymentMethod: accepted.paymentMethod,
    paymentId: accepted.paymentId,
    instapayAddress: accepted.instapayAddress,
    linesTotal: accepted.linesTotal.toJSON(),
    deliveryFee: accepted.deliveryFee.toJSON(),
    totalDue: accepted.totalDue.toJSON(),
    lineCount: accepted.lineCount,
  };
}

function requestFields(request: QuoteRequest) {
  return {
    id: request.id,
    number: request.number,
    organizationId: request.organizationId,
    organizationName: request.organizationName,
    regionCode: request.regionCode,
    note: request.note,
    noteLanguage: request.noteLanguage,
    status: request.status,
    answerBy: request.answerBy.toISOString(),
    closedAt: request.closedAt?.toISOString() ?? null,
    createdAt: request.createdAt.toISOString(),
  };
}

function itemBody(view: ItemView): z.infer<typeof QuoteRequestItemResponse> {
  return {
    id: view.item.id,
    position: view.item.position,
    productId: view.item.productId,
    quantity: view.item.quantity,
    product: view.product,
  };
}

function quoteBody(view: QuoteView): z.infer<typeof QuoteResponse> {
  const { quote, totals } = view;
  return {
    id: quote.id,
    requestId: quote.requestId,
    sellerId: quote.sellerId,
    sellerName: quote.sellerName,
    status: view.status,
    revision: quote.revision,
    validUntil: quote.validUntil?.toISOString() ?? null,
    deliveryFee: quote.deliveryFee?.toJSON() ?? null,
    note: quote.sellerNote,
    noteLanguage: quote.sellerNoteLanguage,
    submittedAt: quote.submittedAt?.toISOString() ?? null,
    closedAt: quote.closedAt?.toISOString() ?? null,
    reason: quote.reason,
    cancelledBecause: quote.cancelledBecause,
    orderId: quote.orderId,
    lines: view.lines.map(lineBody),
    totals:
      totals === null
        ? null
        : {
            linesTotal: totals.linesTotal.toJSON(),
            deliveryFee: totals.deliveryFee.toJSON(),
            total: totals.total.toJSON(),
          },
    nextActions: [...view.actions],
    paymentMethods: [...view.paymentMethods],
    version: quote.version,
    createdAt: quote.createdAt.toISOString(),
    updatedAt: quote.updatedAt.toISOString(),
  };
}

function lineBody(line: QuoteLine): z.infer<typeof QuoteLineResponse> {
  return {
    itemId: line.requestItemId,
    position: line.position,
    offerId: line.offerId,
    productId: line.productId,
    quantity: line.quantity,
    unitPrice: line.unitPrice.toJSON(),
    listUnitPrice: line.listUnitPrice.toJSON(),
    lineTotal: lineTotal(line).toJSON(),
  };
}
