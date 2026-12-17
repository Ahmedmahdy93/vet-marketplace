import { Download } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { DownloadLink } from '@/components/catalog/download-link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { ImportOutcome } from '@/lib/csv-import';
import type { OfferImportResult } from '@/lib/seller/forms';
import type { UploadRequest } from '@/lib/uploads/request';
import { OfferImportForm } from './offer-import-form';

interface OfferFileSectionProps {
  /** The export route's link to the header alone. */
  templateHref: string;
  /** The export route's link to the store's current offers. */
  exportHref: string;
  /** Asks the API for a signed upload policy; bound to the page's locale. */
  request: (contentType: string, sizeBytes: number) => Promise<UploadRequest>;
  /** Runs the import of the uploaded file; bound to the page's locale and store. */
  run: (uploadKey: string, mode: string) => Promise<ImportOutcome<OfferImportResult>>;
}

const HOW = ['template', 'fill', 'validate', 'apply'] as const;

/**
 * A store's offers as a spreadsheet: how the file works, the template and the current offers to
 * download, then the check run and the real one. The store's team and administrators share it;
 * each page binds its own routes and actions.
 */
export function OfferFileSection({
  templateHref,
  exportHref,
  request,
  run,
}: OfferFileSectionProps) {
  const t = useTranslations('seller.offers.imports');
  const files = [
    { key: 'template', href: templateHref },
    { key: 'export', href: exportHref },
  ] as const;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{t('how.title')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <ol className="list-decimal space-y-2 ps-5 text-body-sm">
            {HOW.map((step) => (
              <li key={step}>{t(`how.${step}`)}</li>
            ))}
          </ol>
          <ul className="flex flex-wrap gap-2">
            {files.map((file) => (
              <li key={file.key}>
                <DownloadLink
                  href={file.href}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-label hover:bg-accent"
                >
                  <Download aria-hidden="true" className="size-4" />
                  {t(`files.${file.key}`)}
                </DownloadLink>
              </li>
            ))}
          </ul>
          <p className="text-caption text-muted-foreground">{t('columns')}</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t('form.title')}</CardTitle>
          <CardDescription>{t('form.intro')}</CardDescription>
        </CardHeader>
        <CardContent>
          <OfferImportForm request={request} run={run} />
        </CardContent>
      </Card>
    </>
  );
}
