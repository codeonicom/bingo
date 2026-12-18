import { describe, expect, it } from 'vitest';
import { call, type Game, join, newGame, pause, type TurnSeconds } from '../shared/game';
import { nudge, reaction, type SocketNote } from './signals';

const NOW = 1_000_000;
const SECOND = 1000;

/** Both have moved, so it is seat 0's turn, begun at NOW. Seat 1 is the one waiting, and may nudge. */
function midGame(turnSeconds: TurnSeconds = 30): Game {
  const game = newGame('abc234', { word: 'BINGO', fill: 'random', starts: 'creator', turnSeconds });
  join(game, 'key-a', 'Ann', NOW);
  join(game, 'key-b', 'Bob', NOW);
  expect(call(game, 0, 1, NOW)).toBeNull();
  expect(call(game, 1, 2, NOW)).toBeNull();
  return game;
}

/** What the receiver's socket holds: seat 0, nobody has nudged yet. */
const fresh: SocketNote = { seat: 0 };
const sent = (result: ReturnType<typeof nudge>) => result as { note: SocketNote; nextAt: number };

describe('a nudge', () => {
  it("waits for 15 seconds of the other player's turn", () => {
    const game = midGame();
    expect(typeof nudge(game, 1, fresh, NOW + 14_900)).toBe('string');
    const result = sent(nudge(game, 1, fresh, NOW + 15_000));
    expect(result.note).toEqual({ seat: 0, nudges: { turn: '1:2', count: 1, at: NOW + 15_000 } });
    expect(result.nextAt).toBe(NOW + 15_000 + 10 * SECOND);
  });

  it('is allowed with no limit just the same, however long the turn has gone on', () => {
    const game = midGame(0);
    expect(game.deadline).toBeNull();
    expect(typeof nudge(game, 1, fresh, NOW + 14_999)).toBe('string');
    expect(sent(nudge(game, 1, fresh, NOW + 16 * SECOND)).nextAt).toBe(NOW + 26 * SECOND);
    expect(sent(nudge(game, 1, fresh, NOW + 5 * 3_600_000)).note.nudges!.count).toBe(1);
  });

  it('waits 7 seconds for a first move on the 15-second clock, and 15 with no limit', () => {
    const first = newGame('abc234', {
      word: 'BINGO',
      fill: 'random',
      starts: 'creator',
      turnSeconds: 30,
    });
    join(first, 'key-a', 'Ann', NOW);
    join(first, 'key-b', 'Bob', NOW);
    expect(typeof nudge(first, 1, fresh, NOW + 6_900)).toBe('string');
    expect(nudge(first, 1, fresh, NOW + 7_000)).toMatchObject({ nextAt: NOW + 17_000 });
    const free = newGame('abc234', {
      word: 'BINGO',
      fill: 'random',
      starts: 'creator',
      turnSeconds: 0,
    });
    join(free, 'key-a', 'Ann', NOW);
    join(free, 'key-b', 'Bob', NOW);
    expect(typeof nudge(free, 1, fresh, NOW + 14_900)).toBe('string');
    expect(typeof nudge(free, 1, fresh, NOW + 15_000)).toBe('object');
  });

  it('is not allowed on your own turn, which is dropped without a word', () => {
    expect(nudge(midGame(), 0, fresh, NOW + 20 * SECOND)).toBeNull();
  });

  it('is dropped without a word when the game is not being played', () => {
    const waiting = newGame('abc234', {
      word: 'BINGO',
      fill: 'random',
      starts: 'creator',
      turnSeconds: 30,
    });
    join(waiting, 'key-a', 'Ann', NOW);
    expect(nudge(waiting, 1, fresh, NOW + 60 * SECOND)).toBeNull();
    const done = midGame();
    done.phase = 'finished';
    expect(nudge(done, 1, fresh, NOW + 60 * SECOND)).toBeNull();
  });

  it('is refused while the game is paused', () => {
    const game = midGame();
    expect(pause(game, 0, NOW + 5 * SECOND)).toBeNull();
    expect(nudge(game, 1, fresh, NOW + 60 * SECOND)).toBe('The game is paused.');
  });

  it('can be sent again 10 seconds later, twice, and then once a minute', () => {
    const game = midGame(0);
    let note = fresh;
    const at = (seconds: number) => nudge(game, 1, note, NOW + seconds * SECOND);
    note = sent(at(15)).note; // first
    expect(typeof at(24.9)).toBe('string');
    const second = sent(at(25));
    expect(second.nextAt).toBe(NOW + 35 * SECOND);
    note = second.note;
    expect(typeof at(34.9)).toBe('string');
    const third = sent(at(35));
    expect(third.nextAt).toBe(NOW + 95 * SECOND); // after the third the wait is a minute
    note = third.note;
    expect(typeof at(94.9)).toBe('string');
    expect(at(94.9)).toBe('You can nudge again in a moment.');
    expect(sent(at(95)).note.nudges!.count).toBe(4);
  });

  it('starts afresh in a new turn', () => {
    const game = midGame(0);
    const used = sent(nudge(game, 1, fresh, NOW + 15 * SECOND)).note;
    expect(call(game, 0, 3, NOW + 16 * SECOND)).toBeNull(); // seat 0 moves; now seat 1 is on, and seat 0 may nudge
    expect(call(game, 1, 4, NOW + 17 * SECOND)).toBeNull(); // back to seat 0, turn begun at 17 s
    expect(typeof nudge(game, 1, used, NOW + 31 * SECOND)).toBe('string'); // 14 s into the turn
    expect(nudge(game, 1, used, NOW + 32 * SECOND)).toMatchObject({
      note: { nudges: { turn: '1:4', count: 1 } },
    });
  });

  it('is limited by a note saved before nudges existed, which has only a seat', () => {
    const old = JSON.parse('{"seat":0}') as SocketNote;
    expect(nudge(midGame(), 1, old, NOW + 15 * SECOND)).toMatchObject({
      note: { seat: 0, nudges: { count: 1 } },
    });
  });

  it('works for a game saved before the turn start was kept, from its deadline', () => {
    const game = midGame();
    delete game.turnStartedAt;
    delete game.turnSeconds;
    expect(typeof nudge(game, 1, fresh, NOW + 14_900)).toBe('string');
    expect(typeof nudge(game, 1, fresh, NOW + 15_000)).toBe('object');
  });

  it('does not change the game or the note it was given', () => {
    const game = midGame();
    const before = structuredClone(game);
    const note = { seat: 0 as const };
    nudge(game, 1, note, NOW + 20 * SECOND);
    expect(game).toEqual(before);
    expect(note).toEqual({ seat: 0 });
  });
});

describe('a reaction', () => {
  it('goes through and is stamped, with the seat kept', () => {
    expect(reaction({ seat: 1 }, 'clap', NOW)).toEqual({ seat: 1, reactedAt: NOW });
  });

  it('waits 2 seconds after the one before', () => {
    const note = reaction(fresh, 'clap', NOW)!;
    expect(reaction(note, 'clap', NOW + 1_900)).toBeNull();
    expect(reaction(note, 'gg', NOW + 2_000)).toEqual({ seat: 0, reactedAt: NOW + 2_000 });
  });

  it('is dropped for an id that is not in the list, without using up the wait', () => {
    expect(reaction(fresh, 'nope', NOW)).toBeNull();
    expect(reaction(fresh, 'toString', NOW)).toBeNull();
    expect(reaction(fresh, 7, NOW)).toBeNull();
    expect(reaction(fresh, undefined, NOW)).toBeNull();
  });

  it('and a nudge do not hold each other up', () => {
    const game = midGame();
    const nudged = sent(nudge(game, 1, fresh, NOW + 15 * SECOND)).note;
    const both = reaction(nudged, 'clap', NOW + 15 * SECOND)!;
    expect(both.nudges).toEqual(nudged.nudges);
    expect(typeof nudge(game, 1, both, NOW + 15 * SECOND)).toBe('string'); // the nudge limit still holds
    const again = sent(nudge(game, 1, both, NOW + 25 * SECOND));
    expect(again.note.reactedAt).toBe(NOW + 15 * SECOND); // and a nudge leaves the reaction time alone
  });
});
