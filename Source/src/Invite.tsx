// What a player who made a game sees while they wait: the link to send to a friend, and the game's code.
import { useState } from 'react';

export function Invite({ code }: { code: string }) {
  const link = location.origin + '/r/' + code;
  const [copied, setCopied] = useState(false);
  async function copy() {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <div className="card invite">
      <h2>Send this link to a friend</h2>
      <p className="link">{link}</p>
      <div className="actions">
        <button className="button primary" onClick={copy}>
          {copied ? 'Copied' : 'Copy the link'}
        </button>
        <span className="muted">
          or give them the code <strong className="code">{code}</strong>
        </span>
      </div>
      <p className="muted">The game starts as soon as they join.</p>
    </div>
  );
}
