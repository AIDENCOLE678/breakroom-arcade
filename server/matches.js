'use strict';
/* Matches: queues, house players, challenges, private rooms, rematches, and paying out each result exactly once.
   The rules, the clock and the bots live in shared/host.js; this file decides who plays whom and what happens to the coins. */
const crypto = require('node:crypto');
const E = require('../games/corner-pocket/shared/economy.js');
const C = require('../games/corner-pocket/shared/career.js');
const Hosts = require('../games/corner-pocket/shared/host.js');

const CODE_ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', MAX_INCOMING = 5;

class Refuse extends Error { constructor(uid, code) { super(code); this.uid = uid; this.code = code; } }

function create(app) {
  const { cfg, db, limits, profiles } = app, { q } = db, T = cfg.times;
  const send = (uid, m) => app.hub.send(uid, m);

  const queues = new Map(), queued = new Map();               // 'venue|game' -> [entry] ; user -> entry
  const matches = new Map(), playing = new Map();             // id -> match ; user -> { m, seat }
  const rooms = new Map(), roomOf = new Map();                // code -> room ; user -> room
  const challenges = new Map(), outgoing = new Map();         // id -> challenge ; user -> their open challenge
  const rematches = new Map();                                // user -> rematch offer
  let pairT = null, stopped = false;

  /* ---------- small helpers ---------- */
  const inMatch = (uid) => playing.has(uid);
  const busy = (uid) => playing.has(uid) || app.tourneys.has(uid);
  const isVenue = (v) => typeof v === 'string' && Object.hasOwn(E.VENUE, v);
  const gameOf = (g) => g === undefined ? '8ball' : g === '8ball' || g === '9ball' ? g : null;
  /* The client leaves its queue screen on any error, so we take the player out of the queue as well */
  function fail(uid, error) { dequeue(uid); send(uid, { t: 'error', error }); }
  function checkTable(m) { if (!isVenue(m.venue)) return 'no-venue'; return gameOf(m.game) ? null : 'bad-game'; }
  function canPlay(uid, venue) { const { r } = profiles.change(uid, (p) => C.canPlay(p, venue)); return r.ok ? null : r.error; }
  function person(uid) { const u = app.accounts.byId(uid); return { id: u.id, name: u.name, level: u.level, avatar: u.avatar }; }

  function venueCounts() {
    const o = {}, add = (v) => { o[v] = (o[v] || 0) + 1; };
    for (const e of queued.values()) add(e.venue);
    for (const p of playing.values()) add(p.m.venue);
    return o;
  }

  /* ---------- queue ---------- */
  function dequeue(uid) {
    const e = queued.get(uid); if (!e) return false;
    queued.delete(uid); const k = e.venue + '|' + e.game, l = (queues.get(k) || []).filter((x) => x !== e);
    if (l.length) queues.set(k, l); else queues.delete(k);
    app.hub.markPresence(); return true;
  }
  function enqueue(uid, m) {
    const bad = checkTable(m) || (busy(uid) ? 'in-match' : canPlay(uid, m.venue)); if (bad) return fail(uid, bad);
    dequeue(uid); closeRoom(uid); dropOutgoing(uid, 'cancelled'); endRematch(uid);
    const e = { uid, venue: m.venue, game: gameOf(m.game), rating: app.accounts.byId(uid).rating, at: Date.now() }, k = e.venue + '|' + e.game;
    queued.set(uid, e); if (!queues.has(k)) queues.set(k, []); queues.get(k).push(e);
    send(uid, { t: 'queued', venue: e.venue, game: e.game }); app.hub.markPresence();
    pair(k); tick();
  }
  // how far apart two ratings may be: starts at 200 and widens until anyone will do
  const reach = (ms) => ms > 20000 ? Infinity : 200 + ms * 0.08;
  function pair(k) {
    for (let again = true; again;) {
      again = false;
      const l = (queues.get(k) || []).slice().sort((a, b) => a.at - b.at), now = Date.now();
      for (const a of l) {
        let best = null, gap = Infinity;
        for (const b of l) {
          if (b.uid === a.uid) continue;
          const d = Math.abs(a.rating - b.rating);
          if (d < gap && d <= reach(now - Math.min(a.at, b.at)) && !app.friends.blocked(a.uid, b.uid)) { best = b; gap = d; }
        }
        if (!best) continue;
        const r = start({ seats: [{ uid: a.uid }, { uid: best.uid }], venue: a.venue, game: a.game, kind: 'stake' });
        if (!r.ok) fail(r.uid || a.uid, r.error);             // whoever could not play drops out; the other keeps their place
        again = true; break;
      }
    }
  }
  function tick() {
    if (pairT || stopped || !queued.size) return;
    pairT = setTimeout(() => { pairT = null; try { for (const k of [...queues.keys()]) pair(k); } catch (e) { app.log('matchmaking failed: ' + (e.stack || e)); } tick(); }, T.pairTick);
  }

  /* ---------- starting ---------- */
  /* o: { seats: [{ uid } | { pub }], venue, game, kind: 'stake' | 'house' | 'friendly' | 'tourney', breaker?, label?, onSettle?, onDone? }
     Everything that can fail happens inside one transaction: either both stakes are taken and the match exists, or nothing changed. */
  function start(o) {
    const id = 'm' + crypto.randomBytes(8).toString('hex'), staked = o.kind === 'stake' || o.kind === 'house', uids = o.seats.map((s) => s.uid || null);
    if (uids[0] && uids[0] === uids[1]) return { ok: false, uid: uids[0], error: 'self' };
    for (const u of uids) if (u && (playing.has(u) || (o.kind !== 'tourney' && app.tourneys.has(u)))) return { ok: false, uid: u, error: 'in-match' };
    const m = { id, uids, venue: o.venue, game: o.game, kind: o.kind, breaker: o.breaker === undefined ? crypto.randomInt(2) : o.breaker, onSettle: o.onSettle, onDone: o.onDone, done: false };
    try {
      db.tx(() => {
        q('INSERT INTO live_matches (id, kind, venue, game, created_at) VALUES (?, ?, ?, ?, ?)').run(id, o.kind, o.venue, o.game, Date.now());
        m.pubs = o.seats.map((s) => {
          if (!s.uid) return s.pub;
          const { row, p, r } = profiles.change(s.uid, staked ? (pr) => C.payStake(pr, o.venue) : null);
          if (!r.ok) throw new Refuse(s.uid, r.error);
          if (row.disabled) throw new Refuse(s.uid, 'disabled');
          if (o.kind !== 'tourney' && !limits.matchStart.take(s.uid)) throw new Refuse(s.uid, 'rate');
          if (staked) profiles.hold(id, s.uid, E.VENUE[o.venue].stake);
          return Hosts.publicPlayer(s.uid, row.name, p);
        });
        m.host = Hosts.create({ id, game: o.game, venue: o.venue, seed: crypto.randomInt(4294967296), breaker: m.breaker, friendly: o.kind === 'friendly', free: o.kind === 'tourney', label: o.label, players: m.pubs, fast: cfg.fast,
          send: (seat, msg) => { if (m.uids[seat]) send(m.uids[seat], msg); }, onEnd: (res) => finish(m, res) });
      });
    } catch (e) {
      if (e instanceof Refuse) return { ok: false, uid: e.uid, error: e.code };
      app.log('could not start a match: ' + (e.stack || e)); return { ok: false, uid: null, error: 'server' };
    }
    matches.set(id, m);
    m.uids.forEach((uid, seat) => { if (uid) { playing.set(uid, { m, seat }); clearFor(uid); if (staked) profiles.push(uid); } });
    m.host.start();
    m.uids.forEach((uid, seat) => { if (uid) { if (!app.hub.online(uid)) m.host.setConnected(seat, false); app.hub.statusChanged(uid); } });
    app.hub.markPresence();
    return { ok: true, m };
  }
  // a player who starts a match leaves everything else they were waiting for
  function clearFor(uid) { dequeue(uid); closeRoom(uid); dropOutgoing(uid, 'busy'); dropIncoming(uid, 'busy'); endRematch(uid); }

  /* ---------- finishing ---------- */
  function finish(m, res) {
    if (m.done) return; m.done = true;
    let out = null;
    try {
      out = db.tx(() => {
        // the row can be deleted once only, so a result can be paid once only (and never as well as a refund)
        if (!q('DELETE FROM live_matches WHERE id = ?').run(m.id).changes) return null;
        const now = Date.now(), v = E.VENUE[m.venue], settles = m.uids.map((uid, seat) => {
          if (!uid) return null;
          profiles.release(m.id, uid);
          const foe = m.pubs[1 - seat], won = res.winner === seat;
          const { r } = profiles.change(uid, (p) => C.settle(p, { venue: m.venue, game: m.game, won, quit: res.quitter === seat, tally: res.tally[seat], code: res.code, oppRating: foe.rating, friendly: m.kind === 'friendly', free: m.kind === 'tourney', walkover: res.quitter === 1 - seat && res.tally[0].shots + res.tally[1].shots < E.MIN_SHOTS }, now, profiles.rnd));
          const staked = m.kind === 'stake' || m.kind === 'house';
          q('INSERT INTO history (match_id, user_id, at, venue, game, kind, opp_id, opp_name, opp_bot, won, code, coins, xp, rating) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
            .run(m.id, uid, now, m.venue, m.game, m.kind, m.uids[1 - seat], foe.name, foe.bot ? 1 : 0, won ? 1 : 0, String(res.code), staked ? (won ? v.stake : -v.stake) : 0, r.xp.after - r.xp.before, r.rating);
          return r;
        });
        return { settles, extra: m.onSettle ? m.onSettle(res) : null };
      });
    } catch (e) {
      app.log('could not settle ' + m.id + ', returning the stakes: ' + (e.stack || e));
      try { db.tx(() => { q('DELETE FROM live_matches WHERE id = ?').run(m.id); m.uids.forEach((uid) => { if (uid) profiles.refund(m.id, uid, 'refund'); }); }); } catch (e2) { app.log('refund failed, it will be retried at the next start: ' + e2.message); }
    }
    matches.delete(m.id);
    m.uids.forEach((uid) => { if (uid) { const at = playing.get(uid); if (at && at.m === m) playing.delete(uid); } });
    const again = out ? offerRematch(m, res) : false;
    m.uids.forEach((uid, seat) => {
      if (!uid) return;
      if (out) send(uid, Object.assign({ t: 'matchEnd', result: res, settle: out.settles[seat], canRematch: again }, profiles.load(uid)));
      else if (app.hub.online(uid)) { send(uid, Object.assign({ t: 'hello', user: app.accounts.publicUser(app.accounts.byId(uid)), presence: app.hub.presence(), inMatch: false }, profiles.load(uid))); send(uid, { t: 'notice', text: 'That match could not be saved, so your coins were returned.' }); }
      app.hub.statusChanged(uid);
    });
    app.hub.markPresence();
    if (m.onDone) m.onDone(res, out && out.extra);
  }

  /* ---------- rematch ---------- */
  function offerRematch(m, res) {
    if (m.kind === 'tourney' || stopped) return false;
    const people = m.uids.filter(Boolean);
    if (!people.every((u) => app.hub.online(u))) return false;
    if (m.kind !== 'friendly' && !people.every((u) => !canPlay(u, m.venue))) return false;
    const r = { m, people, want: new Set() };
    r.timer = setTimeout(() => endRematch(people[0], true), T.rematch + (res.after || 0) * 1000);
    people.forEach((u) => rematches.set(u, r)); return true;
  }
  // uid moves on (or the time is up): the offer closes for both, and anyone who might still be waiting on it is told
  function endRematch(uid, timeUp) {
    const r = rematches.get(uid); if (!r) return;
    clearTimeout(r.timer); r.people.forEach((u) => { if (rematches.get(u) !== r) return; rematches.delete(u); if (r.want.has(u) || (u !== uid && !timeUp)) send(u, { t: 'rematch', state: 'off' }); });
  }
  function rematch(uid, m) {
    const r = rematches.get(uid);
    if (!m.on) return endRematch(uid);
    if (!r) return send(uid, { t: 'rematch', state: 'off' });
    if (busy(uid)) return fail(uid, 'in-match');
    r.want.add(uid);
    if (r.want.size < r.people.length) { r.people.forEach((u) => send(u, { t: 'rematch', state: u === uid ? 'waiting' : 'offered' })); return; }
    clearTimeout(r.timer); r.people.forEach((u) => rematches.delete(u));
    const s = start({ seats: r.m.uids.map((u, i) => u ? { uid: u } : { pub: r.m.pubs[i] }), venue: r.m.venue, game: r.m.game, kind: r.m.kind, breaker: 1 - r.m.breaker });
    if (!s.ok) r.people.forEach((u) => { if (u === s.uid || !s.uid) fail(u, s.error); send(u, { t: 'rematch', state: 'off' }); });
  }

  /* ---------- challenges ---------- */
  function challenge(uid, m) {
    const to = typeof m.to === 'object' ? NaN : Number(m.to), friendly = m.friendly === true;
    if (!Number.isSafeInteger(to) || to < 1) return fail(uid, 'no-user');
    if (to === uid) return fail(uid, 'self');
    const bad = checkTable(m) || (busy(uid) ? 'in-match' : null); if (bad) return fail(uid, bad);
    if (!limits.challenge.take(uid)) return fail(uid, 'rate');
    if (!app.hub.online(to) || app.friends.blocked(uid, to)) return fail(uid, 'offline');
    if (busy(to)) return fail(uid, 'busy');
    if (!friendly) {
      const mine = canPlay(uid, m.venue); if (mine) return fail(uid, mine);
      const their = canPlay(to, m.venue); if (their) return fail(uid, theirs(their));
    }
    if ([...challenges.values()].filter((c) => c.to === to).length >= MAX_INCOMING) return fail(uid, 'busy');
    dropOutgoing(uid, 'cancelled');
    const c = { id: 'c' + crypto.randomBytes(6).toString('hex'), from: uid, to, venue: m.venue, game: gameOf(m.game), friendly };
    c.timer = setTimeout(() => { if (dropChallenge(c)) [c.from, c.to].forEach((u) => send(u, { t: 'challengeOff', id: c.id, why: 'expired' })); }, T.challenge);
    challenges.set(c.id, c); outgoing.set(uid, c);
    send(to, Object.assign({ t: 'challenge' }, pubChallenge(c)));
    send(uid, { t: 'challengeSent', id: c.id, to: person(to), venue: c.venue, game: c.game, friendly, seconds: T.challenge / 1000 });
  }
  const pubChallenge = (c) => ({ id: c.id, from: person(c.from), venue: c.venue, game: c.game, friendly: c.friendly });
  function dropChallenge(c) { if (!challenges.delete(c.id)) return false; clearTimeout(c.timer); if (outgoing.get(c.from) === c) outgoing.delete(c.from); return true; }
  function dropOutgoing(uid, why) { const c = outgoing.get(uid); if (c && dropChallenge(c)) send(c.to, { t: 'challengeOff', id: c.id, why }); }
  function dropIncoming(uid, why) { for (const c of [...challenges.values()]) if (c.to === uid && dropChallenge(c)) { send(c.from, { t: 'challengeOff', id: c.id, why }); send(uid, { t: 'challengeOff', id: c.id, why }); } }
  function dropChallengesBetween(a, b) { for (const c of [...challenges.values()]) if ((c.from === a && c.to === b) || (c.from === b && c.to === a)) if (dropChallenge(c)) [a, b].forEach((u) => send(u, { t: 'challengeOff', id: c.id, why: 'cancelled' })); }
  function challengeReply(uid, m) {
    const c = typeof m.id === 'string' ? challenges.get(m.id) : null;
    if (!c || c.to !== uid) return send(uid, { t: 'challengeOff', id: typeof m.id === 'string' ? m.id.slice(0, 40) : null, why: 'expired' });
    if (m.accept !== true) { dropChallenge(c); return send(c.from, { t: 'challengeOff', id: c.id, why: 'declined' }); }
    if (busy(uid)) return fail(uid, 'in-match');
    dropChallenge(c);
    const s = start({ seats: [{ uid: c.from }, { uid }], venue: c.venue, game: c.game, kind: c.friendly ? 'friendly' : 'stake' });
    if (!s.ok) refused(s, [c.from, uid], (u, why) => send(u, { t: 'challengeOff', id: c.id, why }));
  }
  function challengeCancel(uid, m) {
    const c = outgoing.get(uid); if (!c || (m.id !== undefined && m.id !== c.id)) return;
    dropOutgoing(uid, 'cancelled');
  }
  // the one who could not play sees why; the other is told it is off
  function refused(s, uids, off) { uids.forEach((u) => { if (u === s.uid || !s.uid) { fail(u, s.error); off(u, s.error); } else off(u, theirs(s.error)); }); }
  // the same reason, told to the other player
  const theirs = (code) => code === 'in-match' ? 'busy' : 'opp-' + code;

  /* ---------- private rooms ---------- */
  function roomOpen(uid, m) {
    const friendly = m.friendly === true, bad = checkTable(m) || (busy(uid) ? 'in-match' : null) || (friendly ? null : canPlay(uid, m.venue)); if (bad) return fail(uid, bad);
    if (dequeue(uid)) send(uid, { t: 'queued', off: true });
    closeRoom(uid, true); endRematch(uid);
    let code; do { code = Array.from({ length: 5 }, () => CODE_ABC[crypto.randomInt(CODE_ABC.length)]).join(''); } while (rooms.has(code));
    const r = { code, uid, venue: m.venue, game: gameOf(m.game), friendly, until: Date.now() + T.room };
    r.timer = setTimeout(() => closeRoom(uid), T.room);
    rooms.set(code, r); roomOf.set(uid, r); sendRoom(r);
  }
  function sendRoom(r) { send(r.uid, { t: 'room', code: r.code, venue: r.venue, game: r.game, friendly: r.friendly, seconds: Math.max(0, Math.round((r.until - Date.now()) / 1000)) }); }
  function closeRoom(uid, quiet) { const r = roomOf.get(uid); if (!r) return; clearTimeout(r.timer); rooms.delete(r.code); roomOf.delete(uid); if (!quiet) send(uid, { t: 'room', off: true }); }
  function roomJoin(uid, m) {
    const code = typeof m.code === 'string' ? m.code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) : '';
    if (!limits.challenge.take(uid)) return fail(uid, 'rate');
    const r = rooms.get(code); if (!r) return fail(uid, 'no-room');
    if (r.uid === uid) return fail(uid, 'self');
    if (busy(uid)) return fail(uid, 'in-match');
    if (!app.hub.online(r.uid)) return fail(uid, 'offline');
    // a code can lead to any table: say what the seat costs and take it only on a yes
    if (!r.friendly && m.ok !== true) return send(uid, { t: 'room', ask: true, code: r.code, venue: r.venue, game: r.game, from: person(r.uid).name });
    const s = start({ seats: [{ uid: r.uid }, { uid }], venue: r.venue, game: r.game, kind: r.friendly ? 'friendly' : 'stake' });
    if (s.ok) return;
    if (s.uid === uid || !s.uid) return fail(uid, s.error);
    closeRoom(r.uid); fail(r.uid, s.error); fail(uid, theirs(s.error));
  }

  /* ---------- messages ---------- */
  const ON = {
    queue: enqueue,
    cancel: (uid) => { dequeue(uid); send(uid, { t: 'queued', off: true }); },
    house: (uid, m) => {
      const bad = checkTable(m) || (busy(uid) ? 'in-match' : null); if (bad) return fail(uid, bad);
      const s = start({ seats: [{ uid }, { pub: Hosts.housePlayer(m.venue, profiles.rnd) }], venue: m.venue, game: gameOf(m.game), kind: 'house' });
      if (!s.ok) fail(uid, s.error);
    },
    challenge, challengeReply, challengeCancel, roomOpen, roomJoin, roomClose: (uid) => closeRoom(uid), rematch
  };
  for (const t of ['shoot', 'aim', 'chat', 'resign']) ON[t] = (uid, m) => { const at = playing.get(uid); if (at) at.m.host.handle(at.seat, m); };
  function handle(uid, m) { if (!Object.hasOwn(ON, m.t)) return false; ON[m.t](uid, m); return true; }

  function connected(uid) {
    const at = playing.get(uid);
    if (at) { send(uid, at.m.host.startMsg(at.seat, true)); at.m.host.setConnected(at.seat, true); return; }
    const e = queued.get(uid); if (e) send(uid, { t: 'queued', venue: e.venue, game: e.game });          // a second screen took over: it must know a match may start
    if (roomOf.has(uid)) sendRoom(roomOf.get(uid));
    for (const c of challenges.values()) if (c.to === uid) send(uid, Object.assign({ t: 'challenge' }, pubChallenge(c)));
    app.tourneys.connected(uid);
  }
  function disconnected(uid) {
    dequeue(uid); dropOutgoing(uid, 'offline'); dropIncoming(uid, 'offline'); endRematch(uid);
    const at = playing.get(uid); if (at) at.m.host.setConnected(at.seat, false);
  }

  function stop() {
    stopped = true; clearTimeout(pairT);
    for (const m of matches.values()) { m.done = true; m.host.stop(); }
    for (const r of rooms.values()) clearTimeout(r.timer);
    for (const c of challenges.values()) clearTimeout(c.timer);
    for (const r of rematches.values()) clearTimeout(r.timer);
    [queues, queued, matches, playing, rooms, roomOf, challenges, outgoing, rematches].forEach((x) => x.clear());
  }
  return { handle, start, fail, busy, inMatch, clearFor, connected, disconnected, dropChallengesBetween, venueCounts, stop, get: (uid) => playing.get(uid), live: () => matches.size, waiting: () => queued.size };
}
module.exports = { create };
