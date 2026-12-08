import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { TermCompletenessBadge } from '@/components/catalog/completeness-badge';
import { ExportFailed } from '@/components/catalog/export-failed';
import { ExportLink } from '@/components/catalog/export-link';
import { LaunchTermsButton } from '@/components/catalog/launch-terms-button';
import { TermFilterForm } from '@/components/catalog/term-filter-form';
import { TermKindNav } from '@/components/catalog/term-kind-nav';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { requireStaff } from '@/lib/admin/server';
import { loadLaunchTerms } from '@/lib/catalog/actions';
import { exportPath } from '@/lib/catalog/csv';
import {
  byName,
  type CatalogTerm,
  categoryTree,
  isTermKind,
  KIND_KEYS,
  languageOrder,
  pickText,
  TERM_RULES,
  termFilterFrom,
  type TermKind,
  termsPath,
} from '@/lib/catalog/forms';
import { loadLanguages, loadTerms } from '@/lib/catalog/server';

interface PageProps {
  params: Promise<{ locale: string; kind: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const kindOf = (kind: string): TermKind => {
  if (!isTermKind(kind)) notFound();
  return kind;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const kind = kindOf((await params).kind);
  const t = await getTranslations({ locale, namespace: 'admin.catalog.terms' });
  return { title: t(`kinds.${KIND_KEYS[kind]}`) };
}

export default async function TermsPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const kind = kindOf((await params).kind);
  const query = await searchParams;
  const filter = termFilterFrom(kind, query);
  const [claims, terms, languages, t] = await Promise.all([
    requireStaff(locale, termsPath(kind)),
    loadTerms(locale, kind, filter),
    loadLanguages(locale),
    getTranslations('admin.catalog.terms'),
  ]);
  const order = languageOrder(locale, languages);
  const admin = isAdmin(claims.roles);
  const rules = TERM_RULES[kind];
  const nameOfTerm = (term: CatalogTerm) =>
    pickText(term.translations, order)?.text.name ?? t('untitled');

  const row = (term: CatalogTerm, child = false) => {
    const picked = pickText(term.translations, order);
    const detail = rules.code ? term.code : (picked?.text.slug ?? null);
    return (
      <div
        className={`flex flex-wrap items-center justify-between gap-3 p-4 ${child ? 'ps-10' : ''}`}
      >
        <div className="min-w-0 space-y-1">
          <p className="flex flex-wrap items-center gap-2">
            <Link
              href={termsPath(kind, `/${term.id}`)}
              lang={picked?.language}
              className="text-title hover:underline"
            >
              {picked?.text.name ?? t('untitled')}
            </Link>
            <TermCompletenessBadge term={term} />
          </p>
          {detail !== null && (
            <p dir="auto" className="text-code text-start text-muted-foreground">
              {detail}
            </p>
          )}
        </div>
        <Link
          href={termsPath(kind, `/${term.id}`)}
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          {t('edit')}
        </Link>
      </div>
    );
  };

  const list =
    kind === 'categories' ? (
      <ul className="divide-y rounded-xl border bg-card">
        {categoryTree(terms).map(({ term, children }) => (
          <li key={term.id}>
            {row(term)}
            {children.length > 0 && (
              <ul className="divide-y border-t">
                {children.map((childTerm) => (
                  <li key={childTerm.id}>{row(childTerm, true)}</li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    ) : (
      <ul className="divide-y rounded-xl border bg-card">
        {[...terms].sort(byName(locale, nameOfTerm)).map((term) => (
          <li key={term.id}>{row(term)}</li>
        ))}
      </ul>
    );

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>
      <TermKindNav current={kind} />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h3 className="text-h3">{t(`kinds.${KIND_KEYS[kind]}`)}</h3>
        <div className="flex flex-wrap gap-2">
          <ExportLink href={exportPath(kind)} />
          {admin && (
            <Link href={termsPath(kind, '/new')} className={buttonVariants()}>
              {t('new', { kind: KIND_KEYS[kind] })}
            </Link>
          )}
        </div>
      </div>
      <ExportFailed status={query.export} />
      <TermFilterForm kind={kind} filter={filter} languages={languages} />
      {terms.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {t('empty')}
        </p>
      ) : (
        list
      )}
      {admin && (
        <div className="rounded-xl border border-dashed p-4">
          <LaunchTermsButton action={loadLaunchTerms.bind(null, locale)} />
        </div>
      )}
    </>
  );
}
