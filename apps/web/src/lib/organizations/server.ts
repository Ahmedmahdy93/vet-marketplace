import 'server-only';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import type { Locale } from '@/i18n/routing';
import { orSignIn, signedInApi } from '@/lib/account/server';
import { isApiError, unwrap } from '@/lib/api/problem';
import type { components } from '@/lib/api/schema';
import { serverApi } from '@/lib/api/server';
import { organizationPath } from './forms';

export type Organization = components['schemas']['Organization'];
export type Address = components['schemas']['Address'];
export type Member = components['schemas']['Member'];
export type Invite = components['schemas']['Invite'];
export type Verification = components['schemas']['Verification'];
export type VerificationDocument = components['schemas']['VerificationDocument'];

const pathParams = (organizationId: string) => ({ params: { path: { organizationId } } });

/**
 * The organization for its layout and pages alike (React's cache makes it one request per
 * render). Non-members get the API's 404, which becomes the not-found page.
 */
export const loadOrganization = cache(
  async (locale: Locale, organizationId: string): Promise<Organization> => {
    const path = organizationPath(organizationId);
    const api = await signedInApi(locale, path);
    try {
      return await orSignIn(
        locale,
        path,
        unwrap(api.GET('/v1/organizations/{organizationId}', pathParams(organizationId))),
      );
    } catch (error) {
      if (isApiError(error) && error.problem.status === 404) notFound();
      throw error;
    }
  },
);

export async function loadAddresses(locale: Locale, organizationId: string): Promise<Address[]> {
  const path = organizationPath(organizationId, '/addresses');
  const api = await signedInApi(locale, path);
  const { addresses } = await orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/organizations/{organizationId}/addresses', pathParams(organizationId))),
  );
  return addresses;
}

export async function loadMembers(locale: Locale, organizationId: string): Promise<Member[]> {
  const path = organizationPath(organizationId, '/members');
  const api = await signedInApi(locale, path);
  const { members } = await orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/organizations/{organizationId}/members', pathParams(organizationId))),
  );
  return members;
}

/** Owners only: the API answers 403 for members, so the page asks only for owners. */
export async function loadInvites(locale: Locale, organizationId: string): Promise<Invite[]> {
  const path = organizationPath(organizationId, '/members');
  const api = await signedInApi(locale, path);
  const { invites } = await orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/organizations/{organizationId}/invites', pathParams(organizationId))),
  );
  return invites;
}

/** Where verification stands, with every step so far; any member reads it. */
export async function loadVerification(
  locale: Locale,
  organizationId: string,
): Promise<Verification> {
  const path = organizationPath(organizationId, '/verification');
  const api = await signedInApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/organizations/{organizationId}/verification', pathParams(organizationId))),
  );
}

/** The papers attached for verification; any member reads them, owners add and remove them. */
export async function loadDocuments(
  locale: Locale,
  organizationId: string,
): Promise<VerificationDocument[]> {
  const path = organizationPath(organizationId, '/verification');
  const api = await signedInApi(locale, path);
  const { documents } = await orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/organizations/{organizationId}/documents', pathParams(organizationId))),
  );
  return documents;
}

/**
 * Whether the `buyer_verification` switch is on: owners ask for verification only then, while
 * the status, the papers and the steps stay readable. An API that does not answer shows the error
 * page with its support code: read as off, the page would tell owners they can order without it.
 */
export const buyerVerificationEnabled = cache(async (locale: Locale): Promise<boolean> => {
  const api = await serverApi({ lang: locale });
  const features = await unwrap(api.GET('/v1/features'));
  return features.buyer_verification;
});

export { loadRegions, type Region } from '@/lib/region/server';
