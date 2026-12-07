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
