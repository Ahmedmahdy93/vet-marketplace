import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link, redirect } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { cartEntry, cartPath } from '@/lib/orders/forms';
import { loadMyOrganizations } from '@/lib/orders/server';

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'buyer.cart' });
  return { title: t('title') };
}

/**
 * The header's cart: a cart belongs to one of the person's organizations, so a person with one
 * goes straight to it, with several chooses, and with none is invited to create one.
 */
export default async function CartEntryPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const organizations = await loadMyOrganizations(locale);
  const entry = cartEntry(organizations);
  if (entry !== undefined) redirect({ href: entry, locale });
  const [t, buyerTypes] = await Promise.all([
    getTranslations('buyer.cart'),
    getTranslations('organizations.buyerTypes'),
  ]);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 md:px-6 md:py-12">
      <h1 className="text-h1">{t('title')}</h1>
      {organizations.length === 0 ? (
        <div className="mt-6 rounded-lg border border-dashed p-6 text-center">
          <p className="text-body-sm text-muted-foreground">{t('noOrganization')}</p>
          <Link href="/organizations/new" className={buttonVariants({ className: 'mt-4' })}>
            {t('createOrganization')}
          </Link>
        </div>
      ) : (
        <>
          <p className="mt-2 text-body-sm text-muted-foreground">{t('chooseOrganization')}</p>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2">
            {organizations.map((organization) => (
              <li key={organization.id}>
                <Link
                  href={cartPath(organization.id)}
                  className="block h-full rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Card className="h-full transition-colors hover:bg-accent/40">
                    <CardHeader>
                      <CardTitle>{organization.name}</CardTitle>
                      <CardDescription>{buyerTypes(organization.buyerType)}</CardDescription>
                    </CardHeader>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
