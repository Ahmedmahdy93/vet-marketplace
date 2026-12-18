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

const signIn = (email: unknown, emailVerified: unknown = 'true', hostedDomain?: string) => ({
  triggerSource: 'TokenGeneration_HostedAuth',
  request: {
    userAttributes: {
      email,
      email_verified: emailVerified,
      ...(hostedDomain !== undefined && { 'custom:hd': hostedDomain }),
    },
  },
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

  it("admits the staff domain's Workspace accounts once one is set, and nothing that only looks like them", async () => {
    const workspace = gate({
      STAFF_EMAIL_SHA256: staffEmailHash('owner@example.com'),
      STAFF_DOMAIN: 'staff.example.com',
    });
    const hd = 'staff.example.com';
    await expect(
      workspace(signIn('new.hire@staff.example.com', 'true', hd)),
    ).resolves.toBeDefined();
    await expect(
      workspace(signIn('New.Hire@STAFF.example.com', 'true', 'Staff.Example.com')),
    ).resolves.toBeDefined();
    // A listed address needs no Workspace.
    await expect(workspace(signIn('owner@example.com'))).resolves.toBeDefined();
    for (const email of [
      'new.hire@staff.example.com.attacker.test',
      'new.hire@notstaff.example.com',
      'new.hire@sub.staff.example.com',
      'staff.example.com',
    ]) {
      await expect(workspace(signIn(email, 'true', hd))).rejects.toThrow(REFUSAL);
    }
    await expect(workspace(signIn('new.hire@staff.example.com', 'false', hd))).rejects.toThrow(
      REFUSAL,
    );
  });

  it("refuses a personal Google account on the staff domain's address, or one another Workspace manages", async () => {
    const workspace = gate({
      STAFF_EMAIL_SHA256: staffEmailHash('owner@example.com'),
      STAFF_DOMAIN: 'staff.example.com',
    });
    // Google checks an address it does not host (a former employee's personal account keeps it).
    await expect(workspace(signIn('former@staff.example.com'))).rejects.toThrow(REFUSAL);
    await expect(workspace(signIn('former@staff.example.com', 'true', ''))).rejects.toThrow(
      REFUSAL,
    );
    await expect(
      workspace(signIn('someone@staff.example.com', 'true', 'other.example.com')),
    ).rejects.toThrow(REFUSAL);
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
