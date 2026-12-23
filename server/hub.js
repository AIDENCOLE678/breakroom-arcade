'use strict';
/* Sockets: one signed-in connection per player, presence, heartbeats. */
const { WebSocketServer } = require('ws');

const MAX_SOCKETS = 2000, MAX_BUFFER = 1 << 20, MAX_DROPS = 2000;

function create(app) {
  const { cfg, limits, accounts, profiles } = app;
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096, clientTracking: true, closeTimeout: cfg.times.closing });      // a client that ignores a close is cut off soon, so it cannot hold a place
  const conns = new Map();                     // user id -> connection
  let presenceT = null, lastPresence = '', closing = false;
  const social = new Map();                    // user id -> timer for a pending "your friend's status changed"

  function allowed(req) {
    const o = req.headers.origin; if (!o) return true;        // not a browser
    try { const u = new URL(o); return u.host === String(req.headers.host || '').toLowerCase() || cfg.allowedOrigins.has(u.origin); } catch { return false; }
  }
  function upgrade(req, socket, head) {
    socket.on('error', () => {});
    const refuse = (line) => { socket.end('HTTP/1.1 ' + line + '\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'); };
    if (closing) return refuse('503 Service Unavailable');
    if (String(req.url).split('?')[0] !== '/ws') return refuse('404 Not Found');
    if (!allowed(req)) return refuse('403 Forbidden');
    if (wss.clients.size >= MAX_SOCKETS || !limits.apiIp.take(app.clientIp(req))) return refuse('503 Service Unavailable');
    wss.handleUpgrade(req, socket, head, (ws) => accept(ws));
  }

  function accept(ws) {
    const c = { ws, uid: null, hash: null, alive: true, bucket: limits.socket(), drops: 0 };
    ws.conn = c;
    c.wait = setTimeout(() => ws.close(1008, 'sign in first'), cfg.times.authWait);
    ws.on('pong', () => { c.alive = true; });
    ws.on('error', () => {});                  // 'close' always follows
    ws.on('message', (data, binary) => {
      if (ws.readyState !== 1) return;         // told to leave: a client that keeps talking after its session ended is not listened to
      c.alive = true;
      if (!c.bucket.take()) { if (++c.drops > MAX_DROPS) ws.close(1008, 'too many messages'); return; }
      if (binary) return;
      let m; try { m = JSON.parse(data.toString()); } catch { return; }
      if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
      try { handle(c, m); } catch (e) { app.log('socket message "' + m.t.slice(0, 20) + '" failed: ' + (e.stack || e)); if (c.uid) app.matches.fail(c.uid, 'server'); }
    });
    ws.on('close', () => {
      clearTimeout(c.wait);
      if (!c.uid || conns.get(c.uid) !== c) return;           // never signed in, or replaced by a newer connection
      conns.delete(c.uid);
      if (closing) return;
      try { accounts.touch(c.uid); app.matches.disconnected(c.uid); statusChanged(c.uid); markPresence(); } catch (e) { app.log('disconnect failed: ' + (e.stack || e)); }
    });
  }

  function handle(c, m) {
    if (!c.uid) { if (m.t === 'auth') signIn(c, m.token); return; }
    if (m.t === 'ping') return write(c.ws, { t: 'pong' });
    if (m.t !== 'auth') app.route(c.uid, m);
  }

  function signIn(c, token) {
    const s = accounts.auth(token); if (!s) return c.ws.close(4001, 'bad session');
    clearTimeout(c.wait);
    const uid = s.user.id, old = conns.get(uid);
    const mine = profiles.load(uid), inbox = profiles.takeInbox(uid);     // before we count as online, so week rewards land in the inbox and follow the hello
    c.uid = uid; c.hash = s.hash; conns.set(uid, c);
    if (old) old.ws.close(4002, 'signed in elsewhere');
    accounts.touch(uid);
    const inMatch = app.matches.inMatch(uid);
    write(c.ws, { t: 'hello', user: accounts.publicUser(s.user), profile: mine.profile, summary: mine.summary, presence: presence(), inMatch });
    for (const x of inbox) write(c.ws, Object.assign({ t: 'profile', events: x.events, why: x.why }, mine));
    app.matches.connected(uid);
    if (!old) { statusChanged(uid); markPresence(); }
  }

  function write(ws, m) {
    if (ws.readyState !== 1) return false;
    if (ws.bufferedAmount > MAX_BUFFER) { ws.terminate(); return false; }
    ws.send(typeof m === 'string' ? m : JSON.stringify(m)); return true;
  }
  function send(uid, m) { const c = conns.get(uid); return c ? write(c.ws, m) : false; }
  // a socket that is closing no longer counts, so anything important goes to the inbox instead
  const online = (uid) => { const c = conns.get(uid); return !!c && !closing && c.ws.readyState === 1; };
  /* after a password change, a reset or a disabled account */
  function dropSessions(uid, keepHash) { const c = conns.get(uid); if (c && c.hash !== keepHash) c.ws.close(4001, 'session ended'); }
  function dropHash(uid, hash) { const c = conns.get(uid); if (c && c.hash === hash) c.ws.close(4001, 'signed out'); }

  /* ---------- presence ---------- */
  function presence() { return { online: conns.size, venues: app.matches.venueCounts() }; }
  function markPresence() {
    if (presenceT || closing) return;
    presenceT = setTimeout(() => {
      presenceT = null; const s = JSON.stringify(Object.assign({ t: 'presence' }, presence()));
      if (s === lastPresence) return; lastPresence = s;
      for (const c of conns.values()) write(c.ws, s);
    }, cfg.times.presence);
  }
  function statusChanged(uid) {
    if (social.has(uid) || closing) return;
    social.set(uid, setTimeout(() => { social.delete(uid); try { for (const f of app.friends.idsOf(uid)) send(f, { t: 'friends' }); } catch (e) { app.log('friends update failed: ' + e.message); } }, cfg.times.presence));
  }

  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      const c = ws.conn; if (!c) continue;
      if (!c.alive) { ws.terminate(); continue; }
      c.alive = false; try { ws.ping(); } catch { /* closing */ }
      if (c.uid && !accounts.stillGood(c.hash)) ws.close(4001, 'session ended');
    }
  }, cfg.times.heartbeat);

  function stop() {
    closing = true; clearInterval(beat); clearTimeout(presenceT); social.forEach((t) => clearTimeout(t)); social.clear();
    for (const ws of wss.clients) { clearTimeout(ws.conn && ws.conn.wait); try { ws.close(1012, 'restarting'); } catch { /* gone */ } }
    setTimeout(() => { for (const ws of wss.clients) ws.terminate(); }, 400).unref();
  }
  function all(m) { for (const c of conns.values()) write(c.ws, m); }

  return { upgrade, send, all, online, presence, markPresence, statusChanged, dropSessions, dropHash, stop, count: () => conns.size, ids: () => [...conns.keys()] };
}
module.exports = { create };
