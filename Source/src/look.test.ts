import { afterEach, expect, it, vi } from 'vitest';
import page from '../index.html?raw';
import { THEMES, THEME_IDS, MODES, type Mode, modeFor, parseLook } from './look';

afterEach(() => vi.unstubAllGlobals());

it('is Paper, matching the device, when nothing is kept or what is kept is broken', () => {
  const paper = { theme: 'paper', mode: 'device' };
  expect(parseLook(null)).toEqual(paper);
  expect(parseLook('')).toEqual(paper);
  expect(parseLook('{broken')).toEqual(paper);
  expect(parseLook('null')).toEqual(paper);
  expect(parseLook('7')).toEqual(paper);
  expect(parseLook('[]')).toEqual(paper);
  expect(parseLook('{"theme":"constructor","mode":"toString"}')).toEqual(paper);
  expect(parseLook('{"theme":"pegs","mode":"sepia"}')).toEqual(paper);
});

it('keeps what is good when only one part is broken', () => {
  expect(parseLook('{"theme":"chalk","mode":"loud"}')).toEqual({ theme: 'chalk', mode: 'device' });
  expect(parseLook('{"theme":"stitch","mode":"dark"}')).toEqual({ theme: 'paper', mode: 'dark' });
  expect(parseLook('{"theme":"hall","mode":"light","layout":"book"}')).toEqual({ theme: 'hall', mode: 'light' });
});

it('lets a theme that is only dark or only light ignore the mode', () => {
  for (const dark of [false, true]) {
    for (const mode of MODES) {
      expect(modeFor('chalk', mode, dark)).toBe('dark');
      expect(modeFor('hall', mode, dark)).toBe('light');
    }
  }
  expect(modeFor('paper', 'device', true)).toBe('dark');
  expect(modeFor('paper', 'device', false)).toBe('light');
  expect(modeFor('paper', 'light', true)).toBe('light');
  expect(modeFor('paper', 'dark', false)).toBe('dark');
});

// The lines in index.html run before the first paint, without the app, so they are a copy of the rules above. Run them here and compare.
function firstPaint(stored: string | null | 'blocked', dark: boolean) {
  const script = /<script>([\s\S]*?)<\/script>/.exec(page)![1];
  const html = { dataset: {} as Record<string, string> };
  const storage = {
    getItem: () => {
      if (stored === 'blocked') throw new Error('blocked');
      return stored;
    }
  };
  new Function('document', 'localStorage', 'matchMedia', script)({ documentElement: html }, storage, () => ({ matches: dark }));
  return html.dataset;
}

it('is set before the first paint to what the app would set', () => {
  const kept = [null, '{broken', '{"theme":"constructor"}', ...THEME_IDS.flatMap((theme) => MODES.map((mode) => JSON.stringify({ theme, mode }))), '{"theme":"chalk","mode":"nonsense"}'];
  for (const stored of kept) {
    for (const dark of [false, true]) {
      const look = parseLook(stored);
      expect(firstPaint(stored, dark)).toEqual({ theme: look.theme, mode: modeFor(look.theme, look.mode, dark) });
    }
  }
});

it('still sets Paper before the first paint when storage is blocked', () => {
  expect(firstPaint('blocked', false)).toEqual({ theme: 'paper', mode: 'light' });
  expect(firstPaint('blocked', true)).toEqual({ theme: 'paper', mode: 'dark' });
});

it('knows every theme the picker offers, and gives each a way to be played', () => {
  expect(THEME_IDS).toEqual(['paper', 'chalk', 'hall']);
  for (const id of THEME_IDS) expect(THEMES[id].modes.length).toBeGreaterThan(0);
  expect(MODES satisfies readonly Mode[]).toEqual(['device', 'light', 'dark']);
});
