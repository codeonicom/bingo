import { describe, expect, it } from 'vitest';
import { clockText, playerLabel } from './labels';

describe('playerLabel', () => {
  it('marks guests and shows usernames', () => {
    expect(playerLabel({ name: 'Ann', account: { kind: 'full', handle: 'ann' } })).toBe('Ann @ann');
    expect(playerLabel({ name: 'Bob', account: { kind: 'guest', handle: null } })).toBe('Bob (guest)');
    expect(playerLabel({ name: 'Cat', account: null })).toBe('Cat');
  });
  it('shows just the name for a full account that has no username yet', () => {
    expect(playerLabel({ name: 'Dee', account: { kind: 'full', handle: null } })).toBe('Dee');
  });
});

describe('clockText', () => {
  it('writes a minute or more as m:ss and less as seconds', () => {
    expect(clockText(0)).toBe('0s');
    expect(clockText(27)).toBe('27s');
    expect(clockText(59)).toBe('59s');
    expect(clockText(60)).toBe('1:00');
    expect(clockText(92)).toBe('1:32');
    expect(clockText(120)).toBe('2:00');
  });
});
