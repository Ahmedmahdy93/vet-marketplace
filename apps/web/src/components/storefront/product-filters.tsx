import { SlidersHorizontal } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Button, buttonVariants } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { getPathname, Link } from '@/i18n/navigation';
import {
  activeFilterCount,
  type FacetOption,
  facetOptions,
  type ListingParams,
  PARAM,
  type SearchFacets,
  SORTS,
  withoutFilters,
} from '@/lib/search/params';

interface ProductFiltersProps {
  /** The page's path without the locale prefix. */
  path: string;
  params: ListingParams;
  facets: SearchFacets;
  /** On a brand page the brand is fixed, so there is no brand filter. */
  hideBrand?: boolean;
  /** "Sub-category" on a category page, "Category" elsewhere. */
  categoryLabel: string;
}

/**
 * The filters as one plain GET form: category, brand and species from the facets (with counts),
 * availability, a price range and the sort. The words typed travel along as a hidden field.
 */
export function ProductFilters({
  path,
  params,
  facets,
  hideBrand = false,
  categoryLabel,
}: ProductFiltersProps) {
  const t = useTranslations('search');
  const locale = useLocale();
  const format = useFormatter();
  const active = activeFilterCount(params);
  const selected = t('filters.selected');
  const categories = facetOptions(facets.categories, (c) => c.id, params.categoryId, selected);
  const brands = facetOptions(facets.brands, (b) => b.id, params.brandId, selected);
  const species = facetOptions(facets.species, (s) => s.code, params.speciesCode, selected);
  const sorts = SORTS.filter((sort) => sort !== 'relevance' || params.q !== undefined);
  const option = (entry: FacetOption) =>
    entry.count > 0
      ? t('filters.option', { name: entry.name, n: format.number(entry.count, 'integer') })
      : entry.name;

  return (
    <details open={active > 0} className="group rounded-xl border bg-card">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-title [&::-webkit-details-marker]:hidden">
        <SlidersHorizontal aria-hidden="true" className="size-5 text-muted-foreground" />
        {t('filters.title')}
        {active > 0 && (
          <span className="rounded-full bg-primary px-2 py-0.5 text-caption text-primary-foreground">
            {format.number(active, 'integer')}
          </span>
        )}
        <span className="ms-auto text-body-sm text-muted-foreground group-open:hidden">
          {t('filters.show')}
        </span>
        <span className="ms-auto hidden text-body-sm text-muted-foreground group-open:inline">
          {t('filters.hide')}
        </span>
      </summary>
      <form
        method="get"
        action={getPathname({ href: path, locale })}
        className="grid gap-4 border-t px-4 py-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        {params.q !== undefined && <input type="hidden" name={PARAM.q} value={params.q} />}
        {categories.length > 0 && (
          <Field>
            <FieldLabel htmlFor="filter-category">{categoryLabel}</FieldLabel>
            <NativeSelect
              id="filter-category"
              name={PARAM.category}
              defaultValue={params.categoryId ?? ''}
            >
              <option value="">{t('filters.any')}</option>
              {categories.map((entry) => (
                <option key={entry.value} value={entry.value}>
                  {option(entry)}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}
        {!hideBrand && brands.length > 0 && (
          <Field>
            <FieldLabel htmlFor="filter-brand">{t('filters.brand')}</FieldLabel>
            <NativeSelect id="filter-brand" name={PARAM.brand} defaultValue={params.brandId ?? ''}>
              <option value="">{t('filters.any')}</option>
              {brands.map((entry) => (
                <option key={entry.value} value={entry.value}>
                  {option(entry)}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}
        {species.length > 0 && (
          <Field>
            <FieldLabel htmlFor="filter-species">{t('filters.species')}</FieldLabel>
            <NativeSelect
              id="filter-species"
              name={PARAM.species}
              defaultValue={params.speciesCode ?? ''}
            >
              <option value="">{t('filters.any')}</option>
              {species.map((entry) => (
                <option key={entry.value} value={entry.value}>
                  {option(entry)}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}
        <fieldset className="flex flex-col gap-1.5">
          <legend className="text-label text-foreground">{t('filters.price')}</legend>
          <div className="flex items-center gap-2">
            <label htmlFor="filter-min" className="sr-only">
              {t('filters.min')}
            </label>
            <Input
              id="filter-min"
              name={PARAM.min}
              defaultValue={params.minPrice}
              inputMode="decimal"
              pattern="\d{1,13}(\.\d{1,2})?"
              placeholder={t('filters.min')}
              dir="ltr"
            />
            <span aria-hidden="true" className="text-muted-foreground">
              –
            </span>
            <label htmlFor="filter-max" className="sr-only">
              {t('filters.max')}
            </label>
            <Input
              id="filter-max"
              name={PARAM.max}
              defaultValue={params.maxPrice}
              inputMode="decimal"
              pattern="\d{1,13}(\.\d{1,2})?"
              placeholder={t('filters.max')}
              dir="ltr"
            />
          </div>
        </fieldset>
        <Field>
          <FieldLabel htmlFor="filter-sort">{t('sort.label')}</FieldLabel>
          <NativeSelect id="filter-sort" name={PARAM.sort} defaultValue={params.sort ?? ''}>
            <option value="">{t('sort.default')}</option>
            {sorts.map((sort) => (
              <option key={sort} value={sort}>
                {t(`sort.${sort}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <label className="flex min-h-11 items-center gap-3 self-end text-body">
          <input
            type="checkbox"
            name={PARAM.available}
            value="1"
            defaultChecked={params.available}
            className="size-5 accent-primary"
          />
          {t('filters.available')}
        </label>
        <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
          <Button type="submit">{t('filters.apply')}</Button>
          {active > 0 && (
            <Link
              href={withoutFilters(path, params)}
              className={buttonVariants({ variant: 'ghost' })}
            >
              {t('filters.clear')}
            </Link>
          )}
        </div>
      </form>
    </details>
  );
}
