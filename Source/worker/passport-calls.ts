// The calls the CodeOni Passport makes to Bingo: merge an account's games into another,
// forget an account, export an account's games. Only Workers on this Cloudflare account
// that hold a service binding to this named entrypoint can call it; it has no public
// address, and the public `fetch` handler in index.ts does not route to it.
import { WorkerEntrypoint } from 'cloudflare:workers';
import { abandonDates } from './abandons-db';
import { type AccountStats, accountStats } from './account-stats';
import { exportGames, type ExportedGame, forgetAccount, mergeAccount } from './accounts-db';
import type { Env } from './index';

/** A game the account abandoned, in its data download: only the day. */
export interface ExportedAbandon {
  abandoned: true;
  date: string;
}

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

  /** The account's games, newest first, then the dates of its abandons in the last 30 days (each `{ abandoned: true, date }`). */
  async exportAccount(id: string): Promise<(ExportedGame | ExportedAbandon)[]> {
    const account = idOf(id);
    const db = databaseOf(this.env);
    const dates = await abandonDates(db, account, Date.now());
    return [
      ...(await exportGames(db, account)),
      ...dates.map((date) => ({ abandoned: true as const, date })),
    ];
  }

  /** One account's numbers for the Passport's account page. It only reads. */
  async accountStats(id: string): Promise<AccountStats> {
    const account = idOf(id);
    return accountStats(databaseOf(this.env), account, Date.now());
  }
}
