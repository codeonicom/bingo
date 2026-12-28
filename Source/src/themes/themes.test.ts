import { expect, it } from 'vitest';
import { THEMES, THEME_IDS } from '../look';
import room from '../room.css?raw';
import base from '../styles.css?raw';
import css from './themes.css?raw';

const styles = base + room;
import { readRules, readVariables } from './readCss';

// The colours are read from themes.css itself, so what is tested is what is shown.
type Palette = Record<string, string>;

function rules(): { selector: string; values: Palette }[] {
  return readRules(css).map(({ selector, body }) => ({ selector, values: readVariables(body) }));
}

/** Every variable of a theme in a mode, or of the site's own look, with the ones that refer to another resolved. */
function palette(theme: string, mode: 'light' | 'dark'): Palette {
  const found = rules();
  const named = (selector: string) =>
    found.find((rule) => rule.selector === selector)?.values ?? {};
  const base = theme === 'site' ? ':root' : `[data-theme="${theme}"]`;
  const own = { ...named(base), ...(mode === 'dark' ? named(base + '[data-mode="dark"]') : {}) };
  const resolve = (name: string): string => {
    const value = own[name];
    const alias = /^var\((--[\w-]+)\)$/.exec(value ?? '');
    return alias ? resolve(alias[1]) : value;
  };
  return Object.fromEntries(Object.keys(own).map((name) => [name, resolve(name)]));
}

const rgb = (hex: string): number[] => {
  const full = hex.length === 4 ? hex.replace(/\w/g, '$&$&').slice(1) : hex.slice(1);
  return [0, 2, 4].map((at) => parseInt(full.slice(at, at + 2), 16));
};
const light = (color: number[]) => {
  const [r, g, b] = color.map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: number[], b: number[]) => {
  const [high, low] = [light(a), light(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};
/** A colour laid over another with the given opacity. */
const over = (top: number[], below: number[], opacity: number) =>
  top.map((channel, index) => channel * opacity + below[index] * (1 - opacity));

// The site's own look is held to everything a theme is: it draws the home page and the players' pages from the same variables.
const MODES: (readonly [string, 'light' | 'dark'])[] = [
  ['site', 'light'],
  ['site', 'dark'],
  ...THEME_IDS.flatMap((theme) => THEMES[theme].modes.map((mode) => [theme, mode] as const)),
];

// [text, background, where it is read]
const PAIRS: [string, string, string][] = [
  ['--ink', '--paper', 'page text, the example sheets, outlined buttons'],
  ['--ink', '--card', 'numbers, buttons, bubbles, the tray, the word'],
  ['--ink', '--well', 'the banner, a button that is held down'],
  ['--soft', '--paper', 'the header, quiet lines, the empty player'],
  ['--soft', '--card', 'muted lines, placeholders, the calls list heading'],
  ['--soft', '--well', 'the notice'],
  ['--mine-text', '--paper', 'problem lines'],
  ['--mine-text', '--card', 'your calls in the list, your name'],
  ['--mine-text', '--well', 'a problem or call on a sunken panel'],
  ['--theirs-text', '--paper', 'their name'],
  ['--theirs-text', '--card', 'their calls in the list, their turn bar'],
  ['--theirs-text', '--well', 'their name on a sunken panel'],
  ['--mine-ink', '--mine', 'your turn bar and the main button'],
  ['--num-called', '--card', 'a number that has been called'],
];

it.each(MODES)('%s, %s: every text and its background reach AA', (theme, mode) => {
  const colors = palette(theme, mode);
  const fail: string[] = [];
  for (const [text, background, where] of PAIRS) {
    expect(colors[text], text).toMatch(/^#[0-9a-f]{6}$/i);
    expect(colors[background], background).toMatch(/^#[0-9a-f]{6}$/i);
    const ratio = contrast(rgb(colors[text]), rgb(colors[background]));
    if (ratio < 4.5) fail.push(`${text} on ${background} (${where}) is ${ratio.toFixed(2)}`);
  }
  // The newest call of the other player is lit behind its number (.latest in styles.css).
  const lit = over(rgb('#ffd84a'), rgb(colors['--card']), Number(colors['--lit']));
  for (const text of ['--ink', '--num-called']) {
    const ratio = contrast(rgb(colors[text]), lit);
    if (ratio < 4.5) fail.push(`${text} on the lit square is ${ratio.toFixed(2)}`);
  }
  expect(fail).toEqual([]);
});

it.each(MODES)(
  '%s, %s: the ring round what the keyboard is on is seen against the page, the sheet and the sunken parts',
  (theme, mode) => {
    const colors = palette(theme, mode);
    for (const background of ['--paper', '--card', '--well']) {
      expect(
        contrast(rgb(colors['--focus']), rgb(colors[background])),
        '--focus on ' + background
      ).toBeGreaterThanOrEqual(3);
    }
  }
);

it.each(MODES)(
  '%s, %s: a number called over a stroke is read against the halo round it, which is read against the number',
  (theme, mode) => {
    const colors = palette(theme, mode);
    const halo = (colors['--halo'].match(/--[\w-]+/g) ?? []).map((name) => colors[name]);
    // A theme with no halo draws its marks as fills instead, which the test below holds to the same contrast.
    if (colors['--halo'] === 'none') return;
    expect(halo.length).toBeGreaterThan(0);
    for (const color of halo)
      for (const text of ['--ink', '--num-called'])
        expect(
          contrast(rgb(colors[text]), rgb(color)),
          text + ' on the halo'
        ).toBeGreaterThanOrEqual(4.5);
  }
);

// What the page really draws: every rule in styles.css that sets a background from a theme variable, and the text colour that
// element then gets, either its own or the one it takes from what it sits in (named here, and a new rule must be named).
const INHERITS: Record<string, string> = {
  '.card': '--ink',
  '.banner': '--ink',
  '.score': '--ink',
  '.score.active': '--ink',
  '.turn': '--ink',
  '.board.open .cell:not(:disabled):hover': '--ink',
  '.cell.blank': '--ink',
  '.invite .link': '--ink',
  '.landing .button': '--ink',
  '.room .button[aria-expanded="true"], .room .button[aria-pressed="true"]': '--ink',
  '.room .tray': '--ink',
  '.room .tray .react:not([aria-disabled="true"]):hover': '--ink',
  '.picker-head': '--ink',
  '.game-dialog-head': '--ink',
  '.theme-card': '--ink',
};
// Backgrounds that hold no text, and ones that are not a plain colour.
const NO_TEXT = ['.turn.theirs .left', '.drip', '.drip.theirs'];

function backgrounds() {
  const found: { selector: string; background: string; color: string | null }[] = [];
  for (const { selector, body } of readRules(styles)) {
    const background =
      /(?:^|;)\s*background(?:-color)?\s*:\s*var\(\s*(--[\w-]+)\s*\)\s*(?:;|$)/.exec(body);
    if (!background || selector.includes('::')) continue;
    const color = /(?:^|;)\s*color\s*:\s*var\(\s*(--[\w-]+)\s*\)/.exec(body);
    found.push({
      selector,
      background: background[1],
      color: color?.[1] ?? null,
    });
  }
  return found;
}

it.each(MODES)(
  '%s, %s: what is drawn on a theme background has text that reaches AA',
  (theme, mode) => {
    const colors = palette(theme, mode);
    const fail: string[] = [];
    const all = backgrounds();
    expect(all.length).toBeGreaterThan(15);
    for (const { selector, background, color } of all) {
      if (NO_TEXT.includes(selector)) continue;
      const text = color ?? INHERITS[selector];
      if (!text) {
        fail.push(selector + ' sets a background and no text colour, and is not named in INHERITS');
        continue;
      }
      const ratio = contrast(rgb(colors[text]), rgb(colors[background]));
      if (ratio < 4.5) fail.push(`${selector}: ${text} on ${background} is ${ratio.toFixed(2)}`);
    }
    expect(fail).toEqual([]);
  }
);

it('keeps numbers and letters readable over the filled marks of a theme that fills them', () => {
  const colors = palette('hall', 'light');
  for (const text of ['--ink', '--num-called']) {
    for (const fill of ['--mine', '--theirs'])
      expect(
        contrast(rgb(colors[text]), rgb(colors[fill])),
        text + ' on ' + fill
      ).toBeGreaterThanOrEqual(4.5);
  }
});

it('gives the site and every theme the same list of variables', () => {
  const names = Object.keys(palette('site', 'light')).sort();
  expect(names.length).toBeGreaterThan(25);
  expect(Object.keys(palette('paper', 'light')).sort(), 'paper').toEqual(names);
  for (const theme of THEME_IDS) {
    expect(Object.keys(palette(theme, THEMES[theme].modes[0])).sort(), theme).toEqual(names);
  }
});

it.each([
  ['Paper', '[data-theme="paper"]', 'paper'],
  ['the site', ':root', 'site'],
])('gives %s in the dark only the colours that change', (_, selector, theme) => {
  const dark = rules().find((rule) => rule.selector === selector + '[data-mode="dark"]')!.values;
  const light = palette(theme, 'light');
  expect(Object.keys(dark).length).toBeGreaterThan(5);
  for (const name of Object.keys(dark)) expect(light[name], name).toBeDefined();
});
