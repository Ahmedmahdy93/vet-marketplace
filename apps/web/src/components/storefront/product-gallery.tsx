'use client';

import { ImageOff } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { cn } from '@/lib/utils';

interface ProductGalleryProps {
  images: readonly { readonly id: string; readonly url: string }[];
  name: string;
}

/** The main image with the others as thumbnails to switch to; a placeholder when there is none. */
export function ProductGallery({ images, name }: ProductGalleryProps) {
  const t = useTranslations('catalog.product');
  const format = useFormatter();
  const [index, setIndex] = useState(0);
  const current = images[index] ?? images[0];
  return (
    <div className="space-y-3">
      <div className="flex aspect-square items-center justify-center overflow-hidden rounded-xl border bg-muted">
        {current === undefined ? (
          <span className="flex flex-col items-center gap-2 text-muted-foreground">
            <ImageOff aria-hidden="true" className="size-12" />
            <span className="text-body-sm">{t('noImage')}</span>
          </span>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- bucket hosts differ per environment
          <img
            src={current.url}
            alt={t('imageAlt', { name, n: format.number(index + 1, 'integer') })}
            fetchPriority="high"
            className="size-full object-contain"
          />
        )}
      </div>
      {images.length > 1 && (
        <ul aria-label={t('images')} className="flex flex-wrap gap-2">
          {images.map((image, position) => (
            <li key={image.id}>
              <button
                type="button"
                aria-pressed={position === index}
                aria-label={t('showImage', { n: format.number(position + 1, 'integer') })}
                onClick={() => {
                  setIndex(position);
                }}
                className={cn(
                  'size-16 overflow-hidden rounded-md border bg-muted transition-colors',
                  position === index
                    ? 'border-primary ring-2 ring-primary/30'
                    : 'hover:border-foreground/40',
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- bucket hosts differ per environment */}
                <img src={image.url} alt="" loading="lazy" className="size-full object-contain" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
