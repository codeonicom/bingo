// The players' pens, which travel on a board: one that comes in from its side, makes its mark
// and leaves, and a drop of ink that flies from a square to a letter. Used by the example game
// on the home page and by the game itself.
//
// Only transform and opacity move, and nothing here takes a click.
import { type CSSProperties } from 'react';
import { useDrawing } from './themes';

const PEN = 680;
const DROP = 330;

/** True when the device has asked for less motion. Marks and endings are then simply there. */
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The pen comes in from its side, makes its mark and leaves. `board` holds the Pens and is n squares across. */
export function movePen(board: HTMLElement, n: number, at: number, mine: boolean): Animation {
  const pen = board.querySelector<HTMLElement>(mine ? '.tool.mine' : '.tool.theirs')!;
  const x = (at % n) * 100;
  const y = Math.floor(at / n) * 100;
  const scale = board.clientWidth / n / 100;
  pen.querySelector('svg')!.style.transform = `rotate(${mine ? 32 : -32}deg) scale(${scale})`;
  const to = (dx: number, dy: number) => `translate(${x + dx}%, ${y + dy}%)`;
  const away = mine ? to(-30, 170) : to(30, -170);
  const path = mine
    ? [
        [-27, -27],
        [27, 27],
        [27, -27],
        [-27, 27],
      ]
    : [
        [-14, -36],
        [36, 0],
        [-10, 36],
        [-12, -34],
      ];
  return pen.animate(
    [
      { transform: away, opacity: 0 },
      { transform: to(path[0][0], path[0][1]), opacity: 1, offset: 0.2 },
      { transform: to(path[1][0], path[1][1]), opacity: 1, offset: 0.35 },
      { transform: to(path[2][0], path[2][1]), opacity: 1, offset: 0.43 },
      { transform: to(path[3][0], path[3][1]), opacity: 1, offset: 0.58 },
      { transform: away, opacity: 0 },
    ],
    { duration: PEN, easing: 'linear' }
  );
}

/** A drop of ink flies from one element to another after `delay` milliseconds, and is gone. Cancel it to take it away early. */
export function flyInk(from: Element, to: Element, mine: boolean, delay: number): Animation {
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  const drop = document.createElement('i');
  drop.className = 'drip ' + (mine ? 'mine' : 'theirs');
  document.body.append(drop);
  const at = (box: DOMRect, scale: number) =>
    `translate(${box.left + box.width / 2}px, ${box.top + box.height / 2}px) scale(${scale})`;
  const flight = drop.animate(
    [
      { transform: at(a, 0.4), opacity: 0 },
      { transform: at(a, 1.5), opacity: 1, offset: 0.2 },
      { transform: at(b, 0.8), opacity: 1 },
    ],
    { duration: DROP, delay, easing: 'cubic-bezier(.5,0,.8,.6)', fill: 'backwards' }
  );
  flight.onfinish = flight.oncancel = () => drop.remove();
  return flight;
}

/** One pen for each player, waiting out of sight beside a board of n squares across. */
export function Pens({ n }: { n: number }) {
  const look = useDrawing();
  return (
    <>
      {[true, false].map((mine) => (
        <div
          key={String(mine)}
          className={'tool ' + (mine ? 'mine' : 'theirs')}
          style={{ '--n': n } as CSSProperties}
        >
          <svg viewBox="0 0 1 1">{look.tool(mine)}</svg>
        </div>
      ))}
    </>
  );
}

/** A pen standing on its point, small, for a player's panel. */
export function RestingPen({ mine }: { mine: boolean }) {
  const look = useDrawing();
  return (
    <span className="rest" aria-hidden="true">
      <svg viewBox="0 0 1 1">{look.tool(mine)}</svg>
    </span>
  );
}
