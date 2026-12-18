// The Paper look: two pens on a sheet. You cross numbers out, the other player loops them,
// and a finished line gets one hard stroke. Everything is drawn in a square of 100 units,
// and the colours come from the page's variables, so light and dark need nothing here.
//
// A theme is this small set of drawing functions. Board and Word call them and do the rest.
import type { CSSProperties, ReactNode } from 'react';
import type { SeatOutcome } from '../../shared/history';
import type { Drawing } from './index';

/** A steady "random" amount between -0.5 and 0.5, so a stroke wobbles the same way every time it is drawn. */
export function wobble(seed: number, turn: number): number {
  const x = Math.sin(seed * 127.1 + turn * 311.7) * 43758.5453;
  return x - Math.floor(x) - 0.5;
}

const tenth = (value: number) => Math.round(value * 10) / 10;

/** One pen stroke between two points: nearly straight, as a hand would draw it. */
export function stroke(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  seed: number,
  bend = 6
): string {
  const middleX = (x1 + x2) / 2 + wobble(seed, 1) * bend;
  const middleY = (y1 + y2) / 2 + wobble(seed, 2) * bend;
  return `M${x1 + wobble(seed, 3) * 3} ${y1 + wobble(seed, 4) * 3} Q${middleX} ${middleY} ${x2 + wobble(seed, 5) * 3} ${y2 + wobble(seed, 6) * 3}`;
}

/** A smooth line through the points, or round them again to the first when it is closed. */
export function smooth(points: number[][], closed = false): string {
  const middle = (a: number[], b: number[]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  if (closed) {
    let path = `M${middle(points[points.length - 1], points[0]).map(tenth)}`;
    points.forEach(
      (point, index) =>
        (path += `Q${point.map(tenth)} ${middle(point, points[(index + 1) % points.length]).map(tenth)}`)
    );
    return path + 'Z';
  }
  let path = `M${points[0].map(tenth)}`;
  for (let index = 1; index < points.length - 1; index++)
    path += `Q${points[index].map(tenth)} ${middle(points[index], points[index + 1]).map(tenth)}`;
  return path;
}

/** A loop round a point, the ends overlapping as a hand leaves them. */
export function loop(x: number, y: number, size: number, seed: number, turns = 1.12): string {
  const steps = Math.round(16 * turns);
  const points = Array.from({ length: steps + 1 }, (_, index) => {
    const angle = -2 + (index / 16) * Math.PI * 2;
    const radius = size * (1 + wobble(seed, index) * 0.14 + (index / steps) * 0.11 - 0.055);
    return [x + Math.cos(angle) * radius * 1.04, y + Math.sin(angle) * radius * 0.96];
  });
  return smooth(points);
}

export const shape = (d: string, fill: string) => (
  <path d={d} fill={fill} stroke="var(--ink)" strokeWidth="3" />
);

export const paper: Drawing = {
  names: { mine: 'cross', theirs: 'loop' },

  /** The pencil rules of a board that is n squares across. */
  grid(n: number): ReactNode {
    const size = n * 100;
    return Array.from({ length: n + 1 }, (_, index) => {
      const at = Math.min(Math.max(index * 100, 3), size - 3);
      return (
        <g key={index} className="pencil">
          <path d={stroke(at, 2, at, size - 2, index + 1, 5)} />
          <path d={stroke(2, at, size - 2, at, index + 20, 5)} />
        </g>
      );
    });
  },

  /** What a call leaves in the square centred on x, y: a cross of two strokes for you, a loop for them. */
  mark(mine: boolean, x: number, y: number, seed: number): ReactNode {
    if (!mine) return <path pathLength={1} d={loop(x, y, 36, seed)} />;
    return (
      <>
        <path pathLength={1} d={stroke(x - 26, y - 26, x + 26, y + 26, seed)} />
        <path
          className="second"
          pathLength={1}
          d={stroke(x + 26, y - 26, x - 26, y + 26, seed + 50)}
        />
      </>
    );
  },

  /** A pencil ring round the square centred on x, y: the number that was all you needed. */
  ring(x: number, y: number): ReactNode {
    return <path pathLength={1} d={loop(x, y, 47, 5, 1.9)} stroke="var(--ink)" strokeWidth="6" />;
  },

  /** A firework in a box from -100 to 100: a ring of quick strokes, each flicked outwards. Each carries its own delay. */
  burst(mine: boolean, seed: number): ReactNode {
    return Array.from({ length: 11 }, (_, index) => {
      const angle = (index / 11) * Math.PI * 2 + seed;
      const reach = index % 2 ? 92 : 64;
      const [x, y] = [Math.cos(angle), Math.sin(angle)];
      return (
        <path
          key={index}
          pathLength={1}
          className={mine ? 'mine' : 'theirs'}
          style={{ '--d': 0.5 + index * 0.012 + 's' } as CSSProperties}
          d={stroke(x * 26, y * 26, x * reach, y * reach, index + seed * 12, 8)}
        />
      );
    });
  },

  /** A game in the row of the last ten: a cross for a win, a loop for a loss, both for a draw. */
  tally(outcome: SeatOutcome, index: number, left: number): ReactNode {
    const cross = (
      <path
        className="mine"
        strokeWidth={outcome === 'win' ? 4 : 3}
        d={
          outcome === 'win'
            ? stroke(left + 6, 5, left + 25, 25, index + 1) +
              stroke(left + 25, 5, left + 6, 25, index + 60)
            : stroke(left + 10, 9, left + 22, 21, index + 1, 3) +
              stroke(left + 22, 9, left + 10, 21, index + 60, 3)
        }
      />
    );
    return (
      <>
        {outcome !== 'win' && (
          <path className="theirs" strokeWidth="3.5" d={loop(left + 16, 15, 11, index + 3)} />
        )}
        {outcome !== 'loss' && cross}
      </>
    );
  },

  /** The stroke through a finished line. */
  line(x1: number, y1: number, x2: number, y2: number, seed: number): ReactNode {
    return <path pathLength={1} d={stroke(x1, y1, x2, y2, seed, 10)} />;
  },

  /** A letter of the word, in a box 60 wide and 80 high. */
  letter(letter: string): ReactNode {
    return (
      <text x="30" y="63">
        {letter}
      </text>
    );
  },

  /** The stroke that crosses a letter out: one hard stroke for you, a scribble for them. */
  strike(mine: boolean, index: number): ReactNode {
    const d = mine
      ? stroke(2, 74, 58, 4, index + 3, 8)
      : smooth([
          [2, 34],
          [58, 28],
          [2, 48],
          [58, 46],
          [62, 44],
        ]);
    return <path className="cross" pathLength={1} d={d} />;
  },

  /** What a player holds, its point at 0, 0 and the rest above it. */
  tool(mine: boolean): ReactNode {
    if (mine) {
      return (
        <>
          {shape('M0 0L-7 -20H7Z', 'var(--c)')}
          {shape('M-12 -20H12V-34H-12Z', 'var(--card)')}
          {shape('M-13 -34H13V-128Q13 -134 7 -134H-7Q-13 -134 -13 -128Z', 'var(--c)')}
          <path d="M-5 -52V-112" stroke="#fff" strokeOpacity=".6" strokeWidth="4" />
        </>
      );
    }
    return (
      <>
        {shape('M0 0L-4 -16H4Z', 'var(--ink)')}
        {shape('M-4 -16L-9 -36H9L4 -16Z', 'var(--card)')}
        {shape('M-9 -36H9V-126H-9Z', 'var(--c)')}
        {shape('M-4 -126H4V-140H-4Z', 'var(--card)')}
        <path d="M9 -120H15V-82" stroke="var(--ink)" strokeWidth="4" />
      </>
    );
  },
};
