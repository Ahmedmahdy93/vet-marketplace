/**
 * Public interface of the Organizations module.
 * Other modules may import only from this file. Everything in domain/, application/,
 * infrastructure/ and api/ is private, and the boundary lint rule fails the build if
 * another module reaches into it.
 */
export { OrganizationsModule } from './organizations.module.js';
/** Buyer verification: `isVerified(organizationId)`, and `awaitsVerification(organizationId)` for checkout and quotes (consumers never wait); bind a port with `useExisting: BuyerVerification`. */
export { BuyerVerification } from './application/verification.js';
/** Name, tax number, members (ids and roles) and the address an order ships to; bind a port with `useExisting: OrganizationDirectory`. */
export {
  OrganizationDirectory,
  type OrganizationAddress,
  type OrganizationMember,
  type OrganizationSummary,
} from './application/directory.js';
/** Who may act for an organization: `require(principal, organizationId, role?)` answers 404 for outsiders, 403 for the wrong role. Bind a port with `useExisting: OrganizationAccess`. */
export { OrganizationAccess } from './application/access.js';
/** Whether staff blocked an organization from buying: `isBlocked(id)` for the cart, `assertMayOrder(id)` (403 `organizations.organization_blocked`) before a checkout or a quote step. Bind a port with `useExisting: OrganizationStanding`. */
export { OrganizationStanding } from './application/standing.js';
