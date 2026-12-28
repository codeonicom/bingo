// /u/HANDLE: a full account's public profile. Overall numbers only; the game list is private to its owner.
// A viewer with an account also sees how they have done against this player.
import { useEffect, useRef, useState } from 'react';
import type { ProfileReply } from '../shared/history';
import { isBanned } from './account';
import { fetchProfile, whoIsSignedIn } from './history';
import { Link } from './Link';
import { LoadProblem } from './LoadProblem';
import { AbandonedLine, StatsBlocks } from './StatsBlocks';
import { useAccount } from './WhoAmI';

type Load =
  | { state: 'loading' }
  | { state: 'failed' }
  | { state: 'missing' }
  | { state: 'ready'; profile: ProfileReply };

export function PlayerPage({ handle }: { handle: string }) {
  const { known, looked } = useAccount();
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const ticket = known && !isBanned(known) ? known.ticket : null;
  // A renewed ticket for the same viewer must not reload the page, so the load reads the latest ticket from here.
  const latest = useRef(ticket);
  // eslint-disable-next-line react-hooks/refs -- the latest ticket is kept in a ref on purpose so a renewed ticket does not reload the page
  latest.current = ticket;
  const who = whoIsSignedIn(known);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // Wait for the first look at who is viewing, so head-to-head is not missed.
    if (!looked) return;
    let current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the page must show loading at once when the handle changes, and the effect runs only then
    setLoad({ state: 'loading' });
    void fetchProfile(handle, latest.current).then((found) => {
      if (current)
        setLoad(
          found === null
            ? { state: 'failed' }
            : found === 'missing'
              ? { state: 'missing' }
              : { state: 'ready', profile: found }
        );
    });
    return () => {
      current = false;
    };
  }, [handle, who, looked, attempt]);

  if (load.state === 'loading') return <p className="status">Loading…</p>;
  if (load.state === 'missing') {
    return (
      <div className="home">
        <h1>No player by that name.</h1>
        <p>
          <Link href="/">Back to the game</Link>
        </p>
      </div>
    );
  }
  if (load.state === 'failed') {
    return (
      <LoadProblem onRetry={() => setAttempt((was) => was + 1)}>
        This profile is not available right now. Please try again in a moment.
      </LoadProblem>
    );
  }

  const { profile } = load;
  const h = profile.headToHead;
  return (
    <div className="home">
      <div className="profile-head">
        <h1>
          <bdi>{profile.player.name}</bdi>
        </h1>
        <p className="muted">
          <bdi>@{profile.player.handle}</bdi>
        </p>
      </div>
      {h && (
        <p className="card">
          {/* one child of the card's grid, so the sentence stays one line of words */}
          <span>
            You against <bdi>{profile.player.name}</bdi>: {h.wins} won, {h.losses} lost, {h.draws}{' '}
            drawn
          </span>
        </p>
      )}
      <StatsBlocks people={profile.people} computer={profile.computer} />
      <AbandonedLine count={profile.abandonedLast30Days} />
    </div>
  );
}
