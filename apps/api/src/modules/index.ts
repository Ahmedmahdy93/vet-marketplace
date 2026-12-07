import { IdentityModule } from './identity/index.js';
import { OrganizationsModule } from './organizations/index.js';
import { SellersModule } from './sellers/index.js';
import { CatalogModule } from './catalog/index.js';
import { OffersModule } from './offers/index.js';
import { SearchModule } from './search/index.js';
import { CheckoutModule } from './checkout/index.js';
import { OrdersModule } from './orders/index.js';
import { PaymentsModule } from './payments/index.js';
import { QuotesModule } from './quotes/index.js';
import { ClaimsModule } from './claims/index.js';
import { CommissionModule } from './commission/index.js';
import { NotificationsModule } from './notifications/index.js';
import { PlatformModule } from './platform/index.js';
import { AnalyticsModule } from './analytics/index.js';

/** Every business module, in the order of the architecture doc. */
export const BUSINESS_MODULES = [
  IdentityModule,
  OrganizationsModule,
  SellersModule,
  CatalogModule,
  OffersModule,
  SearchModule,
  CheckoutModule,
  OrdersModule,
  PaymentsModule,
  QuotesModule,
  ClaimsModule,
  CommissionModule,
  NotificationsModule,
  PlatformModule,
  AnalyticsModule,
];
