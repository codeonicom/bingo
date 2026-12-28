// The controls above the list of games: what kind, how it ended, and against whom.
import type { Ref } from 'react';
import type { GamesFilter, OpponentSummary, SeatOutcome, TypeFilter } from '../shared/history';
import { opponentOption } from './history';

const TYPES: [TypeFilter | undefined, string][] = [
  [undefined, 'All'],
  ['people', 'People'],
  ['computer', 'Computer'],
];
const RESULTS: [SeatOutcome | undefined, string][] = [
  [undefined, 'All'],
  ['win', 'Won'],
  ['loss', 'Lost'],
  ['draw', 'Drawn'],
];

function Segmented<T extends string>({
  label,
  options,
  value,
  onPick,
  firstRef,
}: {
  label: string;
  options: [T | undefined, string][];
  value: T | undefined;
  onPick: (value: T | undefined) => void;
  firstRef?: Ref<HTMLButtonElement>;
}) {
  return (
    <div className="filter" role="group" aria-label={label}>
      <span className="filter-label" aria-hidden="true">
        {label}
      </span>
      <div className="segmented">
        {options.map(([option, text], i) => (
          <button
            key={text}
            ref={i === 0 ? firstRef : undefined}
            type="button"
            aria-pressed={option === value}
            onClick={() => onPick(option)}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

export function GameFilters({
  filter,
  opponents,
  onChange,
  onClear,
  firstRef,
}: {
  filter: GamesFilter;
  opponents: OpponentSummary[];
  onChange: (next: GamesFilter) => void;
  /** Given while there is something to clear. */
  onClear?: () => void;
  firstRef: Ref<HTMLButtonElement>;
}) {
  return (
    <form
      className="filters"
      role="search"
      aria-label="Filter your games"
      onSubmit={(event) => event.preventDefault()}
    >
      <Segmented
        label="Game"
        options={TYPES}
        firstRef={firstRef}
        value={filter.type}
        onPick={(type) => onChange({ ...filter, type })}
      />
      <Segmented
        label="Result"
        options={RESULTS}
        value={filter.result}
        onPick={(result) => onChange({ ...filter, result })}
      />
      {opponents.length > 0 && (
        <label className="filter">
          <span className="filter-label">Opponent</span>
          <select
            value={filter.vs ?? ''}
            onChange={(event) => onChange({ ...filter, vs: event.target.value || undefined })}
          >
            <option value="">Anyone</option>
            {opponents.map((o) => (
              <option key={o.key} value={o.key}>
                {opponentOption(o)}
              </option>
            ))}
          </select>
        </label>
      )}
      {onClear && (
        <button type="button" className="link-button" onClick={onClear}>
          Clear filters
        </button>
      )}
    </form>
  );
}
