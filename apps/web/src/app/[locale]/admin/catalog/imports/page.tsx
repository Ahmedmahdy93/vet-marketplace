import { Download } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { DownloadLink } from '@/components/catalog/download-link';
import { ImportForm } from '@/components/catalog/import-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';
import { isAdmin } from '@/lib/admin/forms';
import { requireStaff } from '@/lib/admin/server';
import { requestImportUpload, runImport } from '@/lib/catalog/actions';
import { loadImportColumns } from '@/lib/catalog/server';
import {
  IMPORT_TARGETS,
  importsPath,
  MAX_IMPORT_ROWS,
  TARGET_KEYS,
  templateHref,
} from '@/lib/catalog/csv';

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'admin.catalog.imports' });
  return { title: t('title') };
}

/** Admins load or update the catalog from CSV files: templates to fill in, a check run, then the real one. */
export default async function ImportsPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const [claims, t] = await Promise.all([
    requireStaff(locale, importsPath()),
    getTranslations('admin.catalog.imports'),
  ]);
  if (!isAdmin(claims.roles)) notFound();
  const columns = await loadImportColumns(locale);

  return (
    <>
      <div>
        <h2 className="text-h2">{t('title')}</h2>
        <p className="mt-1 text-body-sm text-muted-foreground">{t('intro')}</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{t('how.title')}</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="list-decimal space-y-2 ps-5 text-body-sm">
            <li>{t('how.terms')}</li>
            <li>{t('how.template')}</li>
            <li>{t('how.validate')}</li>
            <li>{t('how.apply', { max: String(MAX_IMPORT_ROWS) })}</li>
          </ol>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t('templates.title')}</CardTitle>
          <CardDescription>{t('templates.intro')}</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-wrap gap-2">
            {IMPORT_TARGETS.map((target) => (
              <li key={target}>
                <DownloadLink
                  href={templateHref(target)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-label hover:bg-accent"
                >
                  <Download aria-hidden="true" className="size-4" />
                  {t(`targets.${TARGET_KEYS[target]}`)}
                </DownloadLink>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t('form.title')}</CardTitle>
          <CardDescription>{t('form.intro')}</CardDescription>
        </CardHeader>
        <CardContent>
          <ImportForm
            request={requestImportUpload.bind(null, locale)}
            run={runImport.bind(null, locale)}
            columns={columns}
          />
        </CardContent>
      </Card>
    </>
  );
}
