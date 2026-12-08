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
    long: {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      numberingSystem: 'latn',
    },
  },
};
