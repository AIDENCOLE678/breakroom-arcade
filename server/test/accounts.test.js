'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../../games/corner-pocket/shared/economy.js');
const { serve, until } = require('./helpers.js');

test('register, sign in, sessions and passwords', async (t) => {
  const s = await serve(t), { api } = s;
  const h = await api('GET', 'health');
  assert.deepEqual({ ok: h.ok, app: h.app, needsCode: h.needsCode, canRegister: h.canRegister, online: h.online }, { ok: true, app: 'corner-pocket', needsCode: false, canRegister: true, online: 0 });

  const base = { username: 'Sam.T', password: 'correct horse', name: '  Sam   T ' };
  for (const [change, error] of [[{ username: 'ab' }, 'bad-username'], [{ username: 'has space' }, 'bad-username'], [{ username: 'x'.repeat(21) }, 'bad-username'], [{ username: 7 }, 'bad-username'], [{ password: 'short' }, 'bad-password'], [{ password: 'x'.repeat(201) }, 'bad-password'],
    [{ name: 'S' }, 'bad-name'], [{ name: '<b>Sam</b>' }, 'bad-name'], [{ name: 'Sam\u0007' }, 'bad-name'], [{ name: '...' }, 'bad-name'], [{ name: 'x'.repeat(17) }, 'bad-name'], [{ name: null }, 'bad-name']]) assert.equal((await api('POST', 'register', { ...base, ...change })).error, error, JSON.stringify(change));

  const a = await api('POST', 'register', base);
  assert.equal(a.ok, true); assert.equal(a.user.name, 'Sam T'); assert.equal(a.user.role, 'player'); assert.deepEqual(Object.keys(a.user).sort(), ['id', 'name', 'role', 'username']);
  assert.equal(a.profile.coins, E.START.coins); assert.equal(a.summary.level.level, 1); assert.equal(a.profile.missions.list.length, 3);
  assert.equal((await api('POST', 'register', { ...base, username: 'sam.t' })).error, 'username-taken', 'usernames ignore case');
  assert.equal((await api('POST', 'register', { ...base, username: 'zoe', name: "Zoë O\u2019Neil" })).user.name, "Zoë O'Neil");

  const b = await api('POST', 'login', { username: 'SAM.T', password: 'correct horse' });
  assert.equal(b.ok, true); assert.equal(b.user.id, a.user.id); assert.notEqual(b.token, a.token);
  assert.equal((await api('POST', 'login', { username: 'sam.t', password: 'wrong password' })).error, 'bad-login');
  assert.equal((await api('POST', 'login', { username: 'nobody', password: 'wrong password' })).error, 'bad-login');
  assert.equal((await api('POST', 'login', { username: { $ne: 1 }, password: ['x'] })).error, 'bad-login');

  assert.equal((await api('GET', 'me')).status, 401);
  assert.equal((await api('GET', 'me', undefined, 'x'.repeat(43))).status, 401);
  assert.equal((await api('GET', 'me', undefined, a.token)).user.id, a.user.id);

  // only a hash of the token is stored, and the sign-in is on record without an address
  const rows = s.app.db.q('SELECT * FROM sessions').all(); assert.ok(rows.length >= 2 && !JSON.stringify(rows).includes(a.token));
  assert.ok(!JSON.stringify(s.app.db.q('SELECT * FROM users').all()).includes('correct horse'));
  assert.deepEqual(Object.keys(s.app.db.q('SELECT * FROM signins').get()).sort(), ['agent', 'at', 'id', 'user_id']);
  assert.equal(s.app.db.q('SELECT COUNT(*) AS n FROM signins WHERE user_id = ?').get(a.user.id).n, 2);

  // changing the password signs out the other devices, keeps this one
  const other = await s.connect(b.token);
  assert.equal((await api('POST', 'password', { old: 'nope nope', new: 'battery staple' }, a.token)).status, 403, 'a wrong old password is not a dead session');
  assert.equal((await api('POST', 'password', { old: 'correct horse', new: 'short' }, a.token)).error, 'bad-password');
  assert.equal((await api('POST', 'password', { old: 'correct horse', new: 'battery staple' }, a.token)).ok, true);
  assert.equal(await other.gone(), 4001);
  assert.equal((await api('GET', 'me', undefined, b.token)).status, 401); assert.equal((await api('GET', 'me', undefined, a.token)).ok, true);
  assert.equal((await api('POST', 'login', { username: 'sam.t', password: 'correct horse' })).error, 'bad-login');

  // expiry slides forward with use, and ends when it ends
  s.app.db.q('UPDATE sessions SET seen_at = 1, expires_at = ?').run(Date.now() + 5000);
  assert.equal((await api('GET', 'me', undefined, a.token)).ok, true);
  assert.ok(s.app.db.q('SELECT MAX(expires_at) AS x FROM sessions').get().x > Date.now() + 29 * 864e5);
  s.app.db.q('UPDATE sessions SET expires_at = 5').run();
  assert.equal((await api('GET', 'me', undefined, a.token)).status, 401);
  const c = await api('POST', 'login', { username: 'sam.t', password: 'battery staple' });
  assert.equal((await api('POST', 'logout', {}, c.token)).ok, true);
  assert.equal((await api('GET', 'me', undefined, c.token)).status, 401);
});

test('rename, player card, leaderboards', async (t) => {
  const s = await serve(t), a = await s.register('ann'), b = await s.register('bob');
  assert.equal((await s.api('POST', 'profile', { name: 'Queen Ann' }, a.token)).user.name, 'Queen Ann');
  assert.equal((await s.api('POST', 'profile', { name: '<img>' }, a.token)).error, 'bad-name');
  const c = await s.api('GET', 'player/' + a.user.id, undefined, b.token);
  assert.equal(c.name, 'Queen Ann'); assert.equal(c.player.rating, 1000); assert.equal(c.cue.id, 'house'); assert.equal(c.username, undefined); assert.equal(c.coins, undefined);
  assert.equal((await s.api('GET', 'player/999', undefined, b.token)).error, 'no-user');
  s.app.profiles.change(b.user.id, (p) => { p.coins = 9000; p.rating = 1300; p.stats.played = 4; p.league.points = 30; p.xp = 5000; return { ok: true, events: [] }; });
  for (const board of ['league', 'rating', 'level', 'coins']) {
    const l = await s.api('GET', 'leaderboard?board=' + board, undefined, a.token);
    assert.equal(l.rows[0].id, b.user.id, board); assert.equal(l.rows[0].rank, 1); assert.equal(l.rows[0].you, false); assert.equal(l.you.rank, 2, board);
  }
  assert.equal((await s.api('GET', 'leaderboard?board=coins', undefined, b.token)).you.value, 9000);
  assert.equal((await s.api('GET', 'leaderboard?board=constructor', undefined, b.token)).error, 'bad-board');
});

test('actions follow the career rules and are written to the ledger', async (t) => {
  const s = await serve(t), a = await s.register('ann'), act = (o) => s.api('POST', 'action', o, a.token);
  const d = await act({ do: 'daily' });
  assert.equal(d.ok, true); assert.equal(d.profile.coins, E.START.coins + d.reward.coins); assert.equal(d.summary.dailyReady, false);
  const again = await act({ do: 'daily' }); assert.equal(again.ok, false); assert.equal(again.error, 'claimed'); assert.equal(again.status, 200);
  const spin = await act({ do: 'spin' }); assert.equal(spin.ok, true); assert.ok(spin.prize.label);
  assert.equal((await act({ do: 'tip' })).ok, true);
  const before = (await s.api('GET', 'me', undefined, a.token)).profile;
  const buy = await act({ do: 'buy', type: 'cue', id: 'canteen' });
  assert.equal(buy.ok, true); assert.equal(buy.profile.coins, before.coins - 250); assert.equal((await act({ do: 'buy', type: 'cue', id: 'canteen' })).error, 'owned');
  assert.equal((await act({ do: 'equip', type: 'cue', id: 'canteen' })).profile.equip.cue, 'canteen');
  assert.equal((await act({ do: 'buy', type: 'cue', id: 'corner-office-cue' })).error, 'level');
  // nonsense never reaches the rules, and never breaks anything
  for (const o of [{}, { do: 'constructor' }, { do: 'mission', i: 'length' }, { do: 'mission', i: 99 }, { do: 'buy', type: '__proto__', id: 'x' }, { do: 'buy', type: 'cue', id: { a: 1 } }, { do: 'season', tier: 1e9 }, { do: 'crate', kind: 'toString' }, { do: 'equip', type: 'hasOwnProperty', id: 'x' }, { do: 'coins', pack: null }]) { const r = await act(o); assert.equal(r.ok, false, JSON.stringify(o)); assert.notEqual(r.error, 'server', JSON.stringify(o)); }
  const rows = s.app.db.q('SELECT kind, why, delta, balance FROM ledger WHERE user_id = ? ORDER BY id').all(a.user.id), sum = (k) => rows.filter((r) => r.kind === k).reduce((n, r) => n + r.delta, 0), u = s.app.accounts.byId(a.user.id);
  assert.equal(sum('coins'), u.coins); assert.equal(sum('gems'), u.gems); assert.equal(rows.filter((r) => r.kind === 'coins').pop().balance, u.coins);
});

test('join code and closed registration', async (t) => {
  const s = await serve(t, { joinCode: 'Tea-Time' });
  assert.equal((await s.api('GET', 'health')).needsCode, true);
  const o = { username: 'ann', password: 'long enough', name: 'Ann' };
  assert.equal((await s.api('POST', 'register', o)).error, 'bad-code'); assert.equal((await s.api('POST', 'register', { ...o, code: 'tea' })).error, 'bad-code');
  assert.equal((await s.api('POST', 'register', { ...o, code: { toString: 1, valueOf: 1 } })).error, 'bad-code');
  assert.equal((await s.api('POST', 'register', { ...o, code: ' Tea-Time ' })).ok, true);
  const c = await serve(t, { registration: 'closed' });
  assert.equal((await c.api('GET', 'health')).canRegister, false); assert.equal((await c.api('POST', 'register', o)).error, 'closed');
});

test('rate limits', async (t) => {
  const s = await serve(t, { limits: { loginUser: [3, 60000], loginIp: [6, 60000], registerIp: [2, 60000], apiUser: [20, 60000], socketRate: [1, 5] } });
  const a = await s.register('ann'); await s.register('bob');
  assert.equal((await s.api('POST', 'register', { username: 'cat', password: 'long enough', name: 'Cat' })).error, 'rate');
  const tries = await Promise.all(Array.from({ length: 5 }, () => s.api('POST', 'login', { username: 'ann', password: 'guess guess' })));
  assert.equal(tries.filter((r) => r.error === 'bad-login').length, 3, 'parallel guesses are counted too'); assert.equal(tries.filter((r) => r.status === 429).length, 2);
  assert.equal((await s.api('POST', 'login', { username: 'ann', password: 'password-ann' })).error, 'rate', 'locked for a while, even with the right password');
  assert.equal((await s.api('POST', 'login', { username: 'bob', password: 'password-bob' })).error, 'rate', 'the address is limited as well');
  const r = []; for (let i = 0; i < 24; i++) r.push((await s.api('GET', 'me', undefined, a.token)).error);
  assert.equal(r.filter((e) => e === 'rate').length, 4);
  const c = await s.connect(a.token), from = c.count('pong'); for (let i = 0; i < 50; i++) c.send({ t: 'ping' });
  await until(() => c.count('pong') > from); assert.ok(c.count('pong') - from <= 6);
});

test('bad requests are refused calmly', async (t) => {
  const s = await serve(t), a = await s.register('ann');
  assert.equal((await s.api('POST', 'login', '{"username":')).status, 400); assert.equal((await s.api('POST', 'login', '[1]')).status, 400);
  assert.equal((await s.api('POST', 'login', JSON.stringify({ username: 'x'.repeat(9000) }))).status, 413);
  assert.equal((await s.api('POST', 'login', 'a=b', null, { 'Content-Type': 'application/x-www-form-urlencoded' })).status, 415);
  assert.equal((await s.api('GET', 'nothing')).status, 404); assert.equal((await s.api('DELETE', 'me', undefined, a.token)).status, 405);
  for (const id of [{}, [1], { toString: 1, valueOf: 1 }, null, '1e999']) assert.equal((await s.api('POST', 'friends', { do: 'accept', id }, a.token)).error, 'no-user');
  const c = await s.connect(a.token);
  for (const m of ['', '{', 'null', '[]', '7', '{"t":5}', '{"t":"__proto__"}', '{"t":"constructor"}', '{"t":"queue"}', '{"t":"queue","venue":"toString"}', '{"t":"queue","venue":"break-room","game":"chess"}', '{"t":"shoot"}', '{"t":"challenge","to":{}}', '{"t":"challenge","to":{"toString":1,"valueOf":1}}', '{"t":"challengeReply","id":[1],"accept":true}', '{"t":"roomJoin","code":{"a":1}}', '{"t":"tourneyJoin","id":"constructor"}', '{"t":"rematch"}', '{"t":"house","venue":null}', '{"t":"auth","token":"x"}']) c.send(m);
  c.send({ t: 'ping' }); await c.wait('pong');
  assert.ok(!c.log.some((m) => m.error === 'server')); assert.deepEqual([...new Set(c.log.filter((m) => m.t === 'error').map((m) => m.error))].sort(), ['bad-game', 'no-room', 'no-tournament', 'no-user', 'no-venue']);
  c.send(JSON.stringify({ t: 'chat', id: 'x'.repeat(5000) })); await c.gone(); assert.equal((await s.api('GET', 'health')).ok, true);
});
