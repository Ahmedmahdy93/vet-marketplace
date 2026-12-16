// @ts-check
import { GRID_COLUMNS } from './questions.js';

/**
 * @typedef {{ row: number; col: number; sizeX: number; sizeY: number }} Place
 */

/**
 * Lays cards out in reading order on Metabase's 24-column grid: left to right, and on a new row
 * when the next card does not fit beside the ones before it. A row is as tall as its tallest card.
 * (Metabase mirrors the grid for right-to-left languages itself.)
 * @param {{ width: number; height: number }[]} cards
 * @returns {Place[]}
 */
export function layOut(cards) {
  /** @type {Place[]} */
  const places = [];
  let row = 0;
  let col = 0;
  let rowHeight = 0;
  for (const { width, height } of cards) {
    if (col + width > GRID_COLUMNS) {
      row += rowHeight;
      col = 0;
      rowHeight = 0;
    }
    places.push({ row, col, sizeX: width, sizeY: height });
    col += width;
    rowHeight = Math.max(rowHeight, height);
  }
  return places;
}
