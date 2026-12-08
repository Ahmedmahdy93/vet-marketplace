import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { LanguageSwitcher } from './language-switcher';

export async function SiteHeader() {
  const t = await getTranslations('app');
  return (
    <header className="sticky top-0 z-(--z-sticky) border-b bg-background/90 backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-7xl items-center justify-between gap-4 px-4 md:px-6">
        <Link href="/" className="text-title text-primary">
          {t('name')}
        </Link>
        <LanguageSwitcher />
      </div>
    </header>
  );
}
