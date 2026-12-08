import { ShieldCheck, Tags, Wallet } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';

const POINTS = [
  { key: 'suppliers', Icon: ShieldCheck },
  { key: 'prices', Icon: Tags },
  { key: 'payment', Icon: Wallet },
] as const;

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  await resolveLocale(params);
  const t = await getTranslations('home');

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-12 md:px-6 md:py-20">
      <p className="text-label text-primary">{t('eyebrow')}</p>
      <h1 className="mt-3 max-w-2xl text-h1 md:text-display">{t('title')}</h1>
      <p className="mt-4 max-w-2xl text-body-lg text-muted-foreground">{t('intro')}</p>

      <ul className="mt-10 grid gap-4 sm:grid-cols-3">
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

      <p className="mt-10 text-body-sm text-muted-foreground">{t('soon')}</p>
    </section>
  );
}
