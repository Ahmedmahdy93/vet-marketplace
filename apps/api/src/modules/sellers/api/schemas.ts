import { MoneyAmount } from '@vet/contracts';
import { LANGUAGES } from '@vet/i18n';
import { z } from 'zod';
import { INVITE_CODE_PATTERN } from '../application/invite-codes.js';
import {
  DELIVERY_MODES,
  MEMBER_ROLES,
  SCORE_MAX,
  SCORE_MIN,
  SELLER_STATUSES,
  STATUS_CHANGE_SOURCES,
} from '../domain/seller.js';

const name = z.string().trim().min(1).max(120).meta({ description: 'The store name buyers see.' });
const legalName = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .meta({ description: 'The registered business name, for the agreement and the invoices.' });
const commercialRegisterNumber = z.string().trim().min(1).max(60);
const taxNumber = z
  .string()
  .trim()
  .min(9)
  .max(11)
  .meta({ description: 'Nine digits, with or without dashes.' });
const vatRegisteredFrom = z.iso.date().nullable().meta({
  description: 'The day VAT registration took effect, YYYY-MM-DD; null while not VAT-registered.',
});
const regionCode = z
  .string()
  .regex(/^EG-[A-Z]{1,3}$/)
  .meta({ description: 'A governorate code from GET /v1/regions.' });
const city = z.string().trim().min(1).max(80);
const addressLine = z.string().trim().min(1).max(240);
const about = z.string().trim().min(1).max(2000).nullable().meta({
  description: 'About the seller, in whichever language it is written. Shown as written.',
});
const version = z
  .number()
  .int()
  .min(1)
  .meta({ description: 'The version you read; 409 when it changed since.' });

export const SellerIdParam = z.uuid();
export const UserIdParam = z.uuid();
export const InviteIdParam = z.uuid();

const profileFields = {
  name,
  legalName,
  commercialRegisterNumber,
  taxNumber,
  vatRegisteredFrom: vatRegisteredFrom.optional(),
  regionCode,
  city,
  addressLine,
  about: about.optional(),
  minOrderValue: MoneyAmount.optional(),
};

export const CreateSellerRequest = z.strictObject(profileFields);

export const AdminCreateSellerRequest = z.strictObject({
  ...profileFields,
  isPlatform: z.boolean().optional().meta({
    description: "The platform's own store, which sells own stock. There can be only one.",
  }),
});

export const UpdateSellerRequest = z.strictObject({
  name: name.optional(),
  legalName: legalName.optional(),
  commercialRegisterNumber: commercialRegisterNumber.optional(),
  taxNumber: taxNumber.optional(),
  vatRegisteredFrom: vatRegisteredFrom.optional(),
  regionCode: regionCode.optional(),
  city: city.optional(),
  addressLine: addressLine.optional(),
  about: about.optional().meta({ description: 'Null clears it.' }),
  minOrderValue: MoneyAmount.optional(),
  version,
});

export const DeliveryZoneInput = z.strictObject({
  regionCode,
  mode: z.enum(DELIVERY_MODES).meta({
    description: 'How the seller ships there: a courier company, or its own vehicles.',
  }),
  fee: MoneyAmount.default('0'),
});

export const ReplaceDeliveryZonesRequest = z.strictObject({
  zones: z.array(DeliveryZoneInput).max(50).meta({
    description: 'The whole list; a governorate left out is no longer served.',
  }),
  version,
});

export const DeliveryZoneResponse = z
  .object({
    regionCode: z.string(),
    mode: z.enum(DELIVERY_MODES),
    fee: MoneyAmount,
  })
  .meta({ id: 'DeliveryZone' });

export const SellerResponse = z
  .object({
    id: z.uuid(),
    name: z.string(),
    legalName: z.string(),
    commercialRegisterNumber: z.string(),
    taxNumber: z.string(),
    vatRegisteredFrom: z.string().nullable(),
    regionCode: z.string(),
    city: z.string(),
    addressLine: z.string(),
    about: z.string().nullable(),
    aboutLanguage: z.enum(LANGUAGES).nullable(),
    minOrderValue: MoneyAmount,
    score: z.number().int().meta({
      description: 'The staff-set score, 0 to 100, that ranks offers after stock and price.',
    }),
    status: z.enum(SELLER_STATUSES),
    isPlatform: z.boolean(),
    deliveryZones: z.array(DeliveryZoneResponse),
    role: z
      .enum(MEMBER_ROLES)
      .nullable()
      .meta({ description: 'Your role on the team; null when staff look at it.' }),
    version: z.number().int(),
    createdAt: z.iso.datetime({ offset: true }),
  })
  .meta({ id: 'Seller' });

export const SellerListResponse = z.object({ sellers: z.array(SellerResponse) });

export const SellerPageResponse = z.object({
  sellers: z.array(SellerResponse),
  nextCursor: z.string().nullable().meta({ description: 'Pass as cursor for the next page.' }),
});

export const AdminSellerListQuery = z.strictObject({
  status: z.enum(SELLER_STATUSES).optional(),
  q: z.string().trim().min(1).max(80).optional().meta({
    description: 'Part of the store name or the legal name.',
  }),
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const SellerStatusChangeResponse = z
  .object({
    fromStatus: z.enum(SELLER_STATUSES),
    toStatus: z.enum(SELLER_STATUSES),
    source: z.enum(STATUS_CHANGE_SOURCES).meta({
      description: 'Staff decided, or a settlement rule did.',
    }),
    reason: z.string().nullable(),
    at: z.iso.datetime({ offset: true }),
  })
  .meta({ id: 'SellerStatusChange' });

export const SellerStatusChangeListResponse = z.object({
  changes: z.array(SellerStatusChangeResponse).meta({ description: 'Every step, oldest first.' }),
});

export const SellerCommandRequest = z.strictObject({
  version,
  reason: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .optional()
    .meta({ description: 'Required for a suspension; the seller reads it.' }),
});

export const SetSellerScoreRequest = z.strictObject({
  score: z.number().int().min(SCORE_MIN).max(SCORE_MAX),
  version,
});

export const SellerMemberResponse = z
  .object({
    userId: z.uuid(),
    name: z
      .string()
      .nullable()
      .meta({ description: 'The display name from their profile; null when they set none.' }),
    role: z.enum(MEMBER_ROLES),
    joinedAt: z.iso.datetime({ offset: true }),
    isYou: z.boolean(),
  })
  .meta({ id: 'SellerMember' });

export const SellerMemberListResponse = z.object({ members: z.array(SellerMemberResponse) });

export const ChangeSellerMemberRoleRequest = z.strictObject({ role: z.enum(MEMBER_ROLES) });

export const CreateSellerInviteRequest = z.strictObject({
  role: z.enum(MEMBER_ROLES).default('member').meta({ description: 'The role the person gets.' }),
});

const inviteFields = {
  id: z.uuid(),
  role: z.enum(MEMBER_ROLES),
  createdAt: z.iso.datetime({ offset: true }),
  expiresAt: z.iso.datetime({ offset: true }),
};

export const SellerInviteResponse = z.object(inviteFields).meta({ id: 'SellerInvite' });

export const SellerInviteCreatedResponse = z
  .object({
    ...inviteFields,
    code: z.string().meta({
      description:
        'Shown once. Pass it to the person; after signing in they send it to POST /v1/seller-invites/accept.',
    }),
  })
  .meta({ id: 'SellerInviteCreated' });

export const SellerInviteListResponse = z.object({ invites: z.array(SellerInviteResponse) });

export const AcceptSellerInviteRequest = z.strictObject({
  code: z
    .string()
    .regex(INVITE_CODE_PATTERN)
    .meta({ description: 'The code the owner or staff passed on.' }),
});
