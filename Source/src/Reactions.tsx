// What the players do beside the game: react to each other, and mute the other player. A reaction is one of a fixed
// list (shared/reactions.ts) shown in a bubble by the sender's name for a few seconds; it is never typed or kept.
// Muting hides their reactions and nudges in this browser only; they are not told. The rules about what shows are
// plain functions in signals.ts.
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { REACTIONS, type ReactionId } from '../shared/reactions';
import { BUBBLE_MS, REACT_REST_MS, type ReactionEvent } from './signals';

/** The reaction to show, until it has been up for 4 seconds or a newer one comes. Kept by the screen that stays through the game, so a new view does not show an old one again. */
export function useBubble(event: ReactionEvent | null): ReactionEvent | null {
  const [gone, setGone] = useState(0);
  useEffect(() => {
    if (!event) return;
    const timer = setTimeout(() => setGone(event.id), BUBBLE_MS);
    return () => clearTimeout(timer);
  }, [event]);
  return event && gone !== event.id ? event : null;
}

/** A reaction in a bubble. It is read out in the screen's live region, so this one is hidden from a screen reader. Give it the event's id as its key, so that a new one pops in again. */
export function Bubble({ event, name }: { event: ReactionEvent; name?: ReactNode }) {
  const reaction = REACTIONS.find((one) => one.id === event.reaction)!;
  return (
    <span className={'bubble ' + reaction.kind} aria-hidden="true">
      {name && <b>{name}: </b>}
      {reaction.text}
    </span>
  );
}

/**
 * The React button and, when it is open, the tray of sixteen reactions beneath the buttons around it (it is a row of its own
 * in their group, so the board does not move). Escape, a choice or the button closes it, and focus goes back to the button.
 * A press on the board does not: the page would get shorter under the finger, and the press could land on another number.
 * It rests for 2 seconds after a send, and is off when `enabled` is not true. It keeps its focus when off: it is
 * aria-disabled, not disabled.
 */
export function Reactions({
  enabled,
  onSend,
  mute,
}: {
  enabled: boolean;
  onSend: (id: ReactionId) => void;
  /** Puts Mute in the tray, which then opens even while nothing can be sent. */
  mute?: Parameters<typeof MuteButton>[0];
}) {
  const [open, setOpen] = useState(false);
  const [resting, setResting] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const tray = useRef<HTMLDivElement>(null);
  const ready = enabled && !resting;
  const opens = ready || !!mute;
  const held = !!mute;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the tray must close at once when reactions get disabled, and the effect runs only then
    if (!enabled && !held) setOpen(false);
  }, [enabled, held]);

  useEffect(() => {
    if (!resting) return;
    const timer = setTimeout(() => setResting(false), REACT_REST_MS);
    return () => clearTimeout(timer);
  }, [resting]);

  useEffect(() => {
    if (!open) return;
    // Only as far as it takes to see the whole tray, so the page does not jump when it is already in view.
    tray.current?.scrollIntoView({ block: 'nearest' });
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus({ preventScroll: true });
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [open]);

  function choose(id: ReactionId) {
    if (!ready) return;
    onSend(id);
    setResting(true);
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  }

  const group = (kind: 'emoticon' | 'taunt') =>
    REACTIONS.filter((reaction) => reaction.kind === kind).map((reaction) => (
      <button
        key={reaction.id}
        className="react"
        aria-label={reaction.label}
        aria-disabled={!ready}
        onClick={() => choose(reaction.id)}
      >
        {reaction.text}
      </button>
    ));

  return (
    <>
      <button
        ref={button}
        className="button"
        aria-expanded={open}
        aria-controls="tray"
        aria-disabled={!opens}
        onClick={() => opens && setOpen(!open)}
      >
        React
      </button>
      {open && (
        <div id="tray" ref={tray} className="tray" role="group" aria-label="Reactions">
          <div className="emoticons">{group('emoticon')}</div>
          <div className="taunts">{group('taunt')}</div>
          {mute && <MuteButton {...mute} />}
        </div>
      )}
    </>
  );
}

/** "Mute Bob" and "Unmute Bob": the name is cut short in the button, since it can be 200 characters long. */
export function MuteButton({
  name,
  muted,
  onToggle,
}: {
  name: ReactNode;
  muted: boolean;
  onToggle: () => void;
}) {
  return (
    <button className="button" onClick={onToggle}>
      {muted ? 'Unmute' : 'Mute'} <bdi>{name}</bdi>
    </button>
  );
}
