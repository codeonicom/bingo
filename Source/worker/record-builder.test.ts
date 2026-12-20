// What a game record says about how each board was made, for a Build room: the label, the pattern, the cells edited
// and the boards the seat went through, ending with the one played.
import { describe, expect, it } from 'vitest';
import { choosePattern, jumble, SETUP_GRACE_MS } from '../shared/builder';
import {
  type Game,
  join,
  newGame,
  place,
  type PlayerAccount,
  type Seat,
  turnTimedOut,
} from '../shared/game';
import { patternBoard } from '../shared/patterns';
import { rankKey, rankOf } from '../shared/rank';
import { gameRecord } from './record';

const account: PlayerAccount = { id: 'f-1', kind: 'full', handle: 'ann' };
const NOW = 1_000;
const INORDER = Array.from({ length: 25 }, (_, index) => index + 1);

function building(): Game {
  const game = newGame('abc234', {
    word: 'BINGO',
    fill: 'manual',
    starts: 'creator',
    turnSeconds: 30,
  });
  join(game, 'a', 'Ann', NOW, undefined, account);
  join(game, 'b', 'Bob', NOW);
  return game;
}

/** Both boards in (the second seat takes its own draft), the game over as a win for seat 0, and its record. */
function recordOf(game: Game, seat: Seat) {
  if (!game.players[0]!.board) place(game, 0, game.drafts![0]!.board, NOW);
  if (!game.players[1]!.board)
    place(game, 1, game.drafts?.[1]?.board ?? [...INORDER].reverse(), NOW);
  game.phase = 'finished';
  game.result = { winner: 0, reason: 'win' };
  return gameRecord(game, 'uid', NOW + 1)!.seats[seat];
}

const key = (board: number[]) => rankKey(rankOf(board)!, 5);

describe('how a Build room records each board', () => {
  it('a board played as dealt is dealt, with nothing edited and one step on its path', () => {
    const game = building();
    const dealt = [...game.drafts![0]!.board];
    expect(recordOf(game, 0)).toMatchObject({
      boardHow: 'dealt',
      boardPattern: null,
      edited: 0,
      boardPath: [[key(dealt), 'dealt', null]],
    });
  });

  it('a jumbled board is jumbled, and the path runs dealt, then jumbled', () => {
    const game = building();
    const dealt = [...game.drafts![0]!.board];
    jumble(game, 0, NOW);
    const jumbled = [...game.drafts![0]!.board];
    expect(recordOf(game, 0)).toMatchObject({
      boardHow: 'jumbled',
      edited: 0,
      boardPath: [
        [key(dealt), 'dealt', null],
        [key(jumbled), 'jumbled', null],
      ],
    });
  });

  it('a pattern is recorded with its id, and a swap of two cells on it is edited, and carries no pattern', () => {
    const plain = building();
    choosePattern(plain, 0, 'snake', NOW);
    expect(recordOf(plain, 0)).toMatchObject({
      boardHow: 'pattern',
      boardPattern: 'snake',
      edited: 0,
    });
    const game = building();
    choosePattern(game, 0, 'snake', NOW);
    const edited = [...patternBoard('snake', 5)!];
    [edited[0], edited[24]] = [edited[24], edited[0]];
    place(game, 0, edited, NOW);
    const seat = recordOf(game, 0);
    expect(seat).toMatchObject({ boardHow: 'edited', boardPattern: null, edited: 2 });
    expect(seat.boardPath!.map((step) => step[1])).toEqual(['dealt', 'pattern', 'edited']);
    expect(seat.boardPath!.at(-1)).toEqual([key(edited), 'edited', null]);
  });

  it('a board built from empty is placed', () => {
    const game = building();
    place(
      game,
      0,
      Array.from({ length: 25 }, (_, index) => 25 - index),
      NOW,
      undefined,
      true
    );
    expect(recordOf(game, 0)).toMatchObject({ boardHow: 'placed', boardPattern: 'countdown' }); // it IS Countdown
  });

  it('ends the path with the board played when the seat came back to an earlier pattern', () => {
    const game = building();
    choosePattern(game, 0, 'gallop', NOW);
    choosePattern(game, 0, 'staircase', NOW);
    choosePattern(game, 0, 'gallop', NOW);
    const seat = recordOf(game, 0);
    expect(seat.boardPath!.map((step) => step[2])).toEqual([null, 'gallop', 'staircase', 'gallop']);
    expect(seat).toMatchObject({ boardHow: 'pattern', boardPattern: 'gallop' });
  });

  it('a board the setup clock played is recorded as the draft it was', () => {
    const game = building();
    choosePattern(game, 1, 'countdown', NOW);
    turnTimedOut(game, NOW + 60_000 + SETUP_GRACE_MS);
    game.phase = 'finished';
    game.result = { winner: 1, reason: 'win' };
    const seat = gameRecord(game, 'uid', NOW + 1)!.seats[1];
    expect(seat).toMatchObject({ boardHow: 'pattern', boardPattern: 'countdown', edited: 0 });
  });

  it('a room saved before the builder keeps the label it always had', () => {
    const game = building();
    delete game.drafts;
    delete game.edits;
    game.boardLog = [];
    place(
      game,
      0,
      Array.from({ length: 25 }, (_, index) => index + 1),
      NOW
    );
    const seat = recordOf(game, 0);
    expect(seat).toMatchObject({ boardHow: 'placed', edited: null });
  });
});
