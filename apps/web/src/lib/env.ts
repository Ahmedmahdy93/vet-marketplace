import 'server-only';

/** Where the API is: the local API by default, the internal service address on AWS. */
export function apiBaseUrl(): string {
  return process.env.API_URL ?? 'http://localhost:3000';
}
