import { createElement as h, Fragment, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PlayerState, RoomState } from '../shared/messages';
import { turnWords, yourTurnSaid } from './Turn';

/** The words as a player reads them: the markup with its tags taken out. */
const text = (node: ReactNode) =>
  renderToStaticMarkup(h(Fragment, null, node))
    .replace(/<[^>]*>/g, '')
    .replace(/&#x27;/g, "'");

const name = h('bdi', null, 'Bob');

describe('yourTurnSaid', () => {
  const WAITING = 'Bob is waiting. Miss one more and you lose.';
  const LOSE = ' Miss one more and you lose.';
  // Every combination of a first move, a turn already lost, a nudge and a number just called.
  const rows: [boolean, number, boolean, number | undefined, string][] = [
    [true, 0, false, undefined, 'Make your first move, or the game is called off.'],
    [true, 0, false, 14, 'Make your first move, or the game is called off.'],
    [true, 0, true, undefined, 'Make your first move, or the game is called off.'],
    [true, 0, true, 14, 'Make your first move, or the game is called off.'],
    [true, 1, false, undefined, 'Make your first move, or the game is called off.'],
    [true, 1, false, 14, 'Make your first move, or the game is called off.'],
    [true, 1, true, undefined, 'Make your first move, or the game is called off.'],
    [true, 1, true, 14, 'Make your first move, or the game is called off.'],
    [false, 1, false, undefined, LOSE],
    [false, 1, false, 14, 'Bob called 14.' + LOSE],
    [false, 1, true, undefined, WAITING],
    [false, 1, true, 14, WAITING],
    [false, 0, false, undefined, 'Call a number.'],
    [false, 0, false, 14, 'Bob called 14.'],
    [false, 0, true, undefined, 'Bob is waiting for you.'],
    [false, 0, true, 14, 'Bob is waiting for you.'],
  ];
  it.each(rows)(
    'first move %s, missed %i, nudged %s, last %s',
    (firstMove, missed, nudged, last, said) => {
      expect(text(yourTurnSaid({ name, firstMove, missed, nudged, last }))).toBe(said);
    }
  );

  it('keeps the other call after a missed turn, and leads with the miss only on the turn after it', () => {
    const after = { name, firstMove: false, missed: 1, nudged: false, last: 14 };
    expect(text(yourTurnSaid({ ...after, byClock: true }))).toBe(
      'Bob ran out of time, so 14 was called.' + LOSE
    );
    expect(text(yourTurnSaid({ ...after, missedNumber: 12 }))).toBe(
      'You missed a turn, so 12 was called for you. Bob called 14.' + LOSE
    );
  });
});

describe('turnWords', () => {
  const player = (missed: number): PlayerState => ({
    name: 'Ann',
    connected: true,
    score: 0,
    placed: true,
    wantsRematch: false,
    pauseUsed: false,
    missed,
    account: null,
  });
  const words = (
    over: Partial<{
      pause: RoomState['pause'];
      mine: boolean;
      firstMove: boolean;
      reminded: boolean;
      nudged: boolean;
      missed: number;
      last: number | undefined;
      byClock: boolean;
    }>
  ) => {
    const { pause = null, missed = 0, byClock = false, ...rest } = over;
    const state = {
      you: 0,
      players: [player(missed), null],
      pause,
      lastByClock: byClock,
    } as unknown as RoomState;
    return text(
      turnWords({
        state,
        name,
        mine: false,
        firstMove: false,
        reminded: false,
        nudged: false,
        last: undefined,
        ...rest,
      })
    );
  };

  it('says who paused', () => {
    expect(words({ pause: { by: 0 } })).toBe('You paused the game.');
    expect(words({ pause: { by: 1 } })).toBe('Bob paused the game.');
    // A pause says nothing else, whoever's turn it was.
    expect(words({ pause: { by: 1 }, mine: true, firstMove: true, nudged: true })).toBe(
      'Bob paused the game.'
    );
  });

  it('says it is your turn, and what is asked of you', () => {
    expect(words({ mine: true, firstMove: true })).toBe(
      'Your turn. Make your first move, or the game is called off.'
    );
    expect(words({ mine: true, last: 14 })).toBe('Your turn. Bob called 14.');
    expect(words({ mine: true })).toBe('Your turn. Call a number.');
    expect(words({ mine: true, nudged: true })).toBe('Your turn. Bob is waiting for you.');
    expect(words({ mine: true, reminded: true, last: 14 })).toBe('Still your turn. Bob called 14.');
    expect(words({ mine: true, missed: 1, last: 14 })).toBe(
      'Your turn. Bob called 14. Miss one more and you lose.'
    );
    expect(words({ mine: true, missed: 1, nudged: true, reminded: true })).toBe(
      'Still your turn. Bob is waiting. Miss one more and you lose.'
    );
  });

  it('says when the clock made the call, and whose time ran out', () => {
    expect(words({ mine: true, last: 15, byClock: true })).toBe(
      'Your turn. Bob ran out of time, so 15 was called.'
    );
    expect(words({ last: 15, byClock: true })).toBe(
      "Bob's turn. You ran out of time, so 15 was called for you."
    );
  });

  it('says it is their turn', () => {
    expect(words({ firstMove: true })).toBe("Bob's first move.");
    expect(words({ last: 14 })).toBe("Bob's turn. You called 14.");
    expect(words({})).toBe("Bob's turn. ");
    // Nothing about a nudge or a reminder is said on their turn.
    expect(words({ last: 14, nudged: true, reminded: true })).toBe("Bob's turn. You called 14.");
  });
});
