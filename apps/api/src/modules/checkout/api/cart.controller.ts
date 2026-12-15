import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { Money } from '@vet/money';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { type CartActor, Carts } from '../application/carts.js';
import { cartBody, reorderBody } from './bodies.js';
import { CartScope } from './cart-scope.js';
import {
  AddCartItemRequest,
  CartLineIdParam,
  CartReorderResponse,
  CartResponse,
  ConfirmCartPricesRequest,
  OrganizationIdParam,
  ReorderRequest,
  SetCartAddressRequest,
  SetCartQuantityRequest,
} from './schemas.js';

/**
 * The caller's cart in an organization they belong to. Every change answers the whole cart, with
 * today's prices and its issues.
 */
@Controller('organizations/:organizationId/cart')
@ApiBearerAuth()
export class CartController {
  constructor(
    private readonly carts: Carts,
    private readonly scope: CartScope,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'The cart',
    description:
      "The caller's open cart in the organization: lines grouped by seller (each group becomes one order), today's prices after tiers, delivery fees for the address, totals and issues: everything that would stop a checkout, with lineId or sellerId. Reading holds no stock. An empty cart when there is none yet.",
  })
  @ApiOkResponse({ description: 'The cart.', standardSchema: CartResponse })
  async get(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof CartResponse>> {
    const actor = await this.scope.enter(principal, organizationId);
    return this.answer(actor);
  }

  @Put('address')
  @ApiOperation({
    summary: 'Pick the delivery address',
    description:
      "One of the organization's addresses; delivery fees and what each seller delivers depend on its governorate. Without one, the cart uses the organization's default address. 422 checkout.unknown_address.",
  })
  @ApiOkResponse({ description: 'The cart.', standardSchema: CartResponse })
  async setAddress(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Body({ schema: SetCartAddressRequest }) body: z.infer<typeof SetCartAddressRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof CartResponse>> {
    const actor = await this.scope.enter(principal, organizationId);
    await this.carts.setAddress(actor, body.addressId);
    return this.answer(actor);
  }

  @Post('items')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Add an offer to the cart',
    description:
      "Adds the packs to the offer's line, or makes one. The line takes the offer's current price for its new quantity, after tiers, as the price the buyer agreed to. 409 offers.offer_unavailable when the offer or its seller cannot sell, 409 checkout.product_unavailable when the product is off the catalog, 422 offers.below_min_quantity under the offer's minimum, 422 checkout.cart_full past 100 lines. Stock and delivery are not refused here: they show as issues.",
  })
  @ApiOkResponse({ description: 'The cart.', standardSchema: CartResponse })
  async addItem(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Body({ schema: AddCartItemRequest }) body: z.infer<typeof AddCartItemRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof CartResponse>> {
    const actor = await this.scope.enter(principal, organizationId);
    await this.carts.addItem(actor, body);
    return this.answer(actor);
  }

  @Put('items/:lineId')
  @ApiOperation({
    summary: 'Change the quantity of a line',
    description:
      "The line takes the offer's current price for the new quantity. 404 for a line that is not in the caller's open cart; the same refusals as adding.",
  })
  @ApiOkResponse({ description: 'The cart.', standardSchema: CartResponse })
  async setQuantity(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('lineId', { schema: CartLineIdParam }) lineId: string,
    @Body({ schema: SetCartQuantityRequest }) body: z.infer<typeof SetCartQuantityRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof CartResponse>> {
    const actor = await this.scope.enter(principal, organizationId);
    await this.carts.setQuantity(actor, lineId, body.quantity);
    return this.answer(actor);
  }

  @Delete('items/:lineId')
  @ApiOperation({
    summary: 'Remove a line',
    description: "404 for a line that is not in the caller's open cart.",
  })
  @ApiOkResponse({ description: 'The cart.', standardSchema: CartResponse })
  async removeItem(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('lineId', { schema: CartLineIdParam }) lineId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof CartResponse>> {
    const actor = await this.scope.enter(principal, organizationId);
    await this.carts.removeItem(actor, lineId);
    return this.answer(actor);
  }

  @Post('confirm-prices')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Agree to changed prices',
    description:
      'For lines whose price changed (issue checkout.price_changed), send the price the buyer saw. A line takes it only while it still is the price, so a price that changed again stays an issue. Unknown lines are ignored.',
  })
  @ApiOkResponse({ description: 'The cart.', standardSchema: CartResponse })
  async confirmPrices(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Body({ schema: ConfirmCartPricesRequest }) body: z.infer<typeof ConfirmCartPricesRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof CartResponse>> {
    const actor = await this.scope.enter(principal, organizationId);
    await this.carts.confirmPrices(
      actor,
      body.lines.map((line) => ({ lineId: line.lineId, unitPrice: Money.of(line.unitPrice) })),
    );
    return this.answer(actor);
  }

  @Post('reorder')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Put a past order back in the cart',
    description:
      "Quick reorder: each line of a past order of the organization comes back at today's price, from the same offer while it still sells to the cart's address, else from the product's best offer now. A quantity below the offer's minimum is raised to it; a line already in the cart grows. Lines that cannot come back are listed in skipped. 404 for another organization's order.",
  })
  @ApiOkResponse({
    description: 'The cart and what came back.',
    standardSchema: CartReorderResponse,
  })
  async reorder(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Body({ schema: ReorderRequest }) body: z.infer<typeof ReorderRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof CartReorderResponse>> {
    const actor = await this.scope.enter(principal, organizationId);
    const result = await this.carts.reorder(actor, body.orderId);
    const view = await this.carts.view(actor);
    return reorderBody(view, result, await this.scope.languageOrder(), this.scope.language());
  }

  private async answer(actor: CartActor): Promise<z.infer<typeof CartResponse>> {
    const view = await this.carts.view(actor);
    return cartBody(view, await this.scope.languageOrder(), this.scope.language());
  }
}
