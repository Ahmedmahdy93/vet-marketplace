import type { Language } from '@vet/i18n';

/** Staff roles. `admin` can do everything `ops` can. */
export const STAFF_ROLES = ['ops', 'admin'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export function isStaffRole(value: string): value is StaffRole {
  return (STAFF_ROLES as readonly string[]).includes(value);
}

/** Whether a holder of `held` may act as `required`. */
export function roleAllows(held: readonly StaffRole[], required: StaffRole): boolean {
  return held.includes(required) || (required === 'ops' && held.includes('admin'));
}

/** Who is calling: what the access token says, trusted for its lifetime. */
export interface Principal {
  readonly userId: string;
  readonly sessionId: string;
  readonly roles: readonly StaffRole[];
  /** The language the user chose in their profile. */
  readonly language: Language;
}
