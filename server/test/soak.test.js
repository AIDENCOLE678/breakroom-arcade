'use strict';
/* Many players doing everything at once, at random, then a full audit: no coin may appear, vanish or be paid twice.
   SOAK_MS=60000 npm test runs it for longer. */
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../../games/corner-pocket/shared/economy.js');
const { serve, Client, sleep, until } = require('./helpers.js');

test('soak: random play, then every coin is accounted for', async (t) => {
  const N = 24, big = [1e9, 60000], s = await serve(t, { limits: { registerIp: big, apiIp: big, apiUser: big, friendAdd: big, challenge: big, matchStart: big, loginIp: big, loginUser: big }, times: { tourneyFill: 150, tourneyBreak: 5, challenge: 300, rematch: 400, room: 600, pairTick: 20 } });
  const problems = [], q = s.app.db.q; s.app.log = (x) => problems.push(x);
  const regs = await Promise.all(Array.from({ length: N }, (_, i) => s.register('soak' + i)));
  regs.forEach((r) => s.app.profiles.change(r.user.id, (p) => { p.xp = 600; p.coins += 4000; return { ok: true, events: [{ type: 'coins', delta: 4000, why: 'test' }] }; }));
  const slots = await Promise.all(regs.map(async (r) => ({ token: r.token, id: r.user.id, c: await s.connect(r.token) })));
  const pick = (a) => a[Math.floor(Math.random() * a.length)], codes = [];
  const table = () => ({ venue: pick(E.VENUES.slice(0, 4)).id, game: pick(['8ball', '9ball']) }), CUPS = E.TOURNAMENTS.slice(0, 2).map((x) => x.id);
  const DO = [
    (x) => x.c.send({ t: 'queue', ...table() }), (x) => x.c.send({ t: 'queue', venue: 'break-room', game: '8ball' }), (x) => x.c.send({ t: 'queue', venue: 'break-room', game: '8ball' }), (x) => x.c.send({ t: 'cancel' }), (x) => x.c.send({ t: 'house', ...table() }),
    (x) => x.c.send({ t: 'challenge', to: pick(slots).id, friendly: Math.random() < 0.3, ...table() }), (x) => { const m = x.c.log.findLast((y) => y.t === 'challenge'); if (m) x.c.send({ t: 'challengeReply', id: m.id, accept: Math.random() < 0.8 }); }, (x) => x.c.send({ t: 'challengeCancel' }),
    (x) => { x.c.send({ t: 'roomOpen', friendly: Math.random() < 0.3, ...table() }); setTimeout(() => { const m = x.c.log.findLast((y) => y.t === 'room' && y.code); if (m) codes.push(m.code); }, 30); }, (x) => { if (codes.length) x.c.send({ t: 'roomJoin', ok: true, code: codes.splice(Math.floor(Math.random() * codes.length), 1)[0] }); }, (x) => x.c.send({ t: 'roomClose' }),
    (x) => x.c.send({ t: 'tourneyJoin', id: pick(CUPS) }), (x) => x.c.send({ t: 'tourneyJoin', id: CUPS[0] }), (x) => x.c.send({ t: 'tourneyLeave' }), (x) => x.c.send({ t: 'resign' }), (x) => x.c.send({ t: 'resign' }), (x) => x.c.send({ t: 'resign' }), (x) => x.c.send({ t: 'rematch', on: Math.random() < 0.9 }), (x) => x.c.send({ t: 'rematch', on: true }),
    (x) => { x.c.auto = 'bot1'; x.c.shoot(); }, (x) => { x.c.auto = 'bot1'; x.c.shoot(); },
    (x) => { if (Math.random() < 0.5) x.c.ws.terminate(); else x.c.ws.close(); }, (x) => { x.c = new Client(s, x.token); s.clients.push(x.c); },          // drop out ; sign in a second time
    (x) => { s.api('POST', 'action', pick([{ do: 'daily' }, { do: 'spin' }, { do: 'tip' }, { do: 'mission', i: 0 }, { do: 'mission', i: 1 }, { do: 'ach', id: 'wins' }, { do: 'crate', kind: 'wood' }, { do: 'buy', type: 'cue', id: 'canteen' }, { do: 'upgrade', id: 'house' }, { do: 'coins', pack: 'pocket' }]), x.token).catch(() => {}); },
    (x) => x.c.send({ t: 'shoot', angle: 1, power: 0.5 })
  ];
  const end = Date.now() + (Number(process.env.SOAK_MS) || 4000); let acts = 0;
  await Promise.all(slots.map(async (x) => { while (Date.now() < end) { if (x.c.ws.readyState > 1) { x.c = new Client(s, x.token); s.clients.push(x.c); } if (x.c.ws.readyState === 1 && x.c.user) { pick(DO)(x); acts++; } await sleep(5 + Math.random() * 30); } }));

  // everyone comes back, gives up what they are in, and the tables empty
  for (const x of slots) { if (x.c.ws.readyState !== 1 || !x.c.user) { x.c = new Client(s, x.token); s.clients.push(x.c); } await x.c.wait('hello'); x.c.auto = null; }
  await until(() => { for (const x of slots) if (x.c.ws.readyState === 1) ['cancel', 'roomClose', 'tourneyLeave', 'resign'].forEach((k) => x.c.send({ t: k })); return !slots.some((x) => s.app.matches.busy(x.id)) && !s.app.matches.live() && !s.app.matches.waiting(); }, 20000);
  await until(() => s.app.tourneys.live() === 0);

  assert.deepEqual(problems, []); assert.equal(q('SELECT COUNT(*) AS n FROM stakes').get().n, 0, 'no stake left behind'); assert.equal(q('SELECT COUNT(*) AS n FROM live_matches').get().n, 0);
  for (const x of slots) {
    const u = s.app.accounts.byId(x.id), sum = (k) => q('SELECT TOTAL(delta) AS n FROM ledger WHERE user_id = ? AND kind = ?').get(x.id, k).n;
    assert.equal(sum('coins'), u.coins, u.username + ' coins'); assert.equal(sum('gems'), u.gems, u.username + ' gems'); assert.equal(q('SELECT COUNT(*) AS n FROM ledger WHERE user_id = ? AND balance < 0').get(x.id).n, 0);
    // every stake that went out is matched by a result or a refund
    const why = (...w) => q('SELECT TOTAL(delta) AS n FROM ledger WHERE user_id = ? AND why IN (SELECT value FROM json_each(?))').get(x.id, JSON.stringify(w)).n, h = q('SELECT TOTAL(coins) AS n FROM history WHERE user_id = ?').get(x.id).n;
    const inCups = why('stake', 'pot', 'refund', 'tournament-entry') - h; assert.ok(inCups <= 0 && inCups % 100 === 0, u.username + ' has only spent whole tournament entries besides match results: ' + inCups);
    assert.equal(q("SELECT COUNT(*) AS n FROM history WHERE user_id = ? AND kind <> 'friendly'").get(x.id).n, u.played);
  }
  const bad = q("SELECT match_id, COUNT(*) AS n, SUM(coins) AS c, SUM(won) AS w FROM history WHERE kind IN ('stake', 'friendly') GROUP BY match_id HAVING n <> 2 OR c <> 0 OR w <> 1").all(); assert.deepEqual(bad, [], 'between two people one wins, one loses, and it adds up to nothing');
  const played = q('SELECT kind, COUNT(DISTINCT match_id) AS n FROM history GROUP BY kind').all(); t.diagnostic(acts + ' actions, matches: ' + played.map((r) => r.kind + ' ' + r.n).join(', ')); assert.ok(played.length >= 2);
});
