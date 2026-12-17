/**
 * Pure helpers for the staff seller screens: their paths, the statuses and the commands each one
 * allows, how the forms turn into API bodies, the list filters and the search lexicon's words.
 * Nothing here touches Next.js, so the unit tests cover it.
 */
import { adminPath } from '@/lib/admin/forms';
import type { components } from '@/lib/api/schema';
import { textValues } from '@/lib/forms';

export type Seller = components['schemas']['Seller'];
export type SellerStatus = Seller['status'];
export type SellerStatusChange = components['schemas']['SellerStatusChange'];
export type SellerMember = components['schemas']['SellerMember'];
export type DeliveryZone = components['schemas']['DeliveryZone'];
export type SellerOffer = components['schemas']['SellerOffer'];
export type OfferStatus = SellerOffer['status'];
export type StopWords = components['schemas']['StopWords'];
export type SynonymGroup = components['schemas']['SynonymGroup'];

export const sellersPath = (sub = ''): string => adminPath(`/sellers${sub}`);
export const sellerPath = (sellerId: string, sub = ''): string => sellersPath(`/${sellerId}${sub}`);
export const offersPath = (sub = ''): string => adminPath(`/offers${sub}`);
export const searchAdminPath = (sub = ''): string => adminPath(`/search${sub}`);
/** Where a person enters the invite code staff gave them for a seller's team. */
export const SELLER_JOIN_PATH = '/sellers/join';

const trimmed = (value: string | undefined): string => value?.trim() ?? '';

/** A whole number; anything else is NaN, which reaches the API as JSON null and comes back as 422. */
function wholeNumber(value: string): number {
  return /^\d{1,9}$/.test(value) ? Number(value) : Number.NaN;
}

// Statuses and commands

export const SELLER_STATUSES = [
  'pending',
  'active',
  'suspended',
  'closed',
] as const satisfies readonly SellerStatus[];

export const isSellerStatus = (value: unknown): value is SellerStatus =>
  typeof value === 'string' && (SELLER_STATUSES as readonly string[]).includes(value);

export const SELLER_COMMANDS = ['approve', 'suspend', 'reinstate', 'close'] as const;
export type SellerCommand = (typeof SELLER_COMMANDS)[number];

export const isSellerCommand = (value: unknown): value is SellerCommand =>
  typeof value === 'string' && (SELLER_COMMANDS as readonly string[]).includes(value);

/** Mirrors the API's transitions (`modules/sellers/domain/seller.ts`); the API is the judge. */
const SELLER_COMMAND_FROM: Record<SellerCommand, readonly SellerStatus[]> = {
  approve: ['pending'],
  suspend: ['active'],
  reinstate: ['suspended'],
  close: ['pending', 'active', 'suspended'],
};

/** The commands a seller in `status` can take, in the order the form offers them. */
export const sellerCommandsFor = (status: SellerStatus): SellerCommand[] =>
  SELLER_COMMANDS.filter((command) => SELLER_COMMAND_FROM[command].includes(status));

/** A suspension needs the reason the seller reads; the other commands may carry one. */
export const needsReason = (command: SellerCommand): boolean => command === 'suspend';

export interface CommandValues {
  command: string;
  reason: string;
}

/** The body of a status command: the version the page read and the reason when one was given. */
export function commandBody(values: Partial<CommandValues>, version: number) {
  const reason = trimmed(values.reason);
  return { version, ...(reason !== '' && { reason }) };
}

export const BADGE_OF_SELLER_STATUS = {
  pending: 'warning',
  active: 'success',
  suspended: 'destructive',
  closed: 'neutral',
} as const satisfies Record<SellerStatus, string>;

// Profile

export const SELLER_FIELDS = [
  'name',
  'legalName',
  'commercialRegisterNumber',
  'taxNumber',
  'vatRegisteredFrom',
  'regionCode',
  'city',
  'addressLine',
  'about',
  'minOrderValue',
] as const;
export type SellerField = (typeof SELLER_FIELDS)[number];
export type SellerValues = Record<SellerField, string>;

export const MAX_SELLER_NAME_LENGTH = 120;
export const MAX_LEGAL_NAME_LENGTH = 160;
export const MAX_REGISTER_NUMBER_LENGTH = 60;
export const MAX_CITY_LENGTH = 80;
export const MAX_ADDRESS_LENGTH = 240;
export const MAX_ABOUT_LENGTH = 2000;
export const MAX_REASON_LENGTH = 500;

export const sellerValuesFrom = (formData: FormData): Partial<SellerValues> =>
  textValues(formData, SELLER_FIELDS);

/** The form values for a seller the API returned. */
export function sellerValuesOf(seller: Seller): SellerValues {
  return {
    name: seller.name,
    legalName: seller.legalName,
    commercialRegisterNumber: seller.commercialRegisterNumber,
    taxNumber: seller.taxNumber,
    vatRegisteredFrom: seller.vatRegisteredFrom ?? '',
    regionCode: seller.regionCode,
    city: seller.city,
    addressLine: seller.addressLine,
    about: seller.about ?? '',
    minOrderValue: seller.minOrderValue,
  };
}

/**
 * Everything the profile form shows, every time; an empty optional field clears the value and an
 * empty minimum order means none. The API validates the rest (the tax number, the governorate,
 * the amount) and answers 422 under the field. On its own it is the body of a seller's
 * application (`POST /v1/sellers`), which has no platform flag.
 */
export function sellerProfileBody(values: Partial<SellerValues>) {
  const field = (name: SellerField): string => trimmed(values[name]);
  const nullable = (name: SellerField): string | null => (field(name) === '' ? null : field(name));
  return {
    name: field('name'),
    legalName: field('legalName'),
    commercialRegisterNumber: field('commercialRegisterNumber'),
    taxNumber: field('taxNumber'),
    vatRegisteredFrom: nullable('vatRegisteredFrom'),
    regionCode: field('regionCode'),
    city: field('city'),
    addressLine: field('addressLine'),
    about: nullable('about'),
    minOrderValue: field('minOrderValue') === '' ? '0' : field('minOrderValue'),
  };
}

export function createSellerBody(values: Partial<SellerValues>, isPlatform: boolean) {
  return { ...sellerProfileBody(values), isPlatform };
}

/** `version` is the one the form was rendered with: the API answers 409 when it moved on. */
export function updateSellerBody(values: Partial<SellerValues>, version: number) {
  return { version, ...sellerProfileBody(values) };
}

/** The score form's body; a value that is not a whole number reaches the API as null (422). */
export function scoreBody(value: string | undefined, version: number) {
  return { version, score: wholeNumber(trimmed(value)) };
}

// Delivery zones

export const DELIVERY_MODES = ['courier', 'self'] as const;
export type DeliveryMode = (typeof DELIVERY_MODES)[number];
export const MAX_DELIVERY_ZONES = 50;

const isDeliveryMode = (value: string): value is DeliveryMode =>
  (DELIVERY_MODES as readonly string[]).includes(value);

export interface ZoneValues {
  regionCode: string;
  mode: string;
  fee: string;
}

/**
 * The zone rows by position: `zones.<n>.regionCode`, `.mode` and `.fee`. A row with no governorate
 * chosen still goes, so the API's 422 lands under that row rather than the row vanishing.
 */
export function zonesFrom(formData: FormData): ZoneValues[] {
  const rows: ZoneValues[] = [];
  for (let at = 0; at < MAX_DELIVERY_ZONES; at += 1) {
    const regionCode = formData.get(`zones.${String(at)}.regionCode`);
    if (typeof regionCode !== 'string') break;
    const mode = formData.get(`zones.${String(at)}.mode`);
    const fee = formData.get(`zones.${String(at)}.fee`);
    rows.push({
      regionCode: regionCode.trim(),
      mode: typeof mode === 'string' ? mode.trim() : '',
      fee: typeof fee === 'string' ? fee.trim() : '',
    });
  }
  return rows;
}

export const zonesOf = (zones: readonly DeliveryZone[]): ZoneValues[] =>
  zones.map((zone) => ({ regionCode: zone.regionCode, mode: zone.mode, fee: zone.fee }));

/** The whole list, as the API wants it; an empty fee means free, a tampered mode means courier. */
export function zonesBody(zones: readonly ZoneValues[], version: number) {
  return {
    version,
    zones: zones.map((zone) => ({
      regionCode: zone.regionCode.trim(),
      mode: isDeliveryMode(zone.mode) ? zone.mode : 'courier',
      fee: zone.fee.trim() === '' ? '0' : zone.fee.trim(),
    })),
  };
}

// Lists

type Query = Record<string, string | string[] | undefined>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const first = (query: Query, key: string): string => {
  const value = query[key];
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
};

const uuidOf = (query: Query, key: string): string | undefined => {
  const value = first(query, key);
  return UUID.test(value) ? value.toLowerCase() : undefined;
};

const href = (path: string, entries: Record<string, string | undefined>): string => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(entries)) {
    if (value !== undefined && value !== '') params.set(key, value);
  }
  const query = params.toString();
  return query === '' ? path : `${path}?${query}`;
};

export interface SellerFilter {
  readonly status?: SellerStatus;
  /** Part of the store name or the legal name. */
  readonly q?: string;
  /** The previous page's `nextCursor`. */
  readonly cursor?: string;
}

/**
 * The seller list's filters from the page's query string. A value the API would refuse is left
 * out, so the page always renders; the form shows what applied.
 */
export function sellerFilterFrom(query: Query): SellerFilter {
  const status = first(query, 'status');
  const q = first(query, 'q').slice(0, 80);
  const cursor = uuidOf(query, 'cursor');
  return {
    ...(isSellerStatus(status) && { status }),
    ...(q !== '' && { q }),
    ...(cursor !== undefined && { cursor }),
  };
}

/** The seller list with `filter` applied; `cursor` asks for the page after it. */
export const sellersHref = (filter: SellerFilter, cursor?: string): string =>
  href(sellersPath(), { ...filter, cursor });

// Offers

export const OFFER_STATUSES = [
  'active',
  'paused',
  'withdrawn',
] as const satisfies readonly OfferStatus[];

export const isOfferStatus = (value: unknown): value is OfferStatus =>
  typeof value === 'string' && (OFFER_STATUSES as readonly string[]).includes(value);

export const OFFER_COMMANDS = ['pause', 'resume', 'withdraw'] as const;
export type OfferCommand = (typeof OFFER_COMMANDS)[number];

/** Mirrors the API's transitions (`modules/offers/domain/offer.ts`). */
const OFFER_COMMAND_FROM: Record<OfferCommand, readonly OfferStatus[]> = {
  pause: ['active'],
  resume: ['paused'],
  withdraw: ['active', 'paused'],
};

export const offerCommandsFor = (status: OfferStatus): OfferCommand[] =>
  OFFER_COMMANDS.filter((command) => OFFER_COMMAND_FROM[command].includes(status));

export const BADGE_OF_OFFER_STATUS = {
  active: 'success',
  paused: 'warning',
  withdrawn: 'neutral',
} as const satisfies Record<OfferStatus, string>;

export const MAX_PRICE_TIERS = 10;
export const MAX_NOTE_LENGTH = 500;
export const MAX_QUANTITY = 1_000_000;
export const MAX_LEAD_TIME_DAYS = 365;

export const OFFER_FIELDS = [
  'productId',
  'unitPrice',
  'minOrderQuantity',
  'leadTimeDays',
  'expiryFrom',
  'expiryTo',
  'note',
  'lowStockThreshold',
  'onHand',
] as const;
export type OfferField = (typeof OFFER_FIELDS)[number];

export interface TierValues {
  minQuantity: string;
  unitPrice: string;
}

export interface OfferValues extends Record<OfferField, string> {
  priceTiers: TierValues[];
}

/** The tier rows by position: `priceTiers.<n>.minQuantity` and `.unitPrice`. */
export function tiersFrom(formData: FormData): TierValues[] {
  const rows: TierValues[] = [];
  for (let at = 0; at < MAX_PRICE_TIERS; at += 1) {
    const minQuantity = formData.get(`priceTiers.${String(at)}.minQuantity`);
    if (typeof minQuantity !== 'string') break;
    const unitPrice = formData.get(`priceTiers.${String(at)}.unitPrice`);
    rows.push({
      minQuantity: minQuantity.trim(),
      unitPrice: typeof unitPrice === 'string' ? unitPrice.trim() : '',
    });
  }
  return rows;
}

export function offerValuesFrom(formData: FormData): Partial<OfferValues> {
  return { ...textValues(formData, OFFER_FIELDS), priceTiers: tiersFrom(formData) };
}

/** The form values for an offer the API returned. */
export function offerValuesOf(offer: SellerOffer): OfferValues {
  return {
    productId: offer.productId,
    unitPrice: offer.unitPrice,
    minOrderQuantity: String(offer.minOrderQuantity),
    leadTimeDays: String(offer.leadTimeDays),
    expiryFrom: offer.expiryFrom ?? '',
    expiryTo: offer.expiryTo ?? '',
    note: offer.note ?? '',
    lowStockThreshold: String(offer.stock.lowStockThreshold),
    onHand: String(offer.stock.onHand),
    priceTiers: offer.priceTiers.map((tier) => ({
      minQuantity: String(tier.minQuantity),
      unitPrice: tier.unitPrice,
    })),
  };
}

/**
 * Everything the offer form shows, every time: the API replaces the tier list with what it gets
 * and an empty optional field clears the value. Prices travel as the decimal strings typed; the
 * API checks them (422 under the field) so no number is ever made of them here.
 */
function offerFields(values: Partial<OfferValues>) {
  const field = (name: OfferField): string => trimmed(values[name]);
  const nullable = (name: OfferField): string | null => (field(name) === '' ? null : field(name));
  const count = (name: OfferField, fallback: number): number =>
    field(name) === '' ? fallback : wholeNumber(field(name));
  return {
    unitPrice: field('unitPrice'),
    priceTiers: (values.priceTiers ?? []).map((tier) => ({
      minQuantity: wholeNumber(tier.minQuantity.trim()),
      unitPrice: tier.unitPrice.trim(),
    })),
    minOrderQuantity: count('minOrderQuantity', 1),
    leadTimeDays: count('leadTimeDays', 0),
    expiryFrom: nullable('expiryFrom'),
    expiryTo: nullable('expiryTo'),
    note: nullable('note'),
    lowStockThreshold: count('lowStockThreshold', 0),
  };
}

export function createOfferBody(values: Partial<OfferValues>) {
  const onHand = trimmed(values.onHand);
  return {
    productId: trimmed(values.productId),
    ...offerFields(values),
    onHand: onHand === '' ? 0 : wholeNumber(onHand),
  };
}

export function updateOfferBody(values: Partial<OfferValues>, version: number) {
  return { version, ...offerFields(values) };
}

export interface StockValues {
  onHand: string;
  /** The count the form was rendered with: the API writes only while it still holds. */
  seen: string;
}

export function stockBody(values: Partial<StockValues>) {
  return { onHand: wholeNumber(trimmed(values.onHand)), seen: wholeNumber(trimmed(values.seen)) };
}

export interface OfferFilter {
  readonly status?: OfferStatus;
  readonly productId?: string;
  readonly sellerId?: string;
  /** The previous page's `nextCursor`. */
  readonly cursor?: string;
}

export function offerFilterFrom(query: Query): OfferFilter {
  const status = first(query, 'status');
  const productId = uuidOf(query, 'productId');
  const sellerId = uuidOf(query, 'sellerId');
  const cursor = uuidOf(query, 'cursor');
  return {
    ...(isOfferStatus(status) && { status }),
    ...(productId !== undefined && { productId }),
    ...(sellerId !== undefined && { sellerId }),
    ...(cursor !== undefined && { cursor }),
  };
}

/** A seller's offers with `filter` applied (its seller is the page, not a parameter). */
export const sellerOffersHref = (sellerId: string, filter: OfferFilter, cursor?: string): string =>
  href(sellerPath(sellerId, '/offers'), { ...filter, sellerId: undefined, cursor });

/** Every seller's offers with `filter` applied. */
export const offersHref = (filter: OfferFilter, cursor?: string): string =>
  href(offersPath(), { ...filter, cursor });

/**
 * The web route that streams a seller's offers file for administrators: `status` keeps one status,
 * `template` gives the header alone.
 */
export const sellerOffersExportHref = (
  sellerId: string,
  query: { readonly status?: string | undefined; readonly template?: boolean | undefined } = {},
): string =>
  href(sellerPath(sellerId, '/offers/export'), {
    status: query.status,
    template: query.template === true ? 'true' : undefined,
  });

// Search lexicon

export const MAX_LEXICON_WORDS = 500;
export const MAX_WORD_LENGTH = 60;

/**
 * One word per line or comma (the Arabic comma too), blanks dropped, repeats kept once and in
 * the order typed. The API normalises and judges the words; a phrase is refused there.
 */
export function wordsFrom(text: string): string[] {
  const words: string[] = [];
  for (const piece of text.split(/[\n\r,،;]+/)) {
    const word = piece.trim();
    if (word !== '' && !words.includes(word)) words.push(word);
  }
  return words.slice(0, MAX_LEXICON_WORDS);
}

/** What the stop-word box shows: one word per line. */
export const wordsText = (words: readonly { readonly word: string }[]): string =>
  words.map((entry) => entry.word).join('\n');

export const stopWordsBody = (text: string | undefined) => ({ words: wordsFrom(text ?? '') });

export const synonymsBody = (language: string | undefined, text: string | undefined) => ({
  language: trimmed(language),
  words: wordsFrom(text ?? ''),
});
