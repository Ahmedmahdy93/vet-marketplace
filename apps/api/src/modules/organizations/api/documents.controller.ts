import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
} from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { Documents } from '../application/documents.js';
import type { VerificationDocument } from '../domain/verification-document.js';
import { OrganizationScope } from './organization-scope.js';
import {
  AttachDocumentRequest,
  DocumentIdParam,
  DocumentListResponse,
  DocumentResponse,
  DownloadUrlResponse,
  OrganizationIdParam,
} from './schemas.js';

export function documentBody(document: VerificationDocument): z.infer<typeof DocumentResponse> {
  return {
    id: document.id,
    kind: document.kind,
    contentType: document.contentType,
    sizeBytes: document.sizeBytes,
    createdAt: document.createdAt.toISOString(),
  };
}

/** Verification documents of one of the caller's organizations; another organization's answer 404. */
@Controller('organizations/:organizationId/documents')
@ApiBearerAuth()
export class DocumentsController {
  constructor(
    private readonly documents: Documents,
    private readonly scope: OrganizationScope,
  ) {}

  @Get()
  @ApiOperation({ summary: 'The verification documents' })
  @ApiOkResponse({
    description: 'The documents, oldest first.',
    standardSchema: DocumentListResponse,
  })
  async list(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof DocumentListResponse>> {
    await this.scope.enter(principal, organizationId);
    return { documents: (await this.documents.list(organizationId)).map(documentBody) };
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({
    summary: 'Attach an uploaded document',
    description:
      'Owners only. First POST /v1/uploads with kind verification_document and upload the file; then send its key here. 422 organizations.document_upload_missing when the upload did not finish.',
  })
  @ApiCreatedResponse({ description: 'The document.', standardSchema: DocumentResponse })
  async attach(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Body({ schema: AttachDocumentRequest }) body: z.infer<typeof AttachDocumentRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof DocumentResponse>> {
    await this.scope.enter(principal, organizationId, 'owner');
    return documentBody(await this.documents.attach(organizationId, principal, body));
  }

  @Get(':documentId/download-url')
  @ApiOperation({
    summary: 'A short-lived link to the file',
    description: 'Documents are private: the link works for five minutes.',
  })
  @ApiOkResponse({ description: 'The link.', standardSchema: DownloadUrlResponse })
  async downloadUrl(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('documentId', { schema: DocumentIdParam }) documentId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof DownloadUrlResponse>> {
    await this.scope.enter(principal, organizationId);
    const link = await this.documents.downloadUrl(organizationId, documentId);
    return { url: link.url, expiresAt: link.expiresAt.toISOString() };
  }

  @Delete(':documentId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a document', description: 'Owners only. Deletes the file too.' })
  @ApiNoContentResponse({ description: 'Removed.' })
  async remove(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('documentId', { schema: DocumentIdParam }) documentId: string,
    @CurrentUser() principal: Principal,
  ): Promise<void> {
    await this.scope.enter(principal, organizationId, 'owner');
    await this.documents.remove(organizationId, documentId);
  }
}
