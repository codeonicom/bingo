import { createElement as h, Fragment, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Result, Seat } from '../shared/game';
import type { PlayerState as Shown } from '../shared/messages';
import type { CalledOff } from '../shared/game';
import { calledOffSaid, scoreSaid } from './resultWords';

const text = (node: ReactNode) =>
  renderToStaticMarkup(h(Fragment, null, node))
    .replace(/<[^>]*>|<!-- -->/g, '')
    .replace(/&#x27;/g, "'");

const player = (name: string, score: number) => ({ name, score }) as unknown as Shown;

const said = (
  result: Result,
  scores: [number, number],
  calledBy: Seat,
  lastByClock = false
): string =>
  text(
    scoreSaid({
      result,
      you: 0,
      players: [player('Ann', scores[0]), player('Hana', scores[1])],
      called: [3, 17],
      calledBy: [calledBy === 0 ? 1 : 0, calledBy],
      word: 'BINGO',
      lastByClock,
    })
  );

describe('the score on a finished game', () => {
  const win: Result = { winner: 0, reason: 'win' };
  const loss: Result = { winner: 1, reason: 'win' };
  it.each([
    [win, [5, 3], 0, 'You won 5 to 3, on your 17.'],
    [win, [5, 3], 1, "You won 5 to 3, on Hana's 17."],
    [loss, [0, 5], 0, 'Hana won 5 to 0, on your 17.'],
    [loss, [2, 6], 1, "Hana won 5 to 2, on Hana's 17."],
    [{ winner: null, reason: 'draw' }, [5, 6], 0, '5 lines each, on your 17.'],
    [{ winner: null, reason: 'draw' }, [5, 5], 1, "5 lines each, on Hana's 17."],
  ] as const)('%j %j, called by seat %i', (result, scores, by, words) => {
    expect(said(result, [...scores], by)).toBe(words);
  });

  it('says when the clock made the finishing call', () => {
    expect(said(win, [5, 1], 1, true)).toBe(
      "You won 5 to 1, on 17, called when Hana's time ran out."
    );
    expect(said(loss, [1, 5], 0, true)).toBe(
      'Hana won 5 to 1, on 17, called when your time ran out.'
    );
  });

  it('says nothing for a game that did not end on lines', () => {
    expect(said({ winner: 0, reason: 'resign' }, [1, 2], 0)).toBe('');
    expect(said({ winner: 0, reason: 'forfeit' }, [1, 2], 0)).toBe('');
    expect(said({ winner: null, reason: 'abandoned' }, [0, 0], 0)).toBe('');
  });
});

describe('why a game was called off', () => {
  it('says why a game was called off, and what that means for this player', () => {
    const player = (account: string | null) => ({ account }) as never;
    const said = (calledOff: CalledOff | null, by: 0 | 1 = 1, account: string | null = null) =>
      calledOffSaid({
        calledOff,
        you: 0,
        players: [player(account), player(null)],
        result: { reason: 'abandoned', by },
      } as never);
    expect(said('clock')).toBe(
      'The first move did not come within 15 seconds, so the game was called off. It does not count.'
    );
    expect(said('player')).toBe('It was called off before it got going. It does not count.');
    expect(said('cleared')).toBe('It was left for a day, so it was called off. It does not count.');
    expect(said(null)).toBe('It was called off before it was played out. It does not count.');
    expect(said('clock', 0, 'account-1')).toBe(
      'The first move did not come within 15 seconds, so the game was called off. This counts as an abandoned game for you.'
    );
  });
});
