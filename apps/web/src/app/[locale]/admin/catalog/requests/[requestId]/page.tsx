import { Search } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { ApprovalForm, RejectionForm } from '@/components/catalog/request-decision-forms';
import { DetailItem } from '@/components/detail-item';
import { RequestStatusBadge } from '@/components/sellers/status-badges';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { getPathname, Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { loadUserNames, requireStaff } from '@/lib/admin/server';
import { approveProductRequest, rejectProductRequest } from '@/lib/catalog/actions';
import { languageOrder, nameOf, pickText, productsPath } from '@/lib/catalog/forms';
import { orderedLanguages } from '@/lib/catalog/options';
import { requestPath, requestsPath } from '@/lib/catalog/ops';
import { loadLanguages, loadProductOptions, loadProductRequest } from '@/lib/catalog/server';
import { productFormOptions } from '@/lib/catalog/view';
import { sellerPath } from '@/lib/sellers/forms';
import { loadProductsByIds, searchPublishedProducts } from '@/lib/sellers/server';

interface PageProps {
  params: Promise<{ locale: string; requestId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { requestId } = await params;
  const request = await loadProductRequest(locale, requestId);
  return { title: request.productName };
}

/** One request: what the seller asked for, with the photos, and the decision for administrators. */
export default async function RequestPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const { requestId } = await params;
  const query = await searchParams;
  const q = typeof query.q === 'string' ? query.q.trim().slice(0, 80) : '';
  const path = requestPath(requestId);
  const [claims, request, languages, options, t, tAdmin, format] = await Promise.all([
    requireStaff(locale, path),
    loadProductRequest(locale, requestId),
    loadLanguages(locale),
    loadProductOptions(locale),
    getTranslations('admin.requests'),
    getTranslations('admin'),
    getFormatter(),
  ]);
  const editable = isAdmin(claims.roles) && request.status === 'open';
  const order = languageOrder(locale, languages);
  const [found, linked, names] = await Promise.all([
    editable ? searchPublishedProducts(locale, q === '' ? request.productName : q) : [],
    request.productId === null
      ? new Map<string, never>()
      : loadProductsByIds(locale, [request.productId]),
    loadUserNames(locale, [
      request.requestedBy,
      ...(request.decidedBy === null ? [] : [request.decidedBy]),
    ]),
  ]);
  const choices = found.map((product) => ({
    id: product.id,
    name: pickText(product.translations, order)?.text.name ?? product.id,
    caption: product.barcode,
  }));
  const category = options.categories.find((term) => term.id === request.categoryId);
  const linkedProduct = request.productId === null ? undefined : linked.get(request.productId);
  const linkedName =
    linkedProduct === undefined
      ? undefined
      : pickText(linkedProduct.translations, order)?.text.name;

  return (
    <>
      <div>
        <Link href={requestsPath()} className="text-label text-primary hover:underline">
          {t('title')}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h2 dir="auto" lang={request.nameLanguage} className="text-h2">
            {request.productName}
          </h2>
          <RequestStatusBadge status={request.status} />
        </div>
        <p className="mt-1 text-body-sm text-muted-foreground">
          <Link href={sellerPath(request.sellerId)} className="hover:underline">
            {request.sellerName ?? t('unknownSeller')}
          </Link>{' '}
          · {t('by', { name: names.get(request.requestedBy) ?? tAdmin('unknownUser') })} ·{' '}
          {t('requestedOn', { date: format.dateTime(new Date(request.createdAt), 'long') })}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('details.title')}</CardTitle>
          <CardDescription>{t('details.intro')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid gap-4 sm:grid-cols-2">
            <DetailItem label={t('details.brand')}>
              {request.brandText ?? (
                <span className="text-muted-foreground">{t('details.none')}</span>
              )}
            </DetailItem>
            <DetailItem label={t('details.barcode')} ltr>
              {request.barcode ?? (
                <span className="text-muted-foreground">{t('details.none')}</span>
              )}
            </DetailItem>
            <DetailItem label={t('details.pack')}>
              {request.packText ?? (
                <span className="text-muted-foreground">{t('details.none')}</span>
              )}
            </DetailItem>
            <DetailItem label={t('details.category')}>
              {category === undefined ? (
                <span className="text-muted-foreground">{t('details.none')}</span>
              ) : (
                nameOf(category.translations, order, category.id)
              )}
            </DetailItem>
          </dl>
          {request.details !== null && (
            <div>
              <p className="text-caption text-muted-foreground">{t('details.details')}</p>
              <p
                dir="auto"
                lang={request.detailsLanguage ?? undefined}
                className="mt-1 text-body whitespace-pre-wrap"
              >
                {request.details}
              </p>
            </div>
          )}
          {request.images.length > 0 && (
            <ul className="flex flex-wrap gap-3">
              {request.images.map((image, index) => (
                <li key={image.key}>
                  <a href={image.url} target="_blank" rel="noreferrer noopener">
                    {/* eslint-disable-next-line @next/next/no-img-element -- the bucket's own address, sized by the box */}
                    <img
                      src={image.url}
                      alt={t('details.photoAlt', { n: format.number(index + 1, 'integer') })}
                      className="size-28 rounded-md border object-cover"
                    />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {request.status !== 'open' && (
        <Card>
          <CardHeader>
            <CardTitle>{t('decision.title')}</CardTitle>
            {request.decidedAt !== null && (
              <CardDescription>
                {t('decision.decidedBy', {
                  name:
                    request.decidedBy === null
                      ? tAdmin('auditLog.system')
                      : (names.get(request.decidedBy) ?? tAdmin('unknownUser')),
                  date: format.dateTime(new Date(request.decidedAt), 'long'),
                })}
              </CardDescription>
            )}
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-body">{t(`decision.${request.status}`)}</p>
            {request.reason !== null && (
              <p dir="auto" className="rounded-md border bg-muted/40 p-3 text-body">
                {request.reason}
              </p>
            )}
            {request.productId !== null && (
              <Link
                href={productsPath(`/${request.productId}`)}
                className={buttonVariants({ variant: 'outline' })}
              >
                {t('decision.openProduct', { name: linkedName ?? t('decision.theProduct') })}
              </Link>
            )}
          </CardContent>
        </Card>
      )}

      {editable && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>{t('approve.title')}</CardTitle>
              <CardDescription>{t('approve.intro')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <form
                method="get"
                action={getPathname({ href: path, locale })}
                role="search"
                className="flex flex-wrap items-end gap-2"
              >
                <div className="flex min-w-60 flex-1 flex-col gap-1.5">
                  <label htmlFor="request-product-q" className="text-label">
                    {t('approve.query')}
                  </label>
                  <Input
                    id="request-product-q"
                    name="q"
                    type="search"
                    defaultValue={q === '' ? request.productName : q}
                    maxLength={80}
                    autoComplete="off"
                  />
                </div>
                <Button type="submit" variant="outline">
                  <Search aria-hidden="true" />
                  {t('approve.search')}
                </Button>
              </form>
              <ApprovalForm
                request={request}
                products={choices}
                languages={orderedLanguages(languages, order)}
                options={productFormOptions(options, locale, order)}
                action={approveProductRequest.bind(null, locale, request.id, order)}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t('reject.title')}</CardTitle>
              <CardDescription>{t('reject.intro')}</CardDescription>
            </CardHeader>
            <CardContent>
              <RejectionForm
                request={request}
                action={rejectProductRequest.bind(null, locale, request.id)}
              />
            </CardContent>
          </Card>
        </>
      )}
    </>
  );
}
