import { CircleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getFormatter, getTranslations } from 'next-intl/server';
import { TermCompletenessBadge } from '@/components/catalog/completeness-badge';
import { TermForm } from '@/components/catalog/term-form';
import { ActionButton } from '@/components/forms/action-button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { loadUserNames, requireStaff } from '@/lib/admin/server';
import { deleteTerm, saveTerm } from '@/lib/catalog/actions';
import {
  isTermKind,
  KIND_KEYS,
  languageOrder,
  nameOf,
  TERM_RULES,
  type TermKind,
  termsPath,
  termValuesOf,
} from '@/lib/catalog/forms';
import { orderedLanguages, parentOptions } from '@/lib/catalog/options';
import { loadLanguages, loadTerm, loadTerms } from '@/lib/catalog/server';

interface PageProps {
  params: Promise<{ locale: string; kind: string; termId: string }>;
}

const kindOf = (kind: string): TermKind => {
  if (!isTermKind(kind)) notFound();
  return kind;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { kind: rawKind, termId } = await params;
  const kind = kindOf(rawKind);
  const [term, languages, t] = await Promise.all([
    loadTerm(locale, kind, termId),
    loadLanguages(locale),
    getTranslations({ locale, namespace: 'admin.catalog.terms' }),
  ]);
  return { title: nameOf(term.translations, languageOrder(locale, languages), t('untitled')) };
}

export default async function TermPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { kind: rawKind, termId } = await params;
  const kind = kindOf(rawKind);
  const [claims, term, languages, categories, t, tAdmin, format] = await Promise.all([
    requireStaff(locale, termsPath(kind, `/${termId}`)),
    loadTerm(locale, kind, termId),
    loadLanguages(locale),
    TERM_RULES[kind].parent ? loadTerms(locale, 'categories') : Promise.resolve([]),
    getTranslations('admin.catalog.terms'),
    getTranslations('admin'),
    getFormatter(),
  ]);
  const names = await loadUserNames(locale, term.updatedBy === null ? [] : [term.updatedBy]);
  const order = languageOrder(locale, languages);
  const name = nameOf(term.translations, order, t('untitled'));
  const editable = isAdmin(claims.roles) && term.deletedAt === null;

  return (
    <>
      <div className="space-y-2">
        <p className="text-label text-primary">{t(`kinds.${KIND_KEYS[kind]}`)}</p>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-h2">{name}</h2>
          <TermCompletenessBadge term={term} />
        </div>
        <p className="text-body-sm text-muted-foreground">
          {term.updatedBy === null
            ? t('created', { date: format.dateTime(new Date(term.createdAt), 'long') })
            : t('changedBy', {
                name: names.get(term.updatedBy) ?? tAdmin('unknownUser'),
                date: format.dateTime(new Date(term.updatedAt), 'long'),
              })}
        </p>
      </div>
      {term.deletedAt !== null && (
        <Alert variant="destructive" icon={<CircleAlert />}>
          <AlertDescription>
            {t('deletedOn', { date: format.dateTime(new Date(term.deletedAt), 'long') })}
          </AlertDescription>
        </Alert>
      )}
      <Card>
        <CardHeader>
          <CardTitle>{t('details')}</CardTitle>
          {!editable && <CardDescription>{tAdmin('readOnly')}</CardDescription>}
        </CardHeader>
        <CardContent>
          <TermForm
            kind={kind}
            languages={orderedLanguages(languages, order)}
            parents={parentOptions(categories, locale, order, term.id)}
            term={{
              ...termValuesOf(term),
              version: term.version,
              missingLanguages: term.missingLanguages,
            }}
            action={saveTerm.bind(null, locale, kind, term.id)}
            readOnly={!editable}
          />
        </CardContent>
      </Card>
      {editable && (
        <Card>
          <CardHeader>
            <CardTitle>{t('delete.title')}</CardTitle>
            <CardDescription>{t('delete.intro')}</CardDescription>
          </CardHeader>
          <CardContent>
            <ActionButton
              action={deleteTerm.bind(null, locale, kind, term.id)}
              variant="destructive"
              confirmMessage={t('delete.confirm', { name })}
            >
              {t('delete.button')}
            </ActionButton>
          </CardContent>
        </Card>
      )}
    </>
  );
}
