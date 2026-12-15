import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { InstapayAccounts } from '../application/instapay-accounts.js';
import { PaymentCommands, type ReviewerSide } from '../application/payment-commands.js';
import { PaymentReads } from '../application/payment-reads.js';
import type { PaymentSide } from '../domain/payment.js';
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
  StaffPaymentListQuery,
} from './schemas.js';

const OWN_STOCK =
  "The platform store's payments only: a marketplace seller confirms its own (409 payments.not_own_stock).";
const STALE =
  '409 payments.invalid_status_transition when the payment is not in a status this step starts from, 409 common.version_conflict for a stale version.';

const STAFF: PaymentSide = { kind: 'staff', userId: '' };

/**
 * The payments desk (spec, "Admin and operations"): operations staff read every payment, confirm
 * InstaPay transfers and the cash collected for the platform's own store, review its proofs and
 * record its refunds; admins set where a seller's InstaPay money goes, the platform store's included.
 */
@Controller('admin')
@ApiBearerAuth()
export class AdminPaymentsController {
  constructor(
    private readonly reads: PaymentReads,
    private readonly commands: PaymentCommands,
    private readonly accounts: InstapayAccounts,
    private readonly scope: PaymentScope,
  ) {}

  @Get('payments')
  @Roles('ops')
  @ApiOperation({
    summary: 'Every payment',
    description:
      "Newest first. Filter by status, method, seller, organization, the platform store's own (ownStock=true) or a proof waiting for review; page with nextCursor.",
  })
  @ApiOkResponse({ description: 'A page of payments.', standardSchema: PaymentPageResponse })
  async list(
    @Query({ schema: StaffPaymentListQuery }) query: z.infer<typeof StaffPaymentListQuery>,
  ): Promise<z.infer<typeof PaymentPageResponse>> {
    return pageBody(await this.reads.list(query, STAFF), 'staff');
  }

  @Get('orders/:orderId/payment')
  @Roles('ops')
  @ApiOperation({
    summary: "An order's payment",
    description: 'The payment with its proofs and the steps staff may take now.',
  })
  @ApiOkResponse({ description: 'The payment.', standardSchema: PaymentResponse })
  async get(
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
  ): Promise<z.infer<typeof PaymentResponse>> {
    this.scope.asStaff(orderId);
    return this.view(orderId);
  }

  @Post('orders/:orderId/payment/confirm')
  @HttpCode(200)
  @Roles('ops')
  @ApiOperation({
    summary: 'Confirm that the money is in',
    description: `An InstaPay transfer the platform received, or the cash the courier collected for an own-stock order. ${OWN_STOCK} ${STALE}`,
  })
  @ApiOkResponse({ description: 'The payment after the step.', standardSchema: PaymentResponse })
  async confirm(
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @Body({ schema: PaymentVersionRequest }) body: z.infer<typeof PaymentVersionRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof PaymentResponse>> {
    this.scope.asStaff(orderId);
    await this.commands.confirm({ orderId, version: body.version }, staff(principal));
    return this.view(orderId);
  }

  @Post('orders/:orderId/payment/proofs/:proofId/reject')
  @HttpCode(200)
  @Roles('ops')
  @ApiOperation({
    summary: 'Reject a proof',
    description: `The proof does not show the money: the buyer reads the reason and can send another. ${OWN_STOCK} 409 payments.proof_not_open once the proof was reviewed.`,
  })
  @ApiOkResponse({ description: 'The payment after the step.', standardSchema: PaymentResponse })
  async rejectProof(
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @Param('proofId', { schema: ProofIdParam }) proofId: string,
    @Body({ schema: ProofRejectionRequest }) body: z.infer<typeof ProofRejectionRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof PaymentResponse>> {
    this.scope.asStaff(orderId);
    await this.commands.rejectProof({ orderId, proofId, reason: body.reason }, staff(principal));
    return this.view(orderId);
  }

  @Post('orders/:orderId/payment/refund')
  @HttpCode(200)
  @Roles('ops')
  @ApiOperation({
    summary: 'Record a refund',
    description: `The money owed back went back to the buyer, with the transfer's reference if there is one. ${OWN_STOCK} ${STALE}`,
  })
  @ApiOkResponse({ description: 'The payment after the step.', standardSchema: PaymentResponse })
  async refund(
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @Body({ schema: RefundRequest }) body: z.infer<typeof RefundRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof PaymentResponse>> {
    this.scope.asStaff(orderId);
    await this.commands.refund(
      { orderId, version: body.version, reference: body.reference },
      staff(principal),
    );
    return this.view(orderId);
  }

  @Get('orders/:orderId/payment/proofs/:proofId/file-url')
  @Roles('ops')
  @ApiOperation({
    summary: "A short-lived link to a proof's file",
    description: 'Proof files are private: the link works for five minutes.',
  })
  @ApiOkResponse({ description: 'The link.', standardSchema: ProofFileUrlResponse })
  async proofFile(
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @Param('proofId', { schema: ProofIdParam }) proofId: string,
  ): Promise<z.infer<typeof ProofFileUrlResponse>> {
    this.scope.asStaff(orderId);
    const link = await this.reads.proofFile(orderId, proofId, STAFF);
    return { url: link.url, expiresAt: link.expiresAt.toISOString() };
  }

  @Get('sellers/:sellerId/payment-methods')
  @Roles('ops')
  @ApiOperation({
    summary: 'How buyers pay a seller',
    description:
      'Cash on delivery always; InstaPay while the seller has an address. 404 for an unknown seller.',
  })
  @ApiOkResponse({ description: "The seller's methods.", standardSchema: PaymentMethodsResponse })
  async methods(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
  ): Promise<z.infer<typeof PaymentMethodsResponse>> {
    return methodsBody(await this.accounts.read(sellerId));
  }

  @Put('sellers/:sellerId/payment-methods/instapay')
  @Roles('admin')
  @ApiOperation({
    summary: "Set a seller's InstaPay address",
    description:
      "Admins only; for the platform's own store, this is where buyers of own stock transfer. The InstaPay payment address (name@instapay) or the mobile number registered with InstaPay; null turns InstaPay off. Orders placed before keep the address they were placed with. 422 payments.invalid_instapay_address, 409 common.version_conflict for a stale version.",
  })
  @ApiOkResponse({ description: "The seller's methods.", standardSchema: PaymentMethodsResponse })
  async setInstapay(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Body({ schema: InstapayAccountRequest }) body: z.infer<typeof InstapayAccountRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof PaymentMethodsResponse>> {
    return methodsBody(await this.accounts.set(sellerId, body, principal.userId));
  }

  private async view(orderId: string): Promise<z.infer<typeof PaymentResponse>> {
    return paymentBody(await this.reads.forOrder(orderId, STAFF), 'staff');
  }
}

function staff(principal: Principal): ReviewerSide {
  return { kind: 'staff', userId: principal.userId };
}
