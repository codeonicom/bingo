// The first screen: start a game, or join one with a code. An example game plays beside the
// headline, and a returning player sees how their last games went instead of the rules.
import { type FormEvent, type KeyboardEvent, useState } from 'react';
import { type Fill, NAME_MAX_LENGTH, type Starts, type TurnSeconds } from '../shared/game';
import { fullAccount } from './account';
import { Demo, useExample } from './Demo';
import { DEMO_WORD } from './demoGame';
import { GamesInProgress } from './GamesInProgress';
import { turnLength } from './labels';
import { myName, rememberName } from './me';
import { RecentGames, useRecentGames } from './RecentGames';
import { startRoom } from './startRoom';
import { Word } from './Word';
import { useAccount } from './WhoAmI';

export function Home({ onOpen }: { onOpen: (code: string) => void }) {
  const [name, setName] = useState(myName);
  // A signed-in player is not asked for a name: it comes with the account, and changes there.
  const { known } = useAccount();
  const signedIn = fullAccount(known);
  const recent = useRecentGames(known);
  const example = useExample();
  const [fill, setFill] = useState<Fill>('random');
  const [starts, setStarts] = useState<Starts>('random');
  const [turnSeconds, setTurnSeconds] = useState<TurnSeconds>(30);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  async function start(event: FormEvent) {
    event.preventDefault();
    if (!signedIn) rememberName(name.trim());
    setBusy(true);
    setProblem('');
    try {
      onOpen(await startRoom({ fill, starts, turnSeconds }));
    } catch (error) {
      setProblem((error as Error).message);
      setBusy(false);
    }
  }

  function joinWithCode(event: FormEvent) {
    event.preventDefault();
    if (!signedIn) rememberName(name.trim());
    onOpen(code.trim().toLowerCase());
  }

  /** Enter in the name field must not start a game with a friend: the player may be here to join one, or to play the computer. */
  function keepEnter(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    event.currentTarget.blur();
  }

  function playTheComputer() {
    if (!signedIn) rememberName(name.trim());
    onOpen('solo');
  }

  const codeLooksRight = /^[a-z0-9]{6}$/i.test(code.trim());
  const chosen =
    (fill === 'random' ? 'shuffled boards' : 'your own numbers') +
    ', ' +
    (starts === 'random'
      ? 'random start'
      : starts === 'creator'
        ? 'you go first'
        : 'your friend goes first') +
    ', ' +
    turnLength(turnSeconds);

  return (
    <div className="landing">
      <div className="side">
        <GamesInProgress onOpen={onOpen} />

        <div className="head">
          <h1>
            First to cross out <Word word={DEMO_WORD} crossed={example.you} live={!example.still} />{' '}
            wins.
          </h1>
          <p className="lead">
            A game for two, played live. Take turns calling numbers. Every line you finish crosses
            out a letter.
          </p>
        </div>

        <div className="go">
          <form className="start" onSubmit={start}>
            {signedIn ? (
              <p className="muted">
                Playing as{' '}
                <strong>
                  <bdi>{signedIn.name}</bdi>
                </strong>
              </p>
            ) : (
              <label className="name">
                <span>Your name</span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  onKeyDown={keepEnter}
                  maxLength={NAME_MAX_LENGTH}
                  placeholder="Sign here"
                  autoComplete="nickname"
                />
              </label>
            )}
            <div className="main-row">
              <button className="button main" disabled={busy}>
                {busy ? 'Starting…' : 'Play a friend'}
              </button>
              <span>You get a link to send them.</span>
            </div>
            {problem && (
              <p className="problem" role="alert">
                {problem}
              </p>
            )}
          </form>

          <div className="near">
            <button className="button" onClick={playTheComputer}>
              Play the computer
            </button>
            <form className="join" onSubmit={joinWithCode}>
              <label className="sr" htmlFor="code">
                Game code
              </label>
              <input
                id="code"
                className="code"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                maxLength={6}
                placeholder="Got a code?"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
              <button className="button" disabled={!codeLooksRight}>
                Join
              </button>
            </form>
          </div>

          <details className="set">
            <summary>
              Game settings: <b>{chosen}</b>
            </summary>
            <div className="inner">
              <fieldset>
                <legend>Your boards</legend>
                <label>
                  <input
                    type="radio"
                    name="fill"
                    checked={fill === 'random'}
                    onChange={() => setFill('random')}
                  />{' '}
                  Shuffled for you
                </label>
                <label>
                  <input
                    type="radio"
                    name="fill"
                    checked={fill === 'manual'}
                    onChange={() => setFill('manual')}
                  />{' '}
                  Each player places their own numbers
                </label>
              </fieldset>
              <fieldset>
                <legend>Who goes first</legend>
                <label>
                  <input
                    type="radio"
                    name="starts"
                    checked={starts === 'random'}
                    onChange={() => setStarts('random')}
                  />{' '}
                  Picked at random
                </label>
                <label>
                  <input
                    type="radio"
                    name="starts"
                    checked={starts === 'creator'}
                    onChange={() => setStarts('creator')}
                  />{' '}
                  Me
                </label>
                <label>
                  <input
                    type="radio"
                    name="starts"
                    checked={starts === 'opponent'}
                    onChange={() => setStarts('opponent')}
                  />{' '}
                  My friend
                </label>
              </fieldset>
              <fieldset>
                <legend>Time for each turn</legend>
                <label>
                  <input
                    type="radio"
                    name="turn"
                    checked={turnSeconds === 30}
                    onChange={() => setTurnSeconds(30)}
                  />{' '}
                  30 seconds
                </label>
                <label>
                  <input
                    type="radio"
                    name="turn"
                    checked={turnSeconds === 60}
                    onChange={() => setTurnSeconds(60)}
                  />{' '}
                  1 minute
                </label>
                <label>
                  <input
                    type="radio"
                    name="turn"
                    checked={turnSeconds === 0}
                    onChange={() => setTurnSeconds(0)}
                  />{' '}
                  No limit
                </label>
                {turnSeconds === 0 && (
                  <p className="muted">The game closes after a day without a move.</p>
                )}
              </fieldset>
            </div>
          </details>
        </div>

        {recent === 'loading' ? null : recent ? (
          <RecentGames games={recent} />
        ) : (
          <ol className="steps">
            <li>Call a number. It is marked on both boards.</li>
            <li>Fill a row, column or diagonal to cross out a letter.</li>
            <li>Cross out all five before they do.</li>
          </ol>
        )}
      </div>

      <Demo example={example} onPlay={playTheComputer} />
    </div>
  );
}
