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
  claimPath,
  claimsHref,
  claimsPath,
} from '@/lib/claims/forms';
import { loadClaims } from '@/lib/claims/server';
import { ordersPath } from '@/lib/orders/forms';

interface PageProps {
  params: Promise<{ locale: string; organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'buyer.claims' });
  return { title: t('title') };
}

/**
 * The organization's claims on defective or expired packs, newest first: each with where it stands
 * and the deadline that matters now. A claim starts from a line of a delivered order.
 */
export default async function ClaimsPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const { organizationId } = await params;
  const filter = claimFilterFrom(await searchParams);
  const [{ items, nextCursor }, t, statuses] = await Promise.all([
    loadClaims(locale, organizationId, filter),
    getTranslations('buyer.claims'),
    getTranslations('claims.statuses'),
  ]);

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">
          {t.rich('intro', {
            orders: (chunks) => (
              <Link
                href={ordersPath(organizationId)}
                className="text-primary underline-offset-4 hover:underline"
              >
                {chunks}
              </Link>
            ),
          })}
        </p>
      </div>
      <FilterForm
        path={claimsPath(organizationId)}
        hidden={{ orderId: filter.orderId }}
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
          {filter.status === undefined && filter.orderId === undefined
            ? t('empty')
            : t('emptyFiltered')}
        </p>
      ) : (
        <ClaimList
          claims={items}
          audience="buyer"
          claimHref={(claim) => claimPath(organizationId, claim.id)}
        />
      )}
      {nextCursor !== null && (
        <p>
          <Link
            href={claimsHref(organizationId, filter, nextCursor)}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('more')}
          </Link>
        </p>
      )}
    </>
  );
}
