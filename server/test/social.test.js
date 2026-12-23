'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../../games/corner-pocket/shared/economy.js');
const { serve, sleep, until } = require('./helpers.js');

const table = (more) => Object.assign({ venue: 'break-room', game: '8ball' }, more);
const poor = (s, id, n) => s.app.profiles.change(id, (p) => { p.coins = n; return { ok: true, events: [] }; });

test('friends: ask, accept, see who is about, remove, block', async (t) => {
  const s = await serve(t), a = await s.player('ann'), b = await s.player('bob'), fr = (c, o) => s.api(o ? 'POST' : 'GET', 'friends', o, c.token);
  assert.equal((await fr(a, { do: 'add', username: 'nobody' })).error, 'no-user'); assert.equal((await fr(a, { do: 'add', username: 'ANN' })).error, 'self');
  const asked = await fr(a, { do: 'add', username: 'BOB' }); assert.equal(asked.outgoing[0].name, 'bob'); await b.wait('friends');
  assert.equal((await fr(a, { do: 'add', username: 'bob' })).error, 'already'); assert.equal((await fr(a, { do: 'accept', id: b.id })).error, 'no-request', 'you cannot accept your own request');
  const got = await fr(b); assert.equal(got.incoming[0].username, 'ann'); assert.equal(got.friends.length, 0);
  const yes = await fr(b, { do: 'accept', id: a.id }); assert.equal(yes.friends[0].status, 'online'); assert.equal((await fr(a)).friends[0].id, b.id);
  a.send({ t: 'house', ...table() }); await a.wait('matchStart'); await b.next('friends'); assert.equal((await fr(b)).friends[0].status, 'playing');
  a.ws.terminate(); await until(async () => (await fr(b)).friends[0].status === 'offline');
  assert.equal((await fr(b, { do: 'remove', id: a.id })).friends.length, 0); assert.equal((await fr(a)).friends.length, 0);
  // asking each other makes you friends
  await fr(a, { do: 'add', username: 'bob' }); assert.equal((await fr(b, { do: 'add', username: 'ann' })).friends.length, 1);
  assert.equal((await fr(b, { do: 'block', id: a.id })).friends.length, 0); assert.equal((await fr(a, { do: 'add', username: 'bob' })).error, 'no-user');
  await fr(b, { do: 'add', username: 'ann' }); assert.equal((await fr(a)).incoming.length, 1, 'adding someone lifts your block');
  assert.equal((await fr(a, { do: 'decline', id: b.id })).incoming.length, 0); assert.equal((await fr(a, { do: 'explode', id: 1 })).error, 'bad-action'); assert.equal((await fr(a, { do: 'accept', id: 'x' })).error, 'no-user');
});

test('challenges: friendly, staked, declined, cancelled, expired, refused', async (t) => {
  const s = await serve(t, { times: { challenge: 150 } }), a = await s.player('ann'), b = await s.player('bob');
  a.send({ t: 'challenge', to: b.id, ...table({ friendly: true }) });
  const c = await b.next('challenge'); assert.equal(c.from.name, 'ann'); assert.equal(c.friendly, true); assert.equal((await a.wait('challengeSent')).id, c.id);
  a.send({ t: 'challengeReply', id: c.id, accept: true }); assert.equal((await a.next('challengeOff')).why, 'expired', 'only the person challenged can accept');
  b.send({ t: 'challengeReply', id: c.id, accept: true }); const m = await a.next('matchStart'); assert.equal(m.friendly, true);
  b.send({ t: 'resign' }); const e = await a.next('matchEnd'); assert.equal(e.settle.xp.total, 0); assert.equal(e.settle.rating, 0); assert.equal(s.coins(a.id), 500); assert.equal(s.coins(b.id), 500); assert.equal(e.profile.stats.played, 0); assert.equal(e.canRematch, true);
  assert.equal((await s.api('GET', 'history', undefined, a.token)).rows[0].friendly, true);

  a.send({ t: 'challenge', to: b.id, ...table() }); const c2 = await b.next('challenge', (x) => !x.friendly); b.send({ t: 'challengeReply', id: c2.id, accept: false }); assert.equal((await a.next('challengeOff')).why, 'declined');
  a.send({ t: 'challenge', to: b.id, ...table() }); await b.next('challenge'); a.send({ t: 'challengeCancel', id: (await a.wait('challengeSent', (x) => x.id !== c.id && x.id !== c2.id)).id }); assert.equal((await b.next('challengeOff')).why, 'cancelled');
  a.send({ t: 'challenge', to: b.id, ...table() }); await b.next('challenge'); const [x, y] = await Promise.all([a.next('challengeOff'), b.next('challengeOff')]); assert.equal(x.why, 'expired'); assert.equal(y.why, 'expired');

  a.send({ t: 'challenge', to: a.id, ...table() }); assert.equal((await a.next('error')).error, 'self');
  a.send({ t: 'challenge', to: 999, ...table() }); assert.equal((await a.next('error')).error, 'offline');
  b.send({ t: 'house', ...table() }); await b.next('matchStart'); a.send({ t: 'challenge', to: b.id, ...table() }); assert.equal((await a.next('error')).error, 'busy', 'busy means them, in-match means you'); b.send({ t: 'resign' }); await b.next('matchEnd');
  poor(s, b.id, 5); a.send({ t: 'challenge', to: b.id, ...table() }); assert.equal((await a.next('error')).error, 'opp-coins'); poor(s, b.id, 500);
  a.send({ t: 'challenge', to: b.id, ...table() }); const c3 = await b.next('challenge'); poor(s, a.id, 0); b.send({ t: 'challengeReply', id: c3.id, accept: true });
  assert.equal((await a.next('error')).error, 'coins'); assert.equal((await b.next('challengeOff')).why, 'opp-coins'); assert.equal(s.coins(b.id), 500, 'nobody pays when one cannot');
  poor(s, a.id, 500); a.send({ t: 'challenge', to: b.id, ...table() }); await b.next('challenge'); a.ws.terminate(); assert.equal((await b.next('challengeOff')).why, 'offline');
});

test('private rooms', async (t) => {
  const s = await serve(t, { times: { room: 400 } }), a = await s.player('ann'), b = await s.player('bob');
  a.send({ t: 'roomOpen', ...table({ friendly: true }) }); const r = await a.next('room'); assert.match(r.code, /^[A-HJKMNP-Z2-9]{5}$/);
  a.send({ t: 'roomJoin', code: r.code }); assert.equal((await a.next('error')).error, 'self'); b.send({ t: 'roomJoin', code: 'AAAAA' }); assert.equal((await b.next('error')).error, 'no-room');
  b.send({ t: 'roomJoin', code: ' ' + r.code.toLowerCase() + ' ' }); const m = await a.next('matchStart'); assert.equal(m.friendly, true); assert.ok(a.log.some((x) => x.t === 'room' && x.off));
  b.send({ t: 'resign' }); await a.next('matchEnd'); b.send({ t: 'roomJoin', code: r.code }); assert.equal((await b.next('error')).error, 'no-room', 'a code works once');
  a.send({ t: 'roomOpen', ...table() }); await a.next('room', (x) => x.code); a.send({ t: 'roomClose' }); assert.equal((await a.next('room')).off, true);
  a.send({ t: 'roomOpen', ...table() }); const r2 = await a.next('room', (x) => x.code); assert.equal((await a.next('room')).off, true, 'codes run out'); b.send({ t: 'roomJoin', code: r2.code }); assert.equal((await b.next('error')).error, 'no-room');
  a.send({ t: 'roomOpen', ...table() }); const r3 = await a.next('room', (x) => x.code); a.send({ t: 'queue', ...table() }); assert.equal((await a.next('room')).off, true); b.send({ t: 'roomJoin', code: r3.code }); assert.equal((await b.next('error')).error, 'no-room', 'queueing closes the room');
});

const CUP = E.TOURNAMENTS[0];
const ready = (s, c) => s.app.profiles.change(c.id, (p) => { p.xp = E.levelFloor(CUP.level); p.coins = 1000; return { ok: true, events: [] }; });
const ledger = (s, id, why) => s.app.db.q("SELECT TOTAL(delta) AS n FROM ledger WHERE user_id = ? AND why = ? AND kind = 'coins'").get(id, why).n;

test('tournament: join, leave, fill with house players, play to the end', async (t) => {
  const s = await serve(t, { times: { tourneyFill: 200 } }), a = await s.player('ann'), b = await s.player('bob'), c = await s.player('cat');
  a.send({ t: 'tourneyJoin', id: CUP.id }); assert.equal((await a.next('error')).error, 'level');
  [a, b, c].forEach((x) => ready(s, x));
  a.send({ t: 'tourneyJoin', id: CUP.id }); const w = await a.next('tourney'); assert.equal(w.state, 'waiting'); assert.equal(w.players.length, 1); assert.equal(s.coins(a.id), 1000 - CUP.entry);
  c.send({ t: 'tourneyJoin', id: CUP.id }); await a.next('tourney', (m) => m.players.length === 2);
  assert.deepEqual((await s.api('GET', 'tournaments', undefined, a.token)).list[0], { id: CUP.id, waiting: 2, joined: true });
  a.send({ t: 'queue', ...table() }); assert.equal((await a.next('error')).error, 'in-match', 'one place at a time');
  c.send({ t: 'tourneyLeave' }); await c.next('tourney', (m) => m.state === 'off'); assert.equal(s.coins(c.id), 1000, 'leaving early costs nothing');
  b.send({ t: 'tourneyJoin', id: CUP.id }); a.auto = b.auto = 'bot4';
  const [oa, ob] = await Promise.all([a, b].map((x) => x.wait('tourney', (m) => m.state === 'over', 50000)));
  const br = a.log.find((m) => m.t === 'tourney' && m.state === 'bracket'); assert.equal(br.players.length, 8); assert.deepEqual(br.bracket.map((r) => r.length), [4, 2, 1]); assert.equal(br.players.filter((p) => !p.bot).length, 2); assert.equal(new Set(br.players.map((p) => p.name)).size, 8);
  assert.ok(br.bracket[0].every((tie) => tie.filter((p) => !p.bot).length <= 1), 'people start in different ties');
  assert.ok(a.log.filter((m) => m.t === 'matchStart').every((m) => m.free && m.game === '8ball' && m.venue === CUP.venue && m.label.startsWith(CUP.name)));
  for (const [x, o] of [[a, oa], [b, ob]]) {
    const wins = x.log.filter((m) => m.t === 'matchEnd' && m.result.winner === x.log.find((y) => y.t === 'matchStart' && y.id === m.result.id).seat).length;
    assert.equal(o.place, [3, 2, 1, 0][wins]); assert.equal(o.prize, CUP.prizes[o.place] || 0); assert.equal(ledger(s, x.id, 'tournament'), o.prize); assert.equal(ledger(s, x.id, 'tournament-entry') + ledger(s, x.id, 'refund'), -CUP.entry); assert.equal(ledger(s, x.id, 'pot'), 0);
    assert.ok(x.log.filter((m) => m.t === 'matchEnd').every((m) => m.canRematch === false)); assert.equal(s.app.matches.busy(x.id), false);
  }
  assert.equal(s.app.db.q('SELECT COUNT(*) AS n FROM stakes').get().n, 0); await until(() => s.app.tourneys.live() === 0);
});

test('tournament: eight people start at once, and one of them wins it', async (t) => {
  const s = await serve(t, { limits: { registerIp: [99, 60000] } }), all = await Promise.all(Array.from({ length: 8 }, (_, i) => s.player('player' + i)));
  all.forEach((x) => { ready(s, x); x.auto = 'bot4'; x.send({ t: 'tourneyJoin', id: CUP.id }); });
  const over = await Promise.all(all.map((x) => x.wait('tourney', (m) => m.state === 'over', 90000)));
  assert.deepEqual(over.map((o) => o.place).sort(), [0, 1, 2, 2, 3, 3, 3, 3]);
  // everything paid in is paid out
  assert.equal(all.reduce((n, x) => n + ledger(s, x.id, 'tournament') + ledger(s, x.id, 'tournament-entry'), 0), 0);
  const champ = all[over.findIndex((o) => o.place === 0)]; await until(() => champ.profile.stats.tourneyWins === 1); assert.ok(champ.log.some((m) => m.t === 'profile' && m.why === 'tournament'));
});

test('tournament: walking out between rounds sends the opponent through', async (t) => {
  const s = await serve(t, { times: { tourneyBreak: 60000 } }), all = await Promise.all(Array.from({ length: 8 }, (_, i) => s.player('player' + i)));
  all.forEach((x) => { ready(s, x); x.send({ t: 'tourneyJoin', id: CUP.id }); }); await Promise.all(all.map((x) => x.wait('tourney', (m) => m.state === 'bracket')));
  const seats = all[0].log.findLast((m) => m.t === 'tourney').bracket[0].map((tie) => tie.map((p) => all.find((x) => x.id === p.id)));
  // the first seat of every tie leaves, then the first of each semi-final, then a finalist
  for (const [x] of seats) { x.send({ t: 'tourneyLeave' }); const o = await x.wait('tourney', (m) => m.state === 'over'); assert.equal(o.place, 3); assert.equal(o.prize, 0); }
  const q = seats.map((x) => x[1]); await q[1].wait('notice');
  for (const x of [q[0], q[2]]) { x.send({ t: 'tourneyLeave' }); assert.equal((await x.wait('tourney', (m) => m.state === 'over')).place, 2); }
  q[1].send({ t: 'tourneyLeave' }); assert.equal((await q[1].wait('tourney', (m) => m.state === 'over')).prize, CUP.prizes[1]); const win = await q[3].wait('tourney', (m) => m.state === 'over'); assert.equal(win.place, 0); assert.equal(win.prize, CUP.prizes[0]);
  assert.equal(all.reduce((n, x) => n + s.coins(x.id), 0), 8000); assert.equal(s.app.tourneys.live(), 0); assert.ok(all.every((x) => !s.app.matches.busy(x.id)));
});

test('tournament entries come back if the server stops, whether waiting or playing', async (t) => {
  const s = await serve(t, { times: { tourneyFill: 60 } }), a = await s.player('ann'), b = await s.player('bob'); ready(s, a); ready(s, b);
  a.send({ t: 'tourneyJoin', id: CUP.id }); await a.wait('matchStart'); s.app.cfg.times.tourneyFill = 60000;
  b.send({ t: 'tourneyJoin', id: CUP.id }); await b.wait('tourney'); assert.equal(s.coins(a.id), 1000 - CUP.entry); assert.equal(s.coins(b.id), 1000 - CUP.entry);
  let end; const db = s.app.db, close = db.close; db.close = () => { end = [s.coins(a.id), s.coins(b.id)]; close(); };
  await s.app.close(); assert.deepEqual(end, [1000, 1000]);
});

test('a result that cannot be saved returns the stakes, and calls a tournament off', async (t) => {
  const s = await serve(t, { times: { tourneyFill: 30, tourneyBreak: 10 } }), a = await s.player('ann'), b = await s.player('bob'), logs = [], C = require('../../games/corner-pocket/shared/career.js'), settle = C.settle; s.app.log = (x) => logs.push(x);
  t.after(() => { C.settle = settle; }); let calls = 0; C.settle = function () { if (++calls % 2 === 0) throw new Error('disk trouble'); return settle.apply(this, arguments); };      // the second player's half fails
  a.send({ t: 'queue', ...table() }); await a.wait('queued'); b.send({ t: 'queue', ...table() }); await b.wait('matchStart'); b.send({ t: 'resign' });
  await Promise.all([a, b].map((x) => x.wait('notice'))); assert.equal(a.log.filter((m) => m.t === 'hello').at(-1).inMatch, false); assert.equal(a.count('matchEnd'), 0);
  assert.deepEqual([s.coins(a.id), s.coins(b.id)], [500, 500]); assert.deepEqual([s.app.accounts.byId(a.id).played, s.app.accounts.byId(b.id).played], [0, 0], 'all or nothing'); assert.equal(s.app.db.q('SELECT COUNT(*) AS n FROM stakes').get().n, 0); assert.equal(logs.length, 1);
  C.settle = () => { throw new Error('disk trouble'); }; ready(s, a); ready(s, b); a.send({ t: 'tourneyJoin', id: CUP.id }); await a.wait('tourney'); b.send({ t: 'tourneyJoin', id: CUP.id });
  await Promise.all([a, b].map((x) => x.next('matchStart'))); a.send({ t: 'resign' }); await Promise.all([a, b].map((x) => x.wait('tourney', (m) => m.state === 'off'))); assert.deepEqual([s.coins(a.id), s.coins(b.id)], [1000, 1000]);
  C.settle = settle; b.send({ t: 'resign' }); await b.wait('matchEnd'); await sleep(80); assert.equal(b.count('matchStart'), 2, 'no further rounds'); assert.equal(s.coins(b.id), 1000); assert.equal(s.app.matches.busy(a.id) || s.app.matches.busy(b.id), false); assert.equal(s.app.tourneys.live(), 0);
});

test('joining and leaving a tournament again and again is limited, and never costs the entry', async (t) => {
  const s = await serve(t, { limits: { challenge: [3, 60000] } }), a = await s.player('ann'); ready(s, a);
  for (let i = 0; i < 3; i++) { a.send({ t: 'tourneyJoin', id: CUP.id }); await a.next('tourney', (m) => m.state === 'waiting'); a.send({ t: 'tourneyLeave' }); await a.next('tourney', (m) => m.state === 'off'); }
  a.send({ t: 'tourneyJoin', id: CUP.id }); assert.equal((await a.next('error')).error, 'rate'); assert.equal(s.coins(a.id), 1000); assert.equal(s.app.db.q('SELECT COUNT(*) AS n FROM stakes').get().n, 0);
});

test('a room for coins names its price first, and charges only on a yes', async (t) => {
  const s = await serve(t), a = await s.player('ann'), b = await s.player('bob'), start = s.coins(b.id);
  a.send({ t: 'roomOpen', ...table() }); const r = await a.next('room', (x) => x.code); b.send({ t: 'roomJoin', code: r.code });
  const q = await b.next('room'); assert.equal(q.ask, true); assert.equal(q.venue, r.venue); assert.equal(q.from, 'ann'); assert.equal(s.coins(b.id), start);
  b.send({ t: 'roomJoin', code: r.code, ok: true }); await b.next('matchStart'); assert.ok(s.coins(b.id) < start);
});
