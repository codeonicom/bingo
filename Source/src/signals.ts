// What the other player sends without moving: a nudge and a reaction. These are the plain decisions about
// them (the room checks the limits; these only say what to show); Reactions.tsx and attention.ts put them to work.
import { nudgeAt, onFirstMoveClock, otherSeat, type Seat } from '../shared/game';
import type { ReactionId } from '../shared/reactions';
import { REACTIONS } from '../shared/reactions';
import type { RoomState } from '../shared/messages';

/** The latest nudge. `id` counts up, so two equal ones in a row are two. `at` is the room's clock when it arrived. */
export interface NudgeEvent {
  id: number;
  from: Seat;
  nextAt: number;
  at: number;
}

/** The latest reaction, with a counting `id` like a nudge. */
export interface ReactionEvent {
  id: number;
  from: Seat;
  reaction: ReactionId;
}

/** The latest reaction of each player, by seat, so that an answer does not take the other one's bubble away. */
export type LatestReactions = readonly [ReactionEvent | null, ReactionEvent | null];
export const NO_REACTIONS: LatestReactions = [null, null];

/**
 * How long a bubble stays by a player's name, in milliseconds, and how long the tray rests after a send: a little longer
 * than the 2 seconds the room asks for, so that one that travels faster than the last is not dropped.
 */
export const BUBBLE_MS = 4000;
export const REACT_REST_MS = 2300;

/**
 * What the turn bar offers when it is their turn: nothing yet, the button, the button resting after a nudge
 * ("Nudged", until the room allows the next), or "away" when they are not there. `sent` is my latest nudge.
 * Never in a paused game, and not when the turn's start is not known.
 */
export function nudgeButton(
  state: RoomState,
  now: number,
  sent: { at: number; nextAt: number } | null
): 'none' | 'ready' | 'rest' | 'away' {
  const start = state.turnStartedAt;
  if (
    state.phase !== 'playing' ||
    state.pause ||
    state.turn === null ||
    state.turn === state.you ||
    start === null ||
    start === undefined
  )
    return 'none';
  if (now < nudgeAt(start, onFirstMoveClock(state))) return 'none';
  if (!state.players[state.turn]?.connected) return 'away';
  return sent && sent.at >= start && now < sent.nextAt ? 'rest' : 'ready';
}

/** Whether a nudge or reaction from `from` is to be shown to this player: not their own, and not from a muted player. */
export function heard(from: Seat, you: Seat, muted: boolean): boolean {
  return from !== you && !muted;
}

/** Reactions can be sent while the other player is in the seat and connected, in any phase from placing to the result. */
export function canReact(state: RoomState): boolean {
  return state.phase !== 'waiting' && !!state.players[otherSeat(state.you)]?.connected;
}

/** The words of a reaction for a screen reader, "Bob: Tick tock...". */
export function reactionLine(name: string, id: ReactionId): string {
  return name + ': ' + REACTIONS.find((reaction) => reaction.id === id)!.label;
}
