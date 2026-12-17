import { describe, expect, it } from 'vitest';
import { gameRecord } from '../worker/record';
import { call, type Game, join, newGame, type Player, place, readSettings, rematch, stateFor, TIMEOUTS_TO_FORFEIT, TURN_SECONDS, turnTimedOut } from './game';

const NOW = 1_000_000;
const TURN = TURN_SECONDS * 1000;
const inOrder = (n: number) => Array.from({ length: n * n }, (_, index) => index + 1);

/** Both players seated with boards they placed themselves, seat 0 to move. */
function started(boards: [number[], number[]] = [inOrder(5), inOrder(5).reverse()], word = 'BINGO'): Game {
  const game = newGame('abc234', { word, fill: 'manual', starts: 'creator' });
  join(game, 'key-a', 'Ann', NOW);
  join(game, 'key-b', 'Bob', NOW);
  expect(place(game, 0, boards[0], NOW)).toBeNull();
  expect(place(game, 1, boards[1], NOW)).toBeNull();
  return game;
}

/** Players call the given numbers in turn, starting with whoever is to move. */
function play(game: Game, numbers: number[]) {
  for (const number of numbers) expect(call(game, game.turn, number, NOW)).toBeNull();
}

describe('settings', () => {
  it('default to the word BINGO, boards filled at random and a random first turn', () => {
    expect(readSettings({})).toEqual({ word: 'BINGO', fill: 'random', starts: 'random' });
    expect(readSettings(null)).toEqual({ word: 'BINGO', fill: 'random', starts: 'random' });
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
    const game = newGame('abc234', { word: 'BINGO', fill: 'random', starts: 'creator' });
    expect(join(game, 'key-a', 'Ann', NOW)).toBe(0);
    expect(game.phase).toBe('waiting');
    expect(join(game, 'key-b', ' Bob ', NOW)).toBe(1);
    expect(game.phase).toBe('playing');
    expect(game.turn).toBe(0);
    expect(game.deadline).toBe(NOW + TURN);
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
    const game = newGame('abc234', { word: 'BINGO', fill: 'random', starts: 'random' });
    join(game, 'key-a', '   ', NOW);
    join(game, 'key-b', 'x'.repeat(250), NOW);
    expect(game.players[0]!.name).toBe('Player 1');
    expect(game.players[1]!.name).toHaveLength(200);
  });

  it('lets the chosen player, or a random one, start', () => {
    const forOpponent = newGame('x', { word: 'BINGO', fill: 'random', starts: 'opponent' });
    join(forOpponent, 'a', 'A', NOW);
    join(forOpponent, 'b', 'B', NOW);
    expect(forOpponent.turn).toBe(1);

    const atRandom = newGame('x', { word: 'BINGO', fill: 'random', starts: 'random' });
    join(atRandom, 'a', 'A', NOW);
    join(atRandom, 'b', 'B', NOW, () => 0.9);
    expect(atRandom.turn).toBe(1);
  });
});

describe('placing your own numbers', () => {
  it('waits for both boards before the game starts', () => {
    const game = newGame('abc234', { word: 'BINGO', fill: 'manual', starts: 'creator' });
    join(game, 'key-a', 'Ann', NOW);
    expect(place(game, 0, inOrder(5), NOW)).toBeNull(); // before the other player arrives
    join(game, 'key-b', 'Bob', NOW);
    expect(game.phase).toBe('placing');
    expect(place(game, 1, inOrder(5), NOW)).toBeNull();
    expect(game.phase).toBe('playing');
  });

  it('refuses a board that is not complete, and a second board', () => {
    const game = newGame('abc234', { word: 'BINGO', fill: 'manual', starts: 'creator' });
    join(game, 'key-a', 'Ann', NOW);
    expect(place(game, 0, inOrder(4), NOW)).toMatch(/every number from 1 to 25/);
    expect(place(game, 0, inOrder(5), NOW)).toBeNull();
    expect(place(game, 0, inOrder(5), NOW)).toBe('Your board is already set.');
  });

  it('is not allowed when the game fills the boards', () => {
    const game = newGame('abc234', { word: 'BINGO', fill: 'random', starts: 'creator' });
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
    expect(game.deadline).toBe(NOW + 5000 + TURN);
  });

  it('is refused out of turn, twice, off the board or before the game starts', () => {
    const game = started();
    expect(call(game, 1, 7, NOW)).toBe('It is not your turn.');
    expect(call(game, 0, 26, NOW)).toBe('That number is not on the board.');
    expect(call(game, 0, 1.5, NOW)).toBe('That number is not on the board.');
    expect(call(game, 0, '7', NOW)).toBe('That number is not on the board.');
    play(game, [7]);
    expect(call(game, 1, 7, NOW)).toBe('That number has already been called.');

    const waiting = newGame('x', { word: 'BINGO', fill: 'random', starts: 'creator' });
    join(waiting, 'a', 'A', NOW);
    expect(call(waiting, 0, 7, NOW)).toBe('The game is not being played right now.');
  });
});

describe('the end of a game', () => {
  // Seat 0 has 1..25 in reading order. Seat 1 has the same numbers arranged so
  // that the rows of seat 0 are nowhere near lines of its own.
  const scattered = [1, 7, 13, 19, 25, 6, 12, 18, 24, 5, 11, 17, 23, 4, 10, 16, 22, 3, 9, 15, 21, 2, 8, 14, 20];

  it('comes when a player has a line for every letter of the word', () => {
    const game = started([inOrder(5), scattered]);
    play(game, inOrder(5).slice(0, 20)); // rows one to four: four lines for seat 0, none for seat 1
    expect(game.phase).toBe('playing');
    play(game, [21]); // completes the first column of seat 0
    expect(game.result).toEqual({ winner: 0, reason: 'win' });
  });

  it('names the winner', () => {
    // A four-letter word: the board is 4×4 and four lines win.
    const game = started([inOrder(4), [1, 6, 11, 16, 5, 10, 15, 4, 9, 14, 3, 8, 13, 2, 7, 12]], 'PLAY');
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

describe('the clock', () => {
  it('does nothing before the turn has run out', () => {
    const game = started();
    expect(turnTimedOut(game, NOW + TURN - 1)).toBe(false);
    expect(game.called).toEqual([]);
  });

  it('calls a number at random for a player who is too slow, and passes the turn', () => {
    const game = started();
    expect(turnTimedOut(game, NOW + TURN, () => 0)).toBe(true);
    expect(game.called).toEqual([1]);
    expect(game.calledBy).toEqual([0]); // it counts as the slow player's call
    expect(game.turn).toBe(1);
    expect(game.players[0]!.timeouts).toBe(1);
    expect(game.deadline).toBe(NOW + 2 * TURN);
  });

  it('only picks numbers that have not been called', () => {
    const game = started();
    play(game, [1, 2]);
    turnTimedOut(game, NOW + TURN, () => 0);
    expect(game.called).toEqual([1, 2, 3]);
  });

  it('forgets earlier timeouts once the player makes a call themselves', () => {
    const game = started();
    turnTimedOut(game, NOW + TURN, () => 0); // seat 0 is slow
    play(game, [10]); // seat 1
    play(game, [11]); // seat 0 plays in time
    expect(game.players[0]!.timeouts).toBe(0);
  });

  it('gives the game to the other player after three timeouts in a row', () => {
    const game = started();
    let now = NOW;
    for (let round = 1; round <= TIMEOUTS_TO_FORFEIT; round++) {
      now = game.deadline!;
      turnTimedOut(game, now, () => 0); // seat 0 is slow
      if (game.phase === 'finished') break;
      expect(call(game, 1, 20 + round, now)).toBeNull(); // seat 1 plays in time
    }
    expect(game.result).toEqual({ winner: 1, reason: 'forfeit' });
  });
});

describe('a rematch', () => {
  const finished = () => {
    const game = newGame('abc234', { word: 'BINGO', fill: 'random', starts: 'creator' });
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

describe('start time', () => {
  it('starts the clock when both players are seated, and again at a rematch', () => {
    const game = newGame('abc234', { word: 'BINGO', fill: 'random', starts: 'creator' });
    join(game, 'key-a', 'Ann', 100);
    expect(game.startedAt ?? null).toBeNull();
    join(game, 'key-b', 'Bob', 200);
    expect(game.startedAt).toBe(200);
    while (game.phase === 'playing') call(game, game.turn, inOrder(5).find((number) => !game.called.includes(number))!, 300);
    rematch(game, 0, 900);
    rematch(game, 1, 1000);
    expect(game.startedAt).toBe(1000);
  });
});

describe('what a player is told', () => {
  it('includes their own board but not the other player\'s while the game is on', () => {
    const game = started();
    const view = stateFor(game, 0, [true, false], NOW);
    expect(view.you).toBe(0);
    expect(view.board).toEqual(inOrder(5));
    expect(view.opponentBoard).toBeNull();
    expect(view.players[1]).toMatchObject({ name: 'Bob', connected: false, score: 0, placed: true });
    expect(view.turn).toBe(0);
    expect(JSON.stringify(view)).not.toContain('key-');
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
    const game = newGame('abc234', { word: 'BINGO', fill: 'random', starts: 'creator' });
    expect(join(game, 'key-a', 'Ann', NOW)).toBe(0);
    expect(game.players[0]!.account).toBeNull();
    expect(stateFor(game, 0, [true, false], NOW).players[0]!.account).toBeNull();
  });

  it('keeps the account given with a new seat and shows its kind and handle, not its id', () => {
    const game = newGame('abc234', { word: 'BINGO', fill: 'random', starts: 'creator' });
    join(game, 'key-a', 'Ann', NOW, Math.random, ann);
    expect(game.players[0]!.account).toEqual(ann);
    expect(stateFor(game, 1, [true, true], NOW).players[0]!.account).toEqual({ kind: 'full', handle: 'ann' });
  });

  it('reads a player saved before accounts existed as having none', () => {
    const game = started();
    delete (game.players[0] as Partial<Player>).account;
    expect(stateFor(game, 0, [true, true], NOW).players[0]!.account).toBeNull();
  });

  describe('a seat follows its account', () => {
    const guest = { id: 'g-1', kind: 'guest' as const, handle: null };
    const full = { id: 'f-1', kind: 'full' as const, handle: 'ann' };
    const fresh = () => newGame('abc234', { word: 'BINGO', fill: 'random', starts: 'creator' });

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
      expect(join(game, 'key-a', 'Ann', NOW, Math.random, { id: 'g-1', kind: 'full', handle: 'ann' })).toBe(0);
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
      expect(join(game, 'key-a', 'Ann', NOW, Math.random, { id: 'g-9', kind: 'guest', handle: null })).toBe(0);
      expect(game.players[0]!.account).toEqual(full);
    });
    it('lets a browser with no ticket back into an account seat it took', () => {
      const game = fresh();
      join(game, 'key-a', 'Ann', NOW, Math.random, full);
      expect(join(game, 'key-a', 'Ann', NOW)).toBe(0);
    });
    it('turns away an account that is in neither seat of a full room', () => {
      const game = started();
      expect(join(game, 'key-z', 'Zed', NOW, Math.random, full)).toBe('This game already has two players.');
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
    it('lets a different account sit in the seat of a browser key that holds another account (the brief\'s rule 3)', () => {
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
  const ann = (iat?: number, handle = 'ann') => ({ id: 'f-1', kind: 'full' as const, handle, ...(iat === undefined ? {} : { iat }) });
  const seated = (first = ann(100)) => {
    const game = newGame('abc234', { word: 'BINGO', fill: 'random', starts: 'creator' });
    join(game, 'key-a', 'Ann', NOW, Math.random, first);
    join(game, 'key-b', 'Bob', NOW);
    return game;
  };

  it('takes the name and details of a newer ticket, from any browser', () => {
    const game = seated();
    expect(join(game, 'key-c', 'Annie', NOW, Math.random, ann(200, 'annie'))).toBe(0);
    expect(game.players[0]).toMatchObject({ name: 'Annie', key: 'key-c', account: { handle: 'annie', iat: 200 } });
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
    expect(game.players[0]).toMatchObject({ name: 'Annie', key: 'key-c', account: { handle: 'annie', iat: 200 } });
  });
  it('accepts any ticket for a seat whose saved account has no ticket time', () => {
    const game = seated(ann());
    join(game, 'key-c', 'Annie', NOW, Math.random, ann(5, 'annie'));
    expect(game.players[0]).toMatchObject({ name: 'Annie', account: { handle: 'annie', iat: 5 } });
  });
  it('follows a merge with the newer name too', () => {
    const game = seated({ id: 'g-1', kind: 'guest', handle: null, iat: 100 } as never);
    join(game, 'key-c', 'Ann Full', NOW, Math.random, { id: 'f-1', kind: 'full', handle: 'ann', iat: 200 }, 'g-1');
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
    expect(gameRecord(game, 'u', 9)!.seats[0]).toMatchObject({ name: 'Annie', account: { handle: 'annie', iat: 200 } });
  });
});
