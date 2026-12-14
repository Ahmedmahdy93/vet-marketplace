import { CircleCheck, ShieldCheck, Tags, Wallet } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { SearchBox } from '@/components/storefront/search-box';
import { getPathname, Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { currentClaims } from '@/lib/auth/server';
import { searchPath } from '@/lib/catalog/public';

const POINTS = [
  { key: 'suppliers', Icon: ShieldCheck },
  { key: 'prices', Icon: Tags },
  { key: 'payment', Icon: Wallet },
] as const;

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function HomePage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const [t, claims, query] = await Promise.all([
    getTranslations('home'),
    currentClaims(),
    searchParams,
  ]);

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-12 md:px-6 md:py-20">
      {query.erased === '1' && (
        <Alert variant="success" role="status" icon={<CircleCheck />} className="mb-8 max-w-2xl">
          <AlertDescription>{t('erased')}</AlertDescription>
        </Alert>
      )}
      <p className="text-label text-primary">{t('eyebrow')}</p>
      <h1 className="mt-3 max-w-2xl text-h1 md:text-display">{t('title')}</h1>
      <p className="mt-4 max-w-2xl text-body-lg text-muted-foreground">{t('intro')}</p>
      <SearchBox
        action={getPathname({ href: searchPath(), locale })}
        size="lg"
        className="mt-6 max-w-2xl"
      />

      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        {claims !== undefined ? (
          <>
            <Link href="/account" className={buttonVariants({ size: 'lg' })}>
              {t('cta.account')}
            </Link>
            <Link href="/categories" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
              {t('cta.catalog')}
            </Link>
          </>
        ) : (
          <>
            <Link href="/sign-up" className={buttonVariants({ size: 'lg' })}>
              {t('cta.signUp')}
            </Link>
            <Link href="/sign-in" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
              {t('cta.signIn')}
            </Link>
            <Link href="/categories" className={buttonVariants({ variant: 'ghost', size: 'lg' })}>
              {t('cta.catalog')}
            </Link>
          </>
        )}
      </div>

      <ul className="mt-12 grid gap-4 sm:grid-cols-3">
        {POINTS.map(({ key, Icon }) => (
          <li key={key}>
            <Card className="h-full">
              <CardHeader>
                <span className="flex size-11 items-center justify-center rounded-lg bg-secondary text-secondary-foreground">
                  <Icon aria-hidden="true" className="size-6" />
                </span>
                <CardTitle className="mt-2">{t(`points.${key}.title`)}</CardTitle>
                <CardDescription>{t(`points.${key}.text`)}</CardDescription>
              </CardHeader>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}
