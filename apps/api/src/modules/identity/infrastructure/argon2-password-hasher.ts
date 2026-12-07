import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { PasswordHasher } from '../application/ports.js';

const derive = promisify(argon2);

/** Argon2id with the OWASP minimum (19 MiB, 2 passes, 1 lane): about 50 ms a hash. */
export const ARGON2_PARAMETERS = { memory: 19_456, passes: 2, parallelism: 1, tagLength: 32 };

const PHC = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

/**
 * Passwords hashed with Node's own Argon2id (OpenSSL, no native add-on), stored as PHC
 * strings (`$argon2id$v=19$m=...,t=...,p=...$salt$hash`), so the parameters can be raised
 * later and old hashes still verify.
 */
export class Argon2PasswordHasher implements PasswordHasher {
  private readonly dummy = this.hash(randomBytes(16).toString('base64url'));

  async hash(password: string): Promise<string> {
    const salt = randomBytes(16);
    const { memory, passes, parallelism, tagLength } = ARGON2_PARAMETERS;
    const key = await derive('argon2id', {
      message: Buffer.from(password, 'utf8'),
      nonce: salt,
      memory,
      passes,
      parallelism,
      tagLength,
    });
    const parameters = `m=${String(memory)},t=${String(passes)},p=${String(parallelism)}`;
    return `$argon2id$v=19$${parameters}$${unpadded(salt)}$${unpadded(key)}`;
  }

  async verify(hash: string, password: string): Promise<boolean> {
    const match = PHC.exec(hash);
    if (match === null) return false;
    const [memory, passes, parallelism, salt, expected] = match.slice(1) as [
      string,
      string,
      string,
      string,
      string,
    ];
    const expectedKey = Buffer.from(expected, 'base64');
    const key = await derive('argon2id', {
      message: Buffer.from(password, 'utf8'),
      nonce: Buffer.from(salt, 'base64'),
      memory: Number.parseInt(memory, 10),
      passes: Number.parseInt(passes, 10),
      parallelism: Number.parseInt(parallelism, 10),
      tagLength: expectedKey.length,
    });
    return key.length === expectedKey.length && timingSafeEqual(key, expectedKey);
  }

  /** Takes as long as a real check, so an unknown identifier is not faster than a wrong password. */
  async verifyNothing(): Promise<void> {
    await this.verify(await this.dummy, 'not the password');
  }
}

function unpadded(bytes: Buffer): string {
  return bytes.toString('base64').replace(/=+$/, '');
}
