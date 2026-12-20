// A board drawn as the game draws it, on its sheet in the player's theme, with no calls on it.
import type { Board as Numbers } from '../shared/rules';
import { Board } from './Board';
import { Themed } from './themes/Themed';

export function BoardPicture({ board, caption }: { board: Numbers; caption: string }) {
  const n = Math.round(Math.sqrt(board.length));
  return (
    <figure className="specimen">
      <Themed className="sheet">
        <Board n={n} board={board} calls={[]} picture />
      </Themed>
      <figcaption className="sr">{caption}</figcaption>
    </figure>
  );
}
