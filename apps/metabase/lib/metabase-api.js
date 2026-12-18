// @ts-check
/**
 * The few calls of Metabase's REST API that provisioning needs, signed with an API key or a
 * session. Errors carry the method, path, status and Metabase's own message, never a request body
 * (a database connection carries its password) or a query string (a search names the address it
 * looks for).
 */

export class MetabaseError extends Error {
  /** @param {string} method @param {string} path @param {number} status @param {string} detail */
  constructor(method, path, status, detail) {
    const [route = path] = path.split('?');
    super(`Metabase answered ${String(status)} to ${method} ${route}: ${detail}`);
    this.name = 'MetabaseError';
    this.status = status;
  }
}

/**
 * @typedef {{
 *   get(path: string): Promise<any>;
 *   post(path: string, body: unknown): Promise<any>;
 *   put(path: string, body: unknown): Promise<any>;
 * }} Api
 */

/** @implements {Api} */
export class MetabaseApi {
  /**
   * @param {string} url Metabase's address, such as http://localhost:3030
   * @param {Record<string, string>} auth the header that signs every call
   * @param {typeof fetch} [fetchImpl]
   */
  constructor(url, auth, fetchImpl = fetch) {
    this.url = url.replace(/\/+$/, '');
    this.auth = auth;
    this.fetch = fetchImpl;
  }

  /** @param {string} url @param {string} apiKey @param {typeof fetch} [fetchImpl] */
  static withApiKey(url, apiKey, fetchImpl) {
    return new MetabaseApi(url, { 'x-api-key': apiKey }, fetchImpl);
  }

  /**
   * Signs in with an account's email and password (local runs; use an API key elsewhere).
   * @param {string} url @param {string} username @param {string} password
   * @param {typeof fetch} [fetchImpl]
   */
  static async signIn(url, username, password, fetchImpl) {
    const anonymous = new MetabaseApi(url, {}, fetchImpl);
    /** @type {{ id: string }} */
    const session = await anonymous.post('/api/session', { username, password });
    return new MetabaseApi(url, { 'X-Metabase-Session': session.id }, fetchImpl);
  }

  /** @param {string} path */
  get(path) {
    return this.call('GET', path);
  }

  /** @param {string} path @param {unknown} body */
  post(path, body) {
    return this.call('POST', path, body);
  }

  /** @param {string} path @param {unknown} body */
  put(path, body) {
    return this.call('PUT', path, body);
  }

  /** @param {string} method @param {string} path @param {unknown} [body] */
  async call(method, path, body) {
    const response = await this.fetch(`${this.url}${path}`, {
      method,
      headers: {
        ...this.auth,
        accept: 'application/json',
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    if (!response.ok) {
      throw new MetabaseError(method, path, response.status, errorDetail(text));
    }
    return text ? JSON.parse(text) : null;
  }
}

/** @param {string} text */
function errorDetail(text) {
  try {
    /** @type {unknown} */
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object') {
      if ('message' in parsed && typeof parsed.message === 'string') {
        return parsed.message.slice(0, 300);
      }
      // Validation errors may repeat the values sent: name the fields only.
      if ('errors' in parsed && parsed.errors && typeof parsed.errors === 'object') {
        return `invalid ${Object.keys(parsed.errors).join(', ')}`;
      }
      return '(no message)';
    }
  } catch {
    // Not JSON: fall through to the plain text.
  }
  return text.slice(0, 300) || '(no message)';
}
