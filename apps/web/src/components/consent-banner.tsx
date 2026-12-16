import { cookies } from 'next/headers';
import { getLocale, getTranslations } from 'next-intl/server';
import { Button } from '@/components/ui/button';
import { recordConsent } from '@/lib/consent/actions';
import { CONSENT_COOKIE, isCurrentConsent, parseConsent } from '@/lib/consent/policy';

/** Shown until the device answers for the current policy version; see lib/consent. */
export async function ConsentBanner() {
  const jar = await cookies();
  if (isCurrentConsent(parseConsent(jar.get(CONSENT_COOKIE)?.value))) return null;
  const [t, locale] = await Promise.all([getTranslations('consent'), getLocale()]);
  const record = recordConsent.bind(null, locale);
  return (
    <>
      {/* Keeps the end of the page reachable while the banner floats over it. */}
      <div aria-hidden="true" className="h-72 sm:h-56 md:h-32 print:hidden" />
      <section
        aria-labelledby="consent-title"
        className="fixed inset-x-0 bottom-0 z-(--z-toast) border-t bg-card p-4 shadow-lg md:p-6 print:hidden"
      >
        <form
          action={record}
          className="mx-auto flex w-full max-w-7xl flex-col gap-4 md:flex-row md:items-center md:justify-between"
        >
          <div className="space-y-1">
            <h2 id="consent-title" className="text-title">
              {t('title')}
            </h2>
            <p className="max-w-prose text-body-sm text-muted-foreground">{t('text')}</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row md:shrink-0">
            <Button type="submit" name="decision" value="reject" variant="outline">
              {t('reject')}
            </Button>
            <Button type="submit" name="decision" value="accept">
              {t('accept')}
            </Button>
          </div>
        </form>
      </section>
    </>
  );
}
