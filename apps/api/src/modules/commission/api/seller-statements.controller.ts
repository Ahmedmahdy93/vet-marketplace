import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { StatementReads } from '../application/statement-reads.js';
import { statementDetailBody, statementPageBody } from './bodies.js';
import { CommissionScope } from './commission-scope.js';
import {
  SellerIdParam,
  SellerStatementListQuery,
  StatementDetailResponse,
  StatementIdParam,
  StatementPageResponse,
} from './schemas.js';

/**
 * The seller side of the statements (spec, "Seller features", Finance): the whole team reads the
 * store's monthly statements, with the rate and calculation of every order line.
 */
@Controller('sellers/:sellerId/statements')
@ApiBearerAuth()
export class SellerStatementsController {
  constructor(
    private readonly reads: StatementReads,
    private readonly scope: CommissionScope,
  ) {}

  @Get()
  @ApiOperation({
    summary: "Your store's monthly statements",
    description:
      'Newest first, without their lines. Filter by month (yyyy-mm) and status; page with nextCursor.',
  })
  @ApiOkResponse({ description: 'A page of statements.', standardSchema: StatementPageResponse })
  async list(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Query({ schema: SellerStatementListQuery }) query: z.infer<typeof SellerStatementListQuery>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof StatementPageResponse>> {
    await this.scope.enter(principal, sellerId);
    return statementPageBody(await this.reads.list({ ...query, sellerId }));
  }

  @Get(':statementId')
  @ApiOperation({
    summary: 'One of your statements with its lines',
    description:
      "Every order line it bills: the price charged, the line total, the commission percent and amount, and what set the percent. 404 for another store's statement.",
  })
  @ApiOkResponse({ description: 'The statement.', standardSchema: StatementDetailResponse })
  async get(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('statementId', { schema: StatementIdParam }) statementId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof StatementDetailResponse>> {
    await this.scope.enter(principal, sellerId);
    return statementDetailBody(await this.reads.find(statementId, sellerId));
  }
}
