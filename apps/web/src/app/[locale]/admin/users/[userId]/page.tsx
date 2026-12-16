import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { AccountStatusBadge } from '@/components/buyers/standing-badges';
import { DetailItem } from '@/components/detail-item';
import { ReasonForm } from '@/components/forms/reason-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { loadUserNames, requireStaff } from '@/lib/admin/server';
import { reinstateAccount, suspendAccount } from '@/lib/buyers/actions';
import { accountPath, buyersPath, MAX_STANDING_REASON_LENGTH } from '@/lib/buyers/forms';
import { loadAccount } from '@/lib/buyers/server';

interface PageProps {
  params: Promise<{ locale: string; userId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { userId } = await params;
  const [account, t] = await Promise.all([
    loadAccount(locale, userId),
    getTranslations({ locale, namespace: 'admin.accounts' }),
  ]);
  return { title: account.name ?? t('unnamed') };
}

/**
 * One person's account as staff see it: the name, the standing and its history, never an email
 * or a phone number. Admins suspend an account (it is signed out everywhere and cannot sign in)
 * and reinstate it.
 */
export default async function AccountPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { userId } = await params;
  const [claims, account, t, format] = await Promise.all([
    requireStaff(locale, accountPath(userId)),
    loadAccount(locale, userId),
    getTranslations('admin.accounts'),
    getFormatter(),
  ]);
  const names = await loadUserNames(
    locale,
    account.statusChanges.map((change) => change.changedBy),
  );
  const when = (iso: string) => format.dateTime(new Date(iso), 'long');
  const self = claims.userId === account.id;

  return (
    <>
      <div className="space-y-1">
        <p className="text-body-sm">
          <Link href={buyersPath()} className="text-primary underline-offset-4 hover:underline">
            {t('back')}
          </Link>
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-h2" dir="auto">
            {account.name ?? t('unnamed')}
          </h2>
          <AccountStatusBadge status={account.status} />
          {account.staffRole !== null && (
            <Badge variant="outline">{t(`staffRoles.${account.staffRole}`)}</Badge>
          )}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('details')}</CardTitle>
          <CardDescription>{t('privacy')}</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            <DetailItem label={t('status')}>{t(`statuses.${account.status}`)}</DetailItem>
            <DetailItem label={t('lastSeen')}>
              {account.lastSeenAt === null ? t('neverSeen') : when(account.lastSeenAt)}
            </DetailItem>
          </dl>
        </CardContent>
      </Card>

      {account.status !== 'erased' && (
        <Card>
          <CardHeader>
            <CardTitle>{t('standing.title')}</CardTitle>
            <CardDescription>
              {account.status === 'suspended'
                ? t('standing.suspendedIntro')
                : t('standing.activeIntro')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {/* Keyed: after a step the page comes back with the other form, which starts empty. */}
            {!isAdmin(claims.roles) ? (
              <p className="text-body-sm text-muted-foreground">{t('standing.adminsOnly')}</p>
            ) : account.status === 'suspended' ? (
              <ReasonForm
                key="reinstate"
                label={t('standing.reinstateReason')}
                hint={t('standing.reasonHint')}
                submit={t('standing.reinstate')}
                success={t('standing.reinstated')}
                maxLength={MAX_STANDING_REASON_LENGTH}
                action={reinstateAccount.bind(null, locale, account.id, account.version)}
              />
            ) : self ? (
              <p className="text-body-sm text-muted-foreground">{t('standing.self')}</p>
            ) : (
              <ReasonForm
                key="suspend"
                label={t('standing.suspendReason')}
                hint={t('standing.reasonHint')}
                submit={t('standing.suspend')}
                success={t('standing.suspended')}
                confirmMessage={t('standing.suspendConfirm')}
                required
                variant="destructive"
                maxLength={MAX_STANDING_REASON_LENGTH}
                action={suspendAccount.bind(null, locale, account.id, account.version)}
              />
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t('history.title')}</CardTitle>
        </CardHeader>
        <CardContent>
          {account.statusChanges.length === 0 ? (
            <p className="text-body-sm text-muted-foreground">{t('history.none')}</p>
          ) : (
            <ol className="space-y-3 border-s ps-4">
              {account.statusChanges.map((change) => (
                <li key={change.at} className="space-y-0.5">
                  <p className="text-body">
                    {t(`history.${change.toStatus}`)}
                    <span className="text-muted-foreground">
                      {' · '}
                      <bdi>{names.get(change.changedBy) ?? t('history.unknownStaff')}</bdi>
                    </span>
                  </p>
                  <p className="text-body-sm text-muted-foreground">{when(change.at)}</p>
                  {change.reason !== null && (
                    <p className="text-body-sm whitespace-pre-line" dir="auto">
                      {change.reason}
                    </p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
    </>
  );
}
