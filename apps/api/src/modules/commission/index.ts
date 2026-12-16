/**
 * Public interface of the Commission module.
 * Other modules may import only from this file. Everything in domain/, application/,
 * infrastructure/ and api/ is private, and the boundary lint rule fails the build if
 * another module reaches into it.
 */
export { CommissionModule } from './commission.module.js';
/** The percent in effect for a sale and its rounded amount; bind a port with `useExisting: CommissionRates`. */
export { CommissionRates } from './application/commission-rates.js';
export type { CommissionRate, CommissionSource, CommissionSourceKind } from './domain/period.js';
/** A month's issued statements with what they billed, for Analytics' nightly check; bind a port with `useExisting: IssuedStatements`. */
export { IssuedStatements, type IssuedStatementTotals } from './application/issued-statements.js';
