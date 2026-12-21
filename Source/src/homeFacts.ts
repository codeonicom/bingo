// The facts for "Did you know?" on the home screen: a few from the board index's live figures when there are boards,
// then the comparisons, which are true of 25! whatever happens, so the card always has something true to say.
import type { BoardsReply } from '../shared/boards-reply';
import { SHOWN_SIZE } from '../shared/boards-reply';
import { grouped } from '../shared/figures';
import { milestones } from '../shared/progress';
import { boardCount } from '../shared/rank';
import { countWords, references, wordsOf } from '../shared/references';

/** The facts that are true whatever the index holds. */
export const steadyFacts = (): string[] => {
  const possible = boardCount(SHOWN_SIZE);
  return [
    `There are ${wordsOf(possible, 1n)} ways to fill a Bingo board. Every one has a number.`,
    ...references(possible).map((reference) => reference.text),
  ];
};

/** The facts from the index's figures, the newest news first; none when there is no reply or no board. */
export function liveFacts(reply: BoardsReply | null): string[] {
  if (!reply || reply.server.distinct <= 0) return [];
  const possible = BigInt(reply.possible);
  const different = BigInt(reply.server.distinct);
  const next = milestones(different, possible).find((step) => !step.reached);
  const facts = [
    `Bingo has dealt ${grouped(different)} different ${different === 1n ? 'board' : 'boards'} so far. About ${wordsOf(possible, 1n)} to go.`,
    `Think of any Bingo board. The chance it has ever been dealt here is about 1 in ${wordsOf(possible, different)}.`,
  ];
  if (next && next.name !== 'all')
    facts.push(
      `The next milestone is one board in every ${next.name}. ${countWords(next.need - different)} to go.`
    );
  return facts;
}
