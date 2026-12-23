'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../../games/corner-pocket/shared/economy.js');
const { serve, sleep, until } = require('./helpers.js');

const STAKE = E.VENUE['break-room'].stake;
const table = (more) => Object.assign({ venue: 'break-room', game: '8ball' }, more);
const sum = (s, id, ...why) => s.app.db.q(`SELECT TOTAL(delta) AS n FROM ledger WHERE kind = 'coins' AND user_id = ? AND why IN (SELECT value FROM json_each(?))`).get(id, JSON.stringify(why)).n;
const held = (s) => s.app.db.q('SELECT COUNT(*) AS n FROM stakes').get().n;
async function pairUp(s, x, y, more) { const a = s.clients.length; x.send({ t: 'queue', ...table(more) }); await x.next('queued'); y.send({ t: 'queue', ...table(more) }); return Promise.all([x.next('matchStart'), y.next('matchStart')]).then((r) => { assert.equal(s.clients.length, a); return r; }); }

test('two players queue, play a whole match and are paid once', async (t) => {
  const s = await serve(t), a = await s.player('ann'), b = await s.player('bob');
  const [ma, mb] = await pairUp(s, a, b);
  assert.equal(ma.id, mb.id); assert.notEqual(ma.seat, mb.seat); assert.equal(ma.players[ma.seat].name, 'ann'); assert.equal(ma.players[0].bot, false);
  assert.equal(s.coins(a.id), 500 - STAKE); assert.equal(s.coins(b.id), 500 - STAKE); assert.equal(held(s), 2);
  assert.equal(a.profile.coins, 500 - STAKE, 'the screen shows the stake leaving');

  // the server decides: out of turn, out of range and out of date shots change nothing
  const [on, off] = ma.state.turn === ma.seat ? [a, b] : [b, a];
  off.send({ t: 'shoot', n: 0, angle: 0, power: 1 }); assert.equal((await off.next('reject')).error, 'not-your-turn');
  on.send({ t: 'shoot', n: 9, angle: 0, power: 1 }); assert.equal((await on.next('reject')).error, 'stale');
  on.send({ t: 'shoot', n: 0, angle: 0, power: 50 }); assert.equal((await on.next('reject')).error, 'bad-power');
  on.send({ t: 'shoot', n: 0, angle: 'NaN', power: 0.5 }); assert.equal((await on.next('reject')).error, 'bad-shot');
  a.send({ t: 'chat', id: 'gl' }); assert.equal((await b.next('chat')).id, 'gl');
  a.send({ t: 'chat', id: '<b>hello</b>' }); a.send({ t: 'queue', ...table() }); assert.equal((await a.next('error')).error, 'in-match');
  assert.equal(b.count('chat'), 1);
  const w = await a.wait('presence', (m) => m.venues['break-room'] === 2); assert.equal(w.online, 2);

  a.auto = b.auto = 'bot4'; on.shoot();
  const [ea, eb] = await Promise.all([a.wait('matchEnd', null, 40000), b.wait('matchEnd', null, 40000)]);
  assert.deepEqual(ea.result, eb.result); assert.ok(ea.result.shots > 1); assert.equal(ea.canRematch, true);
  const [win, lose, ew, el] = ea.result.winner === ma.seat ? [a, b, ea, eb] : [b, a, eb, ea];
  assert.ok(ew.settle.xp.total > 0); assert.ok(ew.settle.rating > 0); assert.ok(el.settle.rating < 0); assert.equal(ew.settle.rating, -el.settle.rating);

  // not one coin made or lost between the two of them
  assert.equal(sum(s, win.id, 'stake', 'pot', 'refund'), STAKE); assert.equal(sum(s, lose.id, 'stake', 'pot', 'refund'), -STAKE); assert.equal(held(s), 0);
  for (const c of [a, b]) { assert.equal(sum(s, c.id, 'welcome', 'stake', 'pot', 'refund', 'level', 'tournament'), s.coins(c.id)); assert.equal(c.profile.coins, s.coins(c.id)); }

  const h = (await s.api('GET', 'history', undefined, win.token)).rows; assert.equal(h.length, 1);
  assert.deepEqual({ won: h[0].won, coins: h[0].coins, oppName: h[0].oppName, oppBot: h[0].oppBot, venue: h[0].venue, rating: h[0].rating }, { won: true, coins: STAKE, oppName: lose.username, oppBot: false, venue: 'break-room', rating: ew.settle.rating });

  // the same result arriving again pays nothing
  const before = [s.coins(a.id), s.coins(b.id)];
  s.app.db.q('SELECT 1 AS x').get(); assert.equal(s.app.matches.live(), 0);
  await sleep(50); assert.deepEqual([s.coins(a.id), s.coins(b.id)], before); assert.equal(a.count('matchEnd'), 1);

  // rematch: both have to agree, the break swaps, stakes are taken again
  a.auto = b.auto = null;
  a.send({ t: 'rematch', on: true }); await a.next('rematch', (m) => m.state === 'waiting'); await b.wait('rematch', (m) => m.state === 'offered');
  b.send({ t: 'rematch', on: true }); const r = await b.next('matchStart');
  assert.equal(r.state.turn, 1 - ma.state.turn); assert.equal(s.coins(a.id), before[0] - STAKE); assert.equal(s.coins(b.id), before[1] - STAKE);
  b.send({ t: 'resign' }); const e2 = await a.next('matchEnd'); assert.equal(e2.result.code, 'resign'); assert.equal(e2.result.winner, r.players.findIndex((p) => p.name === 'ann'));
  assert.equal(s.coins(b.id), before[1] - STAKE); assert.equal(s.app.accounts.byId(b.id).played, 2);
  a.send({ t: 'rematch', on: false }); assert.equal((await b.next('rematch')).state, 'off'); b.send({ t: 'rematch', on: true }); assert.equal((await b.next('rematch')).state, 'off');
});

test('a result can be settled once only, even if it is reported twice or raced by a refund', async (t) => {
  const s = await serve(t), a = await s.player('ann'), b = await s.player('bob'); await pairUp(s, a, b);
  const { m, seat } = s.app.matches.get(a.id);
  m.host.forfeit(1 - seat, 'resign'); m.host.forfeit(1 - seat, 'resign'); m.host.forfeit(seat, 'resign');
  await a.wait('matchEnd'); const c = [s.coins(a.id), s.coins(b.id)];
  m.done = false; m.host.o.onEnd({ winner: 1 - seat, code: 'x', quitter: null, tally: [{}, {}], after: 0 });      // force the same match through again
  assert.equal(s.app.profiles.refundAll(), 0); assert.deepEqual([s.coins(a.id), s.coins(b.id)], c); assert.equal(s.app.accounts.byId(a.id).played, 1);

  // the other way round: once refunded, a late result pays nothing
  await pairUp(s, a, b); const at = s.app.matches.get(a.id);
  assert.equal(s.app.profiles.refundAll(), 2); assert.deepEqual([s.coins(a.id), s.coins(b.id)], c);
  at.m.host.forfeit(0, 'resign'); await until(() => !s.app.matches.live()); assert.deepEqual([s.coins(a.id), s.coins(b.id)], c); assert.equal(s.app.accounts.byId(a.id).played, 1);
  assert.equal(await until(() => a.log.some((x) => x.t === 'notice') && !s.app.matches.busy(a.id)), true);
});

test('house players: play one now, no queue, no second seat', async (t) => {
  const s = await serve(t), a = await s.player('ann'); a.auto = 'bot3';
  a.send({ t: 'queue', ...table({ game: '9ball' }) }); await a.next('queued'); a.send({ t: 'house', ...table({ game: '9ball' }) });
  const m = await a.next('matchStart'); assert.equal(m.game, '9ball'); assert.equal(m.players[1].bot, true); assert.equal(s.app.matches.waiting(), 0);
  a.send({ t: 'house', ...table() }); assert.equal((await a.next('error')).error, 'in-match');
  const e = await a.wait('matchEnd', null, 40000), won = e.result.winner === 0; assert.equal(sum(s, a.id, 'stake', 'pot'), won ? STAKE : -STAKE); assert.equal(e.canRematch, true);
  a.auto = null; a.send({ t: 'rematch', on: true }); const r = await a.next('matchStart'); assert.equal(r.players[1].name, m.players[1].name); a.send({ t: 'resign' }); await a.next('matchEnd');
  assert.equal((await s.api('GET', 'history', undefined, a.token)).rows[0].oppBot, true);
  // no money, no seat: the reason is given and nothing is taken
  s.app.profiles.change(a.id, (p) => { p.coins = STAKE - 1; return { ok: true, events: [] }; });
  a.send({ t: 'house', ...table() }); assert.equal((await a.next('error')).error, 'coins'); a.send({ t: 'queue', ...table() }); assert.equal((await a.next('error')).error, 'coins');
  a.send({ t: 'queue', ...table({ venue: 'corner-office' }) }); assert.equal((await a.next('error')).error, 'level'); assert.equal(s.coins(a.id), STAKE - 1); assert.equal(held(s), 0);
});

test('someone who can no longer pay leaves the queue; the other keeps their place', async (t) => {
  const s = await serve(t), a = await s.player('ann'), b = await s.player('bob'), c = await s.player('cat');
  a.send({ t: 'queue', ...table() }); await a.next('queued');
  s.app.profiles.change(a.id, (p) => { p.coins = 3; return { ok: true, events: [] }; });
  b.send({ t: 'queue', ...table() }); assert.equal((await a.next('error')).error, 'coins');
  await b.wait('queued'); assert.equal(s.app.matches.waiting(), 1); assert.equal(s.coins(b.id), 500); assert.equal(s.coins(a.id), 3);
  c.send({ t: 'queue', ...table() }); await Promise.all([b.next('matchStart'), c.next('matchStart')]);
});

test('matchmaking pairs the closest ratings first and respects blocks', async (t) => {
  const s = await serve(t, { times: { pairTick: 50 } }), a = await s.player('ann'), b = await s.player('bob'), c = await s.player('cat');
  s.app.profiles.change(b.id, (p) => { p.rating = 1900; return { ok: true, events: [] }; });
  a.send({ t: 'queue', ...table() }); await a.next('queued'); b.send({ t: 'queue', ...table() }); await b.next('queued');
  assert.equal(s.app.matches.waiting(), 2, 'too far apart to start with');
  c.send({ t: 'queue', ...table() }); const m = await a.next('matchStart'); assert.ok(m.players.some((p) => p.name === 'cat'));
  a.send({ t: 'resign' }); await c.next('matchEnd');
  const d = await s.player('dan'); s.app.profiles.change(d.id, (p) => { p.rating = 1900; return { ok: true, events: [] }; });
  assert.equal((await s.api('POST', 'friends', { do: 'block', id: b.id }, d.token)).ok, true);
  d.send({ t: 'queue', ...table() }); await d.next('queued'); await sleep(200); assert.equal(s.app.matches.waiting(), 2, 'blocked players never meet');
  d.send({ t: 'cancel' }); await d.next('queued', (x) => x.off); assert.equal(s.app.matches.waiting(), 1);
});

test('losing the connection: resume in time, or forfeit', async (t) => {
  const s = await serve(t), a = await s.player('ann'), b = await s.player('bob'), [ma] = await pairUp(s, a, b);
  a.ws.terminate(); const left = await b.next('oppLeft'); assert.equal(left.grace, 45);
  const a2 = await s.connect(a.token), hello = a2.log.find((m) => m.t === 'hello'); assert.equal(hello.inMatch, true);
  const again = await a2.wait('matchStart'); assert.equal(again.resumed, true); assert.equal(again.id, ma.id); assert.equal(again.seat, ma.seat); assert.deepEqual(again.state, ma.state); await b.wait('oppBack');
  assert.equal(a2.log.findIndex((m) => m.t === 'hello') < a2.log.findIndex((m) => m.t === 'matchStart'), true);

  // signing in elsewhere moves the match to the new screen without a pause
  const a3 = await s.connect(a.token); assert.equal(await a2.gone(), 4002); await a3.wait('matchStart'); assert.equal(b.count('oppLeft'), 1);

  a3.ws.terminate(); await until(() => b.count('oppLeft') === 2);
  const { m, seat } = s.app.matches.get(a.id); assert.ok(m.host.leftTimer[seat]); m.host.leftTimer[seat]._onTimeout();              // 45 seconds later
  const e = await b.wait('matchEnd'); assert.equal(e.result.code, 'left'); assert.equal(e.result.quitter, seat); assert.equal(e.canRematch, false); assert.equal(sum(s, a.id, 'stake', 'pot'), -STAKE); assert.equal(sum(s, b.id, 'stake', 'pot'), STAKE);
  const back = await s.connect(a.token); assert.equal(back.log.find((x) => x.t === 'hello').inMatch, false); assert.equal(back.profile.stats.quits, 1);
});

test('the shot clock: three missed turns lose the match', async (t) => {
  const v = E.VENUE['break-room'], clock = v.clock; v.clock = -1.45; t.after(() => { v.clock = clock; });
  const s = await serve(t), a = await s.player('ann'), b = await s.player('bob'); await pairUp(s, a, b);
  const skip = await a.next('skip'); assert.equal(skip.outcome.code, 'timeout'); assert.notEqual(skip.next.turn, skip.by);
  const e = await a.wait('matchEnd'); assert.equal(e.result.code, 'away'); assert.equal(e.result.winner, 1 - e.result.quitter); assert.equal(a.count('skip'), 6); assert.equal(sum(s, a.id, 'stake', 'pot') + sum(s, b.id, 'stake', 'pot'), 0);
});

test('stopping the server returns every stake, and the player hears about it', async (t) => {
  const first = await serve(t), a = await first.player('ann'), b = await first.player('bob'); await pairUp(first, a, b);
  assert.equal(first.coins(a.id), 500 - STAKE); const fs = require('node:fs'), path = require('node:path'), { tempDir, removeDir } = require('./helpers.js');
  await first.app.close(); assert.equal(await a.gone(), 1012); assert.ok(a.log.some((m) => m.t === 'notice'));
  const dir = tempDir(); fs.copyFileSync(path.join(first.dataDir, 'corner-pocket.sqlite'), path.join(dir, 'corner-pocket.sqlite'));
  const second = await serve(t, { dataDir: dir }); t.after(() => removeDir(dir));
  assert.equal(second.coins(a.id), 500); assert.equal(second.coins(b.id), 500);
  const back = await second.connect(a.token), m = await back.wait('profile'); assert.equal(m.why, 'refund'); assert.equal(m.events[0].delta, STAKE); assert.equal(m.profile.coins, 500);
  const third = await second.connect(a.token); await third.next('presence', null, 300).catch(() => {}); assert.equal(third.count('profile'), 0, 'told once only');
});

test('league rewards from last week arrive after the hello', async (t) => {
  const s = await serve(t), r = await s.register('ann');
  s.app.profiles.change(r.user.id, (p) => { p.league.points = 70; return { ok: true, events: [] }; });
  const row = s.app.accounts.byId(r.user.id), p = JSON.parse(row.profile); p.league.week = '2020-01-06'; s.app.db.q('UPDATE users SET profile = ? WHERE id = ?').run(JSON.stringify(p), r.user.id);
  await s.api('GET', 'me', undefined, r.token);
  const c = await s.connect(r.token), m = await c.wait('profile'); assert.equal(m.why, 'week'); assert.ok(m.events.some((e) => e.type === 'league' && e.to === 1)); assert.equal(m.profile.league.tier, 1);
});

test('a second screen that takes over while queued is told so', async (t) => {
  const s = await serve(t), a = await s.player('ann'); a.send({ t: 'queue', ...table({ game: '9ball' }) }); await a.next('queued');
  const a2 = await s.connect(a.token), m = await a2.wait('queued'); assert.equal(m.venue, 'break-room'); assert.equal(m.game, '9ball'); assert.equal(await a.gone(), 4002);
  a2.send({ t: 'cancel' }); await a2.next('queued', (x) => x.off); assert.equal(s.app.matches.waiting(), 0);
});

test('matches cannot be started over and over at machine speed', async (t) => {
  const s = await serve(t, { limits: { matchStart: [3, 60000] } }), a = await s.player('ann'), b = await s.player('bob'); await pairUp(s, a, b);
  for (let i = 1; i <= 3; i++) {
    const end = Promise.all([a.next('matchEnd'), b.next('matchEnd')]); (i % 2 ? a : b).send({ t: 'resign' }); await end; const coins = [s.coins(a.id), s.coins(b.id)];
    if (i < 3) { const on = Promise.all([a.next('matchStart'), b.next('matchStart')]); a.send({ t: 'rematch', on: true }); b.send({ t: 'rematch', on: true }); await on; continue; }
    a.send({ t: 'rematch', on: true }); b.send({ t: 'rematch', on: true }); await b.next('rematch', (m) => m.state === 'off');
    assert.ok(a.log.concat(b.log).some((m) => m.error === 'rate')); assert.deepEqual([s.coins(a.id), s.coins(b.id)], coins, 'and nothing is taken'); assert.equal(held(s), 0);
  }
  a.send({ t: 'house', ...table() }); assert.equal((await a.next('error')).error, 'rate');
});

test('the season track keeps moving at the top level', async (t) => {
  const s = await serve(t), a = await s.player('ann'), b = await s.player('bob'); s.app.profiles.change(a.id, (p) => { p.xp = E.levelFloor(E.MAX_LEVEL); return { ok: true, events: [] }; });
  await pairUp(s, a, b); s.app.matches.get(a.id).m.host.match.tally[0].shots = E.MIN_SHOTS; b.send({ t: 'resign' }); const e = await a.next('matchEnd'); assert.equal(e.settle.xp.after, E.levelFloor(E.MAX_LEVEL)); assert.ok(e.settle.xp.total > 0); assert.equal(e.profile.season.xp, e.settle.xp.total);
});

test('a walk-out before the match got going pays the pot and nothing else', async (t) => {
  const s = await serve(t), a = await s.player('ann'), b = await s.player('bob'), at = s.coins(a.id); await pairUp(s, a, b); b.send({ t: 'resign' });
  const e = await a.next('matchEnd'), l = await b.next('matchEnd'); assert.equal(s.coins(a.id), at + STAKE); assert.deepEqual([e.settle.xp.total, e.settle.rating, e.settle.points], [0, 0, 0]);
  assert.equal(e.profile.xp, 0); assert.equal(e.profile.crates.wood + e.profile.crates.brass + e.profile.crates.onyx, 0); assert.equal(e.profile.stats.wins, 1); assert.ok(l.settle.xp.total < 0);
});
