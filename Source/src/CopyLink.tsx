// "Copy the link", with what happens when the browser will not copy: the link is put in a field to copy by hand.
import { useEffect, useRef, useState } from 'react';

/** How long the button says "Copied". */
const COPIED_MS = 2000;

export const roomLink = (code: string) => location.origin + '/r/' + code;

export function CopyLink({ link, primary }: { link: string; primary?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  useEffect(() => {
    if (!failed) return;
    field.current?.focus();
    field.current?.select();
  }, [failed]);
  async function copy() {
    try {
      // Missing on a page that is not secure, and refused by some browsers.
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }
  return (
    <>
      <button className={'button' + (primary ? ' primary' : '')} onClick={copy}>
        {copied ? 'Copied' : 'Copy the link'}
      </button>
      <span className="sr" role="status">
        {copied ? 'Link copied.' : ''}
      </span>
      {failed && (
        <label className="by-hand">
          <span role="status">Copy it from here</span>
          <input ref={field} readOnly value={link} onFocus={(event) => event.target.select()} />
        </label>
      )}
    </>
  );
}
