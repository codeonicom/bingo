// Whole seconds left until a moment on the room's clock, counted down on the screen. Null with no deadline.
import { useEffect, useState } from 'react';

/** `ahead` is how far the room's clock is ahead of this device's (useRoom's `clockAhead`). */
export function useCountdown(deadline: number | null, ahead: number): number | null {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (deadline === null) return;
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, [deadline]);
  return deadline === null ? null : Math.max(0, Math.ceil((deadline - (now + ahead)) / 1000));
}
