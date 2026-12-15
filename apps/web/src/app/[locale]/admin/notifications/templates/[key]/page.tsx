import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { PreviewForm } from '@/components/notifications/preview-form';
import { TemplateForm } from '@/components/notifications/template-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { requireStaff } from '@/lib/admin/server';
import { languageOrder } from '@/lib/catalog/forms';
import { orderedLanguages } from '@/lib/catalog/options';
import { loadLanguages } from '@/lib/catalog/server';
import { previewTemplate, saveTemplate } from '@/lib/notifications/actions';
import {
  editorLanguages,
  isTemplateKey,
  notificationsPath,
  TEMPLATE_KEY_WORDS,
  templatePath,
} from '@/lib/notifications/forms';
import { loadTemplate } from '@/lib/notifications/server';

interface PageProps {
  params: Promise<{ locale: string; key: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const { key } = await params;
  const t = await getTranslations({ locale, namespace: 'admin.notifications.templates' });
  return { title: isTemplateKey(key) ? t(`names.${TEMPLATE_KEY_WORDS[key]}`) : t('title') };
}

/** One template: its settings and words, and a preview of what a person would read. */
export default async function TemplatePage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { key } = await params;
  if (!isTemplateKey(key)) notFound();
  const [claims, template, languages, t] = await Promise.all([
    requireStaff(locale, templatePath(key)),
    loadTemplate(locale, key),
    loadLanguages(locale),
    getTranslations('admin.notifications.templates'),
  ]);
  const order = editorLanguages(template, languageOrder(locale, languages));
  const columns = order.map(
    (code) =>
      languages.find((language) => language.code === code) ?? {
        code,
        nativeName: code,
        direction: code === 'ar' ? ('rtl' as const) : ('ltr' as const),
        isDefault: false,
        requiredForPublish: false,
      },
  );
  const withText = orderedLanguages(columns, Object.keys(template.translations));

  return (
    <>
      <div>
        <Link href={notificationsPath()} className="text-label text-primary hover:underline">
          {t('title')}
        </Link>
        <h2 className="text-h2">{t(`names.${TEMPLATE_KEY_WORDS[template.key]}`)}</h2>
        <p dir="auto" className="mt-1 max-w-prose text-body-sm text-muted-foreground">
          {template.description}
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{t('form.title')}</CardTitle>
          <CardDescription>{t('form.intro')}</CardDescription>
        </CardHeader>
        <CardContent>
          <TemplateForm
            template={template}
            languages={columns}
            readOnly={!isAdmin(claims.roles)}
            action={saveTemplate.bind(null, locale, template.key, order)}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t('preview.title')}</CardTitle>
          <CardDescription>{t('preview.intro')}</CardDescription>
        </CardHeader>
        <CardContent>
          {withText.length === 0 ? (
            <p className="text-body-sm text-muted-foreground">{t('preview.noText')}</p>
          ) : (
            <PreviewForm
              languages={withText}
              params={template.params}
              action={previewTemplate.bind(null, locale, template.key, template.params)}
            />
          )}
        </CardContent>
      </Card>
    </>
  );
}
