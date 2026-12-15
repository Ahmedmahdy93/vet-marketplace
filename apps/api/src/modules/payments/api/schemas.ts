import { MoneyAmount } from '@vet/contracts';
import { z } from 'zod';
import { uploadKeyPattern } from '../../../shared/storage/upload-kinds.js';
import {
  CLOSED_REASONS,
  CONFIRMED_BY_KINDS,
  MAX_REASON_LENGTH,
  PAYMENT_ACTIONS,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PROOF_STATUSES,
  REFERENCE_PATTERN,
} from '../domain/payment.js';

export const OrganizationIdParam = z.uuid();
export const SellerIdParam = z.uuid();
export const OrderIdParam = z.uuid();
export const ProofIdParam = z.uuid();

const moment = z.iso.datetime({ offset: true });

const listFields = {
  status: z.enum(PAYMENT_STATUSES).optional(),
  method: z.enum(PAYMENT_METHODS).optional(),
  cursor: z.uuid().optional().meta({ description: 'The nextCursor of the previous page.' }),
  limit: z.coerce.number().int().min(1).max(200).default(50),
};

const proofSubmitted = z.stringbool().optional().meta({
  description: 'true: payments with a proof waiting for review; false: without one.',
});

export const BuyerPaymentListQuery = z.strictObject(listFields);

export const SellerPaymentListQuery = z.strictObject({ ...listFields, proofSubmitted });

export const StaffPaymentListQuery = z.strictObject({
  ...listFields,
  proofSubmitted,
  sellerId: z.uuid().optional(),
  organizationId: z.uuid().optional(),
  ownStock: z.stringbool().optional().meta({
    description: "true: the platform store's payments, which staff confirm; false: the sellers'.",
  }),
});

const version = z.int().min(1).meta({
  description: 'The version of the payment the caller read; a stale one answers 409.',
});

const reference = z.string().trim().regex(REFERENCE_PATTERN);

export const PaymentVersionRequest = z.strictObject({ version });

export const RefundRequest = z.strictObject({
  version,
  reference: reference.nullable().optional().meta({
    description: 'The reference of the transfer that gave the money back, up to 100 characters.',
  }),
});

export const ProofRejectionRequest = z.strictObject({
  reason: z.string().trim().min(1).max(MAX_REASON_LENGTH).meta({
    description: 'Why the proof does not show the money; the buyer reads it.',
  }),
});

export const ProofRequest = z.strictObject({
  reference: reference.nullable().optional().meta({
    description: "The InstaPay transfer's reference, up to 100 characters.",
  }),
  uploadKey: z.string().regex(uploadKeyPattern('payment_proof')).nullable().optional().meta({
    description:
      'A screenshot or PDF of the transfer: the key POST /v1/uploads gave for a payment_proof upload, once it is done.',
  }),
});

export const InstapayAccountRequest = z.strictObject({
  address: z.string().trim().min(1).max(80).nullable().meta({
    description:
      'The InstaPay payment address (name@instapay) or the mobile number registered with InstaPay; null turns InstaPay off.',
  }),
  version: z.int().min(0).meta({
    description: 'The version read; 0 when the seller never had an InstaPay account.',
  }),
});

export const PaymentProofResponse = z
  .strictObject({
    id: z.uuid(),
    reference: z.string().nullable(),
    file: z
      .strictObject({ contentType: z.string(), sizeBytes: z.int() })
      .nullable()
      .meta({ description: 'The uploaded file; read it through its file-url route.' }),
    status: z.enum(PROOF_STATUSES),
    rejectionReason: z.string().nullable(),
    reviewedAt: moment.nullable(),
    createdAt: moment,
  })
  .meta({ id: 'PaymentProof' });

export const PaymentResponse = z
  .strictObject({
    id: z.uuid(),
    orderId: z.uuid(),
    orderNumber: z.string(),
    checkoutId: z.uuid(),
    organizationId: z.uuid(),
    sellerId: z.uuid(),
    sellerIsPlatform: z.boolean().meta({
      description: "True for the platform's own store, whose payments staff confirm.",
    }),
    method: z.enum(PAYMENT_METHODS),
    amount: MoneyAmount.meta({ description: "The order's total due." }),
    status: z.enum(PAYMENT_STATUSES).meta({
      description:
        'pending until the money is in; confirmed; failed when the order ended before any money came in; refund_due when it ended after; refunded.',
    }),
    instapayAddress: z.string().nullable().meta({
      description: "Where to transfer an InstaPay order: the seller's address when it was placed.",
    }),
    confirmedAt: moment.nullable(),
    confirmedByKind: z.enum(CONFIRMED_BY_KINDS).nullable().meta({
      description:
        "seller or staff when a person confirmed; delivery when the order's delivery did (cash on delivery).",
    }),
    closedReason: z.enum(CLOSED_REASONS).nullable(),
    refundedAt: moment.nullable(),
    refundReference: z.string().nullable(),
    proofs: z.array(PaymentProofResponse).meta({ description: 'Oldest first.' }),
    nextActions: z.array(z.enum(PAYMENT_ACTIONS)).meta({
      description: 'What the reader may do now.',
    }),
    version: z.int(),
    createdAt: moment,
    updatedAt: moment,
  })
  .meta({ id: 'Payment' });

export const PaymentPageResponse = z
  .strictObject({
    items: z.array(PaymentResponse),
    nextCursor: z.uuid().nullable(),
  })
  .meta({ id: 'PaymentPage' });

export const ProofFileUrlResponse = z
  .strictObject({
    url: z.string().meta({ description: 'Valid until expiresAt; fetch it, do not store it.' }),
    expiresAt: moment,
  })
  .meta({ id: 'PaymentProofFileUrl' });

export const PaymentMethodsResponse = z
  .strictObject({
    cod: z.boolean().meta({ description: 'Every seller takes cash on delivery.' }),
    instapay: z
      .strictObject({
        address: z.string().nullable().meta({ description: 'Null while InstaPay is off.' }),
        version: z.int().meta({ description: '0 when the seller never had an InstaPay account.' }),
        updatedAt: moment.nullable(),
      })
      .meta({ id: 'InstapayAccount' }),
  })
  .meta({ id: 'PaymentMethods' });
