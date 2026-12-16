import { MoneyAmount } from '@vet/contracts';
import { z } from 'zod';
import { CHECK_KINDS } from '../domain/reconciliation.js';
import { DEFAULT_REPORT_DAYS, MAX_REPORT_DAYS } from '../domain/report-period.js';
import { DEFAULT_TOP_PRODUCTS, MAX_TOP_PRODUCTS } from '../domain/store-report.js';

export const SellerIdParam = z.uuid();

const day = z.iso.date();
const moment = z.iso.datetime({ offset: true });

const periodFields = {
  from: day.optional().meta({
    description: `The first Cairo day, included. Defaults to ${String(DEFAULT_REPORT_DAYS)} days up to \`to\`.`,
  }),
  to: day.optional().meta({ description: 'The last Cairo day, included. Defaults to today.' }),
};

export const SalesReportQuery = z.strictObject(periodFields);

export const TopProductsQuery = z.strictObject({
  ...periodFields,
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_TOP_PRODUCTS)
    .default(DEFAULT_TOP_PRODUCTS)
    .meta({ description: 'How many products.' }),
});

const Period = z.strictObject({ from: day, to: day }).meta({
  id: 'ReportPeriod',
  description: `Two Cairo days, both included; at most ${String(MAX_REPORT_DAYS)} days.`,
});

const salesFields = {
  orders: z.int().min(0).meta({ description: 'Orders placed.' }),
  gmv: MoneyAmount.meta({
    description: 'The lines of the orders placed, without delivery fees, whatever became of them.',
  }),
  closedOrders: z.int().min(0).meta({
    description: 'Orders closed: delivered and past the claim window.',
  }),
  netSales: MoneyAmount.meta({ description: 'The lines of the orders closed.' }),
  commission: MoneyAmount.meta({ description: 'The commission stored on the orders closed.' }),
};

export const SalesReportResponse = z
  .strictObject({
    period: Period,
    totals: z.strictObject({
      ...salesFields,
      averageOrderValue: MoneyAmount.nullable().meta({
        description: 'GMV over the orders placed, to the piastre; null without orders.',
      }),
    }),
    days: z.array(z.strictObject({ day, ...salesFields })).meta({
      description: 'Every day of the period, oldest first, with zeros on days without orders.',
    }),
  })
  .meta({ id: 'StoreSalesReport' });

export const TopProductsResponse = z
  .strictObject({
    period: Period,
    products: z.array(
      z.strictObject({
        productId: z.uuid(),
        name: z.string().nullable().meta({
          description:
            "The product's name in the response language, else the default language, else any.",
        }),
        language: z.string().nullable(),
        orders: z.int().min(0),
        quantity: z.int().min(0).meta({ description: 'Packs ordered.' }),
        gmv: MoneyAmount,
        views: z.int().min(0).meta({
          description:
            "Views of the product's page in the period. The page is shared, so every store selling the product sees the same count.",
        }),
      }),
    ),
  })
  .meta({ id: 'StoreTopProducts' });

const Gap = z.strictObject({
  sellerId: z.uuid(),
  statementId: z.uuid().optional(),
  field: z.string(),
  expected: z.string().meta({ description: 'What Orders or Commission says.' }),
  found: z.string().meta({ description: "What Analytics' facts say." }),
});

export const AnalyticsStatusResponse = z
  .strictObject({
    waiting: z.int().min(0).meta({ description: 'Events stored and not projected yet.' }),
    failed: z.int().min(0).meta({
      description: 'Events that failed every try and wait for a replay.',
    }),
    oldestWaitingAt: moment.nullable(),
    failures: z.array(
      z.strictObject({
        eventId: z.uuid(),
        eventType: z.string(),
        occurredAt: moment,
        attempts: z.int().min(0),
        lastError: z.string().nullable(),
      }),
    ),
    checks: z
      .array(
        z.strictObject({
          checkKind: z.enum(CHECK_KINDS),
          period: z.string(),
          checked: z.int().min(0),
          gaps: z.array(Gap),
          ranAt: moment,
        }),
      )
      .meta({ description: 'The latest run of each nightly check.' }),
    serverEvents: z
      .strictObject({
        enabled: z.boolean().meta({ description: 'False while no sink is configured.' }),
        pending: z.int().min(0).meta({ description: 'Server events waiting to be sent.' }),
        failed: z.int().min(0).meta({
          description: 'Server events PostHog refused in the last 30 days.',
        }),
        oldestPendingAt: moment.nullable(),
      })
      .meta({ description: "PostHog's server events (user_registered, checkout_completed, …)." }),
  })
  .meta({ id: 'AnalyticsStatus' });

export const ProductViewRequest = z
  .strictObject({ productId: z.uuid().meta({ description: 'The product whose page was shown.' }) })
  .meta({ id: 'ProductViewRequest' });

export const ReplayResponse = z
  .strictObject({
    replayed: z.int().min(0).meta({ description: 'Failed events given a fresh set of tries.' }),
  })
  .meta({ id: 'AnalyticsReplay' });
