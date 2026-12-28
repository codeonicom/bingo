// The app's screens, chosen by the address (screens.ts):
//
//   /            start a game, or join one with a code
//   /r/CODE      the room for that game
//   /solo        a game against the computer
//   /me          the player's own stats and games
//   /u/HANDLE    a player's public profile
//   /boards      the board index, and /boards/NUMBER one board of it
import { useEffect, useState } from 'react';
import { CODEONI_ADDRESS, PLAYGROUND_ADDRESS, PROJECT_ADDRESS } from '../shared/site';
import { BoardsPage } from './BoardsPage';
import { Contact } from './Contact';
import { Home } from './Home';
import { go, Link } from './Link';
import { MyGames } from './MyGames';
import { PlayerPage } from './PlayerPage';
import { RoomScreen, SoloScreen } from './RoomScreen';
import { type Screen, addressOf, screenFor } from './screens';
import { StoppedCard } from './StoppedCard';
import { ChalkDust } from './themes/chalk';
import { ThemePicker } from './ThemePicker';
import { WhoAmI } from './WhoAmI';

export function App() {
  const [screen, setScreen] = useState(() => screenFor(location.pathname));
  // The name a player used in the computer game that made a room, kept for that room only.
  const [startedAs, setStartedAs] = useState<{ code: string; name: string } | null>(null);

  useEffect(() => {
    // Back and forward, and the links inside the app (Link.tsx), all arrive here.
    const onBack = () => setScreen(screenFor(location.pathname));
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, []);

  /** A room code, 'solo', or null for the first screen. */
  function open(next: string | null, name?: string) {
    const target: Screen =
      next === 'solo' ? { kind: 'solo' } : next ? { kind: 'room', code: next } : { kind: 'home' };
    setStartedAs(next && name ? { code: next, name } : null);
    go(addressOf(target));
  }

  return (
    <div
      className={
        'page' +
        (screen.kind === 'home' || screen.kind === 'me'
          ? ' wide'
          : screen.kind === 'room' || screen.kind === 'solo' || screen.kind === 'nogame'
            ? ' playing'
            : screen.kind === 'boards'
              ? ' wide board-index'
              : '')
      }
    >
      <ChalkDust />
      <header className="top">
        <nav className="trail" aria-label="Where you are">
          <a className="up" href={PLAYGROUND_ADDRESS}>
            <span className="up-arrow" aria-hidden="true">
              &lt;-
            </span>
            <span className="up-name">Playground</span>
          </a>
          <span className="slash" aria-hidden="true">
            /
          </span>
          <a
            className="logo"
            href="/"
            onClick={(event) => {
              event.preventDefault();
              open(null);
            }}
          >
            <svg viewBox="0 0 32 32" aria-hidden="true">
              <rect
                x="1.5"
                y="1.5"
                width="29"
                height="29"
                rx="6"
                fill="var(--card)"
                stroke="var(--ink)"
                strokeWidth="2"
              />
              <path
                d="M8 8l6 6M14 8l-6 6M18 18l6 6M24 18l-6 6"
                stroke="var(--mine)"
                strokeWidth="3"
              />
              <circle cx="21" cy="11" r="3.6" stroke="var(--theirs)" strokeWidth="3" />
              <circle cx="11" cy="21" r="3.6" stroke="var(--theirs)" strokeWidth="3" />
            </svg>
            Bingo
          </a>
        </nav>
        <div className="tools">
          <WhoAmI />
          <ThemePicker />
        </div>
      </header>
      <main>
        {screen.kind === 'solo' ? (
          <SoloScreen onLeave={() => open(null)} onOpen={open} />
        ) : screen.kind === 'room' ? (
          <RoomScreen
            key={screen.code}
            code={screen.code}
            startedAs={startedAs?.code === screen.code ? startedAs.name : undefined}
            onLeave={() => open(null)}
          />
        ) : screen.kind === 'nogame' ? (
          /* A link with a code no game can have: nothing is asked of the server, and no name of the player. */
          <StoppedCard why="nocode" onLeave={() => open(null)} />
        ) : screen.kind === 'me' ? (
          <MyGames />
        ) : screen.kind === 'player' ? (
          <PlayerPage key={screen.handle} handle={screen.handle} />
        ) : screen.kind === 'boards' ? (
          <BoardsPage rank={screen.rank} />
        ) : (
          <Home onOpen={open} />
        )}
      </main>
      <footer className="bottom">
        <nav aria-label="CodeOni">
          <a href={CODEONI_ADDRESS}>by CodeOni</a>
          <a href={PLAYGROUND_ADDRESS}>Playground</a>
          <a href={PROJECT_ADDRESS}>About Bingo</a>
          <Link href="/boards">Board index</Link>
        </nav>
        <Contact />
      </footer>
    </div>
  );
}
