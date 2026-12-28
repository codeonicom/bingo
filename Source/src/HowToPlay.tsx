// The rules in three steps, and the button that shows them inside a room. The panel is a row of its own under the
// buttons it sits with, so the board above it never moves.
import { useState } from 'react';
import { Contact } from './Contact';

export function Steps() {
  return (
    <ol className="steps">
      <li>Call a number. It is marked on both boards.</li>
      <li>Fill a row, column or diagonal to cross out a letter.</li>
      <li>Cross out all five before they do.</li>
    </ol>
  );
}

export function HowToPlay() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        How to play
      </button>
      {open && (
        <div className="rules-panel">
          <Steps />
          <Contact />
        </div>
      )}
    </>
  );
}
