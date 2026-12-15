'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Link } from '@/i18n/navigation';
import { OFFER_STATUSES, type OfferFilter } from '@/lib/sellers/forms';

interface OfferFilterFormProps {
  /** The list's own path: a seller's offers, or every seller's. */
  path: string;
  filter: OfferFilter;
  /** On the list of every seller's offers: the sellers to narrow to. */
  sellers?: readonly { readonly id: string; readonly name: string }[] | undefined;
  /** Staff narrow by a product id; a seller's own list does not. */
  productFilter?: boolean | undefined;
}

/** A GET form: the filters live in the URL, so a filtered list can be shared and paged. */
export function OfferFilterForm({
  path,
  filter,
  sellers,
  productFilter = true,
}: OfferFilterFormProps) {
  const t = useTranslations('admin.offers');
  const locale = useLocale();
  return (
    <form
      method="get"
      action={`/${locale}${path}`}
      className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="offer-status" className="text-label">
          {t('filters.status')}
        </label>
        <NativeSelect id="offer-status" name="status" defaultValue={filter.status ?? ''}>
          <option value="">{t('filters.anyStatus')}</option>
          {OFFER_STATUSES.map((status) => (
            <option key={status} value={status}>
              {t(`statuses.${status}`)}
            </option>
          ))}
        </NativeSelect>
      </div>
      {sellers !== undefined && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="offer-seller" className="text-label">
            {t('filters.seller')}
          </label>
          <NativeSelect id="offer-seller" name="sellerId" defaultValue={filter.sellerId ?? ''}>
            <option value="">{t('filters.anySeller')}</option>
            {sellers.map((seller) => (
              <option key={seller.id} value={seller.id}>
                {seller.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}
      {productFilter && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="offer-product" className="text-label">
            {t('filters.productId')}
          </label>
          <Input
            id="offer-product"
            name="productId"
            defaultValue={filter.productId ?? ''}
            dir="ltr"
            maxLength={36}
            autoComplete="off"
          />
        </div>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <Button type="submit" variant="outline" size="sm">
          {t('filters.apply')}
        </Button>
        <Link href={path} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          {t('filters.clear')}
        </Link>
      </div>
    </form>
  );
}
