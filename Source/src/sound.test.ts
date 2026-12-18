import { afterEach, expect, it, vi } from 'vitest';
import {
  playJoined,
  playNudge,
  playPop,
  playReminder,
  playTurn,
  setSoundOn,
  soundOn,
  unlockSoundOnPress,
} from './sound';

afterEach(() => vi.unstubAllGlobals());

it('is on until it is turned off, and remembers the choice', () => {
  const kept: Record<string, string> = {};
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept[key] ?? null,
    setItem: (key: string, value: string) => void (kept[key] = value),
  });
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
    },
  });
  expect(soundOn()).toBe(true);
  expect(() => setSoundOn(false)).not.toThrow();
  expect(() => playJoined()).not.toThrow();
  expect(() => playTurn()).not.toThrow();
  expect(() => playReminder()).not.toThrow();
  expect(() => playNudge()).not.toThrow();
  expect(() => playPop()).not.toThrow();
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
      const tone = {
        frequency: { value: 0 },
        connect: (next: unknown) => next,
        start() {},
        stop() {},
      };
      return tone;
    }
    createGain() {
      const gain = {
        gain: {
          setValueAtTime() {},
          linearRampToValueAtTime: (value: number) =>
            value && notes.push({ hertz: 0, loudness: value }),
        },
        connect: (next: unknown) => next,
      };
      return gain;
    }
  }
  const listeners: Record<string, () => void> = {};
  vi.stubGlobal('window', { AudioContext: FakeAudio });
  vi.stubGlobal(
    'addEventListener',
    (type: string, listener: () => void) => void (listeners[type] = listener)
  );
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

it('plays a nudge as three sharp square pings and a pop as one small sine note', async () => {
  // a fresh copy of the module: the audio context of an earlier test is kept by the first one
  vi.resetModules();
  const sound = await import('./sound');
  const made: { type: string; hertz: number; start: number; loudness: number }[] = [];
  const loud: number[] = [];
  class FakeAudio {
    state = 'running';
    currentTime = 0;
    destination = {};
    resume() {}
    createOscillator() {
      const tone = {
        type: '',
        frequency: { value: 0 },
        connect: (next: unknown) => next,
        start: (at: number) =>
          made.push({
            type: tone.type,
            hertz: tone.frequency.value,
            start: at,
            loudness: loud[made.length],
          }),
        stop() {},
      };
      return tone;
    }
    createGain() {
      return {
        gain: {
          setValueAtTime() {},
          linearRampToValueAtTime: (value: number) => value && loud.push(value),
        },
        connect: (next: unknown) => next,
      };
    }
  }
  const listeners: Record<string, () => void> = {};
  vi.stubGlobal('window', { AudioContext: FakeAudio });
  vi.stubGlobal(
    'addEventListener',
    (type: string, listener: () => void) => void (listeners[type] = listener)
  );
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() {} });
  sound.unlockSoundOnPress();
  listeners.pointerup();

  sound.playNudge();
  expect(made.map((note) => [note.type, note.hertz, note.loudness])).toEqual([
    ['square', 1200, 0.15],
    ['square', 1200, 0.15],
    ['square', 1200, 0.15],
  ]);
  expect(made.map((note) => Math.round(note.start * 1000))).toEqual([0, 90, 180]);
  made.length = 0;
  loud.length = 0;
  sound.playPop();
  expect(made.map((note) => [note.type, note.hertz, note.loudness])).toEqual([['sine', 520, 0.05]]);
});
