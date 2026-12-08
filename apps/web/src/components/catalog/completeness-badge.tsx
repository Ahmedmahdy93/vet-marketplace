import { useFormatter, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import type { CatalogProduct, CatalogTerm } from '@/lib/catalog/forms';
import { completenessOf } from '@/lib/catalog/forms';

/** Published, ready, or how many gaps stand between a product and the storefront. */
export function ProductCompletenessBadge({
  product,
}: {
  product: Pick<CatalogProduct, 'status' | 'publishGaps' | 'deletedAt'>;
}) {
  const t = useTranslations('admin.catalog.completeness');
  const format = useFormatter();
  if (product.deletedAt !== null) return <Badge variant="destructive">{t('deleted')}</Badge>;
  const completeness = completenessOf(product);
  if (completeness === 'published') return <Badge variant="success">{t('published')}</Badge>;
  if (completeness === 'ready') return <Badge variant="outline">{t('ready')}</Badge>;
  const count = product.publishGaps.length;
  return (
    <Badge variant="warning">
      {t('incomplete', { count, n: format.number(count, 'integer') })}
    </Badge>
  );
}

/** Whether a term has text in every language products need to be published in. */
export function TermCompletenessBadge({
  term,
}: {
  term: Pick<CatalogTerm, 'missingLanguages' | 'deletedAt'>;
}) {
  const t = useTranslations('admin.catalog.completeness');
  const format = useFormatter();
  if (term.deletedAt !== null) return <Badge variant="destructive">{t('deleted')}</Badge>;
  const count = term.missingLanguages.length;
  if (count === 0) return <Badge variant="success">{t('complete')}</Badge>;
  return (
    <Badge variant="warning">{t('missing', { count, n: format.number(count, 'integer') })}</Badge>
  );
}
