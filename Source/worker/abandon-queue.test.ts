import { describe, expect, it } from 'vitest';
import { giveUp, join, newGame, type PlayerAccount, turnTimedOut } from '../shared/game';
import { abandonWritten, keepAbandon } from './abandon-queue';
import {
  DAY,
  mayDelete,
  newSaved,
  nextAlarmAt,
  queueRecord,
  recordFailed,
  RETRY_FIRST_MS,
  type Saved,
} from './saved';
import type { GameRecord } from './record';

const full: PlayerAccount = { id: 'f-1', kind: 'full', handle: 'ann' };
const guest: PlayerAccount = { id: 'g-1', kind: 'guest', handle: null };

/** A room whose two players are seated and play has begun, seat 0 to move; seat 1 or both may have no account. */
function room(accounts: [PlayerAccount | null, PlayerAccount | null] = [full, guest]): Saved {
  const saved = newSaved(
    newGame('abc234', { word: 'BINGO', fill: 'random', starts: 'creator', turnSeconds: 30 }),
    'https://x',
    0
  );
  join(saved.game, 'a', 'Ann', 1, undefined, accounts[0]);
  join(saved.game, 'b', 'Bob', 2, undefined, accounts[1]);
  return saved;
}

describe('keeping the abandon of a game called off', () => {
  it('keeps one note, for the player the game was waiting on, with the game id and the time', () => {
    const saved = room();
    turnTimedOut(saved.game, saved.game.deadline!); // seat 0's first move ran out
    keepAbandon(saved, 77, true);
    expect(saved.abandons).toEqual([{ gameId: saved.uid + ':1', accountId: 'f-1', at: 77 }]);
  });

  it('charges the other seat when that is who it was waiting on', () => {
    const saved = room();
    giveUp(saved.game, 1); // seat 1 calls it off while seat 0 is to move and has not
    keepAbandon(saved, 5, true);
    expect(saved.abandons!.map((note) => note.accountId)).toEqual(['f-1']);
    const other = room();
    giveUp(other.game, 0); // seat 0, who is to move, walks away
    keepAbandon(other, 5, true);
    expect(other.abandons!.map((note) => note.accountId)).toEqual(['f-1']);
    const third = room();
    third.game.turn = 1;
    third.game.deadline = 0;
    turnTimedOut(third.game, 1); // seat 1's first move ran out
    keepAbandon(third, 5, true);
    expect(third.abandons!.map((note) => note.accountId)).toEqual(['g-1']);
  });

  it('keeps nothing when the charged player has no account, since there is no count to add to', () => {
    const saved = room([null, guest]);
    turnTimedOut(saved.game, saved.game.deadline!);
    keepAbandon(saved, 1, true);
    expect(saved.abandons ?? []).toEqual([]);
  });

  it('keeps nothing when nobody is charged', () => {
    const saved = room();
    saved.game.solo = true;
    giveUp(saved.game, 0);
    keepAbandon(saved, 1, true);
    expect(saved.abandons ?? []).toEqual([]);
  });

  it('keeps nothing for a game that was not called off, or with no database (a preview)', () => {
    const playing = room();
    keepAbandon(playing, 1, true);
    expect(playing.abandons ?? []).toEqual([]);
    const preview = room();
    turnTimedOut(preview.game, preview.game.deadline!);
    keepAbandon(preview, 1, false);
    expect(preview.abandons ?? []).toEqual([]);
    expect(mayDelete(preview, DAY)).toBe(true);
  });

  it('keeps one note for a game however often it is offered', () => {
    const saved = room();
    turnTimedOut(saved.game, saved.game.deadline!);
    keepAbandon(saved, 1, true);
    keepAbandon(saved, 2, true);
    expect(saved.abandons).toHaveLength(1);
  });
});

describe('an abandon waiting for the database', () => {
  const waiting = () => {
    const saved = room();
    turnTimedOut(saved.game, saved.game.deadline!);
    keepAbandon(saved, 1, true);
    return saved;
  };

  it('keeps the room from deleting itself, and sets the alarm for its first try', () => {
    const saved = waiting();
    expect(mayDelete(saved, saved.lastActive + DAY)).toBe(false);
    expect(nextAlarmAt(saved)).toBe(saved.lastActive + RETRY_FIRST_MS);
  });

  it('shares the back-off of the records, and does not reset it when a record is queued behind it', () => {
    const saved = waiting();
    recordFailed(saved, 100);
    queueRecord(saved, { id: 'x', reason: 'win', finishedAt: 1 } as GameRecord);
    expect(saved.retries).toBe(1);
    expect(saved.retryAt).toBe(100 + RETRY_FIRST_MS);
  });

  it('starts the back-off afresh once the last one is written, and lets the room go', () => {
    const saved = waiting();
    recordFailed(saved, 100);
    abandonWritten(saved, saved.uid + ':1');
    expect(saved).toMatchObject({ abandons: [], retries: 0, retryAt: null });
    expect(mayDelete(saved, saved.lastActive + DAY)).toBe(true);
  });

  it('is read from a room saved before abandons were kept as waiting for nothing', () => {
    const old = room();
    delete old.abandons;
    expect(mayDelete(old, old.lastActive + DAY)).toBe(true);
  });
});
