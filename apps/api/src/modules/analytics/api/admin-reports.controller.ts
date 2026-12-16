import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { Roles } from '../../../shared/auth/decorators.js';
import { CurrentContext } from '../../../shared/context/work-context.js';
import { StoreReports } from '../application/store-reports.js';
import { salesReportBody, topProductsBody } from './bodies.js';
import { ReportScope } from './report-scope.js';
import {
  SalesReportQuery,
  SalesReportResponse,
  SellerIdParam,
  TopProductsQuery,
  TopProductsResponse,
} from './schemas.js';
import { SALES_REPORT_DESCRIPTION, TOP_PRODUCTS_DESCRIPTION } from './seller-reports.controller.js';

/** The same store reports for staff, for any store (404 for one that does not exist). */
@Controller('admin/sellers/:sellerId/reports')
@ApiBearerAuth()
export class AdminReportsController {
  constructor(
    private readonly reports: StoreReports,
    private readonly scope: ReportScope,
    private readonly context: CurrentContext,
  ) {}

  @Get('sales')
  @Roles('ops')
  @ApiOperation({ summary: "A store's sales by day", description: SALES_REPORT_DESCRIPTION })
  @ApiOkResponse({ description: 'The report.', standardSchema: SalesReportResponse })
  async sales(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Query({ schema: SalesReportQuery }) query: z.infer<typeof SalesReportQuery>,
  ): Promise<z.infer<typeof SalesReportResponse>> {
    await this.scope.asStaff(sellerId);
    return salesReportBody(await this.reports.sales(sellerId, query));
  }

  @Get('products')
  @Roles('ops')
  @ApiOperation({
    summary: "A store's best-selling products",
    description: TOP_PRODUCTS_DESCRIPTION,
  })
  @ApiOkResponse({ description: 'The report.', standardSchema: TopProductsResponse })
  async products(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Query({ schema: TopProductsQuery }) query: z.infer<typeof TopProductsQuery>,
  ): Promise<z.infer<typeof TopProductsResponse>> {
    await this.scope.asStaff(sellerId);
    return topProductsBody(
      await this.reports.topProducts(sellerId, query, this.context.get()?.language ?? 'ar'),
    );
  }
}
