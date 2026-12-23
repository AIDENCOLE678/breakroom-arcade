'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { serve, until } = require('./helpers.js');

async function withAdmin(t, o) {
  const s = await serve(t, o), r = await s.app.accounts.add({ username: 'boss', password: 'the boss password', name: 'Boss', role: 'admin' });
  const l = await s.api('POST', 'login', { username: 'boss', password: 'the boss password' });
  return { s, id: r.user.id, token: l.token, get: (p) => s.api('GET', 'admin/' + p, undefined, l.token), post: (p, b) => s.api('POST', 'admin/' + p, b, l.token) };
}

test('admin pages are for admins only', async (t) => {
  const { s, id, get } = await withAdmin(t), p = await s.register('ann');
  for (const [m, path] of [['GET', 'overview'], ['GET', 'players'], ['GET', 'player/' + id], ['GET', 'audit'], ['POST', 'create'], ['POST', 'reset'], ['POST', 'status'], ['POST', 'role'], ['POST', 'give'], ['GET', 'nothing']]) {
    assert.equal((await s.api(m, 'admin/' + path, m === 'POST' ? { id: p.user.id, role: 'admin', coins: 5, reason: 'please' } : undefined, p.token)).status, 403, path);
    assert.equal((await s.api(m, 'admin/' + path, m === 'POST' ? {} : undefined)).status, 401, path);
  }
  assert.equal(s.app.accounts.byId(p.user.id).role, 'player'); assert.equal((await get('nothing')).status, 404); assert.equal((await get('overview')).ok, true);
  assert.equal((await s.api('POST', 'register', { username: 'sneak', password: 'long enough', name: 'Sneak', role: 'admin' })).user.role, 'player');
});

test('admin: create, reset, disable, promote, adjust, and the audit trail', async (t) => {
  const { s, id, get, post } = await withAdmin(t);
  const c = await post('create', { username: 'newbie', name: 'New Starter' }); assert.equal(c.ok, true); assert.ok(c.password.length >= 16);
  assert.equal((await post('create', { username: 'NEWBIE' })).error, 'username-taken'); assert.equal((await post('create', { username: 'no good' })).error, 'bad-username');
  const l = await s.api('POST', 'login', { username: 'newbie', password: c.password }); assert.equal(l.ok, true); assert.equal(l.user.tempPassword, true);
  const changed = await s.api('POST', 'password', { old: c.password, new: 'my own password' }, l.token); assert.equal(changed.user.tempPassword, undefined);
  const p = c.player.id, sock = await s.connect(l.token);

  // coins and gems: whole numbers, a reason, never below zero; the player sees a gift
  for (const [b, error] of [[{ coins: 5 }, 'bad-reason'], [{ coins: 1.5, reason: 'half a coin' }, 'bad-amount'], [{ coins: '50', reason: 'as text' }, 'bad-amount'], [{ reason: 'nothing at all' }, 'bad-amount'], [{ coins: 1e300, reason: 'too much' }, 'bad-amount']]) assert.equal((await post('give', { id: p, ...b })).error, error);
  const g = await post('give', { id: p, coins: 2500, gems: 5, reason: 'Best tea of the week' }); assert.equal(g.player.coins, 3000); assert.equal(g.player.gems, 15);
  const m = await sock.wait('profile', (x) => x.why === 'gift'); assert.equal(m.profile.coins, 3000); assert.deepEqual(m.events.map((e) => e.delta), [2500, 5]);
  const take = await post('give', { id: p, coins: -999999, reason: 'Counting mistake' }); assert.equal(take.player.coins, 0); assert.deepEqual(take.changed, [{ type: 'coins', delta: -3000, why: 'admin' }]); assert.match((await sock.wait('notice')).text, /Counting mistake/);
  const d = await get('player/' + p); assert.equal(d.ledger[0].delta, -3000); assert.equal(d.ledger[0].balance, 0); assert.equal(d.ledger[0].note, 'Counting mistake'); assert.equal(d.signins.length, 1); assert.equal(d.player.status, 'online'); assert.equal(JSON.stringify(d).includes('scrypt'), false);

  // a role change counts from the next request
  assert.equal((await post('role', { id: p, role: 'admin' })).player.role, 'admin'); assert.equal((await s.api('GET', 'admin/overview', undefined, l.token)).ok, true);
  assert.equal((await post('role', { id: p, role: 'player' })).player.role, 'player'); assert.equal((await s.api('GET', 'admin/overview', undefined, l.token)).status, 403); assert.equal((await post('role', { id: p, role: 'owner' })).error, 'bad-request');

  assert.equal((await post('status', { id: p, disabled: true })).player.status, 'disabled'); assert.equal(await sock.gone(), 4001); assert.equal((await s.api('GET', 'me', undefined, l.token)).status, 401);
  assert.equal((await s.api('POST', 'login', { username: 'newbie', password: 'my own password' })).error, 'disabled'); assert.equal((await s.api('POST', 'login', { username: 'newbie', password: 'not my password' })).error, 'bad-login', 'only the owner of the password learns the account is off');
  assert.equal((await post('status', { id: p, disabled: false })).ok, true); const r = await post('reset', { id: p }); assert.equal((await s.api('POST', 'login', { username: 'newbie', password: 'my own password' })).error, 'bad-login'); assert.equal((await s.api('POST', 'login', { username: 'newbie', password: r.password })).ok, true);

  // an admin cannot lock themselves out
  for (const [path, b] of [['status', { disabled: true }], ['role', { role: 'player' }], ['reset', {}]]) assert.equal((await post(path, { id, ...b })).error, 'self');
  assert.equal((await post('give', { id: 12345, coins: 5, reason: 'who is this' })).error, 'no-user');

  const a = await get('audit'); assert.deepEqual(a.rows.map((x) => x.action).reverse(), ['create player', 'adjust balance', 'adjust balance', 'make admin', 'remove admin', 'disable', 'enable', 'reset password']); assert.ok(a.rows.every((x) => x.admin === 'boss' && x.target === 'newbie')); assert.equal(JSON.stringify(a).includes(r.password), false);
});

test('admin: finding players and the numbers at the top', async (t) => {
  const { s, get } = await withAdmin(t); for (const n of ['ann', 'annabel', 'bob_1', 'cat']) await s.register(n);
  const names = async (q) => (await get('players?' + q)).rows.map((r) => r.username);
  assert.deepEqual(await names('q=ann&sort=username&dir=asc'), ['ann', 'annabel']); assert.deepEqual(await names('q=_'), ['bob_1'], 'an underscore is just an underscore'); assert.deepEqual(await names('q=%25'), []); assert.equal((await names('q=')).length, 5);
  assert.deepEqual(await names('q=' + encodeURIComponent("' OR 1=1 --")), []); assert.equal((await names('sort=password&dir=asc;DROP')).length, 5);
  s.app.profiles.change(s.app.accounts.byUsername('cat').id, (p) => { p.coins = 99999; return { ok: true, events: [] }; }); assert.equal((await names('sort=coins'))[0], 'cat');
  const x = await s.connect((await s.api('POST', 'login', { username: 'bob_1', password: 'password-bob_1' })).token); assert.equal((await names('sort=status'))[0], 'bob_1');
  x.send({ t: 'house', venue: 'break-room', game: '8ball' }); await x.wait('matchStart'); let o = await get('overview'); assert.equal(o.players, 5); assert.equal(o.online, 1); assert.equal(o.playing, 1); assert.equal(o.liveMatches, 1); assert.equal(o.coins, 4 * 500 + 99999, 'coins at stake still count');
  x.send({ t: 'resign' }); await x.wait('matchEnd'); o = await get('overview'); assert.equal(o.matchesToday, 1); assert.equal(o.coins, 4 * 500 + 99999 - 25); assert.ok(o.signinsToday >= 6);
});

test('a reset beats a password change that was already on its way, and lifts a lock-out', async (t) => {
  const { s, post } = await withAdmin(t), r = await s.register('newbie'), login = (password) => s.api('POST', 'login', { username: 'newbie', password });
  const [change, reset] = await Promise.all([s.api('POST', 'password', { old: 'password-newbie', new: 'taken over again' }, r.token), post('reset', { id: r.user.id })]);
  assert.equal(reset.ok, true); assert.equal((await login('taken over again')).error, 'bad-login', 'change said ' + (change.error || 'ok')); assert.equal((await login(reset.password)).ok, true);
  for (let i = 0; i < 11; i++) await login('wrong guess ' + i); assert.equal((await login(reset.password)).error, 'rate');
  const again = await post('reset', { id: r.user.id }); assert.equal((await login(again.password)).ok, true);
});
