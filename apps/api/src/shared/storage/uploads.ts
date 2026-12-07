import { DomainError } from '@vet/contracts';
import type { ObjectStorage, UploadPolicy } from './object-storage.js';
import { MEBIBYTE, UPLOAD_KINDS, type UploadKind, uploadKey } from './upload-kinds.js';

export interface UploadRequest {
  readonly kind: UploadKind;
  readonly contentType: string;
  /** What the client is about to send; the policy still caps the real size. */
  readonly sizeBytes: number;
}

export interface RequestedUpload extends UploadPolicy {
  /** What the owning module gets after the upload. */
  readonly key: string;
  readonly maxBytes: number;
}

/** Hands out signed POST policies for the kinds in `upload-kinds.ts`. */
export class Uploads {
  constructor(
    private readonly storage: ObjectStorage,
    private readonly newId: (now: Date) => string,
  ) {}

  async request(input: UploadRequest, now: Date = new Date()): Promise<RequestedUpload> {
    const rules = UPLOAD_KINDS[input.kind];
    if (!rules.contentTypes.includes(input.contentType)) {
      throw new DomainError('uploads.unsupported_content_type', {
        kind: input.kind,
        contentType: input.contentType,
      });
    }
    if (input.sizeBytes > rules.maxBytes) {
      throw new DomainError('uploads.too_large', {
        maxBytes: rules.maxBytes,
        maxMegabytes: rules.maxBytes / MEBIBYTE,
      });
    }
    const key = uploadKey(input.kind, input.contentType, this.newId(now), now);
    const policy = await this.storage.createUploadPolicy({
      key,
      contentType: input.contentType,
      maxBytes: rules.maxBytes,
    });
    return { key, maxBytes: rules.maxBytes, ...policy };
  }
}
