// /me: the player's own stats and games. Only the player sees the list: the server answers it to
// the ticket's owner alone. Opening this page never makes a guest; with no account there is nothing to show.
import { useEffect, useRef, useState } from 'react';
import type { GamesPage, HistoryGame, MeReply } from '../shared/history';
import { accountLink, accountsAddress, getTicket, isBanned } from './account';
import {
  fetchGames,
  fetchMine,
  howItEnded,
  opponentLabel,
  outcomeWord,
  whoIsSignedIn,
} from './history';
import { Link } from './Link';
import { Board } from './Board';
import { StatsBlocks } from './StatsBlocks';
import { Themed } from './themes/Themed';
import { useAccount } from './WhoAmI';

type Load =
  | { state: 'loading' }
  | { state: 'failed' }
  | { state: 'ready'; owner: string; me: MeReply; games: HistoryGame[]; next: number | null };

const date = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

function Boards({ game }: { game: HistoryGame }) {
  if (!game.board) return <p className="muted">The boards were not kept for this game.</p>;
  const n = Math.round(Math.sqrt(game.board.length));
  return (
    <Themed className="sheet">
      <div className="boards">
        <figure>
          <figcaption>Your board</figcaption>
          <Board
            n={n}
            board={game.board}
            calls={game.called.map((number) => ({ number, mine: true }))}
          />
        </figure>
        {game.opponentBoard && (
          <figure>
            <figcaption>
              <bdi>{opponentLabel(game.opponent)}</bdi>
            </figcaption>
            <Board
              n={n}
              board={game.opponentBoard}
              calls={game.called.map((number) => ({ number, mine: false }))}
              theirs
            />
          </figure>
        )}
      </div>
    </Themed>
  );
}

function Game({ game }: { game: HistoryGame }) {
  // The boards are drawn only once opened, so a long list stays light.
  const [open, setOpen] = useState(false);
  const { opponent } = game;
  const label = <bdi>{opponentLabel(opponent)}</bdi>;
  return (
    <li>
      <details onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary>
          <span className={'outcome ' + game.outcome}>{outcomeWord(game.outcome)}</span>{' '}
          <span className="against">against {label}</span>
          <span className="detail">
            {date(game.finishedAt)} · {game.mode === 'computer' ? 'Computer' : 'Link game'} ·{' '}
            {howItEnded(game.reason)} · {game.calls} calls
          </span>
        </summary>
        {open && <Boards game={game} />}
      </details>
      {opponent.kind === 'full' && opponent.handle && (
        <p className="profile-link">
          <Link href={'/u/' + opponent.handle}>
            See <bdi>@{opponent.handle}</bdi>
          </Link>
        </p>
      )}
    </li>
  );
}

export function MyGames() {
  const { known, looked } = useAccount();
  const [loaded, setLoad] = useState<Load>({ state: 'loading' });
  const [more, setMore] = useState<'idle' | 'busy' | 'failed'>('idle');
  const ticket = known && !isBanned(known) ? known.ticket : null;
  // A renewed ticket for the same player must not reload the list, so the load reads the latest ticket from here.
  const latest = useRef(ticket);
  // eslint-disable-next-line react-hooks/refs -- the latest ticket is kept in a ref on purpose so a renewed ticket does not reload the list
  latest.current = ticket;
  const who = whoIsSignedIn(known);
  // A list loaded for another player is never shown, not even for the moment before the new one starts loading.
  const load: Load =
    loaded.state === 'ready' && loaded.owner !== who ? { state: 'loading' } : loaded;

  useEffect(() => {
    const ticket = latest.current;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the list must show loading at once when the player changes, and the effect runs only then
    setLoad({ state: 'loading' });
    setMore('idle');
    if (!who || !ticket) return;
    let current = true;
    void Promise.all([fetchMine(ticket), fetchGames(ticket, null)]).then(([me, page]) => {
      if (current)
        setLoad(
          me && page
            ? { state: 'ready', owner: who, me, games: page.games, next: page.next }
            : { state: 'failed' }
        );
    });
    return () => {
      current = false;
    };
  }, [who]);

  async function showMore(before: number) {
    setMore('busy');
    // A ticket lasts minutes; a long read may need a fresh one.
    const fresh = await getTicket(false);
    const page: GamesPage | null =
      fresh && !isBanned(fresh) && fresh.ticket ? await fetchGames(fresh.ticket, before) : null;
    if (!page) return setMore('failed');
    setLoad((was) =>
      was.state === 'ready' && was.owner === who
        ? { ...was, games: [...was.games, ...page.games], next: page.next }
        : was
    );
    setMore('idle');
  }

  const accounts = accountsAddress(location.hostname);
  let body;
  if (!looked) {
    body = <p className="status">Loading your games…</p>;
  } else if (known === null && accounts === null) {
    body = <p className="status">Game history is not kept on this copy of the game.</p>;
  } else if (known === null) {
    body = (
      <p className="status">
        Your account could not be reached just now, so your games cannot be shown. Please try again
        in a moment.
      </p>
    );
  } else if (isBanned(known)) {
    body = <p className="status">This account cannot use the game.</p>;
  } else if (!known.account || !known.ticket) {
    body = (
      <p className="status">
        Your games show up here once you have played one. <Link href="/">Go and play</Link>
      </p>
    );
  } else if (load.state === 'loading') {
    body = <p className="status">Loading your games…</p>;
  } else if (load.state === 'failed') {
    body = (
      <p className="problem" role="alert">
        Your games are not available right now. Please try again in a moment.
      </p>
    );
  } else {
    body = (
      <>
        {known.account.kind === 'guest' && (
          <p className="notice">
            These games belong to this browser only.
            {accounts && (
              <>
                {' '}
                <a href={accountLink(accounts, 'sign-in', location.href)}>Sign in</a> to keep them.
              </>
            )}
          </p>
        )}
        <StatsBlocks people={load.me.people} computer={load.me.computer} />
        <section aria-labelledby="history-title" className="history">
          <h2 id="history-title">Your games</h2>
          {load.games.length === 0 ? (
            <p className="muted">Your games show up here once you have played one.</p>
          ) : (
            <ol className="games">
              {load.games.map((game) => (
                <Game key={game.id} game={game} />
              ))}
            </ol>
          )}
          {load.next !== null && (
            <div className="actions">
              <button
                className="button"
                disabled={more === 'busy'}
                onClick={() => void showMore(load.next!)}
              >
                {more === 'busy' ? 'Loading…' : 'Show more'}
              </button>
              {more === 'failed' && (
                <span className="problem" role="alert">
                  Could not load more. Try again.
                </span>
              )}
            </div>
          )}
        </section>
      </>
    );
  }

  return (
    <div className="home">
      <h1>My games</h1>
      {body}
    </div>
  );
}
