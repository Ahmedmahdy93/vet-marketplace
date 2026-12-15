import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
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
import { type BuyerSide, PaymentCommands } from '../application/payment-commands.js';
import { PaymentReads } from '../application/payment-reads.js';
import { pageBody, paymentBody } from './bodies.js';
import { PaymentScope } from './payment-scope.js';
import {
  BuyerPaymentListQuery,
  OrderIdParam,
  OrganizationIdParam,
  PaymentPageResponse,
  PaymentResponse,
  ProofFileUrlResponse,
  ProofIdParam,
  ProofRequest,
} from './schemas.js';

/**
 * The buyer side: every member of the organization reads its orders' payments, sees where to
 * transfer an InstaPay order and sends the transfer's proof.
 */
@Controller('organizations/:organizationId')
@ApiBearerAuth()
export class BuyerPaymentsController {
  constructor(
    private readonly reads: PaymentReads,
    private readonly commands: PaymentCommands,
    @Inject(ModuleIdempotency) private readonly idempotency: ModuleIdempotency,
    private readonly scope: PaymentScope,
  ) {}

  @Get('payments')
  @ApiOperation({
    summary: "The organization's payments",
    description: 'One per order, newest first; filter by status or method, page with nextCursor.',
  })
  @ApiOkResponse({ description: 'A page of payments.', standardSchema: PaymentPageResponse })
  async list(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Query({ schema: BuyerPaymentListQuery }) query: z.infer<typeof BuyerPaymentListQuery>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof PaymentPageResponse>> {
    await this.scope.enterOrganization(principal, organizationId);
    return pageBody(await this.reads.list(query, side(organizationId, principal)), 'buyer');
  }

  @Get('orders/:orderId/payment')
  @ApiOperation({
    summary: "An order's payment",
    description:
      "The amount, the method and its status; for InstaPay, the seller's address to transfer to and the proofs sent. 404 for another organization's order.",
  })
  @ApiOkResponse({ description: 'The payment.', standardSchema: PaymentResponse })
  async get(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof PaymentResponse>> {
    await this.scope.enterOrganization(principal, organizationId);
    const view = await this.reads.forOrder(orderId, side(organizationId, principal));
    return paymentBody(view, 'buyer');
  }

  @Post('orders/:orderId/payment/proofs')
  @HttpCode(201)
  @ApiIdempotencyKey()
  @ApiOperation({
    summary: 'Send the proof of an InstaPay transfer',
    description:
      "The transfer's reference, a screenshot or PDF of it (a payment_proof upload), or both; the seller (or staff, for the platform's own store) checks it and confirms the payment. Up to 5 proofs per payment, also after the order ended, so a transfer made anyway is owed back. 409 payments.proof_not_expected for cash on delivery or a payment confirmed already, 422 payments.proof_empty, payments.proof_upload_missing or payments.too_many_proofs, 409 payments.proof_already_attached.",
  })
  @ApiCreatedResponse({
    description:
      'The payment with the new proof; replayed with Idempotent-Replayed: true for a repeated key.',
    standardSchema: PaymentResponse,
  })
  async submitProof(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @Body({ schema: ProofRequest }) body: z.infer<typeof ProofRequest>,
    @IdempotencyKey() key: string,
    @CurrentUser() principal: Principal,
    @Res({ passthrough: true }) res: Response,
  ): Promise<z.infer<typeof PaymentResponse>> {
    await this.scope.enterOrganization(principal, organizationId);
    const buyer = side(organizationId, principal);
    const prepared = await this.commands.prepareProof(body);
    const result = await this.idempotency.run(
      {
        caller: principal.userId,
        operation: 'payment_proof',
        key,
        request: { organizationId, orderId, body },
      },
      async () => {
        await this.commands.submitProof(orderId, prepared, buyer);
        return {
          status: 201,
          body: paymentBody(await this.reads.forOrder(orderId, buyer), 'buyer'),
        };
      },
    );
    return idempotentReply(res, result);
  }

  @Get('orders/:orderId/payment/proofs/:proofId/file-url')
  @ApiOperation({
    summary: "A short-lived link to a proof's file",
    description: 'Proof files are private: the link works for five minutes.',
  })
  @ApiOkResponse({ description: 'The link.', standardSchema: ProofFileUrlResponse })
  async proofFile(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('orderId', { schema: OrderIdParam }) orderId: string,
    @Param('proofId', { schema: ProofIdParam }) proofId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof ProofFileUrlResponse>> {
    await this.scope.enterOrganization(principal, organizationId);
    const link = await this.reads.proofFile(orderId, proofId, side(organizationId, principal));
    return { url: link.url, expiresAt: link.expiresAt.toISOString() };
  }
}

function side(organizationId: string, principal: Principal): BuyerSide {
  return { kind: 'buyer', organizationId, userId: principal.userId };
}
