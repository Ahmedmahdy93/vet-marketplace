import { RotateCcw } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { DetailItem } from '@/components/detail-item';
import { ActionButton } from '@/components/forms/action-button';
import { DeliveryStatusBadge } from '@/components/notifications/delivery-badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { loadUserNames, requireStaff } from '@/lib/admin/server';
import { retryDelivery } from '@/lib/notifications/actions';
import {
  deliveriesHref,
  deliveriesPath,
  deliveryPath,
  isTemplateKey,
  TEMPLATE_KEY_WORDS,
  templatePath,
  whatsAppBodyOf,
} from '@/lib/notifications/forms';
import { loadDelivery } from '@/lib/notifications/server';

interface PageProps {
  params: Promise<{ locale: string; deliveryId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.notifications.deliveries' });
  return { title: t('one') };
}

/** One delivery: who, how, what was sent, and what the provider said; a failed one can be retried. */
export default async function DeliveryPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { deliveryId } = await params;
  const [claims, delivery, t, tAdmin, format] = await Promise.all([
    requireStaff(locale, deliveryPath(deliveryId)),
    loadDelivery(locale, deliveryId),
    getTranslations('admin.notifications'),
    getTranslations('admin'),
    getFormatter(),
  ]);
  const names = await loadUserNames(locale, [delivery.userId]);
  const templateName = isTemplateKey(delivery.templateKey)
    ? t(`templates.names.${TEMPLATE_KEY_WORDS[delivery.templateKey]}`)
    : delivery.templateKey;
  const whatsapp = whatsAppBodyOf(delivery);
  const when = (value: string | null) =>
    value === null ? t('deliveries.notYet') : format.dateTime(new Date(value), 'long');

  return (
    <>
      <div>
        <Link href={deliveriesPath()} className="text-label text-primary hover:underline">
          {t('deliveries.title')}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-h2">{templateName}</h2>
          <DeliveryStatusBadge status={delivery.status} />
        </div>
        <p className="text-body-sm text-muted-foreground">
          {t(`channels.${delivery.channel}`)} ·{' '}
          {t('deliveries.to', { name: names.get(delivery.userId) ?? tAdmin('unknownUser') })}
          {delivery.recipient !== null && (
            <>
              {' '}
              <span dir="ltr">({delivery.recipient})</span>
            </>
          )}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('deliveries.outcome.title')}</CardTitle>
          {delivery.skipReason !== null && (
            <CardDescription>{t(`deliveries.skipReasons.${delivery.skipReason}`)}</CardDescription>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid gap-4 sm:grid-cols-2">
            <DetailItem label={t('deliveries.outcome.createdAt')}>
              {format.dateTime(new Date(delivery.createdAt), 'long')}
            </DetailItem>
            <DetailItem label={t('deliveries.outcome.enqueuedAt')}>
              {when(delivery.enqueuedAt)}
            </DetailItem>
            <DetailItem label={t('deliveries.outcome.sentAt')}>{when(delivery.sentAt)}</DetailItem>
            <DetailItem label={t('deliveries.outcome.failedAt')}>
              {when(delivery.failedAt)}
            </DetailItem>
            <DetailItem label={t('deliveries.outcome.attempts')} ltr>
              {format.number(delivery.attempts, 'integer')}
            </DetailItem>
            <DetailItem label={t('deliveries.outcome.providerMessageId')} ltr>
              {delivery.providerMessageId ?? t('deliveries.notYet')}
            </DetailItem>
          </dl>
          {delivery.error !== null && (
            <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3">
              <p className="text-caption text-destructive">{t('deliveries.outcome.error')}</p>
              <p dir="ltr" className="mt-1 text-code text-start">
                {delivery.error}
              </p>
            </div>
          )}
          {delivery.status === 'failed' && isAdmin(claims.roles) && (
            <ActionButton action={retryDelivery.bind(null, locale, delivery.id)} variant="outline">
              <RotateCcw aria-hidden="true" className="rtl:-scale-x-100" />
              {t('deliveries.retry')}
            </ActionButton>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('deliveries.message.title')}</CardTitle>
          <CardDescription>
            {t('deliveries.message.intro', { language: delivery.languageCode })}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {delivery.subject !== null && (
            <p dir="auto" className="text-title">
              {delivery.subject}
            </p>
          )}
          {whatsapp !== undefined ? (
            <dl dir="ltr" className="space-y-1 rounded-md border bg-muted/40 p-3 text-body-sm">
              <div>
                <dt className="inline text-caption text-muted-foreground">
                  {t('templates.preview.whatsappTemplate')}:{' '}
                </dt>
                <dd className="inline text-code">
                  {whatsapp.templateName} ({whatsapp.languageCode})
                </dd>
              </div>
              <div>
                <dt className="inline text-caption text-muted-foreground">
                  {t('templates.preview.whatsappValues')}:{' '}
                </dt>
                <dd className="inline">{whatsapp.parameters.join(' · ')}</dd>
              </div>
            </dl>
          ) : delivery.body === null ? (
            <p className="text-body-sm text-muted-foreground">{t('deliveries.message.erased')}</p>
          ) : (
            <p dir="auto" lang={delivery.languageCode} className="text-body whitespace-pre-wrap">
              {delivery.body}
            </p>
          )}
          <p className="text-caption text-muted-foreground">
            {isTemplateKey(delivery.templateKey) && (
              <>
                <Link href={templatePath(delivery.templateKey)} className="hover:underline">
                  {t('deliveries.message.openTemplate')}
                </Link>{' '}
                ·{' '}
              </>
            )}
            <Link href={deliveriesHref({ userId: delivery.userId })} className="hover:underline">
              {t('deliveries.message.sameUser')}
            </Link>{' '}
            · <span dir="ltr">{delivery.eventType}</span>
          </p>
        </CardContent>
      </Card>
    </>
  );
}
