import { describe, expect, it } from 'vitest';
import { newGame } from '../shared/game';
import type { GameRecord } from './record';
import { DAY, mayDelete, newSaved, nextAlarmAt, queueRecord, readSaved, recordFailed, recordWritten, RETRY_FIRST_MS, RETRY_MAX_MS, type Saved } from './saved';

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

  const at = (overrides: Partial<Saved> = {}): Saved => ({ ...newSaved(newGame('abc234', { word: 'BINGO', fill: 'random', starts: 'random' }), 'https://bingo.codeoni.com', 0), ...overrides });
  const rec = (id: string) => ({ id }) as GameRecord;
  it('wakes for the turn, a retry or the clean-up, whichever is first', () => {
    expect(nextAlarmAt(at())).toBe(DAY);
    expect(nextAlarmAt(at({ game: { ...at().game, deadline: 500 } }))).toBe(500);
    const waiting = at();
    queueRecord(waiting, rec('a'));
    recordFailed(waiting, 100);
    expect(nextAlarmAt(waiting)).toBe(100 + RETRY_FIRST_MS);
  });
  it('wakes soon for a record queued but not yet tried, and never in the past while one waits', () => {
    const s = at({ lastActive: 5 * DAY });
    queueRecord(s, rec('a'));
    expect(nextAlarmAt(s)).toBe(5 * DAY + RETRY_FIRST_MS);
    recordFailed(s, 6 * DAY);
    expect(nextAlarmAt(s)).toBe(6 * DAY + RETRY_FIRST_MS);
  });
  it('backs off from 10 seconds to at most an hour', () => {
    const s = at();
    queueRecord(s, rec('a'));
    const waits = Array.from({ length: 11 }, () => (recordFailed(s, 0), s.retryAt));
    expect(waits.slice(0, 4)).toEqual([10_000, 20_000, 40_000, 80_000]);
    expect(waits[10]).toBe(RETRY_MAX_MS);
  });
  it('never lets a room delete itself while a record waits', () => {
    const s = at();
    queueRecord(s, rec('a'));
    expect(mayDelete(s, 30 * DAY)).toBe(false);
    recordWritten(s, 'a');
    expect(mayDelete(s, DAY)).toBe(true);
    expect(mayDelete(s, DAY - 1)).toBe(false);
  });
  it('queues a game once however often it is queued', () => {
    const s = at();
    queueRecord(s, rec('a'));
    queueRecord(s, rec('a'));
    expect(s.pending).toHaveLength(1);
  });
  it('starts the back-off afresh when the queue empties', () => {
    const s = at();
    queueRecord(s, rec('a'));
    queueRecord(s, rec('b'));
    recordFailed(s, 0);
    recordWritten(s, 'a');
    expect(s.retries).toBe(1);
    recordWritten(s, 'b');
    expect(s).toMatchObject({ retries: 0, retryAt: null });
  });
  it('reads a room saved before records existed as waiting for nothing', () => {
    const { saved } = readSaved({ game: at().game, origin: 'x', lastActive: 0, uid: 'u' })!;
    expect(mayDelete(saved, DAY)).toBe(true);
    expect(nextAlarmAt(saved)).toBe(DAY);
  });
});
