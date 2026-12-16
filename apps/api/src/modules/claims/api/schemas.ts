import { MoneyAmount } from '@vet/contracts';
import { z } from 'zod';
import { uploadKeyPattern } from '../../../shared/storage/upload-kinds.js';
import {
  ACTOR_KINDS,
  CLAIM_ACTIONS,
  CLAIM_KINDS,
  CLAIM_STATUSES,
  MAX_DESCRIPTION_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_PHOTOS,
  RESOLUTIONS,
  RESOLVER_KINDS,
} from '../domain/claim.js';

export const OrganizationIdParam = z.uuid();
export const SellerIdParam = z.uuid();
export const OrderIdParam = z.uuid();
export const ClaimIdParam = z.uuid();
export const PhotoIdParam = z.uuid();

const moment = z.iso.datetime({ offset: true });

const page = {
  cursor: z.uuid().optional().meta({ description: 'The nextCursor of the previous page.' }),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

const status = z.enum(CLAIM_STATUSES).optional().meta({
  description:
    'open: waiting for the store; resolved: answered, the buyer may still dispute; disputed: with staff; closed: decided for good (an answer whose dispute time passed counts as closed).',
});

export const BuyerClaimListQuery = z.strictObject({
  status,
  orderId: z.uuid().optional().meta({ description: "One order's claims." }),
  ...page,
});

export const SellerClaimListQuery = z.strictObject({ status, ...page });

export const StaffClaimListQuery = z.strictObject({
  status,
  sellerId: z.uuid().optional(),
  organizationId: z.uuid().optional(),
  unanswered: z.stringbool().optional().meta({
    description: 'true: open claims the store did not answer in its time.',
  }),
  ...page,
});

const version = z.int().min(1).meta({
  description: 'The version the caller read; a stale one answers 409 common.version_conflict.',
});

const note = z.string().trim().min(1).max(MAX_NOTE_LENGTH);

export const OpenClaimRequest = z.strictObject({
  orderLineId: z.uuid().meta({ description: 'The line of the order the packs came on.' }),
  kind: z.enum(CLAIM_KINDS),
  quantity: z.int().min(1).max(100_000).meta({ description: 'Faulty packs of the line.' }),
  description: z.string().trim().min(1).max(MAX_DESCRIPTION_LENGTH).meta({
    description: "What is wrong, in the buyer's words; kept in the language it is written in.",
  }),
  photos: z
    .array(z.string().regex(uploadKeyPattern('claim_photo')))
    .min(1)
    .max(MAX_PHOTOS)
    .meta({
      description:
        'The keys POST /v1/uploads gave for claim_photo uploads, once they are done: at least one picture of the packs.',
    }),
});

export const ClaimVersionRequest = z.strictObject({ version });

export const ClaimDisputeRequest = z.strictObject({
  version,
  reason: note.meta({ description: 'Why the buyer disagrees, for staff and the store to read.' }),
});

const refund = MoneyAmount.meta({
  description: 'Pounds the store gives back: at most the packs claimed at the price paid.',
});

/** The store's answer: a note is optional, except the reason of a rejection. */
export const ClaimResolveRequest = z
  .discriminatedUnion('resolution', [
    z.strictObject({
      version,
      resolution: z.literal('refund'),
      refundAmount: refund,
      note: note.nullable().optional(),
    }),
    z.strictObject({
      version,
      resolution: z.literal('replace'),
      note: note.nullable().optional(),
    }),
    z.strictObject({
      version,
      resolution: z.literal('rejected'),
      note: note.meta({ description: 'Why the claim is rejected, for the buyer to read.' }),
    }),
  ])
  .meta({ id: 'ClaimAnswer' });

/** Staff's decision always says why. */
export const ClaimDecisionRequest = z
  .discriminatedUnion('resolution', [
    z.strictObject({ version, resolution: z.literal('refund'), refundAmount: refund, note }),
    z.strictObject({ version, resolution: z.literal('replace'), note }),
    z.strictObject({ version, resolution: z.literal('rejected'), note }),
  ])
  .meta({ id: 'ClaimDecision' });

const language = z.string().meta({ description: 'The language the text was written in.' });

export const ClaimLineResponse = z
  .strictObject({
    productName: z.string().nullable().meta({
      description:
        "In the response's language when the order has it, else another language it has.",
    }),
    itemCode: z.string().nullable(),
    packQuantity: z.int().nullable(),
    packUnit: z.string().nullable(),
    quantity: z.int().meta({ description: 'Packs delivered on the line.' }),
  })
  .meta({ id: 'ClaimLine' });

export const ClaimResponse = z
  .strictObject({
    id: z.uuid(),
    number: z.string().meta({ description: 'What people quote on the phone, from 1001.' }),
    status: z.enum(CLAIM_STATUSES),
    kind: z.enum(CLAIM_KINDS),
    quantity: z.int(),
    description: z.string(),
    descriptionLanguage: language,
    organizationId: z.uuid(),
    organizationName: z.string(),
    sellerId: z.uuid(),
    sellerName: z.string(),
    orderId: z.uuid(),
    orderNumber: z.string(),
    orderLineId: z.uuid(),
    productId: z.uuid(),
    line: ClaimLineResponse.nullable(),
    unitPrice: MoneyAmount.meta({ description: 'The price paid per pack.' }),
    resolution: z.enum(RESOLUTIONS).nullable().meta({ description: 'The latest answer.' }),
    refundAmount: MoneyAmount.nullable(),
    resolutionNote: z.string().nullable().meta({
      description: 'The words with the answer: the reason of a rejection, else a note.',
    }),
    resolutionNoteLanguage: language.nullable(),
    resolvedBy: z.enum(RESOLVER_KINDS).nullable().meta({
      description: "seller: the store's answer; staff: the platform decided.",
    }),
    resolvedAt: moment.nullable(),
    disputeReason: z.string().nullable(),
    disputeReasonLanguage: language.nullable(),
    disputedAt: moment.nullable(),
    answerBy: moment.meta({
      description: "When the store's time to answer ends; the buyer may ask staff after it.",
    }),
    disputeBy: moment.nullable().meta({
      description: "When the buyer's time to dispute the latest answer ends.",
    }),
    closedAt: moment.nullable(),
    version: z.int(),
    createdAt: moment,
    updatedAt: moment,
  })
  .meta({ id: 'Claim' });

export const ClaimPageResponse = z
  .strictObject({ items: z.array(ClaimResponse), nextCursor: z.uuid().nullable() })
  .meta({ id: 'ClaimPage' });

export const ClaimPhotoResponse = z
  .strictObject({
    id: z.uuid(),
    contentType: z.string(),
    sizeBytes: z.int(),
    createdAt: moment,
  })
  .meta({ id: 'ClaimPhoto', description: 'Read the file through its file-url route.' });

export const ClaimStepResponse = z
  .strictObject({
    fromStatus: z.enum(CLAIM_STATUSES).nullable(),
    toStatus: z.enum(CLAIM_STATUSES),
    actorKind: z.enum(ACTOR_KINDS).meta({
      description: "buyer, seller (the store's team), staff, or system (an answer that stood).",
    }),
    resolution: z.enum(RESOLUTIONS).nullable().meta({ description: 'The answer this step gave.' }),
    refundAmount: MoneyAmount.nullable(),
    note: z.string().nullable(),
    noteLanguage: language.nullable(),
    createdAt: moment,
  })
  .meta({ id: 'ClaimStep' });

export const ClaimDetailResponse = z
  .strictObject({
    claim: ClaimResponse,
    refundCeiling: MoneyAmount.meta({
      description: 'The most a refund may be: the packs claimed at the price paid.',
    }),
    photos: z.array(ClaimPhotoResponse),
    history: z.array(ClaimStepResponse).meta({ description: 'Every step, oldest first.' }),
    actions: z.array(z.enum(CLAIM_ACTIONS)).meta({
      description:
        'What the reader may do now: withdraw and dispute (the buyer), resolve (the store), decide (staff).',
    }),
  })
  .meta({ id: 'ClaimDetail' });

export const ClaimPhotoUrlResponse = z
  .strictObject({
    url: z.string().meta({ description: 'Valid until expiresAt; fetch it, do not store it.' }),
    expiresAt: moment,
  })
  .meta({ id: 'ClaimPhotoUrl' });
