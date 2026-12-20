import { describe, expect, it } from 'vitest';
import type { BoardLogEntry } from '../shared/game';
import { boardCount, rankKey, rankOf } from '../shared/rank';
import { patternBoard } from '../shared/patterns';
import { BATCH_SIZE, batchesOf, dayOf } from './board-batch';
import { DAY } from './saved';

const entry = (board: number[], how: BoardLogEntry['how'] = 'dealt', at = 5): BoardLogEntry => ({
  seat: 0,
  round: 1,
  board,
  how,
  pattern: how === 'pattern' ? 'countdown' : null,
  at,
  played: false,
});
const inOrder = Array.from({ length: 25 }, (_, index) => index + 1);

describe('board batches', () => {
  it('keeps the rank and shape as zero-padded text, not the board', () => {
    const [batch] = batchesOf([entry([...inOrder].reverse())], 5, 99);
    expect(batch).toMatchObject({ n: 5, at: 99, dealtIn: 'server' });
    expect(batch!.deals[0]).toEqual({
      rank: '15511210043330985983999999',
      shape: '00000000000000000000000000',
      line: 99,
      at: 0,
      how: 'dealt',
      pattern: null,
      played: false,
    });
    expect(JSON.stringify(batch)).not.toContain('"board"');
  });
  it('puts the first board at the start of the line and every board in the bucket of its rank', () => {
    const [batch] = batchesOf([entry(inOrder), entry(patternBoard('snake', 5)!)], 5, 1);
    const snake = rankOf(patternBoard('snake', 5)!)!;
    expect(batch!.deals.map((deal) => deal.line)).toEqual([
      0,
      Number((snake * 100n) / boardCount(5)),
    ]);
    expect(batch!.deals[0]!.rank).toBe(rankKey(0n, 5));
  });
  it('leaves the line empty for a board that was not made by chance', () => {
    const [batch] = batchesOf(
      [
        entry(inOrder, 'pattern'),
        entry(inOrder, 'edited'),
        entry(inOrder, 'placed'),
        entry(inOrder, 'jumbled'),
      ],
      5,
      1
    );
    expect(batch!.deals.map((deal) => deal.line)).toEqual([null, null, null, 0]);
  });
  it('splits into batches of at most ten, each with an id of its own, and leaves out what is not a board', () => {
    const entries = Array.from({ length: 23 }, () => entry(inOrder));
    entries.push(entry([1, 2, 3]));
    const batches = batchesOf(entries, 5, 1);
    expect(batches.map((batch) => batch.deals.length)).toEqual([BATCH_SIZE, BATCH_SIZE, 3]);
    expect(new Set(batches.map((batch) => batch.id)).size).toBe(3);
  });
  it('makes nothing from an empty log', () => expect(batchesOf([], 5, 1)).toEqual([]));
  it('keeps the day a board was seen, not the moment, in every time of the batch', () => {
    const moment = 20_000 * DAY + 12_345_678;
    const [batch] = batchesOf([entry(inOrder, 'dealt', moment)], 5, moment + 5);
    expect(batch!.deals[0]!.at).toBe(20_000 * DAY);
    expect(dayOf(20_000 * DAY)).toBe(20_000 * DAY);
    expect(dayOf(20_000 * DAY - 1)).toBe(19_999 * DAY);
  });
});
