import { afterEach, expect, it, vi } from 'vitest';
import { playJoined, setSoundOn, soundOn } from './sound';

afterEach(() => vi.unstubAllGlobals());

it('is on until it is turned off, and remembers the choice', () => {
  const kept: Record<string, string> = {};
  vi.stubGlobal('localStorage', { getItem: (key: string) => kept[key] ?? null, setItem: (key: string, value: string) => void (kept[key] = value) });
  expect(soundOn()).toBe(true);
  setSoundOn(false);
  expect(soundOn()).toBe(false);
  setSoundOn(true);
  expect(soundOn()).toBe(true);
});

it('does nothing without storage or Web Audio', () => {
  vi.stubGlobal('localStorage', {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    }
  });
  expect(soundOn()).toBe(true);
  expect(() => setSoundOn(false)).not.toThrow();
  expect(() => playJoined()).not.toThrow();
});
