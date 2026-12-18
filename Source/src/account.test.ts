import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  accountLink,
  accountsAddress,
  forgetTickets,
  getTicket,
  joinMessage,
  nextKnown,
  noticeKind,
  onAccountChange,
  ticketStillGood,
} from './account';

const ANN = { id: 'a1', kind: 'guest' as const, name: 'Ann', handle: null };
const okReply = (
  account: object | null = ANN,
  ticket: string | null = 'tkt',
  expires: number | null = 600_000
) => new Response(JSON.stringify({ ticket, expires, account }), { status: 200 });
const errorReply = (status: number) => new Response(JSON.stringify({ error: 'no' }), { status });
const deps = (fetch: typeof globalThis.fetch, now = () => 0) => ({
  fetch,
  address: 'https://accounts.example',
  now,
  timeoutMs: 50,
});

beforeEach(() => forgetTickets());

describe('addresses and links', () => {
  it('finds the CodeOni Passport for the live game and local runs only', () => {
    expect(accountsAddress('bingo.codeoni.com')).toBe('https://passport.codeoni.com');
    expect(accountsAddress('127.0.0.1')).toBe('http://127.0.0.1:8789');
    expect(accountsAddress('localhost')).toBe('http://localhost:8789');
    expect(accountsAddress('abc-bingo.someone.workers.dev')).toBeNull();
  });
  it('reuses a ticket until a minute before it runs out', () => {
    const reply = { ticket: 't', expires: 600_000, account: null };
    expect(ticketStillGood(reply, 539_999)).toBe(true);
    expect(ticketStillGood(reply, 540_000)).toBe(false);
    expect(ticketStillGood({ ticket: null, expires: null, account: null }, 0)).toBe(false);
    expect(ticketStillGood(null, 0)).toBe(false);
  });
  it('builds links that bring the player back', () =>
    expect(
      accountLink('https://passport.codeoni.com', 'sign-in', 'https://bingo.codeoni.com/r/abc234')
    ).toBe(
      'https://passport.codeoni.com/sign-in?return=https%3A%2F%2Fbingo.codeoni.com%2Fr%2Fabc234'
    ));
});

describe('getTicket', () => {
  it('asks with the cookie and only the content-type header', async () => {
    const fetch = vi.fn(async () => okReply());
    const reply = await getTicket(true, 'Ann', deps(fetch));
    expect(reply).toEqual({ ticket: 'tkt', expires: 600_000, account: ANN });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://accounts.example/api/ticket');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(init.body as string)).toEqual({ aud: 'bingo', create: true, name: 'Ann' });
  });

  it('reuses a good ticket instead of asking again', async () => {
    const fetch = vi.fn(async () => okReply());
    await getTicket(true, 'Ann', deps(fetch));
    await getTicket(true, 'Ann', deps(fetch));
    await getTicket(false, undefined, deps(fetch));
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('asks again once the ticket is within a minute of running out', async () => {
    const fetch = vi.fn(async () => okReply());
    await getTicket(
      true,
      'Ann',
      deps(fetch, () => 0)
    );
    await getTicket(
      true,
      'Ann',
      deps(fetch, () => 540_000)
    );
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('asks again when a guest has been given a new name', async () => {
    const fetch = vi.fn(async () => okReply());
    await getTicket(true, 'Ann', deps(fetch));
    await getTicket(true, 'Bea', deps(fetch));
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('remembers "no one" for a look, but not when a game needs a guest made', async () => {
    const fetch = vi.fn(async () => okReply(null, null, null));
    await getTicket(false, undefined, deps(fetch));
    await getTicket(false, undefined, deps(fetch));
    expect(fetch).toHaveBeenCalledTimes(1);
    await getTicket(true, 'Ann', deps(fetch));
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('is null with no CodeOni Passport here, without asking', async () => {
    const fetch = vi.fn();
    expect(await getTicket(true, 'Ann', { ...deps(fetch), address: null })).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('is null when the service cannot be reached, a limit is hit, or it fails, and does not hammer it', async () => {
    for (const make of [
      () => Promise.reject(new TypeError('blocked')),
      async () => errorReply(429),
      async () => errorReply(500),
      async () => new Response('<html>', { status: 200 }),
    ]) {
      forgetTickets();
      const fetch = vi.fn(make);
      expect(
        await getTicket(
          true,
          'Ann',
          deps(fetch, () => 0)
        )
      ).toBeNull();
      expect(
        await getTicket(
          true,
          'Ann',
          deps(fetch, () => 29_999)
        )
      ).toBeNull();
      expect(fetch).toHaveBeenCalledTimes(1);
      await getTicket(
        true,
        'Ann',
        deps(fetch, () => 30_000)
      );
      expect(fetch).toHaveBeenCalledTimes(2);
    }
  });

  it('gives up on a slow service after the timeout', async () => {
    const fetch = vi.fn(
      (_url: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) =>
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError'))
          )
        )
    );
    expect(
      await getTicket(true, 'Ann', deps(fetch as unknown as typeof globalThis.fetch))
    ).toBeNull();
  });

  it('treats a banned account as its own case, also remembered for 30 seconds', async () => {
    const fetch = vi.fn(async () => errorReply(403));
    expect(
      await getTicket(
        true,
        'Ann',
        deps(fetch, () => 0)
      )
    ).toEqual({ banned: true });
    expect(
      await getTicket(
        true,
        'Ann',
        deps(fetch, () => 10_000)
      )
    ).toEqual({ banned: true });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('asks once when two callers ask at the same moment', async () => {
    const fetch = vi.fn(async () => okReply());
    const [a, b] = await Promise.all([
      getTicket(true, 'Ann', deps(fetch)),
      getTicket(true, 'Ann', deps(fetch)),
    ]);
    expect(a).toEqual(b);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('tells listeners after every result, until they stop listening', async () => {
    const heard: unknown[] = [];
    const stop = onAccountChange((reply) => heard.push(reply));
    const fetch = vi.fn(async () => okReply());
    await getTicket(true, 'Ann', deps(fetch));
    await getTicket(true, 'Ann', deps(fetch));
    expect(heard).toHaveLength(2);
    stop();
    await getTicket(true, 'Ann', deps(fetch));
    expect(heard).toHaveLength(2);
  });
});

describe('nextKnown', () => {
  const full = {
    ticket: 't',
    expires: 1,
    account: { id: 'f', kind: 'full' as const, name: 'Fay', handle: 'fay' },
  };
  const guest = { ticket: 't', expires: 1, account: ANN };
  const noOne = { ticket: null, expires: null, account: null };
  it('keeps a known account when the service cannot be reached just now', () => {
    expect(nextKnown(full, null)).toBe(full);
    expect(nextKnown({ banned: true }, null)).toEqual({ banned: true });
  });
  it('takes a real "no one" reply', () => expect(nextKnown(full, noOne)).toBe(noOne));
  it('takes a failure when nothing was known', () => expect(nextKnown(null, null)).toBeNull());
  it('takes a new account over an old one', () => expect(nextKnown(guest, full)).toBe(full));
});

describe('noticeKind', () => {
  const seated = { kind: 'full' as const, handle: 'ann' };
  it('says nothing in a game that is never recorded (against the computer), even with a service and no seat account', () =>
    expect(noticeKind({ expected: false, seatAccount: null, banned: false }, 'https://a')).toBe(
      'none'
    ));
  it('says nothing where there is no CodeOni Passport', () =>
    expect(noticeKind({ expected: true, seatAccount: null, banned: false }, null)).toBe('none'));
  it('says nothing when the seat has an account, even after a failed reconnect', () =>
    expect(noticeKind({ expected: true, seatAccount: seated, banned: false }, 'https://a')).toBe(
      'none'
    ));
  it('says the service was not reached when the seat has no account and a service exists', () =>
    expect(noticeKind({ expected: true, seatAccount: null, banned: false }, 'https://a')).toBe(
      'unreached'
    ));
  it('says the account cannot be used when banned', () =>
    expect(noticeKind({ expected: true, seatAccount: null, banned: true }, 'https://a')).toBe(
      'banned'
    ));
});

describe('joinMessage', () => {
  const account = { id: 'a1', kind: 'full' as const, name: 'Ann', handle: 'ann' };
  it('has no ticket key when unreachable, nobody, or banned', () => {
    for (const reply of [
      null,
      { ticket: null, expires: null, account: null },
      { banned: true as const },
    ]) {
      const message = joinMessage('Ann', 's', reply);
      expect(message).toEqual({ type: 'join', name: 'Ann', secret: 's' });
      expect('ticket' in message).toBe(false);
    }
  });
  it('carries the ticket when there is one', () =>
    expect(joinMessage('Ann', 's', { ticket: 'tkt', expires: 1, account })).toEqual({
      type: 'join',
      name: 'Ann',
      secret: 's',
      ticket: 'tkt',
    }));
});
