import { Logger } from '@nestjs/common';
import { createLocalJWKSet, errors, type JSONWebKeySet, type JWTVerifyGetKey } from 'jose';

export class SigningKeysUnavailableError extends Error {
  constructor(uri: string, options?: { cause: unknown }) {
    super(`The signing keys at ${uri} could not be fetched`, options);
    this.name = 'SigningKeysUnavailableError';
  }
}

export interface SigningKeysOptions {
  /** Per fetch; one retry follows a failure. */
  readonly timeoutMs?: number;
  /** After this, the next verification refreshes the set first. */
  readonly maxAgeMs?: number;
  /** Least time between two fetches caused by an unknown key id. */
  readonly cooldownMs?: number;
  readonly fetch?: typeof fetch;
}

function isJwkSet(value: unknown): value is JSONWebKeySet {
  return (
    typeof value === 'object' && value !== null && Array.isArray((value as { keys?: unknown }).keys)
  );
}

/**
 * A sign-in provider's JSON Web Key Set (see "External providers and jobs" in the architecture
 * doc: 3 s timeout, one retry, and cached keys keep working). The set is fetched on first use
 * and refreshed after `maxAgeMs`, or when a token names a key id it does not hold. A failed
 * refresh keeps the last good set; only a verification with no set at all fails, with
 * `SigningKeysUnavailableError`.
 */
export class SigningKeys {
  private readonly logger = new Logger(SigningKeys.name);
  private readonly timeoutMs: number;
  private readonly maxAgeMs: number;
  private readonly cooldownMs: number;
  private readonly fetchImpl: typeof fetch;
  private keys: ReturnType<typeof createLocalJWKSet> | undefined;
  private fetchedAt = 0;
  private pending: Promise<void> | undefined;

  constructor(
    private readonly uri: string,
    options: SigningKeysOptions = {},
  ) {
    this.timeoutMs = options.timeoutMs ?? 3000;
    this.maxAgeMs = options.maxAgeMs ?? 10 * 60 * 1000;
    this.cooldownMs = options.cooldownMs ?? 30 * 1000;
    this.fetchImpl = options.fetch ?? fetch;
  }

  /** Resolves a token's key, for `jwtVerify`. */
  readonly getKey: JWTVerifyGetKey = async (header, token) => {
    const keys = await this.current();
    try {
      return await keys(header, token);
    } catch (error) {
      if (!(error instanceof errors.JWKSNoMatchingKey) || this.coolingDown()) throw error;
      // The provider may have rotated its keys since the last fetch.
      await this.refresh();
      return (await this.current())(header, token);
    }
  };

  private coolingDown(): boolean {
    return this.fetchedAt + this.cooldownMs > Date.now();
  }

  private async current(): Promise<ReturnType<typeof createLocalJWKSet>> {
    if (this.keys === undefined) {
      await this.refresh();
    } else if (this.fetchedAt + this.maxAgeMs <= Date.now()) {
      try {
        await this.refresh();
      } catch (error) {
        this.logger.warn({
          msg: 'The signing keys could not be refreshed; the last fetched set stays in use',
          uri: this.uri,
          err: error,
        });
      }
    }
    if (this.keys === undefined) throw new SigningKeysUnavailableError(this.uri);
    return this.keys;
  }

  /** One fetch at a time; callers that arrive during a fetch wait for it. */
  private refresh(): Promise<void> {
    this.pending ??= this.fetchTwice().finally(() => {
      this.pending = undefined;
    });
    return this.pending;
  }

  private async fetchTwice(): Promise<void> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        this.keys = createLocalJWKSet(await this.fetchSet());
        this.fetchedAt = Date.now();
        return;
      } catch (error) {
        lastError = error;
      }
    }
    throw new SigningKeysUnavailableError(this.uri, { cause: lastError });
  }

  private async fetchSet(): Promise<JSONWebKeySet> {
    const response = await this.fetchImpl(this.uri, {
      signal: AbortSignal.timeout(this.timeoutMs),
      headers: { accept: 'application/json' },
      redirect: 'manual',
    });
    if (!response.ok) throw new Error(`HTTP ${String(response.status)} from ${this.uri}`);
    const body: unknown = await response.json();
    if (!isJwkSet(body)) throw new Error(`${this.uri} did not answer with a JSON Web Key Set`);
    return body;
  }
}
