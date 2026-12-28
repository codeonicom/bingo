// The board index's stylesheets are loaded with the rest of the app, so a rule that does not start at the index's own
// root also styles whatever else has that class name, such as the turn bar's dots or the builder.
import { expect, it } from 'vitest';
import more from './boards-more.css?raw';
import boards from './boards.css?raw';

/** The page itself, or something inside it (never a sibling of it); or the page's own class on the outer wrapper. */
const SCOPED = /^(\.boards-page($|[.:[]|\s*>|\s+(?![\s+~>]))|\.page\.board-index$)/;

/** Every selector in the stylesheet, those inside @media included. Keyframe steps are not selectors. */
function selectorsOf(css: string): string[] {
  const found: string[] = [];
  const open: string[] = [];
  for (const [, before, brace] of css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .matchAll(/([^{};]*)([{};])/g)) {
    if (brace === '}') open.pop();
    if (brace !== '{') continue;
    const prelude = before!.trim();
    if (!prelude.startsWith('@') && !open.some((outer) => outer.startsWith('@keyframes')))
      found.push(...prelude.split(',').map((selector) => selector.trim()));
    open.push(prelude);
  }
  return found;
}

it.each([
  ['boards.css', boards],
  ['boards-more.css', more],
])('%s styles nothing outside the board index', (_, css) => {
  const selectors = selectorsOf(css);
  expect(selectors.length).toBeGreaterThan(30);
  expect(selectors.filter((selector) => !SCOPED.test(selector))).toEqual([]);
});

it('would catch a rule that reaches outside', () => {
  const css = '@media (min-width: 1px) { .dots, .boards-page .dots {} } .boards-page + .place {}';
  expect(selectorsOf(css).filter((selector) => !SCOPED.test(selector))).toEqual([
    '.dots',
    '.boards-page + .place',
  ]);
});
