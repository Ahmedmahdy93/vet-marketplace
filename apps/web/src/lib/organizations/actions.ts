'use server';

import { hasLocale } from 'next-intl';
import { revalidatePath } from 'next/cache';
import { redirect } from '@/i18n/navigation';
import { type Locale, routing } from '@/i18n/routing';
import { unwrap } from '@/lib/api/problem';
import { serverApi } from '@/lib/api/server';
import { failed, type FormStatus, text, textValues } from '@/lib/forms';
import type { UploadRequest } from '@/lib/uploads/request';
import { requestUpload } from '@/lib/uploads/server';
import {
  addressBody,
  type AddressValues,
  createOrganizationBody,
  DOCUMENT_TYPES,
  documentBody,
  type DocumentValues,
  MAX_DOCUMENT_BYTES,
  organizationPath,
  type OrganizationValues,
  updateOrganizationBody,
  versionFrom,
} from './forms';

const asLocale = (locale: string): Locale =>
  hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;

const pathParams = (organizationId: string) => ({ params: { path: { organizationId } } });

/** Pages under the organization show fresh data after a change. */
const refresh = (lang: Locale, organizationId: string) => {
  revalidatePath(`/${lang}${organizationPath(organizationId)}`, 'layout');
};

export async function createOrganization(
  locale: string,
  _previous: FormStatus<OrganizationValues>,
  formData: FormData,
): Promise<FormStatus<OrganizationValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, ['name', 'buyerType', 'taxNumber']);
  let organizationId: string;
  try {
    const api = await serverApi({ lang });
    const organization = await unwrap(
      api.POST('/v1/organizations', { body: createOrganizationBody(values) }),
    );
    organizationId = organization.id;
  } catch (error) {
    return failed(error, values);
  }
  revalidatePath(`/${lang}/organizations`, 'layout');
  return redirect({ href: organizationPath(organizationId), locale: lang });
}

export async function updateOrganization(
  locale: string,
  organizationId: string,
  _previous: FormStatus<OrganizationValues>,
  formData: FormData,
): Promise<FormStatus<OrganizationValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, ['name', 'taxNumber']);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.PATCH('/v1/organizations/{organizationId}', {
        ...pathParams(organizationId),
        body: updateOrganizationBody(values, versionFrom(formData.get('version'))),
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang, organizationId);
  return { status: 'success', values };
}

export async function createAddress(
  locale: string,
  organizationId: string,
  _previous: FormStatus<AddressValues>,
  formData: FormData,
): Promise<FormStatus<AddressValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, [
    'label',
    'contactName',
    'phone',
    'regionCode',
    'city',
    'addressLine',
  ]);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/organizations/{organizationId}/addresses', {
        ...pathParams(organizationId),
        body: addressBody(values, formData.get('isDefault') === 'on'),
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang, organizationId);
  return redirect({ href: organizationPath(organizationId, '/addresses'), locale: lang });
}

export async function updateAddress(
  locale: string,
  organizationId: string,
  addressId: string,
  _previous: FormStatus<AddressValues>,
  formData: FormData,
): Promise<FormStatus<AddressValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, [
    'label',
    'contactName',
    'phone',
    'regionCode',
    'city',
    'addressLine',
  ]);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.PATCH('/v1/organizations/{organizationId}/addresses/{addressId}', {
        params: { path: { organizationId, addressId } },
        body: addressBody(values, formData.get('isDefault') === 'on'),
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang, organizationId);
  return redirect({ href: organizationPath(organizationId, '/addresses'), locale: lang });
}

export async function setDefaultAddress(
  locale: string,
  organizationId: string,
  addressId: string,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.PATCH('/v1/organizations/{organizationId}/addresses/{addressId}', {
        params: { path: { organizationId, addressId } },
        body: { isDefault: true },
      }),
    );
  } catch (error) {
    return failed(error, {});
  }
  refresh(lang, organizationId);
  return { status: 'success' };
}

export async function deleteAddress(
  locale: string,
  organizationId: string,
  addressId: string,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.DELETE('/v1/organizations/{organizationId}/addresses/{addressId}', {
        params: { path: { organizationId, addressId } },
      }),
    );
  } catch (error) {
    return failed(error, {});
  }
  refresh(lang, organizationId);
  return redirect({ href: organizationPath(organizationId, '/addresses'), locale: lang });
}

export async function changeMemberRole(
  locale: string,
  organizationId: string,
  userId: string,
  role: 'owner' | 'member',
): Promise<FormStatus> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.PATCH('/v1/organizations/{organizationId}/members/{userId}', {
        params: { path: { organizationId, userId } },
        body: { role },
      }),
    );
  } catch (error) {
    return failed(error, {});
  }
  refresh(lang, organizationId);
  return { status: 'success' };
}

/** Removing yourself is leaving: the organization's pages are gone for you afterwards. */
export async function removeMember(
  locale: string,
  organizationId: string,
  userId: string,
  isYou: boolean,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.DELETE('/v1/organizations/{organizationId}/members/{userId}', {
        params: { path: { organizationId, userId } },
      }),
    );
  } catch (error) {
    return failed(error, {});
  }
  if (isYou) {
    revalidatePath(`/${lang}/organizations`, 'layout');
    return redirect({ href: '/organizations', locale: lang });
  }
  refresh(lang, organizationId);
  return { status: 'success' };
}

export interface InviteValues {
  role: string;
  /** Shown once, in the success state only. */
  code: string;
  expiresAt: string;
}

export async function createInvite(
  locale: string,
  organizationId: string,
  _previous: FormStatus<InviteValues>,
  formData: FormData,
): Promise<FormStatus<InviteValues>> {
  const lang = asLocale(locale);
  const role = text(formData, 'role') === 'owner' ? 'owner' : 'member';
  let created: { code: string; expiresAt: string };
  try {
    const api = await serverApi({ lang });
    created = await unwrap(
      api.POST('/v1/organizations/{organizationId}/invites', {
        ...pathParams(organizationId),
        body: { role },
      }),
    );
  } catch (error) {
    return failed(error, { role });
  }
  refresh(lang, organizationId);
  return { status: 'success', values: { role, code: created.code, expiresAt: created.expiresAt } };
}

export async function revokeInvite(
  locale: string,
  organizationId: string,
  inviteId: string,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.DELETE('/v1/organizations/{organizationId}/invites/{inviteId}', {
        params: { path: { organizationId, inviteId } },
      }),
    );
  } catch (error) {
    return failed(error, {});
  }
  refresh(lang, organizationId);
  return { status: 'success' };
}

export interface JoinValues {
  code: string;
}

export async function acceptInvite(
  locale: string,
  _previous: FormStatus<JoinValues>,
  formData: FormData,
): Promise<FormStatus<JoinValues>> {
  const lang = asLocale(locale);
  const values = textValues(formData, ['code']);
  let organizationId: string;
  try {
    const api = await serverApi({ lang });
    const organization = await unwrap(
      api.POST('/v1/invites/accept', { body: { code: values.code ?? '' } }),
    );
    organizationId = organization.id;
  } catch (error) {
    return failed(error, values);
  }
  revalidatePath(`/${lang}/organizations`, 'layout');
  return redirect({ href: organizationPath(organizationId), locale: lang });
}

/** A signed policy for one verification paper, which the browser sends straight to the bucket. */
export async function requestDocumentUpload(
  locale: string,
  contentType: string,
  sizeBytes: number,
): Promise<UploadRequest> {
  return requestUpload(
    asLocale(locale),
    'verification_document',
    DOCUMENT_TYPES,
    MAX_DOCUMENT_BYTES,
    contentType,
    sizeBytes,
  );
}

/** Attaches a paper already in the bucket; the page lists it once the action is done. */
export async function attachDocument(
  locale: string,
  organizationId: string,
  _previous: FormStatus<DocumentValues>,
  formData: FormData,
): Promise<FormStatus<DocumentValues>> {
  const lang = asLocale(locale);
  const values: DocumentValues = {
    kind: text(formData, 'kind'),
    uploadKey: text(formData, 'uploadKey'),
  };
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/organizations/{organizationId}/documents', {
        ...pathParams(organizationId),
        body: documentBody(values),
      }),
    );
  } catch (error) {
    return failed(error, values);
  }
  refresh(lang, organizationId);
  return { status: 'success' };
}

export async function removeDocument(
  locale: string,
  organizationId: string,
  documentId: string,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.DELETE('/v1/organizations/{organizationId}/documents/{documentId}', {
        params: { path: { organizationId, documentId } },
      }),
    );
  } catch (error) {
    return failed(error, {});
  }
  refresh(lang, organizationId);
  return { status: 'success' };
}

/** Sends the attached papers to staff; the page then reads the request as pending. */
export async function askForVerification(
  locale: string,
  organizationId: string,
): Promise<FormStatus> {
  const lang = asLocale(locale);
  try {
    const api = await serverApi({ lang });
    await unwrap(
      api.POST('/v1/organizations/{organizationId}/verification', pathParams(organizationId)),
    );
  } catch (error) {
    return failed(error, {});
  }
  refresh(lang, organizationId);
  return { status: 'success' };
}
