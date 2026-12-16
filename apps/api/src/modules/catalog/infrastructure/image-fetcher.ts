import { lookup as dnsLookup } from 'node:dns';
import { type IncomingMessage, request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { isIP, type LookupFunction } from 'node:net';
import type { FetchedImage, ImageFetcher } from '../application/ports.js';
import {
  IMAGE_FETCH_LIMITS,
  ImageFetchError,
  isImageContentType,
  isPublicAddress,
} from '../domain/image-source.js';

export interface HttpImageFetcherOptions {
  /** Tests only: let a fetch reach a server on this machine. */
  readonly allowPrivateAddresses?: boolean | undefined;
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const USER_AGENT = 'VetMarketplaceImageFetch/1.0';

/**
 * Fetches a picture from another site with Node's own HTTP client. Every host name, the first and
 * each redirect's, is resolved through a lookup that admits only public addresses, and the
 * connection goes to the address that passed, so a name that later resolves elsewhere cannot
 * reach this network (architecture doc, "Security": the API never fetches what a user names on
 * the internal network). Redirects are followed by hand, with a cap; the response must be an
 * image within the upload cap, read with the cap enforced while it streams.
 */
export class HttpImageFetcher implements ImageFetcher {
  constructor(private readonly options: HttpImageFetcherOptions = {}) {}

  async fetch(url: string): Promise<FetchedImage> {
    let current = new URL(url);
    for (let hop = 0; hop <= IMAGE_FETCH_LIMITS.maxRedirects; hop += 1) {
      if (current.protocol !== 'https:' && current.protocol !== 'http:') {
        throw new ImageFetchError('unsupported_url', current.protocol);
      }
      const response = await this.request(current);
      if (REDIRECT_STATUSES.has(response.statusCode ?? 0)) {
        const location = response.headers.location;
        response.resume();
        if (location === undefined) {
          throw new ImageFetchError('http_error', String(response.statusCode));
        }
        current = new URL(location, current);
        continue;
      }
      return this.read(response);
    }
    throw new ImageFetchError('too_many_redirects');
  }

  private request(url: URL): Promise<IncomingMessage> {
    // An address written as a number never goes through the lookup, so it is checked here.
    const literal = url.hostname.replace(/^\[|\]$/gu, '');
    if (
      isIP(literal) !== 0 &&
      this.options.allowPrivateAddresses !== true &&
      !isPublicAddress(literal)
    ) {
      return Promise.reject(new ImageFetchError('private_address', literal));
    }
    const request = url.protocol === 'https:' ? httpsRequest : httpRequest;
    return new Promise((resolve, reject) => {
      const outgoing = request(
        url,
        {
          method: 'GET',
          headers: { accept: 'image/*', 'user-agent': USER_AGENT },
          lookup: this.lookup,
          signal: AbortSignal.timeout(IMAGE_FETCH_LIMITS.timeoutMs),
        },
        resolve,
      );
      outgoing.on('error', (error: unknown) => {
        reject(toFetchError(error));
      });
      outgoing.end();
    });
  }

  /** The body, capped while it streams: a file past the cap is cut off rather than kept in memory. */
  private read(response: IncomingMessage): Promise<FetchedImage> {
    return new Promise((resolve, reject) => {
      const status = response.statusCode ?? 0;
      if (status < 200 || status >= 300) {
        response.resume();
        reject(new ImageFetchError('http_error', String(status)));
        return;
      }
      const contentType = (response.headers['content-type'] ?? '')
        .split(';')[0]
        ?.trim()
        .toLowerCase();
      if (contentType === undefined || !isImageContentType(contentType)) {
        response.resume();
        reject(new ImageFetchError('unsupported_type', contentType));
        return;
      }
      const declared = Number.parseInt(response.headers['content-length'] ?? '', 10);
      if (Number.isFinite(declared) && declared > IMAGE_FETCH_LIMITS.maxBytes) {
        response.resume();
        reject(new ImageFetchError('too_large'));
        return;
      }
      const chunks: Buffer[] = [];
      let total = 0;
      response.on('data', (chunk: Buffer) => {
        total += chunk.length;
        if (total > IMAGE_FETCH_LIMITS.maxBytes) {
          response.destroy();
          reject(new ImageFetchError('too_large'));
          return;
        }
        chunks.push(chunk);
      });
      response.on('error', (error: unknown) => {
        reject(toFetchError(error));
      });
      response.on('end', () => {
        if (total === 0) {
          reject(new ImageFetchError('empty'));
          return;
        }
        resolve({ bytes: new Uint8Array(Buffer.concat(chunks)), contentType });
      });
    });
  }

  /** Resolves a host and keeps only the addresses a fetch may go to; the socket connects to one of those. */
  private readonly lookup: LookupFunction = (hostname, options, callback) => {
    const family = options.family === undefined ? {} : { family: options.family };
    dnsLookup(hostname, { all: true, ...family }, (error, addresses) => {
      if (error) {
        callback(new ImageFetchError('unresolvable_host', error.code ?? hostname), []);
        return;
      }
      const allowed = addresses.filter(
        (entry) => this.options.allowPrivateAddresses === true || isPublicAddress(entry.address),
      );
      const [first] = allowed;
      if (first === undefined) {
        const reason = addresses.length === 0 ? 'unresolvable_host' : 'private_address';
        callback(new ImageFetchError(reason, hostname), []);
        return;
      }
      if (options.all === true) callback(null, allowed);
      else callback(null, first.address, first.family);
    });
  };
}

function toFetchError(error: unknown): ImageFetchError {
  if (error instanceof ImageFetchError) return error;
  if (error instanceof Error) {
    if (error.name === 'AbortError' || error.name === 'TimeoutError') {
      return new ImageFetchError('timeout');
    }
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
      return new ImageFetchError('unresolvable_host', code);
    }
    return new ImageFetchError('network', code ?? error.name);
  }
  return new ImageFetchError('network');
}
