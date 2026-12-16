import { PercentAmount } from '@vet/contracts';
import { z } from 'zod';
import { FEATURE_SWITCH_KEYS, type FeatureSwitchKey } from '../domain/feature-switch.js';
import { TAX_CATEGORIES } from '../domain/tax-rate.js';

const switchShape = {
  buyer_verification: z.boolean(),
  sms_otp: z.boolean(),
  quotes: z.boolean(),
  social_login: z.boolean(),
} satisfies Record<FeatureSwitchKey, z.ZodBoolean>;

/** What clients need: each switch and whether it is on. */
export const FeaturesResponse = z.object(switchShape).meta({
  id: 'Features',
  description: 'Each optional feature and whether it is on. Clients hide what is off.',
});

export const FeatureSwitchResponse = z
  .object({
    key: z.enum(FEATURE_SWITCH_KEYS),
    enabled: z.boolean(),
    description: z.string(),
    updatedAt: z.iso.datetime({ offset: true }),
    updatedBy: z.uuid().nullable().meta({ description: 'The staff user who last flipped it.' }),
  })
  .meta({ id: 'FeatureSwitch' });

export const FeatureSwitchListResponse = z.object({ switches: z.array(FeatureSwitchResponse) });

export const FeatureSwitchKeyParam = z.enum(FEATURE_SWITCH_KEYS);

export const SetFeatureSwitchRequest = z.strictObject({ enabled: z.boolean() });

export const RegionResponse = z
  .object({
    code: z.string().meta({ description: 'ISO 3166-2, such as EG-C for Cairo.' }),
    name: z.string().meta({ description: 'In the response language.' }),
  })
  .meta({ id: 'Region' });

export const RegionListResponse = z.object({ regions: z.array(RegionResponse) });

const AUDIT_NAME_PATTERN = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;

export const SettingsResponse = z
  .object({
    defaultCommissionPercent: PercentAmount,
    promoMonths: z
      .int()
      .min(0)
      .meta({ description: 'Commission-free months a new seller gets; 0 ends the promotion.' }),
    claimWindowDays: z
      .int()
      .min(1)
      .meta({ description: 'Days after delivery in which a buyer can open a defect claim.' }),
    settlementGraceDays: z
      .int()
      .min(0)
      .meta({ description: "Days after a settlement's due date before it counts as overdue." }),
    orderAcceptHours: z.int().min(1).max(168).meta({
      description:
        'Hours a seller has to accept or reject a new order before the orders desk flags it as late.',
    }),
    settlementDueDays: z.int().min(1).max(60).meta({
      description:
        "Days after a seller's monthly statement is issued by which it is to be paid: the statement's due date.",
    }),
    version: z
      .int()
      .min(1)
      .meta({ description: 'Send it back with a change; a stale one answers 409.' }),
    updatedAt: z.iso.datetime({ offset: true }),
    updatedBy: z.uuid().nullable().meta({ description: 'The admin who last changed a setting.' }),
  })
  .meta({
    id: 'Settings',
    description:
      'The platform settings, one typed value each. defaultCommissionPercent is the rate a new seller agreement starts from.',
  });

export const UpdateSettingsRequest = z
  .strictObject({
    version: z.int().min(1),
    defaultCommissionPercent: PercentAmount.optional(),
    promoMonths: z.int().min(0).max(120).optional(),
    claimWindowDays: z.int().min(1).max(365).optional(),
    settlementGraceDays: z.int().min(0).max(365).optional(),
    orderAcceptHours: z.int().min(1).max(168).optional(),
    settlementDueDays: z.int().min(1).max(60).optional(),
  })
  .meta({ description: 'The version the client read, and the settings to change.' });

export const AuditEntryResponse = z
  .object({
    id: z.uuid(),
    actorId: z.uuid().nullable().meta({
      description:
        'Who made the change; null when the system did. Names come from GET /v1/admin/users.',
    }),
    action: z.string().meta({ description: '<entity>.<verb>, such as settings.updated.' }),
    entityType: z.string().meta({ description: '<module>.<entity>, such as platform.settings.' }),
    entityId: z.string(),
    changedFields: z.array(z.string()),
    before: z.record(z.string(), z.unknown()).nullable().meta({
      description: 'The changed fields before the change; never personal values.',
    }),
    after: z.record(z.string(), z.unknown()).nullable(),
    requestId: z.string().nullable(),
    occurredAt: z.iso.datetime({ offset: true }),
  })
  .meta({ id: 'AuditEntry' });

export const AuditLogQuery = z.strictObject({
  entityType: z.string().regex(AUDIT_NAME_PATTERN).optional(),
  entityId: z.string().min(1).max(200).optional(),
  actorId: z.uuid().optional(),
  before: z.uuid().optional().meta({ description: "The previous page's nextCursor." }),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const AuditLogResponse = z.object({
  entries: z.array(AuditEntryResponse),
  nextCursor: z.uuid().nullable().meta({
    description: 'Send as `before` for older entries; null on the last page.',
  }),
});

export const LanguageResponse = z
  .object({
    code: z.string().meta({ description: 'The two-letter code, such as ar.' }),
    nativeName: z.string().meta({ description: 'The name of the language in itself.' }),
    direction: z.enum(['rtl', 'ltr']),
    isDefault: z.boolean(),
    requiredForPublish: z.boolean().meta({
      description: 'A product needs a translation in this language before it is published.',
    }),
  })
  .meta({ id: 'Language' });

export const LanguageListResponse = z.object({
  languages: z.array(LanguageResponse).meta({ description: 'Active languages, in display order.' }),
});

const TaxCategoryCode = z.enum(TAX_CATEGORIES).meta({
  description:
    'standard (14%), exempt (vaccines, drugs, most fodder) or reduced (5%, some equipment).',
});

export const TaxRateResponse = z
  .object({
    id: z.uuid(),
    taxCategory: TaxCategoryCode,
    vatPercent: PercentAmount,
    startsAt: z.iso.date().meta({ description: 'The first day the rate applies.' }),
    endsAt: z.iso
      .date()
      .nullable()
      .meta({ description: 'The first day it no longer applies; null for the current period.' }),
    createdAt: z.iso.datetime({ offset: true }),
    createdBy: z
      .uuid()
      .nullable()
      .meta({ description: 'The admin who added it; null for the launch rates.' }),
  })
  .meta({ id: 'TaxRate' });

export const TaxCategoryResponse = z
  .object({
    taxCategory: TaxCategoryCode,
    currentPercent: PercentAmount.nullable().meta({
      description: "Today's rate in Cairo; null before the category's first period.",
    }),
  })
  .meta({ id: 'TaxCategory' });

export const TaxRateListResponse = z.object({
  categories: z
    .array(TaxCategoryResponse)
    .meta({ description: 'Every tax category with its rate today.' }),
  rates: z.array(TaxRateResponse).meta({ description: 'Every period, by category then start.' }),
});

export const AddTaxRateRequest = z
  .strictObject({
    taxCategory: TaxCategoryCode,
    vatPercent: PercentAmount,
    startsAt: z.iso.date().meta({
      description:
        "The first day the rate applies; may be in the future. Must come after the category's current period began.",
    }),
  })
  .meta({
    description: 'A new rate period; the current period of the category ends the day before.',
  });
