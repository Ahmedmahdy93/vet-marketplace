import { Body, Controller, HttpCode, Inject, Param, Post, Res } from '@nestjs/common';
import { ApiCreatedResponse, ApiOperation } from '@nestjs/swagger';
import type { Response } from 'express';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import {
  ApiIdempotencyKey,
  IdempotencyKey,
  idempotentReply,
  ModuleIdempotency,
} from '../../../shared/idempotency/index.js';
import { Checkouts } from '../application/checkouts.js';
import { checkoutBody } from './bodies.js';
import { CartScope } from './cart-scope.js';
import { CheckoutRequest, CheckoutResponse, OrganizationIdParam } from './schemas.js';

/** Turning the caller's cart into orders, once per Idempotency-Key. */
@Controller('organizations/:organizationId/checkout')
export class CheckoutController {
  constructor(
    private readonly checkouts: Checkouts,
    @Inject(ModuleIdempotency) private readonly idempotency: ModuleIdempotency,
    private readonly scope: CartScope,
  ) {}

  @Post()
  @HttpCode(201)
  @ApiIdempotencyKey()
  @ApiOperation({
    summary: 'Check out the cart',
    description:
      "Places one order per seller in the cart, in one transaction: every line is checked again for the address (price, tier, seller, delivery, minimum quantity, stock), each seller's part must reach its minimum order value, the stock is held and the cart closes. Any line that fails rolls it all back with 409 checkout.cart_out_of_date, listing every affected line by lineId (or seller by sellerId) as the cart's issues do: read the cart, fix them and send the same key again. 409 checkout.cart_empty for an empty cart (also after a checkout with another key), 403 checkout.buyer_not_verified while buyer verification is on and the organization is a business not verified yet (consumers never wait), 422 checkout.unknown_address, 422 common.validation_failed with checkout.payment_method_missing or checkout.seller_not_in_cart for the payments.",
  })
  @ApiCreatedResponse({
    description:
      'The checkout and its orders; replayed with Idempotent-Replayed: true for a repeated key.',
    standardSchema: CheckoutResponse,
  })
  async checkout(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Body({ schema: CheckoutRequest }) body: z.infer<typeof CheckoutRequest>,
    @IdempotencyKey() key: string,
    @CurrentUser() principal: Principal,
    @Res({ passthrough: true }) res: Response,
  ): Promise<z.infer<typeof CheckoutResponse>> {
    const actor = await this.scope.enter(principal, organizationId);
    const result = await this.idempotency.run(
      { caller: actor.userId, operation: 'checkout', key, request: { organizationId, body } },
      async () => ({ status: 201, body: checkoutBody(await this.checkouts.complete(actor, body)) }),
    );
    return idempotentReply(res, result);
  }
}
