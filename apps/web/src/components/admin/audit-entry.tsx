import { ArrowRight } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import type { components } from '@/lib/api/schema';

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
  | 'delivery';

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
};

/** A catalog term's action: `<term>.created|updated|deleted`, worded with the term's kind. */
const TERM_ACTION =
  /^(category|brand|manufacturer|species|active_ingredient|pack_unit)\.(created|updated|deleted)$/;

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

const valueOf = (record: AuditEntry['before'], field: string): unknown => record?.[field];

/** One value of a change, in words where the field has them. */
function Value({ field, value }: { field: string; value: unknown }) {
  const t = useTranslations('admin.auditLog');
  const statuses = useTranslations('organizations.statuses');
  const sellerStatuses = useTranslations('admin.sellers.statuses');
  const requestStatuses = useTranslations('seller.requests.statuses');
  const format = useFormatter();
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
  if (field === 'verificationStatus' && isStatus(value)) return <>{statuses(value)}</>;
  if (field === 'status' && isSellerStatus(value)) return <>{sellerStatuses(value)}</>;
  if (field === 'status' && isRequestStatus(value)) return <>{requestStatuses(value)}</>;
  if (field === 'averageCost' && typeof value === 'string') {
    return <span dir="ltr">{t('amount', { value })}</span>;
  }
  if (field === 'defaultCommissionPercent' && typeof value === 'string') {
    return <span dir="ltr">{t('percent', { value })}</span>;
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
  const format = useFormatter();
  const actionKey = ACTION_KEYS[entry.action];
  const entityKey = ENTITY_KEYS[entry.entityType];
  const termAction = TERM_ACTION.exec(entry.action);
  const termEntityKey =
    termAction?.[1] === undefined ? undefined : ENTITY_KEYS[`catalog.${termAction[1]}`];

  return (
    <article className="rounded-xl border bg-card p-4 text-card-foreground">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-title">
          {actionKey !== undefined ? (
            t(`actions.${actionKey}`)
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
          {entry.changedFields.map((field) => (
            <li key={field} className="flex flex-wrap items-center gap-x-2">
              <span className="text-muted-foreground">
                {isFieldKey(field) ? t(`fields.${field}`) : <span dir="ltr">{field}</span>}:
              </span>
              <span className="text-muted-foreground">
                <Value field={field} value={valueOf(entry.before, field)} />
              </span>
              <ArrowRight
                aria-hidden="true"
                className="size-4 text-muted-foreground rtl:-scale-x-100"
              />
              <span className="sr-only">{t('to')}</span>
              <span className="font-medium">
                <Value field={field} value={valueOf(entry.after, field)} />
              </span>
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
