import { ArrowRight } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import type { components } from '@/lib/api/schema';
import { isOrderStatus, isPaymentStatus, isProofStatus } from '@/lib/orders/forms';

type AuditEntry = components['schemas']['AuditEntry'];

/** Actions and entity types the messages have words for; anything newer shows its raw name. */
const ACTION_KEYS: Record<
  string,
  | 'settingsUpdated'
  | 'featureToggled'
  | 'verificationDecided'
  | 'productCreated'
  | 'productUpdated'
  | 'productPublished'
  | 'productUnpublished'
  | 'productDeleted'
  | 'sellerCreated'
  | 'sellerUpdated'
  | 'sellerZonesReplaced'
  | 'sellerApproved'
  | 'sellerSuspended'
  | 'sellerReinstated'
  | 'sellerClosed'
  | 'sellerScored'
  | 'sellerMemberJoined'
  | 'sellerMemberRoleChanged'
  | 'sellerMemberRemoved'
  | 'stopWordsReplaced'
  | 'synonymsCreated'
  | 'synonymsDeleted'
  | 'productMerged'
  | 'duplicatesDismissed'
  | 'duplicatesRestored'
  | 'requestApproved'
  | 'requestRejected'
  | 'stockReceived'
  | 'templateUpdated'
  | 'testMessageSent'
  | 'proofRejected'
  | 'instapaySet'
  | 'instapayTurnedOff'
  | 'agreementSet'
  | 'agreementEnded'
  | 'promoSet'
  | 'promoEnded'
  | 'claimResolved'
  | 'claimDisputed'
  | 'claimDecided'
  | 'claimWithdrawn'
  | 'claimClosed'
  | 'settlementPaymentRecorded'
  | 'settlementPaymentReversed'
  | 'settlementOverdue'
  | 'adjustmentRecorded'
  | 'organizationBlocked'
  | 'organizationUnblocked'
  | 'userSuspended'
  | 'userReinstated'
  | 'taxRateAdded'
> = {
  'settings.updated': 'settingsUpdated',
  'feature_switch.toggled': 'featureToggled',
  'organization.verification_decided': 'verificationDecided',
  'product.created': 'productCreated',
  'product.updated': 'productUpdated',
  'product.published': 'productPublished',
  'product.unpublished': 'productUnpublished',
  'product.deleted': 'productDeleted',
  'seller.created': 'sellerCreated',
  'seller.updated': 'sellerUpdated',
  'seller.delivery_zones_replaced': 'sellerZonesReplaced',
  'seller.approved': 'sellerApproved',
  'seller.suspended': 'sellerSuspended',
  'seller.reinstated': 'sellerReinstated',
  'seller.closed': 'sellerClosed',
  'seller.scored': 'sellerScored',
  'seller.member_joined': 'sellerMemberJoined',
  'seller.member_role_changed': 'sellerMemberRoleChanged',
  'seller.member_removed': 'sellerMemberRemoved',
  'stop_words.replaced': 'stopWordsReplaced',
  'synonyms.created': 'synonymsCreated',
  'synonyms.deleted': 'synonymsDeleted',
  'product.merged': 'productMerged',
  'duplicates.dismissed': 'duplicatesDismissed',
  'duplicates.restored': 'duplicatesRestored',
  'product_request.approved': 'requestApproved',
  'product_request.rejected': 'requestRejected',
  'stock.received': 'stockReceived',
  'template.updated': 'templateUpdated',
  'test_message.sent': 'testMessageSent',
  'payment_proof.rejected': 'proofRejected',
  'instapay_account.set': 'instapaySet',
  'instapay_account.turned_off': 'instapayTurnedOff',
  'agreement.set': 'agreementSet',
  'agreement.ended': 'agreementEnded',
  'promo_period.set': 'promoSet',
  'promo_period.ended': 'promoEnded',
  'claim.resolved': 'claimResolved',
  'claim.disputed': 'claimDisputed',
  'claim.decided': 'claimDecided',
  'claim.withdrawn': 'claimWithdrawn',
  'claim.closed': 'claimClosed',
  'settlement.payment_recorded': 'settlementPaymentRecorded',
  'settlement.payment_reversed': 'settlementPaymentReversed',
  'settlement.overdue': 'settlementOverdue',
  'adjustment.recorded': 'adjustmentRecorded',
  'organization.blocked': 'organizationBlocked',
  'organization.unblocked': 'organizationUnblocked',
  'user.suspended': 'userSuspended',
  'user.reinstated': 'userReinstated',
  'tax_rate.added': 'taxRateAdded',
};

type EntityKey =
  | 'settings'
  | 'featureSwitch'
  | 'organization'
  | 'product'
  | 'category'
  | 'brand'
  | 'manufacturer'
  | 'species'
  | 'activeIngredient'
  | 'packUnit'
  | 'seller'
  | 'stopWords'
  | 'synonymGroup'
  | 'productRequest'
  | 'offer'
  | 'template'
  | 'delivery'
  | 'order'
  | 'payment'
  | 'paymentProof'
  | 'instapayAccount'
  | 'commissionAgreement'
  | 'promoPeriod'
  | 'claim'
  | 'statement'
  | 'adjustment'
  | 'user'
  | 'taxRate';

const ENTITY_KEYS: Record<string, EntityKey> = {
  'platform.settings': 'settings',
  'platform.feature_switch': 'featureSwitch',
  'organizations.organization': 'organization',
  'catalog.product': 'product',
  'catalog.category': 'category',
  'catalog.brand': 'brand',
  'catalog.manufacturer': 'manufacturer',
  'catalog.species': 'species',
  'catalog.active_ingredient': 'activeIngredient',
  'catalog.pack_unit': 'packUnit',
  'sellers.seller': 'seller',
  'search.stop_words': 'stopWords',
  'search.synonym_group': 'synonymGroup',
  'catalog.product_request': 'productRequest',
  'offers.offer': 'offer',
  'notifications.template': 'template',
  'notifications.delivery': 'delivery',
  'orders.order': 'order',
  'payments.payment': 'payment',
  'payments.payment_proof': 'paymentProof',
  'payments.instapay_account': 'instapayAccount',
  'commission.agreement': 'commissionAgreement',
  'commission.promo_period': 'promoPeriod',
  'claims.claim': 'claim',
  'commission.settlement_statement': 'statement',
  'commission.statement_adjustment': 'adjustment',
  'identity.user': 'user',
  'platform.tax_rate': 'taxRate',
};

/** A catalog term's action: `<term>.created|updated|deleted`, worded with the term's kind. */
const TERM_ACTION =
  /^(category|brand|manufacturer|species|active_ingredient|pack_unit)\.(created|updated|deleted)$/;

/** A step on an order (`order.<status>`) or on a payment (`payment.<status>`), worded with the status. */
const ORDER_ACTION =
  /^order\.(accepted|rejected|shipped|delivered|delivery_failed|cancelled|closed)$/;
const PAYMENT_ACTION = /^payment\.(confirmed|failed|refund_due|refunded)$/;

const FIELD_KEYS = [
  'enabled',
  'verificationStatus',
  'defaultCommissionPercent',
  'promoMonths',
  'claimWindowDays',
  'settlementGraceDays',
  'orderAcceptHours',
  'settlementDueDays',
  'status',
  'barcode',
  'categoryId',
  'brandId',
  'manufacturerId',
  'packQuantity',
  'packUnitCode',
  'dispensingClass',
  'storageClass',
  'taxCategory',
  'speciesCodes',
  'ingredients',
  'images',
  'code',
  'parentId',
  'position',
  'name',
  'legalName',
  'commercialRegisterNumber',
  'taxNumber',
  'vatRegisteredFrom',
  'regionCode',
  'city',
  'addressLine',
  'about',
  'minOrderValue',
  'score',
  'isPlatform',
  'deliveryZones',
  'members',
  'language',
  'words',
  'mergedFrom',
  'mergedIntoId',
  'dismissedDuplicate',
  'productId',
  'onHand',
  'averageCost',
  'description',
  'channels',
  'userId',
  'languageCode',
  'requestedAt',
  'reason',
  'shipment',
  'courierName',
  'trackingNumber',
  'refundReference',
  'address',
  'commissionPercent',
  'startsAt',
  'endsAt',
  'resolution',
  'refundAmount',
  'note',
  'paidTotal',
  'balance',
  'paymentId',
  'amount',
  'method',
  'reference',
  'receivedOn',
  'overdueAt',
  'dueDate',
  'sellerId',
  'kind',
  'vatPercent',
] as const;
type FieldKey = (typeof FIELD_KEYS)[number];
const isFieldKey = (field: string): field is FieldKey =>
  (FIELD_KEYS as readonly string[]).includes(field);

const STATUSES = ['unverified', 'pending', 'verified', 'rejected'] as const;
type Status = (typeof STATUSES)[number];
const isStatus = (value: unknown): value is Status =>
  typeof value === 'string' && (STATUSES as readonly string[]).includes(value);

const SELLER_STATUSES = ['pending', 'active', 'suspended', 'closed'] as const;
type SellerStatus = (typeof SELLER_STATUSES)[number];
const isSellerStatus = (value: unknown): value is SellerStatus =>
  typeof value === 'string' && (SELLER_STATUSES as readonly string[]).includes(value);

const REQUEST_STATUSES = ['open', 'approved', 'rejected', 'withdrawn'] as const;
type RequestStatus = (typeof REQUEST_STATUSES)[number];
const isRequestStatus = (value: unknown): value is RequestStatus =>
  typeof value === 'string' && (REQUEST_STATUSES as readonly string[]).includes(value);

const CLAIM_STATUSES = ['open', 'resolved', 'disputed', 'closed', 'withdrawn'] as const;
type ClaimStatus = (typeof CLAIM_STATUSES)[number];
const isClaimStatus = (value: unknown): value is ClaimStatus =>
  typeof value === 'string' && (CLAIM_STATUSES as readonly string[]).includes(value);

const RESOLUTIONS = ['refund', 'replace', 'rejected'] as const;
type Resolution = (typeof RESOLUTIONS)[number];
const isResolution = (value: unknown): value is Resolution =>
  typeof value === 'string' && (RESOLUTIONS as readonly string[]).includes(value);

const STATEMENT_STATUSES = ['open', 'settled'] as const;
type StatementStatus = (typeof STATEMENT_STATUSES)[number];
const isStatementStatus = (value: unknown): value is StatementStatus =>
  typeof value === 'string' && (STATEMENT_STATUSES as readonly string[]).includes(value);

const BUYER_STATUSES = ['active', 'blocked'] as const;
type BuyerStatus = (typeof BUYER_STATUSES)[number];
const isBuyerStatus = (value: unknown): value is BuyerStatus =>
  typeof value === 'string' && (BUYER_STATUSES as readonly string[]).includes(value);

const ACCOUNT_STATUSES = ['active', 'suspended', 'erased'] as const;
type AccountStatus = (typeof ACCOUNT_STATUSES)[number];
const isAccountStatus = (value: unknown): value is AccountStatus =>
  typeof value === 'string' && (ACCOUNT_STATUSES as readonly string[]).includes(value);

const SETTLEMENT_METHODS = ['bank_transfer', 'instapay', 'cash'] as const;
type SettlementMethod = (typeof SETTLEMENT_METHODS)[number];
const isSettlementMethod = (value: unknown): value is SettlementMethod =>
  typeof value === 'string' && (SETTLEMENT_METHODS as readonly string[]).includes(value);

const ADJUSTMENT_KINDS = ['claim_refund', 'correction', 'carried_credit'] as const;
type AdjustmentKind = (typeof ADJUSTMENT_KINDS)[number];
const isAdjustmentKind = (value: unknown): value is AdjustmentKind =>
  typeof value === 'string' && (ADJUSTMENT_KINDS as readonly string[]).includes(value);

const TAX_CATEGORIES = ['standard', 'exempt', 'reduced'] as const;
type TaxCategory = (typeof TAX_CATEGORIES)[number];
const isTaxCategory = (value: unknown): value is TaxCategory =>
  typeof value === 'string' && (TAX_CATEGORIES as readonly string[]).includes(value);

/**
 * Values an entry keeps beside its changed fields: why, the courier's details, a claim's answer,
 * the payment behind a statement's new balance and what a correction was.
 */
const NOTE_FIELDS = [
  'reason',
  'note',
  'courierName',
  'trackingNumber',
  'categoryId',
  'amount',
  'method',
  'reference',
  'receivedOn',
  'balance',
  'dueDate',
  'kind',
  'sellerId',
] as const;

const valueOf = (record: AuditEntry['before'], field: string): unknown => record?.[field];

/** Whether either side of a change holds the field: a change named only by its notes has none. */
const isRecorded = (entry: AuditEntry, field: string): boolean =>
  valueOf(entry.before, field) !== undefined || valueOf(entry.after, field) !== undefined;

const TIME_FIELDS: readonly string[] = [
  'startsAt',
  'endsAt',
  'requestedAt',
  'overdueAt',
  'dueDate',
  'receivedOn',
];
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T/;
/** A calendar day (`yyyy-mm-dd`), such as a due date or the day a payment came in. */
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONEY_FIELDS: readonly string[] = [
  'averageCost',
  'refundAmount',
  'paidTotal',
  'balance',
  'amount',
];
const PERCENT_FIELDS: readonly string[] = [
  'defaultCommissionPercent',
  'commissionPercent',
  'vatPercent',
];
const TEXT_FIELDS: readonly string[] = ['reason', 'note', 'reference'];

/** A status in the words of the entity it belongs to; undefined for one without words. */
function useStatusWords(): (entityType: string, value: unknown) => string | undefined {
  const statuses = useTranslations('organizations.statuses');
  const sellerStatuses = useTranslations('admin.sellers.statuses');
  const requestStatuses = useTranslations('seller.requests.statuses');
  const orderStatuses = useTranslations('buyer.orderStatuses');
  const paymentStatuses = useTranslations('buyer.paymentStatuses');
  const proofStatuses = useTranslations('buyer.proofStatuses');
  const claimStatuses = useTranslations('claims.statuses');
  const statementStatuses = useTranslations('statements.statuses');
  const buyerStatuses = useTranslations('admin.buyers.statuses');
  const accountStatuses = useTranslations('admin.accounts.statuses');
  return (entityType, value) => {
    switch (entityType) {
      case 'orders.order':
        return isOrderStatus(value) ? orderStatuses(value) : undefined;
      case 'payments.payment':
        return isPaymentStatus(value) ? paymentStatuses(value) : undefined;
      case 'payments.payment_proof':
        return isProofStatus(value) ? proofStatuses(value) : undefined;
      case 'claims.claim':
        return isClaimStatus(value) ? claimStatuses(value) : undefined;
      case 'commission.settlement_statement':
        return isStatementStatus(value) ? statementStatuses(value) : undefined;
      case 'organizations.organization':
        if (isBuyerStatus(value)) return buyerStatuses(value);
        return isStatus(value) ? statuses(value) : undefined;
      case 'identity.user':
        return isAccountStatus(value) ? accountStatuses(value) : undefined;
      default:
        if (isSellerStatus(value)) return sellerStatuses(value);
        return isRequestStatus(value) ? requestStatuses(value) : undefined;
    }
  };
}

/** One value of a change, in words where the field has them; statuses by the entity they belong to. */
function Value({
  field,
  value,
  entityType,
}: {
  field: string;
  value: unknown;
  entityType: string;
}) {
  const t = useTranslations('admin.auditLog');
  const statusWords = useStatusWords();
  const verificationStatuses = useTranslations('organizations.statuses');
  const resolutions = useTranslations('claims.resolutions');
  const methods = useTranslations('statements.payments.methods');
  const adjustmentKinds = useTranslations('statements.adjustments.kinds');
  const taxCategories = useTranslations('admin.catalog.products.form.tax');
  const format = useFormatter();
  if (field === 'categoryId' && value === null && entityType === 'commission.agreement') {
    return <>{t('allCategories')}</>;
  }
  if (value === null || value === undefined) {
    return <span className="text-muted-foreground">{t('none')}</span>;
  }
  if (typeof value === 'boolean') return <>{t(value ? 'on' : 'off')}</>;
  if (field === 'isPlatform' && typeof value === 'number')
    return <>{t(value === 1 ? 'on' : 'off')}</>;
  if (typeof value === 'number') return <span dir="ltr">{format.number(value, 'integer')}</span>;
  if (Array.isArray(value)) {
    return <span dir="auto">{value.map((item) => String(item)).join(', ')}</span>;
  }
  if (field === 'status') {
    const words = statusWords(entityType, value);
    if (words !== undefined) return <>{words}</>;
  }
  if (field === 'verificationStatus' && isStatus(value)) {
    return <>{verificationStatuses(value)}</>;
  }
  if (field === 'resolution' && isResolution(value)) return <>{resolutions(value)}</>;
  if (field === 'method' && isSettlementMethod(value)) return <>{methods(value)}</>;
  if (field === 'kind' && isAdjustmentKind(value)) return <>{adjustmentKinds(value)}</>;
  if (field === 'taxCategory' && isTaxCategory(value)) return <>{taxCategories(value)}</>;
  if (MONEY_FIELDS.includes(field) && typeof value === 'string') {
    return <span dir="ltr">{t('amount', { value })}</span>;
  }
  if (PERCENT_FIELDS.includes(field) && typeof value === 'string') {
    return <span dir="ltr">{t('percent', { value })}</span>;
  }
  if (TIME_FIELDS.includes(field) && typeof value === 'string') {
    if (ISO_TIME.test(value)) return <>{format.dateTime(new Date(value), 'long')}</>;
    if (ISO_DAY.test(value)) return <>{format.dateTime(new Date(`${value}T00:00:00Z`), 'date')}</>;
  }
  if (TEXT_FIELDS.includes(field) && typeof value === 'string') {
    return <span dir="auto">{value}</span>;
  }
  return <span dir="ltr">{typeof value === 'string' ? value : JSON.stringify(value)}</span>;
}

interface AuditEntryCardProps {
  entry: AuditEntry;
  /** The actor's display name, or the words for the system or an unknown user. */
  actor: string;
}

/** One audit entry: what happened, who did it, and every changed field before and after. */
export function AuditEntryCard({ entry, actor }: AuditEntryCardProps) {
  const t = useTranslations('admin.auditLog');
  const orderStatuses = useTranslations('buyer.orderStatuses');
  const paymentStatuses = useTranslations('buyer.paymentStatuses');
  const format = useFormatter();
  const actionKey = ACTION_KEYS[entry.action];
  const entityKey = ENTITY_KEYS[entry.entityType];
  const termAction = TERM_ACTION.exec(entry.action);
  const termEntityKey =
    termAction?.[1] === undefined ? undefined : ENTITY_KEYS[`catalog.${termAction[1]}`];
  const orderStatus = ORDER_ACTION.exec(entry.action)?.[1];
  const paymentStatus = PAYMENT_ACTION.exec(entry.action)?.[1];
  const notes = NOTE_FIELDS.filter(
    (field) => !entry.changedFields.includes(field) && valueOf(entry.after, field) !== undefined,
  );

  return (
    <article className="rounded-xl border bg-card p-4 text-card-foreground">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-title">
          {actionKey !== undefined ? (
            t(`actions.${actionKey}`)
          ) : orderStatus !== undefined && isOrderStatus(orderStatus) ? (
            t('actions.orderStep', { status: orderStatuses(orderStatus) })
          ) : paymentStatus !== undefined && isPaymentStatus(paymentStatus) ? (
            t('actions.paymentStep', { status: paymentStatuses(paymentStatus) })
          ) : termAction?.[2] !== undefined && termEntityKey !== undefined ? (
            t('actions.term', { verb: termAction[2], kind: t(`entities.${termEntityKey}`) })
          ) : (
            <span dir="ltr">{entry.action}</span>
          )}
        </h3>
        <time dateTime={entry.occurredAt} className="text-caption text-muted-foreground">
          {format.dateTime(new Date(entry.occurredAt), 'long')}
        </time>
      </div>
      <p className="mt-1 text-body-sm text-muted-foreground">
        {t('by', { name: actor })} ·{' '}
        {entityKey === undefined ? (
          <span dir="ltr">{entry.entityType}</span>
        ) : (
          t(`entities.${entityKey}`)
        )}{' '}
        <span dir="ltr" className="text-code">
          {entry.entityId}
        </span>
      </p>
      {entry.changedFields.length > 0 && (
        <ul className="mt-3 space-y-1 text-body-sm">
          {entry.changedFields
            .filter((field) => isRecorded(entry, field))
            .map((field) => (
              <li key={field} className="flex flex-wrap items-center gap-x-2">
                <span className="text-muted-foreground">
                  {isFieldKey(field) ? t(`fields.${field}`) : <span dir="ltr">{field}</span>}:
                </span>
                <span className="text-muted-foreground">
                  <Value
                    field={field}
                    value={valueOf(entry.before, field)}
                    entityType={entry.entityType}
                  />
                </span>
                <ArrowRight
                  aria-hidden="true"
                  className="size-4 text-muted-foreground rtl:-scale-x-100"
                />
                <span className="sr-only">{t('to')}</span>
                <span className="font-medium">
                  <Value
                    field={field}
                    value={valueOf(entry.after, field)}
                    entityType={entry.entityType}
                  />
                </span>
              </li>
            ))}
        </ul>
      )}
      {notes.length > 0 && (
        <ul className="mt-2 space-y-1 text-body-sm">
          {notes.map((field) => (
            <li key={field} className="flex flex-wrap items-center gap-x-2">
              <span className="text-muted-foreground">{t(`fields.${field}`)}:</span>
              <Value
                field={field}
                value={valueOf(entry.after, field)}
                entityType={entry.entityType}
              />
            </li>
          ))}
        </ul>
      )}
      {entry.requestId !== null && (
        <p className="mt-3 text-caption text-muted-foreground">
          {t('request')}:{' '}
          <span dir="ltr" className="text-code">
            {entry.requestId}
          </span>
        </p>
      )}
    </article>
  );
}
