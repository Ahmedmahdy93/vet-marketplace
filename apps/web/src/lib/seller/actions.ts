'use server';

import { hasLocale } from 'next-intl';
import { revalidatePath } from 'next/cache';
import { redirect } from '@/i18n/navigation';
import { type Locale, routing } from '@/i18n/routing';
import { ApiError, unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import { CSV_TYPES, type ImportOutcome, isImportMode, MAX_IMPORT_BYTES } from '@/lib/csv-import';
import { failed, type FormStatus, text, textValues } from '@/lib/forms';
import { versionFrom } from '@/lib/organizations/forms';
import type { SellerInviteValues, ZonesValues } from '@/lib/sellers/actions';
import {
  createOfferBody,
  type OfferCommand,
  offerValuesFrom,
  type OfferValues,
  sellerValuesFrom,
  type SellerValues,
  stockBody,
  type StockValues,
  updateOfferBody,
  updateSellerBody,
  zonesBody,
  zonesFrom,
} from '@/lib/sellers/forms';
import type { UploadRequest } from '@/lib/uploads/request';
import { requestUpload } from '@/lib/uploads/server';
import {
  applySellerBody,
  myOfferPath,
  myRequestPath,
  type OfferImportResult,
  photoKeysFrom,
  requestBody,
  requestValuesFrom,
  type RequestValues,
  SELLER_AREA_PATH,
  sellerAreaPath,
} from './forms';

const asLocale = (locale: string): Locale =>
  hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;

/** Every page of the dashboard shows fresh data after a change. */
const refresh = (lang: Locale) => {
  revalidatePath(`/${lang}${SELLER_AREA_PATH}`, 'layout');
};

const sellerParams = (sellerId: string) => ({ params: { path: { sellerId } } });
const offerParams = (sellerId: string, offerId: string) => ({
  params: { path: { sellerId, offerId } },
});

/** Runs one call and answers a plain status: for buttons, not forms. */
async function step(
  locale: string,
  call: (api: Awaited<ReturnType<typeof serverApi>>) => Promise<unknown>,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await call(api);
  } catch (error) {
    return failed(error, {});
  }
  refresh(lang);
  return { status: 'success' };
}

/** Applies to sell: the person becomes the owner of the new store and lands on its dashboard. */
export async function applyAsSeller(
  locale: string,
  _previous: FormStatus<SellerValues>,
  formData: FormData,
): Promise<FormStatus<SellerValues>> {
  const lang = asLocale(locale);
  const values = sellerValuesFrom(formData);
  let sellerId: string;
  try {
    const api = await serverApi({ lang });
    const seller = await unwrap(api.POST('/v1/sellers', { body: applySellerBody(values) }));
    sellerId = seller.id;
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang);
  return redirect({ href: sellerAreaPath(sellerId), locale: lang });
}

/** Saves the store's profile in place, with the version the form was rendered with. */
export async function updateMySeller(
  locale: string,
  sellerId: string,
  _previous: FormStatus<SellerValues>,
  formData: FormData,
): Promise<FormStatus<SellerValues>> {
  const lang = asLocale(locale);
  const values = sellerValuesFrom(formData);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.PATCH('/v1/sellers/{sellerId}', {
        ...sellerParams(sellerId),
        body: updateSellerBody(values, versionFrom(formData.get('version'))),
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang);
  return { status: 'success', values };
}

/** Replaces the whole list of governorates the store delivers to. */
export async function replaceMyDeliveryZones(
  locale: string,
  sellerId: string,
  _previous: FormStatus<ZonesValues>,
  formData: FormData,
): Promise<FormStatus<ZonesValues>> {
  const lang = asLocale(locale);
  const values: ZonesValues = { zones: zonesFrom(formData) };
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.PUT('/v1/sellers/{sellerId}/delivery-zones', {
        ...sellerParams(sellerId),
        body: zonesBody(values.zones, versionFrom(formData.get('version'))),
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang);
  return { status: 'success', values };
}

/** An invite code for the store's team; a member unless the owner chose another owner. */
export async function inviteToMyTeam(
  locale: string,
  sellerId: string,
  _previous: FormStatus<SellerInviteValues>,
  formData: FormData,
): Promise<FormStatus<SellerInviteValues>> {
  const lang = asLocale(locale);
  const role = text(formData, 'role') === 'owner' ? 'owner' : 'member';
  let created: { code: string; expiresAt: string };
  try {
    const api = await serverApi({ lang });
    created = await unwrap(
      api.POST('/v1/sellers/{sellerId}/invites', { ...sellerParams(sellerId), body: { role } }),
    );
  } catch (error) {
    return failed(error, { role });
  }
  refresh(lang);
  return { status: 'success', values: { role, code: created.code, expiresAt: created.expiresAt } };
}

export async function revokeMyInvite(
  locale: string,
  sellerId: string,
  inviteId: string,
): Promise<FormStatus> {
  return step(locale, (api) =>
    unwrap(
      api.DELETE('/v1/sellers/{sellerId}/invites/{inviteId}', {
        params: { path: { sellerId, inviteId } },
      }),
    ),
  );
}

export async function changeMyMemberRole(
  locale: string,
  sellerId: string,
  userId: string,
  role: 'owner' | 'member',
): Promise<FormStatus> {
  return step(locale, (api) =>
    unwrap(
      api.PATCH('/v1/sellers/{sellerId}/members/{userId}', {
        params: { path: { sellerId, userId } },
        body: { role },
      }),
    ),
  );
}

/** Removing yourself is leaving: the store's pages are gone for you afterwards. */
export async function removeMyMember(
  locale: string,
  sellerId: string,
  userId: string,
  isYou: boolean,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.DELETE('/v1/sellers/{sellerId}/members/{userId}', {
        params: { path: { sellerId, userId } },
      }),
    );
  } catch (error) {
    return failed(error, {});
  }
  refresh(lang);
  if (isYou) return redirect({ href: SELLER_AREA_PATH, locale: lang });
  return { status: 'success' };
}

// Offers

/** Lists a product for the store and lands on the offer's page, or saves an offer in place. */
export async function saveMyOffer(
  locale: string,
  sellerId: string,
  offerId: string | null,
  _previous: FormStatus<OfferValues>,
  formData: FormData,
): Promise<FormStatus<OfferValues>> {
  const lang = asLocale(locale);
  const values = offerValuesFrom(formData);
  let createdId: string | undefined;
  try {
    const api = await serverApi({ lang });
    if (offerId === null) {
      const offer = await unwrap(
        api.POST('/v1/sellers/{sellerId}/offers', {
          ...sellerParams(sellerId),
          body: createOfferBody(values),
        }),
      );
      createdId = offer.id;
    } else {
      await unwrap(
        api.PATCH('/v1/sellers/{sellerId}/offers/{offerId}', {
          ...offerParams(sellerId, offerId),
          body: updateOfferBody(values, versionFrom(formData.get('version'))),
        }),
      );
    }
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang);
  if (createdId !== undefined) {
    return redirect({ href: myOfferPath(sellerId, createdId), locale: lang });
  }
  return { status: 'success', values };
}

const OFFER_COMMAND_ROUTES = {
  pause: '/v1/sellers/{sellerId}/offers/{offerId}/pause',
  resume: '/v1/sellers/{sellerId}/offers/{offerId}/resume',
  withdraw: '/v1/sellers/{sellerId}/offers/{offerId}/withdraw',
} as const satisfies Record<OfferCommand, string>;

/** Pauses, resumes or withdraws one of the store's offers with the version the page read. */
export async function commandMyOffer(
  locale: string,
  sellerId: string,
  offerId: string,
  command: OfferCommand,
  version: number,
): Promise<FormStatus> {
  return step(locale, (api) =>
    unwrap(
      api.POST(OFFER_COMMAND_ROUTES[command], {
        ...offerParams(sellerId, offerId),
        body: { version },
      }),
    ),
  );
}

/** Sets the count on the shelf, only while the count the form was rendered with still holds. */
export async function setMyOfferStock(
  locale: string,
  sellerId: string,
  offerId: string,
  _previous: FormStatus<StockValues>,
  formData: FormData,
): Promise<FormStatus<StockValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, ['onHand', 'seen']);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.PUT('/v1/sellers/{sellerId}/offers/{offerId}/stock', {
        ...offerParams(sellerId, offerId),
        body: stockBody(values),
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang);
  return { status: 'success', values };
}

/** The policy for one CSV file the offers import reads back from the bucket. */
export async function requestOfferImportUpload(
  locale: string,
  contentType: string,
  sizeBytes: number,
): Promise<UploadRequest> {
  return requestUpload(
    asLocale(locale),
    'offer_import',
    CSV_TYPES,
    MAX_IMPORT_BYTES,
    contentType,
    sizeBytes,
  );
}

/**
 * Runs the import of an uploaded offers file for the store: checked only (`validate`) or saved
 * (`apply`). The API's row-and-column errors come back in the problem for the screen's table.
 */
export async function importMyOffers(
  locale: string,
  sellerId: string,
  uploadKey: string,
  mode: string,
): Promise<ImportOutcome<OfferImportResult>> {
  const lang = asLocale(locale);
  if (!isImportMode(mode)) {
    return { ok: false, problem: { status: 422, code: 'common.validation_failed' } };
  }
  try {
    const api = await serverApi({ lang });
    const result = await unwrap(
      api.POST('/v1/sellers/{sellerId}/offers/import', {
        ...sellerParams(sellerId),
        body: { uploadKey, mode },
      }),
    );
    if (mode === 'apply') refresh(lang);
    return { ok: true, result };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return { ok: false, problem: error.problem };
  }
}

// Product requests

/** Asks staff for a product the catalog lacks and lands on the request's page. */
export async function submitMyProductRequest(
  locale: string,
  sellerId: string,
  _previous: FormStatus<RequestValues>,
  formData: FormData,
): Promise<FormStatus<RequestValues>> {
  const lang = asLocale(locale);
  const values = requestValuesFrom(formData);
  let requestId: string;
  try {
    const api = await serverApi({ lang });
    const request = await unwrap(
      api.POST('/v1/sellers/{sellerId}/product-requests', {
        ...sellerParams(sellerId),
        body: requestBody(values, photoKeysFrom(formData)),
      }),
    );
    requestId = request.id;
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang);
  return redirect({ href: myRequestPath(sellerId, requestId), locale: lang });
}

/** Takes an open request back, with the version the page read. */
export async function withdrawMyProductRequest(
  locale: string,
  sellerId: string,
  requestId: string,
  version: number,
): Promise<FormStatus> {
  return step(locale, (api) =>
    unwrap(
      api.POST('/v1/sellers/{sellerId}/product-requests/{id}/withdraw', {
        params: { path: { sellerId, id: requestId } },
        body: { version },
      }),
    ),
  );
}
