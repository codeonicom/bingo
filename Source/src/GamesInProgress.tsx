// The games this browser has a seat in that are not over (rememberedGames.ts), with whose turn it is and a way back.
// It asks each room how it stands without joining it, so it makes no guest account and needs no ticket.
import { useEffect, useState } from 'react';
import type { RoomStatus } from '../shared/messages';
import { CopyLink, roomLink } from './CopyLink';
import { mySecret } from './me';
import { forgetGame, myGames } from './rememberedGames';

const EVERY = 10_000;

type Row = RoomStatus & { code: string };

function describe(row: Row) {
  if (row.phase === 'waiting' || row.opponent === null) return 'Waiting for a friend';
  if (row.phase === 'placing') return 'Placing the boards';
  if (row.paused) return 'Paused';
  return row.yourTurn ? (
    'Your turn'
  ) : (
    // one item of the row, so the row's gap does not part the name from its "'s"
    <span>
      <bdi>{row.opponent}</bdi>'s turn
    </span>
  );
}

/** Whether the game is waiting on this player, which the list marks. */
const yourMove = (row: Row) =>
  row.phase === 'playing' && row.opponent !== null && !row.paused && row.yourTurn;

export function GamesInProgress({ onOpen }: { onOpen: (code: string) => void }) {
  // Nothing is drawn until the first answers, so the page does not jump about while it loads.
  const [rows, setRows] = useState<Row[]>([]);

  useEffect(() => {
    let stopped = false;
    let asking = false;
    const lastKnown = new Map<string, RoomStatus>();

    async function ask(code: string, secret: string) {
      try {
        const response = await fetch('/api/rooms/' + code + '/status', {
          method: 'POST',
          body: JSON.stringify({ secret }),
        });
        if (response.status === 404) return forgetGame(code);
        if (!response.ok) return; // keep what was last known
        const status = (await response.json()) as RoomStatus;
        if (status.phase === 'finished') forgetGame(code);
        else lastKnown.set(code, status);
      } catch {
        // no network: keep what was last known
      }
    }

    async function refresh() {
      const codes = myGames();
      if (asking) return;
      if (codes.length === 0) return setRows([]);
      asking = true;
      const secret = mySecret();
      await Promise.all(codes.map((code) => ask(code, secret)));
      asking = false;
      if (!stopped)
        setRows(
          myGames().flatMap((code) =>
            lastKnown.has(code) ? [{ code, ...lastKnown.get(code)! }] : []
          )
        );
    }

    const looked = () => {
      if (!document.hidden) void refresh();
    };
    void refresh();
    const timer = setInterval(looked, EVERY);
    document.addEventListener('visibilitychange', looked);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', looked);
    };
  }, []);

  if (rows.length === 0) return null;
  return (
    <section className="panel resume" aria-labelledby="resume-title">
      <h2 id="resume-title">Your games in progress</h2>
      <ul>
        {rows.map((row) => (
          <li key={row.code}>
            <span className="what">
              {row.opponent !== null && row.phase !== 'waiting' && (
                <span className="against">
                  Against <bdi>{row.opponent}</bdi>
                </span>
              )}
              <span className={yourMove(row) ? 'now' : 'muted'}>{describe(row)}</span>
              {row.phase === 'waiting' && (
                <span className="muted">
                  Code <strong className="code">{row.code}</strong>
                </span>
              )}
            </span>
            <span className="do">
              {row.phase === 'waiting' && <CopyLink link={roomLink(row.code)} />}
              <button className="button" onClick={() => onOpen(row.code)}>
                Continue
              </button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
