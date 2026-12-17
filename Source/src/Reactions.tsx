// What the players do beside the game: mute the other player, and react to them. Muting hides their reactions and
// nudges in this browser only; they are not told. The rules about what shows are plain functions in signals.ts.
import type { ReactNode } from 'react';

/** "Mute Bob" and "Unmute Bob": the name is cut short in the button, since it can be 200 characters long. */
export function MuteButton({ name, muted, onToggle }: { name: ReactNode; muted: boolean; onToggle: () => void }) {
  return (
    <button className="button" onClick={onToggle} aria-pressed={muted}>
      {muted ? 'Unmute' : 'Mute'} <bdi>{name}</bdi>
    </button>
  );
}
