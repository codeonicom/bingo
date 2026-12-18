// Choosing what to play on: a button in the header of every page that opens a dialog, and a row of tiles under the fold
// on the home page. Either one changes this player's screen at once and nothing else: the choice is kept in this browser
// (look.ts) and never sent to the room. Each choice is drawn as a small board in its own theme and colours.
import { useEffect, useRef, useState } from 'react';
import { Board, type Call } from './Board';
import {
  THEMES,
  THEME_IDS,
  type Mode,
  type Theme,
  deviceDark,
  modeFor,
  setLook,
  useLook,
} from './look';
import { ThemeScope } from './themes';

const SAMPLE = {
  board: [7, 3, 12, 5, 21, 9, 16, 2, 18],
  calls: [
    { number: 3, mine: false },
    { number: 5, mine: true },
    { number: 18, mine: false },
    { number: 9, mine: true },
    { number: 21, mine: true },
  ] as Call[],
};

/** A small board in a theme's own colours and marks, whichever theme the page is in. It is only a picture. */
function Sample({ theme }: { theme: Theme }) {
  const { mode } = useLook();
  return (
    <span
      className="sample"
      data-theme={theme}
      data-mode={modeFor(theme, mode, deviceDark())}
      aria-hidden="true"
    >
      <ThemeScope value={theme}>
        <span className="sheet">
          <Board picture n={3} board={SAMPLE.board} calls={SAMPLE.calls} />
        </span>
      </ThemeScope>
    </span>
  );
}

const MODE_NAMES: Record<Mode, string> = {
  device: 'Match my device',
  light: 'Light',
  dark: 'Dark',
};

function Choices() {
  const { theme, mode } = useLook();
  const only = THEMES[theme].modes.length === 1 ? THEMES[theme].modes[0] : null;
  return (
    <>
      {only ? (
        <p className="why">
          {THEMES[theme].name} is always {only}.
        </p>
      ) : (
        <fieldset className="modes">
          <legend className="sr">Light or dark</legend>
          {(Object.keys(MODE_NAMES) as Mode[]).map((id) => (
            <label key={id}>
              <input
                type="radio"
                name="look-mode"
                checked={mode === id}
                onChange={() => setLook({ mode: id })}
              />{' '}
              {MODE_NAMES[id]}
            </label>
          ))}
        </fieldset>
      )}
      <fieldset className="cards">
        <legend className="sr">Theme</legend>
        {THEME_IDS.map((id) => (
          <label key={id} className={'theme-card' + (theme === id ? ' chosen' : '')}>
            <input
              type="radio"
              name="look-theme"
              value={id}
              checked={theme === id}
              onChange={() => setLook({ theme: id })}
            />
            <Sample theme={id} />
            <span>
              <b>{THEMES[id].name}</b>
              <span>{THEMES[id].say}</span>
              <small>
                {theme === id
                  ? 'Yours now'
                  : THEMES[id].modes.length > 1
                    ? 'Light and dark'
                    : 'Always ' + THEMES[id].modes[0]}
              </small>
            </span>
          </label>
        ))}
      </fieldset>
    </>
  );
}

/**
 * Closes the dialog because the game needs the board now (it is the player's turn, or the other player nudged them), and
 * puts focus on the turn bar, where a player who has lost their place goes, and not back on the button.
 */
export function closePicker(): void {
  const box = document.querySelector<HTMLDialogElement>('dialog.picker');
  if (!box?.open) return;
  box.dataset.left = 'for the game';
  box.close();
}

/** The button for the header. The dialog is a real one: focus stays inside, Escape closes it and focus comes back to the button. */
export function ThemePicker() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  // Whether the press that ends in a click on the backdrop began there too: a drag that ends there, out of a card, must not close it.
  const pressedOnBackdrop = useRef(false);

  useEffect(() => {
    const box = dialog.current;
    if (!open || !box || box.open) return;
    box.showModal();
    box.querySelector<HTMLElement>('input[name="look-theme"]:checked')?.focus();
  }, [open]);

  // The page behind does not scroll while the dialog is open, and gets back exactly what it had.
  useEffect(() => {
    if (!open) return;
    const { style } = document.documentElement;
    const before = {
      value: style.getPropertyValue('overflow'),
      priority: style.getPropertyPriority('overflow'),
    };
    style.setProperty('overflow', 'hidden');
    return () => style.setProperty('overflow', before.value, before.priority);
  }, [open]);

  return (
    <>
      <button
        ref={button}
        className="icon"
        type="button"
        aria-haspopup="dialog"
        aria-label="Change the theme"
        title="Change the theme"
        onClick={() => setOpen(true)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 4h7v7H4zM13 13h7v7h-7z" />
          <circle cx="16.5" cy="7.5" r="3.5" />
          <path d="M4.5 13.5l6 6M10.5 13.5l-6 6" />
        </svg>
      </button>
      {open && (
        <dialog
          ref={dialog}
          className="picker"
          aria-labelledby="picker-title"
          onClose={(event) => {
            setOpen(false);
            if (event.currentTarget.dataset.left)
              document.querySelector<HTMLElement>('.turn')?.focus({ preventScroll: true });
            else button.current?.focus();
          }}
          onPointerDown={(event) =>
            (pressedOnBackdrop.current = event.target === event.currentTarget)
          }
          onClick={(event) => {
            if (event.target === event.currentTarget && pressedOnBackdrop.current)
              event.currentTarget.close();
            pressedOnBackdrop.current = false;
          }}
        >
          <div className="picker-body">
            <div className="picker-head">
              <h2 id="picker-title">What do you want to play on?</h2>
              <button
                className="button primary"
                type="button"
                onClick={() => dialog.current?.close()}
              >
                Done
              </button>
            </div>
            <p className="muted">It changes your screen only.</p>
            <Choices />
          </div>
        </dialog>
      )}
    </>
  );
}

/** The row on the home page, under the example game. */
export function ThemeTiles() {
  const { theme } = useLook();
  return (
    <section className="themes" aria-labelledby="themes-title">
      <h2 id="themes-title">Pick what you play on</h2>
      <div className="tiles">
        {THEME_IDS.map((id) => (
          <button
            key={id}
            type="button"
            className="theme-tile"
            aria-pressed={theme === id}
            onClick={() => setLook({ theme: id })}
          >
            <Sample theme={id} />
            <span>{THEMES[id].name}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
