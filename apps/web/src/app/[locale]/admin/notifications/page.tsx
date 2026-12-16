import { BellOff, BellRing } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { requireStaff } from '@/lib/admin/server';
import { notificationsPath, TEMPLATE_KEY_WORDS, templatePath } from '@/lib/notifications/forms';
import { loadTemplates } from '@/lib/notifications/server';

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.notifications.templates' });
  return { title: t('title') };
}

/** Every message the platform can send: whether it goes out, through what, and in which languages. */
export default async function TemplatesPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const [claims, templates, t, tAdmin, format] = await Promise.all([
    requireStaff(locale, notificationsPath()),
    loadTemplates(locale),
    getTranslations('admin.notifications'),
    getTranslations('admin'),
    getFormatter(),
  ]);

  return (
    <>
      <div>
        <h2 className="text-h2">{t('templates.title')}</h2>
        <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">
          {t('templates.intro')}
        </p>
        {!isAdmin(claims.roles) && (
          <p className="mt-1 text-body-sm text-muted-foreground">{tAdmin('readOnly')}</p>
        )}
      </div>
      <ul className="divide-y rounded-xl border bg-card">
        {templates.map((template) => (
          <li
            key={template.key}
            className="flex flex-wrap items-center justify-between gap-3 p-4 text-card-foreground"
          >
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Link href={templatePath(template.key)} className="text-title hover:underline">
                  {t(`templates.names.${TEMPLATE_KEY_WORDS[template.key]}`)}
                </Link>
                <Badge variant={template.enabled ? 'success' : 'neutral'}>
                  {template.enabled ? (
                    <BellRing aria-hidden="true" className="me-1 size-3" />
                  ) : (
                    <BellOff aria-hidden="true" className="me-1 size-3" />
                  )}
                  {t(template.enabled ? 'templates.enabled' : 'templates.disabled')}
                </Badge>
              </div>
              <p dir="auto" className="text-body-sm text-muted-foreground">
                {template.description}
              </p>
              <p className="text-caption text-muted-foreground">
                {template.channels.length === 0
                  ? t('templates.noChannels')
                  : template.channels.map((channel) => t(`channels.${channel}`)).join(' · ')}
                {' · '}
                {t('templates.languages', {
                  languages: Object.keys(template.translations).join(', '),
                })}
                {' · '}
                {t('templates.updatedOn', {
                  date: format.dateTime(new Date(template.updatedAt), 'short'),
                })}
              </p>
            </div>
            <Link
              href={templatePath(template.key)}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              {t('templates.open')}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
