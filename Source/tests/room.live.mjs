// Plays against a running copy of the server, as two real players would, to
// check the room end to end: joining, a full game, a dropped connection, a
// third visitor, the turn clock, a game called off, pause, giving up, a rematch and a Build room's jumbles, patterns and setup clock.
//
//   cp .dev.vars.example .dev.vars     (once; lets a local copy trust the development ticket key)
//   npx wrangler d1 migrations apply bingo --local   (in the repo's top folder; once before the first run)
//   npx wrangler dev --port 8788 --local-upstream 127.0.0.1:8788   (in the repo's top folder)
//   node tests/room.live.mjs            (in Source; add an address to test another copy)
//
// It takes about 90 seconds, because it waits for one turn to run out and for the room to retry a record; a Build
// room's 60-second setup clock runs out beside it.
// (The game left alone waits out its 15 seconds while that turn does, and the nudge test, which waits
// 15 seconds and then 11, runs beside the database checks.)
import assert from 'node:assert/strict';
import { signTestTicket } from './tickets.mjs';

const site = process.argv[2] ?? 'http://127.0.0.1:8788';

/** Posts to /api/rooms. One address may make 30 rooms a minute, so a 429 is waited out for as long as the reply says. */
async function postRoom(settings, headers = {}) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const response = await fetch(site + '/api/rooms', {
      method: 'POST',
      body: JSON.stringify(settings),
      headers,
    });
    if (response.status !== 429) return response;
    await new Promise((resolve) =>
      setTimeout(resolve, Number(response.headers.get('Retry-After')) * 1000)
    );
  }
  assert.fail('a room could not be made');
}

async function makeRoom(settings = {}) {
  const response = await postRoom(settings);
  assert.equal(response.status, 200);
  return (await response.json()).code;
}

/** A player: a socket, the latest state the room sent, and a way to wait for a state that fits. */
function player(code, name, secret = name + '-secret-' + crypto.randomUUID(), ticket = undefined) {
  const socket = new WebSocket(site.replace(/^http/, 'ws') + '/api/rooms/' + code + '/socket');
  const me = {
    name,
    secret,
    socket,
    state: null,
    errors: [],
    nudges: [],
    reactions: [],
    closed: null,
    waiting: [],
  };
  socket.onopen = () => socket.send(JSON.stringify({ type: 'join', name, secret, ticket }));
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.type === 'error') me.errors.push(message.message);
    else if (message.type === 'nudge') me.nudges.push(message);
    else if (message.type === 'reaction') me.reactions.push(message);
    else me.state = message.state;
    me.waiting = me.waiting.filter((check) => !check());
  };
  socket.onclose = (event) => {
    me.closed = event.code;
    me.waiting = me.waiting.filter((check) => !check());
  };
  me.send = (message) => socket.send(JSON.stringify(message));
  me.until = (fits, what, within = 5000) =>
    new Promise((resolve, reject) => {
      const check = () => (fits(me) ? (clearTimeout(timer), resolve(me.state), true) : false);
      const timer = setTimeout(() => reject(new Error('Timed out waiting for: ' + what)), within);
      if (!check()) me.waiting.push(check);
    });
  return me;
}

const step = (text) => console.log('  ' + text);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The player to move calls the first number of their own board that is not called yet, and both see it. */
async function callNext(p, other) {
  const count = p.state.called.length;
  p.send({ type: 'call', number: p.state.board.find((value) => !p.state.called.includes(value)) });
  await p.until((o) => o.state.called.length > count, 'the call to land for the caller');
  await other.until((o) => o.state.called.length > count, 'the call to land for the other player');
}

// --- a room that does not exist ---
{
  const response = await fetch(site + '/api/rooms/zzzzzz/socket');
  assert.equal(response.status, 404);
  step('a code nobody made is refused');
}

// --- another site ---
{
  const made = await fetch(site + '/api/rooms', {
    method: 'POST',
    body: '{}',
    headers: { Origin: 'https://evil.example' },
  });
  assert.equal(made.status, 403);
  const code = await makeRoom();
  const socket = await fetch(site + '/api/rooms/' + code + '/socket', {
    headers: { Origin: 'https://evil.example' },
  });
  assert.equal(socket.status, 403);
  const own = await postRoom({}, { Origin: site });
  assert.equal(own.status, 200);
  step('another site can neither make a room nor open its socket');
}

// --- joining and a full game ---
const code = await makeRoom({ fill: 'random', starts: 'creator' });
assert.match(code, /^[a-z0-9]{6}$/);
const ann = player(code, 'Ann');
await ann.until((p) => p.state?.phase === 'waiting', 'Ann waiting');
assert.equal(ann.state.board.length, 25);
step('the first player gets a board and waits');

let bob = player(code, 'Bob');
await bob.until((p) => p.state?.phase === 'playing', 'Bob playing');
await ann.until(
  (p) => p.state?.phase === 'playing' && p.state.players[1]?.connected,
  'Ann sees Bob'
);
assert.equal(ann.state.turn, 0);
assert.equal(ann.state.opponentBoard, null);
assert.notDeepEqual(ann.state.board, bob.state.board);
step('the second player joins and the game starts, each seeing only their own board');

const cat = player(code, 'Cat');
await cat.until((p) => p.closed !== null, 'Cat turned away');
assert.equal(cat.closed, 4001);
assert.deepEqual(cat.errors, ['This game already has two players.']);
step('a third visitor is turned away');

bob.send({ type: 'call', number: 1 });
await bob.until((p) => p.errors.length === 1, 'out-of-turn error');
assert.equal(bob.errors[0], 'It is not your turn.');
step('a call out of turn is refused');

ann.send({ type: 'call', number: ann.state.board[0] });
await bob.until((p) => p.state.called.length === 1 && p.state.turn === 1, 'Bob sees the call');
step('a call reaches the other player and passes the turn');

// Bob loses his connection and comes back with the same secret.
bob.socket.close();
await ann.until((p) => p.state.players[1].connected === false, 'Ann sees Bob away');
bob = player(code, 'Bob', bob.secret);
await bob.until((p) => p.state?.phase === 'playing', 'Bob back');
assert.equal(bob.state.you, 1);
assert.equal(bob.state.called.length, 1);
await ann.until((p) => p.state.players[1].connected === true, 'Ann sees Bob back');
step('a player who drops and returns gets their seat and the game back');

// Two players who never move: the room calls the game off after 15 seconds. It is left to wait while the next step runs.
const idleRoom = await makeRoom({ fill: 'random', starts: 'creator' });
const idleAnn = player(idleRoom, 'Ann');
const idleBob = player(idleRoom, 'Bob');
await idleBob.until((p) => p.state?.phase === 'playing', 'the idle game to start');
assert.ok(
  idleBob.state.deadline - idleBob.state.now > 13000 &&
    idleBob.state.deadline - idleBob.state.now <= 15000
);
assert.equal(idleBob.state.started, false);

// Both have moved, so a turn is 30 seconds. Bob lets his run out: the room calls a number for him.
bob.send({
  type: 'call',
  number: bob.state.board.find((value) => !bob.state.called.includes(value)),
});
await ann.until((p) => p.state.called.length === 2 && p.state.turn === 0, 'Bob to call');
ann.send({
  type: 'call',
  number: ann.state.board.find((value) => !ann.state.called.includes(value)),
});
await bob.until((p) => p.state.called.length === 3 && p.state.turn === 1, 'Ann to call');
assert.equal(bob.state.started, true);
assert.ok(bob.state.deadline - bob.state.now > 25000);
await ann.until(
  (p) => p.state.called.length === 4 && p.state.turn === 0,
  'the clock to call for Bob',
  40000
);
step('the room calls a number for a player whose 30 seconds run out');

await idleAnn.until((p) => p.state.phase === 'finished', 'the idle game to be called off', 5000);
assert.deepEqual(idleAnn.state.result, { winner: null, reason: 'abandoned', by: null }); // Ann was to move first, but Bob began the round: nobody is charged
assert.equal(idleAnn.state.deadline, null);
await idleBob.until((p) => p.state.phase === 'finished', 'the idle game called off for Bob');
idleAnn.send({ type: 'rematch' });
idleBob.send({ type: 'rematch' });
await idleAnn.until(
  (p) => p.state.phase === 'playing' && p.state.round === 2 && p.state.result === null,
  'the idle players to play again'
);
assert.ok(
  idleAnn.state.deadline - idleAnn.state.now > 13000 &&
    idleAnn.state.deadline - idleAnn.state.now <= 15000
);
for (const p of [idleAnn, idleBob]) p.socket.close();
step('a game where nobody moves is called off after 15 seconds, and both can play again');

// Play it out. Each player calls the numbers of their own first rows, which is quick to win with.
const players = [ann, bob];
while (ann.state.phase === 'playing') {
  const mover = players[ann.state.turn];
  await mover.until(
    (p) => p.state.turn === p.state.you || p.state.phase !== 'playing',
    'the mover to know it is their turn'
  );
  if (mover.state.phase !== 'playing') break;
  const number = mover.state.board.find((value) => !mover.state.called.includes(value));
  const count = mover.state.called.length;
  mover.send({ type: 'call', number });
  await ann.until((p) => p.state.called.length > count, 'the call to land');
  await bob.until((p) => p.state.called.length > count, 'the call to land for Bob');
}
await bob.until((p) => p.state.phase === 'finished', 'Bob sees the end');
assert.equal(ann.state.phase, 'finished');
assert.ok(ann.state.result);
assert.deepEqual(ann.state.opponentBoard, bob.state.board);
const scores = ann.state.players.map((p) => p.score);
if (ann.state.result.winner === null) assert.ok(scores[0] >= 5 && scores[1] >= 5);
else assert.ok(scores[ann.state.result.winner] >= 5 && scores[1 - ann.state.result.winner] < 5);
step(
  'the game ends when a player has five lines (' +
    scores.join(' to ') +
    '), and both boards are shown'
);

// --- rematch ---
ann.send({ type: 'rematch' });
await bob.until((p) => p.state.players[0].wantsRematch, 'Bob sees the offer');
assert.equal(bob.state.phase, 'finished');
bob.send({ type: 'rematch' });
await ann.until((p) => p.state.phase === 'playing' && p.state.round === 2, 'round two');
assert.deepEqual(ann.state.called, []);
assert.equal(ann.state.turn, 1);
step('a rematch starts when both ask, with the first turn going to the other player');

// --- pause, give up and the status route ---
{
  const status = (room, secret, init = {}) =>
    fetch(site + '/api/rooms/' + room + '/status', {
      method: 'POST',
      body: JSON.stringify({ secret }),
      ...init,
    });
  const room = await makeRoom({ fill: 'random', starts: 'creator' });
  const a = player(room, 'Ann');
  await a.until((p) => p.state?.phase === 'waiting', 'Ann waiting');
  const b = player(room, 'Bob');
  await b.until((p) => p.state?.phase === 'playing', 'Bob playing');
  const callFirst = async (p, other) => {
    const count = p.state.called.length;
    p.send({
      type: 'call',
      number: p.state.board.find((value) => !p.state.called.includes(value)),
    });
    await other.until((o) => o.state.called.length > count, 'the call to land');
    await p.until((o) => o.state.called.length > count, 'the call to land for the caller');
  };
  await a.until((p) => p.state.turn === 0, 'Ann to move');
  b.send({ type: 'pause' });
  await b.until((p) => p.errors.length === 1, 'a pause before both have moved to be refused');
  assert.equal(b.errors[0], 'You can pause once you have both made a move.');
  await callFirst(a, b);
  await callFirst(b, a);
  assert.equal(a.state.started, true);

  b.send({ type: 'pause' });
  await a.until((p) => p.state.pause?.by === 1, 'Ann to see the pause');
  assert.deepEqual(a.state.pause, { by: 1 });
  assert.equal(a.state.players[1].pauseUsed, true);
  assert.equal(a.state.players[0].pauseUsed, false);
  const pausedFor = a.state.deadline - a.state.now;
  assert.ok(pausedFor > 119000 && pausedFor <= 120000);
  step("a player pauses on the other one's turn, once both have moved");

  a.send({ type: 'call', number: a.state.board.find((value) => !a.state.called.includes(value)) });
  await a.until((p) => p.errors.length === 1, 'a call during a pause to be refused');
  assert.equal(a.errors[0], 'The game is paused.');
  assert.equal(a.state.called.length, 2);
  step('nobody can call while it is paused');

  const asked = async (who, secret) =>
    (await status(room, secret)).json().then((body) => [who, body]);
  assert.deepEqual((await asked('Ann', a.secret))[1], {
    phase: 'playing',
    yourTurn: false,
    opponent: 'Bob',
    paused: true,
  });
  assert.deepEqual((await asked('Bob', b.secret))[1], {
    phase: 'playing',
    yourTurn: false,
    opponent: 'Ann',
    paused: true,
  });
  const reply = await status(room, a.secret);
  assert.equal(reply.headers.get('Cache-Control'), 'no-store');
  assert.equal((await status(room, 'a-stranger-secret-0123456789')).status, 404);
  assert.equal((await status('zzzzzz', a.secret)).status, 404);
  assert.equal((await fetch(site + '/api/rooms/zzzzzz/socket')).status, 404); // asking made no room
  assert.equal((await status(room, 'short')).status, 400);
  assert.equal((await status(room, 'x'.repeat(201))).status, 400);
  assert.equal((await status(room, 7)).status, 400);
  assert.equal(
    (await fetch(site + '/api/rooms/' + room + '/status', { method: 'POST', body: 'not json' }))
      .status,
    400
  );
  assert.equal(
    (
      await fetch(site + '/api/rooms/' + room + '/status', {
        method: 'POST',
        body: JSON.stringify({ secret: a.secret, more: 'x'.repeat(2000) }),
      })
    ).status,
    400
  );
  assert.equal(
    (await status(room, a.secret, { headers: { Origin: 'https://evil.example' } })).status,
    403
  );
  assert.equal((await fetch(site + '/api/rooms/' + room + '/status')).status, 404); // a GET is no route
  assert.equal(a.state.players[1].connected, true);
  step('the status route answers a seat, and nobody else');

  b.send({ type: 'more-time' });
  a.send({ type: 'resume' });
  await a.until((p) => p.errors.length === 2, 'Ann to be refused a resume');
  assert.equal(a.errors[1], 'Only the player who paused can resume.');
  await b.until((p) => p.errors.length === 2, 'Bob to be refused more time');
  assert.equal(b.errors[1], 'Only the other player can give more time.');
  const sooner = a.state.deadline;
  await new Promise((resolve) => setTimeout(resolve, 1100));
  a.send({ type: 'more-time' });
  await a.until((p) => p.state.deadline > sooner, 'more time to be given');
  assert.ok(a.state.deadline - a.state.now > 119000);
  step('the other player can give more time, the one who paused cannot, and only they can resume');

  b.send({ type: 'resume' });
  await a.until((p) => p.state.pause === null, 'the game to resume');
  const left = a.state.deadline - a.state.now;
  assert.ok(left >= 5000 && left <= 30000);
  assert.equal((await asked('Ann', a.secret))[1].yourTurn, true);
  await callFirst(a, b);
  step('resuming goes on with the turn');

  a.send({ type: 'pause' });
  await b.until((p) => p.state.pause?.by === 0, 'Bob to see the pause');
  b.send({ type: 'give-up' });
  await a.until((p) => p.state.phase === 'finished', 'the game to end');
  assert.deepEqual(a.state.result, { winner: 0, reason: 'resign' });
  assert.equal(a.state.pause, null);
  b.send({ type: 'give-up' });
  await b.until((p) => p.errors.length === 3, 'a second give up to be refused');
  step('giving up in a pause gives the game to the other player');

  a.send({ type: 'reaction', id: 'gg' });
  await b.until((p) => p.reactions.length === 1, 'a reaction after the result');
  assert.deepEqual(b.reactions[0], { type: 'reaction', from: 0, id: 'gg' });
  step('a reaction can be sent after the result');

  const early = await makeRoom({ fill: 'random', starts: 'creator' });
  const c = player(early, 'Cy');
  const d = player(early, 'Di');
  await d.until((p) => p.state?.phase === 'playing', 'Di playing');
  await c.until((p) => p.state?.phase === 'playing' && p.state.turn === 0, 'Cy to move');
  await callFirst(c, d);
  d.send({ type: 'give-up' });
  await c.until((p) => p.state.phase === 'finished', 'the early game to end');
  assert.deepEqual(c.state.result, { winner: null, reason: 'abandoned', by: 1 }); // Di is to move and gave up: she walked away
  step(
    'giving up before both have moved calls the game off, charged to the one who gave up when it was their move'
  );

  for (const p of [a, b, c, d]) p.socket.close();
}

// --- the clock setting ---
{
  const post = postRoom;
  for (const turnSeconds of [45, null, '60', -1])
    assert.equal((await post({ turnSeconds })).status, 400);
  step('a clock of 45 seconds, or one that is not 30, 60 or 0, is refused');

  const room = await makeRoom({ fill: 'random', starts: 'creator', turnSeconds: 60 });
  const a = player(room, 'Ann');
  const b = player(room, 'Bob');
  await b.until((p) => p.state?.phase === 'playing', 'the one-minute game to start');
  assert.equal(b.state.turnSeconds, 60);
  assert.ok(b.state.deadline - b.state.now > 13000 && b.state.deadline - b.state.now <= 15000); // a first move is 15 seconds
  await a.until((p) => p.state?.phase === 'playing' && p.state.turn === 0, 'Ann to move');
  await callNext(a, b);
  await callNext(b, a);
  assert.ok(a.state.deadline - a.state.now > 55000 && a.state.deadline - a.state.now <= 60000);
  assert.ok(a.state.turnStartedAt <= a.state.now && a.state.now - a.state.turnStartedAt < 5000);
  const fallback = await makeRoom({ fill: 'random', starts: 'creator' });
  const c = player(fallback, 'Cy');
  const d = player(fallback, 'Di');
  await d.until((p) => p.state?.phase === 'playing', 'the default game to start');
  assert.equal(d.state.turnSeconds, 30);
  for (const p of [a, b, c, d]) p.socket.close();
  step(
    'a one-minute game gives a turn 60 seconds after the first moves, and no clock given means 30'
  );
}

// --- no limit, nudges and reactions: the waits run beside the database checks below ---
async function noLimit() {
  const room = await makeRoom({ fill: 'random', starts: 'creator', turnSeconds: 0 });
  const a = player(room, 'Ann');
  const b = player(room, 'Bob');
  await b.until((p) => p.state?.phase === 'playing', 'the no-limit game to start');
  await a.until((p) => p.state?.phase === 'playing' && p.state.turn === 0, 'Ann to move');
  for (const p of [a, b]) {
    assert.equal(p.state.deadline, null);
    assert.equal(p.state.turnSeconds, 0);
    assert.equal(typeof p.state.turnStartedAt, 'number');
  }
  await callNext(a, b); // a first move has no limit either
  await callNext(b, a);
  assert.equal(a.state.started, true);
  assert.equal(a.state.deadline, null);
  b.send({ type: 'pause' });
  await b.until((p) => p.errors.length === 1, 'a pause with no limit to be refused');
  assert.equal(b.errors[0], 'This game has no clock to pause.');
  step('with no limit there is no deadline, not even for a first move, and no pause');

  // It is Ann's turn. Bob is waiting.
  const began = b.state.turnStartedAt;
  b.send({ type: 'nudge' });
  await b.until((p) => p.errors.length === 2, 'an early nudge to be refused');
  assert.equal(b.errors[1], 'Give them a little longer.');
  assert.equal(a.nudges.length, 0);
  step('a nudge before 15 seconds is refused');

  await sleep(Math.max(0, began + 15_000 - Date.now()) + 300);
  const calmState = a.state;
  b.send({ type: 'nudge' });
  await a.until((p) => p.nudges.length === 1, 'Ann to be nudged');
  await b.until((p) => p.nudges.length === 1, 'Bob to get his own nudge back');
  assert.equal(a.nudges[0].from, 1);
  assert.ok(a.nudges[0].nextAt - Date.now() > 9000 && a.nudges[0].nextAt - Date.now() <= 10500);
  assert.equal(a.state, calmState); // no new state was sent: the game is not touched
  assert.deepEqual([a.state.called.length, a.state.deadline, a.state.turn], [2, null, 0]);
  b.send({ type: 'nudge' });
  await b.until((p) => p.errors.length === 3, 'a second nudge at once to be refused');
  assert.equal(b.errors[2], 'You can nudge again in a moment.');
  assert.equal(a.nudges.length, 1);
  a.send({ type: 'nudge' }); // Ann cannot nudge herself on her own turn; it is dropped without a word
  await sleep(300);
  assert.equal(a.errors.length, 0);
  assert.equal(b.nudges.length, 1);
  step('a nudge after 15 seconds arrives and changes nothing, and a second at once is refused');

  await sleep(11_000);
  b.send({ type: 'nudge' });
  await a.until((p) => p.nudges.length === 2, 'the nudge after 11 seconds to arrive');
  assert.equal(a.state, calmState);
  step('one 11 seconds later arrives, by which time the room may have slept');

  await callNext(a, b); // 26 seconds into the turn: still fine
  assert.equal(a.state.deadline, null);
  step('a move after more than 16 seconds is fine with no limit');

  // Reactions. It is Bob's turn now.
  a.socket.send('null');
  a.socket.send('7');
  a.socket.send('"text"');
  a.socket.send('[]');
  a.send({ type: 'reaction', id: 'clap' });
  await a.until((p) => p.reactions.length === 1, 'Ann to see her reaction');
  await b.until((p) => p.reactions.length === 1, 'Bob to see the reaction');
  assert.deepEqual(b.reactions[0], { type: 'reaction', from: 0, id: 'clap' });
  assert.equal(a.closed, null);
  a.send({ type: 'reaction', id: 'gg' }); // a second from Ann at once
  b.send({ type: 'reaction', id: 'tick' }); // Bob has his own limit
  await a.until((p) => p.reactions.length === 2, 'Bob to be able to react straight away');
  await sleep(300);
  assert.deepEqual(
    a.reactions.map((r) => r.id),
    ['clap', 'tick']
  );
  assert.deepEqual(
    b.reactions.map((r) => r.id),
    ['clap', 'tick']
  );
  step(
    'a reaction reaches both, a second at once does not, and the other player has a limit of their own'
  );

  await sleep(2100);
  for (const id of ['nope', 'toString', 7, null]) a.send({ type: 'reaction', id });
  await sleep(300);
  assert.equal(b.reactions.length, 2);
  a.send({ type: 'reaction', id: 'gg' }); // the ones that were not in the list used up none of the wait
  await b.until((p) => p.reactions.length === 3, 'a reaction after a bad id');
  step('an unknown id is dropped, and does not use up the wait');

  b.socket.close();
  await a.until((p) => p.state.players[1].connected === false, 'Ann to see Bob away');
  a.send({ type: 'nudge' });
  await a.until((p) => p.errors.length === 1, 'a nudge to an absent player');
  assert.equal(a.errors[0], 'The other player is away.');
  await sleep(2100);
  const mine = a.reactions.length;
  a.send({ type: 'reaction', id: 'wow' });
  await sleep(300);
  assert.equal(a.reactions.length, mine); // no copy when it was not delivered
  const back = player(room, 'Bob', b.secret);
  await back.until((p) => p.state?.phase === 'playing', 'Bob back');
  await sleep(500);
  assert.equal(back.reactions.length, 0);
  assert.equal(back.nudges.length, 0);
  step('nobody is nudged who is away, and a player who comes back gets no old reaction or nudge');
  for (const p of [a, back]) p.socket.close();
}
const noLimitDone = noLimit();

// --- placing your own numbers ---
const manual = await makeRoom({ fill: 'manual' });
const dee = player(manual, 'Dee');
await dee.until((p) => p.state?.phase === 'waiting', 'Dee waiting');
assert.equal(dee.state.board, null);
const eve = player(manual, 'Eve');
await eve.until((p) => p.state?.phase === 'placing', 'Eve placing');
const inOrder = Array.from({ length: 25 }, (_, index) => index + 1);
dee.send({ type: 'place', board: inOrder });
eve.send({ type: 'place', board: [...inOrder].reverse() });
await dee.until((p) => p.state.phase === 'playing', 'manual game starts');
assert.deepEqual(dee.state.board, inOrder);
step('with hand-placed boards the game starts once both are in');

// --- Build: jumble, a pattern, a swap, every refusal, the caps and the setup clock; the minute's wait runs beside the rest ---
async function buildRound() {
  const room = await makeRoom({ fill: 'manual', starts: 'creator' });
  const a = player(room, 'Fay');
  await a.until((p) => p.state?.phase === 'waiting' && p.state.draft, 'Fay to get a draft');
  assert.equal(a.state.board, null);
  assert.equal(a.state.jumblesLeft, 20);
  assert.equal(a.state.deadline, null); // the clock starts when the second player is seated
  const b = player(room, 'Gus');
  await b.until((p) => p.state?.phase === 'placing' && p.state.draft, 'Gus to get a draft');
  await a.until((p) => p.state?.phase === 'placing', 'Fay to see Gus');
  assert.ok(b.state.deadline - b.state.now > 55000 && b.state.deadline - b.state.now <= 60000);
  assert.notDeepEqual(a.state.draft.board, b.state.draft.board);
  assert.equal(a.state.draft.how, 'dealt');
  step('a Build room gives each player a board to work on, and a 60-second clock once both are in');

  // A jumble is a new board from the room, and the other player is told nothing about it.
  const dealt = a.state.draft.board;
  a.send({ type: 'jumble' });
  await a.until((p) => p.state.jumblesLeft === 19, 'a jumble');
  assert.equal(a.state.draft.how, 'jumbled');
  assert.notDeepEqual(a.state.draft.board, dealt);
  assert.equal(b.state.players[0].placed, false);
  assert.ok(!JSON.stringify(b.state).includes(JSON.stringify(a.state.draft.board)));
  const snake = [
    1, 2, 3, 4, 5, 10, 9, 8, 7, 6, 11, 12, 13, 14, 15, 20, 19, 18, 17, 16, 21, 22, 23, 24, 25,
  ];
  a.send({ type: 'pattern', id: 'snake' });
  await a.until((p) => p.state.draft.pattern === 'snake', 'the Snake pattern');
  assert.deepEqual(a.state.draft.board, snake);
  assert.equal(a.state.jumblesLeft, 19); // a pattern costs no jumble
  step('a jumble and a pattern are made by the room, and shown only to the player who asked');

  const refused = [
    [{ type: 'pattern', id: 'nonsense' }, 'That pattern is not offered for this board size.'],
    [{ type: 'place', board: [1, 2, 3] }, 'A board needs every number from 1 to 25, each once.'],
    [
      { type: 'place', board: snake.map(() => 1) },
      'A board needs every number from 1 to 25, each once.',
    ],
  ];
  for (const [message, error] of refused) {
    const count = a.errors.length;
    a.send(message);
    await a.until((p) => p.errors.length > count, 'a refusal');
    assert.equal(a.errors.at(-1), error);
  }
  step('a pattern that does not exist and a board that is not a permutation are refused');

  // Gus can jumble 20 times; the 21st is refused and the board he has stays.
  for (let each = 1; each <= 20; each++) {
    b.send({ type: 'jumble' });
    await b.until((p) => p.state.jumblesLeft === 20 - each, 'jumble ' + each, 10000);
  }
  const lastDraft = b.state.draft.board;
  b.send({ type: 'jumble' });
  await b.until((p) => p.errors.length > 0, 'the 21st jumble refused');
  assert.equal(b.errors.at(-1), 'No jumbles left. Swap cells or pick a pattern.');
  assert.deepEqual(b.state.draft.board, lastDraft);
  step('twenty jumbles are allowed and the twenty-first is refused');

  // Fay swaps two cells of Snake and uses it; Gus is only told that she is ready.
  const swapped = [...snake];
  [swapped[0], swapped[24]] = [swapped[24], swapped[0]];
  a.send({ type: 'place', board: swapped });
  await a.until((p) => p.state.board !== null, 'Fay to use her board');
  assert.deepEqual(a.state.board, swapped);
  assert.equal(a.state.draft, null);
  await b.until((p) => p.state.players[0].placed, 'Gus to see Fay ready');
  assert.equal(b.state.phase, 'placing');
  assert.ok(!JSON.stringify(b.state).includes(JSON.stringify(swapped)));
  a.send({ type: 'jumble' });
  await a.until(
    (p) => p.errors.at(-1) === 'Your board is already set.',
    'a jumble after the board is set'
  );
  step('a board with two cells swapped is used, and the other player only sees that she is ready');

  // The minute runs out for Gus: the board on his screen is played, nobody is charged.
  await b.until((p) => p.state.phase === 'playing', 'the setup clock to run out', 65000);
  assert.deepEqual(b.state.board, lastDraft);
  assert.equal(b.state.boardByClock, true);
  assert.equal(a.state.boardByClock, false);
  assert.equal(b.state.result, null);
  assert.ok(b.state.deadline - b.state.now > 13000 && b.state.deadline - b.state.now <= 15000); // the first move's 15 seconds
  await a.until((p) => p.state.phase === 'playing', 'Fay to see the game start');
  await callNext(a, b); // the creator starts
  for (const p of [a, b]) p.socket.close();
  step('when the setup clock runs out each board on screen is played, and the game can go on');
}
const buildDone = buildRound();

// --- tickets from the CodeOni Passport ---
{
  const room = await makeRoom({ fill: 'random', starts: 'creator' });
  const annTicket = await signTestTicket({
    sub: 'live-ann',
    kind: 'full',
    name: 'Ann',
    handle: 'ann',
  });
  let tAnn = player(room, 'Ann', undefined, annTicket);
  await tAnn.until((p) => p.state?.phase === 'waiting', 'ticket Ann waiting');
  if (!tAnn.state.players[0].account)
    throw new Error('Copy .dev.vars.example to .dev.vars and restart wrangler dev.');
  assert.deepEqual(tAnn.state.players[0].account, { kind: 'full', handle: 'ann' });

  const tBob = player(
    room,
    'Bobby',
    undefined,
    await signTestTicket({ sub: 'live-bob-guest', kind: 'guest', name: 'Bob' })
  );
  await tAnn.until((p) => p.state.players[1]?.account, 'Ann sees the guest');
  assert.deepEqual(tAnn.state.players[1].account, { kind: 'guest', handle: null });
  assert.equal(tAnn.state.players[1].name, 'Bob');
  step('a ticket names the player and marks a guest');

  const annAgain = player(
    room,
    'Ann',
    undefined,
    await signTestTicket({ sub: 'live-ann', kind: 'full', name: 'Ann', handle: 'ann' })
  );
  await annAgain.until((p) => p.state?.phase === 'playing', 'Ann on another device');
  assert.equal(annAgain.state.you, 0);
  await tAnn.until((p) => p.closed !== null, 'the old socket closes');
  assert.equal(tAnn.closed, 4000);
  tAnn = annAgain;
  step('a signed-in player gets their seat from another device');

  const merged = await signTestTicket({
    sub: 'live-bob',
    kind: 'full',
    name: 'Bob',
    handle: 'bob',
    merged_from: 'live-bob-guest',
  });
  const bobAgain = player(room, 'Bob', undefined, merged);
  await bobAgain.until((p) => p.state?.phase === 'playing', 'merged Bob seated');
  assert.equal(bobAgain.state.you, 1);
  await tAnn.until(
    (p) => p.state.players[1].account?.handle === 'bob',
    'Ann sees the full account'
  );
  assert.deepEqual(tAnn.state.players[1].account, { kind: 'full', handle: 'bob' });
  step('a seat follows a guest merged into a full account');

  for (const p of [tAnn, tBob, bobAgain]) p.socket.close();

  const good = await signTestTicket({ sub: 'live-eve', kind: 'full', name: 'Eve', handle: 'eve' });
  // Change a character in the middle of the signature: the last one carries only padding bits.
  const middle = good.lastIndexOf('.') + 1 + 40; // inside the 86-character signature
  const tampered =
    good.slice(0, middle) + (good[middle] === 'A' ? 'B' : 'A') + good.slice(middle + 1);
  const expired = await signTestTicket(
    { sub: 'live-eve', kind: 'full', name: 'Eve', handle: 'eve' },
    { expiresIn: -1 }
  );
  for (const ticket of [tampered, expired]) {
    const fresh = await makeRoom();
    const p = player(fresh, 'Eve', undefined, ticket);
    await p.until((s) => s.state?.phase === 'waiting', 'Eve seated');
    assert.equal(p.state.players[0].account, null);
    p.socket.close();
  }
  step("a bad ticket falls back to the browser's secret");

  const other = await makeRoom();
  const wrong = player(
    other,
    'Fay',
    undefined,
    await signTestTicket(
      { sub: 'live-fay', kind: 'full', name: 'Fay', handle: 'fay' },
      { aud: 'dink' }
    )
  );
  await wrong.until((s) => s.state?.phase === 'waiting', 'Fay seated');
  assert.equal(wrong.state.players[0].account, null);
  wrong.socket.close();
  step('a ticket for another game is not taken');
}

// --- game records ---
// The local database outlives runs, so every account here is new each run.
{
  const run = crypto.randomUUID().slice(0, 8);
  const ticketFor = (sub, kind, name, handle, merged_from) =>
    signTestTicket({ sub, kind, name, handle, ...(merged_from ? { merged_from } : {}) });
  const authed = (path, ticket) =>
    fetch(site + path, { headers: { Authorization: 'Bearer ' + ticket } }).then((r) => r.json());
  const games = async (sub, kind, name, handle, merged_from) =>
    (await authed('/api/me/games', await ticketFor(sub, kind, name, handle, merged_from))).games;

  /** Whoever's turn it is calls the first number of their own board that is not called yet, until the game is over. */
  async function playToEnd(a, b) {
    const seated = [a, b];
    while (a.state.phase === 'playing') {
      const mover = seated[a.state.turn];
      await mover.until(
        (p) => p.state.turn === p.state.you || p.state.phase !== 'playing',
        'the mover to know it is their turn'
      );
      if (mover.state.phase !== 'playing') break;
      const count = mover.state.called.length;
      mover.send({
        type: 'call',
        number: mover.state.board.find((value) => !mover.state.called.includes(value)),
      });
      await a.until(
        (p) => p.state.called.length > count || p.state.phase !== 'playing',
        'the call to land'
      );
      await b.until(
        (p) => p.state.called.length > count || p.state.phase !== 'playing',
        'the call to land for the second player'
      );
    }
    await a.until((p) => p.state.phase === 'finished', 'the end');
    await b.until((p) => p.state.phase === 'finished', 'the end for the second player');
  }
  const failNext = (code, mode) =>
    fetch(site + '/api/rooms/' + code + '/fail-next-record', {
      method: 'POST',
      body: JSON.stringify({ mode }),
    }).then((r) => assert.equal(r.status, 200));
  /** A fresh room with a full account in the first seat and a guest in the second. */
  async function freshGame(tag, fullHandle) {
    const room = await makeRoom({ fill: 'random', starts: 'creator' });
    const a = player(
      room,
      'Ann',
      undefined,
      await ticketFor(`live-ann${tag}-${run}`, 'full', 'Ann', fullHandle)
    );
    await a.until((p) => p.state?.phase === 'waiting', 'Ann waiting');
    const b = player(
      room,
      'Bob',
      undefined,
      await ticketFor(`live-bob${tag}-${run}`, 'guest', 'Bob')
    );
    await a.until((p) => p.state.phase === 'playing', 'the game to start');
    await b.until((p) => p.state?.phase === 'playing', 'Bob playing');
    return { room, a, b };
  }
  const outcomeOf = (state, seat) =>
    state.result.winner === null ? 'draw' : state.result.winner === seat ? 'win' : 'loss';

  const handle = `live_ann_${run}`;
  const first = await freshGame('', handle);
  await playToEnd(first.a, first.b);
  await sleep(1500);
  let annGames = await games(`live-ann-${run}`, 'full', 'Ann', handle);
  const bobGames = await games(`live-bob-${run}`, 'guest', 'Bob');
  assert.equal(annGames.length, 1);
  assert.equal(annGames[0].opponent.kind, 'guest');
  assert.equal(annGames[0].opponent.name, 'Bob');
  assert.equal(annGames[0].outcome, outcomeOf(first.a.state, 0));
  assert.equal(bobGames.length, 1);
  assert.equal(bobGames[0].outcome, outcomeOf(first.a.state, 1));
  step('a finished game is recorded once, for both players');

  first.a.send({ type: 'rematch' });
  first.b.send({ type: 'rematch' });
  await first.a.until((p) => p.state.phase === 'playing' && p.state.round === 2, 'round two');
  await first.b.until(
    (p) => p.state.phase === 'playing' && p.state.round === 2,
    'round two for Bob'
  );
  await playToEnd(first.a, first.b);
  await sleep(1500);
  annGames = await games(`live-ann-${run}`, 'full', 'Ann', handle);
  assert.equal(annGames.length, 2);
  assert.notEqual(annGames[0].id, annGames[1].id);
  step('a rematch is a game of its own');

  const before = await freshGame('3', `live_ann3_${run}`);
  await failNext(before.room, 'before');
  await playToEnd(before.a, before.b);
  assert.equal((await games(`live-ann3-${run}`, 'full', 'Ann', `live_ann3_${run}`)).length, 0);
  let found = 0;
  for (let i = 0; i < 25 && found !== 1; i++) {
    await sleep(1000);
    found = (await games(`live-ann3-${run}`, 'full', 'Ann', `live_ann3_${run}`)).length;
  }
  assert.equal(found, 1);
  step("a failed write is retried by the room's alarm");

  const after = await freshGame('4', `live_ann4_${run}`);
  await failNext(after.room, 'after');
  await playToEnd(after.a, after.b);
  await sleep(25000);
  assert.equal((await games(`live-ann4-${run}`, 'full', 'Ann', `live_ann4_${run}`)).length, 1);
  // The room must not be stuck on that record: the next round in the same room is recorded too.
  after.a.send({ type: 'rematch' });
  after.b.send({ type: 'rematch' });
  await after.a.until((p) => p.state.phase === 'playing' && p.state.round === 2, 'round two');
  await after.b.until(
    (p) => p.state.phase === 'playing' && p.state.round === 2,
    'round two for Bob'
  );
  await playToEnd(after.a, after.b);
  await sleep(1500);
  assert.equal((await games(`live-ann4-${run}`, 'full', 'Ann', `live_ann4_${run}`)).length, 2);
  step(
    'a write that succeeded but looked failed is not recorded twice, and does not hold up the next game'
  );

  const profile = await fetch(site + '/api/players/' + handle, {
    headers: { Authorization: 'Bearer ' + (await ticketFor(`live-bob-${run}`, 'guest', 'Bob')) },
  }).then((r) => r.json());
  assert.equal(profile.people.played, 2);
  const mine = await games(`live-bob-${run}`, 'guest', 'Bob');
  const tally = (outcome) => mine.filter((g) => g.outcome === outcome).length;
  assert.deepEqual(profile.headToHead, {
    wins: tally('win'),
    losses: tally('loss'),
    draws: tally('draw'),
  });
  assert.equal(profile.headToHead.wins + profile.headToHead.losses + profile.headToHead.draws, 2);
  step("a signed-in player's profile shows their stats and your record against them");

  const merged = await ticketFor(
    `live-bobfull-${run}`,
    'full',
    'Bob',
    `live_bob_${run}`,
    `live-bob-${run}`
  );
  const me = await authed('/api/me', merged);
  assert.equal(me.people.played, 2);
  step("a guest's games follow the account it merged into");

  const noRoom = await fetch(site + '/api/rooms/zzzzzz/fail-next-record', {
    method: 'POST',
    body: JSON.stringify({ mode: 'before' }),
  });
  assert.equal(noRoom.status, 404);
  const hook = await fetch(site + '/api/rooms/' + first.room + '/fail-next-record', {
    method: 'POST',
    body: JSON.stringify({ mode: 'before' }),
    headers: { Origin: 'https://evil.example' },
  });
  assert.equal(hook.status, 403);
  step('another site cannot use the test hook, and a code with no room cannot be given one');

  // A game called off is no game, and counts only against the player who stopped responding.
  {
    const abandoned = async (sub, kind, name, tag) =>
      (
        await authed(
          '/api/me',
          await ticketFor(sub, kind, name, kind === 'full' ? `live_abn_${tag}_${run}` : undefined)
        )
      ).abandonedLast30Days;
    const listed = async (sub, kind, name, tag) =>
      (await games(sub, kind, name, kind === 'full' ? `live_abn_${tag}_${run}` : undefined)).length;
    const timed = await freshGame('t', `live_abn_t_${run}`); // Ann moves; Bob's first move is left to run out, below
    const instant = await freshGame('i', `live_abn_i_${run}`);
    const walked = await freshGame('w', `live_abn_w_${run}`);
    const waiting = await freshGame('x', `live_abn_x_${run}`); // Ann, who was waiting, never moves: nobody is charged
    await callNext(timed.a, timed.b);

    // Bob calls it off a moment into Ann's first move: nobody is charged, however it looks.
    instant.b.send({ type: 'give-up', callOff: true });
    await instant.a.until((p) => p.state.phase === 'finished', 'the game to be called off');
    assert.deepEqual(instant.a.state.result, { winner: null, reason: 'abandoned', by: null });
    // Ann, who is to move, walks away: it is hers.
    walked.a.send({ type: 'give-up', callOff: true });
    await walked.b.until((p) => p.state.phase === 'finished', 'the walked-away game to end');
    assert.deepEqual(walked.b.state.result, { winner: null, reason: 'abandoned', by: 0 });
    await sleep(1500);
    assert.equal(await abandoned(`live-anni-${run}`, 'full', 'Ann', 'i'), 0);
    assert.equal(await abandoned(`live-bobi-${run}`, 'guest', 'Bob'), 0);
    assert.equal(await abandoned(`live-annw-${run}`, 'full', 'Ann', 'w'), 1);
    assert.equal(await abandoned(`live-bobw-${run}`, 'guest', 'Bob'), 0);
    assert.equal(await listed(`live-annw-${run}`, 'full', 'Ann', 'w'), 0);
    assert.equal(await listed(`live-bobw-${run}`, 'guest', 'Bob'), 0);
    step(
      'a call-off a moment into the other first move charges nobody, one by the player to move charges them, and neither is a game'
    );

    await timed.a.until((p) => p.state.phase === 'finished', 'the first move to run out', 20000);
    assert.deepEqual(timed.a.state.result, { winner: null, reason: 'abandoned', by: 1 });
    await waiting.a.until(
      (p) => p.state.phase === 'finished',
      'the waiting player to time out',
      20000
    );
    assert.deepEqual(waiting.a.state.result, { winner: null, reason: 'abandoned', by: null });
    await sleep(1500);
    assert.equal(await abandoned(`live-annt-${run}`, 'full', 'Ann', 't'), 0);
    assert.equal(await abandoned(`live-bobt-${run}`, 'guest', 'Bob'), 1);
    assert.equal(await abandoned(`live-annx-${run}`, 'full', 'Ann', 'x'), 0);
    assert.equal(await abandoned(`live-bobx-${run}`, 'guest', 'Bob'), 0);
    step(
      'a first move that runs out counts only against a player who began the round, never one who was waiting'
    );
    for (const p of [timed, instant, walked, waiting]) for (const q of [p.a, p.b]) q.socket.close();
  }

  // A game against the computer, played here at random, reported the way the app's own fetch sends it.
  {
    const lines = [];
    for (let r = 0; r < 5; r++)
      lines.push(
        [0, 1, 2, 3, 4].map((c) => r * 5 + c),
        [0, 1, 2, 3, 4].map((c) => c * 5 + r)
      );
    lines.push([0, 6, 12, 18, 24], [4, 8, 12, 16, 20]);
    const shuffled = () =>
      Array.from({ length: 25 }, (_, i) => i + 1).sort(() => Math.random() - 0.5);
    const boards = [shuffled(), shuffled()];
    const scoreOf = (board, called) =>
      lines.filter((line) => line.every((i) => called.includes(board[i]))).length;
    const called = [];
    let result = null;
    for (const n of shuffled()) {
      called.push(n);
      const [a, b] = boards.map((board) => scoreOf(board, called));
      if (a >= 5 || b >= 5) {
        result =
          a >= 5 && b >= 5
            ? { winner: null, reason: 'draw' }
            : { winner: a >= 5 ? 0 : 1, reason: 'win' };
        break;
      }
    }
    const report = {
      id: crypto.randomUUID(),
      startedAt: Date.now() - 60000,
      word: 'BINGO',
      boards,
      called,
      result,
    };
    const guest = await ticketFor(`live-solo-${run}`, 'guest', 'Solo');
    const send = () =>
      fetch(site + '/api/games/computer', {
        method: 'POST',
        body: JSON.stringify(report),
        headers: {
          Origin: site,
          'Sec-Fetch-Site': 'same-origin',
          'Sec-Fetch-Mode': 'cors',
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + guest,
        },
      });
    const played = async () => (await authed('/api/me', guest)).computer.played;
    const beforeCount = await played();
    for (let i = 0; i < 2; i++) assert.equal((await send()).status, 200);
    assert.equal((await played()) - beforeCount, 1);
    assert.equal((await authed('/api/me', guest)).people.played, 0);
    step('a game against the computer is counted once');
  }

  for (const p of [first.a, first.b, before.a, before.b, after.a, after.b]) p.socket.close();
}

await noLimitDone;
await buildDone;
for (const p of [ann, bob, dee, eve]) p.socket.close();
console.log('All checks passed.');
