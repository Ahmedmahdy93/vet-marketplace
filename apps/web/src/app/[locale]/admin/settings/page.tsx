import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { SettingsForm } from '@/components/admin/settings-form';
import { DetailItem } from '@/components/detail-item';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';
import { updateSettings } from '@/lib/admin/actions';
import { adminPath, isAdmin } from '@/lib/admin/forms';
import { loadSettings, loadUserNames, requireStaff } from '@/lib/admin/server';

interface PageProps {
  params: Promise<{ locale: string }>;
}

const PATH = adminPath('/settings');

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.settings' });
  return { title: t('title') };
}

export default async function SettingsPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const [claims, settings, t, format] = await Promise.all([
    requireStaff(locale, PATH),
    loadSettings(locale),
    getTranslations('admin'),
    getFormatter(),
  ]);
  const names = await loadUserNames(
    locale,
    settings.updatedBy === null ? [] : [settings.updatedBy],
  );
  const count = (value: number) => ({ count: value, n: format.number(value, 'integer') });
  const lastChange =
    settings.updatedBy === null
      ? t('settings.neverChanged')
      : t('settings.changedBy', {
          name: names.get(settings.updatedBy) ?? t('unknownUser'),
          date: format.dateTime(new Date(settings.updatedAt), 'long'),
        });

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{t('settings.title')}</CardTitle>
          <CardDescription>{t('settings.intro')}</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            <DetailItem label={t('settings.fields.defaultCommissionPercent')} ltr>
              {t('settings.percent', { value: settings.defaultCommissionPercent })}
            </DetailItem>
            <DetailItem label={t('settings.fields.promoMonths')}>
              {t('settings.months', count(settings.promoMonths))}
            </DetailItem>
            <DetailItem label={t('settings.fields.claimWindowDays')}>
              {t('settings.days', count(settings.claimWindowDays))}
            </DetailItem>
            <DetailItem label={t('settings.fields.settlementGraceDays')}>
              {t('settings.days', count(settings.settlementGraceDays))}
            </DetailItem>
            <DetailItem label={t('settings.fields.orderAcceptHours')}>
              {t('settings.hours', count(settings.orderAcceptHours))}
            </DetailItem>
            <DetailItem label={t('settings.fields.settlementDueDays')}>
              {t('settings.days', count(settings.settlementDueDays))}
            </DetailItem>
            <DetailItem label={t('settings.lastChanged')}>{lastChange}</DetailItem>
          </dl>
        </CardContent>
      </Card>
      {isAdmin(claims.roles) ? (
        <Card>
          <CardHeader>
            <CardTitle>{t('settings.edit')}</CardTitle>
            <CardDescription>{t('settings.editIntro')}</CardDescription>
          </CardHeader>
          <CardContent>
            <SettingsForm
              action={updateSettings.bind(null, locale)}
              settings={{
                defaultCommissionPercent: settings.defaultCommissionPercent,
                promoMonths: String(settings.promoMonths),
                claimWindowDays: String(settings.claimWindowDays),
                settlementGraceDays: String(settings.settlementGraceDays),
                orderAcceptHours: String(settings.orderAcceptHours),
                settlementDueDays: String(settings.settlementDueDays),
                version: settings.version,
              }}
            />
          </CardContent>
        </Card>
      ) : (
        <p className="text-body-sm text-muted-foreground">{t('readOnly')}</p>
      )}
    </>
  );
}
