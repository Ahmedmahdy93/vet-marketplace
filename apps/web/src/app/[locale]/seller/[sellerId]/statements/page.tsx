import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import {
  AgreementList,
  CommissionInEffect,
  PromoList,
} from '@/components/commission/commission-terms';
import { AdjustmentRows, StatementList } from '@/components/commission/statement-sections';
import { FilterForm } from '@/components/forms/filter-form';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { loadCategoryTree } from '@/lib/catalog/public-server';
import { myClaimPath } from '@/lib/claims/forms';
import {
  categoryNamesOf,
  MONTH_PATTERN,
  STATEMENT_STATUSES,
  statementFilterFrom,
  statementsHref,
} from '@/lib/commission/forms';
import {
  loadMyCommissionTerms,
  loadMyStatements,
  loadMyWaitingAdjustments,
} from '@/lib/commission/server';
import { myStatementPath, myStatementsPath } from '@/lib/seller/forms';
import { loadMySeller } from '@/lib/seller/server';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'seller.statements' });
  return { title: t('title') };
}

/**
 * What the store pays the platform: the commission in effect and the terms behind it, read only
 * (staff set them), and the monthly statements, newest first.
 */
export default async function MyStatementsPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const query = statementFilterFrom(await searchParams);
  // The store reads its own statements only: no store filter.
  const filter = {
    ...(query.month !== undefined && { month: query.month }),
    ...(query.status !== undefined && { status: query.status }),
    ...(query.overdue !== undefined && { overdue: query.overdue }),
    ...(query.cursor !== undefined && { cursor: query.cursor }),
  };
  const path = myStatementsPath(sellerId);
  const seller = await loadMySeller(locale, sellerId);
  const [terms, { items, nextCursor }, waiting, categories, t, tf, statuses] = await Promise.all([
    loadMyCommissionTerms(locale, seller.id),
    loadMyStatements(locale, seller.id, filter),
    loadMyWaitingAdjustments(locale, seller.id),
    loadCategoryTree(locale),
    getTranslations('seller.statements'),
    getTranslations('statements.filters'),
    getTranslations('statements.statuses'),
  ]);
  const now = new Date();

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>

      <CommissionInEffect terms={terms} locale={locale} />
      <AgreementList
        agreements={terms.agreements}
        categoryNames={categoryNamesOf(categories)}
        locale={locale}
        now={now}
      />
      {terms.promoPeriods.length > 0 && (
        <PromoList promoPeriods={terms.promoPeriods} locale={locale} now={now} />
      )}

      {waiting.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t('waiting.title')}</CardTitle>
            <CardDescription>{t('waiting.intro')}</CardDescription>
          </CardHeader>
          <CardContent>
            <AdjustmentRows
              adjustments={waiting}
              locale={locale}
              claimHref={(claimId) => myClaimPath(seller.id, claimId)}
            />
          </CardContent>
        </Card>
      )}

      <section className="space-y-4">
        <div>
          <h3 className="text-h3">{t('statementsTitle')}</h3>
          <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">
            {t('statementsIntro')}
          </p>
        </div>
        <FilterForm
          path={path}
          fields={[
            {
              kind: 'input',
              name: 'month',
              label: tf('month'),
              value: filter.month ?? '',
              type: 'month',
              ltr: true,
              pattern: MONTH_PATTERN,
              placeholder: '2027-01',
            },
            {
              kind: 'select',
              name: 'status',
              label: tf('status'),
              value: filter.status ?? '',
              anyLabel: tf('anyStatus'),
              options: STATEMENT_STATUSES.map((status) => ({
                value: status,
                label: statuses(status),
              })),
            },
            {
              kind: 'select',
              name: 'overdue',
              label: tf('overdue'),
              value: filter.overdue ?? '',
              anyLabel: tf('anyStatement'),
              options: [{ value: 'true', label: tf('onlyOverdue') }],
            },
          ]}
        />
        {items.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
            {filter.month === undefined &&
            filter.status === undefined &&
            filter.overdue === undefined
              ? t('empty')
              : t('emptyFiltered')}
          </p>
        ) : (
          <StatementList
            statements={items}
            locale={locale}
            statementHref={(statement) => myStatementPath(seller.id, statement.id)}
          />
        )}
        {nextCursor !== null && (
          <p>
            <Link
              href={statementsHref(path, filter, nextCursor)}
              className={buttonVariants({ variant: 'outline' })}
            >
              {tf('more')}
            </Link>
          </p>
        )}
      </section>
    </>
  );
}
