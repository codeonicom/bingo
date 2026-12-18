// The game's sounds, made with Web Audio so there are no files. A browser keeps sound off until the
// player has pressed something, so the first press anywhere makes (or wakes) the one audio context;
// a sound asked for before that is skipped. Everything quietly does nothing when Web Audio or storage
// is missing. To add a sound, add a function like playJoined that calls play with its notes and how loud they are.
const KEY = 'bingo-sound';

let audio: AudioContext | null = null;

/** Whether the player wants sound. On unless they turned it off. */
export function soundOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setSoundOn(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // nowhere to keep it
  }
}

function unlock(): void {
  try {
    audio ??= new (
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    )();
    if (audio.state !== 'running') void audio.resume();
  } catch {
    // no Web Audio
  }
}

/** Listens for the first press, once for the page. */
export function unlockSoundOnPress(): void {
  addEventListener('pointerup', unlock);
  addEventListener('keydown', unlock);
}

/** Plays notes one after another: a pitch in hertz and how long it lasts in seconds, at a loudness from 0 to 1, `apart` seconds from each start to the next if that is longer. Sine tones unless told otherwise, with short fades, so nothing clicks. */
function play(
  notes: readonly [hertz: number, seconds: number][],
  loudness: number,
  wave: OscillatorType = 'sine',
  apart = 0
): void {
  if (!audio || audio.state !== 'running' || !soundOn()) return;
  const FADE = 0.02;
  let at = audio.currentTime;
  for (const [hertz, seconds] of notes) {
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.type = wave;
    tone.frequency.value = hertz;
    volume.gain.setValueAtTime(0, at);
    volume.gain.linearRampToValueAtTime(loudness, at + FADE);
    volume.gain.setValueAtTime(loudness, at + seconds - FADE);
    volume.gain.linearRampToValueAtTime(0, at + seconds);
    tone.connect(volume).connect(audio.destination);
    tone.start(at);
    tone.stop(at + seconds);
    at += Math.max(seconds, apart);
  }
}

/** Three quick rising notes: the other player has arrived, or the game has started. Not like a turn. */
export function playJoined(): void {
  play(
    [
      [523, 0.09],
      [659, 0.09],
      [784, 0.09],
    ],
    0.1
  );
}

const TURN: [number, number][] = [
  [660, 0.12],
  [880, 0.12],
];

/** Two soft notes: it is your turn. */
export function playTurn(): void {
  play(TURN, 0.08);
}

/** The same two notes twice, a little louder: it is still your turn. */
export function playReminder(): void {
  play([...TURN, ...TURN], 0.12);
}

/** Three sharp pings, 90 milliseconds apart: the other player is waiting. Meant to be noticed, not to hurt. */
export function playNudge(): void {
  play(
    [
      [1200, 0.08],
      [1200, 0.08],
      [1200, 0.08],
    ],
    0.15,
    'square',
    0.09
  );
}

/** One small soft pop: a reaction has come. */
export function playPop(): void {
  play([[520, 0.06]], 0.05);
}
