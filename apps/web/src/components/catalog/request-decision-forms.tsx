'use client';

import { Check, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { CategoryOptions } from '@/components/catalog/product-filter-form';
import type { ProductFormOptions } from '@/components/catalog/product-form';
import { FormError } from '@/components/forms/form-messages';
import { SelectField } from '@/components/forms/select-field';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { TextareaField } from '@/components/forms/textarea-field';
import {
  DISPENSING_CLASSES,
  type Language,
  MAX_PRODUCT_NAME_LENGTH,
  STORAGE_CLASSES,
} from '@/lib/catalog/forms';
import {
  APPROVAL_MODES,
  type ApprovalMode,
  approvalNameField,
  type ApprovalValues,
  approvalValuesOf,
  isApprovalMode,
  MAX_REJECTION_REASON_LENGTH,
  type ProductRequest,
  type RejectionValues,
} from '@/lib/catalog/ops';
import { type FormStatus, IDLE } from '@/lib/forms';

const TAX_WORDS = ['standard', 'exempt', 'reduced'] as const;
const isTaxWord = (value: string): value is (typeof TAX_WORDS)[number] =>
  (TAX_WORDS as readonly string[]).includes(value);

export interface ProductChoice {
  readonly id: string;
  readonly name: string;
  readonly caption: string | null;
}

interface ApprovalFormProps {
  request: ProductRequest;
  /** Published products the staff member searched for, to link one. */
  products: readonly ProductChoice[];
  languages: readonly Language[];
  options: ProductFormOptions;
  action: (
    state: FormStatus<ApprovalValues>,
    formData: FormData,
  ) => Promise<FormStatus<ApprovalValues>>;
}

/**
 * Approves a request one of two ways: link a product the catalog already has (found with the
 * search above the form), or create a draft from the request, which takes its photos and lands
 * on the product page to be completed and published.
 */
export function ApprovalForm({ request, products, languages, options, action }: ApprovalFormProps) {
  const t = useTranslations('admin.requests.approve');
  const tProduct = useTranslations('admin.catalog.products.form');
  const [state, formAction] = useActionState(action, IDLE);
  const values: ApprovalValues = { ...approvalValuesOf(request) };
  if (state.status === 'error') {
    for (const [key, typed] of Object.entries(state.values))
      if (typed !== undefined) values[key] = typed;
  }
  const fields = state.status === 'error' ? state.fields : {};
  const [mode, setMode] = useState<ApprovalMode>(
    isApprovalMode(values.mode) ? values.mode : 'draft',
  );
  const value = (key: string): string => values[key] ?? '';
  /** The API's pointers for the draft start at `/product/`; the form's names do not. */
  const draftError = (field: string): string | undefined =>
    fields[`product.${field}`] ?? fields[field];

  return (
    <form action={formAction} className="space-y-5">
      <FormError state={state} />
      <input type="hidden" name="version" value={request.version} />
      <fieldset className="space-y-2">
        <legend className="mb-2 text-label">{t('mode')}</legend>
        {APPROVAL_MODES.map((option) => (
          <label
            key={option}
            className="grid grid-cols-[auto_1fr] items-start gap-x-3 rounded-md border p-3 has-checked:border-primary has-checked:bg-primary/5"
          >
            <input
              type="radio"
              name="mode"
              value={option}
              checked={mode === option}
              onChange={() => {
                setMode(option);
              }}
              className="mt-0.5 size-5 accent-primary"
            />
            <span className="text-body">{t(`modes.${option}`)}</span>
            <span className="col-start-2 text-caption text-muted-foreground">
              {t(`modes.${option}Hint`)}
            </span>
          </label>
        ))}
      </fieldset>

      {mode === 'link' ? (
        <SelectField
          name="productId"
          label={t('product')}
          description={products.length === 0 ? t('noProducts') : t('productHint')}
          error={fields.productId}
          defaultValue={value('productId')}
          required
        >
          <option value="">{t('chooseProduct')}</option>
          {products.map((product) => (
            <option key={product.id} value={product.id}>
              {product.caption === null ? product.name : `${product.name} · ${product.caption}`}
            </option>
          ))}
        </SelectField>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {languages.map((language) => (
              <TextField
                key={language.code}
                name={approvalNameField(language.code)}
                label={t('name', { language: language.nativeName })}
                error={draftError(`translations.${language.code}.name`)}
                defaultValue={value(approvalNameField(language.code))}
                dir={language.direction}
                lang={language.code}
                maxLength={MAX_PRODUCT_NAME_LENGTH}
                required={language.requiredForPublish}
              />
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              name="categoryId"
              label={tProduct('category')}
              error={draftError('categoryId')}
              defaultValue={value('categoryId')}
              required
            >
              <option value="">{tProduct('categoryPlaceholder')}</option>
              <CategoryOptions categories={options.categories} />
            </SelectField>
            <SelectField
              name="brandId"
              label={tProduct('brand')}
              error={draftError('brandId')}
              defaultValue={value('brandId')}
            >
              <option value="">{tProduct('none')}</option>
              {options.brands.map((brand) => (
                <option key={brand.id} value={brand.id}>
                  {brand.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              name="manufacturerId"
              label={tProduct('manufacturer')}
              error={draftError('manufacturerId')}
              defaultValue={value('manufacturerId')}
            >
              <option value="">{tProduct('none')}</option>
              {options.manufacturers.map((manufacturer) => (
                <option key={manufacturer.id} value={manufacturer.id}>
                  {manufacturer.name}
                </option>
              ))}
            </SelectField>
            <TextField
              name="barcode"
              label={tProduct('barcode')}
              error={draftError('barcode')}
              defaultValue={value('barcode')}
              dir="ltr"
              inputMode="numeric"
              autoComplete="off"
            />
            <TextField
              name="packQuantity"
              label={tProduct('packQuantity')}
              error={draftError('packQuantity')}
              defaultValue={value('packQuantity')}
              type="number"
              inputMode="numeric"
              dir="ltr"
              min={1}
              step={1}
            />
            <SelectField
              name="packUnitCode"
              label={tProduct('packUnit')}
              error={draftError('packUnitCode')}
              defaultValue={value('packUnitCode')}
            >
              <option value="">{tProduct('packUnitPlaceholder')}</option>
              {options.packUnits.map((unit) => (
                <option key={unit.code} value={unit.code}>
                  {unit.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              name="dispensingClass"
              label={tProduct('dispensingClass')}
              error={draftError('dispensingClass')}
              defaultValue={value('dispensingClass') || 'otc'}
            >
              {DISPENSING_CLASSES.map((option) => (
                <option key={option} value={option}>
                  {tProduct(`dispensing.${option}`)}
                </option>
              ))}
            </SelectField>
            <SelectField
              name="storageClass"
              label={tProduct('storageClass')}
              error={draftError('storageClass')}
              defaultValue={value('storageClass') || 'ambient'}
            >
              {STORAGE_CLASSES.map((option) => (
                <option key={option} value={option}>
                  {tProduct(`storage.${option}`)}
                </option>
              ))}
            </SelectField>
            <SelectField
              name="taxCategory"
              label={tProduct('taxCategory')}
              error={draftError('taxCategory')}
              defaultValue={value('taxCategory') || (options.taxCategories[0] ?? '')}
              required
            >
              {options.taxCategories.map((category) => (
                <option key={category} value={category}>
                  {isTaxWord(category) ? tProduct(`tax.${category}`) : category}
                </option>
              ))}
            </SelectField>
          </div>
        </div>
      )}

      <SubmitButton>
        <Check aria-hidden="true" />
        {t(`submit.${mode}`)}
      </SubmitButton>
    </form>
  );
}

interface RejectionFormProps {
  request: ProductRequest;
  action: (
    state: FormStatus<RejectionValues>,
    formData: FormData,
  ) => Promise<FormStatus<RejectionValues>>;
}

/** Declines a request with the reason the seller reads on their side. */
export function RejectionForm({ request, action }: RejectionFormProps) {
  const t = useTranslations('admin.requests.reject');
  const [state, formAction] = useActionState(action, IDLE);
  const values = state.status === 'error' ? state.values : {};
  const fields = state.status === 'error' ? state.fields : {};
  return (
    <form
      action={formAction}
      className="space-y-4"
      onSubmit={(event) => {
        if (!window.confirm(t('confirm'))) event.preventDefault();
      }}
    >
      <FormError state={state} />
      <input type="hidden" name="version" value={request.version} />
      <TextareaField
        name="reason"
        label={t('reason')}
        description={t('reasonHint')}
        error={fields.reason}
        defaultValue={values.reason ?? ''}
        dir="auto"
        rows={3}
        maxLength={MAX_REJECTION_REASON_LENGTH}
        required
      />
      <SubmitButton variant="destructive">
        <X aria-hidden="true" />
        {t('submit')}
      </SubmitButton>
    </form>
  );
}
