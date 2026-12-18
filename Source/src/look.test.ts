import { afterEach, expect, it, vi } from 'vitest';
import page from '../index.html?raw';
import { THEMES, THEME_IDS, MODES, type Mode, modeFor, parseLook, siteMode } from './look';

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
  expect(parseLook('{"theme":"hall","mode":"light","layout":"book"}')).toEqual({
    theme: 'hall',
    mode: 'light',
  });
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

it('gives the site light or dark from the mode alone, whatever is played on', () => {
  expect(siteMode('device', true)).toBe('dark');
  expect(siteMode('device', false)).toBe('light');
  expect(siteMode('light', true)).toBe('light');
  expect(siteMode('dark', false)).toBe('dark');
});

// The lines in index.html run before the first paint, without the app, so they are a copy of the rules above. Run them here and compare.
function firstPaint(stored: string | null | 'blocked', dark: boolean) {
  const script = /<script>([\s\S]*?)<\/script>/.exec(page)![1];
  const html = { dataset: {} as Record<string, string> };
  const storage = {
    getItem: () => {
      if (stored === 'blocked') throw new Error('blocked');
      return stored;
    },
  };
  new Function('document', 'localStorage', 'matchMedia', script)(
    { documentElement: html },
    storage,
    () => ({ matches: dark })
  );
  return html.dataset;
}

it('is set before the first paint to what the app would set', () => {
  const kept = [
    null,
    '{broken',
    '{"theme":"constructor"}',
    ...THEME_IDS.flatMap((theme) => MODES.map((mode) => JSON.stringify({ theme, mode }))),
    '{"theme":"chalk","mode":"nonsense"}',
  ];
  for (const stored of kept) {
    for (const dark of [false, true]) {
      const look = parseLook(stored);
      expect(firstPaint(stored, dark)).toEqual({ mode: siteMode(look.mode, dark) });
    }
  }
});

it('still follows the device before the first paint when storage is blocked', () => {
  expect(firstPaint('blocked', false)).toEqual({ mode: 'light' });
  expect(firstPaint('blocked', true)).toEqual({ mode: 'dark' });
});

it('knows every theme the picker offers, and gives each a way to be played', () => {
  expect(THEME_IDS).toEqual(['paper', 'chalk', 'hall']);
  for (const id of THEME_IDS) expect(THEMES[id].modes.length).toBeGreaterThan(0);
  expect(MODES satisfies readonly Mode[]).toEqual(['device', 'light', 'dark']);
});

// The page's own copy of the look and what other tabs keep.
async function freshPage(kept: Record<string, string>) {
  vi.resetModules();
  const handlers: Record<string, (event: unknown) => void> = {};
  const html = { dataset: {} as Record<string, string> };
  vi.stubGlobal('localStorage', {
    getItem: (name: string) => kept[name] ?? null,
    setItem: (name: string, value: string) => void (kept[name] = value),
  });
  vi.stubGlobal('document', { documentElement: html });
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: (type: string, handler: () => void) => (handlers[type] = handler),
  }));
  vi.stubGlobal(
    'addEventListener',
    (type: string, handler: (event: unknown) => void) => (handlers[type] = handler)
  );
  const look = await import('./look');
  return { look, kept, handlers, html };
}

it('follows another tab, and tells those who ask', async () => {
  const { look, kept, handlers, html } = await freshPage({});
  look.startLook();
  const before = look.getLook();
  const heard = vi.fn();
  const stop = look.subscribeLook(heard);
  kept['bingo-look'] = '{"theme":"hall","mode":"light"}';
  handlers.storage({ key: 'bingo-look' });
  expect(look.getLook()).toEqual({ theme: 'hall', mode: 'light' });
  expect(look.getLook()).not.toBe(before);
  expect(html.dataset).toEqual({ mode: 'light' });
  expect(heard).toHaveBeenCalledTimes(1);
  handlers.storage({ key: 'something-else' });
  expect(heard).toHaveBeenCalledTimes(1);
  stop();
});

it('never writes back a theme another tab has changed', async () => {
  const { look, kept } = await freshPage({ 'bingo-look': '{"theme":"paper","mode":"device"}' });
  look.startLook();
  expect(look.getLook().theme).toBe('paper');
  kept['bingo-look'] = '{"theme":"chalk","mode":"device"}'; // another tab, and this page has not heard yet
  look.setLook({ mode: 'dark' });
  expect(JSON.parse(kept['bingo-look'])).toEqual({ theme: 'chalk', mode: 'dark' });
  expect(look.getLook()).toEqual({ theme: 'chalk', mode: 'dark' });
});

it('tells those who ask when the device changes between light and dark', async () => {
  const { look, handlers } = await freshPage({});
  look.startLook();
  const before = look.getLook();
  const heard = vi.fn();
  look.subscribeLook(heard);
  handlers.change({});
  expect(heard).toHaveBeenCalledTimes(1);
  expect(look.getLook()).not.toBe(before);
  expect(look.getLook()).toEqual(before);
});
