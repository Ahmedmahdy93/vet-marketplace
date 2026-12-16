'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Link } from '@/i18n/navigation';
import {
  CHANNELS,
  DELIVERY_STATUSES,
  deliveriesPath,
  type DeliveryFilter,
  TEMPLATE_KEY_WORDS,
  TEMPLATE_KEYS,
} from '@/lib/notifications/forms';

/** A GET form: the filters live in the URL, so a filtered log can be shared and paged. */
export function DeliveryFilterForm({ filter }: { filter: DeliveryFilter }) {
  const t = useTranslations('admin.notifications');
  const locale = useLocale();
  return (
    <form
      method="get"
      action={`/${locale}${deliveriesPath()}`}
      className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-5"
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="delivery-status" className="text-label">
          {t('deliveries.filters.status')}
        </label>
        <NativeSelect id="delivery-status" name="status" defaultValue={filter.status ?? ''}>
          <option value="">{t('deliveries.filters.anyStatus')}</option>
          {DELIVERY_STATUSES.map((status) => (
            <option key={status} value={status}>
              {t(`deliveries.statuses.${status}`)}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="delivery-channel" className="text-label">
          {t('deliveries.filters.channel')}
        </label>
        <NativeSelect id="delivery-channel" name="channel" defaultValue={filter.channel ?? ''}>
          <option value="">{t('deliveries.filters.anyChannel')}</option>
          {CHANNELS.map((channel) => (
            <option key={channel} value={channel}>
              {t(`channels.${channel}`)}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="delivery-template" className="text-label">
          {t('deliveries.filters.template')}
        </label>
        <NativeSelect
          id="delivery-template"
          name="templateKey"
          defaultValue={filter.templateKey ?? ''}
        >
          <option value="">{t('deliveries.filters.anyTemplate')}</option>
          {TEMPLATE_KEYS.map((key) => (
            <option key={key} value={key}>
              {t(`templates.names.${TEMPLATE_KEY_WORDS[key]}`)}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="delivery-user" className="text-label">
          {t('deliveries.filters.userId')}
        </label>
        <Input
          id="delivery-user"
          name="userId"
          defaultValue={filter.userId ?? ''}
          dir="ltr"
          maxLength={36}
          autoComplete="off"
        />
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Button type="submit" variant="outline" size="sm">
          {t('deliveries.filters.apply')}
        </Button>
        <Link href={deliveriesPath()} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          {t('deliveries.filters.clear')}
        </Link>
      </div>
    </form>
  );
}
