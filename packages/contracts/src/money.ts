import { DECIMAL_STRING_PATTERN } from '@vet/money';
import { z } from 'zod';

/**
 * An amount of Egyptian pounds in JSON: a decimal string such as "150.75", never a number
 * (see "Money" in the architecture doc). Up to 15 integer digits and 5 decimals; a route that
 * takes a price or a fee narrows it to 2. In the OpenAPI document it is the `Money` schema,
 * which generated clients map to their exact type: Money on the web, Decimal in Swift,
 * BigDecimal in Kotlin.
 */
export const MoneyAmount = z
  .string()
  .regex(DECIMAL_STRING_PATTERN)
  .meta({
    id: 'Money',
    description: 'Egyptian pounds as a decimal string with up to 5 decimals, never a JSON number.',
    examples: ['150.75', '14.0462', '-20'],
  });
