import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { OrderCommands, type StatusCommand } from '../application/order-commands.js';
import { OrderInvoices } from '../application/order-invoices.js';
import { OrderReads } from '../application/order-reads.js';
import { invoiceBody, orderBody, pageBody } from './bodies.js';
import { OrderScope } from './order-scope.js';
import {
  INVOICE_DESCRIPTION,
  OrderIdParam,
  OrderInvoiceResponse,
  OrderReasonRequest,
  OrderResponse,
  OrderSummaryPageResponse,
  OrderVersionRequest,
  SellerIdParam,
  SellerOrderListQuery,
  ShipOrderRequest,
} from './schemas.js';

const STALE =
  '409 orders.invalid_status_transition when the order is not in the status this step starts from, 409 common.version_conflict for a stale version.';

/**
 * The seller side: the whole team reads the store's orders, with the commission on each line,
 * and moves them along: accept or reject a new order, ship it, then mark it delivered or not
 * delivered, or cancel one it accepted. Every step answers the order as it is now.
 */
@Controller('sellers/:sellerId/orders')
@ApiBearerAuth()
export class SellerOrdersController {
  constructor(
    private readonly reads: OrderReads,
    private readonly commands: OrderCommands,
    private readonly invoices: OrderInvoices,
    private readonly scope: OrderScope,
  ) {}

  @Get()
  @ApiOperation({
    summary: "The store's orders",
    description:
      'Newest first, with the totals, the commission the platform keeps and the late flag of each. Filter by status or by late orders; page with nextCursor.',
  })
  @ApiOkResponse({ description: 'A page of orders.', standardSchema: OrderSummaryPageResponse })
  async list(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Query({ schema: SellerOrderListQuery }) query: z.infer<typeof SellerOrderListQuery>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof OrderSummaryPageResponse>> {
    await this.scope.enterSeller(principal, sellerId);
    return pageBody(await this.reads.listForSeller(sellerId, query), 'seller');
  }

  @Get(':orderId')
  @ApiOperation({
    summary: 'One order',
    description:
      "The order with its lines (product names in the response language, the commission percent, amount and source on each), the delivery address, the buyer's tax number, the status history, the shipment and the steps the team may take now. 404 for another store's order.",
  })
  @ApiOkResponse({ description: 'The order.', standardSchema: OrderResponse })
  async get(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof OrderResponse>> {
    await this.scope.enterSeller(principal, sellerId);
    return this.view(sellerId, orderId);
  }

  @Get(':orderId/invoice')
  @ApiOperation({
    summary: "An order's invoice",
    description: `${INVOICE_DESCRIPTION} 404 for another store's order.`,
  })
  @ApiOkResponse({ description: 'The invoice.', standardSchema: OrderInvoiceResponse })
  async invoice(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof OrderInvoiceResponse>> {
    await this.scope.enterSeller(principal, sellerId);
    return invoiceBody(await this.invoices.forSeller(sellerId, orderId));
  }

  @Post(':orderId/accept')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Accept a new order',
    description: `The buyer is told; the stock stays held for it. ${STALE}`,
  })
  @ApiOkResponse({ description: 'The accepted order.', standardSchema: OrderResponse })
  accept(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @Body({ schema: OrderVersionRequest }) body: z.infer<typeof OrderVersionRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof OrderResponse>> {
    return this.step(principal, sellerId, { orderId, version: body.version, to: 'accepted' });
  }

  @Post(':orderId/reject')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Reject a new order',
    description: `With a reason the buyer reads; the held stock is freed. ${STALE}`,
  })
  @ApiOkResponse({ description: 'The rejected order.', standardSchema: OrderResponse })
  reject(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @Body({ schema: OrderReasonRequest }) body: z.infer<typeof OrderReasonRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof OrderResponse>> {
    return this.step(principal, sellerId, {
      orderId,
      version: body.version,
      to: 'rejected',
      reason: body.reason,
    });
  }

  @Post(':orderId/ship')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Mark an accepted order shipped',
    description: `With the courier and its tracking number when a courier carries it; the held packs leave the stock count. ${STALE}`,
  })
  @ApiOkResponse({ description: 'The shipped order.', standardSchema: OrderResponse })
  ship(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @Body({ schema: ShipOrderRequest }) body: z.infer<typeof ShipOrderRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof OrderResponse>> {
    return this.step(principal, sellerId, {
      orderId,
      version: body.version,
      to: 'shipped',
      shipment: {
        courierName: body.courierName ?? null,
        trackingNumber: body.trackingNumber ?? null,
      },
    });
  }

  @Post(':orderId/deliver')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Mark a shipped order delivered',
    description: `The claim window starts; the order closes when it ends. ${STALE}`,
  })
  @ApiOkResponse({ description: 'The delivered order.', standardSchema: OrderResponse })
  deliver(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @Body({ schema: OrderVersionRequest }) body: z.infer<typeof OrderVersionRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof OrderResponse>> {
    return this.step(principal, sellerId, { orderId, version: body.version, to: 'delivered' });
  }

  @Post(':orderId/fail-delivery')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Mark a shipped order not delivered',
    description: `With a reason; the packs come back into the stock count. ${STALE}`,
  })
  @ApiOkResponse({ description: 'The order back with the seller.', standardSchema: OrderResponse })
  failDelivery(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @Body({ schema: OrderReasonRequest }) body: z.infer<typeof OrderReasonRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof OrderResponse>> {
    return this.step(principal, sellerId, {
      orderId,
      version: body.version,
      to: 'delivery_failed',
      reason: body.reason,
    });
  }

  @Post(':orderId/cancel')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Cancel an accepted order',
    description: `Before it ships, with a reason the buyer reads (a new order is rejected instead); the held stock is freed. ${STALE}`,
  })
  @ApiOkResponse({ description: 'The cancelled order.', standardSchema: OrderResponse })
  cancel(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @Body({ schema: OrderReasonRequest }) body: z.infer<typeof OrderReasonRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof OrderResponse>> {
    return this.step(principal, sellerId, {
      orderId,
      version: body.version,
      to: 'cancelled',
      reason: body.reason,
    });
  }

  private async step(
    principal: Principal,
    sellerId: string,
    command: StatusCommand,
  ): Promise<z.infer<typeof OrderResponse>> {
    await this.scope.enterSeller(principal, sellerId);
    await this.commands.change(command, { kind: 'seller', sellerId, userId: principal.userId });
    return this.view(sellerId, command.orderId);
  }

  private async view(sellerId: string, orderId: string): Promise<z.infer<typeof OrderResponse>> {
    const view = await this.reads.forSeller(sellerId, orderId);
    return orderBody(view, 'seller', await this.scope.languageOrder());
  }
}
