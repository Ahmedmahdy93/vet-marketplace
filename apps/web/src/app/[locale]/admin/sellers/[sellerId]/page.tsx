import { ArrowRight } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { InstapayForm } from '@/components/orders/desk-forms';
import { DeliveryZonesForm } from '@/components/sellers/delivery-zones-form';
import { ScoreForm } from '@/components/sellers/score-form';
import { SellerCommandForm } from '@/components/sellers/seller-command-form';
import { SellerForm } from '@/components/sellers/seller-form';
import { SellerInviteForm } from '@/components/sellers/seller-invite-form';
import { SellerStatusBadge } from '@/components/sellers/status-badges';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { requireStaff } from '@/lib/admin/server';
import { deskClaimsHref } from '@/lib/claims/forms';
import { commissionPath, deskStatementsPath, statementsHref } from '@/lib/commission/forms';
import { setSellerInstapay } from '@/lib/orders/desk-actions';
import { loadSellerPaymentMethods } from '@/lib/orders/desk-server';
import { deskOrdersHref, deskOrdersPath } from '@/lib/orders/forms';
import { loadRegions } from '@/lib/region/server';
import { deskReportsPath } from '@/lib/reports/forms';
import {
  inviteSellerMember,
  replaceDeliveryZones,
  saveSeller,
  setSellerScore,
  commandSeller,
} from '@/lib/sellers/actions';
import { sellerPath, sellerValuesOf, zonesOf } from '@/lib/sellers/forms';
import { loadMembers, loadSeller, loadStatusChanges } from '@/lib/sellers/server';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const seller = await loadSeller(locale, sellerId);
  return { title: seller.name };
}

export default async function SellerPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const [claims, seller, changes, members, regions, methods, t, tAdmin, roles, format] =
    await Promise.all([
      requireStaff(locale, sellerPath(sellerId)),
      loadSeller(locale, sellerId),
      loadStatusChanges(locale, sellerId),
      loadMembers(locale, sellerId),
      loadRegions(locale),
      loadSellerPaymentMethods(locale, sellerId),
      getTranslations('admin.sellers'),
      getTranslations('admin'),
      getTranslations('organizations.roles'),
      getFormatter(),
    ]);
  const editable = isAdmin(claims.roles);
  const history = [...changes].reverse();

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-label text-primary">{t(seller.isPlatform ? 'platform' : 'seller')}</p>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-h2">{seller.name}</h2>
            <SellerStatusBadge status={seller.status} />
          </div>
          <p className="mt-1 text-body-sm text-muted-foreground">
            {t('scoreOf', { n: format.number(seller.score, 'integer') })} ·{' '}
            {t('createdOn', { date: format.dateTime(new Date(seller.createdAt), 'long') })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={deskOrdersHref(deskOrdersPath(), { sellerId: seller.id })}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('orders')}
          </Link>
          <Link
            href={statementsHref(deskStatementsPath(), { sellerId: seller.id })}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('statements')}
          </Link>
          <Link href={commissionPath(seller.id)} className={buttonVariants({ variant: 'outline' })}>
            {t('commission')}
          </Link>
          <Link
            href={deskClaimsHref({ sellerId: seller.id })}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('claims')}
          </Link>
          <Link
            href={deskReportsPath(seller.id)}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('reports')}
          </Link>
          <Link href={sellerPath(seller.id, '/offers')} className={buttonVariants()}>
            {t('offers')}
            <ArrowRight aria-hidden="true" className="rtl:-scale-x-100" />
          </Link>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('status.title')}</CardTitle>
          <CardDescription>{t('status.intro')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {editable ? (
            <SellerCommandForm
              status={seller.status}
              version={seller.version}
              action={commandSeller.bind(null, locale, seller.id)}
            />
          ) : (
            <p className="text-body-sm text-muted-foreground">{t('status.readOnly')}</p>
          )}
          <div>
            <h4 className="text-label">{t('history.title')}</h4>
            {history.length === 0 ? (
              <p className="mt-2 text-body-sm text-muted-foreground">{t('history.empty')}</p>
            ) : (
              <ol className="mt-2 divide-y">
                {history.map((change) => (
                  <li key={change.at} className="space-y-1 py-3 text-body-sm">
                    <p>
                      {t('history.change', {
                        from: t(`statuses.${change.fromStatus}`),
                        to: t(`statuses.${change.toStatus}`),
                      })}
                    </p>
                    <p className="text-caption text-muted-foreground">
                      {t(`history.sources.${change.source}`)} ·{' '}
                      {format.dateTime(new Date(change.at), 'long')}
                    </p>
                    {change.reason !== null && (
                      <p dir="auto" className="text-body-sm">
                        {change.reason}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('score.title')}</CardTitle>
          <CardDescription>{t('score.intro')}</CardDescription>
        </CardHeader>
        <CardContent>
          {editable ? (
            <ScoreForm
              score={seller.score}
              version={seller.version}
              action={setSellerScore.bind(null, locale, seller.id)}
            />
          ) : (
            <p className="text-body">{format.number(seller.score, 'integer')}</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('zones.title')}</CardTitle>
          <CardDescription>{editable ? t('zones.intro') : tAdmin('readOnly')}</CardDescription>
        </CardHeader>
        <CardContent>
          <DeliveryZonesForm
            regions={regions}
            zones={zonesOf(seller.deliveryZones)}
            version={seller.version}
            action={replaceDeliveryZones.bind(null, locale, seller.id)}
            readOnly={!editable || seller.status === 'closed'}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('payments.title')}</CardTitle>
          <CardDescription>{editable ? t('payments.intro') : tAdmin('readOnly')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-body">
            {methods.instapay.address === null ? (
              t('payments.instapayOff')
            ) : (
              <>
                {t('payments.instapayOn')}{' '}
                <span dir="ltr" className="font-medium">
                  {methods.instapay.address}
                </span>
              </>
            )}
          </p>
          {editable && seller.status !== 'closed' && (
            <InstapayForm
              address={methods.instapay.address}
              version={methods.instapay.version}
              action={setSellerInstapay.bind(null, locale, seller.id)}
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('profile.title')}</CardTitle>
          <CardDescription>{editable ? t('profile.intro') : tAdmin('readOnly')}</CardDescription>
        </CardHeader>
        <CardContent>
          <SellerForm
            regions={regions}
            seller={{ ...sellerValuesOf(seller), version: seller.version }}
            action={saveSeller.bind(null, locale, seller.id)}
            readOnly={!editable || seller.status === 'closed'}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('team.title')}</CardTitle>
          <CardDescription>{t('team.intro')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {members.length === 0 ? (
            <p className="text-body-sm text-muted-foreground">{t('team.empty')}</p>
          ) : (
            <ul className="divide-y">
              {members.map((member) => (
                <li
                  key={member.userId}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                >
                  <div>
                    <p className="text-body">{member.name ?? tAdmin('unknownUser')}</p>
                    <p className="text-caption text-muted-foreground">
                      {t('team.joined', {
                        date: format.dateTime(new Date(member.joinedAt), 'short'),
                      })}
                    </p>
                  </div>
                  <Badge variant={member.role === 'owner' ? 'outline' : 'neutral'}>
                    {roles(member.role)}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
          {editable && seller.status !== 'closed' && (
            <div className="space-y-3 border-t pt-6">
              <div>
                <h4 className="text-label">{t('invites.title')}</h4>
                <p className="text-caption text-muted-foreground">{t('invites.intro')}</p>
              </div>
              <SellerInviteForm action={inviteSellerMember.bind(null, locale, seller.id)} />
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}
