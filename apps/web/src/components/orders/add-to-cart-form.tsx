'use client';

import { ShoppingCart } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useActionState, useEffect, useId } from 'react';
import { FormError, FormSuccess } from '@/components/forms/form-messages';
import { SubmitButton } from '@/components/forms/submit-button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Link } from '@/i18n/navigation';
import { track } from '@/lib/analytics/client';
import { type FormStatus, IDLE } from '@/lib/forms';
import { type AddToCartValues, cartPath } from '@/lib/orders/forms';

interface AddToCartFormProps {
  /** The organizations the person orders for; the first is chosen unless they pick another. */
  organizations: readonly { readonly id: string; readonly name: string }[];
  /** The offer's minimum quantity, which the field starts at. */
  minQuantity: number;
  /** The product and the offer, for the `cart_item_added` analytics event. */
  productId: string;
  offerId: string;
  /** `addToCart` with the locale and the offer bound by the page. */
  action: (
    state: FormStatus<AddToCartValues>,
    formData: FormData,
  ) => Promise<FormStatus<AddToCartValues>>;
}

/**
 * Puts packs of one offer in the cart, staying on the product page: the success line links to the
 * cart it went into. With several organizations the person picks whose cart; the API decides the
 * rest (the minimum quantity, the stock, a seller that stopped selling).
 */
export function AddToCartForm({
  organizations,
  minQuantity,
  productId,
  offerId,
  action,
}: AddToCartFormProps) {
  const t = useTranslations('buyer.addToCart');
  const id = useId();
  const [state, formAction] = useActionState(action, IDLE);
  const values = state.status === 'idle' ? undefined : state.values;
  const chosen = values?.organizationId ?? organizations[0]?.id ?? '';
  const added = state.status === 'success' ? values?.organizationId : undefined;
  const addedTo = organizations.find((organization) => organization.id === added);
  useEffect(() => {
    if (state.status !== 'success') return;
    const quantity = Number(state.values?.quantity);
    if (Number.isInteger(quantity) && quantity > 0) {
      track('cart_item_added', { product_id: productId, offer_id: offerId, quantity });
    }
  }, [state, productId, offerId]);

  return (
    <form action={formAction} className="mt-3 space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        {organizations.length > 1 ? (
          <div className="flex min-w-48 flex-1 flex-col gap-1.5">
            <label htmlFor={`${id}-organization`} className="text-label">
              {t('organization')}
            </label>
            <NativeSelect id={`${id}-organization`} name="organizationId" defaultValue={chosen}>
              {organizations.map((organization) => (
                <option key={organization.id} value={organization.id}>
                  {organization.name}
                </option>
              ))}
            </NativeSelect>
          </div>
        ) : (
          <input type="hidden" name="organizationId" value={chosen} />
        )}
        <div className="flex w-28 flex-col gap-1.5">
          <label htmlFor={`${id}-quantity`} className="text-label">
            {t('quantity')}
          </label>
          <Input
            id={`${id}-quantity`}
            name="quantity"
            type="number"
            inputMode="numeric"
            min={minQuantity}
            step={1}
            required
            defaultValue={values?.quantity ?? String(minQuantity)}
            dir="ltr"
          />
        </div>
        <SubmitButton>
          <ShoppingCart aria-hidden="true" />
          {t('submit')}
        </SubmitButton>
      </div>
      <FormError
        state={state}
        message={state.status === 'error' ? state.fields.quantity : undefined}
      />
      {addedTo !== undefined && (
        <FormSuccess>
          {t('added', { organization: addedTo.name })}{' '}
          <Link href={cartPath(addedTo.id)} className="font-medium underline underline-offset-4">
            {t('viewCart')}
          </Link>
        </FormSuccess>
      )}
    </form>
  );
}
