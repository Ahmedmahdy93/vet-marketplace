import { useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import type { ProductSummary } from '@/lib/catalog/public';
import { ProductCard } from './product-card';

interface ProductGridProps {
  products: readonly ProductSummary[];
  /** The next page, when there is one. */
  nextHref?: string | undefined;
}

/** A page of products, two to four across, with a link to the next page. */
export function ProductGrid({ products, nextHref }: ProductGridProps) {
  const t = useTranslations('catalog.products');
  if (products.length === 0) {
    return (
      <p className="rounded-lg border border-dashed p-6 text-center text-body-sm text-muted-foreground">
        {t('empty')}
      </p>
    );
  }
  return (
    <>
      <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
        {products.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </ul>
      {nextHref !== undefined && (
        <p className="mt-6">
          <Link href={nextHref} className={buttonVariants({ variant: 'outline' })}>
            {t('more')}
          </Link>
        </p>
      )}
    </>
  );
}
