// The two blocks of numbers a player's pages share: games against people, and against the computer.
import type { StatsLine } from '../shared/history';
import { percent } from './history';

function Block({ title, line }: { title: string; line: StatsLine }) {
  const rows: [string, string | number][] = [
    ['Played', line.played],
    ['Won', line.wins],
    ['Lost', line.losses],
    ['Drawn', line.draws],
    ['Win rate', percent(line.winRate)],
    ['Current streak', line.currentStreak],
    ['Best streak', line.bestStreak],
    ['Calls in a win', line.avgCallsInWin === null ? '–' : Math.round(line.avgCallsInWin)],
    ['Lost on the clock', line.lostOnClock],
  ];
  return (
    <section className="card" aria-label={title}>
      <h2>{title}</h2>
      {line.played === 0 ? (
        <p className="muted">No games yet.</p>
      ) : (
        <dl className="stats">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

export function StatsBlocks({ people, computer }: { people: StatsLine; computer: StatsLine }) {
  return (
    <>
      <Block title="Against people" line={people} />
      <Block title="Against the computer" line={computer} />
    </>
  );
}

/** The games abandoned in the last 30 days: the player's own count ("you"), or anyone's on a public profile. */
export const abandonedText = (count: number, own: boolean): string =>
  `Games ${own ? 'you' : 'this player'} abandoned in the last 30 days: ${count}`;

export function AbandonedLine({ count, own = false }: { count: number; own?: boolean }) {
  return <p className="muted abandons">{abandonedText(count, own)}</p>;
}
