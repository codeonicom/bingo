// The part of a page that is drawn in the player's theme: a game, or a picture of one. It carries the theme's
// data-theme and data-mode, which themes.css reads, and says which drawing to use inside it. Everything outside one
// keeps the site's own look, whatever the player plays on.
import type { ReactNode } from 'react';
import { deviceDark, modeFor, useLook } from '../look';
import { ThemeScope } from './index';

export function Themed({ className, children }: { className?: string; children: ReactNode }) {
  const { theme, mode } = useLook();
  return (
    <div className={className} data-theme={theme} data-mode={modeFor(theme, mode, deviceDark())}>
      <ThemeScope value={theme}>{children}</ThemeScope>
    </div>
  );
}
