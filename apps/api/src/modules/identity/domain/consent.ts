import type { Platform } from '../../../shared/context/work-context.js';

/**
 * Consent records (see "Privacy and consent" and "Data protection" in the architecture doc). The
 * banner offers Necessary and Analytics, and only Analytics is a choice. A choice is recorded for
 * a visitor, by the id the web app made for the device, or for a user; it is never changed, a
 * changed mind is a new record, and the latest record for a purpose is the current consent.
 */
export const CONSENT_PURPOSES = ['analytics'] as const;
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];

export function isConsentPurpose(value: string): value is ConsentPurpose {
  return (CONSENT_PURPOSES as readonly string[]).includes(value);
}

export type ConsentSubjectKind = 'visitor' | 'user';

export interface ConsentSubject {
  readonly kind: ConsentSubjectKind;
  /** The visitor id the client made, or the user's id. */
  readonly id: string;
}

export interface ConsentRecord {
  readonly purpose: ConsentPurpose;
  readonly granted: boolean;
  /** The privacy notice's version the person saw. */
  readonly policyVersion: string;
  readonly platform: Platform;
  readonly recordedAt: Date;
}

/** Visitor ids come from the client (X-Visitor-Id): 8 to 64 URL-safe characters. */
export const VISITOR_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

/** Records stay three years after the subject's last change (architecture doc, "Analytics", retention). */
export const CONSENT_RETENTION_DAYS = 3 * 365;
