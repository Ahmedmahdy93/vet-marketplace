import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Logger,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
} from '@nestjs/swagger';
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
import { SettlementPayments } from '../application/settlement-payments.js';
import { StatementReads } from '../application/statement-reads.js';
import { StatementRun } from '../application/statement-run.js';
import { statementDetailBody, statementPageBody } from './bodies.js';
import { CommissionScope } from './commission-scope.js';
import {
  PaymentIdParam,
  PaymentRequest,
  ReversalRequest,
  StaffStatementListQuery,
  StatementDetailResponse,
  StatementIdParam,
  StatementPageResponse,
  StatementRunRequest,
  StatementRunResponse,
} from './schemas.js';

/**
 * The statements desk (spec, "Admin and operations", Payments: the sellers' settlements): ops
 * read every seller's monthly statements; admins queue a month's run again, which issues only the
 * statements still missing, and record the payments stores make against them.
 */
@Controller('admin/statements')
export class AdminStatementsController {
  private readonly logger = new Logger(AdminStatementsController.name);

  constructor(
    private readonly reads: StatementReads,
    private readonly run: StatementRun,
    private readonly payments: SettlementPayments,
    @Inject(ModuleIdempotency) private readonly idempotency: ModuleIdempotency,
    private readonly scope: CommissionScope,
  ) {}

  @Get()
  @Roles('ops')
  @ApiOperation({
    summary: "Sellers' monthly statements",
    description:
      'Newest first, without their lines. Filter by seller, month (yyyy-mm), status and whether they are overdue; page with nextCursor.',
  })
  @ApiOkResponse({ description: 'A page of statements.', standardSchema: StatementPageResponse })
  async list(
    @Query({ schema: StaffStatementListQuery }) query: z.infer<typeof StaffStatementListQuery>,
  ): Promise<z.infer<typeof StatementPageResponse>> {
    return statementPageBody(await this.reads.list(query));
  }

  @Get(':statementId')
  @Roles('ops')
  @ApiOperation({
    summary: 'A statement with its lines, adjustments and payments',
    description:
      'Every order line it bills with the price charged, the line total, the commission percent and amount, and the promo period or agreement that set the percent; the claim credits, corrections and carried credit it took; the payments and reversals recorded against it.',
  })
  @ApiOkResponse({ description: 'The statement.', standardSchema: StatementDetailResponse })
  async get(
    @Param('statementId', { schema: StatementIdParam }) statementId: string,
  ): Promise<z.infer<typeof StatementDetailResponse>> {
    const view = await this.reads.find(statementId);
    this.scope.asStaff(view.statement.sellerId);
    return statementDetailBody(view, 'staff');
  }

  @Post(':statementId/payments')
  @HttpCode(201)
  @Roles('admin')
  @ApiIdempotencyKey()
  @ApiOperation({
    summary: 'Record a payment against a statement',
    description:
      "What the store paid, how and on which Cairo day, with the transfer's or receipt's number when there is one. The statement is settled once the payments cover it; a store suspended for overdue statements is reinstated once none is left. 409 common.version_conflict, 409 commission.statement_settled, 422 commission.invalid_amount (not above zero or not whole piastres), commission.payment_too_large (more than the balance) or commission.invalid_received_on (a day after today).",
  })
  @ApiCreatedResponse({
    description:
      'The statement with the payment; replayed with Idempotent-Replayed: true for a repeated key.',
    standardSchema: StatementDetailResponse,
  })
  async recordPayment(
    @Param('statementId', { schema: StatementIdParam }) statementId: string,
    @Body({ schema: PaymentRequest }) body: z.infer<typeof PaymentRequest>,
    @IdempotencyKey() key: string,
    @CurrentUser() principal: Principal,
    @Res({ passthrough: true }) res: Response,
  ): Promise<z.infer<typeof StatementDetailResponse>> {
    const current = await this.reads.find(statementId);
    this.scope.asStaff(current.statement.sellerId);
    const result = await this.idempotency.run(
      {
        caller: principal.userId,
        operation: 'settlement_payment',
        key,
        request: { statementId, body },
      },
      async () => {
        await this.payments.record(
          statementId,
          {
            version: body.version,
            amount: Money.of(body.amount),
            method: body.method,
            reference: body.reference,
            receivedOn: body.receivedOn,
          },
          principal.userId,
        );
        return {
          status: 201,
          body: statementDetailBody(await this.reads.find(statementId), 'staff'),
        };
      },
    );
    return idempotentReply(res, result);
  }

  @Post(':statementId/payments/:paymentId/reverse')
  @HttpCode(200)
  @Roles('admin')
  @ApiOperation({
    summary: 'Reverse a payment typed wrong',
    description:
      "Records a negative row that takes the payment back, with the reason; nothing is ever changed or deleted. A statement left owing is open again, and counts as overdue again if it was. 404 for another statement's payment, 409 common.version_conflict, 409 commission.payment_not_reversible for a reversal, 409 commission.payment_already_reversed.",
  })
  @ApiOkResponse({ description: 'The statement.', standardSchema: StatementDetailResponse })
  async reversePayment(
    @Param('statementId', { schema: StatementIdParam }) statementId: string,
    @Param('paymentId', { schema: PaymentIdParam }) paymentId: string,
    @Body({ schema: ReversalRequest }) body: z.infer<typeof ReversalRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof StatementDetailResponse>> {
    const current = await this.reads.find(statementId);
    this.scope.asStaff(current.statement.sellerId);
    await this.payments.reverse(statementId, paymentId, body, principal.userId);
    return statementDetailBody(await this.reads.find(statementId), 'staff');
  }

  @Post('runs')
  @HttpCode(202)
  @Roles('admin')
  @ApiOperation({
    summary: "Run a month's statements",
    description:
      "Queues one job per seller with order lines that closed by the end of the month, or claim credits or corrections recorded by then, waiting for a statement. The worker issues each seller's statement for that month unless it has one; the run on the 1st does the same for the month that ended. 422 commission.month_not_over for the running month or a later one.",
  })
  @ApiAcceptedResponse({ description: 'The jobs queued.', standardSchema: StatementRunResponse })
  async queue(
    @Body({ schema: StatementRunRequest }) body: z.infer<typeof StatementRunRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof StatementRunResponse>> {
    const queued = await this.run.queueMonth(body.month);
    this.logger.log({ msg: 'statement run requested', userId: principal.userId, ...queued });
    return queued;
  }
}
