// The button that turns the game's sounds on and off. The choice is kept in this browser (sound.ts).
import { useState } from 'react';
import { setSoundOn, soundOn } from './sound';

export function SoundButton() {
  const [on, setOn] = useState(soundOn);
  return (
    <button
      className="button"
      onClick={() => {
        setSoundOn(!on);
        setOn(!on);
      }}
    >
      Sound: {on ? 'on' : 'off'}
    </button>
  );
}
