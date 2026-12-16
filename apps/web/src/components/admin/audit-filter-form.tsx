'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Link } from '@/i18n/navigation';
import { adminPath, AUDIT_ENTITY_TYPES, type AuditFilter } from '@/lib/admin/forms';

const ENTITY_KEYS = {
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
} as const satisfies Record<(typeof AUDIT_ENTITY_TYPES)[number], string>;

/** A GET form: the filters live in the URL, so a filtered view can be shared and paged. */
export function AuditFilterForm({ filter }: { filter: AuditFilter }) {
  const t = useTranslations('admin.auditLog');
  const locale = useLocale();
  return (
    <form
      method="get"
      action={`/${locale}${adminPath('/audit-log')}`}
      className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-3"
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="entityType" className="text-label">
          {t('filters.entityType')}
        </label>
        <NativeSelect id="entityType" name="entityType" defaultValue={filter.entityType ?? ''}>
          <option value="">{t('filters.allTypes')}</option>
          {AUDIT_ENTITY_TYPES.map((type) => (
            <option key={type} value={type}>
              {t(`entities.${ENTITY_KEYS[type]}`)}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="entityId" className="text-label">
          {t('filters.entityId')}
        </label>
        <Input
          id="entityId"
          name="entityId"
          defaultValue={filter.entityId ?? ''}
          dir="ltr"
          maxLength={200}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="actorId" className="text-label">
          {t('filters.actorId')}
        </label>
        <Input id="actorId" name="actorId" defaultValue={filter.actorId ?? ''} dir="ltr" />
      </div>
      <div className="flex flex-wrap gap-2 sm:col-span-3">
        <Button type="submit" variant="outline" size="sm">
          {t('filters.apply')}
        </Button>
        <Link
          href={adminPath('/audit-log')}
          className={buttonVariants({ variant: 'ghost', size: 'sm' })}
        >
          {t('filters.clear')}
        </Link>
      </div>
    </form>
  );
}
