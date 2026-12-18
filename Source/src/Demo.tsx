// The example game on the home page: two boards played by two pens, with a line of words under
// them saying what each call does. The script is in demoGame.ts.
//
// It runs only while it is on screen and the tab is in front, with one timer at a time. With
// reduced motion it is a still picture of the finished game. The boards are for show: they are
// hidden from screen readers, and a tap on a number starts a game against the computer.
import { type RefObject, useEffect, useRef, useState } from 'react';
import { Board, type Call } from './Board';
import { DEMO_N, DEMO_OPPONENT, DEMO_WORD, demoGame, demoStart, linesAfter } from './demoGame';
import { Themed } from './themes/Themed';
import { Pens, movePen } from './Tool';
import { Word } from './Word';

const FIRST = 350; // the first call comes quickly, so a line is finished within the first second
const BETWEEN = 1500;
const HOLD = 3200; // the finished game is left to be looked at
const LEAVE = 560;
const ARRIVE = 800;

type Phase = 'play' | 'leave' | 'arrive';

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => setReduced(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  return reduced;
}

function useTabInFront(): boolean {
  const [front, setFront] = useState(!document.hidden);
  useEffect(() => {
    const change = () => setFront(!document.hidden);
    document.addEventListener('visibilitychange', change);
    return () => document.removeEventListener('visibilitychange', change);
  }, []);
  return front;
}

function useOnScreen(ref: RefObject<Element | null>): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver((entries) =>
      setOn(entries[entries.length - 1].isIntersecting)
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, [ref]);
  return on;
}

/** Where the example game has got to. The page's headline follows it too. */
export function useExample() {
  const still = useReducedMotion();
  const total = demoGame.calls.length;
  const start = demoStart();
  const [step, setStep] = useState(start);
  const [phase, setPhase] = useState<Phase>('play');
  const [paused, setPaused] = useState(false);
  const show = useRef<HTMLDivElement>(null);
  const onScreen = useOnScreen(show);
  const inFront = useTabInFront();
  // A pause waits for the boards to be back: between two games there is nothing on the table to look at.
  const running = onScreen && inFront && !still && (!paused || phase !== 'play');

  useEffect(() => {
    if (!running) return;
    let wait = BETWEEN;
    let next = () => setStep(step + 1);
    if (phase === 'leave') {
      wait = LEAVE;
      next = () => {
        setStep(start);
        setPhase('arrive');
      };
    } else if (phase === 'arrive') {
      wait = ARRIVE;
      next = () => setPhase('play');
    } else if (step === total) {
      wait = HOLD;
      next = () => setPhase('leave');
    } else if (step === start) {
      wait = FIRST;
    }
    const timer = setTimeout(next, wait);
    return () => clearTimeout(timer);
  }, [running, step, phase, start, total]);

  const shown = still ? total : step;
  return {
    show,
    still,
    start,
    shown,
    phase,
    paused,
    setPaused,
    you: linesAfter(demoGame.you, shown),
    them: linesAfter(demoGame.them, shown),
  };
}

/** What the caption says about the call just made. */
function caption(example: ReturnType<typeof useExample>): string {
  const { still, shown, start, you, them } = example;
  if (still) return 'Every call is marked on both boards. Each full line crosses out a letter.';
  if (shown === demoGame.calls.length) return 'All five letters. You win!';
  if (shown === start) return 'Tap any number to play the computer.';
  const mine = (shown - 1) % 2 === 0;
  const number = demoGame.calls[shown - 1];
  const caller = mine ? 'You call' : DEMO_OPPONENT + ' calls';
  if (mine && you > linesAfter(demoGame.you, shown - 1))
    return `You call ${number}. A full line, so ${DEMO_WORD[you - 1]} is crossed out.`;
  if (them > linesAfter(demoGame.them, shown - 1))
    return `${caller} ${number}, and it gives ${DEMO_OPPONENT} a line.`;
  return `${caller} ${number}. It is marked on both boards.`;
}

export function Demo({
  example,
  onPlay,
}: {
  example: ReturnType<typeof useExample>;
  onPlay: () => void;
}) {
  const { show, still, shown, phase, paused, setPaused, you, them } = example;
  const youBoard = useRef<HTMLDivElement>(null);
  const themBoard = useRef<HTMLDivElement>(null);
  const seen = useRef(shown);

  // A new call brings the pens in, one on each board.
  useEffect(() => {
    const before = seen.current;
    seen.current = shown;
    if (still || shown !== before + 1) return;
    const number = demoGame.calls[shown - 1];
    const mine = (shown - 1) % 2 === 0;
    const pens = [
      movePen(youBoard.current!, DEMO_N, demoGame.you.indexOf(number), mine),
      movePen(themBoard.current!, DEMO_N, demoGame.them.indexOf(number), mine),
    ];
    return () => pens.forEach((pen) => pen.cancel());
  }, [shown, still]);

  const calls: Call[] = demoGame.calls
    .slice(0, shown)
    .map((number, index) => ({ number, mine: index % 2 === 0 }));
  const freshNumber = calls.length ? calls[calls.length - 1].number : undefined;
  const boards = (
    <>
      <div className="sheet back">
        <p>
          <Word word={DEMO_WORD} crossed={them} theirs live={!still} />
          <span className="theirs-name">{DEMO_OPPONENT}</span>
        </p>
        <div className="ink-board" ref={themBoard}>
          <Board
            n={DEMO_N}
            board={demoGame.them}
            calls={calls}
            onCall={onPlay}
            fresh={freshNumber}
            theirs
            pointerOnly
          />
          <Pens n={DEMO_N} />
        </div>
      </div>
      <div className="sheet front">
        <p>
          <span className="mine-name">You</span>
          <Word word={DEMO_WORD} crossed={you} live={!still} />
        </p>
        <div className="ink-board" ref={youBoard}>
          <Board
            n={DEMO_N}
            board={demoGame.you}
            calls={calls}
            onCall={onPlay}
            fresh={freshNumber}
            pointerOnly
          />
          <Pens n={DEMO_N} />
        </div>
      </div>
    </>
  );

  return (
    <div className="stage">
      <div
        className={
          'show' +
          (still ? '' : phase === 'leave' ? ' turnpage' : phase === 'arrive' ? ' arrive' : '')
        }
        ref={show}
        aria-hidden="true"
      >
        {/* The two sheets are drawn in the player's theme; the box only carries it, and is not a box in the layout. */}
        <Themed className="in-theme">{boards}</Themed>
      </div>
      <div className="caption">
        <span aria-hidden="true">{caption(example)}</span>
        {!still && (
          <button
            className="icon"
            type="button"
            onClick={() => setPaused(!paused)}
            aria-label={paused ? 'Play the example game' : 'Pause the example game'}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {paused ? <path d="M8 5l11 7-11 7z" /> : <path d="M9 6v12M15 6v12" />}
            </svg>
          </button>
        )}
      </div>
      <p className="sr">
        An example game plays here: two players take turns, each call is marked on both boards, and
        finished lines cross out the word.
      </p>
    </div>
  );
}
