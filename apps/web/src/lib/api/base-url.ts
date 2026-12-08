/** Where the API is: the local API by default, the internal service address on AWS. Server-side only. */
export function apiBaseUrl(): string {
  return process.env.API_URL ?? 'http://localhost:3000';
}
