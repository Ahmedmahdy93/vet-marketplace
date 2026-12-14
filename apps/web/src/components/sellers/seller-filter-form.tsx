'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Link } from '@/i18n/navigation';
import { SELLER_STATUSES, type SellerFilter, sellersPath } from '@/lib/sellers/forms';

/** A GET form: the filters live in the URL, so a filtered list can be shared and paged. */
export function SellerFilterForm({ filter }: { filter: SellerFilter }) {
  const t = useTranslations('admin.sellers');
  const locale = useLocale();
  return (
    <form
      method="get"
      action={`/${locale}${sellersPath()}`}
      className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-3"
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="seller-q" className="text-label">
          {t('filters.q')}
        </label>
        <Input id="seller-q" name="q" defaultValue={filter.q ?? ''} maxLength={80} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="seller-status" className="text-label">
          {t('filters.status')}
        </label>
        <NativeSelect id="seller-status" name="status" defaultValue={filter.status ?? ''}>
          <option value="">{t('filters.anyStatus')}</option>
          {SELLER_STATUSES.map((status) => (
            <option key={status} value={status}>
              {t(`statuses.${status}`)}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Button type="submit" variant="outline" size="sm">
          {t('filters.apply')}
        </Button>
        <Link href={sellersPath()} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          {t('filters.clear')}
        </Link>
      </div>
    </form>
  );
}
