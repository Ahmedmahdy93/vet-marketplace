'use server';

import { hasLocale } from 'next-intl';
import { revalidatePath } from 'next/cache';
import { type Locale, routing } from '@/i18n/routing';
import { adminPath } from '@/lib/admin/forms';
import type { ApiClient } from '@/lib/api/client';
import { unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import { failed, type FormStatus, text } from '@/lib/forms';
import { versionFrom } from '@/lib/organizations/forms';
import { SELLER_AREA_PATH } from '@/lib/seller/forms';
import { instapayBody, refundBody, stepBody, type StepStatus, type StepValues } from './forms';

const asLocale = (locale: string): Locale =>
  hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;

/**
 * An order's step changes the order, its payment, the lists and the store's counters, so every
 * page of the area shows fresh data after it.
 */
const refreshSellerArea = (lang: Locale) => {
  revalidatePath(`/${lang}${SELLER_AREA_PATH}`, 'layout');
};
const refreshStaffArea = (lang: Locale) => {
  revalidatePath(`/${lang}${adminPath()}`, 'layout');
};

const stepValuesFrom = (formData: FormData): StepValues => ({
  reason: text(formData, 'reason'),
  courierName: text(formData, 'courierName'),
  trackingNumber: text(formData, 'trackingNumber'),
});

/** A version that may be 0, as an InstaPay account's is before the store ever had one. */
const accountVersionFrom = (formData: FormData): number => {
  const version = Number(text(formData, 'version'));
  return Number.isInteger(version) && version >= 0 ? version : -1;
};

async function run<V extends object>(
  locale: string,
  values: Partial<V>,
  call: (api: ApiClient) => Promise<unknown>,
  refresh: (lang: Locale) => void,
): Promise<FormStatus<V>> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await call(api);
  } catch (error) {
    // A step someone else took meanwhile (409) shows its message; the page shows the order as it is.
    refresh(lang);
    return failed(error, values);
  }
  refresh(lang);
  return { status: 'success' };
}

// The store's team

/**
 * One step of the store's order: accept, reject (with the reason the buyer reads), ship (with the
 * courier and the tracking number when there are), deliver, record a failed delivery or cancel.
 */
export async function takeOrderStep(
  locale: string,
  sellerId: string,
  orderId: string,
  status: StepStatus,
  _previous: FormStatus<StepValues>,
  formData: FormData,
): Promise<FormStatus<StepValues>> {
  const values = stepValuesFrom(formData);
  const body = stepBody(status, versionFrom(formData.get('version')), values);
  const params = { params: { path: { sellerId, orderId } } };
  return run(
    locale,
    values,
    (api) => {
      switch (status) {
        case 'accepted':
          return unwrap(
            api.POST('/v1/sellers/{sellerId}/orders/{orderId}/accept', {
              ...params,
              body: { version: body.version },
            }),
          );
        case 'rejected':
          return unwrap(
            api.POST('/v1/sellers/{sellerId}/orders/{orderId}/reject', {
              ...params,
              body: { version: body.version, reason: body.reason ?? '' },
            }),
          );
        case 'shipped':
          return unwrap(
            api.POST('/v1/sellers/{sellerId}/orders/{orderId}/ship', { ...params, body }),
          );
        case 'delivered':
          return unwrap(
            api.POST('/v1/sellers/{sellerId}/orders/{orderId}/deliver', {
              ...params,
              body: { version: body.version },
            }),
          );
        case 'delivery_failed':
          return unwrap(
            api.POST('/v1/sellers/{sellerId}/orders/{orderId}/fail-delivery', {
              ...params,
              body: { version: body.version, reason: body.reason ?? '' },
            }),
          );
        case 'cancelled':
          return unwrap(
            api.POST('/v1/sellers/{sellerId}/orders/{orderId}/cancel', {
              ...params,
              body: { version: body.version, reason: body.reason ?? '' },
            }),
          );
      }
    },
    refreshSellerArea,
  );
}

/** The store saw the InstaPay transfer arrive: the order may ship. */
export async function confirmMyPayment(
  locale: string,
  sellerId: string,
  orderId: string,
  version: number,
): Promise<FormStatus> {
  return run(
    locale,
    {},
    (api) =>
      unwrap(
        api.POST('/v1/sellers/{sellerId}/orders/{orderId}/payment/confirm', {
          params: { path: { sellerId, orderId } },
          body: { version },
        }),
      ),
    refreshSellerArea,
  );
}

/** A proof that does not show the money, with the reason the buyer reads. */
export async function rejectMyProof(
  locale: string,
  sellerId: string,
  orderId: string,
  proofId: string,
  _previous: FormStatus<{ reason: string }>,
  formData: FormData,
): Promise<FormStatus<{ reason: string }>> {
  const values = { reason: text(formData, 'reason').trim() };
  return run(
    locale,
    values,
    (api) =>
      unwrap(
        api.POST('/v1/sellers/{sellerId}/orders/{orderId}/payment/proofs/{proofId}/reject', {
          params: { path: { sellerId, orderId, proofId } },
          body: { reason: values.reason },
        }),
      ),
    refreshSellerArea,
  );
}

/** The store gave the money back, with the reference of its transfer when there is one. */
export async function refundMyPayment(
  locale: string,
  sellerId: string,
  orderId: string,
  _previous: FormStatus<{ reference: string }>,
  formData: FormData,
): Promise<FormStatus<{ reference: string }>> {
  const values = { reference: text(formData, 'reference') };
  return run(
    locale,
    values,
    (api) =>
      unwrap(
        api.POST('/v1/sellers/{sellerId}/orders/{orderId}/payment/refund', {
          params: { path: { sellerId, orderId } },
          body: refundBody(versionFrom(formData.get('version')), values.reference),
        }),
      ),
    refreshSellerArea,
  );
}

/** Where buyers send InstaPay money to the store, or InstaPay off (owners). */
export async function setMyInstapay(
  locale: string,
  sellerId: string,
  _previous: FormStatus<{ address: string }>,
  formData: FormData,
): Promise<FormStatus<{ address: string }>> {
  const values = { address: text(formData, 'address') };
  return run(
    locale,
    values,
    (api) =>
      unwrap(
        api.PUT('/v1/sellers/{sellerId}/payment-methods/instapay', {
          params: { path: { sellerId } },
          body: instapayBody(
            values.address,
            accountVersionFrom(formData),
            text(formData, 'turnOff') === 'true',
          ),
        }),
      ),
    refreshSellerArea,
  );
}

// Staff

export interface StaffStepValues extends StepValues {
  status: string;
}

/**
 * A step staff take on any order, always with a reason for the history and the audit log; the
 * courier's details when they ship it.
 */
export async function changeOrderStatus(
  locale: string,
  orderId: string,
  _previous: FormStatus<StaffStepValues>,
  formData: FormData,
): Promise<FormStatus<StaffStepValues>> {
  const values: StaffStepValues = { ...stepValuesFrom(formData), status: text(formData, 'status') };
  const status = values.status as StepStatus;
  const body = stepBody(status, versionFrom(formData.get('version')), values);
  return run(
    locale,
    values,
    (api) =>
      unwrap(
        api.POST('/v1/admin/orders/{orderId}/status', {
          params: { path: { orderId } },
          body: { ...body, status, reason: body.reason ?? '' },
        }),
      ),
    refreshStaffArea,
  );
}

/** Staff saw the money for one of the platform store's own orders arrive. */
export async function confirmDeskPayment(
  locale: string,
  orderId: string,
  version: number,
): Promise<FormStatus> {
  return run(
    locale,
    {},
    (api) =>
      unwrap(
        api.POST('/v1/admin/orders/{orderId}/payment/confirm', {
          params: { path: { orderId } },
          body: { version },
        }),
      ),
    refreshStaffArea,
  );
}

export async function rejectDeskProof(
  locale: string,
  orderId: string,
  proofId: string,
  _previous: FormStatus<{ reason: string }>,
  formData: FormData,
): Promise<FormStatus<{ reason: string }>> {
  const values = { reason: text(formData, 'reason').trim() };
  return run(
    locale,
    values,
    (api) =>
      unwrap(
        api.POST('/v1/admin/orders/{orderId}/payment/proofs/{proofId}/reject', {
          params: { path: { orderId, proofId } },
          body: { reason: values.reason },
        }),
      ),
    refreshStaffArea,
  );
}

export async function refundDeskPayment(
  locale: string,
  orderId: string,
  _previous: FormStatus<{ reference: string }>,
  formData: FormData,
): Promise<FormStatus<{ reference: string }>> {
  const values = { reference: text(formData, 'reference') };
  return run(
    locale,
    values,
    (api) =>
      unwrap(
        api.POST('/v1/admin/orders/{orderId}/payment/refund', {
          params: { path: { orderId } },
          body: refundBody(versionFrom(formData.get('version')), values.reference),
        }),
      ),
    refreshStaffArea,
  );
}

/** A store's InstaPay address set by an admin, the platform's own store's included. */
export async function setSellerInstapay(
  locale: string,
  sellerId: string,
  _previous: FormStatus<{ address: string }>,
  formData: FormData,
): Promise<FormStatus<{ address: string }>> {
  const values = { address: text(formData, 'address') };
  return run(
    locale,
    values,
    (api) =>
      unwrap(
        api.PUT('/v1/admin/sellers/{sellerId}/payment-methods/instapay', {
          params: { path: { sellerId } },
          body: instapayBody(
            values.address,
            accountVersionFrom(formData),
            text(formData, 'turnOff') === 'true',
          ),
        }),
      ),
    refreshStaffArea,
  );
}
