// The app has three screens, chosen by the address:
//
//   /            start a game, or join one with a code
//   /r/CODE      the room for that game
//   /solo        a game against the computer
import { useEffect, useState } from 'react';
import { Home } from './Home';
import { RoomScreen, SoloScreen } from './RoomScreen';
import { WhoAmI } from './WhoAmI';

const CODEONI_URL = 'https://codeoni.com/projects/bingo';

/** The room code in the address, 'solo' for a game against the computer, or null for the first screen. */
function codeInAddress(): string | null {
  if (/^\/solo\/?$/.test(location.pathname)) return 'solo';
  const match = location.pathname.match(/^\/r\/([a-z0-9]{6})\/?$/i);
  return match ? match[1].toLowerCase() : null;
}

export function App() {
  const [code, setCode] = useState(codeInAddress);

  useEffect(() => {
    const onBack = () => setCode(codeInAddress());
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, []);

  function open(next: string | null) {
    history.pushState(null, '', next === 'solo' ? '/solo' : next ? '/r/' + next : '/');
    setCode(next);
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
        {code === 'solo' ? <SoloScreen onLeave={() => open(null)} /> : code ? <RoomScreen key={code} code={code} onLeave={() => open(null)} /> : <Home onOpen={open} />}
      </main>
      <footer className="bottom">
        <a href={CODEONI_URL}>by CodeOni</a>
      </footer>
    </div>
  );
}
