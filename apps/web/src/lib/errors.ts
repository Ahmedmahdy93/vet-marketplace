/** Next.js adds `digest` to errors from the server; our ApiError sets it to the API's request id. */
export function errorDigest(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'digest' in error) {
    const { digest } = error;
    if (typeof digest === 'string' && digest.length > 0) return digest;
  }
  return undefined;
}
