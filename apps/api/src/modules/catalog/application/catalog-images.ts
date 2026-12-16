import type { ImageUrls } from './ports.js';

/**
 * Where a product image is fetched from, a public interface of the module: another module that
 * shows products (Search) binds a port of its own to this class and never builds a link itself,
 * so `PUBLIC_FILES_URL` and signed links stay Catalog's business.
 */
export class CatalogImages {
  constructor(private readonly urls: ImageUrls) {}

  url(storageKey: string): Promise<string> {
    return this.urls.url(storageKey);
  }
}
