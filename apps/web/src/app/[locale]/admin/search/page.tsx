import { Trash2 } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { ActionButton } from '@/components/forms/action-button';
import { StopWordsForm } from '@/components/sellers/stop-words-form';
import { SynonymsForm } from '@/components/sellers/synonyms-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { requireStaff } from '@/lib/admin/server';
import { loadLanguages } from '@/lib/catalog/server';
import { addSynonyms, deleteSynonyms, rebuildSearch, saveStopWords } from '@/lib/sellers/actions';
import { searchAdminPath, wordsText } from '@/lib/sellers/forms';
import { loadStopWords, loadSynonyms } from '@/lib/sellers/server';
import { cn } from '@/lib/utils';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const LANGUAGE_CODE = /^[a-z]{2}$/;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.search' });
  return { title: t('title') };
}

/** The words search treats specially, per language, and the rebuild of every document. */
export default async function SearchAdminPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const query = await searchParams;
  const requested = typeof query.language === 'string' ? query.language : '';
  const [claims, languages] = await Promise.all([
    requireStaff(locale, searchAdminPath()),
    loadLanguages(locale),
  ]);
  const language =
    LANGUAGE_CODE.test(requested) && languages.some((candidate) => candidate.code === requested)
      ? requested
      : (languages.find((candidate) => candidate.code === locale)?.code ??
        languages[0]?.code ??
        locale);
  const [stopWords, groups, t, format] = await Promise.all([
    loadStopWords(locale, language),
    loadSynonyms(locale, language),
    getTranslations('admin.search'),
    getFormatter(),
  ]);
  const editable = isAdmin(claims.roles);
  const options = languages.map((candidate) => ({
    code: candidate.code,
    name: candidate.nativeName,
  }));

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>
      <nav aria-label={t('languageLabel')}>
        <ul className="flex flex-wrap gap-2">
          {options.map((option) => (
            <li key={option.code}>
              <Link
                href={searchAdminPath(`?language=${option.code}`)}
                aria-current={option.code === language ? 'page' : undefined}
                className={cn(
                  'inline-flex h-9 items-center rounded-full border px-4 text-label transition-colors',
                  option.code === language
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-input text-muted-foreground hover:text-foreground',
                )}
              >
                {option.name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <Card>
        <CardHeader>
          <CardTitle>{t('stopWords.title')}</CardTitle>
          <CardDescription>{t('stopWords.intro')}</CardDescription>
        </CardHeader>
        <CardContent>
          <StopWordsForm
            key={language}
            words={wordsText(stopWords.words)}
            action={saveStopWords.bind(null, locale, language)}
            readOnly={!editable}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('synonyms.title')}</CardTitle>
          <CardDescription>{t('synonyms.intro')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {groups.length === 0 ? (
            <p className="text-body-sm text-muted-foreground">{t('synonyms.empty')}</p>
          ) : (
            <ul className="divide-y">
              {groups.map((group) => (
                <li
                  key={group.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                >
                  <div>
                    <p dir="auto" className="text-body">
                      {group.words.map((entry) => entry.word).join(t('synonyms.separator'))}
                    </p>
                    <p className="text-caption text-muted-foreground">
                      {t('synonyms.addedOn', {
                        date: format.dateTime(new Date(group.createdAt), 'short'),
                      })}
                    </p>
                  </div>
                  {editable && (
                    <ActionButton
                      action={deleteSynonyms.bind(null, locale, group.id)}
                      variant="ghost"
                      size="icon-sm"
                      confirmMessage={t('synonyms.confirmDelete')}
                      aria-label={t('synonyms.delete')}
                    >
                      <Trash2 aria-hidden="true" className="text-destructive" />
                    </ActionButton>
                  )}
                </li>
              ))}
            </ul>
          )}
          {editable && (
            <div className="border-t pt-6">
              <SynonymsForm
                languages={options}
                language={language}
                action={addSynonyms.bind(null, locale)}
              />
            </div>
          )}
        </CardContent>
      </Card>

      {editable && (
        <Card>
          <CardHeader>
            <CardTitle>{t('rebuild.title')}</CardTitle>
            <CardDescription>{t('rebuild.intro')}</CardDescription>
          </CardHeader>
          <CardContent>
            <ActionButton
              action={rebuildSearch.bind(null, locale)}
              variant="outline"
              confirmMessage={t('rebuild.confirm')}
            >
              {t('rebuild.button')}
            </ActionButton>
            <p className="mt-2 text-caption text-muted-foreground">{t('rebuild.queued')}</p>
          </CardContent>
        </Card>
      )}
    </>
  );
}
