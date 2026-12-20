// Dragging one cell onto another to swap them. A press that does not move is left to the click (a tap picks a cell);
// a press that moves past a few pixels is a drag, and where it is let go decides the other cell. Pointer events cover a
// mouse. Only a mouse drags: a finger or a pen taps one square and then the other, so a thumb that starts on the board
// still scrolls the page (the squares have `touch-action: manipulation`, builder.css). The cells carry `data-cell`.
import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';

/** How far a press must move before it is a drag and not a tap, in pixels. */
const DRAG_DISTANCE = 8;

export interface Drag {
  from: number;
  /** The cell under the pointer, or null when it is over none or over the cell it started on. */
  over: number | null;
}

const cellAt = (x: number, y: number): number | null => {
  const element = document.elementFromPoint(x, y)?.closest('[data-cell]');
  return element ? Number((element as HTMLElement).dataset.cell) : null;
};

export function useDragSwap(onSwap: (from: number, to: number) => void, enabled: boolean) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const press = useRef<{ from: number; x: number; y: number } | null>(null);
  const moved = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    const track = (event: PointerEvent) => {
      const start = press.current;
      if (!start) return;
      if (
        !moved.current &&
        Math.hypot(event.clientX - start.x, event.clientY - start.y) < DRAG_DISTANCE
      )
        return;
      moved.current = true;
      const over = cellAt(event.clientX, event.clientY);
      setDrag({ from: start.from, over: over === start.from ? null : over });
    };
    const release = (event: PointerEvent) => {
      const start = press.current;
      press.current = null;
      if (!start) return;
      setDrag(null);
      if (!moved.current) return;
      const over = cellAt(event.clientX, event.clientY);
      if (over !== null && over !== start.from) onSwap(start.from, over);
      // The click that follows a drag must not also pick a cell; it comes right after this and clears it.
      setTimeout(() => (moved.current = false), 0);
    };
    const cancel = () => {
      press.current = null;
      moved.current = false;
      setDrag(null);
    };
    window.addEventListener('pointermove', track);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('pointermove', track);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', cancel);
    };
  }, [onSwap, enabled]);

  return {
    drag,
    /** Handlers for the cell at `position`. */
    pressOn: (position: number) => ({
      onPointerDown: (event: ReactPointerEvent) => {
        // A mouse drags; a finger taps (tap one square, then another), so that a thumb on the board still scrolls the page.
        if (event.button !== 0 || !enabled || event.pointerType !== 'mouse') return;
        press.current = { from: position, x: event.clientX, y: event.clientY };
        moved.current = false;
      },
    }),
    /** True for the click that ends a drag: the cell should not treat it as a tap. */
    justDragged: () => moved.current,
  };
}
