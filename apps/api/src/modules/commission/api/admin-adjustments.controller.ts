import { Body, Controller, Get, HttpCode, Inject, Post, Query, Res } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { Money } from '@vet/money';
import type { Response } from 'express';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import {
  ApiIdempotencyKey,
  IdempotencyKey,
  idempotentReply,
  ModuleIdempotency,
} from '../../../shared/idempotency/index.js';
import { StatementAdjustments } from '../application/statement-adjustments.js';
import { adjustmentBody, adjustmentPageBody } from './bodies.js';
import { CommissionScope } from './commission-scope.js';
import {
  AdjustmentPageResponse,
  AdjustmentResponse,
  CorrectionRequest,
  StaffAdjustmentListQuery,
} from './schemas.js';

/**
 * Statement adjustments for staff (architecture doc, "Monthly settlement"): ops read the claim
 * credits, corrections and carried credit of every store, waiting or on a statement; admins set a
 * correction, with the reason the store reads, for a store's next statement.
 */
@Controller('admin/statement-adjustments')
export class AdminAdjustmentsController {
  constructor(
    private readonly adjustments: StatementAdjustments,
    private readonly scope: CommissionScope,
    @Inject(ModuleIdempotency) private readonly idempotency: ModuleIdempotency,
  ) {}

  @Get()
  @Roles('ops')
  @ApiOperation({
    summary: 'Statement adjustments',
    description:
      'Newest first. Filter by seller, kind and whether they wait for a statement; page with nextCursor.',
  })
  @ApiOkResponse({ description: 'A page of adjustments.', standardSchema: AdjustmentPageResponse })
  async list(
    @Query({ schema: StaffAdjustmentListQuery }) query: z.infer<typeof StaffAdjustmentListQuery>,
  ): Promise<z.infer<typeof AdjustmentPageResponse>> {
    return adjustmentPageBody(await this.adjustments.list(query), 'staff');
  }

  @Post()
  @HttpCode(201)
  @Roles('admin')
  @ApiIdempotencyKey()
  @ApiOperation({
    summary: "Set a correction for a store's next statement",
    description:
      "A signed amount in whole piastres (negative credits the store, positive charges it) with the reason the store reads; the store's next statement takes it, and VAT applies to it as to the commission. Audited. A click sent twice with the same key records one correction. 404 for an unknown store, 409 commission.own_store_not_billed for the platform's own store, 422 commission.invalid_amount for zero or part of a piastre.",
  })
  @ApiCreatedResponse({
    description: 'The correction; replayed with Idempotent-Replayed: true for a repeated key.',
    standardSchema: AdjustmentResponse,
  })
  async correct(
    @Body({ schema: CorrectionRequest }) body: z.infer<typeof CorrectionRequest>,
    @IdempotencyKey() key: string,
    @CurrentUser() principal: Principal,
    @Res({ passthrough: true }) res: Response,
  ): Promise<z.infer<typeof AdjustmentResponse>> {
    this.scope.asStaff(body.sellerId);
    const result = await this.idempotency.run(
      { caller: principal.userId, operation: 'statement_correction', key, request: body },
      async () => {
        const added = await this.adjustments.correct(
          { sellerId: body.sellerId, amount: Money.of(body.amount), reason: body.reason },
          principal.userId,
        );
        return { status: 201, body: adjustmentBody(added, 'staff') };
      },
    );
    return idempotentReply(res, result);
  }
}
