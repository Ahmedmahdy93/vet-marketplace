import 'server-only';
import { notFound } from 'next/navigation';
import type { Locale } from '@/i18n/routing';
import { orSignIn } from '@/lib/account/server';
import type { ApiClient } from '@/lib/api/client';
import { unwrap } from '@/lib/api/problem';
import type { components } from '@/lib/api/schema';
import { serverApi } from '@/lib/api/server';
import { requireClaims } from '@/lib/auth/server';
import type { Claims } from '@/lib/auth/session';
import { adminPath, type AuditFilter, isStaff } from './forms';

export type Settings = components['schemas']['Settings'];
export type FeatureSwitch = components['schemas']['FeatureSwitch'];
export type PendingVerification = components['schemas']['PendingVerification'];
export type VerificationDocument = components['schemas']['VerificationDocument'];
export type AuditEntry = components['schemas']['AuditEntry'];
export type AnalyticsStatus = components['schemas']['AnalyticsStatus'];

/**
 * Staff only. A visitor signs in first and comes back; a signed-in buyer gets the not-found page,
 * so the area is never announced to people who have no business there.
 */
export async function requireStaff(locale: Locale, path: string): Promise<Claims> {
  const claims = await requireClaims(locale, path);
  if (!isStaff(claims.roles)) notFound();
  return claims;
}

async function staffApi(locale: Locale, path: string): Promise<ApiClient> {
  await requireStaff(locale, path);
  return serverApi({ lang: locale });
}

export async function loadSettings(locale: Locale): Promise<Settings> {
  const path = adminPath('/settings');
  const api = await staffApi(locale, path);
  return orSignIn(locale, path, unwrap(api.GET('/v1/admin/settings')));
}

export async function loadFeatures(locale: Locale): Promise<FeatureSwitch[]> {
  const path = adminPath('/features');
  const api = await staffApi(locale, path);
  const { switches } = await orSignIn(locale, path, unwrap(api.GET('/v1/admin/features')));
  return switches;
}

/** The organizations waiting for a decision, oldest first. */
export async function loadPendingVerifications(locale: Locale): Promise<PendingVerification[]> {
  const path = adminPath('/verifications');
  const api = await staffApi(locale, path);
  const { organizations } = await orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/admin/verifications')),
  );
  return organizations;
}

export interface VerificationReview {
  readonly organization: PendingVerification;
  readonly documents: VerificationDocument[];
}

/**
 * One organization of the queue with its documents. One that is not waiting (decided meanwhile,
 * or never asked) is not found: the queue is the only way in.
 */
export async function loadVerificationReview(
  locale: Locale,
  organizationId: string,
): Promise<VerificationReview> {
  const path = adminPath(`/verifications/${organizationId}`);
  const api = await staffApi(locale, path);
  const { organizations } = await orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/admin/verifications')),
  );
  const organization = organizations.find((candidate) => candidate.id === organizationId);
  if (organization === undefined) notFound();
  const { documents } = await orSignIn(
    locale,
    path,
    unwrap(
      api.GET('/v1/admin/organizations/{organizationId}/documents', {
        params: { path: { organizationId } },
      }),
    ),
  );
  return { organization, documents };
}

/**
 * Where the analytics stand: events waiting to be projected and those that keep failing, the
 * latest nightly checks against Orders and Commission, and the server events for PostHog.
 */
export async function loadAnalyticsStatus(locale: Locale): Promise<AnalyticsStatus> {
  const path = adminPath('/analytics');
  const api = await staffApi(locale, path);
  return orSignIn(locale, path, unwrap(api.GET('/v1/admin/analytics/status')));
}

export interface AuditPage {
  readonly entries: AuditEntry[];
  readonly nextCursor: string | null;
}

/** One page of the audit log, newest first; `nextCursor` is the `before` of the next page. */
export async function loadAuditLog(locale: Locale, filter: AuditFilter): Promise<AuditPage> {
  const path = adminPath('/audit-log');
  const api = await staffApi(locale, path);
  return orSignIn(
    locale,
    path,
    unwrap(api.GET('/v1/admin/audit-log', { params: { query: filter } })),
  );
}

/**
 * Display names for staff screens, by user id, from Identity; an id the API does not know is
 * absent. Call it after the page's own load, which has already checked who is asking.
 */
export async function loadUserNames(
  locale: Locale,
  ids: Iterable<string>,
): Promise<Map<string, string | null>> {
  const unique = [...new Set(ids)];
  const names = new Map<string, string | null>();
  if (unique.length === 0) return names;
  const api = await serverApi({ lang: locale });
  for (let start = 0; start < unique.length; start += 100) {
    const { users } = await unwrap(
      api.GET('/v1/admin/users', {
        params: { query: { ids: unique.slice(start, start + 100).join(',') } },
      }),
    );
    for (const user of users) names.set(user.id, user.name);
  }
  return names;
}
