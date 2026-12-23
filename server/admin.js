'use strict';
/* The owner's side: everything here is only reachable through /api/admin/*, which checks the admin role on every request. */
const E = require('../games/corner-pocket/shared/economy.js');
const { tempPassword } = require('./accounts.js');

const PAGE = 50;
const SORTS = { name: 'name COLLATE NOCASE', username: 'username COLLATE NOCASE', level: 'xp', coins: 'coins', gems: 'gems', rating: 'rating', played: 'played', wins: 'wins', lastSeen: 'last_seen', created: 'created_at',
  status: 'CASE WHEN disabled = 1 THEN 0 WHEN id IN (SELECT value FROM json_each(:online)) THEN 2 ELSE 1 END' };

function create(app) {
  const { cfg, db, accounts, profiles } = app, { q } = db;
  const no = (error, status) => ({ ok: false, error, status: status || 400 });
  function audit(me, action, target, detail) {
    q('INSERT INTO audit (at, admin_id, admin_name, action, target_id, target_name, detail) VALUES (?, ?, ?, ?, ?, ?, ?)').run(Date.now(), me ? me.id : null, me ? me.username : 'command line', action, target ? target.id : null, target ? target.username : null, detail || null);
  }
  const status = (u) => u.disabled ? 'disabled' : !app.hub.online(u.id) ? 'offline' : app.matches.busy(u.id) ? 'playing' : 'online';
  function row(u) { return { id: u.id, username: u.username, name: u.name, role: u.role, avatar: u.avatar, level: u.level, coins: u.coins, gems: u.gems, rating: u.rating, played: u.played, wins: u.wins, lastSeen: u.last_seen, created: u.created_at, status: status(u), tempPassword: !!u.temp_pass }; }
  function target(body) { const id = typeof body.id === 'object' ? NaN : Number(body.id); return Number.isSafeInteger(id) && id > 0 ? accounts.byId(id) : undefined; }

  function overview() {
    const now = Date.now(), day = now - now % 864e5;           // the game's day starts at midnight UTC
    const n = (sql, ...a) => q(sql).get(...a).n;
    return { ok: true, players: n('SELECT COUNT(*) AS n FROM users'), online: app.hub.count(), playing: app.hub.ids().filter((id) => app.matches.busy(id)).length,
      active7: n('SELECT COUNT(*) AS n FROM users WHERE last_seen > ?', now - 7 * 864e5),
      matchesToday: n('SELECT COUNT(DISTINCT match_id) AS n FROM history WHERE at >= ?', day), signinsToday: n('SELECT COUNT(*) AS n FROM signins WHERE at >= ?', day),
      coins: n('SELECT TOTAL(coins) AS n FROM users') + n('SELECT TOTAL(amount) AS n FROM stakes'), gems: n('SELECT TOTAL(gems) AS n FROM users'),
      liveMatches: app.matches.live(), waiting: app.matches.waiting(), registration: cfg.registration, joinCode: !!cfg.joinCode, startedAt: app.startedAt };
  }
  function players(query) {
    const s = (query.get('q') || '').trim().slice(0, 40), sort = Object.hasOwn(SORTS, query.get('sort') || '') ? query.get('sort') : 'lastSeen', dir = query.get('dir') === 'asc' ? 'ASC' : 'DESC';
    const where = "(:s = '' OR username LIKE :like ESCAPE '\\' OR name LIKE :like ESCAPE '\\')", args = { s, like: '%' + s.replace(/[\\%_]/g, '\\$&') + '%' };
    const total = q('SELECT COUNT(*) AS n FROM users WHERE ' + where).get(args).n, pages = Math.max(1, Math.ceil(total / PAGE)), page = Math.min(pages, Math.max(1, Math.floor(Number(query.get('page'))) || 1));
    if (sort === 'status') args.online = JSON.stringify(app.hub.ids());
    const rows = q(`SELECT * FROM users WHERE ${where} ORDER BY ${SORTS[sort]} ${dir}, id LIMIT ${PAGE} OFFSET :off`).all(Object.assign({ off: (page - 1) * PAGE }, args));
    return { ok: true, rows: rows.map(row), total, page, pages, sort, dir: dir.toLowerCase() };
  }
  function player(id) {
    const u = accounts.byId(id); if (!u) return no('no-user', 404);
    return { ok: true, player: row(u), sessions: q('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ? AND expires_at > ?').get(id, Date.now()).n,
      signins: q('SELECT at, agent FROM signins WHERE user_id = ? ORDER BY id DESC LIMIT 20').all(id), matches: profiles.history(id, 20),
      ledger: q('SELECT at, kind, why, delta, balance, note FROM ledger WHERE user_id = ? ORDER BY id DESC LIMIT 60').all(id),
      audit: q('SELECT at, admin_name AS admin, action, detail FROM audit WHERE target_id = ? ORDER BY id DESC LIMIT 20').all(id) };
  }
  function auditList(query) {
    const page = Math.max(1, Math.min(1e6, Math.floor(Number(query.get('page'))) || 1)), total = q('SELECT COUNT(*) AS n FROM audit').get().n;
    return { ok: true, page, pages: Math.max(1, Math.ceil(total / PAGE)), rows: q(`SELECT at, admin_name AS admin, action, target_id AS targetId, target_name AS target, detail FROM audit ORDER BY id DESC LIMIT ${PAGE} OFFSET ?`).all((page - 1) * PAGE) };
  }

  async function createPlayer(me, b) {
    const password = tempPassword(), username = typeof b.username === 'string' ? b.username.trim() : '';
    const r = await accounts.add({ username, password, name: b.name || username.slice(0, 16), temp: true });
    if (r.error) return no(r.error, r.error === 'username-taken' ? 409 : 400);
    audit(me, 'create player', r.user); return { ok: true, player: row(r.user), password };
  }
  async function resetPassword(me, b) {
    const u = target(b); if (!u) return no('no-user', 404); if (u.id === me.id) return no('self');
    const password = tempPassword(); await accounts.setPassword(u.id, password, { temp: true });
    app.limits.loginUser.reset(u.username.toLowerCase());      // locked out by wrong guesses: the new password must work now
    audit(me, 'reset password', u); return { ok: true, player: row(accounts.byId(u.id)), password };
  }
  function setStatus(me, b) {
    const u = target(b); if (!u) return no('no-user', 404); if (u.id === me.id) return no('self');
    if (typeof b.disabled !== 'boolean') return no('bad-request');
    db.tx(() => { q('UPDATE users SET disabled = ? WHERE id = ?').run(b.disabled ? 1 : 0, u.id); audit(me, b.disabled ? 'disable' : 'enable', u); });
    if (b.disabled) accounts.endSessions(u.id);
    return { ok: true, player: row(accounts.byId(u.id)) };
  }
  function setRole(me, b) {
    const u = target(b); if (!u) return no('no-user', 404); if (u.id === me.id) return no('self');
    if (b.role !== 'admin' && b.role !== 'player') return no('bad-request');
    if (b.role === 'admin' && u.disabled) return no('disabled');
    db.tx(() => { q('UPDATE users SET role = ? WHERE id = ?').run(b.role, u.id); audit(me, b.role === 'admin' ? 'make admin' : 'remove admin', u); });
    return { ok: true, player: row(accounts.byId(u.id)) };
  }
  function give(me, b) {
    const u = target(b); if (!u) return no('no-user', 404);
    const want = { coins: b.coins === undefined ? 0 : b.coins, gems: b.gems === undefined ? 0 : b.gems }, reason = typeof b.reason === 'string' ? b.reason.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 200) : '';
    if (!Number.isSafeInteger(want.coins) || !Number.isSafeInteger(want.gems) || Math.abs(want.coins) > E.MAX_COINS || Math.abs(want.gems) > 1e6 || (!want.coins && !want.gems)) return no('bad-amount');
    if (reason.length < 3) return no('bad-reason');
    const events = db.tx(() => {
      const ev = profiles.change(u.id, (p) => {
        const out = [];
        for (const k of ['coins', 'gems']) {
          const d = Math.max(-p[k], Math.min((k === 'coins' ? E.MAX_COINS : 1e9) - p[k], want[k]));          // never below zero, never over the cap
          if (d) { p[k] += d; out.push({ type: k, delta: d, why: 'admin' }); }
        }
        return { ok: true, events: out };
      }, reason).r.events;
      if (ev.length) audit(me, 'adjust balance', u, ev.map((e) => (e.delta > 0 ? '+' : '') + e.delta + ' ' + e.type).join(', ') + ': ' + reason);
      return ev;
    });
    const gifts = events.filter((e) => e.delta > 0);
    if (events.length) {
      if (gifts.length) profiles.deliver(u.id, gifts, 'gift'); else if (app.hub.online(u.id)) profiles.push(u.id);
      if (gifts.length < events.length) app.hub.send(u.id, { t: 'notice', text: 'An admin adjusted your balance: ' + reason });
    }
    return { ok: true, player: row(accounts.byId(u.id)), changed: events };
  }

  const GET = { overview: () => overview(), players: (me, qs) => players(qs), audit: (me, qs) => auditList(qs) };
  const POST = { create: createPlayer, reset: resetPassword, status: setStatus, role: setRole, give };
  /* returns a reply, or null if there is no such page */
  async function handle(me, method, name, query, body) {
    if (method === 'GET') { const m = /^player\/(\d{1,15})$/.exec(name); if (m) return player(Number(m[1])); return Object.hasOwn(GET, name) ? GET[name](me, query) : null; }
    if (method === 'POST' && Object.hasOwn(POST, name)) return POST[name](me, body);
    return null;
  }
  return { handle, audit };
}
module.exports = { create };
