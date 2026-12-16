import { describe, expect, it } from 'vitest';
import {
  fetchedImageKey,
  isImageContentType,
  isPublicAddress,
  parseImageSource,
} from './image-source.js';

const KEY = 'product-images/2026/12/0193f5a0-1234-7abc-8def-0123456789ab.jpg';

describe('parseImageSource', () => {
  it('reads an upload key, a link to one, or an outside address', () => {
    expect(parseImageSource(KEY)).toEqual({ kind: 'key', key: KEY });
    expect(parseImageSource(` https://files.example.com/${KEY} `)).toEqual({
      kind: 'key',
      key: KEY,
    });
    expect(
      parseImageSource(`https://bucket.s3.eu-north-1.amazonaws.com/${KEY}?X-Amz-Signature=abc`),
    ).toEqual({ kind: 'key', key: KEY });
    expect(parseImageSource('https://supplier.example.com/images/vitamin-e.jpg')).toEqual({
      kind: 'url',
      url: 'https://supplier.example.com/images/vitamin-e.jpg',
    });
    expect(parseImageSource('http://supplier.example.com/a.png')).toEqual({
      kind: 'url',
      url: 'http://supplier.example.com/a.png',
    });
  });

  it('refuses what is neither', () => {
    expect(parseImageSource('')).toEqual({ kind: 'invalid' });
    expect(parseImageSource('vitamin-e.jpg')).toEqual({ kind: 'invalid' });
    expect(parseImageSource('ftp://supplier.example.com/a.jpg')).toEqual({ kind: 'invalid' });
    expect(parseImageSource('https://user:pass@supplier.example.com/a.jpg')).toEqual({
      kind: 'invalid',
    });
    expect(parseImageSource('product-images/evil/../x.jpg')).toEqual({ kind: 'invalid' });
    expect(parseImageSource(`https://x.example/${'a'.repeat(2048)}.jpg`)).toEqual({
      kind: 'invalid',
    });
  });
});

describe('fetchedImageKey', () => {
  it('derives one upload-shaped key per product and address', () => {
    const at = new Date('2026-12-15T10:00:00Z');
    const key = fetchedImageKey('p1', 'https://x.example/a.jpg', 'image/jpeg', at);
    expect(key).toMatch(
      /^product-images\/2026\/12\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/u,
    );
    expect(parseImageSource(key)).toEqual({ kind: 'key', key });
    expect(fetchedImageKey('p1', 'https://x.example/a.jpg', 'image/jpeg', at)).toBe(key);
    expect(fetchedImageKey('p2', 'https://x.example/a.jpg', 'image/jpeg', at)).not.toBe(key);
    expect(fetchedImageKey('p1', 'https://x.example/b.png', 'image/png', at)).toMatch(/\.png$/u);
  });
});

describe('isPublicAddress', () => {
  it('lets public addresses through and blocks the rest', () => {
    for (const address of ['93.184.216.34', '8.8.8.8', '41.33.1.1', '2606:4700::6810:84e5']) {
      expect(isPublicAddress(address), address).toBe(true);
    }
    for (const address of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '224.0.0.1',
      '::1',
      '::',
      'fe80::1',
      'fd12::1',
      '::ffff:127.0.0.1',
      '::ffff:10.0.0.1',
      '2001:db8::1',
      'not-an-address',
    ]) {
      expect(isPublicAddress(address), address).toBe(false);
    }
  });

  it('knows the image types', () => {
    expect(isImageContentType('image/jpeg')).toBe(true);
    expect(isImageContentType('image/webp')).toBe(true);
    expect(isImageContentType('image/svg+xml')).toBe(false);
    expect(isImageContentType('text/html')).toBe(false);
  });
});
