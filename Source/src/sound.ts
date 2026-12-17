// The game's sounds, made with Web Audio so there are no files. A browser keeps sound off until the
// player has pressed something, so the first press anywhere makes (or wakes) the one audio context;
// a sound asked for before that is skipped. Everything quietly does nothing when Web Audio or storage
// is missing. To add a sound, add a function like playJoined that calls play with its notes.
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
    audio ??= new (window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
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

/** Plays notes one after another: a pitch in hertz and how long it lasts in seconds. Sine tones with short fades, so nothing clicks. */
function play(notes: readonly [hertz: number, seconds: number][]): void {
  if (!audio || audio.state !== 'running' || !soundOn()) return;
  const FADE = 0.02;
  const LOUDNESS = 0.1;
  let at = audio.currentTime;
  for (const [hertz, seconds] of notes) {
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = hertz;
    volume.gain.setValueAtTime(0, at);
    volume.gain.linearRampToValueAtTime(LOUDNESS, at + FADE);
    volume.gain.setValueAtTime(LOUDNESS, at + seconds - FADE);
    volume.gain.linearRampToValueAtTime(0, at + seconds);
    tone.connect(volume).connect(audio.destination);
    tone.start(at);
    tone.stop(at + seconds);
    at += seconds;
  }
}

/** Two soft rising notes: the other player has arrived, or the game has started. */
export function playJoined(): void {
  play([
    [660, 0.12],
    [880, 0.12]
  ]);
}
