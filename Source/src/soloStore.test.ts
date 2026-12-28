import { describe, expect, it } from 'vitest';
import { startComputerGame } from '../shared/computer-game';
import { call, giveUp, place } from '../shared/game';
import { loadSolo, saveSolo } from './soloStore';

function store() {
  const kept = new Map<string, string>();
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  };
}

const playing = () => {
  const game = startComputerGame('Ann', 1000);
  expect(place(game, 0, game.drafts![0]!.board, 1000)).toBeNull();
  return game;
};

describe('the computer game kept for a reload', () => {
  it('comes back as it was, while the board is being made and while it is played', () => {
    const kept = store();
    const placing = startComputerGame('Ann', 1000);
    saveSolo(kept, { game: placing, startedAt: null, id: 'r1' });
    expect(loadSolo(kept)?.game.phase).toBe('placing');

    const game = playing();
    expect(call(game, game.turn, 7, 2000)).toBeNull();
    saveSolo(kept, { game, startedAt: 1000, id: 'r1' });
    expect(loadSolo(kept)).toEqual({
      game: JSON.parse(JSON.stringify(game)),
      startedAt: 1000,
      id: 'r1',
    });
  });

  it('is let go when the game is over', () => {
    const kept = store();
    const game = playing();
    saveSolo(kept, { game, startedAt: 1000, id: 'r1' });
    expect(giveUp(game, 0)).toBeNull();
    saveSolo(kept, { game, startedAt: 1000, id: 'r1' });
    expect(loadSolo(kept)).toBeNull();
  });

  it('is let go when it cannot be read', () => {
    for (const text of ['not json', '{}', '{"game":{"solo":true,"phase":"playing"}}']) {
      const kept = store();
      kept.setItem('bingo-solo', text);
      expect(loadSolo(kept)).toBeNull();
    }
    expect(loadSolo(null)).toBeNull();
  });
});
