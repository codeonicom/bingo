// A link inside the app: it changes the screen without reloading the page. A click with a
// modifier key, a middle click, or on a link with a target, is left to the browser.
import type { ReactNode } from 'react';

/** Whether the app should take this click itself. */
export function staysInApp(event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  defaultPrevented: boolean;
  target: string;
}): boolean {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey &&
    (event.target === '' || event.target === '_self')
  );
}

/**
 * Moves to another address of the app, which opens at its top. Every move the app makes goes through here; back and
 * forward do not, so there the browser puts the page back where it was.
 */
export function go(href: string): void {
  history.pushState(null, '', href);
  window.scrollTo(0, 0);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function Link({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      onClick={(event) => {
        if (!staysInApp({ ...event, target: event.currentTarget.target })) return;
        event.preventDefault();
        go(href);
      }}
    >
      {children}
    </a>
  );
}
