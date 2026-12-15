// The app has two screens, chosen by the address:
//
//   /            start a game, or join one with a code
//   /r/CODE      the room for that game
import { useEffect, useState } from 'react';
import { Home } from './Home';
import { RoomScreen } from './RoomScreen';

const CODEONI_URL = 'https://codeoni.com/projects/bingo';

function codeInAddress(): string | null {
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
    history.pushState(null, '', next ? '/r/' + next : '/');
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
          Bingo <span>N×N</span>
        </a>
      </header>
      <main>{code ? <RoomScreen key={code} code={code} onLeave={() => open(null)} /> : <Home onOpen={open} />}</main>
      <footer className="bottom">
        <a href={CODEONI_URL}>by CodeOni</a>
      </footer>
    </div>
  );
}
