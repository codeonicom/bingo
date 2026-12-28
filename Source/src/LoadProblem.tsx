// What a page says when it could not get what it shows, with a way to ask again.
import type { ReactNode } from 'react';

export function LoadProblem({
  children,
  onRetry,
  className,
}: {
  children: ReactNode;
  onRetry: () => void;
  className?: string;
}) {
  return (
    <div className={'actions' + (className ? ' ' + className : '')}>
      <p className="problem" role="alert">
        {children}
      </p>
      <button type="button" className="button" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}
