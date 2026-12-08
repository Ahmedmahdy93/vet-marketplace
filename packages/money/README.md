# @vet/money

Exact amounts in Egyptian pounds. A `Money` is built from a decimal string, keeps up to
5 decimals, and never rounds unless you call `round()`. JavaScript numbers are refused at
compile time and at run time, so `0.1 + 0.2` problems cannot reach a price or a statement.

```ts
import { Money, Percent, formatPrice } from '@vet/money';

const net = Money.of('452.50');
const commission = net.percent(Percent.of('5.00')); // 22.625, exact
const line = commission.round(); // 22.63, half away from zero (PostgreSQL round())

const total = lines.reduce((sum, l) => sum.plus(l), Money.zero()); // no re-rounding

line.toJSON(); // "22.63"  (what the API and the database carry)
line.toMinorUnits(); // 2263n piastres, for a payment gateway
formatPrice(line, 'ar'); // "22.63 ج.م."
formatPrice(line, 'en'); // "EGP 22.63"
line * 2; // compile error, and a thrown MoneyError at run time
```

Rules, from the architecture doc:

- Amounts travel as strings (`"150.75"`), never JSON numbers. Only `toJSON()` writes them.
- `Percent` is a rate from 0 to 100 with 2 decimals; `"5.00"` means 5%. Only `Money.percent()`
  divides by 100.
- `times()` takes a whole quantity as a `bigint`; there is no multiply-by-float.
- Rounding is half away from zero, to the piastre by default.
- Formatting hands the exact string to `Intl.NumberFormat` with an explicit digit style, so the
  server and the browser print the same digits.
