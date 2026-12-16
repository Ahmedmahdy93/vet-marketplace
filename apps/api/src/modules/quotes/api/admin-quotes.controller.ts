import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { Roles } from '../../../shared/auth/decorators.js';
import { QuoteReads } from '../application/quote-reads.js';
import { requestBody, requestPageBody } from './bodies.js';
import { QuoteScope } from './quote-scope.js';
import {
  QuoteRequestPageResponse,
  QuoteRequestResponse,
  RequestIdParam,
  StaffRequestListQuery,
} from './schemas.js';

/** Operations staff read every request for quote and its quotes, to help either side. */
@Controller('admin/quote-requests')
@ApiBearerAuth()
export class AdminQuotesController {
  constructor(
    private readonly reads: QuoteReads,
    private readonly scope: QuoteScope,
  ) {}

  @Get()
  @Roles('ops')
  @ApiOperation({
    summary: 'Every request for quote',
    description:
      'Newest first, with the items and every quote. Filter by status, organization or a store asked; page with nextCursor.',
  })
  @ApiOkResponse({ description: 'A page of requests.', standardSchema: QuoteRequestPageResponse })
  async list(
    @Query({ schema: StaffRequestListQuery }) query: z.infer<typeof StaffRequestListQuery>,
  ): Promise<z.infer<typeof QuoteRequestPageResponse>> {
    return requestPageBody(
      await this.reads.requests({ kind: 'staff' }, query, this.scope.language()),
    );
  }

  @Get(':requestId')
  @Roles('ops')
  @ApiOperation({ summary: 'One request for quote' })
  @ApiOkResponse({ description: 'The request.', standardSchema: QuoteRequestResponse })
  async get(
    @Param('requestId', { schema: RequestIdParam }) requestId: string,
  ): Promise<z.infer<typeof QuoteRequestResponse>> {
    return requestBody(
      await this.reads.request({ kind: 'staff' }, requestId, this.scope.language()),
    );
  }
}
