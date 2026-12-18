// The last ten games as a row of marks, on the home page of a player who has played before:
// a cross for a game you won, a loop for one they won, and both for a draw.
// Newest first. It never asks for a ticket: it uses the one the page already has.
import { useEffect, useRef, useState } from 'react';
import type { HistoryGame } from '../shared/history';
import { type Known, isBanned } from './account';
import { fetchGames, whoIsSignedIn } from './history';
import { Link } from './Link';
import { loop, stroke } from './themes/paper';

const TEN = 10;

/** The last ten finished games of the signed-in player, 'loading' on the way, or null when there is nothing to show. */
export function useRecentGames(known: Known): HistoryGame[] | 'loading' | null {
  const [recent, setRecent] = useState<{ owner: string; games: HistoryGame[] } | null>(null);
  const ticket = known && !isBanned(known) ? known.ticket : null;
  // A renewed ticket for the same player must not load the list again, so the load reads the latest one from here.
  const latest = useRef(ticket);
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
        aria-label="Newest first. A cross is a game you won, a loop is a game they won, and both is a draw."
      >
        {games.map((game, index) => {
          const left = index * 32;
          const cross = (
            <path
              className="mine"
              strokeWidth={game.outcome === 'win' ? 4 : 3}
              d={
                game.outcome === 'win'
                  ? stroke(left + 6, 5, left + 25, 25, index + 1) +
                    stroke(left + 25, 5, left + 6, 25, index + 60)
                  : stroke(left + 10, 9, left + 22, 21, index + 1, 3) +
                    stroke(left + 22, 9, left + 10, 21, index + 60, 3)
              }
            />
          );
          return (
            <g key={index}>
              {game.outcome !== 'win' && (
                <path className="theirs" strokeWidth="3.5" d={loop(left + 16, 15, 11, index + 3)} />
              )}
              {game.outcome !== 'loss' && cross}
            </g>
          );
        })}
      </svg>
      <Link href="/me">All my games</Link>
    </div>
  );
}
