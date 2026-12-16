import { Search } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { OfferForm } from '@/components/sellers/offer-form';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { getPathname, Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { requireStaff } from '@/lib/admin/server';
import { languageOrder, pickText } from '@/lib/catalog/forms';
import { loadLanguages } from '@/lib/catalog/server';
import { saveOffer } from '@/lib/sellers/actions';
import { sellerPath } from '@/lib/sellers/forms';
import { loadSeller, searchPublishedProducts } from '@/lib/sellers/server';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.offers' });
  return { title: t('new') };
}

/** Administrators only: list a published product for a seller, the platform's own store included. */
export default async function NewOfferPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const query = await searchParams;
  const q = typeof query.q === 'string' ? query.q.trim().slice(0, 80) : '';
  const path = sellerPath(sellerId, '/offers/new');
  const claims = await requireStaff(locale, path);
  if (!isAdmin(claims.roles)) notFound();
  const [seller, products, languages, t] = await Promise.all([
    loadSeller(locale, sellerId),
    searchPublishedProducts(locale, q === '' ? undefined : q),
    loadLanguages(locale),
    getTranslations('admin.offers'),
  ]);
  const order = languageOrder(locale, languages);
  const choices = products.map((product) => ({
    id: product.id,
    name: pickText(product.translations, order)?.text.name ?? product.id,
    barcode: product.barcode,
  }));

  return (
    <>
      <div>
        <Link
          href={sellerPath(seller.id, '/offers')}
          className="text-label text-primary hover:underline"
        >
          {t('ofSeller', { name: seller.name })}
        </Link>
        <h2 className="text-h2">{t('new')}</h2>
        <p className="mt-1 text-body-sm text-muted-foreground">{t('newIntro')}</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{t('form.findProduct')}</CardTitle>
          <CardDescription>{t('form.findProductHint')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <form
            method="get"
            action={getPathname({ href: path, locale })}
            role="search"
            className="flex flex-wrap items-end gap-2"
          >
            <div className="flex min-w-60 flex-1 flex-col gap-1.5">
              <label htmlFor="offer-product-q" className="text-label">
                {t('form.productQuery')}
              </label>
              <Input
                id="offer-product-q"
                name="q"
                type="search"
                defaultValue={q}
                maxLength={80}
                autoComplete="off"
              />
            </div>
            <Button type="submit" variant="outline">
              <Search aria-hidden="true" />
              {t('form.findProductSubmit')}
            </Button>
          </form>
          <OfferForm products={choices} action={saveOffer.bind(null, locale, seller.id, null)} />
        </CardContent>
      </Card>
    </>
  );
}
