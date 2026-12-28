// What "My games" shows and how it is asked for: the player's numbers, a page of games under the filters, and more of
// them. A list loaded for another player is never shown.
import { useEffect, useRef, useState } from 'react';
import type { GamesFilter, HistoryGame, MeReply } from '../shared/history';
import { getTicket, isBanned } from './account';
import { fetchGames, fetchMine, whoIsSignedIn } from './history';
import type { Known } from './account';

type Load =
  | { state: 'loading' }
  | { state: 'failed' }
  | { state: 'ready'; owner: string; me: MeReply; games: HistoryGame[]; next: number | null };

// A ticket lasts minutes; a long read may need a fresh one.
async function freshTicket(): Promise<string | null> {
  const fresh = await getTicket(false);
  return fresh && !isBanned(fresh) && fresh.ticket ? fresh.ticket : null;
}

// Long because the list, the filters and "Show more" share one count of requests, so a late answer to an older one is dropped.
export function useMyGames(known: Known) {
  const [loaded, setLoad] = useState<Load>({ state: 'loading' });
  const [more, setMore] = useState<'idle' | 'busy' | 'failed'>('idle');
  // What is chosen in the controls, and what the games on the page were asked with (they differ while a reload is out or after it failed).
  const [filter, setFilter] = useState<GamesFilter>({});
  const [applied, setApplied] = useState<GamesFilter>({});
  const [note, setNote] = useState('');
  const [refresh, setRefresh] = useState<'idle' | 'busy' | 'failed'>('idle');
  // Counts the requests for page one, so that an answer to an older filter is dropped when a newer one was asked.
  const request = useRef(0);
  const ticket = known && !isBanned(known) ? known.ticket : null;
  // A renewed ticket for the same player must not reload the list, so the load reads the latest ticket from here.
  const latest = useRef(ticket);
  // eslint-disable-next-line react-hooks/refs -- the latest ticket is kept in a ref on purpose so a renewed ticket does not reload the list
  latest.current = ticket;
  const who = whoIsSignedIn(known);
  // A list loaded for another player is never shown, not even for the moment before the new one starts loading.
  const load: Load =
    loaded.state === 'ready' && loaded.owner !== who ? { state: 'loading' } : loaded;

  // Counts the presses of "Try again" after the first load failed.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    request.current++;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the list must show loading at once when the player changes, and the effect runs only then
    setLoad({ state: 'loading' });
    setMore('idle');
    setRefresh('idle');
    setFilter({});
    setApplied({});
    setNote('');
    if (!who || !latest.current) return;
    let current = true;
    void (async () => {
      // The first load has the ticket in hand; one asked for again may be long after it ran out.
      const ticket = attempt ? await freshTicket() : latest.current;
      const [me, page] = ticket
        ? await Promise.all([fetchMine(ticket), fetchGames(ticket, null)])
        : [null, null];
      if (current)
        setLoad(
          me && page
            ? { state: 'ready', owner: who, me, games: page.games, next: page.next }
            : { state: 'failed' }
        );
    })();
    return () => {
      current = false;
    };
  }, [who, attempt]);

  async function refilter(next: GamesFilter) {
    setFilter(next);
    setMore('idle');
    setRefresh('busy');
    const stamp = ++request.current;
    const ticket = await freshTicket();
    const page = ticket ? await fetchGames(ticket, null, next) : null;
    if (stamp !== request.current) return;
    if (!page) {
      // The games on the page are still those of the applied filters, so the controls say so again.
      setFilter(applied);
      return setRefresh('failed');
    }
    setLoad((was) =>
      was.state === 'ready' && was.owner === who
        ? { ...was, games: page.games, next: page.next }
        : was
    );
    setApplied(next);
    setNote(
      page.games.length === 0
        ? 'No games match these filters'
        : `${page.games.length} ${page.games.length === 1 ? 'game' : 'games'} shown${page.next === null ? '' : ', more available'}`
    );
    setRefresh('idle');
  }

  async function showMore(before: number) {
    setMore('busy');
    const stamp = request.current;
    const ticket = await freshTicket();
    const page = ticket ? await fetchGames(ticket, before, applied) : null;
    // The filters changed while this was loading: these games belong to the old ones.
    if (stamp !== request.current) return;
    if (!page) return setMore('failed');
    setLoad((was) =>
      was.state === 'ready' && was.owner === who
        ? { ...was, games: [...was.games, ...page.games], next: page.next }
        : was
    );
    setMore('idle');
  }

  const retry = () => setAttempt((was) => was + 1);
  return { load, more, filter, applied, note, refresh, refilter, showMore, retry };
}
