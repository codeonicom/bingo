// The last ten games as a row of marks, on the home page of a player who has played before:
// a cross for a game you won, a loop for one they won, and both for a draw.
// Newest first. It never asks for a ticket: it uses the one the page already has.
import { useEffect, useRef, useState } from 'react';
import type { HistoryGame } from '../shared/history';
import { type Known, isBanned } from './account';
import { fetchGames, whoIsSignedIn } from './history';
import { Link } from './Link';
import { useDrawing } from './themes';

const TEN = 10;

/** The last ten finished games of the signed-in player, 'loading' on the way, or null when there is nothing to show. */
export function useRecentGames(known: Known): HistoryGame[] | 'loading' | null {
  const [recent, setRecent] = useState<{ owner: string; games: HistoryGame[] } | null>(null);
  const ticket = known && !isBanned(known) ? known.ticket : null;
  // A renewed ticket for the same player must not load the list again, so the load reads the latest one from here.
  const latest = useRef(ticket);
  // eslint-disable-next-line react-hooks/refs -- the latest ticket is kept in a ref on purpose so a renewed ticket does not load the list again
  latest.current = ticket;
  const who = whoIsSignedIn(known);

  useEffect(() => {
    const ticket = latest.current;
    if (!who || !ticket) return;
    let current = true;
    void fetchGames(ticket, null).then((page) => {
      if (current)
        setRecent({
          owner: who,
          games: page
            ? page.games.filter((game) => game.outcome !== 'abandoned').slice(0, TEN)
            : [],
        });
    });
    return () => {
      current = false;
    };
  }, [who]);

  // A list loaded for another player is never shown.
  if (!who) return null;
  if (!recent || recent.owner !== who) return 'loading';
  return recent.games.length > 0 ? recent.games : null;
}

export function RecentGames({ games }: { games: HistoryGame[] }) {
  const look = useDrawing();
  const won = games.filter((game) => game.outcome === 'win').length;
  const lost = games.filter((game) => game.outcome === 'loss').length;
  const drawn = games.length - won - lost;
  const counts = [won && `${won} won`, lost && `${lost} lost`, drawn && `${drawn} drawn`]
    .filter(Boolean)
    .join(', ');
  return (
    <div className="tally">
      <span>
        Your last {games.length === 1 ? 'game' : `${games.length} games`}: {counts}
      </span>
      <svg
        viewBox="0 0 320 30"
        role="img"
        aria-label={`Newest first. A ${look.names.mine} is a game you won, a ${look.names.theirs} is a game they won, and both is a draw.`}
      >
        {games.map((game, index) => {
          const left = index * 32;
          // A theme without its own small marks draws its big ones small: one for a win or a loss, and both side by side,
          // each smaller, for a draw, so that a draw is not mistaken for either of the others.
          const draw = game.outcome === 'draw';
          const scale = draw ? 0.19 : 0.3;
          const place = (at: number) =>
            `translate(${left + at * 32} ${15 - 50 * scale}) scale(${scale}) translate(-50 0)`;
          return (
            <g key={index}>
              {look.tally ? (
                look.tally(game.outcome, index, left)
              ) : (
                <>
                  {game.outcome !== 'win' && (
                    <g className="theirs" transform={place(draw ? 0.72 : 0.5)}>
                      {look.mark(false, 50, 50, index + 3)}
                    </g>
                  )}
                  {game.outcome !== 'loss' && (
                    <g className="mine" transform={place(draw ? 0.28 : 0.5)}>
                      {look.mark(true, 50, 50, index + 1)}
                    </g>
                  )}
                </>
              )}
            </g>
          );
        })}
      </svg>
      <Link href="/me">All my games</Link>
    </div>
  );
}
