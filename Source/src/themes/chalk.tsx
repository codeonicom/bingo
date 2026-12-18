// The Chalkboard look: slate in a wooden frame. Your calls are chalk crosses, theirs are double loops, and a finished line is
// laid down with the side of the stick, which sheds dust. The dusty edge comes from a filter on the board (ChalkDust,
// themes.css); the dust itself is only for looks, and only moves when motion is allowed.
//
// Lettering is drawn for the letters of BINGO; any other letter of a word is written in the chalk font.
import type { CSSProperties, ReactNode } from 'react';
import type { Drawing } from './index';
import { loop, paper, shape, stroke } from './paper';

/** B, I, N, G and O as strokes in a box 40 wide and 60 high. */
const HAND: Record<string, string> = {
  B: 'M5 2L5 58M5 3C34 -2 36 26 6 28C43 28 43 61 5 58',
  I: 'M20 2L20 58M9 2L31 2M9 58L31 58',
  N: 'M5 58L5 2L35 58L35 2',
  G: 'M36 12C26 -5 3 0 3 30C3 64 36 62 37 34L22 34',
  O: 'M20 2C5 2 1 16 1 30C1 45 7 58 20 58C33 58 39 45 39 30C39 15 34 2 20 2',
};

/** The filter that gives chalk its dusty edge. It draws nothing itself: a board asks for it with --texture. */
export function ChalkDust() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
      <filter id="chalk" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="2" seed="4" result="n" />
        <feColorMatrix in="n" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -5 3.8" result="holes" />
        <feComposite in="SourceGraphic" in2="holes" operator="in" result="dusty" />
        <feDisplacementMap in="dusty" in2="n" scale="3" />
      </filter>
    </svg>
  );
}

export const chalk: Drawing = {
  names: { mine: 'chalk cross', theirs: 'double loop' },

  /** Only the rules between the squares: the frame is the board's edge. */
  grid(n: number): ReactNode {
    const size = n * 100;
    return Array.from({ length: n - 1 }, (_, index) => (
      <g key={index} className="pencil">
        <path
          strokeWidth="3"
          d={
            stroke((index + 1) * 100, 8, (index + 1) * 100, size - 8, index + 1, 8) +
            stroke(8, (index + 1) * 100, size - 8, (index + 1) * 100, index + 20, 8)
          }
        />
      </g>
    ));
  },

  mark(mine: boolean, x: number, y: number, seed: number): ReactNode {
    if (!mine) return <path pathLength={1} strokeWidth="5" d={loop(x, y, 37, seed, 1.9)} />;
    return (
      <>
        <path pathLength={1} strokeWidth="9" d={stroke(x - 30, y - 28, x + 30, y + 28, seed)} />
        <path
          className="second"
          pathLength={1}
          strokeWidth="9"
          d={stroke(x + 30, y - 28, x - 30, y + 28, seed + 50)}
        />
      </>
    );
  },

  ring: paper.ring,
  burst: paper.burst,

  /** A broad pale band from the side of the stick, a sharper line on it, and a row of dust falling below. */
  line(x1: number, y1: number, x2: number, y2: number, seed: number): ReactNode {
    return (
      <>
        <path
          pathLength={1}
          strokeWidth="30"
          strokeOpacity=".42"
          strokeLinecap="butt"
          d={stroke(x1, y1, x2, y2, seed, 10)}
        />
        <path pathLength={1} strokeWidth="7" d={stroke(x1, y1, x2, y2, seed + 9, 14)} />
        {Array.from({ length: 12 }, (_, index) => (
          <circle
            key={index}
            className="dust"
            r={2 + (index % 3)}
            cx={Math.round(x1 + ((x2 - x1) * (index + 0.5)) / 12)}
            cy={Math.round(y1 + ((y2 - y1) * (index + 0.5)) / 12 + 12)}
            style={{ '--d': 0.42 + index * 0.02 + 's' } as CSSProperties}
          />
        ))}
      </>
    );
  },

  letter(letter: string): ReactNode {
    if (!HAND[letter]) return paper.letter(letter);
    return <path className="glyph" strokeWidth="7" transform="translate(10 10)" d={HAND[letter]} />;
  },

  strike: paper.strike,

  /** A stick of chalk for you, a board rubber for them. */
  tool(mine: boolean): ReactNode {
    if (mine) {
      return (
        <>
          {shape('M-9 -2Q0 5 10 -6L12 -74H-12Z', 'var(--c)')}
          <path d="M-5 -14V-62" stroke="#fff" strokeOpacity=".5" strokeWidth="4" />
        </>
      );
    }
    return (
      <>
        {shape('M-9 -2Q0 5 10 -6L12 -50H-12Z', 'var(--c)')}
        {shape('M-14 -50H14V-104H-14Z', '#8a94a0')}
        <path d="M-14 -64H14M-14 -90H14" stroke="var(--ink)" strokeWidth="3" />
      </>
    );
  },
};
