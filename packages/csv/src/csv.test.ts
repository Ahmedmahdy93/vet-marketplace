import { describe, expect, it } from 'vitest';
import {
  CsvSyntaxError,
  detectDelimiter,
  formatCsv,
  guardFormula,
  parseCsv,
  parseCsvTable,
  unguardFormula,
} from './csv.js';

describe('parseCsv', () => {
  it('reads plain records with any line end and drops the byte order mark', () => {
    expect(parseCsv('﻿a,b\r\n1,2\n3,4\r5,6')).toEqual([
      ['a', 'b'],
      ['1', '2'],
      ['3', '4'],
      ['5', '6'],
    ]);
  });

  it('reads quoted cells with delimiters, doubled quotes and line breaks inside', () => {
    expect(parseCsv('name,note\r\n"Vitamin E, 100 ml","He said ""hi""\r\ntwice"\r\n')).toEqual([
      ['name', 'note'],
      ['Vitamin E, 100 ml', 'He said "hi"\r\ntwice'],
    ]);
  });

  it('keeps empty cells and skips blank lines, including the last one', () => {
    expect(parseCsv('a,b,c\n,,\n\n1,,3\n')).toEqual([
      ['a', 'b', 'c'],
      ['', '', ''],
      ['1', '', '3'],
    ]);
    expect(parseCsv('')).toEqual([]);
    expect(parseCsv('\n\n')).toEqual([]);
  });

  it('detects a semicolon or tab delimiter from the header line', () => {
    expect(detectDelimiter('a;b;c\n1,2;3')).toBe(';');
    expect(detectDelimiter('a\tb\n')).toBe('\t');
    expect(detectDelimiter('"a;b",c\n')).toBe(',');
    expect(detectDelimiter('plain')).toBe(',');
    expect(parseCsv('a;b\n"1;x";2')).toEqual([
      ['a', 'b'],
      ['1;x', '2'],
    ]);
    expect(parseCsv('a,b\n1,2', { delimiter: ';' })).toEqual([['a,b'], ['1,2']]);
  });

  it('refuses a quote that never closes or text after a closing quote, naming the line', () => {
    expect(() => parseCsv('a,b\n"open,2')).toThrow(CsvSyntaxError);
    expect(() => parseCsv('a,b\n"open,2')).toThrow(/Line 2/);
    expect(() => parseCsv('a,b\n1,2\n"x"y,3')).toThrow(/Line 3: text after a closing quote/);
    expect(() => parseCsv('a,b\n1,2"x"')).toThrow(/open or close a whole cell/);
  });

  it('takes the formula guard off unless told not to', () => {
    expect(parseCsv("x\n'=1+1\n'-5\n'plain")).toEqual([['x'], ['=1+1'], ['-5'], ["'plain"]]);
    expect(parseCsv("x\n'=1+1", { guardFormulas: false })).toEqual([['x'], ["'=1+1"]]);
  });
});

describe('parseCsvTable', () => {
  it('keys records by the trimmed header and pads or trims records to it', () => {
    expect(parseCsvTable(' id , name_ar\n1,فيتامين\n2\n3,x,extra')).toEqual({
      columns: ['id', 'name_ar'],
      rows: [
        { id: '1', name_ar: 'فيتامين' },
        { id: '2', name_ar: '' },
        { id: '3', name_ar: 'x' },
      ],
    });
    expect(parseCsvTable('')).toEqual({ columns: [], rows: [] });
  });
});

describe('formatCsv', () => {
  it('writes a byte order mark, CRLF line ends and quotes only where needed', () => {
    expect(
      formatCsv([
        ['id', 'name'],
        ['1', 'Vitamin E, 100 ml'],
        ['2', 'He said "hi"'],
        ['3', 'two\nlines'],
        ['4', ' padded '],
        ['5', 'فيتامين هـ'],
      ]),
    ).toBe(
      '﻿id,name\r\n1,"Vitamin E, 100 ml"\r\n2,"He said ""hi"""\r\n3,"two\nlines"\r\n4," padded "\r\n5,فيتامين هـ\r\n',
    );
    expect(formatCsv([['a', 'b']], { byteOrderMark: false, delimiter: ';' })).toBe('a;b\r\n');
    expect(formatCsv([['a;b']], { byteOrderMark: false, delimiter: ';' })).toBe('"a;b"\r\n');
  });

  it('guards cells a spreadsheet would run as a formula, and reads its own output back', () => {
    const records = [
      ['x', 'y'],
      ['=1+1', '+2'],
      ['-3', '@SUM(A1)'],
      ['\tlead', '10 mg'],
    ];
    const text = formatCsv(records);
    expect(text).toContain("'=1+1,'+2");
    expect(text).toContain("'-3,'@SUM(A1)");
    expect(parseCsv(text)).toEqual(records);
    expect(formatCsv([['=1']], { guardFormulas: false, byteOrderMark: false })).toBe('=1\r\n');
  });

  it('guards and unguards one cell', () => {
    expect(guardFormula('=cmd')).toBe("'=cmd");
    expect(guardFormula('plain')).toBe('plain');
    expect(guardFormula('')).toBe('');
    expect(unguardFormula("'=cmd")).toBe('=cmd');
    expect(unguardFormula("'quoted")).toBe("'quoted");
  });
});
