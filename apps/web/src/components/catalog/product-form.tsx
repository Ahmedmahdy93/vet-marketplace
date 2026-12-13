'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { type CategoryOption, CategoryOptions } from '@/components/catalog/product-filter-form';
import { TranslationsEditor } from '@/components/catalog/translations-editor';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SelectField } from '@/components/forms/select-field';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import {
  DISPENSING_CLASSES,
  type IngredientValues,
  type Language,
  MAX_INGREDIENTS,
  MAX_PRODUCT_DESCRIPTION_LENGTH,
  MAX_PRODUCT_NAME_LENGTH,
  MAX_STRENGTH_LENGTH,
  type ProductFormValues,
  STORAGE_CLASSES,
} from '@/lib/catalog/forms';
import { type FormStatus, IDLE } from '@/lib/forms';

interface Option {
  readonly id: string;
  readonly name: string;
}

interface CodeOption {
  readonly code: string;
  readonly name: string;
}

export interface ProductFormOptions {
  readonly categories: readonly CategoryOption[];
  readonly brands: readonly Option[];
  readonly manufacturers: readonly Option[];
  readonly species: readonly CodeOption[];
  readonly packUnits: readonly CodeOption[];
  readonly ingredients: readonly Option[];
  readonly taxCategories: readonly string[];
}

export interface ProductFormProps {
  languages: readonly Language[];
  options: ProductFormOptions;
  /** Absent for a new product. */
  product?:
    | (ProductFormValues & {
        readonly version: number;
        readonly missingLanguages: readonly string[];
      })
    | undefined;
  action: (
    state: FormStatus<ProductFormValues>,
    formData: FormData,
  ) => Promise<FormStatus<ProductFormValues>>;
  /** Operations staff see the values; only administrators change them. */
  readOnly?: boolean | undefined;
}

const EMPTY: ProductFormValues = {
  categoryId: '',
  brandId: '',
  manufacturerId: '',
  barcode: '',
  packQuantity: '',
  packUnitCode: '',
  dispensingClass: 'otc',
  storageClass: 'ambient',
  taxCategory: 'standard',
  speciesCodes: [],
  ingredients: [],
  translations: {},
};

const TAX_KEYS = ['standard', 'exempt', 'reduced'] as const;
type TaxKey = (typeof TAX_KEYS)[number];
const isTaxKey = (value: string): value is TaxKey =>
  (TAX_KEYS as readonly string[]).includes(value);

interface IngredientRow extends IngredientValues {
  readonly key: number;
}

/**
 * A product in every language with its classification, pack, species and ingredients. The
 * ingredient rows are kept in state so they survive a failed submit as typed; the rest are plain
 * form fields the API validates.
 */
export function ProductForm({
  languages,
  options,
  product,
  action,
  readOnly = false,
}: ProductFormProps) {
  const t = useTranslations('admin.catalog.products.form');
  const [state, formAction] = useActionState(action, IDLE);
  const saved = product ?? EMPTY;
  const values: ProductFormValues =
    state.status === 'error' ? { ...saved, ...state.values } : saved;
  const fields = state.status === 'error' ? state.fields : {};
  const [rows, setRows] = useState<IngredientRow[]>(() =>
    saved.ingredients.map((ingredient, key) => ({ key, ...ingredient })),
  );
  const [nextKey, setNextKey] = useState(saved.ingredients.length);
  const speciesError = Object.entries(fields).find(([name]) =>
    name.startsWith('speciesCodes'),
  )?.[1];

  const addRow = () => {
    setRows([...rows, { key: nextKey, ingredientId: '', strength: '' }]);
    setNextKey(nextKey + 1);
  };
  const updateRow = (key: number, change: Partial<IngredientValues>) => {
    setRows(rows.map((row) => (row.key === key ? { ...row, ...change } : row)));
  };
  const removeRow = (key: number) => {
    setRows(rows.filter((row) => row.key !== key));
  };

  return (
    <form action={formAction} className="space-y-8">
      <FormError state={state} />
      {state.status === 'success' && <FormSuccess>{t('saved')}</FormSuccess>}
      <fieldset disabled={readOnly} className="space-y-8">
        {product !== undefined && <input type="hidden" name="version" value={product.version} />}

        <section className="space-y-4">
          <h3 className="text-title">{t('classification')}</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              name="categoryId"
              label={t('category')}
              error={fields.categoryId}
              defaultValue={values.categoryId}
              required
            >
              <option value="" disabled>
                {t('categoryPlaceholder')}
              </option>
              <CategoryOptions categories={options.categories} />
            </SelectField>
            <SelectField
              name="brandId"
              label={t('brand')}
              error={fields.brandId}
              defaultValue={values.brandId}
            >
              <option value="">{t('none')}</option>
              {options.brands.map((brand) => (
                <option key={brand.id} value={brand.id}>
                  {brand.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              name="manufacturerId"
              label={t('manufacturer')}
              error={fields.manufacturerId}
              defaultValue={values.manufacturerId}
            >
              <option value="">{t('none')}</option>
              {options.manufacturers.map((manufacturer) => (
                <option key={manufacturer.id} value={manufacturer.id}>
                  {manufacturer.name}
                </option>
              ))}
            </SelectField>
            <TextField
              name="barcode"
              label={t('barcode')}
              description={t('barcodeHint')}
              error={fields.barcode}
              defaultValue={values.barcode}
              dir="ltr"
              inputMode="numeric"
              pattern="[0-9]{8}|[0-9]{12,14}"
              maxLength={14}
              autoComplete="off"
            />
          </div>
        </section>

        <section className="space-y-4">
          <h3 className="text-title">{t('pack')}</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              name="packQuantity"
              label={t('packQuantity')}
              description={t('packHint')}
              error={fields.packQuantity}
              defaultValue={values.packQuantity}
              type="number"
              inputMode="numeric"
              dir="ltr"
              min={1}
              max={1_000_000}
              step={1}
            />
            <SelectField
              name="packUnitCode"
              label={t('packUnit')}
              error={fields.packUnitCode}
              defaultValue={values.packUnitCode}
            >
              <option value="">{t('packUnitPlaceholder')}</option>
              {options.packUnits.map((unit) => (
                <option key={unit.code} value={unit.code}>
                  {unit.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              name="dispensingClass"
              label={t('dispensingClass')}
              error={fields.dispensingClass}
              defaultValue={values.dispensingClass}
            >
              {DISPENSING_CLASSES.map((value) => (
                <option key={value} value={value}>
                  {t(`dispensing.${value}`)}
                </option>
              ))}
            </SelectField>
            <SelectField
              name="storageClass"
              label={t('storageClass')}
              error={fields.storageClass}
              defaultValue={values.storageClass}
            >
              {STORAGE_CLASSES.map((value) => (
                <option key={value} value={value}>
                  {t(`storage.${value}`)}
                </option>
              ))}
            </SelectField>
            <SelectField
              name="taxCategory"
              label={t('taxCategory')}
              error={fields.taxCategory}
              defaultValue={values.taxCategory}
            >
              {options.taxCategories.map((code) => (
                <option key={code} value={code}>
                  {isTaxKey(code) ? t(`tax.${code}`) : code}
                </option>
              ))}
            </SelectField>
          </div>
        </section>

        <section className="space-y-3">
          <div>
            <h3 className="text-title">{t('species')}</h3>
            <p className="text-caption text-muted-foreground">{t('speciesHint')}</p>
          </div>
          {options.species.length === 0 ? (
            <p className="text-body-sm text-muted-foreground">{t('noSpecies')}</p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
              {options.species.map((species) => (
                <li key={species.code}>
                  <label className="flex items-center gap-3 rounded-md border p-3 text-body has-checked:border-primary has-checked:bg-primary/5">
                    <input
                      type="checkbox"
                      name="speciesCodes"
                      value={species.code}
                      defaultChecked={values.speciesCodes.includes(species.code)}
                      className="size-5 accent-primary"
                    />
                    {species.name}
                  </label>
                </li>
              ))}
            </ul>
          )}
          {speciesError !== undefined && (
            <p className="text-caption text-destructive">{speciesError}</p>
          )}
        </section>

        <section className="space-y-3">
          <div>
            <h3 className="text-title">{t('ingredients')}</h3>
            <p className="text-caption text-muted-foreground">{t('ingredientsHint')}</p>
          </div>
          {options.ingredients.length === 0 && (
            <p className="text-body-sm text-muted-foreground">{t('noIngredients')}</p>
          )}
          {rows.length > 0 && (
            <ol className="space-y-3">
              {rows.map((row, at) => {
                const prefix = `ingredients.${String(at)}`;
                const rowError = fields[`${prefix}.ingredientId`] ?? fields[`${prefix}.strength`];
                return (
                  <li key={row.key} className="space-y-1.5 rounded-md border p-3">
                    <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                      <div className="flex flex-col gap-1.5">
                        <label htmlFor={`${prefix}.ingredientId`} className="text-label">
                          {t('ingredient')}
                        </label>
                        <NativeSelect
                          id={`${prefix}.ingredientId`}
                          name={`${prefix}.ingredientId`}
                          value={row.ingredientId}
                          onChange={(event) => {
                            updateRow(row.key, { ingredientId: event.target.value });
                          }}
                          aria-invalid={fields[`${prefix}.ingredientId`] !== undefined || undefined}
                        >
                          <option value="">{t('ingredientPlaceholder')}</option>
                          {options.ingredients.map((ingredient) => (
                            <option key={ingredient.id} value={ingredient.id}>
                              {ingredient.name}
                            </option>
                          ))}
                        </NativeSelect>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <label htmlFor={`${prefix}.strength`} className="text-label">
                          {t('strength')}
                        </label>
                        <Input
                          id={`${prefix}.strength`}
                          name={`${prefix}.strength`}
                          value={row.strength}
                          onChange={(event) => {
                            updateRow(row.key, { strength: event.target.value });
                          }}
                          placeholder={t('strengthPlaceholder')}
                          dir="auto"
                          maxLength={MAX_STRENGTH_LENGTH}
                          autoComplete="off"
                        />
                      </div>
                      {!readOnly && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={t('removeIngredient')}
                          onClick={() => {
                            removeRow(row.key);
                          }}
                        >
                          <Trash2 aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                    {rowError !== undefined && (
                      <p className="text-caption text-destructive">{rowError}</p>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          {fields.ingredients !== undefined && (
            <p className="text-caption text-destructive">{fields.ingredients}</p>
          )}
          {!readOnly && options.ingredients.length > 0 && rows.length < MAX_INGREDIENTS && (
            <Button type="button" variant="outline" size="sm" onClick={addRow}>
              <Plus aria-hidden="true" />
              {t('addIngredient')}
            </Button>
          )}
        </section>

        <section className="space-y-3">
          <div>
            <h3 className="text-title">{t('texts')}</h3>
            <p className="text-caption text-muted-foreground">{t('textsHint')}</p>
          </div>
          <TranslationsEditor
            languages={languages}
            values={values.translations}
            fields={['name', 'description', 'slug']}
            errors={fields}
            limits={{ name: MAX_PRODUCT_NAME_LENGTH, description: MAX_PRODUCT_DESCRIPTION_LENGTH }}
            missing={product?.missingLanguages}
          />
          {fields.translations !== undefined && (
            <p className="text-caption text-destructive">{fields.translations}</p>
          )}
        </section>

        {!readOnly && <SubmitButton>{t(product === undefined ? 'create' : 'save')}</SubmitButton>}
      </fieldset>
    </form>
  );
}
