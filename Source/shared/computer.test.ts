import { describe, expect, it } from 'vitest';
import { computerPick } from './computer';

const inOrder = Array.from({ length: 25 }, (_, index) => index + 1);

describe('the computer choosing a number', () => {
  it('finishes a line that needs one more number', () => {
    expect(computerPick(inOrder, [1, 2, 3, 4], 5)).toBe(5);
  });

  it('never picks a number that has been called', () => {
    const called = inOrder.filter((number) => number !== 13);
    expect(computerPick(inOrder, called, 5)).toBe(13);
  });

  it('picks among equally good numbers at random', () => {
    const first = computerPick(inOrder, [], 5, () => 0);
    const last = computerPick(inOrder, [], 5, () => 0.999);
    expect(first).not.toBe(last);
  });
});
