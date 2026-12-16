import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { StatementRunForm } from '@/components/commission/commission-forms';
import { StatementList } from '@/components/commission/statement-sections';
import { FilterForm } from '@/components/forms/filter-form';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { requireStaff } from '@/lib/admin/server';
import { queueStatementRun } from '@/lib/commission/actions';
import {
  deskAdjustmentsPath,
  deskStatementPath,
  deskStatementsPath,
  MONTH_PATTERN,
  previousCairoMonth,
  STATEMENT_STATUSES,
  statementFilterFrom,
  statementsHref,
} from '@/lib/commission/forms';
import { loadDeskStatements } from '@/lib/commission/server';
import { isFiltered } from '@/lib/orders/forms';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.statements' });
  return { title: t('title') };
}

/**
 * Every store's monthly statements, newest first, issued at 03:00 Cairo time on the 1st. Admins
 * queue the statements a month still lacks, as the run does.
 */
export default async function DeskStatementsPage({ params, searchParams }: PageProps) {
  const locale = await resolveLocale(params);
  const filter = statementFilterFrom(await searchParams);
  const path = deskStatementsPath();
  const [claims, { items, nextCursor }, t, tf, statuses] = await Promise.all([
    requireStaff(locale, path),
    loadDeskStatements(locale, filter),
    getTranslations('admin.statements'),
    getTranslations('statements.filters'),
    getTranslations('statements.statuses'),
  ]);

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
        <p className="mt-2 text-body-sm">
          <Link
            href={statementsHref(
              deskAdjustmentsPath(),
              filter.sellerId === undefined ? {} : { sellerId: filter.sellerId },
            )}
            className="text-primary hover:underline"
          >
            {t('adjustmentsLink')}
          </Link>
        </p>
      </div>
      {isAdmin(claims.roles) && (
        <Card>
          <CardHeader>
            <CardTitle>{t('run.title')}</CardTitle>
            <CardDescription>{t('run.intro')}</CardDescription>
          </CardHeader>
          <CardContent>
            <StatementRunForm
              defaultMonth={previousCairoMonth(new Date())}
              action={queueStatementRun.bind(null, locale)}
            />
          </CardContent>
        </Card>
      )}
      <FilterForm
        path={path}
        hidden={{ sellerId: filter.sellerId }}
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
          {isFiltered(filter) ? t('emptyFiltered') : t('empty')}
        </p>
      ) : (
        <StatementList
          statements={items}
          locale={locale}
          showSeller
          statementHref={(statement) => deskStatementPath(statement.id)}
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
    </>
  );
}
