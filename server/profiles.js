'use strict';
/* Player profiles. Every change goes through change(): load, roll the calendar forward, apply, save and write the ledger, in one transaction. */
const crypto = require('node:crypto');
const E = require('../games/corner-pocket/shared/economy.js');
const C = require('../games/corner-pocket/shared/career.js');

const rnd = () => crypto.randomInt(4294967296) / 4294967296;
const STARTERS = E.CATALOG.avatar.filter((a) => a.via === 'free').map((a) => a.id);      // newcomers get different faces
const KEYS = Object.keys(C.create(0));         // the only profile fields that ever leave the server
const MAX_INBOX = 20;

function create(app) {
  const { db } = app, { q } = db;

  function save(uid, p, was, before, events, note) {
    const now = Date.now();
    p.coins = whole(p.coins, E.MAX_COINS); p.gems = whole(p.gems, 1e9);
    const text = JSON.stringify(p);
    if (text !== was) {
      const L = p.league, s = p.stats;
      q(`UPDATE users SET profile = ?, avatar = ?, xp = ?, level = ?, rating = ?, coins = ?, gems = ?, played = ?, wins = ?, league_week = ?, league_points = ?, league_tier = ? WHERE id = ?`)
        .run(text, p.equip.avatar, p.xp, E.levelOf(p.xp), p.rating, p.coins, p.gems, s.played, s.wins, L.week, L.points, L.tier, uid);
    }
    const bal = { coins: before.coins, gems: before.gems }, max = { coins: E.MAX_COINS, gems: 1e9 };
    for (const e of events) {
      if (e.type !== 'coins' && e.type !== 'gems') continue;
      bal[e.type] = Math.max(0, Math.min(max[e.type], bal[e.type] + e.delta));
      q('INSERT INTO ledger (user_id, at, kind, why, delta, balance, note) VALUES (?, ?, ?, ?, ?, ?, ?)').run(uid, now, e.type, e.why, e.delta, bal[e.type], note || null);
    }
  }
  function whole(n, max) { n = Math.floor(Number(n)); return n > 0 ? Math.min(n, max) : 0; }

  /* fn(profile, row, now) -> { ok, events } from Career, or leave it out just to load.
     Returns { row, p, r }. Rewards for a finished league week are passed on separately. */
  function change(uid, fn, note) {
    return db.tx(() => {
      const row = q('SELECT * FROM users WHERE id = ?').get(uid); if (!row) throw new Error('no user ' + uid);
      const p = JSON.parse(row.profile), now = Date.now(), before = { coins: p.coins, gems: p.gems };
      const week = C.refresh(p, now, 'u' + uid), r = fn ? fn(p, row, now) : { ok: true, events: [] };
      save(uid, p, row.profile, before, week.concat(r.ok ? r.events || [] : []), note);
      if (week.length) db.afterCommit(() => deliver(uid, week, 'week'));
      return { row, p, r };
    });
  }
  function init(uid) {
    const now = Date.now(), p = C.create(now); p.equip.avatar = STARTERS[Math.floor(Math.random() * STARTERS.length)]; C.refresh(p, now, 'u' + uid);
    save(uid, p, '', { coins: 0, gems: 0 }, [{ type: 'coins', delta: p.coins, why: 'welcome' }, { type: 'gems', delta: p.gems, why: 'welcome' }]);
  }

  /* what the client gets */
  function view(p) { const o = {}; for (const k of KEYS) o[k] = p[k]; return { profile: o, summary: C.summary(p, Date.now()) }; }
  function load(uid) { return view(change(uid).p); }

  /* tell a player about a change that did not come from their own request. Kept for later if they are offline */
  function deliver(uid, events, why) {
    if (app.hub && app.hub.online(uid)) return push(uid, events, why);
    if (!events || !events.length) return;
    const row = q('SELECT inbox FROM users WHERE id = ?').get(uid); if (!row) return;
    const box = JSON.parse(row.inbox); box.push({ why, events });
    q('UPDATE users SET inbox = ? WHERE id = ?').run(JSON.stringify(box.slice(-MAX_INBOX)), uid);
  }
  function push(uid, events, why) {
    const m = Object.assign({ t: 'profile' }, load(uid));
    if (events && events.length) { m.events = events; m.why = why; }
    app.hub.send(uid, m);
  }
  function takeInbox(uid) {
    const row = q('SELECT inbox FROM users WHERE id = ?').get(uid), box = row ? JSON.parse(row.inbox) : [];
    if (box.length) q("UPDATE users SET inbox = '[]' WHERE id = ?").run(uid);
    return box;
  }

  /* ---------- stakes: coins that have left a player and are not settled yet ---------- */
  function hold(ref, uid, amount) { q('INSERT INTO stakes (ref, user_id, amount, created_at) VALUES (?, ?, ?, ?)').run(ref, uid, amount, Date.now()); }
  function release(ref, uid) { return q('DELETE FROM stakes WHERE ref = ? AND user_id = ?').run(ref, uid).changes > 0; }
  /* give a held stake back, exactly once */
  function refund(ref, uid, why) {
    return db.tx(() => {
      const s = q('SELECT amount FROM stakes WHERE ref = ? AND user_id = ?').get(ref, uid); if (!s || !release(ref, uid)) return 0;
      const ev = [{ type: 'coins', delta: s.amount, why: 'refund' }];
      change(uid, (p) => { p.coins = Math.min(E.MAX_COINS, p.coins + s.amount); return { ok: true, events: ev }; });
      if (why) db.afterCommit(() => deliver(uid, ev, why));
      return s.amount;
    });
  }
  /* after a crash or at shutdown: nothing is in play any more, so every held stake goes back */
  function refundAll() {
    const rows = q('SELECT ref, user_id FROM stakes').all(); let n = 0;
    for (const s of rows) { try { if (refund(s.ref, s.user_id, 'refund')) n++; } catch (e) { app.log('refund failed for user ' + s.user_id + ': ' + e.message); } }
    q('DELETE FROM live_matches').run();
    return n;
  }

  /* ---------- actions: the same list as guest mode in backend.js ---------- */
  const str = (v) => typeof v === 'string' && v.length <= 60 ? v : '';
  const int = (v) => typeof v === 'number' && Number.isInteger(v) ? v : -1;
  const ACTIONS = {
    daily: (p, a, t) => C.claimDaily(p, t), spin: (p, a, t) => C.spin(p, t, rnd), tip: (p, a, t) => C.claimTip(p, t),
    mission: (p, a) => C.claimMission(p, int(a.i)), ach: (p, a) => C.claimAch(p, str(a.id)), season: (p, a) => C.claimSeason(p, int(a.tier)),
    crate: (p, a) => C.openCrate(p, str(a.kind), rnd), buy: (p, a) => C.buy(p, str(a.type), str(a.id)), equip: (p, a) => C.equip(p, str(a.type), str(a.id)),
    upgrade: (p, a) => C.upgradeCue(p, str(a.id)), coins: (p, a) => C.buyCoins(p, str(a.pack))
  };
  function act(uid, body) {
    const what = str(body.do); if (!Object.hasOwn(ACTIONS, what)) return { ok: false, error: 'bad-action' };
    const { p, r } = change(uid, (pr, row, now) => ACTIONS[what](pr, body, now));
    return Object.assign({}, r, view(p));
  }

  /* ---------- leaderboards ---------- */
  // value shown, tie-break, who counts as ranked
  const BOARDS = {
    league: ['CASE WHEN league_week = :wk THEN league_points ELSE 0 END', 'rating', 'league_week = :wk AND league_points > 0'],
    rating: ['rating', 'wins', 'played > 0'], level: ['level', 'xp', 'id > 0'], coins: ['coins', 'xp', 'id > 0']
  };
  function leaderboard(uid, board) {
    if (!Object.hasOwn(BOARDS, board)) return { ok: false, error: 'bad-board' };
    const [val, tie, who] = BOARDS[board], args = board === 'league' ? { wk: C.weekKey(Date.now()) } : {};
    const me = q(`SELECT ${val} AS value, ${tie} AS tie FROM users WHERE id = :uid`).get(Object.assign({ uid }, args));
    const rows = q(`SELECT id, name, avatar, level, rating, ${val} AS value FROM users WHERE disabled = 0 AND ${who} ORDER BY value DESC, ${tie} DESC, id LIMIT 50`).all(args);
    const ahead = q(`SELECT COUNT(*) AS n FROM users WHERE disabled = 0 AND id <> :uid AND ${who} AND (${val} > :v OR (${val} = :v AND (${tie} > :t OR (${tie} = :t AND id < :uid))))`).get(Object.assign({ uid, v: me.value, t: me.tie }, args)).n;
    return { ok: true, board, rows: rows.map((r, i) => ({ rank: i + 1, id: r.id, name: r.name, avatar: r.avatar, level: r.level, rating: r.rating, value: r.value, you: r.id === uid })), you: { rank: ahead + 1, value: me.value } };
  }
  function history(uid, limit) {
    return q('SELECT at, venue, game, kind, opp_name, opp_bot, won, code, coins, xp, rating FROM history WHERE user_id = ? ORDER BY id DESC LIMIT ?').all(uid, limit)
      .map((h) => ({ at: h.at, venue: h.venue, game: h.game, oppName: h.opp_name, oppBot: !!h.opp_bot, won: !!h.won, code: h.code, coins: h.coins, xp: h.xp, rating: h.rating, friendly: h.kind === 'friendly', tourney: h.kind === 'tourney' }));
  }
  /* the public card: nothing here that a player might want to keep to themselves */
  function card(id) {
    const u = q('SELECT id, name, disabled, profile, created_at FROM users WHERE id = ?').get(id); if (!u || u.disabled) return null;
    const p = JSON.parse(u.profile); C.refresh(p, Date.now(), 'u' + id);
    const lv = E.levelOf(p.xp), q0 = p.equip.cue, s = p.stats;
    return { id: u.id, name: u.name, avatar: p.equip.avatar, level: lv, title: E.titleOf(lv), rating: p.rating, league: { tier: p.league.tier, name: E.LEAGUES[p.league.tier].name, points: p.league.points },
      wins: s.wins, played: s.played, bestStreak: s.bestStreak, tourneyWins: s.tourneyWins, cue: { id: q0, level: p.owned.cue[q0] || 1, name: E.ITEMS.cue[q0] ? E.ITEMS.cue[q0].name : '' }, since: u.created_at };
  }

  return { change, init, view, load, deliver, push, takeInbox, hold, release, refund, refundAll, act, leaderboard, history, card, rnd };
}
module.exports = { create };
