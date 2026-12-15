import type { Formats } from 'next-intl';

/**
 * Named formats for `useFormatter()`. Every one names its numbering system, so the server and the
 * browser print the same digits whatever the device's locale data says: Western digits (`latn`)
 * until the digit decision in the implementation plan says otherwise.
 */
export const formats: Formats = {
  number: {
    integer: { maximumFractionDigits: 0, numberingSystem: 'latn' },
    decimal: { minimumFractionDigits: 2, maximumFractionDigits: 2, numberingSystem: 'latn' },
  },
  dateTime: {
    short: { day: 'numeric', month: 'short', year: 'numeric', numberingSystem: 'latn' },
    /** A calendar date from the API (YYYY-MM-DD, no time zone), such as an expiry date. */
    date: {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      numberingSystem: 'latn',
      timeZone: 'UTC',
    },
    long: {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      numberingSystem: 'latn',
    },
    /** A calendar month from the API (YYYY-MM), such as a statement's month, read as its 1st. */
    month: { month: 'long', year: 'numeric', numberingSystem: 'latn', timeZone: 'UTC' },
  },
};
