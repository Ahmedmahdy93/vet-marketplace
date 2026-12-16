import { useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import type { ProductSummary } from '@/lib/catalog/public';
import type { OfferSummary } from '@/lib/search/params';
import { ProductCard } from './product-card';

interface ProductGridProps {
  products: readonly (ProductSummary & { offers?: OfferSummary })[];
  /** The buyer's governorate's name, when chosen. */
  region?: string | undefined;
  /** The next page, when the list pages by cursor. */
  nextHref?: string | undefined;
  /** The first card's place in the whole list of results (page 2 of 24 a page starts at 25). */
  firstPosition?: number | undefined;
}

/** A page of products, two to four across. */
export function ProductGrid({ products, region, nextHref, firstPosition }: ProductGridProps) {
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
        {products.map((product, index) => (
          <ProductCard
            key={product.id}
            product={product}
            offers={product.offers}
            region={region}
            position={firstPosition === undefined ? undefined : firstPosition + index}
          />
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
