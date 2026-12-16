import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { Roles } from '../../../shared/auth/decorators.js';
import { SellerOffers } from '../application/seller-offers.js';
import { sellerOfferBody } from './bodies.js';
import {
  AdminOfferListQuery,
  OfferIdParam,
  SellerOfferPageResponse,
  SellerOfferResponse,
} from './schemas.js';

/** Staff reading offers across sellers. Changes go through /v1/admin/sellers/{sellerId}/offers. */
@Controller('admin/offers')
@Roles('ops')
@ApiBearerAuth()
export class AdminOffersController {
  constructor(private readonly offers: SellerOffers) {}

  @Get()
  @ApiOperation({
    summary: 'The offers',
    description:
      'Every seller, newest first; filter by seller, product or status. Page with cursor.',
  })
  @ApiOkResponse({ description: 'One page of offers.', standardSchema: SellerOfferPageResponse })
  async list(
    @Query({ schema: AdminOfferListQuery }) query: z.infer<typeof AdminOfferListQuery>,
  ): Promise<z.infer<typeof SellerOfferPageResponse>> {
    const page = await this.offers.list(query);
    return { offers: page.offers.map(sellerOfferBody), nextCursor: page.nextCursor };
  }

  @Get(':offerId')
  @ApiOperation({ summary: 'One offer, whoever sells it' })
  @ApiOkResponse({ description: 'The offer.', standardSchema: SellerOfferResponse })
  async get(
    @Param('offerId', { schema: OfferIdParam }) offerId: string,
  ): Promise<z.infer<typeof SellerOfferResponse>> {
    return sellerOfferBody(await this.offers.get(null, offerId));
  }
}
