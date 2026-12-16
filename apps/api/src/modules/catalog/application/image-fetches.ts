import { DomainError } from '@vet/contracts';
import { fetchedImageKey, ImageFetchError, isImageContentType } from '../domain/image-source.js';
import { MAX_PRODUCT_IMAGES } from '../domain/product.js';
import type {
  ImageFetch,
  ImageFetcher,
  ImageFetchesRepository,
  ImageFetchFilter,
  ImageStorage,
  ProductsRepository,
} from './ports.js';
import type { CatalogProducts } from './products.js';

export interface ImageFetchReport {
  readonly done: number;
  readonly failed: number;
  /** Rows no longer queued: already fetched by an earlier attempt. */
  readonly skipped: number;
}

export interface ImageFetchPage {
  readonly fetches: readonly ImageFetch[];
  readonly nextCursor: string | null;
}

/** Why a queued fetch ended without an image, beyond what the fetcher reports. */
const PRODUCT_GONE = 'product_deleted';
const NO_ROOM = 'too_many_images';
const NO_ACTOR = 'no_requester';

/**
 * Fetching the pictures a products file named by address (`domain/image-source.ts`): the worker
 * downloads each one from the other site, refusing private networks, stores it in the bucket
 * under a key of the upload shape, and attaches it to the product like an upload. A fetch that
 * cannot succeed (a missing page, a file that is not an image, a product since deleted) is
 * recorded as failed for staff to read; a network failure leaves the row queued for the job's
 * next attempt.
 */
export class ImageFetches {
  constructor(
    private readonly fetches: ImageFetchesRepository,
    private readonly products: CatalogProducts,
    private readonly productsRepository: ProductsRepository,
    private readonly fetcher: ImageFetcher,
    private readonly images: ImageStorage,
  ) {}

  async process(
    fetchIds: readonly string[],
    now: () => Date = () => new Date(),
  ): Promise<ImageFetchReport> {
    const report = { done: 0, failed: 0, skipped: 0 };
    for (const fetch of await this.fetches.find(fetchIds)) {
      if (fetch.status !== 'queued') {
        report.skipped += 1;
        continue;
      }
      const outcome = await this.one(fetch, now);
      if (outcome === 'done') report.done += 1;
      else report.failed += 1;
    }
    return report;
  }

  async list(filter: ImageFetchFilter): Promise<ImageFetchPage> {
    const rows = await this.fetches.list(filter);
    const fetches = rows.slice(0, filter.limit);
    const last = fetches.at(-1);
    return {
      fetches,
      nextCursor: rows.length > filter.limit && last !== undefined ? last.id : null,
    };
  }

  private async one(fetch: ImageFetch, now: () => Date): Promise<'done' | 'failed'> {
    const fail = async (failure: string): Promise<'failed'> => {
      await this.fetches.finish(fetch.id, { status: 'failed', failure }, now());
      return 'failed';
    };
    const product = await this.productsRepository.find(fetch.productId);
    if (product?.deletedAt !== null) return fail(PRODUCT_GONE);
    if (fetch.requestedBy === null) return fail(NO_ACTOR);
    if (product.images.length >= MAX_PRODUCT_IMAGES) return fail(NO_ROOM);
    let image;
    try {
      image = await this.fetcher.fetch(fetch.sourceUrl);
    } catch (error) {
      if (error instanceof ImageFetchError) return fail(error.reason);
      throw error;
    }
    if (!isImageContentType(image.contentType)) return fail('unsupported_type');
    const storageKey = fetchedImageKey(fetch.productId, fetch.sourceUrl, image.contentType, now());
    if (!product.images.some((existing) => existing.storageKey === storageKey)) {
      await this.images.write(storageKey, image.bytes, image.contentType);
      try {
        await this.products.attachImage(
          fetch.productId,
          { storageKey, contentType: image.contentType, sizeBytes: image.bytes.byteLength },
          fetch.requestedBy,
          now(),
        );
      } catch (error) {
        if (!(error instanceof DomainError)) throw error;
        if (error.code === 'catalog.too_many_images') return fail(NO_ROOM);
        if (error.code === 'catalog.product_deleted') return fail(PRODUCT_GONE);
        if (error.code !== 'catalog.image_already_attached') throw error;
      }
    }
    await this.fetches.finish(fetch.id, { status: 'done', storageKey }, now());
    return 'done';
  }
}
