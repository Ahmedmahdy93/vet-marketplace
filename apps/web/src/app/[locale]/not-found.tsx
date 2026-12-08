import { getTranslations } from 'next-intl/server';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

export default async function NotFound() {
  const t = await getTranslations('errors');
  return (
    <section className="mx-auto flex w-full max-w-7xl flex-col items-start gap-4 px-4 py-16 md:px-6">
      <h1 className="text-h1">{t('notFound.title')}</h1>
      <p className="max-w-prose text-body-lg text-muted-foreground">{t('notFound.detail')}</p>
      <Button nativeButton={false} render={<Link href="/" />}>
        {t('backHome')}
      </Button>
    </section>
  );
}
