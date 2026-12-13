# @vet/csv

CSV the way Excel, Numbers and Google Sheets write and read it, for the catalog's import and
export files and, later, the sellers' offer and stock files.

```ts
import { formatCsv, parseCsv, parseCsvTable } from '@vet/csv';

const text = formatCsv([
  ['id', 'name_ar', 'name_en'],
  ['01939d6e-…', 'فيتامين هـ', 'Vitamin E, 100 ml'],
]);
// "﻿id,name_ar,name_en\r\n01939d6e-…,فيتامين هـ,\"Vitamin E, 100 ml\"\r\n"

parseCsv(text); // [['id', 'name_ar', 'name_en'], ['01939d6e-…', 'فيتامين هـ', 'Vitamin E, 100 ml']]
parseCsvTable(text); // { columns: [...], rows: [{ id: '01939d6e-…', name_ar: '…', name_en: '…' }] }
```

Rules:

- RFC 4180: a comma between fields, CRLF between records, quotes around a field that holds the
  delimiter, a quote or a line break, and a quote inside doubled. The parser also takes LF or CR
  line ends and a semicolon or tab delimiter (detected from the header line when not given), since
  spreadsheets in some locales write those.
- A UTF-8 byte order mark is written by default and always dropped when reading: Excel needs it to
  show Arabic correctly, and nothing else minds.
- A cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return would run as a formula
  when opened in a spreadsheet, so the writer puts an apostrophe in front of it and the parser
  takes that apostrophe off again. Turn it off with `guardFormulas: false` on both sides.
- Blank lines are skipped. A malformed file (a quote that never closes, text after a closing
  quote) throws `CsvSyntaxError` with the line number.
