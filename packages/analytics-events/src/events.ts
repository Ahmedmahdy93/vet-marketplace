/**
 * The product analytics event catalog (architecture doc, "Analytics", "Events"). Names are
 * past-tense snake_case `object_action`, mirroring the domain events; properties are only ever
 * added, never renamed or removed. No event carries a person's name, phone number, email or
 * address, and none carries an amount: orders reach PostHog only as server events, so the
 * browser's catalog has no order event at all and sending one does not compile.
 */

/** Events the browser sends, only after the visitor accepted analytics. */
export interface ClientEvents {
  /** A search results page; the term went through `scrubSearchTerm` (null when it was dropped). */
  search_performed: {
    readonly term: string | null;
    readonly result_count: number;
    readonly page: number;
  };
  /** A product opened from a search results page; `position` counts from 1 across pages. */
  search_result_clicked: {
    readonly term: string | null;
    readonly product_id: string;
    readonly position: number;
  };
  /** A product page. Views are also counted before consent, by the anonymous beacon. */
  product_viewed: {
    readonly product_id: string;
  };
  cart_item_added: {
    readonly product_id: string;
    readonly offer_id: string;
    readonly quantity: number;
  };
  cart_item_removed: {
    readonly product_id: string;
    readonly offer_id: string;
  };
  /** The buyer pressed the button that places the orders; `checkout_completed` follows from the server. */
  checkout_started: {
    readonly organization_id: string;
    readonly seller_count: number;
    readonly line_count: number;
  };
}

/** Events only the API sends, after asking Identity whether the person accepted analytics. */
export interface ServerEvents {
  user_registered: {
    /** `password`, `google`, `apple` or `otp`. */
    readonly method: string;
    readonly platform: string;
    readonly language: string;
    readonly first_touch_source: string | null;
    readonly first_touch_medium: string | null;
    readonly first_touch_campaign: string | null;
    readonly first_touch_referrer_domain: string | null;
  };
  checkout_completed: {
    readonly checkout_id: string;
    readonly organization_id: string;
    readonly order_count: number;
    readonly line_count: number;
    /** One per store's order: `cod` or `instapay`. */
    readonly payment_methods: readonly string[];
  };
  quote_accepted: {
    readonly quote_id: string;
    readonly quote_request_id: string;
    readonly organization_id: string;
    readonly seller_id: string;
    readonly order_id: string;
    readonly payment_method: string;
    readonly line_count: number;
  };
}

export type ClientEventName = keyof ClientEvents;
export type ServerEventName = keyof ServerEvents;

export const CLIENT_EVENT_NAMES = [
  'search_performed',
  'search_result_clicked',
  'product_viewed',
  'cart_item_added',
  'cart_item_removed',
  'checkout_started',
] as const satisfies readonly ClientEventName[];

export const SERVER_EVENT_NAMES = [
  'user_registered',
  'checkout_completed',
  'quote_accepted',
] as const satisfies readonly ServerEventName[];

/** How the browser sends an event: an unknown name, or a server-only one, fails the build. */
export type Track = <Name extends ClientEventName>(
  event: Name,
  properties: ClientEvents[Name],
) => void;

export function isClientEventName(name: string): name is ClientEventName {
  return (CLIENT_EVENT_NAMES as readonly string[]).includes(name);
}

export function isServerEventName(name: string): name is ServerEventName {
  return (SERVER_EVENT_NAMES as readonly string[]).includes(name);
}
