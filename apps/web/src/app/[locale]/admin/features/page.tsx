import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { ActionButton } from '@/components/forms/action-button';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';
import { setFeature } from '@/lib/admin/actions';
import { adminPath, isAdmin } from '@/lib/admin/forms';
import { loadFeatures, loadUserNames, requireStaff } from '@/lib/admin/server';

interface PageProps {
  params: Promise<{ locale: string }>;
}

const PATH = adminPath('/features');

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.features' });
  return { title: t('title') };
}

export default async function FeaturesPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const [claims, switches, t, format] = await Promise.all([
    requireStaff(locale, PATH),
    loadFeatures(locale),
    getTranslations('admin'),
    getFormatter(),
  ]);
  const names = await loadUserNames(
    locale,
    switches.flatMap((item) => (item.updatedBy === null ? [] : [item.updatedBy])),
  );
  const admin = isAdmin(claims.roles);

  return (
    <>
      <div>
        <h2 className="text-h2">{t('features.title')}</h2>
        <p className="mt-1 text-body-sm text-muted-foreground">{t('features.intro')}</p>
      </div>
      <ul className="space-y-4">
        {switches.map((item) => {
          const name = t(`features.keys.${item.key}.title`);
          return (
            <li key={item.key}>
              <Card>
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle>{name}</CardTitle>
                    <Badge variant={item.enabled ? 'success' : 'neutral'}>
                      {t(item.enabled ? 'features.on' : 'features.off')}
                    </Badge>
                  </div>
                  <CardDescription>{t(`features.keys.${item.key}.description`)}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-1 text-body-sm text-muted-foreground">
                  <p>
                    {item.updatedBy === null
                      ? t('features.untouched')
                      : t('features.changedBy', {
                          name: names.get(item.updatedBy) ?? t('unknownUser'),
                          date: format.dateTime(new Date(item.updatedAt), 'long'),
                        })}
                  </p>
                  <p dir="ltr" className="text-code text-start">
                    {item.key}
                  </p>
                </CardContent>
                {admin && (
                  <CardFooter>
                    <ActionButton
                      action={setFeature.bind(null, locale, item.key, !item.enabled)}
                      variant={item.enabled ? 'outline' : 'default'}
                      size="sm"
                      confirmMessage={t(
                        item.enabled ? 'features.confirmOff' : 'features.confirmOn',
                        {
                          name,
                        },
                      )}
                    >
                      {t(item.enabled ? 'features.turnOff' : 'features.turnOn')}
                    </ActionButton>
                  </CardFooter>
                )}
              </Card>
            </li>
          );
        })}
      </ul>
      {!admin && <p className="text-body-sm text-muted-foreground">{t('readOnly')}</p>}
    </>
  );
}
