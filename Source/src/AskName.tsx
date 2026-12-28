// What someone who opened a shared link sees first. The room is asked whether there is a seat before they are asked for
// a name, and they are told how the game goes before they join, because the first move's clock starts at once.
import { type FormEvent, useEffect, useState } from 'react';
import { SETUP_SECONDS } from '../shared/builder';
import { FIRST_MOVE_SECONDS, NAME_MAX_LENGTH } from '../shared/game';
import type { RoomPeek } from '../shared/messages';
import { Steps } from './HowToPlay';
import { mySecret, rememberName } from './me';
import { forgetGame } from './rememberedGames';
import { StoppedCard } from './StoppedCard';

/** The name of a player who gave none. It is not remembered as theirs. */
const NO_NAME = 'Guest';

/** 'unknown' is a room that could not be asked: the form is shown, and joining says the rest. */
type Seat = RoomPeek | 'gone' | 'unknown';

async function peek(code: string): Promise<Seat> {
  try {
    const response = await fetch('/api/rooms/' + code + '/peek', {
      method: 'POST',
      body: JSON.stringify({ secret: mySecret() }),
    });
    const reply = (await response.json()) as RoomPeek & { gone?: boolean };
    if (reply.gone) return 'gone';
    return response.ok ? reply : 'unknown';
  } catch {
    return 'unknown';
  }
}

/** When the game starts and how long there is, for the kind of game this is. */
export function startsSaid({ fill, turnSeconds }: Pick<RoomPeek, 'fill' | 'turnSeconds'>): string {
  const clock = turnSeconds !== 0;
  if (fill === 'manual')
    return clock
      ? `You each build a board first, with ${SETUP_SECONDS} seconds to do it. Then you have ${FIRST_MOVE_SECONDS} seconds for your first move.`
      : 'You each build a board first, then the game starts.';
  return clock
    ? `The game starts as soon as you join. You have ${FIRST_MOVE_SECONDS} seconds for your first move.`
    : 'The game starts as soon as you join.';
}

export function AskName({
  code,
  onDone,
  onLeave,
}: {
  code: string;
  onDone: (name: string) => void;
  onLeave: () => void;
}) {
  const [typed, setTyped] = useState('');
  const [seat, setSeat] = useState<Seat | null>(null);
  useEffect(() => {
    let stopped = false;
    void peek(code).then((found) => {
      if (stopped) return;
      // A seat this browser already holds keeps the name it was taken with.
      if (typeof found === 'object' && found.seat === 'yours') return onDone(NO_NAME);
      if (found === 'gone' || (typeof found === 'object' && found.seat === 'taken'))
        forgetGame(code);
      setSeat(found);
    });
    return () => {
      stopped = true;
    };
  }, [code, onDone]);

  if (seat === null) return <p className="status">Connecting…</p>;
  if (seat === 'gone') return <StoppedCard why="gone" onLeave={onLeave} />;
  if (seat !== 'unknown' && seat.seat === 'taken')
    return <StoppedCard why="full" onLeave={onLeave} />;

  function submit(event: FormEvent) {
    event.preventDefault();
    const name = typed.trim();
    if (name) rememberName(name);
    onDone(name || NO_NAME);
  }
  return (
    <form className="card narrow invited" onSubmit={submit}>
      <h1 className="hidden">Bingo game</h1>
      <h2>You have been invited to a game</h2>
      <Steps />
      {seat !== 'unknown' && <p>{startsSaid(seat)}</p>}
      <label className="field">
        <span>Your name</span>
        <input
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          maxLength={NAME_MAX_LENGTH}
          placeholder="Shown to the other player"
          autoFocus
        />
      </label>
      <button className="button primary">Join the game</button>
    </form>
  );
}
