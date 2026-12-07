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
  delete(key: string): Promise<void>;
  signedDownloadUrl(key: string): Promise<SignedUrl>;
}
export const OBJECT_STORAGE = Symbol('ObjectStorage');
