import type { Language } from '@vet/i18n';
import type { StaffRole } from '../../../shared/auth/principal.js';
import type { User } from '../domain/user.js';

/** What the API shows a user about themselves. */
export interface Profile {
  readonly id: string;
  readonly email: string | null;
  readonly phone: string | null;
  readonly name: string | null;
  readonly preferredLanguage: Language;
  readonly roles: readonly StaffRole[];
}

export function profileOf(user: User, role: StaffRole | undefined): Profile {
  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    name: user.name,
    preferredLanguage: user.preferredLanguage,
    roles: role === undefined ? [] : [role],
  };
}
