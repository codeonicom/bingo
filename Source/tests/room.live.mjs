// Plays against a running copy of the server, as two real players would, to
// check the room end to end: joining, a full game, a dropped connection, a
// third visitor, the turn clock and a rematch.
//
//   cp .dev.vars.example .dev.vars     (once; lets a local copy trust the development ticket key)
//   npx wrangler dev --port 8788 --local-upstream 127.0.0.1:8788   (in the repo's top folder)
//   node tests/room.live.mjs            (in Source; add an address to test another copy)
//
// It takes about 35 seconds, because it waits for one turn to run out.
import assert from 'node:assert/strict';
import { signTestTicket } from './tickets.mjs';

const site = process.argv[2] ?? 'http://127.0.0.1:8788';

async function makeRoom(settings = {}) {
  const response = await fetch(site + '/api/rooms', { method: 'POST', body: JSON.stringify(settings) });
  assert.equal(response.status, 200);
  return (await response.json()).code;
}

/** A player: a socket, the latest state the room sent, and a way to wait for a state that fits. */
function player(code, name, secret = name + '-secret-' + crypto.randomUUID(), ticket = undefined) {
  const socket = new WebSocket(site.replace(/^http/, 'ws') + '/api/rooms/' + code + '/socket');
  const me = { name, secret, socket, state: null, errors: [], closed: null, waiting: [] };
  socket.onopen = () => socket.send(JSON.stringify({ type: 'join', name, secret, ticket }));
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.type === 'error') me.errors.push(message.message);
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

// --- a room that does not exist ---
{
  const response = await fetch(site + '/api/rooms/zzzzzz/socket');
  assert.equal(response.status, 404);
  step('a code nobody made is refused');
}

// --- another site ---
{
  const made = await fetch(site + '/api/rooms', { method: 'POST', body: '{}', headers: { Origin: 'https://evil.example' } });
  assert.equal(made.status, 403);
  const code = await makeRoom();
  const socket = await fetch(site + '/api/rooms/' + code + '/socket', { headers: { Origin: 'https://evil.example' } });
  assert.equal(socket.status, 403);
  const own = await fetch(site + '/api/rooms', { method: 'POST', body: '{}', headers: { Origin: site } });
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
await ann.until((p) => p.state?.phase === 'playing' && p.state.players[1]?.connected, 'Ann sees Bob');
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
step("a call reaches the other player and passes the turn");

// Bob loses his connection and comes back with the same secret.
bob.socket.close();
await ann.until((p) => p.state.players[1].connected === false, 'Ann sees Bob away');
bob = player(code, 'Bob', bob.secret);
await bob.until((p) => p.state?.phase === 'playing', 'Bob back');
assert.equal(bob.state.you, 1);
assert.equal(bob.state.called.length, 1);
await ann.until((p) => p.state.players[1].connected === true, 'Ann sees Bob back');
step('a player who drops and returns gets their seat and the game back');

// Bob lets his turn run out: the room calls a number for him.
const before = bob.state.called.length;
await ann.until((p) => p.state.called.length === before + 1 && p.state.turn === 0, 'the clock to call for Bob', 40000);
step('the room calls a number for a player whose 30 seconds run out');

// Play it out. Each player calls the numbers of their own first rows, which is quick to win with.
const players = [ann, bob];
while (ann.state.phase === 'playing') {
  const mover = players[ann.state.turn];
  await mover.until((p) => p.state.turn === p.state.you || p.state.phase !== 'playing', 'the mover to know it is their turn');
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
step('the game ends when a player has five lines (' + scores.join(' to ') + '), and both boards are shown');

// --- rematch ---
ann.send({ type: 'rematch' });
await bob.until((p) => p.state.players[0].wantsRematch, 'Bob sees the offer');
assert.equal(bob.state.phase, 'finished');
bob.send({ type: 'rematch' });
await ann.until((p) => p.state.phase === 'playing' && p.state.round === 2, 'round two');
assert.deepEqual(ann.state.called, []);
assert.equal(ann.state.turn, 1);
step('a rematch starts when both ask, with the first turn going to the other player');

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

// --- tickets from the CodeOni Passport ---
{
  const room = await makeRoom({ fill: 'random', starts: 'creator' });
  const annTicket = await signTestTicket({ sub: 'live-ann', kind: 'full', name: 'Ann', handle: 'ann' });
  let tAnn = player(room, 'Ann', undefined, annTicket);
  await tAnn.until((p) => p.state?.phase === 'waiting', 'ticket Ann waiting');
  if (!tAnn.state.players[0].account) throw new Error('Copy .dev.vars.example to .dev.vars and restart wrangler dev.');
  assert.deepEqual(tAnn.state.players[0].account, { kind: 'full', handle: 'ann' });

  const tBob = player(room, 'Bobby', undefined, await signTestTicket({ sub: 'live-bob-guest', kind: 'guest', name: 'Bob' }));
  await tAnn.until((p) => p.state.players[1]?.account, 'Ann sees the guest');
  assert.deepEqual(tAnn.state.players[1].account, { kind: 'guest', handle: null });
  assert.equal(tAnn.state.players[1].name, 'Bob');
  step('a ticket names the player and marks a guest');

  const annAgain = player(room, 'Ann', undefined, await signTestTicket({ sub: 'live-ann', kind: 'full', name: 'Ann', handle: 'ann' }));
  await annAgain.until((p) => p.state?.phase === 'playing', 'Ann on another device');
  assert.equal(annAgain.state.you, 0);
  await tAnn.until((p) => p.closed !== null, 'the old socket closes');
  assert.equal(tAnn.closed, 4000);
  tAnn = annAgain;
  step('a signed-in player gets their seat from another device');

  const merged = await signTestTicket({ sub: 'live-bob', kind: 'full', name: 'Bob', handle: 'bob', merged_from: 'live-bob-guest' });
  const bobAgain = player(room, 'Bob', undefined, merged);
  await bobAgain.until((p) => p.state?.phase === 'playing', 'merged Bob seated');
  assert.equal(bobAgain.state.you, 1);
  await tAnn.until((p) => p.state.players[1].account?.handle === 'bob', 'Ann sees the full account');
  assert.deepEqual(tAnn.state.players[1].account, { kind: 'full', handle: 'bob' });
  step('a seat follows a guest merged into a full account');

  for (const p of [tAnn, tBob, bobAgain]) p.socket.close();

  const good = await signTestTicket({ sub: 'live-eve', kind: 'full', name: 'Eve', handle: 'eve' });
  // Change a character in the middle of the signature: the last one carries only padding bits.
  const middle = good.lastIndexOf('.') + 1 + 40; // inside the 86-character signature
  const tampered = good.slice(0, middle) + (good[middle] === 'A' ? 'B' : 'A') + good.slice(middle + 1);
  const expired = await signTestTicket({ sub: 'live-eve', kind: 'full', name: 'Eve', handle: 'eve' }, { expiresIn: -1 });
  for (const ticket of [tampered, expired]) {
    const fresh = await makeRoom();
    const p = player(fresh, 'Eve', undefined, ticket);
    await p.until((s) => s.state?.phase === 'waiting', 'Eve seated');
    assert.equal(p.state.players[0].account, null);
    p.socket.close();
  }
  step("a bad ticket falls back to the browser's secret");

  const other = await makeRoom();
  const wrong = player(other, 'Fay', undefined, await signTestTicket({ sub: 'live-fay', kind: 'full', name: 'Fay', handle: 'fay' }, { aud: 'dink' }));
  await wrong.until((s) => s.state?.phase === 'waiting', 'Fay seated');
  assert.equal(wrong.state.players[0].account, null);
  wrong.socket.close();
  step('a ticket for another game is not taken');
}

for (const p of [ann, bob, dee, eve]) p.socket.close();
console.log('All checks passed.');
