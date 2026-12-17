// The app's screens, chosen by the address (screens.ts):
//
//   /            start a game, or join one with a code
//   /r/CODE      the room for that game
//   /solo        a game against the computer
//   /me          the player's own stats and games
//   /u/HANDLE    a player's public profile
import { useEffect, useState } from 'react';
import { Home } from './Home';
import { MyGames } from './MyGames';
import { PlayerPage } from './PlayerPage';
import { RoomScreen, SoloScreen } from './RoomScreen';
import { type Screen, addressOf, screenFor } from './screens';
import { WhoAmI } from './WhoAmI';

const CODEONI_URL = 'https://codeoni.com/projects/bingo';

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
    const target: Screen = next === 'solo' ? { kind: 'solo' } : next ? { kind: 'room', code: next } : { kind: 'home' };
    history.pushState(null, '', addressOf(target));
    setStartedAs(next && name ? { code: next, name } : null);
    setScreen(target);
  }

  return (
    <div className="page">
      <header className="top">
        <a
          className="logo"
          href="/"
          onClick={(event) => {
            event.preventDefault();
            open(null);
          }}
        >
          Bin<span>go</span>
        </a>
        <WhoAmI />
      </header>
      <main>
        {screen.kind === 'solo' ? (
          <SoloScreen onLeave={() => open(null)} onOpen={open} />
        ) : screen.kind === 'room' ? (
          <RoomScreen key={screen.code} code={screen.code} startedAs={startedAs?.code === screen.code ? startedAs.name : undefined} onLeave={() => open(null)} />
        ) : screen.kind === 'me' ? (
          <MyGames />
        ) : screen.kind === 'player' ? (
          <PlayerPage key={screen.handle} handle={screen.handle} />
        ) : (
          <Home onOpen={open} />
        )}
      </main>
      <footer className="bottom">
        <a href={CODEONI_URL}>by CodeOni</a>
      </footer>
    </div>
  );
}
