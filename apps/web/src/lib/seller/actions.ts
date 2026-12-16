'use server';

import { hasLocale } from 'next-intl';
import { revalidatePath } from 'next/cache';
import { redirect } from '@/i18n/navigation';
import { type Locale, routing } from '@/i18n/routing';
import { unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import { failed, type FormStatus, text } from '@/lib/forms';
import { versionFrom } from '@/lib/organizations/forms';
import type { SellerInviteValues, ZonesValues } from '@/lib/sellers/actions';
import {
  sellerValuesFrom,
  type SellerValues,
  updateSellerBody,
  zonesBody,
  zonesFrom,
} from '@/lib/sellers/forms';
import { applySellerBody, SELLER_AREA_PATH, sellerAreaPath } from './forms';

const asLocale = (locale: string): Locale =>
  hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;

/** Every page of the dashboard shows fresh data after a change. */
const refresh = (lang: Locale) => {
  revalidatePath(`/${lang}${SELLER_AREA_PATH}`, 'layout');
};

const sellerParams = (sellerId: string) => ({ params: { path: { sellerId } } });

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
