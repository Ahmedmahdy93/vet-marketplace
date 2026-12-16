import type { Language } from '@vet/i18n';

export type UserStatus = 'active' | 'suspended' | 'erased';

export interface User {
  readonly id: string;
  readonly email: string | null;
  readonly phone: string | null;
  readonly name: string | null;
  readonly preferredLanguage: Language;
  readonly status: UserStatus;
  /** Grows with every change; numbers the user's events. */
  readonly version: number;
}

export type SessionRevokedReason =
  'sign_out' | 'token_reuse' | 'password_change' | 'erasure' | 'staff';

/** The statuses staff move an account between; erasure is the person's own step. */
export const STAFF_SET_STATUSES = ['active', 'suspended'] as const;
export type StaffSetStatus = (typeof STAFF_SET_STATUSES)[number];

export function isStaffSetStatus(value: string): value is StaffSetStatus {
  return (STAFF_SET_STATUSES as readonly string[]).includes(value);
}

/** One staff step on an account; the rows are append-only. */
export interface UserStatusChange {
  readonly id: string;
  readonly userId: string;
  readonly fromStatus: StaffSetStatus;
  readonly toStatus: StaffSetStatus;
  /** Required for a suspension; staff read it, the person does not. */
  readonly reason: string | null;
  /** The staff member who took the step. */
  readonly changedBy: string;
  readonly createdAt: Date;
}
