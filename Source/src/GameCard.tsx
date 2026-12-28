// One game in "My games": a small card that opens to both boards in a dialog.
import { useEffect, useRef, useState } from 'react';
import type { HistoryGame } from '../shared/history';
import { Board } from './Board';
import { howItEnded, opponentLabel, outcomeWord } from './history';
import { Link } from './Link';
import { MiniBoard } from './MiniBoard';
import { Themed } from './themes/Themed';

const when = (ms: number) =>
  new Date(ms).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

function Boards({ game }: { game: HistoryGame }) {
  if (!game.board) return <p className="muted">The boards were not kept for this game.</p>;
  const n = Math.round(Math.sqrt(game.board.length));
  // Each call in the pen of the player who made it, on both boards, as the game drew it. A game recorded without
  // its callers is drawn in the pen of whoever's board it is.
  const calls = (own: boolean) =>
    game.called.map((number, i) => ({ number, mine: game.calledByMe?.[i] ?? own }));
  return (
    <Themed className="sheet">
      <div className="boards">
        <figure>
          <figcaption>Your board</figcaption>
          <Board n={n} board={game.board} calls={calls(true)} />
        </figure>
        {game.opponentBoard && (
          <figure>
            <figcaption>
              <bdi>{opponentLabel(game.opponent)}</bdi>
            </figcaption>
            <Board n={n} board={game.opponentBoard} calls={calls(false)} theirs />
          </figure>
        )}
      </div>
    </Themed>
  );
}

function Details({ game }: { game: HistoryGame }) {
  return (
    <>
      {game.mode === 'computer' ? 'Computer' : 'Link game'} · {howItEnded(game.reason)} ·{' '}
      {game.calls} calls
    </>
  );
}

export function GameCard({ game }: { game: HistoryGame }) {
  // The boards are drawn only while the dialog is open, so a long list stays light.
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  // Whether the press that ends in a click on the backdrop began there too: a drag that ends there must not close it.
  const pressedOnBackdrop = useRef(false);
  const { opponent } = game;

  useEffect(() => {
    const box = dialog.current;
    if (open && box && !box.open) box.showModal();
  }, [open]);

  // The page behind does not scroll while the dialog is open, and gets back exactly what it had.
  useEffect(() => {
    if (!open) return;
    const { style } = document.documentElement;
    const before = {
      value: style.getPropertyValue('overflow'),
      priority: style.getPropertyPriority('overflow'),
    };
    style.setProperty('overflow', 'hidden');
    return () => style.setProperty('overflow', before.value, before.priority);
  }, [open]);

  return (
    <li className="game">
      <button
        ref={button}
        type="button"
        className="game-main"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <MiniBoard board={game.board} called={game.called} />
        <span className="game-text">
          <span className={'outcome ' + game.outcome}>{outcomeWord(game.outcome)}</span>
          <span className="game-who">
            vs <bdi>{opponentLabel(opponent)}</bdi>
          </span>
          <span className="game-detail">
            <Details game={game} />
          </span>
          <span className="when">{when(game.finishedAt)}</span>
        </span>
      </button>
      {open && (
        <dialog
          ref={dialog}
          className="game-dialog"
          aria-labelledby={'game-title-' + game.id}
          onClose={() => {
            setOpen(false);
            button.current?.focus();
          }}
          onPointerDown={(event) =>
            (pressedOnBackdrop.current = event.target === event.currentTarget)
          }
          onClick={(event) => {
            if (event.target === event.currentTarget && pressedOnBackdrop.current)
              event.currentTarget.close();
            pressedOnBackdrop.current = false;
          }}
        >
          <div className="game-dialog-body">
            <div className="game-dialog-head">
              <h2 id={'game-title-' + game.id}>
                {outcomeWord(game.outcome)} vs <bdi>{opponentLabel(opponent)}</bdi>
              </h2>
              <button
                className="button primary"
                type="button"
                onClick={() => dialog.current?.close()}
              >
                Close
              </button>
            </div>
            <p className="muted">
              {when(game.finishedAt)} · <Details game={game} />
            </p>
            <Boards game={game} />
            {opponent.kind === 'full' && opponent.handle && (
              <p className="profile-link">
                <Link href={'/u/' + opponent.handle}>
                  See <bdi>@{opponent.handle}</bdi>
                </Link>
              </p>
            )}
          </div>
        </dialog>
      )}
    </li>
  );
}
