import { getTranslations } from 'next-intl/server';

export async function SiteFooter() {
  const t = await getTranslations();
  return (
    <footer className="border-t bg-card">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-2 px-4 py-6 text-body-sm text-muted-foreground md:flex-row md:items-center md:justify-between md:px-6">
        <p>{t('footer.rights', { year: String(new Date().getFullYear()), name: t('app.name') })}</p>
        <p>{t('footer.egyptOnly')}</p>
      </div>
    </footer>
  );
}
