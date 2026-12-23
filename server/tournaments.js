'use strict';
/* Eight-player knockouts. Quarter-finals, semi-finals, final. Empty seats are filled with house players. */
const crypto = require('node:crypto');
const E = require('../games/corner-pocket/shared/economy.js');
const C = require('../games/corner-pocket/shared/career.js');
const Hosts = require('../games/corner-pocket/shared/host.js');

const TOURNEY = Object.fromEntries(E.TOURNAMENTS.map((t) => [t.id, t]));
const ROUNDS = ['Quarter-final', 'Semi-final', 'Final'], OUT_AT = [3, 2, 1];     // place (0 = winner) for losing in each round
const NOBODY = { id: null, name: '', avatar: null, level: 0, bot: false, winner: null };

function create(app) {
  const { cfg, db, profiles } = app, T = cfg.times;
  const send = (uid, m) => app.hub.send(uid, m);
  const lobbies = new Map(), live = new Set(), place = new Map();                // tournament id -> lobby ; running ; user -> lobby or running tournament
  const timers = new Set();
  let stopped = false;

  const has = (uid) => place.has(uid);
  const pub = (p) => ({ id: p.id, name: p.name, avatar: p.avatar, level: p.level, bot: !!p.bot });
  function person(uid) { const u = app.accounts.byId(uid); return { uid, id: uid, name: u.name, avatar: u.avatar, level: u.level, rating: u.rating, bot: false }; }

  /* ---------- waiting room ---------- */
  function lobbyMsg(l) { return { t: 'tourney', state: 'waiting', id: l.tid, players: l.uids.map((u) => pub(person(u))), size: 8, startsIn: Math.max(0, Math.round((l.at - Date.now()) / 1000)) }; }
  function tellLobby(l) { const m = lobbyMsg(l); l.uids.forEach((u) => send(u, m)); }
  function join(uid, m) {
    const tid = typeof m.id === 'string' && Object.hasOwn(TOURNEY, m.id) ? m.id : null;
    if (!tid) return app.matches.fail(uid, 'no-tournament');
    if (app.matches.busy(uid)) return app.matches.fail(uid, 'in-match');
    if (!app.limits.challenge.take(uid)) return app.matches.fail(uid, 'rate');
    const l = lobbies.get(tid) || { tid, key: 't' + crypto.randomBytes(8).toString('hex'), uids: [], timer: null, at: 0 };
    const r = db.tx(() => {
      const c = profiles.change(uid, (p) => C.payTourney(p, tid)).r;
      if (c.ok) profiles.hold(l.key, uid, TOURNEY[tid].entry);
      return c;
    });
    if (!r.ok) return app.matches.fail(uid, r.error);
    app.matches.clearFor(uid);
    if (!l.uids.length) { l.at = Date.now() + T.tourneyFill; l.timer = setTimeout(() => begin(l), T.tourneyFill); lobbies.set(tid, l); }
    l.uids.push(uid); place.set(uid, l);
    profiles.push(uid); app.hub.statusChanged(uid);
    if (l.uids.length >= 8) begin(l); else tellLobby(l);
  }
  function leave(uid) {
    const w = place.get(uid); if (!w) return send(uid, { t: 'tourney', state: 'off' });
    if (w.uids) {                              // still waiting: full refund
      w.uids = w.uids.filter((u) => u !== uid); place.delete(uid);
      if (!w.uids.length) { clearTimeout(w.timer); if (lobbies.get(w.tid) === w) lobbies.delete(w.tid); }
      profiles.refund(w.key, uid, 'refund');
      send(uid, { t: 'tourney', state: 'off', id: w.tid }); app.hub.statusChanged(uid); return tellLobby(w);
    }
    const at = app.matches.get(uid);
    if (at) return at.m.host.handle(at.seat, { t: 'resign' });
    withdraw(w, uid);
  }

  /* ---------- the bracket ---------- */
  function begin(l) {
    clearTimeout(l.timer); if (lobbies.get(l.tid) === l) lobbies.delete(l.tid);
    if (stopped || !l.uids.length) return;
    try {
      const def = TOURNEY[l.tid], people = shuffle(l.uids.map(person)), names = new Set(people.map((p) => p.name)), all = people.slice();
      for (let i = 0; all.length < 8; i++) {
        const h = Hosts.housePlayer(def.venue, profiles.rnd); if (names.has(h.name) && i < 60) continue;
        names.add(h.name); all.push({ uid: null, id: h.id, name: h.name, avatar: h.avatar, level: h.level, rating: h.rating, bot: true, pub: h });
      }
      // people go into different ties first, so friends who join together do not meet straight away
      const slots = shuffle([0, 1, 2, 3]).map((i) => i * 2).concat(shuffle([0, 1, 2, 3]).map((i) => i * 2 + 1)), seats = [];
      all.forEach((p, i) => { seats[slots[i]] = p; });
      const t = { tid: l.tid, key: l.key, def, players: seats, over: false,
        rounds: [4, 2, 1].map((n) => Array.from({ length: n }, () => ({ p: [null, null], winner: null, at: 0, started: false }))) };
      live.add(t); l.uids.forEach((u) => place.set(u, t));
      for (let i = 0; i < 8; i++) { const tie = t.rounds[0][i >> 1]; tie.p[i & 1] = seats[i]; tie.at = Date.now(); }
      for (let i = 0; i < 4; i++) ready(t, 0, i);
      tellWaiting(t);
    } catch (e) {
      app.log('could not start a tournament, returning entries: ' + (e.stack || e));
      l.uids.forEach((u) => { place.delete(u); profiles.refund(l.key, u, 'refund'); send(u, { t: 'tourney', state: 'off', id: l.tid }); });
    }
  }
  function later(ms, fn) { const h = setTimeout(() => { timers.delete(h); if (stopped) return; try { fn(); } catch (e) { app.log('tournament step failed: ' + (e.stack || e)); } }, Math.max(0, ms)); timers.add(h); }

  /* both seats of a tie are known: play it, or decide it on the spot */
  function ready(t, r, i) {
    const tie = t.rounds[r][i], [a, b] = tie.p; if (!a || !b || tie.started || tie.winner !== null) return;
    if (a.gone || b.gone) return walkover(t, r, i, a.gone ? 1 : 0);                             // someone withdrew: the other goes through
    if (!a.uid && !b.uid) return decide(t, r, i, profiles.rnd() < 1 / (1 + Math.pow(10, (b.rating - a.rating) / 400)) ? 0 : 1);
    tie.started = true;
    later(tie.at - Date.now() + T.tourneyBreak, () => play(t, r, i));
  }
  function play(t, r, i) {
    const tie = t.rounds[r][i]; if (t.over || tie.winner !== null) return;
    const s = app.matches.start({
      seats: tie.p.map((p) => p.uid ? { uid: p.uid } : { pub: p.pub }), venue: t.def.venue, game: '8ball', kind: 'tourney', label: t.def.name + ': ' + ROUNDS[r],
      onSettle: (res) => result(t, r, tie, res.winner),
      onDone: (res, prizes) => done(t, r, i, res, prizes)
    });
    if (s.ok) return;
    app.log('tournament match could not start: ' + s.error);
    // it cannot be played, so the player who can continue does (a disabled account, for example)
    const out = Math.max(0, tie.p.findIndex((p) => p.uid && p.uid === s.uid)), loser = tie.p[out];
    if (loser.uid) withdraw(t, loser.uid); else decide(t, r, i, 1 - out);
  }
  /* inside the settling transaction: the entry fee is spent, and prizes are paid with the result */
  function result(t, r, tie, w) {
    const out = {}, loser = tie.p[1 - w], champ = tie.p[w];
    if (loser.uid) out[loser.uid] = award(t, loser.uid, OUT_AT[r]);
    if (r === 2 && champ.uid) out[champ.uid] = award(t, champ.uid, 0);
    return out;
  }
  function award(t, uid, pos) {
    return db.tx(() => {
      if (!profiles.release(t.key, uid)) return { place: pos, prize: 0, events: [] };          // already paid or refunded
      const ev = pos < 3 ? profiles.change(uid, (p) => C.tourneyPrize(p, t.tid, pos)).r.events : [];
      return { place: pos, prize: pos < 3 ? t.def.prizes[pos] : 0, events: ev };
    });
  }
  function done(t, r, i, res, prizes) {
    const tie = t.rounds[r][i], wait = (res.after || 0) * 1000;
    if (!prizes) {                             // the result could not be saved: call the tournament off and return what is still held
      t.over = true;
      for (const p of t.players) if (p.uid && place.get(p.uid) === t) { place.delete(p.uid); profiles.refund(t.key, p.uid, 'refund'); send(p.uid, { t: 'tourney', state: 'off', id: t.tid }); }
      return close(t);
    }
    decide(t, r, i, res.winner, Date.now() + wait);
    // free the players who are out right away; the news waits until the last shot has finished on their screen
    for (const uid of Object.keys(prizes).map(Number)) finishFor(t, uid, r, prizes[uid], wait);
    later(wait, () => tellWaiting(t));
    close(t);
  }
  function finishFor(t, uid, r, z, wait) {
    if (place.get(uid) === t) place.delete(uid);
    app.hub.statusChanged(uid);
    const tell = () => { if (z.events.length) profiles.deliver(uid, z.events, 'tournament'); send(uid, Object.assign(bracketMsg(t, uid), { state: 'over', round: r, place: z.place, prize: z.prize })); };
    if (wait > 0) later(wait, tell); else tell();
  }
  /* seat w (0 or 1) wins a tie and moves on */
  function decide(t, r, i, w, at) {
    const tie = t.rounds[r][i]; if (tie.winner !== null) return; tie.winner = w;
    if (r === 2) { t.over = true; return; }
    const next = t.rounds[r + 1][i >> 1]; next.p[i & 1] = tie.p[w]; next.at = Math.max(next.at, at || Date.now());
    ready(t, r + 1, i >> 1);
  }
  /* a player leaves between matches */
  function withdraw(t, uid) {
    let r = 0, i = 0; t.rounds.forEach((ties, a) => ties.forEach((tie, b) => { if (tie.p.some((p) => p && p.uid === uid)) { r = a; i = b; } }));
    const tie = t.rounds[r][i], seat = tie.p.findIndex((p) => p && p.uid === uid), foe = tie.p[1 - seat], z = award(t, uid, OUT_AT[r]);
    // from here on the seat counts as empty
    const ghost = Object.assign({}, tie.p[seat], { uid: null, gone: true, rating: 0 }); tie.p[seat] = ghost;
    if (foe) walkover(t, r, i, 1 - seat);
    finishFor(t, uid, r, z, 0); tellWaiting(t); close(t);
  }
  function walkover(t, r, i, w) {
    const tie = t.rounds[r][i], p = tie.p[w];
    if (p.uid) send(p.uid, { t: 'notice', text: tie.p[1 - w].name + ' left the tournament, so you ' + (r === 2 ? 'win it.' : 'go through.') });
    decide(t, r, i, w);
    if (r === 2 && p.uid) finishFor(t, p.uid, r, award(t, p.uid, 0), 0);
  }
  // nobody left in it: forget it (timers that still have news to deliver keep going)
  function close(t) { if (![...place.values()].includes(t)) { t.over = true; live.delete(t); } }

  /* ---------- messages ---------- */
  function bracketMsg(t, uid) {
    let round = 0;
    const bracket = t.rounds.map((ties, r) => ties.map((tie) => tie.p.map((p, s) => { if (!p) return NOBODY; if (p.id === uid) round = r; return Object.assign(pub(p), { winner: tie.winner === null ? null : tie.winner === s }); })));
    const mine = t.rounds[round].find((tie) => tie.p.some((p) => p && p.id === uid));
    const m = { t: 'tourney', state: 'bracket', id: t.tid, players: t.players.map(pub), bracket, round };
    if (mine && mine.started && mine.winner === null) m.startsIn = Math.max(0, Math.round((mine.at + T.tourneyBreak - Date.now()) / 1000));
    return m;
  }
  function tellWaiting(t) { for (const p of t.players) if (p.uid && place.get(p.uid) === t && !app.matches.inMatch(p.uid)) send(p.uid, bracketMsg(t, p.uid)); }
  function connected(uid) { const w = place.get(uid); if (w) send(uid, w.uids ? lobbyMsg(w) : bracketMsg(w, uid)); }
  function list(uid) { return { ok: true, list: E.TOURNAMENTS.map((t) => { const l = lobbies.get(t.id); return { id: t.id, waiting: l ? l.uids.length : 0, joined: !!l && l.uids.includes(uid) }; }) }; }

  function handle(uid, m) { if (m.t === 'tourneyJoin') join(uid, m); else if (m.t === 'tourneyLeave') leave(uid); else return false; return true; }
  function stop() { stopped = true; for (const l of lobbies.values()) clearTimeout(l.timer); timers.forEach((h) => clearTimeout(h)); timers.clear(); lobbies.clear(); live.clear(); place.clear(); }
  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  return { has, handle, connected, list, stop, live: () => live.size };
}
module.exports = { create };
