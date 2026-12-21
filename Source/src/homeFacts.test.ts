// "Did you know?" on the home screen: true facts when the index cannot be reached or holds nothing, and facts from its
// figures when it has boards.
import { describe, expect, it } from 'vitest';
import { emptyReply } from '../shared/boards-reply';
import { liveFacts, steadyFacts } from './homeFacts';

const withBoards = (distinct: number) => {
  const reply = emptyReply(5);
  reply.server = { ...reply.server, seen: distinct, distinct, shapes: distinct };
  return reply;
};

describe('the facts that are always true', () => {
  it('say how many boards there are in words, never in 26 digits, and set it beside things', () => {
    const facts = steadyFacts();
    expect(facts[0]).toBe(
      'There are 15.5 septillion ways to fill a Bingo board. Every one has a number.'
    );
    expect(facts).toHaveLength(11);
    expect(facts.join(' ')).not.toContain('15,511,210');
    expect(facts).toContain(
      'Share them out and each of the 8.2 billion people on Earth gets about 1.89 quadrillion boards.'
    );
  });
});

describe('the facts from the index', () => {
  it('are none when the index could not be had, or holds no board', () => {
    expect(liveFacts(null)).toEqual([]);
    expect(liveFacts(emptyReply(5))).toEqual([]);
  });
  it('count one board as one board', () => {
    expect(liveFacts(withBoards(1))[0]).toBe(
      'Bingo has dealt 1 different board so far. About 15.5 septillion to go.'
    );
  });
  it('give the count, the chance a board was dealt and the next milestone', () => {
    expect(liveFacts(withBoards(1000))).toEqual([
      'Bingo has dealt 1,000 different boards so far. About 15.5 septillion to go.',
      'Think of any Bingo board. The chance it has ever been dealt here is about 1 in 15.5 sextillion.',
      'The next milestone is one board in every sextillion. 14,512 to go.',
    ]);
  });
});
