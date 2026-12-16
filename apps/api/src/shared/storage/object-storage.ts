/** What the browser needs to upload one file: a form POST to `url` with `fields` and then the file. */
export interface UploadPolicy {
  readonly url: string;
  readonly fields: Readonly<Record<string, string>>;
  readonly expiresAt: Date;
}

export interface StoredObject {
  readonly contentType: string | undefined;
  readonly sizeBytes: number;
}

export interface SignedUrl {
  readonly url: string;
  readonly expiresAt: Date;
}

/**
 * The uploads bucket, behind a port. Files never pass through the API: clients upload with a
 * signed POST policy that caps size and content type, and the owning module checks that the
 * object exists before attaching its key. Private documents are read through short-lived links.
 */
export interface ObjectStorage {
  createUploadPolicy(input: {
    readonly key: string;
    readonly contentType: string;
    readonly maxBytes: number;
  }): Promise<UploadPolicy>;
  /** Undefined when no object has the key. */
  head(key: string): Promise<StoredObject | undefined>;
  /**
   * The object's bytes, for a file the API itself must read, such as a CSV import; undefined when
   * no object has the key. 422 `uploads.too_large` when it is over `maxBytes`.
   */
  read(key: string, maxBytes: number): Promise<Uint8Array | undefined>;
  /**
   * Stores bytes the API itself holds, such as an image the worker fetched for a product; the
   * owning module chooses a key under its own prefix. Clients still upload through policies.
   */
  write(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  delete(key: string): Promise<void>;
  signedDownloadUrl(key: string): Promise<SignedUrl>;
}
export const OBJECT_STORAGE = Symbol('ObjectStorage');
