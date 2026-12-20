import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { PlayerAccount } from '../shared/game';
import { exportGames, forgetAccount, mergeAccount } from './accounts-db';
import type { GameRecord } from './record';
import { writeRecord } from './records-db';

const T = 1_000_000;
const db = env.DB!;
const count = async (sql: string, ...args: unknown[]) =>
  (await db
    .prepare(sql)
    .bind(...args)
    .first<number>('n'))!;
const rows = async (sql: string, ...args: unknown[]) =>
  (
    await db
      .prepare(sql)
      .bind(...args)
      .all()
  ).results;

/** The full account (default f-1, wins) against the guest (default g-1); ids and names can be swapped per test. */
function record(
  o: { fullId?: string; guestId?: string; guestName?: string; finishedAt?: number } = {}
): GameRecord {
  const ann: PlayerAccount = { id: o.fullId ?? 'f-1', kind: 'full', handle: 'ann' };
  const bob: PlayerAccount = { id: o.guestId ?? 'g-1', kind: 'guest', handle: null };
  const board = Array.from({ length: 25 }, (_, i) => i + 1);
  return {
    id: 'r-' + crypto.randomUUID(),
    startedAt: T - 500,
    finishedAt: o.finishedAt ?? T,
    mode: 'link',
    word: 'BINGO',
    fill: 'random',
    reason: 'win',
    winnerSeat: 0,
    called: Array.from({ length: 12 }, (_, i) => i + 1),
    seats: [
      { account: ann, name: 'Ann', outcome: 'win', board },
      { account: bob, name: o.guestName ?? 'Bob', outcome: 'loss', board: [...board].reverse() },
    ],
  };
}

describe('merging an account', () => {
  it("moves a guest's games to the account it merged into, once", async () => {
    const r = record({ guestId: 'g-10', fullId: 'f-10' });
    await writeRecord(db, r);
    await mergeAccount(db, 'g-10', 'f-20');
    await mergeAccount(db, 'g-10', 'f-20');
    expect(
      await rows(
        'SELECT seat, account_id, opponent_id, account_kind FROM game_players WHERE game_id = ? ORDER BY seat',
        r.id
      )
    ).toEqual([
      { seat: 0, account_id: 'f-10', opponent_id: 'f-20', account_kind: 'full' },
      { seat: 1, account_id: 'f-20', opponent_id: 'f-10', account_kind: 'guest' },
    ]);
    expect(await db.prepare("SELECT to_id FROM merged WHERE from_id = 'g-10'").first('to_id')).toBe(
      'f-20'
    );
    expect(await count("SELECT COUNT(*) AS n FROM players WHERE account_id = 'g-10'")).toBe(0);
  });

  it('sends a game recorded after the merge to the full account', async () => {
    await mergeAccount(db, 'g-11', 'f-21');
    const r = record({ guestId: 'g-11' });
    await writeRecord(db, r);
    expect(
      await db
        .prepare('SELECT account_id FROM game_players WHERE game_id = ? AND seat = 1')
        .bind(r.id)
        .first('account_id')
    ).toBe('f-21');
  });

  it('points earlier merges at the account the guest was merged into, when that account merges on', async () => {
    await mergeAccount(db, 'g-12', 'g-13');
    await mergeAccount(db, 'g-13', 'f-22');
    expect(await db.prepare("SELECT to_id FROM merged WHERE from_id = 'g-12'").first('to_id')).toBe(
      'f-22'
    );
  });

  it('merges into a forgotten account onto its gone id, with no name', async () => {
    const r = record({ fullId: 'f-40', guestId: 'g-40' });
    await writeRecord(db, r);
    await forgetAccount(db, 'f-41');
    const gone = await db
      .prepare("SELECT to_id FROM merged WHERE from_id = 'f-41'")
      .first<string>('to_id');
    await mergeAccount(db, 'g-40', 'f-41');
    expect(await db.prepare("SELECT to_id FROM merged WHERE from_id = 'g-40'").first('to_id')).toBe(
      gone
    );
    expect(
      await rows('SELECT account_id, name FROM game_players WHERE game_id = ? AND seat = 1', r.id)
    ).toEqual([{ account_id: gone, name: null }]);
  });

  it('never leaves an id merged into itself, when two merges point at each other', async () => {
    await db
      .prepare(
        "INSERT INTO players (account_id, kind, name, handle, updated) VALUES ('f-24', 'full', 'Ann', 'ann24', 1)"
      )
      .run();
    await mergeAccount(db, 'f-25', 'f-24');
    await mergeAccount(db, 'f-24', 'f-25');
    await Promise.all([mergeAccount(db, 'f-26', 'f-27'), mergeAccount(db, 'f-27', 'f-26')]);
    expect(await count("SELECT COUNT(*) AS n FROM players WHERE account_id = 'f-24'")).toBe(1);
    expect(await count('SELECT COUNT(*) AS n FROM merged WHERE from_id = to_id')).toBe(0);
  });

  it('does nothing when an account is merged into itself', async () => {
    await mergeAccount(db, 'f-23', 'f-23');
    expect(await count("SELECT COUNT(*) AS n FROM merged WHERE from_id = 'f-23'")).toBe(0);
  });
});

describe('forgetting an account', () => {
  it('uses one gone id everywhere, no names, no profile, and the guests merged into it follow', async () => {
    await writeRecord(db, record({ fullId: 'f-30', guestId: 'g-30' }));
    await mergeAccount(db, 'g-31', 'f-30');
    await forgetAccount(db, 'f-30');
    const gone = await db
      .prepare("SELECT to_id FROM merged WHERE from_id = 'f-30'")
      .first<string>('to_id');
    expect(gone).toMatch(/^gone-[0-9a-f-]{36}$/);
    expect(await db.prepare("SELECT to_id FROM merged WHERE from_id = 'g-31'").first('to_id')).toBe(
      gone
    );
    expect(
      await count(
        "SELECT COUNT(*) AS n FROM game_players WHERE account_id = 'f-30' OR opponent_id = 'f-30'"
      )
    ).toBe(0);
    expect(
      await db
        .prepare('SELECT name FROM game_players WHERE account_id = ?')
        .bind(gone)
        .first('name')
    ).toBeNull();
    expect(await count("SELECT COUNT(*) AS n FROM players WHERE account_id = 'f-30'")).toBe(0);
    expect(
      await db
        .prepare("SELECT opponent_id FROM game_players WHERE account_id = 'g-30'")
        .first('opponent_id')
    ).toBe(gone);
    await forgetAccount(db, 'f-30');
    expect(await db.prepare("SELECT to_id FROM merged WHERE from_id = 'f-30'").first('to_id')).toBe(
      gone
    );
  });
});

describe('exporting games', () => {
  it("exports a player's own games and nothing that names the opponent", async () => {
    const r = record({ fullId: 'f-50', guestId: 'g-50', guestName: 'Secret Bob' });
    await writeRecord(db, r);
    const games = await exportGames(db, 'f-50');
    expect(games).toEqual([
      expect.objectContaining({
        id: r.id,
        outcome: 'win',
        mode: 'link',
        opponent: 'player',
        calls: 12,
        startedAt: T - 500,
        finishedAt: T,
        reason: 'win',
      }),
    ]);
    expect(games[0]!.called).toEqual(r.called);
    expect(games[0]!.board).toEqual(r.seats[0].board);
    expect(games[0]!.opponentBoard).toEqual(r.seats[1].board);
    expect(JSON.stringify(games)).not.toMatch(/Secret Bob|g-50/);
  });

  it("exports what is kept about the player's own play and game, and none of the opponent's boards but the final one", async () => {
    const r = record({ fullId: 'f-53', guestId: 'g-53' });
    r.rules = 1;
    r.starts = 'opponent';
    r.turnSeconds = 60;
    r.firstSeat = 1;
    r.moves = [
      [1, 4000, 0],
      [0, 30_300, 1],
    ];
    r.dealtIn = 'server';
    r.seats[0].boardHow = 'placed';
    r.seats[0].boardPath = [['0'.repeat(26), 'placed', null]];
    r.seats[0].edited = 0;
    r.seats[1].boardHow = 'dealt';
    r.seats[1].boardPath = [['9'.repeat(26), 'dealt', null]];
    await writeRecord(db, r);
    const [game] = await exportGames(db, 'f-53');
    expect(game).toMatchObject({
      seat: 0,
      rules: 1,
      starts: 'opponent',
      turnSeconds: 60,
      firstSeat: 1,
      moves: r.moves,
      engine: null,
      dealtIn: 'server',
      boardHow: 'placed',
      boardPattern: null,
      boardPath: r.seats[0].boardPath,
      edited: 0,
    });
    expect(JSON.stringify(game)).not.toContain('9'.repeat(26));
  });

  it('exports empty replay fields for a game recorded without them', async () => {
    await writeRecord(db, record({ fullId: 'f-54', guestId: 'g-54' }));
    expect((await exportGames(db, 'f-54'))[0]).toMatchObject({
      rules: null,
      moves: null,
      boardPath: null,
      firstSeat: null,
    });
  });

  it('lists the newest first, and only that account', async () => {
    const old = record({ fullId: 'f-51', guestId: 'g-51', finishedAt: T });
    const recent = record({ fullId: 'f-51', guestId: 'g-52', finishedAt: T + 10 });
    await writeRecord(db, old);
    await writeRecord(db, recent);
    expect((await exportGames(db, 'f-51')).map((g) => g.id)).toEqual([recent.id, old.id]);
    expect(await exportGames(db, 'nobody')).toEqual([]);
  });
});
