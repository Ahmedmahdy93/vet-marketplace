/**
 * Public interface of the Sellers module.
 * Other modules may import only from this file. Everything in domain/, application/,
 * infrastructure/ and api/ is private, and the boundary lint rule fails the build if
 * another module reaches into it.
 */
export { SellersModule } from './sellers.module.js';
