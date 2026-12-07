import { DomainError } from '@vet/contracts';
import type { Principal } from '../../../shared/auth/principal.js';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import type { DocumentKind, VerificationDocument } from '../domain/verification-document.js';
import type { DocumentStorage, DocumentsRepository } from './ports.js';

export interface AttachDocumentInput {
  readonly kind: DocumentKind;
  /** The key `POST /v1/uploads` gave, once the upload is done. */
  readonly uploadKey: string;
}

/**
 * Verification documents of an organization; the caller's membership was checked before. The
 * file is already in the bucket: attaching checks that the object exists, and nothing here
 * ever makes it public.
 */
export class Documents {
  constructor(
    private readonly documents: DocumentsRepository,
    private readonly storage: DocumentStorage,
    private readonly uow: UnitOfWork,
  ) {}

  list(organizationId: string): Promise<readonly VerificationDocument[]> {
    return this.documents.list(organizationId);
  }

  async attach(
    organizationId: string,
    principal: Principal,
    input: AttachDocumentInput,
  ): Promise<VerificationDocument> {
    const object = await this.storage.head(input.uploadKey);
    if (object === undefined) throw new DomainError('organizations.document_upload_missing');
    return this.uow.run(async () => {
      const document = await this.documents.insert({
        organizationId,
        kind: input.kind,
        storageKey: input.uploadKey,
        contentType: object.contentType ?? 'application/octet-stream',
        sizeBytes: object.sizeBytes,
        uploadedBy: principal.userId,
      });
      if (document === undefined) {
        throw new DomainError('organizations.document_already_attached');
      }
      return document;
    });
  }

  /** A short-lived link to the private file, for the member or the reviewing staff. */
  async downloadUrl(
    organizationId: string,
    documentId: string,
  ): Promise<{ readonly url: string; readonly expiresAt: Date }> {
    const document = await this.documents.find(organizationId, documentId);
    if (document === undefined) throw new DomainError('common.not_found');
    return this.storage.signedDownloadUrl(document.storageKey);
  }

  /** The object goes first: if storage fails the row stays and the client retries; a row without an object is the worse state. */
  async remove(organizationId: string, documentId: string): Promise<void> {
    const document = await this.documents.find(organizationId, documentId);
    if (document === undefined) throw new DomainError('common.not_found');
    await this.storage.delete(document.storageKey);
    await this.uow.run(() => this.documents.delete(organizationId, documentId));
  }
}
