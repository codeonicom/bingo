import { describe, expect, it } from 'vitest';
import { newGame } from '../shared/game';
import { newSaved, readSaved } from './saved';

const game = newGame('abc234', { word: 'BINGO', fill: 'random', starts: 'random' });

describe('saved room', () => {
  it('gives a new room a random id', () => {
    const a = newSaved(game, 'https://bingo.codeoni.com', 1);
    const b = newSaved(game, 'https://bingo.codeoni.com', 1);
    expect(a.uid).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.uid).not.toBe(b.uid);
  });
  it('reads nothing as no room', () => expect(readSaved(undefined)).toBeNull());
  it('keeps the id of a room that has one', () => {
    const stored = newSaved(game, 'x', 1);
    expect(readSaved(structuredClone(stored))).toEqual({ saved: stored, changed: false });
  });
  it('gives a room saved before ids existed one, and says so', () => {
    const old = { game, origin: 'x', lastActive: 1 };
    const read = readSaved(old)!;
    expect(read.changed).toBe(true);
    expect(read.saved.uid).toMatch(/^[0-9a-f-]{36}$/);
    expect(read.saved.game).toEqual(game);
  });
});
