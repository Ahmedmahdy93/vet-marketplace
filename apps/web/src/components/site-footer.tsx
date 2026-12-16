import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { SELLER_AREA_PATH } from '@/lib/seller/forms';

export async function SiteFooter() {
  const t = await getTranslations();
  return (
    <footer className="border-t bg-card print:hidden">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-2 px-4 py-6 text-body-sm text-muted-foreground md:flex-row md:items-center md:justify-between md:px-6">
        <p>{t('footer.rights', { year: String(new Date().getFullYear()), name: t('app.name') })}</p>
        <p className="flex flex-wrap gap-x-4 gap-y-1">
          <span>{t('footer.egyptOnly')}</span>
          <Link href={SELLER_AREA_PATH} className="text-primary underline-offset-4 hover:underline">
            {t('footer.sell')}
          </Link>
        </p>
      </div>
    </footer>
  );
}
