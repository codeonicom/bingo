import { expect, it } from 'vitest';
import { staysInApp } from './Link';

const click = {
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  defaultPrevented: false,
  target: '',
};

it('handles a plain click itself and leaves every other kind to the browser', () => {
  expect(staysInApp(click)).toBe(true);
  expect(staysInApp({ ...click, target: '_self' })).toBe(true);
  expect(staysInApp({ ...click, button: 1 })).toBe(false);
  expect(staysInApp({ ...click, ctrlKey: true })).toBe(false);
  expect(staysInApp({ ...click, metaKey: true })).toBe(false);
  expect(staysInApp({ ...click, shiftKey: true })).toBe(false);
  expect(staysInApp({ ...click, altKey: true })).toBe(false);
  expect(staysInApp({ ...click, target: '_blank' })).toBe(false);
  expect(staysInApp({ ...click, defaultPrevented: true })).toBe(false);
});
