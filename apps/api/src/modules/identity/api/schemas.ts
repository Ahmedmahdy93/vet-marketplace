import { LANGUAGES } from '@vet/i18n';
import { z } from 'zod';
import { STAFF_ROLES } from '../../../shared/auth/principal.js';
import { CONSENT_PURPOSES, VISITOR_ID_PATTERN } from '../domain/consent.js';
import { STAFF_SET_STATUSES } from '../domain/user.js';

const identifier = z.string().trim().min(3).max(254).meta({
  description: 'An email address, or a phone number such as 01012345678 or +201012345678.',
});
const password = z.string().min(8).max(128);

export const SignUpRequest = z.strictObject({
  identifier,
  password,
  name: z.string().trim().min(1).max(120).optional(),
  preferredLanguage: z.enum(LANGUAGES).optional(),
});

export const SignInRequest = z.strictObject({ identifier, password: z.string().min(1).max(128) });

export const RefreshRequest = z.strictObject({ refreshToken: z.string().min(20).max(200) });

const phone = z.string().trim().min(8).max(20).meta({
  description: 'A phone number such as 01012345678 or +201012345678.',
});

export const OtpRequest = z.strictObject({ phone });

const code = z
  .string()
  .regex(/^[0-9]{6}$/)
  .meta({ description: 'The six digits from the SMS or email.' });

export const OtpVerifyRequest = z.strictObject({ phone, code });

export const PasswordResetRequest = z.strictObject({ identifier });

export const PasswordResetConfirmRequest = z.strictObject({
  identifier,
  code,
  newPassword: password,
});

export const EraseAccountRequest = z.strictObject({
  password: z.string().min(1).max(128).optional().meta({
    description: 'The current password; required when the account has one.',
  }),
});

const consentChoice = {
  purpose: z.enum(CONSENT_PURPOSES),
  granted: z.boolean(),
  policyVersion: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .meta({ description: 'The version of the privacy notice the person saw.' }),
};

export const ConsentChoiceRequest = z.strictObject(consentChoice);

export const VisitorConsentRequest = z.strictObject({
  visitorId: z.string().regex(VISITOR_ID_PATTERN).meta({
    description:
      'The id the web app made for this device (8 to 64 URL-safe characters). Send it as X-Visitor-Id at sign-up and sign-in so the choice follows the person.',
  }),
  ...consentChoice,
});

export const ConsentsResponse = z
  .object({
    consents: z.array(
      z.object({
        purpose: z.enum(CONSENT_PURPOSES),
        granted: z.boolean(),
        policyVersion: z.string(),
        recordedAt: z.iso.datetime({ offset: true }),
      }),
    ),
  })
  .meta({ id: 'Consents' });

export const OtpRequestedResponse = z
  .object({
    resendAfterSeconds: z
      .number()
      .int()
      .meta({ description: 'Wait this long before asking for another code.' }),
    expiresInSeconds: z.number().int(),
  })
  .meta({ id: 'OtpRequested' });

export const ProviderSignInRequest = z.strictObject({
  idToken: z
    .string()
    .min(20)
    .max(8192)
    .meta({ description: 'The ID token (a JWT) the provider gave the client.' }),
  nonce: z.string().min(8).max(255).optional().meta({
    description: 'The nonce the client sent to the provider, if it sent one: raw, not hashed.',
  }),
  name: z.string().trim().min(1).max(120).optional().meta({
    description:
      'The name the provider shared with the client. Apple shares it once, on the first sign-in. Used for a new account only.',
  }),
});

export const UpdateProfileRequest = z.strictObject({
  name: z.string().trim().min(1).max(120).nullable().optional(),
  preferredLanguage: z.enum(LANGUAGES).optional(),
});

export const ChangePasswordRequest = z.strictObject({
  currentPassword: z.string().min(1).max(128),
  newPassword: password,
});

export const ProfileResponse = z
  .object({
    id: z.uuid(),
    email: z.string().nullable(),
    phone: z.string().nullable().meta({ description: 'E.164, such as +201012345678.' }),
    name: z.string().nullable(),
    preferredLanguage: z.enum(LANGUAGES),
    roles: z
      .array(z.enum(STAFF_ROLES))
      .meta({ description: 'Staff roles; empty for buyers and sellers.' }),
  })
  .meta({ id: 'Profile' });

export const SessionResponse = z
  .object({
    accessToken: z.string().meta({ description: 'Bearer token for about 15 minutes.' }),
    accessTokenExpiresAt: z.iso.datetime({ offset: true }),
    refreshToken: z.string().meta({ description: 'Single use: each refresh returns a new one.' }),
    refreshTokenExpiresAt: z.iso.datetime({ offset: true }),
    user: ProfileResponse,
  })
  .meta({ id: 'Session' });

export const UserIdsQuery = z.strictObject({
  ids: z
    .string()
    .meta({ description: 'Up to 100 user ids, comma-separated.' })
    .transform((value) => value.split(','))
    .pipe(z.array(z.uuid()).min(1).max(100)),
});

export const UserNameResponse = z
  .object({ id: z.uuid(), name: z.string().nullable() })
  .meta({ id: 'UserName', description: 'A display name, for staff screens.' });

export const UserNameListResponse = z.object({ users: z.array(UserNameResponse) });

export const UserIdParam = z.uuid();

const version = z
  .number()
  .int()
  .min(1)
  .meta({ description: 'The version you read; 409 when it changed since.' });

export const SuspendUserRequest = z.strictObject({
  version,
  reason: z.string().trim().min(1).max(500).meta({
    description: 'Why, for the staff who read the account later; the person does not see it.',
  }),
});

export const ReinstateUserRequest = z.strictObject({
  version,
  reason: z.string().trim().min(1).max(500).optional(),
});

export const UserStatusChangeResponse = z.object({
  fromStatus: z.enum(STAFF_SET_STATUSES),
  toStatus: z.enum(STAFF_SET_STATUSES),
  reason: z.string().nullable(),
  changedBy: z.uuid().meta({ description: 'The staff member; names from GET /v1/admin/users.' }),
  at: z.iso.datetime({ offset: true }),
});

export const AdminUserResponse = z
  .object({
    id: z.uuid(),
    name: z
      .string()
      .nullable()
      .meta({ description: 'The display name; null when they set none or were erased.' }),
    status: z.enum(['active', 'suspended', 'erased']).meta({
      description:
        "A suspended account cannot sign in or refresh its sessions; erased is the person's own step.",
    }),
    version: z.number().int(),
    staffRole: z.enum(STAFF_ROLES).nullable(),
    lastSeenAt: z.iso
      .datetime({ offset: true })
      .nullable()
      .meta({ description: 'When any of their sessions was last used.' }),
    statusChanges: z
      .array(UserStatusChangeResponse)
      .meta({ description: 'Every suspension and reinstatement, oldest first.' }),
  })
  .meta({
    id: 'AdminUser',
    description: 'An account as staff see it: never its email or phone number.',
  });
