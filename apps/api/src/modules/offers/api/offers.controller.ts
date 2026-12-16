import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { Public } from '../../../shared/auth/decorators.js';
import { OfferCatalog } from '../application/offer-catalog.js';
import { bestOfferBody, offerBody } from './bodies.js';
import {
  BestOfferListResponse,
  BestOffersQuery,
  OfferListQuery,
  OfferListResponse,
} from './schemas.js';

/**
 * Offers as buyers see them. These answers depend on the governorate and on stock, so the edge
 * never caches them (architecture doc, "Best offer").
 */
@Controller('offers')
export class OffersController {
  constructor(private readonly catalog: OfferCatalog) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: 'The offers on a product',
    description:
      "Ranked for the buyer: in stock first, then the lowest unit price, then the seller's rating. With regionCode, only sellers that deliver to that governorate, each with its delivery mode and fee; an unknown governorate answers 422 offers.unknown_region. Offers of paused, suspended or closed sellers never appear.",
  })
  @ApiOkResponse({
    description: 'The offers that pass, ranked.',
    standardSchema: OfferListResponse,
  })
  async list(
    @Query({ schema: OfferListQuery }) query: z.infer<typeof OfferListQuery>,
  ): Promise<z.infer<typeof OfferListResponse>> {
    const offers = await this.catalog.forProduct(query.productId, query.regionCode ?? null);
    return { offers: offers.map(offerBody) };
  }

  @Public()
  @Get('best')
  @ApiOperation({
    summary: 'The best offer per product',
    description:
      'For product lists and cards: the top-ranked offer and how many offers pass for each product, in the order asked. Same rules as the offers of one product.',
  })
  @ApiOkResponse({
    description: 'One entry per product asked.',
    standardSchema: BestOfferListResponse,
  })
  async best(
    @Query({ schema: BestOffersQuery }) query: z.infer<typeof BestOffersQuery>,
  ): Promise<z.infer<typeof BestOfferListResponse>> {
    const products = await this.catalog.bestFor(
      query.productIds.split(',').map((id) => id.toLowerCase()),
      query.regionCode ?? null,
    );
    return { products: products.map(bestOfferBody) };
  }
}
