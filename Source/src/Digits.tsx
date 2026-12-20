// A big number written in groups of three, which wrap between groups and never inside one, so a 26-digit
// number on a phone folds onto two or three lines instead of running off the screen.
import { Fragment } from 'react';
import { grouped } from '../shared/figures';

export function Digits({ value }: { value: bigint | number | string }) {
  const groups = grouped(typeof value === 'string' ? value : value.toString()).split(',');
  return (
    <span className="digits">
      {groups.map((group, index) => (
        <Fragment key={index}>
          <span className="grp">{index < groups.length - 1 ? group + ',' : group}</span>
          {index < groups.length - 1 && <wbr />}
        </Fragment>
      ))}
    </span>
  );
}
