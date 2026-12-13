import { Building2, LayoutGrid, LogOut, ShieldCheck, UserRound } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { Button, buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { isStaff } from '@/lib/admin/forms';
import { signOut } from '@/lib/auth/actions';
import { currentClaims } from '@/lib/auth/server';
import { LanguageSwitcher } from './language-switcher';

export async function SiteHeader() {
  const [t, locale, claims] = await Promise.all([getTranslations(), getLocale(), currentClaims()]);
  return (
    <header className="sticky top-0 z-(--z-sticky) border-b bg-background/90 backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-7xl items-center justify-between gap-4 px-4 md:px-6">
        <div className="flex min-w-0 items-center gap-1">
          <Link href="/" className="shrink-0 text-title whitespace-nowrap text-primary">
            {t('app.name')}
          </Link>
          <Link
            href="/categories"
            aria-label={t('nav.catalog')}
            className={buttonVariants({ variant: 'ghost', size: 'sm' })}
          >
            <LayoutGrid aria-hidden="true" />
            <span className="hidden sm:inline">{t('nav.catalog')}</span>
          </Link>
        </div>
        <nav aria-label={t('nav.account')} className="flex items-center gap-1">
          {claims !== undefined ? (
            <>
              {/* Icons alone on phones, with their names for assistive technology. */}
              <Link
                href="/organizations"
                aria-label={t('nav.organizations')}
                className={buttonVariants({ variant: 'ghost', size: 'sm' })}
              >
                <Building2 aria-hidden="true" />
                <span className="hidden sm:inline">{t('nav.organizations')}</span>
              </Link>
              {isStaff(claims.roles) && (
                <Link
                  href="/admin"
                  aria-label={t('nav.admin')}
                  className={buttonVariants({ variant: 'ghost', size: 'sm' })}
                >
                  <ShieldCheck aria-hidden="true" />
                  <span className="hidden sm:inline">{t('nav.admin')}</span>
                </Link>
              )}
              <Link
                href="/account"
                aria-label={t('nav.account')}
                className={buttonVariants({ variant: 'ghost', size: 'sm' })}
              >
                <UserRound aria-hidden="true" />
                <span className="hidden sm:inline">{t('nav.account')}</span>
              </Link>
              <form action={signOut.bind(null, locale)}>
                <Button
                  type="submit"
                  variant="ghost"
                  size="sm"
                  aria-label={t('nav.signOut')}
                  className="max-sm:size-9 max-sm:px-0"
                >
                  <LogOut aria-hidden="true" />
                  <span className="hidden sm:inline">{t('nav.signOut')}</span>
                </Button>
              </form>
            </>
          ) : (
            <Link href="/sign-in" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              {t('nav.signIn')}
            </Link>
          )}
          <LanguageSwitcher />
        </nav>
      </div>
    </header>
  );
}
