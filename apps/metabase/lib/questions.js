// @ts-check
/**
 * The owner metrics are SQL files over the analytics views (`questions/NN_slug.sql`, shown in the
 * order of their numbers). A header of `-- key: value` lines says how Metabase shows each one; the
 * SQL after it runs as it is, as the `metabase` role, which may read the analytics views only.
 *
 * Header keys: `name` and `description` (what the card says), `display` (scalar, line, bar, row or
 * table), `size` (`<width>x<height>` on Metabase's 24-column dashboard grid; a default per
 * display), and for the charts `x` (the column along the axis) and `y` (the measured columns,
 * separated by commas).
 */

export const DISPLAYS = /** @type {const} */ (['scalar', 'line', 'bar', 'row', 'table']);
export const GRID_COLUMNS = 24;

/** @typedef {(typeof DISPLAYS)[number]} Display */

/**
 * @typedef {{
 *   file: string;
 *   name: string;
 *   description: string;
 *   display: Display;
 *   width: number;
 *   height: number;
 *   x: string | null;
 *   y: string[];
 *   sql: string;
 * }} Question
 */

/** @type {Record<Display, [number, number]>} */
const DEFAULT_SIZE = { scalar: [6, 3], line: [12, 6], bar: [12, 6], row: [12, 8], table: [12, 8] };
const CHARTS = new Set(['line', 'bar', 'row']);
const KEYS = new Set(['name', 'description', 'display', 'size', 'x', 'y']);
const FILE_NAME = /^\d{2}_[a-z0-9_]+\.sql$/;

export class QuestionError extends Error {
  /** @param {string} file @param {string} message */
  constructor(file, message) {
    super(`${file}: ${message}`);
    this.name = 'QuestionError';
  }
}

/**
 * Reads one question file.
 * @param {string} file the file's name, `NN_slug.sql`
 * @param {string} text
 * @returns {Question}
 */
export function parseQuestion(file, text) {
  if (!FILE_NAME.test(file)) {
    throw new QuestionError(file, 'name the file NN_words.sql (two digits, lowercase words)');
  }
  /** @type {Map<string, string>} */
  const header = new Map();
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let index = 0;
  for (; index < lines.length; index++) {
    const match = /^--\s*([a-z]+):\s*(.*?)\s*$/.exec(lines[index] ?? '');
    if (!match) break;
    const [, key = '', value = ''] = match;
    if (!KEYS.has(key)) throw new QuestionError(file, `unknown header key "${key}"`);
    if (header.has(key)) throw new QuestionError(file, `"${key}" is given twice`);
    header.set(key, value);
  }
  const sql = lines
    .slice(index)
    .join('\n')
    .trim()
    // Metabase runs the text as one statement; the semicolon is there for psql.
    .replace(/;\s*$/, '');
  if (!sql) throw new QuestionError(file, 'the SQL after the header is empty');
  if (sql.includes(';')) throw new QuestionError(file, 'write one statement, without semicolons');

  const name = header.get('name');
  const description = header.get('description');
  const display = header.get('display');
  if (!name) throw new QuestionError(file, 'the header needs a name');
  if (!description) throw new QuestionError(file, 'the header needs a description');
  if (!isDisplay(display)) {
    throw new QuestionError(file, `display must be one of ${DISPLAYS.join(', ')}`);
  }

  const [width, height] = sizeOf(file, header.get('size'), display);
  const x = header.get('x') ?? null;
  const y = (header.get('y') ?? '')
    .split(',')
    .map((column) => column.trim())
    .filter(Boolean);
  if (CHARTS.has(display)) {
    if (!x || y.length === 0) throw new QuestionError(file, `a ${display} chart needs x and y`);
  } else if (x !== null || y.length > 0) {
    throw new QuestionError(file, `a ${display} card takes no x or y`);
  }
  return { file, name, description, display, width, height, x, y, sql };
}

/**
 * Reads every question and checks that names are unique and files are numbered once each.
 * @param {{ file: string; text: string }[]} files
 * @returns {Question[]} in the order of their numbers
 */
export function parseQuestions(files) {
  const questions = files
    .map(({ file, text }) => parseQuestion(file, text))
    .sort((a, b) => a.file.localeCompare(b.file));
  const names = new Set();
  const numbers = new Set();
  for (const question of questions) {
    if (names.has(question.name)) {
      throw new QuestionError(question.file, `another file is named "${question.name}"`);
    }
    const number = question.file.slice(0, 2);
    if (numbers.has(number)) throw new QuestionError(question.file, `number ${number} is taken`);
    names.add(question.name);
    numbers.add(number);
  }
  return questions;
}

/**
 * How Metabase draws the card: charts name their axis and measured columns.
 * @param {Question} question
 * @returns {Record<string, unknown>}
 */
export function visualizationSettings(question) {
  if (!question.x) return {};
  return { 'graph.dimensions': [question.x], 'graph.metrics': question.y };
}

/**
 * @param {string} file
 * @param {string | undefined} size
 * @param {Display} display
 * @returns {[number, number]}
 */
function sizeOf(file, size, display) {
  if (size === undefined) return DEFAULT_SIZE[display];
  const match = /^(\d+)x(\d+)$/.exec(size);
  const width = Number(match?.[1]);
  const height = Number(match?.[2]);
  if (!match || width < 1 || width > GRID_COLUMNS || height < 2 || height > 20) {
    throw new QuestionError(file, `size must be <width>x<height>, width 1 to ${GRID_COLUMNS}`);
  }
  return [width, height];
}

/** @param {string | undefined} value @returns {value is Display} */
function isDisplay(value) {
  return DISPLAYS.some((display) => display === value);
}
