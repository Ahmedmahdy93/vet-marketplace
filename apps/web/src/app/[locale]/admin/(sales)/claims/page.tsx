import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ClaimList } from '@/components/claims/claim-list';
import { FilterForm } from '@/components/forms/filter-form';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import {
  CLAIM_STATUSES,
  deskClaimFilterFrom,
  deskClaimPath,
  deskClaimsHref,
  deskClaimsPath,
} from '@/lib/claims/forms';
import { loadDeskClaims } from '@/lib/claims/server';
import { isFiltered } from '@/lib/orders/forms';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.claims' });
  return { title: t('title') };
}

/**
 * The claims desk: every claim, newest first. Disputed claims and those a store left unanswered
 * wait for staff to decide; a store's or a buyer's link narrows the list to them.
 */
export default async function DeskClaimsPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const filter = deskClaimFilterFrom(await searchParams);
  const [{ items, nextCursor }, t, statuses] = await Promise.all([
    loadDeskClaims(locale, filter),
    getTranslations('admin.claims'),
    getTranslations('claims.statuses'),
  ]);
  const narrowed = filter.sellerId !== undefined || filter.organizationId !== undefined;

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>
      <FilterForm
        path={deskClaimsPath()}
        hidden={{ sellerId: filter.sellerId, organizationId: filter.organizationId }}
        fields={[
          {
            kind: 'select',
            name: 'status',
            label: t('filters.status'),
            value: filter.status ?? '',
            anyLabel: t('filters.anyStatus'),
            options: CLAIM_STATUSES.map((status) => ({ value: status, label: statuses(status) })),
          },
          {
            kind: 'select',
            name: 'unanswered',
            label: t('filters.unanswered'),
            value: filter.unanswered ?? '',
            anyLabel: t('filters.allClaims'),
            options: [{ value: 'true', label: t('filters.onlyUnanswered') }],
          },
        ]}
      />
      {narrowed && (
        <p className="text-body-sm text-muted-foreground">
          {t('narrowed')}{' '}
          <Link
            href={deskClaimsHref({
              ...(filter.status !== undefined && { status: filter.status }),
              ...(filter.unanswered !== undefined && { unanswered: filter.unanswered }),
            })}
            className="text-primary hover:underline"
          >
            {t('showAll')}
          </Link>
        </p>
      )}
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {isFiltered(filter) ? t('emptyFiltered') : t('empty')}
        </p>
      ) : (
        <ClaimList claims={items} audience="staff" claimHref={(claim) => deskClaimPath(claim.id)} />
      )}
      {nextCursor !== null && (
        <p>
          <Link
            href={deskClaimsHref(filter, nextCursor)}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('more')}
          </Link>
        </p>
      )}
    </>
  );
}
