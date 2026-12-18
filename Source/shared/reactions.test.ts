import { expect, it } from 'vitest';
import { isReaction, REACTIONS } from './reactions';

it('has sixteen reactions: eight emoticons and eight taunts', () => {
  expect(REACTIONS).toHaveLength(16);
  expect(REACTIONS.filter((reaction) => reaction.kind === 'emoticon')).toHaveLength(8);
  expect(REACTIONS.filter((reaction) => reaction.kind === 'taunt')).toHaveLength(8);
});

it('has an id, text and spoken name for each, and the ids are unique', () => {
  expect(new Set(REACTIONS.map((reaction) => reaction.id)).size).toBe(16);
  for (const reaction of REACTIONS)
    expect(reaction.id && reaction.text && reaction.label).toBeTruthy();
});

it('has the characters of the plan', () => {
  const text = (id: string) => REACTIONS.find((reaction) => reaction.id === id)!.text;
  expect(text('clap')).toBe('\u{1F44F}');
  expect(text('party')).toBe('\u{1F389}');
  expect(text('tick')).toBe('Tick tock...');
  expect(text('gg')).toBe('Good game!');
});

it('knows its own ids and nothing else', () => {
  for (const reaction of REACTIONS) expect(isReaction(reaction.id)).toBe(true);
  for (const id of [
    '',
    'nope',
    'toString',
    '__proto__',
    'constructor',
    'hasOwnProperty',
    7,
    null,
    undefined,
    {},
    ['clap'],
  ])
    expect(isReaction(id)).toBe(false);
});
