'use client';

import { useEffect } from 'react';
import { sendProductView } from '@/lib/analytics/beacon';
import { track } from '@/lib/analytics/client';

/**
 * A product page's view: the anonymous counter, always, and `product_viewed` for PostHog once the
 * visitor accepted analytics. Renders nothing.
 */
export function ProductView({ productId }: { productId: string }) {
  useEffect(() => {
    sendProductView(productId);
    track('product_viewed', { product_id: productId });
  }, [productId]);
  return null;
}
