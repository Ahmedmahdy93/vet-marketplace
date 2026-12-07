/**
 * Public interface of the Analytics module.
 * Other modules may import only from this file. Everything in domain/, application/,
 * infrastructure/ and api/ is private, and the boundary lint rule fails the build if
 * another module reaches into it.
 */
export { AnalyticsModule } from './analytics.module.js';
