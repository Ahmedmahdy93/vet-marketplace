import { useLocale } from 'next-intl';
import type { ComponentProps } from 'react';

type DownloadLinkProps = Omit<ComponentProps<'a'>, 'href'> & {
  /** The address inside the locale, such as `/admin/catalog/exports/products`. */
  href: string;
};

/**
 * A plain link to a route that answers a file. Next's `Link` is wrong for downloads: it fetches the
 * address as a page first and then treats it as the current one, so the next Server Action is sent
 * to the download route (405). A plain anchor downloads the file and leaves the page where it is.
 */
export function DownloadLink({ href, children, ...props }: DownloadLinkProps) {
  const locale = useLocale();
  return (
    <a href={`/${locale}${href}`} {...props}>
      {children}
    </a>
  );
}
