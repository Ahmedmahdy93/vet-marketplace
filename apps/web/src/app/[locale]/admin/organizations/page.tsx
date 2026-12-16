import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { BuyerStatusBadge } from '@/components/buyers/standing-badges';
import { FilterForm } from '@/components/forms/filter-form';
import { VerificationBadge } from '@/components/organizations/verification-badge';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import {
  BUYER_STATUSES,
  BUYER_TYPES,
  buyerFilterFrom,
  buyerPath,
  buyersHref,
  buyersPath,
  MAX_BUYER_SEARCH_LENGTH,
  VERIFICATION_STATUSES,
} from '@/lib/buyers/forms';
import { loadBuyers } from '@/lib/buyers/server';
import { isFiltered } from '@/lib/orders/forms';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.buyers' });
  return { title: t('title') };
}

/**
 * Every buyer organization, newest first: found by part of its name or its whole tax number, its
 * type, its verification and whether it is blocked.
 */
export default async function BuyersPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const filter = buyerFilterFrom(await searchParams);
  const [{ organizations, nextCursor }, t, types, verification, statuses, format] =
    await Promise.all([
      loadBuyers(locale, filter),
      getTranslations('admin.buyers'),
      getTranslations('organizations.buyerTypes'),
      getTranslations('organizations.statuses'),
      getTranslations('admin.buyers.statuses'),
      getFormatter(),
    ]);

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>
      <FilterForm
        path={buyersPath()}
        fields={[
          {
            kind: 'input',
            name: 'q',
            label: t('filters.q'),
            value: filter.q ?? '',
            type: 'text',
            placeholder: t('filters.qPlaceholder'),
            maxLength: MAX_BUYER_SEARCH_LENGTH,
          },
          {
            kind: 'select',
            name: 'buyerType',
            label: t('filters.buyerType'),
            value: filter.buyerType ?? '',
            anyLabel: t('filters.anyType'),
            options: BUYER_TYPES.map((type) => ({ value: type, label: types(type) })),
          },
          {
            kind: 'select',
            name: 'verificationStatus',
            label: t('filters.verification'),
            value: filter.verificationStatus ?? '',
            anyLabel: t('filters.anyVerification'),
            options: VERIFICATION_STATUSES.map((status) => ({
              value: status,
              label: verification(status),
            })),
          },
          {
            kind: 'select',
            name: 'status',
            label: t('filters.status'),
            value: filter.status ?? '',
            anyLabel: t('filters.anyStatus'),
            options: BUYER_STATUSES.map((status) => ({ value: status, label: statuses(status) })),
          },
        ]}
      />
      {organizations.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
          {isFiltered(filter) ? t('emptyFiltered') : t('empty')}
        </p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {organizations.map((organization) => (
            <li
              key={organization.id}
              className="flex flex-wrap items-center justify-between gap-3 p-4 text-card-foreground"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={buyerPath(organization.id)}
                    className="text-title hover:underline"
                    dir="auto"
                  >
                    {organization.name}
                  </Link>
                  <VerificationBadge status={organization.verificationStatus} />
                  <BuyerStatusBadge status={organization.status} />
                </div>
                <p className="text-body-sm text-muted-foreground">
                  {types(organization.buyerType)}
                  {organization.taxNumber !== null && (
                    <>
                      {' · '}
                      {t('taxNumber')} <bdi>{organization.taxNumber}</bdi>
                    </>
                  )}
                  {' · '}
                  {t('memberCount', {
                    count: organization.memberCount,
                    n: format.number(organization.memberCount, 'integer'),
                  })}
                  {' · '}
                  {t('createdOn', {
                    date: format.dateTime(new Date(organization.createdAt), 'short'),
                  })}
                </p>
              </div>
              <Link
                href={buyerPath(organization.id)}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                {t('open')}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {nextCursor !== null && (
        <p>
          <Link
            href={buyersHref(filter, nextCursor)}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('more')}
          </Link>
        </p>
      )}
    </>
  );
}
