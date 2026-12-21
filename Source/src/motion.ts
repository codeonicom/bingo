// Whether something on the page should move: reduced motion asked for, the tab in front, an element on screen.
// The example game on the home page and the board index use them.
import { type RefObject, useEffect, useState } from 'react';

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    // A page drawn outside a browser, as in a test, is drawn still.
    () => typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => setReduced(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  return reduced;
}

export function useTabInFront(): boolean {
  const [front, setFront] = useState(() => typeof document === 'undefined' || !document.hidden);
  useEffect(() => {
    const change = () => setFront(!document.hidden);
    document.addEventListener('visibilitychange', change);
    return () => document.removeEventListener('visibilitychange', change);
  }, []);
  return front;
}

export function useOnScreen(ref: RefObject<Element | null>): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver((entries) =>
      setOn(entries[entries.length - 1].isIntersecting)
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, [ref]);
  return on;
}
