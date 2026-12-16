'use server';

import { hasLocale } from 'next-intl';
import { revalidatePath } from 'next/cache';
import { redirect } from '@/i18n/navigation';
import { type Locale, routing } from '@/i18n/routing';
import { adminPath } from '@/lib/admin/forms';
import { unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import { failed, type FormStatus, renameFieldErrors, text, textValues } from '@/lib/forms';
import { organizationPath } from '@/lib/organizations/forms';
import { SELLER_AREA_PATH } from '@/lib/seller/forms';
import type { UploadRequest } from '@/lib/uploads/request';
import { requestUpload } from '@/lib/uploads/server';
import {
  answerBody,
  type AnswerValues,
  CLAIM_PHOTO_TYPES,
  claimPath,
  decisionBody,
  disputeBody,
  MAX_CLAIM_PHOTO_BYTES,
  openClaimBody,
  openClaimFieldNames,
  type OpenClaimValues,
} from './forms';

const asLocale = (locale: string): Locale =>
  hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;

/** The organization's pages (claims, the order) show fresh data after a change. */
const refreshOrganization = (lang: Locale, organizationId: string) => {
  revalidatePath(`/${lang}${organizationPath(organizationId)}`, 'layout');
};

const refreshSellerArea = (lang: Locale) => {
  revalidatePath(`/${lang}${SELLER_AREA_PATH}`, 'layout');
};

const refreshStaffArea = (lang: Locale) => {
  revalidatePath(`/${lang}${adminPath()}`, 'layout');
};

/** A form sent without a resolution (only possible by hand): no answer is a safe default. */
const missingResolution = (values: Partial<AnswerValues>): FormStatus<AnswerValues> => ({
  status: 'error',
  problem: { status: 422, code: 'web.resolution_missing' },
  fields: {},
  values,
  messageKey: 'missing',
});

// The buyer

/** A signed policy for one photo of the packs, which the browser sends straight to the bucket. */
export async function requestClaimPhotoUpload(
  locale: string,
  contentType: string,
  sizeBytes: number,
): Promise<UploadRequest> {
  return requestUpload(
    asLocale(locale),
    'claim_photo',
    CLAIM_PHOTO_TYPES,
    MAX_CLAIM_PHOTO_BYTES,
    contentType,
    sizeBytes,
  );
}

/**
 * Opens a claim on one line of a delivered order, with the photos already in the bucket. Lands on
 * the claim, which the store answers next.
 */
export async function openClaim(
  locale: string,
  organizationId: string,
  orderId: string,
  orderLineId: string,
  _previous: FormStatus<OpenClaimValues>,
  formData: FormData,
): Promise<FormStatus<OpenClaimValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, ['kind', 'quantity', 'description']);
  const photos = formData.getAll('photos').filter((key): key is string => typeof key === 'string');
  let claimId: string;
  try {
    const api = await serverApi({ lang });
    const detail = await unwrap(
      api.POST('/v1/organizations/{organizationId}/orders/{orderId}/claims', {
        params: { path: { organizationId, orderId } },
        body: openClaimBody(orderLineId, values, photos),
      }),
    );
    claimId = detail.claim.id;
  } catch (error) {
    const status = failed(error, values);
    return status.status === 'error'
      ? { ...status, fields: renameFieldErrors(status.fields, openClaimFieldNames(photos)) }
      : status;
  }
  refreshOrganization(lang, organizationId);
  return redirect({ href: claimPath(organizationId, claimId), locale: lang });
}

/** Takes the claim back while the store has not answered; its packs can be claimed again. */
export async function withdrawClaim(
  locale: string,
  organizationId: string,
  claimId: string,
  version: number,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/organizations/{organizationId}/claims/{claimId}/withdraw', {
        params: { path: { organizationId, claimId } },
        body: { version },
      }),
    );
  } catch (error) {
    return failed(error, {});
  }
  refreshOrganization(lang, organizationId);
  return { status: 'success' };
}

/** Asks staff to decide: the store's answer is disputed, or it did not answer in time. */
export async function disputeClaim(
  locale: string,
  organizationId: string,
  claimId: string,
  version: number,
  _previous: FormStatus<{ reason: string }>,
  formData: FormData,
): Promise<FormStatus<{ reason: string }>> {
  const lang = asLocale(locale);
  const values = { reason: text(formData, 'reason') };
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/organizations/{organizationId}/claims/{claimId}/dispute', {
        params: { path: { organizationId, claimId } },
        body: disputeBody(version, values.reason),
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refreshOrganization(lang, organizationId);
  return { status: 'success' };
}

// The store's team

/**
 * The store's answer: a refund of an amount, a replacement, or a refusal with its reason. A form
 * without a resolution (only possible by hand) is refused here, since no answer is a safe default.
 */
export async function resolveClaim(
  locale: string,
  sellerId: string,
  claimId: string,
  version: number,
  _previous: FormStatus<AnswerValues>,
  formData: FormData,
): Promise<FormStatus<AnswerValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, ['resolution', 'refundAmount', 'note']);
  const body = answerBody(values, version);
  if (body === undefined) return missingResolution(values);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/sellers/{sellerId}/claims/{claimId}/resolve', {
        params: { path: { sellerId, claimId } },
        body,
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refreshSellerArea(lang);
  return { status: 'success' };
}

// Staff

/**
 * Staff's final word on a claim (disputed, unanswered, or still open): a refund of an amount, a
 * replacement or a refusal, always with a note both sides read. A refund that stands credits the
 * store's commission on its next statement.
 */
export async function decideClaim(
  locale: string,
  claimId: string,
  version: number,
  _previous: FormStatus<AnswerValues>,
  formData: FormData,
): Promise<FormStatus<AnswerValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, ['resolution', 'refundAmount', 'note']);
  const body = decisionBody(values, version);
  if (body === undefined) return missingResolution(values);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/admin/claims/{claimId}/decide', { params: { path: { claimId } }, body }),
    );
  } catch (error) {
    refreshStaffArea(lang);
    return failed(error, values);
  }
  refreshStaffArea(lang);
  return { status: 'success' };
}
