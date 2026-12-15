'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Button, buttonVariants } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { Link } from '@/i18n/navigation';
import { REQUEST_STATUSES, requestsPath, type StaffRequestFilter } from '@/lib/catalog/ops';

interface StaffRequestFilterFormProps {
  filter: StaffRequestFilter;
  sellers: readonly { readonly id: string; readonly name: string }[];
}

/** A GET form: the queue opens on the open requests; `all` shows every status. */
export function StaffRequestFilterForm({ filter, sellers }: StaffRequestFilterFormProps) {
  const t = useTranslations('admin.requests.filters');
  const statuses = useTranslations('seller.requests.statuses');
  const locale = useLocale();
  return (
    <form
      method="get"
      action={`/${locale}${requestsPath()}`}
      className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="request-status" className="text-label">
          {t('status')}
        </label>
        <NativeSelect id="request-status" name="status" defaultValue={filter.status ?? 'all'}>
          <option value="all">{t('anyStatus')}</option>
          {REQUEST_STATUSES.map((status) => (
            <option key={status} value={status}>
              {statuses(status)}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="request-seller" className="text-label">
          {t('seller')}
        </label>
        <NativeSelect id="request-seller" name="sellerId" defaultValue={filter.sellerId ?? ''}>
          <option value="">{t('anySeller')}</option>
          {sellers.map((seller) => (
            <option key={seller.id} value={seller.id}>
              {seller.name}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Button type="submit" variant="outline" size="sm">
          {t('apply')}
        </Button>
        <Link
          href={`${requestsPath()}?status=all`}
          className={buttonVariants({ variant: 'ghost', size: 'sm' })}
        >
          {t('clear')}
        </Link>
      </div>
    </form>
  );
}
