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
  type OfferCheck,
  type OfferCheckRequest,
  type OfferFacts,
  type OfferFactsPage,
  type OfferProblem,
  type PublicOffer,
} from './application/offer-catalog.js';
export type { Offer, OfferStatus, PriceTier, QuantityPrice, StockLevel } from './domain/offer.js';
export type { SellerCopy, SellerZone } from './domain/seller-copy.js';
/** Stock held for orders: `reserve` inside checkout's transaction, then `commit`, `release` or `markReturned` from the order's events; bind a port with `useExisting: StockReservations`. */
export { StockReservations, type ReserveStockInput } from './application/stock-reservations.js';
export type {
  ReservationRequest,
  ReservationStatus,
  StockReservation,
} from './domain/reservation.js';
