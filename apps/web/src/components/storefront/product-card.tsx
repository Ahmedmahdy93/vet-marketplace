import { ImageOff } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { type ProductSummary, publicProductPath } from '@/lib/catalog/public';

/** One product in a grid: image, brand, name and pack size. Offers and prices come with the storefront. */
export function ProductCard({ product }: { product: ProductSummary }) {
  const t = useTranslations('catalog.product');
  const format = useFormatter();
  return (
    <li className="group min-w-0">
      <Link
        href={publicProductPath(product.slug)}
        className="flex h-full flex-col overflow-hidden rounded-xl border bg-card transition-colors hover:border-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <div className="flex aspect-square items-center justify-center bg-muted">
          {product.image === null ? (
            <ImageOff aria-hidden="true" className="size-10 text-muted-foreground" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- bucket hosts differ per environment
            <img src={product.image} alt="" loading="lazy" className="size-full object-contain" />
          )}
        </div>
        <div className="flex flex-1 flex-col gap-1 p-3">
          {product.brand !== null && (
            <p className="text-caption text-primary">{product.brand.name}</p>
          )}
          <p className="text-title group-hover:underline" lang={product.language}>
            {product.name}
          </p>
          {product.pack !== null && (
            <p className="text-body-sm text-muted-foreground">
              {t('pack', {
                quantity: format.number(product.pack.quantity, 'integer'),
                unit: product.pack.unitName,
              })}
            </p>
          )}
        </div>
      </Link>
    </li>
  );
}
