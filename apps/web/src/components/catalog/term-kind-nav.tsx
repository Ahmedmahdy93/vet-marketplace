'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { KIND_KEYS, TERM_KINDS, type TermKind, termsPath } from '@/lib/catalog/forms';
import { cn } from '@/lib/utils';

/** One tab per kind of term. */
export function TermKindNav({ current }: { current: TermKind }) {
  const t = useTranslations('admin.catalog.terms');
  return (
    <nav aria-label={t('kindsLabel')} className="-mx-4 overflow-x-auto px-4">
      <ul className="flex gap-1 border-b">
        {TERM_KINDS.map((kind) => (
          <li key={kind}>
            <Link
              href={termsPath(kind)}
              aria-current={kind === current ? 'page' : undefined}
              className={cn(
                'inline-flex h-11 items-center border-b-2 px-3 text-label whitespace-nowrap transition-colors',
                kind === current
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {t(`kinds.${KIND_KEYS[kind]}`)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
