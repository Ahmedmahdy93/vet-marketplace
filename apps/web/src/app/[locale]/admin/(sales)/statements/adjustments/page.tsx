import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AdjustmentRows } from '@/components/commission/statement-sections';
import { FilterForm } from '@/components/forms/filter-form';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { deskClaimPath } from '@/lib/claims/forms';
import {
  ADJUSTMENT_KINDS,
  adjustmentFilterFrom,
  commissionPath,
  deskAdjustmentsPath,
  deskStatementPath,
  deskStatementsPath,
  statementsHref,
} from '@/lib/commission/forms';
import { loadDeskAdjustments } from '@/lib/commission/server';
import { isFiltered } from '@/lib/orders/forms';
import { loadSellerNames } from '@/lib/sellers/server';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.adjustments' });
  return { title: t('title') };
}

/**
 * Every store's adjustments, newest first: the commission given back on claim refunds,
 * corrections staff recorded and credit carried over, waiting for the store's next statement or
 * already on one. Admins record corrections on a store's commission page.
 */
export default async function DeskAdjustmentsPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const filter = adjustmentFilterFrom(await searchParams);
  const [{ items, nextCursor }, t, kinds] = await Promise.all([
    loadDeskAdjustments(locale, filter),
    getTranslations('admin.adjustments'),
    getTranslations('statements.adjustments.kinds'),
  ]);
  const names = await loadSellerNames(
    locale,
    items.map((item) => item.sellerId),
  );

  return (
    <>
      <div>
        <Link href={deskStatementsPath()} className="text-label text-primary hover:underline">
          {t('back')}
        </Link>
        <h2 className="mt-1 text-h2">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>
      <FilterForm
        path={deskAdjustmentsPath()}
        hidden={{ sellerId: filter.sellerId }}
        fields={[
          {
            kind: 'select',
            name: 'kind',
            label: t('filters.kind'),
            value: filter.kind ?? '',
            anyLabel: t('filters.anyKind'),
            options: ADJUSTMENT_KINDS.map((kind) => ({ value: kind, label: kinds(kind) })),
          },
          {
            kind: 'select',
            name: 'waiting',
            label: t('filters.waiting'),
            value: filter.waiting ?? '',
            anyLabel: t('filters.anyState'),
            options: [
              { value: 'true', label: t('filters.waitingOnly') },
              { value: 'false', label: t('filters.onStatementOnly') },
            ],
          },
        ]}
      />
      {filter.sellerId !== undefined && (
        <p className="text-body-sm text-muted-foreground">
          {t('narrowed', { name: names.get(filter.sellerId) ?? '' })}{' '}
          <Link href={commissionPath(filter.sellerId)} className="text-primary hover:underline">
            {t('correct')}
          </Link>
          {' · '}
          <Link
            href={statementsHref(deskAdjustmentsPath(), {
              ...(filter.kind !== undefined && { kind: filter.kind }),
              ...(filter.waiting !== undefined && { waiting: filter.waiting }),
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
        <div className="rounded-xl border bg-card p-4">
          <AdjustmentRows
            adjustments={items}
            locale={locale}
            claimHref={deskClaimPath}
            statementHref={deskStatementPath}
            storeName={(sellerId) => names.get(sellerId) ?? t('unknownStore')}
          />
        </div>
      )}
      {nextCursor !== null && (
        <p>
          <Link
            href={statementsHref(deskAdjustmentsPath(), filter, nextCursor)}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('more')}
          </Link>
        </p>
      )}
    </>
  );
}
