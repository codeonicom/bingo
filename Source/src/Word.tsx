// The word, with a letter crossed out for each line a player has.
import { paper as look } from './themes/paper';

interface Props {
  word: string;
  /** How many letters, from the first, are crossed out. */
  crossed: number;
  /** Crossed out in the other player's colour and hand. */
  theirs?: boolean;
  /** What a screen reader says; the word alone when not given. */
  label?: string;
  /** Letters crossed out from now on are drawn stroke by stroke. */
  live?: boolean;
}

export function Word({ word, crossed, theirs, label, live }: Props) {
  return (
    <span className={'word' + (theirs ? ' theirs' : '') + (live ? ' live' : '')} role="img" aria-label={label ?? word}>
      {[...word].map((letter, index) => (
        <svg key={index} viewBox="4 0 52 80" aria-hidden="true">
          {look.letter(letter)}
          {index < crossed && look.strike(!theirs, index)}
        </svg>
      ))}
    </span>
  );
}
