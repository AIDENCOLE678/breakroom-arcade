/* Corner Pocket backend client: one interface, two implementations.
   Online: accounts, coins and matches live on the server (REST for actions, one WebSocket for play).
   Guest:  the same rules (shared/career.js, shared/host.js) run in this browser against house players, saved to localStorage. */
(function () {
  'use strict';
  var E = window.CornerPocketEconomy, C = window.CornerPocketCareer, Hosts = window.CornerPocketHost;
  var base = String((window.CP_CONFIG && window.CP_CONFIG.server) || '').replace(/\/+$/, '');
  var TOKEN = 'cornerPocket.session.v1', GUEST = 'cornerPocket.guest.v1';
  var handlers = {};
  var B = {
    mode: null,             // null (signed out) | 'guest' | 'online'
    serverUp: false, needsCode: false, user: null, profile: null, summary: null,
    presence: { online: 0, venues: {} }, conn: 'closed', queued: null, match: null
  };
  function on(ev, fn) { (handlers[ev] = handlers[ev] || []).push(fn); return function () { handlers[ev] = handlers[ev].filter(function (f) { return f !== fn; }); }; }
  function emit(ev, d) { (handlers[ev] || []).slice().forEach(function (f) { try { f(d); } catch (e) { console.error(e); } }); }
  function read(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function write(k, v) { try { if (v === null) window.localStorage.removeItem(k); else window.localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } }
  function setProfile(p, s) { if (p) B.profile = p; if (s) B.summary = s; emit('change', B); }

  /* ---------- REST ---------- */
  var token = read(TOKEN);
  function http(method, path, body) {
    var ctl = window.AbortController ? new AbortController() : null, tm = setTimeout(function () { if (ctl) ctl.abort(); }, 10000);
    var h = {}; if (body) h['Content-Type'] = 'application/json'; if (token) h.Authorization = 'Bearer ' + token;
    return fetch(base + '/api/' + path, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined, signal: ctl ? ctl.signal : undefined, cache: 'no-store' })
      .then(function (r) { return r.json().catch(function () { return { ok: false, error: 'server' }; }).then(function (j) { if (r.status === 401 && B.mode === 'online') dropSession(); if (j && j.ok === undefined) j.ok = r.ok; return j; }); })
      .catch(function () { return { ok: false, error: 'network' }; }).finally(function () { clearTimeout(tm); });
  }
  function dropSession() { token = null; held = null; write(TOKEN, null); closeSocket(); B.mode = null; B.user = B.profile = B.summary = B.match = B.queued = null; emit('signedOut'); }
  function enter(j) { if (!j.ok) return j; token = j.token || token; write(TOKEN, token); B.mode = 'online'; B.user = j.user; setProfile(j.profile, j.summary); openSocket(); emit('signedIn', B); return j; }

  /* ---------- socket ---------- */
  var ws = null, retry = 0, retryT = 0, pingT = 0, asked = 0, wantSocket = false;
  function setConn(c) { if (B.conn !== c) { B.conn = c; emit('conn', c); } }
  function openSocket() {
    wantSocket = true; clearTimeout(retryT); if (ws) return;
    var url = (base || window.location.origin).replace(/^http/, 'ws') + '/ws';
    try { ws = new WebSocket(url); } catch (e) { return again(); }
    var me = ws;
    ws.onopen = function () { me.send(JSON.stringify({ t: 'auth', token: token })); };
    ws.onmessage = function (e) { if (me !== ws) return; asked = 0; var m; try { m = JSON.parse(e.data); } catch (er) { return; } onMsg(m); };
    ws.onclose = function (e) { if (me !== ws) return; ws = null; clearInterval(pingT); if (e.code === 4001) return dropSession(); if (e.code === 4002) { wantSocket = false; setConn('replaced'); return; } if (wantSocket) again(); else setConn('closed'); };
    // a line can die without closing (sleep, a change of Wi-Fi): no answer to a ping means hang up and dial again
    asked = 0; var born = Date.now(); pingT = setInterval(function () { if ((asked || me.readyState === 0) && Date.now() - (asked || born) > 9000) { ws = null; clearInterval(pingT); try { me.close(); } catch (e) { /* already gone */ } again(); } else if (!asked && raw({ t: 'ping' })) asked = Date.now(); }, 5000);
  }
  function again() { ws = null; setConn('reconnecting'); if (B.queued) { B.queued = null; emit('queue', null); } retry++; retryT = setTimeout(openSocket, Math.min(8000, 400 * Math.pow(1.7, retry))); }
  function closeSocket() { wantSocket = false; clearTimeout(retryT); clearInterval(pingT); if (ws) { var w = ws; ws = null; try { w.close(1000); } catch (e) { /* already closed */ } } setConn('closed'); }
  // asked to play before the connection is up: hold the request for a few seconds instead of losing it
  var held = null;
  function ask(m) {
    if (B.conn === 'open' && raw(m)) return; held = { m: m, till: Date.now() + 8000 }; var h = held; openSocket();
    setTimeout(function () { if (held === h) { held = null; emit('error', { error: 'network' }); } }, 8000);
  }
  function raw(m) { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(m)); return true; } return false; }

  /* every message, online or guest, lands here */
  function onMsg(m) {
    switch (m.t) {
      case 'hello': retry = 0; setConn('open'); if (m.user) B.user = m.user; if (m.presence) B.presence = m.presence; setProfile(m.profile, m.summary); if (!m.inMatch && B.match) { B.match = null; emit('matchLost'); } emit('presence', B.presence); if (held) { var h = held.m; held = null; if (!m.inMatch) raw(h); } break;
      case 'presence': B.presence = { online: m.online, venues: m.venues || {} }; emit('presence', B.presence); break;
      case 'queued': B.queued = m.off ? null : { venue: m.venue, game: m.game, at: Date.now() }; emit('queue', B.queued); break;
      case 'profile': setProfile(m.profile, m.summary); if (m.events && m.events.length) emit('rewards', { events: m.events, why: m.why }); break;
      case 'matchStart': B.queued = null; B.match = m; emit('queue', null); emit('match', m); break;
      case 'shot': case 'skip': case 'aim': case 'chat': case 'reject': case 'oppLeft': case 'oppBack': emit('play', m); break;
      case 'matchEnd': B.match = null; setProfile(m.profile, m.summary); emit('matchEnd', m); break;
      case 'error': if (B.queued) { B.queued = null; emit('queue', null); } emit('error', m); break;
      case 'challenge': case 'challengeSent': case 'challengeOff': case 'friends': case 'room': case 'rematch': case 'tourney': case 'notice': emit(m.t, m); break;
    }
  }

  /* ---------- a guest's progress, carried to the Home Screen copy ---------- */
  // On an iPhone the Home Screen copy cannot see what the browser saved, but it opens at the address the page had when it was added.
  // So while the instructions are up, the address carries the progress. It comes from a link, so only plain, known values are let in.
  var MOVE = '#move=';
  function clean(v, d) {
    function id(s) { return typeof s === 'string' && /^[\w.:-]{0,40}$/.test(s) ? s : null; }
    if (typeof d === 'number') return typeof v === 'number' && isFinite(v) ? v : d;
    if (typeof d === 'string') { v = id(v); return v === null ? d : v; }
    if (Array.isArray(d)) return Array.isArray(v) ? v.slice(0, 200).filter(function (x) { return typeof x === 'number' && isFinite(x) || id(x) !== null; }) : d;
    var o = {}, k; if (!v || typeof v !== 'object') return d; for (k in d) o[k] = clean(v[k], d[k]); return o;
  }
  function counts(v) { var o = {}; Object.keys(v && typeof v === 'object' ? v : {}).slice(0, 200).forEach(function (k) { if (/^[\w-]{1,40}$/.test(k) && typeof v[k] === 'number' && isFinite(v[k])) o[k] = v[k]; }); return o; }
  // things the game has never heard of are left behind, and nothing can be in use that is not owned
  function known(p, d) {
    Object.keys(p.owned).forEach(function (t) { var I = E.ITEMS[t]; if (Array.isArray(p.owned[t])) p.owned[t] = p.owned[t].filter(function (x) { return I[x]; }); else Object.keys(p.owned[t]).forEach(function (x) { if (!I[x]) delete p.owned[t][x]; else p.owned[t][x] = Math.max(1, Math.min(E.CUE_MAX, Math.floor(p.owned[t][x]))); }); });
    Object.keys(p.equip).forEach(function (t) { if (p.equip[t] !== d.equip[t] && !C.owns(p, t, p.equip[t])) p.equip[t] = d.equip[t]; });
  }
  B.moveOut = function (on) {
    var q = on && B.mode === 'guest' && B.profile ? MOVE + btoa(unescape(encodeURIComponent(JSON.stringify(B.profile)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : '';
    try { window.history.replaceState(null, '', window.location.pathname + window.location.search + q); } catch (e) { /* the copy simply starts fresh */ }
  };
  (function moveIn() {
    var h = window.location.hash; if (h.indexOf(MOVE) !== 0) return;
    try {
      if (!read(GUEST)) {
        var v = JSON.parse(decodeURIComponent(escape(atob(h.slice(MOVE.length).replace(/-/g, '+').replace(/_/g, '/'))))), d = C.create(Date.now()), p = clean(v, d);
        if (v.v === 1) { p.owned.cue = counts(v.owned && v.owned.cue); p.owned.cue.house = p.owned.cue.house || 1; p.venueWins = counts(v.venueWins); p.ach = counts(v.ach); p.missions = d.missions; known(p, d); p.guestName = String(v.guestName || 'Guest').replace(/[\u0000-\u001f<>&"]/g, '').slice(0, 16); write(GUEST, JSON.stringify(p)); }
      }
    } catch (e) { /* a broken address: start fresh */ }
    B.moveOut(false);
  })();

  /* ---------- guest: a tiny local server ---------- */
  var local = null;
  function loadGuest() { var p = null; try { p = JSON.parse(read(GUEST) || 'null'); } catch (e) { p = null; } if (p && p.v === 1) return p; p = C.create(Date.now()); p.equip.avatar = 'p' + Math.floor(Math.random() * 10); return p; }
  function saveGuest() { write(GUEST, JSON.stringify(B.profile)); }
  function guestSync(events, why) { saveGuest(); B.summary = C.summary(B.profile, Date.now()); emit('change', B); if (events && events.length) emit('rewards', { events: events, why: why }); }
  var ACTIONS = {
    daily: function (p, a, t) { return C.claimDaily(p, t); }, spin: function (p, a, t) { return C.spin(p, t, Math.random); }, tip: function (p, a, t) { return C.claimTip(p, t); },
    mission: function (p, a) { return C.claimMission(p, a.i); }, ach: function (p, a) { return C.claimAch(p, a.id); }, season: function (p, a) { return C.claimSeason(p, a.tier); }, crate: function (p, a) { return C.openCrate(p, a.kind, Math.random); },
    buy: function (p, a) { return C.buy(p, a.type, a.id); }, equip: function (p, a) { return C.equip(p, a.type, a.id); }, upgrade: function (p, a) { return C.upgradeCue(p, a.id); }, coins: function (p, a) { return C.buyCoins(p, a.pack); }
  };
  function guestMatch(venue, game, friendly) {
    if (local) return;
    if (!friendly) { var s = C.payStake(B.profile, venue); if (!s.ok) return onMsg({ t: 'error', error: s.error }); B.profile.pending = venue; guestSync(); }
    var me = C.summary(B.profile, Date.now()) && Hosts.publicPlayer('me', B.user.name, B.profile), foe = Hosts.housePlayer(venue);
    local = Hosts.create({ id: 'g' + Date.now(), game: game, venue: venue, breaker: Math.random() < 0.5 ? 0 : 1, friendly: friendly, players: [me, foe], send: function (seat, m) { m = JSON.parse(JSON.stringify(m)); setTimeout(function () { onMsg(m); }, 0); },
      onEnd: function (r) {
        local = null; delete B.profile.pending;
        var st = C.settle(B.profile, { venue: r.venue, game: r.game, won: r.winner === 0, quit: r.quitter === 0, tally: r.tally[0], code: r.code, oppRating: foe.rating, friendly: r.friendly }, Date.now(), Math.random);
        saveGuest(); B.summary = C.summary(B.profile, Date.now()); onMsg({ t: 'matchEnd', result: r, settle: st, profile: B.profile, summary: B.summary, canRematch: true });
      } }).start();
  }

  /* ---------- public interface ---------- */
  B.on = on;
  B.api = http;                                   // B.api('GET', 'leaderboard?board=rating')
  B.init = function () {
    return http('GET', 'health').then(function (h) {
      B.serverUp = !!(h && h.ok && h.app === 'corner-pocket'); B.needsCode = !!(h && h.needsCode); B.canRegister = !h || h.canRegister !== false;
      if (B.serverUp && token) return http('GET', 'me').then(function (j) { if (j.ok) enter(j); else if (j.error !== 'network') { token = null; write(TOKEN, null); } return B; });
      return B;
    });
  };
  B.login = function (username, password) { return http('POST', 'login', { username: username, password: password }).then(enter); };
  B.register = function (o) { return http('POST', 'register', o).then(enter); };   // { username, password, name, code }
  B.hasGuest = function () { return !!read(GUEST); };
  B.guest = function (name) {
    B.mode = 'guest'; B.profile = loadGuest(); B.user = { id: 'me', username: null, name: name || B.profile.guestName || 'Guest', guest: true }; B.profile.guestName = B.user.name;
    var p = B.profile, ev = C.refresh(p, Date.now(), 'guest');
    if (p.pending) { delete p.pending; p.stats.quits++; p.stats.streak = 0; }        // page closed mid-match: the stake is gone
    guestSync(ev, 'week'); emit('signedIn', B); return Promise.resolve({ ok: true });
  };
  B.logout = function () { var was = B.mode; if (local) { local.stop(); local = null; } if (was === 'online') { http('POST', 'logout', {}); dropSession(); } else { B.mode = null; B.user = B.profile = B.summary = B.match = null; emit('signedOut'); } };
  B.rename = function (name) { if (B.mode === 'online') return http('POST', 'profile', { name: name }).then(function (j) { if (j.ok) { B.user = j.user; emit('change', B); } return j; }); B.user.name = B.profile.guestName = name; guestSync(); return Promise.resolve({ ok: true }); };
  /* do one thing to the profile: act('buy', { type: 'cue', id: 'canteen' }). Resolves { ok, error?, events, reward|prize|loot? } */
  B.act = function (what, args) {
    if (B.mode === 'online') return http('POST', 'action', Object.assign({}, args, { do: what })).then(function (j) { if (j.profile) setProfile(j.profile, j.summary); return j; });
    if (!B.profile || !ACTIONS[what]) return Promise.resolve({ ok: false, error: 'bad-action' });
    var t = Date.now(); C.refresh(B.profile, t, 'guest'); var r = ACTIONS[what](B.profile, args || {}, t); guestSync(); return Promise.resolve(r);
  };
  B.queue = function (venue, game) { if (B.mode === 'online') ask({ t: 'queue', venue: venue, game: game }); else guestMatch(venue, game); };
  B.cancelQueue = function () { held = null; if (B.mode === 'online') raw({ t: 'cancel' }); B.queued = null; emit('queue', null); };
  B.house = function (venue, game) { if (B.mode === 'online') ask({ t: 'house', venue: venue, game: game }); else guestMatch(venue, game); };   // play a house player now
  B.send = function (m) { if (B.mode === 'online') return raw(m); if (local) local.handle(0, m); return !!local; };       // in-match and social messages
  B.reconnect = function () { if (B.mode === 'online') openSocket(); };
  // Back, or a link: the browser may keep this page frozen with its line open, so hang up properly and dial again if it is shown once more
  window.addEventListener('pagehide', function () { if (!ws) return; var w = ws; ws = null; clearInterval(pingT); try { w.close(); } catch (e) { /* already closed */ } });
  window.addEventListener('pageshow', function (e) { if (e.persisted && wantSocket && !ws) again(); });
  window.addEventListener('online', function () { if (B.mode === 'online' && !ws) { clearTimeout(retryT); openSocket(); } });
  setInterval(function () { if (B.mode === 'guest' && B.profile && !local) { var ev = C.refresh(B.profile, Date.now(), 'guest'); if (ev.length) guestSync(ev, 'week'); else { B.summary = C.summary(B.profile, Date.now()); emit('change', B); } } }, 30000);
  window.CPBackend = B;
})();
