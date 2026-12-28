// What a browser is told before it joins, asked through the Worker and the real Room class.
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import worker, { type Env } from './index';
import type { Room } from './room';
import { fakeSocket, secret } from './room-test-harness';

const ask = async (code: string, body: unknown) => {
  const response = await worker.fetch(
    new Request(`http://127.0.0.1:8788/api/rooms/${code}/peek`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
    env as unknown as Env
  );
  return { status: response.status, body: await response.json() };
};

const rooms = (env as unknown as Env).ROOMS;

describe('looking at a room before joining', () => {
  it('says whether there is a seat and what kind of game it is, and names nobody', async () => {
    const stub = rooms.get(rooms.idFromName('peeked'));
    await stub.create(
      'peeked',
      { word: 'BINGO', fill: 'manual', starts: 'creator', turnSeconds: 60 },
      'http://x',
      1
    );
    const kind = { fill: 'manual', turnSeconds: 60 };
    const join = (name: string) =>
      runInDurableObject(stub, (room: Room) =>
        room.webSocketMessage(
          fakeSocket(),
          JSON.stringify({ type: 'join', secret: secret(name), name })
        )
      );
    await join('ann');
    expect(await ask('peeked', { secret: secret('bob') })).toEqual({
      status: 200,
      body: { seat: 'free', ...kind },
    });
    await join('bob');
    expect((await ask('peeked', { secret: secret('bob') })).body).toEqual({
      seat: 'yours',
      ...kind,
    });
    expect((await ask('peeked', { secret: secret('cat') })).body).toEqual({
      seat: 'taken',
      ...kind,
    });
  });

  it('says there is no game for a code with no room, and refuses a request it cannot read', async () => {
    const none = await ask('nobody', { secret: secret('ann') });
    expect(none.status).toBe(404);
    expect(none.body).toMatchObject({ gone: true });
    expect((await ask('nobody', { secret: 'short' })).status).toBe(400);
  });
});
