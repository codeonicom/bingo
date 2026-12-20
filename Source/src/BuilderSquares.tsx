// The squares of the builder: a grid of buttons that can be tapped, dragged and moved about with the keyboard.
// It knows nothing about rooms; it says which square was tapped and which two were swapped.
import { type CSSProperties, type KeyboardEvent, useRef, useState } from 'react';
import { cellName, KEYS, type Key, target } from './builderBoard';
import type { Pulse } from './useBuilderWork';
import { useDragSwap } from './useDragSwap';

interface Props {
  n: number;
  cells: readonly number[];
  picked: number | null;
  pulse: Pulse;
  onTap: (position: number) => void;
  onSwap: (a: number, b: number) => void;
  onPutBack: () => void;
}

export function BuilderSquares({ n, cells, picked, pulse, onTap, onSwap, onPutBack }: Props) {
  const [focus, setFocus] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const dragging = useDragSwap(onSwap, true);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape' && picked !== null) return onPutBack();
    if (!KEYS.includes(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
    const from = Number((event.target as HTMLElement).dataset.cell);
    if (Number.isNaN(from)) return;
    event.preventDefault();
    const to = target(from, event.key as Key, n);
    // Shift with an arrow moves the number on to the next square, as a swap with it.
    if (event.shiftKey && to !== from && cells[from] && cells[to]) onSwap(from, to);
    setFocus(to);
    refs.current[to]?.focus();
  }

  function classes(position: number): string {
    const moving = pulse?.kind === 'swap' && pulse.cells.includes(position);
    return [
      'cell',
      cells[position] ? '' : 'blank',
      picked === position ? 'picked' : '',
      dragging.drag?.from === position ? 'lifted' : '',
      dragging.drag?.over === position ? 'over' : '',
      moving ? 'pop' : '',
      pulse?.kind === 'deal' ? 'deal' : '',
    ]
      .filter(Boolean)
      .join(' ');
  }

  return (
    <div
      className={'board build' + (dragging.drag ? ' dragging' : '')}
      role="group"
      aria-label={`Your board, ${n} by ${n}. Pick a square, then another, to swap them. Arrow keys move about, and shift with an arrow moves the number.`}
      style={{ '--n': n } as CSSProperties}
      onKeyDown={onKeyDown}
    >
      {cells.map((value, position) => (
        <button
          key={position}
          ref={(element) => void (refs.current[position] = element)}
          type="button"
          className={classes(position)}
          style={{ '--d': position } as CSSProperties}
          data-cell={position}
          tabIndex={position === focus ? 0 : -1}
          aria-pressed={picked === position}
          aria-label={cellName(cells, position, n)}
          onClick={() => {
            if (dragging.justDragged()) return;
            setFocus(position);
            onTap(position);
          }}
          onFocus={() => setFocus(position)}
          {...dragging.pressOn(position)}
        >
          {value || ''}
        </button>
      ))}
    </div>
  );
}
