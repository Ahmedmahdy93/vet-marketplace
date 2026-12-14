import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { type ListingParams, pageNumbers, withPage } from '@/lib/search/params';
import { cn } from '@/lib/utils';

interface PaginationProps {
  path: string;
  params: ListingParams;
  pageCount: number;
}

/** Numbered pages of a product list; nothing for a single page. */
export function Pagination({ path, params, pageCount }: PaginationProps) {
  const t = useTranslations('search.pagination');
  const format = useFormatter();
  const numbers = pageNumbers(params.page, pageCount);
  if (numbers.length === 0) return null;
  const arrow = 'size-4 rtl:-scale-x-100';
  return (
    <nav aria-label={t('label')} className="mt-8 flex flex-wrap items-center justify-center gap-1">
      {params.page > 1 && (
        <Link
          href={withPage(path, params, params.page - 1)}
          rel="prev"
          className={buttonVariants({ variant: 'ghost', size: 'sm' })}
        >
          <ChevronLeft aria-hidden="true" className={arrow} />
          {t('previous')}
        </Link>
      )}
      <ol className="flex items-center gap-1">
        {numbers.map((n, index) =>
          n === null ? (
            <li
              key={`gap-${String(index)}`}
              aria-hidden="true"
              className="px-1 text-muted-foreground"
            >
              …
            </li>
          ) : (
            <li key={n}>
              {n === params.page ? (
                <span
                  aria-current="page"
                  aria-label={t('current', {
                    n: format.number(n, 'integer'),
                    count: format.number(pageCount, 'integer'),
                  })}
                  className={cn(buttonVariants({ size: 'sm' }), 'min-w-9')}
                >
                  {format.number(n, 'integer')}
                </span>
              ) : (
                <Link
                  href={withPage(path, params, n)}
                  aria-label={t('page', { n: format.number(n, 'integer') })}
                  className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'min-w-9')}
                >
                  {format.number(n, 'integer')}
                </Link>
              )}
            </li>
          ),
        )}
      </ol>
      {params.page < pageCount && (
        <Link
          href={withPage(path, params, params.page + 1)}
          rel="next"
          className={buttonVariants({ variant: 'ghost', size: 'sm' })}
        >
          {t('next')}
          <ChevronRight aria-hidden="true" className={arrow} />
        </Link>
      )}
    </nav>
  );
}
