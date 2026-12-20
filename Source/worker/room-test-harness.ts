// What the tests that drive the real Room class share: the local database, a room made the way the Worker makes one,
// a socket as the room sees one, and a clean set of tables before each test. Used by tests only.
import { env } from 'cloudflare:test';
import { beforeEach } from 'vitest';
import type { Room } from './room';

export const db = env.DB!;
const TABLES = [
  'boards',
  'deals',
  'board_counts',
  'board_firsts',
  'board_flushes',
  'board_dead',
  'abandons',
  'games',
  'game_players',
];
export const secret = (name: string) => name.padEnd(16, '-');

/** Empties what the rooms write, and puts the epoch back to 1, before each test. */
export function useCleanTables(): void {
  beforeEach(async () => {
    await db.batch([
      ...TABLES.map((table) => db.prepare('DELETE FROM ' + table)),
      db.prepare("UPDATE meta SET value = 1 WHERE key = 'epoch'"),
    ]);
  });
}

/** A socket as the room sees one: it keeps its note, and what is sent to it goes nowhere (or to `sent`). */
export function fakeSocket(note: unknown = null, sent?: { type: string; message?: string }[]) {
  let kept = note;
  return {
    send: (text: string) => sent?.push(JSON.parse(text)),
    close: () => {},
    readyState: 1,
    serializeAttachment: (value: unknown) => (kept = value),
    deserializeAttachment: () => kept,
  } as unknown as WebSocket;
}

let counter = 0;
/** A room that exists, made the way the Worker makes one. */
export async function newRoom(epoch: number | null = 1, fill: 'random' | 'manual' = 'random') {
  const stub = env.ROOMS.get(env.ROOMS.idFromName('test-room-' + ++counter));
  await stub.create(
    'abc234',
    { word: 'BINGO', fill, starts: 'creator', turnSeconds: 30 },
    'http://x',
    epoch
  );
  return stub;
}

/** The room's storage, which the class keeps to itself. */
export const storageOf = (room: Room) =>
  (room as unknown as { ctx: DurableObjectState }).ctx.storage;

export const count = async (sql: string) => (await db.prepare(sql).first<number>('n'))!;
