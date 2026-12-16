import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ClaimList } from '@/components/claims/claim-list';
import { FilterForm } from '@/components/forms/filter-form';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import {
  CLAIM_STATUSES,
  claimFilterFrom,
  myClaimPath,
  myClaimsHref,
  myClaimsPath,
} from '@/lib/claims/forms';
import { loadMyClaims } from '@/lib/claims/server';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'seller.claims' });
  return { title: t('title') };
}

/**
 * Claims on the store's orders, newest first: open ones to answer within three days, answers the
 * buyer may still dispute, and the ones staff decided.
 */
export default async function MyClaimsPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const query = claimFilterFrom(await searchParams);
  // The store's list filters by status only.
  const filter = {
    ...(query.status !== undefined && { status: query.status }),
    ...(query.cursor !== undefined && { cursor: query.cursor }),
  };
  const [{ items, nextCursor }, t, statuses] = await Promise.all([
    loadMyClaims(locale, sellerId, filter),
    getTranslations('seller.claims'),
    getTranslations('claims.statuses'),
  ]);

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>
      <FilterForm
        path={myClaimsPath(sellerId)}
        fields={[
          {
            kind: 'select',
            name: 'status',
            label: t('filters.status'),
            value: filter.status ?? '',
            anyLabel: t('filters.anyStatus'),
            options: CLAIM_STATUSES.map((status) => ({ value: status, label: statuses(status) })),
          },
        ]}
      />
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {filter.status === undefined ? t('empty') : t('emptyFiltered')}
        </p>
      ) : (
        <ClaimList
          claims={items}
          audience="seller"
          claimHref={(claim) => myClaimPath(sellerId, claim.id)}
        />
      )}
      {nextCursor !== null && (
        <p>
          <Link
            href={myClaimsHref(sellerId, filter, nextCursor)}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('more')}
          </Link>
        </p>
      )}
    </>
  );
}
