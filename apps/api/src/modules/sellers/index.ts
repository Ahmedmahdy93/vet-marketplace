/**
 * Public interface of the Sellers module.
 * Other modules may import only from this file. Everything in domain/, application/,
 * infrastructure/ and api/ is private, and the boundary lint rule fails the build if
 * another module reaches into it.
 */
export { SellersModule } from './sellers.module.js';
/** Who may act for a seller: `require(principal, sellerId, role?)` answers 404 for outsiders, 403 for the wrong role. Bind a port with `useExisting: SellerAccess`. */
export { SellerAccess } from './application/access.js';
/** What other modules may know about a seller (name, status, score, delivery zones); bind a port with `useExisting: SellerDirectory`. */
export {
  SellerDirectory,
  type SellerBillingDetails,
  type SellerSummary,
  type SellerTeamMember,
} from './application/directory.js';
export type {
  DeliveryMode,
  DeliveryZone,
  MemberRole as SellerMemberRole,
  SellerMembership,
  SellerStatus,
} from './domain/seller.js';
