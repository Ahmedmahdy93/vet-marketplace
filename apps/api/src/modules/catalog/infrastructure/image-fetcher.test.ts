import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ImageFetchError } from '../domain/image-source.js';
import { HttpImageFetcher } from './image-fetcher.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const MEBIBYTE = 1024 * 1024;

async function reason(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return 'resolved';
  } catch (error) {
    if (error instanceof ImageFetchError) return error.reason;
    throw error;
  }
}

describe('HttpImageFetcher', () => {
  let server: Server;
  let base: string;

  beforeAll(async () => {
    server = createServer((incoming, outgoing) => {
      switch (incoming.url) {
        case '/ok.png':
          outgoing.writeHead(200, { 'content-type': 'image/png; charset=binary' });
          outgoing.end(PNG);
          return;
        case '/redirect':
          outgoing.writeHead(302, { location: '/ok.png' });
          outgoing.end();
          return;
        case '/loop':
          outgoing.writeHead(302, { location: '/loop' });
          outgoing.end();
          return;
        case '/page':
          outgoing.writeHead(200, { 'content-type': 'text/html' });
          outgoing.end('<img>');
          return;
        case '/declared-big':
          outgoing.writeHead(200, { 'content-type': 'image/png', 'content-length': '6291456' });
          outgoing.end();
          return;
        case '/streamed-big': {
          outgoing.writeHead(200, { 'content-type': 'image/jpeg' });
          const chunk = Buffer.alloc(MEBIBYTE);
          for (let at = 0; at < 6; at += 1) outgoing.write(chunk);
          outgoing.end();
          return;
        }
        case '/empty.png':
          outgoing.writeHead(200, { 'content-type': 'image/png' });
          outgoing.end();
          return;
        default:
          outgoing.writeHead(404, { 'content-type': 'text/plain' });
          outgoing.end('no');
      }
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  });

  it('refuses addresses off the public internet, and schemes other than http(s)', async () => {
    const fetcher = new HttpImageFetcher();
    expect(await reason(fetcher.fetch(`${base}/ok.png`))).toBe('private_address');
    expect(await reason(fetcher.fetch('http://localhost:1/x.png'))).toBe('private_address');
    expect(await reason(fetcher.fetch('http://10.0.0.1/x.png'))).toBe('private_address');
    expect(await reason(fetcher.fetch('http://[::1]/x.png'))).toBe('private_address');
    expect(await reason(fetcher.fetch('http://169.254.169.254/latest/meta-data'))).toBe(
      'private_address',
    );
    expect(await reason(fetcher.fetch('ftp://example.com/x.png'))).toBe('unsupported_url');
  });

  it('fetches an image, following redirects within the cap', async () => {
    const fetcher = new HttpImageFetcher({ allowPrivateAddresses: true });
    const direct = await fetcher.fetch(`${base}/ok.png`);
    expect(direct.contentType).toBe('image/png');
    expect(Buffer.from(direct.bytes)).toEqual(PNG);
    const redirected = await fetcher.fetch(`${base}/redirect`);
    expect(Buffer.from(redirected.bytes)).toEqual(PNG);
    expect(await reason(fetcher.fetch(`${base}/loop`))).toBe('too_many_redirects');
  });

  it('reports what it got instead of an image', async () => {
    const fetcher = new HttpImageFetcher({ allowPrivateAddresses: true });
    expect(await reason(fetcher.fetch(`${base}/missing.png`))).toBe('http_error');
    expect(await reason(fetcher.fetch(`${base}/page`))).toBe('unsupported_type');
    expect(await reason(fetcher.fetch(`${base}/declared-big`))).toBe('too_large');
    expect(await reason(fetcher.fetch(`${base}/streamed-big`))).toBe('too_large');
    expect(await reason(fetcher.fetch(`${base}/empty.png`))).toBe('empty');
  });
});
