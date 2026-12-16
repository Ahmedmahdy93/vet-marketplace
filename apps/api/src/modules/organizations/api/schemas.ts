import { z } from 'zod';
import { uploadKeyPattern } from '../../../shared/storage/upload-kinds.js';
import { INVITE_CODE_PATTERN } from '../application/invite-codes.js';
import {
  BUYER_TYPES,
  MEMBER_ROLES,
  ORGANIZATION_STATUSES,
  VERIFICATION_DECISIONS,
  VERIFICATION_SOURCES,
  VERIFICATION_STATUSES,
} from '../domain/organization.js';
import { DOCUMENT_KINDS } from '../domain/verification-document.js';

const name = z.string().trim().min(1).max(160);
const taxNumber = z
  .string()
  .trim()
  .min(9)
  .max(11)
  .meta({ description: 'Nine digits, with or without dashes. Not for consumers.' });

export const OrganizationIdParam = z.uuid();
export const AddressIdParam = z.uuid();

export const CreateOrganizationRequest = z.strictObject({
  name,
  buyerType: z.enum(BUYER_TYPES),
  taxNumber: taxNumber.optional(),
});

export const UpdateOrganizationRequest = z.strictObject({
  name: name.optional(),
  taxNumber: taxNumber.nullable().optional().meta({ description: 'Null clears it.' }),
  version: z
    .number()
    .int()
    .min(1)
    .meta({ description: 'The version you read; 409 when it changed since.' }),
});

export const OrganizationResponse = z
  .object({
    id: z.uuid(),
    name: z.string(),
    buyerType: z.enum(BUYER_TYPES),
    taxNumber: z.string().nullable(),
    verificationStatus: z.enum(VERIFICATION_STATUSES),
    status: z.enum(ORGANIZATION_STATUSES).meta({
      description:
        'blocked: staff stopped it from checking out and asking for quotes; orders, payments and claims stay open.',
    }),
    blockedReason: z
      .string()
      .nullable()
      .meta({ description: "Staff's reason for the block in force; null while active." }),
    role: z.enum(MEMBER_ROLES).meta({ description: 'Your role in it.' }),
    version: z.number().int(),
    createdAt: z.iso.datetime({ offset: true }),
  })
  .meta({ id: 'Organization' });

export const OrganizationListResponse = z.object({ organizations: z.array(OrganizationResponse) });

export const AddressRequest = z.strictObject({
  label: z.string().trim().min(1).max(60).nullable().optional().meta({
    description: 'A name for the address, such as the branch.',
  }),
  regionCode: z
    .string()
    .regex(/^EG-[A-Z]{1,3}$/)
    .meta({ description: 'A governorate code from GET /v1/regions.' }),
  city: z.string().trim().min(1).max(80),
  addressLine: z.string().trim().min(1).max(240),
  contactName: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(8).max(20).meta({
    description: 'The contact phone, such as 01012345678.',
  }),
  isDefault: z.boolean().optional().meta({
    description: 'The first address is the default whatever this says.',
  }),
});

export const UpdateAddressRequest = AddressRequest.partial();

export const AddressResponse = z
  .object({
    id: z.uuid(),
    label: z.string().nullable(),
    regionCode: z.string(),
    city: z.string(),
    addressLine: z.string(),
    contactName: z.string(),
    phone: z.string().meta({ description: 'E.164.' }),
    isDefault: z.boolean(),
    createdAt: z.iso.datetime({ offset: true }),
  })
  .meta({ id: 'Address' });

export const AddressListResponse = z.object({ addresses: z.array(AddressResponse) });

export const UserIdParam = z.uuid();
export const InviteIdParam = z.uuid();

export const MemberResponse = z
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
  .meta({ id: 'Member' });

export const MemberListResponse = z.object({ members: z.array(MemberResponse) });

export const ChangeMemberRoleRequest = z.strictObject({ role: z.enum(MEMBER_ROLES) });

export const CreateInviteRequest = z.strictObject({
  role: z.enum(MEMBER_ROLES).default('member').meta({ description: 'The role the person gets.' }),
});

const inviteFields = {
  id: z.uuid(),
  role: z.enum(MEMBER_ROLES),
  createdAt: z.iso.datetime({ offset: true }),
  expiresAt: z.iso.datetime({ offset: true }),
};

export const InviteResponse = z.object(inviteFields).meta({ id: 'Invite' });

export const InviteCreatedResponse = z
  .object({
    ...inviteFields,
    code: z.string().meta({
      description:
        'Shown once. Pass it to the person; after signing in they send it to POST /v1/invites/accept.',
    }),
  })
  .meta({ id: 'InviteCreated' });

export const InviteListResponse = z.object({ invites: z.array(InviteResponse) });

export const AcceptInviteRequest = z.strictObject({
  code: z
    .string()
    .regex(INVITE_CODE_PATTERN)
    .meta({ description: 'The code the owner passed on.' }),
});

export const VerificationChangeResponse = z.object({
  fromStatus: z.enum(VERIFICATION_STATUSES),
  toStatus: z.enum(VERIFICATION_STATUSES),
  source: z.enum(VERIFICATION_SOURCES).meta({ description: 'The buyer asked, or staff decided.' }),
  reason: z.string().nullable().meta({ description: "Staff's reason for a rejection." }),
  at: z.iso.datetime({ offset: true }),
});

export const VerificationResponse = z
  .object({
    status: z.enum(VERIFICATION_STATUSES),
    changes: z.array(VerificationChangeResponse).meta({ description: 'Every step, oldest first.' }),
  })
  .meta({ id: 'Verification' });

export const DecideVerificationRequest = z.strictObject({
  decision: z.enum(VERIFICATION_DECISIONS),
  reason: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .optional()
    .meta({ description: 'Required for a rejection; the buyer sees it.' }),
});

export const PendingVerificationResponse = z
  .object({
    id: z.uuid(),
    name: z.string(),
    buyerType: z.enum(BUYER_TYPES),
    taxNumber: z.string().nullable(),
    submittedAt: z.iso.datetime({ offset: true }),
    documentCount: z.number().int(),
  })
  .meta({ id: 'PendingVerification' });

export const PendingVerificationListResponse = z.object({
  organizations: z.array(PendingVerificationResponse),
});

export const DocumentIdParam = z.uuid();

export const AttachDocumentRequest = z.strictObject({
  kind: z.enum(DOCUMENT_KINDS),
  uploadKey: z
    .string()
    .regex(uploadKeyPattern('verification_document'))
    .meta({ description: 'The key from POST /v1/uploads with kind verification_document.' }),
});

export const DocumentResponse = z
  .object({
    id: z.uuid(),
    kind: z.enum(DOCUMENT_KINDS),
    contentType: z.string(),
    sizeBytes: z.number().int(),
    createdAt: z.iso.datetime({ offset: true }),
  })
  .meta({ id: 'VerificationDocument' });

export const DocumentListResponse = z.object({ documents: z.array(DocumentResponse) });

export const DownloadUrlResponse = z
  .object({
    url: z.string().meta({ description: 'Valid until expiresAt; fetch it, do not store it.' }),
    expiresAt: z.iso.datetime({ offset: true }),
  })
  .meta({ id: 'DownloadUrl' });

export const AdminOrganizationListQuery = z.strictObject({
  q: z.string().trim().min(1).max(80).optional().meta({
    description: 'Part of the name, or the whole tax number.',
  }),
  buyerType: z.enum(BUYER_TYPES).optional(),
  verificationStatus: z.enum(VERIFICATION_STATUSES).optional(),
  status: z.enum(ORGANIZATION_STATUSES).optional(),
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const AdminOrganizationSummaryResponse = z
  .object({
    id: z.uuid(),
    name: z.string(),
    buyerType: z.enum(BUYER_TYPES),
    taxNumber: z.string().nullable(),
    verificationStatus: z.enum(VERIFICATION_STATUSES),
    status: z.enum(ORGANIZATION_STATUSES),
    memberCount: z.number().int(),
    createdAt: z.iso.datetime({ offset: true }),
  })
  .meta({ id: 'AdminOrganizationSummary' });

export const AdminOrganizationPageResponse = z
  .object({
    organizations: z.array(AdminOrganizationSummaryResponse),
    nextCursor: z.string().nullable().meta({ description: 'Pass as cursor for the next page.' }),
  })
  .meta({ id: 'AdminOrganizationPage' });

export const OrganizationStatusChangeResponse = z.object({
  fromStatus: z.enum(ORGANIZATION_STATUSES),
  toStatus: z.enum(ORGANIZATION_STATUSES),
  reason: z.string().nullable(),
  changedBy: z.uuid().meta({ description: 'The staff member; names from GET /v1/admin/users.' }),
  at: z.iso.datetime({ offset: true }),
});

export const AdminMemberResponse = z.object({
  userId: z.uuid(),
  name: z.string().nullable(),
  role: z.enum(MEMBER_ROLES),
  joinedAt: z.iso.datetime({ offset: true }),
  accountStatus: z.enum(['active', 'suspended']).nullable().meta({
    description: 'Whether the account may sign in; GET /v1/admin/users/{userId} tells more.',
  }),
});

export const AdminOrganizationResponse = z
  .object({
    id: z.uuid(),
    name: z.string(),
    buyerType: z.enum(BUYER_TYPES),
    taxNumber: z.string().nullable(),
    verificationStatus: z.enum(VERIFICATION_STATUSES),
    status: z.enum(ORGANIZATION_STATUSES),
    blockedReason: z.string().nullable(),
    version: z.number().int(),
    createdAt: z.iso.datetime({ offset: true }),
    documentCount: z.number().int().meta({ description: 'Verification documents attached.' }),
    members: z.array(AdminMemberResponse),
    addresses: z.array(AddressResponse),
    verificationChanges: z.array(VerificationChangeResponse).meta({ description: 'Oldest first.' }),
    statusChanges: z
      .array(OrganizationStatusChangeResponse)
      .meta({ description: 'Every block and unblock, oldest first.' }),
  })
  .meta({ id: 'AdminOrganization' });

const version = z
  .number()
  .int()
  .min(1)
  .meta({ description: 'The version you read; 409 when it changed since.' });

export const BlockOrganizationRequest = z.strictObject({
  version,
  reason: z.string().trim().min(1).max(500).meta({
    description: "Why; the organization's members read it.",
  }),
});

export const UnblockOrganizationRequest = z.strictObject({
  version,
  reason: z.string().trim().min(1).max(500).optional().meta({ description: 'For staff only.' }),
});
