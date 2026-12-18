import { describe, expect, it } from 'vitest';
import { isValidBoard, outcome } from '../shared/rules';
import { DEMO_N, DEMO_WORD, demoGame, demoStart, linesAfter } from './demoGame';

describe('the example game on the home page', () => {
  const { you, them, calls } = demoGame;
  const scores = (count: number): [number, number] => [
    linesAfter(you, count),
    linesAfter(them, count),
  ];

  it('is played on two valid boards', () => {
    expect(isValidBoard(you, DEMO_N)).toBe(true);
    expect(isValidBoard(them, DEMO_N)).toBe(true);
  });

  it('calls only numbers that are on the boards, each once', () => {
    expect(new Set(calls).size).toBe(calls.length);
    for (const number of calls) expect(you).toContain(number);
  });

  it('is not over until the last call, which you win with', () => {
    for (let count = 0; count < calls.length; count++)
      expect(outcome(scores(count), DEMO_N)).toBeNull();
    expect(outcome(scores(calls.length), DEMO_N)).toEqual({ winner: 0, reason: 'win' });
    expect(DEMO_WORD).toHaveLength(DEMO_N);
  });

  it('starts with you and has the players take turns, so the last call is yours', () => {
    expect(calls.length % 2).toBe(1);
  });

  it('finishes your first line on the call after the page opens, with none done before', () => {
    const start = demoStart();
    expect(linesAfter(you, start)).toBe(0);
    expect(linesAfter(you, start + 1)).toBe(1);
  });
});
