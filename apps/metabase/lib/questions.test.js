// @ts-check
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { layOut } from './layout.js';
import { GRID_COLUMNS, parseQuestion, parseQuestions, visualizationSettings } from './questions.js';

const QUESTIONS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'questions');

function realQuestions() {
  return parseQuestions(
    readdirSync(QUESTIONS)
      .filter((file) => file.endsWith('.sql'))
      .map((file) => ({ file, text: readFileSync(path.join(QUESTIONS, file), 'utf8') })),
  );
}

const LINE = `-- name: Sales by day
-- description: Every day.
-- display: line
-- x: Day
-- y: GMV, Net sales
SELECT day AS "Day", gmv AS "GMV", net_sales AS "Net sales"
FROM analytics.platform_daily;
`;

describe('parseQuestion', () => {
  it('reads the header and the SQL, without its final semicolon', () => {
    expect(parseQuestion('05_sales.sql', LINE)).toEqual({
      file: '05_sales.sql',
      name: 'Sales by day',
      description: 'Every day.',
      display: 'line',
      width: 12,
      height: 6,
      x: 'Day',
      y: ['GMV', 'Net sales'],
      sql: 'SELECT day AS "Day", gmv AS "GMV", net_sales AS "Net sales"\nFROM analytics.platform_daily',
    });
  });

  it('takes a size and gives charts their axes', () => {
    const question = parseQuestion(
      '01_gmv.sql',
      '-- name: GMV\n-- description: d\n-- display: scalar\n-- size: 6x3\nSELECT 1 AS "GMV";',
    );
    expect([question.width, question.height]).toEqual([6, 3]);
    expect(visualizationSettings(question)).toEqual({});
    expect(visualizationSettings(parseQuestion('05_sales.sql', LINE))).toEqual({
      'graph.dimensions': ['Day'],
      'graph.metrics': ['GMV', 'Net sales'],
    });
  });

  it.each([
    ['sales.sql', LINE, 'name the file NN_words.sql'],
    ['05_sales.sql', LINE.replace('-- display: line', '-- display: pie'), 'display must be one of'],
    ['05_sales.sql', LINE.replace('-- x: Day\n', ''), 'needs x and y'],
    ['05_sales.sql', LINE.replace('-- display: line', '-- display: table'), 'takes no x or y'],
    ['05_sales.sql', LINE.replace('-- name: Sales by day\n', ''), 'needs a name'],
    [
      '05_sales.sql',
      LINE.replace('-- display: line', '-- display: line\n-- size: 25x6'),
      'size must be',
    ],
    [
      '05_sales.sql',
      LINE.replace('-- display: line', '-- colour: red'),
      'unknown header key "colour"',
    ],
    ['05_sales.sql', LINE.replace('platform_daily;', 'platform_daily; SELECT 1;'), 'one statement'],
    ['05_sales.sql', LINE.split('SELECT')[0] ?? '', 'the SQL after the header is empty'],
  ])('refuses %s with a broken header or body (%s)', (file, text, message) => {
    expect(() => parseQuestion(file, text)).toThrow(message);
  });
});

describe('parseQuestions', () => {
  it('refuses two files with one name or one number', () => {
    expect(() =>
      parseQuestions([
        { file: '05_sales.sql', text: LINE },
        { file: '06_more_sales.sql', text: LINE },
      ]),
    ).toThrow('another file is named "Sales by day"');
    expect(() =>
      parseQuestions([
        { file: '05_sales.sql', text: LINE },
        { file: '05_other.sql', text: LINE.replace('Sales by day', 'Other') },
      ]),
    ).toThrow('number 05 is taken');
  });
});

describe('the owner metrics in questions/', () => {
  const questions = realQuestions();

  it('parse, in the order of their numbers', () => {
    expect(questions.length).toBeGreaterThanOrEqual(19);
    expect(questions.map((question) => question.file)).toEqual(
      [...questions.map((question) => question.file)].sort(),
    );
  });

  it('read only the analytics views (the metabase role may read nothing else)', () => {
    for (const question of questions) {
      const schemas = [...question.sql.matchAll(/\b(?:from|join)\s+([a-z_]+)\./gi)].map(
        (match) => match[1],
      );
      expect(schemas, question.file).not.toHaveLength(0);
      expect(new Set(schemas), question.file).toEqual(new Set(['analytics']));
    }
  });

  it('name every chart axis as a column the SQL answers', () => {
    for (const question of questions) {
      for (const column of [question.x, ...question.y].filter((value) => value !== null)) {
        expect(question.sql, `${question.file}: ${String(column)}`).toContain(
          `AS "${String(column)}"`,
        );
      }
    }
  });

  it('fill every dashboard row edge to edge, so the dashboard has no holes', () => {
    const places = layOut(questions);
    /** @type {Map<number, number>} */
    const widths = new Map();
    for (const place of places) widths.set(place.row, (widths.get(place.row) ?? 0) + place.sizeX);
    for (const [row, width] of widths) expect(width, `row ${String(row)}`).toBe(GRID_COLUMNS);
  });
});
