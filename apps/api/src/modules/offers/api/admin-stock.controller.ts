import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { StockReceipts } from '../application/stock-receipts.js';
import { sellerOfferBody, stockReceiptBody } from './bodies.js';
import {
  ReceiveStockRequest,
  StockReceiptListQuery,
  StockReceiptPageResponse,
  StockReceivedResponse,
} from './schemas.js';

/** The platform's own stock: deliveries from suppliers, recorded by staff (architecture doc, "Stock"). */
@Controller('admin/stock-receipts')
@ApiBearerAuth()
export class AdminStockController {
  constructor(private readonly receipts: StockReceipts) {}

  @Post()
  @HttpCode(201)
  @Roles('admin')
  @ApiOperation({
    summary: 'Record a delivery of own stock',
    description:
      "Adds the packs to the offer's count on hand and folds their cost into the weighted average cost, which own-stock order lines carry. Only for an offer of the platform's store (409 offers.not_own_stock); a withdrawn offer answers 409 offers.offer_withdrawn. Receipts are never changed or deleted; a mistake is corrected by counting the shelf.",
  })
  @ApiCreatedResponse({
    description: 'The receipt and the offer with its stock now.',
    standardSchema: StockReceivedResponse,
  })
  async receive(
    @Body({ schema: ReceiveStockRequest }) body: z.infer<typeof ReceiveStockRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof StockReceivedResponse>> {
    const { receipt, offer } = await this.receipts.receive(body, principal.userId);
    return { receipt: stockReceiptBody(receipt), offer: sellerOfferBody(offer) };
  }

  @Get()
  @Roles('ops')
  @ApiOperation({
    summary: 'The receipts of own stock',
    description:
      'Newest first; filter by offer, seller, product or the days received. Page with cursor.',
  })
  @ApiOkResponse({ description: 'One page of receipts.', standardSchema: StockReceiptPageResponse })
  async list(
    @Query({ schema: StockReceiptListQuery }) query: z.infer<typeof StockReceiptListQuery>,
  ): Promise<z.infer<typeof StockReceiptPageResponse>> {
    const page = await this.receipts.list(query);
    return { receipts: page.receipts.map(stockReceiptBody), nextCursor: page.nextCursor };
  }
}
