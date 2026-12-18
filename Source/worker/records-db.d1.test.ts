import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { PlayerAccount } from '../shared/game';
import type { GameRecord } from './record';
import { writeRecord } from './records-db';

const T = 1_000_000;
const db = env.DB!;
const count = async (sql: string, ...args: unknown[]) =>
  (await db
    .prepare(sql)
    .bind(...args)
    .first<number>('n'))!;

/** Ann (full, f-1, @ann) wins against Bob (guest, g-1); ids and names can be swapped per test. */
function record(
  o: {
    fullId?: string;
    guestId?: string;
    finishedAt?: number;
    annName?: string;
    annHandle?: string;
    annIat?: number;
    bobAccount?: PlayerAccount | null;
  } = {}
): GameRecord {
  const ann: PlayerAccount = {
    id: o.fullId ?? 'f-1',
    kind: 'full',
    handle: o.annHandle ?? 'ann',
    ...(o.annIat === undefined ? {} : { iat: o.annIat }),
  };
  const bob: PlayerAccount | null =
    o.bobAccount === undefined
      ? { id: o.guestId ?? 'g-1', kind: 'guest', handle: null }
      : o.bobAccount;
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
      { account: ann, name: o.annName ?? 'Ann', outcome: 'win', board },
      { account: bob, name: 'Bob', outcome: 'loss', board: [...board].reverse() },
    ],
  };
}

describe('writing a record', () => {
  it('writes one game and two seats, and writing the same record twice changes nothing', async () => {
    const r = record();
    await writeRecord(db, r);
    await writeRecord(db, r);
    expect(await count('SELECT COUNT(*) AS n FROM games WHERE id = ?', r.id)).toBe(1);
    expect(await count('SELECT COUNT(*) AS n FROM game_players WHERE game_id = ?', r.id)).toBe(2);
    const row = await db.prepare('SELECT calls, called FROM games WHERE id = ?').bind(r.id).first();
    expect(row).toEqual({ calls: 12, called: JSON.stringify(r.called) });
    expect(
      await db
        .prepare(
          'SELECT account_id, opponent_id, account_kind, name, outcome FROM game_players WHERE game_id = ? ORDER BY seat'
        )
        .bind(r.id)
        .all()
        .then((x) => x.results)
    ).toEqual([
      { account_id: 'f-1', opponent_id: 'g-1', account_kind: 'full', name: 'Ann', outcome: 'win' },
      {
        account_id: 'g-1',
        opponent_id: 'f-1',
        account_kind: 'guest',
        name: 'Bob',
        outcome: 'loss',
      },
    ]);
  });

  it('maps a merged guest to the full account, as a player and as an opponent', async () => {
    await db.prepare("INSERT INTO merged VALUES ('g-2', 'f-2')").run();
    const r = record({ guestId: 'g-2' });
    await writeRecord(db, r);
    expect(
      await count(
        "SELECT COUNT(*) AS n FROM game_players WHERE game_id = ? AND account_id = 'f-2' AND account_kind = 'guest'",
        r.id
      )
    ).toBe(1);
    expect(
      await count(
        "SELECT COUNT(*) AS n FROM game_players WHERE game_id = ? AND opponent_id = 'f-2'",
        r.id
      )
    ).toBe(1);
    expect(
      await count("SELECT COUNT(*) AS n FROM players WHERE account_id IN ('g-2', 'f-2')")
    ).toBe(0); // the old guest's name must not overwrite the full account's
  });

  it('lands a forgotten id on its gone id, with no name and no players row', async () => {
    await db.prepare("INSERT INTO merged VALUES ('f-3', 'gone-abc')").run();
    const r = record({ fullId: 'f-3' });
    await writeRecord(db, r);
    expect(
      await db
        .prepare('SELECT account_id, name FROM game_players WHERE game_id = ? AND seat = 0')
        .bind(r.id)
        .first()
    ).toEqual({ account_id: 'gone-abc', name: null });
    expect(
      await db
        .prepare('SELECT opponent_id FROM game_players WHERE game_id = ? AND seat = 1')
        .bind(r.id)
        .first()
    ).toEqual({ opponent_id: 'gone-abc' });
    expect(
      await count("SELECT COUNT(*) AS n FROM players WHERE account_id IN ('f-3', 'gone-abc')")
    ).toBe(0);
  });

  // The room took the name and username from a ticket when the player joined; a game can finish long after a rename.
  const player = (id: string) =>
    db
      .prepare('SELECT name, handle, kind, updated FROM players WHERE account_id = ?')
      .bind(id)
      .first();
  const seen = (id: string, name: string, handle: string, at: number) =>
    db
      .prepare(
        "INSERT INTO players (account_id, kind, name, handle, updated) VALUES (?, 'full', ?, ?, ?)"
      )
      .bind(id, name, handle, at)
      .run();

  it('does not put an old name back when the record carries an older ticket than the one seen', async () => {
    await seen('f-4', 'Ann New', 'annnew', T + 20);
    await writeRecord(
      db,
      record({ fullId: 'f-4', guestId: 'g-4', finishedAt: T + 99, annIat: T + 10 })
    );
    expect(await player('f-4')).toEqual({
      name: 'Ann New',
      handle: 'annnew',
      kind: 'full',
      updated: T + 20,
    });
  });

  it('takes the details of a record whose ticket is newer', async () => {
    await seen('f-6', 'Ann', 'ann', T);
    await writeRecord(
      db,
      record({ fullId: 'f-6', guestId: 'g-6', annName: 'Ann2', annHandle: 'ann2', annIat: T + 10 })
    );
    expect(await player('f-6')).toEqual({
      name: 'Ann2',
      handle: 'ann2',
      kind: 'full',
      updated: T + 10,
    });
  });

  it('leaves an existing player alone when the record has no ticket time', async () => {
    await seen('f-7', 'Ann New', 'annnew', T);
    await writeRecord(db, record({ fullId: 'f-7', guestId: 'g-7', finishedAt: T + 99 }));
    expect(await player('f-7')).toEqual({
      name: 'Ann New',
      handle: 'annnew',
      kind: 'full',
      updated: T,
    });
  });

  it('adds a missing player even with no ticket time, so any ticket can improve it later', async () => {
    await writeRecord(db, record({ fullId: 'f-8', guestId: 'g-8', finishedAt: T + 99 }));
    expect(await player('f-8')).toEqual({ name: 'Ann', handle: 'ann', kind: 'full', updated: 0 });
  });

  it('keeps a seat with no account by name only', async () => {
    const r = record({ fullId: 'f-5', bobAccount: null });
    await writeRecord(db, r);
    expect(
      await db
        .prepare(
          'SELECT account_id, account_kind, name, opponent_id FROM game_players WHERE game_id = ? ORDER BY seat'
        )
        .bind(r.id)
        .all()
        .then((x) => x.results)
    ).toEqual([
      { account_id: 'f-5', account_kind: 'full', name: 'Ann', opponent_id: null },
      { account_id: null, account_kind: null, name: 'Bob', opponent_id: 'f-5' },
    ]);
    expect(await count("SELECT COUNT(*) AS n FROM players WHERE account_id = 'f-5'")).toBe(1);
  });
});
