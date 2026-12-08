/**
 * Public interface of the Organizations module.
 * Other modules may import only from this file. Everything in domain/, application/,
 * infrastructure/ and api/ is private, and the boundary lint rule fails the build if
 * another module reaches into it.
 */
export { OrganizationsModule } from './organizations.module.js';
/** Buyer verification: `isVerified(organizationId)` for checkout rules; bind a port with `useExisting: BuyerVerification`. */
export { BuyerVerification } from './application/verification.js';
