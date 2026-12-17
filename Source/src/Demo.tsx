// The example game on the home page: two boards played by two pens, with a line of words under
// them saying what each call does. The script is in demoGame.ts.
//
// It runs only while it is on screen and the tab is in front, with one timer at a time. With
// reduced motion it is a still picture of the finished game. The boards are for show: they are
// hidden from screen readers, and a tap on a number starts a game against the computer.
import { type RefObject, useEffect, useRef, useState } from 'react';
import { Board, type Call } from './Board';
import { DEMO_N, DEMO_OPPONENT, DEMO_WORD, demoGame, demoStart, linesAfter } from './demoGame';
import { paper as look } from './themes/paper';
import { Word } from './Word';

const FIRST = 350; // the first call comes quickly, so a line is finished within the first second
const BETWEEN = 1500;
const HOLD = 3200; // the finished game is left to be looked at
const LEAVE = 560;
const ARRIVE = 800;
const PEN = 680;

type Phase = 'play' | 'leave' | 'arrive';

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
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
    const observer = new IntersectionObserver((entries) => setOn(entries[entries.length - 1].isIntersecting));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, [ref]);
  return on;
}

/** The pen comes in from its side, makes its mark and leaves. It never takes a click. */
function movePen(board: HTMLElement, at: number, mine: boolean): Animation {
  const pen = board.querySelector<HTMLElement>(mine ? '.tool.mine' : '.tool.theirs')!;
  const x = (at % DEMO_N) * 100;
  const y = Math.floor(at / DEMO_N) * 100;
  const scale = board.clientWidth / DEMO_N / 100;
  pen.querySelector('svg')!.style.transform = `rotate(${mine ? 32 : -32}deg) scale(${scale})`;
  const to = (dx: number, dy: number) => `translate(${x + dx}%, ${y + dy}%)`;
  const away = mine ? to(-30, 170) : to(30, -170);
  const path = mine ? [[-27, -27], [27, 27], [27, -27], [-27, 27]] : [[-14, -36], [36, 0], [-10, 36], [-12, -34]];
  return pen.animate(
    [
      { transform: away, opacity: 0 },
      { transform: to(path[0][0], path[0][1]), opacity: 1, offset: 0.2 },
      { transform: to(path[1][0], path[1][1]), opacity: 1, offset: 0.35 },
      { transform: to(path[2][0], path[2][1]), opacity: 1, offset: 0.43 },
      { transform: to(path[3][0], path[3][1]), opacity: 1, offset: 0.58 },
      { transform: away, opacity: 0 },
    ],
    { duration: PEN, easing: 'linear' }
  );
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
  return { show, still, start, shown, phase, paused, setPaused, you: linesAfter(demoGame.you, shown), them: linesAfter(demoGame.them, shown) };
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
  if (mine && you > linesAfter(demoGame.you, shown - 1)) return `You call ${number}. A full line, so ${DEMO_WORD[you - 1]} is crossed out.`;
  if (them > linesAfter(demoGame.them, shown - 1)) return `${caller} ${number}, and it gives ${DEMO_OPPONENT} a line.`;
  return `${caller} ${number}. It is marked on both boards.`;
}

export function Demo({ example, onPlay }: { example: ReturnType<typeof useExample>; onPlay: () => void }) {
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
    const pens = [movePen(youBoard.current!, demoGame.you.indexOf(number), mine), movePen(themBoard.current!, demoGame.them.indexOf(number), mine)];
    return () => pens.forEach((pen) => pen.cancel());
  }, [shown, still]);

  const calls: Call[] = demoGame.calls.slice(0, shown).map((number, index) => ({ number, mine: index % 2 === 0 }));
  const boards = (
    <>
      <div className="sheet back">
        <p>
          <Word word={DEMO_WORD} crossed={them} theirs live={!still} />
          <span className="theirs-name">{DEMO_OPPONENT}</span>
        </p>
        <div className="ink-board" ref={themBoard}>
          <Board n={DEMO_N} board={demoGame.them} calls={calls} onCall={onPlay} theirs pointerOnly />
          <Pens />
        </div>
      </div>
      <div className="sheet front">
        <p>
          <span className="mine-name">You</span>
          <Word word={DEMO_WORD} crossed={you} live={!still} />
        </p>
        <div className="ink-board" ref={youBoard}>
          <Board n={DEMO_N} board={demoGame.you} calls={calls} onCall={onPlay} pointerOnly />
          <Pens />
        </div>
      </div>
    </>
  );

  return (
    <div className="stage">
      <div className={'show' + (still ? '' : phase === 'leave' ? ' turnpage' : phase === 'arrive' ? ' arrive' : '')} ref={show} aria-hidden="true">
        {boards}
      </div>
      <div className="caption">
        <span aria-hidden="true">{caption(example)}</span>
        {!still && (
          <button className="icon" type="button" onClick={() => setPaused(!paused)} aria-label={paused ? 'Play the example game' : 'Pause the example game'}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {paused ? <path d="M8 5l11 7-11 7z" /> : <path d="M9 6v12M15 6v12" />}
            </svg>
          </button>
        )}
      </div>
      <p className="sr">An example game plays here: two players take turns, each call is marked on both boards, and finished lines cross out the word.</p>
    </div>
  );
}

function Pens() {
  return (
    <>
      <div className="tool mine">
        <svg viewBox="0 0 1 1">{look.tool(true)}</svg>
      </div>
      <div className="tool theirs">
        <svg viewBox="0 0 1 1">{look.tool(false)}</svg>
      </div>
    </>
  );
}
