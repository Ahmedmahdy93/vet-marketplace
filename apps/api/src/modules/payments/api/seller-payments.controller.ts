import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { InstapayAccounts } from '../application/instapay-accounts.js';
import { PaymentCommands, type ReviewerSide } from '../application/payment-commands.js';
import { PaymentReads } from '../application/payment-reads.js';
import { methodsBody, pageBody, paymentBody } from './bodies.js';
import { PaymentScope } from './payment-scope.js';
import {
  InstapayAccountRequest,
  OrderIdParam,
  PaymentMethodsResponse,
  PaymentPageResponse,
  PaymentResponse,
  PaymentVersionRequest,
  ProofFileUrlResponse,
  ProofIdParam,
  ProofRejectionRequest,
  RefundRequest,
  SellerIdParam,
  SellerPaymentListQuery,
} from './schemas.js';

const STALE =
  '409 payments.invalid_status_transition when the payment is not in a status this step starts from, 409 common.version_conflict for a stale version.';

/**
 * The seller side: the whole team reads the store's payments, confirms InstaPay transfers once the
 * money is in (an InstaPay order ships only then), rejects a proof that does not show it and
 * records refunds; the owners set the InstaPay address buyers transfer to.
 */
@Controller('sellers/:sellerId')
@ApiBearerAuth()
export class SellerPaymentsController {
  constructor(
    private readonly reads: PaymentReads,
    private readonly commands: PaymentCommands,
    private readonly accounts: InstapayAccounts,
    private readonly scope: PaymentScope,
  ) {}

  @Get('payments')
  @ApiOperation({
    summary: "The store's payments",
    description:
      'One per order, newest first; filter by status, method or a proof waiting for review, page with nextCursor.',
  })
  @ApiOkResponse({ description: 'A page of payments.', standardSchema: PaymentPageResponse })
  async list(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Query({ schema: SellerPaymentListQuery }) query: z.infer<typeof SellerPaymentListQuery>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof PaymentPageResponse>> {
    await this.scope.enterSeller(principal, sellerId);
    return pageBody(await this.reads.list(query, side(sellerId, principal)), 'seller');
  }

  @Get('orders/:orderId/payment')
  @ApiOperation({
    summary: "An order's payment",
    description:
      "The amount, the method, its status, the buyer's proofs and the steps the team may take now. 404 for another store's order.",
  })
  @ApiOkResponse({ description: 'The payment.', standardSchema: PaymentResponse })
  async get(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof PaymentResponse>> {
    await this.scope.enterSeller(principal, sellerId);
    return this.view(sellerId, orderId, principal);
  }

  @Post('orders/:orderId/payment/confirm')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Confirm that the money is in',
    description: `For an InstaPay transfer the store received: the proofs waiting are accepted and the order can ship. After the order ended, a transfer that came anyway becomes owed back. Cash on delivery is confirmed by marking the order delivered (409 payments.cod_confirmed_by_delivery). ${STALE}`,
  })
  @ApiOkResponse({ description: 'The payment after the step.', standardSchema: PaymentResponse })
  async confirm(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @Body({ schema: PaymentVersionRequest }) body: z.infer<typeof PaymentVersionRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof PaymentResponse>> {
    await this.scope.enterSeller(principal, sellerId);
    await this.commands.confirm({ orderId, version: body.version }, side(sellerId, principal));
    return this.view(sellerId, orderId, principal);
  }

  @Post('orders/:orderId/payment/proofs/:proofId/reject')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Reject a proof',
    description:
      'The proof does not show the money: the buyer reads the reason and can send another. 409 payments.proof_not_open once the proof was reviewed.',
  })
  @ApiOkResponse({ description: 'The payment after the step.', standardSchema: PaymentResponse })
  async rejectProof(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @Param('proofId', { schema: ProofIdParam }) proofId: string,
    @Body({ schema: ProofRejectionRequest }) body: z.infer<typeof ProofRejectionRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof PaymentResponse>> {
    await this.scope.enterSeller(principal, sellerId);
    await this.commands.rejectProof(
      { orderId, proofId, reason: body.reason },
      side(sellerId, principal),
    );
    return this.view(sellerId, orderId, principal);
  }

  @Post('orders/:orderId/payment/refund')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Record a refund',
    description: `The money owed back for an order that ended after it was paid went back to the buyer, with the transfer's reference if there is one. ${STALE}`,
  })
  @ApiOkResponse({ description: 'The payment after the step.', standardSchema: PaymentResponse })
  async refund(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @Body({ schema: RefundRequest }) body: z.infer<typeof RefundRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof PaymentResponse>> {
    await this.scope.enterSeller(principal, sellerId);
    await this.commands.refund(
      { orderId, version: body.version, reference: body.reference },
      side(sellerId, principal),
    );
    return this.view(sellerId, orderId, principal);
  }

  @Get('orders/:orderId/payment/proofs/:proofId/file-url')
  @ApiOperation({
    summary: "A short-lived link to a proof's file",
    description: 'Proof files are private: the link works for five minutes.',
  })
  @ApiOkResponse({ description: 'The link.', standardSchema: ProofFileUrlResponse })
  async proofFile(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @Param('proofId', { schema: ProofIdParam }) proofId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof ProofFileUrlResponse>> {
    await this.scope.enterSeller(principal, sellerId);
    const link = await this.reads.proofFile(orderId, proofId, side(sellerId, principal));
    return { url: link.url, expiresAt: link.expiresAt.toISOString() };
  }

  @Get('payment-methods')
  @ApiOperation({
    summary: 'How buyers pay the store',
    description:
      'Cash on delivery always; InstaPay while the store has an address buyers transfer to.',
  })
  @ApiOkResponse({ description: "The store's methods.", standardSchema: PaymentMethodsResponse })
  async methods(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof PaymentMethodsResponse>> {
    await this.scope.enterSeller(principal, sellerId);
    return methodsBody(await this.accounts.read(sellerId));
  }

  @Put('payment-methods/instapay')
  @ApiOperation({
    summary: "Set the store's InstaPay address",
    description:
      'Owners only. The InstaPay payment address (name@instapay) or the mobile number registered with InstaPay; null turns InstaPay off, so checkout offers cash on delivery only. Orders placed before keep the address they were placed with. 422 payments.invalid_instapay_address, 409 common.version_conflict for a stale version.',
  })
  @ApiOkResponse({ description: "The store's methods.", standardSchema: PaymentMethodsResponse })
  async setInstapay(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Body({ schema: InstapayAccountRequest }) body: z.infer<typeof InstapayAccountRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof PaymentMethodsResponse>> {
    await this.scope.enterSeller(principal, sellerId, 'owner');
    return methodsBody(await this.accounts.set(sellerId, body, principal.userId));
  }

  private async view(
    sellerId: string,
    orderId: string,
    principal: Principal,
  ): Promise<z.infer<typeof PaymentResponse>> {
    return paymentBody(await this.reads.forOrder(orderId, side(sellerId, principal)), 'seller');
  }
}

function side(sellerId: string, principal: Principal): ReviewerSide {
  return { kind: 'seller', sellerId, userId: principal.userId };
}
