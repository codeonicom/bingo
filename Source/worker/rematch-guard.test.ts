import { describe, expect, it } from 'vitest';
import { newGame } from '../shared/game';
import { refuseRematch } from './rematch-guard';
import { newSaved, queueRecord } from './saved';
import type { GameRecord } from './record';

const saved = () =>
  newSaved(
    newGame('abc234', { word: 'BINGO', fill: 'random', starts: 'random', turnSeconds: 30 }),
    'x',
    0
  );
const limiter = (success: boolean | 'throws') =>
  ({
    limit: async () => (success === 'throws' ? Promise.reject(new Error('down')) : { success }),
  }) as unknown as RateLimit;

describe('refusing a rematch', () => {
  it('lets one through that nothing holds back', async () => {
    expect(await refuseRematch(saved(), '203.0.113.7', limiter(true))).toBeNull();
  });
  it('refuses while the database is behind', async () => {
    const s = saved();
    for (let i = 0; i < 5; i++) queueRecord(s, { id: 'r' + i } as GameRecord);
    expect(await refuseRematch(s, undefined, undefined)).toBe(
      'The last games are still being saved. Try again in a moment.'
    );
  });
  it('refuses an address over its limit, and lets through a failing limit, no limit or no address', async () => {
    expect(await refuseRematch(saved(), '203.0.113.7', limiter(false))).toContain('Too many');
    expect(await refuseRematch(saved(), '203.0.113.7', limiter('throws'))).toBeNull();
    expect(await refuseRematch(saved(), '203.0.113.7', undefined)).toBeNull();
    expect(await refuseRematch(saved(), undefined, limiter(false))).toBeNull();
  });
});
