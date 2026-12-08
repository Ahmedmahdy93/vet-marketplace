import { ChevronRight } from 'lucide-react';
import { Link } from '@/i18n/navigation';

export interface BreadcrumbItem {
  readonly name: string;
  /** Absent on the current page. */
  readonly href?: string;
}

/** Where the page sits in the catalog; the last item is the page itself. */
export function Breadcrumbs({ items, label }: { items: readonly BreadcrumbItem[]; label: string }) {
  return (
    <nav aria-label={label}>
      <ol className="flex flex-wrap items-center gap-1 text-body-sm text-muted-foreground">
        {items.map((item, index) => {
          const last = index === items.length - 1;
          return (
            <li key={`${String(index)}-${item.name}`} className="flex items-center gap-1">
              {index > 0 && (
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:-scale-x-100" />
              )}
              {item.href !== undefined && !last ? (
                <Link href={item.href} className="hover:text-foreground hover:underline">
                  {item.name}
                </Link>
              ) : (
                <span
                  aria-current={last ? 'page' : undefined}
                  className={last ? 'text-foreground' : ''}
                >
                  {item.name}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
