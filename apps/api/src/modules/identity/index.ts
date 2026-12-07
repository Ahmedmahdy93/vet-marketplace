/**
 * Public interface of the Identity module.
 * Other modules may import only from this file. Everything in domain/, application/,
 * infrastructure/ and api/ is private, and the boundary lint rule fails the build if
 * another module reaches into it.
 */
export { IdentityModule } from './identity.module.js';
/** Consent records: `isGranted(userId, purpose)` for the analytics sink; bind a port with `useExisting: Consents`. */
export { type ConsentChoice, Consents } from './application/consents.js';
export { CONSENT_PURPOSES, type ConsentPurpose } from './domain/consent.js';
