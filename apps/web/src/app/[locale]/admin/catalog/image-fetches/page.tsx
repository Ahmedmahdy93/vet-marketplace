import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { ImageFetchFilterForm } from '@/components/catalog/image-fetch-filter-form';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { loadUserNames, requireStaff } from '@/lib/admin/server';
import { languageOrder, pickText, productsPath } from '@/lib/catalog/forms';
import {
  BADGE_OF_FETCH_STATUS,
  failureOf,
  imageFetchesHref,
  imageFetchesPath,
  imageFetchFilterFrom,
} from '@/lib/catalog/ops';
import { loadImageFetches, loadLanguages } from '@/lib/catalog/server';
import { loadProductsByIds } from '@/lib/sellers/server';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.imageFetches' });
  return { title: t('title') };
}

/** The pictures an import named by address: fetched by the worker, or why not. */
export default async function ImageFetchesPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const filter = imageFetchFilterFrom(await searchParams);
  const [{ fetches, nextCursor }, languages, t, tAdmin, format] = await Promise.all([
    loadImageFetches(locale, filter),
    loadLanguages(locale),
    getTranslations('admin.imageFetches'),
    getTranslations('admin'),
    getFormatter(),
  ]);
  await requireStaff(locale, imageFetchesPath());
  const [products, names] = await Promise.all([
    loadProductsByIds(
      locale,
      fetches.map((fetch) => fetch.productId),
    ),
    loadUserNames(
      locale,
      fetches.flatMap((fetch) => (fetch.requestedBy === null ? [] : [fetch.requestedBy])),
    ),
  ]);
  const order = languageOrder(locale, languages);
  const nameOf = (productId: string): string => {
    const product = products.get(productId);
    return product === undefined
      ? t('unknownProduct')
      : (pickText(product.translations, order)?.text.name ?? t('unknownProduct'));
  };

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>
      <ImageFetchFilterForm filter={filter} />
      {fetches.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {t('empty')}
        </p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {fetches.map((fetch) => {
            const failure = failureOf(fetch.failure);
            return (
              <li
                key={fetch.id}
                className="flex flex-wrap items-start gap-3 p-4 text-card-foreground"
              >
                {fetch.url === null ? (
                  <div aria-hidden="true" className="size-14 shrink-0 rounded-md bg-muted" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element -- the bucket's own address, sized by the box
                  <img
                    src={fetch.url}
                    alt=""
                    className="size-14 shrink-0 rounded-md object-cover"
                  />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={productsPath(`/${fetch.productId}`)}
                      className="text-title hover:underline"
                    >
                      {nameOf(fetch.productId)}
                    </Link>
                    <Badge variant={BADGE_OF_FETCH_STATUS[fetch.status]}>
                      {t(`statuses.${fetch.status}`)}
                    </Badge>
                  </div>
                  <p dir="ltr" className="truncate text-caption text-muted-foreground">
                    <a
                      href={fetch.sourceUrl}
                      rel="noreferrer noopener nofollow"
                      target="_blank"
                      className="hover:underline"
                    >
                      {fetch.sourceUrl}
                    </a>
                  </p>
                  {fetch.status === 'failed' && (
                    <p className="text-body-sm text-destructive">
                      {failure.key === undefined ? (
                        <span dir="ltr">{fetch.failure}</span>
                      ) : (
                        t(`failures.${failure.key}`)
                      )}
                      {failure.detail !== undefined && failure.key !== undefined && (
                        <>
                          {' '}
                          <span dir="ltr" className="text-code">
                            ({failure.detail})
                          </span>
                        </>
                      )}
                    </p>
                  )}
                  <p className="text-caption text-muted-foreground">
                    {t('position', { n: format.number(fetch.position + 1, 'integer') })} ·{' '}
                    {t('requestedBy', {
                      name:
                        fetch.requestedBy === null
                          ? tAdmin('auditLog.system')
                          : (names.get(fetch.requestedBy) ?? tAdmin('unknownUser')),
                      date: format.dateTime(new Date(fetch.createdAt), 'long'),
                    })}
                    {fetch.finishedAt !== null && (
                      <>
                        {' '}
                        ·{' '}
                        {t('finishedOn', {
                          date: format.dateTime(new Date(fetch.finishedAt), 'long'),
                        })}
                      </>
                    )}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {nextCursor !== null && (
        <p>
          <Link
            href={imageFetchesHref(filter, nextCursor)}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('more')}
          </Link>
        </p>
      )}
    </>
  );
}
