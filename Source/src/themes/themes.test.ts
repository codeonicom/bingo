import { expect, it } from 'vitest';
import { THEMES, THEME_IDS } from '../look';
import css from './themes.css?raw';

// The colours are read from themes.css itself, so what is tested is what is shown.
type Palette = Record<string, string>;

function rules(): { selector: string; values: Palette }[] {
  return [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    selector: selector.replace(/\s+/g, ' ').trim(),
    values: Object.fromEntries([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]))
  }));
}

/** Every variable of a theme in a mode, with the ones that refer to another resolved. */
function palette(theme: string, mode: 'light' | 'dark'): Palette {
  const found = rules();
  const named = (selector: string) => found.find((rule) => rule.selector === selector)?.values ?? {};
  const own = theme === 'paper' ? { ...named(':root, [data-theme="paper"]'), ...(mode === 'dark' ? named('[data-theme="paper"][data-mode="dark"]') : {}) } : named(`[data-theme="${theme}"]`);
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
const over = (top: number[], below: number[], opacity: number) => top.map((channel, index) => channel * opacity + below[index] * (1 - opacity));

const MODES = THEME_IDS.flatMap((theme) => THEMES[theme].modes.map((mode) => [theme, mode] as const));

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
  ['--num-called', '--card', 'a number that has been called']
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

it('keeps numbers and letters readable over the filled marks of a theme that fills them', () => {
  const colors = palette('hall', 'light');
  for (const text of ['--ink', '--num-called']) {
    for (const fill of ['--mine', '--theirs']) expect(contrast(rgb(colors[text]), rgb(colors[fill])), text + ' on ' + fill).toBeGreaterThanOrEqual(4.5);
  }
});

it('gives every theme the same list of variables', () => {
  const names = Object.keys(palette('paper', 'light')).sort();
  expect(names.length).toBeGreaterThan(25);
  for (const theme of THEME_IDS) {
    expect(Object.keys(palette(theme, THEMES[theme].modes[0])).sort(), theme).toEqual(names);
  }
});

it('gives Paper in the dark only the colours that change', () => {
  const dark = rules().find((rule) => rule.selector === '[data-theme="paper"][data-mode="dark"]')!.values;
  const light = palette('paper', 'light');
  for (const name of Object.keys(dark)) expect(light[name], name).toBeDefined();
});
