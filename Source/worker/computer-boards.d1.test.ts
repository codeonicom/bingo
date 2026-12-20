import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { BoardsReply } from '../shared/boards-reply';
import { builtGame, seeded } from '../shared/computer.test-helpers';
import { computerReportFor } from '../shared/computer-report';
import type { BoardLogged, ComputerReport } from '../shared/messages';
import { PATTERNS, patternBoard } from '../shared/patterns';
import { rankKey, rankOf } from '../shared/rank';
import { type Board, randomBoard } from '../shared/rules';
import { forgetSummaries } from './boards-route';
import { writeComputerGame } from './computer-write';
import type { GameRecord } from './record';
import worker, { type Env } from './index';
import { signTicket } from './test-tickets';

const db = env.DB!;
const DAY = 86_400_000;
const TABLES = [
  'boards',
  'deals',
  'board_counts',
  'board_firsts',
  'board_flushes',
  'board_dead',
  'game_players',
  'games',
  'players',
];
const ids = ['aaaaaaaa', 'bbbbbbbb', 'cccccccc', 'dddddddd', 'eeeeeeee', 'ffffffff', '99999999'];
const idOf = (n: number) => `${ids[n]}-1111-4222-8333-444444444444`;

beforeEach(async () => {
  await db.batch(TABLES.map((table) => db.prepare('DELETE FROM ' + table)));
  await forgetSummaries();
});

const post = (body: string, ticket: string | null, e: Env = env as unknown as Env) =>
  worker.fetch(
    new Request('http://127.0.0.1:8788/api/games/computer', {
      method: 'POST',
      body,
      headers: {
        Origin: 'http://127.0.0.1:8788',
        'Sec-Fetch-Site': 'same-origin',
        'Content-Type': 'application/json',
        ...(ticket ? { Authorization: 'Bearer ' + ticket } : {}),
      },
    }),
    e
  );
const send = async (report: unknown, who = 'cb-ann') =>
  post(JSON.stringify(report), await signTicket({ sub: who, kind: 'guest', name: 'Ann' }));
const count = async (table: string, where = '1 = 1') =>
  (await db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).first<{ n: number }>())!.n;
const total = async (name: string, place: 'server' | 'browser') =>
  (await db
    .prepare('SELECT value FROM board_counts WHERE n = 5 AND dealt_in = ? AND name = ?')
    .bind(place, name)
    .first<number>('value')) ?? 0;
/** Every table the report writes to, to compare before and after. */
const snapshot = async () =>
  JSON.stringify(
    await Promise.all(
      TABLES.map((table) =>
        db
          .prepare(`SELECT * FROM ${table} ORDER BY 1, 2`)
          .all()
          .then((all) => all.results)
      )
    )
  );
const index = async () =>
  (await (
    await worker.fetch(new Request('http://127.0.0.1:8788/api/boards?n=5'), env as unknown as Env)
  ).json()) as BoardsReply;

const key = (board: Board) => rankKey(rankOf(board)!, 5)!;
const entry = (
  board: Board,
  how: BoardLogged['how'] = 'jumbled',
  pattern: string | null = null
) => ({
  rank: key(board),
  how,
  pattern,
});
const built = (seed: number, id = idOf(0)) => computerReportFor(builtGame(seed), id, Date.now());
const withLogs = (
  report: ComputerReport,
  mine: BoardLogged[],
  computers = report.boardLogs![1]
) => ({
  ...report,
  boardLogs: [mine, computers],
});

describe('the boards of a game against the computer, in the index', () => {
  it('are kept with the record in one write, as browser boards: every board once, two played, a day and no more', async () => {
    const report = built(1);
    expect((await send(report)).status).toBe(200);
    const [mine, theirs] = report.boardLogs!;
    expect(await count('games', `id = 'c:${report.id}' AND dealt_in = 'browser'`)).toBe(1);
    expect(await count('deals')).toBe(mine.length + theirs.length);
    expect(await count('deals', "dealt_in <> 'browser'")).toBe(0);
    expect(await count('deals', 'played = 1')).toBe(2);
    expect(await count('deals', `at % ${DAY} <> 0`)).toBe(0);
    expect(await count('board_flushes')).toBe(1);
    expect(await count('board_flushes', `id = 'c:${report.id}' OR id LIKE '%${report.id}%'`)).toBe(
      0
    );
    expect(await count('deals', `flush = 'c:${report.id}' OR flush LIKE '%${report.id}%'`)).toBe(0);
    // the one batch id is the one every deal carries, and it is not the game's
    const flush = await db.prepare('SELECT id FROM board_flushes').first<{ id: string }>();
    expect(flush!.id).not.toBe('c:' + report.id);
    expect(await count('deals', `flush = '${flush!.id}'`)).toBe(mine.length + theirs.length);
    expect(await total('seen', 'browser')).toBe(mine.length + theirs.length);
    expect(await total('played', 'browser')).toBe(2);
    expect(await total('how:dealt', 'browser')).toBe(2);
    expect(await total('pattern:snake', 'browser')).toBe(1);
    expect(await count('boards', 'server_times > 0')).toBe(0);
    expect(await count('boards', 'browser_times = 1')).toBe(mine.length + theirs.length);
  });

  it('are written once however often the report arrives', async () => {
    const report = built(2);
    expect((await send(report)).status).toBe(200);
    const once = await snapshot();
    expect((await send(report)).status).toBe(200);
    expect(await snapshot()).toBe(once);
  });

  it('never touch a figure about the dealing of the server', async () => {
    const before = (await index()).server;
    await send(built(3));
    await forgetSummaries();
    const after = await index();
    expect(after.server).toEqual(before);
    expect(after.browser.seen).toBeGreaterThan(2);
    expect(after.browser.patterns.snake).toBe(1);
    expect(await count('board_counts', "dealt_in = 'server'")).toBe(0);
  });

  it('are kept as dealt for a tab that sends no log', async () => {
    const { boardLogs, ...old } = built(4);
    expect(boardLogs).toBeDefined();
    expect((await send(old)).status).toBe(200);
    expect(await count('deals', "how = 'dealt' AND dealt_in = 'browser'")).toBe(2);
    expect(await count('games', "fill = 'random'")).toBe(1);
  });

  it('are the same as the log in the record of the player', async () => {
    const report = built(5);
    await send(report);
    const row = await db
      .prepare("SELECT board_path FROM game_players WHERE seat = 0 AND game_id = 'c:' || ?")
      .bind(report.id)
      .first<{ board_path: string }>();
    expect(JSON.parse(row!.board_path)).toEqual(
      report.boardLogs![0].map((item) => [item.rank, item.how, item.pattern])
    );
  });
});

describe('a report sent again, or under an id already kept', () => {
  const tamper = (report: ComputerReport) => ({
    ...report,
    boardLogs: [[report.boardLogs![0].at(-1)!], report.boardLogs![1]],
  });
  it('keeps the first log in the record and in the index, even when the second is another log', async () => {
    const first = built(1, idOf(4));
    expect((await send(first)).status).toBe(200);
    const once = await snapshot();
    expect((await send(tamper(first))).status).toBe(200);
    expect(await snapshot()).toBe(once);
    expect(await count('deals')).toBe(first.boardLogs![0].length + 1);
  });
  it('writes no boards for a record that is already kept, whatever the log: the write itself holds back', async () => {
    const report = built(2, idOf(5));
    await send(report);
    await db.batch(
      ['deals', 'boards', 'board_counts', 'board_firsts', 'board_flushes'].map((t) =>
        db.prepare('DELETE FROM ' + t)
      )
    );
    // reaching the write directly, as a replay of a record kept before would
    const { checkComputerReport } = await import('./computer-report');
    const record = checkComputerReport(
      report,
      { account: { id: 'cb-ann', kind: 'guest', handle: null }, name: 'Ann' },
      Date.now()
    ) as GameRecord;
    await writeComputerGame(db, record);
    expect(await count('deals')).toBe(0);
    expect(await count('board_flushes')).toBe(0);
    expect(await total('seen', 'browser')).toBe(0);
  });
  it('is answered at once when the id is kept, with nothing run: not even the hourly limit is asked', async () => {
    const report = built(3, idOf(6));
    await send(report, 'cb-once');
    await db.prepare('DELETE FROM deals').run();
    const res = await send(report, 'cb-once');
    expect(await res.json()).toEqual({ recorded: true });
    expect(await count('deals')).toBe(0);
  });
  it('accepts a report between 4,097 and 8,192 bytes', async () => {
    const report = { ...built(4, idOf(3)), note: 'x'.repeat(5000) };
    const size = JSON.stringify(report).length;
    expect(size).toBeGreaterThan(4096);
    expect(size).toBeLessThanOrEqual(8192);
    expect((await send(report, 'cb-size')).status).toBe(200);
    expect(await count('games', `id = 'c:${report.id}'`)).toBe(1);
  });
});

describe('a game that is not indexed', () => {
  it('leaves no board when it has no ticket, when it was refused for the hour, or when it is too big', async () => {
    const before = await snapshot();
    expect((await post(JSON.stringify(built(1)), null)).status).toBe(401);
    expect(
      (await post('x'.repeat(8193), await signTicket({ sub: 'cb-x', kind: 'guest', name: 'X' })))
        .status
    ).toBe(400);
    expect(await snapshot()).toBe(before);
  });

  it('leaves none when the account is over sixty an hour, and does not hold back another', async () => {
    const now = Date.now();
    await db.batch(
      Array.from({ length: 60 }, (_, index) =>
        db
          .prepare(
            "INSERT INTO games (id, started_at, finished_at, mode, word, fill, reason, winner_seat, calls, called) VALUES (?, NULL, ?, 'computer', 'BINGO', 'random', 'win', 0, 0, '[]')"
          )
          .bind('old-' + index, now - 1000)
      ).concat(
        Array.from({ length: 60 }, (_, index) =>
          db
            .prepare(
              "INSERT INTO game_players (game_id, seat, finished_at, account_id, account_kind, opponent_id, name, outcome, board) VALUES (?, 0, ?, 'cb-busy', 'guest', NULL, 'B', 'win', NULL)"
            )
            .bind('old-' + index, now - 1000)
        )
      )
    );
    const report = built(1);
    expect((await send(report, 'cb-busy')).status).toBe(429);
    expect(await count('deals')).toBe(0);
    expect(await count('games', `id = 'c:${report.id}'`)).toBe(0);
    expect((await send(report, 'cb-calm')).status).toBe(200);
    expect(await count('deals')).toBeGreaterThan(2);
  });
});

describe('what a report that lies can do', () => {
  const honest = built(6, idOf(1));
  const [mine, computers] = honest.boardLogs!;
  const random = seeded(99);
  const chance = () => randomBoard(5, random);
  const snake = patternBoard('snake', 5)!;
  const played = honest.boards[0];

  const lies: [string, unknown][] = [
    [
      'a board labelled as a pattern it is not',
      withLogs(honest, [
        ...mine.slice(0, -1),
        { ...mine.at(-1)!, how: 'pattern', pattern: 'snake' },
      ]),
    ],
    [
      'a pattern board dealt by chance, to fill the chance line',
      withLogs(honest, [entry(snake, 'dealt'), ...mine]),
    ],
    [
      'a board for a pattern it is, with another pattern named',
      withLogs(honest, [entry(snake, 'pattern', 'typewriter'), ...mine]),
    ],
    [
      'more boards than a round can make',
      withLogs(honest, [...Array.from({ length: 31 }, () => entry(chance())), ...mine]),
    ],
    [
      'more jumbles than the cap',
      withLogs(honest, [
        ...Array.from({ length: 21 }, () => entry(chance())),
        entry(played, 'edited'),
      ]),
    ],
    [
      'one board over and over',
      withLogs(honest, [entry(chance()), entry(chance()), ...mine, ...mine]),
    ],
    ['boards for the computer', withLogs(honest, mine, [entry(chance(), 'dealt'), ...computers])],
    [
      'a played board that is not the last',
      withLogs(honest, [...mine.slice(-1), ...mine.slice(0, -1)]),
    ],
    [
      'ranks that are not boards',
      withLogs(honest, [{ rank: '9'.repeat(26), how: 'dealt', pattern: null }, ...mine]),
    ],
    ['a log that is not a list', { ...honest, boardLogs: 'all of them' }],
  ];

  it.each(lies)('writes nothing for %s', async (_, report) => {
    const before = await snapshot();
    const res = await send(report);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'That game report could not be read.' });
    expect(await snapshot()).toBe(before);
  });

  it('cannot say where a board was dealt: a field that says the server is not read', async () => {
    const claim = {
      ...honest,
      dealtIn: 'server',
      boardLogs: [mine.map((item) => ({ ...item, dealtIn: 'server' })), computers],
    };
    expect((await send(claim, 'cb-sly')).status).toBe(200);
    expect(await count('deals', "dealt_in = 'browser'")).toBe(mine.length + 1);
    expect(await count('deals', "dealt_in = 'server'")).toBe(0);
    expect(await count('boards', 'server_times > 0')).toBe(0);
    expect(await count('games', "dealt_in = 'browser'")).toBe(1);
  });

  it('cannot spoil the writes of anyone else: an honest report after the lies is kept whole', async () => {
    for (const [, report] of lies.slice(0, 4)) await send(report);
    const fine = built(7, idOf(2));
    expect((await send(fine, 'cb-bob')).status).toBe(200);
    expect(await count('deals')).toBe(fine.boardLogs![0].length + 1);
    expect(await count('games', "id LIKE 'c:%'")).toBe(1);
  });

  it('can write at most thirty-two boards, even with a log as big as a round allows', async () => {
    const most = [
      entry(chance(), 'dealt'),
      ...Array.from({ length: 20 }, () => entry(chance())),
      ...PATTERNS.map((pattern) => entry(patternBoard(pattern.id, 5)!, 'pattern', pattern.id)),
      entry(played, 'edited'),
    ];
    expect(most).toHaveLength(31);
    const report = withLogs(honest, most);
    expect(JSON.stringify(report).length).toBeLessThan(8192);
    expect((await send(report, 'cb-most')).status).toBe(200);
    expect(await count('deals')).toBe(32);
    expect(await total('seen', 'browser')).toBe(32);
    expect(await total('pattern:snake', 'browser')).toBe(1);
  });
});
