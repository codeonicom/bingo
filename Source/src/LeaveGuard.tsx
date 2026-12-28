// While a game is running, a link that would leave it asks first, in place, because two missed turns lose the game.
// The click is caught on the document before the link's own handler, so no link has to know about this.
import { useEffect, useRef, useState } from 'react';
import { staysInApp } from './Link';

export function LeaveGuard({ active }: { active: boolean }) {
  const [asked, setAsked] = useState<HTMLAnchorElement | null>(null);
  const leaving = useRef(false);
  const keep = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!active) return;
    function caught(event: MouseEvent) {
      const link = (event.target as Element).closest?.('a[href]') as HTMLAnchorElement | null;
      if (leaving.current || !link || !staysInApp({ ...clickOf(event), target: link.target }))
        return;
      event.preventDefault();
      event.stopPropagation();
      setAsked(link);
    }
    document.addEventListener('click', caught, true);
    return () => document.removeEventListener('click', caught, true);
  }, [active]);
  useEffect(() => {
    if (asked) keep.current?.focus();
  }, [asked]);
  // The game ended while the question was open: there is nothing left to ask about.
  if (!active && asked) setAsked(null);
  if (!active || !asked) return null;

  function stay() {
    asked!.focus({ preventScroll: true });
    setAsked(null);
  }
  function leave() {
    leaving.current = true;
    asked!.click();
    leaving.current = false;
    setAsked(null);
  }
  return (
    <div
      className="card ask leaving"
      role="alertdialog"
      aria-labelledby="leave-ask"
      onKeyDown={(event) => event.key === 'Escape' && stay()}
    >
      <strong id="leave-ask">Your game is still running. Leave anyway?</strong>
      <div className="actions">
        <button className="button" onClick={leave}>
          Leave
        </button>
        <button className="button primary" ref={keep} onClick={stay}>
          Keep playing
        </button>
      </div>
    </div>
  );
}

/** What staysInApp reads from a click, apart from the link's `target`. */
const clickOf = ({ button, metaKey, ctrlKey, shiftKey, altKey, defaultPrevented }: MouseEvent) => ({
  button,
  metaKey,
  ctrlKey,
  shiftKey,
  altKey,
  defaultPrevented,
});
