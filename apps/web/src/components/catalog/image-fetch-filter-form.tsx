'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Link } from '@/i18n/navigation';
import { IMAGE_FETCH_STATUSES, type ImageFetchFilter, imageFetchesPath } from '@/lib/catalog/ops';

/** A GET form: the filters live in the URL, so a filtered log can be shared and paged. */
export function ImageFetchFilterForm({ filter }: { filter: ImageFetchFilter }) {
  const t = useTranslations('admin.imageFetches');
  const locale = useLocale();
  return (
    <form
      method="get"
      action={`/${locale}${imageFetchesPath()}`}
      className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="fetch-status" className="text-label">
          {t('filters.status')}
        </label>
        <NativeSelect id="fetch-status" name="status" defaultValue={filter.status ?? ''}>
          <option value="">{t('filters.anyStatus')}</option>
          {IMAGE_FETCH_STATUSES.map((status) => (
            <option key={status} value={status}>
              {t(`statuses.${status}`)}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="fetch-product" className="text-label">
          {t('filters.productId')}
        </label>
        <Input
          id="fetch-product"
          name="productId"
          defaultValue={filter.productId ?? ''}
          dir="ltr"
          maxLength={36}
          autoComplete="off"
        />
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Button type="submit" variant="outline" size="sm">
          {t('filters.apply')}
        </Button>
        <Link
          href={imageFetchesPath()}
          className={buttonVariants({ variant: 'ghost', size: 'sm' })}
        >
          {t('filters.clear')}
        </Link>
      </div>
    </form>
  );
}
