'use server';

import { hasLocale } from 'next-intl';
import { revalidatePath } from 'next/cache';
import { redirect } from '@/i18n/navigation';
import { type Locale, routing } from '@/i18n/routing';
import { adminPath } from '@/lib/admin/forms';
import { ApiError, unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import { CSV_TYPES, type ImportOutcome, isImportMode, MAX_IMPORT_BYTES } from '@/lib/csv-import';
import { failed, type FormStatus, text, textValues } from '@/lib/forms';
import { versionFrom } from '@/lib/organizations/forms';
import type { OfferImportResult } from '@/lib/seller/forms';
import type { UploadRequest } from '@/lib/uploads/request';
import { requestUpload } from '@/lib/uploads/server';
import {
  commandBody,
  type CommandValues,
  createOfferBody,
  createSellerBody,
  isSellerCommand,
  type OfferCommand,
  offerValuesFrom,
  type OfferValues,
  scoreBody,
  type SellerCommand,
  sellerPath,
  sellerValuesFrom,
  type SellerValues,
  stockBody,
  type StockValues,
  stopWordsBody,
  synonymsBody,
  updateOfferBody,
  updateSellerBody,
  zonesBody,
  zonesFrom,
  type ZoneValues,
} from './forms';

const asLocale = (locale: string): Locale =>
  hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;

/** Every staff page shows fresh data after a change; the storefront reads offers per request. */
const refresh = (lang: Locale) => {
  revalidatePath(`/${lang}${adminPath()}`, 'layout');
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

// Sellers

/** Creates a seller and lands on its page, or saves its profile in place. */
export async function saveSeller(
  locale: string,
  sellerId: string | null,
  _previous: FormStatus<SellerValues>,
  formData: FormData,
): Promise<FormStatus<SellerValues>> {
  const lang = asLocale(locale);
  const values = sellerValuesFrom(formData);
  let createdId: string | undefined;
  try {
    const api = await serverApi({ lang });
    if (sellerId === null) {
      const seller = await unwrap(
        api.POST('/v1/admin/sellers', {
          body: createSellerBody(values, formData.get('isPlatform') === 'on'),
        }),
      );
      createdId = seller.id;
    } else {
      await unwrap(
        api.PATCH('/v1/admin/sellers/{sellerId}', {
          ...sellerParams(sellerId),
          body: updateSellerBody(values, versionFrom(formData.get('version'))),
        }),
      );
    }
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang);
  if (createdId !== undefined) return redirect({ href: sellerPath(createdId), locale: lang });
  return { status: 'success', values };
}

const COMMAND_ROUTES = {
  approve: '/v1/admin/sellers/{sellerId}/approve',
  suspend: '/v1/admin/sellers/{sellerId}/suspend',
  reinstate: '/v1/admin/sellers/{sellerId}/reinstate',
  close: '/v1/admin/sellers/{sellerId}/close',
} as const satisfies Record<SellerCommand, string>;

/**
 * Approves, suspends, reinstates or closes a seller with the version the page read. The form's
 * radio decides which; a submit without one (only possible by hand) is refused here, since no
 * command is a safe default.
 */
export async function commandSeller(
  locale: string,
  sellerId: string,
  _previous: FormStatus<CommandValues>,
  formData: FormData,
): Promise<FormStatus<CommandValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, ['command', 'reason']);
  const command = values.command;
  if (!isSellerCommand(command)) {
    return {
      status: 'error',
      problem: { status: 422, code: 'web.command_missing' },
      fields: {},
      values,
      messageKey: 'missing',
    };
  }
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST(COMMAND_ROUTES[command], {
        ...sellerParams(sellerId),
        body: commandBody(values, versionFrom(formData.get('version'))),
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang);
  return { status: 'success', values: { command } };
}

export type ScoreValues = Record<'score', string>;

export async function setSellerScore(
  locale: string,
  sellerId: string,
  _previous: FormStatus<ScoreValues>,
  formData: FormData,
): Promise<FormStatus<ScoreValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, ['score']);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.PUT('/v1/admin/sellers/{sellerId}/score', {
        ...sellerParams(sellerId),
        body: scoreBody(values.score, versionFrom(formData.get('version'))),
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang);
  return { status: 'success', values };
}

export interface ZonesValues {
  zones: ZoneValues[];
}

/** Replaces the whole list of governorates a seller delivers to. */
export async function replaceDeliveryZones(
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
      api.PUT('/v1/admin/sellers/{sellerId}/delivery-zones', {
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

export interface SellerInviteValues {
  role: string;
  /** Shown once, in the success state only. */
  code: string;
  expiresAt: string;
}

/** An invite code for a seller's team, usually the owner of a seller staff created. */
export async function inviteSellerMember(
  locale: string,
  sellerId: string,
  _previous: FormStatus<SellerInviteValues>,
  formData: FormData,
): Promise<FormStatus<SellerInviteValues>> {
  const lang = asLocale(locale);
  const role = text(formData, 'role') === 'member' ? 'member' : 'owner';
  let created: { code: string; expiresAt: string };
  try {
    const api = await serverApi({ lang });
    created = await unwrap(
      api.POST('/v1/admin/sellers/{sellerId}/invites', {
        ...sellerParams(sellerId),
        body: { role },
      }),
    );
  } catch (error) {
    return failed(error, { role });
  }
  refresh(lang);
  return { status: 'success', values: { role, code: created.code, expiresAt: created.expiresAt } };
}

export interface SellerJoinValues {
  code: string;
  /** In the success state only. */
  sellerId: string;
  sellerName: string;
  role: string;
}

/** Joins a seller's team with the code staff or an owner passed on. */
export async function acceptSellerInvite(
  locale: string,
  _previous: FormStatus<SellerJoinValues>,
  formData: FormData,
): Promise<FormStatus<SellerJoinValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, ['code']);
  let joined: { id: string; name: string; role: 'owner' | 'member' | null };
  try {
    const api = await serverApi({ lang });
    joined = await unwrap(
      api.POST('/v1/seller-invites/accept', { body: { code: values.code ?? '' } }),
    );
  } catch (error) {
    return failed(error, values);
  }
  revalidatePath(`/${lang}/seller`, 'layout');
  return {
    status: 'success',
    values: { sellerId: joined.id, sellerName: joined.name, role: joined.role ?? 'member' },
  };
}

// Offers

/** Lists a product for a seller and lands on the offer's page, or saves an offer in place. */
export async function saveOffer(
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
        api.POST('/v1/admin/sellers/{sellerId}/offers', {
          ...sellerParams(sellerId),
          body: createOfferBody(values),
        }),
      );
      createdId = offer.id;
    } else {
      await unwrap(
        api.PATCH('/v1/admin/sellers/{sellerId}/offers/{offerId}', {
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
    return redirect({ href: sellerPath(sellerId, `/offers/${createdId}`), locale: lang });
  }
  return { status: 'success', values };
}

const OFFER_COMMAND_ROUTES = {
  pause: '/v1/admin/sellers/{sellerId}/offers/{offerId}/pause',
  resume: '/v1/admin/sellers/{sellerId}/offers/{offerId}/resume',
  withdraw: '/v1/admin/sellers/{sellerId}/offers/{offerId}/withdraw',
} as const satisfies Record<OfferCommand, string>;

/** Pauses, resumes or withdraws an offer with the version the page read. */
export async function commandOffer(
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
export async function setOfferStock(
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
      api.PUT('/v1/admin/sellers/{sellerId}/offers/{offerId}/stock', {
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

// Offers file

/** Asks the API for a signed policy to put a seller's offers file in the bucket. */
export async function requestSellerOfferImportUpload(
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
 * Runs the import of an uploaded offers file for a seller, the platform's own store included:
 * checked only (`validate`) or saved (`apply`). Administrators only; the API's row-and-column
 * errors come back in the problem for the screen's table.
 */
export async function importSellerOffers(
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
      api.POST('/v1/admin/sellers/{sellerId}/offers/import', {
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

// Search lexicon

export type StopWordsValues = Record<'words', string>;

/** Replaces a language's stop words with the box's contents. */
export async function saveStopWords(
  locale: string,
  language: string,
  _previous: FormStatus<StopWordsValues>,
  formData: FormData,
): Promise<FormStatus<StopWordsValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, ['words']);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.PUT('/v1/admin/search/stop-words/{language}', {
        params: { path: { language } },
        body: stopWordsBody(values.words),
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang);
  return { status: 'success', values };
}

export type SynonymValues = Record<'language' | 'words', string>;

/** Adds a group of words buyers use for one another; the box is cleared on success. */
export async function addSynonyms(
  locale: string,
  _previous: FormStatus<SynonymValues>,
  formData: FormData,
): Promise<FormStatus<SynonymValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, ['language', 'words']);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/admin/search/synonyms', { body: synonymsBody(values.language, values.words) }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang);
  return { status: 'success', values: { language: values.language ?? '' } };
}

export async function deleteSynonyms(locale: string, groupId: string): Promise<FormStatus> {
  return step(locale, (api) =>
    unwrap(api.DELETE('/v1/admin/search/synonyms/{groupId}', { params: { path: { groupId } } })),
  );
}

/** Queues a rebuild of every search document from the catalog and the offers. */
export async function rebuildSearch(locale: string): Promise<FormStatus> {
  return step(locale, (api) => unwrap(api.POST('/v1/admin/search/rebuild')));
}
