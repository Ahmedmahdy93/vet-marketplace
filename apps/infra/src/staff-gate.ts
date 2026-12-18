import { createHash } from 'node:crypto';

/**
 * The staff gate in front of Metabase (architecture doc, "Infrastructure"): the load balancer signs
 * people in through a Cognito user pool whose only way in is Google, and Cognito runs this
 * function before it makes a user of a Google account (`PreSignUp_ExternalProvider`) and before
 * every sign-in gets its tokens (`TokenGeneration_*`). A Google account passes when Google has
 * checked its address (`email_verified`) and the address is on the list, or, once the staff have
 * a Google Workspace domain, when the account is one that Workspace manages: its address ends with
 * `@` and that domain and Google names the domain in the account's `hd` claim, which Cognito copies
 * into `custom:hd` at every sign-in. An address alone is not enough there: anyone may make a
 * personal Google account on an address at the domain (a former employee's stays checked), and
 * only the domain's own accounts carry `hd`. Anyone else is refused, so the load balancer never
 * forwards them to Metabase and Cognito keeps no user for a stranger.
 *
 * The list reaches AWS only as SHA-256 hashes of the lowercased addresses (`STAFF_EMAIL_SHA256`),
 * so no address appears in the template, the function's settings or its logs. A hash is no
 * secret: anyone who can read the template can test an address they guess. The function logs
 * nothing, and its error names no address. The source is inline in the template (CommonJS, Node's
 * own `crypto` only); `test/staff-gate.test.ts` runs this very text.
 */
export const STAFF_GATE_SOURCE = `'use strict';
const { createHash } = require('node:crypto');

const LISTED = new Set((process.env.STAFF_EMAIL_SHA256 || '').split(',').filter(Boolean));
const DOMAIN = (process.env.STAFF_DOMAIN || '').trim().toLowerCase();

function admits(attributes) {
  // An address Google has not checked could be anyone's.
  if (String(attributes.email_verified).toLowerCase() !== 'true') return false;
  const email = String(attributes.email || '').trim().toLowerCase();
  if (!email.includes('@')) return false;
  if (LISTED.has(createHash('sha256').update(email).digest('hex'))) return true;
  // The domain admits only the accounts its Workspace manages (Google's hd), never an address.
  const hostedDomain = String(attributes['custom:hd'] || '').trim().toLowerCase();
  return DOMAIN !== '' && hostedDomain === DOMAIN && email.endsWith('@' + DOMAIN);
}

exports.handler = async (event) => {
  if (!admits((event.request && event.request.userAttributes) || {})) {
    throw new Error('This Google account is not on the staff list.');
  }
  return event;
};
`;

/** How the gate lists an address: the SHA-256 of its lowercased form, in hex. */
export function staffEmailHash(email: string): string {
  return createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}
