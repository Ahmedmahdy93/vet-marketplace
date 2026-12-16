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
/** Display names for user ids (member lists); bind a port with `useExisting: UserDirectory`. Never contact data. */
export { UserDirectory } from './application/user-directory.js';
/** Contact details (email, phone, language) per user id, for the Notifications module only; bind a port with `useExisting: ContactDirectory`. */
export { ContactDirectory, type UserContact } from './application/contact-directory.js';
