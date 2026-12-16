import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { ReplayForm } from '@/components/admin/replay-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { replayAnalytics } from '@/lib/admin/actions';
import { adminPath, isAdmin } from '@/lib/admin/forms';
import { loadAnalyticsStatus, requireStaff } from '@/lib/admin/server';
import { deskStatementPath, monthDate } from '@/lib/commission/forms';
import { sellerPath } from '@/lib/sellers/forms';
import { loadSellerNames } from '@/lib/sellers/server';

interface PageProps {
  params: Promise<{ locale: string }>;
}

/** The figures the nightly check compares; another shows its own name. */
const GAP_FIELDS = [
  'orders',
  'linesTotal',
  'commissionTotal',
  'statement',
  'lineCount',
  'adjustmentsTotal',
] as const;
type GapField = (typeof GAP_FIELDS)[number];
const isGapField = (field: string): field is GapField =>
  (GAP_FIELDS as readonly string[]).includes(field);

/** A check's period as the API writes it: a Cairo day (yyyy-mm-dd) or a month (yyyy-mm). */
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.analytics' });
  return { title: t('title') };
}

/**
 * Whether the reports can be trusted: the events still waiting to be counted and those that keep
 * failing (admins give them another round), the nightly checks of the reports against Orders and
 * Commission with any gap they found, and the server events waiting for PostHog.
 */
export default async function AnalyticsStatusPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const [claims, status, t, format] = await Promise.all([
    requireStaff(locale, adminPath('/analytics')),
    loadAnalyticsStatus(locale),
    getTranslations('admin.analytics'),
    getFormatter(),
  ]);
  const names = await loadSellerNames(
    locale,
    status.checks.flatMap((check) => check.gaps.map((gap) => gap.sellerId)),
  );
  const when = (iso: string) => format.dateTime(new Date(iso), 'long');
  const period = (value: string) =>
    DAY.test(value)
      ? format.dateTime(new Date(`${value}T00:00:00Z`), 'date')
      : MONTH.test(value)
        ? format.dateTime(monthDate(value), 'month')
        : value;
  const count = (value: number) => format.number(value, 'integer');
  /** A statement is there or not; every other figure is a count or an amount, shown as it is. */
  const gapValue = (field: string, value: string) =>
    field === 'statement' && (value === 'none' || value === 'issued')
      ? t(`checks.statementStates.${value}`)
      : value;

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('backlog.title')}</CardTitle>
          <CardDescription>{t('backlog.intro')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border p-3">
              <dt className="text-body-sm text-muted-foreground">{t('backlog.waiting')}</dt>
              <dd className="mt-1 text-h3 font-semibold">{count(status.waiting)}</dd>
            </div>
            <div className="rounded-lg border p-3">
              <dt className="text-body-sm text-muted-foreground">{t('backlog.failed')}</dt>
              <dd className="mt-1 text-h3 font-semibold">{count(status.failed)}</dd>
            </div>
            <div className="col-span-2 rounded-lg border p-3 sm:col-span-1">
              <dt className="text-body-sm text-muted-foreground">{t('backlog.oldest')}</dt>
              <dd className="mt-1 text-body">
                {status.oldestWaitingAt === null ? t('backlog.none') : when(status.oldestWaitingAt)}
              </dd>
            </div>
          </dl>
          {status.failures.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-title">{t('failures.title')}</h3>
              <ul className="divide-y rounded-lg border">
                {status.failures.map((failure) => (
                  <li key={failure.eventId} className="space-y-1 p-3">
                    <p className="text-body">
                      <span dir="ltr" className="text-code">
                        {failure.eventType}
                      </span>
                    </p>
                    <p className="text-body-sm text-muted-foreground">
                      {t('failures.occurred', { date: when(failure.occurredAt) })}
                      {' · '}
                      {t('failures.attempts', {
                        count: failure.attempts,
                        n: count(failure.attempts),
                      })}
                    </p>
                    {failure.lastError !== null && (
                      <p dir="ltr" className="text-start text-code break-words text-destructive">
                        {failure.lastError}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {status.failed > 0 &&
            (isAdmin(claims.roles) ? (
              <div className="space-y-1">
                <p className="max-w-prose text-body-sm text-muted-foreground">
                  {t('replay.intro')}
                </p>
                <ReplayForm action={replayAnalytics.bind(null, locale)} />
              </div>
            ) : (
              <p className="text-body-sm text-muted-foreground">{t('replay.adminsOnly')}</p>
            ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('checks.title')}</CardTitle>
          <CardDescription>{t('checks.intro')}</CardDescription>
        </CardHeader>
        <CardContent>
          {status.checks.length === 0 ? (
            <p className="text-body-sm text-muted-foreground">{t('checks.none')}</p>
          ) : (
            <ul className="divide-y">
              {status.checks.map((check) => (
                <li
                  key={`${check.checkKind}-${check.period}`}
                  className="space-y-2 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-body font-medium">{t(`checks.kinds.${check.checkKind}`)}</p>
                    <Badge variant={check.gaps.length === 0 ? 'success' : 'destructive'}>
                      {check.gaps.length === 0
                        ? t('checks.match')
                        : t('checks.gaps', {
                            count: check.gaps.length,
                            n: count(check.gaps.length),
                          })}
                    </Badge>
                  </div>
                  <p className="text-body-sm text-muted-foreground">
                    {t('checks.period')} {period(check.period)}
                    {' · '}
                    {t('checks.checked', {
                      kind: check.checkKind === 'statements' ? 'statements' : 'stores',
                      count: check.checked,
                      n: count(check.checked),
                    })}
                    {' · '}
                    {t('checks.ranAt', { date: when(check.ranAt) })}
                  </p>
                  {check.gaps.length > 0 && (
                    <ul className="space-y-1 rounded-lg border p-3 text-body-sm">
                      {check.gaps.map((gap) => (
                        <li
                          key={`${gap.sellerId}-${gap.statementId ?? ''}-${gap.field}`}
                          className="flex flex-wrap gap-x-2"
                        >
                          <Link
                            href={
                              gap.statementId === undefined
                                ? sellerPath(gap.sellerId)
                                : deskStatementPath(gap.statementId)
                            }
                            className="text-primary hover:underline"
                          >
                            <bdi>{names.get(gap.sellerId) ?? t('checks.unknownStore')}</bdi>
                          </Link>
                          <span className="text-muted-foreground">
                            {isGapField(gap.field) ? t(`checks.fields.${gap.field}`) : gap.field}
                            {': '}
                            {t('checks.gap', {
                              expected: gapValue(gap.field, gap.expected),
                              found: gapValue(gap.field, gap.found),
                            })}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('server.title')}</CardTitle>
          <CardDescription>
            {status.serverEvents.enabled ? t('server.enabledIntro') : t('server.disabledIntro')}
          </CardDescription>
        </CardHeader>
        {status.serverEvents.enabled && (
          <CardContent>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border p-3">
                <dt className="text-body-sm text-muted-foreground">{t('server.pending')}</dt>
                <dd className="mt-1 text-h3 font-semibold">{count(status.serverEvents.pending)}</dd>
              </div>
              <div className="rounded-lg border p-3">
                <dt className="text-body-sm text-muted-foreground">{t('server.failed')}</dt>
                <dd className="mt-1 text-h3 font-semibold">{count(status.serverEvents.failed)}</dd>
              </div>
              <div className="col-span-2 rounded-lg border p-3 sm:col-span-1">
                <dt className="text-body-sm text-muted-foreground">{t('server.oldest')}</dt>
                <dd className="mt-1 text-body">
                  {status.serverEvents.oldestPendingAt === null
                    ? t('backlog.none')
                    : when(status.serverEvents.oldestPendingAt)}
                </dd>
              </div>
            </dl>
          </CardContent>
        )}
      </Card>
    </>
  );
}
