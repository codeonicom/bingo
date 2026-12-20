import { expect, it } from 'vitest';
import { emptyReply, HOWS } from './boards-reply';
import { boardCount } from './rank';

it('has an empty index say so with every figure at zero and the possible boards exact', () => {
  const reply = emptyReply(5);
  expect(reply.possible).toBe('15511210043330985984000000');
  expect(reply.possible).toBe(boardCount(5).toString());
  for (const place of [reply.server, reply.browser]) {
    expect(place).toMatchObject({ seen: 0, distinct: 0, shapes: 0, played: 0, first: null });
    expect(Object.keys(place.how).sort()).toEqual([...HOWS].sort());
    expect(place.line).toEqual(new Array(100).fill(0));
  }
  expect(reply.lookup).toBeUndefined();
  // The two places are separate objects, so one can never be changed by writing to the other.
  expect(reply.server).not.toBe(reply.browser);
});
