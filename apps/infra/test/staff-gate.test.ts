import { createRequire } from 'node:module';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { STAFF_GATE_SOURCE, staffEmailHash } from '../src/staff-gate.js';

type Handler = (event: unknown) => Promise<unknown>;

/** Loads the inline source as Lambda would: CommonJS, with only the settings given. */
function gate(environment: Record<string, string>): Handler {
  const module = { exports: {} as { handler?: Handler } };
  const require = createRequire(import.meta.url);
  vm.runInNewContext(STAFF_GATE_SOURCE, {
    require: (name: string) => {
      if (name !== 'node:crypto') throw new Error(`The gate may not load ${name}`);
      return require(name) as unknown;
    },
    module,
    exports: module.exports,
    process: { env: environment },
  });
  const { handler } = module.exports;
  if (handler === undefined) throw new Error('The gate exports no handler');
  return handler;
}

const signIn = (email: unknown, emailVerified: unknown = 'true') => ({
  triggerSource: 'TokenGeneration_HostedAuth',
  request: { userAttributes: { email, email_verified: emailVerified } },
  response: {},
});

const REFUSAL = /^This Google account is not on the staff list\.$/u;

describe('the staff gate', () => {
  const listed = gate({
    STAFF_EMAIL_SHA256: ['owner@example.com', 'analyst@example.org'].map(staffEmailHash).join(','),
  });

  it('admits a listed address that Google checked, whatever its case, and changes nothing', async () => {
    const event = signIn('Owner@Example.com ');
    await expect(listed(event)).resolves.toBe(event);
    await expect(listed(signIn('analyst@example.org', 'True'))).resolves.toBeDefined();
    const firstSignIn = {
      triggerSource: 'PreSignUp_ExternalProvider',
      request: { userAttributes: { email: 'owner@example.com', email_verified: 'true' } },
      response: { autoConfirmUser: false, autoVerifyEmail: false, autoVerifyPhone: false },
    };
    await expect(listed(firstSignIn)).resolves.toEqual(firstSignIn);
  });

  it('refuses an address Google has not checked, one off the list, and an event without one', async () => {
    await expect(listed(signIn('owner@example.com', 'false'))).rejects.toThrow(REFUSAL);
    await expect(
      listed({ request: { userAttributes: { email: 'owner@example.com' } } }),
    ).rejects.toThrow(REFUSAL);
    await expect(listed(signIn('stranger@example.com'))).rejects.toThrow(REFUSAL);
    await expect(listed(signIn(''))).rejects.toThrow(REFUSAL);
    await expect(listed(signIn(undefined))).rejects.toThrow(REFUSAL);
    await expect(listed({})).rejects.toThrow(REFUSAL);
    // Without a domain, a staff domain's address is just another stranger.
    await expect(listed(signIn('someone@staff.example.com'))).rejects.toThrow(REFUSAL);
  });

  it('admits a checked address of the staff domain once one is set, and nothing that only looks like it', async () => {
    const workspace = gate({
      STAFF_EMAIL_SHA256: staffEmailHash('owner@example.com'),
      STAFF_DOMAIN: 'staff.example.com',
    });
    await expect(workspace(signIn('new.hire@staff.example.com'))).resolves.toBeDefined();
    await expect(workspace(signIn('New.Hire@STAFF.example.com'))).resolves.toBeDefined();
    await expect(workspace(signIn('owner@example.com'))).resolves.toBeDefined();
    for (const email of [
      'new.hire@staff.example.com.attacker.test',
      'new.hire@notstaff.example.com',
      'new.hire@sub.staff.example.com',
      'staff.example.com',
    ]) {
      await expect(workspace(signIn(email))).rejects.toThrow(REFUSAL);
    }
    await expect(workspace(signIn('new.hire@staff.example.com', 'false'))).rejects.toThrow(REFUSAL);
  });

  it('refuses everyone when nothing is listed', async () => {
    await expect(gate({})(signIn('owner@example.com'))).rejects.toThrow(REFUSAL);
  });

  it('logs nothing, loads nothing but crypto, and lists addresses as hashes only', () => {
    expect(STAFF_GATE_SOURCE).not.toMatch(/console\./u);
    expect([...STAFF_GATE_SOURCE.matchAll(/require\('([^']+)'\)/gu)].map((m) => m[1])).toEqual([
      'node:crypto',
    ]);
    expect(staffEmailHash(' Owner@Example.COM')).toBe(staffEmailHash('owner@example.com'));
    expect(staffEmailHash('owner@example.com')).toMatch(/^[0-9a-f]{64}$/u);
    // CloudFormation takes inline code up to 4 KB.
    expect(Buffer.byteLength(STAFF_GATE_SOURCE)).toBeLessThan(4096);
  });
});
