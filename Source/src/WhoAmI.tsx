// The right side of the header: who is playing, with the way to sign in or out.
//
// Names come from other people, so every one is drawn inside <bdi>. The sign-in, account and
// sign-out links all carry this page's address, so the player lands back where they were.
import { useEffect, useState } from 'react';
import { Link } from './Link';
import {
  type Known,
  accountLink,
  accountsAddress,
  getTicket,
  isBanned,
  nextKnown,
  onAccountChange,
} from './account';

/** What is known about the player, and whether the first look has finished. */
export function useAccount(): { known: Known; looked: boolean } {
  const [state, setState] = useState<{ known: Known; looked: boolean }>({
    known: null,
    looked: false,
  });
  useEffect(() => {
    const stop = onAccountChange((known) =>
      setState((before) => ({ known: nextKnown(before.known, known), looked: true }))
    );
    void getTicket(false);
    return stop;
  }, []);
  return state;
}

export function WhoAmI() {
  const { known, looked } = useAccount();
  const accounts = accountsAddress(location.hostname);
  if (!accounts || !looked || known === null) return null;

  const link = (page: 'sign-in' | 'account' | 'sign-out', text: string) => (
    <a href={accountLink(accounts, page, location.href)}>{text}</a>
  );

  if (isBanned(known)) {
    return <nav className="who-am-i">{link('sign-out', 'Sign out')}</nav>;
  }
  const { account } = known;
  if (!account) return <nav className="who-am-i">{link('sign-in', 'Sign in')}</nav>;
  if (account.kind === 'guest') {
    return (
      <nav className="who-am-i">
        <span className="name">
          <bdi>{account.name}</bdi> (guest)
        </span>
        <span aria-hidden="true">·</span>
        <Link href="/me">My games</Link>
        <span aria-hidden="true">·</span>
        {link('sign-in', 'Sign in')}
      </nav>
    );
  }
  return (
    <nav className="who-am-i">
      <a className="name" href={accountLink(accounts, 'account', location.href)}>
        <bdi>{account.handle ? '@' + account.handle : account.name}</bdi>
      </a>
      <span aria-hidden="true">·</span>
      <Link href="/me">My games</Link>
      <span aria-hidden="true">·</span>
      {link('sign-out', 'Sign out')}
    </nav>
  );
}
