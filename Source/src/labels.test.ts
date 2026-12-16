import { describe, expect, it } from 'vitest';
import { playerLabel } from './labels';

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
