// The buttons under the board while a game is being played: pause, give up, react, sound and mute. Giving up asks first, in place.
import { useEffect, useRef, useState } from 'react';
import type { ClientMessage, RoomState } from '../shared/messages';
import { HowToPlay } from './HowToPlay';
import { MuteButton, Reactions } from './Reactions';
import { canReact } from './signals';
import { SoundButton } from './SoundButton';

/** Whether this browser hides the other player's reactions and nudges, and how to change it. */
export type Mute = { muted: boolean; toggle: () => void };

interface ControlsProps {
  state: RoomState;
  /** A game against the computer: no reactions, no mute. */
  solo: boolean;
  mute: Mute;
  theirName: string;
  send: (message: ClientMessage) => void;
}

/** Pause, give up, react, sound and mute, under the board: one group, the most used first. Giving up asks first, in place. */
export function Controls({ state, solo, mute, theirName, send }: ControlsProps) {
  const me = state.players[state.you]!;
  const [asking, setAsking] = useState(false);
  const giveUp = useRef<HTMLButtonElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (asking) keep.current?.focus();
  }, [asking]);
  // Before both have made a first move, giving up calls the game off instead (shared/game.ts).
  const callsOff = solo ? !state.calledBy.includes(state.you) : !state.started;
  // The question changes meaning when the game starts, so one that is open then goes away.
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the open question is closed when the game starts (callsOff changes), because it means something else then
  useEffect(() => setAsking(false), [callsOff]);
  function close() {
    setAsking(false);
    giveUp.current?.focus();
  }

  return (
    <>
      <div className="actions controls">
        {/* No limit, no clock to pause. */}
        {state.turnSeconds !== 0 && (
          <button
            className="button"
            onClick={() => send({ type: 'pause' })}
            disabled={!state.started || !!state.pause || me.pauseUsed}
          >
            {me.pauseUsed ? 'Pause used' : 'Pause'}
          </button>
        )}
        <button className="button" ref={giveUp} onClick={() => setAsking(true)}>
          Give up
        </button>
        {!solo && (
          <Reactions enabled={canReact(state)} onSend={(id) => send({ type: 'reaction', id })} />
        )}
        <SoundButton />
        <HowToPlay />
        {!solo && <MuteButton name={theirName} muted={mute.muted} onToggle={mute.toggle} />}
      </div>
      {asking && (
        <div
          className="card ask"
          role="group"
          aria-labelledby="ask"
          onKeyDown={(event) => event.key === 'Escape' && close()}
        >
          <strong id="ask">{callsOff ? 'Call this game off?' : 'Give up this game?'}</strong>
          <div className="actions">
            <button
              className="button"
              onClick={() => {
                send({ type: 'give-up', callOff: callsOff });
                close();
              }}
            >
              {callsOff ? 'Yes, call it off' : 'Yes, give up'}
            </button>
            <button className="button primary" ref={keep} onClick={close}>
              Keep playing
            </button>
          </div>
        </div>
      )}
    </>
  );
}
