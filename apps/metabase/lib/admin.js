// @ts-check
/**
 * Keeps the owner's Metabase account an active administrator (apps/metabase/README.md, "The
 * owner's account"). The staff gate in front of Metabase admits the same address
 * (`METABASE_ADMIN_EMAIL` in the deploy), so the owner can always reach Metabase and always holds
 * its keys, whoever else became an administrator in between.
 *
 * @typedef {import('./metabase-api.js').Api} Api
 * @typedef {{
 *   id: number;
 *   email: string;
 *   first_name?: string | null;
 *   last_name?: string | null;
 *   is_superuser: boolean;
 *   is_active: boolean;
 * }} User
 * @typedef {'created' | 'reactivated' | 'promoted' | 'unchanged'} AdminChange
 * @typedef {{ id: number; change: AdminChange; otherAdmins: string[] }} AdminOutcome
 */

/** One address, as the deploy checks it too (apps/infra/src/config.ts). */
const EMAIL_ADDRESS = /^[^\s@,;]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/u;

/** @param {string} email */
export function isEmailAddress(email) {
  return EMAIL_ADDRESS.test(email.trim().toLowerCase());
}

/**
 * Finds the account by its address, deactivated ones too; creates it when missing (no password:
 * the owner signs in with Google, which Metabase matches by address), reactivates it when
 * deactivated and makes it an administrator when it is not one. Metabase takes a deactivated
 * account out of its groups, so a reactivated account is made an administrator again. Answers the
 * account's id, what changed and the names of the other active administrators (never their
 * addresses), so that each run shows who else holds the keys; it never takes anyone's rights away.
 *
 * @param {Api} api
 * @param {string} email
 * @returns {Promise<AdminOutcome>}
 */
export async function ensureAdmin(api, email) {
  const address = email.trim().toLowerCase();
  if (!isEmailAddress(address)) throw new Error('The admin address is not an email address.');
  /** @type {AdminChange} */
  let change = 'unchanged';
  // The search matches parts of names and addresses: keep the account with this very address.
  const found = listOf(
    await api.get(`/api/user?status=all&query=${encodeURIComponent(address)}`),
  ).find((user) => user.email.toLowerCase() === address);
  /** @type {User} */
  let user;
  if (found === undefined) {
    user = await api.post('/api/user', { email: address });
    change = 'created';
  } else if (!found.is_active) {
    await api.put(`/api/user/${String(found.id)}/reactivate`, {});
    user = await api.get(`/api/user/${String(found.id)}`);
    change = 'reactivated';
  } else {
    user = found;
  }
  if (!user.is_superuser) {
    await api.put(`/api/user/${String(user.id)}`, { is_superuser: true });
    if (change === 'unchanged') change = 'promoted';
  }
  const otherAdmins = listOf(await api.get('/api/user'))
    .filter((other) => other.is_superuser && other.is_active && other.id !== user.id)
    .map(nameOf)
    .sort((a, b) => a.localeCompare(b));
  return { id: user.id, change, otherAdmins };
}

/**
 * How the run names an administrator: the name they gave, else `account <id>`. Never Metabase's
 * `common_name`, which is the address while no name is set, so the output carries no address.
 *
 * @param {User} user
 */
function nameOf(user) {
  const name = [user.first_name, user.last_name]
    .map((part) => (part ?? '').trim())
    .filter((part) => part !== '')
    .join(' ');
  return name === '' || name.includes('@') ? `account ${String(user.id)}` : name;
}

/** Metabase answers its user list as `{ data }`. @param {any} answer @returns {User[]} */
function listOf(answer) {
  if (Array.isArray(answer)) return answer;
  if (answer && Array.isArray(answer.data)) return answer.data;
  throw new Error('Metabase answered something that is not a list');
}
