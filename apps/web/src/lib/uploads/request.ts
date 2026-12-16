import type { Problem } from '@/lib/api/problem';
import type { components } from '@/lib/api/schema';

export type UploadPolicy = components['schemas']['UploadPolicy'];

/**
 * What an uploader gets back from the action that asks the API for a signed policy: the policy
 * to POST the file straight to the bucket, or the API's problem.
 */
export type UploadRequest =
  | { readonly ok: true; readonly policy: UploadPolicy }
  | { readonly ok: false; readonly problem: Problem };
