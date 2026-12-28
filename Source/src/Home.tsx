// The first screen, in the order a player needs it: the player's own games that are still going on, the two ways to
// start a game, then joining one with a code. A returning player sees how their last games went instead of the rules,
// and an example game plays beside it all.
import { type FormEvent, type KeyboardEvent, useState } from 'react';
import {
  CODE_LENGTH,
  type Fill,
  NAME_MAX_LENGTH,
  type Starts,
  type TurnSeconds,
} from '../shared/game';
import { fullAccount } from './account';
import { Demo, useExample } from './Demo';
import { DidYouKnow, useDidYouKnow } from './DidYouKnow';
import { DEMO_WORD } from './demoGame';
import { GamesInProgress } from './GamesInProgress';
import { Steps } from './HowToPlay';
import { turnLength } from './labels';
import { myName, rememberName } from './me';
import { RecentGames, useRecentGames } from './RecentGames';
import { codeIn } from './screens';
import { startRoom } from './startRoom';
import { Word } from './Word';
import { Ways } from './Ways';
import { useAccount } from './WhoAmI';

export function Home({ onOpen }: { onOpen: (code: string) => void }) {
  const [name, setName] = useState(myName);
  // A signed-in player is not asked for a name: it comes with the account, and changes there.
  const { known } = useAccount();
  const signedIn = fullAccount(known);
  const recent = useRecentGames(known);
  const example = useExample();
  const didYouKnow = useDidYouKnow();
  const [fill, setFill] = useState<Fill>('random');
  const [starts, setStarts] = useState<Starts>('random');
  const [turnSeconds, setTurnSeconds] = useState<TurnSeconds>(30);
  const [code, setCode] = useState('');
  const [joinTried, setJoinTried] = useState(false);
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

  const found = codeIn(code);
  // Said once the entry is as long as a code, or Join has been pressed: not at the first letter typed.
  const badCode = !found && code.trim() !== '' && (joinTried || code.trim().length >= CODE_LENGTH);

  function joinWithCode(event: FormEvent) {
    event.preventDefault();
    if (!found) return setJoinTried(true);
    if (!signedIn) rememberName(name.trim());
    onOpen(found);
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

  const goesFirst =
    starts === 'random'
      ? 'random player starts'
      : starts === 'creator'
        ? 'you start'
        : 'your friend starts';

  return (
    <div className="landing">
      <div className="side">
        <div className="head">
          <p className="eyebrow">A game for two, played live</p>
          <h1>
            First to cross out <Word word={DEMO_WORD} crossed={example.you} live={!example.still} />{' '}
            wins.
          </h1>
          <p className="lead">
            Take turns calling numbers. Every line you finish crosses out a letter.
          </p>
        </div>

        <GamesInProgress onOpen={onOpen} />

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
                placeholder="Shown to the other player"
                autoComplete="nickname"
              />
            </label>
          )}
          <div className="plays">
            <div className="friend">
              <button className="play main" disabled={busy}>
                <b>{busy ? 'Starting…' : 'Play a friend'}</b>
                <span>You get a link to send them.</span>
              </button>
              <Ways fill={fill} onChange={setFill} />
            </div>
            <button className="play" type="button" onClick={playTheComputer}>
              <b>Play the computer</b>
              <span>Build your board, or just press Play.</span>
            </button>
          </div>
          {problem && (
            <p className="problem" role="alert">
              {problem}
            </p>
          )}

          <details className="set">
            <summary>
              Settings:{' '}
              <b>
                <span>{goesFirst},</span> <span>{turnLength(turnSeconds)}</span>
              </b>
            </summary>
            <div className="inner">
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
                  <p className="muted">
                    The game closes after a day without a move
                    {fill === 'manual' && ', and building a board has no time limit either'}.
                  </p>
                )}
              </fieldset>
            </div>
          </details>
        </form>

        <form className="join panel" onSubmit={joinWithCode}>
          <h2>
            <label htmlFor="code">Join a game with a code</label>
          </h2>
          <div className="row">
            <input
              id="code"
              className="code"
              value={code}
              onChange={(event) => {
                const typed = event.target.value;
                // A pasted invite link becomes its code.
                setCode((typed.includes('/') && codeIn(typed)) || typed);
                setJoinTried(false);
              }}
              aria-invalid={badCode}
              aria-describedby={badCode ? 'code-problem' : undefined}
              placeholder={`${CODE_LENGTH} characters`}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
            />
            <button className="button" disabled={code.trim() === ''}>
              Join
            </button>
          </div>
          {badCode && (
            <p className="problem" id="code-problem" role="alert">
              A code is {CODE_LENGTH} letters and numbers.
            </p>
          )}
        </form>

        {recent === 'loading' ? null : recent ? <RecentGames games={recent} /> : <Steps />}
      </div>

      <div className="aside">
        <Demo example={example} onPlay={playTheComputer} />
        <DidYouKnow card={didYouKnow} />
      </div>
    </div>
  );
}
