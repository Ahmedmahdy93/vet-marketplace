import { LANGUAGES } from '@vet/i18n';
import { z } from 'zod';
import { STAFF_ROLES } from '../../../shared/auth/principal.js';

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

export const OtpVerifyRequest = z.strictObject({
  phone,
  code: z
    .string()
    .regex(/^[0-9]{6}$/)
    .meta({ description: 'The six digits from the SMS.' }),
});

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
