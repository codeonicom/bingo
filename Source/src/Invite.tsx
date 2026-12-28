// What a player who made a game sees while they wait: the link to send to a friend, and the game's code.
import { FIRST_MOVE_SECONDS, type TurnSeconds } from '../shared/game';
import { CopyLink, roomLink } from './CopyLink';

interface InviteProps {
  code: string;
  /** A Build room: the player makes their board while they wait, and the game starts once both have used theirs. */
  build?: boolean;
  turnSeconds: TurnSeconds;
  onLeave: () => void;
}

export function Invite({ code, build, turnSeconds, onLeave }: InviteProps) {
  const link = roomLink(code);
  const canShare = typeof navigator !== 'undefined' && !!navigator.share;
  async function share() {
    // Closing the share sheet rejects too; the link and Copy are still here.
    await navigator.share({ url: link }).catch(() => {});
  }
  return (
    <div className="card invite">
      <h2>Send this link to a friend</h2>
      <p className="link">{link}</p>
      <div className="actions">
        {canShare && (
          <button className="button primary" onClick={share}>
            Share the link
          </button>
        )}
        <CopyLink link={link} primary={!canShare} />
        <span className="muted">
          or give them the code <strong className="code">{code}</strong>
        </span>
      </div>
      <p className="muted">
        {build
          ? 'Build your board while you wait. The game starts when you have both used your board.'
          : 'The game starts as soon as they join.'}
        {!build &&
          turnSeconds !== 0 &&
          ` With sound on, you hear a chime when they join, but a phone in another app may stay quiet. Your first move has ${FIRST_MOVE_SECONDS} seconds.`}
      </p>
      <button className="link-button leave" onClick={onLeave}>
        Back to the start
      </button>
    </div>
  );
}
