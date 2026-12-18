import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Res } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { Response } from 'express';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import {
  ApiIdempotencyKey,
  IdempotencyKey,
  idempotentReply,
  ModuleIdempotency,
} from '../../../shared/idempotency/index.js';
import { QuoteAcceptance } from '../application/quote-acceptance.js';
import { QuoteReads } from '../application/quote-reads.js';
import { QuoteRequests } from '../application/quote-requests.js';
import { acceptedBody, requestBody, requestPageBody } from './bodies.js';
import { QuoteScope } from './quote-scope.js';
import {
  AcceptedQuoteResponse,
  BuyerRequestListQuery,
  NewQuoteRequestRequest,
  OrganizationIdParam,
  QuoteAcceptRequest,
  QuoteIdParam,
  QuoteReasonRequest,
  QuoteRequestPageResponse,
  QuoteRequestResponse,
  RequestCancelRequest,
  RequestIdParam,
} from './schemas.js';

/**
 * The buyer side of requests for quote: every member of the organization asks stores for prices,
 * reads their answers, and accepts one (it becomes an order) or turns it down.
 */
@Controller('organizations/:organizationId')
export class BuyerQuotesController {
  constructor(
    private readonly requests: QuoteRequests,
    private readonly acceptance: QuoteAcceptance,
    private readonly reads: QuoteReads,
    @Inject(ModuleIdempotency) private readonly idempotency: ModuleIdempotency,
    private readonly scope: QuoteScope,
  ) {}

  @Post('quote-requests')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Ask stores for a price',
    description:
      "Asks up to 5 stores for a price on up to 20 products for one of the organization's addresses; each store gets a quote to answer within 7 days and is told. 403 platform.feature_disabled while quotes are switched off, 403 quotes.buyer_not_verified while buyer verification is on and the organization is a business not verified yet (consumers never wait), 422 common.validation_failed listing every problem by pointer: quotes.duplicate_item, quotes.duplicate_seller, quotes.unknown_address, quotes.unknown_product (not a published product), quotes.seller_not_available (no offer on the products delivering to the address).",
  })
  @ApiCreatedResponse({ description: 'The request.', standardSchema: QuoteRequestResponse })
  async create(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Body({ schema: NewQuoteRequestRequest }) body: z.infer<typeof NewQuoteRequestRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof QuoteRequestResponse>> {
    const actor = await this.scope.enterOrganization(principal, organizationId);
    const request = await this.requests.create(actor, body);
    return this.read(organizationId, request.id);
  }

  @Get('quote-requests')
  @ApiOperation({
    summary: "The organization's requests for quote",
    description:
      "Newest first, each with its items and every store's quote. Filter by status; page with nextCursor.",
  })
  @ApiOkResponse({ description: 'A page of requests.', standardSchema: QuoteRequestPageResponse })
  async list(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Query({ schema: BuyerRequestListQuery }) query: z.infer<typeof BuyerRequestListQuery>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof QuoteRequestPageResponse>> {
    await this.scope.enterOrganization(principal, organizationId);
    const page = await this.reads.requests(
      { kind: 'buyer', organizationId },
      query,
      this.scope.language(),
    );
    return requestPageBody(page);
  }

  @Get('quote-requests/:requestId')
  @ApiOperation({
    summary: 'One request for quote',
    description:
      "The request with its items (product names in the response language) and every store's quote with its lines and totals; each quote lists the reader's nextActions. 404 for another organization's request.",
  })
  @ApiOkResponse({ description: 'The request.', standardSchema: QuoteRequestResponse })
  async get(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('requestId', { schema: RequestIdParam }) requestId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof QuoteRequestResponse>> {
    await this.scope.enterOrganization(principal, organizationId);
    return this.read(organizationId, requestId);
  }

  @Post('quote-requests/:requestId/cancel')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Close a request',
    description:
      'Cancels every quote still waiting (each store is told) and closes the request. 409 quotes.request_not_open once it is closed, 409 common.version_conflict for a stale version.',
  })
  @ApiOkResponse({ description: 'The closed request.', standardSchema: QuoteRequestResponse })
  async cancel(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('requestId', { schema: RequestIdParam }) requestId: string,
    @Body({ schema: RequestCancelRequest }) body: z.infer<typeof RequestCancelRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof QuoteRequestResponse>> {
    const actor = await this.scope.enterOrganization(principal, organizationId);
    await this.requests.cancel(actor, requestId, body.version);
    return this.read(organizationId, requestId);
  }

  @Post('quotes/:quoteId/accept')
  @HttpCode(201)
  @ApiIdempotencyKey()
  @ApiOperation({
    summary: 'Accept a quote',
    description:
      "Turns a submitted quote into an order in one transaction, as checkout does: each line's offer is checked again for the request's governorate, the order is placed at the quoted prices (or the offer's own price for that many packs when it has dropped below the quote) with the quoted delivery fee, the stock is held and the payment opened. The request's other quotes still waiting are cancelled unless closeOtherQuotes is false. 409 quotes.quote_out_of_date lists every line that changed by itemId (offers.offer_unavailable, offers.not_delivered_here, offers.only_available, quotes.product_unavailable); 409 quotes.quote_expired, quotes.quote_not_open, quotes.address_changed (the address was removed or moved to another governorate), common.version_conflict; 422 quotes.payment_method_unavailable; 403 as for asking.",
  })
  @ApiCreatedResponse({
    description:
      'The order the quote became; replayed with Idempotent-Replayed: true for a repeated key.',
    standardSchema: AcceptedQuoteResponse,
  })
  async accept(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('quoteId', { schema: QuoteIdParam }) quoteId: string,
    @Body({ schema: QuoteAcceptRequest }) body: z.infer<typeof QuoteAcceptRequest>,
    @IdempotencyKey() key: string,
    @CurrentUser() principal: Principal,
    @Res({ passthrough: true }) res: Response,
  ): Promise<z.infer<typeof AcceptedQuoteResponse>> {
    const actor = await this.scope.enterOrganization(principal, organizationId);
    const result = await this.idempotency.run(
      {
        caller: actor.userId,
        operation: 'quote_accept',
        key,
        request: { organizationId, quoteId, body },
      },
      async () => ({
        status: 201,
        body: acceptedBody(await this.acceptance.accept(actor, quoteId, body)),
      }),
    );
    return idempotentReply(res, result);
  }

  @Post('quotes/:quoteId/reject')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Turn a quote down',
    description:
      'The store is told, with the reason if one is given; the request closes once no quote waits. 409 quotes.quote_not_open unless the quote is submitted, 409 common.version_conflict for a stale version.',
  })
  @ApiOkResponse({ description: 'The request.', standardSchema: QuoteRequestResponse })
  async reject(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('quoteId', { schema: QuoteIdParam }) quoteId: string,
    @Body({ schema: QuoteReasonRequest }) body: z.infer<typeof QuoteReasonRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof QuoteRequestResponse>> {
    const actor = await this.scope.enterOrganization(principal, organizationId);
    const quote = await this.acceptance.reject(actor, quoteId, body);
    return this.read(organizationId, quote.requestId);
  }

  private async read(
    organizationId: string,
    requestId: string,
  ): Promise<z.infer<typeof QuoteRequestResponse>> {
    const view = await this.reads.request(
      { kind: 'buyer', organizationId },
      requestId,
      this.scope.language(),
    );
    return requestBody(view);
  }
}
