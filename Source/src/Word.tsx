// The word, with a letter crossed out for each line a player has.
import type { CSSProperties } from 'react';
import { useDrawing } from './themes';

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
  /** The letters from this one on, up to `crossed`, are crossed out now, one after the other, rather than being simply there. */
  from?: number;
  /** Seconds before the first of them is crossed out, and between one and the next. */
  delay?: number;
  step?: number;
}

export function Word({ word, crossed, theirs, label, live, from, delay = 0, step = 0.12 }: Props) {
  const look = useDrawing();
  return (
    <span
      className={'word' + (theirs ? ' theirs' : '') + (live ? ' live' : '')}
      role="img"
      aria-label={label ?? word}
    >
      {[...word].map((letter, index) => (
        <svg
          key={index}
          viewBox={look.room ?? '4 0 52 80'}
          aria-hidden="true"
          className={from !== undefined && index >= from && index < crossed ? 'fresh' : undefined}
          style={
            from !== undefined
              ? ({ '--d': delay + Math.max(0, index - from) * step + 's' } as CSSProperties)
              : undefined
          }
        >
          {look.under && index < crossed && look.strike(!theirs, index)}
          {look.letter(letter)}
          {!look.under && index < crossed && look.strike(!theirs, index)}
        </svg>
      ))}
    </span>
  );
}
