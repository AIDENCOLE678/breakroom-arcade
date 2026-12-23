'use strict';
/* Accounts, passwords and sessions. */
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);

const USERNAME = /^[A-Za-z0-9_.-]{3,20}$/;
const NAME = /^[\p{L}\p{M}\p{N} .,'_!?()-]+$/u;
const MAX_SESSIONS = 10;

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

function cleanName(v) {
  if (typeof v !== 'string' || v.length > 100) return null;
  const s = v.normalize('NFC').replace(/[\u2018\u2019]/g, "'").trim().replace(/ {2,}/g, ' '), n = Array.from(s).length;
  return n >= 2 && n <= 16 && NAME.test(s) && /[\p{L}\p{N}]/u.test(s) ? s : null;
}
const okPassword = (v) => typeof v === 'string' && v.length >= 8 && v.length <= 200;

/* "Chrome 143 on Windows" rather than the whole user agent string */
function shortAgent(ua) {
  ua = String(ua || '');
  const pick = (list) => { for (const [re, name] of list) { const m = re.exec(ua); if (m) return m[1] ? name + ' ' + m[1] : name; } return ''; };
  const b = pick([[/Edg(?:A|iOS)?\/(\d+)/, 'Edge'], [/OPR\/(\d+)/, 'Opera'], [/SamsungBrowser\/(\d+)/, 'Samsung Internet'], [/(?:Firefox|FxiOS)\/(\d+)/, 'Firefox'], [/(?:Chrome|CriOS)\/(\d+)/, 'Chrome'], [/Version\/(\d+).*Safari/, 'Safari']]);
  const o = pick([[/Windows/, 'Windows'], [/Android/, 'Android'], [/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/CrOS/, 'ChromeOS'], [/Mac OS X/, 'Mac'], [/Linux/, 'Linux']]);
  if (b) return o ? b + ' on ' + o : b;
  return ua.replace(/[^\x20-\x7e]/g, '').slice(0, 60) || 'Unknown browser';
}

// easy to read out loud: no 0/O, 1/l/I
function tempPassword() {
  const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s = '';
  for (let i = 0; i < 16; i++) s += (i && i % 4 === 0 ? '-' : '') + abc[crypto.randomInt(abc.length)];
  return s;
}

/* scrypt costs memory and time on purpose, so only a few run at once and only so many may wait */
function makeHasher(N) {
  const RUN = 4, WAIT = 60; let running = 0; const queue = [];
  async function gate(fn) {
    if (running >= RUN) {
      if (queue.length >= WAIT) { const e = new Error('busy'); e.code = 'rate'; throw e; }
      await new Promise((r) => queue.push(r));
    } else running++;
    try { return await fn(); } finally { const next = queue.shift(); if (next) next(); else running--; }
  }
  const derive = (pw, salt, n) => gate(() => scrypt(String(pw).normalize('NFKC'), salt, 32, { N: n, r: 8, p: 1, maxmem: 256 * n * 8 }));
  async function hash(pw) { const salt = crypto.randomBytes(16); return ['scrypt', N, salt.toString('base64'), (await derive(pw, salt, N)).toString('base64')].join('$'); }
  async function verify(pw, stored) {
    const [, n, salt, want] = stored.split('$'), got = await derive(pw, Buffer.from(salt, 'base64'), Number(n)), w = Buffer.from(want, 'base64');
    return w.length === got.length && crypto.timingSafeEqual(w, got);
  }
  return { hash, verify };
}

function create(app) {
  const { cfg, db, limits } = app, { q } = db, hasher = makeHasher(cfg.scryptN);
  let decoy = null;                            // checked when the username does not exist, so both cases take as long
  const getDecoy = () => decoy || (decoy = hasher.hash(crypto.randomBytes(12).toString('hex')));

  const byId = (id) => q('SELECT * FROM users WHERE id = ?').get(id);
  const byUsername = (u) => typeof u === 'string' && USERNAME.test(u) ? q('SELECT * FROM users WHERE username = ?').get(u) : undefined;
  function publicUser(u) { const o = { id: u.id, username: u.username, name: u.name, role: u.role }; if (u.temp_pass) o.tempPassword = true; return o; }

  /* make a user row. Returns { user } or { error } */
  async function add({ username, password, name, role, temp }) {
    if (typeof username !== 'string' || !USERNAME.test(username)) return { error: 'bad-username' };
    if (!okPassword(password)) return { error: 'bad-password' };
    const nm = cleanName(name); if (!nm) return { error: 'bad-name' };
    if (byUsername(username)) return { error: 'username-taken' };
    const h = await hasher.hash(password), now = Date.now();
    try {
      const id = db.tx(() => {
        const r = q('INSERT INTO users (username, name, pass_hash, role, temp_pass, created_at, last_seen, profile) VALUES (?, ?, ?, ?, ?, ?, 0, ?)').run(username, nm, h, role === 'admin' ? 'admin' : 'player', temp ? 1 : 0, now, '{}');
        const uid = Number(r.lastInsertRowid); app.profiles.init(uid); return uid;
      });
      return { user: byId(id) };
    } catch (e) { if (/UNIQUE/.test(e.message)) return { error: 'username-taken' }; throw e; }
  }

  function startSession(uid, ua) {
    const token = crypto.randomBytes(32).toString('base64url'), now = Date.now(), agent = shortAgent(ua);
    db.tx(() => {
      q('INSERT INTO sessions (token_hash, user_id, created_at, seen_at, expires_at, agent) VALUES (?, ?, ?, ?, ?, ?)').run(sha(token), uid, now, now, now + cfg.times.session, agent);
      q('DELETE FROM sessions WHERE user_id = ? AND token_hash NOT IN (SELECT token_hash FROM sessions WHERE user_id = ? ORDER BY seen_at DESC, created_at DESC LIMIT ?)').run(uid, uid, MAX_SESSIONS);
      q('INSERT INTO signins (user_id, at, agent) VALUES (?, ?, ?)').run(uid, now, agent);
      q('UPDATE users SET last_seen = ? WHERE id = ?').run(now, uid);
    });
    return token;
  }

  function sameCode(given) { const a = Buffer.from(sha(typeof given === 'string' || typeof given === 'number' ? String(given).trim() : '')), b = Buffer.from(sha(cfg.joinCode)); return crypto.timingSafeEqual(a, b); }

  async function register(o, ip, ua) {
    if (cfg.registration === 'closed') return { error: 'closed' };
    if (typeof o.username !== 'string' || !USERNAME.test(o.username)) return { error: 'bad-username' };
    if (!okPassword(o.password)) return { error: 'bad-password' };
    if (!cleanName(o.name)) return { error: 'bad-name' };
    if (cfg.joinCode) {
      if (!limits.badCodeIp.take(ip)) return { error: 'rate' };
      if (!sameCode(o.code)) return { error: 'bad-code' };
      limits.badCodeIp.undo(ip);
    }
    // typing mistakes above do not count: a whole office can share one address
    if (!limits.registerIp.take(ip)) return { error: 'rate' };
    const r = await add({ username: o.username, password: o.password, name: o.name });
    return r.error ? r : { user: r.user, token: startSession(r.user.id, ua) };
  }

  async function login(o, ip, ua) {
    const username = typeof o.username === 'string' ? o.username.trim() : '', password = typeof o.password === 'string' && o.password.length <= 200 ? o.password : '';
    const key = username.toLowerCase().slice(0, 40);
    // both counters go up before the slow check, so a burst of parallel guesses cannot slip through
    if (!limits.loginIp.take(ip) || !limits.loginUser.take(key)) return { error: 'rate' };
    const u = byUsername(username), good = await hasher.verify(password, u ? u.pass_hash : await getDecoy());
    const now = u && byId(u.id);               // it may have changed while we were waiting
    if (!good || !now || now.pass_hash !== u.pass_hash) return { error: 'bad-login' };
    limits.loginIp.undo(ip); limits.loginUser.reset(key);
    if (now.disabled) return { error: 'disabled' };
    return { user: now, token: startSession(now.id, ua) };
  }

  /* token -> { user, hash } or null. Slides the 30-day expiry forward */
  function auth(token) {
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
    const h = sha(token), now = Date.now();
    const s = q('SELECT user_id, seen_at FROM sessions WHERE token_hash = ? AND expires_at > ?').get(h, now); if (!s) return null;
    const u = byId(s.user_id); if (!u || u.disabled) return null;
    if (now - s.seen_at > 10 * 60000) q('UPDATE sessions SET seen_at = ?, expires_at = ? WHERE token_hash = ?').run(now, now + cfg.times.session, h);
    return { user: u, hash: h };
  }
  function stillGood(hash) { return !!q('SELECT 1 AS x FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ? AND u.disabled = 0').get(hash, Date.now()); }
  function touch(uid) { q('UPDATE users SET last_seen = ? WHERE id = ?').run(Date.now(), uid); }

  function logout(hash) { q('DELETE FROM sessions WHERE token_hash = ?').run(hash); }
  /* end every session of a user (except one), and drop a socket that was using one of them */
  function endSessions(uid, keep) { q('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').run(uid, keep || ''); if (app.hub) app.hub.dropSessions(uid, keep); }

  /* was: only if the password is still this one. An admin's reset must not be undone by a change that was already on its way */
  async function setPassword(uid, password, { temp, keep, was } = {}) {
    if (!okPassword(password)) return { error: 'bad-password' };
    const h = await hasher.hash(password);
    if (!q('UPDATE users SET pass_hash = ?, temp_pass = ? WHERE id = ? AND pass_hash = COALESCE(?, pass_hash)').run(h, temp ? 1 : 0, uid, was || null).changes) return { error: 'bad-login' };
    endSessions(uid, keep); return {};
  }
  async function changePassword(me, hash, o) {
    const key = me.username.toLowerCase();
    if (!okPassword(o.new)) return { error: 'bad-password' };
    if (!limits.loginUser.take(key)) return { error: 'rate' };
    if (typeof o.old !== 'string' || o.old.length > 200 || !await hasher.verify(o.old, me.pass_hash)) return { error: 'bad-login' };
    limits.loginUser.reset(key);
    return setPassword(me.id, o.new, { keep: hash, was: me.pass_hash });
  }
  function rename(uid, name) { const n = cleanName(name); if (!n) return { error: 'bad-name' }; q('UPDATE users SET name = ? WHERE id = ?').run(n, uid); return { user: byId(uid) }; }
  function sweep() { const now = Date.now(); q('DELETE FROM sessions WHERE expires_at <= ?').run(now); q('DELETE FROM signins WHERE at < ?').run(now - 400 * 864e5); }

  return { byId, byUsername, publicUser, add, register, login, auth, stillGood, touch, logout, endSessions, setPassword, changePassword, rename, sweep, warm: getDecoy };
}
module.exports = { create, tempPassword, shortAgent, cleanName, USERNAME };
