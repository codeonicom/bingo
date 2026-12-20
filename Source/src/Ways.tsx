// Quick or Build, shown directly under "Play a friend" on the front page: two pills in one row, the chosen one filled,
// and one short line saying what it means. Quick is the default (the page's own state), Build is one tap away.
import type { Fill } from '../shared/game';
import { SETUP_SECONDS } from '../shared/builder';

const WAYS: { fill: Fill; name: string; say: string }[] = [
  { fill: 'random', name: 'Quick', say: 'Boards are dealt and the game starts at once.' },
  {
    fill: 'manual',
    name: 'Build',
    say: `Each of you builds your board first: jumble it, pick a pattern or swap squares. ${SETUP_SECONDS} seconds.`,
  },
];

export function Ways({ fill, onChange }: { fill: Fill; onChange: (fill: Fill) => void }) {
  return (
    <>
      <div className="ways" role="radiogroup" aria-label="How the boards are made">
        {WAYS.map((way) => (
          <label key={way.fill} className={fill === way.fill ? 'on' : ''}>
            <input
              type="radio"
              name="fill"
              checked={fill === way.fill}
              onChange={() => onChange(way.fill)}
            />
            {way.name}
          </label>
        ))}
      </div>
      <p className="muted ways-say">{WAYS.find((way) => way.fill === fill)!.say}</p>
    </>
  );
}
