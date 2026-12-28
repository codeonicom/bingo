// The game against the computer is kept in the browser's session storage, so a reload, or a look at another page,
// does not lose it. Only a game that is not over is kept; anything that cannot be read as one is let go.
import type { Game } from '../shared/game';

const KEY = 'bingo-solo';

export interface KeptSolo {
  game: Game;
  /** When play began in this round, for the report sent when it ends. */
  startedAt: number | null;
  /** What this round is reported under. A duplicated tab has the same one, so the round is recorded once. */
  id: string;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;

const numbers = (value: unknown, length?: number): boolean =>
  Array.isArray(value) &&
  (length === undefined || value.length === length) &&
  value.every(Number.isInteger);

/** A computer game that can be played on: enough of it is checked that the screen cannot fail on what it reads. */
function playable(game: Game): boolean {
  const cells = game.n * game.n;
  return (
    game.solo === true &&
    (game.phase === 'placing' || game.phase === 'playing') &&
    typeof game.word === 'string' &&
    game.n === game.word.length &&
    Array.isArray(game.players) &&
    game.players.length === 2 &&
    game.players.every(
      (player) =>
        typeof player?.name === 'string' && (player.board === null || numbers(player.board, cells))
    ) &&
    (game.phase === 'placing' || game.players.every((player) => player!.board !== null)) &&
    numbers(game.called) &&
    numbers(game.calledBy, game.called.length) &&
    (game.turn === 0 || game.turn === 1) &&
    (game.deadline === null || typeof game.deadline === 'number')
  );
}

export function loadSolo(store: Store): KeptSolo | null {
  try {
    const kept = JSON.parse(store?.getItem(KEY) ?? 'null') as KeptSolo | null;
    if (kept && playable(kept.game) && typeof kept.id === 'string')
      return { game: kept.game, startedAt: kept.startedAt ?? null, id: kept.id };
    store?.removeItem(KEY);
  } catch {
    // Unreadable, or storage refused: a new game.
  }
  return null;
}

export function saveSolo(store: Store, kept: KeptSolo): void {
  try {
    if (kept.game.phase === 'finished') store?.removeItem(KEY);
    else store?.setItem(KEY, JSON.stringify(kept));
  } catch {
    // Storage full or refused: the game is only not kept.
  }
}
