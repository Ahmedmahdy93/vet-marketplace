import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { OrderCommands } from '../application/order-commands.js';
import { OrderInvoices } from '../application/order-invoices.js';
import { OrderReads } from '../application/order-reads.js';
import { invoiceBody, orderBody, pageBody } from './bodies.js';
import { OrderScope } from './order-scope.js';
import {
  BuyerCancelOrderRequest,
  INVOICE_DESCRIPTION,
  OrderIdParam,
  OrderInvoiceResponse,
  OrderListQuery,
  OrderResponse,
  OrderSummaryPageResponse,
  OrganizationIdParam,
} from './schemas.js';

/** The buyer side: every member of the organization reads its orders and may cancel one until it ships. */
@Controller('organizations/:organizationId/orders')
@ApiBearerAuth()
export class BuyerOrdersController {
  constructor(
    private readonly reads: OrderReads,
    private readonly commands: OrderCommands,
    private readonly invoices: OrderInvoices,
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

  @Get(':orderId/invoice')
  @ApiOperation({
    summary: "An order's invoice",
    description: `${INVOICE_DESCRIPTION} 404 for another organization's order.`,
  })
  @ApiOkResponse({ description: 'The invoice.', standardSchema: OrderInvoiceResponse })
  async invoice(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof OrderInvoiceResponse>> {
    await this.scope.enterOrganization(principal, organizationId);
    return invoiceBody(await this.invoices.forOrganization(organizationId, orderId));
  }

  @Post(':orderId/cancel')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Cancel an order',
    description:
      'While the seller has not shipped it: the held stock is freed and the seller is told, with the reason if one is given. 409 orders.invalid_status_transition once it shipped or ended, 409 common.version_conflict for a stale version.',
  })
  @ApiOkResponse({ description: 'The cancelled order.', standardSchema: OrderResponse })
  async cancel(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @Body({ schema: BuyerCancelOrderRequest }) body: z.infer<typeof BuyerCancelOrderRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof OrderResponse>> {
    await this.scope.enterOrganization(principal, organizationId);
    await this.commands.change(
      { orderId, version: body.version, to: 'cancelled', reason: body.reason },
      { kind: 'buyer', organizationId, userId: principal.userId },
    );
    const view = await this.reads.forOrganization(organizationId, orderId);
    return orderBody(view, 'buyer', await this.scope.languageOrder());
  }
}
