import type { z } from 'zod';
import type { ArchiveStatus, ReconciliationRun, SinkStatus } from '../application/ports.js';
import type { TopProducts } from '../application/store-reports.js';
import type { DaySales, SalesReport } from '../domain/store-report.js';
import type {
  AnalyticsStatusResponse,
  SalesReportResponse,
  TopProductsResponse,
} from './schemas.js';

function salesFields(sales: Omit<DaySales, 'day'>) {
  return {
    orders: sales.orders,
    gmv: sales.gmv.toJSON(),
    closedOrders: sales.closedOrders,
    netSales: sales.netSales.toJSON(),
    commission: sales.commission.toJSON(),
  };
}

export function salesReportBody(report: SalesReport): z.infer<typeof SalesReportResponse> {
  return {
    period: { from: report.period.from, to: report.period.to },
    totals: {
      ...salesFields(report.totals),
      averageOrderValue: report.totals.averageOrderValue?.toJSON() ?? null,
    },
    days: report.days.map((day) => ({ day: day.day, ...salesFields(day) })),
  };
}

export function topProductsBody(report: TopProducts): z.infer<typeof TopProductsResponse> {
  return {
    period: { from: report.period.from, to: report.period.to },
    products: report.products.map((product) => ({
      productId: product.productId,
      name: product.name,
      language: product.language,
      orders: product.orders,
      quantity: product.quantity,
      gmv: product.gmv.toJSON(),
      views: product.views,
    })),
  };
}

export function statusBody(
  status: ArchiveStatus,
  runs: readonly ReconciliationRun[],
  sink: SinkStatus & { readonly enabled: boolean },
): z.infer<typeof AnalyticsStatusResponse> {
  return {
    waiting: status.waiting,
    failed: status.failed,
    oldestWaitingAt: status.oldestWaitingAt?.toISOString() ?? null,
    failures: status.failures.map((failure) => ({
      eventId: failure.eventId,
      eventType: failure.eventType,
      occurredAt: failure.occurredAt.toISOString(),
      attempts: failure.attempts,
      lastError: failure.lastError,
    })),
    checks: runs.map((run) => ({
      checkKind: run.checkKind,
      period: run.period,
      checked: run.checked,
      gaps: run.gaps.map((gap) => ({ ...gap })),
      ranAt: run.ranAt.toISOString(),
    })),
    serverEvents: {
      enabled: sink.enabled,
      pending: sink.pending,
      failed: sink.failed,
      oldestPendingAt: sink.oldestPendingAt?.toISOString() ?? null,
    },
  };
}
