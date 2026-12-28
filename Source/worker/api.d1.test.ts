import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { realGame } from '../shared/computer.test-helpers';
import { computerReportFor } from '../shared/computer-report';
import type { GamesPage, MeReply, ProfileReply } from '../shared/history';
import type { PlayerAccount } from '../shared/game';
import { writeAbandon } from './abandons-db';
import { forgetAccount, mergeAccount } from './accounts-db';
import worker, { type Env } from './index';
import type { GameRecord } from './record';
import { seePlayer } from './history-db';
import { writeRecord } from './records-db';
import { signTicket } from './test-tickets';

const T = 2_000_000_000_000;
const db = env.DB!;
const board = Array.from({ length: 25 }, (_, i) => i + 1);

const get = (
  path: string,
  ticket?: string,
  host = 'http://127.0.0.1:8788',
  headers: Record<string, string> = {},
  e: Env = env as unknown as Env
) =>
  worker.fetch(
    new Request(host + path, {
      headers: { ...(ticket ? { Authorization: 'Bearer ' + ticket } : {}), ...headers },
    }),
    e
  );

type Who = { id: string; kind: 'guest' | 'full'; name: string; handle?: string | null } | null;
let n = 0;
/** One game between two people; `winner` is 0, 1 or null for a draw. */
async function play(
  a: Who,
  b: Who,
  o: {
    winner?: 0 | 1 | null;
    at?: number;
    reason?: GameRecord['reason'];
    mode?: GameRecord['mode'];
    calls?: number;
    moves?: GameRecord['moves'];
  } = {}
) {
  const winner = o.winner === undefined ? 0 : o.winner;
  const seat = (w: Who, i: 0 | 1) => ({
    account: w
      ? ({ id: w.id, kind: w.kind, handle: w.handle ?? null } satisfies PlayerAccount)
      : null,
    name: w?.name ?? 'Computer',
    outcome:
      o.reason === 'abandoned'
        ? ('abandoned' as const)
        : winner === null
          ? ('draw' as const)
          : winner === i
            ? ('win' as const)
            : ('loss' as const),
    board,
  });
  const record: GameRecord = {
    id: 'api-' + n++ + '-' + crypto.randomUUID(),
    startedAt: (o.at ?? T) - 100,
    finishedAt: o.at ?? T,
    mode: o.mode ?? 'link',
    word: 'BINGO',
    fill: 'random',
    reason: o.reason ?? (winner === null ? 'draw' : 'win'),
    winnerSeat: winner,
    called: Array.from({ length: o.calls ?? 12 }, (_, i) => i + 1),
    seats: [seat(a, 0), seat(b, 1)],
    moves: o.moves,
  };
  await writeRecord(db, record);
}

const ann = { id: 'api-ann', kind: 'full', name: 'Ann', handle: 'api_ann' } as const;
const bob = { id: 'api-bob', kind: 'guest', name: 'Bob' } as const;

describe('the player is the ticket', () => {
  it('wants a ticket for your own page, and refuses the development key on the live address', async () => {
    expect((await get('/api/me')).status).toBe(401);
    const ticket = await signTicket({
      sub: 'api-ann',
      kind: 'full',
      name: 'Ann',
      handle: 'api_ann',
    });
    expect((await get('/api/me', ticket)).status).toBe(200);
    expect((await get('/api/me', ticket, 'https://bingo.codeoni.com')).status).toBe(401);
  });

  it('refuses a ticket for another game, an expired one, a long one, and one that is not a bearer', async () => {
    const other = await signTicket({ sub: 'api-ann', kind: 'full', name: 'Ann' }, { aud: 'chess' });
    const old = await signTicket({ sub: 'api-ann', kind: 'full', name: 'Ann' }, { expiresIn: -10 });
    expect((await get('/api/me', other)).status).toBe(401);
    expect((await get('/api/me', old)).status).toBe(401);
    expect((await get('/api/me', 'x'.repeat(2001))).status).toBe(401);
    const good = await signTicket({ sub: 'api-ann', kind: 'full', name: 'Ann', handle: 'api_ann' });
    expect(
      (await get('/api/me', undefined, undefined, { Authorization: 'Basic ' + good })).status
    ).toBe(401);
  });

  it('never takes an account from the query string', async () => {
    expect((await get('/api/me?sub=api-ann&account=api-ann')).status).toBe(401);
    expect((await get('/api/me/games?account=api-ann')).status).toBe(401);
  });

  it('forbids shared caches on every reply', async () => {
    const ticket = await signTicket({
      sub: 'api-ann',
      kind: 'full',
      name: 'Ann',
      handle: 'api_ann',
    });
    for (const res of [
      await get('/api/me'),
      await get('/api/me', ticket),
      await get('/api/players/api_ann'),
      await get('/api/players/nobody_at_all'),
    ]) {
      expect(res.headers.get('Cache-Control')).toBe('no-store');
    }
  });
});

describe('stats', () => {
  it('gives your stats, with games against the computer on their own line', async () => {
    await play(ann, bob, { at: T + 1, winner: 0 });
    await play(ann, bob, { at: T + 2, winner: 0 });
    await play(ann, bob, { at: T + 3, winner: 1, reason: 'forfeit' });
    await play(ann, null, { at: T + 4, winner: 0, mode: 'computer' });
    const ticket = await signTicket({
      sub: 'api-ann',
      kind: 'full',
      name: 'Ann',
      handle: 'api_ann',
    });
    const me = await (await get('/api/me', ticket)).json<MeReply>();
    expect(me.player).toEqual({ name: 'Ann', kind: 'full', handle: 'api_ann' });
    expect(me.people).toMatchObject({ played: 3, wins: 2, losses: 1, lostOnClock: 1 });
    expect(me.computer).toMatchObject({ played: 1, wins: 1 });
  });
});

describe('history', () => {
  it('pages your history newest first, 20 at a time, and says when there is no more', async () => {
    const pager = { id: 'api-pager', kind: 'guest', name: 'Pager' } as const;
    for (let i = 1; i <= 25; i++) await play(pager, bob, { at: T + i });
    const ticket = await signTicket({ sub: 'api-pager', kind: 'guest', name: 'Pager' });
    const first = await (await get('/api/me/games', ticket)).json<GamesPage>();
    expect(first.games).toHaveLength(20);
    expect(first.games[0]!.finishedAt).toBe(T + 25);
    expect(first.next).toBe(T + 6);
    const second = await (
      await get('/api/me/games?before=' + first.next, ticket)
    ).json<GamesPage>();
    expect(second.games).toHaveLength(5);
    expect(second.games[4]!.finishedAt).toBe(T + 1);
    expect(second.next).toBeNull();
  });

  it('reads a before that is not a positive whole number as none, and never returns more than a page', async () => {
    const ticket = await signTicket({ sub: 'api-pager', kind: 'guest', name: 'Pager' });
    for (const bad of ['abc', '-5', '0', '1.5', '1e3', '99999999999999999999999', '']) {
      const page = await (await get('/api/me/games?before=' + bad, ticket)).json<GamesPage>();
      expect(page.games).toHaveLength(20);
    }
  });

  it('says who made each call, from the side of whoever asks, when the record has it', async () => {
    const cal = { id: 'api-cal', kind: 'guest', name: 'Cal' } as const;
    const dot = { id: 'api-dot', kind: 'guest', name: 'Dot' } as const;
    await play(cal, dot, { at: T + 10, calls: 2 });
    await play(cal, dot, {
      at: T + 20,
      calls: 3,
      moves: [
        [1, 100, 0],
        [0, 100, 0],
        [1, 100, 1],
      ],
    });
    const callers = async (who: typeof cal | typeof dot) => {
      const ticket = await signTicket({ sub: who.id, kind: who.kind, name: who.name });
      const page = await (await get('/api/me/games', ticket)).json<GamesPage>();
      return page.games.map((game) => game.calledByMe);
    };
    expect(await callers(cal)).toEqual([[false, true, false], null]);
    expect(await callers(dot)).toEqual([[true, false, true], null]);
  });

  it('shows the games with boards, the called numbers and the opponent as they were', async () => {
    const ticket = await signTicket({
      sub: 'api-ann',
      kind: 'full',
      name: 'Ann',
      handle: 'api_ann',
    });
    const page = await (await get('/api/me/games', ticket)).json<GamesPage>();
    const vsBob = page.games.find((g) => g.mode === 'link')!;
    expect(vsBob).toMatchObject({
      word: 'BINGO',
      calls: 12,
      board,
      opponentBoard: board,
      opponent: { kind: 'guest', name: 'Bob', handle: null },
    });
    expect(vsBob.called).toHaveLength(12);
    expect(page.games.find((g) => g.mode === 'computer')!.opponent.kind).toBe('computer');
  });

  it("keeps an opponent's name as it was in that game, and shows the handle only for a full account", async () => {
    const dee = { id: 'api-dee', kind: 'full', name: 'Dee Then', handle: 'api_dee' } as const;
    const fay = { id: 'api-fay', kind: 'guest', name: 'Fay' } as const;
    await play(fay, dee, { at: T + 100, winner: 0 });
    await play(fay, { ...dee, name: 'Dee Now' }, { at: T + 200, winner: 0 });
    const ticket = await signTicket({ sub: 'api-fay', kind: 'guest', name: 'Fay' });
    const games = (await (await get('/api/me/games', ticket)).json<GamesPage>()).games;
    expect(games.map((g) => [g.opponent.name, g.opponent.kind, g.opponent.handle])).toEqual([
      ['Dee Now', 'full', 'api_dee'],
      ['Dee Then', 'full', 'api_dee'],
    ]);
  });

  it('shows an opponent as they were in that game: a guest who later became a full account has no handle or link', async () => {
    const hal = { id: 'api-hal', kind: 'full', name: 'Hal', handle: 'api_hal' } as const;
    const gus = { id: 'api-gust', kind: 'guest', name: 'Gus' } as const;
    const gusFull = { id: 'api-gustfull', kind: 'full', name: 'Gus', handle: 'api_gust' } as const;
    await play(hal, gus, { at: T + 300 });
    await play(hal, gusFull, { at: T + 400 });
    await mergeAccount(db, 'api-gust', 'api-gustfull');
    const ticket = await signTicket({
      sub: 'api-hal',
      kind: 'full',
      name: 'Hal',
      handle: 'api_hal',
    });
    const games = (await (await get('/api/me/games', ticket)).json<GamesPage>()).games;
    expect(games.map((g) => [g.opponent.name, g.opponent.kind, g.opponent.handle])).toEqual([
      ['Gus', 'full', 'api_gust'],
      ['Gus', 'guest', null],
    ]);
  });

  it('names a forgotten opponent by what they were', async () => {
    const cat = { id: 'api-cat', kind: 'full', name: 'Cat', handle: 'api_cat' } as const;
    const dan = { id: 'api-dan', kind: 'guest', name: 'Dan' } as const;
    const eve = { id: 'api-eve', kind: 'full', name: 'Eve', handle: 'api_eve' } as const;
    await play(cat, eve, { at: T + 10 });
    await play(dan, eve, { at: T + 11 });
    await forgetAccount(db, 'api-cat');
    await forgetAccount(db, 'api-dan');
    const ticket = await signTicket({
      sub: 'api-eve',
      kind: 'full',
      name: 'Eve',
      handle: 'api_eve',
    });
    const kinds = (await (await get('/api/me/games', ticket)).json<GamesPage>()).games.map((g) => [
      g.opponent.kind,
      g.opponent.name,
    ]);
    expect(kinds).toEqual(
      expect.arrayContaining([
        ['deleted', null],
        ['former_guest', null],
      ])
    );
    expect(JSON.stringify(kinds)).not.toMatch(/Cat|Dan|gone-/);
  });

  it('says none for a game against nobody with an account', async () => {
    await play({ id: 'api-solo', kind: 'guest', name: 'Solo' }, null, { at: T + 5 });
    const ticket = await signTicket({ sub: 'api-solo', kind: 'guest', name: 'Solo' });
    const games = (await (await get('/api/me/games', ticket)).json<GamesPage>()).games;
    expect(games[0]!.opponent).toMatchObject({ kind: 'none', handle: null });
  });
});

describe('filters and opponents', () => {
  const me = { id: 'api-fil', kind: 'full', name: 'Fil', handle: 'api_fil' } as const;
  const pat = { id: 'api-pat', kind: 'guest', name: 'Pat' } as const;
  const quin = { id: 'api-quin', kind: 'full', name: 'Quin', handle: 'api_quin' } as const;
  const base = T + 5000;
  const ticket = () => signTicket({ sub: 'api-fil', kind: 'full', name: 'Fil', handle: 'api_fil' });
  const pageOf = async (query: string) =>
    await (await get('/api/me/games' + query, await ticket())).json<GamesPage>();

  it('seeds the games', async () => {
    await play(me, pat, { at: base + 1, winner: 0 });
    await play(me, pat, { at: base + 2, winner: 1 });
    await play(me, quin, { at: base + 3, winner: null });
    await play(me, quin, { at: base + 4, winner: 0, reason: 'abandoned' });
    await play(me, null, { at: base + 5, winner: 0, mode: 'computer' });
    await play(me, null, { at: base + 6, winner: 1, mode: 'computer' });
    expect((await pageOf('')).games).toHaveLength(6);
  });

  it('narrows by type and by result', async () => {
    expect((await pageOf('?type=computer')).games.map((g) => g.mode)).toEqual([
      'computer',
      'computer',
    ]);
    expect((await pageOf('?type=people')).games).toHaveLength(4);
    expect((await pageOf('?result=win')).games.map((g) => g.outcome)).toEqual(['win', 'win']);
    expect((await pageOf('?result=loss')).games).toHaveLength(2);
    expect((await pageOf('?result=draw')).games).toHaveLength(1);
    // "Abandoned" is no longer a filter: an old abandoned game shows only under all, so the word is ignored.
    expect((await pageOf('?result=abandoned')).games).toHaveLength(6);
    expect((await pageOf('?type=people&result=win')).games).toHaveLength(1);
  });

  it('ignores a type or result that is not a known word', async () => {
    for (const query of ['?type=chess', '?result=won', '?type=', '?result=WIN', '?vs=']) {
      expect((await pageOf(query)).games).toHaveLength(6);
    }
  });

  it('narrows by opponent with the key from the opponents list, and answers an empty page for any other key', async () => {
    const reply = await (await get('/api/me', await ticket())).json<MeReply>();
    const patKey = reply.opponents.find((o) => o.name === 'Pat')!.key;
    expect((await pageOf('?vs=' + patKey)).games.map((g) => g.opponent.name)).toEqual([
      'Pat',
      'Pat',
    ]);
    expect((await pageOf('?vs=' + patKey + '&result=win')).games).toHaveLength(1);
    expect(await pageOf('?vs=nobody')).toEqual({ games: [], next: null });
    expect(await pageOf('?vs=' + 'x'.repeat(200))).toEqual({ games: [], next: null });
    // A key made for another viewer means nothing here.
    const bobsTicket = await signTicket({ sub: 'api-pat', kind: 'guest', name: 'Pat' });
    const bobs = await (await get('/api/me/games?vs=' + patKey, bobsTicket)).json<GamesPage>();
    expect(bobs).toEqual({ games: [], next: null });
  });

  it('pages under a filter', async () => {
    const pager = { id: 'api-fpager', kind: 'guest', name: 'FPager' } as const;
    for (let i = 1; i <= 30; i++)
      await play(pager, bob, { at: T + 9000 + i, winner: i % 6 === 0 ? 1 : 0 });
    await play(pager, null, { at: T + 9100, mode: 'computer' });
    const t = await signTicket({ sub: 'api-fpager', kind: 'guest', name: 'FPager' });
    const first = await (await get('/api/me/games?type=people&result=win', t)).json<GamesPage>();
    expect(first.games).toHaveLength(20);
    expect(first.games.every((g) => g.outcome === 'win' && g.mode === 'link')).toBe(true);
    expect(first.next).toBe(first.games[19]!.finishedAt);
    const second = await (
      await get('/api/me/games?type=people&result=win&before=' + first.next, t)
    ).json<GamesPage>();
    expect(second.games).toHaveLength(5);
    expect(second.next).toBeNull();
    const losses = await (await get('/api/me/games?result=loss', t)).json<GamesPage>();
    expect(losses.games).toHaveLength(5);
  });

  it('lists opponents with their record, most played first, and names no account id', async () => {
    const t = await ticket();
    const response = await get('/api/me', t);
    const text = await response.text();
    const reply = JSON.parse(text) as MeReply;
    expect(reply.opponents.map((o) => [o.name, o.kind, o.handle])).toEqual([
      ['Pat', 'guest', null],
      ['Quin', 'full', 'api_quin'],
    ]);
    // Pat was played twice and Quin once: the game with Quin that was recorded as abandoned is no game against them.
    expect(reply.opponents[0]).toMatchObject({ played: 2, wins: 1, losses: 1, draws: 0 });
    expect(reply.opponents[1]).toMatchObject({ played: 1, wins: 0, losses: 0, draws: 1 });
    expect(reply.opponents[1]!.lastPlayed).toBe(base + 3);
    expect(reply.opponents.every((o) => /^[A-Za-z0-9_-]{16}$/.test(o.key))).toBe(true);
    for (const id of ['api-pat', 'api-quin', 'api-fil']) expect(text).not.toContain(id);
    const games = await (await get('/api/me/games?vs=' + reply.opponents[1]!.key, t)).text();
    for (const id of ['api-pat', 'api-quin']) expect(games).not.toContain(id);
  });

  it('leaves out the computer and forgotten players, and a game against yourself', async () => {
    const solo = { id: 'api-opsolo', kind: 'guest', name: 'OpSolo' } as const;
    const gone = { id: 'api-opgone', kind: 'guest', name: 'Gone' } as const;
    await play(solo, null, { at: T + 9500, mode: 'computer' });
    await play(solo, gone, { at: T + 9501 });
    await forgetAccount(db, 'api-opgone');
    const t = await signTicket({ sub: 'api-opsolo', kind: 'guest', name: 'OpSolo' });
    const reply = await (await get('/api/me', t)).json<MeReply>();
    expect(reply.opponents).toEqual([]);
  });
});

describe('the test hook', () => {
  it('is refused on the live address, with the live page as its origin', async () => {
    const ask = (host: string) =>
      worker.fetch(
        new Request(host + '/api/rooms/abcdef/fail-next-record', {
          method: 'POST',
          body: JSON.stringify({ mode: 'before' }),
          headers: { Origin: host },
        }),
        env as unknown as Env
      );
    const live = await ask('https://bingo.codeoni.com');
    expect(live.status).toBe(404);
    expect(await live.json()).toEqual({ error: 'Not found.' });
    expect((await ask('https://abc.workers.dev')).status).toBe(404);
  });
});

describe('profiles', () => {
  // Seeded here, so the test does not depend on what an earlier test wrote.
  const pann = { id: 'api-pann', kind: 'full', name: 'Ann', handle: 'api_pann' } as const;
  const pbob = { id: 'api-pbob', kind: 'guest', name: 'Bob' } as const;

  it("shows a full account's profile to anyone, with head-to-head only for a viewer who has played them", async () => {
    await play(pann, pbob, { at: T + 1, winner: 0 });
    await play(pann, pbob, { at: T + 2, winner: 0 });
    await play(pann, pbob, { at: T + 3, winner: 1 });
    const anyone = await get('/api/players/API_PANN');
    expect(anyone.status).toBe(200);
    const profile = await anyone.json<ProfileReply>();
    expect(profile.headToHead).toBeNull();
    expect(profile.player).toEqual({ name: 'Ann', handle: 'api_pann' });
    expect(profile.people.played).toBe(3);
    expect(JSON.stringify(profile)).not.toMatch(/api-pann|"games"|called/);
    const bobTicket = await signTicket({ sub: 'api-pbob', kind: 'guest', name: 'Bob' });
    expect(
      (await (await get('/api/players/api_pann', bobTicket)).json<ProfileReply>()).headToHead
    ).toEqual({ wins: 1, losses: 2, draws: 0 });
    const annTicket = await signTicket({
      sub: 'api-pann',
      kind: 'full',
      name: 'Ann',
      handle: 'api_pann',
    });
    expect(
      (await (await get('/api/players/api_pann', annTicket)).json<ProfileReply>()).headToHead
    ).toBeNull();
    expect((await get('/api/players/nobody_here')).status).toBe(404);
  });

  it('counts head-to-head without abandoned games', async () => {
    const host = { id: 'api-host', kind: 'full', name: 'Host', handle: 'api_host' } as const;
    const visitor = { id: 'api-visitor', kind: 'guest', name: 'Visitor' } as const;
    await play(visitor, host, { at: T + 300, winner: 0 });
    await play(visitor, host, { at: T + 301, winner: 0, reason: 'abandoned' });
    const ticket = await signTicket({ sub: 'api-visitor', kind: 'guest', name: 'Visitor' });
    const record = (await (await get('/api/players/api_host', ticket)).json<ProfileReply>())
      .headToHead;
    expect(record).toEqual({ wins: 1, losses: 0, draws: 0 });
  });

  it('has no profile for a guest, or for a handle that is not well formed', async () => {
    await db
      .prepare(
        "INSERT INTO players (account_id, kind, name, handle, updated) VALUES ('api-ghost', 'guest', 'Ghost', 'api_ghost', ?)"
      )
      .bind(T)
      .run();
    expect((await get('/api/players/api_ghost')).status).toBe(404);
    for (const bad of ['ab', 'x'.repeat(21), 'a-b-c', 'a%20bcd', "a'b'c'd"])
      expect([400, 404]).toContain((await get('/api/players/' + bad)).status);
    expect((await get('/api/players/api_ann/games')).status).toBe(404);
  });
});

describe('seeing a player', () => {
  it('follows a merge named on the ticket, once', async () => {
    await play({ id: 'api-guest-1', kind: 'guest', name: 'G' }, bob, { at: T + 400 });
    const ticket = await signTicket({
      sub: 'api-full-1',
      kind: 'full',
      name: 'Full',
      handle: 'api_full1',
      merged_from: 'api-guest-1',
    });
    for (let i = 0; i < 2; i++)
      expect((await (await get('/api/me', ticket)).json<MeReply>()).people.played).toBe(1);
    expect(
      await db.prepare("SELECT COUNT(*) AS n FROM merged WHERE from_id = 'api-guest-1'").first('n')
    ).toBe(1);
  });

  it('makes a new username findable as soon as its owner looks at their page', async () => {
    await db
      .prepare(
        "INSERT INTO players (account_id, kind, name, handle, updated) VALUES ('api-new', 'guest', 'New', NULL, ?)"
      )
      .bind(1)
      .run();
    expect((await get('/api/players/api_new')).status).toBe(404);
    const ticket = await signTicket({
      sub: 'api-new',
      kind: 'full',
      name: 'New',
      handle: 'api_new',
    });
    expect((await get('/api/me', ticket)).status).toBe(200);
    expect((await get('/api/players/api_new')).status).toBe(200);
  });

  it('does not write when nothing changed, and does not bring back a forgotten account', async () => {
    const ticket = await signTicket({
      sub: 'api-zed',
      kind: 'full',
      name: 'Zed',
      handle: 'api_zed',
    });
    await get('/api/me', ticket);
    const first = await db
      .prepare("SELECT updated FROM players WHERE account_id = 'api-zed'")
      .first<number>('updated');
    await new Promise((r) => setTimeout(r, 5));
    await get('/api/me', ticket);
    expect(
      await db.prepare("SELECT updated FROM players WHERE account_id = 'api-zed'").first('updated')
    ).toBe(first);
    await forgetAccount(db, 'api-zed');
    await get('/api/me', ticket); // the ticket stays good for up to 10 minutes
    expect(
      await db.prepare("SELECT COUNT(*) AS n FROM players WHERE account_id = 'api-zed'").first('n')
    ).toBe(0);
  });

  it('keeps newer details when an older ticket turns up, and never blanks a handle from one', async () => {
    const now = Math.floor(Date.now() / 1000);
    const newer = await signTicket(
      { sub: 'api-old', kind: 'full', name: 'Renamed', handle: 'api_renamed' },
      { issuedAt: now - 10, expiresIn: 600 }
    );
    const older = await signTicket(
      { sub: 'api-old', kind: 'full', name: 'Before', handle: null },
      { issuedAt: now - 100, expiresIn: 600 }
    );
    const olderHandle = await signTicket(
      { sub: 'api-old', kind: 'full', name: 'Before', handle: 'api_before' },
      { issuedAt: now - 100, expiresIn: 600 }
    );
    await get('/api/me', newer);
    await get('/api/me', older);
    await get('/api/me', olderHandle);
    expect(
      await db
        .prepare("SELECT name, handle, updated FROM players WHERE account_id = 'api-old'")
        .first()
    ).toEqual({ name: 'Renamed', handle: 'api_renamed', updated: (now - 10) * 1000 });
    expect((await get('/api/players/api_renamed')).status).toBe(200);
    expect((await get('/api/players/api_before')).status).toBe(404);
  });

  it('does not blank a stored handle from an equally old ticket without one', async () => {
    const at = Math.floor(Date.now() / 1000) - 5;
    await get(
      '/api/me',
      await signTicket(
        { sub: 'api-eq', kind: 'full', name: 'Eq', handle: 'api_eq' },
        { issuedAt: at }
      )
    );
    await get(
      '/api/me',
      await signTicket({ sub: 'api-eq', kind: 'full', name: 'Eq', handle: null }, { issuedAt: at })
    );
    expect(
      await db.prepare("SELECT handle FROM players WHERE account_id = 'api-eq'").first('handle')
    ).toBe('api_eq');
  });

  it('repeats a merge named on the ticket with one read and no writes', async () => {
    await play({ id: 'api-guest-2', kind: 'guest', name: 'G2' }, bob, { at: T + 500 });
    const batches: number[] = [];
    const spy = {
      prepare: (sql: string) => db.prepare(sql),
      batch: (s: D1PreparedStatement[]) => (batches.push(s.length), db.batch(s)),
    } as unknown as D1Database;
    const claims = {
      sub: 'api-full-2',
      kind: 'full',
      name: 'F2',
      handle: 'api_f2',
      merged_from: 'api-guest-2',
      iss: '',
      aud: '',
      iat: 1,
      exp: 2,
    } as const;
    await seePlayer(spy, claims);
    expect(batches).toEqual([8]);
    await seePlayer(spy, claims);
    await seePlayer(spy, claims);
    expect(batches).toEqual([8]);
  });

  it('leaves out a game a player holds both seats of, once a guest is merged into the full account', async () => {
    const full = { id: 'api-two', kind: 'full', name: 'Two', handle: 'api_two' } as const;
    const phone = { id: 'api-two-phone', kind: 'guest', name: 'Two phone' } as const;
    await play(full, phone, { at: T + 600 }); // the same person on two devices
    await play(full, bob, { at: T + 601 });
    await mergeAccount(db, 'api-two-phone', 'api-two');
    const ticket = await signTicket({
      sub: 'api-two',
      kind: 'full',
      name: 'Two',
      handle: 'api_two',
    });
    const me = await (await get('/api/me', ticket)).json<MeReply>();
    expect(me.people).toMatchObject({ played: 1, wins: 1, losses: 0 });
    const games = (await (await get('/api/me/games', ticket)).json<GamesPage>()).games;
    expect(games.map((g) => g.finishedAt)).toEqual([T + 601]);
    const profile = await (await get('/api/players/api_two')).json<ProfileReply>();
    expect(profile.people).toMatchObject({ played: 1, wins: 1, losses: 0 });
  });

  it('is not fooled by a merge into itself', async () => {
    await mergeAccount(db, 'api-self', 'api-self');
    const ticket = await signTicket({
      sub: 'api-self',
      kind: 'full',
      name: 'Self',
      merged_from: 'api-self',
    });
    expect((await get('/api/me', ticket)).status).toBe(200);
  });
});

describe('where there is no database, or another site asks', () => {
  it('says history is not kept where there is no database', async () => {
    const noDb = { ...env, DB: undefined } as unknown as Env;
    const ticket = await signTicket({
      sub: 'api-ann',
      kind: 'full',
      name: 'Ann',
      handle: 'api_ann',
    });
    for (const path of ['/api/me', '/api/me/games', '/api/players/api_ann']) {
      for (const t of [undefined, ticket]) {
        const res = await get(path, t, undefined, {}, noDb);
        expect(res.status).toBe(503);
        expect(await res.json()).toEqual({ error: 'Game history is not kept on this copy.' });
      }
    }
  });

  it('refuses another site, and answers a page of its own without any cross-origin permission', async () => {
    const ticket = await signTicket({
      sub: 'api-ann',
      kind: 'full',
      name: 'Ann',
      handle: 'api_ann',
    });
    expect(
      (await get('/api/me', ticket, undefined, { Origin: 'https://evil.example' })).status
    ).toBe(403);
    const own = await get('/api/me', ticket, undefined, { Origin: 'http://127.0.0.1:8788' });
    expect(own.status).toBe(200);
    expect(own.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('leaves the room routes alone', async () => {
    expect((await get('/api/me/other')).status).toBe(404);
    expect((await get('/api/unknown')).status).toBe(404);
  });
});

// A real browser's own fetch: same-origin, with the site as Origin, and keepalive does not change the headers.
const post = (
  path: string,
  body: string,
  headers: Record<string, string>,
  e: Env = env as unknown as Env
) =>
  worker.fetch(new Request('http://127.0.0.1:8788' + path, { method: 'POST', body, headers }), e);
const browser = (ticket: string, origin = 'http://127.0.0.1:8788') => ({
  Origin: origin,
  'Sec-Fetch-Site': 'same-origin',
  'Sec-Fetch-Mode': 'cors',
  'Content-Type': 'application/json',
  Authorization: 'Bearer ' + ticket,
});
const count = async (sql: string, ...args: unknown[]) =>
  (await db
    .prepare(sql)
    .bind(...args)
    .first<{ n: number }>())!.n;
const UUID2 = '6a1d0c2e-7f3b-4c5d-8e9f-0a1b2c3d4e5f';

describe('a game against the computer, reported by the browser', () => {
  it('records a report sent the way the app sends it, once however often it arrives', async () => {
    const ticket = await signTicket({ sub: 'api-rep', kind: 'guest', name: 'Rep' });
    const body = JSON.stringify(computerReportFor(realGame(), UUID2, Date.now()));
    for (let i = 0; i < 2; i++)
      expect((await post('/api/games/computer', body, browser(ticket))).status).toBe(200);
    expect(await count('SELECT COUNT(*) AS n FROM games WHERE id = ?', 'c:' + UUID2)).toBe(1);
    expect(
      await count(
        "SELECT COUNT(*) AS n FROM game_players WHERE game_id = ? AND account_id = 'api-rep' AND seat = 0",
        'c:' + UUID2
      )
    ).toBe(1);
    expect(
      await count(
        'SELECT COUNT(*) AS n FROM game_players WHERE game_id = ? AND account_id IS NULL AND seat = 1',
        'c:' + UUID2
      )
    ).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM players WHERE account_id = 'api-rep'")).toBe(1);
    const res = await post('/api/games/computer', body, browser(ticket));
    expect(await res.json()).toEqual({ recorded: true });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it("dates the player's name by the ticket, so a report sent with an older ticket does not undo a newer name", async () => {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const newer = await signTicket(
      { sub: 'api-rep4', kind: 'full', name: 'Rep New', handle: 'api_repnew' },
      { issuedAt: nowSeconds - 10 }
    );
    const older = await signTicket(
      { sub: 'api-rep4', kind: 'full', name: 'Rep Old', handle: 'api_repold' },
      { issuedAt: nowSeconds - 100 }
    );
    expect((await get('/api/me', newer)).status).toBe(200);
    const id = '9d4a3f5b-0c6e-4f80-9b2c-3d4e5f6a7b8c';
    expect(
      (
        await post(
          '/api/games/computer',
          JSON.stringify(computerReportFor(realGame(5), id, Date.now())),
          browser(older)
        )
      ).status
    ).toBe(200);
    expect(await count('SELECT COUNT(*) AS n FROM games WHERE id = ?', 'c:' + id)).toBe(1);
    expect(
      await db
        .prepare("SELECT name, handle, updated FROM players WHERE account_id = 'api-rep4'")
        .first()
    ).toEqual({ name: 'Rep New', handle: 'api_repnew', updated: (nowSeconds - 10) * 1000 });
  });

  it('records it for the ticket only, never an account named in the body', async () => {
    const ticket = await signTicket({ sub: 'api-rep2', kind: 'guest', name: 'Rep' });
    const id = '7b2e1d3f-8a4c-4d6e-9f0a-1b2c3d4e5f6a';
    const body = JSON.stringify({
      ...computerReportFor(realGame(2), id, Date.now()),
      account: { id: 'api-ann' },
      accountId: 'api-ann',
      sub: 'api-ann',
    });
    expect((await post('/api/games/computer', body, browser(ticket))).status).toBe(200);
    expect(
      await count(
        "SELECT COUNT(*) AS n FROM game_players WHERE game_id = ? AND account_id = 'api-rep2'",
        'c:' + id
      )
    ).toBe(1);
    expect(
      await count(
        "SELECT COUNT(*) AS n FROM game_players WHERE game_id = ? AND account_id = 'api-ann'",
        'c:' + id
      )
    ).toBe(0);
  });

  it('is counted on the computer line of the player', async () => {
    const ticket = await signTicket({ sub: 'api-rep3', kind: 'guest', name: 'Rep' });
    const game = realGame(3);
    const id = '8c3f2e4a-9b5d-4e7f-8a1b-2c3d4e5f6a7b';
    await post(
      '/api/games/computer',
      JSON.stringify(computerReportFor(game, id, Date.now())),
      browser(ticket)
    );
    const me = await (await get('/api/me', ticket)).json<MeReply>();
    expect(me.computer.played).toBe(1);
    expect(me.people.played).toBe(0);
  });

  it('refuses a report with no ticket, from another site, from a sandboxed page, or too big', async () => {
    const ticket = await signTicket({ sub: 'api-rep', kind: 'guest', name: 'Rep' });
    const body = JSON.stringify(computerReportFor(realGame(), UUID2, Date.now()));
    expect(
      (await post('/api/games/computer', body, { ...browser(ticket), Authorization: '' })).status
    ).toBe(401);
    expect(
      (
        await post('/api/games/computer', body, {
          ...browser(ticket),
          Authorization: 'Bearer x.y.z',
        })
      ).status
    ).toBe(401);
    expect(
      (await post('/api/games/computer', body, browser(ticket, 'https://evil.example'))).status
    ).toBe(403);
    expect((await post('/api/games/computer', body, browser(ticket, 'null'))).status).toBe(403);
    const big = await post('/api/games/computer', 'x'.repeat(9000), browser(ticket));
    expect(big.status).toBe(400);
    expect(await big.json()).toEqual({ error: 'That game report could not be read.' });
    // a body of valid JSON that is over the cap is still too big
    expect(
      (
        await post(
          '/api/games/computer',
          JSON.stringify({ pad: 'x'.repeat(9000) }),
          browser(ticket)
        )
      ).status
    ).toBe(400);
  });

  it('accepts a request with no Origin (not a browser) when the ticket is good', async () => {
    const ticket = await signTicket({ sub: 'api-rep4', kind: 'guest', name: 'Rep' });
    const id = '9d4a3f5b-0c6e-4f80-9b2c-3d4e5f6a7b8c';
    const body = JSON.stringify(computerReportFor(realGame(4), id, Date.now()));
    expect(
      (
        await post('/api/games/computer', body, {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + ticket,
        })
      ).status
    ).toBe(200);
  });

  it('refuses what is not a game, and what a game did not show', async () => {
    const ticket = await signTicket({ sub: 'api-rep', kind: 'guest', name: 'Rep' });
    const report = computerReportFor(
      realGame(),
      '0e5b4a6c-1d7f-4a91-8c3d-4e5f6a7b8c9d',
      Date.now()
    );
    for (const bad of [
      'not json',
      '[]',
      JSON.stringify({
        ...report,
        result: { winner: report.result.winner === 0 ? 1 : 0, reason: 'win' },
      }),
    ]) {
      const res = await post('/api/games/computer', bad, browser(ticket));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'That game report could not be read.' });
    }
    expect(
      await count(
        "SELECT COUNT(*) AS n FROM games WHERE id = 'c:0e5b4a6c-1d7f-4a91-8c3d-4e5f6a7b8c9d'"
      )
    ).toBe(0);
  });

  it('answers 503 without a database, and 404 for other methods', async () => {
    const noDb = { ...env, DB: undefined } as unknown as Env;
    const ticket = await signTicket({ sub: 'api-rep', kind: 'guest', name: 'Rep' });
    const res = await post('/api/games/computer', '{}', browser(ticket), noDb);
    expect(res.status).toBe(503);
    expect((await get('/api/games/computer', ticket)).status).toBe(404);
  });

  it('counts the hour through a merge, so a merged or forgotten id is not unlimited', async () => {
    const target = {
      id: 'api-target',
      kind: 'full',
      name: 'Target',
      handle: 'api_target',
    } as const;
    for (let i = 0; i < 60; i++)
      await play(target, null, { mode: 'computer', at: Date.now() - 1000 });
    await db
      .prepare(
        "INSERT OR REPLACE INTO merged (from_id, to_id) VALUES ('api-old-guest', 'api-target')"
      )
      .run();
    const ticket = await signTicket({ sub: 'api-old-guest', kind: 'guest', name: 'Old' });
    const id = '3b8e7d9f-4a02-4dc4-9f60-7b8c9d0e1f2a';
    const res = await post(
      '/api/games/computer',
      JSON.stringify(computerReportFor(realGame(7), id, Date.now())),
      browser(ticket)
    );
    expect(res.status).toBe(429);
  });

  it('stops at 60 computer games an hour for one account', async () => {
    const who = { id: 'api-busy', kind: 'guest', name: 'Busy' } as const;
    const ticket = await signTicket({ sub: 'api-busy', kind: 'guest', name: 'Busy' });
    for (let i = 0; i < 59; i++) await play(who, null, { mode: 'computer', at: Date.now() - 1000 });
    await play(who, null, { mode: 'computer', at: Date.now() - 3_600_001 }); // too old to count
    await play(who, bob, { mode: 'link', at: Date.now() - 1000 }); // not a computer game
    const first = '1f6c5b7d-2e80-4ba2-9d4e-5f6a7b8c9d0e';
    expect(
      (
        await post(
          '/api/games/computer',
          JSON.stringify(computerReportFor(realGame(5), first, Date.now())),
          browser(ticket)
        )
      ).status
    ).toBe(200);
    const second = '2a7d6c8e-3f91-4cb3-8e5f-6a7b8c9d0e1f';
    const refused = await post(
      '/api/games/computer',
      JSON.stringify(computerReportFor(realGame(6), second, Date.now())),
      browser(ticket)
    );
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ error: 'Too many games reported. Try again later.' });
    expect(await count('SELECT COUNT(*) AS n FROM games WHERE id = ?', 'c:' + second)).toBe(0);
    // someone else is not held up by it
    const other = await signTicket({ sub: 'api-calm', kind: 'guest', name: 'Calm' });
    expect(
      (
        await post(
          '/api/games/computer',
          JSON.stringify(computerReportFor(realGame(6), second, Date.now())),
          browser(other)
        )
      ).status
    ).toBe(200);
  });
});

describe('the count of abandoned games of the last 30 days', () => {
  const abandon = (accountId: string, daysAgo: number) =>
    writeAbandon(
      db,
      { gameId: 'api-ab-' + crypto.randomUUID(), accountId, at: Date.now() - daysAgo * 86_400_000 },
      null
    );

  it("is on the player's own numbers, for a guest and for a full account, and counts nobody else's", async () => {
    await abandon('api-ab-guest', 1);
    await abandon('api-ab-guest', 29);
    await abandon('api-ab-guest', 31); // outside the window
    await abandon('api-ab-full', 2);
    const guest = await signTicket({ sub: 'api-ab-guest', kind: 'guest', name: 'Gus' });
    const full = await signTicket({
      sub: 'api-ab-full',
      kind: 'full',
      name: 'Fay',
      handle: 'api_ab_fay',
    });
    expect((await (await get('/api/me', guest)).json<MeReply>()).abandonedLast30Days).toBe(2);
    expect((await (await get('/api/me', full)).json<MeReply>()).abandonedLast30Days).toBe(1);
  });

  it('is on the public profile of a full account, a plain number that names no game', async () => {
    await seePlayer(db, {
      sub: 'api-ab-pub',
      kind: 'full',
      name: 'Pub',
      handle: 'api_ab_pub',
      iss: '',
      aud: '',
      iat: 1,
      exp: 2,
    });
    await abandon('api-ab-pub', 3);
    await abandon('api-ab-pub', 4);
    const profile = await (await get('/api/players/api_ab_pub')).json<ProfileReply>();
    expect(profile.abandonedLast30Days).toBe(2);
    expect(JSON.stringify(profile)).not.toMatch(/api-ab-/);
  });

  it('is in none of the games, wins or losses, and a game called off is no game in the list', async () => {
    await abandon('api-ab-none', 1);
    const ticket = await signTicket({ sub: 'api-ab-none', kind: 'guest', name: 'None' });
    const me = await (await get('/api/me', ticket)).json<MeReply>();
    expect([me.people.played, me.computer.played, me.abandonedLast30Days]).toEqual([0, 0, 1]);
    expect((await (await get('/api/me/games', ticket)).json<GamesPage>()).games).toEqual([]);
  });
});
