import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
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

export const SALES_REPORT_DESCRIPTION =
  'Per Cairo day of the period (the last 30 days by default, at most 366): the orders placed and their lines (GMV, without delivery fees, whatever became of the orders), and the orders closed (delivered and past the claim window) with their lines (net sales) and the commission stored on them; totals with the average order value. Analytics builds these from the order events within a minute or so; 422 analytics.invalid_period for a period that starts after it ends or is too long.';

export const TOP_PRODUCTS_DESCRIPTION =
  "The products that sold the most in the period by GMV, with the orders and packs; a product merged into another counts under the one it went into. Named in the response language, else the platform's default, else any.";

/**
 * A store's reports for its own team (architecture doc, "Analytics": sellers see their own
 * sales and top products from the same views as the owner, filtered to their store).
 */
@Controller('sellers/:sellerId/reports')
@ApiBearerAuth()
export class SellerReportsController {
  constructor(
    private readonly reports: StoreReports,
    private readonly scope: ReportScope,
    private readonly context: CurrentContext,
  ) {}

  @Get('sales')
  @ApiOperation({ summary: "Your store's sales by day", description: SALES_REPORT_DESCRIPTION })
  @ApiOkResponse({ description: 'The report.', standardSchema: SalesReportResponse })
  async sales(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Query({ schema: SalesReportQuery }) query: z.infer<typeof SalesReportQuery>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SalesReportResponse>> {
    await this.scope.enter(principal, sellerId);
    return salesReportBody(await this.reports.sales(sellerId, query));
  }

  @Get('products')
  @ApiOperation({
    summary: "Your store's best-selling products",
    description: TOP_PRODUCTS_DESCRIPTION,
  })
  @ApiOkResponse({ description: 'The report.', standardSchema: TopProductsResponse })
  async products(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Query({ schema: TopProductsQuery }) query: z.infer<typeof TopProductsQuery>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof TopProductsResponse>> {
    await this.scope.enter(principal, sellerId);
    return topProductsBody(
      await this.reports.topProducts(sellerId, query, this.context.get()?.language ?? 'ar'),
    );
  }
}
