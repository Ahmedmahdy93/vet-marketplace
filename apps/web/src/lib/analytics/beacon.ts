/** The anonymous product-view counter (architecture doc, "Analytics"), on the site's own host. */
export const PRODUCT_VIEW_PATH = '/v1/product-views';

/**
 * Counts one view of a product page. Needs no consent: it carries the product id only, sends no
 * cookies (`credentials: 'omit'`) and the server keeps nothing about the visitor. A failure is
 * ignored; the page never waits for it.
 */
export function sendProductView(productId: string): void {
  void fetch(PRODUCT_VIEW_PATH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ productId }),
    credentials: 'omit',
    keepalive: true,
  }).catch(() => undefined);
}
