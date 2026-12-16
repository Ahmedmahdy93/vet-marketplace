import { Logger } from '@nestjs/common';
import type { StorageConfig } from '../../../shared/storage/config.js';
import type { ObjectStorage } from '../../../shared/storage/object-storage.js';
import type { ImageStorage, ImageUrls } from '../application/ports.js';

/**
 * Product images in the uploads bucket. A removal that fails to delete the object is logged,
 * not raised: the row is already gone, and an unlisted object is the lesser harm.
 */
export class ProductImageStorage implements ImageStorage {
  private readonly logger = new Logger(ProductImageStorage.name);

  constructor(private readonly storage: ObjectStorage) {}

  head(key: string): Promise<{ contentType: string | undefined; sizeBytes: number } | undefined> {
    return this.storage.head(key);
  }

  async delete(key: string): Promise<void> {
    try {
      await this.storage.delete(key);
    } catch (error) {
      this.logger.warn({ msg: 'product image object not deleted', key, err: error });
    }
  }

  write(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
    return this.storage.write(key, bytes, contentType);
  }
}

/**
 * Where an image is fetched from: `PUBLIC_FILES_URL` (the CDN in front of the bucket) once it is
 * set, else a signed link from the bucket, which works everywhere but is not cacheable.
 */
export class ProductImageUrls implements ImageUrls {
  private readonly base: string | undefined;

  constructor(
    config: StorageConfig,
    private readonly storage: ObjectStorage,
  ) {
    this.base = config.configured ? config.publicBaseUrl : undefined;
  }

  async url(storageKey: string): Promise<string> {
    if (this.base !== undefined) return `${this.base}/${storageKey}`;
    return (await this.storage.signedDownloadUrl(storageKey)).url;
  }
}
