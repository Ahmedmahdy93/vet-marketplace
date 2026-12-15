import { Controller } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { Roles } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { CurrentContext } from '../../../shared/context/work-context.js';
import { OfferExport } from '../application/offer-export.js';
import { OfferImport } from '../application/offer-import.js';
import { SellerOffers } from '../application/seller-offers.js';
import { OfferScope } from './offer-scope.js';
import { SellerOfferRoutes } from './seller-offer-routes.js';

/** The seller side: the team of a seller manages its offers and stock. */
@Controller('sellers/:sellerId/offers')
@ApiBearerAuth()
export class SellerOffersController extends SellerOfferRoutes {
  constructor(
    offers: SellerOffers,
    exports: OfferExport,
    imports: OfferImport,
    context: CurrentContext,
    private readonly scope: OfferScope,
  ) {
    super({ offers, exports, imports, context });
  }

  protected enter(principal: Principal, sellerId: string): Promise<void> {
    return this.scope.enter(principal, sellerId);
  }
}

/**
 * The staff side of the same routes, for admins: the platform's own store has no team, and staff
 * load a seller's first offers for it when they help it onboard.
 */
@Controller('admin/sellers/:sellerId/offers')
@Roles('admin')
@ApiBearerAuth()
export class AdminSellerOffersController extends SellerOfferRoutes {
  constructor(
    offers: SellerOffers,
    exports: OfferExport,
    imports: OfferImport,
    context: CurrentContext,
    private readonly scope: OfferScope,
  ) {
    super({ offers, exports, imports, context });
  }

  protected enter(_principal: Principal, sellerId: string): Promise<void> {
    this.scope.asStaff(sellerId);
    return Promise.resolve();
  }
}
