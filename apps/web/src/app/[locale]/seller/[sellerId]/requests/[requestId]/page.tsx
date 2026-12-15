import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { DetailItem } from '@/components/detail-item';
import { ActionButton } from '@/components/forms/action-button';
import { RequestStatusBadge } from '@/components/sellers/status-badges';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { loadCategoryTree } from '@/lib/catalog/public-server';
import { withdrawMyProductRequest } from '@/lib/seller/actions';
import { categoryChoices, categoryName, myRequestsPath, newOfferHref } from '@/lib/seller/forms';
import { loadMyRequest, loadMySeller } from '@/lib/seller/server';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string; requestId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { sellerId, requestId } = await params;
  const request = await loadMyRequest(locale, sellerId, requestId);
  return { title: request.productName };
}

/** One request: what staff decided, what to do next, and what was asked for. */
export default async function MyRequestPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId, requestId } = await params;
  const [seller, request, tree, t, format] = await Promise.all([
    loadMySeller(locale, sellerId),
    loadMyRequest(locale, sellerId, requestId),
    loadCategoryTree(locale),
    getTranslations('seller.requests'),
    getFormatter(),
  ]);
  const category = categoryName(categoryChoices(tree), request.categoryId);

  return (
    <>
      <div>
        <Link href={myRequestsPath(seller.id)} className="text-label text-primary hover:underline">
          {t('title')}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h2 dir="auto" className="text-h2">
            {request.productName}
          </h2>
          <RequestStatusBadge status={request.status} />
        </div>
        <p className="mt-1 text-body-sm text-muted-foreground">
          {t('requestedOn', { date: format.dateTime(new Date(request.createdAt), 'long') })}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('status.title')}</CardTitle>
          {request.decidedAt !== null && (
            <CardDescription>
              {t('decidedOn', { date: format.dateTime(new Date(request.decidedAt), 'long') })}
            </CardDescription>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="max-w-prose text-body">{t(`status.${request.status}`)}</p>
          {request.reason !== null && (
            <div className="rounded-md border bg-muted/40 p-3">
              <p className="text-caption text-muted-foreground">{t('reason')}</p>
              <p dir="auto" className="mt-1 text-body">
                {request.reason}
              </p>
            </div>
          )}
          {request.status === 'approved' && request.productId !== null && (
            <Link href={newOfferHref(seller.id, request.productId)} className={buttonVariants()}>
              {t('listIt')}
            </Link>
          )}
          {request.status === 'open' && (
            <ActionButton
              action={withdrawMyProductRequest.bind(
                null,
                locale,
                seller.id,
                request.id,
                request.version,
              )}
              variant="outline"
              confirmMessage={t('withdrawConfirm')}
            >
              {t('withdraw')}
            </ActionButton>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('details.title')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid gap-4 sm:grid-cols-2">
            <DetailItem label={t('form.brandText')}>{request.brandText ?? '—'}</DetailItem>
            <DetailItem label={t('form.barcode')} ltr>
              {request.barcode ?? '—'}
            </DetailItem>
            <DetailItem label={t('form.packText')}>{request.packText ?? '—'}</DetailItem>
            <DetailItem label={t('form.category')}>{category ?? '—'}</DetailItem>
          </dl>
          {request.details !== null && (
            <div>
              <p className="text-caption text-muted-foreground">{t('form.details')}</p>
              <p dir="auto" className="mt-1 text-body whitespace-pre-line">
                {request.details}
              </p>
            </div>
          )}
          {request.images.length > 0 && (
            <div>
              <p className="text-caption text-muted-foreground">{t('form.photos')}</p>
              <ul className="mt-2 flex flex-wrap gap-3">
                {request.images.map((image, index) => (
                  <li key={image.key}>
                    <a href={image.url} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element -- bucket hosts differ per environment */}
                      <img
                        src={image.url}
                        alt={t('photoAlt', { n: format.number(index + 1, 'integer') })}
                        loading="lazy"
                        className="size-28 rounded-md border object-cover"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}
