// @ts-check
import { describe, expect, it } from 'vitest';
import { layOut } from './layout.js';

describe('layOut', () => {
  it('fills rows left to right and starts a new row when a card does not fit', () => {
    expect(
      layOut([
        { width: 6, height: 3 },
        { width: 6, height: 3 },
        { width: 12, height: 6 },
        { width: 24, height: 8 },
        { width: 12, height: 6 },
      ]),
    ).toEqual([
      { row: 0, col: 0, sizeX: 6, sizeY: 3 },
      { row: 0, col: 6, sizeX: 6, sizeY: 3 },
      { row: 0, col: 12, sizeX: 12, sizeY: 6 },
      { row: 6, col: 0, sizeX: 24, sizeY: 8 },
      { row: 14, col: 0, sizeX: 12, sizeY: 6 },
    ]);
  });
});
