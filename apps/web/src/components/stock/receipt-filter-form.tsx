'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Link } from '@/i18n/navigation';
import { type ReceiptFilter, stockPath } from '@/lib/stock/forms';

interface ReceiptFilterFormProps {
  filter: ReceiptFilter;
  /** The store's offers, to narrow the log to one. */
  offers: readonly { readonly id: string; readonly name: string }[];
}

/** A GET form: the filters live in the URL, so a filtered log can be shared and paged. */
export function ReceiptFilterForm({ filter, offers }: ReceiptFilterFormProps) {
  const t = useTranslations('admin.stock.filters');
  const locale = useLocale();
  return (
    <form
      method="get"
      action={`/${locale}${stockPath()}`}
      className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="receipt-offer" className="text-label">
          {t('offer')}
        </label>
        <NativeSelect id="receipt-offer" name="offerId" defaultValue={filter.offerId ?? ''}>
          <option value="">{t('anyOffer')}</option>
          {offers.map((offer) => (
            <option key={offer.id} value={offer.id}>
              {offer.name}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="receipt-from" className="text-label">
          {t('receivedFrom')}
        </label>
        <Input
          id="receipt-from"
          name="receivedFrom"
          type="date"
          dir="ltr"
          defaultValue={filter.receivedFrom ?? ''}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="receipt-to" className="text-label">
          {t('receivedTo')}
        </label>
        <Input
          id="receipt-to"
          name="receivedTo"
          type="date"
          dir="ltr"
          defaultValue={filter.receivedTo ?? ''}
        />
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Button type="submit" variant="outline" size="sm">
          {t('apply')}
        </Button>
        <Link href={stockPath()} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          {t('clear')}
        </Link>
      </div>
    </form>
  );
}
