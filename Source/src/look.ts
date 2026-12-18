// What this player plays on: a theme (the look of the board and the pens) and a mode (light or dark).
// It is kept in this browser's localStorage and nothing is sent to the room, so the other player never sees it.
// The theme changes the game and nothing else: it is put, as data-theme and data-mode, on the part of the page that
// holds a game (themes/Themed.tsx). The site around it has one look, and takes only light or dark from the mode,
// as data-mode on <html>. The first paint of that is set by a few lines in index.html, which must say the same as
// siteMode below (look.test.ts checks them against each other).
// The stored value is an object so that more can be added to it later.
import { useSyncExternalStore } from 'react';

export type Theme = 'paper' | 'chalk' | 'hall';
export type Mode = 'device' | 'light' | 'dark';
export interface Look {
  theme: Theme;
  mode: Mode;
}

export const KEY = 'bingo-look';
export const MODES: readonly Mode[] = ['device', 'light', 'dark'];

/** Each theme, in the order the picker shows them, with the modes it can be played in. */
export const THEMES: Record<
  Theme,
  { name: string; say: string; modes: readonly ('light' | 'dark')[] }
> = {
  paper: {
    name: 'Paper',
    say: 'Two pens on a sheet. You cross numbers out, they loop them, and a line gets one hard stroke.',
    modes: ['light', 'dark'],
  },
  chalk: {
    name: 'Chalkboard',
    say: 'Dusty chalk on slate. Lines are laid down with the side of the stick and shed dust.',
    modes: ['dark'],
  },
  hall: {
    name: 'Bingo hall',
    say: 'A printed ticket and two fat daubers, one round and one shaped like a flower. A line is ringed in one go.',
    modes: ['light'],
  },
};
export const THEME_IDS = Object.keys(THEMES) as Theme[];

const DEFAULT: Look = { theme: 'paper', mode: 'device' };

/** The look kept as text, or Paper and the device's setting where it is missing or broken, one part at a time. */
export function parseLook(text: string | null): Look {
  let saved: unknown;
  try {
    saved = JSON.parse(text ?? 'null');
  } catch {
    saved = null;
  }
  const given = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
  return {
    theme: THEME_IDS.find((id) => id === given.theme) ?? DEFAULT.theme,
    mode: MODES.find((mode) => mode === given.mode) ?? DEFAULT.mode,
  };
}

/** Light or dark for the site, which has both. */
export function siteMode(mode: Mode, deviceDark: boolean): 'light' | 'dark' {
  return mode === 'device' ? (deviceDark ? 'dark' : 'light') : mode;
}

/** Light or dark for a theme: the site's, unless the theme is only one of them. */
export function modeFor(theme: Theme, mode: Mode, deviceDark: boolean): 'light' | 'dark' {
  const allowed = THEMES[theme].modes;
  return allowed.length === 1 ? allowed[0] : siteMode(mode, deviceDark);
}

export const deviceDark = () => {
  try {
    return matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
};

/** What is kept in this browser now, or null where nothing can be kept. */
function stored(): Look | null {
  try {
    return parseLook(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

let current: Look | null = null;
const listeners = new Set<() => void>();

export function getLook(): Look {
  return (current ??= stored() ?? DEFAULT);
}

/** Tells everyone using the look. A new object, because what they compare is which one it is. */
function announce(next: Look): void {
  current = { ...next };
  applyLook(current);
  listeners.forEach((listener) => listener());
}

/** Sets data-mode on <html>: light or dark for the site. The theme is put on a game only (themes/Themed.tsx). */
export function applyLook(look: Look = getLook()): void {
  document.documentElement.dataset.mode = siteMode(look.mode, deviceDark());
}

/** Changes the look at once, everywhere on this page, and keeps it for next time. */
export function setLook(change: Partial<Look>): void {
  // Another tab may have changed the other part since this page last looked, so it is read again and not written back stale.
  const next = { ...(stored() ?? getLook()), ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // nowhere to keep it: it lasts until the page is closed
  }
  announce(next);
}

/** Applies the look when the page starts, and again when the device changes between light and dark or another tab changes the look. */
export function startLook(): void {
  applyLook();
  try {
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () =>
      announce(getLook())
    );
  } catch {
    // no media queries: the look stays as it was
  }
  addEventListener('storage', (event) => {
    if (event.key === KEY || event.key === null) announce(stored() ?? getLook());
  });
}

export const subscribeLook = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useLook = () => useSyncExternalStore(subscribeLook, getLook);
