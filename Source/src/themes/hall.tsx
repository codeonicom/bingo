// The Bingo hall look: a printed ticket and two fat daubers. Your calls are round blots, theirs are flower-shaped,
// and a finished line is ringed in one go. Blots are filled shapes, so they pop into place instead of being drawn.
import type { CSSProperties, ReactNode } from 'react';
import type { Drawing } from './index';
import { paper, shape, smooth, wobble } from './paper';

const tenth = (value: number) => Math.round(value * 10) / 10;

/** A blot of ink round x, y, with a wavy edge of the given number of lobes. */
function blot(x: number, y: number, size: number, seed: number, lobes = 12, depth = 5): string {
  const points = Array.from({ length: lobes * 2 }, (_, index) => {
    const angle = (index / lobes) * Math.PI;
    const radius = size + (index % 2 ? depth : -depth) * (depth > 5 ? 1 : wobble(seed, index) * 2);
    return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
  });
  return smooth(points, true);
}

export const hall: Drawing = {
  names: { mine: 'round blot', theirs: 'flower blot' },
  apart: 13,
  room: '0 0 60 80',
  under: true,

  /** The printed rules, with a heavier edge. */
  grid(n: number): ReactNode {
    return Array.from({ length: n + 1 }, (_, index) => (
      <g key={index} className="pencil">
        <path
          strokeWidth={index % n ? 3 : 6}
          strokeLinecap="square"
          d={`M${index * 100} 0V${n * 100}M0 ${index * 100}H${n * 100}`}
        />
      </g>
    ));
  },

  mark(mine: boolean, x: number, y: number, seed: number): ReactNode {
    const dx = wobble(seed, 8) * 9;
    const dy = wobble(seed, 9) * 9;
    if (!mine) return <path className="blot pop" d={blot(x + dx, y + dy, 36, seed, 7, 7)} />;
    return (
      <>
        <path className="blot pop" d={blot(x + dx, y + dy, 39, seed)} />
        <circle className="blot pop later" cx={tenth(x + dx + 38)} cy={tenth(y + dy + 30)} r="4" />
      </>
    );
  },

  ring: paper.ring,

  burst(mine: boolean, seed: number): ReactNode {
    return Array.from({ length: 11 }, (_, index) => {
      const angle = (index / 11) * Math.PI * 2 + seed;
      const reach = index % 2 ? 92 : 64;
      const d = blot(
        Math.cos(angle) * reach,
        Math.sin(angle) * reach,
        mine ? 13 : 11,
        index,
        mine ? 12 : 7,
        mine ? 5 : 6
      );
      return (
        <path
          key={index}
          className={'pop ' + (mine ? 'mine' : 'theirs')}
          style={{ '--d': 0.5 + index * 0.012 + 's' } as CSSProperties}
          d={d}
        />
      );
    });
  },

  /** One long ring round the line: an outer edge in ink and the player's colour inside it. */
  line(x1: number, y1: number, x2: number, y2: number): ReactNode {
    const length = Math.hypot(x2 - x1, y2 - y1) + 18;
    const [cx, cy] = [(x1 + x2) / 2, (y1 + y2) / 2];
    const angle = tenth((Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI);
    const [high, radius] = [82, 41];
    const straight = tenth(length - radius * 2);
    const d = `M${tenth(cx - length / 2 + radius)} ${cy - radius}h${straight}a${radius} ${radius} 0 0 1 0 ${high}h${-straight}a${radius} ${radius} 0 0 1 0 ${-high}Z`;
    const turned = `rotate(${angle} ${cx} ${cy})`;
    return (
      <>
        <path className="edge" pathLength={1} strokeWidth="12" transform={turned} d={d} />
        <path pathLength={1} strokeWidth="6" transform={turned} d={d} />
      </>
    );
  },

  letter(letter: string): ReactNode {
    return (
      <text x="30" y="65" style={{ fontSize: 66 }}>
        {letter}
      </text>
    );
  },

  /** A blot behind the letter. */
  strike(mine: boolean): ReactNode {
    return (
      <path className="cross blot" d={mine ? blot(30, 41, 35, 3) : blot(30, 41, 32, 3, 7, 6)} />
    );
  },

  /** A round dauber for you, a flower-shaped one for them. */
  tool(mine: boolean): ReactNode {
    return (
      <>
        {shape('M-12 0Q0 7 12 0L10 -14H-10Z', 'var(--c)')}
        {shape('M-17 -14H17V-30H-17Z', '#fffdf4')}
        {shape(
          'M-17 -30H17Q25 -38 25 -50V-112Q25 -120 17 -120H-17Q-25 -120 -25 -112V-50Q-25 -38 -17 -30Z',
          'var(--c)'
        )}
        {mine ? (
          <circle cx="0" cy="-76" r="15" fill="#fffdf4" stroke="var(--ink)" strokeWidth="3" />
        ) : (
          <path d={blot(0, -76, 14, 1, 7, 6)} fill="#fffdf4" stroke="var(--ink)" strokeWidth="3" />
        )}
      </>
    );
  },
};
