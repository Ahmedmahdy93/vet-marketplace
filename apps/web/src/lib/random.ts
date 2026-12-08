/** `bytes` random bytes as URL-safe base64 without padding (16 bytes give 22 characters). */
export function randomUrlSafe(bytes: number): string {
  const values = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...values))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}
