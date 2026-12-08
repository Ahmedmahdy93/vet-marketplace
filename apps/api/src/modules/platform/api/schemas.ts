import { z } from 'zod';
import { FEATURE_SWITCH_KEYS, type FeatureSwitchKey } from '../domain/feature-switch.js';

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
