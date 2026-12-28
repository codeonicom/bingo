import { describe, expect, it } from 'vitest';
import { gameRecord } from '../worker/record';
import {
  call,
  FIRST_MOVE_SECONDS,
  type Game,
  giveUp,
  join,
  moreTime,
  NUDGE_AFTER_SECONDS,
  newGame,
  nudgeAt,
  onFirstMoveClock,
  PAUSE_SECONDS,
  type Player,
  pause,
  place,
  readSettings,
  rematch,
  RESUME_AT_LEAST_MS,
  resume,
  type Seat,
  peekFor,
  stateFor,
  statusFor,
  TIMEOUTS_TO_FORFEIT,
  TURN_SECONDS,
  type TurnSeconds,
  turnStart,
  turnTimedOut,
} from './game';

const NOW = 1_000_000;
const TURN = TURN_SECONDS * 1000;
const FIRST = FIRST_MOVE_SECONDS * 1000;
const PAUSE = PAUSE_SECONDS * 1000;
const inOrder = (n: number) => Array.from({ length: n * n }, (_, index) => index + 1);

/** Both players seated with boards they placed themselves, seat 0 to move. */
function started(
  boards: [number[], number[]] = [inOrder(5), inOrder(5).reverse()],
  word = 'BINGO',
  turnSeconds: TurnSeconds = 30
): Game {
  const game = newGame('abc234', { word, fill: 'manual', starts: 'creator', turnSeconds });
  join(game, 'key-a', 'Ann', NOW);
  join(game, 'key-b', 'Bob', NOW);
  expect(place(game, 0, boards[0], NOW)).toBeNull();
  expect(place(game, 1, boards[1], NOW)).toBeNull();
  return game;
}

/** The same game after each player has called once (seat 0, then seat 1), with seat 0 to move and a full turn. */
function moved(): Game {
  const game = started();
  play(game, [1, 2]);
  return game;
}

/** Players call the given numbers in turn, starting with whoever is to move. */
function play(game: Game, numbers: number[]) {
  for (const number of numbers) expect(call(game, game.turn, number, NOW)).toBeNull();
}

describe('settings', () => {
  it('default to the word BINGO, boards filled at random and a random first turn', () => {
    expect(readSettings({})).toEqual({
      word: 'BINGO',
      fill: 'random',
      starts: 'random',
      turnSeconds: 30,
    });
    expect(readSettings(null)).toEqual({
      word: 'BINGO',
      fill: 'random',
      starts: 'random',
      turnSeconds: 30,
    });
  });

  it('take the board size from the length of the word', () => {
    expect(newGame('x', readSettings({ word: 'lines' })!).n).toBe(5);
    expect(newGame('x', readSettings({ word: 'play' })!).n).toBe(4);
    expect(newGame('x', readSettings({ word: 'triangle' })!).n).toBe(8);
  });

  it('refuse words that are too short, too long or not letters, and unknown choices', () => {
    expect(readSettings({ word: 'abc' })).toBeNull();
    expect(readSettings({ word: 'abcdefghi' })).toBeNull();
    expect(readSettings({ word: 'b1ngo' })).toBeNull();
    expect(readSettings({ fill: 'sequential' })).toBeNull();
    expect(readSettings({ starts: 'nobody' })).toBeNull();
  });
});

describe('joining', () => {
  it('seats the first two players and starts when boards are filled at random', () => {
    const game = newGame('abc234', {
      word: 'BINGO',
      fill: 'random',
      starts: 'creator',
      turnSeconds: 30,
    });
    expect(join(game, 'key-a', 'Ann', NOW)).toBe(0);
    expect(game.phase).toBe('waiting');
    expect(join(game, 'key-b', ' Bob ', NOW)).toBe(1);
    expect(game.phase).toBe('playing');
    expect(game.turn).toBe(0);
    expect(game.deadline).toBe(NOW + FIRST);
    expect(game.players[1]!.name).toBe('Bob');
  });

  it('gives a returning player their own seat back', () => {
    const game = started();
    expect(join(game, 'key-b', 'Someone else', NOW)).toBe(1);
    expect(game.players[1]!.name).toBe('Bob');
  });

  it('turns a third player away', () => {
    expect(join(started(), 'key-c', 'Cat', NOW)).toBe('This game already has two players.');
  });

  it('gives a player with no name a plain one, and shortens a long one', () => {
    const game = newGame('abc234', {
      word: 'BINGO',
      fill: 'random',
      starts: 'random',
      turnSeconds: 30,
    });
    join(game, 'key-a', '   ', NOW);
    join(game, 'key-b', 'x'.repeat(250), NOW);
    expect(game.players[0]!.name).toBe('Player 1');
    expect(game.players[1]!.name).toHaveLength(200);
  });

  it('lets the chosen player, or a random one, start', () => {
    const forOpponent = newGame('x', {
      word: 'BINGO',
      fill: 'random',
      starts: 'opponent',
      turnSeconds: 30,
    });
    join(forOpponent, 'a', 'A', NOW);
    join(forOpponent, 'b', 'B', NOW);
    expect(forOpponent.turn).toBe(1);

    const atRandom = newGame('x', {
      word: 'BINGO',
      fill: 'random',
      starts: 'random',
      turnSeconds: 30,
    });
    join(atRandom, 'a', 'A', NOW);
    join(atRandom, 'b', 'B', NOW, () => 0.9);
    expect(atRandom.turn).toBe(1);
  });
});

describe('placing your own numbers', () => {
  it('waits for both boards before the game starts', () => {
    const game = newGame('abc234', {
      word: 'BINGO',
      fill: 'manual',
      starts: 'creator',
      turnSeconds: 30,
    });
    join(game, 'key-a', 'Ann', NOW);
    expect(place(game, 0, inOrder(5), NOW)).toBeNull(); // before the other player arrives
    join(game, 'key-b', 'Bob', NOW);
    expect(game.phase).toBe('placing');
    expect(place(game, 1, inOrder(5), NOW)).toBeNull();
    expect(game.phase).toBe('playing');
  });

  it('refuses a board that is not complete, and a second board', () => {
    const game = newGame('abc234', {
      word: 'BINGO',
      fill: 'manual',
      starts: 'creator',
      turnSeconds: 30,
    });
    join(game, 'key-a', 'Ann', NOW);
    expect(place(game, 0, inOrder(4), NOW)).toMatch(/every number from 1 to 25/);
    expect(place(game, 0, inOrder(5), NOW)).toBeNull();
    expect(place(game, 0, inOrder(5), NOW)).toBe('Your board is already set.');
  });

  it('is not allowed when the game fills the boards', () => {
    const game = newGame('abc234', {
      word: 'BINGO',
      fill: 'random',
      starts: 'creator',
      turnSeconds: 30,
    });
    join(game, 'key-a', 'Ann', NOW);
    expect(place(game, 0, inOrder(5), NOW)).toBe('This game fills the boards for you.');
  });
});

describe('calling a number', () => {
  it('marks it for both players and passes the turn with a fresh clock', () => {
    const game = started();
    expect(call(game, 0, 7, NOW + 5000)).toBeNull();
    expect(game.called).toEqual([7]);
    expect(game.calledBy).toEqual([0]);
    expect(game.turn).toBe(1);
    expect(game.deadline).toBe(NOW + 5000 + FIRST); // the other player's first move
    expect(call(game, 1, 8, NOW + 6000)).toBeNull();
    expect(game.deadline).toBe(NOW + 6000 + TURN); // both have moved: a full turn
  });

  it('is refused out of turn, twice, off the board or before the game starts', () => {
    const game = started();
    expect(call(game, 1, 7, NOW)).toBe('It is not your turn.');
    expect(call(game, 0, 26, NOW)).toBe('That number is not on the board.');
    expect(call(game, 0, 1.5, NOW)).toBe('That number is not on the board.');
    expect(call(game, 0, '7', NOW)).toBe('That number is not on the board.');
    play(game, [7]);
    expect(call(game, 1, 7, NOW)).toBe('That number has already been called.');

    const waiting = newGame('x', {
      word: 'BINGO',
      fill: 'random',
      starts: 'creator',
      turnSeconds: 30,
    });
    join(waiting, 'a', 'A', NOW);
    expect(call(waiting, 0, 7, NOW)).toBe('The game is not being played right now.');
  });
});

describe('the end of a game', () => {
  // Seat 0 has 1..25 in reading order. Seat 1 has the same numbers arranged so
  // that the rows of seat 0 are nowhere near lines of its own.
  const scattered = [
    1, 7, 13, 19, 25, 6, 12, 18, 24, 5, 11, 17, 23, 4, 10, 16, 22, 3, 9, 15, 21, 2, 8, 14, 20,
  ];

  it('comes when a player has a line for every letter of the word', () => {
    const game = started([inOrder(5), scattered]);
    play(game, inOrder(5).slice(0, 20)); // rows one to four: four lines for seat 0, none for seat 1
    expect(game.phase).toBe('playing');
    play(game, [21]); // completes the first column of seat 0
    expect(game.result).toEqual({ winner: 0, reason: 'win' });
  });

  it('names the winner', () => {
    // A four-letter word: the board is 4×4 and four lines win.
    const game = started(
      [inOrder(4), [1, 6, 11, 16, 5, 10, 15, 4, 9, 14, 3, 8, 13, 2, 7, 12]],
      'PLAY'
    );
    // Rows one to three of seat 0, then 13, which completes its first column.
    play(game, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(game.phase).toBe('playing');
    play(game, [13]);
    expect(game.result).toEqual({ winner: 0, reason: 'win' });
    expect(game.deadline).toBeNull();
  });

  it('is a draw when one call finishes both players', () => {
    const game = started([inOrder(5), inOrder(5)]);
    play(game, inOrder(5).slice(0, 20));
    play(game, [21]); // completes the first column for both
    expect(game.result).toEqual({ winner: null, reason: 'draw' });
  });

  it('stops further calls', () => {
    const game = started([inOrder(5), inOrder(5)]);
    play(game, inOrder(5).slice(0, 21));
    expect(call(game, game.turn, 25, NOW)).toBe('The game is not being played right now.');
  });
});

describe('first moves', () => {
  it('give each player 15 seconds for their own first move of the round', () => {
    const game = started();
    expect(game.deadline).toBe(NOW + FIRST);
    play(game, [1]);
    expect(game.deadline).toBe(NOW + FIRST); // seat 1's first move
    play(game, [2]);
    expect(game.deadline).toBe(NOW + TURN); // seat 0 has moved already
  });

  it('call the game off when the first player does not move in time, with nobody winning', () => {
    const game = started();
    expect(turnTimedOut(game, NOW + FIRST - 1)).toBe(false); // 14.999 s
    expect(game.phase).toBe('playing');
    expect(turnTimedOut(game, NOW + FIRST)).toBe(true);
    expect(game).toMatchObject({
      phase: 'finished',
      result: { winner: null, reason: 'abandoned', by: null }, // seat 1 started the round, seat 0 was waiting
      deadline: null,
      called: [],
    });
    expect(game.players[0]!.timeouts).toBe(0);
  });

  it('call the game off when the second player does not move in time either', () => {
    const game = started();
    play(game, [1]);
    expect(turnTimedOut(game, NOW + FIRST - 1)).toBe(false);
    expect(turnTimedOut(game, NOW + FIRST)).toBe(true);
    expect(game.result).toEqual({ winner: null, reason: 'abandoned', by: 1 });
    expect(game.called).toEqual([1]);
  });

  it('are not limited against the computer', () => {
    const game = newGame('solo', {
      word: 'BINGO',
      fill: 'random',
      starts: 'creator',
      turnSeconds: 30,
    });
    game.solo = true;
    join(game, 'me', 'Ann', NOW);
    join(game, 'computer', 'Computer', NOW);
    expect(game.deadline).toBe(NOW + TURN);
    expect(turnTimedOut(game, NOW + TURN, () => 0)).toBe(true);
    expect(game.phase).toBe('playing');
    expect(game.called).toEqual([1]);
    expect(game.deadline).toBe(NOW + 2 * TURN);
  });

  it('start again with a rematch, which both players can ask for after a game is called off', () => {
    const game = started();
    turnTimedOut(game, NOW + FIRST);
    expect(rematch(game, 0, NOW + 20000)).toBeNull();
    expect(rematch(game, 1, NOW + 21000)).toBeNull();
    expect(game).toMatchObject({ phase: 'placing', round: 2, called: [], result: null });
    place(game, 0, inOrder(5), NOW + 22000);
    place(game, 1, inOrder(5), NOW + 23000);
    expect(game).toMatchObject({ phase: 'playing', turn: 1, deadline: NOW + 23000 + FIRST });
  });
});

describe('the clock', () => {
  it('does nothing before the turn has run out', () => {
    const game = moved();
    expect(turnTimedOut(game, NOW + TURN - 1)).toBe(false);
    expect(game.called).toEqual([1, 2]);
  });

  it('calls a number at random for a player who is too slow, and passes the turn', () => {
    const game = moved();
    expect(turnTimedOut(game, NOW + TURN, () => 0)).toBe(true);
    expect(game.called).toEqual([1, 2, 3]);
    expect(game.calledBy).toEqual([0, 1, 0]); // it counts as the slow player's call
    expect(game.turn).toBe(1);
    expect(game.players[0]!.timeouts).toBe(1);
    expect(game.deadline).toBe(NOW + 2 * TURN);
  });

  it('only picks numbers that have not been called', () => {
    const game = moved();
    play(game, [3, 4]);
    turnTimedOut(game, NOW + TURN, () => 0);
    expect(game.called).toEqual([1, 2, 3, 4, 5]);
  });

  it('does not forget a missed turn when the player calls a number themselves', () => {
    const game = moved();
    turnTimedOut(game, NOW + TURN, () => 0); // seat 0 is slow
    play(game, [10]); // seat 1
    play(game, [11]); // seat 0 plays in time
    expect(game.players[0]!.timeouts).toBe(1);
  });

  it('gives the game to the other player at the second missed turn, even with a call in between', () => {
    expect(TIMEOUTS_TO_FORFEIT).toBe(2);
    const game = moved();
    turnTimedOut(game, game.deadline!, () => 0); // seat 0 is slow
    play(game, [10]); // seat 1
    play(game, [11]); // seat 0 plays in time
    play(game, [12]); // seat 1
    expect(turnTimedOut(game, game.deadline!, () => 0)).toBe(true); // seat 0 is slow again
    expect(game.result).toEqual({ winner: 1, reason: 'forfeit' });
    expect(game.deadline).toBeNull();
  });
});

describe('pausing', () => {
  it('is refused until both players have made their first move, and when the game is not on', () => {
    const game = started();
    expect(pause(game, 0, NOW)).toBe('You can pause once you have both made a move.');
    play(game, [1]);
    expect(pause(game, 1, NOW)).toBe('You can pause once you have both made a move.');
    expect(pause(game, 0, NOW)).toBe('You can pause once you have both made a move.');
    const waiting = newGame('x', {
      word: 'BINGO',
      fill: 'random',
      starts: 'creator',
      turnSeconds: 30,
    });
    join(waiting, 'a', 'A', NOW);
    expect(pause(waiting, 0, NOW)).toBe('The game is not being played right now.');
  });

  it("stops the clock for 2 minutes, on either player's turn, and remembers what was left", () => {
    const own = moved(); // seat 0 to move, 20 s left
    expect(pause(own, 0, NOW + 10_000)).toBeNull();
    expect(own.pause).toEqual({ by: 0, left: 20_000 });
    expect(own.deadline).toBe(NOW + 10_000 + PAUSE);
    expect(own.players[0]!.pauseUsed).toBe(true);

    const theirs = moved();
    expect(pause(theirs, 1, NOW + 5000)).toBeNull(); // seat 0 is to move
    expect(theirs.pause).toEqual({ by: 1, left: 25_000 });
    expect(theirs.turn).toBe(0);
  });

  it('refuses calls until it is over', () => {
    const game = moved();
    pause(game, 0, NOW);
    expect(call(game, 0, 9, NOW + 1)).toBe('The game is paused.');
    expect(call(game, 1, 9, NOW + 1)).toBe('The game is paused.');
    expect(game.called).toEqual([1, 2]);
  });

  it('is refused while paused, and a second time by the same player, but the other player still has theirs', () => {
    const game = moved();
    pause(game, 0, NOW);
    expect(pause(game, 1, NOW + 1)).toBe('The game is already paused.');
    resume(game, 0, NOW + 2);
    expect(pause(game, 0, NOW + 3)).toBe('You have already used your pause.');
    expect(pause(game, 1, NOW + 3)).toBeNull();
    expect(game.pause!.by).toBe(1);
  });

  it('ends when the player who paused resumes, with the time that was left', () => {
    const game = moved();
    pause(game, 0, NOW + 10_000); // 20 s left
    expect(resume(game, 0, NOW + 50_000)).toBeNull();
    expect(game.pause).toBeNull();
    expect(game.deadline).toBe(NOW + 50_000 + 20_000);
    expect(call(game, 0, 9, NOW + 51_000)).toBeNull();
  });

  it('gives at least 5 seconds after a pause', () => {
    expect(RESUME_AT_LEAST_MS).toBe(5000);
    const game = moved();
    pause(game, 0, NOW + TURN - 2000); // 2 s left
    resume(game, 0, NOW + 60_000);
    expect(game.deadline).toBe(NOW + 65_000);
    const late = moved();
    pause(late, 0, NOW + TURN + 500); // after the deadline, before the alarm: nothing left
    expect(late.pause!.left).toBe(0);
    resume(late, 0, NOW + TURN + 600);
    expect(late.deadline).toBe(NOW + TURN + 600 + 5000);
  });

  it('can be resumed only by the player who paused', () => {
    const game = moved();
    expect(resume(game, 0, NOW)).toBe('The game is not paused.');
    pause(game, 0, NOW);
    expect(resume(game, 1, NOW + 1)).toBe('Only the player who paused can resume.');
    expect(game.pause).not.toBeNull();
  });

  it('can be given more time by the other player only, and again', () => {
    const game = moved();
    expect(moreTime(game, 1, NOW)).toBe('The game is not paused.');
    pause(game, 0, NOW);
    expect(moreTime(game, 0, NOW + 1)).toBe('Only the other player can give more time.');
    expect(game.deadline).toBe(NOW + PAUSE);
    expect(moreTime(game, 1, NOW + 60_000)).toBeNull();
    expect(game.deadline).toBe(NOW + 60_000 + PAUSE);
    expect(moreTime(game, 1, NOW + 61_000)).toBeNull();
    expect(game.deadline).toBe(NOW + 61_000 + PAUSE);
    expect(game.pause).toEqual({ by: 0, left: TURN });
  });

  it('ends by itself after the 2 minutes and the turn goes on with the time that was left', () => {
    const game = moved();
    pause(game, 1, NOW + 10_000); // 20 s left; it is seat 0's turn
    expect(turnTimedOut(game, NOW + 10_000 + PAUSE - 1)).toBe(false);
    expect(turnTimedOut(game, NOW + 10_000 + PAUSE)).toBe(true);
    expect(game.pause).toBeNull();
    expect(game.phase).toBe('playing');
    expect(game.called).toEqual([1, 2]); // nothing was called for anyone
    expect(game.players[0]!.timeouts).toBe(0);
    expect(game.deadline).toBe(NOW + 10_000 + PAUSE + 20_000);
  });

  it('is cleared when the game ends', () => {
    const game = moved();
    pause(game, 0, NOW);
    giveUp(game, 0);
    expect(game.pause).toBeNull();
  });

  it('is once for each player in a round, and comes back with a rematch together with the missed turns', () => {
    const game = moved();
    game.players[1]!.timeouts = 1;
    pause(game, 0, NOW);
    giveUp(game, 0);
    rematch(game, 0, NOW);
    rematch(game, 1, NOW);
    expect(game.players.map((player) => [player!.pauseUsed, player!.timeouts])).toEqual([
      [false, 0],
      [false, 0],
    ]);
    expect(game.pause).toBeNull();
    place(game, 0, inOrder(5), NOW);
    place(game, 1, inOrder(5), NOW);
    play(game, [1, 2]);
    expect(pause(game, 0, NOW)).toBeNull();
  });
});

describe('giving up', () => {
  it('gives the game to the other player once both have made their first move', () => {
    const game = moved();
    expect(giveUp(game, 0)).toBeNull();
    expect(game).toMatchObject({
      phase: 'finished',
      result: { winner: 1, reason: 'resign' },
      deadline: null,
    });
    const other = moved();
    giveUp(other, 1);
    expect(other.result).toEqual({ winner: 0, reason: 'resign' });
  });

  it('calls the game off before that, whoever has moved', () => {
    const first = started();
    giveUp(first, 0);
    expect(first.result).toEqual({ winner: null, reason: 'abandoned', by: 0 });
    const second = started();
    play(second, [1]);
    giveUp(second, 0); // the one who moved, with no word on whether the other is there or for how long
    expect(second.result).toEqual({ winner: null, reason: 'abandoned', by: null });
  });

  it('does not turn "call it off" into a loss when the first moves have just been made', () => {
    const late = moved();
    expect(giveUp(late, 0, true)).toBe('The game has just started, so it was not called off.');
    expect(late.phase).toBe('playing');
    const early = started();
    expect(giveUp(early, 0, true)).toBeNull();
    expect(early.result).toEqual({ winner: null, reason: 'abandoned', by: 0 });
  });

  it('works during a pause, by either player', () => {
    const game = moved();
    pause(game, 0, NOW);
    expect(giveUp(game, 1)).toBeNull();
    expect(game.result).toEqual({ winner: 0, reason: 'resign' });
    expect(game.pause).toBeNull();
  });

  it('is refused when the game is not on', () => {
    const game = moved();
    giveUp(game, 0);
    expect(giveUp(game, 1)).toBe('The game is not being played right now.');
    const waiting = newGame('x', {
      word: 'BINGO',
      fill: 'random',
      starts: 'creator',
      turnSeconds: 30,
    });
    join(waiting, 'a', 'A', NOW);
    expect(giveUp(waiting, 0)).toBe('The game is not being played right now.');
  });

  it('against the computer is a resignation once the player has moved, and is called off before', () => {
    const solo = () => {
      const game = newGame('solo', {
        word: 'BINGO',
        fill: 'random',
        starts: 'opponent',
        turnSeconds: 30,
      });
      game.solo = true;
      join(game, 'me', 'Ann', NOW);
      join(game, 'computer', 'Computer', NOW);
      return game; // the computer is to move
    };
    const before = solo();
    play(before, [1]); // only the computer has moved
    giveUp(before, 0);
    expect(before.result).toEqual({ winner: null, reason: 'abandoned', by: null });
    const after = solo();
    play(after, [1, 2]);
    giveUp(after, 0);
    expect(after.result).toEqual({ winner: 1, reason: 'resign' });
  });
});

describe('a game saved by the earlier rules', () => {
  /** What the old code stored: no pause, solo, pauseUsed or calledBy, two missed turns, a first turn with 30 seconds. */
  function old(): Game {
    const game = started();
    delete game.pause;
    delete game.solo;
    delete (game as Partial<Game>).calledBy;
    for (const player of game.players) delete player!.pauseUsed;
    game.players[0]!.timeouts = 2;
    game.deadline = NOW + TURN;
    return game;
  }

  it('is read, played and told without error', () => {
    const game = old();
    expect(() => stateFor(game, 0, [true, true], NOW)).not.toThrow();
    expect(stateFor(game, 0, [true, true], NOW)).toMatchObject({ pause: null, started: false });
    expect(stateFor(game, 0, [true, true], NOW).players[0]!.pauseUsed).toBe(false);
    expect(statusFor(game, 'key-a')).toMatchObject({ yourTurn: true, paused: false });
    expect(pause(game, 0, NOW)).toBe('You can pause once you have both made a move.');
    expect(call(game, 0, 5, NOW + 1000)).toBeNull();
    expect(game.deadline).toBe(NOW + 1000 + FIRST);
  });

  it('is called off if its first move runs out, and forfeited at the next missed turn after both have moved', () => {
    const first = old();
    expect(turnTimedOut(first, NOW + TURN)).toBe(true);
    expect(first.result).toEqual({ winner: null, reason: 'abandoned', by: null });

    const later = old();
    play(later, [1, 2]);
    expect(turnTimedOut(later, later.deadline!)).toBe(true);
    expect(later.result).toEqual({ winner: 1, reason: 'forfeit' });
  });

  it('can be given up and rematched', () => {
    const game = old();
    expect(giveUp(game, 1)).toBeNull();
    expect(game.result).toEqual({ winner: null, reason: 'abandoned', by: null }); // seat 0 was to move, and no word on the other
    rematch(game, 0, NOW);
    rematch(game, 1, NOW);
    expect(game.phase).toBe('placing');
    expect(game.round).toBe(2);
  });
});

describe('a rematch', () => {
  const finished = () => {
    const game = newGame('abc234', {
      word: 'BINGO',
      fill: 'random',
      starts: 'creator',
      turnSeconds: 30,
    });
    join(game, 'key-a', 'Ann', NOW);
    join(game, 'key-b', 'Bob', NOW);
    while (game.phase === 'playing') {
      const next = inOrder(5).find((number) => !game.called.includes(number))!;
      call(game, game.turn, next, NOW);
    }
    return game;
  };

  it('cannot be asked for while the game is on', () => {
    expect(rematch(started(), 0, NOW)).toBe('The game is not over yet.');
  });

  it('starts only when both players have asked', () => {
    const game = finished();
    expect(rematch(game, 0, NOW)).toBeNull();
    expect(game.phase).toBe('finished');
    expect(game.players[0]!.wantsRematch).toBe(true);
    expect(rematch(game, 1, NOW)).toBeNull();
    expect(game.phase).toBe('playing');
  });

  it('clears the board and gives the first turn to the other player', () => {
    const game = finished();
    rematch(game, 0, NOW);
    rematch(game, 1, NOW);
    expect(game.round).toBe(2);
    expect(game.called).toEqual([]);
    expect(game.result).toBeNull();
    expect(game.turn).toBe(1);
    expect(game.players.every((player) => !player!.wantsRematch)).toBe(true);
  });

  it('asks for new boards when players place their own', () => {
    const game = started([inOrder(5), inOrder(5)]);
    play(game, inOrder(5).slice(0, 21));
    rematch(game, 0, NOW);
    rematch(game, 1, NOW);
    expect(game.phase).toBe('placing');
    expect(game.players[0]!.board).toBeNull();
  });
});

describe('how the game stands for a browser', () => {
  it('is nothing for a key that holds no seat', () => {
    expect(statusFor(moved(), 'key-c')).toBeNull();
    expect(statusFor(moved(), '')).toBeNull();
  });

  it('tells each seat the phase, whose turn it is and the other player', () => {
    const game = moved();
    expect(statusFor(game, 'key-a')).toEqual({
      phase: 'playing',
      yourTurn: true,
      opponent: 'Bob',
      paused: false,
    });
    expect(statusFor(game, 'key-b')).toEqual({
      phase: 'playing',
      yourTurn: false,
      opponent: 'Ann',
      paused: false,
    });
  });

  it('says nobody is to move while paused, and that no one has joined yet', () => {
    const game = moved();
    pause(game, 1, NOW);
    expect(statusFor(game, 'key-a')).toMatchObject({ yourTurn: false, paused: true });
    const waiting = newGame('x', {
      word: 'BINGO',
      fill: 'random',
      starts: 'creator',
      turnSeconds: 30,
    });
    join(waiting, 'key-a', 'Ann', NOW);
    expect(statusFor(waiting, 'key-a')).toEqual({
      phase: 'waiting',
      yourTurn: false,
      opponent: null,
      paused: false,
    });
  });

  it('changes nothing', () => {
    const game = moved();
    const before = structuredClone(game);
    statusFor(game, 'key-a');
    expect(game).toEqual(before);
  });
});

describe('start time', () => {
  it('starts the clock when both players are seated, and again at a rematch', () => {
    const game = newGame('abc234', {
      word: 'BINGO',
      fill: 'random',
      starts: 'creator',
      turnSeconds: 30,
    });
    join(game, 'key-a', 'Ann', 100);
    expect(game.startedAt ?? null).toBeNull();
    join(game, 'key-b', 'Bob', 200);
    expect(game.startedAt).toBe(200);
    while (game.phase === 'playing')
      call(
        game,
        game.turn,
        inOrder(5).find((number) => !game.called.includes(number))!,
        300
      );
    rematch(game, 0, 900);
    rematch(game, 1, 1000);
    expect(game.startedAt).toBe(1000);
  });
});

describe('what a player is told', () => {
  it("includes their own board but not the other player's while the game is on", () => {
    const game = started();
    const view = stateFor(game, 0, [true, false], NOW);
    expect(view.you).toBe(0);
    expect(view.board).toEqual(inOrder(5));
    expect(view.opponentBoard).toBeNull();
    expect(view.players[1]).toMatchObject({
      name: 'Bob',
      connected: false,
      score: 0,
      placed: true,
    });
    expect(view.turn).toBe(0);
    expect(JSON.stringify(view)).not.toContain('key-');
  });

  it('says whether it is paused, who paused, and whether both have made their first move', () => {
    const game = started();
    expect(stateFor(game, 0, [true, true], NOW)).toMatchObject({ pause: null, started: false });
    play(game, [1, 2]);
    expect(stateFor(game, 0, [true, true], NOW)).toMatchObject({ pause: null, started: true });
    pause(game, 1, NOW);
    const view = stateFor(game, 0, [true, true], NOW);
    expect(view).toMatchObject({ pause: { by: 1 }, deadline: NOW + PAUSE });
    expect(view.players.map((player) => player!.pauseUsed)).toEqual([false, true]);
    expect(JSON.stringify(view)).not.toContain('left');
  });

  it('says how many turns each player has lost to the clock', () => {
    const game = started();
    play(game, [1, 2]);
    expect(stateFor(game, 1, [true, true], NOW).players.map((player) => player!.missed)).toEqual([
      0, 0,
    ]);
    turnTimedOut(game, game.deadline!);
    expect(stateFor(game, 1, [true, true], NOW).players.map((player) => player!.missed)).toEqual([
      1, 0,
    ]);
  });

  it('shows both boards once the game is over', () => {
    const game = started([inOrder(5), inOrder(5)]);
    play(game, inOrder(5).slice(0, 21));
    const view = stateFor(game, 1, [true, true], NOW);
    expect(view.opponentBoard).toEqual(inOrder(5));
    expect(view.turn).toBeNull();
    expect(view.players[0]!.score).toBe(6); // four rows, the first column and a diagonal
  });
});

describe('accounts', () => {
  const ann = { id: 'acc-ann', kind: 'full' as const, handle: 'ann' };

  it('seats a player with no account as before', () => {
    const game = newGame('abc234', {
      word: 'BINGO',
      fill: 'random',
      starts: 'creator',
      turnSeconds: 30,
    });
    expect(join(game, 'key-a', 'Ann', NOW)).toBe(0);
    expect(game.players[0]!.account).toBeNull();
    expect(stateFor(game, 0, [true, false], NOW).players[0]!.account).toBeNull();
  });

  it('keeps the account given with a new seat and shows its kind and handle, not its id', () => {
    const game = newGame('abc234', {
      word: 'BINGO',
      fill: 'random',
      starts: 'creator',
      turnSeconds: 30,
    });
    join(game, 'key-a', 'Ann', NOW, Math.random, ann);
    expect(game.players[0]!.account).toEqual(ann);
    expect(stateFor(game, 1, [true, true], NOW).players[0]!.account).toEqual({
      kind: 'full',
      handle: 'ann',
    });
  });

  it('reads a player saved before accounts existed as having none', () => {
    const game = started();
    delete (game.players[0] as Partial<Player>).account;
    expect(stateFor(game, 0, [true, true], NOW).players[0]!.account).toBeNull();
  });

  describe('a seat follows its account', () => {
    const guest = { id: 'g-1', kind: 'guest' as const, handle: null };
    const full = { id: 'f-1', kind: 'full' as const, handle: 'ann' };
    const fresh = () =>
      newGame('abc234', { word: 'BINGO', fill: 'random', starts: 'creator', turnSeconds: 30 });

    it('gives an account its seat from another browser', () => {
      const game = fresh();
      join(game, 'key-a', 'Ann', NOW, Math.random, full);
      join(game, 'key-b', 'Bob', NOW);
      expect(join(game, 'key-other-device', 'Ann', NOW, Math.random, full)).toBe(0);
    });
    it('moves a guest seat to the full account it was merged into', () => {
      const game = fresh();
      join(game, 'key-a', 'Ann', NOW, Math.random, guest);
      join(game, 'key-b', 'Bob', NOW);
      expect(join(game, 'key-c', 'Ann', NOW, Math.random, full, 'g-1')).toBe(0);
      expect(game.players[0]!.account).toEqual(full);
    });
    it('keeps the seat of a guest who signed in for the first time, now full', () => {
      const game = fresh();
      join(game, 'key-a', 'Ann', NOW, Math.random, guest);
      expect(
        join(game, 'key-a', 'Ann', NOW, Math.random, { id: 'g-1', kind: 'full', handle: 'ann' })
      ).toBe(0);
      expect(game.players[0]!.account).toEqual({ id: 'g-1', kind: 'full', handle: 'ann' });
    });
    it('gives a browser that joined without a ticket its own seat when it comes back with one', () => {
      const game = fresh();
      join(game, 'key-a', 'Ann', NOW);
      expect(join(game, 'key-a', 'Ann', NOW, Math.random, guest)).toBe(0);
      expect(game.players[0]!.account).toEqual(guest);
      expect(game.players[1]).toBeNull();
    });
    it('does not hand a seat to a different account from the same browser', () => {
      const game = fresh();
      join(game, 'key-a', 'Ann', NOW, Math.random, full);
      expect(
        join(game, 'key-a', 'Ann', NOW, Math.random, { id: 'g-9', kind: 'guest', handle: null })
      ).toBe(0);
      expect(game.players[0]!.account).toEqual(full);
    });
    it('lets a browser with no ticket back into an account seat it took', () => {
      const game = fresh();
      join(game, 'key-a', 'Ann', NOW, Math.random, full);
      expect(join(game, 'key-a', 'Ann', NOW)).toBe(0);
    });
    it('turns away an account that is in neither seat of a full room', () => {
      const game = started();
      expect(join(game, 'key-z', 'Zed', NOW, Math.random, full)).toBe(
        'This game already has two players.'
      );
    });

    it('changes nothing when the same merged join is repeated', () => {
      const game = fresh();
      join(game, 'key-a', 'Ann', NOW, Math.random, guest);
      join(game, 'key-b', 'Bob', NOW);
      join(game, 'key-c', 'Ann', NOW, Math.random, full, 'g-1');
      const after = JSON.stringify(game);
      expect(join(game, 'key-c', 'Ann', NOW, Math.random, full, 'g-1')).toBe(0);
      expect(JSON.stringify(game)).toBe(after);
    });
    it('seats an account normally when mergedFrom names an id that holds no seat', () => {
      const game = fresh();
      join(game, 'key-b', 'Bob', NOW);
      expect(join(game, 'key-c', 'Ann', NOW, Math.random, full, 'g-unknown')).toBe(1);
      expect(game.players[1]!.account).toEqual(full);
      expect(game.players[0]!.account).toBeNull();
    });
    it('leaves the other seat alone when the account holds one and mergedFrom names another', () => {
      const game = fresh();
      join(game, 'key-a', 'Ann', NOW, Math.random, guest);
      join(game, 'key-b', 'Ann', NOW, Math.random, full);
      expect(join(game, 'key-c', 'Ann', NOW, Math.random, full, 'g-1')).toBe(1);
      expect(game.players[0]!.account).toEqual(guest);
      expect(game.players[1]!.account).toEqual(full);
    });
    it('never puts two different accounts in one seat', () => {
      const game = fresh();
      const other = { id: 'f-2', kind: 'full' as const, handle: 'bob' };
      join(game, 'key-a', 'Ann', NOW, Math.random, full);
      join(game, 'key-b', 'Bob', NOW, Math.random, other);
      expect(join(game, 'key-a', 'Ann', NOW, Math.random, other)).toBe(1);
      expect(join(game, 'key-b', 'Bob', NOW, Math.random, full, 'f-2')).toBe(0);
      expect(game.players.map((p) => p!.account!.id)).toEqual(['f-1', 'f-2']);
    });
    it('moves the seat key to the latest device that proved the account (rule 1)', () => {
      const game = fresh();
      join(game, 'key-a', 'Ann', NOW, Math.random, full);
      join(game, 'key-b', 'Bob', NOW);
      expect(join(game, 'key-new', 'Ann', NOW, Math.random, full)).toBe(0);
      expect(game.players[0]!.key).toBe('key-new');
      expect(game.players[1]!.key).toBe('key-b');
    });
    it('moves the seat key on a merge too (rule 2)', () => {
      const game = fresh();
      join(game, 'key-a', 'Ann', NOW, Math.random, { id: 'g-1', kind: 'guest', handle: null });
      join(game, 'key-b', 'Bob', NOW);
      expect(join(game, 'key-c', 'Ann', NOW, Math.random, full, 'g-1')).toBe(0);
      expect(game.players[0]!.key).toBe('key-c');
    });
    it('does not move the key when the other seat already holds it', () => {
      const game = fresh();
      join(game, 'key-a', 'Ann', NOW, Math.random, full);
      join(game, 'key-b', 'Bob', NOW);
      expect(join(game, 'key-b', 'Ann', NOW, Math.random, full)).toBe(0);
      expect(game.players.map((p) => p!.key)).toEqual(['key-a', 'key-b']);
    });
    it('lets the new key back in without a ticket and turns the old key away', () => {
      const game = fresh();
      join(game, 'key-a', 'Ann', NOW, Math.random, full);
      join(game, 'key-b', 'Bob', NOW);
      join(game, 'key-new', 'Ann', NOW, Math.random, full);
      expect(join(game, 'key-new', 'Ann', NOW)).toBe(0);
      expect(join(game, 'key-a', 'Ann', NOW)).toBe('This game already has two players.');
    });
    it('answers to the account before the browser key (rule 1 beats rule 3)', () => {
      const game = fresh();
      join(game, 'key-a', 'Ann', NOW);
      join(game, 'key-b', 'Bob', NOW, Math.random, full);
      expect(join(game, 'key-a', 'Bob', NOW, Math.random, full)).toBe(1);
      expect(game.players[0]!.key).toBe('key-a');
      expect(game.players[0]!.account).toBeNull();
      expect(game.players[1]!.key).toBe('key-b'); // seat 0 holds key-a, so seat 1's key stays
    });
    it("lets a different account sit in the seat of a browser key that holds another account (the brief's rule 3)", () => {
      // Presenting X's browser key with account Y returns X's seat; the seat keeps X. A concern, pinned as built.
      const game = fresh();
      join(game, 'key-a', 'Ann', NOW, Math.random, full);
      const other = { id: 'f-2', kind: 'full' as const, handle: 'bob' };
      expect(join(game, 'key-a', 'Bob', NOW, Math.random, other)).toBe(0);
      expect(game.players[0]!.account).toEqual(full);
      expect(game.players[1]).toBeNull();
    });
  });
});

describe('a seat held by an account', () => {
  const ann = (iat?: number, handle = 'ann') => ({
    id: 'f-1',
    kind: 'full' as const,
    handle,
    ...(iat === undefined ? {} : { iat }),
  });
  const seated = (first = ann(100)) => {
    const game = newGame('abc234', {
      word: 'BINGO',
      fill: 'random',
      starts: 'creator',
      turnSeconds: 30,
    });
    join(game, 'key-a', 'Ann', NOW, Math.random, first);
    join(game, 'key-b', 'Bob', NOW);
    return game;
  };

  it('takes the name and details of a newer ticket, from any browser', () => {
    const game = seated();
    expect(join(game, 'key-c', 'Annie', NOW, Math.random, ann(200, 'annie'))).toBe(0);
    expect(game.players[0]).toMatchObject({
      name: 'Annie',
      key: 'key-c',
      account: { handle: 'annie', iat: 200 },
    });
  });
  it('takes them from an equal ticket too, and cleans the name as for a new seat', () => {
    const game = seated();
    join(game, 'key-c', '  Annie  ', NOW, Math.random, ann(100, 'annie'));
    expect(game.players[0]).toMatchObject({ name: 'Annie', account: { handle: 'annie' } });
  });
  it('keeps the name and details when an older ticket joins, but still finds the seat', () => {
    const game = seated(ann(200, 'annie'));
    game.players[0]!.name = 'Annie';
    expect(join(game, 'key-c', 'Ann', NOW, Math.random, ann(100, 'ann'))).toBe(0);
    expect(game.players[0]).toMatchObject({
      name: 'Annie',
      key: 'key-c',
      account: { handle: 'annie', iat: 200 },
    });
  });
  it('accepts any ticket for a seat whose saved account has no ticket time', () => {
    const game = seated(ann());
    join(game, 'key-c', 'Annie', NOW, Math.random, ann(5, 'annie'));
    expect(game.players[0]).toMatchObject({ name: 'Annie', account: { handle: 'annie', iat: 5 } });
  });
  it('follows a merge with the newer name too', () => {
    const game = seated({ id: 'g-1', kind: 'guest', handle: null, iat: 100 } as never);
    join(
      game,
      'key-c',
      'Ann Full',
      NOW,
      Math.random,
      { id: 'f-1', kind: 'full', handle: 'ann', iat: 200 },
      'g-1'
    );
    expect(game.players[0]).toMatchObject({ name: 'Ann Full', account: { id: 'f-1', iat: 200 } });
  });
  it('leaves the name alone when a browser rejoins by its key without a ticket', () => {
    const game = seated();
    expect(join(game, 'key-a', 'Other name', NOW)).toBe(0);
    expect(game.players[0]).toMatchObject({ name: 'Ann', account: { iat: 100 } });
  });
  it('gives a record the new name and ticket time after a rename', () => {
    const game = seated();
    join(game, 'key-c', 'Annie', NOW, Math.random, ann(200, 'annie'));
    game.phase = 'finished';
    game.result = { winner: 0, reason: 'win' };
    expect(gameRecord(game, 'u', 9)!.seats[0]).toMatchObject({
      name: 'Annie',
      account: { handle: 'annie', iat: 200 },
    });
  });
});

describe('the clock setting', () => {
  it('reads 30, 60 and 0, and a missing one as 30', () => {
    expect(readSettings({ turnSeconds: 30 })!.turnSeconds).toBe(30);
    expect(readSettings({ turnSeconds: 60 })!.turnSeconds).toBe(60);
    expect(readSettings({ turnSeconds: 0 })!.turnSeconds).toBe(0);
    expect(readSettings({})!.turnSeconds).toBe(30);
  });

  it('refuses anything else, null included', () => {
    for (const turnSeconds of [null, 45, '60', '0', -1, 15, true, NaN])
      expect(readSettings({ turnSeconds })).toBeNull();
  });

  it('gives a first move 15 seconds, then the length chosen', () => {
    for (const seconds of [30, 60] as const) {
      const game = started(undefined, undefined, seconds);
      expect(game.deadline).toBe(NOW + FIRST);
      expect(game.turnStartedAt).toBe(NOW);
      play(game, [1]);
      expect(game.deadline).toBe(NOW + FIRST); // the other player's first move
      play(game, [2]);
      expect(game.deadline).toBe(NOW + seconds * 1000);
      expect(game.turnStartedAt).toBe(NOW);
    }
  });

  it('has no deadline at all with no limit, not even for a first move', () => {
    const game = started(undefined, undefined, 0);
    expect(game).toMatchObject({ phase: 'playing', deadline: null, turnStartedAt: NOW });
    play(game, [1]);
    expect(game.deadline).toBeNull();
    play(game, [2]);
    expect(game.deadline).toBeNull();
    expect(call(game, 0, 3, NOW + 16_000)).toBeNull(); // a move long after is fine
    expect(game.turnStartedAt).toBe(NOW + 16_000);
    expect(stateFor(game, 0, [true, true], NOW)).toMatchObject({
      deadline: null,
      turnSeconds: 0,
      turnStartedAt: NOW + 16_000,
    });
  });

  it('never times out with no limit, however late', () => {
    const game = moved0();
    expect(turnTimedOut(game, NOW + 10 * 86_400_000)).toBe(false);
    expect(game.phase).toBe('playing');
    expect(game.called).toEqual([1, 2]);
  });

  it('refuses a pause with no limit', () => {
    const game = moved0();
    expect(pause(game, 0, NOW)).toBe('This game has no clock to pause.');
    expect(game.pause ?? null).toBeNull();
    expect(game.players[0]!.pauseUsed).toBeFalsy();
  });

  it('starts the turn start time afresh at each call and clears it at the end', () => {
    const game = started();
    play(game, [1]);
    expect(game.turnStartedAt).toBe(NOW);
    expect(call(game, 1, 2, NOW + 4000)).toBeNull();
    expect(game.turnStartedAt).toBe(NOW + 4000);
    const ended = started([inOrder(5), inOrder(5)]);
    play(ended, inOrder(5).slice(0, 21));
    expect(ended).toMatchObject({ phase: 'finished', deadline: null, turnStartedAt: null });
  });

  it('moves the start of the turn on after a pause so the time already used still counts', () => {
    const game = moved();
    pause(game, 0, NOW + 20_000); // 10 s left of 30
    expect(resume(game, 0, NOW + 50_000)).toBeNull();
    expect(game.deadline).toBe(NOW + 60_000);
    expect(game.turnStartedAt).toBe(NOW + 30_000); // 20 s already used
    const short = moved();
    pause(short, 0, NOW + 28_000); // 2 s left: at least 5 s are given
    resume(short, 0, NOW + 40_000);
    expect(short.deadline).toBe(NOW + 45_000);
    expect(short.turnStartedAt).toBe(NOW + 15_000);
  });

  it('does the same when the pause ends by itself', () => {
    const game = moved();
    pause(game, 0, NOW + 20_000);
    turnTimedOut(game, game.deadline!);
    expect(game.turnStartedAt).toBe(game.deadline! - TURN);
  });

  it('keeps the setting in a rematch', () => {
    for (const seconds of [60, 0] as const) {
      const game = started([inOrder(5), inOrder(5)], 'BINGO', seconds);
      play(game, inOrder(5).slice(0, 21));
      rematch(game, 0, NOW);
      rematch(game, 1, NOW);
      expect(game.turnSeconds).toBe(seconds);
      game.players.forEach((_, seat) => place(game, seat as Seat, inOrder(5), NOW + 1000));
      expect(game.deadline).toBe(seconds === 0 ? null : NOW + 1000 + FIRST);
      expect(game.turnStartedAt).toBe(NOW + 1000);
    }
  });

  function moved0(): Game {
    const game = started(undefined, undefined, 0);
    play(game, [1, 2]);
    return game;
  }
});

describe('when a nudge is allowed', () => {
  it('is 15 seconds into a turn, and 7 into a first move on a 15-second clock', () => {
    expect(NUDGE_AFTER_SECONDS).toBe(15);
    expect(nudgeAt(1000, false)).toBe(1000 + 15_000);
    expect(nudgeAt(1000, true)).toBe(1000 + 7_000);
  });

  it('knows a first move on the 15-second clock: not with no limit, nor against the computer, nor after a move', () => {
    const game = started();
    expect(onFirstMoveClock(game)).toBe(true);
    expect(onFirstMoveClock(started(undefined, undefined, 60))).toBe(true);
    expect(onFirstMoveClock(started(undefined, undefined, 0))).toBe(false);
    expect(onFirstMoveClock({ ...game, solo: true })).toBe(false);
    play(game, [1]);
    expect(onFirstMoveClock(game)).toBe(true); // seat 1 has not moved
    play(game, [2]);
    expect(onFirstMoveClock(game)).toBe(false);
    expect(onFirstMoveClock(stateFor(game, 0, [true, true], NOW))).toBe(false); // a browser asks with what it was told
    expect(onFirstMoveClock(stateFor(started(), 0, [true, true], NOW))).toBe(true);
  });
});

describe('a game saved before the clock setting', () => {
  /** What the old code stored: no turnSeconds, no turnStartedAt. */
  function old(): Game {
    const game = moved();
    delete game.turnSeconds;
    delete game.turnStartedAt;
    return game;
  }

  it('is read as 30 seconds, with the start worked out from the deadline', () => {
    const game = old();
    expect(turnStart(game)).toBe(NOW + 0); // moved() played at NOW, so a 30-second turn began then
    const view = stateFor(game, 0, [true, true], NOW);
    expect(view).toMatchObject({ turnSeconds: 30, turnStartedAt: NOW, deadline: NOW + TURN });
  });

  it('works out a first move as 15 seconds', () => {
    const game = started();
    delete game.turnSeconds;
    delete game.turnStartedAt;
    expect(turnStart(game)).toBe(NOW);
  });

  it('plays on with 30-second turns', () => {
    const game = old();
    expect(call(game, 0, 3, NOW + 2000)).toBeNull();
    expect(game.deadline).toBe(NOW + 2000 + TURN);
    expect(game.turnStartedAt).toBe(NOW + 2000);
  });

  it('can be paused and resumed, the start of the turn being moved on', () => {
    const game = old();
    expect(pause(game, 0, NOW + 20_000)).toBeNull();
    expect(stateFor(game, 0, [true, true], NOW + 20_000)).toMatchObject({
      turnSeconds: 30,
      turnStartedAt: null,
    });
    expect(resume(game, 0, NOW + 50_000)).toBeNull();
    expect(game.deadline).toBe(NOW + 60_000);
    expect(game.turnStartedAt).toBe(NOW + 30_000);
  });

  it('keeps 30 seconds in a rematch', () => {
    const game = started([inOrder(5), inOrder(5)]);
    delete game.turnSeconds;
    play(game, inOrder(5).slice(0, 21));
    rematch(game, 0, NOW);
    rematch(game, 1, NOW);
    expect(game.phase).toBe('placing');
    place(game, 0, inOrder(5), NOW + 1000);
    place(game, 1, inOrder(5), NOW + 1000);
    expect(game.deadline).toBe(NOW + 1000 + FIRST);
  });
});

describe('what the screen is told about how a turn or a game ended', () => {
  const see = (game: Game) => stateFor(game, 0, [true, true], NOW);

  it('says when the clock made the latest call, and only then', () => {
    const game = moved();
    expect(see(game).lastByClock).toBe(false);
    expect(turnTimedOut(game, NOW + TURN, () => 0)).toBe(true);
    expect(see(game).lastByClock).toBe(true);
    expect(call(game, game.turn, 25, NOW + TURN)).toBeNull();
    expect(see(game).lastByClock).toBe(false);
  });

  it('gives the number the clock called for you, only on your turn right after it', () => {
    const game = moved();
    const missing = game.turn;
    const seen = () => stateFor(game, missing, [true, true], NOW).missedNumber;
    turnTimedOut(game, NOW + TURN, () => 0);
    const forced = game.called.at(-1);
    expect(seen()).toBeNull(); // still the other's turn
    call(game, game.turn, 25, NOW + TURN);
    expect(seen()).toBe(forced);
    call(game, game.turn, 24, NOW + TURN);
    call(game, game.turn, 23, NOW + TURN);
    expect(seen()).toBeNull();
  });

  it('says why a game was called off, and forgets it at a rematch', () => {
    const late = started();
    turnTimedOut(late, NOW + FIRST);
    expect(see(late).calledOff).toBe('clock');

    const left = started();
    expect(giveUp(left, 1, true)).toBeNull();
    expect(see(left).calledOff).toBe('player');
    rematch(left, 0, NOW);
    rematch(left, 1, NOW);
    expect(see(left).calledOff).toBeNull();

    const given = moved();
    expect(giveUp(given, 0)).toBeNull();
    expect(see(given).calledOff).toBeNull();
  });

  it('tells a browser about to join whether it has a seat, naming nobody', () => {
    const game = newGame('abc234', {
      word: 'BINGO',
      fill: 'random',
      starts: 'creator',
      turnSeconds: 30,
    });
    join(game, 'key-a', 'Ann', NOW);
    expect(peekFor(game, 'key-b')).toEqual({ seat: 'free', fill: 'random', turnSeconds: 30 });
    join(game, 'key-b', 'Bob', NOW);
    expect(peekFor(game, 'key-b').seat).toBe('yours');
    expect(peekFor(game, 'key-c').seat).toBe('taken');
  });
});
