import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MAX_QUERY_LENGTH } from '@/lib/search/params';
import { cn } from '@/lib/utils';

interface SearchBoxProps {
  /** The search page's address with its locale prefix: a plain GET form, no script needed. */
  action: string;
  q?: string | undefined;
  size?: 'default' | 'lg';
  className?: string | undefined;
}

/** The words a buyer types, sent to the search page as `?q=`. */
export function SearchBox({ action, q, size = 'default', className }: SearchBoxProps) {
  const t = useTranslations('search');
  const id = useId();
  return (
    <form
      role="search"
      action={action}
      method="get"
      className={cn('relative flex w-full', className)}
    >
      <label htmlFor={id} className="sr-only">
        {t('title')}
      </label>
      <Input
        id={id}
        type="search"
        name="q"
        defaultValue={q}
        placeholder={t('placeholder')}
        maxLength={MAX_QUERY_LENGTH}
        autoComplete="off"
        enterKeyHint="search"
        className={cn('pe-11', size === 'lg' ? 'h-13 text-body-lg' : 'h-9 text-body-sm')}
      />
      <Button
        type="submit"
        variant="ghost"
        size="icon-sm"
        aria-label={t('submit')}
        className="absolute end-0.5 top-1/2 -translate-y-1/2"
      >
        <Search aria-hidden="true" />
      </Button>
    </form>
  );
}
