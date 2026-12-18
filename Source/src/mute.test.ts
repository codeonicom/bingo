import { afterEach, expect, it, vi } from 'vitest';
import { isMuted, setMuted } from './mute';

afterEach(() => vi.unstubAllGlobals());

function store() {
  const kept: Record<string, string> = {};
  vi.stubGlobal('sessionStorage', {
    getItem: (name: string) => kept[name] ?? null,
    setItem: (name: string, value: string) => void (kept[name] = value),
    removeItem: (name: string) => void delete kept[name],
  });
  return kept;
}

it('is off until set, and is kept for each game on its own', () => {
  const kept = store();
  expect(isMuted('abc234')).toBe(false);
  setMuted('abc234', true);
  expect(isMuted('abc234')).toBe(true);
  expect(isMuted('xyz789')).toBe(false);
  expect(Object.keys(kept)).toEqual(['bingo-muted:abc234']);
  setMuted('abc234', false);
  expect(isMuted('abc234')).toBe(false);
  expect(Object.keys(kept)).toEqual([]);
});

it('does nothing without storage', () => {
  const blocked = () => {
    throw new Error('blocked');
  };
  vi.stubGlobal('sessionStorage', { getItem: blocked, setItem: blocked, removeItem: blocked });
  expect(isMuted('abc234')).toBe(false);
  expect(() => setMuted('abc234', true)).not.toThrow();
  vi.unstubAllGlobals();
  expect(isMuted('abc234')).toBe(false); // sessionStorage is missing in this test environment
  expect(() => setMuted('abc234', false)).not.toThrow();
});
