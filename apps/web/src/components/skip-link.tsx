import { getTranslations } from 'next-intl/server';

/** Keyboard users jump past the header; visible only while focused. */
export async function SkipLink() {
  const t = await getTranslations('nav');
  return (
    <a
      href="#main"
      className="sr-only focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-(--z-toast) focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-button focus:text-primary-foreground"
    >
      {t('skipToContent')}
    </a>
  );
}
