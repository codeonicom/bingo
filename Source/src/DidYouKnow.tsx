// "Did you know?" on the home screen: one fact about the board index, a link to it, and another fact on request. The
// index is asked once the page has been drawn, so the home screen never waits for it; until it answers, or when it
// cannot, the card has a fact that is true whatever the index holds.
import { useEffect, useId, useState } from 'react';
import { liveFacts, steadyFacts } from './homeFacts';
import { fetchBoards } from './boards';
import { Link } from './Link';
import type { BoardsReply } from '../shared/boards-reply';

/** How long the home screen is left alone before the index is asked, when the browser cannot say it is idle. */
const AFTER_PAINT_MS = 600;

/** The facts and which one is shown; shared by the card in each of its two places on the home screen. */
export function useDidYouKnow() {
  const [reply, setReply] = useState<BoardsReply | null>(null);
  const [steady] = useState(steadyFacts);
  const [start] = useState(() => Math.floor(Math.random() * steady.length));
  const [chosen, setChosen] = useState<number | null>(null);

  useEffect(() => {
    let current = true;
    const ask = () =>
      void fetchBoards(null).then((answer) => {
        if (current) setReply(answer);
      });
    const idle = window.requestIdleCallback?.(ask, { timeout: 2000 });
    const timer = idle === undefined ? window.setTimeout(ask, AFTER_PAINT_MS) : undefined;
    return () => {
      current = false;
      if (idle !== undefined) window.cancelIdleCallback(idle);
      window.clearTimeout(timer);
    };
  }, []);

  const live = liveFacts(reply);
  const facts = [...live, ...steady];
  const index = chosen ?? (live.length > 0 ? 0 : live.length + start);
  return { fact: facts[index % facts.length], next: () => setChosen((index + 1) % facts.length) };
}

export function DidYouKnow({
  card,
  className,
}: {
  card: ReturnType<typeof useDidYouKnow>;
  className: string;
}) {
  const id = useId();
  return (
    <section className={'card dyk ' + className} aria-labelledby={id}>
      <h2 id={id}>Did you know?</h2>
      <p className="fact" aria-live="polite">
        {card.fact}
      </p>
      <p className="links">
        <Link href="/boards">See the board index</Link>
        <button type="button" className="link-button" onClick={card.next}>
          Another one
        </button>
      </p>
    </section>
  );
}
