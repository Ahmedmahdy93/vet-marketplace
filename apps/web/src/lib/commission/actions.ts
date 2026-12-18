'use server';

import { hasLocale } from 'next-intl';
import { revalidatePath } from 'next/cache';
import { type Locale, routing } from '@/i18n/routing';
import { adminPath } from '@/lib/admin/forms';
import type { ApiClient } from '@/lib/api/client';
import { unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import { failed, type FormStatus, text, textValues } from '@/lib/forms';
import { isIdempotencyKey } from '@/lib/orders/forms';
import { SELLER_AREA_PATH } from '@/lib/seller/forms';
import {
  type AgreementValues,
  agreementBody,
  correctionBody,
  type CorrectionValues,
  reversalBody,
  settlementPaymentBody,
  type SettlementPaymentValues,
  PERIOD_FIELD_NAMES,
  type PromoValues,
  promoBody,
  renameFieldErrors,
  type RunValues,
} from './forms';

const asLocale = (locale: string): Locale =>
  hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;

/** A change of terms or a queued run shows on every staff page that reads them. */
const refresh = (lang: Locale) => {
  revalidatePath(`/${lang}${adminPath()}`, 'layout');
};

async function run<V extends object>(
  locale: string,
  values: Partial<V>,
  call: (api: ApiClient) => Promise<unknown>,
): Promise<FormStatus<V>> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await call(api);
  } catch (error) {
    const status = failed(error, values);
    // The API names the times; the forms ask for days.
    return status.status === 'error'
      ? { ...status, fields: renameFieldErrors(status.fields, PERIOD_FIELD_NAMES) }
      : status;
  }
  refresh(lang);
  return { status: 'success', values };
}

const AGREEMENT_FIELDS = ['categoryId', 'commissionPercent', 'startsOn', 'reason'] as const;
const PROMO_FIELDS = ['commissionPercent', 'startsOn', 'lastDay', 'reason'] as const;

/** A seller's percent for one category or for all, from now or a later day (admins). */
export async function setAgreement(
  locale: string,
  sellerId: string,
  _previous: FormStatus<AgreementValues>,
  formData: FormData,
): Promise<FormStatus<AgreementValues>> {
  const values = textValues(formData, AGREEMENT_FIELDS);
  return run(locale, values, (api) =>
    unwrap(
      api.POST('/v1/admin/sellers/{sellerId}/commission/agreements', {
        params: { path: { sellerId } },
        body: agreementBody(values, new Date()),
      }),
    ),
  );
}

/** A promo period: one percent that replaces the seller's agreements for a while (admins). */
export async function addPromoPeriod(
  locale: string,
  sellerId: string,
  _previous: FormStatus<PromoValues>,
  formData: FormData,
): Promise<FormStatus<PromoValues>> {
  const values = textValues(formData, PROMO_FIELDS);
  return run(locale, values, (api) =>
    unwrap(
      api.POST('/v1/admin/sellers/{sellerId}/commission/promo-periods', {
        params: { path: { sellerId } },
        body: promoBody(values, new Date()),
      }),
    ),
  );
}

/** Ends an agreement now, or withdraws one that has not started (admins). */
export async function endAgreement(
  locale: string,
  sellerId: string,
  periodId: string,
): Promise<FormStatus> {
  return run(locale, {}, (api) =>
    unwrap(
      api.POST('/v1/admin/sellers/{sellerId}/commission/agreements/{periodId}/end', {
        params: { path: { sellerId, periodId } },
      }),
    ),
  );
}

/** Ends a promo period now, or withdraws one that has not started (admins). */
export async function endPromoPeriod(
  locale: string,
  sellerId: string,
  periodId: string,
): Promise<FormStatus> {
  return run(locale, {}, (api) =>
    unwrap(
      api.POST('/v1/admin/sellers/{sellerId}/commission/promo-periods/{periodId}/end', {
        params: { path: { sellerId, periodId } },
      }),
    ),
  );
}

/** Queues the statements still missing for a month that has ended (admins). */
export async function queueStatementRun(
  locale: string,
  _previous: FormStatus<RunValues>,
  formData: FormData,
): Promise<FormStatus<RunValues>> {
  const lang = asLocale(locale);
  const { month = '' } = textValues(formData, ['month'] as const);
  try {
    const api = await serverApi({ lang });
    const queued = await unwrap(api.POST('/v1/admin/statements/runs', { body: { month } }));
    refresh(lang);
    return { status: 'success', values: { month: queued.month, sellers: String(queued.sellers) } };
  } catch (error) {
    return failed(error, { month });
  }
}

// Settlement: payments, reversals and corrections (admins)

/** A step on a statement or an adjustment shows on staff's pages and the store's statements. */
const refreshSettlement = (lang: Locale) => {
  refresh(lang);
  revalidatePath(`/${lang}${SELLER_AREA_PATH}`, 'layout');
};

const PAYMENT_FIELDS = ['amount', 'method', 'reference', 'receivedOn'] as const;

/**
 * Money a store paid towards its statement. The form carries its own Idempotency-Key, so a second
 * click (or a retry after a lost answer) records the payment once.
 */
export async function recordSettlementPayment(
  locale: string,
  statementId: string,
  version: number,
  _previous: FormStatus<SettlementPaymentValues>,
  formData: FormData,
): Promise<FormStatus<SettlementPaymentValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, PAYMENT_FIELDS);
  const body = settlementPaymentBody(values, version);
  if (body === undefined) {
    return {
      status: 'error',
      problem: { status: 422, code: 'web.method_missing' },
      fields: {},
      values,
      messageKey: 'missing',
    };
  }
  const key = formData.get('idempotencyKey');
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/admin/statements/{statementId}/payments', {
        params: {
          path: { statementId },
          header: { 'Idempotency-Key': isIdempotencyKey(key) ? key : crypto.randomUUID() },
        },
        body,
      }),
    );
  } catch (error) {
    refreshSettlement(lang);
    return failed(error, values);
  }
  refreshSettlement(lang);
  return { status: 'success' };
}

/** Takes a payment back (one recorded by mistake, a transfer that bounced), with why. */
export async function reverseSettlementPayment(
  locale: string,
  statementId: string,
  paymentId: string,
  version: number,
  _previous: FormStatus<{ reason: string }>,
  formData: FormData,
): Promise<FormStatus<{ reason: string }>> {
  const lang = asLocale(locale);
  const values = { reason: text(formData, 'reason') };
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/admin/statements/{statementId}/payments/{paymentId}/reverse', {
        params: { path: { statementId, paymentId } },
        body: reversalBody(version, values.reason),
      }),
    );
  } catch (error) {
    refreshSettlement(lang);
    return failed(error, values);
  }
  refreshSettlement(lang);
  return { status: 'success' };
}

/**
 * A correction for a store's next statement: negative credits it, positive charges it. The form
 * carries its own Idempotency-Key, so a second click records the correction once.
 */
export async function recordCorrection(
  locale: string,
  sellerId: string,
  _previous: FormStatus<CorrectionValues>,
  formData: FormData,
): Promise<FormStatus<CorrectionValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, ['amount', 'reason'] as const);
  const key = formData.get('idempotencyKey');
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/admin/statement-adjustments', {
        params: {
          header: { 'Idempotency-Key': isIdempotencyKey(key) ? key : crypto.randomUUID() },
        },
        body: correctionBody(sellerId, values),
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refreshSettlement(lang);
  return { status: 'success' };
}
