'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Link } from '@/i18n/navigation';
import {
  DEFAULT_MIN_SCORE,
  type DuplicateFilter,
  duplicatesPath,
  MIN_SCORE_CHOICES,
  scorePercent,
} from '@/lib/catalog/ops';

/** A GET form: the filters live in the URL, so a filtered list can be shared and paged. */
export function DuplicateFilterForm({ filter }: { filter: DuplicateFilter }) {
  const t = useTranslations('admin.duplicates.filters');
  const locale = useLocale();
  const minScore = filter.minScore ?? DEFAULT_MIN_SCORE;
  const choices = MIN_SCORE_CHOICES.includes(minScore as (typeof MIN_SCORE_CHOICES)[number])
    ? MIN_SCORE_CHOICES
    : [...MIN_SCORE_CHOICES, minScore].sort((a, b) => a - b);
  return (
    <form
      method="get"
      action={`/${locale}${duplicatesPath()}`}
      className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="duplicate-score" className="text-label">
          {t('minScore')}
        </label>
        <NativeSelect id="duplicate-score" name="minScore" defaultValue={String(minScore)}>
          {choices.map((score) => (
            <option key={score} value={String(score)}>
              {t('atLeast', { percent: scorePercent(score) })}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="duplicate-product" className="text-label">
          {t('productId')}
        </label>
        <Input
          id="duplicate-product"
          name="productId"
          defaultValue={filter.productId ?? ''}
          dir="ltr"
          maxLength={36}
          autoComplete="off"
        />
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Button type="submit" variant="outline" size="sm">
          {t('apply')}
        </Button>
        <Link href={duplicatesPath()} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          {t('clear')}
        </Link>
      </div>
    </form>
  );
}
