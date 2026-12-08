/**
 * Every business module, in the order of the architecture doc: the same list as
 * apps/db-migrate/modules/ORDER (a test keeps them equal). A module's schema, its folder, its
 * outbox and its event-consumer queue all carry this name.
 */
export const MODULE_SCHEMAS = [
  'identity',
  'organizations',
  'sellers',
  'catalog',
  'offers',
  'search',
  'checkout',
  'orders',
  'payments',
  'quotes',
  'claims',
  'commission',
  'notifications',
  'platform',
  'analytics',
] as const;

export type ModuleSchema = (typeof MODULE_SCHEMAS)[number];

export function isModuleSchema(value: string): value is ModuleSchema {
  return (MODULE_SCHEMAS as readonly string[]).includes(value);
}
