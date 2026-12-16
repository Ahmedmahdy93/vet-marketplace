import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { OpenClaimForm } from '@/components/claims/claim-forms';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { openClaim, requestClaimPhotoUpload } from '@/lib/claims/actions';
import {
  CLAIMABLE_ORDER_STATUS,
  claimablePacks,
  claimInProgress,
  claimsHref,
  lineIdFrom,
} from '@/lib/claims/forms';
import { loadOrderClaims } from '@/lib/claims/server';
import { price } from '@/lib/money';
import { orderPath } from '@/lib/orders/forms';
import { loadOrder } from '@/lib/orders/server';

interface PageProps {
  params: Promise<{ locale: string; organizationId: string; orderId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'buyer.claims.new' });
  return { title: t('title') };
}

/**
 * A claim on one line of a delivered order: packs that arrived defective or expired, with photos.
 * The store that sold them answers within three days; the claim window, the packs still free and
 * the photos are checked again by the API.
 */
export default async function NewClaimPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const { organizationId, orderId } = await params;
  const lineId = lineIdFrom(await searchParams);
  const [order, claims, t, format] = await Promise.all([
    loadOrder(locale, organizationId, orderId),
    loadOrderClaims(locale, organizationId, orderId),
    getTranslations('buyer.claims.new'),
    getFormatter(),
  ]);
  const line = order.lines.find((candidate) => candidate.id === lineId);
  const free = line === undefined ? 0 : claimablePacks(line.quantity, claims, line.id);
  const blocked =
    order.status !== CLAIMABLE_ORDER_STATUS
      ? t('notDelivered')
      : line === undefined
        ? t('unknownLine')
        : claimInProgress(claims, line.id)
          ? t('inProgress')
          : free === 0
            ? t('nothingLeft')
            : undefined;

  return (
    <>
      <div>
        <p className="text-body-sm">
          <Link
            href={orderPath(organizationId, orderId)}
            className="text-primary underline-offset-4 hover:underline"
          >
            {t('back', { number: order.number })}
          </Link>
        </p>
        <h2 className="mt-1 text-h2">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>
      {line !== undefined && (
        <section className="rounded-xl border bg-card p-4">
          <p className="text-title" lang={line.language}>
            {line.productName}
          </p>
          <p className="text-body-sm text-muted-foreground">
            {line.packQuantity !== null && line.packUnit !== null && (
              <>
                <bdi>
                  {format.number(line.packQuantity, 'integer')} {line.packUnit}
                </bdi>
                {' · '}
              </>
            )}
            <bdi>
              {t('bought', {
                count: line.quantity,
                n: format.number(line.quantity, 'integer'),
                price: price(line.unitPrice, locale),
              })}
            </bdi>
          </p>
          {blocked === undefined && free < line.quantity && (
            <p className="text-body-sm text-muted-foreground">
              {t('alreadyClaimed', { count: free, n: format.number(free, 'integer') })}
            </p>
          )}
        </section>
      )}
      {blocked !== undefined || line === undefined ? (
        <div className="rounded-lg border border-dashed p-6 text-center">
          <p className="text-body-sm text-muted-foreground">{blocked ?? t('unknownLine')}</p>
          <Link
            href={claimsHref(organizationId, { orderId })}
            className={buttonVariants({ variant: 'outline', className: 'mt-4' })}
          >
            {t('seeClaims')}
          </Link>
        </div>
      ) : (
        <OpenClaimForm
          maxQuantity={free}
          requestUpload={requestClaimPhotoUpload.bind(null, locale)}
          action={openClaim.bind(null, locale, organizationId, orderId, line.id)}
        />
      )}
    </>
  );
}
