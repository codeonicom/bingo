// /me: the player's own stats and games. Only the player sees the list: the server answers it to
// the ticket's owner alone. Opening this page never makes a guest; with no account there is nothing to show.
import { useEffect, useRef, useState } from 'react';
import type { GamesFilter, HistoryGame, MeReply, SeatOutcome, TypeFilter } from '../shared/history';
import { accountLink, accountsAddress, getTicket, isBanned } from './account';
import {
  fetchGames,
  fetchMine,
  howItEnded,
  opponentLabel,
  opponentOption,
  outcomeWord,
  whoIsSignedIn,
} from './history';
import { Link } from './Link';
import { Board } from './Board';
import { MiniBoard } from './MiniBoard';
import { StatsBlocks } from './StatsBlocks';
import { Themed } from './themes/Themed';
import { useAccount } from './WhoAmI';

type Load =
  | { state: 'loading' }
  | { state: 'failed' }
  | { state: 'ready'; owner: string; me: MeReply; games: HistoryGame[]; next: number | null };

const TYPES: [TypeFilter | undefined, string][] = [
  [undefined, 'All'],
  ['people', 'People'],
  ['computer', 'Computer'],
];
const RESULTS: [SeatOutcome | undefined, string][] = [
  [undefined, 'All'],
  ['win', 'Won'],
  ['loss', 'Lost'],
  ['draw', 'Drawn'],
  ['abandoned', 'Abandoned'],
];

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
  // The boards are drawn only once opened, so a long list stays light. An open card takes the whole row.
  const [open, setOpen] = useState(false);
  const { opponent } = game;
  return (
    <li className={'game' + (open ? ' open' : '')}>
      <button
        type="button"
        className="game-main"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="game-top">
          <span className={'outcome ' + game.outcome}>{outcomeWord(game.outcome)}</span>
          <span className="when">{date(game.finishedAt)}</span>
        </span>
        <MiniBoard board={game.board} called={game.called} />
        <span className="game-who">
          vs <bdi>{opponentLabel(opponent)}</bdi>
        </span>
        <span className="game-detail">
          {game.mode === 'computer' ? 'Computer' : 'Link game'} � {howItEnded(game.reason)} �{' '}
          {game.calls} calls
        </span>
      </button>
      {open && (
        <div className="game-more">
          <Boards game={game} />
          {opponent.kind === 'full' && opponent.handle && (
            <p className="profile-link">
              <Link href={'/u/' + opponent.handle}>
                See <bdi>@{opponent.handle}</bdi>
              </Link>
            </p>
          )}
        </div>
      )}
    </li>
  );
}

function Segmented<T extends string>({
  label,
  options,
  value,
  onPick,
}: {
  label: string;
  options: [T | undefined, string][];
  value: T | undefined;
  onPick: (value: T | undefined) => void;
}) {
  return (
    <div className="filter" role="group" aria-label={label}>
      <span className="filter-label" aria-hidden="true">
        {label}
      </span>
      <div className="segmented">
        {options.map(([option, text]) => (
          <button
            key={text}
            type="button"
            aria-pressed={option === value}
            onClick={() => onPick(option)}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

export function MyGames() {
  const { known, looked } = useAccount();
  const [loaded, setLoad] = useState<Load>({ state: 'loading' });
  const [more, setMore] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [filter, setFilter] = useState<GamesFilter>({});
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

  useEffect(() => {
    const ticket = latest.current;
    request.current++;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the list must show loading at once when the player changes, and the effect runs only then
    setLoad({ state: 'loading' });
    setMore('idle');
    setRefresh('idle');
    setFilter({});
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

  // A ticket lasts minutes; a long read may need a fresh one.
  async function freshTicket(): Promise<string | null> {
    const fresh = await getTicket(false);
    return fresh && !isBanned(fresh) && fresh.ticket ? fresh.ticket : null;
  }

  async function refilter(next: GamesFilter) {
    setFilter(next);
    setMore('idle');
    setRefresh('busy');
    const stamp = ++request.current;
    const ticket = await freshTicket();
    const page = ticket ? await fetchGames(ticket, null, next) : null;
    if (stamp !== request.current) return;
    if (!page) return setRefresh('failed');
    setLoad((was) =>
      was.state === 'ready' && was.owner === who
        ? { ...was, games: page.games, next: page.next }
        : was
    );
    setRefresh('idle');
  }

  async function showMore(before: number) {
    setMore('busy');
    const stamp = request.current;
    const ticket = await freshTicket();
    const page = ticket ? await fetchGames(ticket, before, filter) : null;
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
    const filtered = Boolean(filter.type || filter.result || filter.vs);
    const rival = filter.vs ? load.me.opponents.find((o) => o.key === filter.vs) : undefined;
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
        <div className="stats-pair">
          <StatsBlocks people={load.me.people} computer={load.me.computer} />
        </div>
        <section aria-labelledby="history-title" className="history">
          <h2 id="history-title">Your games</h2>
          <form
            className="filters"
            role="search"
            aria-label="Filter your games"
            onSubmit={(event) => event.preventDefault()}
          >
            <Segmented
              label="Game"
              options={TYPES}
              value={filter.type}
              onPick={(type) => void refilter({ ...filter, type })}
            />
            <Segmented
              label="Result"
              options={RESULTS}
              value={filter.result}
              onPick={(result) => void refilter({ ...filter, result })}
            />
            {load.me.opponents.length > 0 && (
              <label className="filter">
                <span className="filter-label">Opponent</span>
                <select
                  value={filter.vs ?? ''}
                  onChange={(event) =>
                    void refilter({ ...filter, vs: event.target.value || undefined })
                  }
                >
                  <option value="">Anyone</option>
                  {load.me.opponents.map((o) => (
                    <option key={o.key} value={o.key}>
                      {opponentOption(o)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {filtered && (
              <button type="button" className="link-button" onClick={() => void refilter({})}>
                Clear filters
              </button>
            )}
          </form>
          {rival && (
            <p className="versus">
              You and <bdi>{rival.name ?? 'Player'}</bdi>: {rival.wins} won, {rival.losses} lost,{' '}
              {rival.draws} drawn
              {rival.handle && (
                <>
                  {' � '}
                  <Link href={'/u/' + rival.handle}>
                    See <bdi>@{rival.handle}</bdi>
                  </Link>
                </>
              )}
            </p>
          )}
          {refresh === 'failed' && (
            <p className="problem" role="alert">
              Could not apply the filters. Try again.
            </p>
          )}
          {load.games.length === 0 ? (
            refresh === 'busy' ? (
              <p className="muted" role="status">
                Loading�
              </p>
            ) : filtered ? (
              <p className="muted">
                No games match these filters.{' '}
                <button type="button" className="link-button" onClick={() => void refilter({})}>
                  Clear filters
                </button>
              </p>
            ) : (
              <p className="muted">Your games show up here once you have played one.</p>
            )
          ) : (
            <ol className="game-grid" aria-busy={refresh === 'busy'}>
              {load.games.map((game) => (
                <Game key={game.id} game={game} />
              ))}
            </ol>
          )}
          {load.next !== null && (
            <div className="actions">
              <button
                className="button"
                disabled={more === 'busy' || refresh === 'busy'}
                onClick={() => void showMore(load.next!)}
              >
                {more === 'busy' ? 'Loading�' : 'Show more'}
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
      <header className="profile-head">
        <h1>My games</h1>
        {load.state === 'ready' && (
          <p className="muted">
            <bdi>{load.me.player.name}</bdi>
          </p>
        )}
      </header>
      {body}
    </div>
  );
}
