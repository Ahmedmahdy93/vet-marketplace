'use client'; // Error boundaries are Client Components.

import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { SupportCode } from '@/components/support-code';
import { Button } from '@/components/ui/button';
import { errorDigest } from '@/lib/errors';

/** Anything a page throws lands here, inside the header and footer; `retry` re-renders the page. */
export default function LocaleError({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations('errors');
  const digest = errorDigest(error);

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <section className="mx-auto flex w-full max-w-7xl flex-col items-start gap-4 px-4 py-16 md:px-6">
      <h1 className="text-h1">{t('title')}</h1>
      <p className="max-w-prose text-body-lg text-muted-foreground">{t('detail')}</p>
      {digest !== undefined && <SupportCode label={t('supportCode')} code={digest} />}
      <Button onClick={retry}>{t('tryAgain')}</Button>
    </section>
  );
}
