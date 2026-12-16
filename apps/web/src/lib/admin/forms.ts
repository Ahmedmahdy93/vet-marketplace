/**
 * Pure helpers for the staff screens: who may see them, their paths, the bodies their forms
 * send and the audit log's filters. Nothing here touches Next.js, so the unit tests cover it.
 */

/** Operations staff read the admin area and decide verifications; administrators also change things. */
export const isStaff = (roles: readonly string[]): boolean =>
  roles.includes('ops') || roles.includes('admin');

export const isAdmin = (roles: readonly string[]): boolean => roles.includes('admin');

export const adminPath = (sub = ''): string => `/admin${sub}`;

export const SETTING_FIELDS = [
  'defaultCommissionPercent',
  'promoMonths',
  'claimWindowDays',
  'settlementGraceDays',
  'orderAcceptHours',
  'settlementDueDays',
] as const;

export type SettingField = (typeof SETTING_FIELDS)[number];

/** The settings form's values as typed; the API parses and validates them. */
export type SettingsValues = Record<SettingField, string>;

const trimmed = (value: string | undefined): string => value?.trim() ?? '';

/**
 * A whole number from a text field. Anything else becomes NaN, which travels as JSON `null` and
 * makes the API answer 422 for that field, so the form shows the error under it.
 */
function wholeNumber(value: string | undefined): number {
  const text = trimmed(value);
  return /^\d{1,9}$/.test(text) ? Number(text) : Number.NaN;
}

/**
 * Sends every setting with the `version` the form was rendered with: the API changes only the
 * values that differ, records them in the audit log, and answers 409 when the version moved on.
 */
export function updateSettingsBody(values: Partial<SettingsValues>, version: number) {
  return {
    version,
    defaultCommissionPercent: trimmed(values.defaultCommissionPercent),
    promoMonths: wholeNumber(values.promoMonths),
    claimWindowDays: wholeNumber(values.claimWindowDays),
    settlementGraceDays: wholeNumber(values.settlementGraceDays),
    orderAcceptHours: wholeNumber(values.orderAcceptHours),
    settlementDueDays: wholeNumber(values.settlementDueDays),
  };
}

export const DECISIONS = ['verified', 'rejected'] as const;
export type Decision = (typeof DECISIONS)[number];

export const isDecision = (value: unknown): value is Decision =>
  typeof value === 'string' && (DECISIONS as readonly string[]).includes(value);

export interface DecisionValues {
  decision: string;
  reason: string;
}

/**
 * A missing or unknown decision counts as a rejection, which the API refuses without a reason:
 * nothing gets approved by accident.
 */
export function decisionBody(values: Partial<DecisionValues>) {
  const reason = trimmed(values.reason);
  return {
    decision: isDecision(values.decision) ? values.decision : 'rejected',
    ...(reason !== '' && { reason }),
  };
}

/** The entity types the audit log can be narrowed to; a new module adds its own here and to the messages. */
export const AUDIT_ENTITY_TYPES = [
  'platform.settings',
  'platform.feature_switch',
  'organizations.organization',
  'catalog.product',
  'catalog.category',
  'catalog.brand',
  'catalog.manufacturer',
  'catalog.species',
  'catalog.active_ingredient',
  'catalog.pack_unit',
  'sellers.seller',
  'search.stop_words',
  'search.synonym_group',
  'catalog.product_request',
  'offers.offer',
  'notifications.template',
  'notifications.delivery',
  'orders.order',
  'payments.payment',
  'payments.payment_proof',
  'payments.instapay_account',
  'commission.agreement',
  'commission.promo_period',
] as const;

export interface AuditFilter {
  readonly entityType?: string;
  readonly entityId?: string;
  readonly actorId?: string;
  /** The previous page's `nextCursor`. */
  readonly before?: string;
}

type Query = Record<string, string | string[] | undefined>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ENTITY_TYPE = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;

const first = (query: Query, key: string): string => {
  const value = query[key];
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
};

/**
 * The audit log's filters from the page's query string. A value the API would refuse (a malformed
 * id, an impossible type) is left out, so the page always renders; the form shows what applied.
 */
export function auditFilterFrom(query: Query): AuditFilter {
  const entityType = first(query, 'entityType');
  const entityId = first(query, 'entityId').slice(0, 200);
  const actorId = first(query, 'actorId');
  const before = first(query, 'before');
  return {
    ...(ENTITY_TYPE.test(entityType) && { entityType }),
    ...(entityId !== '' && { entityId }),
    ...(UUID.test(actorId) && { actorId: actorId.toLowerCase() }),
    ...(UUID.test(before) && { before: before.toLowerCase() }),
  };
}

/** The audit log page with `filter` applied; `before` asks for the page after that cursor. */
export function auditLogHref(filter: AuditFilter, before?: string): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...filter, before })) {
    if (value !== undefined) params.set(key, value);
  }
  const query = params.toString();
  return adminPath(`/audit-log${query === '' ? '' : `?${query}`}`);
}
