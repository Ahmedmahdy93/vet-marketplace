import { ArrowLeftRight, EyeOff, Merge } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { ActionButton } from '@/components/forms/action-button';
import { Badge } from '@/components/ui/badge';
import { Link } from '@/i18n/navigation';
import { productsPath } from '@/lib/catalog/forms';
import {
  type DuplicatePair,
  type DuplicateProduct,
  packOf,
  reasonKey,
  scorePercent,
} from '@/lib/catalog/ops';
import type { FormStatus } from '@/lib/forms';

interface DuplicatePairCardProps {
  pair: DuplicatePair;
  /** Names of the categories and brands, in the page's language. */
  categoryNames: ReadonlyMap<string, string>;
  brandNames: ReadonlyMap<string, string>;
  /** Administrators decide; operations staff look. */
  editable: boolean;
  dismiss: () => Promise<FormStatus>;
  /** Folds `duplicate` into `survivor`. */
  merge: (survivor: DuplicateProduct, duplicate: DuplicateProduct) => () => Promise<FormStatus>;
}

function ProductSide({
  product,
  categoryNames,
  brandNames,
}: {
  product: DuplicateProduct;
  categoryNames: ReadonlyMap<string, string>;
  brandNames: ReadonlyMap<string, string>;
}) {
  const t = useTranslations('admin.duplicates');
  const tStatus = useTranslations('admin.catalog.products.statuses');
  const format = useFormatter();
  const facts = [
    product.brandId === null ? undefined : brandNames.get(product.brandId),
    packOf(product) === '' ? undefined : packOf(product),
    categoryNames.get(product.categoryId),
  ].filter((fact): fact is string => fact !== undefined && fact !== '');
  return (
    <div className="flex min-w-0 gap-3">
      {product.image === null ? (
        <div aria-hidden="true" className="size-16 shrink-0 rounded-md bg-muted" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- the bucket's own address, sized by the box
        <img src={product.image} alt="" className="size-16 shrink-0 rounded-md object-cover" />
      )}
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={productsPath(`/${product.id}`)}
            dir="auto"
            lang={product.language}
            className="text-title hover:underline"
          >
            {product.name}
          </Link>
          <Badge variant={product.status === 'published' ? 'success' : 'neutral'}>
            {tStatus(product.status)}
          </Badge>
        </div>
        <p className="text-body-sm text-muted-foreground">
          {facts.length === 0 ? t('noFacts') : facts.join(' · ')}
        </p>
        <p className="text-caption text-muted-foreground">
          {product.barcode !== null && (
            <>
              <span dir="ltr" className="text-code">
                {product.barcode}
              </span>{' '}
              ·{' '}
            </>
          )}
          {t('createdOn', { date: format.dateTime(new Date(product.createdAt), 'short') })}
        </p>
      </div>
    </div>
  );
}

/** Two lookalike products with why the finder paired them, and what to do about it. */
export function DuplicatePairCard({
  pair,
  categoryNames,
  brandNames,
  editable,
  dismiss,
  merge,
}: DuplicatePairCardProps) {
  const t = useTranslations('admin.duplicates');
  const percent = scorePercent(pair.score);
  const mergeConfirm = (survivor: DuplicateProduct, duplicate: DuplicateProduct) =>
    t('mergeConfirm', { duplicate: duplicate.name, survivor: survivor.name });
  return (
    <li className="space-y-4 rounded-xl border bg-card p-4 text-card-foreground">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={percent >= 80 ? 'destructive' : percent >= 60 ? 'warning' : 'neutral'}>
          {t('score', { percent })}
        </Badge>
        {pair.reasons.map((reason) => {
          const key = reasonKey(reason);
          return (
            <span key={reason} className="text-caption text-muted-foreground">
              {key === undefined ? <span dir="ltr">{reason}</span> : t(`reasons.${key}`)}
            </span>
          );
        })}
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_auto_1fr] lg:items-center">
        <ProductSide product={pair.product} categoryNames={categoryNames} brandNames={brandNames} />
        <ArrowLeftRight
          aria-hidden="true"
          className="hidden size-5 text-muted-foreground lg:block"
        />
        <ProductSide product={pair.other} categoryNames={categoryNames} brandNames={brandNames} />
      </div>
      {editable && (
        <div className="flex flex-wrap gap-2 border-t pt-4">
          <ActionButton
            action={merge(pair.product, pair.other)}
            variant="outline"
            size="sm"
            confirmMessage={mergeConfirm(pair.product, pair.other)}
          >
            <Merge aria-hidden="true" />
            {t('mergeInto', { name: pair.product.name })}
          </ActionButton>
          <ActionButton
            action={merge(pair.other, pair.product)}
            variant="outline"
            size="sm"
            confirmMessage={mergeConfirm(pair.other, pair.product)}
          >
            <Merge aria-hidden="true" />
            {t('mergeInto', { name: pair.other.name })}
          </ActionButton>
          <ActionButton action={dismiss} variant="ghost" size="sm">
            <EyeOff aria-hidden="true" />
            {t('dismiss')}
          </ActionButton>
        </div>
      )}
    </li>
  );
}
