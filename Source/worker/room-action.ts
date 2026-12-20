// What each message from a seated player does to the game, kept apart from room.ts. It runs the rules in shared/game.ts
// and shared/builder.ts, and asks the per-address limit before the actions that cost database writes.
import {
  call,
  giveUp,
  moreTime,
  pause,
  place,
  rematch,
  rematchRefusal,
  resume,
  type Seat,
} from '../shared/game';
import { buildRefusal, choosePattern, jumble } from '../shared/builder';
import type { ClientMessage } from '../shared/messages';
import { refuseAction, refuseRematch } from './rematch-guard';
import type { Saved } from './saved';

/** What the room knows about the sender and the moment. */
export interface Sender {
  seat: Seat;
  now: number;
  /** The network address, only in the socket's note; undefined on a local copy. */
  address: string | undefined;
  limiter: RateLimit | undefined;
  /** Which seats have an open connection right now. */
  connected: [boolean, boolean];
}

/**
 * Applies a message that changes the game. Returns an error message to show the sender, null when it worked, and
 * undefined for a message that is not one of these (the room ignores it).
 */
export async function applyAction(
  saved: Saved,
  message: ClientMessage,
  sender: Sender
): Promise<string | null | undefined> {
  const { game } = saved;
  const { seat, now } = sender;
  switch (message.type) {
    case 'place':
      return place(game, seat, message.board, now, undefined, message.from === 'empty');
    case 'jumble':
      return (
        buildRefusal(game, seat, { jumble: true }) ??
        (await refuseAction(sender.address, sender.limiter)) ??
        jumble(game, seat, now)
      );
    case 'pattern':
      return (
        buildRefusal(game, seat, { pattern: message.id }) ??
        (await refuseAction(sender.address, sender.limiter)) ??
        choosePattern(game, seat, message.id, now)
      );
    case 'call':
      return call(game, seat, message.number, now);
    case 'rematch':
      return (
        rematchRefusal(game) ??
        (await refuseRematch(saved, sender.address, sender.limiter)) ??
        rematch(game, seat, now)
      );
    case 'pause':
      return pause(game, seat, now);
    case 'resume':
      return resume(game, seat, now);
    case 'more-time':
      return moreTime(game, seat, now);
    case 'give-up':
      return giveUp(game, seat, message.callOff === true, {
        connected: sender.connected,
        now,
      });
    default:
      return undefined;
  }
}
