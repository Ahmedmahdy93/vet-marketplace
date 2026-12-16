'use client';

import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useActionState, useId } from 'react';
import { FormError } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { track } from '@/lib/analytics/client';
import { type FormStatus, IDLE } from '@/lib/forms';
import type { PaymentMethod } from '@/lib/orders/forms';

type Action<V extends object = Record<string, string>> = (
  state: FormStatus<V>,
  formData: FormData,
) => Promise<FormStatus<V>>;

interface QuantityFormProps {
  quantity: number;
  /** The offer's minimum, when it is still sold. */
  minQuantity: number | null;
  /** `changeQuantity` with the locale, the organization and the line bound. */
  action: Action<{ quantity: string }>;
  /** `removeLine` with the same ids bound. */
  remove: Action;
  /** False for a line no longer sold: it can only be removed. */
  orderable: boolean;
  productName: string;
  /** The line's product and offer, for the `cart_item_removed` analytics event. */
  productId: string;
  offerId: string;
}

/** A line's quantity, saved on its own, and the button that takes the line out of the cart. */
export function QuantityForm({
  quantity,
  minQuantity,
  action,
  remove,
  orderable,
  productName,
  productId,
  offerId,
}: QuantityFormProps) {
  const t = useTranslations('buyer.cart');
  const id = useId();
  const [state, formAction] = useActionState(action, IDLE);
  const [removed, removeAction] = useActionState(remove, IDLE);
  const shown = state.status === 'error' ? (state.values.quantity ?? String(quantity)) : quantity;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        {orderable && (
          <form action={formAction} className="flex items-end gap-2">
            <div className="flex w-24 flex-col gap-1.5">
              <label htmlFor={`${id}-quantity`} className="text-label">
                {t('quantity')}
              </label>
              <Input
                id={`${id}-quantity`}
                name="quantity"
                type="number"
                inputMode="numeric"
                min={minQuantity ?? 1}
                step={1}
                required
                defaultValue={shown}
                dir="ltr"
              />
            </div>
            <SubmitButton variant="outline" size="sm">
              {t('update')}
            </SubmitButton>
          </form>
        )}
        <form
          action={removeAction}
          onSubmit={() => {
            // On the press: once removed, the line and this form leave the page.
            track('cart_item_removed', { product_id: productId, offer_id: offerId });
          }}
        >
          <SubmitButton
            variant="ghost"
            size="sm"
            aria-label={t('removeNamed', { product: productName })}
          >
            <Trash2 aria-hidden="true" />
            {t('remove')}
          </SubmitButton>
        </form>
      </div>
      <FormError
        state={state}
        message={state.status === 'error' ? state.fields.quantity : undefined}
      />
      <FormError state={removed} />
    </div>
  );
}

interface AddressChoice {
  readonly id: string;
  readonly text: string;
}

interface CartAddressFormProps {
  addresses: readonly AddressChoice[];
  addressId: string | null;
  /** `setCartAddress` with the locale and the organization bound. */
  action: Action;
}

/** Which of the organization's addresses the cart delivers to. */
export function CartAddressForm({ addresses, addressId, action }: CartAddressFormProps) {
  const t = useTranslations('buyer.cart');
  const id = useId();
  const [state, formAction] = useActionState(action, IDLE);
  return (
    <form action={formAction} className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-56 flex-1 flex-col gap-1.5">
          <label htmlFor={`${id}-address`} className="text-label">
            {t('deliverTo')}
          </label>
          <NativeSelect id={`${id}-address`} name="addressId" defaultValue={addressId ?? ''}>
            {addressId === null && <option value="">{t('chooseAddress')}</option>}
            {addresses.map((address) => (
              <option key={address.id} value={address.id}>
                {address.text}
              </option>
            ))}
          </NativeSelect>
        </div>
        <SubmitButton variant="outline">{t('useAddress')}</SubmitButton>
      </div>
      <FormError state={state} />
    </form>
  );
}

interface CheckoutGroup {
  readonly sellerId: string;
  readonly sellerName: string;
  readonly paymentMethods: readonly PaymentMethod[];
  /** The seller's total, written as a price; null while the delivery is unknown. */
  readonly total: string | null;
}

interface CheckoutFormProps {
  groups: readonly CheckoutGroup[];
  addressId: string | null;
  /** Rendered once per page: a second click sends the same checkout, which the API answers once. */
  idempotencyKey: string;
  canCheckOut: boolean;
  /** The organization and the cart's line count, for the `checkout_started` analytics event. */
  organizationId: string;
  lineCount: number;
  /** `placeOrders` with the locale, the organization and the sellers bound. */
  action: Action;
}

/**
 * How each seller's order is paid, and the button that places them all. Cash on delivery is
 * chosen until the buyer picks InstaPay where the seller takes it.
 */
export function CheckoutForm({
  groups,
  addressId,
  idempotencyKey,
  canCheckOut,
  organizationId,
  lineCount,
  action,
}: CheckoutFormProps) {
  const t = useTranslations('buyer.checkout');
  const methods = useTranslations('buyer.paymentMethods');
  const [state, formAction] = useActionState(action, IDLE);
  // What stopped the checkout, item by item (a cart that changed, a method a seller stopped taking).
  const errors = state.status === 'error' ? (state.problem.errors ?? []) : [];
  return (
    <form
      action={formAction}
      onSubmit={() => {
        track('checkout_started', {
          organization_id: organizationId,
          seller_count: groups.length,
          line_count: lineCount,
        });
      }}
      className="space-y-4"
    >
      <input type="hidden" name="addressId" value={addressId ?? ''} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      {groups.map((group) => (
        <fieldset key={group.sellerId} className="space-y-2 rounded-lg border p-4">
          <legend className="px-1 text-title">
            {group.sellerName}
            {group.total !== null && (
              <span className="ms-2 text-body-sm text-muted-foreground">
                <bdi>{group.total}</bdi>
              </span>
            )}
          </legend>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {group.paymentMethods.map((method, index) => (
              <label key={method} className="flex min-h-11 items-center gap-2 text-body">
                <input
                  type="radio"
                  name={`method-${group.sellerId}`}
                  value={method}
                  defaultChecked={index === 0}
                  className="size-5 accent-primary"
                />
                <span>{methods(method)}</span>
              </label>
            ))}
          </div>
          {group.paymentMethods.includes('instapay') && (
            <p className="text-body-sm text-muted-foreground">{t('instapayHint')}</p>
          )}
        </fieldset>
      ))}
      <FormError state={state} />
      {errors.length > 0 && (
        <ul className="list-disc space-y-1 ps-5 text-body-sm text-destructive">
          {errors.map((error) => (
            <li key={`${error.code}:${error.pointer ?? ''}:${error.detail}`}>{error.detail}</li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton size="lg" disabled={!canCheckOut}>
          {t('submit', { count: groups.length })}
        </SubmitButton>
        {!canCheckOut && <p className="text-body-sm text-muted-foreground">{t('blocked')}</p>}
      </div>
    </form>
  );
}
