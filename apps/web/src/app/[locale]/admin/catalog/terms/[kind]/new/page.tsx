import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { TermForm } from '@/components/catalog/term-form';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { requireStaff } from '@/lib/admin/server';
import { saveTerm } from '@/lib/catalog/actions';
import {
  isTermKind,
  KIND_KEYS,
  languageOrder,
  TERM_RULES,
  type TermKind,
  termsPath,
} from '@/lib/catalog/forms';
import { orderedLanguages, parentOptions } from '@/lib/catalog/options';
import { loadLanguages, loadTerms } from '@/lib/catalog/server';

interface PageProps {
  params: Promise<{ locale: string; kind: string }>;
}

const kindOf = (kind: string): TermKind => {
  if (!isTermKind(kind)) notFound();
  return kind;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const kind = kindOf((await params).kind);
  const t = await getTranslations({ locale, namespace: 'admin.catalog.terms' });
  return { title: t('new', { kind: KIND_KEYS[kind] }) };
}

/** Administrators only. */
export default async function NewTermPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const kind = kindOf((await params).kind);
  const claims = await requireStaff(locale, termsPath(kind, '/new'));
  if (!isAdmin(claims.roles)) notFound();
  const [languages, categories, t] = await Promise.all([
    loadLanguages(locale),
    TERM_RULES[kind].parent ? loadTerms(locale, 'categories') : Promise.resolve([]),
    getTranslations('admin.catalog.terms'),
  ]);
  const order = languageOrder(locale, languages);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('new', { kind: KIND_KEYS[kind] })}</CardTitle>
      </CardHeader>
      <CardContent>
        <TermForm
          kind={kind}
          languages={orderedLanguages(languages, order)}
          parents={parentOptions(categories, locale, order)}
          action={saveTerm.bind(null, locale, kind, null)}
        />
      </CardContent>
    </Card>
  );
}
