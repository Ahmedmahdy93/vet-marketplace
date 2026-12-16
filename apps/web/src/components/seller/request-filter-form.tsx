'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Button, buttonVariants } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { Link } from '@/i18n/navigation';
import { REQUEST_STATUSES, type RequestFilter } from '@/lib/seller/forms';

interface RequestFilterFormProps {
  /** The list's own path. */
  path: string;
  filter: RequestFilter;
}

/** A GET form: the filter lives in the URL, so a filtered list can be shared and paged. */
export function RequestFilterForm({ path, filter }: RequestFilterFormProps) {
  const t = useTranslations('admin.offers.filters');
  const statuses = useTranslations('seller.requests.statuses');
  const locale = useLocale();
  return (
    <form
      method="get"
      action={`/${locale}${path}`}
      className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4"
    >
      <div className="flex min-w-48 flex-col gap-1.5">
        <label htmlFor="request-status" className="text-label">
          {t('status')}
        </label>
        <NativeSelect id="request-status" name="status" defaultValue={filter.status ?? ''}>
          <option value="">{t('anyStatus')}</option>
          {REQUEST_STATUSES.map((status) => (
            <option key={status} value={status}>
              {statuses(status)}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="outline" size="sm">
          {t('apply')}
        </Button>
        <Link href={path} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          {t('clear')}
        </Link>
      </div>
    </form>
  );
}
