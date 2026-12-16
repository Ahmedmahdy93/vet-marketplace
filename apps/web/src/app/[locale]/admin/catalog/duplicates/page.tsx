import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { DuplicateFilterForm } from '@/components/catalog/duplicate-filter-form';
import { DuplicatePairCard } from '@/components/catalog/duplicate-pair-card';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { requireStaff } from '@/lib/admin/server';
import { dismissDuplicates, mergeProducts } from '@/lib/catalog/actions';
import { languageOrder, nameOf } from '@/lib/catalog/forms';
import {
  duplicateFilterFrom,
  duplicatesHref,
  duplicatesPath,
  type DuplicateProduct,
  mergeBody,
} from '@/lib/catalog/ops';
import { loadDuplicates, loadLanguages, loadTerms } from '@/lib/catalog/server';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.duplicates' });
  return { title: t('title') };
}

/**
 * Pairs of live products that look like one product twice: names alike in one language, the
 * same brand, pack or category. Administrators merge a pair or dismiss it; the finder never
 * decides on its own.
 */
export default async function DuplicatesPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const filter = duplicateFilterFrom(await searchParams);
  const [claims, result, categories, brands, languages, t, format] = await Promise.all([
    requireStaff(locale, duplicatesPath()),
    loadDuplicates(locale, filter),
    loadTerms(locale, 'categories', {}),
    loadTerms(locale, 'brands', {}),
    loadLanguages(locale),
    getTranslations('admin.duplicates'),
    getFormatter(),
  ]);
  const order = languageOrder(locale, languages);
  const categoryNames = new Map(
    categories.map((term) => [term.id, nameOf(term.translations, order, term.id)]),
  );
  const brandNames = new Map(
    brands.map((term) => [term.id, nameOf(term.translations, order, term.id)]),
  );
  const pages = Math.max(1, Math.ceil(result.total / result.limit));
  const merge = (survivor: DuplicateProduct, duplicate: DuplicateProduct) => {
    const body = mergeBody(duplicate, survivor);
    return mergeProducts.bind(
      null,
      locale,
      survivor.id,
      body.duplicateId,
      body.version,
      body.duplicateVersion,
    );
  };

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>
      <DuplicateFilterForm filter={filter} />
      <p className="text-body-sm text-muted-foreground">
        {t('count', { count: result.total, n: format.number(result.total, 'integer') })}
      </p>
      {result.pairs.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {t('empty')}
        </p>
      ) : (
        <ul className="space-y-4">
          {result.pairs.map((pair) => (
            <DuplicatePairCard
              key={`${pair.product.id}-${pair.other.id}`}
              pair={pair}
              categoryNames={categoryNames}
              brandNames={brandNames}
              editable={isAdmin(claims.roles)}
              dismiss={dismissDuplicates.bind(null, locale, pair.product.id, pair.other.id)}
              merge={merge}
            />
          ))}
        </ul>
      )}
      {pages > 1 && (
        <nav aria-label={t('pages')} className="flex flex-wrap items-center gap-2">
          {result.page > 1 && (
            <Link
              href={duplicatesHref(filter, result.page - 1)}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              {t('previous')}
            </Link>
          )}
          <span className="text-body-sm text-muted-foreground">
            {t('page', {
              page: format.number(result.page, 'integer'),
              pages: format.number(pages, 'integer'),
            })}
          </span>
          {result.page < pages && (
            <Link
              href={duplicatesHref(filter, result.page + 1)}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              {t('next')}
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
