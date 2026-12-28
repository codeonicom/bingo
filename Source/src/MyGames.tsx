// /me: the player's own stats and games. Only the player sees the list: the server answers it to
// the ticket's owner alone. Opening this page never makes a guest; with no account there is nothing to show.
import { useRef } from 'react';
import type { HistoryGame, MeReply } from '../shared/history';
import { accountLink, accountsAddress, isBanned } from './account';
import { GameCard } from './GameCard';
import { GameFilters } from './GameFilters';
import { opponentTitle } from './history';
import { Link } from './Link';
import { LoadProblem } from './LoadProblem';
import { AbandonedLine, StatsBlocks } from './StatsBlocks';
import { useMyGames } from './useMyGames';
import { useAccount } from './WhoAmI';

/** The list of games with its filters. */
// Long because it draws every state of the list: filtered, loading, empty, failed and with more to show.
function History({
  me,
  games,
  next,
  list,
}: {
  me: MeReply;
  games: HistoryGame[];
  next: number | null;
  list: ReturnType<typeof useMyGames>;
}) {
  const { more, filter, applied, note, refresh, refilter, showMore } = list;
  const firstType = useRef<HTMLButtonElement>(null);
  const anySelected = Boolean(filter.type || filter.result || filter.vs);
  const filtered = Boolean(applied.type || applied.result || applied.vs);
  const rival = applied.vs ? me.opponents.find((o) => o.key === applied.vs) : undefined;

  function clear() {
    // The button goes away once the filters are clear, so focus moves to the first control.
    firstType.current?.focus();
    void refilter({});
  }

  return (
    <section aria-labelledby="history-title" className="history">
      <h2 id="history-title">Your games</h2>
      <GameFilters
        filter={filter}
        opponents={me.opponents}
        firstRef={firstType}
        onChange={(next) => void refilter(next)}
        onClear={anySelected || filtered ? clear : undefined}
      />
      <p className="sr" role="status">
        {note}
      </p>
      {rival && (
        <p className="versus">
          You and <bdi>{opponentTitle(rival)}</bdi>: {rival.wins} won, {rival.losses} lost,{' '}
          {rival.draws} drawn
          {rival.handle && (
            <>
              {' · '}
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
      {games.length === 0 ? (
        refresh === 'busy' ? (
          <p className="muted" role="status">
            Loading…
          </p>
        ) : filtered ? (
          <p className="muted">
            No games match these filters.{' '}
            <button type="button" className="link-button" onClick={clear}>
              Clear filters
            </button>
          </p>
        ) : (
          <p className="muted">Your games show up here once you have played one.</p>
        )
      ) : (
        <ol className="game-grid" aria-busy={refresh === 'busy'}>
          {games.map((game) => (
            <GameCard key={game.id} game={game} />
          ))}
        </ol>
      )}
      {next !== null && (
        <div className="actions">
          <button
            className="button"
            disabled={more === 'busy' || refresh === 'busy'}
            onClick={() => void showMore(next!)}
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
  );
}

export function MyGames() {
  const { known, looked } = useAccount();
  const list = useMyGames(known);
  const { load } = list;

  const accounts = accountsAddress(location.hostname);
  let body;
  if (!looked) {
    body = <p className="status">Loading your games…</p>;
  } else if (known === null && accounts === null) {
    body = <p className="status">Game history is not kept on this copy of the game.</p>;
  } else if (known === null) {
    body = (
      <LoadProblem onRetry={() => location.reload()}>
        Your account could not be reached just now, so your games cannot be shown. Please try again
        in a moment.
      </LoadProblem>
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
      <LoadProblem onRetry={list.retry}>
        Your games are not available right now. Please try again in a moment.
      </LoadProblem>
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
        <div className="stats-pair">
          <StatsBlocks people={load.me.people} computer={load.me.computer} />
        </div>
        <AbandonedLine count={load.me.abandonedLast30Days} own />
        <History me={load.me} games={load.games} next={load.next} list={list} />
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
