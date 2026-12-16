import { pickTranslation } from '@vet/i18n';
import { cairoDay, type ReportPeriod, reportPeriod } from '../domain/report-period.js';
import {
  DEFAULT_TOP_PRODUCTS,
  MAX_TOP_PRODUCTS,
  type ProductSales,
  type SalesReport,
  salesReport,
} from '../domain/store-report.js';
import type { LanguageOrder, ReportsRepository } from './ports.js';

export interface PeriodQuery {
  readonly from?: string | undefined;
  readonly to?: string | undefined;
}

export interface TopProduct extends ProductSales {
  /** The product's name in the reader's language, else the default, else any; null without a copy. */
  readonly name: string | null;
  readonly language: string | null;
  /**
   * Views of the product's page in the period (architecture doc, "Analytics": product page views
   * against their orders). The page is shared, so every store selling the product sees the same.
   */
  readonly views: number;
}

export interface TopProducts {
  readonly period: ReportPeriod;
  readonly products: readonly TopProduct[];
}

/**
 * A store's reports (architecture doc, "Analytics": sellers see their own sales and top
 * products). The caller decides who may read which store; the numbers come only from the views.
 */
export class StoreReports {
  constructor(
    private readonly reports: ReportsRepository,
    private readonly languages: LanguageOrder,
  ) {}

  /** Sales per Cairo day of the period (the last 30 days by default) and their totals. */
  async sales(sellerId: string, query: PeriodQuery, now: Date = new Date()): Promise<SalesReport> {
    const period = reportPeriod(query, cairoDay(now));
    return salesReport(period, await this.reports.salesByDay(sellerId, period));
  }

  /** The products that sold the most in the period, by GMV, named in `language`. */
  async topProducts(
    sellerId: string,
    query: PeriodQuery & { readonly limit?: number | undefined },
    language: string,
    now: Date = new Date(),
  ): Promise<TopProducts> {
    const period = reportPeriod(query, cairoDay(now));
    const limit = Math.min(query.limit ?? DEFAULT_TOP_PRODUCTS, MAX_TOP_PRODUCTS);
    const sales = await this.reports.topProducts(sellerId, period, limit);
    const productIds = sales.map((product) => product.productId);
    const [names, views, order] = await Promise.all([
      this.reports.productNames(productIds),
      this.reports.productViews(productIds, period),
      this.languages.order(language),
    ]);
    return {
      period,
      products: sales.map((product) => {
        const name = pickTranslation(names.get(product.productId) ?? [], order);
        return {
          ...product,
          name: name?.name ?? null,
          language: name?.languageCode ?? null,
          views: views.get(product.productId) ?? 0,
        };
      }),
    };
  }
}
