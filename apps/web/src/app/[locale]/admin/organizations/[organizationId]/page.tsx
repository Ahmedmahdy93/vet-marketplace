import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { AccountStatusBadge, BuyerStatusBadge } from '@/components/buyers/standing-badges';
import { DetailItem } from '@/components/detail-item';
import { ReasonForm } from '@/components/forms/reason-form';
import { VerificationBadge } from '@/components/organizations/verification-badge';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { adminPath, isAdmin } from '@/lib/admin/forms';
import { loadUserNames, requireStaff } from '@/lib/admin/server';
import { blockBuyer, unblockBuyer } from '@/lib/buyers/actions';
import { accountPath, buyerPath, buyersPath, MAX_STANDING_REASON_LENGTH } from '@/lib/buyers/forms';
import { loadBuyer } from '@/lib/buyers/server';
import { deskClaimsHref } from '@/lib/claims/forms';
import { deskOrdersHref, deskOrdersPath } from '@/lib/orders/forms';
import { loadRegions } from '@/lib/organizations/server';
import { deskQuotesHref } from '@/lib/quotes/forms';

interface PageProps {
  params: Promise<{ locale: string; organizationId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { organizationId } = await params;
  const organization = await loadBuyer(locale, organizationId);
  return { title: organization.name };
}

/**
 * One buyer organization as staff see it: its details, its standing (admins block it, which stops
 * ordering but not reading, paying or claims, and lift the block), its members with their
 * accounts, its addresses and the history of its verification and blocks.
 */
export default async function BuyerPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { organizationId } = await params;
  const [claims, organization, regions, t, types, roles, verification, format] = await Promise.all([
    requireStaff(locale, buyerPath(organizationId)),
    loadBuyer(locale, organizationId),
    loadRegions(locale),
    getTranslations('admin.buyers'),
    getTranslations('organizations.buyerTypes'),
    getTranslations('organizations.roles'),
    getTranslations('organizations.statuses'),
    getFormatter(),
  ]);
  const names = await loadUserNames(
    locale,
    organization.statusChanges.map((change) => change.changedBy),
  );
  const regionName = (code: string) => regions.find((region) => region.code === code)?.name ?? code;
  const when = (iso: string) => format.dateTime(new Date(iso), 'long');
  const admin = isAdmin(claims.roles);
  const history = [
    ...organization.verificationChanges.map((change) => ({
      kind: 'verification' as const,
      change,
    })),
    ...organization.statusChanges.map((change) => ({ kind: 'standing' as const, change })),
  ].sort((a, b) => Date.parse(a.change.at) - Date.parse(b.change.at));

  return (
    <>
      <div className="space-y-1">
        <p className="text-body-sm">
          <Link href={buyersPath()} className="text-primary underline-offset-4 hover:underline">
            {t('back')}
          </Link>
        </p>
        <p className="text-label text-primary">{types(organization.buyerType)}</p>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-h2" dir="auto">
            {organization.name}
          </h2>
          <VerificationBadge status={organization.verificationStatus} />
          <BuyerStatusBadge status={organization.status} />
        </div>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-body-sm">
          <Link
            href={deskOrdersHref(deskOrdersPath(), { organizationId: organization.id })}
            className="text-primary hover:underline"
          >
            {t('links.orders')}
          </Link>
          <Link
            href={deskQuotesHref({ organizationId: organization.id })}
            className="text-primary hover:underline"
          >
            {t('links.quotes')}
          </Link>
          <Link
            href={deskClaimsHref({ organizationId: organization.id })}
            className="text-primary hover:underline"
          >
            {t('links.claims')}
          </Link>
          {organization.verificationStatus === 'pending' && (
            <Link
              href={adminPath(`/verifications/${organization.id}`)}
              className="text-primary hover:underline"
            >
              {t('links.verification')}
            </Link>
          )}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('details')}</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            <DetailItem label={t('taxNumber')} ltr>
              {organization.taxNumber ?? t('none')}
            </DetailItem>
            <DetailItem label={t('createdAt')}>{when(organization.createdAt)}</DetailItem>
            <DetailItem label={t('verification')}>
              {verification(organization.verificationStatus)}
            </DetailItem>
            <DetailItem label={t('documents')}>
              {t('documentCount', {
                count: organization.documentCount,
                n: format.number(organization.documentCount, 'integer'),
              })}
            </DetailItem>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('standing.title')}</CardTitle>
          <CardDescription>
            {organization.status === 'blocked'
              ? t('standing.blockedIntro')
              : t('standing.activeIntro')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {organization.status === 'blocked' && organization.blockedReason !== null && (
            <p className="text-body">
              {t('standing.reason')}{' '}
              <bdi className="whitespace-pre-line">{organization.blockedReason}</bdi>
            </p>
          )}
          {/* Keyed: after a step the page comes back with the other form, which starts empty. */}
          {admin ? (
            organization.status === 'blocked' ? (
              <ReasonForm
                key="unblock"
                label={t('standing.unblockReason')}
                hint={t('standing.unblockReasonHint')}
                submit={t('standing.unblock')}
                success={t('standing.unblocked')}
                maxLength={MAX_STANDING_REASON_LENGTH}
                action={unblockBuyer.bind(null, locale, organization.id, organization.version)}
              />
            ) : (
              <ReasonForm
                key="block"
                label={t('standing.blockReason')}
                hint={t('standing.blockReasonHint')}
                submit={t('standing.block')}
                success={t('standing.blocked')}
                confirmMessage={t('standing.blockConfirm', { name: organization.name })}
                required
                variant="destructive"
                maxLength={MAX_STANDING_REASON_LENGTH}
                action={blockBuyer.bind(null, locale, organization.id, organization.version)}
              />
            )
          ) : (
            <p className="text-body-sm text-muted-foreground">{t('standing.adminsOnly')}</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('members.title')}</CardTitle>
          <CardDescription>{t('members.intro')}</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {organization.members.map((member) => (
              <li
                key={member.userId}
                className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-body">
                    <Link
                      href={accountPath(member.userId)}
                      className="text-primary hover:underline"
                      dir="auto"
                    >
                      {member.name ?? t('members.unnamed')}
                    </Link>
                    {member.accountStatus !== null && (
                      <AccountStatusBadge status={member.accountStatus} />
                    )}
                  </p>
                  <p className="text-caption text-muted-foreground">
                    {roles(member.role)}
                    {' · '}
                    {t('members.joinedOn', {
                      date: format.dateTime(new Date(member.joinedAt), 'short'),
                    })}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('addresses.title')}</CardTitle>
        </CardHeader>
        <CardContent>
          {organization.addresses.length === 0 ? (
            <p className="text-body-sm text-muted-foreground">{t('addresses.none')}</p>
          ) : (
            <ul className="divide-y">
              {organization.addresses.map((address) => (
                <li key={address.id} className="space-y-0.5 py-3 first:pt-0 last:pb-0">
                  <p className="flex flex-wrap items-center gap-2 text-body">
                    <span dir="auto">{address.label ?? regionName(address.regionCode)}</span>
                    {address.isDefault && <Badge variant="outline">{t('addresses.default')}</Badge>}
                  </p>
                  <p className="text-body-sm text-muted-foreground">
                    {t('addresses.line', {
                      line: address.addressLine,
                      city: address.city,
                      region: regionName(address.regionCode),
                    })}
                  </p>
                  <p className="text-body-sm text-muted-foreground">
                    <bdi>{address.contactName}</bdi>
                    {' · '}
                    <bdi dir="ltr">{address.phone}</bdi>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('history.title')}</CardTitle>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="text-body-sm text-muted-foreground">{t('history.none')}</p>
          ) : (
            <ol className="space-y-3 border-s ps-4">
              {history.map((entry) => (
                <li key={`${entry.kind}-${entry.change.at}`} className="space-y-0.5">
                  {entry.kind === 'verification' ? (
                    <p className="text-body">
                      {t('history.verification', {
                        status: verification(entry.change.toStatus),
                      })}
                      <span className="text-muted-foreground">
                        {' · '}
                        {t(`history.sources.${entry.change.source}`)}
                      </span>
                    </p>
                  ) : (
                    <p className="text-body">
                      {t(`history.${entry.change.toStatus}`)}
                      <span className="text-muted-foreground">
                        {' · '}
                        <bdi>{names.get(entry.change.changedBy) ?? t('history.unknownStaff')}</bdi>
                      </span>
                    </p>
                  )}
                  <p className="text-body-sm text-muted-foreground">{when(entry.change.at)}</p>
                  {entry.change.reason !== null && (
                    <p className="text-body-sm whitespace-pre-line" dir="auto">
                      {entry.change.reason}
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
