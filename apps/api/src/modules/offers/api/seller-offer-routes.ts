import { Body, Get, HttpCode, Param, Patch, Post, Put, Query, Res } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiProduces } from '@nestjs/swagger';
import type { Response } from 'express';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import type { CurrentContext } from '../../../shared/context/work-context.js';
import type { OfferExport } from '../application/offer-export.js';
import type { OfferImport } from '../application/offer-import.js';
import type { SellerOffers } from '../application/seller-offers.js';
import type { OfferCommand } from '../domain/offer.js';
import { sellerOfferBody } from './bodies.js';
import {
  CreateOfferRequest,
  OfferCommandRequest,
  OfferExportQuery,
  OfferIdParam,
  OfferImportRequest,
  OfferImportResultResponse,
  SellerIdParam,
  SellerOfferListQuery,
  SellerOfferPageResponse,
  SellerOfferResponse,
  SetStockRequest,
  UpdateOfferRequest,
} from './schemas.js';

const CSV = 'text/csv';

/** What the seller-side and staff-side offer routes share beside the use case. */
export interface OfferRouteServices {
  readonly offers: SellerOffers;
  readonly exports: OfferExport;
  readonly imports: OfferImport;
  readonly context: CurrentContext;
}

/**
 * The routes that manage one seller's offers, shared by the seller side
 * (`/v1/sellers/{sellerId}/offers`, the team) and the staff side
 * (`/v1/admin/sellers/{sellerId}/offers`, admins, for the platform's own store and for a seller
 * staff help). Each subclass says how the caller enters the seller. The file routes come before
 * `:offerId` so `export` and `import` are never read as an id.
 */
export abstract class SellerOfferRoutes {
  protected readonly offers: SellerOffers;
  private readonly exports: OfferExport;
  private readonly imports: OfferImport;
  private readonly context: CurrentContext;

  protected constructor(services: OfferRouteServices) {
    this.offers = services.offers;
    this.exports = services.exports;
    this.imports = services.imports;
    this.context = services.context;
  }

  /** 404 unless the caller may act for the seller; puts the seller on the request's record. */
  protected abstract enter(principal: Principal, sellerId: string): Promise<void>;

  @Get('export')
  @ApiProduces(CSV)
  @ApiOperation({
    summary: "Export the seller's offers as a CSV file",
    description:
      'Every offer that is not withdrawn (or those in one status), in the columns the import takes, with a UTF-8 byte order mark so Excel reads Arabic: the offer and product ids, the barcode and the product name in the response language, status, prices and tiers ("10: 110.50; 50: 100.00"), minimum quantity, lead time, expiry window, note, the count on hand written as both on_hand and stock_seen, and the low-stock threshold. Count the shelf into on_hand, leave stock_seen as exported, and import the file back. template gives the header line alone.',
  })
  @ApiOkResponse({ description: 'The file.', content: { [CSV]: { schema: { type: 'string' } } } })
  async exportCsv(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Query({ schema: OfferExportQuery }) query: z.infer<typeof OfferExportQuery>,
    @CurrentUser() principal: Principal,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    await this.enter(principal, sellerId);
    const csv = await this.exports.exportSeller(sellerId, {
      language: this.context.get()?.language ?? 'ar',
      status: query.status,
      template: query.template,
    });
    const day = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', `${CSV}; charset=utf-8`);
    res.setHeader('Content-Disposition', `attachment; filename="offers-${day}.csv"`);
    return csv;
  }

  @Post('import')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Import offers from a CSV file',
    description:
      'The file is a CSV the browser uploaded with POST /v1/uploads (kind offer_import): UTF-8, a header line, one row per offer, the columns an export writes. A row with offer_id changes that offer; a row without names its product by product_id, barcode or product_name (the exact name in any language) and creates the offer, or changes the live offer the seller already has on that product. A cell left empty keeps what the offer has; a count in on_hand is written only while stock_seen still is the count on the shelf (the export fills both); status moves the offer with pause, resume or withdraw. Every row runs through the same rules as the editor, in one transaction. Any row with an error rolls the whole run back and 422 offers.import_invalid lists each error in errors, with a pointer such as /rows/7/unit_price (rows as a spreadsheet numbers them, the header being row 1). Mode validate runs the same check and never writes.',
  })
  @ApiOkResponse({
    description: 'What the import did, or would do.',
    standardSchema: OfferImportResultResponse,
  })
  async importCsv(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Body({ schema: OfferImportRequest }) body: z.infer<typeof OfferImportRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof OfferImportResultResponse>> {
    await this.enter(principal, sellerId);
    return this.imports.importOffers(sellerId, body.uploadKey, body.mode);
  }

  @Get()
  @ApiOperation({
    summary: "The seller's offers",
    description: 'Newest first; filter by status or product. Page with cursor.',
  })
  @ApiOkResponse({ description: 'One page of offers.', standardSchema: SellerOfferPageResponse })
  async list(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Query({ schema: SellerOfferListQuery }) query: z.infer<typeof SellerOfferListQuery>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerOfferPageResponse>> {
    await this.enter(principal, sellerId);
    const page = await this.offers.list({ ...query, sellerId });
    return { offers: page.offers.map(sellerOfferBody), nextCursor: page.nextCursor };
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({
    summary: 'List a product',
    description:
      'A new offer on a published product, active at once; one live offer per product and seller (409 offers.offer_already_exists). Only an active seller may list (409 offers.seller_not_active). Tiers must each cost less per unit than the offer price and than every smaller tier.',
  })
  @ApiCreatedResponse({ description: 'The offer.', standardSchema: SellerOfferResponse })
  async create(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Body({ schema: CreateOfferRequest }) body: z.infer<typeof CreateOfferRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerOfferResponse>> {
    await this.enter(principal, sellerId);
    return sellerOfferBody(await this.offers.create(sellerId, body));
  }

  @Get(':offerId')
  @ApiOperation({ summary: 'One offer', description: "Another seller's offer answers 404." })
  @ApiOkResponse({ description: 'The offer.', standardSchema: SellerOfferResponse })
  async get(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('offerId', { schema: OfferIdParam }) offerId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerOfferResponse>> {
    await this.enter(principal, sellerId);
    return sellerOfferBody(await this.offers.get(sellerId, offerId));
  }

  @Patch(':offerId')
  @ApiOperation({
    summary: 'Change an offer',
    description:
      'Price, tiers, minimum quantity, lead time, expiry window, note or the low-stock threshold. Send the version you read; 409 common.version_conflict when it changed since. A withdrawn offer cannot be changed (409 offers.offer_withdrawn). The stock count has its own call.',
  })
  @ApiOkResponse({ description: 'The offer as it is now.', standardSchema: SellerOfferResponse })
  async update(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('offerId', { schema: OfferIdParam }) offerId: string,
    @Body({ schema: UpdateOfferRequest }) body: z.infer<typeof UpdateOfferRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerOfferResponse>> {
    await this.enter(principal, sellerId);
    return sellerOfferBody(await this.offers.update(sellerId, offerId, body));
  }

  @Post(':offerId/pause')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Pause an offer',
    description:
      'Buyers stop seeing it until it is resumed. Only an active offer (409 offers.invalid_status_change).',
  })
  @ApiOkResponse({ description: 'The paused offer.', standardSchema: SellerOfferResponse })
  pause(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('offerId', { schema: OfferIdParam }) offerId: string,
    @Body({ schema: OfferCommandRequest }) body: z.infer<typeof OfferCommandRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerOfferResponse>> {
    return this.command(principal, sellerId, offerId, 'pause', body.version);
  }

  @Post(':offerId/resume')
  @HttpCode(200)
  @ApiOperation({ summary: 'Resume a paused offer' })
  @ApiOkResponse({ description: 'The active offer.', standardSchema: SellerOfferResponse })
  resume(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('offerId', { schema: OfferIdParam }) offerId: string,
    @Body({ schema: OfferCommandRequest }) body: z.infer<typeof OfferCommandRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerOfferResponse>> {
    return this.command(principal, sellerId, offerId, 'resume', body.version);
  }

  @Post(':offerId/withdraw')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Withdraw an offer',
    description: 'Ends the offer for good; list the product again with a new offer when needed.',
  })
  @ApiOkResponse({ description: 'The withdrawn offer.', standardSchema: SellerOfferResponse })
  withdraw(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('offerId', { schema: OfferIdParam }) offerId: string,
    @Body({ schema: OfferCommandRequest }) body: z.infer<typeof OfferCommandRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerOfferResponse>> {
    return this.command(principal, sellerId, offerId, 'withdraw', body.version);
  }

  @Put(':offerId/stock')
  @ApiOperation({
    summary: 'Count the stock',
    description:
      'Sets the packs on hand to what you counted, as long as the count still is what you saw (seen); otherwise 409 offers.stock_changed tells the current count. The count cannot go below what buyers hold (422 offers.stock_below_reserved). Counts never conflict with price edits: no version is checked.',
  })
  @ApiOkResponse({ description: 'The offer with its stock.', standardSchema: SellerOfferResponse })
  async setStock(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('offerId', { schema: OfferIdParam }) offerId: string,
    @Body({ schema: SetStockRequest }) body: z.infer<typeof SetStockRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerOfferResponse>> {
    await this.enter(principal, sellerId);
    return sellerOfferBody(await this.offers.setStock(sellerId, offerId, body));
  }

  private async command(
    principal: Principal,
    sellerId: string,
    offerId: string,
    command: OfferCommand,
    version: number,
  ): Promise<z.infer<typeof SellerOfferResponse>> {
    await this.enter(principal, sellerId);
    return sellerOfferBody(await this.offers.command(sellerId, offerId, command, version));
  }
}
