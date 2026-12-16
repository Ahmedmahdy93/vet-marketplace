/**
 * Public interface of the Offers module.
 * Other modules may import only from this file. Everything in domain/, application/,
 * infrastructure/ and api/ is private, and the boundary lint rule fails the build if
 * another module reaches into it.
 */
export { OffersModule } from './offers.module.js';
/** Offers as buyers see them (ranked, `canSell()` applied); bind a port with `useExisting: OfferCatalog`. */
export {
  OfferCatalog,
  type BestOffer,
  type OfferFacts,
  type OfferFactsPage,
  type PublicOffer,
} from './application/offer-catalog.js';
export type { Offer, OfferStatus, PriceTier, StockLevel } from './domain/offer.js';
