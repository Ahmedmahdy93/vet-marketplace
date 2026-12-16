import { Search } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { OfferForm } from '@/components/sellers/offer-form';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { getPathname, Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { saveMyOffer } from '@/lib/seller/actions';
import {
  canListOffers,
  myOffersPath,
  myRequestsPath,
  type ProductChoice,
  productChoice,
} from '@/lib/seller/forms';
import { findPublishedProducts, loadMySeller, loadPublicProductsByIds } from '@/lib/seller/server';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'seller.offers' });
  return { title: t('new') };
}

/** Lists a published product: found the way buyers search, or named by an approved request. */
export default async function NewMyOfferPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const query = await searchParams;
  const q = typeof query.q === 'string' ? query.q.trim().slice(0, 80) : '';
  const chosen =
    typeof query.productId === 'string' && UUID.test(query.productId)
      ? query.productId.toLowerCase()
      : undefined;
  const path = myOffersPath(sellerId, '/new');
  const [seller, t, tOffers] = await Promise.all([
    loadMySeller(locale, sellerId),
    getTranslations('seller.offers'),
    getTranslations('admin.offers'),
  ]);
  let choices: ProductChoice[];
  if (chosen !== undefined && q === '') {
    const product = (await loadPublicProductsByIds(locale, [chosen])).get(chosen);
    choices = product === undefined ? [] : [productChoice(product)];
  } else {
    choices = (await findPublishedProducts(locale, q === '' ? undefined : q)).map(productChoice);
  }

  return (
    <>
      <div>
        <Link href={myOffersPath(seller.id)} className="text-label text-primary hover:underline">
          {t('title')}
        </Link>
        <h2 className="text-h2">{t('new')}</h2>
        <p className="mt-1 text-body-sm text-muted-foreground">{t('newIntro')}</p>
      </div>
      {canListOffers(seller) ? (
        <Card>
          <CardHeader>
            <CardTitle>{tOffers('form.findProduct')}</CardTitle>
            <CardDescription>{t('findProductHint')}</CardDescription>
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
                  {tOffers('form.productQuery')}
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
                {tOffers('form.findProductSubmit')}
              </Button>
            </form>
            <p className="text-body-sm text-muted-foreground">
              {t('missing')}{' '}
              <Link
                href={myRequestsPath(seller.id, '/new')}
                className="text-primary hover:underline"
              >
                {t('missingLink')}
              </Link>
            </p>
            <OfferForm
              products={choices}
              productId={chosen}
              action={saveMyOffer.bind(null, locale, seller.id, null)}
            />
          </CardContent>
        </Card>
      ) : (
        <p className="rounded-lg border bg-muted/40 p-4 text-body-sm">{t('notActive')}</p>
      )}
    </>
  );
}
