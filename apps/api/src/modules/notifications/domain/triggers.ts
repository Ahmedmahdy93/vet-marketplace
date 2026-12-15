import { z } from 'zod';
import type { MessageValues } from './render.js';
import type { TemplateKey } from './template.js';

/** The events that send a message (spec: order messages join in Phase 7). */
export const NOTIFIED_EVENTS = [
  'sellers.SellerApproved',
  'sellers.SellerSuspended',
  'sellers.SellerReinstated',
  'sellers.SellerClosed',
  'organizations.BuyerVerified',
  'organizations.BuyerVerificationRejected',
  'offers.StockLow',
] as const;

/** What an event asks the module to send: the template, who to (a seller's team or an organization's owners) and the values the text uses. */
export interface Trigger {
  readonly templateKey: TemplateKey;
  readonly sellerId?: string;
  readonly organizationId?: string;
  /** Named per language from Catalog before rendering. */
  readonly productId?: string;
  readonly values: MessageValues;
}

const SellerPayload = z.object({ sellerId: z.uuid(), name: z.string().min(1) });
const SuspendedPayload = SellerPayload.extend({ reason: z.string().nullable().optional() });
const OrganizationPayload = z.object({ organizationId: z.uuid() });
const StockLowPayload = z.object({
  sellerId: z.uuid(),
  productId: z.uuid(),
  available: z.int().min(0),
  threshold: z.int().min(0),
});

const SELLER_TEMPLATES: Readonly<Record<string, TemplateKey>> = {
  'sellers.SellerApproved': 'seller_approved',
  'sellers.SellerSuspended': 'seller_suspended',
  'sellers.SellerReinstated': 'seller_reinstated',
  'sellers.SellerClosed': 'seller_closed',
};

const ORGANIZATION_TEMPLATES: Readonly<Record<string, TemplateKey>> = {
  'organizations.BuyerVerified': 'buyer_verified',
  'organizations.BuyerVerificationRejected': 'buyer_verification_rejected',
};

/** The trigger of an event, or undefined when the event is not one the module sends for or its payload is not what it should be. */
export function triggerOf(event: {
  readonly type: string;
  readonly payload: Record<string, unknown>;
}): Trigger | undefined {
  const sellerTemplate = SELLER_TEMPLATES[event.type];
  if (sellerTemplate !== undefined) {
    const parsed =
      sellerTemplate === 'seller_suspended'
        ? SuspendedPayload.safeParse(event.payload)
        : SellerPayload.safeParse(event.payload);
    if (!parsed.success) return undefined;
    const values: Record<string, string | number> = { storeName: parsed.data.name };
    if (sellerTemplate === 'seller_suspended') {
      values.reason = (parsed.data as z.infer<typeof SuspendedPayload>).reason ?? '';
    }
    return { templateKey: sellerTemplate, sellerId: parsed.data.sellerId, values };
  }
  const organizationTemplate = ORGANIZATION_TEMPLATES[event.type];
  if (organizationTemplate !== undefined) {
    const parsed = OrganizationPayload.safeParse(event.payload);
    if (!parsed.success) return undefined;
    return {
      templateKey: organizationTemplate,
      organizationId: parsed.data.organizationId,
      values: {},
    };
  }
  if (event.type === 'offers.StockLow') {
    const parsed = StockLowPayload.safeParse(event.payload);
    if (!parsed.success) return undefined;
    return {
      templateKey: 'stock_low',
      sellerId: parsed.data.sellerId,
      productId: parsed.data.productId,
      values: { available: parsed.data.available, threshold: parsed.data.threshold },
    };
  }
  return undefined;
}
