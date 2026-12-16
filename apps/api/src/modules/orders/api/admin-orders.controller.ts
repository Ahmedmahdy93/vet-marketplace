import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { OrderCommands } from '../application/order-commands.js';
import { OrderInvoices } from '../application/order-invoices.js';
import { OrderReads } from '../application/order-reads.js';
import { invoiceBody, orderBody, pageBody } from './bodies.js';
import { OrderScope } from './order-scope.js';
import {
  INVOICE_DESCRIPTION,
  OrderIdParam,
  OrderInvoiceResponse,
  OrderResponse,
  OrderSummaryPageResponse,
  StaffOrderListQuery,
  StaffOrderStatusRequest,
} from './schemas.js';

/**
 * The orders desk (spec, "Admin and operations"): operations staff read every order across sellers
 * with filters and late flags, and move an order on someone's behalf with a reason that the
 * history and the audit log keep.
 */
@Controller('admin/orders')
@ApiBearerAuth()
export class AdminOrdersController {
  constructor(
    private readonly reads: OrderReads,
    private readonly commands: OrderCommands,
    private readonly invoices: OrderInvoices,
    private readonly scope: OrderScope,
  ) {}

  @Get()
  @Roles('ops')
  @ApiOperation({
    summary: 'Every order',
    description:
      'Newest first, with the totals, the commission and the late flag of each. Filter by status, seller, organization, the Cairo days it was placed, an order or checkout number, or late orders; page with nextCursor.',
  })
  @ApiOkResponse({ description: 'A page of orders.', standardSchema: OrderSummaryPageResponse })
  async list(
    @Query({ schema: StaffOrderListQuery }) query: z.infer<typeof StaffOrderListQuery>,
  ): Promise<z.infer<typeof OrderSummaryPageResponse>> {
    return pageBody(await this.reads.listForStaff(query), 'staff');
  }

  @Get(':orderId')
  @Roles('ops')
  @ApiOperation({
    summary: 'One order',
    description:
      'The order as the seller sees it, with who took each step and the steps staff may take now.',
  })
  @ApiOkResponse({ description: 'The order.', standardSchema: OrderResponse })
  async get(
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
  ): Promise<z.infer<typeof OrderResponse>> {
    this.scope.asStaff(orderId);
    return orderBody(await this.reads.forStaff(orderId), 'staff', await this.scope.languageOrder());
  }

  @Get(':orderId/invoice')
  @Roles('ops')
  @ApiOperation({ summary: "An order's invoice", description: INVOICE_DESCRIPTION })
  @ApiOkResponse({ description: 'The invoice.', standardSchema: OrderInvoiceResponse })
  async invoice(
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
  ): Promise<z.infer<typeof OrderInvoiceResponse>> {
    this.scope.asStaff(orderId);
    return invoiceBody(await this.invoices.forStaff(orderId));
  }

  @Post(':orderId/status')
  @HttpCode(200)
  @Roles('ops')
  @ApiOperation({
    summary: "Change an order's status",
    description:
      "Any step the buyer or the seller could take (accept, reject, ship, deliver, not delivered, cancel), on their behalf, with a reason; closing stays the claim window's. The step moves the stock as it would for them, and the history and the audit log keep it with the staff member as its actor. 409 orders.invalid_status_transition when the order is not in the status the step starts from, 409 common.version_conflict for a stale version.",
  })
  @ApiOkResponse({ description: 'The order after the step.', standardSchema: OrderResponse })
  async changeStatus(
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @Body({ schema: StaffOrderStatusRequest }) body: z.infer<typeof StaffOrderStatusRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof OrderResponse>> {
    this.scope.asStaff(orderId);
    await this.commands.change(
      {
        orderId,
        version: body.version,
        to: body.status,
        reason: body.reason,
        ...(body.status === 'shipped'
          ? {
              shipment: {
                courierName: body.courierName ?? null,
                trackingNumber: body.trackingNumber ?? null,
              },
            }
          : {}),
      },
      { kind: 'staff', userId: principal.userId },
    );
    return orderBody(await this.reads.forStaff(orderId), 'staff', await this.scope.languageOrder());
  }
}
