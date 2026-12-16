import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { GamesPage, MeReply, ProfileReply } from '../shared/history';
import type { PlayerAccount } from '../shared/game';
import { forgetAccount, mergeAccount } from './accounts-db';
import worker, { type Env } from './index';
import type { GameRecord } from './record';
import { seePlayer } from './history-db';
import { writeRecord } from './records-db';
import { signTicket } from './test-tickets';

const T = 2_000_000_000_000;
const db = env.DB!;
const board = Array.from({ length: 25 }, (_, i) => i + 1);

const get = (path: string, ticket?: string, host = 'http://127.0.0.1:8788', headers: Record<string, string> = {}, e: Env = env as unknown as Env) =>
  worker.fetch(new Request(host + path, { headers: { ...(ticket ? { Authorization: 'Bearer ' + ticket } : {}), ...headers } }), e);

type Who = { id: string; kind: 'guest' | 'full'; name: string; handle?: string | null } | null;
let n = 0;
/** One game between two people; `winner` is 0, 1 or null for a draw. */
async function play(a: Who, b: Who, o: { winner?: 0 | 1 | null; at?: number; reason?: GameRecord['reason']; mode?: GameRecord['mode']; calls?: number } = {}) {
  const winner = o.winner === undefined ? 0 : o.winner;
  const seat = (w: Who, i: 0 | 1) => ({
    account: w ? ({ id: w.id, kind: w.kind, handle: w.handle ?? null } satisfies PlayerAccount) : null,
    name: w?.name ?? 'Computer',
    outcome: o.reason === 'abandoned' ? ('abandoned' as const) : winner === null ? ('draw' as const) : winner === i ? ('win' as const) : ('loss' as const),
    board
  });
  const record: GameRecord = {
    id: 'api-' + n++ + '-' + crypto.randomUUID(), startedAt: (o.at ?? T) - 100, finishedAt: o.at ?? T, mode: o.mode ?? 'link', word: 'BINGO', fill: 'random',
    reason: o.reason ?? (winner === null ? 'draw' : 'win'), winnerSeat: winner,
    called: Array.from({ length: o.calls ?? 12 }, (_, i) => i + 1), seats: [seat(a, 0), seat(b, 1)]
  };
  await writeRecord(db, record);
}

const ann = { id: 'api-ann', kind: 'full', name: 'Ann', handle: 'api_ann' } as const;
const bob = { id: 'api-bob', kind: 'guest', name: 'Bob' } as const;

describe('the player is the ticket', () => {
  it('wants a ticket for your own page, and refuses the development key on the live address', async () => {
    expect((await get('/api/me')).status).toBe(401);
    const ticket = await signTicket({ sub: 'api-ann', kind: 'full', name: 'Ann', handle: 'api_ann' });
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
    expect((await get('/api/me', undefined, undefined, { Authorization: 'Basic ' + good })).status).toBe(401);
  });

  it('never takes an account from the query string', async () => {
    expect((await get('/api/me?sub=api-ann&account=api-ann')).status).toBe(401);
    expect((await get('/api/me/games?account=api-ann')).status).toBe(401);
  });

  it('forbids shared caches on every reply', async () => {
    const ticket = await signTicket({ sub: 'api-ann', kind: 'full', name: 'Ann', handle: 'api_ann' });
    for (const res of [await get('/api/me'), await get('/api/me', ticket), await get('/api/players/api_ann'), await get('/api/players/nobody_at_all')]) {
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
    const ticket = await signTicket({ sub: 'api-ann', kind: 'full', name: 'Ann', handle: 'api_ann' });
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
    const second = await (await get('/api/me/games?before=' + first.next, ticket)).json<GamesPage>();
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

  it('shows the games with boards, the called numbers and the opponent as they were', async () => {
    const ticket = await signTicket({ sub: 'api-ann', kind: 'full', name: 'Ann', handle: 'api_ann' });
    const page = await (await get('/api/me/games', ticket)).json<GamesPage>();
    const vsBob = page.games.find((g) => g.mode === 'link')!;
    expect(vsBob).toMatchObject({ word: 'BINGO', calls: 12, board, opponentBoard: board, opponent: { kind: 'guest', name: 'Bob', handle: null } });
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
    expect(games.map((g) => [g.opponent.name, g.opponent.kind, g.opponent.handle])).toEqual([['Dee Now', 'full', 'api_dee'], ['Dee Then', 'full', 'api_dee']]);
  });

  it('names a forgotten opponent by what they were', async () => {
    const cat = { id: 'api-cat', kind: 'full', name: 'Cat', handle: 'api_cat' } as const;
    const dan = { id: 'api-dan', kind: 'guest', name: 'Dan' } as const;
    const eve = { id: 'api-eve', kind: 'full', name: 'Eve', handle: 'api_eve' } as const;
    await play(cat, eve, { at: T + 10 });
    await play(dan, eve, { at: T + 11 });
    await forgetAccount(db, 'api-cat');
    await forgetAccount(db, 'api-dan');
    const ticket = await signTicket({ sub: 'api-eve', kind: 'full', name: 'Eve', handle: 'api_eve' });
    const kinds = (await (await get('/api/me/games', ticket)).json<GamesPage>()).games.map((g) => [g.opponent.kind, g.opponent.name]);
    expect(kinds).toEqual(expect.arrayContaining([['deleted', null], ['former_guest', null]]));
    expect(JSON.stringify(kinds)).not.toMatch(/Cat|Dan|gone-/);
  });

  it('says none for a game against nobody with an account', async () => {
    await play({ id: 'api-solo', kind: 'guest', name: 'Solo' }, null, { at: T + 5 });
    const ticket = await signTicket({ sub: 'api-solo', kind: 'guest', name: 'Solo' });
    const games = (await (await get('/api/me/games', ticket)).json<GamesPage>()).games;
    expect(games[0]!.opponent).toMatchObject({ kind: 'none', handle: null });
  });
});

describe('profiles', () => {
  it("shows a full account's profile to anyone, with head-to-head only for a viewer who has played them", async () => {
    const anyone = await get('/api/players/API_ANN');
    expect(anyone.status).toBe(200);
    const profile = await anyone.json<ProfileReply>();
    expect(profile.headToHead).toBeNull();
    expect(profile.player).toEqual({ name: 'Ann', handle: 'api_ann' });
    expect(profile.people.played).toBe(3);
    expect(JSON.stringify(profile)).not.toMatch(/api-ann|"games"|called/);
    const bobTicket = await signTicket({ sub: 'api-bob', kind: 'guest', name: 'Bob' });
    expect((await (await get('/api/players/api_ann', bobTicket)).json<ProfileReply>()).headToHead).toEqual({ wins: 1, losses: 2, draws: 0 });
    const annTicket = await signTicket({ sub: 'api-ann', kind: 'full', name: 'Ann', handle: 'api_ann' });
    expect((await (await get('/api/players/api_ann', annTicket)).json<ProfileReply>()).headToHead).toBeNull();
    expect((await get('/api/players/nobody_here')).status).toBe(404);
  });

  it('counts head-to-head without abandoned games', async () => {
    const gus = { id: 'api-gus', kind: 'guest', name: 'Gus' } as const;
    await play(gus, ann, { at: T + 300, winner: 0 });
    await play(gus, ann, { at: T + 301, winner: 0, reason: 'abandoned' });
    const ticket = await signTicket({ sub: 'api-gus', kind: 'guest', name: 'Gus' });
    const record = (await (await get('/api/players/api_ann', ticket)).json<ProfileReply>()).headToHead;
    expect(record).toEqual({ wins: 1, losses: 0, draws: 0 });
  });

  it('has no profile for a guest, or for a handle that is not well formed', async () => {
    await db.prepare("INSERT INTO players (account_id, kind, name, handle, updated) VALUES ('api-ghost', 'guest', 'Ghost', 'api_ghost', ?)").bind(T).run();
    expect((await get('/api/players/api_ghost')).status).toBe(404);
    for (const bad of ['ab', 'x'.repeat(21), 'a-b-c', 'a%20bcd', "a'b'c'd"]) expect([400, 404]).toContain((await get('/api/players/' + bad)).status);
    expect((await get('/api/players/api_ann/games')).status).toBe(404);
  });
});

describe('seeing a player', () => {
  it('follows a merge named on the ticket, once', async () => {
    await play({ id: 'api-guest-1', kind: 'guest', name: 'G' }, bob, { at: T + 400 });
    const ticket = await signTicket({ sub: 'api-full-1', kind: 'full', name: 'Full', handle: 'api_full1', merged_from: 'api-guest-1' });
    for (let i = 0; i < 2; i++) expect((await (await get('/api/me', ticket)).json<MeReply>()).people.played).toBe(1);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM merged WHERE from_id = 'api-guest-1'").first('n')).toBe(1);
  });

  it('makes a new username findable as soon as its owner looks at their page', async () => {
    await db.prepare("INSERT INTO players (account_id, kind, name, handle, updated) VALUES ('api-new', 'guest', 'New', NULL, ?)").bind(1).run();
    expect((await get('/api/players/api_new')).status).toBe(404);
    const ticket = await signTicket({ sub: 'api-new', kind: 'full', name: 'New', handle: 'api_new' });
    expect((await get('/api/me', ticket)).status).toBe(200);
    expect((await get('/api/players/api_new')).status).toBe(200);
  });

  it('does not write when nothing changed, and does not bring back a forgotten account', async () => {
    const ticket = await signTicket({ sub: 'api-zed', kind: 'full', name: 'Zed', handle: 'api_zed' });
    await get('/api/me', ticket);
    const first = await db.prepare("SELECT updated FROM players WHERE account_id = 'api-zed'").first<number>('updated');
    await new Promise((r) => setTimeout(r, 5));
    await get('/api/me', ticket);
    expect(await db.prepare("SELECT updated FROM players WHERE account_id = 'api-zed'").first('updated')).toBe(first);
    await forgetAccount(db, 'api-zed');
    await get('/api/me', ticket); // the ticket stays good for up to 10 minutes
    expect(await db.prepare("SELECT COUNT(*) AS n FROM players WHERE account_id = 'api-zed'").first('n')).toBe(0);
  });

  it('keeps newer details when an older ticket turns up, and never blanks a handle from one', async () => {
    const now = Math.floor(Date.now() / 1000);
    const newer = await signTicket({ sub: 'api-old', kind: 'full', name: 'Renamed', handle: 'api_renamed' }, { issuedAt: now - 10, expiresIn: 600 });
    const older = await signTicket({ sub: 'api-old', kind: 'full', name: 'Before', handle: null }, { issuedAt: now - 100, expiresIn: 600 });
    const olderHandle = await signTicket({ sub: 'api-old', kind: 'full', name: 'Before', handle: 'api_before' }, { issuedAt: now - 100, expiresIn: 600 });
    await get('/api/me', newer);
    await get('/api/me', older);
    await get('/api/me', olderHandle);
    expect(await db.prepare("SELECT name, handle, updated FROM players WHERE account_id = 'api-old'").first()).toEqual({ name: 'Renamed', handle: 'api_renamed', updated: (now - 10) * 1000 });
    expect((await get('/api/players/api_renamed')).status).toBe(200);
    expect((await get('/api/players/api_before')).status).toBe(404);
  });

  it('does not blank a stored handle from an equally old ticket without one', async () => {
    const at = Math.floor(Date.now() / 1000) - 5;
    await get('/api/me', await signTicket({ sub: 'api-eq', kind: 'full', name: 'Eq', handle: 'api_eq' }, { issuedAt: at }));
    await get('/api/me', await signTicket({ sub: 'api-eq', kind: 'full', name: 'Eq', handle: null }, { issuedAt: at }));
    expect(await db.prepare("SELECT handle FROM players WHERE account_id = 'api-eq'").first('handle')).toBe('api_eq');
  });

  it('repeats a merge named on the ticket with one read and no writes', async () => {
    await play({ id: 'api-guest-2', kind: 'guest', name: 'G2' }, bob, { at: T + 500 });
    const batches: number[] = [];
    const spy = { prepare: (sql: string) => db.prepare(sql), batch: (s: D1PreparedStatement[]) => (batches.push(s.length), db.batch(s)) } as unknown as D1Database;
    const claims = { sub: 'api-full-2', kind: 'full', name: 'F2', handle: 'api_f2', merged_from: 'api-guest-2', iss: '', aud: '', iat: 1, exp: 2 } as const;
    await seePlayer(spy, claims);
    expect(batches).toEqual([5]);
    await seePlayer(spy, claims);
    await seePlayer(spy, claims);
    expect(batches).toEqual([5]);
  });

  it('leaves out a game a player holds both seats of, once a guest is merged into the full account', async () => {
    const full = { id: 'api-two', kind: 'full', name: 'Two', handle: 'api_two' } as const;
    const phone = { id: 'api-two-phone', kind: 'guest', name: 'Two phone' } as const;
    await play(full, phone, { at: T + 600 }); // the same person on two devices
    await play(full, bob, { at: T + 601 });
    await mergeAccount(db, 'api-two-phone', 'api-two');
    const ticket = await signTicket({ sub: 'api-two', kind: 'full', name: 'Two', handle: 'api_two' });
    const me = await (await get('/api/me', ticket)).json<MeReply>();
    expect(me.people).toMatchObject({ played: 1, wins: 1, losses: 0 });
    const games = (await (await get('/api/me/games', ticket)).json<GamesPage>()).games;
    expect(games.map((g) => g.finishedAt)).toEqual([T + 601]);
    const profile = await (await get('/api/players/api_two')).json<ProfileReply>();
    expect(profile.people).toMatchObject({ played: 1, wins: 1, losses: 0 });
  });

  it('is not fooled by a merge into itself', async () => {
    await mergeAccount(db, 'api-self', 'api-self');
    const ticket = await signTicket({ sub: 'api-self', kind: 'full', name: 'Self', merged_from: 'api-self' });
    expect((await get('/api/me', ticket)).status).toBe(200);
  });
});

describe('where there is no database, or another site asks', () => {
  it('says history is not kept where there is no database', async () => {
    const noDb = { ...env, DB: undefined } as unknown as Env;
    const ticket = await signTicket({ sub: 'api-ann', kind: 'full', name: 'Ann', handle: 'api_ann' });
    for (const path of ['/api/me', '/api/me/games', '/api/players/api_ann']) {
      for (const t of [undefined, ticket]) {
        const res = await get(path, t, undefined, {}, noDb);
        expect(res.status).toBe(503);
        expect(await res.json()).toEqual({ error: 'Game history is not kept on this copy.' });
      }
    }
  });

  it('refuses another site, and answers a page of its own without any cross-origin permission', async () => {
    const ticket = await signTicket({ sub: 'api-ann', kind: 'full', name: 'Ann', handle: 'api_ann' });
    expect((await get('/api/me', ticket, undefined, { Origin: 'https://evil.example' })).status).toBe(403);
    const own = await get('/api/me', ticket, undefined, { Origin: 'http://127.0.0.1:8788' });
    expect(own.status).toBe(200);
    expect(own.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('leaves the room routes alone', async () => {
    expect((await get('/api/me/other')).status).toBe(404);
    expect((await get('/api/unknown')).status).toBe(404);
  });
});
