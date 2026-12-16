import { Circle, CircleCheck } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { DetailItem } from '@/components/detail-item';
import { SellerStatusBadge } from '@/components/sellers/status-badges';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isZeroAmount, price } from '@/lib/money';
import { loadRegions } from '@/lib/region/server';
import { latestReason, nextSteps, zoneNames } from '@/lib/seller/forms';
import {
  hasLiveOffer,
  loadMyMembers,
  loadMySeller,
  loadMyStatusChanges,
} from '@/lib/seller/server';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const seller = await loadMySeller(locale, sellerId);
  return { title: seller.name };
}

/** The store's status in the owner's words, what is left to set up, and the facts at a glance. */
export default async function SellerOverviewPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const [seller, changes, members, liveOffer, regions, t, history, statuses, roles, format] =
    await Promise.all([
      loadMySeller(locale, sellerId),
      loadMyStatusChanges(locale, sellerId),
      loadMyMembers(locale, sellerId),
      hasLiveOffer(locale, sellerId),
      loadRegions(locale),
      getTranslations('seller'),
      getTranslations('admin.sellers.history'),
      getTranslations('admin.sellers.statuses'),
      getTranslations('organizations.roles'),
      getFormatter(),
    ]);
  const reason = latestReason(seller.status, changes);
  const steps = nextSteps(seller, members.length, liveOffer);
  const newestFirst = [...changes].reverse();
  const region = regions.find((entry) => entry.code === seller.regionCode);
  const zones = zoneNames(seller.deliveryZones, regions);

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{t('status.title')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-start gap-3">
            <SellerStatusBadge status={seller.status} />
            <p className="max-w-prose text-body">{t(`status.${seller.status}`)}</p>
          </div>
          {reason !== null && (
            <div className="rounded-md border bg-muted/40 p-3">
              <p className="text-caption text-muted-foreground">{t('status.reason')}</p>
              <p dir="auto" className="mt-1 text-body">
                {reason}
              </p>
            </div>
          )}
          <div>
            <h3 className="text-label">{t('status.history')}</h3>
            {newestFirst.length === 0 ? (
              <p className="mt-2 text-body-sm text-muted-foreground">{t('status.historyEmpty')}</p>
            ) : (
              <ol className="mt-2 divide-y">
                {newestFirst.map((change) => (
                  <li key={change.at} className="space-y-1 py-3 text-body-sm">
                    <p>
                      {history('change', {
                        from: statuses(change.fromStatus),
                        to: statuses(change.toStatus),
                      })}
                    </p>
                    <p className="text-caption text-muted-foreground">
                      {history(`sources.${change.source}`)} ·{' '}
                      {format.dateTime(new Date(change.at), 'long')}
                    </p>
                    {change.reason !== null && (
                      <p dir="auto" className="text-body-sm">
                        {change.reason}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </CardContent>
      </Card>

      {steps.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t('steps.title')}</CardTitle>
            <CardDescription>{t('steps.intro')}</CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="space-y-4">
              {steps.map((step) => (
                <li key={step.key} className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    {step.done ? (
                      <CircleCheck
                        aria-hidden="true"
                        className="mt-0.5 size-5 shrink-0 text-success"
                      />
                    ) : (
                      <Circle
                        aria-hidden="true"
                        className="mt-0.5 size-5 shrink-0 text-muted-foreground"
                      />
                    )}
                    <div>
                      <p className="text-body">{t(`steps.${step.key}`)}</p>
                      <p className="text-caption text-muted-foreground">
                        {t(`steps.${step.key}Hint`)}
                      </p>
                    </div>
                  </div>
                  {step.done ? (
                    <span className="text-caption text-muted-foreground">{t('steps.done')}</span>
                  ) : (
                    <Link
                      href={step.href}
                      className={buttonVariants({ variant: 'outline', size: 'sm' })}
                    >
                      {t('steps.open')}
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t('details.title')}</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            <DetailItem label={t('details.location')}>
              {region === undefined ? seller.city : `${region.name} · ${seller.city}`}
            </DetailItem>
            <DetailItem label={t('details.minOrder')}>
              {isZeroAmount(seller.minOrderValue)
                ? t('details.minOrderNone')
                : price(seller.minOrderValue, locale)}
            </DetailItem>
            <DetailItem label={t('details.zones')}>
              {zones.length === 0 ? t('details.zonesNone') : format.list(zones)}
            </DetailItem>
            <DetailItem label={t('details.role')}>
              {seller.role === null ? '—' : roles(seller.role)}
            </DetailItem>
            <DetailItem label={t('details.createdAt')}>
              {format.dateTime(new Date(seller.createdAt), 'short')}
            </DetailItem>
          </dl>
        </CardContent>
      </Card>
    </>
  );
}
