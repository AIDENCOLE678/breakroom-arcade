/*! Corner Pocket shell: front desk (sign in), lobby, store, rewards, friends, rankings, staff badge and settings.
    Owns #cp-shell and the #cp-room backdrop. Everything numeric comes from shared/economy.js, everything stateful from CPBackend.
    Views are plain functions that return HTML; morph() applies the difference, so focus, scroll and painted canvases survive updates. */
(function () {
  'use strict';
  var E = window.CornerPocketEconomy, C = window.CornerPocketCareer, B = window.CPBackend, V = window.CPView;
  var doc = document, body = doc.body, root = doc.getElementById('cp-shell'), app = doc.getElementById('cp-app'), cv = doc.getElementById('cp-room');
  if (!root) { if (E) guidePage(); return; }
  // old links to the rules on this page
  if (/^#(rules|how-to-play|modes)$/.test(window.location.hash)) { window.location.replace('guide.html' + (window.location.hash === '#modes' ? '#ways' : window.location.hash)); return; }

  /* guide.html loads this file too: its tables are filled from the same numbers the game uses */
  function guidePage() {
    function put(k, html) { var n = doc.querySelector('[data-guide="' + k + '"]'); if (n) n.innerHTML = html; }
    function table(head, rows) { return '<table><thead><tr>' + head.map(function (h) { return '<th scope="col">' + h + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.map(function (r) { return '<tr>' + r.map(function (c, i) { return i ? '<td>' + c + '</td>' : '<th scope="row">' + c + '</th>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>'; }
    var X = E.XP, pc = function (x) { return Math.round(x * 100) + '%'; };
    put('floors', table(['Floor', 'Seat', 'Winner takes', 'Opens at', 'XP for a win', 'Shot clock'], E.VENUES.map(function (v) { return [(v.i + 1) + '. ' + v.name, E.fmt(v.stake), E.fmt(v.pot), 'Level ' + v.level, v.xp, v.clock + ' seconds']; })));
    put('xp', '<ul class="br-ticks"><li>A loss costs ' + pc(X.lossShare) + ' of what a win on that floor pays. Leaving early costs ' + pc(X.quitShare) + '</li><li>Below level ' + X.learnerLevel + ' a loss still earns ' + pc(X.learnerShare) + '</li><li>Winning streaks add ' + pc(X.streakStep) + ' a win, up to ' + pc(X.streakCap) + '</li><li>Your first win of the day counts double</li><li>Beating a stronger player adds up to ' + pc(X.underdogCap) + '</li><li>Pots, banks, combos and long runs earn a bonus, win or lose</li></ul>');
    put('levels', table(['Level', 'Badge says', 'XP to the next', 'Pays'], [1, 5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map(function (n) { var r = E.levelReward(n); return [n, E.titleOf(n), n < E.MAX_LEVEL ? E.fmt(E.xpNeed(n)) : 'Top level', n > 1 ? E.fmt(r.coins) + ' coins, ' + r.gems + ' gems' : 'You start here']; })));
    put('league', table(['League', 'Move up with', 'Drop below', 'Gems'], E.LEAGUES.map(function (l) { return [l.name, l.up === Infinity ? 'Top league' : l.up + ' points', l.down ? l.down + ' points' : 'You cannot', l.gems]; })));
  }
  if (!E || !C || !B || !V) { root.innerHTML = '<div class="cs-noscript"><p class="cs-noscript__sign">Corner Pocket</p><p>Part of the game did not load. Check your connection and reload the page.</p></div>'; return; }

  /* ================================================================== helpers */
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(s, r) { return (r || doc).querySelector(s); }
  function $all(s, r) { return Array.prototype.slice.call((r || doc).querySelectorAll(s)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function map(list, fn) { return (list || []).map(fn).join(''); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many || one + 's'); }
  function commas(n) { return String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  // a number short enough for its box, with the exact amount on hover
  function num(n) { var f = E.fmt(n), full = commas(n); return f === full ? f : '<span title="' + full + '">' + f + '</span>'; }
  function read(k) { try { return JSON.parse(window.localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function write(k, v) { try { window.localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked: settings last for this visit */ } }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function span(ms) {                                   // a countdown a person can read
    var s = Math.max(0, Math.ceil(ms / 1000)), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); s = s % 60;
    return d ? d + 'd ' + h + 'h' : h ? h + 'h ' + (m < 10 ? '0' : '') + m + 'm' : m + ':' + (s < 10 ? '0' : '') + s;
  }
  function until(at, done) { return '<span class="cs-until" data-until="' + at + '" data-done="' + esc(done || 'now') + '">' + (at > Date.now() ? span(at - Date.now()) : esc(done || 'now')) + '</span>'; }
  function ago(t) { var s = (Date.now() - (typeof t === 'number' ? t : Date.parse(t))) / 1000; if (!(s >= 0)) return 'just now'; if (s < 90) return 'just now'; if (s < 3600) return Math.round(s / 60) + ' min ago'; if (s < 86400) return plural(Math.round(s / 3600), 'hour') + ' ago'; return plural(Math.round(s / 86400), 'day') + ' ago'; }

  /* ================================================================== settings */
  var UI_KEY = 'cornerPocket.ui.v2', SH_KEY = 'cornerPocket.shell.v1', LOG_KEY = 'cornerPocket.guestLog.v1';
  var prefs = read(SH_KEY) || {};
  if (prefs.motion !== 'reduce') prefs.motion = 'system';
  if (prefs.game !== '9ball') prefs.game = '8ball';
  function savePrefs() { write(SH_KEY, prefs); }
  function soundOn() { var u = read(UI_KEY); return !u || u.sound !== false; }
  function setSound(on) {
    var u = read(UI_KEY) || {}; u.sound = on; write(UI_KEY, u);
var U = window.CornerPocketUI; try { if (U && U.game && typeof U.game.setSound === 'function') U.game.setSound(on); } catch (e) { console.error(e); }
  }
  var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function calm() { return prefs.motion === 'reduce' || !!(mq && mq.matches); }
  function markMotion() { body.classList.toggle('cs-calm', calm()); if (prefs.motion === 'reduce') doc.documentElement.setAttribute('data-motion', 'calm'); else doc.documentElement.removeAttribute('data-motion'); }
  if (mq && mq.addEventListener) mq.addEventListener('change', markMotion);
  markMotion();

  /* small synthesised sounds: a lift bell, a punch clock, coins. No audio files. */
  var actx = null;
  function sfx(name) {
    if (!soundOn()) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume();
      var t = actx.currentTime;
      var tone = function (f, at, len, vol, type) { var o = actx.createOscillator(), g = actx.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(f, t + at); g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(vol, t + at + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + at + len); o.connect(g); g.connect(actx.destination); o.start(t + at); o.stop(t + at + len + 0.02); };
      var thud = function (at, len, vol, freq) { var n = Math.floor(actx.sampleRate * len), b = actx.createBuffer(1, n, actx.sampleRate), d = b.getChannelData(0), i; for (i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3); var s = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain(); f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = vol; s.buffer = b; s.connect(f); f.connect(g); g.connect(actx.destination); s.start(t + at); };
      if (name === 'key') { thud(0, 0.05, 0.16, 2400); tone(620, 0, 0.05, 0.02, 'triangle'); }
      else if (name === 'ding') { tone(1046, 0, 0.9, 0.09); tone(2093, 0, 0.5, 0.025); }
      else if (name === 'punch') { thud(0, 0.12, 0.7, 900); thud(0.07, 0.08, 0.35, 3000); }
      else if (name === 'coin') { tone(1568, 0, 0.12, 0.05, 'triangle'); tone(2093, 0.06, 0.22, 0.05, 'triangle'); }
      else if (name === 'tick') thud(0, 0.02, 0.2, 4200);
      else if (name === 'door') thud(0, 0.42, 0.28, 420);
      else if (name === 'crate') { thud(0, 0.2, 0.8, 700); tone(784, 0.12, 0.25, 0.05, 'triangle'); tone(1175, 0.2, 0.35, 0.05, 'triangle'); }
      else if (name === 'level') { tone(1046, 0, 0.9, 0.09); tone(1318, 0.18, 0.9, 0.08); tone(1568, 0.36, 1.2, 0.08); }
      else if (name === 'no') tone(180, 0, 0.16, 0.06, 'triangle');
    } catch (e) { /* no audio on this device */ }
  }

  /* ================================================================== morph: apply new HTML without rebuilding what has not changed */
  var tpl = doc.createElement('template');
  function morph(host, html) { var sig = html.replace(/cp(i|avx)\d+/g, 'cp'); if (host._html === sig) return; host._html = sig;   // painted icons and portraits carry fresh gradient ids every time
    tpl.innerHTML = html; kids(host, tpl.content); }
  function keyOf(n) { return n.nodeType === 1 ? n.getAttribute('data-key') : null; }
  function kids(a, b) {
    var want = Array.prototype.slice.call(b.childNodes), cur = a.firstChild, keyed = {}, n;
    for (n = a.firstChild; n; n = n.nextSibling) { var k0 = keyOf(n); if (k0) keyed[k0] = n; }
    want.forEach(function (w) {
      var k = keyOf(w), hit = k && keyed[k];
      if (hit && hit.nodeName === w.nodeName) { if (hit !== cur) a.insertBefore(hit, cur); else cur = cur.nextSibling; node(hit, w); return; }
      if (cur && cur.nodeType === w.nodeType && cur.nodeName === w.nodeName && !keyOf(cur) && !k) { var c = cur; cur = cur.nextSibling; node(c, w); return; }
      a.insertBefore(w, cur);
    });
    while (cur) { n = cur.nextSibling; a.removeChild(cur); cur = n; }
  }
  function node(a, b) {
    if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
    var i, at, keepStyle = a.hasAttribute('data-keep');
    for (i = a.attributes.length - 1; i >= 0; i--) { at = a.attributes[i].name; if (!b.hasAttribute(at) && !(keepStyle && at === 'style')) a.removeAttribute(at); }
    var sameArt = b.hasAttribute('data-th') && a.getAttribute('data-th') === b.getAttribute('data-th'), sameClock = b.hasAttribute('data-until') && a.getAttribute('data-until') === b.getAttribute('data-until'), live = b.hasAttribute('data-live') || b.hasAttribute('data-ic') && a.getAttribute('data-ic') === b.getAttribute('data-ic');
    for (i = 0; i < b.attributes.length; i++) { at = b.attributes[i]; if (keepStyle && at.name === 'style') continue; if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value); }
    if (sameArt || sameClock || live) return;
    if (b.hasAttribute('data-th')) { a.innerHTML = ''; a._done = null; return; }
    if (a.nodeName === 'svg' || a.nodeName === 'SVG') { if (a.outerHTML !== b.outerHTML) a.innerHTML = b.innerHTML; return; }
    if (a.nodeName === 'TEXTAREA') return;
    kids(a, b);
  }

  /* ================================================================== icons, portraits, painted thumbnails */
  var LINE = {
    close: 'M6 6l12 12M18 6 6 18', check: 'M5 12.5 10 17.5 19.5 7', plus: 'M12 5v14M5 12h14', up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6', left: 'M15 6l-6 6 6 6', right: 'M9 6l6 6-6 6',
    eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Zm9.5 2.8a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6Z', eyeoff: 'M4 4l16 16M9.5 5.9A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.7M6 7.7A17 17 0 0 0 2.5 12S6 18.5 12 18.5a9.3 9.3 0 0 0 4-.9',
    lock: 'M7 11V8a5 5 0 0 1 10 0v3M5.5 11h13v9h-13zM12 14.5v2.5', copy: 'M9 9h10v11H9zM5 15V4h10', edit: 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3', out: 'M14 4h5v16h-5M4 12h11M11 8l4 4-4 4', info: 'M12 11v6M12 7.5v.1M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
    floors: 'M4 21V3h11v18M15 9h5v12M7.5 7h4M7.5 11h4M7.5 15h4M2.5 21h19', user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.5c.8-4 3.7-6 7.5-6s6.700 2 7.5 6', door: 'M6 21V3h12v18M3.5 21h17M14.5 12v1',
    home: 'M12 3v5M8.5 6 12 2.5 15.5 6M5 21V10h14v11M12 10v11', store: 'M4 9.5 5.5 4h13L20 9.5M5 9.5V20h14V9.5M4 9.5h16M9 20v-6h6v6', gift: 'M4 9h16v4H4zM5.5 13v7.5h13V13M12 9v11.5M12 9C9 9 7 8 7 6s3-2.5 5 3c2-5.5 5-5 5-3s-2 3-5 3Z',
    friends: 'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c.6-3.7 3-5.700 6.5-5.700s5.900 2 6.5 5.700M16 5a3.3 3.3 0 0 1 0 6.300M18 14.800c2 .8 3.100 2.5 3.5 5.200', trophy: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1 4.5 3.3 5M17 6h3c0 3-1 4.5-3.3 5M12 14v4M8 20.5h8',
    badge: 'M5 7h14v14H5zM10 7V3h4v4M12 14.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM8.5 18.5c.5-1.7 1.7-2.5 3.5-2.5s3 .8 3.5 2.5', bell: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 21h4', gear: 'M12 15.200a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400ZM12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.600 5.600l1.800 1.800M16.600 16.600l1.800 1.800M18.400 5.600l-1.800 1.800M7.400 16.600l-1.800 1.800',
    clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3.5 2', star: 'M12 3.5l2.600 5.400 5.900.8-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900-4.300-4.100 5.900-.8z', coin: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM12 8v8M9.5 9.5h5', gem: 'M7 4h10l4 5.5L12 20.5 3 9.5zM3 9.5h18M9 9.5l3 11 3-11', xp: 'M12 3v18M5 9l7-6 7 6', cue: 'M4 20 20 4M4 20l2.5-.8M16.5 6.5l1 1', crate: 'M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10', league: 'M12 3l8 3v6c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V6z', table: 'M3 7h18v10H3zM6 10h12v4H6z', send: 'M4 12 20 4l-5 16-3.5-6.5z'
  };
  LINE.pack = LINE.coin; LINE.punchcard = LINE.clock; LINE.wheel = LINE.star; LINE.stickynote = LINE.check; LINE.lanyard = LINE.badge;
  var FILL = { coin: '#e8c57c', gem: '#52e2c6', trophy: '#e8c57c', star: '#e8c57c' };
  // small line icon for controls
  function ui(name, size) { return '<svg class="cs-ui" width="' + (size || 20) + '" height="' + (size || 20) + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="' + (LINE[name] || LINE.info) + '"' + (FILL[name] ? ' stroke="' + FILL[name] + '"' : '') + '/></svg>'; }
  // painted icon from the art pack, or the line icon until it exists
  function ic(name, size, arg) {
    var I = window.CornerPocketIcons, s = ''; size = size || 20;
    if (I && typeof I[name] === 'function') { try { s = arg === undefined ? I[name](size) : I[name](arg, size); } catch (e) { s = ''; } }
    if (typeof s !== 'string' || s.indexOf('<svg') < 0) s = ui(name, size);
    return '<span class="cs-ic" data-ic="' + name + '|' + (arg === undefined ? '' : arg) + '|' + size + '" aria-hidden="true">' + s + '</span>';
  }
  function crateIc(kind, size) { return ic('crate', size, kind); }
  function leagueIc(tier, size) { return ic('league', size, tier); }
  function avatar(id) {
    var A = window.CornerPocketAvatars, s = ''; if (A && typeof A.svg === 'function') { try { s = A.svg(id || 'p0'); } catch (e) { s = ''; } }
    return '<span class="cs-av" data-ic="av|' + esc(id) + '" aria-hidden="true">' + (typeof s === 'string' && s ? s : ui('user', 28)) + '</span>';
  }
  function th(type, id, cls) { return '<span class="cs-th cs-th--' + type + (cls ? ' ' + cls : '') + '" data-th="' + esc(type + '|' + id) + '"></span>'; }
  function art(type, id, cls) { return type === 'avatar' ? '<span class="cs-th cs-th--avatar' + (cls ? ' ' + cls : '') + '">' + avatar(id) + '</span>' : th(type, id, cls); }

  var cache = {}, cacheN = 0, jobs = [], jobT = 0;
  function hue(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 997; return h; }
  function draw(type, id, w, h, dpr) {
    var R = window.CornerPocketRooms, A = window.CornerPocketArt, c = null;
    try { if (type === 'room') { if (R && R.thumb) c = R.thumb(id, w, h, dpr); } else if (A && A.thumb) c = A.thumb(type, id, w, h, dpr); } catch (e) { console.warn('thumb failed', type, id, e); c = null; }
    if (c && c.getContext) return { c: c, real: true };
    // stand-in: a quiet swatch in house colours
    c = doc.createElement('canvas'); c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); var x = c.getContext('2d'), k = hue(id), g = x.createLinearGradient(0, 0, c.width, c.height);
    g.addColorStop(0, 'hsl(' + (168 + k % 30) + ',34%,' + (20 + k % 12) + '%)'); g.addColorStop(1, 'hsl(' + (176 + k % 20) + ',40%,9%)'); if (type === 'room') { x.fillStyle = g; x.fillRect(0, 0, c.width, c.height); }
    x.strokeStyle = '#e8c57c'; x.fillStyle = g; x.lineWidth = 2 * dpr; x.lineCap = 'round'; x.beginPath();
    if (type === 'cue') { x.moveTo(c.width * 0.12, c.height * 0.5); x.lineTo(c.width * 0.88, c.height * 0.5); x.stroke(); }
    else if (type === 'balls') { x.arc(c.width / 2, c.height / 2, c.height * 0.28, 0, 7); x.fill(); x.stroke(); }
    else if (type !== 'room') { x.rect(c.width * 0.16, c.height * 0.24, c.width * 0.68, c.height * 0.52); x.fill(); x.stroke(); }
    return { c: c, real: false };
  }
  function paintThumb(el) {
    if (!el.isConnected) return; var w = el.clientWidth, h = el.clientHeight; if (w < 4 || h < 4) return;
    var k = el.getAttribute('data-th').split('|'), dpr = Math.min(2, window.devicePixelRatio || 1), key = k.join('|') + '|' + w + 'x' + h + '@' + dpr; if (el._done === key) return;
    var r = cache[key]; if (!r) { r = draw(k[0], k[1], w, h, dpr); if (r.real) { if (cacheN > 260) { cache = {}; cacheN = 0; } cache[key] = r; cacheN++; } }
    var c = doc.createElement('canvas'); c.width = r.c.width; c.height = r.c.height; c.getContext('2d').drawImage(r.c, 0, 0); el.innerHTML = ''; el.appendChild(c); el._done = key;
  }
  function known(el) { var k = el.getAttribute('data-th').split('|'); return !!cache[k.join('|') + '|' + el.clientWidth + 'x' + el.clientHeight + '@' + Math.min(2, window.devicePixelRatio || 1)]; }
  // whatever is on screen first, nearest the middle of the window
  function nextJob() { var best = 0, bd = Infinity, mid = V.h / 2; jobs.forEach(function (el, i) { var r = V.rect(el), d = el.classList.contains('is-big') ? -1 : Math.abs(r.top + r.height / 2 - mid); if (d < bd) { bd = d; best = i; } }); return jobs.splice(best, 1)[0]; }
  // painting waits while cards are on the move: a picture can take longer than a frame
  var still = 0; function moving() { return !!flick || performance.now() < still; }
  function pumpJobs() { jobT = 0; if (moving()) { jobT = setTimeout(pumpJobs, 90); return; } var t = performance.now(); while (jobs.length && performance.now() - t < 9) paintThumb(nextJob()); if (jobs.length) jobT = setTimeout(pumpJobs, 16); }
  function job(el) { if (jobs.indexOf(el) < 0) jobs.push(el); if (!jobT) jobT = setTimeout(pumpJobs, 0); }
  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); job(e.target); } }); }, { rootMargin: '240px' }) : null;
  function hydrate(host) { $all('[data-th]', host).forEach(function (el) { if (el._done && el.firstChild) return; if (known(el)) paintThumb(el); else if (io) io.observe(el); else job(el); }); }

  /* ================================================================== the room behind everything */
  var fxc = doc.createElement('canvas'), room = { id: null, dim: -1, w: 0, h: 0 }, fxT = 0;
  fxc.id = 'cp-room-fx'; fxc.setAttribute('aria-hidden', 'true'); if (cv && cv.parentNode) cv.parentNode.insertBefore(fxc, cv.nextSibling);
  function paintRoom(id, dim) {
    if (!cv) return; if (!has(E.VENUE, id)) id = 'break-room';
    var w = V.w, h = V.h, dpr = dim ? Math.min(window.devicePixelRatio || 1, w * h > 1500000 ? 1 : 1.5) : 1; if (!w || !h) return;
    if (room.id === id && room.dim === dim && room.w === w && room.h === h) return;
    if (room.id && room.id !== id && room.w === w && !calm() && !doc.hidden) fade();
    room = { id: id, dim: dim, w: w, h: h }; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    var x = cv.getContext('2d'), pic = roomPic(id, dim, w, h, dpr);
    if (pic) x.drawImage(pic, 0, 0);
    else { x.setTransform(dpr, 0, 0, dpr, 0, 0); var g = x.createRadialGradient(w / 2, h * 0.3, 40, w / 2, h * 0.4, Math.max(w, h) * 0.8); g.addColorStop(0, '#24484b'); g.addColorStop(0.5, '#12282b'); g.addColorStop(1, '#071214'); x.fillStyle = g; x.fillRect(0, 0, w, h); }
    fxc.width = w; fxc.height = h; fxLoop(); clearTimeout(aheadT); if (dim === 0) aheadT = setTimeout(function () { ahead(w, h, dpr); }, 1200);
  }
  // painted rooms are kept, and the floors above and below are painted while nothing else is happening, so the lift never waits
  var pics = [], aheadT = 0;
  function roomPic(id, dim, w, h, dpr) {
    var k = [id, dim, w, h, dpr].join('|'), i, R = window.CornerPocketRooms; for (i = 0; i < pics.length; i++) if (pics[i].k === k) { var hit = pics.splice(i, 1)[0]; pics.push(hit); return hit.c; }
    if (!R || typeof R.paint !== 'function') return null; var c = doc.createElement('canvas'), x = c.getContext('2d'); c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); x.setTransform(dpr, 0, 0, dpr, 0, 0);
    try { R.paint(x, w, h, id, { dim: dim }); } catch (e) { console.warn('room failed', id, e); return null; } pics.push({ k: k, c: c }); if (pics.length > 5) pics.shift(); return c;
  }
  function ahead(w, h, dpr) { if (doc.hidden || !B.mode || S.tab !== 'home' || body.getAttribute('data-screen') !== 'home' || w !== V.w) return; var i = venue().i, l = [i + 1, i - 1].filter(function (n) { return E.VENUES[n]; }); (function go() { var n = l[0]; if (n === undefined || S.tab !== 'home' || S.mm) return; if (moving()) { aheadT = setTimeout(go, 500); return; } l.shift(); roomPic(E.VENUES[n].id, 0, w, h, dpr); aheadT = setTimeout(go, 700); })(); }
  // the old floor melts into the new one
  function fade() {
    $all('.cs-ghost').forEach(function (g) { g.remove(); });
    var g = doc.createElement('canvas'), s = 0.5; g.width = Math.max(1, Math.round(cv.width * s)); g.height = Math.max(1, Math.round(cv.height * s)); g.getContext('2d').drawImage(cv, 0, 0, g.width, g.height); g.className = 'cs-ghost'; g.setAttribute('aria-hidden', 'true'); cv.parentNode.insertBefore(g, cv.nextSibling);
    setTimeout(function () { g.remove(); }, 520);
  }
  function fxLoop() { clearTimeout(fxT); fxc.getContext('2d').clearRect(0, 0, fxc.width, fxc.height); fxT = setTimeout(fxTick, 60); }
  function fxTick() {
    var R = window.CornerPocketRooms, x = fxc.getContext('2d'), tab = body.getAttribute('data-tab'), quiet = body.getAttribute('data-screen') === 'match' || dlgs.length;
    if (!R || typeof R.fx !== 'function') return; if (moving()) { fxT = setTimeout(fxTick, 120); return; } x.clearRect(0, 0, fxc.width, fxc.height); if (calm()) return;
    if (body.getAttribute('data-screen') !== 'match' && tab !== 'home' && tab !== 'auth') { fxT = setTimeout(fxTick, 600); return; }        // nothing to see behind a page
    if (!doc.hidden && !moving()) { x.save(); try { R.fx(x, room.w, room.h, room.id, performance.now(), { dim: room.dim }); } catch (e) { x.restore(); console.warn('room fx failed', room.id, e); return; } x.restore(); }
    fxT = setTimeout(fxTick, doc.hidden ? 600 : quiet ? 90 : 42);
  }
  var rsT = 0; V.on(function () { clearTimeout(rsT); rsT = setTimeout(function () { paintRoom(room.id || 'break-room', room.dim < 0 ? 0 : room.dim); $all('[data-th]').forEach(function (el) { if (io) io.observe(el); else job(el); }); }, 180); });

  /* ================================================================== state */
  var S = {
    tab: 'home', auth: 'in', authErr: null, busy: {}, venue: null, game: prefs.game, store: { type: 'cue', id: null, show: 'all' }, rw: 'today', pf: 'stats', board: 'league',
    lb: {}, hist: null, friends: null, tours: null, tourney: null, room: null, out: null, asks: [], notes: [], mm: null, hold: false, shown: { coins: 0, gems: 0 }, spin: null, started: false
  };
  var layer = doc.createElement('div'), toasts = doc.createElement('div'), calls = doc.createElement('div'), doors = doc.createElement('div');
  layer.id = 'cs-layer'; toasts.id = 'cs-toasts'; toasts.setAttribute('role', 'status'); toasts.setAttribute('aria-live', 'polite'); calls.id = 'cs-calls'; calls.setAttribute('role', 'region'); calls.setAttribute('aria-label', 'Invitations'); calls.setAttribute('aria-live', 'assertive'); doors.id = 'cs-doors';
  [layer, calls, doors, toasts].forEach(function (n) { body.appendChild(n); });
  function screen() { return body.getAttribute('data-screen'); }
  function online() { return B.mode === 'online'; }
  function level() { return E.levelOf(B.profile.xp); }
  function setBusy(k, on) { if (on) S.busy[k] = 1; else delete S.busy[k]; render(); }

  /* ================================================================== messages for every error code */
  var ERR = {
    network: 'The front desk did not answer. Check your connection and try again.', server: 'Something went wrong on our side. Try again in a moment.', rate: 'Too many tries. Wait a minute, then have another go.',
    'bad-login': 'That username and password do not match. Check both and try again.', disabled: 'This account has been switched off. Ask whoever runs the club to turn it back on.', 'username-taken': 'Someone already has that username. Try another.',
    'bad-username': 'Usernames are 3 to 20 letters, numbers, dots, dashes or underscores.', 'bad-password': 'Passwords need at least 8 characters.', 'bad-name': 'Display names are 2 to 16 characters: letters, numbers, spaces and simple punctuation.', 'bad-code': 'That staff code is not right. Ask whoever runs the club for the current one.', closed: 'New accounts are closed at the moment. You can still play as a guest.',
    coins: 'You do not have enough coins for that.', gems: 'You do not have enough gems for that.', level: 'That opens at a higher level.', owned: 'You already own that.', 'not-owned': 'You need to own that first.', 'not-for-sale': 'That one cannot be bought. It has to be earned.', max: 'That cue is already fully upgraded.',
    claimed: 'You have already collected that.', wait: 'Not ready yet. Come back when the timer runs out.', 'not-done': 'Not finished yet. Keep playing.', none: 'You have none of those to open.', 'no-user': 'Nobody here goes by that username. Check the spelling.', self: 'That is you.', already: 'You are already friends, or a request is waiting.',
    'no-room': 'No room has that code. Check it with your friend.', offline: 'They have just left the building.', busy: 'You are already in a match or waiting in a tournament. Finish that first.', 'in-match': 'You are already in a match or waiting in a tournament. Finish that first.', declined: 'They said not right now.', cancelled: 'That invitation was taken back.', expired: 'That invitation has run out.',
    'opp-coins': 'They do not have enough coins for that table.', 'opp-level': 'They have not unlocked that table yet.', 'opp-busy': 'They are in a match right now. Try again in a few minutes.', 'opp-disabled': 'They cannot play at the moment.', 'opp-server': 'Something went wrong on our side. Try again in a moment.',
    'no-venue': 'That floor does not exist. Pick another one.', 'bad-game': 'Choose 8-ball or 9-ball and try again.', 'no-tournament': 'That tournament is not running. Pick another one.', 'no-request': 'That request has already been answered or taken back.', 'no-item': 'That is not on the shelves any more. Reload the page.', 'not-friends': 'You need to be friends first.', auth: 'Your session has ended. Sign in again.', 'bad-session': 'Your session has ended. Sign in again.', 'bad-old': 'Your current password is not right.', full: 'That one is already full.'
  };
  function errText(code) { return ERR[code] || 'That did not work. Try again in a moment.'; }

  /* ================================================================== toasts */
  function toast(text, kind) {
    var n = doc.createElement('div'); n.className = 'cs-toast' + (kind ? ' is-' + kind : ''); n.innerHTML = '<span class="cs-toast__pin" aria-hidden="true"></span><span>' + esc(text) + '</span>'; toasts.appendChild(n);
    while (toasts.children.length > 2) toasts.removeChild(toasts.firstChild); if (kind === 'bad') sfx('no');
    setTimeout(function () { n.classList.add('is-off'); setTimeout(function () { n.remove(); }, 260); }, 3200 + Math.min(3000, text.length * 35));
  }

  /* ================================================================== dialogs */
  var dlgs = [];
  function openDlg(id, view, o) {
    o = o || {}; closeDlg(id, true); var d = { id: id, view: view, o: o, back: doc.activeElement }; dlgs.push(d); renderLayer();
    var box = $('[data-key="dlg-' + id + '"] .cs-dlg__box', layer); if (box) { var f = o.focus ? $(o.focus, box) : null; (f || box).focus({ preventScroll: true }); } return d;
  }
  function closeDlg(id, quiet) {
    var i = dlgs.length - 1; if (id) for (; i >= 0; i--) if (dlgs[i].id === id) break; if (i < 0) return; var d = dlgs.splice(i, 1)[0]; renderLayer();
    if (d.o.onClose) d.o.onClose(); if (!quiet) { if (d.back && d.back.isConnected && d.back !== body) d.back.focus({ preventScroll: true }); setTimeout(pumpPops, 180); }
  }
  function isOpen(id) { return dlgs.some(function (d) { return d.id === id; }); }
  function renderLayer() {
    morph(layer, map(dlgs, function (d) {
      var v = d.view(); return '<div class="cs-dlg' + (d.o.cls ? ' cs-dlg--' + d.o.cls : '') + '" data-key="dlg-' + d.id + '"><div class="cs-dlg__bg" data-a="dlgClose" data-v="' + (d.o.firm ? '' : d.id) + '"></div><div class="cs-dlg__box" role="dialog" aria-modal="true" aria-labelledby="dlg-' + d.id + '-h" tabindex="-1">' +
        '<header class="cs-dlg__head"><h2 id="dlg-' + d.id + '-h">' + v.title + '</h2>' + (d.o.firm ? '' : '<button class="cs-x" data-a="dlgClose" data-v="' + d.id + '" aria-label="Close">' + ui('close') + '</button>') + '</header><div class="cs-dlg__body">' + v.html + '</div>' + (v.foot ? '<footer class="cs-dlg__foot">' + v.foot + '</footer>' : '') + '</div></div>';
    }));
    root.inert = dlgs.length > 0 || !!S.mm; $all('.cs-dlg', layer).forEach(function (n, i) { n.inert = i < dlgs.length - 1 || !!S.mm; }); hydrate(layer);
  }
  function confirmDlg(o) { openDlg('confirm', function () { return { title: esc(o.title), html: '<div class="cs-prose">' + o.html + '</div>', foot: '<button class="cs-btn cs-btn--quiet" data-a="dlgClose" data-v="confirm">' + esc(o.no || 'Not now') + '</button><button class="cs-btn" data-a="confirmYes">' + esc(o.yes) + '</button>' }; }, { cls: 'small', focus: '[data-a="confirmYes"]' }); S.onYes = o.go; }

  /* ================================================================== shared bits of furniture */
  function coins(n, size) { return '<span class="cs-amt">' + ic('coin', size || 18) + '<b>' + num(n) + '</b><span class="cs-sr"> coins</span></span>'; }
  function gems(n, size) { return '<span class="cs-amt cs-amt--gem">' + ic('gem', size || 18) + '<b>' + num(n) + '</b><span class="cs-sr"> gems</span></span>'; }
  function btn(label, a, v, cls, extra) { return '<button class="cs-btn' + (cls ? ' ' + cls : '') + '" data-a="' + a + '"' + (v !== undefined && v !== null ? ' data-v="' + esc(v) + '"' : '') + (extra || '') + '>' + label + '</button>'; }
  function busyBtn(label, busyLabel, key, a, v, cls, extra) { var on = !!S.busy[key]; return btn(on ? '<span class="cs-spin" aria-hidden="true"></span>' + esc(busyLabel) : label, a, v, cls, (on ? ' aria-busy="true" disabled' : '') + (extra || '')); }
  function bar(p, cls) { return '<span class="cs-bar' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><i style="width:' + (clamp(p, 0, 1) * 100).toFixed(1) + '%"></i></span>'; }
  function ring(p, inner, cls) { var r = 47, c = 2 * Math.PI * r; return '<span class="cs-ring' + (cls ? ' ' + cls : '') + '"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="47" class="cs-ring__bg"/><circle cx="50" cy="50" r="47" class="cs-ring__fg"' + (p < 0.004 ? ' opacity="0"' : '') + ' stroke-dasharray="' + (c * clamp(p, 0, 1)).toFixed(1) + ' ' + c.toFixed(1) + '"/></svg>' + inner + '</span>'; }
  function tabs(list, cur, a, label) { return '<div class="cs-tabs" role="tablist" aria-label="' + esc(label) + '">' + map(list, function (t) { var on = t[0] === cur; return '<button role="tab" id="tab-' + a + '-' + t[0] + '" aria-selected="' + on + '" tabindex="' + (on ? 0 : -1) + '" class="cs-tab" data-a="' + a + '" data-v="' + t[0] + '">' + esc(t[1]) + (t[2] ? '<span class="cs-dot">' + (t[2] === true ? '' : t[2]) + '<span class="cs-sr"> ready</span></span>' : '') + '</button>'; }) + '</div>'; }
  function loading(text) { return '<div class="cs-wait" role="status"><span class="cs-wait__lift" aria-hidden="true"><i></i><i></i><i></i></span>' + esc(text) + '</div>'; }
  function empty(title, text, act) { return '<div class="cs-empty"><h3>' + esc(title) + '</h3><p>' + text + '</p>' + (act || '') + '</div>'; }
  function houseTag() { return '<span class="cs-house">House player</span>'; }
  function gameName(g) { return g === '9ball' ? '9-ball' : '8-ball'; }

  /* ================================================================== front desk: sign in, create account, visitor pass */
  // the mark: a corner of the table with one ball on its way in
  function sign() { return '<div class="cs-sign"><svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="cs-mk" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffb13b"/><stop offset=".5" stop-color="#ff5e4d"/><stop offset="1" stop-color="#ee2a7b"/></linearGradient></defs><path d="M57 7H27A20 20 0 0 0 7 27v30" fill="none" stroke="#fff" stroke-width="11" stroke-linecap="round"/><circle cx="41" cy="41" r="17" fill="url(#cs-mk)"/><ellipse cx="35" cy="34" rx="5" ry="3.4" fill="#fff" opacity=".75" transform="rotate(-38 35 34)"/></svg><span class="cs-sign__a">Corner</span><span class="cs-sign__b">Pocket</span></div>'; }
  function field(id, label, type, o) {
    o = o || {}; var bad = S.authErr && S.authErr.field === id;
    return '<div class="cs-field' + (bad ? ' is-bad' : '') + '"><label for="f-' + id + '">' + label + '</label><span class="cs-field__in"><input id="f-' + id + '" name="' + (o.name || id) + '" type="' + type + '" autocomplete="' + (o.auto || 'off') + '"' + (o.max ? ' maxlength="' + o.max + '"' : '') + (o.val ? ' value="' + esc(o.val) + '"' : '') + ' ' + (o.opt ? '' : 'required ') + 'autocapitalize="' + (o.cap || 'none') + '" spellcheck="false" enterkeyhint="' + (o.key || 'next') + '"' + (o.hint || bad ? ' aria-describedby="' + (bad ? 'auth-err ' : '') + (o.hint ? 'h-' + id : '') + '"' : '') + (bad ? ' aria-invalid="true"' : '') + '>' +
      (type === 'password' ? '<button type="button" class="cs-eye" data-a="eye" data-v="f-' + id + '" aria-label="Show password" aria-pressed="false">' + ui('eye') + '</button>' : '') + '</span>' + (o.hint ? '<small id="h-' + id + '">' + o.hint + '</small>' : '') + '</div>';
  }
  function guestCard() {
    var had = B.hasGuest(), p = had && read('cornerPocket.guest.v1');
    return '<section class="cs-pass" aria-labelledby="pass-h"><div class="cs-pass__band"><h2 id="pass-h">Visitor pass</h2></div><div class="cs-pass__in"><p>' + (had && p ? 'Welcome back, <b>' + esc(p.guestName || 'Guest') + '</b>. Your guest game is saved in this browser at level ' + E.levelOf(p.xp || 0) + '.' : 'No account needed. You play house players, and your progress stays in this browser only.') + '</p>' +
      '<form data-f="guest" class="cs-pass__form">' + (had ? '' : '<label class="cs-sr" for="f-guest">Name on your pass</label><input id="f-guest" name="name" maxlength="16" placeholder="Your name" autocomplete="nickname" spellcheck="false">') + '<button class="cs-btn ' + (B.serverUp ? 'cs-btn--dark' : 'cs-btn--big') + '">' + (had ? 'Carry on as a guest' : 'Play as a guest') + '</button></form></div></section>';
  }
  // the second line fades in by itself: scripts are held up while the first table is painted, css is not
  function loadView() { return '<main class="cs-auth cs-auth--wait">' + sign() + '<div class="cs-wait cs-load" role="status"><span class="cs-wait__lift" aria-hidden="true"><i></i><i></i><i></i></span><span class="cs-load__t"><span>Calling the lift</span><span>First visit takes a moment longer</span></span></div></main>'; }
  function authView() {
    var err = S.authErr ? '<p class="cs-err" id="auth-err" role="alert">' + ui('info', 18) + '<span>' + esc(S.authErr.text) + '</span></p>' : '<p class="cs-err" id="auth-err" role="alert" hidden></p>', inn = S.auth === 'in', busy = !!S.busy.auth, desk;
    if (!B.serverUp) desk = '<div class="cs-closed"><h2>Online play is not available at this address</h2><p>There is no club server here, so accounts, friends and online matches are switched off. Everything else works: play as a guest against house players and keep your coins, levels and cues in this browser.</p><button class="cs-btn cs-btn--quiet" data-a="retry"' + (S.busy.retry ? ' disabled aria-busy="true"' : '') + '>' + (S.busy.retry ? 'Checking' : 'Check again') + '</button></div>';
    else desk = '<div class="cs-switch" role="tablist" aria-label="Sign in or create an account"><button role="tab" aria-selected="' + inn + '" data-a="authTab" data-v="in">Sign in</button><button role="tab" aria-selected="' + !inn + '" data-a="authTab" data-v="up">Create account</button></div>' +
      (inn ? '<form data-f="login" data-key="login" class="cs-form" novalidate>' + err + field('username', 'Username', 'text', { auto: 'username', max: 40 }) + field('password', 'Password', 'password', { auto: 'current-password', key: 'go', max: 200 }) + '<button class="cs-btn cs-btn--big"' + (busy ? ' disabled aria-busy="true"' : '') + '>' + (busy ? 'Opening the door' : 'Sign in') + '</button></form>'
        : !B.canRegister ? '<div class="cs-closed"><h2>New accounts are closed</h2><p>Ask whoever runs the club to add you, or play as a guest for now.</p></div>'
        : '<form data-f="register" data-key="register" class="cs-form" novalidate>' + err + field('name', 'Display name', 'text', { auto: 'nickname', cap: 'words', max: 16, hint: 'What other players see.' }) + field('username', 'Username', 'text', { auto: 'username', max: 20, hint: '3 to 20 letters, numbers, dots, dashes or underscores. You sign in with this.' }) + field('password', 'Password', 'password', { auto: 'new-password', max: 200, key: B.needsCode ? 'next' : 'go', hint: 'At least 8 characters. Use one you do not use for work.' }) +
          (B.needsCode ? field('code', 'Staff code', 'text', { max: 60, key: 'go', hint: 'Ask whoever runs the club for it.' }) : '') + '<button class="cs-btn cs-btn--big"' + (busy ? ' disabled aria-busy="true"' : '') + '>' + (busy ? 'Printing your badge' : 'Create account') + '</button></form>');
    return '<main class="cs-auth"><div class="cs-auth__left">' + sign() + '<p class="cs-auth__line">By day it is an office. After hours there is a pool table on every floor.</p></div><div class="cs-auth__desk' + (B.serverUp ? '' : ' is-guestonly') + '"><h1 class="cs-sr">Corner Pocket sign in</h1>' + (B.serverUp ? '' : guestCard()) + '<section class="cs-reader" aria-label="Staff entrance"><span class="cs-reader__lamp" aria-hidden="true"></span>' + desk + '</section>' + (B.serverUp ? guestCard() : '') + '</div>' +
      '<p class="cs-auth__foot"><a href="../../index.html">Breakroom Arcade</a><a href="guide.html">Guide and rules</a><a href="guide.html#privacy">Privacy</a></p></main>';
  }

  /* ================================================================== top bar and navigation */
  function connText() { if (!online()) return ['guest', 'Guest']; if (B.conn === 'open') return ['on', B.presence.online > 1 ? plural(B.presence.online, 'person here', 'people here') : 'Online']; if (B.conn === 'replaced') return ['off', 'Open elsewhere']; return ['wait', 'Reconnecting']; }
  function topBar() {
    var p = B.profile, s = B.summary, L = s.level, c = connText(), n = tray().length, name = B.user.name;
    return '<header class="cs-top"><button class="cs-me" data-a="go" data-v="profile" aria-label="Your staff badge: ' + esc(name) + ', level ' + L.level + ', ' + esc(L.title) + '">' + ring(L.pct, avatar(p.equip.avatar) + '<span class="cs-me__lv">' + L.level + '</span>', 'cs-ring--me') +
      '<span class="cs-me__t"><b>' + esc(name) + '</b><span class="cs-me__s">' + esc(L.title) + '</span>' + bar(L.pct) + '<span class="cs-me__xp">' + (L.max ? 'Top level' : commas(L.into) + ' of ' + commas(L.need) + ' XP') + '</span></span></button>' +
      '<div class="cs-top__mid"><span class="cs-lamp is-' + c[0] + '"><i aria-hidden="true"></i><span>' + esc(c[1]) + '</span></span>' + (online() ? '' : B.serverUp ? '<button class="cs-link" data-a="toAccount">Create an account</button>' : '') + '</div>' +
      '<div class="cs-top__money"><button class="cs-leaguechip" data-a="go" data-v="rewards:league" aria-label="' + esc(s.league.name) + ' league, ' + plural(s.league.points, 'point') + ' this week">' + leagueIc(s.league.tier, 30) + '<span><b>' + esc(s.league.name) + '</b><small>' + commas(s.league.points) + ' pts</small></span></button>' +
      '<div class="cs-till" data-till="coins">' + ic('coin', 24) + '<b data-live data-w="coins" title="' + commas(p.coins) + ' coins">' + E.fmt(S.shown.coins) + '</b><span class="cs-sr">coins</span><button data-a="go" data-v="store:coins" aria-label="Get more coins at the exchange">' + ui('plus', 16) + '</button></div>' +
      '<div class="cs-till cs-till--gem" data-till="gems">' + ic('gem', 24) + '<b data-live data-w="gems" title="' + commas(p.gems) + ' gems">' + E.fmt(S.shown.gems) + '</b><span class="cs-sr">gems</span><button data-a="go" data-v="store:coins" aria-label="How to earn and spend gems">' + ui('plus', 16) + '</button></div></div>' +
      '<div class="cs-top__tools"><button class="cs-tool" data-a="tray" aria-label="In tray' + (n ? ', ' + plural(n, 'item') : ', empty') + '">' + ic('bell', 22) + (n ? '<span class="cs-dot">' + n + '</span>' : '') + '</button><button class="cs-tool" data-a="settings" aria-label="Settings">' + ic('gear', 22) + '</button></div></header>';
  }
  var NAV = [['home', 'Play', 'home'], ['store', 'Store', 'store'], ['rewards', 'Rewards', 'gift'], ['friends', 'Friends', 'friends'], ['board', 'Rankings', 'trophy'], ['profile', 'Badge', 'badge']];
  function rewardCounts() { var s = B.summary; return { today: (s.dailyReady ? 1 : 0) + (s.wheelFree ? 1 : 0) + (s.tipReady ? 1 : 0) + s.missionsReady, crates: s.crates, season: s.seasonReady, ach: s.achReady, league: 0 }; }
  function nav() {
    var r = rewardCounts(), n = { rewards: r.today + r.crates + r.season + r.ach, friends: S.friends && S.friends.incoming ? S.friends.incoming.length : 0 };
    return '<nav class="cs-nav" aria-label="Main">' + map(NAV, function (t) { var on = S.tab === t[0]; return '<button data-a="go" data-v="' + t[0] + '"' + (on ? ' aria-current="page"' : '') + '>' + ui(t[2], 24) + '<span>' + t[1] + '</span>' + (n[t[0]] ? '<span class="cs-dot">' + Math.min(99, n[t[0]]) + '<span class="cs-sr"> waiting</span></span>' : '') + '</button>'; }) + '</nav>';
  }

  /* things worth telling the player about, in one place */
  function tray() {
    var s = B.summary, out = []; if (!s) return out;
    function add(icon, text, go) { out.push({ icon: icon, text: text, go: go }); }
    if (s.dailyReady) add('punchcard', 'Your punch card is ready for today.', 'rewards:today'); if (s.wheelFree) add('wheel', 'You have a free spin of the wheel.', 'rewards:today'); if (s.tipReady) add('coin', 'The tip jar is full.', 'rewards:today');
    if (s.missionsReady) add('stickynote', plural(s.missionsReady, 'mission') + ' finished and ready to collect.', 'rewards:today'); if (s.crates) add('crate', plural(s.crates, 'crate') + ' to open.', 'rewards:crates'); if (s.seasonReady) add('lanyard', plural(s.seasonReady, 'season reward') + ' to collect.', 'rewards:season'); if (s.achReady) add('trophy', plural(s.achReady, 'achievement') + ' to collect.', 'rewards:ach');
    if (S.friends && S.friends.incoming) S.friends.incoming.forEach(function (f) { add('friends', f.name + ' would like to be friends.', 'friends'); });
    S.notes.forEach(function (t) { add('info', t, null); }); return out;
  }
  function trayDlg() {
    var t = tray(); return { title: 'In tray', html: t.length ? '<ul class="cs-tray">' + map(t, function (x) { return '<li>' + (x.go ? '<button data-a="trayGo" data-v="' + x.go + '">' : '<div>') + (x.icon === 'crate' ? crateIc('wood', 30) : ic(x.icon, 30)) + '<span>' + esc(x.text) + '</span>' + (x.go ? ui('right', 18) + '</button>' : '</div>') + '</li>'; }) + '</ul>' : '<p class="cs-quiet">Nothing waiting. Rewards, friend requests and messages from the club turn up here.</p>' };
  }

  /* ================================================================== lobby: the lift */
  function venueState(v) {
    var p = B.profile, lv = level(), o = { ok: true, locked: lv < v.level, poor: p.coins < v.stake };
    if (o.locked) { o.ok = false; o.why = 'Opens at level ' + v.level + '. You need ' + commas(E.levelFloor(v.level) - p.xp) + ' more XP.'; }
    else if (o.poor) { o.ok = false; o.why = 'A seat costs ' + E.fmt(v.stake) + ' coins and you have ' + E.fmt(p.coins) + '.'; } return o;
  }
  function bestVenue() { var l = E.venuesFor(level()).filter(function (v) { return v.stake <= B.profile.coins; }); return l[l.length - 1] || E.VENUES[0]; }
  function venue() { return E.VENUE[S.venue] || (S.venue = bestVenue().id, E.VENUE[S.venue]); }
  function here(id) { var n = B.presence.venues ? B.presence.venues[id] : 0; if (n && typeof n === 'object') n = n.playing || n.count || 0; return Number(n) || 0; }
  function floorLabel(v) { var st = venueState(v); return 'Floor ' + (v.i + 1) + ', ' + v.name + '. ' + E.fmt(v.stake) + ' coins a seat.' + (st.locked ? ' Locked until level ' + v.level + '.' : st.poor ? ' Not enough coins.' : ''); }
  // every floor is a card in the colours of its own table: flick through them, or tap one
  function deck() {
    var cur = venue(), A = window.CornerPocketArt;
    return '<section class="cs-deck" aria-label="Choose a floor"><div class="cs-deck__row" role="radiogroup" aria-label="Floors">' + map(E.VENUES, function (v) {
      var st = venueState(v), on = v === cur, o = v.i - cur.i, n = here(v.id), k = A && A.clothColors ? A.clothColors(v.cloth, v.table) : { nose: '#45f0d3', mid: '#1592ff', edge: '#1a1447' };
      return '<button role="radio" aria-checked="' + on + '" tabindex="' + (on ? 0 : -1) + '" class="cs-fcard' + (st.locked ? ' is-locked' : '') + (Math.abs(o) > 3 ? ' is-out' : Math.abs(o) > 2 ? ' is-far' : '') + '" data-key="fl' + v.i + '" data-a="floor" data-v="' + v.id + '" style="--o:' + o + ';--z:' + (30 - Math.abs(o)) + ';--c1:' + k.nose + ';--c2:' + k.mid + ';--c3:' + k.edge + '" aria-label="' + esc(floorLabel(v)) + '">' +
        '<span class="cs-fcard__no">' + (v.i + 1) + '</span>' + (st.locked ? '<span class="cs-fcard__chip">' + ui('lock', 14) + 'Level ' + v.level + '</span>' : n ? '<span class="cs-fcard__chip is-on">' + n + ' here now</span>' : '') +
        '<span class="cs-fcard__art">' + (Math.abs(o) > 4 ? '' : th('venue', v.table + '/' + v.cloth)) + '</span><span class="cs-fcard__t"><b>' + esc(v.name) + '</b><small>' + esc(v.blurb) + '</small></span><span class="cs-fcard__w"><small>Win</small>' + coins(v.pot, 22) + '</span></button>'; }) + '</div>' +
      '<button class="cs-deck__go is-prev" data-a="floorStep" data-v="-1" aria-label="Down one floor"' + (cur.i < 1 ? ' disabled' : '') + '>' + ui('left', 24) + '</button><button class="cs-deck__go is-next" data-a="floorStep" data-v="1" aria-label="Up one floor"' + (cur.i >= E.VENUES.length - 1 ? ' disabled' : '') + '>' + ui('right', 24) + '</button></section>';
  }
  function ballIc(n) { return '<span class="cs-ball cs-ball--' + n + '" aria-hidden="true"><i>' + n + '</i></span>'; }
  function gameSwitch(cur, a) { return '<div class="cs-game" role="radiogroup" aria-label="Game">' + map([['8ball', 8, '8-ball'], ['9ball', 9, '9-ball']], function (g) { var on = cur === g[0]; return '<button role="radio" aria-checked="' + on + '" tabindex="' + (on ? 0 : -1) + '" data-a="' + a + '" data-v="' + g[0] + '">' + ballIc(g[1]) + '<span>' + g[2] + '</span></button>'; }) + '</div>'; }
  function goRow() {
    var v = venue(), st = venueState(v), n = here(v.id), best = bestVenue(), broke = B.profile.coins < E.VENUES[0].stake, fresh = B.profile.firstWin !== C.dayKey(Date.now()), act;
    if (st.ok) act = '<button class="cs-play" data-a="play"><span class="cs-play__t">Play</span><span class="cs-play__s">' + ic('coin', 24) + '<b>' + num(v.stake) + '</b><span class="cs-sr"> coins a seat, ' + gameName(S.game) + '</span></span></button>';
    else act = '<div class="cs-why"><p>' + ui(st.locked ? 'lock' : 'coin', 20) + '<span>' + esc(st.why) + '</span></p>' + (broke ? btn(B.summary.tipReady ? 'Empty the tip jar' : 'Free coins', B.summary.tipReady ? 'tip' : 'go', B.summary.tipReady ? null : 'rewards:today', 'cs-btn--big') : best !== v ? btn('Go to floor ' + (best.i + 1), 'floor', best.id, 'cs-btn--big') : '') + '</div>';
    return '<p class="cs-facts">' + (fresh ? '<span>First win today pays double: <b>' + commas(v.xp * 2) + ' XP</b></span>' : '<span>A win here is worth <b>' + commas(v.xp) + ' XP</b></span>') + '<span>' + v.clock + ' seconds a shot</span>' + (online() ? '<span>' + (n ? plural(n, 'person', 'people') + ' on this floor' : 'Nobody on this floor yet') + '</span>' : '') + '</p>' +
      '<div class="cs-go">' + gameSwitch(S.game, 'game') + act + '<button class="cs-all" data-a="building">' + ui('floors', 24) + '<span>All floors</span></button></div>';
  }
  function clockFace() { var d = new Date(), m = d.getMinutes(), h = d.getHours() % 12 + m / 60; return '<svg class="cs-clock" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="47" class="cs-clock__rim"/><circle cx="50" cy="50" r="40" class="cs-clock__face"/>' + map([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], function (i) { return '<line x1="50" y1="' + (i % 3 ? 15 : 13) + '" x2="50" y2="' + (i % 3 ? 19 : 22) + '" transform="rotate(' + i * 30 + ' 50 50)" class="cs-clock__tick"/>'; }) + '<line x1="50" y1="54" x2="50" y2="29" transform="rotate(' + (h * 30).toFixed(1) + ' 50 50)" class="cs-clock__h"/><line x1="50" y1="56" x2="50" y2="18" transform="rotate(' + m * 6 + ' 50 50)" class="cs-clock__m"/><circle cx="50" cy="50" r="3.5" class="cs-clock__pin"/></svg>'; }
  function punchState() { var d = B.profile.daily, t = Date.now(), done = d.last === C.dayKey(t), run = done || d.last === C.dayKey(t - 864e5) ? d.streak : 0; return { done: done, streak: run, punched: done ? (run - 1) % 7 + 1 : run % 7, next: done ? run % 7 : run % 7 }; }
  function missionView(m, i, small) {
    var M = E.MISSION[m.id], r = E.missionReward(m.id, level()), ready = !m.done && m.n >= M.goal;
    return '<li class="cs-note' + (m.done ? ' is-done' : ready ? ' is-ready' : '') + '"><b>' + esc(M.text) + '</b>' + (m.done ? '<span class="cs-note__s">' + ui('check', 16) + 'Collected</span>' : ready ? busyBtn('Collect', 'Wait', 'mission' + i, 'mission', i, 'cs-btn--sm cs-btn--go') : '<span class="cs-note__s">' + m.n + ' of ' + M.goal + '</span>' + bar(m.n / M.goal)) + (small || m.done ? '' : '<span class="cs-note__r">' + coins(r.coins, 16) + (r.gems ? gems(r.gems, 16) : '') + '<span class="cs-amt">' + commas(r.xp) + ' XP</span></span>') + '</li>';
  }
  function tile(tone, a, v, art, title, text, on) { return '<button class="cs-tile is-' + tone + (on ? ' is-hot' : '') + '" data-a="' + a + '"' + (v ? ' data-v="' + v + '"' : '') + '><span class="cs-tile__art" aria-hidden="true">' + art + '</span><b>' + title + '</b><small>' + text + '</small></button>'; }
  // whatever is free and ready right now, one thing after the other
  function freeTile() {
    var ps = punchState(), s = B.summary, r = E.dailyReward(ps.next, level());
    if (!ps.done) return tile('sun', 'daily', null, ic('punchcard', 54), 'Punch in', 'Day ' + (ps.next + 1) + ': ' + E.fmt(r.coins) + ' coins', true);
    if (s.wheelFree) return tile('sun', 'go', 'rewards:today', ic('wheel', 54), 'Free spin', 'One a day on the wheel', true);
    if (s.tipReady && !(B.profile.coins < E.BAIL.below)) return tile('sun', 'tip', null, ic('coin', 54), 'Tip jar', 'Full: ' + E.fmt(E.tipJar(level())) + ' coins', true);
    return tile('sun', 'go', 'rewards:today', ic('punchcard', 54), 'Free stuff', 'Next stamp in ' + until(nextDay()));
  }
  function wall() {
    var me = avatar(B.profile.equip.avatar), pal = avatar(B.profile.equip.avatar === 'p6' ? 'p8' : 'p6');
    return '<aside class="cs-wall" aria-label="More ways to play"><div class="cs-tiles">' + tile('violet', 'tourneys', null, ic('trophy', 54), 'Tournaments', S.tourney && S.tourney.state === 'waiting' ? 'You are signed up' : 'Eight players, one trophy') +
      tile('aqua', 'playFriend', null, '<span class="cs-duo">' + pal + me + '</span>', 'Play a friend', S.room ? 'Room ' + esc(S.room.code) + ' is open' : 'Invite, or share a code') + tile('lime', 'free', null, '<span class="cs-duo is-balls">' + ballIc(9) + ballIc(8) + '</span>', 'Free play', 'Practice, computer, two players') + freeTile() + '</div>' +
      '<section class="cs-miss" aria-labelledby="miss-h"><h2 id="miss-h">Missions today</h2><ul>' + map(B.profile.missions.list, function (m, i) { return missionView(m, i, true); }) + '</ul></section></aside>';
  }
  function nextDay() { var d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1); }
  function homeView() { return '<div class="cs-home"><h1 class="cs-sr">Pick a floor and play</h1><div class="cs-floor">' + deck() + goRow() + '</div>' + wall() + '</div>'; }

  /* the whole building in cross-section: every floor, top to bottom */
  function buildingDlg() {
    var lv = level(), cur = venue(); return { title: 'The building', html: '<p class="cs-quiet cs-building__lede">22 floors, ' + E.fmt(E.VENUES[0].stake) + ' to ' + E.fmt(E.VENUES[E.VENUES.length - 1].stake) + ' coins a seat. Levels open the higher ones.</p><ol class="cs-building" reversed>' + map(E.VENUES.slice().reverse(), function (v) {
      var st = venueState(v), n = here(v.id); return '<li><button data-a="floorPick" data-v="' + v.id + '" class="' + (st.locked ? 'is-locked' : '') + (v === cur ? ' is-here' : '') + '"' + (v === cur ? ' aria-current="true"' : '') + '>' + th('room', v.id) + '<span class="cs-building__no">' + (v.i + 1) + '</span><span class="cs-building__t"><b>' + esc(v.name) + '</b><small>' + (st.locked ? 'Opens at level ' + v.level : st.poor ? 'You need ' + E.fmt(v.stake) + ' coins' : n ? plural(n, 'person', 'people') + ' here now' : esc(v.blurb)) + '</small></span><span class="cs-building__p">' + coins(v.stake, 18) + '<small>win ' + E.fmt(v.pot) + '</small></span>' + (st.locked ? '<span class="cs-building__l">' + ui('lock', 18) + '</span>' : '') + '</button></li>'; }) + '</ol>' };
  }

  /* ================================================================== finding a match: the lift doors */
  var TIPS = ['Miss every ball and your opponent gets the cue ball in hand, anywhere on the table.', 'In 8-ball, call the pocket for the eight before you shoot it.', 'In 9-ball, always hit the lowest number first. The nine can drop early.', 'Tap a little below centre to bring the cue ball back.', 'The time stat on your cue adds seconds to every shot.', 'Win on a floor 25 times and its room is yours to keep.', 'Your first win of the day is worth double XP.', 'Losing costs a little XP, but you never drop below the level you are on.', 'A weak break hands the rack to the other player. Hit it like you mean it.', 'Every win can drop a crate. Higher floors drop better ones.', 'Leaving early costs more XP than losing. See it through.', 'Beating a stronger player pays bonus XP and more rating.'];
  function mmCard(o) { return '<div class="cs-vs__card' + (o.unknown ? ' is-unknown' : '') + '">' + (o.unknown ? '<span class="cs-av" aria-hidden="true">' + ui('user', 44) + '</span>' : avatar(o.avatar)) + '<b>' + esc(o.name) + '</b>' + (o.bot ? houseTag() : '') + '<small>' + esc(o.sub) + '</small></div>'; }
  function doorsView() {
    var m = S.mm; if (!m) return ''; var v = E.VENUE[m.venue] || E.VENUES[0], late = !m.found && m.mode === 'queue' && Date.now() - m.at >= 15000, foe = m.found, p = B.profile, L = B.summary.level;
    return '<div class="cs-doors' + (foe ? ' is-found' : '') + '" role="dialog" aria-modal="true" aria-labelledby="mm-h" tabindex="-1"><div class="cs-doors__l" aria-hidden="true"></div><div class="cs-doors__r" aria-hidden="true"></div><div class="cs-doors__in"><p class="cs-doors__dial" aria-hidden="true">Floor ' + (v.i + 1) + '</p><h2 id="mm-h">' + (foe ? (foe.bot ? 'A house player is waiting' : 'Opponent found') : online() && B.conn !== 'open' ? 'Getting back in touch' : m.mode === 'queue' ? 'Finding an opponent' : 'Going up') + '</h2><p class="cs-doors__v">' + esc(v.name) + ', ' + gameName(m.game) + (m.friendly ? ', friendly' : ', ' + E.fmt(v.stake) + ' coins a seat') + '</p>' +
      '<div class="cs-vs">' + mmCard({ name: B.user.name, avatar: p.equip.avatar, sub: 'Level ' + L.level + ', ' + L.title }) + '<span class="cs-vs__v" aria-hidden="true">' + (foe ? 'vs' : '<span class="cs-wait__lift"><i></i><i></i><i></i></span>') + '</span>' + mmCard(foe ? { name: foe.name, avatar: foe.avatar, bot: foe.bot, sub: 'Level ' + foe.level + ', ' + foe.title } : { unknown: true, name: m.mode === 'queue' ? 'Who will it be?' : 'House player', sub: m.mode === 'queue' ? 'Looking for someone near your rating' : 'Chalking up' }) + '</div>' +
      (foe ? (m.friendly ? '' : '<p class="cs-doors__pot">Winner takes ' + coins(v.pot, 26) + '</p>') : m.mode === 'queue' ? '<p class="cs-doors__time" role="timer" aria-live="off">Searching for <b data-since="' + m.at + '">0:00</b></p><div class="cs-doors__act' + (late ? ' is-late' : '') + '">' + (late ? '<p role="status">It is quiet on this floor. A house player is free to play now for the same coins.</p>' : '') + btn('Play a house player now', 'houseNow', null, late ? 'cs-btn--big' : 'cs-btn--quiet') + btn('Cancel', 'mmCancel', null, 'cs-btn--quiet') + '</div><p class="cs-doors__tip">' + esc(TIPS[m.tip]) + '</p>' : '') + '</div></div>';
  }
  function renderDoors() { morph(doors, doorsView()); root.inert = dlgs.length > 0 || !!S.mm; }
  function mmOpen(mode, venueId, game, friendly) { S.mm = { mode: mode, venue: venueId, game: game, friendly: friendly, at: Date.now(), tip: Math.floor(Math.random() * TIPS.length), late: false }; doors.className = 'is-shut'; renderDoors(); sfx('door'); var d = $('.cs-doors', doors); if (d) d.focus({ preventScroll: true }); }
  function mmClose(msg) { if (!S.mm) return; S.mm = null; doors.className = calm() ? '' : 'is-opening'; if (msg) toast(msg, 'bad'); root.inert = dlgs.length > 0; setTimeout(function () { if (!S.mm) { doors.className = ''; renderDoors(); } }, calm() ? 0 : 620); }
  function play() {
    var v = venue(), st = venueState(v); if (!st.ok) return toast(st.why, 'bad'); if (S.mm) return;
    mmOpen(online() ? 'queue' : 'house', v.id, S.game); if (online()) B.queue(v.id, S.game); else setTimeout(function () { if (S.mm && !S.mm.found) B.house(v.id, S.game); }, calm() ? 0 : 420);
  }

  /* ================================================================== store: the display cabinet */
  var TYPES = [['cue', 'Cues'], ['table', 'Tables'], ['cloth', 'Cloths'], ['balls', 'Balls'], ['room', 'Rooms'], ['avatar', 'Avatars'], ['coins', 'Exchange']];
  var WORD = { cue: 'cue', table: 'table', cloth: 'cloth', balls: 'ball set', room: 'room', avatar: 'portrait' };
  var AUTO = { table: { id: 'venue', name: 'Match the venue', text: 'Each floor brings out its own table.' }, room: { id: 'venue', name: 'Match the venue', text: 'Play in the room you paid to sit in.' }, cloth: { id: 'default', name: "Table's own cloth", text: 'Whatever cloth the table was built with.' } };
  var PIPS = { common: 1, rare: 2, epic: 3, legendary: 4 };
  function autoArt(t, cls) { var v = venue(); return t === 'room' ? th('room', v.id, cls) : t === 'table' && v.table ? th('table', v.table, cls) : t === 'cloth' && v.cloth && has(E.ITEMS.cloth, v.cloth) ? th('cloth', v.cloth, cls) : '<span class="cs-slot__auto">' + ui(t === 'cloth' ? 'table' : 'floors', cls ? 72 : 40) + '</span>'; }
  function rarity(r) { return '<span class="cs-rar cs-rar--' + r + '"><span aria-hidden="true">' + map([0, 1, 2, 3], function (i) { return '<i' + (i < PIPS[r] ? ' class="is-on"' : '') + '></i>'; }) + '</span>' + E.RARITY[r].name + '</span>'; }
  function itemState(type, it) {
    var p = B.profile, own = C.owns(p, type, it.id), on = p.equip[type] === it.id, lv = level(), o = { own: own, on: on, locked: !own && lv < it.level, sale: it.via === 'coins' || it.via === 'gems', price: it.gems || it.coins, gem: !!it.gems };
    o.afford = o.sale && (o.gem ? p.gems : p.coins) >= o.price; return o;
  }
  function tag(type, it, st) {                        // the price ticket on the shelf edge
    if (st.on) return '<span class="cs-tag is-on">' + ui('check', 16) + 'In use</span>'; if (st.own) return '<span class="cs-tag is-own">Owned</span>';
    if (it.via === 'crate') return '<span class="cs-tag">From crates</span>'; if (it.via === 'season') return '<span class="cs-tag">Season reward</span>';
    if (st.locked) return '<span class="cs-tag is-locked">' + ui('lock', 14) + 'Level ' + it.level + '</span>'; return '<span class="cs-tag' + (st.afford ? '' : ' is-dear') + '">' + (st.gem ? gems(st.price, 16) : coins(st.price, 16)) + '</span>';
  }
  function storeSel() {
    var t = S.store.type, id = S.store.id; if (id && (AUTO[t] && AUTO[t].id === id || has(E.ITEMS[t], id))) return id; return B.profile.equip[t] || E.CATALOG[t][0].id;
  }
  function storeView() {
    var t = S.store.type; return '<div class="cs-page cs-store"><div class="cs-page__head"><h1>Store</h1><p>Everything here is earned by playing. Nothing costs real money.</p></div>' + tabs(TYPES, t, 'storeTab', 'Store shelves') + (t === 'coins' ? exchangeView() : cabinetView(t)) + '</div>';
  }
  function cabinetView(t) {
    var list = E.CATALOG[t].slice(), show = S.store.show, sel = storeSel(), auto = AUTO[t], all = list.length;
    if (show === 'own') list = list.filter(function (it) { return C.owns(B.profile, t, it.id); }); if (show === 'can') list = list.filter(function (it) { var s = itemState(t, it); return !s.own && !s.locked && s.afford; });
    var own = E.CATALOG[t].filter(function (it) { return C.owns(B.profile, t, it.id); }).length;
    return '<div class="cs-shop"><div class="cs-cabinet cs-cabinet--' + t + '"><div class="cs-cabinet__top"><p>' + own + ' of ' + all + ' owned</p><div class="cs-seg" role="group" aria-label="Show">' + map([['all', 'All'], ['own', 'Owned'], ['can', 'Can afford']], function (f) { return '<button data-a="storeShow" data-v="' + f[0] + '" aria-pressed="' + (show === f[0]) + '">' + f[1] + '</button>'; }) + '</div></div>' +
      '<div class="cs-shelves">' + (auto && show !== 'can' ? '<button aria-pressed="' + (sel === auto.id) + '" class="cs-slot cs-slot--auto" data-key="auto" data-a="item" data-v="' + auto.id + '"><span class="cs-slot__art">' + autoArt(t) + '</span><span class="cs-slot__name">' + esc(auto.name) + '</span><span class="cs-slot__edge">' + (B.profile.equip[t] === auto.id ? '<span class="cs-tag is-on">' + ui('check', 16) + 'In use</span>' : '<span class="cs-tag is-own">Free</span>') + '</span></button>' : '') +
      map(list, function (it) { var st = itemState(t, it); return '<button aria-pressed="' + (sel === it.id) + '" class="cs-slot cs-slot--' + it.rarity + (st.locked ? ' is-locked' : '') + '" data-key="' + it.id + '" data-a="item" data-v="' + it.id + '"><span class="cs-slot__art">' + art(t, it.id) + '</span><span class="cs-slot__name">' + esc(it.name) + '</span><span class="cs-slot__edge">' + tag(t, it, st) + '</span></button>'; }) +
      '</div>' + (list.length || auto && show !== 'can' ? '' : empty(show === 'can' ? 'Nothing in reach yet' : 'Nothing here yet', show === 'can' ? 'Win a few games or collect your daily rewards, then look again.' : 'Buy something from the shelves and it will show up here.', btn('Show everything', 'storeShow', 'all', 'cs-btn--quiet'))) + '</div>' +
      '<section class="cs-window" aria-label="Selected item">' + detail(t, sel) + '</section></div>';
  }
  function statRows(id, lvl, own) {
    var c = E.ITEMS.cue[id], now = E.cueStats(id, lvl), nxt = own && lvl < E.CUE_MAX ? E.cueStats(id, lvl + 1) : null;
    return '<dl class="cs-stats">' + map([['power', 'Power'], ['aim', 'Aim'], ['spin', 'Spin'], ['time', 'Time']], function (s) { var a = now[s[0]], b = nxt ? nxt[s[0]] : a, m = c.max[s[0]]; return '<div><dt>' + s[1] + '</dt><dd><span class="cs-stat" aria-hidden="true"><i class="m" style="width:' + m * 10 + '%"></i><i class="n" style="width:' + b * 10 + '%"></i><i class="b" style="width:' + a * 10 + '%"></i></span><b>' + a + (b > a ? '<em>+' + Math.round((b - a) * 100) / 100 + '</em>' : '') + '</b></dd></div>'; }) + '</dl>';
  }
  function detail(t, id) {
    var p = B.profile, auto = AUTO[t];
    if (auto && auto.id === id) return '<div class="cs-window__art cs-window__art--' + t + '">' + autoArt(t, 'is-big') + '</div><h2>' + esc(auto.name) + '</h2><p class="cs-window__text">' + esc(auto.text) + (t === 'table' && venue().table ? ' ' + esc(venue().name) + ' has the ' + esc((E.ITEMS.table[venue().table] || {}).name || 'house table') + '.' : '') + '</p><div class="cs-window__act">' + (p.equip[t] === id ? '<p class="cs-inuse">' + ui('check', 18) + 'In use</p>' : busyBtn('Use this', 'Wait', 'equip', 'equip', id, 'cs-btn--big')) + '</div>';
    var it = E.ITEMS[t][id], st = itemState(t, it), html = '<div class="cs-window__art cs-window__art--' + t + '">' + art(t, id, 'is-big') + '</div>' + rarity(it.rarity) + '<h2>' + esc(it.name) + '</h2>', act = '', l = 1, up = 0;
    if (t === 'cue') { l = p.owned.cue[id] || 1; up = E.upgradeCost(id, l); html += statRows(id, l, st.own) + (st.own ? '<p class="cs-ups"><span aria-hidden="true">' + map([1, 2, 3, 4, 5], function (i) { return '<i' + (i <= l ? ' class="is-on"' : '') + '></i>'; }) + '</span>Upgrade ' + l + ' of ' + E.CUE_MAX + '</p>' : '<p class="cs-window__text">The pale end of each bar is what it reaches fully upgraded.</p>'); }
    if (t === 'room') { var w = p.venueWins[id] || 0; html += '<p class="cs-window__text">' + esc(E.VENUE[id].blurb) + '</p>' + (st.own ? '' : '<div class="cs-earn"><p><b>Win here ' + it.wins + ' times</b> and the room is yours for nothing.</p>' + bar(w / it.wins) + '<small>' + w + ' of ' + it.wins + ' wins</small></div>'); }
    if (st.on) act = '<p class="cs-inuse">' + ui('check', 18) + 'In use</p>'; else if (st.own) act = busyBtn('Use this ' + WORD[t], 'Wait', 'equip', 'equip', id, 'cs-btn--big');
    if (t === 'cue' && st.own) act += l >= E.CUE_MAX ? '<p class="cs-window__text">Fully upgraded.</p>' : busyBtn('<span>Upgrade</span>' + coins(up, 18), 'Upgrading', 'upgrade', 'upgrade', id, 'cs-btn--quiet' + (p.coins < up ? ' is-dear' : ''));
    if (!st.own) {
      if (it.via === 'crate') act = '<p class="cs-window__text">You cannot buy this one. It turns up in ' + crateNames(it) + '.</p>' + btn('See your crates', 'go', 'rewards:crates', 'cs-btn--quiet');
      else if (it.via === 'season') act = '<p class="cs-window__text">Reach tier ' + E.SEASON.tiers + ' of this month\'s season track to earn it.</p>' + btn('See the season track', 'go', 'rewards:season', 'cs-btn--quiet');
      else if (st.locked) act = '<p class="cs-lockline">' + ui('lock', 18) + '<span>Opens at level ' + it.level + '. ' + commas(E.levelFloor(it.level) - p.xp) + ' XP to go.</span></p><p class="cs-window__price">' + (st.gem ? gems(st.price, 22) : coins(st.price, 22)) + '</p>';
      else act = busyBtn('<span>Buy</span>' + (st.gem ? gems(st.price, 22) : coins(st.price, 22)), 'Buying', 'buy', 'buy', id, 'cs-btn--big' + (st.afford ? '' : ' is-dear')) + (st.afford ? '' : '<p class="cs-window__text">You need ' + (st.gem ? E.fmt(st.price - p.gems) + ' more gems.' : E.fmt(st.price - p.coins) + ' more coins.') + '</p>');
    }
    return html + '<div class="cs-window__act">' + act + '</div>';
  }
  function crateNames(it) { var n = Object.keys(E.CRATES).filter(function (k) { return E.CRATES[k].rarity.indexOf(it.rarity) >= 0; }).map(function (k) { return E.CRATES[k].name.toLowerCase() + 's'; }); return n.length > 1 ? n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1] : n[0]; }
  function exchangeView() {
    var p = B.profile; return '<div class="cs-exchange"><p class="cs-page__note">Swap gems for coins. The higher your level, the more coins each gem fetches.</p><div class="cs-packs">' + map(E.COIN_PACKS, function (k) { var ok = p.gems >= k.gems; return '<article class="cs-pack"><span class="cs-pack__pile" aria-hidden="true">' + ic('pack', 124, k.id) + '</span><h2>' + esc(k.name) + '</h2><p class="cs-pack__n">' + coins(E.packCoins(k.id, level()), 26) + '</p>' + busyBtn('<span>Swap</span>' + gems(k.gems, 20), 'Swapping', 'coins' + k.id, 'pack', k.id, ok ? '' : 'is-dear') + '</article>'; }) + '</div>' +
      '<section class="cs-howgems"><h2>Where gems come from</h2><ul><li>Every level pays ' + E.levelReward(3).gems + ', every fifth pays ' + E.levelReward(5).gems + ' and every tenth pays ' + E.levelReward(10).gems + '.</li><li>Achievements, the season track and the harder daily missions.</li><li>The wheel, crates, the punch card and your weekly league finish.</li></ul><p>Gems and coins are only ever earned by playing. They cannot be bought or cashed out.</p></section></div>';
  }

  /* ================================================================== rewards */
  function rewardsView() {
    var r = rewardCounts(), t = S.rw, v = { today: todayView, crates: cratesView, season: seasonView, league: leagueView, ach: achView }[t] || todayView;
    return '<div class="cs-page cs-rewards"><div class="cs-page__head"><h1>Rewards</h1><p>' + { today: 'Free every day. Amounts grow with your level.', crates: 'Earned by winning. The odds are printed on the side.', season: 'Every point of XP counts towards this month\'s lanyard.', league: 'Win matches, collect points, move up on Monday.', ach: 'Long-term goals that pay in gems.' }[t] + '</p></div>' +
      tabs([['today', 'Today', r.today], ['crates', 'Crates', r.crates], ['season', 'Season', r.season], ['league', 'League'], ['ach', 'Achievements', r.ach]], t, 'rwTab', 'Rewards') + v() + '</div>';
  }
  function punchCard() {
    var ps = punchState(), lv = level(); return '<section class="cs-timeclock" aria-labelledby="pc-h"><div class="cs-timeclock__top">' + clockFace() + '<div><h2 id="pc-h">Punch card</h2><p>' + (ps.done ? 'You are in for today. Next stamp in ' + until(nextDay(), 'a moment') + '.' : ps.streak ? 'Day ' + (ps.next + 1) + '. Miss a day and the card starts again.' : 'Punch in every day for a week and the last stamp pays out big.') + '</p></div>' + (ps.done ? '' : busyBtn('Punch in', 'Wait', 'daily', 'daily', null, 'cs-btn--big')) + '</div><ol class="cs-card">' + map(E.DAILY, function (d, i) {
      var r = E.dailyReward(i, lv), hit = i < ps.punched, now = !ps.done && i === ps.next; return '<li class="' + (hit ? 'is-hit' : now ? 'is-now' : '') + '"><b>Day ' + (i + 1) + '</b><span class="cs-card__hole" aria-hidden="true"></span><span class="cs-card__r">' + coins(r.coins, 16) + (r.gems ? gems(r.gems, 16) : '') + (r.crate ? '<span class="cs-amt">' + crateIc(r.crate, 18) + '<span class="cs-sr">' + E.CRATES[r.crate].name + '</span></span>' : '') + '</span><span class="cs-sr">' + (hit ? 'collected' : now ? 'ready today' : 'to come') + '</span></li>'; }) + '</ol></section>';
  }
  function prizeShort(z) { return z.kind === 'coins' ? E.fmt(z.coins) : z.kind === 'gems' ? z.gems : ''; }
  function wheelView() {
    var lv = level(), n = E.WHEEL.length, s = B.summary, a = 360 / n, busy = !!S.spin; return '<section class="cs-wheelbox" aria-labelledby="wh-h"><h2 id="wh-h">Swivel wheel</h2><div class="cs-wheelwrap"><span class="cs-wheel__pin" aria-hidden="true"></span><svg class="cs-wheel" data-keep viewBox="-100 -100 200 200" aria-hidden="true"><circle r="99" class="cs-wheel__rim"/>' + map(E.WHEEL, function (w, i) {
      var z = E.wheelPrize(i, lv), a0 = (i * a - a / 2 - 90) * Math.PI / 180, a1 = (i * a + a / 2 - 90) * Math.PI / 180, R = 91; return '<path class="cs-wheel__s cs-wheel__s--' + (w.id === 'c5' ? 'jack' : i % 2 ? 'b' : 'a') + '" d="M0 0L' + (R * Math.cos(a0)).toFixed(2) + ' ' + (R * Math.sin(a0)).toFixed(2) + 'A' + R + ' ' + R + ' 0 0 1 ' + (R * Math.cos(a1)).toFixed(2) + ' ' + (R * Math.sin(a1)).toFixed(2) + 'Z"/><g transform="rotate(' + i * a + ')"><g transform="translate(-12 -61)">' + svgAt(z.kind === 'crate' ? crateIc(z.crate, 24) : ic(z.kind === 'gems' ? 'gem' : 'coin', 24)) + '</g><text y="-69" text-anchor="middle">' + (z.kind === 'crate' ? 'Crate' : prizeShort(z)) + '</text></g>'; }) + '<circle r="17" class="cs-wheel__hub"/></svg></div>' +
      '<div class="cs-wheel__act">' + (busy ? '<button class="cs-btn cs-btn--big" disabled aria-busy="true">Spinning</button>' : s.wheelFree ? btn('Spin for free', 'spin', null, 'cs-btn--big') : btn('<span>Spin again</span>' + gems(E.WHEEL_COST, 20), 'spin', null, B.profile.gems < E.WHEEL_COST ? 'is-dear' : '')) + '<p class="cs-quiet" aria-live="polite">' + (S.won ? 'You won ' + S.won + '.' : s.wheelFree ? 'One free spin a day.' : 'Next free spin in ' + until(nextDay(), 'a moment')) + '</p></div>' +
      '<details class="cs-odds"><summary>The odds</summary><ul>' + map(E.WHEEL, function (w, i) { var z = E.wheelPrize(i, lv); return '<li><span>' + (z.kind === 'coins' ? E.fmt(z.coins) + ' coins' + (w.label === 'Jackpot' ? ', the jackpot' : '') : w.label) + '</span><b>' + w.weight + '%</b></li>'; }) + '</ul></details></section>';
  }
  // icons come wrapped in a span; inside an svg only the drawing itself is wanted
  function svgAt(span) { return span.replace(/^<span[^>]*>/, '').replace(/<\/span>$/, ''); }
  function jarView() {
    var s = B.summary, broke = B.profile.coins < E.BAIL.below, amount = broke && Date.now() - B.profile.bail.at >= E.BAIL.every ? E.BAIL.coins : E.tipJar(level()), every = broke ? E.BAIL.every : E.TIP.every, f = s.tipReady ? 1 : clamp(1 - (s.tipAt - Date.now()) / every, 0.04, 0.96);
    return '<section class="cs-jarbox" aria-labelledby="jar-h"><span class="cs-jar" aria-hidden="true"><i style="height:' + (f * 100).toFixed(0) + '%"></i></span><div><h2 id="jar-h">Tip jar</h2><p>' + (s.tipReady ? (broke ? 'Out of coins? The house will stand you a few games.' : 'Full to the brim.') : 'Full again in ' + until(s.tipAt, 'a moment') + '.') + '</p>' + (s.tipReady ? busyBtn('<span>Take</span>' + coins(amount, 18), 'Wait', 'tip', 'tip') : '<p class="cs-quiet">It will hold ' + E.fmt(amount) + ' coins.</p>') + '</div></section>';
  }
  function todayView() { return '<div class="cs-today">' + punchCard() + wheelView() + '<div class="cs-today__side">' + jarView() + '<section class="cs-cork cs-cork--big" aria-labelledby="ms-h"><h2 id="ms-h">Daily missions</h2><ul>' + map(B.profile.missions.list, function (m, i) { return missionView(m, i, false); }) + '</ul><p class="cs-quiet">New ones in ' + until(nextDay(), 'a moment') + '</p></section></div></div>'; }

  function crateOdds(k) { var c = E.CRATES[k], tot = c.rarity.reduce(function (a, r) { return a + E.RARITY[r].weight; }, 0), top = E.bestStake(level()); return { coins: [E.nice(c.base + top * c.coins[0]), E.nice(c.base + top * c.coins[1])], gems: c.gems, item: c.item, split: c.rarity.map(function (r) { var q = c.item * E.RARITY[r].weight / tot * 100; return [r, q >= 1 ? Math.round(q * 10) / 10 : Math.round(q * 100) / 100]; }) }; }
  function cratesView() {
    var p = B.profile; return '<div class="cs-crates">' + map(['wood', 'brass', 'onyx'], function (k) { var n = p.crates[k] || 0, o = crateOdds(k); return '<article class="cs-crate cs-crate--' + k + (n ? ' has' : '') + '"><div class="cs-crate__art">' + crateIc(k, 132) + (n ? '<span class="cs-crate__n">' + n + '</span>' : '') + '</div><h2>' + E.CRATES[k].name + '</h2><ul class="cs-crate__odds"><li><span>Coins</span><b>' + E.fmt(o.coins[0]) + ' to ' + E.fmt(o.coins[1]) + '</b></li><li><span>Gems</span><b>' + o.gems[0] + ' to ' + o.gems[1] + '</b></li><li><span>Chance of an item</span><b>' + Math.round(o.item * 100) + '%</b></li>' + map(o.split, function (x) { return '<li class="is-sub"><span>' + rarity(x[0]) + '</span><b>' + x[1] + '%</b></li>'; }) + '</ul>' + (n ? busyBtn('Open one', 'Opening', 'crate', 'crate', k, 'cs-btn--big') : '<p class="cs-quiet">None to open. ' + { wood: 'The most common drop from a win.', brass: 'Win matches, finish the punch card or reach every fifth level.', onyx: 'Rare from wins, certain at every tenth level.' }[k] + '</p>') + '</article>'; }) + '</div><p class="cs-page__note">Any item you already own turns into gems instead.</p>';
  }
  function seasonReward(r) { var o = []; if (r.cue) o.push('<span class="cs-lan__cue">' + th('cue', r.cue) + '</span>'); if (r.coins) o.push(coins(r.coins, 20)); if (r.crate) o.push('<span class="cs-amt">' + crateIc(r.crate, 34) + '<span class="cs-sr">' + E.CRATES[r.crate].name + '</span></span>'); if (r.gems) o.push(gems(r.gems, 20)); return o.join(''); }
  function seasonView() {
    var p = B.profile, s = B.summary, lv = level(), x = p.season.xp, per = E.SEASON.xpPer, d = new Date(), end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1), month = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][d.getUTCMonth()], tier = s.seasonTier;
    return '<div class="cs-season"><div class="cs-season__head"><div><h2>' + month + ' season</h2><p>' + (tier >= E.SEASON.tiers ? 'Track complete.' : 'Tier ' + tier + ' of ' + E.SEASON.tiers + '. ' + commas((tier + 1) * per - x) + ' XP to the next tag.') + ' Ends in ' + until(end, 'a moment') + '.</p>' + bar(tier >= E.SEASON.tiers ? 1 : x % per / per) + '</div>' + (s.seasonReady > 1 ? busyBtn('Collect all ' + s.seasonReady, 'Collecting', 'seasonAll', 'seasonAll', null, 'cs-btn--big') : '') + '</div>' +
      '<div class="cs-lan" tabindex="0" role="group" aria-label="Season rewards, scroll sideways"><ol>' + map(new Array(E.SEASON.tiers).join(' ').split(' '), function (z, i) { var t = i + 1, r = E.seasonReward(t, lv), got = p.season.claimed.indexOf(t) >= 0, ready = !got && t <= tier; return '<li class="cs-lan__tag' + (got ? ' is-got' : ready ? ' is-ready' : '') + (t === E.SEASON.tiers ? ' is-last' : '') + '" data-key="t' + t + '"><span class="cs-lan__clip" aria-hidden="true"></span><b>' + t + '</b><span class="cs-lan__r">' + seasonReward(r) + '</span>' + (got ? '<small>' + ui('check', 16) + 'Taken</small>' : ready ? busyBtn('Take', 'Wait', 'season' + t, 'season', t) : '<small>' + commas(t * per) + ' XP</small>') + '</li>'; }) + '</ol></div><p class="cs-page__note">All ' + E.SEASON.tiers + ' tiers are free. The track starts again on the first of every month, so take your rewards before then.</p></div>';
  }
  function leagueView() {
    var L = B.profile.league, t = L.tier, me = E.LEAGUES[t], next = E.LEAGUES[t + 1], d = new Date(), wk = (d.getUTCDay() + 6) % 7, end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - wk + 7), nt = E.leagueResult(t, L.points), v = venue(), pay = function (x) { return E.nice(x.coins * (100 + E.bestStake(level()) * 0.5)); };
    var line = next ? (L.points >= me.up ? 'You have done enough to move up to ' + next.name + '.' : commas(me.up - L.points) + ' more points to move up to ' + next.name + '.') : 'You are at the top of the building.'; if (L.points < me.down) line += ' Finish under ' + me.down + ' and you drop to ' + E.LEAGUES[Math.max(0, t - 1)].name + '.';
    return '<div class="cs-league"><section class="cs-league__me"><div class="cs-league__crest">' + leagueIc(t, 128) + '</div><div><h2>' + me.name + ' league</h2><p class="cs-league__pts"><b>' + commas(L.points) + '</b> points this week</p>' + (next ? '<span class="cs-gauge" aria-hidden="true"><i style="width:' + (clamp(L.points / me.up, 0, 1) * 100).toFixed(1) + '%"></i>' + (me.down ? '<em style="left:' + (me.down / me.up * 100).toFixed(1) + '%"></em>' : '') + '</span>' : '') + '<p>' + line + '</p><p class="cs-quiet">Week ends in ' + until(end, 'a moment') + '. A win on floor ' + (v.i + 1) + ' is worth ' + v.points + ' points, seeing out a loss is worth 2, and leaving early is worth nothing.</p>' + btn('This week\'s table', 'go', 'board:league', 'cs-btn--quiet') + '</div></section>' +
      '<ol class="cs-league__steps" reversed>' + map(E.LEAGUES.slice().reverse(), function (x, i) { var k = E.LEAGUES.length - 1 - i; return '<li class="' + (k === t ? 'is-me' : '') + (k === nt && nt !== t ? ' is-next' : '') + '"' + (k === t ? ' aria-current="true"' : '') + '>' + leagueIc(k, 44) + '<div><b>' + x.name + '</b><small>' + (x.up === Infinity ? 'The top. Stay above ' + x.down + ' to keep it' : 'Move up with ' + x.up + (x.down ? ', drop under ' + x.down : '')) + '</small></div><span class="cs-league__pay">' + coins(pay(x), 16) + gems(x.gems, 16) + '</span></li>'; }) + '</ol></div>';
  }
  // the catalogue writes "Win {n} matches"; the first step of most goals is one
  function one(t) { return t.replace(/\b1 times\b/, 'once').replace(/\b1 ((?:9-ball |bank )?)(matches|tournaments|shots|combos|cues|balls)\b/, function (m, a, w) { return '1 ' + a + (w === 'matches' ? 'match' : w.slice(0, -1)); }); }
  function achView() {
    var list = C.achState(B.profile).sort(function (a, b) { return (b.ready - a.ready) || (a.max - b.max); }); return '<ul class="cs-achs">' + map(list, function (a) { return '<li class="cs-ach' + (a.ready ? ' is-ready' : a.max ? ' is-max' : '') + '" data-key="' + a.id + '"><span class="cs-ach__seal" aria-hidden="true">' + ic('star', 26) + '</span><div><h2>' + esc(a.name) + '</h2><p>' + esc(one(a.text)) + '</p>' + (a.max ? '' : bar(a.n / a.goal)) + '<small>' + (a.max ? 'Complete' : E.fmt(a.n) + ' of ' + E.fmt(a.goal)) + '<span class="cs-ach__pips" role="img" aria-label="' + a.tier + ' of ' + a.tiers + ' steps done">' + map(new Array(a.tiers).join(' ').split(' '), function (z, i) { return '<i' + (i < a.tier ? ' class="is-on"' : '') + '></i>'; }) + '</span></small></div>' + (a.ready ? busyBtn('<span>Collect</span>' + gems(a.gems, 18), 'Wait', 'ach' + a.id, 'ach', a.id) : a.max ? '<span class="cs-ach__done">' + ui('check', 22) + '</span>' : '<span class="cs-ach__pay">' + gems(a.gems, 18) + '</span>') + '</li>'; }) + '</ul>';
  }

  /* ================================================================== for guests: what an account adds */
  function needAccount(title, text) {
    return '<div class="cs-needacc"><div class="cs-needacc__in"><h2>' + esc(title) + '</h2><p>' + esc(text) + '</p>' + (B.serverUp ? '<p class="cs-quiet">An account is free and takes a username and a password. It starts fresh at level 1. Your guest game stays in this browser if you want to come back to it.</p>' + btn('Create an account', 'toAccount', null, 'cs-btn--big') + btn('Sign in', 'toSignIn', null, 'cs-btn--quiet') : '<p class="cs-quiet">Online play is not available at this address, so there is nobody to connect to here. Everything else works as a guest.</p>') + '</div></div>';
  }

  /* ================================================================== friends: the in and out board */
  function personRow(f, right) { return '<li data-key="p' + f.id + '">' + avatar(f.avatar) + '<button class="cs-person" data-a="card" data-v="' + f.id + '"><b>' + esc(f.name) + '</b><small>Level ' + f.level + ', rating ' + commas(f.rating) + '</small></button>' + right + '</li>'; }
  function friendsView() {
    var head = '<div class="cs-page__head"><h1>Friends</h1><p>See who is in the building and call them to a table.</p></div>';
    if (!online()) return '<div class="cs-page">' + head + needAccount('Friends need a badge', 'Create an account to add friends, see who is in, and challenge them to a match.') + '</div>';
    var f = S.friends, html = '<form class="cs-addfriend" data-f="addFriend"><label for="f-add">Add a friend by username</label><div><input id="f-add" name="username" maxlength="20" autocomplete="off" autocapitalize="none" spellcheck="false" required><button class="cs-btn"' + (S.busy.addFriend ? ' disabled aria-busy="true"' : '') + '>Send request</button></div><p>Your username is <b>' + esc(B.user.username) + '</b>. Share it so people can find you.</p></form>';
    if (!f) html += loading('Reading the board'); else if (f.error) html += empty('The board did not load', esc(errText(f.error)), btn('Try again', 'friendsLoad', null, 'cs-btn--quiet'));
    else {
      if (f.incoming.length) html += '<section class="cs-reqs"><h2>Asking to be friends</h2><ul>' + map(f.incoming, function (x) { return personRow(x, busyBtn('Accept', 'Wait', 'fr' + x.id, 'friendDo', 'accept:' + x.id) + btn('Decline', 'friendDo', 'decline:' + x.id, 'cs-btn--quiet')); }) + '</ul></section>';
      html += '<section class="cs-inout" aria-label="Your friends"><div class="cs-inout__head" aria-hidden="true"><span>Name</span><span>In</span><span>At a table</span><span>Out</span></div>' + (f.friends.length ? '<ul>' + map(f.friends, function (x) { var st = { online: 'In the building', playing: 'At a table', offline: 'Out' }[x.status] || 'Out'; return '<li data-key="f' + x.id + '" class="is-' + esc(x.status) + '">' + avatar(x.avatar) + '<button class="cs-person" data-a="card" data-v="' + x.id + '"><b>' + esc(x.name) + '</b><small>' + esc(x.username) + ', level ' + x.level + '</small></button><span class="cs-peg" role="img" aria-label="' + st + '"><i></i></span><span class="cs-inout__act">' + (x.status === 'online' ? btn('Challenge', 'challenge', x.id) : '<span class="cs-quiet">' + st + '</span>') + '<button class="cs-x" data-a="friendRemove" data-v="' + x.id + '" aria-label="Remove ' + esc(x.name) + '">' + ui('close', 18) + '</button></span></li>'; }) + '</ul>' : '<p class="cs-inout__none">No names on the board yet. Add someone by their username, or share a private room code from Play a friend.</p>') + '</section>';
      if (f.outgoing.length) html += '<section class="cs-reqs"><h2>Waiting for an answer</h2><ul>' + map(f.outgoing, function (x) { return personRow(x, btn('Cancel request', 'friendDo', 'remove:' + x.id, 'cs-btn--quiet')); }) + '</ul></section>';
    }
    return '<div class="cs-page cs-friends">' + head + html + '</div>';
  }
  function loadFriends() { if (!online()) return; return B.api('GET', 'friends').then(function (j) { if (!online()) return; S.friends = j.ok ? { friends: j.friends || [], incoming: j.incoming || [], outgoing: j.outgoing || [] } : S.friends && !S.friends.error ? S.friends : { error: j.error }; render(); }); }

  /* ================================================================== rankings: a letter board */
  var BOARDS = [['league', 'League'], ['rating', 'Rating'], ['level', 'Level'], ['coins', 'Coins']];
  function boardView() {
    var head = '<div class="cs-page__head"><h1>Rankings</h1><p>The top 50 in the building.</p></div>', b = S.board, d = S.lb[b];
    if (!online()) return '<div class="cs-page">' + head + needAccount('Guests are not on the board', 'Create an account to be ranked against everyone else by league points, rating, level and coins.') + '</div>';
    var unit = { league: 'Points', rating: 'Rating', level: 'Level', coins: 'Coins' }[b], html;
    function row(r) { return '<li class="' + (r.you ? 'is-you' : '') + (r.rank <= 3 ? ' is-top' : '') + '"><button data-a="card" data-v="' + r.id + '"><span class="cs-letters__r">' + r.rank + '</span><span class="cs-letters__n">' + esc(r.name) + (r.you ? '<small>you</small>' : '') + '</span><span class="cs-letters__l">Lv ' + r.level + '</span><span class="cs-letters__v">' + E.fmt(r.value) + '</span></button></li>'; }
    if (!d) html = loading('Putting the letters up'); else if (d.error) html = empty('The board did not load', esc(errText(d.error)), btn('Try again', 'boardLoad', b, 'cs-btn--quiet'));
    else if (!d.rows.length) html = '<p class="cs-letters__none">' + (b === 'league' ? 'Nobody has scored this week. Win a match and yours is the first name up.' : 'Nobody is ranked yet. Play a match and yours is the first name up.') + '</p>';
    else html = '<ol>' + map(d.rows, row) + '</ol>';
    var mine = d && d.you && d.rows && !d.rows.some(function (r) { return r.you; }) ? '<p class="cs-letters__me">You are ' + (d.you.value ? 'number ' + commas(d.you.rank) + ' with ' + E.fmt(d.you.value) : 'not on this board yet') + '</p>' : '';
    return '<div class="cs-page cs-board">' + head + tabs(BOARDS, b, 'boardTab', 'Rankings') + '<div class="cs-letters"><div class="cs-letters__head" aria-hidden="true"><span>No</span><span>Name</span><span>Level</span><span>' + unit + '</span></div>' + html + '</div>' + mine + '</div>';
  }
  function loadBoard(b) { if (!online()) return; return B.api('GET', 'leaderboard?board=' + b).then(function (j) { S.lb[b] = j.ok ? j : { error: j.error }; render(); }); }
  function cardDlg(id) {
    S.card = null; openDlg('card', function () {
      var c = S.card; if (!c) return { title: 'Player', html: loading('Finding their badge') }; if (c.error) return { title: 'Player', html: '<p class="cs-quiet">' + esc(errText(c.error)) + '</p>' };
      var f = S.friends && S.friends.friends && S.friends.friends.filter(function (x) { return x.id === c.id; })[0], you = B.user && c.id === B.user.id; return { title: esc(c.name), html: '<div class="cs-pcard"><div class="cs-pcard__top">' + avatar(c.avatar) + '<div><p class="cs-pcard__t">Level ' + c.level + ', ' + esc(c.title) + '</p><p class="cs-pcard__l">' + (c.league ? leagueIc(c.league.tier, 28) + esc(c.league.name) + ' league' : '') + '</p></div></div><dl class="cs-figs">' + figs([['Rating', commas(c.rating)], ['Matches', commas(c.played)], ['Wins', commas(c.wins)], ['Win rate', c.played ? Math.round(c.wins / c.played * 100) + '%' : 'None yet'], ['Best streak', commas(c.bestStreak)], ['Trophies', commas(c.tourneyWins)]]) + '</dl>' + (c.cue && has(E.ITEMS.cue, c.cue.id) ? '<div class="cs-pcard__cue">' + th('cue', c.cue.id) + '<span>' + esc(E.ITEMS.cue[c.cue.id].name) + ', upgrade ' + (c.cue.level || 1) + '</span></div>' : '') + '</div>', foot: you ? '' : f && f.status === 'online' ? btn('Challenge', 'challenge', c.id) : '' };
    }, { cls: 'small' });
    B.api('GET', 'player/' + encodeURIComponent(id)).then(function (j) { S.card = j.ok ? j.player || j.card || j : { error: j.error }; renderLayer(); });
  }
  function figs(l) { return map(l, function (x) { return '<div><dt>' + x[0] + '</dt><dd>' + x[1] + '</dd></div>'; }); }

  /* ================================================================== staff badge */
  function guestLog() { var l = read(LOG_KEY); return Array.isArray(l) ? l : []; }
  function idCard() {
    var p = B.profile, s = B.summary, L = s.level, v = p.created ? new Date(p.created) : null; return '<section class="cs-id" aria-label="Staff badge"><span class="cs-id__strap" aria-hidden="true"></span><span class="cs-id__slot" aria-hidden="true"></span><p class="cs-id__org">Corner Pocket <span>' + (online() ? 'Night staff' : 'Visitor') + '</span></p><button class="cs-id__photo" data-a="go" data-v="store:avatar" aria-label="Change your portrait">' + avatar(p.equip.avatar) + '<span>' + ui('edit', 16) + '</span></button><h1>' + esc(B.user.name) + '</h1><p class="cs-id__title">' + esc(L.title) + '</p>' +
      '<dl><div><dt>Level</dt><dd>' + L.level + '</dd></div><div><dt>Rating</dt><dd>' + commas(p.rating) + '</dd></div><div><dt>League</dt><dd>' + esc(s.league.name) + '</dd></div></dl><div class="cs-id__xp">' + bar(L.pct) + '<small>' + (L.max ? 'Top level reached' : commas(L.toNext) + ' XP to level ' + (L.level + 1)) + '</small></div><p class="cs-id__since">' + (v && !isNaN(v) ? 'Issued ' + v.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '') + (online() ? '<br>Signs in as ' + esc(B.user.username) : '') + '</p>' + btn('Change name', 'rename', null, 'cs-btn--ink') + '</section>';
  }
  function profileView() {
    var t = S.pf, v = { stats: statsView, road: roadView, history: historyView, account: accountView }[t] || statsView; return '<div class="cs-page cs-profile">' + idCard() + '<div class="cs-profile__main">' + tabs([['stats', 'Record'], ['road', 'Level road'], ['history', 'Matches'], ['account', 'Account']], t, 'pfTab', 'Your badge') + v() + '</div></div>';
  }
  function statsView() {
    var s = B.profile.stats, top = E.VENUES.slice().sort(function (a, b) { return (B.profile.venueWins[b.id] || 0) - (B.profile.venueWins[a.id] || 0); }).filter(function (v) { return B.profile.venueWins[v.id]; }).slice(0, 5); return '<div class="cs-record"><dl class="cs-figs cs-figs--big">' + figs([['Matches', commas(s.played)], ['Wins', commas(s.wins)], ['Win rate', s.played ? Math.round(s.wins / s.played * 100) + '%' : '0%'], ['Best rating', commas(s.bestRating)]]) + '</dl><dl class="cs-figs">' + figs([['Win streak now', commas(s.streak)], ['Best streak', commas(s.bestStreak)], ['Balls potted', commas(s.pots)], ['Best run', commas(s.bestRun)], ['Bank shots', commas(s.banks)], ['Combos', commas(s.combos)], ['Potted on the break', commas(s.breakPots)], ['9-ball wins', commas(s.nineWins)], ['Nines on the break', commas(s.breakNines)], ['Clean wins', commas(s.cleanWins)], ['Fouls', commas(s.fouls)], ['Left early', commas(s.quits)], ['Trophies', commas(s.tourneyWins)], ['Biggest win', E.fmt(s.biggestWin)], ['Coins won', E.fmt(s.coinsWon)], ['Losses', commas(s.losses)]]) + '</dl>' +
      '<section class="cs-floorsrec"><h2>Best floors</h2>' + (top.length ? '<ul>' + map(top, function (v) { var w = B.profile.venueWins[v.id]; return '<li><span>' + esc(v.name) + '</span>' + bar(Math.min(1, w / 25)) + '<b>' + plural(w, 'win') + '</b></li>'; }) + '</ul>' : '<p class="cs-quiet">Win a match and the floor you won it on is listed here. 25 wins on a floor makes its room yours.</p>') + '</section></div>';
  }
  function roadView() {
    var lv = level(), bands = [], n, b; for (n = 1; n <= E.MAX_LEVEL; n += 5) bands.push(n);
    return '<div class="cs-road"><p class="cs-page__note">Every level pays coins and gems. A crate comes with every fifth. Coin rewards are shown at the rate you will get when you arrive.</p>' + map(bands, function (from) {
      var cells = '', opens = ''; for (n = from; n < from + 5 && n <= E.MAX_LEVEL; n++) { var r = E.levelReward(n), got = n <= lv; cells += '<li class="' + (got ? 'is-got' : '') + (n === lv ? ' is-me' : '') + (n % 10 === 0 ? ' is-big' : '') + '"' + (n === lv ? ' aria-current="step"' : '') + '><b>' + n + '</b>' + (n === 1 ? '<small>Start</small>' : '<span>' + coins(r.coins, 14) + gems(r.gems, 14) + '</span>' + (r.crate ? crateIc(r.crate, 26) : '')) + '</li>'; r.venues.forEach(function (id) { opens += '<li>' + ui(lv >= n ? 'check' : 'lock', 16) + 'Level ' + n + ' opens ' + esc(E.VENUE[id].name) + '</li>'; }); }
      b = lv >= from && lv < from + 5; return '<section class="cs-road__band' + (b ? ' is-here' : lv >= from ? ' is-past' : '') + '"><h2>' + esc(E.titleOf(from)) + '</h2><ol start="' + from + '">' + cells + '</ol>' + (opens ? '<ul>' + opens + '</ul>' : '') + '</section>'; }) + '<p class="cs-page__note">Level 100 makes you ' + esc(E.titleOf(100)) + '.</p></div>';
  }
  var ENDS = { resign: 'conceded', left: 'left early', away: 'timed out', timeout: 'timed out' };
  function historyView() {
    var h = online() ? S.hist : guestLog(); if (!h) return loading('Finding your scorecards'); if (h.error) return empty('Your matches did not load', esc(errText(h.error)), btn('Try again', 'histLoad', null, 'cs-btn--quiet'));
    if (!h.length) return empty('No matches yet', 'Your last 30 matches are listed here with what each one paid.', btn('Pick a floor', 'go', 'home'));
    return '<ol class="cs-hist">' + map(h.slice(0, 30), function (m) { var v = E.VENUE[m.venue] || { name: 'Free table', i: -1 }; return '<li class="' + (m.won ? 'is-won' : 'is-lost') + '"><b class="cs-hist__r">' + (m.won ? 'Won' : 'Lost') + '</b><span class="cs-hist__w"><b>' + esc(m.oppName) + '</b>' + (m.oppBot ? houseTag() : '') + '<small>' + esc(v.name) + ', ' + gameName(m.game) + (m.friendly ? ', friendly' : m.tourney ? ', tournament' : '') + (ENDS[m.code] ? ', ' + ENDS[m.code] : '') + '</small></span><span class="cs-hist__n">' + (m.friendly ? '<span>No stake</span>' : (m.coins ? '<span class="' + (m.coins < 0 ? 'neg' : 'pos') + '">' + (m.coins > 0 ? '+' : '') + E.fmt(m.coins) + ' coins</span>' : '') + '<span class="' + (m.xp < 0 ? 'neg' : 'pos') + '">' + (m.xp > 0 ? '+' : '') + commas(m.xp) + ' XP</span><span class="' + (m.rating < 0 ? 'neg' : 'pos') + '">' + (m.rating > 0 ? '+' : '') + m.rating + ' rating</span>') + '</span><time>' + ago(m.at) + '</time></li>'; }) + '</ol>';
  }
  function accountView() {
    if (!online()) return '<div class="cs-acct">' + needAccount('You are on a visitor pass', 'Your coins, level and cues are saved in this browser only. Clearing its data clears them too.') + '<div class="cs-acct__row"><div><h2>Leave the club</h2><p>Your guest game stays saved here for next time.</p></div>' + btn('Hand in visitor pass', 'signOut', null, 'cs-btn--quiet') + '</div></div>';
    return '<div class="cs-acct"><form class="cs-form cs-form--card" data-f="password" data-key="password" novalidate><h2>Change password</h2>' + (B.user.tempPassword ? '<p class="cs-err" role="status">' + ui('info', 18) + '<span>You signed in with a temporary password. Choose your own now.</span></p>' : '') + '<p class="cs-err" id="auth-err" role="alert"' + (S.authErr ? '' : ' hidden') + '>' + (S.authErr ? ui('info', 18) + '<span>' + esc(S.authErr.text) + '</span>' : '') + '</p><input type="text" name="username" autocomplete="username" value="' + esc(B.user.username) + '" hidden>' + field('old', 'Current password', 'password', { auto: 'current-password', max: 200 }) + field('new', 'New password', 'password', { auto: 'new-password', key: 'go', max: 200, hint: 'At least 8 characters. Other devices will be signed out.' }) + '<button class="cs-btn"' + (S.busy.password ? ' disabled aria-busy="true"' : '') + '>Change password</button></form>' +
      (B.user.role === 'admin' ? '<div class="cs-acct__row"><div><h2>Manager\'s office</h2><p>You run this club. Look after accounts and coins here.</p></div><a class="cs-btn cs-btn--quiet" href="../../admin/">Open the office</a></div>' : '') + '<div class="cs-acct__row"><div><h2>Sign out</h2><p>Everything is saved to your account.</p></div>' + btn('Sign out', 'signOut', null, 'cs-btn--quiet') + '</div></div>';
  }
  function loadHistory() { if (!online()) return; return B.api('GET', 'history').then(function (j) { S.hist = Array.isArray(j) ? j : j.ok ? j.list || j.rows || j.history || j.matches || [] : { error: j.error }; render(); }); }

  /* ================================================================== settings and the how-it-works explainer */
  function screenIs() { var U = window.CornerPocketUI; return U && U.screenMode ? U.screenMode() : 'can'; }
  function settingsDlg() {
    var snd = soundOn(), sys = !!(mq && mq.matches); return { title: 'Settings', html: '<div class="cs-set"><div><div><h3 id="set-s">Sound</h3><p>Cue, balls, pockets and the bell.</p></div><button role="switch" class="cs-sw" aria-checked="' + snd + '" aria-labelledby="set-s" data-a="sound"><i></i></button></div>' +
      '<div><div><h3 id="set-m">Reduce motion</h3><p>' + (sys ? 'Your device already asks for less motion, so animations are off.' : 'Turns off sliding cards, wheel spins and moving scenery.') + '</p></div><button role="switch" class="cs-sw" aria-checked="' + calm() + '" aria-labelledby="set-m" data-a="motion"' + (sys ? ' disabled' : '') + '><i></i></button></div>' +
      (screenIs() === 'app' ? '' : '<div><div><h3>Full screen</h3><p>Hides the browser around the table.</p></div>' + btn(screenIs() === 'full' ? 'Leave full screen' : screenIs() === 'no' ? 'Show me how' : 'Go full screen', 'full', null, 'cs-btn--quiet') + '</div>') + '<div><div><h3>Levels and XP</h3><p>What moves your level, rating and league.</p></div>' + btn('How it works', 'explain', null, 'cs-btn--quiet') + '</div><div><div><h3>Guide and rules</h3><p>Controls, 8-ball and 9-ball rules, privacy.</p></div><a class="cs-btn cs-btn--quiet" href="guide.html">Open the guide</a></div><div><div><h3>Breakroom Arcade</h3><p>Back to the other games.</p></div><a class="cs-btn cs-btn--quiet" href="../../index.html">Leave the building</a></div></div>' };
  }
  function explainDlg() {
    var X = E.XP, v = venue(), pc = function (x) { return Math.round(x * 100) + '%'; }, w = [E.VENUES[0], E.VENUES[7], E.VENUES[14], E.VENUES[21]]; if (w.indexOf(v) < 0) w.splice(1, 0, v); w.sort(function (a, b) { return a.i - b.i; });
    var up = E.ratingDelta(1000, 1000, true, 40), dn = E.ratingDelta(1000, 1000, false, 40), up2 = E.ratingDelta(1000, 1200, true, 40), dn2 = E.ratingDelta(1000, 800, false, 40);
    return { title: 'How levels and XP work', html: '<div class="cs-prose cs-explain"><h3>XP goes up and down</h3><p>Each floor has its own XP for a win. Everything else is a share of it.</p><div class="cs-tablewrap"><table><thead><tr><th scope="col">Floor</th><th scope="col">Win</th><th scope="col">Lose</th><th scope="col">Leave early</th></tr></thead><tbody>' + map(w, function (x) { return '<tr' + (x === v ? ' class="is-here"' : '') + '><th scope="row">' + (x.i + 1) + '. ' + esc(x.name) + '</th><td>+' + x.xp + '</td><td>-' + Math.round(x.xp * X.lossShare) + '</td><td>-' + Math.round(x.xp * X.quitShare) + '</td></tr>'; }) + '</tbody></table></div>' +
      '<ul><li>Below level ' + X.learnerLevel + ' a loss still earns ' + pc(X.learnerShare) + ' of a win, so you can find your feet.</li><li>A run of wins adds ' + pc(X.streakStep) + ' for each one, up to ' + pc(X.streakCap) + '.</li><li>Your first win of the day counts double.</li><li>Beating a stronger player adds up to ' + pc(X.underdogCap) + '.</li><li>Each ball you pot is worth ' + X.pot + ' XP, up to ' + X.potCap + ' a match. Banks are worth ' + X.bank + ' and combos ' + X.combo + ', win or lose.</li></ul>' +
      '<h3>You never lose a level</h3><p>A bad night can empty your XP bar, but it stops at the start of the level you are on. Level 2 takes ' + commas(E.xpNeed(1)) + ' XP, level 50 takes ' + commas(E.xpNeed(49)) + ' and level 100 takes ' + commas(E.xpNeed(99)) + '. Every level pays coins and gems, every fifth a crate, and some open a new floor.</p>' +
      '<h3>Rating is about skill</h3><p>Everyone starts at ' + commas(E.START.rating) + '. Against someone level with you, a win is worth about ' + up + ' and a loss costs about ' + Math.abs(dn) + '. Beat someone 200 points above you and you gain about ' + up2 + '. Lose to someone 200 below and it costs about ' + Math.abs(dn2) + '. Your first 30 matches move it faster.</p>' +
      '<h3>The weekly league</h3><p>Wins pay ' + E.VENUES[0].points + ' to ' + E.VENUES[E.VENUES.length - 1].points + ' points depending on the floor. Points reset on Monday, and where you finish decides whether you move.</p><div class="cs-tablewrap"><table><thead><tr><th scope="col">League</th><th scope="col">Move up with</th><th scope="col">Drop below</th></tr></thead><tbody>' + map(E.LEAGUES, function (l, i) { return '<tr' + (i === B.profile.league.tier ? ' class="is-here"' : '') + '><th scope="row">' + l.name + '</th><td>' + (l.up === Infinity ? 'Top league' : l.up) + '</td><td>' + (l.down || 'You cannot') + '</td></tr>'; }) + '</tbody></table></div>' +
      '<h3>Coins</h3><p>Both players pay for a seat and the winner takes both. Run dry and the tip jar gives you ' + E.BAIL.coins + ' coins every ' + E.BAIL.every / 60000 + ' minutes until you are back on your feet.</p></div>' };
  }

  /* ================================================================== free play */
  var FREE = [['practice', null, 'Practice', 'Just you and the table. No turns, no clock.'], ['cpu', 'easy', 'Computer, easy', 'Misses a lot. Good for learning.'], ['cpu', 'medium', 'Computer, medium', 'Pots the ones it should.'], ['cpu', 'hard', 'Computer, hard', 'Plays position and plays safe.'], ['local', null, 'Two players', 'One screen, take it in turns.']];
  function freeDlg() { return { title: 'Free play', html: '<p class="cs-quiet">No coins, no XP, nothing at stake.</p>' + gameSwitch(S.game, 'game') + '<ul class="cs-freelist">' + map(FREE, function (f, i) { return '<li><button data-a="freeGo" data-v="' + i + '"><span><b>' + f[2] + '</b><small>' + f[3] + '</small></span>' + ui('play' in LINE ? 'play' : 'right', 22) + '</button></li>'; }) + '</ul>' }; }

  /* ================================================================== play a friend: invite or private room */
  function stakePick() {
    var o = S.pfr, list = E.venuesFor(level()); return '<div class="cs-stake"><div class="cs-seg" role="group" aria-label="Stakes"><button data-a="pfrKind" data-v="friendly" aria-pressed="' + o.friendly + '">Friendly</button><button data-a="pfrKind" data-v="staked" aria-pressed="' + !o.friendly + '">For coins</button></div>' + gameSwitch(o.game, 'pfrGame') + '<label for="pfr-venue">' + (o.friendly ? 'Room' : 'Floor and seat price') + '</label><select id="pfr-venue" data-c="pfrVenue">' + map(list, function (v) { return '<option value="' + v.id + '"' + (v.id === o.venue ? ' selected' : '') + (!o.friendly && v.stake > B.profile.coins ? ' disabled' : '') + '>' + (v.i + 1) + '. ' + esc(v.name) + (o.friendly ? '' : ', ' + E.fmt(v.stake) + ' coins') + '</option>'; }) + '</select><p class="cs-quiet">' + (o.friendly ? 'Friendlies cost nothing and change nothing: no coins, XP or rating.' : 'You each pay ' + E.fmt(E.VENUE[o.venue].stake) + ' coins and the winner takes ' + E.fmt(E.VENUE[o.venue].pot) + '. Your friend needs the level and the coins too.') + '</p></div>';
  }
  function friendDlg() {
    if (!online()) return { title: 'Play a friend', html: needAccount('Playing friends needs an account', 'Create an account to invite people or open a private room.') };
    var r = S.room, out = S.out; if (out) return { title: 'Invitation sent', html: '<div class="cs-waiting">' + loading('Waiting for ' + out.name) + '<p class="cs-quiet">' + esc(E.VENUE[out.venue].name) + ', ' + gameName(out.game) + (out.friendly ? ', friendly' : ', ' + E.fmt(E.VENUE[out.venue].stake) + ' coins a seat') + '. ' + (out.id ? 'They have ' + until(out.until - 1500, 'a moment') + ' to answer.' : 'They have half a minute to answer.') + '</p></div>', foot: btn('Take it back', 'outCancel', null, 'cs-btn--quiet') };
    if (r) return { title: 'Your private room', html: '<div class="cs-code"><p>Give this code to your friend. The match starts when they type it in.</p><output aria-label="Room code ' + esc(String(r.code).split('').join(' ')) + '">' + map(String(r.code).split(''), function (c) { return '<i>' + esc(c) + '</i>'; }) + '</output><p class="cs-quiet">' + esc((E.VENUE[r.venue] || venue()).name) + ', ' + gameName(r.game) + (r.friendly ? ', friendly' : ', ' + E.fmt((E.VENUE[r.venue] || venue()).stake) + ' coins a seat') + '. ' + (r.closesAt ? 'The room closes in ' + until(r.closesAt, 'a moment') + '.' : 'The room closes after ten minutes if nobody comes.') + '</p></div>', foot: btn('Close the room', 'roomClose', null, 'cs-btn--quiet') + btn(ui('copy', 18) + 'Copy code', 'roomCopy', r.code) };
    var fr = S.friends && S.friends.friends ? S.friends.friends.filter(function (f) { return f.status === 'online'; }) : [];
    return { title: 'Play a friend', html: stakePick() + '<section class="cs-pfr"><h3>Invite someone who is in</h3>' + (fr.length ? '<ul class="cs-reqs">' + map(fr, function (f) { return personRow(f, btn('Invite', 'invite', f.id)); }) + '</ul>' : '<p class="cs-quiet">' + (S.friends && S.friends.friends && S.friends.friends.length ? 'None of your friends are in the building right now.' : 'You have no friends on the board yet. You can still use a private room.') + '</p>') + '</section>' +
      '<section class="cs-pfr"><h3>Or use a private room</h3><div class="cs-pfr__two">' + busyBtn('Open a room', 'Opening', 'roomOpen', 'roomOpen') + '<form data-f="roomJoin"><label for="f-code">Got a code?</label><input id="f-code" name="code" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" required><button class="cs-btn cs-btn--quiet">Join</button></form></div><p class="cs-quiet">If the room is for coins, you see the price before you sit down.</p></section>' };
  }
  function openFriend(id) { S.pfr = S.pfr || { friendly: true, game: S.game, venue: venue().level <= level() ? venue().id : bestVenue().id, to: null }; if (online()) loadFriends(); openDlg('friend', friendDlg); if (id) S.pfr.to = id; }

  /* ================================================================== tournaments */
  function tourneyOf(id) { return E.TOURNAMENTS.filter(function (t) { return t.id === id; })[0]; }
  function tourneyDlg() {
    if (!online()) return { title: 'Tournaments', html: needAccount('Tournaments need an account', 'Create an account to enter eight-player knockouts.') };
    var T = S.tourney, lv = level(), cn = B.profile.coins, wt = S.tours && !S.tours.error ? S.tours : []; if (T && T.state !== 'off') return bracketView(T);
    return { title: 'Tournaments', html: '<p class="cs-quiet">Eight players, three rounds, one table each. Empty places are filled by house players so nobody waits long.</p><ul class="cs-cups">' + map(E.TOURNAMENTS, function (t) { var w = wt.filter(function (x) { return x.id === t.id; })[0] || {}, lock = lv < t.level, poor = cn < t.entry; return '<li class="' + (lock ? 'is-locked' : '') + '">' + th('room', t.venue) + '<div class="cs-cups__t"><h3>' + esc(t.name) + '</h3><p>' + esc(E.VENUE[t.venue].name) + (w.waiting ? '. ' + plural(w.waiting, 'player') + ' waiting' : '') + '</p><dl><div><dt>Winner</dt><dd>' + coins(t.prizes[0], 18) + '</dd></div><div><dt>Runner-up</dt><dd>' + coins(t.prizes[1], 18) + '</dd></div><div><dt>Last four</dt><dd>' + coins(t.prizes[2], 18) + '</dd></div></dl></div><div class="cs-cups__a">' + (lock ? '<p>' + ui('lock', 18) + 'Level ' + t.level + '</p>' : busyBtn('<span>Enter</span>' + coins(t.entry, 18), 'Joining', 'tj', 'tJoin', t.id, poor ? 'is-dear' : '')) + '</div></li>'; }) + '</ul>' };
  }
  var ROUND = ['Quarter-finals', 'Semi-finals', 'Final'], PLACE = ['You won it', 'Runner-up', 'Out in the semi-finals', 'Out in the quarter-finals'];
  function bracketView(T) {
    var def = tourneyOf(T.id) || { name: 'Tournament', entry: 0, prizes: [] }, ps = T.players || [];
    if (T.state === 'waiting') return { title: esc(def.name), html: '<p class="cs-quiet">' + (T.startsAt ? 'Starts in ' + until(T.startsAt, 'a moment') + ', or as soon as eight people are in.' : 'Waiting for players.') + ' Empty places go to house players.</p><ol class="cs-entrants">' + map([0, 1, 2, 3, 4, 5, 6, 7], function (i) { var p = ps[i]; return '<li' + (p ? '' : ' class="is-empty"') + '>' + (p ? avatar(p.avatar) + '<b>' + esc(p.name) + '</b><small>Level ' + p.level + '</small>' : '<span class="cs-av" aria-hidden="true">' + ui('user', 24) + '</span><b>Open place</b><small>&nbsp;</small>') + '</li>'; }) + '</ol>', foot: btn('Leave and get your ' + E.fmt(def.entry) + ' coins back', 'tLeave', null, 'cs-btn--quiet') };
    var over = T.state === 'over', me = B.user && B.user.id;
    return { title: esc(def.name), html: (over ? '<div class="cs-cupres' + (T.place === 0 ? ' is-win' : '') + '">' + ic('trophy', 64) + '<div><b>' + (PLACE[T.place] || 'Tournament over') + '</b><p>' + (T.prize ? 'You take home ' + E.fmt(T.prize) + ' coins' + (T.place === 0 ? ' and a brass crate.' : '.') : 'No prize this time. Better luck in the next one.') + '</p></div></div>' : '<p class="cs-quiet" role="status">' + (T.lost ? 'You are out of this one. The result is on its way.' : T.startsAt && T.startsAt > Date.now() ? 'Your ' + ['quarter-final', 'semi-final', 'final'][T.round || 0] + ' starts in ' + until(T.startsAt, 'a moment') + '. Stay here.' : 'Waiting for the other tables to finish. Your next match opens by itself.') + '</p>') +
      '<div class="cs-bracket" tabindex="0" role="group" aria-label="Bracket">' + map(T.bracket || [], function (ties, r) { return '<section><h3>' + ROUND[r] + '</h3><ol>' + map(ties, function (tie) { return '<li>' + map(tie, function (p) { return p && p.name ? '<div class="' + (p.id === me ? 'is-you ' : '') + (p.winner === true ? 'is-in' : p.winner === false ? 'is-out' : '') + '">' + avatar(p.avatar) + '<span>' + esc(p.name) + (p.bot ? '<small>House</small>' : p.id === me ? '<small>You</small>' : '') + '</span>' + (p.winner === true ? ui('check', 16) : '') + '</div>' : '<div class="is-tbd"><span>To be decided</span></div>'; }) + '</li>'; }) + '</ol></section>'; }) + '</div>', foot: over ? btn('Done', 'tDone') : btn('Leave the tournament', 'tLeave', null, 'cs-btn--quiet') };
  }

  /* ================================================================== reward pop-ups: queued, one at a time, never over a match */
  var pops = [], seen = { level: 0, sig: '', at: 0 };
  function absorb(events, why, o) {                    // turn a list of career events into pop-ups
    o = o || {}; events = events || []; var pay = { coins: 0, gems: 0, xp: 0, crates: {}, items: [], missions: 0 }, ups = [], lg = null;
    events.forEach(function (e) {
      if (e.type === 'coins' && e.delta > 0 && e.why !== 'level' && e.why !== 'pot' && e.why !== 'league') pay.coins += e.delta; else if (e.type === 'gems' && e.delta > 0 && e.why !== 'level' && e.why !== 'league') pay.gems += e.delta;
      else if (e.type === 'crate') pay.crates[e.crate] = (pay.crates[e.crate] || 0) + 1; else if (e.type === 'item') pay.items.push({ type: e.item, id: e.id }); else if (e.type === 'mission') pay.missions++; else if (e.type === 'level') ups.push(e.reward || E.levelReward(e.level)); else if (e.type === 'league') lg = e;
    });
    ups = ups.filter(function (u) { return u.level > seen.level; });
    ups.forEach(function (u) { if (u.crate && pay.crates[u.crate]) pay.crates[u.crate]--; });
    if (lg) pops.push({ kind: 'league', data: lg });
    if (o.quiet) pay.coins = pay.gems = 0; if (o.noitem) pay.items = [];
    var any = pay.coins || pay.gems || pay.items.length || pay.missions || Object.keys(pay.crates).some(function (k) { return pay.crates[k] > 0; });
    if (ups.length) { seen.level = ups[ups.length - 1].level; pops.push({ kind: 'level', data: ups }); }
    if (any && !o.silent) {                              // several held back from the same source make one slip
      var old = pops.filter(function (x) { return x.kind === 'pay' && x.why === why; })[0], d = old && old.data;
      if (d) { d.coins += pay.coins; d.gems += pay.gems; d.missions += pay.missions; d.items = d.items.concat(pay.items); Object.keys(pay.crates).forEach(function (k) { d.crates[k] = (d.crates[k] || 0) + pay.crates[k]; }); }
      else pops.push({ kind: 'pay', data: pay, why: why });
    }
    pumpPops();
  }
  function rewards(o) { if (o && o.events) absorb(o.events, o.why); }
  function pumpPops() {
    if (!pops.length || screen() !== 'home' || !B.profile || S.mm || S.hold || S.spin || isOpen('pop') || isOpen('confirm') || isOpen('cratebox') || isOpen('friend') && S.out || isOpen('tourney') || S.tourney && S.tourney.state === 'bracket') return;
    var U = window.CornerPocketUI; if (U && U.playing) return;
    var x = pops.shift(), view = { pay: payslip, level: levelUp, league: leaguePop }[x.kind]; sfx(x.kind === 'level' ? 'level' : 'coin');
    openDlg('pop', function () { return view(x.data, x.why); }, { cls: 'pop cs-dlg--' + x.kind, focus: '.cs-dlg__foot .cs-btn' }); if (x.kind === 'level') chads($('[data-key="dlg-pop"] .cs-dlg__box', layer));
  }
  var WHY = { week: 'From the league', league: 'From the league', tournament: 'Tournament pay', refund: 'Refund', match: 'From your last match', admin: 'From the manager', grant: 'From the manager', gift: 'A gift from the club' };
  function payslip(p, why) {
    var rows = ''; if (p.coins) rows += '<li><span>Coins</span>' + coins(p.coins, 24) + '</li>'; if (p.gems) rows += '<li><span>Gems</span>' + gems(p.gems, 24) + '</li>';
    ['wood', 'brass', 'onyx'].forEach(function (k) { if (p.crates[k] > 0) rows += '<li><span>' + E.CRATES[k].name + (p.crates[k] > 1 ? ' x' + p.crates[k] : '') + '</span>' + crateIc(k, 44) + '</li>'; });
    p.items.forEach(function (it) { var d = E.ITEMS[it.type] && E.ITEMS[it.type][it.id]; if (d) rows += '<li class="is-item">' + art(it.type, it.id) + '<span>' + esc(d.name) + '<small>New ' + WORD[it.type] + '</small></span></li>'; });
    if (p.missions) rows += '<li><span>' + plural(p.missions, 'mission') + ' finished</span><b>' + ui('check', 24) + '</b></li>';
    var crates = ['wood', 'brass', 'onyx'].some(function (k) { return p.crates[k] > 0; }); return { title: 'Pay packet', html: '<div class="cs-slip"><p class="cs-slip__to">' + esc(WHY[why] || 'Made out to') + '<b>' + esc(B.user.name) + '</b></p><ul>' + rows + '</ul></div>', foot: btn('Nice', 'dlgClose', 'pop') + (p.missions ? btn('Collect missions', 'popGo', 'rewards:today', 'cs-btn--quiet') : crates ? btn('Open crates', 'popGo', 'rewards:crates', 'cs-btn--quiet') : '') };
  }
  function levelUp(ups) {
    var last = ups[ups.length - 1], c = 0, g = 0, cr = [], v = [], t = null; ups.forEach(function (u) { c += u.coins; g += u.gems; if (u.crate) cr.push(u.crate); v = v.concat(u.venues || []); t = u.title || t; });
    return { title: 'Level up', html: '<div class="cs-up"><div class="cs-up__dial" aria-hidden="true">' + ui('up', 26) + '<span><i>' + (ups[0].level - 1) + '</i><i>' + last.level + '</i></span></div><p class="cs-up__t">You are level <b>' + last.level + '</b>' + (t ? ', and your badge now says <b>' + esc(t) + '</b>' : '') + '.</p><div class="cs-up__pay">' + coins(c, 28) + gems(g, 28) + map(cr, function (k) { return '<span class="cs-amt">' + crateIc(k, 40) + '<b>' + E.CRATES[k].name + '</b></span>'; }) + '</div>' + map(v, function (id) { var x = E.VENUE[id]; return '<div class="cs-up__floor">' + th('room', id) + '<div><small>Floor ' + (x.i + 1) + ' is open</small><b>' + esc(x.name) + '</b><span>' + coins(x.stake, 18) + ' a seat</span></div></div>'; }) + '</div>', foot: btn('Carry on', 'dlgClose', 'pop') + (v.length ? btn('Take me there', 'popFloor', v[v.length - 1], 'cs-btn--quiet') : '') };
  }
  function leaguePop(e) { var a = E.LEAGUES[e.from], b = E.LEAGUES[e.to], up = e.to > e.from, dn = e.to < e.from; return { title: 'Monday\'s post', html: '<div class="cs-lgpop">' + leagueIc(e.to, 120) + '<p><b>' + (up ? 'Moved up to ' + b.name : dn ? 'Dropped to ' + b.name : 'Staying in ' + b.name) + '</b>You scored ' + commas(e.points) + ' points in ' + a.name + ' last week.</p><div class="cs-up__pay">' + coins(e.coins, 26) + gems(e.gems, 26) + '</div></div>', foot: btn('Thanks', 'dlgClose', 'pop') }; }
  // paper dots from the punch, for the good moments
  function chads(host) { if (!host || calm()) return; var w = doc.createElement('div'), h = ''; w.className = 'cs-chads'; w.setAttribute('aria-hidden', 'true'); for (var i = 0; i < 46; i++) h += '<i style="--x:' + (Math.random() * 100).toFixed(1) + '%;--d:' + (Math.random() * 0.5).toFixed(2) + 's;--t:' + (1.5 + Math.random() * 1.4).toFixed(2) + 's;--r:' + Math.round(Math.random() * 720 - 360) + 'deg;--s:' + (5 + Math.random() * 7).toFixed(1) + 'px;--c:' + ['#ffd15c', '#ff5e4d', '#ee2a7b', '#45f0d3', '#1592ff', '#ffffff'][i % 6] + '"></i>'; w.innerHTML = h; (host.parentNode || host).appendChild(w); setTimeout(function () { w.remove(); }, 3600); }

  /* crate opening */
  function crateDlg() {
    var c = S.crate; if (!c) return { title: 'Crate', html: '' }; var k = E.CRATES[c.kind], L = c.loot, it = L && L.item && E.ITEMS[L.item.type][L.item.id], left = B.profile.crates[c.kind] || 0;
    return { title: k.name, html: '<div class="cs-open cs-open--' + c.kind + (L ? ' is-open' + (it ? ' is-' + it.rarity : '') : '') + '"><div class="cs-open__box">' + crateIc(c.kind, 190) + '</div><div class="cs-open__loot" role="status">' + (L ? '<div class="cs-up__pay">' + coins(L.coins, 30) + (L.gems ? gems(L.gems, 30) : '') + '</div>' + (it ? '<div class="cs-open__item">' + art(L.item.type, it.id) + '<div>' + rarity(it.rarity) + '<b>' + esc(it.name) + '</b><small>' + (L.dupe ? 'You already had it, so here are ' + L.dupe + ' gems.' : 'A new ' + WORD[L.item.type] + ' for your collection.') + '</small></div></div>' : '<p class="cs-quiet">No item in this one.</p>') : '<p class="cs-quiet">Lifting the lid</p>') + '</div></div>', foot: L ? btn('Done', 'dlgClose', 'cratebox', left || it && !L.dupe ? 'cs-btn--quiet' : '') + (it && !L.dupe ? btn('Use it now', 'crateEquip', L.item.type + ':' + it.id, left ? 'cs-btn--quiet' : '') : '') + (left ? btn('Open another (' + left + ')', 'crate', c.kind) : '') : '' };
  }

  /* ================================================================== wallet: counts up and down to the real balance */
  var wT = 0;
  function walletSync(jump) {
    if (!B.profile || S.hold) return; var from = { coins: S.shown.coins, gems: S.shown.gems }, to = { coins: B.profile.coins, gems: B.profile.gems }, up = to.coins > from.coins || to.gems > from.gems; clearInterval(wT);
    if (from.coins === to.coins && from.gems === to.gems) return paintWallet(); if (jump || calm() || doc.hidden) { S.shown = to; return paintWallet(); }
    ['coins', 'gems'].forEach(function (k) { if (to[k] > from[k]) flyer(k, to[k] - from[k]); }); if (up) sfx('coin');
    var t0 = performance.now(); wT = setInterval(function () { var k = clamp((performance.now() - t0) / 700, 0, 1), e = 1 - Math.pow(1 - k, 3); S.shown = k >= 1 ? to : { coins: Math.round(from.coins + (to.coins - from.coins) * e), gems: Math.round(from.gems + (to.gems - from.gems) * e) }; paintWallet(); if (k >= 1) clearInterval(wT); }, 32);
  }
  function paintWallet() { $all('[data-w]', root).forEach(function (n) { var t = E.fmt(S.shown[n.getAttribute('data-w')]); if (n.textContent !== t) n.textContent = t; }); }
  function flyer(k, n) { var host = $('[data-till="' + k + '"]', root); if (!host) return; $all('.cs-fly', host).forEach(function (x) { x.remove(); }); var f = doc.createElement('span'); f.className = 'cs-fly'; f.setAttribute('data-key', 'fly'); f.setAttribute('aria-hidden', 'true'); f.textContent = '+' + E.fmt(n); host.appendChild(f); setTimeout(function () { f.remove(); }, 1500); }

  /* ================================================================== render */
  var VIEWS = { home: homeView, store: storeView, rewards: rewardsView, friends: friendsView, board: boardView, profile: profileView }, queuedRender = false;
  function render() { if (queuedRender) return; queuedRender = true; Promise.resolve().then(function () { queuedRender = false; renderNow(); }); }
  function renderNow() {
    if (screen() === 'match') return; if (!S.ready) { body.setAttribute('data-tab', 'load'); body.setAttribute('data-screen', 'auth'); morph(root, loadView()); return; }
    var out = !B.mode || !B.profile || !B.summary; body.setAttribute('data-tab', out ? 'auth' : S.tab);
    if (out) { V.up('auth', true); if (screen() !== 'auth') body.setAttribute('data-screen', 'auth'); morph(root, authView()); paintRoom('break-room', 0); }
    else {
      V.up('auth', false); turnHint(); if (screen() !== 'home') body.setAttribute('data-screen', 'home');
      morph(root, topBar() + netBar() + '<main class="cs-main" id="cs-main" tabindex="-1" data-key="main-' + S.tab + '">' + VIEWS[S.tab]() + '</main>' + nav());
      var eq = B.profile.equip.room, id = S.tab !== 'home' && eq !== 'venue' && has(E.VENUE, eq) ? eq : venue().id; clearTimeout(roomT); if (S.tab === 'home' && room.id && room.id !== id && !room.dim) roomT = setTimeout(function late() { if (S.tab !== 'home' || screen() !== 'home') return; if (moving()) { roomT = setTimeout(late, 200); return; } paintRoom(venue().id, 0); }, 700); else paintRoom(id, 0); walletSync(); if (S.tab !== 'home') centreTab();
    }
    hydrate(root); if (dlgs.length) renderLayer(); if (S.mm) renderDoors(); else root.inert = dlgs.length > 0;
  }
  var roomT = 0;   // the backdrop follows once the cards have stopped moving
  // the first few times the page swings round, say why
  function turnHint() {
    if (!V.side || S.turned || (prefs.turns || 0) > 2) return; S.turned = true; prefs.turns = (prefs.turns || 0) + 1; savePrefs();
    var n = doc.createElement('div'), gone = function () { n.classList.add('is-off'); setTimeout(function () { n.remove(); }, 260); }; n.className = 'cs-turn'; n.setAttribute('role', 'status'); n.innerHTML = '<div><i aria-hidden="true"></i><b>Turn your phone sideways</b></div>'; body.appendChild(n);
    n.addEventListener('click', gone); V.on(function () { if (!V.side && n.isConnected) n.remove(); }); setTimeout(gone, 2600);
  }
  // only once a working connection has been gone for more than a moment
  function netBar() { return online() && S.lostAt && Date.now() - S.lostAt > 1500 ? '<p class="cs-netbar" role="status">' + (navigator.onLine === false ? 'You are offline. The club will reconnect when your internet is back.' : 'The line to the club has dropped. Trying again.') + '</p>' : ''; }
  function show(where) {
    where = String(where || 'home'); var p = where.split(':'), tab = p[0] === 'play' || p[0] === 'lobby' ? 'home' : p[0] === 'leaderboard' ? 'board' : p[0]; if (!has(VIEWS, tab)) tab = 'home'; var moved = tab !== S.tab;
    root.hidden = false; if (app) app.hidden = true; doors.className = S.mm ? doors.className : ''; body.setAttribute('data-screen', B.mode && S.ready ? 'home' : 'auth'); S.tab = tab; S.authErr = null; S.won = null;
    if (p[1]) { if (tab === 'store') { S.store.type = TYPES.some(function (t) { return t[0] === p[1]; }) ? p[1] : 'cue'; S.store.id = p[2] || null; } if (tab === 'rewards') S.rw = p[1]; if (tab === 'profile') S.pf = p[1]; if (tab === 'board') S.board = p[1]; }
    if (B.mode) { if (tab === 'board') loadBoard(S.board); if (tab === 'friends') loadFriends(); if (tab === 'profile' && S.pf === 'history') loadHistory(); }
    renderNow(); if (moved) { var m = $('#cs-main'); if (m) m.scrollTop = 0; } if (tab === 'store' && p[2]) centre($('.cs-slot[aria-pressed="true"]', root), $('#cs-main')); centreSeason(); setTimeout(pumpPops, 450); drawCalls();
  }
  // scroll one container only: scrollIntoView would also move the page behind it
  function centre(el, box) { if (el && box) box.scrollTop += V.rect(el).top - V.rect(box).top - (box.clientHeight - el.offsetHeight) / 2; }
  // a strip of tabs too long for the screen: keep the open one in view
  function centreTab() { var l = $('.cs-tabs', root), t = l && $('[aria-selected="true"]', l); if (!t || l.scrollWidth <= l.clientWidth || l._at === t.id) return; l._at = t.id; l.scrollLeft = t.offsetLeft - l.offsetLeft - (l.clientWidth - t.offsetWidth) / 2; }
  function centreSeason() { var l = $('.cs-lan', root); if (l && !l._c) { l._c = 1; var n = $('.is-ready', l) || $all('.cs-lan__tag', l)[Math.max(0, B.summary.seasonTier - 1)]; if (n) l.scrollLeft = n.offsetLeft - l.clientWidth / 2 + 60; } }
  function enterMatch(id) {
    V.up('auth', false); clearTimeout(roomT);
    while (dlgs.length) { var d = dlgs.pop(); if (d.id === 'pop') { /* dismissed: its rewards are already in the profile */ } } renderLayer(); body.setAttribute('data-screen', 'match'); root.hidden = true; root.inert = false; if (app) app.hidden = false; drawCalls(); paintRoom(has(E.VENUE, id) ? id : S.venue || 'break-room', 1);
  }
  function find(id, game) { if (has(E.VENUE, id)) S.venue = id; if (game === '8ball' || game === '9ball') { S.game = prefs.game = game; savePrefs(); } show('home'); play(); }

  /* ================================================================== invitations from friends */
  function drawCalls() {
    var on = screen() !== 'match'; calls.hidden = !on; morph(calls, on ? map(S.asks, function (c) { var v = E.VENUE[c.venue] || E.VENUES[0]; return '<div class="cs-call" data-key="' + esc(c.id) + '">' + avatar(c.from.avatar) + '<div><b>' + esc(c.from.name) + '</b><p>wants to play ' + gameName(c.game) + ' in ' + esc(v.name) + (c.friendly ? ', a friendly.' : ' for ' + E.fmt(v.stake) + ' coins.') + '</p><span class="cs-call__b">' + btn('Accept', 'askYes', c.id) + btn('Not now', 'askNo', c.id, 'cs-btn--quiet') + '</span></div><span class="cs-call__t" aria-hidden="true"><i style="animation-duration:' + Math.max(1, (c.until - Date.now()) / 1000).toFixed(1) + 's"></i></span></div>'; }) : '');
  }
  function dropAsk(id) { S.asks = S.asks.filter(function (a) { return a.id !== id; }); drawCalls(); }

  /* ================================================================== actions */
  function act(what, args, key, o) {
    o = o || {}; if (key && S.busy[key]) return Promise.resolve({ ok: false, error: 'busy', quiet: true }); if (key) setBusy(key, true);
    return B.act(what, args).then(function (r) { if (key) delete S.busy[key]; if (!r.ok) { render(); if (!o.ownErrors) toast(errText(r.error), 'bad'); return r; } render(); if (!o.later) absorb(r.events, what, { quiet: true, noitem: true, silent: true }); return r; });
  }
  function gain(r) { var c = 0, g = 0, k = []; (r.events || []).forEach(function (e) { if (e.why === 'level') return; if (e.type === 'coins' && e.delta > 0) c += e.delta; if (e.type === 'gems' && e.delta > 0) g += e.delta; if (e.type === 'crate') k.push('a ' + E.CRATES[e.crate].name.toLowerCase()); if (e.type === 'item' && E.ITEMS[e.item][e.id]) k.push(E.ITEMS[e.item][e.id].name); }); var o = []; if (c) o.push(E.fmt(c) + ' coins'); if (g) o.push(plural(g, 'gem')); return o.concat(k).join(', ').replace(/, ([^,]*)$/, ' and $1'); }
  function doBuy(id) { var t = S.store.type, it = E.ITEMS[t][id]; act('buy', { type: t, id: id }, 'buy').then(function (r) { if (r.ok) { sfx('ding'); toast(it.name + ' is yours.', 'good'); } }); }
  function spinWheel() {
    if (S.spin) return; if (!B.summary.wheelFree && B.profile.gems < E.WHEEL_COST) return toast('An extra spin costs ' + E.WHEEL_COST + ' gems and you have ' + B.profile.gems + '.', 'bad');
    S.hold = true; S.spin = { on: true }; S.won = null; render(); B.act('spin').then(function (r) {
      if (!r.ok) { S.hold = false; S.spin = null; render(); return toast(errText(r.error), 'bad'); }
      var w = $('.cs-wheel', root), n = E.WHEEL.length, a = 360 / n, from = S.turn || 0, to = from + 360 * 5 + ((360 - r.prize.i * a) - from % 360 + 360) % 360 + (Math.random() - 0.5) * a * 0.6, ms = calm() || doc.hidden ? 0 : 4200, t0 = performance.now(), lastTick = Math.floor(from / a + 0.5);
      function done() { S.turn = to; S.hold = false; S.spin = null; S.won = gain(r) || 'nothing this time'; if (w) w.style.transform = 'rotate(' + to + 'deg)'; sfx(r.prize.i === n - 1 ? 'level' : 'ding'); render(); walletSync(); toast('The wheel gave you ' + S.won + '.', 'good'); absorb(r.events, 'wheel', { silent: true }); if (r.prize.i === n - 1) chads($('.cs-wheelbox', root)); }
      if (!ms) return done(); (function f() { var k = clamp((performance.now() - t0) / ms, 0, 1), e = 1 - Math.pow(1 - k, 3.2), d = from + (to - from) * e; if (w && w.isConnected) w.style.transform = 'rotate(' + d.toFixed(2) + 'deg)'; var tk = Math.floor(d / a + 0.5); if (tk !== lastTick) { lastTick = tk; sfx('tick'); } if (k < 1) { if (doc.hidden) setTimeout(f, 60); else requestAnimationFrame(f); } else done(); })();
    });
  }
  function openCrate(kind) {
    if (S.busy.crate) return; S.hold = true; S.crate = { kind: kind, loot: null }; if (!isOpen('cratebox')) openDlg('cratebox', crateDlg, { cls: 'crate', onClose: function () { S.hold = false; walletSync(); if (S.crateEv) { absorb(S.crateEv, 'crate', { silent: true }); S.crateEv = null; } render(); } }); else renderLayer();
    act('crate', { kind: kind }, 'crate', { later: true }).then(function (r) { if (!r.ok) { S.hold = false; closeDlg('cratebox'); return; } wait(calm() ? 0 : 900).then(function () { if (!S.crate || !isOpen('cratebox')) { S.hold = false; walletSync(); return; } S.crate.loot = r.loot; S.crateEv = r.events; S.hold = false; sfx('crate'); renderLayer(); walletSync(); var it = r.loot.item && E.ITEMS[r.loot.item.type][r.loot.item.id]; if (it && (it.rarity === 'epic' || it.rarity === 'legendary')) chads($('[data-key="dlg-cratebox"] .cs-dlg__box', layer)); var b = $('[data-key="dlg-cratebox"] .cs-dlg__foot .cs-btn:last-child', layer); if (b) b.focus({ preventScroll: true }); }); });
  }
  function toAuth(which) { S.auth = which; S.leaving = true; B.logout(); }
  function pickFloor(id) { var v = E.VENUE[id], c = venue(); if (!v || v === c) return; still = performance.now() + 480; S.venue = id; sfx('key'); render(); }

  /* flicking through the floor cards */
  var flick = null, swallow = 0;
  doc.addEventListener('pointerdown', function (e) {
    var d = e.target.closest ? e.target.closest('.cs-deck__row') : null; if (!d || e.pointerType === 'mouse' && e.button) return;
    var p = V.pt(e), c = $('[aria-checked="true"]', d); flick = { el: d, id: e.pointerId, x: p.x, lx: p.x, t: performance.now(), v: 0, step: (c ? c.offsetWidth : 240) * 0.74, on: false, cards: $all('.cs-fcard:not(.is-out)', d).map(function (n) { return { n: n, o: Number(n.style.getPropertyValue('--o')) }; }) };
  });
  doc.addEventListener('pointermove', function (e) {
    var f = flick; if (!f || e.pointerId !== f.id) return; var x = V.pt(e).x, t = performance.now(), i = venue().i, d = (x - f.x) / f.step;
    if (!f.on) { if (Math.abs(x - f.x) < 8) return; f.on = true; f.el.classList.add('is-drag'); try { f.el.setPointerCapture(f.id); } catch (er) { /* the finger has gone */ } }
    f.v = f.v * 0.6 + (x - f.lx) / Math.max(1, t - f.t) * 0.4; f.lx = x; f.t = t; if (i + -d < 0 || i - d > E.VENUES.length - 1) d *= 0.35; f.d = d; slideTo(f, d);
  });
  // straight onto the few cards in view: a shared CSS variable would restyle the whole row for every pixel
  function slideTo(f, d) { f.cards.forEach(function (c) { if (d === null) { c.n.style.transform = ''; return; } var x = c.o + d; c.n.style.transform = 'translate3d(' + (x * f.step).toFixed(1) + 'px,0,0) scale(' + (1 - 0.17 * Math.abs(x)).toFixed(4) + ')'; }); }
  function flickEnd(e) {
    var f = flick; if (!f || e.pointerId !== f.id) return; flick = null; if (!f.on) return; swallow = performance.now(); f.el.classList.remove('is-drag'); slideTo(f, null);
    if (e.type === 'pointercancel') return; var still = performance.now() - f.t > 90, n = Math.round(-f.d - (still ? 0 : clamp(f.v * 150 / f.step, -2, 2))), to = E.VENUES[clamp(venue().i + n, 0, E.VENUES.length - 1)]; pickFloor(to.id);
  }
  doc.addEventListener('pointerup', flickEnd); doc.addEventListener('pointercancel', flickEnd);
  doc.addEventListener('click', function (e) { if (performance.now() - swallow < 60 && e.target.closest && e.target.closest('.cs-deck')) { e.stopPropagation(); e.preventDefault(); } }, true);

  var ACT = {
    dlgClose: function (v) { if (v) { if (v === 'friend' && S.out) ACT.outCancel(); closeDlg(v); } }, confirmYes: function () { var f = S.onYes; S.onYes = null; closeDlg('confirm'); if (f) f(); },
    eye: function (v, el) { var i = $('#' + v), on = i.type === 'password'; i.type = on ? 'text' : 'password'; el.setAttribute('aria-pressed', on); el.setAttribute('aria-label', on ? 'Hide password' : 'Show password'); el.innerHTML = ui(on ? 'eyeoff' : 'eye'); i.focus(); },
    authTab: function (v) { S.auth = v; S.authErr = null; renderNow(); }, retry: function () { setBusy('retry', true); B.init().then(function () { setBusy('retry', false); if (!B.serverUp) toast('Still no answer from a club server here.', 'bad'); }); },
    toAccount: function () { toAuth('up'); }, toSignIn: function () { toAuth('in'); }, signOut: function () { confirmDlg({ title: online() ? 'Sign out?' : 'Hand in your visitor pass?', html: '<p>' + (online() ? 'Your progress is saved. You can sign back in from any device.' : 'Your guest game stays saved in this browser.') + '</p>', yes: online() ? 'Sign out' : 'Hand it in', no: 'Stay', go: function () { toAuth('in'); } }); },
    go: function (v) { while (dlgs.length) closeDlg(null, true); show(v); }, tray: function () { openDlg('tray', trayDlg, { cls: 'small', onClose: function () { S.notes = []; render(); } }); }, trayGo: function (v) { closeDlg('tray'); show(v); }, popGo: function (v) { closeDlg('pop'); show(v); }, popFloor: function (v) { closeDlg('pop'); show('home'); pickFloor(v); },
    settings: function () { openDlg('settings', settingsDlg); }, explain: function () { openDlg('explain', explainDlg); }, sound: function () { setSound(!soundOn()); renderLayer(); sfx('ding'); }, motion: function () { prefs.motion = prefs.motion === 'reduce' ? 'system' : 'reduce'; savePrefs(); markMotion(); renderLayer(); fxLoop(); },
    full: function () { var U = window.CornerPocketUI; if (U && U.fullscreen) U.fullscreen(); },
    floor: function (v) { pickFloor(v); }, floorStep: function (v) { var n = E.VENUES[venue().i + Number(v)]; if (n) pickFloor(n.id); }, floorPick: function (v) { closeDlg('building'); pickFloor(v); }, building: function () { openDlg('building', buildingDlg, { cls: 'building' }); var h = $('.cs-building .is-here', layer); if (h) centre(h, h.closest('.cs-dlg__body')); },
    game: function (v) { S.game = prefs.game = v; savePrefs(); render(); if (isOpen('free')) renderLayer(); }, play: play, houseNow: function () { var m = S.mm; if (!m) return; m.mode = 'house'; m.leaving = true; B.cancelQueue(); m.leaving = false; renderDoors(); B.house(m.venue, m.game); }, mmCancel: function () { if (S.mm && S.mm.mode === 'queue') B.cancelQueue(); mmClose(); },
    free: function () { openDlg('free', freeDlg, { cls: 'small' }); }, freeGo: function (v) { var f = FREE[Number(v)], U = window.CornerPocketUI; closeDlg('free', true); if (U && typeof U.startLocal === 'function') U.startLocal({ mode: f[0], game: S.game, difficulty: f[1] || undefined }); else toast('The table is not ready yet. Reload the page and try again.', 'bad'); },
    storeTab: function (v) { S.store.type = v; S.store.id = null; render(); }, storeShow: function (v) { S.store.show = v; render(); }, item: function (v) { S.store.id = v; sfx('key'); render(); var w = $('.cs-shop > .cs-window', root); if (!w || !w.offsetParent) openDlg('item', function () { return { title: S.store.type === 'coins' ? 'Store' : TYPES.filter(function (t) { return t[0] === S.store.type; })[0][1], html: '<div class="cs-window">' + detail(S.store.type, storeSel()) + '</div>' }; }, { cls: 'item' }); },
    buy: function (id) {
      var t = S.store.type, it = E.ITEMS[t][id], st = itemState(t, it), p = B.profile; if (!st.afford) return toast(st.gem ? 'You need ' + E.fmt(st.price - p.gems) + ' more gems for that.' : 'You need ' + E.fmt(st.price - p.coins) + ' more coins for that.', 'bad');
      var have = st.gem ? p.gems : p.coins; if (st.price < have * 0.25 && !(st.gem && st.price >= 100)) return doBuy(id);
      confirmDlg({ title: 'Buy ' + it.name + '?', html: '<p>It costs ' + (st.gem ? plural(st.price, 'gem') : E.fmt(st.price) + ' coins') + '. You will have ' + (st.gem ? plural(have - st.price, 'gem') : E.fmt(have - st.price) + ' coins') + ' left.' + (!st.gem && have - st.price < venue().stake ? ' That is not enough for a seat on floor ' + (venue().i + 1) + '.' : '') + '</p>', yes: 'Buy it', go: function () { doBuy(id); } });
    },
    equip: function (id) { var t = S.store.type; act('equip', { type: t, id: id }, 'equip').then(function (r) { if (r.ok) { sfx('key'); toast((AUTO[t] && AUTO[t].id === id ? AUTO[t].name : E.ITEMS[t][id].name) + ' is now in use.', 'good'); } }); },
    crateEquip: function (v) { var k = v.split(':'); act('equip', { type: k[0], id: k[1] }, 'equip').then(function (r) { if (r.ok) toast(E.ITEMS[k[0]][k[1]].name + ' is now in use.', 'good'); closeDlg('cratebox'); }); },
    upgrade: function (id) { var l = B.profile.owned.cue[id], c = E.upgradeCost(id, l), go = function () { act('upgrade', { id: id }, 'upgrade').then(function (r) { if (r.ok) { sfx('ding'); toast(E.ITEMS.cue[id].name + ' is now at upgrade ' + (l + 1) + '.', 'good'); } }); }; if (B.profile.coins < c) return toast('You need ' + E.fmt(c - B.profile.coins) + ' more coins for that upgrade.', 'bad'); if (c > B.profile.coins * 0.25) confirmDlg({ title: 'Upgrade ' + E.ITEMS.cue[id].name + '?', html: '<p>It costs ' + E.fmt(c) + ' coins. You will have ' + E.fmt(B.profile.coins - c) + ' left.</p>', yes: 'Upgrade', go: go }); else go(); },
    pack: function (id) { var k = E.COIN_PACKS.filter(function (x) { return x.id === id; })[0]; if (B.profile.gems < k.gems) return toast('You need ' + (k.gems - B.profile.gems) + ' more gems for that.', 'bad'); confirmDlg({ title: 'Swap ' + k.gems + ' gems?', html: '<p>You get ' + E.fmt(E.packCoins(id, level())) + ' coins. Gems are harder to come by than coins, so be sure.</p>', yes: 'Swap', go: function () { act('coins', { pack: id }, 'coins' + id).then(function (r) { if (r.ok) toast('Swapped for ' + gain(r) + '.', 'good'); }); } }); },
    rwTab: function (v) { S.rw = v; S.won = null; renderNow(); centreSeason(); }, daily: function () { act('daily', null, 'daily').then(function (r) { if (!r.ok) return; sfx('punch'); toast('Punched in for ' + gain(r) + '.', 'good'); var h = $all('.cs-card .is-hit', root).pop(); if (h) h.classList.add('is-fresh'); }); },
    spin: spinWheel, tip: function () { act('tip', null, 'tip').then(function (r) { if (r.ok) toast('You emptied the jar: ' + gain(r) + '.', 'good'); }); }, mission: function (v) { act('mission', { i: Number(v) }, 'mission' + v).then(function (r) { if (r.ok) toast('Mission done: ' + gain(r).replace(' and ', ', ') + ' and ' + r.reward.xp + ' XP.', 'good'); }); },
    ach: function (v) { act('ach', { id: v }, 'ach' + v).then(function (r) { if (r.ok) { sfx('ding'); toast('Achievement collected: ' + gain(r) + '.', 'good'); } }); }, season: function (v) { act('season', { tier: Number(v) }, 'season' + v).then(function (r) { if (r.ok) toast('Tier ' + v + ': ' + gain(r) + '.', 'good'); }); }, crate: openCrate,
    seasonAll: function () { if (S.busy.seasonAll) return; var list = [], t, c = 0, g = 0, k = 0; for (t = 1; t <= B.summary.seasonTier; t++) if (B.profile.season.claimed.indexOf(t) < 0) list.push(t); setBusy('seasonAll', true); S.hold = true; (function next() { if (!list.length) return end(); B.act('season', { tier: list.shift() }).then(function (r) { if (!r.ok) { toast(errText(r.error), 'bad'); return end(); } r.events.forEach(function (e) { if (e.type === 'coins') c += e.delta; if (e.type === 'gems') g += e.delta; if (e.type === 'crate' || e.type === 'item') k++; }); next(); }); })(); function end() { S.hold = false; setBusy('seasonAll', false); walletSync(); if (c || g || k) toast('Collected ' + [c ? E.fmt(c) + ' coins' : '', g ? plural(g, 'gem') : '', k ? plural(k, 'extra') : ''].filter(Boolean).join(', ') + '.', 'good'); } },
    boardTab: function (v) { S.board = v; render(); loadBoard(v); }, boardLoad: function (v) { delete S.lb[v]; render(); loadBoard(v); }, card: function (v) { var id = Number(v) || v; if (online()) cardDlg(id); }, pfTab: function (v) { S.pf = v; S.authErr = null; render(); if (v === 'history') loadHistory(); if (v === 'road') setTimeout(function () { var n = $('.cs-road .is-here', root); if (n) centre(n, $('#cs-main')); }, 0); }, histLoad: function () { S.hist = null; render(); loadHistory(); },
    rename: function () { openDlg('rename', function () { return { title: 'Change your name', html: '<form class="cs-form" data-f="rename" novalidate><p class="cs-err" role="alert"' + (S.nameErr ? '' : ' hidden') + '>' + (S.nameErr ? ui('info', 18) + '<span>' + esc(S.nameErr) + '</span>' : '') + '</p><div class="cs-field"><label for="f-rename">Display name</label><span class="cs-field__in"><input id="f-rename" name="name" maxlength="16" value="' + esc(B.user.name) + '" autocomplete="nickname" spellcheck="false" required></span><small>2 to 16 characters. This is what other players see.</small></div><button class="cs-btn"' + (S.busy.rename ? ' disabled aria-busy="true"' : '') + '>Save name</button></form>' }; }, { cls: 'small', focus: 'input', onClose: function () { S.nameErr = null; } }); },
    friendsLoad: function () { S.friends = null; render(); loadFriends(); }, friendDo: function (v) { var k = v.split(':'); setBusy('fr' + k[1], true); B.api('POST', 'friends', { do: k[0], id: Number(k[1]) }).then(function (j) { delete S.busy['fr' + k[1]]; if (j.ok) { S.friends = { friends: j.friends || [], incoming: j.incoming || [], outgoing: j.outgoing || [] }; if (k[0] === 'accept') toast('You are now friends.', 'good'); } else toast(errText(j.error), 'bad'); render(); }); },
    friendRemove: function (v) { var f = (S.friends && S.friends.friends || []).filter(function (x) { return String(x.id) === v; })[0]; if (f) confirmDlg({ title: 'Remove ' + f.name + '?', html: '<p>They come off your board and you come off theirs. You can add each other again later.</p>', yes: 'Remove', go: function () { ACT.friendDo('remove:' + v); } }); },
    challenge: function (v) { while (dlgs.length) closeDlg(null, true); openFriend(v); }, playFriend: function () { openFriend(null); }, pfrKind: function (v) { S.pfr.friendly = v === 'friendly'; if (!S.pfr.friendly && E.VENUE[S.pfr.venue].stake > B.profile.coins) S.pfr.venue = bestVenue().id; renderLayer(); }, pfrGame: function (v) { S.pfr.game = v; renderLayer(); },
    invite: function (v) { var o = S.pfr, f = (S.friends && S.friends.friends || []).filter(function (x) { return String(x.id) === v; })[0]; if (!o.friendly && E.VENUE[o.venue].stake > B.profile.coins) return toast(ERR.coins, 'bad'); if (!B.send({ t: 'challenge', to: Number(v), venue: o.venue, game: o.game, friendly: o.friendly })) return toast(ERR.network, 'bad'); S.out = { name: f ? f.name : 'your friend', venue: o.venue, game: o.game, friendly: o.friendly, until: Date.now() + 32000 }; renderLayer(); },
    outCancel: function () { if (S.out) B.send({ t: 'challengeCancel', id: S.out.id }); S.out = null; renderLayer(); }, roomOpen: function () { var o = S.pfr; if (!o.friendly && E.VENUE[o.venue].stake > B.profile.coins) return toast(ERR.coins, 'bad'); if (!B.send({ t: 'roomOpen', venue: o.venue, game: o.game, friendly: o.friendly })) return toast(ERR.network, 'bad'); S.busy.roomOpen = 1; renderLayer(); }, roomClose: function () { B.send({ t: 'roomClose' }); S.room = null; render(); renderLayer(); },
    roomCopy: function (v) { var done = function () { toast('Code copied.', 'good'); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(v).then(done, function () { toast('Copy did not work here. The code is ' + v + '.', 'bad'); }); else toast('The code is ' + v + '.'); },
    askYes: function (v) { dropAsk(v); if (S.mm) { B.cancelQueue(); mmClose(); } B.send({ t: 'challengeReply', id: v, accept: true }); }, askNo: function (v) { dropAsk(v); B.send({ t: 'challengeReply', id: v, accept: false }); },
    tourneys: function () { openDlg('tourney', tourneyDlg, { cls: 'wide' }); if (online()) B.api('GET', 'tournaments').then(function (j) { S.tours = j.ok ? j.list : { error: j.error }; renderLayer(); }); },
    tJoin: function (id) { var t = tourneyOf(id); if (B.profile.coins < t.entry) return toast('Entry is ' + E.fmt(t.entry) + ' coins and you have ' + E.fmt(B.profile.coins) + '.', 'bad'); if (!B.send({ t: 'tourneyJoin', id: id })) return toast(ERR.network, 'bad'); S.busy.tj = 1; renderLayer(); setTimeout(function () { if (S.busy.tj) { delete S.busy.tj; renderLayer(); } }, 6000); },
    tLeave: function () { var T = S.tourney, go = function () { B.send({ t: 'tourneyLeave' }); if (T && T.state === 'waiting') { S.tourney = null; closeDlg('tourney'); render(); } }; if (T && T.state === 'bracket') confirmDlg({ title: 'Leave the tournament?', html: '<p>You are out if you leave now, and the entry fee stays in the pot.</p>', yes: 'Leave', no: 'Stay in', go: go }); else go(); }, tDone: function () { S.tourney = null; closeDlg('tourney'); render(); }, takeOver: function () { B.reconnect(); }
  };
  var FORM = {
    login: function (f) { var u = f.elements.username.value.trim(), p = f.elements.password.value; if (!u) return authFail('username', 'Type your username.'); if (!p) return authFail('password', 'Type your password.'); submitAuth(B.login(u, p), { 'bad-login': 'password' }); },
    register: function (f) { var n = f.elements.name.value.trim(), u = f.elements.username.value.trim(), p = f.elements.password.value, c = f.elements.code ? f.elements.code.value.trim() : undefined; if (n.length < 2 || n.length > 16) return authFail('name', ERR['bad-name']); if (!/^[A-Za-z0-9_.-]{3,20}$/.test(u)) return authFail('username', ERR['bad-username']); if (p.length < 8) return authFail('password', ERR['bad-password']); if (B.needsCode && !c) return authFail('code', 'You need a staff code to join this club.'); submitAuth(B.register({ username: u, password: p, name: n, code: c }), { 'username-taken': 'username', 'bad-username': 'username', 'bad-password': 'password', 'bad-name': 'name', 'bad-code': 'code' }); },
    guest: function (f) { var n = f.elements.name ? f.elements.name.value.trim() : ''; B.guest(n ? n.slice(0, 16) : undefined); },
    rename: function (f) { var n = f.elements.name.value !== undefined ? f.elements.name.value.trim() : f.elements.name.value; if (n.length < 2 || n.length > 16) { S.nameErr = ERR['bad-name']; return renderLayer(); } S.busy.rename = 1; renderLayer(); B.rename(n).then(function (r) { delete S.busy.rename; if (r.ok) { closeDlg('rename'); toast('Your badge now says ' + n + '.', 'good'); render(); } else { S.nameErr = errText(r.error); renderLayer(); } }); },
    password: function (f) { var o = f.elements.old.value, n = f.elements['new'].value; if (!o) return authFail('old', 'Type your current password.'); if (n.length < 8) return authFail('new', ERR['bad-password']); setBusy('password', true); B.api('POST', 'password', { old: o, 'new': n }).then(function (r) { delete S.busy.password; if (r.ok) { S.authErr = null; if (r.user) B.user = r.user; f.reset(); toast('Password changed. Other devices have been signed out.', 'good'); render(); } else authFail(r.error === 'bad-login' || r.error === 'bad-old' ? 'old' : 'new', r.error === 'bad-login' ? ERR['bad-old'] : errText(r.error)); }); },
    addFriend: function (f) { var u = f.elements.username.value.trim(); if (!u) return; setBusy('addFriend', true); B.api('POST', 'friends', { do: 'add', username: u }).then(function (j) { setBusy('addFriend', false); if (!j.ok) return toast(errText(j.error), 'bad'); f.reset(); var was = (j.friends || []).some(function (x) { return x.username.toLowerCase() === u.toLowerCase(); }); S.friends = { friends: j.friends || [], incoming: j.incoming || [], outgoing: j.outgoing || [] }; toast(was ? 'You are now friends.' : 'Request sent to ' + u + '.', 'good'); render(); }); },
    roomJoin: function (f) { var c = f.elements.code.value.trim().toUpperCase(); if (!c) return; if (!B.send({ t: 'roomJoin', code: c })) toast(ERR.network, 'bad'); }
  };
  function authFail(fieldId, text) { S.authErr = { field: fieldId, text: text }; delete S.busy.auth; sfx('no'); renderNow(); var i = $('#f-' + fieldId); if (i) { i.focus(); if (i.select) i.select(); } }
  function submitAuth(promise, fields) { S.authErr = null; S.busy.auth = 1; renderNow(); promise.then(function (r) { if (!r.ok) authFail(fields[r.error] || '', errText(r.error)); else { delete S.busy.auth; } }); }

  doc.addEventListener('click', function (e) { var b = e.target.closest ? e.target.closest('[data-a]') : null; if (!b || b.disabled || app && app.contains(b)) return; var f = ACT[b.getAttribute('data-a')]; if (f) f(b.getAttribute('data-v'), b, e); });
  doc.addEventListener('submit', function (e) { var f = e.target, k = f.getAttribute && f.getAttribute('data-f'); if (!k || !FORM[k]) return; e.preventDefault(); FORM[k](f); });
  doc.addEventListener('change', function (e) { var k = e.target.getAttribute && e.target.getAttribute('data-c'); if (k === 'pfrVenue') { S.pfr.venue = e.target.value; renderLayer(); } });
  doc.addEventListener('input', function (e) { if (S.authErr && e.target.id === 'f-' + S.authErr.field) { S.authErr = null; render(); } });
  /* keyboard: Escape closes, Tab stays inside dialogs, arrows move within radio groups and tabs */
  doc.addEventListener('keydown', function (e) {
    if (screen() === 'match' && !S.mm) return; var t = e.target, k = e.key;
    if (k === 'Escape') { if (S.mm) { if (!S.mm.found) ACT.mmCancel(); } else if (dlgs.length) { var d = dlgs[dlgs.length - 1]; if (!d.o.firm) ACT.dlgClose(d.id); } else return; e.preventDefault(); return; }
    if (k === 'Tab') { var box = S.mm ? $('.cs-doors', doors) : dlgs.length ? $all('.cs-dlg__box', layer).pop() : null; if (!box) return; var f = $all('button,[href],input,select,summary,[tabindex="0"]', box).filter(function (n) { return !n.disabled && !n.hidden && n.tabIndex >= 0 && n.offsetParent; }), a = doc.activeElement; if (!f.length) { e.preventDefault(); return; } if (!box.contains(a) && !calls.contains(a)) { e.preventDefault(); f[0].focus(); } else if (e.shiftKey && (a === f[0] || a === box)) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0].focus(); } return; }
    var g = t.closest ? t.closest('[role="radiogroup"],[role="tablist"]') : null, step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[k]; if (!g || (!step && k !== 'Home' && k !== 'End') || !t.matches('[role="radio"],[role="tab"]')) return; e.preventDefault();
    var lift = g.classList.contains('cs-deck__row'); if (lift && (k === 'ArrowUp' || k === 'ArrowDown')) step = k === 'ArrowUp' ? 1 : -1;
    var items = $all('[role="radio"],[role="tab"]', g).filter(function (n) { return !n.disabled; }), i = items.indexOf(t), n = k === 'Home' ? 0 : k === 'End' ? items.length - 1 : lift ? clamp(i + step, 0, items.length - 1) : (i + step + items.length) % items.length, next = items[n]; if (!next || next === t) return; next.focus(); next.click(); setTimeout(function () { if (next.isConnected) next.focus(); }, 0);
  });

  /* ================================================================== the clock: countdowns, elapsed time, daily rollovers */
  var lastMin = -1;
  setInterval(function () {
    var t = Date.now(), dirty = false; if (doc.hidden && !S.mm) return;
    $all('[data-until]').forEach(function (n) { var at = Number(n.getAttribute('data-until')), left = at - t, s = left > 0 ? span(left) : n.getAttribute('data-done'); if (n.textContent !== s) n.textContent = s; if (left <= 0 && left > -1100) dirty = true; });
    $all('[data-since]').forEach(function (n) { n.textContent = span(t - Number(n.getAttribute('data-since'))); });
    if (S.mm && S.mm.mode === 'queue' && !S.mm.late && !S.mm.found && t - S.mm.at >= 15000) { S.mm.late = true; renderDoors(); sfx('ding'); }
    if (S.asks.length) { var live = S.asks.filter(function (a) { return a.until > t; }); if (live.length !== S.asks.length) { S.asks = live; drawCalls(); } }
    if (S.out && S.out.until < t) { S.out = null; toast('No answer. They may have stepped away.'); renderLayer(); }
    if (S.lostAt && t - S.lostAt > 1500 && !$('.cs-netbar', root)) dirty = true; var m = Math.floor(t / 60000); if (m !== lastMin) { lastMin = m; dirty = true; } if (dirty && B.mode) { if (!online()) B.summary = C.summary(B.profile, t); else if (B.summary && !B.summary.tipReady && t >= B.summary.tipAt) B.summary = C.summary(B.profile, t); render(); }
  }, 500);
  doc.addEventListener('visibilitychange', function () { if (!doc.hidden) { fxLoop(); if (B.mode) { walletSync(true); render(); } } });

  /* ================================================================== backend events */
  B.on('change', render);
  // back after a break: the club says at once if we are still in a tournament, so an old bracket that hears nothing is over
  function checkCup() { var t = S.tourney; if (t && t.state !== 'over') setTimeout(function () { if (S.tourney !== t) return; S.tourney = null; closeDlg('tourney'); render(); if (screen() !== 'match') toast('You were away, so your place in the tournament has gone.', 'bad'); }, 1500); }
  B.on('presence', render); B.on('conn', function (c) { if (c === 'open') { checkCup(); if (S.lostAt && Date.now() - S.lostAt > 1500) toast('You are back online.', 'good'); S.lostAt = 0; S.wasOpen = true; } else if (c === 'reconnecting' && S.wasOpen) S.lostAt = S.lostAt || Date.now(); else if (c !== 'reconnecting') S.lostAt = 0; if (c === 'replaced') openDlg('replaced', function () { return { title: 'Open somewhere else', html: '<p class="cs-prose">You signed in on another tab or device, so this one has been paused.</p>', foot: btn('Play here instead', 'takeOver') }; }, { cls: 'small', firm: true }); else if (c === 'open') closeDlg('replaced', true); if (c !== 'open' && S.mm && S.mm.mode === 'queue') mmClose('The connection dropped, so the search stopped.'); render(); });
  B.on('signedIn', function () { while (dlgs.length) closeDlg(null, true); S.venue = null; S.friends = S.hist = S.tours = S.tourney = S.room = S.out = null; S.lb = {}; S.asks = []; S.authErr = null; S.busy = {}; pops = pops.filter(function (p) { return p.kind === 'league'; }); seen.level = level(); S.shown = { coins: B.profile.coins, gems: B.profile.gems }; S.tab = 'home'; S.venue = bestVenue().id; show('home'); if (online()) { loadFriends(); if (B.user.tempPassword) setTimeout(function () { show('profile:account'); }, 300); } var m = S.ready && $('#cs-main'); if (m) m.focus({ preventScroll: true }); });
  B.on('signedOut', function () { var mine = S.leaving; S.leaving = false; while (dlgs.length) closeDlg(null, true); pops = []; S.mm = null; doors.className = ''; renderDoors(); S.asks = []; drawCalls(); S.lostAt = 0; S.wasOpen = false; S.hold = false; S.spin = null; S.tab = 'home'; S.busy = {}; S.ready = true; root.hidden = false; if (app) app.hidden = true; body.setAttribute('data-screen', 'auth'); renderNow(); if (!mine) toast('You have been signed out. Sign in to carry on.'); });
  B.on('rewards', function (o) { rewards(o); });
  B.on('queue', function (q) { if (B.match) S.matchAt = performance.now(); if (!q && S.mm && S.mm.mode === 'queue' && !S.mm.leaving && !B.match) mmClose(); });
  var lastMatch = null;
  B.on('match', function (m) {
    lastMatch = m; toasts.innerHTML = ''; S.out = null; S.room = null; S.asks = []; if (m.resumed) { S.mm = null; doors.className = ''; renderDoors(); return; }
    var foe = m.players[1 - m.seat]; if (!S.mm) { S.mm = { mode: 'house', venue: m.venue, game: m.game, at: Date.now(), tip: 0 }; doors.className = 'is-shut is-now'; } S.mm.friendly = m.friendly; S.mm.found = foe; renderDoors(); sfx('ding');
    // setting the table takes a moment the first time; count it towards the time the doors stay shut
    setTimeout(function () { sfx('door'); mmClose(); }, clamp((m.wait > 1.5 ? 2100 : 1300) - (performance.now() - (S.matchAt || performance.now())), 700, 2100));
  });
  B.on('matchEnd', function (m) {
    if (m.result && m.result.free && S.tourney && lastMatch && m.result.winner !== lastMatch.seat) S.tourney.lost = true;
    var st = m.settle || {}, r = m.result || {}, foe = lastMatch && lastMatch.players[1 - lastMatch.seat]; if (!m.settle) return;
    if (B.mode === 'guest' && foe && !r.friendly) { var log = guestLog(), v = E.VENUE[r.venue], won = r.winner === 0; log.unshift({ at: Date.now(), venue: r.venue, game: r.game, oppName: foe.name, oppBot: true, won: won, code: r.code, coins: won ? v.stake : -v.stake, xp: st.xp ? st.xp.after - st.xp.before : 0, rating: st.rating || 0 }); write(LOG_KEY, log.slice(0, 30)); }
    absorb((st.events || []).filter(function (e) { return e.type !== 'coins' && e.type !== 'gems' || e.why === 'level'; }), 'match'); S.hist = null; S.lb = {};
  });
  B.on('error', function (m) { var U = window.CornerPocketUI, over = U && U.playing; delete S.busy.tj; delete S.busy.roomOpen; if (S.out) { S.out = null; } if (S.mm && !S.mm.found) mmClose(errText(m.error)); else if (!over) toast(errText(m.error), 'bad'); if (dlgs.length) renderLayer(); });
  B.on('friends', function () { loadFriends(); });
  B.on('challenge', function (c) { if (!c.from || S.asks.some(function (a) { return a.id === c.id; })) return; c.until = Date.now() + 30000; S.asks.push(c); S.asks = S.asks.slice(-3); drawCalls(); if (screen() !== 'match') sfx('ding'); });
  B.on('challengeSent', function (m) { if (!S.out) return; S.out.id = m.id; if (m.to && m.to.name) S.out.name = m.to.name; S.out.until = Date.now() + (m.seconds || 30) * 1000 + 1500; renderLayer(); });
  B.on('challengeOff', function (c) { var had = S.asks.some(function (a) { return a.id === c.id; }); dropAsk(c.id); if (S.out && !had) { var n = S.out.name; S.out = null; toast(c.why === 'declined' ? n + ' said not right now.' : c.why === 'expired' ? 'No answer from ' + n + '.' : errText(c.why), 'bad'); renderLayer(); } });
  B.on('room', function (r) { delete S.busy.roomOpen; if (r.ask) { var rv = E.VENUE[r.venue]; confirmDlg({ title: 'Sit down with ' + r.from + '?', html: '<p>This room is ' + esc(rv.name) + ', ' + gameName(r.game) + '. A seat costs <b>' + E.fmt(rv.stake) + ' coins</b> and the winner takes both.</p>', yes: 'Pay ' + E.fmt(rv.stake) + ' and play', go: function () { if (!B.send({ t: 'roomJoin', code: r.code, ok: true })) toast(ERR.network, 'bad'); } }); return; } if (r.seconds) r.closesAt = Date.now() + r.seconds * 1000; S.room = r.off ? null : r; render(); if (isOpen('friend')) renderLayer(); });
  B.on('tourney', function (t) { delete S.busy.tj; if (t.startsIn !== undefined) t.startsAt = Date.now() + t.startsIn * 1000; S.tourney = t.state === 'off' ? null : t; if (t.state === 'off') { if (isOpen('tourney')) renderLayer(); render(); return; } if (screen() !== 'match' && !isOpen('tourney')) openDlg('tourney', tourneyDlg, { cls: 'wide' }); else renderLayer(); render(); });
  B.on('notice', function (n) { if (!n.text) return; S.notes.push(n.text); S.notes = S.notes.slice(-6); if (screen() !== 'match') toast(n.text); render(); });

  /* ================================================================== start */
  window.CPShell = { show: function (w) { show(w); if (S.tourney && !isOpen('tourney') && B.mode) openDlg('tourney', tourneyDlg, { cls: 'wide' }); }, enterMatch: enterMatch, toast: toast, rewards: rewards, paintRoom: function (id, dim) { paintRoom(id || room.id, dim === undefined ? room.dim : dim); }, find: find };
  S.ready = false; body.setAttribute('data-screen', 'auth'); renderNow();
  // the first canvas paints of a new browser are slow, so the table and the room behind this screen are painted while the lift is on its way
  var began = Date.now(), UI = window.CornerPocketUI, table = Promise.resolve();
  if (UI && typeof UI.warm === 'function') { try { table = Promise.resolve(UI.warm()).catch(function () { /* only a warm-up */ }); } catch (e) { console.error(e); } }
  function settled() { return window.createImageBitmap && cv ? createImageBitmap(cv, 0, 0, 1, 1).then(function (b) { if (b.close) b.close(); }, function () { /* nothing painted: nothing to wait for */ }) : wait(60); }
  B.init().catch(function (e) { console.error(e); }).then(function () {
    if (screen() === 'match') return;                  // back in the middle of a match: straight to the table
    paintRoom(B.mode && B.profile ? venue().id : 'break-room', 0); return Promise.race([Promise.all([table, settled(), wait(500 - (Date.now() - began))]), wait(9000 - (Date.now() - began))]);
  }).then(function () {
    S.ready = true; if (screen() === 'match') return; renderNow(); setTimeout(pumpPops, 450); drawCalls();
    var i = B.mode ? $('#cs-main') : $('#f-username') || $('.cs-pass input, .cs-pass button'); if (i && (B.mode || window.matchMedia('(pointer: fine)').matches)) i.focus({ preventScroll: true });
  });
})();
