/**
 * Public interface of the Organizations module.
 * Other modules may import only from this file. Everything in domain/, application/,
 * infrastructure/ and api/ is private, and the boundary lint rule fails the build if
 * another module reaches into it.
 */
export { OrganizationsModule } from './organizations.module.js';
/** Buyer verification: `isVerified(organizationId)` for checkout rules; bind a port with `useExisting: BuyerVerification`. */
export { BuyerVerification } from './application/verification.js';
/** Name and members of an organization (ids and roles, never contact data); bind a port with `useExisting: OrganizationDirectory`. */
export {
  OrganizationDirectory,
  type OrganizationMember,
  type OrganizationSummary,
} from './application/directory.js';
