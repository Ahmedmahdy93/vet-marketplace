import { useFormatter, useTranslations } from 'next-intl';
import { DeliveryStatusBadge } from '@/components/notifications/delivery-badge';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import {
  type Delivery,
  deliveryPath,
  isTemplateKey,
  TEMPLATE_KEY_WORDS,
} from '@/lib/notifications/forms';

/** One delivery in a list: the template, the channel, the masked address and the outcome. */
export function DeliveryRow({ delivery }: { delivery: Delivery }) {
  const t = useTranslations('admin.notifications');
  const format = useFormatter();
  const templateName = isTemplateKey(delivery.templateKey)
    ? t(`templates.names.${TEMPLATE_KEY_WORDS[delivery.templateKey]}`)
    : delivery.templateKey;
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 p-4 text-card-foreground">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={deliveryPath(delivery.id)} className="text-title hover:underline">
            {templateName}
          </Link>
          <DeliveryStatusBadge status={delivery.status} />
        </div>
        <p className="text-body-sm text-muted-foreground">
          {t(`channels.${delivery.channel}`)}
          {delivery.recipient !== null && (
            <>
              {' '}
              · <span dir="ltr">{delivery.recipient}</span>
            </>
          )}{' '}
          · {format.dateTime(new Date(delivery.createdAt), 'long')}
          {delivery.skipReason !== null && (
            <> · {t(`deliveries.skipReasons.${delivery.skipReason}`)}</>
          )}
        </p>
      </div>
      <Link
        href={deliveryPath(delivery.id)}
        className={buttonVariants({ variant: 'outline', size: 'sm' })}
      >
        {t('deliveries.open')}
      </Link>
    </li>
  );
}
