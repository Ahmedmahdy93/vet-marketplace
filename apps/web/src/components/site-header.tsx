import {
  Building2,
  LayoutGrid,
  LogOut,
  ShieldCheck,
  ShoppingCart,
  Store,
  Tags,
  UserRound,
} from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { RegionPicker } from '@/components/region-picker';
import { SearchBox } from '@/components/storefront/search-box';
import { Button, buttonVariants } from '@/components/ui/button';
import { getPathname, Link } from '@/i18n/navigation';
import { isStaff } from '@/lib/admin/forms';
import { signOut } from '@/lib/auth/actions';
import { currentClaims } from '@/lib/auth/server';
import { publicBrandPath, publicCategoryPath, searchPath } from '@/lib/catalog/public';
import { CART_ENTRY_PATH } from '@/lib/orders/forms';
import { SELLER_AREA_PATH } from '@/lib/seller/forms';
import { onSellerTeam } from '@/lib/seller/server';
import { LanguageSwitcher } from './language-switcher';

export async function SiteHeader() {
  const [t, locale, claims] = await Promise.all([getTranslations(), getLocale(), currentClaims()]);
  // The dashboard link shows only to people on a store's team; everyone else finds it in the footer.
  const seller = claims !== undefined && (await onSellerTeam(locale));
  return (
    <header className="sticky top-0 z-(--z-sticky) border-b bg-background/90 backdrop-blur print:hidden">
      <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 md:px-6">
        <div className="flex min-w-0 items-center gap-1">
          <Link href="/" className="shrink-0 text-title whitespace-nowrap text-primary">
            {t('app.name')}
          </Link>
          <Link
            href={publicCategoryPath()}
            aria-label={t('nav.catalog')}
            className={buttonVariants({ variant: 'ghost', size: 'sm' })}
          >
            <LayoutGrid aria-hidden="true" />
            <span className="hidden sm:inline">{t('nav.catalog')}</span>
          </Link>
          <Link
            href={publicBrandPath()}
            aria-label={t('nav.brands')}
            className={buttonVariants({ variant: 'ghost', size: 'sm' })}
          >
            <Tags aria-hidden="true" />
            <span className="hidden sm:inline">{t('nav.brands')}</span>
          </Link>
        </div>
        {/* On phones the search and the governorate wrap onto a second row. */}
        <div className="order-last flex w-full items-center gap-2 md:order-none md:w-auto md:flex-1 md:justify-center">
          <SearchBox action={getPathname({ href: searchPath(), locale })} className="max-w-md" />
          <RegionPicker compact />
        </div>
        <nav aria-label={t('nav.account')} className="flex items-center gap-1">
          {claims !== undefined ? (
            <>
              {/* Icons alone on phones, with their names for assistive technology. */}
              {seller && (
                <Link
                  href={SELLER_AREA_PATH}
                  aria-label={t('nav.seller')}
                  className={buttonVariants({ variant: 'ghost', size: 'sm' })}
                >
                  <Store aria-hidden="true" />
                  <span className="hidden sm:inline">{t('nav.seller')}</span>
                </Link>
              )}
              <Link
                href={CART_ENTRY_PATH}
                aria-label={t('nav.cart')}
                className={buttonVariants({ variant: 'ghost', size: 'sm' })}
              >
                <ShoppingCart aria-hidden="true" />
                <span className="hidden sm:inline">{t('nav.cart')}</span>
              </Link>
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
