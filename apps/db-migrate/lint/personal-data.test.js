// @ts-check
import { describe, expect, it } from 'vitest';
import { checkPersonalData, validateRegistry } from './personal-data.js';

/** @param {unknown} doc */
const registryOf = (doc) => {
  const { problems, registry } = validateRegistry('identity', doc);
  if (registry === undefined) throw new Error(problems.join('; '));
  return registry;
};

describe('a personal-data.yaml', () => {
  it('maps table.column to an erasure action, with a note unless the column is cleared', () => {
    expect(
      validateRegistry('identity', {
        columns: {
          'users.email': { erasure: 'clear' },
          'users.tax_number': { erasure: 'keep', note: 'tax law' },
        },
      }).problems,
    ).toEqual([]);
    const problems = validateRegistry('identity', {
      columns: {
        'users.email': { erasure: 'delete' },
        'users.name': { erasure: 'keep' },
        'Users.Phone': { erasure: 'clear' },
        'users.city': { erasure: 'clear', retention: '3y' },
        'users.street': 'clear',
      },
    }).problems;
    expect(problems).toHaveLength(5);
    expect(problems[0]).toContain('needs erasure');
    expect(problems[1]).toContain('say why in a note');
    expect(problems[2]).toContain('not a table.column name');
    expect(problems[3]).toContain('unknown key "retention"');
    expect(problems[4]).toContain('must be a mapping');
  });

  it('rejects anything but a mapping with columns', () => {
    expect(validateRegistry('identity', ['users.email']).problems[0]).toContain(
      'must be a mapping',
    );
    expect(validateRegistry('identity', { tables: {} }).problems[0]).toContain('"columns"');
  });
});

describe('the registry against the database', () => {
  const identity = registryOf({
    columns: { 'users.email': { erasure: 'clear' }, 'users.phone': { erasure: 'clear' } },
  });

  it('passes when every column that looks personal is listed and nothing else is', () => {
    expect(
      checkPersonalData({
        columns: ['identity.users.email', 'identity.users.phone'],
        registries: new Map([['identity', identity]]),
      }),
    ).toEqual([]);
  });

  it('names a column the registry leaves out and a module without a registry', () => {
    const problems = checkPersonalData({
      columns: ['identity.users.email', 'identity.users.name', 'orders.orders.contact_name'],
      registries: new Map([['identity', identity]]),
    });
    expect(problems).toEqual([
      'modules/identity/personal-data.yaml does not list users.name: say what erasure does to it',
      'modules/orders/personal-data.yaml is missing; it must list orders.contact_name',
      expect.stringContaining('lists users.phone, which the database has no such column for'),
    ]);
  });

  it('rejects a line that is not schema.table.column', () => {
    expect(checkPersonalData({ columns: ['users.email'], registries: new Map() })[0]).toContain(
      'not a schema.table.column line',
    );
  });
});
