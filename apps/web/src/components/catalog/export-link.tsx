import { Download } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import { DownloadLink } from './download-link';

/** Downloads the list as a CSV file through the web app's export route. */
export function ExportLink({ href }: { href: string }) {
  const t = useTranslations('admin.catalog.exports');
  return (
    <DownloadLink href={href} className={buttonVariants({ variant: 'outline' })}>
      <Download aria-hidden="true" />
      {t('button')}
    </DownloadLink>
  );
}
