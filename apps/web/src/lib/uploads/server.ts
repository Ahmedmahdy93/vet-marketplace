import 'server-only';
import type { Locale } from '@/i18n/routing';
import { ApiError, unwrap } from '@/lib/api/problem';
import type { operations } from '@/lib/api/schema';
import { serverApi } from '@/lib/api/server';
import type { UploadRequest } from './request';

export type UploadKind = NonNullable<
  operations['uploads.start']['requestBody']
>['content']['application/json']['kind'];

/**
 * A signed policy for one file, for the browser to POST it straight to the bucket: the file never
 * passes through the web server or the API. Called by an uploader's action, not by a form, so it
 * answers a plain result instead of a FormStatus. The type and size are checked here first so an
 * obviously wrong file never reaches the API; the API checks them again.
 */
export async function requestUpload(
  lang: Locale,
  kind: UploadKind,
  accepted: readonly string[],
  maxBytes: number,
  contentType: string,
  sizeBytes: number,
): Promise<UploadRequest> {
  if (
    !accepted.includes(contentType) ||
    !Number.isInteger(sizeBytes) ||
    sizeBytes <= 0 ||
    sizeBytes > maxBytes
  ) {
    return { ok: false, problem: { status: 422, code: 'uploads.unsupported_content_type' } };
  }
  try {
    const api = await serverApi({ lang });
    const policy = await unwrap(
      api.POST('/v1/uploads', { body: { kind, contentType, sizeBytes } }),
    );
    return { ok: true, policy };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return { ok: false, problem: error.problem };
  }
}
