// The calls the CodeOni Passport makes to Bingo: merge an account's games into another,
// forget an account, export an account's games. Only Workers on this Cloudflare account
// that hold a service binding to this named entrypoint can call it; it has no public
// address, and the public `fetch` handler in index.ts does not route to it.
import { WorkerEntrypoint } from 'cloudflare:workers';
import { exportGames, type ExportedGame, forgetAccount, mergeAccount } from './accounts-db';
import type { Env } from './index';

function idOf(value: unknown): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 64)
    throw new TypeError('An account id is a string of 1 to 64 characters.');
  return value;
}

function databaseOf(env: Env): D1Database {
  if (!env.DB) throw new Error('no database here');
  return env.DB;
}

export class Games extends WorkerEntrypoint<Env> {
  async forgetAccount(id: string): Promise<void> {
    const account = idOf(id);
    await forgetAccount(databaseOf(this.env), account);
  }

  async mergeAccount(fromId: string, toId: string): Promise<void> {
    const from = idOf(fromId);
    const to = idOf(toId);
    await mergeAccount(databaseOf(this.env), from, to);
  }

  async exportAccount(id: string): Promise<ExportedGame[]> {
    const account = idOf(id);
    return exportGames(databaseOf(this.env), account);
  }
}
