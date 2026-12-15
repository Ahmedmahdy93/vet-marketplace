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
  OrganizationIdParam,
} from './schemas.js';

/** The buyer side: every member of the organization reads its orders. */
@Controller('organizations/:organizationId/orders')
@ApiBearerAuth()
export class BuyerOrdersController {
  constructor(
    private readonly reads: OrderReads,
    private readonly scope: OrderScope,
  ) {}

  @Get()
  @ApiOperation({
    summary: "The organization's orders",
    description:
      'Newest first, one order per seller of each checkout, with the totals. Filter by status; page with nextCursor.',
  })
  @ApiOkResponse({ description: 'A page of orders.', standardSchema: OrderSummaryPageResponse })
  async list(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Query({ schema: OrderListQuery }) query: z.infer<typeof OrderListQuery>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof OrderSummaryPageResponse>> {
    await this.scope.enterOrganization(principal, organizationId);
    return pageBody(await this.reads.listForOrganization(organizationId, query), 'buyer');
  }

  @Get(':orderId')
  @ApiOperation({
    summary: 'One order',
    description:
      "The order with its lines (product names in the response language, as they were when it was placed), the delivery address, the store's tax number and the status history. 404 for another organization's order.",
  })
  @ApiOkResponse({ description: 'The order.', standardSchema: OrderResponse })
  async get(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof OrderResponse>> {
    await this.scope.enterOrganization(principal, organizationId);
    const view = await this.reads.forOrganization(organizationId, orderId);
    return orderBody(view, 'buyer', await this.scope.languageOrder());
  }
}
