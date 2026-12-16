'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { TextareaField } from '@/components/forms/textarea-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { type FormStatus, IDLE } from '@/lib/forms';
import type { ProductChoice } from '@/lib/seller/forms';
import {
  MAX_LEAD_TIME_DAYS,
  MAX_NOTE_LENGTH,
  MAX_PRICE_TIERS,
  MAX_QUANTITY,
  type OfferValues,
  type TierValues,
} from '@/lib/sellers/forms';

export interface OfferFormProps {
  /** For a new offer: the published products the picker found (see the search box above it). */
  products?: readonly ProductChoice[] | undefined;
  /** For a new offer: the product chosen before the page opened, such as an approved request's. */
  productId?: string | undefined;
  /** Absent for a new offer. */
  offer?: (OfferValues & { readonly version: number }) | undefined;
  action: (state: FormStatus<OfferValues>, formData: FormData) => Promise<FormStatus<OfferValues>>;
  /** Operations staff see the values; only administrators change them. */
  readOnly?: boolean | undefined;
}

const EMPTY: OfferValues = {
  productId: '',
  unitPrice: '',
  minOrderQuantity: '1',
  leadTimeDays: '0',
  expiryFrom: '',
  expiryTo: '',
  note: '',
  lowStockThreshold: '0',
  onHand: '0',
  priceTiers: [],
};

interface TierRow extends TierValues {
  readonly key: number;
}

const PRICE_PATTERN = String.raw`\d{1,13}(\.\d{1,2})?`;

/**
 * An offer: the product (chosen once, for a new offer), the price per pack and the quantity
 * breaks, the fewest packs, the lead time, the expiry window of the stock and a note to buyers.
 * The tier rows live in state so they survive a failed submit as typed; prices stay the decimal
 * strings typed, and the API checks them. Staff and sellers share it: the words name no one.
 */
export function OfferForm({
  products,
  productId,
  offer,
  action,
  readOnly = false,
}: OfferFormProps) {
  const t = useTranslations('admin.offers.form');
  const [state, formAction] = useActionState(action, IDLE);
  const saved = offer ?? { ...EMPTY, productId: productId ?? '' };
  const values: OfferValues = state.status === 'error' ? { ...saved, ...state.values } : saved;
  const fields = state.status === 'error' ? state.fields : {};
  const [rows, setRows] = useState<TierRow[]>(() =>
    saved.priceTiers.map((tier, key) => ({ key, ...tier })),
  );
  const [nextKey, setNextKey] = useState(saved.priceTiers.length);

  const addRow = () => {
    setRows([...rows, { key: nextKey, minQuantity: '', unitPrice: '' }]);
    setNextKey(nextKey + 1);
  };
  const updateRow = (key: number, change: Partial<TierValues>) => {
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
        {offer !== undefined && <input type="hidden" name="version" value={offer.version} />}

        {offer === undefined && products !== undefined && (
          <section className="space-y-3">
            <div>
              <h3 className="text-title">{t('product')}</h3>
              <p className="text-caption text-muted-foreground">{t('productHint')}</p>
            </div>
            {products.length === 0 ? (
              <p className="text-body-sm text-muted-foreground">{t('noProducts')}</p>
            ) : (
              <ul className="max-h-80 space-y-2 overflow-y-auto rounded-md border p-2">
                {products.map((product) => (
                  <li key={product.id}>
                    <label className="flex items-center gap-3 rounded-md p-2 text-body has-checked:bg-primary/5">
                      <input
                        type="radio"
                        name="productId"
                        value={product.id}
                        defaultChecked={values.productId === product.id}
                        required
                        className="size-5 accent-primary"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate" lang={undefined}>
                          {product.name}
                        </span>
                        {product.caption !== null && (
                          <span dir="auto" className="block text-caption text-muted-foreground">
                            {product.caption}
                          </span>
                        )}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {fields.productId !== undefined && (
              <p className="text-caption text-destructive">{fields.productId}</p>
            )}
          </section>
        )}

        <section className="space-y-4">
          <h3 className="text-title">{t('pricing')}</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              name="unitPrice"
              label={t('unitPrice')}
              description={t('unitPriceHint')}
              error={fields.unitPrice}
              defaultValue={values.unitPrice}
              dir="ltr"
              inputMode="decimal"
              pattern={PRICE_PATTERN}
              autoComplete="off"
              required
            />
            <TextField
              name="minOrderQuantity"
              label={t('minOrderQuantity')}
              error={fields.minOrderQuantity}
              defaultValue={values.minOrderQuantity}
              type="number"
              inputMode="numeric"
              dir="ltr"
              min={1}
              max={MAX_QUANTITY}
              step={1}
              required
            />
          </div>
          <div className="space-y-3">
            <div>
              <h4 className="text-label">{t('tiers')}</h4>
              <p className="text-caption text-muted-foreground">{t('tiersHint')}</p>
            </div>
            {rows.length > 0 && (
              <ol className="space-y-3">
                {rows.map((row, at) => {
                  const prefix = `priceTiers.${String(at)}`;
                  const rowError = fields[`${prefix}.minQuantity`] ?? fields[`${prefix}.unitPrice`];
                  return (
                    <li key={row.key} className="space-y-1.5 rounded-md border p-3">
                      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                        <div className="flex flex-col gap-1.5">
                          <label htmlFor={`${prefix}.minQuantity`} className="text-label">
                            {t('tierQuantity')}
                          </label>
                          <Input
                            id={`${prefix}.minQuantity`}
                            name={`${prefix}.minQuantity`}
                            value={row.minQuantity}
                            onChange={(event) => {
                              updateRow(row.key, { minQuantity: event.target.value });
                            }}
                            type="number"
                            inputMode="numeric"
                            dir="ltr"
                            min={2}
                            max={MAX_QUANTITY}
                            step={1}
                            required
                            aria-invalid={
                              fields[`${prefix}.minQuantity`] !== undefined || undefined
                            }
                          />
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <label htmlFor={`${prefix}.unitPrice`} className="text-label">
                            {t('tierPrice')}
                          </label>
                          <Input
                            id={`${prefix}.unitPrice`}
                            name={`${prefix}.unitPrice`}
                            value={row.unitPrice}
                            onChange={(event) => {
                              updateRow(row.key, { unitPrice: event.target.value });
                            }}
                            dir="ltr"
                            inputMode="decimal"
                            pattern={PRICE_PATTERN}
                            autoComplete="off"
                            required
                            aria-invalid={fields[`${prefix}.unitPrice`] !== undefined || undefined}
                          />
                        </div>
                        {!readOnly && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={t('removeTier')}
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
            {fields.priceTiers !== undefined && (
              <p className="text-caption text-destructive">{fields.priceTiers}</p>
            )}
            {!readOnly && rows.length < MAX_PRICE_TIERS && (
              <Button type="button" variant="outline" size="sm" onClick={addRow}>
                <Plus aria-hidden="true" />
                {t('addTier')}
              </Button>
            )}
          </div>
        </section>

        <section className="space-y-4">
          <h3 className="text-title">{t('delivery')}</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              name="leadTimeDays"
              label={t('leadTimeDays')}
              description={t('leadTimeHint')}
              error={fields.leadTimeDays}
              defaultValue={values.leadTimeDays}
              type="number"
              inputMode="numeric"
              dir="ltr"
              min={0}
              max={MAX_LEAD_TIME_DAYS}
              step={1}
            />
            <TextField
              name="lowStockThreshold"
              label={t('lowStockThreshold')}
              description={t('lowStockHint')}
              error={fields.lowStockThreshold}
              defaultValue={values.lowStockThreshold}
              type="number"
              inputMode="numeric"
              dir="ltr"
              min={0}
              max={MAX_QUANTITY}
              step={1}
            />
            {offer === undefined && (
              <TextField
                name="onHand"
                label={t('onHand')}
                description={t('onHandHint')}
                error={fields.onHand}
                defaultValue={values.onHand}
                type="number"
                inputMode="numeric"
                dir="ltr"
                min={0}
                max={MAX_QUANTITY}
                step={1}
              />
            )}
            <TextField
              name="expiryFrom"
              label={t('expiryFrom')}
              error={fields.expiryFrom}
              defaultValue={values.expiryFrom}
              type="date"
              dir="ltr"
            />
            <TextField
              name="expiryTo"
              label={t('expiryTo')}
              description={t('expiryHint')}
              error={fields.expiryTo}
              defaultValue={values.expiryTo}
              type="date"
              dir="ltr"
            />
            <TextareaField
              name="note"
              label={t('note')}
              description={t('noteHint')}
              error={fields.note}
              defaultValue={values.note}
              dir="auto"
              rows={3}
              maxLength={MAX_NOTE_LENGTH}
              className="flex flex-col gap-1.5 sm:col-span-2"
            />
          </div>
        </section>

        {!readOnly && <SubmitButton>{t(offer === undefined ? 'create' : 'save')}</SubmitButton>}
      </fieldset>
    </form>
  );
}
