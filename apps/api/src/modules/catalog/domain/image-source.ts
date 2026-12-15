import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import { UPLOAD_KINDS, uploadKey, uploadKeyPattern } from '../../../shared/storage/upload-kinds.js';

/**
 * Where an image named in a products file comes from. A cell lists images separated by `;`:
 * each one is the key of a `product_image` upload, a link to one (the export writes those, so a
 * file goes out and comes back unchanged), or an http(s) address of a picture on another site,
 * which the worker fetches into the bucket after the import. Fetching leaves the API's own
 * process and never follows an address into private networks.
 */
export type ImageSource =
  | { readonly kind: 'key'; readonly key: string }
  | { readonly kind: 'url'; readonly url: string }
  | { readonly kind: 'invalid' };

const KEY_PATTERN = uploadKeyPattern('product_image');
const KEY_IN_PATH = /product-images\/[0-9]{4}\/[0-9]{2}\/[0-9a-f-]{36}\.(?:jpg|png|webp)$/u;
const IMAGE_TYPES: readonly string[] = UPLOAD_KINDS.product_image.contentTypes;

export const IMAGE_FETCH_LIMITS = {
  /** The cap of a `product_image` upload. */
  maxBytes: UPLOAD_KINDS.product_image.maxBytes,
  timeoutMs: 15_000,
  maxRedirects: 3,
  maxUrlLength: 2048,
} as const;

export function parseImageSource(entry: string): ImageSource {
  const value = entry.trim();
  if (value === '') return { kind: 'invalid' };
  if (KEY_PATTERN.test(value)) return { kind: 'key', key: value };
  if (value.length > IMAGE_FETCH_LIMITS.maxUrlLength) return { kind: 'invalid' };
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { kind: 'invalid' };
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { kind: 'invalid' };
  if (url.username !== '' || url.password !== '') return { kind: 'invalid' };
  const inPath = KEY_IN_PATH.exec(decodeURIComponent(url.pathname));
  if (inPath !== null) {
    const key = inPath[0];
    if (KEY_PATTERN.test(key)) return { kind: 'key', key };
  }
  return { kind: 'url', url: url.toString() };
}

/** True for a content type a product image may have. */
export function isImageContentType(contentType: string): boolean {
  return IMAGE_TYPES.includes(contentType);
}

/**
 * The key a fetched image is stored under: the shape of an upload key, with an id derived from
 * the product and the address, so fetching the same picture twice lands on the same object.
 */
export function fetchedImageKey(
  productId: string,
  sourceUrl: string,
  contentType: string,
  at: Date,
): string {
  const hex = createHash('sha256').update(`${productId}\n${sourceUrl}`).digest('hex').slice(0, 32);
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  return uploadKey('product_image', contentType, id, at);
}

/** Why a fetch did not end with an image; stored on the fetch row for staff to read. */
export const IMAGE_FETCH_FAILURES = [
  'unsupported_url',
  'unresolvable_host',
  'private_address',
  'too_many_redirects',
  'timeout',
  'network',
  'http_error',
  'unsupported_type',
  'too_large',
  'empty',
] as const;
export type ImageFetchFailure = (typeof IMAGE_FETCH_FAILURES)[number];

export class ImageFetchError extends Error {
  constructor(
    readonly reason: ImageFetchFailure,
    detail?: string,
  ) {
    super(detail === undefined ? reason : `${reason}: ${detail}`);
    this.name = 'ImageFetchError';
  }
}

function v4Parts(address: string): number[] {
  return address.split('.').map((part) => Number.parseInt(part, 10));
}

/** True when an IPv4 address is one the public internet routes: not loopback, private, link-local, CGNAT, multicast or reserved. */
function isPublicV4(address: string): boolean {
  const [a = 0, b = 0] = v4Parts(address);
  if (a === 0 || a === 10 || a === 127) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 192 && b === 0) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  if (a >= 224) return false;
  return true;
}

/** True when the address, v4 or v6, is one a fetch may follow. */
export function isPublicAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return isPublicV4(address);
  if (version !== 6) return false;
  const lower = address.toLowerCase();
  const mapped = /^(?:0*:)*:?ffff:(\d+\.\d+\.\d+\.\d+)$/u.exec(lower);
  if (mapped?.[1] !== undefined) return isPublicV4(mapped[1]);
  if (lower === '::' || lower === '::1') return false;
  const [group = ''] = lower.split(':');
  const first = group === '' ? 0 : Number.parseInt(group, 16);
  if (first === 0) return false; // ::/8 reserved (unspecified, loopback, v4-compatible)
  if ((first & 0xfe00) === 0xfc00) return false; // fc00::/7 unique local
  if ((first & 0xffc0) === 0xfe80) return false; // fe80::/10 link local
  if ((first & 0xff00) === 0xff00) return false; // multicast
  if (first === 0x2001 && lower.startsWith('2001:db8')) return false; // documentation
  if (first === 0x0064 && lower.startsWith('64:ff9b')) return false; // NAT64 well-known
  return true;
}
