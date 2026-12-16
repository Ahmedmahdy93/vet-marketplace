import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { Money } from '@vet/money';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { QuoteReads } from '../application/quote-reads.js';
import { SellerQuotes } from '../application/seller-quotes.js';
import { sellerQuoteDetailBody, sellerQuotePageBody } from './bodies.js';
import { QuoteScope } from './quote-scope.js';
import {
  QuoteIdParam,
  QuoteReasonRequest,
  QuoteSubmitRequest,
  QuoteVersionRequest,
  SellerIdParam,
  SellerQuoteDetailResponse,
  SellerQuoteListQuery,
  SellerQuotePageResponse,
} from './schemas.js';

/** The store's side: its team reads the requests that reach it and answers them. */
@Controller('sellers/:sellerId/quotes')
@ApiBearerAuth()
export class SellerQuotesController {
  constructor(
    private readonly quotes: SellerQuotes,
    private readonly reads: QuoteReads,
    private readonly scope: QuoteScope,
  ) {}

  @Get()
  @ApiOperation({
    summary: "The store's quotes",
    description:
      "Newest first, one per request that asked the store, with the request's items and the buyer's note. Filter by status; page with nextCursor.",
  })
  @ApiOkResponse({ description: 'A page of quotes.', standardSchema: SellerQuotePageResponse })
  async list(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Query({ schema: SellerQuoteListQuery }) query: z.infer<typeof SellerQuoteListQuery>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerQuotePageResponse>> {
    await this.scope.enterSeller(principal, sellerId);
    return sellerQuotePageBody(
      await this.reads.sellerQuotes(sellerId, query, this.scope.language()),
    );
  }

  @Get(':quoteId')
  @ApiOperation({
    summary: 'One quote',
    description:
      "The quote with the request's items and, for each, the store's offer that can price it (the most it may quote for those packs, what is available) and the store's delivery fee to the governorate. 404 for another store's quote.",
  })
  @ApiOkResponse({ description: 'The quote.', standardSchema: SellerQuoteDetailResponse })
  async get(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('quoteId', { schema: QuoteIdParam }) quoteId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerQuoteDetailResponse>> {
    await this.scope.enterSeller(principal, sellerId);
    return this.read(sellerId, quoteId);
  }

  @Post(':quoteId/submit')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Answer with prices',
    description:
      "Prices the items the store sells on its own offers, with a delivery fee and a time the prices hold; the buyer is told. While the buyer has not decided, submitting again replaces the prices (a new revision). 422 common.validation_failed listing every problem by pointer: quotes.unknown_item, quotes.duplicate_item, quotes.invalid_offer (not the store's live offer on the item's product delivering to the request's governorate), quotes.price_above_list (above the offer's own price for those packs), quotes.invalid_amount, quotes.invalid_validity; 409 quotes.answer_window_closed after the request's answerBy, quotes.quote_expired, quotes.quote_not_open, common.version_conflict; 403 platform.feature_disabled while quotes are switched off.",
  })
  @ApiOkResponse({ description: 'The quote.', standardSchema: SellerQuoteDetailResponse })
  async submit(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('quoteId', { schema: QuoteIdParam }) quoteId: string,
    @Body({ schema: QuoteSubmitRequest }) body: z.infer<typeof QuoteSubmitRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerQuoteDetailResponse>> {
    const actor = await this.scope.enterSeller(principal, sellerId);
    await this.quotes.submit(actor, quoteId, {
      version: body.version,
      validUntil: new Date(body.validUntil),
      deliveryFee:
        body.deliveryFee === undefined || body.deliveryFee === null
          ? body.deliveryFee
          : Money.of(body.deliveryFee),
      note: body.note,
      lines: body.lines.map((line) => ({
        itemId: line.itemId,
        offerId: line.offerId,
        quantity: line.quantity,
        unitPrice: Money.of(line.unitPrice),
      })),
    });
    return this.read(sellerId, quoteId);
  }

  @Post(':quoteId/decline')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Decline to quote',
    description:
      'Before the store answered: the buyer is told, with the reason if one is given. 409 quotes.quote_not_open once answered or closed, 409 common.version_conflict for a stale version.',
  })
  @ApiOkResponse({ description: 'The quote.', standardSchema: SellerQuoteDetailResponse })
  async decline(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('quoteId', { schema: QuoteIdParam }) quoteId: string,
    @Body({ schema: QuoteReasonRequest }) body: z.infer<typeof QuoteReasonRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerQuoteDetailResponse>> {
    const actor = await this.scope.enterSeller(principal, sellerId);
    await this.quotes.decline(actor, quoteId, body);
    return this.read(sellerId, quoteId);
  }

  @Post(':quoteId/withdraw')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Withdraw a quote',
    description:
      'Takes back prices the buyer has not accepted yet; the buyer is told. 409 quotes.quote_not_open unless the quote is submitted, 409 common.version_conflict for a stale version.',
  })
  @ApiOkResponse({ description: 'The quote.', standardSchema: SellerQuoteDetailResponse })
  async withdraw(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('quoteId', { schema: QuoteIdParam }) quoteId: string,
    @Body({ schema: QuoteVersionRequest }) body: z.infer<typeof QuoteVersionRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerQuoteDetailResponse>> {
    const actor = await this.scope.enterSeller(principal, sellerId);
    await this.quotes.withdraw(actor, quoteId, body);
    return this.read(sellerId, quoteId);
  }

  private async read(
    sellerId: string,
    quoteId: string,
  ): Promise<z.infer<typeof SellerQuoteDetailResponse>> {
    return sellerQuoteDetailBody(
      await this.reads.sellerQuote(sellerId, quoteId, this.scope.language()),
    );
  }
}
