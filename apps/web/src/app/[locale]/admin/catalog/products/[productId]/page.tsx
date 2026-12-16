import { ArrowDown, ArrowUp, CircleAlert, Trash2 } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { ProductCompletenessBadge } from '@/components/catalog/completeness-badge';
import { ImageUploader } from '@/components/catalog/image-uploader';
import { ProductForm } from '@/components/catalog/product-form';
import { PublishGaps } from '@/components/catalog/publish-gaps';
import { ActionButton } from '@/components/forms/action-button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { loadUserNames, requireStaff } from '@/lib/admin/server';
import {
  attachProductImage,
  deleteProduct,
  publishProduct,
  removeProductImage,
  reorderProductImages,
  requestImageUpload,
  saveProduct,
  unpublishProduct,
} from '@/lib/catalog/actions';
import {
  languageOrder,
  MAX_IMAGE_BYTES,
  MAX_PRODUCT_IMAGES,
  movedImageIds,
  nameOf,
  productsPath,
  productValuesOf,
} from '@/lib/catalog/forms';
import { orderedLanguages } from '@/lib/catalog/options';
import { duplicatesHref } from '@/lib/catalog/ops';
import { loadLanguages, loadProduct, loadProductOptions } from '@/lib/catalog/server';
import { productFormOptions } from '@/lib/catalog/view';

interface PageProps {
  params: Promise<{ locale: string; productId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { productId } = await params;
  const [product, languages, t] = await Promise.all([
    loadProduct(locale, productId),
    loadLanguages(locale),
    getTranslations({ locale, namespace: 'admin.catalog.products' }),
  ]);
  return {
    title: nameOf(product.translations, languageOrder(locale, languages), t('untitled')),
  };
}

export default async function ProductPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { productId } = await params;
  const [claims, product, languages, options, t, tAdmin, format] = await Promise.all([
    requireStaff(locale, productsPath(`/${productId}`)),
    loadProduct(locale, productId),
    loadLanguages(locale),
    loadProductOptions(locale),
    getTranslations('admin.catalog.products'),
    getTranslations('admin'),
    getFormatter(),
  ]);
  const names = await loadUserNames(locale, product.updatedBy === null ? [] : [product.updatedBy]);
  const order = languageOrder(locale, languages);
  const columns = orderedLanguages(languages, order);
  const name = nameOf(product.translations, order, t('untitled'));
  const admin = isAdmin(claims.roles);
  const deleted = product.deletedAt !== null;
  const editable = admin && !deleted;
  const bind = <A extends unknown[], R>(action: (locale: string, id: string, ...rest: A) => R) =>
    action.bind(null, locale, product.id);

  return (
    <>
      <div className="space-y-2">
        <p className="text-label text-primary">{t('title')}</p>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-h2">{name}</h2>
          <ProductCompletenessBadge product={product} />
        </div>
        <p className="text-body-sm text-muted-foreground">
          {product.updatedBy === null
            ? t('created', { date: format.dateTime(new Date(product.createdAt), 'long') })
            : t('changedBy', {
                name: names.get(product.updatedBy) ?? tAdmin('unknownUser'),
                date: format.dateTime(new Date(product.updatedAt), 'long'),
              })}
          {!deleted && (
            <>
              {' '}
              ·{' '}
              <Link href={duplicatesHref({ productId: product.id })} className="hover:underline">
                {t('lookalikes')}
              </Link>
            </>
          )}
        </p>
      </div>

      {deleted && product.deletedAt !== null && (
        <Alert variant="destructive" icon={<CircleAlert />}>
          <AlertDescription>
            {t('delete.deleted', { date: format.dateTime(new Date(product.deletedAt), 'long') })}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t('publish.title')}</CardTitle>
          <CardDescription>{t('publish.intro')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-body-sm">
            {product.status === 'published' && product.publishedAt !== null
              ? t('publish.live', {
                  date: format.dateTime(new Date(product.publishedAt), 'long'),
                })
              : t('publish.draft')}
          </p>
          {product.status === 'draft' && (
            <PublishGaps gaps={product.publishGaps} languages={columns} />
          )}
          {editable &&
            (product.status === 'published' ? (
              <ActionButton
                action={bind(unpublishProduct).bind(null, product.version)}
                variant="outline"
                confirmMessage={t('publish.confirmUnpublish')}
              >
                {t('publish.unpublish')}
              </ActionButton>
            ) : (
              <ActionButton
                action={bind(publishProduct).bind(null, product.version)}
                disabled={product.publishGaps.length > 0}
              >
                {t('publish.publish')}
              </ActionButton>
            ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('details')}</CardTitle>
          {!editable && <CardDescription>{tAdmin('readOnly')}</CardDescription>}
        </CardHeader>
        <CardContent>
          <ProductForm
            languages={columns}
            options={productFormOptions(options, locale, order)}
            product={{
              ...productValuesOf(product),
              version: product.version,
              missingLanguages: product.missingLanguages,
            }}
            action={bind(saveProduct)}
            readOnly={!editable}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('images.title')}</CardTitle>
          <CardDescription>
            {t('images.intro', {
              max: format.number(MAX_PRODUCT_IMAGES, 'integer'),
              size: format.number(MAX_IMAGE_BYTES / 1_048_576, 'integer'),
            })}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {product.images.length === 0 ? (
            <p className="text-body-sm text-muted-foreground">{t('images.empty')}</p>
          ) : (
            <ol className="grid gap-3 sm:grid-cols-2">
              {product.images.map((image, at) => (
                <li key={image.id} className="flex items-center gap-3 rounded-xl border p-3">
                  {/* The bucket's signed or public links change per environment, so next/image cannot be configured for them. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={image.url}
                    alt={t('images.alt', { n: format.number(at + 1, 'integer') })}
                    width={96}
                    height={96}
                    loading="lazy"
                    className="size-24 shrink-0 rounded-md bg-muted object-cover"
                  />
                  <div className="min-w-0 flex-1 space-y-2">
                    <p className="text-body-sm">
                      {at === 0
                        ? t('images.main')
                        : t('images.position', { n: format.number(at + 1, 'integer') })}
                    </p>
                    {editable && (
                      <div className="flex flex-wrap gap-1">
                        <ActionButton
                          action={bind(reorderProductImages).bind(
                            null,
                            movedImageIds(product.images, image.id, -1),
                          )}
                          variant="ghost"
                          size="icon-sm"
                          disabled={at === 0}
                          aria-label={t('images.moveUp')}
                        >
                          <ArrowUp aria-hidden="true" />
                        </ActionButton>
                        <ActionButton
                          action={bind(reorderProductImages).bind(
                            null,
                            movedImageIds(product.images, image.id, 1),
                          )}
                          variant="ghost"
                          size="icon-sm"
                          disabled={at === product.images.length - 1}
                          aria-label={t('images.moveDown')}
                        >
                          <ArrowDown aria-hidden="true" />
                        </ActionButton>
                        <ActionButton
                          action={bind(removeProductImage).bind(null, image.id)}
                          variant="ghost"
                          size="icon-sm"
                          confirmMessage={t('images.confirmRemove')}
                          aria-label={t('images.remove')}
                        >
                          <Trash2 aria-hidden="true" className="text-destructive" />
                        </ActionButton>
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
          {editable &&
            (product.images.length >= MAX_PRODUCT_IMAGES ? (
              <p className="text-body-sm text-muted-foreground">{t('images.full')}</p>
            ) : (
              <ImageUploader
                request={requestImageUpload.bind(null, locale)}
                attach={bind(attachProductImage)}
              />
            ))}
        </CardContent>
      </Card>

      {editable && (
        <Card>
          <CardHeader>
            <CardTitle>{t('delete.title')}</CardTitle>
            <CardDescription>{t('delete.intro')}</CardDescription>
          </CardHeader>
          <CardContent>
            <ActionButton
              action={bind(deleteProduct)}
              variant="destructive"
              confirmMessage={t('delete.confirm', { name })}
            >
              {t('delete.button')}
            </ActionButton>
          </CardContent>
        </Card>
      )}
    </>
  );
}
