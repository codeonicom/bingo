// The board index page in each of its states, drawn to static markup with fixed properties: an empty index, one with data
// (with and without a full day of it), a lookup that is dealt, undealt, still asking, failed or refused, and the last board.
// Nothing here runs an effect or a click. Markup that holds a drawn board is checked for its words, not pinned, because
// its drawing coordinates are unrounded numbers.
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { type BoardsReply, emptyReply } from '../shared/boards-reply';
import { boardCount } from '../shared/rank';
import { BoardsView } from './BoardsPage';
import { rowsText } from './BoardsPatterns';
import type { Theme } from './look';

const look = vi.hoisted(() => ({ theme: 'paper' as Theme }));
vi.mock('./look', async (original) => ({
  ...(await original<typeof import('./look')>()),
  useLook: () => ({ theme: look.theme, mode: 'light' }),
}));

const DAY = 86_400_000;
const FIRST = Date.UTC(2026, 11, 21);
const ALL = '15,511,210,043,330,985,984,000,000';
const ZERO = '0'.repeat(26);

const view = (
  props: Partial<{
    reply: BoardsReply | null;
    failed: boolean;
    rank: string | null;
    now: number;
    last: bigint | null;
    sample: bigint;
  }> = {}
) =>
  renderToStaticMarkup(
    h(BoardsView, {
      reply: emptyReply(5),
      failed: false,
      rank: null,
      now: FIRST,
      last: null,
      sample: 7n,
      onRetry: () => {},
      ...props,
    })
  );
/** What a person reads: the markup without its tags. */
const read = (html: string) => html.replace(/<[^>]*>/g, '').replace(/&#x27;/g, "'");

const withData = (): BoardsReply => {
  const reply = emptyReply(5);
  reply.server = {
    ...reply.server,
    seen: 1500,
    distinct: 1000,
    shapes: 990,
    played: 40,
    first: { rank: ZERO, at: FIRST },
  };
  reply.server.line[0] = 3;
  reply.server.line[50] = 9;
  // The computer's boards are kept apart and are never in the server's figures.
  reply.browser = { ...reply.browser, seen: 777, distinct: 777, shapes: 777 };
  return reply;
};

describe('an empty index', () => {
  const html = view();
  const text = read(html);
  it('says 0 of all the boards, with a straight face', () => {
    expect(text).toContain('The board index');
    expect(text).toContain(
      'Different boards dealt so far0out of15.5 septillionboards there could be'
    );
    expect(text).toContain('No boards yet.');
  });
  it('writes all 26 digits of the boards there could be once, under the exact numbers', () => {
    expect(text.split(ALL)).toHaveLength(2);
    expect(text.indexOf(ALL)).toBeGreaterThan(text.indexOf('The exact numbers'));
  });
  it('has a bar with a text equivalent, empty, and a share of 0', () => {
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="0"');
    expect(html).toContain(`aria-valuetext="0 percent done: 0 of 15.5 septillion boards"`);
    expect(html).toContain('style="width:0%"');
    expect(text).toContain('Done0 %');
    expect(text).not.toContain('Done, about');
  });
  it('stretches one board to the Sun, as there is no orange part yet', () => {
    expect(text).toContain(
      'Stretch this bar from here to the Sun and one board would be about 11,000 times smaller than one hydrogen atom.'
    );
  });
  it('says the end has not started, and puts the first milestone at 16 boards', () => {
    expect(text).toContain('NeverIt has not started. That is one way never to finish.');
    expect(text).toContain('1 in every septillion16 boards16 to go');
  });
  it('hides the number line and the first board, and says nothing is NaN', () => {
    expect(text).not.toContain('Where the boards fall');
    expect(text).not.toContain('The first board');
    expect(text).not.toMatch(/NaN|Infinity|undefined/);
  });
  it('shows the count with its zeros and the explanation of a shape', () => {
    expect(text).toContain('Boards dealt by this server0');
    expect(text).toContain('Different shapes0');
    expect(text).toContain('32 versions of each.');
    expect(text).toContain('25! = 25 × 24 × 23 × … × 2 × 1');
  });
  it('offers the lookup below, with the first and last boards a click away', () => {
    expect(text).toContain('Look up a board');
    expect(html).toContain('href="/boards/0"');
    expect(html).toContain('href="/boards/15511210043330985983999999"');
    expect(text.indexOf('Look up a board')).toBeGreaterThan(text.indexOf('The count'));
  });
});

describe('an index with boards', () => {
  const text = read(view({ reply: withData(), now: FIRST + 1.5 * DAY }));
  it('shows the server figures, and the computer ones only in a section of their own', () => {
    expect(text).toContain('Boards dealt by this server1,500');
    expect(text).toContain('Different boards1,000');
    expect(text).toContain('Different shapes990');
    const [server, computer] = text.split('From games against the computer');
    expect(server).not.toContain('777');
    expect(computer).toContain('Boards reported777');
  });
  it('writes the share with every zero, marked as about, and the bar to scale', () => {
    expect(text).toContain('Done, about0.00000000000000000000645 %');
    expect(text).toContain('The bar is to scale.');
    expect(read(view({ reply: withData() }))).toContain('Different boards dealt so far1,000out of');
    expect(text).toContain(
      'the orange part would be about 11 times smaller than one hydrogen atom.'
    );
  });
  it('gives the year it is done once there is a full day, set against the universe', () => {
    expect(text).toContain('When will it be done?');
    // 58 × 25! × 1.5 days / 1,000 boards, in years, from 2026
    expect(text).toContain('the last board turns up in about the year3.69 sextillion');
    expect(text).toContain('about 667 new boards a day, over 1.5 days.');
    expect(text).toContain('times the age of the universe from now.');
    expect(text).toContain('about 58 times longer. If no board ever came up twice');
  });
  it('gives no estimate before a full day', () => {
    expect(read(view({ reply: withData(), now: FIRST + DAY - 1 }))).toContain(
      'Ask tomorrowThe estimate needs a full day of boards.'
    );
  });
  it('marks the milestones reached and says how far the next one is', () => {
    expect(text).toContain('1 in every septillion16 boardsReached');
    expect(text).toContain('1 in every sextillion15,512 boards14,512 to go');
    expect(text).toContain('1 in every quintillion15.5 million boardsNot yet');
  });
  it('picks a board at random and gives the chance it was dealt', () => {
    expect(text).toContain('A board picked at random');
    expect(text).toContain('Board no. 7.');
    expect(text).toContain('It sits right at the start from the first board to the last.');
    expect(text).toContain('The chance it has ever been dealt here: about 1 in 15.5 sextillion.');
  });
  it('draws the number line, described in words', () => {
    const html = view({ reply: withData() });
    expect(read(html)).toContain('Where the boards fall');
    expect(html).toContain(
      'aria-label="Boards dealt by chance, in 100 equal parts of the range from board 0 to the last board. 12 boards fall in 2 of the 100 parts. The busiest part holds 9."'
    );
    expect(html.match(/<span class="on"/g)).toHaveLength(2);
    expect(read(html)).toContain('Board 0The last board');
  });
  it('shows the first board with its day', () => {
    const text = read(view({ reply: withData() }));
    expect(text).toContain('The first board');
    expect(text).toContain('Board no. 0, first dealt on 21 December 2026.');
  });
  it('wraps a number only between its groups of three', () => {
    const html = view({ reply: withData() });
    expect(html).toContain('<span class="grp">15,</span><wbr/>');
    // The last group has nothing after it that could break, so a full stop never ends up alone on a line.
    expect(html).toContain('<span class="grp">000</span></span>');
    expect(html).not.toContain('<span class="grp">000</span><wbr/></span>');
  });
});

describe('repeats', () => {
  const withRepeats = (): BoardsReply => {
    const reply = withData();
    reply.server.how = { dealt: 900, jumbled: 400, pattern: 150, edited: 40, placed: 10 };
    return reply;
  };
  const text = read(view({ reply: withRepeats(), now: FIRST + 1.5 * DAY }));
  it('counts the boards that came up again, and the turned or mirrored copies, from the totals', () => {
    expect(text).toContain('Repeats');
    expect(text).toContain('Times a board came up again500');
    expect(text).toContain('Turned or mirrored copies10');
  });
  it('says dryly that chance does not repeat and what it would take, with the server\u2019s own count', () => {
    expect(text).toContain(
      'Nobody should see a board twice by chance. An even chance of one repeat takes about 4.64 trillion random boards, and this server has dealt 1,300 by chance.'
    );
    expect(text).toContain(
      'Every repeat here was somebody\u2019s choice: a pattern, or a board built by hand.'
    );
  });
  it('says so when there is none, and is not there before the first board', () => {
    const none = withData();
    none.server = { ...none.server, seen: 4, distinct: 4, shapes: 4 };
    expect(read(view({ reply: none }))).toContain('So far, nobody has.');
    expect(read(view())).not.toContain('Repeats');
  });
});

describe('the named patterns', () => {
  const reply = withData();
  reply.server.patterns = { snake: 40, typewriter: 7, countdown: 7, rainfall: 2 };
  const html = view({ reply });
  const text = read(html);
  it('lists all nine, the most used first and equal ones in the order the builder shows them', () => {
    const order = [
      ...text.matchAll(
        /(Typewriter|Countdown|Snake|Rainfall|Whirlpool|Big Bang|Staircase|Abracadabra|Gallop)(\d+)/g
      ),
    ].map((found) => found[1] + ' ' + found[2]);
    expect(order).toEqual([
      'Snake 40',
      'Typewriter 7',
      'Countdown 7',
      'Rainfall 2',
      'Whirlpool 0',
      'Big Bang 0',
      'Staircase 0',
      'Abracadabra 0',
      'Gallop 0',
    ]);
  });
  it('says how many of the boards dealt were one, and that three are one shape', () => {
    expect(text).toContain('Nine boards have names. 56 of the 1,500 dealt were one of them.');
    expect(text).toContain('Typewriter, Countdown and Rainfall are one shape');
  });
  it('is a list a screen reader can read, with each count said as boards', () => {
    expect(html).toContain(
      '<ol class="pattern-cards" aria-label="Boards that were exactly each named pattern, most used first">'
    );
    expect(text).toContain('Snake40 boards');
    expect(text).toContain('Whirlpool0 boards');
  });
  it('is nine buttons, each closed until its preview is asked for', () => {
    expect(html.match(/<button type="button" class="face" aria-expanded="false"/g)).toHaveLength(9);
    expect(html).not.toContain('pattern-pop');
    expect(html).not.toContain('aria-controls');
  });
  it('writes a board for a screen reader row by row', () => {
    expect(rowsText([1, 2, 3, 4, 5, 6, 7, 8, 9], 3)).toBe(
      'Row 1: 1, 2, 3. Row 2: 4, 5, 6. Row 3: 7, 8, 9.'
    );
  });
  it('is left out before the first board', () => {
    expect(read(view())).not.toContain('Named patterns');
  });
});

describe('the games against the computer', () => {
  it('are shown apart, with what is and is not counted, and never in the server figures', () => {
    const reply = withData();
    reply.browser = {
      ...reply.browser,
      seen: 30,
      distinct: 28,
      shapes: 27,
      patterns: { snake: 3, gallop: 1 },
    };
    const text = read(view({ reply }));
    expect(text).toContain('From games against the computer');
    expect(text).toContain('counted apart and never added to the figures above');
    expect(text).toContain('limited to 60 an hour');
    expect(text).toContain('Boards reported30');
    expect(text).toContain('Different boards28');
    expect(text).toContain('Different shapes27');
    expect(text).toContain('Times a board came up again2');
    expect(text).toContain('Boards that were a named pattern4');
    // The server's own figures are the same as without any computer boards.
    expect(text).toContain('Boards dealt by this server1,500');
    expect(text).toContain('Times a board came up again500');
  });
  it('say none yet on an empty index, which is the only place it says so', () => {
    expect(read(view())).toContain('None yet.');
    expect(read(view({ reply: withData() }))).toContain('Boards reported777');
  });
});

describe('a lookup', () => {
  const lookup = (serverTimes: number, browserTimes = 0, shapeSeen = 0) => ({
    rank: ZERO,
    serverTimes,
    browserTimes,
    firstDay: serverTimes + browserTimes > 0 ? '2026-12-21' : null,
    shapeSeen,
  });
  const found = (extra: Partial<BoardsReply>) => ({ ...withData(), ...extra });

  it('shows a dealt board with its name, number, shape and first day, above the totals', () => {
    const text = read(view({ reply: found({ lookup: lookup(3, 0, 2) }), rank: '0' }));
    expect(text).toContain('Board no. 0');
    expect(text).toContain('This is the Typewriter board.');
    expect(text).toContain('Dealt by this server 3 times. First seen on 21 December 2026.');
    expect(text).toContain(
      'Shape no. 0, shared by 32 boards on 5 by 5. 2 of them have been dealt.'
    );
    expect(text.indexOf('Board no. 0')).toBeLessThan(text.indexOf('The count'));
  });
  it("draws the board with the game's board", () => {
    const html = view({ reply: found({ lookup: lookup(1) }), rank: '0' });
    expect(html).toContain('<div class="sq">25</div>');
    expect(html).toContain('class="grid"');
  });
  it('says plainly that an unseen board has not been dealt', () => {
    const text = read(view({ reply: found({ lookup: lookup(0) }), rank: '0' }));
    expect(text).toContain('Not dealt yet. Almost none have been.');
    expect(text).toContain('None of them has been dealt.');
  });
  it('keeps the computer apart in the words about a board', () => {
    const text = read(view({ reply: found({ lookup: lookup(1, 2) }), rank: '0' }));
    expect(text).toContain(
      'Dealt by this server once. Games against the computer reported it twice.'
    );
    const only = read(view({ reply: found({ lookup: lookup(0, 1) }), rank: '0' }));
    expect(only).toContain(
      'Never dealt by this server. Games against the computer reported it once.'
    );
  });
  it('has a name only for a pattern, and the last board is the Countdown', () => {
    const last = (boardCount(5) - 1n).toString();
    const reply = found({ lookup: { ...lookup(0), rank: last } });
    expect(read(view({ reply, rank: last }))).toContain('This is the Countdown board.');
    const other = read(
      view({ reply: found({ lookup: { ...lookup(0), rank: '0'.repeat(25) + '7' } }), rank: '7' })
    );
    expect(other).not.toContain('This is the');
    expect(other).toContain('Board no. 7');
  });
  it('reads the number with commas, spaces and leading zeros', () => {
    expect(read(view({ reply: found({ lookup: lookup(0) }), rank: '000' }))).toContain(
      'Board no. 0'
    );
    expect(read(view({ reply: null, rank: '1,000 000' }))).toContain('Board no. 1,000,000');
  });
  it('shows the board at once while the index is asked, and when it cannot be reached', () => {
    const asking = read(view({ reply: null, rank: '0' }));
    expect(asking).toContain('Board no. 0');
    expect(asking).toContain('Asking the index…');
    expect(asking).toContain('Loading…');
    const failed = view({ reply: null, failed: true, rank: '0' });
    expect(read(failed)).toContain('Board no. 0');
    expect(read(failed)).toContain('The index could not be reached to say whether it was dealt.');
    expect(failed).toContain('role="alert"');
    expect(read(failed)).not.toContain('Loading…');
  });
  it('is kind about a number that is not a board, and useful', () => {
    const say = (rank: string) => read(view({ reply: withData(), rank }));
    expect(say('15511210043330985984000000')).toContain(
      'That is past the last board. There are 15.5 septillion boards, numbered 0 to 15,511,210,043,330,985,983,999,999.'
    );
    expect(say('abc')).toContain('That is not a number. Digits only; commas and spaces are fine.');
    expect(say('-4')).toContain('Boards start at 0, so there is nothing below it.');
    expect(say('2.5')).toContain('Boards come whole. Try a number without a decimal point.');
    // The page is still there under the message.
    expect(say('abc')).toContain('The count');
    expect(say('abc')).not.toContain('Shape no.');
  });
  it('keeps what was typed in the box', () => {
    expect(view({ reply: withData(), rank: '1,000' })).toContain('value="1,000"');
  });
});

describe('the last board this browser played', () => {
  it('is shown with its number when there is one, and left out when there is not', () => {
    const last = boardCount(5) - 1n;
    const html = view({ reply: withData(), last });
    expect(read(html)).toContain(
      `Your last board was no. ${ALL.replace('984,000,000', '983,999,999')}.`
    );
    expect(read(html)).toContain('It sits about 99% of the way from the first board to the last.');
    expect(read(html)).toContain('The chance of being dealt it again: 1 in 15.5 septillion.');
    expect(html).toContain('href="/boards/15511210043330985983999999"');
    expect(read(view({ reply: withData() }))).not.toContain('Your last board');
  });
});

describe('before the index answers', () => {
  it('says loading, and the page that could not be had says so kindly', () => {
    expect(read(view({ reply: null }))).toContain('Loading…');
    const failed = view({ reply: null, failed: true });
    expect(read(failed)).toContain('The index could not be reached just now.');
    expect(failed).toContain('role="alert"');
  });
  it('still shows what 15.5 septillion is like, which needs no figures from the index', () => {
    const text = read(view({ reply: null, failed: true }));
    expect(text).toContain('How big is 15.5 septillion?');
    expect(text).toContain('Put another way');
  });
});

describe('what 15.5 septillion is like', () => {
  const html = view();
  const text = read(html);
  it('climbs from a thousand to a septillion, with how long counting takes', () => {
    expect(text).toContain('A thousand is a thousand ones. Each dot is one.');
    expect(text).toContain('A million1 and 6 zerosCounting to it: 11.6 days');
    expect(text).toContain('A septillion1 and 24 zerosCounting to it: 31.7 quadrillion years');
    expect(text).toContain(
      '15.5 septillion boards15.5 times a septillionCounting to it: 492 quadrillion years'
    );
    expect(html).toContain('Zoom out a thousand times');
  });
  it('sets it beside ten things, each with its sum a tap away, and estimates marked', () => {
    expect(html.match(/class="card reference /g)).toHaveLength(10);
    expect(text).toContain('1.89 quadrillion boards for every person on Earth');
    expect(text).toContain('The sum, from an estimate');
  });
  it('has the machine dealing a million a second as a still sum when it cannot move', () => {
    expect(text).toContain('Dealt in the first minute60,000,000');
    expect(text).toContain('Time it needsabout 492 billion years');
  });
  it('offers a zoom on the bar, starting to scale', () => {
    expect(text).toContain('The bar is to scale.Zoom in a thousand times');
  });
});
