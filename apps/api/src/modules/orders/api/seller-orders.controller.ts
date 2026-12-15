import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { OrderReads } from '../application/order-reads.js';
import { orderBody, pageBody } from './bodies.js';
import { OrderScope } from './order-scope.js';
import {
  OrderIdParam,
  OrderListQuery,
  OrderResponse,
  OrderSummaryPageResponse,
  SellerIdParam,
} from './schemas.js';

/** The seller side: the whole team reads the store's orders, with the commission on each line. */
@Controller('sellers/:sellerId/orders')
@ApiBearerAuth()
export class SellerOrdersController {
  constructor(
    private readonly reads: OrderReads,
    private readonly scope: OrderScope,
  ) {}

  @Get()
  @ApiOperation({
    summary: "The store's orders",
    description:
      'Newest first, with the totals and the commission the platform keeps. Filter by status; page with nextCursor.',
  })
  @ApiOkResponse({ description: 'A page of orders.', standardSchema: OrderSummaryPageResponse })
  async list(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Query({ schema: OrderListQuery }) query: z.infer<typeof OrderListQuery>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof OrderSummaryPageResponse>> {
    await this.scope.enterSeller(principal, sellerId);
    return pageBody(await this.reads.listForSeller(sellerId, query), 'seller');
  }

  @Get(':orderId')
  @ApiOperation({
    summary: 'One order',
    description:
      "The order with its lines (product names in the response language, the commission percent, amount and source on each), the delivery address, the buyer's tax number and the status history. 404 for another store's order.",
  })
  @ApiOkResponse({ description: 'The order.', standardSchema: OrderResponse })
  async get(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof OrderResponse>> {
    await this.scope.enterSeller(principal, sellerId);
    const view = await this.reads.forSeller(sellerId, orderId);
    return orderBody(view, 'seller', await this.scope.languageOrder());
  }
}
