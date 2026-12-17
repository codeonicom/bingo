import { afterEach, expect, it, vi } from 'vitest';
import { playJoined, playReminder, playTurn, setSoundOn, soundOn, unlockSoundOnPress } from './sound';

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
  expect(() => playTurn()).not.toThrow();
  expect(() => playReminder()).not.toThrow();
});

it('plays a turn, a reminder and a joining differently', () => {
  // A stand-in for Web Audio that records the pitch and loudness of every note.
  const notes: { hertz: number; loudness: number }[] = [];
  class FakeAudio {
    state = 'running';
    currentTime = 0;
    destination = {};
    resume() {}
    createOscillator() {
      const tone = { frequency: { value: 0 }, connect: (next: unknown) => next, start() {}, stop() {} };
      return tone;
    }
    createGain() {
      const gain = { gain: { setValueAtTime() {}, linearRampToValueAtTime: (value: number) => value && notes.push({ hertz: 0, loudness: value }) }, connect: (next: unknown) => next };
      return gain;
    }
  }
  const listeners: Record<string, () => void> = {};
  vi.stubGlobal('window', { AudioContext: FakeAudio });
  vi.stubGlobal('addEventListener', (type: string, listener: () => void) => void (listeners[type] = listener));
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() {} });
  unlockSoundOnPress();
  listeners.pointerup();

  const loudness = (play: () => void) => {
    notes.length = 0;
    play();
    return notes.map((note) => note.loudness);
  };
  const turn = loudness(playTurn);
  const reminder = loudness(playReminder);
  const joined = loudness(playJoined);
  expect(turn).toHaveLength(2);
  expect(reminder).toHaveLength(4);
  expect(joined).toHaveLength(3);
  expect(reminder[0]).toBeGreaterThan(turn[0]);
});
