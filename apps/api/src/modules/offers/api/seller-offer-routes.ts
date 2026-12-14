import { Body, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import type { SellerOffers } from '../application/seller-offers.js';
import type { OfferCommand } from '../domain/offer.js';
import { sellerOfferBody } from './bodies.js';
import {
  CreateOfferRequest,
  OfferCommandRequest,
  OfferIdParam,
  SellerIdParam,
  SellerOfferListQuery,
  SellerOfferPageResponse,
  SellerOfferResponse,
  SetStockRequest,
  UpdateOfferRequest,
} from './schemas.js';

/**
 * The routes that manage one seller's offers, shared by the seller side
 * (`/v1/sellers/{sellerId}/offers`, the team) and the staff side
 * (`/v1/admin/sellers/{sellerId}/offers`, admins, for the platform's own store and for a seller
 * staff help). Each subclass says how the caller enters the seller.
 */
export abstract class SellerOfferRoutes {
  protected constructor(protected readonly offers: SellerOffers) {}

  /** 404 unless the caller may act for the seller; puts the seller on the request's record. */
  protected abstract enter(principal: Principal, sellerId: string): Promise<void>;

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
