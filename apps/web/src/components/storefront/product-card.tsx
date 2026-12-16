import { ImageOff } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { Link } from '@/i18n/navigation';
import { type ProductSummary, publicProductPath } from '@/lib/catalog/public';
import { price } from '@/lib/money';
import type { OfferSummary } from '@/lib/search/params';

interface ProductCardProps {
  product: ProductSummary;
  /** From the search API: how many offers pass and the lowest price; absent on lists without offers. */
  offers?: OfferSummary | undefined;
  /** The buyer's governorate's name, when chosen, for the "not delivered there" line. */
  region?: string | undefined;
  /** Its place in a list of results, counted from 1 across pages, for search analytics. */
  position?: number | undefined;
}

/** One product in a grid: image, brand, name, pack size and, when known, the best price. */
export function ProductCard({ product, offers, region, position }: ProductCardProps) {
  const t = useTranslations('catalog.product');
  const o = useTranslations('offers');
  const locale = useLocale();
  const format = useFormatter();
  return (
    <li className="group min-w-0">
      <Link
        href={publicProductPath(product.slug)}
        data-product-id={product.id}
        data-position={position}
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
          {offers !== undefined && (
            <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-2">
              {offers.count > 0 && offers.fromPrice !== null ? (
                <>
                  <p className="text-title text-foreground">
                    <bdi>{o('from', { price: price(offers.fromPrice, locale) })}</bdi>
                  </p>
                  <p className="text-caption text-muted-foreground">
                    {o('sellers', {
                      count: offers.count,
                      n: format.number(offers.count, 'integer'),
                    })}
                  </p>
                  {!offers.inStock && <Badge variant="warning">{o('outOfStock')}</Badge>}
                </>
              ) : (
                <p className="text-body-sm text-muted-foreground">
                  {region === undefined ? o('noOffers') : o('unavailableIn', { region })}
                </p>
              )}
            </div>
          )}
        </div>
      </Link>
    </li>
  );
}
