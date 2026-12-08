import { CircleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { fallbackMessageKey } from '@/lib/api/problem';

/** Shown when the export route sent the person back with the status it got from the API. */
export function ExportFailed({ status }: { status: string | string[] | undefined }) {
  const t = useTranslations();
  const code = typeof status === 'string' ? Number(status) : Number.NaN;
  if (!Number.isInteger(code)) return null;
  return (
    <Alert variant="destructive" icon={<CircleAlert />}>
      <AlertDescription>
        {t('admin.catalog.exports.failed')}{' '}
        {t(`errors.api.${fallbackMessageKey({ status: code, code: `http.${String(code)}` })}`)}
      </AlertDescription>
    </Alert>
  );
}
