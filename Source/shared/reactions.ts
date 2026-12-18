// The reactions a player can send to the other: a fixed list, so nothing typed ever travels and there is
// nothing to filter or keep. Only the id is sent; each screen looks the rest up here.

export interface Reaction {
  id: string;
  kind: 'emoticon' | 'taunt';
  /** What is shown: the character, or the words. */
  text: string;
  /** What a screen reader says for the button. */
  label: string;
}

export const REACTIONS = [
  { id: 'clap', kind: 'emoticon', text: '\u{1F44F}', label: 'Clapping hands' },
  { id: 'laugh', kind: 'emoticon', text: '\u{1F602}', label: 'Tears of joy' },
  { id: 'wow', kind: 'emoticon', text: '\u{1F62E}', label: 'Open mouth' },
  { id: 'think', kind: 'emoticon', text: '\u{1F914}', label: 'Thinking' },
  { id: 'phew', kind: 'emoticon', text: '\u{1F605}', label: 'Cold sweat' },
  { id: 'cool', kind: 'emoticon', text: '\u{1F60E}', label: 'Sunglasses' },
  { id: 'luck', kind: 'emoticon', text: '\u{1F91E}', label: 'Crossed fingers' },
  { id: 'party', kind: 'emoticon', text: '\u{1F389}', label: 'Party popper' },
  { id: 'nice', kind: 'taunt', text: 'Nice one!', label: 'Nice one!' },
  {
    id: 'thanks',
    kind: 'taunt',
    text: 'Thanks, I needed that one!',
    label: 'Thanks, I needed that one!',
  },
  { id: 'saw-it', kind: 'taunt', text: 'Saw that coming.', label: 'Saw that coming.' },
  {
    id: 'final',
    kind: 'taunt',
    text: 'Is that your final answer?',
    label: 'Is that your final answer?',
  },
  { id: 'tick', kind: 'taunt', text: 'Tick tock...', label: 'Tick tock...' },
  { id: 'fire', kind: 'taunt', text: 'My board is on fire.', label: 'My board is on fire.' },
  { id: 'not-yet', kind: 'taunt', text: 'Not so fast!', label: 'Not so fast!' },
  { id: 'gg', kind: 'taunt', text: 'Good game!', label: 'Good game!' },
] as const satisfies readonly Reaction[];

export type ReactionId = (typeof REACTIONS)[number]['id'];

/** True for the id of a reaction in the list; any other value, 'toString' included, is not one. */
export function isReaction(id: unknown): id is ReactionId {
  return typeof id === 'string' && REACTIONS.some((reaction) => reaction.id === id);
}
