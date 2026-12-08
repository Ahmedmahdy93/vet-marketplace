import { def } from './catalog.js';

/** Errors of the Organizations module: buyer organizations, members, invites and addresses. */
export const organizations = {
  /** Not one of Egypt's active governorate codes. */
  unknown_region: def(422),
  /** Not nine digits. */
  invalid_tax_number: def(422),
  /** A consumer has no tax registration. */
  consumer_has_no_tax_number: def(422),
  /** The address contact's phone is not a phone number. */
  invalid_phone: def(422),
  /** The upload key names no object: the upload did not finish or expired. */
  document_upload_missing: def(422),
  document_already_attached: def(409),
  /** The invite code is unknown, already used, withdrawn or expired. */
  invite_invalid: def(422),
  /** The caller already belongs to the organization. */
  already_member: def(409),
  /** Open invites are capped; withdraw some or wait for them to expire. */
  too_many_invites: def<{ max: number }>(422),
  /** The only owner cannot become a member or leave. */
  last_owner: def(422),
} as const;
