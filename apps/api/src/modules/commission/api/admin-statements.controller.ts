import { Body, Controller, Get, HttpCode, Logger, Param, Post, Query } from '@nestjs/common';
import { ApiAcceptedResponse, ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { StatementReads } from '../application/statement-reads.js';
import { StatementRun } from '../application/statement-run.js';
import { statementDetailBody, statementPageBody } from './bodies.js';
import { CommissionScope } from './commission-scope.js';
import {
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
 * statements still missing.
 */
@Controller('admin/statements')
@ApiBearerAuth()
export class AdminStatementsController {
  private readonly logger = new Logger(AdminStatementsController.name);

  constructor(
    private readonly reads: StatementReads,
    private readonly run: StatementRun,
    private readonly scope: CommissionScope,
  ) {}

  @Get()
  @Roles('ops')
  @ApiOperation({
    summary: "Sellers' monthly statements",
    description:
      'Newest first, without their lines. Filter by seller, month (yyyy-mm) and status; page with nextCursor.',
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
    summary: 'A statement with its lines',
    description:
      'Every order line it bills with the price charged, the line total, the commission percent and amount, and the promo period or agreement that set the percent.',
  })
  @ApiOkResponse({ description: 'The statement.', standardSchema: StatementDetailResponse })
  async get(
    @Param('statementId', { schema: StatementIdParam }) statementId: string,
  ): Promise<z.infer<typeof StatementDetailResponse>> {
    const view = await this.reads.find(statementId);
    this.scope.asStaff(view.statement.sellerId);
    return statementDetailBody(view);
  }

  @Post('runs')
  @HttpCode(202)
  @Roles('admin')
  @ApiOperation({
    summary: "Run a month's statements",
    description:
      "Queues one job per seller with order lines waiting for a statement that closed by the end of the month. The worker issues each seller's statement for that month unless it has one; the run on the 1st does the same for the month that ended. 422 commission.month_not_over for the running month or a later one.",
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
