import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOperation } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { UPLOAD_KIND_NAMES } from './upload-kinds.js';
import { Uploads } from './uploads.js';

export const UploadRequest = z.strictObject({
  kind: z.enum(UPLOAD_KIND_NAMES).meta({
    description:
      'What the file is for. Documents (verification_document, payment_proof) take PDF, JPEG, PNG and WebP up to 10 MB; claim_photo takes images up to 10 MB; product_image images up to 5 MB; catalog_import a CSV file (text/csv, application/vnd.ms-excel or text/plain) up to 20 MB.',
  }),
  contentType: z
    .string()
    .min(3)
    .max(100)
    .meta({ description: 'The MIME type, such as image/jpeg.' }),
  sizeBytes: z.number().int().min(1).meta({ description: 'The file size.' }),
});

export const UploadPolicyResponse = z
  .object({
    key: z.string().meta({
      description: 'Send it to the route that attaches the file once the upload is done.',
    }),
    url: z.string().meta({ description: 'POST a multipart form here.' }),
    fields: z.record(z.string(), z.string()).meta({
      description: 'Form fields to send before the file field, exactly as given.',
    }),
    expiresAt: z.iso.datetime({ offset: true }),
    maxBytes: z.number().int(),
  })
  .meta({ id: 'UploadPolicy' });

/** Step one of a file upload: a signed policy the client uses to upload straight to storage. */
@Controller('uploads')
@ApiBearerAuth()
export class UploadsController {
  constructor(private readonly uploads: Uploads) {}

  @Post()
  @HttpCode(201)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Start a file upload',
    description:
      'Answers a signed POST policy, valid 15 minutes. Upload the file by POSTing a multipart form to url with every field, then the file as the field named file. Then send key to the route that attaches the file, such as adding a verification document. Storage rejects files over maxBytes or of another type.',
  })
  @ApiCreatedResponse({
    description: 'Where and how to upload.',
    standardSchema: UploadPolicyResponse,
  })
  async start(
    @Body({ schema: UploadRequest }) body: z.infer<typeof UploadRequest>,
  ): Promise<z.infer<typeof UploadPolicyResponse>> {
    const upload = await this.uploads.request(body);
    return {
      key: upload.key,
      url: upload.url,
      fields: upload.fields,
      expiresAt: upload.expiresAt.toISOString(),
      maxBytes: upload.maxBytes,
    };
  }
}
