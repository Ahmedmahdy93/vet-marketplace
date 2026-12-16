import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Logger } from '@nestjs/common';
import { DomainError } from '@vet/contracts';
import type { ConfiguredStorage } from './config.js';
import type { ObjectStorage, SignedUrl, StoredObject, UploadPolicy } from './object-storage.js';
import { MEBIBYTE } from './upload-kinds.js';

const RETRY_AFTER_SECONDS = 30;

/** Any failure of the bucket itself; the client retries after a while. */
function unavailable(): DomainError {
  return new DomainError('uploads.storage_unavailable', { retryAfterSeconds: RETRY_AFTER_SECONDS });
}

function isNotFound(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { name, $metadata } = error as { name?: unknown; $metadata?: { httpStatusCode?: unknown } };
  return name === 'NotFound' || name === 'NoSuchKey' || $metadata?.httpStatusCode === 404;
}

/** The uploads bucket on S3 (or an S3 stand-in through `S3_ENDPOINT`). */
export class S3ObjectStorage implements ObjectStorage {
  private readonly logger = new Logger(S3ObjectStorage.name);
  private readonly client: S3Client;

  constructor(
    private readonly config: ConfiguredStorage,
    clientConfig: S3ClientConfig = {},
  ) {
    this.client = new S3Client({
      region: config.region,
      ...(config.endpoint === undefined ? {} : { endpoint: config.endpoint }),
      forcePathStyle: config.forcePathStyle,
      ...clientConfig,
    });
  }

  async createUploadPolicy(input: {
    readonly key: string;
    readonly contentType: string;
    readonly maxBytes: number;
  }): Promise<UploadPolicy> {
    const expiresAt = new Date(Date.now() + this.config.uploadTtlSeconds * 1000);
    try {
      const { url, fields } = await createPresignedPost(this.client, {
        Bucket: this.config.bucket,
        Key: input.key,
        Conditions: [
          ['content-length-range', 1, input.maxBytes],
          ['eq', '$Content-Type', input.contentType],
        ],
        Fields: { 'Content-Type': input.contentType },
        Expires: this.config.uploadTtlSeconds,
      });
      return { url, fields, expiresAt };
    } catch (error) {
      this.fail('upload policy not created', error);
    }
  }

  async head(key: string): Promise<StoredObject | undefined> {
    try {
      const output = await this.client.send(
        new HeadObjectCommand({ Bucket: this.config.bucket, Key: key }),
      );
      return { contentType: output.ContentType, sizeBytes: output.ContentLength ?? 0 };
    } catch (error) {
      if (isNotFound(error)) return undefined;
      this.fail('object not read', error);
    }
  }

  async read(key: string, maxBytes: number): Promise<Uint8Array | undefined> {
    const stored = await this.head(key);
    if (stored === undefined) return undefined;
    if (stored.sizeBytes > maxBytes) {
      throw new DomainError('uploads.too_large', { maxBytes, maxMegabytes: maxBytes / MEBIBYTE });
    }
    try {
      const output = await this.client.send(
        new GetObjectCommand({ Bucket: this.config.bucket, Key: key }),
      );
      if (output.Body === undefined) return new Uint8Array();
      return await output.Body.transformToByteArray();
    } catch (error) {
      if (isNotFound(error)) return undefined;
      this.fail('object not read', error);
    }
  }

  async write(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.config.bucket,
          Key: key,
          Body: bytes,
          ContentType: contentType,
          ContentLength: bytes.byteLength,
        }),
      );
    } catch (error) {
      this.fail('object not written', error);
    }
  }

  async delete(key: string): Promise<void> {
    try {
      await this.client.send(new DeleteObjectCommand({ Bucket: this.config.bucket, Key: key }));
    } catch (error) {
      this.fail('object not deleted', error);
    }
  }

  async signedDownloadUrl(key: string): Promise<SignedUrl> {
    const expiresAt = new Date(Date.now() + this.config.downloadTtlSeconds * 1000);
    try {
      const url = await getSignedUrl(
        this.client,
        new GetObjectCommand({ Bucket: this.config.bucket, Key: key }),
        { expiresIn: this.config.downloadTtlSeconds },
      );
      return { url, expiresAt };
    } catch (error) {
      this.fail('download link not signed', error);
    }
  }

  private fail(what: string, error: unknown): never {
    const cause = error instanceof Error ? error : undefined;
    this.logger.warn({
      msg: `S3: ${what}`,
      bucket: this.config.bucket,
      error: cause?.name,
      detail: cause?.message,
    });
    throw unavailable();
  }
}

/** Until a bucket is configured (S3_BUCKET_UPLOADS): every call answers 503. */
export class UnavailableObjectStorage implements ObjectStorage {
  private readonly logger = new Logger(UnavailableObjectStorage.name);

  createUploadPolicy(): Promise<UploadPolicy> {
    return this.refuse();
  }

  head(): Promise<StoredObject | undefined> {
    return this.refuse();
  }

  read(): Promise<Uint8Array | undefined> {
    return this.refuse();
  }

  write(): Promise<void> {
    return this.refuse();
  }

  delete(): Promise<void> {
    return this.refuse();
  }

  signedDownloadUrl(): Promise<SignedUrl> {
    return this.refuse();
  }

  private refuse(): Promise<never> {
    this.logger.warn({ msg: 'Object storage is not set up (S3_BUCKET_UPLOADS)' });
    return Promise.reject(unavailable());
  }
}
