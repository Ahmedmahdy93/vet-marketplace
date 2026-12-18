// @ts-check
import { describe, expect, it } from 'vitest';
import { ensureAdmin, isEmailAddress } from './admin.js';
import { MetabaseApi } from './metabase-api.js';

/**
 * Metabase's `common_name`: the names when there are any, else the address.
 *
 * @param {{ email: string; first_name?: string | null; last_name?: string | null }} user
 */
const commonName = (user) =>
  [user.first_name, user.last_name].filter(Boolean).join(' ') || user.email;

/**
 * Metabase's user routes, kept in memory, as the local Metabase answered them: the search matches
 * parts of addresses whatever their case, the plain list shows active accounts only, and a
 * reactivated account comes back out of its groups. Every call is recorded as `METHOD path`.
 */
class FakeUsers {
  /** @param {{ email: string; is_superuser?: boolean; is_active?: boolean; first_name?: string; last_name?: string }[]} users */
  constructor(users = []) {
    /** @type {string[]} */
    this.calls = [];
    this.users = users.map((user, index) => ({
      id: index + 1,
      is_superuser: false,
      is_active: true,
      first_name: null,
      last_name: null,
      ...user,
      common_name: commonName(user),
    }));
  }

  /** @param {string} path */
  async get(path) {
    this.calls.push(`GET ${path}`);
    const url = new URL(path, 'http://metabase.test');
    if (url.pathname === '/api/user') {
      const status = url.searchParams.get('status') ?? 'active';
      const query = (url.searchParams.get('query') ?? '').toLowerCase();
      const data = this.users.filter(
        (user) =>
          (status === 'all' || user.is_active === (status === 'active')) &&
          user.email.toLowerCase().includes(query),
      );
      return { data: structuredClone(data), total: data.length, limit: null, offset: null };
    }
    const one = /^\/api\/user\/(\d+)$/.exec(url.pathname);
    if (one) return structuredClone(this.find(Number(one[1])));
    throw new Error(`unexpected GET ${path}`);
  }

  /** @param {string} path @param {any} body */
  async post(path, body) {
    this.calls.push(`POST ${path}`);
    if (path !== '/api/user') throw new Error(`unexpected POST ${path}`);
    const user = {
      id: this.users.length + 1,
      email: body.email,
      first_name: null,
      last_name: null,
      common_name: body.email,
      is_superuser: false,
      is_active: true,
    };
    this.users.push(user);
    return structuredClone(user);
  }

  /** @param {string} path @param {any} body */
  async put(path, body) {
    this.calls.push(`PUT ${path}`);
    const reactivate = /^\/api\/user\/(\d+)\/reactivate$/.exec(path);
    if (reactivate) {
      Object.assign(this.find(Number(reactivate[1])), { is_active: true, is_superuser: false });
      return { success: true };
    }
    const one = /^\/api\/user\/(\d+)$/.exec(path);
    if (one) {
      expect(Object.keys(body)).toEqual(['is_superuser']);
      Object.assign(this.find(Number(one[1])), { is_superuser: body.is_superuser });
      return structuredClone(this.find(Number(one[1])));
    }
    throw new Error(`unexpected PUT ${path}`);
  }

  /** @param {number} id */
  find(id) {
    const user = this.users.find((entry) => entry.id === id);
    if (user === undefined) throw new Error(`no user ${String(id)}`);
    return user;
  }

  /** @param {string} email */
  byEmail(email) {
    return this.users.find((user) => user.email === email);
  }
}

const SEARCH = '/api/user?status=all&query=owner%40example.com';

describe('ensureAdmin', () => {
  it('leaves an active administrator alone and names the other administrators', async () => {
    const metabase = new FakeUsers([
      { email: 'owner@example.com', is_superuser: true },
      {
        email: 'analyst@example.org',
        is_superuser: true,
        first_name: 'Sara',
        last_name: 'Analyst',
      },
      { email: 'desk@example.org', first_name: 'Desk' },
      { email: 'former@example.org', is_superuser: true, is_active: false },
    ]);
    await expect(ensureAdmin(metabase, ' Owner@Example.com')).resolves.toEqual({
      id: 1,
      change: 'unchanged',
      otherAdmins: ['Sara Analyst'],
    });
    expect(metabase.calls).toEqual([`GET ${SEARCH}`, 'GET /api/user']);
  });

  it('creates the account as an administrator when Metabase has none with the address', async () => {
    // A lookalike address that the search also finds is not the owner's.
    const metabase = new FakeUsers([{ email: 'co-owner@example.com', is_superuser: true }]);
    const outcome = await ensureAdmin(metabase, 'owner@example.com');
    // An administrator without a name is named by account, never by the address.
    expect(outcome).toEqual({ id: 2, change: 'created', otherAdmins: ['account 1'] });
    expect(metabase.byEmail('owner@example.com')).toMatchObject({
      is_superuser: true,
      is_active: true,
    });
    expect(metabase.calls).toEqual([
      `GET ${SEARCH}`,
      'POST /api/user',
      'PUT /api/user/2',
      'GET /api/user',
    ]);
  });

  it('makes an active account an administrator', async () => {
    const metabase = new FakeUsers([{ email: 'owner@example.com' }]);
    await expect(ensureAdmin(metabase, 'owner@example.com')).resolves.toMatchObject({
      id: 1,
      change: 'promoted',
      otherAdmins: [],
    });
    expect(metabase.byEmail('owner@example.com')?.is_superuser).toBe(true);
  });

  it('reactivates a deactivated account and makes it an administrator again', async () => {
    const metabase = new FakeUsers([
      { email: 'owner@example.com', is_superuser: true, is_active: false },
    ]);
    await expect(ensureAdmin(metabase, 'owner@example.com')).resolves.toMatchObject({
      id: 1,
      change: 'reactivated',
    });
    expect(metabase.byEmail('owner@example.com')).toMatchObject({
      is_superuser: true,
      is_active: true,
    });
    expect(metabase.calls).toEqual([
      `GET ${SEARCH}`,
      'PUT /api/user/1/reactivate',
      'GET /api/user/1',
      'PUT /api/user/1',
      'GET /api/user',
    ]);
  });

  it('refuses something that is not one address, without repeating it', async () => {
    const metabase = new FakeUsers();
    for (const value of ['owner', 'owner@example.com, analyst@example.org', '']) {
      await expect(ensureAdmin(metabase, value)).rejects.toThrow(
        /^The admin address is not an email address\.$/u,
      );
    }
    expect(metabase.calls).toEqual([]);
    expect(isEmailAddress('Owner@Example.com')).toBe(true);
  });
});

describe("Metabase's errors", () => {
  it('name the route without its query string, so a failed search never shows the address', async () => {
    /** @type {typeof fetch} */
    const refuse = async () =>
      new Response(JSON.stringify({ message: 'You do not have permissions to do that.' }), {
        status: 403,
      });
    const api = MetabaseApi.withApiKey('http://metabase.test', 'key', refuse);
    const failure = api.get(SEARCH);
    await expect(failure).rejects.toThrow(
      'Metabase answered 403 to GET /api/user: You do not have permissions to do that.',
    );
    await expect(failure).rejects.not.toThrow(/owner/u);
  });
});
