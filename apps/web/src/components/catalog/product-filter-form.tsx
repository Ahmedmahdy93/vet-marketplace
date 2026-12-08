'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Link } from '@/i18n/navigation';
import {
  type Language,
  PRODUCT_STATUSES,
  type ProductFilter,
  productsPath,
} from '@/lib/catalog/forms';

export interface CategoryOption {
  readonly id: string;
  readonly name: string;
  readonly children: readonly { readonly id: string; readonly name: string }[];
}

interface ProductFilterFormProps {
  filter: ProductFilter;
  languages: readonly Language[];
  categories: readonly CategoryOption[];
  brands: readonly { readonly id: string; readonly name: string }[];
}

/** Top-level categories as groups holding themselves and their children. */
export function CategoryOptions({ categories }: { categories: readonly CategoryOption[] }) {
  return (
    <>
      {categories.map((category) =>
        category.children.length === 0 ? (
          <option key={category.id} value={category.id}>
            {category.name}
          </option>
        ) : (
          <optgroup key={category.id} label={category.name}>
            <option value={category.id}>{category.name}</option>
            {category.children.map((child) => (
              <option key={child.id} value={child.id}>
                {child.name}
              </option>
            ))}
          </optgroup>
        ),
      )}
    </>
  );
}

/** A GET form: the filters live in the URL, so a filtered list can be shared and paged. */
export function ProductFilterForm({
  filter,
  languages,
  categories,
  brands,
}: ProductFilterFormProps) {
  const t = useTranslations('admin.catalog.products');
  const locale = useLocale();
  return (
    <form
      method="get"
      action={`/${locale}${productsPath()}`}
      className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="product-q" className="text-label">
          {t('filters.q')}
        </label>
        <Input id="product-q" name="q" defaultValue={filter.q ?? ''} maxLength={80} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="product-status" className="text-label">
          {t('filters.status')}
        </label>
        <NativeSelect id="product-status" name="status" defaultValue={filter.status ?? ''}>
          <option value="">{t('filters.anyStatus')}</option>
          {PRODUCT_STATUSES.map((status) => (
            <option key={status} value={status}>
              {t(`statuses.${status}`)}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="product-category" className="text-label">
          {t('filters.category')}
        </label>
        <NativeSelect
          id="product-category"
          name="categoryId"
          defaultValue={filter.categoryId ?? ''}
        >
          <option value="">{t('filters.anyCategory')}</option>
          <CategoryOptions categories={categories} />
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="product-brand" className="text-label">
          {t('filters.brand')}
        </label>
        <NativeSelect id="product-brand" name="brandId" defaultValue={filter.brandId ?? ''}>
          <option value="">{t('filters.anyBrand')}</option>
          {brands.map((brand) => (
            <option key={brand.id} value={brand.id}>
              {brand.name}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="product-missing" className="text-label">
          {t('filters.missingLanguage')}
        </label>
        <NativeSelect
          id="product-missing"
          name="missingLanguage"
          defaultValue={filter.missingLanguage ?? ''}
        >
          <option value="">{t('filters.anyLanguage')}</option>
          {languages.map((language) => (
            <option key={language.code} value={language.code}>
              {language.nativeName}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Button type="submit" variant="outline" size="sm">
          {t('filters.apply')}
        </Button>
        <Link href={productsPath()} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          {t('filters.clear')}
        </Link>
      </div>
    </form>
  );
}
