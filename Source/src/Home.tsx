// The first screen: start a game, or join one with a code.
import { type FormEvent, useState } from 'react';
import { type Fill, NAME_MAX_LENGTH, type Starts } from '../shared/game';
import { fullAccount } from './account';
import { myName, rememberName } from './me';
import { useAccount } from './WhoAmI';

export function Home({ onOpen }: { onOpen: (code: string) => void }) {
  const [name, setName] = useState(myName);
  // A signed-in player is not asked for a name: it comes with the account, and changes there.
  const signedIn = fullAccount(useAccount().known);
  const [fill, setFill] = useState<Fill>('random');
  const [starts, setStarts] = useState<Starts>('random');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  async function start(event: FormEvent) {
    event.preventDefault();
    if (!signedIn) rememberName(name.trim());
    setBusy(true);
    setProblem('');
    try {
      const response = await fetch('/api/rooms', { method: 'POST', body: JSON.stringify({ fill, starts }) });
      const reply = (await response.json()) as { code?: string; error?: string };
      if (!response.ok || !reply.code) throw new Error(reply.error);
      onOpen(reply.code);
    } catch (error) {
      setProblem((error as Error).message || 'Could not start a game. Please try again.');
      setBusy(false);
    }
  }

  function joinWithCode(event: FormEvent) {
    event.preventDefault();
    if (!signedIn) rememberName(name.trim());
    onOpen(code.trim().toLowerCase());
  }

  const codeLooksRight = /^[a-z0-9]{6}$/i.test(code.trim());

  return (
    <div className="home">
      <section className="intro">
        <h1>Bingo for two, played live.</h1>
        <p>
          You each get the numbers 1 to 25 in your own arrangement. Take turns calling a number; it is marked on both boards. Every line you
          complete crosses out a letter of BINGO. Cross out all five first and you win.
        </p>
      </section>

      {signedIn ? (
        <p className="muted">
          Playing as <strong><bdi>{signedIn.name}</bdi></strong>
        </p>
      ) : (
        <label className="field">
          <span>Your name</span>
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={NAME_MAX_LENGTH} placeholder="Shown to the other player" autoComplete="nickname" />
        </label>
      )}

      <form className="card" onSubmit={start}>
        <h2>Start a game</h2>
        <fieldset>
          <legend>Your boards</legend>
          <label>
            <input type="radio" name="fill" checked={fill === 'random'} onChange={() => setFill('random')} /> Shuffled for you
          </label>
          <label>
            <input type="radio" name="fill" checked={fill === 'manual'} onChange={() => setFill('manual')} /> Each player places their own numbers
          </label>
        </fieldset>
        <fieldset>
          <legend>Who goes first</legend>
          <label>
            <input type="radio" name="starts" checked={starts === 'random'} onChange={() => setStarts('random')} /> Picked at random
          </label>
          <label>
            <input type="radio" name="starts" checked={starts === 'creator'} onChange={() => setStarts('creator')} /> Me
          </label>
          <label>
            <input type="radio" name="starts" checked={starts === 'opponent'} onChange={() => setStarts('opponent')} /> My friend
          </label>
        </fieldset>
        <button className="button primary" disabled={busy}>
          {busy ? 'Starting…' : 'Start and get a link'}
        </button>
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
      </form>

      <div className="card">
        <h2>Play against the computer</h2>
        <p className="muted">No friend needed. The game starts straight away.</p>
        <button
          className="button"
          onClick={() => {
            if (!signedIn) rememberName(name.trim());
            onOpen('solo');
          }}
        >
          Play the computer
        </button>
      </div>

      <form className="card" onSubmit={joinWithCode}>
        <h2>Join a game</h2>
        <label className="field">
          <span>Game code</span>
          <input className="code-input" value={code} onChange={(event) => setCode(event.target.value)} maxLength={6} placeholder="6 characters" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        </label>
        <button className="button" disabled={!codeLooksRight}>
          Join
        </button>
      </form>
    </div>
  );
}
