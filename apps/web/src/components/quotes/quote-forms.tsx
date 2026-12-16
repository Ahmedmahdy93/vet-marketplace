'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { type ChangeEvent, useActionState, useState } from 'react';
import { FormError } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { TextField } from '@/components/forms/text-field';
import { TextareaField } from '@/components/forms/textarea-field';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { type FormStatus, IDLE } from '@/lib/forms';
import type { PaymentMethod } from '@/lib/orders/forms';
import {
  AMOUNT_PATTERN,
  type AnswerDefaults,
  keptList,
  MAX_QUOTE_NOTE_LENGTH,
  MAX_QUOTE_QUANTITY,
  MAX_QUOTE_STORES,
} from '@/lib/quotes/forms';
import { cn } from '@/lib/utils';

type Action = (state: FormStatus, formData: FormData) => Promise<FormStatus>;

const fieldError = (message: string | undefined) =>
  message === undefined ? null : (
    <p role="alert" className="text-caption text-destructive">
      {message}
    </p>
  );

// Asking

/** A product the request lists, as the page names it. */
export interface RequestItemView {
  readonly productId: string;
  readonly name: string;
  readonly language: string;
  /** The pack, written out (`100 ml`). */
  readonly pack?: string | undefined;
  /** The packs the form starts with. */
  readonly quantity: number;
}

/** A store the buyer may ask, with how many of the products it sells to the address. */
export interface StoreView {
  readonly sellerId: string;
  readonly name: string;
  readonly isPlatform: boolean;
  readonly covers: number;
}

interface QuoteRequestFormProps {
  items: readonly RequestItemView[];
  stores: readonly StoreView[];
  addressId: string;
  /** `requestQuotes` with the locale and the organization bound. */
  action: Action;
}

/**
 * The request: the products with the packs wanted (untick one to leave it out), up to five stores
 * to ask, the stores that sell the most of them ticked first, and a note they all read.
 */
export function QuoteRequestForm({ items, stores, addressId, action }: QuoteRequestFormProps) {
  const t = useTranslations('buyer.quotes.form');
  const format = useFormatter();
  const count = (value: number) => ({ count: value, n: format.number(value, 'integer') });
  const [state, formAction] = useActionState(action, IDLE);
  const failed = state.status === 'error';
  const values = failed ? state.values : {};
  const fields = failed ? state.fields : {};
  const keptProducts = new Set(keptList(values, 'productId'));
  const initialStores = failed
    ? keptList(values, 'sellerIds')
    : stores.slice(0, MAX_QUOTE_STORES).map((store) => store.sellerId);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set(initialStores));

  const onStore = (event: ChangeEvent<HTMLInputElement>) => {
    const { value, checked } = event.currentTarget;
    setChosen((current) => {
      const next = new Set(current);
      if (checked) next.add(value);
      else next.delete(value);
      return next;
    });
  };

  return (
    <form action={formAction} className="space-y-6">
      <input type="hidden" name="addressId" value={addressId} />
      <fieldset className="space-y-3">
        <legend className="text-h3">{t('products')}</legend>
        <p className="text-body-sm text-muted-foreground">{t('productsHint')}</p>
        <ul className="divide-y rounded-xl border bg-card">
          {items.map((item) => {
            const quantityError = fields[`quantity-${item.productId}`];
            return (
              <li key={item.productId} className="space-y-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex min-h-11 min-w-0 flex-1 items-center gap-3">
                    <input
                      type="checkbox"
                      name="productId"
                      value={item.productId}
                      defaultChecked={!failed || keptProducts.has(item.productId)}
                      className="size-5 shrink-0 accent-primary"
                    />
                    <span className="min-w-0">
                      <span className="block text-title" lang={item.language}>
                        {item.name}
                      </span>
                      {item.pack !== undefined && (
                        <span className="block text-body-sm text-muted-foreground">
                          <bdi>{item.pack}</bdi>
                        </span>
                      )}
                    </span>
                  </label>
                  <label className="flex items-center gap-2 text-label">
                    {t('quantity')}
                    <Input
                      name={`quantity-${item.productId}`}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={MAX_QUOTE_QUANTITY}
                      step={1}
                      required
                      defaultValue={values[`quantity-${item.productId}`] ?? String(item.quantity)}
                      aria-invalid={quantityError !== undefined || undefined}
                      dir="ltr"
                      className="w-28"
                    />
                  </label>
                </div>
                {fieldError(quantityError)}
              </li>
            );
          })}
        </ul>
        {fieldError(fields.items)}
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-h3">{t('stores')}</legend>
        <p className="text-body-sm text-muted-foreground">
          {t('storesHint', count(MAX_QUOTE_STORES))}
        </p>
        <ul className="divide-y rounded-xl border bg-card">
          {stores.map((store) => {
            const isChosen = chosen.has(store.sellerId);
            const full = !isChosen && chosen.size >= MAX_QUOTE_STORES;
            return (
              <li key={store.sellerId} className="space-y-1 p-4">
                <label
                  className={cn(
                    'grid min-h-11 grid-cols-[auto_1fr] items-center gap-x-3',
                    full && 'cursor-not-allowed opacity-60',
                  )}
                >
                  <input
                    type="checkbox"
                    name="sellerIds"
                    value={store.sellerId}
                    defaultChecked={initialStores.includes(store.sellerId)}
                    disabled={full}
                    onChange={onStore}
                    className="size-5 shrink-0 accent-primary"
                  />
                  <span className="flex min-w-0 flex-wrap items-center gap-2 text-title">
                    {store.name}
                    {store.isPlatform && <Badge variant="outline">{t('platform')}</Badge>}
                  </span>
                  <span className="col-start-2 text-body-sm text-muted-foreground">
                    {t('covers', {
                      ...count(store.covers),
                      total: format.number(items.length, 'integer'),
                    })}
                  </span>
                </label>
                {fieldError(fields[`seller-${store.sellerId}`])}
              </li>
            );
          })}
        </ul>
        {fieldError(fields.sellerIds)}
      </fieldset>

      <TextareaField
        name="note"
        label={t('note')}
        description={t('noteHint')}
        error={fields.note}
        defaultValue={values.note ?? ''}
        dir="auto"
        rows={3}
        maxLength={MAX_QUOTE_NOTE_LENGTH}
      />
      {fieldError(fields.addressId)}
      <FormError state={state} />
      <SubmitButton size="lg" disabled={chosen.size === 0}>
        {t('submit', count(chosen.size))}
      </SubmitButton>
    </form>
  );
}

// Accepting

interface AcceptQuoteFormProps {
  /** The methods the store takes now, cash on delivery first. */
  methods: readonly PaymentMethod[];
  /** Rendered once per page: a second click places nothing twice. */
  idempotencyKey: string;
  /** Whether other stores' quotes are still open, so the buyer may keep them open. */
  othersOpen: boolean;
  storeName: string;
  /** The quote's total, written as a price. */
  total: string;
  /** `acceptQuote` with the locale, the organization, the quote, its version and methods bound. */
  action: Action;
}

/** Turns the quote into an order: how it is paid, and whether the other stores' quotes close. */
export function AcceptQuoteForm({
  methods,
  idempotencyKey,
  othersOpen,
  storeName,
  total,
  action,
}: AcceptQuoteFormProps) {
  const t = useTranslations('buyer.quotes.accept');
  const methodNames = useTranslations('buyer.paymentMethods');
  const [state, formAction] = useActionState(action, IDLE);
  const kept = state.status === 'error' ? state.values.paymentMethod : undefined;
  const chosen = methods.find((method) => method === kept) ?? methods[0];
  return (
    <form
      action={formAction}
      className="space-y-3"
      onSubmit={(event) => {
        if (!window.confirm(t('confirm', { store: storeName, total }))) event.preventDefault();
      }}
    >
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <fieldset className="space-y-1">
        <legend className="text-label">{t('method')}</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          {methods.map((method) => (
            <label key={method} className="flex min-h-11 items-center gap-2 text-body">
              <input
                type="radio"
                name="paymentMethod"
                value={method}
                defaultChecked={method === chosen}
                className="size-5 accent-primary"
              />
              <span>{methodNames(method)}</span>
            </label>
          ))}
        </div>
        {methods.includes('instapay') && (
          <p className="text-body-sm text-muted-foreground">{t('instapayHint')}</p>
        )}
      </fieldset>
      {othersOpen ? (
        <label className="flex min-h-11 items-center gap-2 text-body">
          <input
            type="checkbox"
            name="closeOtherQuotes"
            defaultChecked
            className="size-5 accent-primary"
          />
          <span>{t('closeOthers')}</span>
        </label>
      ) : (
        <input type="hidden" name="closeOtherQuotes" value="on" />
      )}
      <FormError state={state} />
      <SubmitButton>{t('submit')}</SubmitButton>
    </form>
  );
}

// Answering, for the store

/** An item the store can price, as its answer form shows it. */
export interface AnswerRow {
  readonly itemId: string;
  readonly name: string;
  readonly language: string;
  readonly pack?: string | undefined;
  /** The packs the buyer asked for. */
  readonly asked: number;
  /** The most the store may quote per pack (its offer's price for those packs), written out. */
  readonly ceiling: string;
  /** Packs on hand that no order holds. */
  readonly available: number;
}

interface QuoteAnswerFormProps {
  rows: readonly AnswerRow[];
  defaults: AnswerDefaults;
  /** The days "prices hold until" may take, yyyy-mm-dd in Cairo. */
  validity: { readonly min: string; readonly max: string };
  /** Whether prices were sent before: the button then says it sends new ones. */
  answered: boolean;
  /** `submitQuote` with the locale, the store, the quote, its version and items bound. */
  action: Action;
}

/**
 * The store's prices: a row per item it can price (untick one to leave it out), at most its own
 * price for the packs, the day the prices hold until, the delivery fee and a note.
 */
export function QuoteAnswerForm({
  rows,
  defaults,
  validity,
  answered,
  action,
}: QuoteAnswerFormProps) {
  const t = useTranslations('seller.quotes.answer');
  const format = useFormatter();
  const count = (value: number) => ({ count: value, n: format.number(value, 'integer') });
  const [state, formAction] = useActionState(action, IDLE);
  const failed = state.status === 'error';
  const values = failed ? state.values : {};
  const fields = failed ? state.fields : {};
  const kept = (key: string, fallback: string): string => values[key] ?? fallback;

  return (
    <form action={formAction} className="space-y-6">
      <ul className="divide-y rounded-xl border">
        {rows.map((row) => {
          const line = defaults.lines[row.itemId];
          const included = failed ? values[`include-${row.itemId}`] === 'on' : line?.include;
          return (
            <li key={row.itemId} className="space-y-3 p-4">
              <label className="grid min-h-11 grid-cols-[auto_1fr] items-center gap-x-3">
                <input
                  type="checkbox"
                  name={`include-${row.itemId}`}
                  defaultChecked={included === true}
                  className="size-5 shrink-0 accent-primary"
                />
                <span className="min-w-0 text-title" lang={row.language}>
                  {row.name}
                </span>
                <span className="col-start-2 text-body-sm text-muted-foreground">
                  {row.pack !== undefined && (
                    <>
                      <bdi>{row.pack}</bdi>
                      {' · '}
                    </>
                  )}
                  {t('asked', count(row.asked))} · {t('available', count(row.available))}
                </span>
              </label>
              <div className="grid gap-3 ps-8 sm:grid-cols-2">
                <TextField
                  name={`quantity-${row.itemId}`}
                  label={t('quantity')}
                  error={fields[`quantity-${row.itemId}`]}
                  defaultValue={kept(`quantity-${row.itemId}`, line?.quantity ?? String(row.asked))}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={MAX_QUOTE_QUANTITY}
                  step={1}
                  dir="ltr"
                />
                <TextField
                  name={`price-${row.itemId}`}
                  label={t('unitPrice')}
                  description={t('ceiling', { price: row.ceiling })}
                  error={fields[`price-${row.itemId}`]}
                  defaultValue={kept(`price-${row.itemId}`, line?.price ?? '')}
                  inputMode="decimal"
                  pattern={AMOUNT_PATTERN}
                  dir="ltr"
                  autoComplete="off"
                />
              </div>
            </li>
          );
        })}
      </ul>
      {fieldError(fields.lines)}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          name="validUntil"
          label={t('validUntil')}
          description={t('validUntilHint')}
          error={fields.validUntil}
          defaultValue={kept('validUntil', defaults.validUntil)}
          type="date"
          min={validity.min}
          max={validity.max}
          required
          dir="ltr"
        />
        <TextField
          name="deliveryFee"
          label={t('deliveryFee')}
          description={t('deliveryFeeHint')}
          error={fields.deliveryFee}
          defaultValue={kept('deliveryFee', defaults.deliveryFee)}
          inputMode="decimal"
          pattern={AMOUNT_PATTERN}
          dir="ltr"
          autoComplete="off"
        />
      </div>
      <TextareaField
        name="note"
        label={t('note')}
        description={t('noteHint')}
        error={fields.note}
        defaultValue={kept('note', defaults.note)}
        dir="auto"
        rows={3}
        maxLength={MAX_QUOTE_NOTE_LENGTH}
      />
      <FormError state={state} />
      {state.status === 'success' && (
        <p role="status" className="text-body-sm text-success">
          {t('sent')}
        </p>
      )}
      <SubmitButton size="lg">{answered ? t('resubmit') : t('submit')}</SubmitButton>
    </form>
  );
}
