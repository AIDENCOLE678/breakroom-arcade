/* Corner Pocket: the match screen. Player plates and pot along the top, the table as big as it goes, power on one side of it, spin and fine aim on the other.
 * Mounts inside #cp-app. Drives window.CornerPocket and listens to CPBackend for coin matches. */
(function () {
  'use strict';
  var app = document.getElementById('cp-app');
  if (!app) return;
  var E = window.CornerPocketEconomy, C = window.CornerPocketCareer, P = window.CornerPocketPhysics, B = window.CPBackend, View = window.CPView;

  /* ---------- helpers ---------- */
  function el(tag, cls, html) { var n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; }
  function $(sel, root) { return (root || app).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || app).querySelectorAll(sel)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }
  function sign(n) { return (n > 0 ? '+' : n < 0 ? '−' : '') + E.fmt(Math.abs(n)); }
  function shell(fn) { var S = window.CPShell, a = Array.prototype.slice.call(arguments, 1); if (S && typeof S[fn] === 'function') { try { return S[fn].apply(S, a); } catch (e) { console.error(e); } } }
  function jewel(name, size) { var I = window.CornerPocketIcons; if (I && typeof I[name] === 'function') { try { return I[name](size); } catch (e) { /* fall back */ } } return '<span class="cp-dot is-' + name + '" style="width:' + size + 'px;height:' + size + 'px"></span>'; }
  function avatar(id) { var A = window.CornerPocketAvatars; if (A && A.svg) { try { return A.svg(id); } catch (e) { /* fall back */ } } return '<span class="cp-av-blank"></span>'; }
  var mq = null; try { mq = window.matchMedia('(prefers-reduced-motion: reduce)'); } catch (e) { /* ignore */ }
  var touch = false; try { touch = window.matchMedia('(pointer: coarse)').matches; } catch (e) { /* ignore */ }
  function calm() { return !!(mq && mq.matches) || document.documentElement.getAttribute('data-motion') === 'calm'; }

  var KEY = 'cornerPocket.ui.v2', prefs = {};
  try { prefs = JSON.parse(window.localStorage.getItem(KEY) || '{}') || {}; } catch (e) { prefs = {}; }
  function savePrefs() { try { window.localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) { /* storage blocked */ } }
  var GUIDES = ['full', 'standard', 'pro'], CLOCKS = [0, 15, 30, 45, 60];
  if (typeof prefs.sound !== 'boolean') prefs.sound = true;
  if (GUIDES.indexOf(prefs.guide) < 0) prefs.guide = 'standard';
  if (CLOCKS.indexOf(prefs.clock) < 0) prefs.clock = 45;
  if (prefs.power !== 'right') prefs.power = 'left';

  function ico(body) { return '<svg class="cp-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + body + '</svg>'; }
  var ICON = {
    volume: ico('<path d="M4 9.5h3.5L12 5.5v13L7.5 14.5H4z" class="f"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>'), mute: ico('<path d="M4 9.5h3.5L12 5.5v13L7.5 14.5H4z" class="f"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
    expand: ico('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'), shrink: ico('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>'),
    rack: ico('<circle cx="12" cy="7" r="3"/><circle cx="8.5" cy="13" r="3"/><circle cx="15.5" cy="13" r="3"/><circle cx="5" cy="19" r="2.6"/><circle cx="12" cy="19" r="2.6"/><circle cx="19" cy="19" r="2.6"/>'),
    help: ico('<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.5v.6"/><circle cx="12" cy="16.9" r="1" class="f"/>'), close: ico('<path d="M6 6l12 12M18 6 6 18"/>'),
    lock: ico('<rect x="5.5" y="11" width="13" height="9" rx="2" class="f"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>'), trophy: ico('<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H4.5a3 3 0 0 0 3.5 4M16 6h3.5a3 3 0 0 1-3.5 4M12 13v4M8.5 20h7M9.5 17h5"/>'),
    alert: ico('<path d="M12 3.5 21.5 20h-19z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.2" r="1" class="f"/>'), check: ico('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.8 2.8L16.5 9.5"/>'), arrow: ico('<path d="M5 12h14M13 6l6 6-6 6"/>'),
    hand: ico('<path d="M8 13V6.5a1.5 1.5 0 0 1 3 0V12M11 11V5a1.5 1.5 0 0 1 3 0v6M14 11V6.5a1.5 1.5 0 0 1 3 0V14c0 3.5-2.4 6-6 6-2.5 0-4-1.2-5.4-3.4L4 13.6a1.5 1.5 0 0 1 2.5-1.6L8 14"/>'), info: ico('<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r="1" class="f"/>'),
    menu: ico('<path d="M4 7h16M4 12h16M4 17h16"/>'), chat: ico('<path d="M4 5h16v11H11l-4.5 4v-4H4z"/><path d="M8 9.5h8M8 12.5h5"/>'), exit: ico('<path d="M14 4H5v16h9M10 12h11M17 8l4 4-4 4"/>'), down: ico('<path d="M6 6.5l6 5.5 6-5.5M6 13l6 5.5 6-5.5"/>')
  };
  var STD = { power: 5, aim: 5, spin: 5, time: 0 };
  var BOTS = { easy: { name: 'Rookie Bot', avatar: 'p18' }, medium: { name: 'Ace Bot', avatar: 'p18' }, hard: { name: 'Shark Bot', avatar: 'p18' } };

  /* ---------- state ---------- */
  var game = null, S = null;
  var ui = { kind: 'local', mode: 'practice', difficulty: 'medium', game: '8ball', seat: 0, venue: null, people: [null, null], slider: 0.7, live: null, spin: { x: 0, y: 0 }, clock: null, breaker: 0, end: null, shown: false, open: false, score: [0, 0], last: null, balls: 'classic' };
  // engine seat -> plate (0 = left, always you when online)
  function plateOf(i) { return ui.kind === 'coin' && ui.seat === 1 ? 1 - i : i; }
  function myTurn(st) { st = st || S; if (!st) return false; if (st.remote) return st.turn === st.seat; var p = st.players[st.turn]; return !(p && p.isCpu); }
  function busy() { return ui.open && S && S.phase !== 'gameOver' && ui.mode !== 'practice' && (ui.kind === 'coin' || S.shots > 0); }

  /* ---------- markup ---------- */
  app.classList.add('cp-app');
  app.innerHTML = '<div class="cp-root" data-kind="local"><canvas class="cp-canvas" aria-label="Pool table. Move the mouse to aim, hold and pull back to set power, release to shoot."></canvas>' +
    '<header class="cp-top"><button type="button" class="cp-key cp-menu-btn" aria-haspopup="true" aria-expanded="false" aria-label="Menu" title="Menu">' + ICON.menu + '</button>' +
    '<section class="cp-plate cp-plate-0"></section><div class="cp-centre"><div class="cp-pot"></div><div class="cp-turn" aria-live="polite"></div></div><section class="cp-plate cp-plate-1"></section>' +
    '<button type="button" class="cp-key cp-chat-btn" aria-haspopup="true" aria-expanded="false" aria-label="Quick chat" title="Quick chat">' + ICON.chat + '</button></header>' +
    '<div class="cp-stage">' +
    '<div class="cp-side cp-side-p"><div class="cp-pull" tabindex="0" role="slider" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="100" aria-valuenow="70" aria-label="Shot power. Pull down and let go to shoot, or set it with the arrow keys and press Enter."><span class="cp-pull-fill"></span><span class="cp-pull-ticks"></span><span class="cp-pull-mark"></span><span class="cp-pull-knob">' + ICON.down + '</span><span class="cp-pull-val" aria-hidden="true"></span></div></div>' +
    '<div class="cp-table-wrap"><div class="cp-lane"><div class="cp-toasts" aria-hidden="true"></div><div class="cp-hint" hidden></div></div><div class="cp-net" role="status" hidden></div><div class="cp-layer cp-call" hidden></div></div>' +
    '<div class="cp-side cp-side-a"><button type="button" class="cp-spin" aria-label="Cue ball spin: centre" title="Spin"><span class="cp-spin-dot"></span></button><div class="cp-dial" tabindex="0" role="slider" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="360" aria-valuenow="0" aria-label="Fine aim. Drag up or down, or use the arrow keys." title="Fine aim"><i></i></div></div></div>' +
    '<div class="cp-status" role="status" aria-live="polite"><span class="cp-status-text"></span></div>' +
    '<div class="cp-pop cp-menu-pop" role="dialog" aria-label="Menu" hidden></div><div class="cp-pop cp-chat-pop" role="dialog" aria-label="Quick chat" hidden></div>' +
    '<div class="cp-pop cp-spin-pop" role="dialog" aria-label="Cue ball spin" hidden><div class="cp-spin-big" tabindex="0" role="application" aria-label="Drag or use the arrow keys to choose where the cue strikes. 0 for the centre."><span class="cp-spin-ring"></span><span class="cp-spin-dot"></span></div><p class="cp-spin-word"></p><button type="button" class="cp-btn" data-spin-reset>Reset spin</button></div>' +
    '<div class="cp-layer cp-over" hidden></div><div class="cp-layer cp-modal cp-help" hidden></div><div class="cp-layer cp-modal cp-confirm" hidden></div>' +
    '<canvas class="cp-confetti" aria-hidden="true"></canvas></div>';
  var root = $('.cp-root'), stage = $('.cp-stage'), wrap = $('.cp-table-wrap'), canvas = $('.cp-canvas'), toasts = $('.cp-toasts'), hint = $('.cp-hint'), confetti = $('.cp-confetti');
  var bar = $('.cp-pull'), dial = $('.cp-dial'), spinBtn = $('.cp-spin'), spinPop = $('.cp-spin-pop'), spinBig = $('.cp-spin-big'), menuBtn = $('.cp-menu-btn'), menuPop = $('.cp-menu-pop'), chatBtn = $('.cp-chat-btn'), chatPop = $('.cp-chat-pop'), netBar = $('.cp-net');

  /* ---------- engine ---------- */
  function call(fn) { if (!game || typeof game[fn] !== 'function') return undefined; try { return game[fn].apply(game, Array.prototype.slice.call(arguments, 1)); } catch (e) { console.error('[Corner Pocket] ' + fn, e); return undefined; } }
  function engine() {
    if (game) return true;
    try { game = window.CornerPocket.createGame({ canvas: canvas, mode: 'practice', sound: prefs.sound, guide: prefs.guide }); } catch (e) { console.error(e); status('The table could not start. Please refresh the page.', 'foul'); return false; }
    game.on('state', onState); game.on('message', onMessage); game.on('foul', onFoul); game.on('pot', onPot);
    game.on('power', function (p) { ui.live = clamp(p.power, 0, 1); paintPull(); });
    game.on('clock', function (c) { ui.clock = c; paintClock(); });
    game.on('gameOver', onGameOver);
    game.on('remoteShoot', function (p) { if (!B.send(p)) netState(B.conn); });
    game.on('aimSync', function (a) { a.t = 'aim'; B.send(a); });
    return true;
  }
  function open(roomId) {
    ui.open = true; ui.end = null; ui.shown = false; clearTimeout(ui.overT); hideLayer('.cp-over'); hideLayer('.cp-call'); hideLayer('.cp-confirm'); hideLayer('.cp-help'); closePops(); stopConfetti(); toasts.innerHTML = '';
    app.hidden = false; shell('enterMatch', roomId); layout(true);
    if (!engine()) return false;
    call('pause', false); call('setSound', prefs.sound); call('setGuide', prefs.guide); root.setAttribute('data-power', prefs.power); setSpin(0, 0); setSlider(ui.slider);
    return true;
  }
  function leave() { ui.open = false; hideLayer('.cp-over'); closePops(); stopConfetti(); call('pause', true); if (document.fullscreenElement === app) document.exitFullscreen(); shell('show', 'home'); }

  /* what the table looks like: the venue's own, unless the player set their own */
  function looks(venue) {
    var q = B && B.profile ? B.profile.equip : { table: 'venue', cloth: 'default', room: 'venue', balls: 'classic', cue: 'house' };
    var own = q.table !== 'venue';
    return { table: own ? q.table : venue.table, cloth: q.cloth !== 'default' ? q.cloth : own ? 'default' : venue.cloth, room: q.room === 'venue' ? venue.id : q.room, balls: q.balls, cue: q.cue };
  }
  function myCard() { var p = B && B.profile; if (!p) return { name: 'You', avatar: 'p0', level: 0, cue: { id: 'house', stats: STD } }; var l = E.levelInfo(p.xp), q = p.equip.cue; return { name: B.user.name, avatar: p.equip.avatar, level: l.level, title: l.title, rating: p.rating, cue: { id: q, level: p.owned.cue[q], stats: C.summary(p, Date.now()).cueStats } }; }

  /* free play: practice, computer, two on one screen */
  function startLocal(o) {
    o = o || ui.last || {}; ui.last = o; ui.kind = 'local'; ui.mode = o.mode || 'practice'; ui.game = o.game === '9ball' ? '9ball' : '8ball'; ui.difficulty = o.difficulty || 'medium'; ui.seat = 0;
    if (!o.again) { ui.score = [0, 0]; ui.breaker = 0; }
    var lv = B && B.profile ? E.levelOf(B.profile.xp) : 1, v = E.venuesFor(lv).pop(), K = looks(v), me = myCard(); ui.venue = v;
    if (!open(K.room)) return;
    var bot = BOTS[ui.difficulty] || BOTS.medium;
    ui.people = [me, ui.mode === 'cpu' ? { name: bot.name, avatar: bot.avatar, tag: cap(ui.difficulty), cue: { id: 'mainframe', stats: STD } } : { name: 'Player 2', avatar: 'p5', cue: { id: 'canteen', stats: STD } }];
    root.setAttribute('data-kind', 'local'); root.setAttribute('data-mode', ui.mode); chatBtn.classList.add('is-off'); ui.balls = K.balls;
    // your own cue's stats count in practice; against the computer or a friend both sides play the house standard
    var st = ui.mode === 'practice' ? me.cue.stats : STD;
    call('newGame', { mode: ui.mode, difficulty: ui.difficulty, game: ui.game, players: ui.mode === 'cpu' ? [{ name: 'You' }, { name: bot.name }] : ui.mode === 'local' ? [{ name: me.name === 'You' ? 'Player 1' : me.name }, { name: 'Player 2' }] : [{ name: 'You' }, { name: 'You' }],
      guide: prefs.guide, shotClock: prefs.clock, breaker: ui.mode === 'practice' ? 0 : ui.breaker, cues: [ui.people[0].cue.id, ui.people[1].cue.id], stats: [st, STD], look: { table: K.table, cloth: K.cloth }, balls: K.balls });
    call('setClockPaused', false); plates(true); layout(true);
  }

  /* coin matches: online or against a house player */
  function startCoin(m) {
    var v = E.VENUE[m.venue], K = looks(v), opp = m.players[1 - m.seat];
    ui.kind = 'coin'; ui.mode = 'remote'; ui.game = m.game; ui.seat = m.seat; ui.venue = v; ui.people = m.players; ui.match = m; ui.balls = K.balls; ui.clock = null;
    if (!open(K.room)) return;
    root.setAttribute('data-kind', 'coin'); root.setAttribute('data-mode', 'remote'); chatBtn.classList.remove('is-off'); netState(B.conn);
    var foe = /^you$/i.test(opp.name) ? opp.name + ' (guest)' : opp.name, names = []; names[m.seat] = { name: 'You' }; names[1 - m.seat] = { name: foe };
    call('startRemote', { seat: m.seat, game: m.game, names: names, state: m.state, clock: m.clock, left: m.left, wait: m.wait, resumed: m.resumed, cues: m.players.map(function (p) { return p.cue.id; }), stats: m.players.map(function (p) { return p.cue.stats; }), look: { table: K.table, cloth: K.cloth }, ballSet: K.balls });
    plates(true); layout(true);
  }

  /* ---------- engine events ---------- */
  function onState(st) {
    var prev = S; S = st; if (!ui.open) return;
    if (st.phase !== 'pulling' && st.phase !== 'cpuThinking' && ui.live != null) { ui.live = null; paintPull(); }
    if (st.shots > 0 && !prefs.shotSeen && prev && myTurn(prev) && ui.open) { prefs.shotSeen = 1; savePrefs(); }
    root.setAttribute('data-phase', st.phase); root.classList.toggle('is-mine', myTurn(st) && st.phase !== 'gameOver');
    plates(); renderTurn(); renderHint(); renderCall(); syncPull();
    if (st.phase === 'gameOver' && prev && prev.phase !== 'gameOver') paintClock();
  }
  var lastToast = { text: '', at: 0 };
  function onMessage(m) { status(m.text, m.kind); var n = Date.now(); if (m.text === lastToast.text && n - lastToast.at < 1200) return; lastToast = { text: m.text, at: n }; if (/Call a pocket\.$/.test(m.text)) return; if (m.kind !== 'turn' || /over to|break/i.test(m.text)) toast(m.text, m.kind || 'info'); }
  function onFoul(f) { var p = $('.cp-plate-' + plateOf(f.by === 1 ? 1 : 0)); if (p && !calm()) { p.classList.remove('is-fouled'); void p.offsetWidth; p.classList.add('is-fouled'); } }
  function onPot(p) { setTimeout(function () { $all('.cp-plate .cp-ball[data-n="' + p.ball + '"]').forEach(function (b) { b.classList.remove('is-popping'); void b.offsetWidth; b.classList.add('is-popping'); }); }, 30); }
  function onGameOver(g) { ui.over = g; if (ui.kind === 'local' && ui.mode !== 'practice') ui.score[g.winner]++; clearTimeout(ui.overT); ui.overT = setTimeout(function () { if (ui.kind === 'local' || ui.end) showOver(); }, calm() ? 400 : 1300); if (ui.kind === 'coin' && ui.end) return; if (ui.kind === 'coin') ui.overT2 = setTimeout(function () { if (ui.open && !ui.end) netState(B.conn === 'open' || B.mode === 'guest' ? 'result' : B.conn); }, 4000); }

  /* ---------- player plates ---------- */
  function ballHTML(n, cls) { return '<span class="cp-ball' + (n > 8 ? ' is-stripe' : '') + (cls ? ' ' + cls : '') + '" data-n="' + n + '" style="--c:' + window.CornerPocket.ballColor(n, ui.balls) + '" role="img" aria-label="' + n + ' ball"></span>'; }
  var sig = '';
  function plates(force) {
    var st = S; if (!st) return;
    var k = JSON.stringify([ui.kind, ui.mode, st.turn, st.phase === 'gameOver', st.winner, st.players, st.ballsOnTable, st.lowest, st.shots, ui.people[0] && ui.people[0].name, ui.people[1] && ui.people[1].name, ui.score]);
    if (!force && k === sig) return; sig = k;
    for (var i = 0; i < 2; i++) {
      var box = $('.cp-plate-' + plateOf(i)), who = ui.people[i], p = st.players[i], right = plateOf(i) === 1, practice = ui.mode === 'practice';
      if (practice && i === 1) { box.hidden = true; continue; } box.hidden = false; if (!who) continue;
      var active = st.phase !== 'gameOver' && (practice || st.turn === i), balls = '', sub = '', n, on = function (b) { return st.ballsOnTable.indexOf(b) >= 0; };
      if (practice) { for (n = 1; n <= (st.game === '9ball' ? 9 : 15); n++) balls += ballHTML(n, on(n) ? '' : 'is-potted'); sub = 'Practice &middot; ' + st.shots + (st.shots === 1 ? ' shot' : ' shots'); }
      else if (st.game === '9ball') { var got = (p.potted || []).slice().sort(function (a, b) { return a - b; }); for (n = 0; n < Math.max(7, got.length); n++) balls += got[n] ? ballHTML(got[n]) : '<span class="cp-slot"></span>'; sub = active && st.lowest ? 'On the ' + st.lowest : got.length ? got.length + ' potted' : '9-ball'; }
      else {
        sub = p.group ? cap(p.group) : 'Open table'; var left = 0;
        if (p.group) (p.group === 'solids' ? [1, 2, 3, 4, 5, 6, 7] : [9, 10, 11, 12, 13, 14, 15]).forEach(function (b) { if (on(b)) left++; balls += ballHTML(b, on(b) ? '' : 'is-potted'); });
        else for (n = 0; n < 7; n++) balls += '<span class="cp-slot"></span>';
        balls += ballHTML(8, p.group && !left ? 'is-live' : 'is-locked');
      }
      var tag = who.bot ? '<span class="cp-tag" title="Run by the game, not a person">House</span>' : who.tag ? '<span class="cp-tag">' + esc(who.tag) + '</span>' : '';
      box.className = 'cp-plate cp-plate-' + plateOf(i) + (active ? ' is-active' : '') + (st.phase === 'gameOver' && st.winner === i ? ' is-winner' : '') + (box.classList.contains('is-timed') && active ? ' is-timed' : '') + (box.classList.contains('is-hurry') && active ? ' is-hurry' : '');
      box.innerHTML = '<div class="cp-av"><span class="cp-clock"></span><span class="cp-av-disc">' + avatar(who.avatar) + '</span><span class="cp-clock-num" aria-hidden="true"></span>' + (who.level ? '<span class="cp-lv" title="Level ' + who.level + '">' + who.level + '</span>' : '') + '</div>' +
        '<div class="cp-who"><div class="cp-name"><span>' + esc(who.name) + '</span>' + tag + '</div><div class="cp-sub">' + sub + '</div><div class="cp-tray">' + balls + '</div></div><div class="cp-bubble" hidden></div>';
      box.setAttribute('aria-label', who.name + (active ? ', at the table' : '')); if (right) box.setAttribute('data-side', 'right');
    }
    paintClock(); renderPot();
  }
  function renderPot() {
    var v = ui.venue, h = ''; if (!v) return;
    if (ui.kind === 'coin' && !ui.match.friendly && !ui.match.free) h = '<span class="cp-pot-v">' + jewel('coin', 24) + '<b>' + E.fmt(v.pot) + '</b></span><span class="cp-pot-n">' + esc(v.name) + '</span>';
    else if (ui.kind === 'coin') h = '<span class="cp-pot-v"><b>' + (ui.match.free ? esc(ui.match.label || 'Knockout') : 'Friendly') + '</b></span><span class="cp-pot-n">' + esc(v.name) + '</span>';
    else h = '<span class="cp-pot-v"><b>' + (ui.mode === 'practice' ? 'Practice' : ui.score[0] + ' - ' + ui.score[1]) + '</b></span><span class="cp-pot-n">' + (ui.mode === 'cpu' ? 'Free play' : ui.mode === 'local' ? 'Two players' : 'No clock, no stakes') + '</span>';
    var box = $('.cp-pot'); if (box.innerHTML !== h) box.innerHTML = h;
  }
  function renderTurn() {
    var st = S, t = '', i = st.turn, mine = myTurn(), who = ui.people[i] ? ui.people[i].name : '', you = mine && ui.mode !== 'local';
    switch (st.phase) {
      case 'cpuThinking': case 'watching': t = who + (st.cueMove === 'anywhere' ? ' has ball in hand' : st.isBreak ? ' is breaking' : ' is lining up'); break;
      case 'moving': t = ''; break; case 'waiting': t = 'One moment'; break;
      case 'ballInHand': t = you ? 'Place the cue ball' : who + ': ball in hand'; break; case 'callPocket': t = 'Call the 8'; break;
      case 'gameOver': t = ''; break;
      default: t = you ? (st.isBreak ? 'Your break' : 'Your shot') : who + (st.isBreak ? ' to break' : ' to shoot');
    }
    if (ui.mode === 'practice') t = st.phase === 'ballInHand' ? 'Place the cue ball' : '';
    var box = $('.cp-turn'); if (box.textContent !== t) box.textContent = t;
  }
  function paintClock() {
    var c = ui.clock; for (var i = 0; i < 2; i++) {
      var b = $('.cp-plate-' + plateOf(i)), on = !!c && !c.off && c.total > 0 && c.turn === i && !c.cpu && S && S.phase !== 'gameOver' && ui.mode !== 'practice';
      b.classList.toggle('is-timed', on); b.classList.toggle('is-hurry', on && c.left <= 8); b.style.setProperty('--t', on ? String(clamp(c.left / c.total, 0, 1)) : '1');
      var n = $('.cp-clock-num', b); if (n) n.textContent = on && c.left <= 8 ? String(Math.ceil(c.left)) : '';
    }
  }
  function renderHint() {
    var st = S, h = '';
    if (myTurn() && st.phase === 'ballInHand') h = st.cueMove === 'kitchen' ? 'Drop the cue ball anywhere behind the line.' : 'Ball in hand: put the cue ball anywhere clear.';
    else if (myTurn() && st.phase === 'aiming' && !prefs.shotSeen) h = touch ? 'Drag on the table to aim. Pull the power bar down and let go to shoot.' : 'Move the mouse to aim. Pull the power bar down and let go to shoot.';
    else if (myTurn() && st.phase === 'aiming' && st.cueMove && !prefs.bihSeen) h = 'You can drag the cue ball to move it' + (st.cueMove === 'kitchen' ? ' behind the line.' : '.');
    root.classList.toggle('is-coach', !prefs.shotSeen && myTurn() && st.phase === 'aiming');
    if (st.phase === 'ballInHand') { prefs.bihSeen = 1; savePrefs(); }
    if (h) { hint.innerHTML = ICON.hand + '<span>' + h + '</span>'; hint.hidden = false; } else hint.hidden = true;
  }

  /* ---------- calling the 8 ---------- */
  var PK = ['Top left', 'Top middle', 'Top right', 'Bottom left', 'Bottom middle', 'Bottom right'];
  function renderCall(again) {
    var l = $('.cp-call'), show = S.phase === 'callPocket' && myTurn(); if (!show) { if (!l.hidden) hideLayer('.cp-call'); return; } if (!l.hidden && !again) return;
    var T = P.POCKETS; // one button over each real pocket
    function at(p) { return 'left:' + ((p.x + P.RAIL) / P.OW * 100).toFixed(2) + '%;top:' + ((p.y + P.RAIL) / P.OH * 100).toFixed(2) + '%'; }
    l.innerHTML = '<p class="cp-call-t">' + ballHTML(8) + ' Which pocket for the 8?</p>' + PK.map(function (n, i) { return '<button type="button" class="cp-pocket" data-pocket="' + i + '" aria-label="' + n + ' pocket" style="' + at(T[i]) + '"></button>'; }).join('');
    showLayer('.cp-call');
  }
  $('.cp-call').addEventListener('click', function (e) { var b = e.target.closest('[data-pocket]'); if (!b) return; hideLayer('.cp-call'); call('callPocket', Number(b.getAttribute('data-pocket'))); canvas.focus({ preventScroll: true }); });

  /* ---------- toasts, status, connection, chat ---------- */
  var KI = { foul: ICON.alert, pot: ICON.check, turn: ICON.arrow, win: ICON.trophy, lose: ICON.info, info: ICON.info };
  function toast(text, kind) {
    if (!KI[kind]) kind = 'info'; var t = el('div', 'cp-toast is-' + kind, KI[kind] + '<span>' + esc(text) + '</span>'); t._k = text.slice(0, 12); var old = toasts.lastChild; if (old && old._k === t._k) toasts.removeChild(old); toasts.appendChild(t); while (toasts.children.length > (stage.clientHeight < 420 ? 1 : 2)) toasts.removeChild(toasts.firstChild);
    var life = kind === 'foul' ? 4600 : 2600; setTimeout(function () { t.classList.add('is-leaving'); }, life); setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, life + 350);
  }
  function status(text, kind) { $('.cp-status-text').textContent = text || ''; $('.cp-status').setAttribute('data-kind', kind || 'info'); }
  var oppGone = 0, goneT = 0;
  function netState(c) {
    var t = ''; if (ui.kind === 'coin' && ui.open) {
      if (c === 'reconnecting' || c === 'closed' && B.mode === 'online') t = 'Connection lost. Reconnecting, your seat is held.'; else if (c === 'replaced') t = 'You opened the game somewhere else. This table is paused.'; else if (c === 'result') t = 'Waiting for the result...';
      else if (oppGone) t = ui.people[1 - ui.seat].name + ' lost connection. Waiting ' + Math.max(0, Math.ceil((oppGone - Date.now()) / 1000)) + 's before the match is yours.';
    }
    netBar.classList.toggle('is-opp', / lost connection\. /.test(t)); netBar.hidden = !t; if (t) netBar.textContent = t;
  }
  function bubble(plate, text) { var b = $('.cp-plate-' + plate + ' .cp-bubble'); if (!b) return; b.textContent = text; b.hidden = false; clearTimeout(b._t); b._t = setTimeout(function () { b.hidden = true; }, 3200); }
  chatPop.innerHTML = E.CHAT.map(function (c) { return '<button type="button" class="cp-phrase" data-chat="' + c.id + '">' + esc(c.text) + '</button>'; }).join('');
  chatPop.addEventListener('click', function (e) { var b = e.target.closest('[data-chat]'); if (!b) return; B.send({ t: 'chat', id: b.getAttribute('data-chat') }); closePops(); });
  chatBtn.addEventListener('click', function () { toggle(chatPop, chatBtn); });

  /* ---------- power: pull the bar down, let go to shoot, slide back up to change your mind ---------- */
  function paintPull() {
    var on = ui.live != null, p = on ? ui.live : 0, v = $('.cp-pull-val', bar); bar.style.setProperty('--p', p.toFixed(3)); bar.style.setProperty('--set', ui.slider.toFixed(3)); bar.classList.toggle('is-live', on);
    v.textContent = Math.round(p * 100) + '%'; bar.setAttribute('aria-valuenow', Math.round((on ? p : ui.slider) * 100)); bar.setAttribute('aria-valuetext', Math.round((on ? p : ui.slider) * 100) + '% power');
  }
  function setSlider(v) { ui.slider = clamp(v, 0.03, 1); call('setPower', ui.slider); paintPull(); }
  function canShoot() { return !!S && S.phase === 'aiming' && myTurn(); }
  function syncPull() { var ok = !!S && myTurn() && (S.phase === 'aiming' || S.phase === 'pulling'); bar.classList.toggle('is-off', !ok); dial.classList.toggle('is-off', !ok); if (grab && !ok) grab = null; }
  var grab = null;
  bar.addEventListener('pointerdown', function (e) { if (grab || !canShoot() || e.pointerType === 'mouse' && e.button) return; closePops(); if (!call('pull', 0)) return; grab = { id: e.pointerId, y: View.pt(e).y }; try { bar.setPointerCapture(e.pointerId); } catch (er) { /* the finger has gone */ } e.preventDefault(); });
  bar.addEventListener('pointermove', function (e) { if (!grab || e.pointerId !== grab.id) return; call('pull', (View.pt(e).y - grab.y) / Math.max(80, bar.clientHeight * 0.76)); });
  bar.addEventListener('pointerup', function (e) { if (!grab || e.pointerId !== grab.id) return; grab = null; call('release'); canvas.focus({ preventScroll: true }); });
  bar.addEventListener('pointercancel', function (e) { if (!grab || e.pointerId !== grab.id) return; grab = null; call('pull', null); });
  bar.addEventListener('keydown', function (e) { var d = { ArrowUp: -0.05, ArrowLeft: -0.05, ArrowDown: 0.05, ArrowRight: 0.05, PageUp: -0.2, PageDown: 0.2 }[e.key]; if (d) setSlider(ui.slider + d); else if (e.key === 'Enter' || e.key === ' ') { if (canShoot()) call('shoot'); } else return; e.preventDefault(); e.stopPropagation(); });

  /* ---------- fine aim: a thumbwheel, a twentieth of a degree for every pixel ---------- */
  var roll = null, rolled = 0;
  function turnDial(px) { if (!call('nudge', px * 0.05 * Math.PI / 180)) return; rolled += px; dial.style.setProperty('--r', rolled.toFixed(1) + 'px'); dial.setAttribute('aria-valuenow', Math.round(((rolled * 0.05) % 360 + 360) % 360)); }
  dial.addEventListener('pointerdown', function (e) { roll = { id: e.pointerId, y: View.pt(e).y }; try { dial.setPointerCapture(e.pointerId); } catch (er) { /* the finger has gone */ } e.preventDefault(); });
  dial.addEventListener('pointermove', function (e) { if (!roll || e.pointerId !== roll.id) return; var y = View.pt(e).y; if (y !== roll.y) turnDial(y - roll.y); roll.y = y; });
  ['pointerup', 'pointercancel'].forEach(function (t) { dial.addEventListener(t, function () { roll = null; }); });
  dial.addEventListener('wheel', function (e) { e.preventDefault(); turnDial(e.deltaY > 0 ? 2 : -2); }, { passive: false });
  dial.addEventListener('keydown', function (e) { var d = { ArrowUp: -2, ArrowLeft: -2, ArrowDown: 2, ArrowRight: 2, PageUp: -20, PageDown: 20 }[e.key]; if (!d) return; turnDial(d); e.preventDefault(); e.stopPropagation(); });

  function setSpin(x, y) {
    var r = Math.sqrt(x * x + y * y); if (r > 1) { x /= r; y /= r; } if (Math.abs(x) < 0.05 && Math.abs(y) < 0.05) x = y = 0;
    ui.spin = { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 }; call('setSpin', ui.spin.x, ui.spin.y);
    $all('.cp-spin-dot').forEach(function (d) { d.style.left = (50 + ui.spin.x * 36) + '%'; d.style.top = (50 - ui.spin.y * 36) + '%'; });
    var w = []; if (ui.spin.y > 0.1) w.push('top spin'); else if (ui.spin.y < -0.1) w.push('back spin'); if (ui.spin.x > 0.1) w.push('right side'); else if (ui.spin.x < -0.1) w.push('left side');
    var t = w.join(', ') || 'centre'; spinBtn.setAttribute('aria-label', 'Cue ball spin: ' + t); $('.cp-spin-word').textContent = cap(t); spinBtn.classList.toggle('is-set', w.length > 0);
  }
  spinBtn.addEventListener('click', function () { toggle(spinPop, spinBtn); (spinPop.hidden ? canvas : spinBig).focus({ preventScroll: true }); });
  function spinAt(e) { var r = View.rect(spinBig), q = View.pt(e); setSpin(((q.x - r.left) / r.width - 0.5) / 0.36, -((q.y - r.top) / r.height - 0.5) / 0.36); }
  spinBig.addEventListener('pointerdown', function (e) { spinBig.setPointerCapture(e.pointerId); spinAt(e); e.preventDefault(); spinBig.focus({ preventScroll: true }); });
  spinBig.addEventListener('pointermove', function (e) { if (e.buttons || e.pointerType !== 'mouse' && e.pressure) spinAt(e); });
  spinBig.addEventListener('dblclick', function () { setSpin(0, 0); });
  spinBig.addEventListener('keydown', function (e) { var d = 0.2, k = e.key, m = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] }[k]; if (m) setSpin(ui.spin.x + m[0], ui.spin.y + m[1]); else if (k === '0' || k === 'Home') setSpin(0, 0); else if (k === 'Enter' || k === ' ') { closePops(); canvas.focus({ preventScroll: true }); } else return; e.preventDefault(); e.stopPropagation(); });
  $('[data-spin-reset]').addEventListener('click', function () { setSpin(0, 0); });

  /* ---------- menu ---------- */
  var GI = { full: 'Full', standard: 'Standard', pro: 'Short' };
  function choice(title, attr, list, cur, name) { return '<div class="cp-set"><p class="cp-pop-k">' + title + '</p><div class="cp-seg" role="radiogroup" aria-label="' + title + '">' + list.map(function (v) { return '<button type="button" role="radio" aria-checked="' + (v === cur) + '" data-' + attr + '="' + v + '">' + name(v) + '</button>'; }).join('') + '</div></div>'; }
  function renderMenu() {
    var coin = ui.kind === 'coin', live = busy(), mode = screenMode();
    menuPop.innerHTML = '<div class="cp-row"><button type="button" class="cp-btn" data-m="sound">' + (prefs.sound ? ICON.volume + 'Sound on' : ICON.mute + 'Sound off') + '</button>' + (mode === 'app' ? '' : '<button type="button" class="cp-btn" data-m="fs">' + (mode === 'full' ? ICON.shrink + 'Exit full screen' : ICON.expand + 'Full screen') + '</button>') + '</div>' +
      '<div class="cp-sets">' + choice('Aim line', 'guide', GUIDES.filter(function (g) { return !coin || g !== 'full'; }), coin && prefs.guide === 'full' ? 'standard' : prefs.guide, function (g) { return GI[g]; }) + choice('Power bar side', 'power', ['left', 'right'], prefs.power, cap) +
      (coin || ui.mode === 'practice' ? '' : choice('Shot clock', 'clock', CLOCKS, prefs.clock, function (c) { return c || 'Off'; })) + '</div>' +
      '<div class="cp-list">' + (coin ? '' : '<button type="button" class="cp-btn" data-m="rack">' + ICON.rack + 'New rack</button>') + '<button type="button" class="cp-btn" data-m="help">' + ICON.help + 'How to play</button><button type="button" class="cp-btn is-warn" data-m="leave">' + ICON.exit + (coin && live ? 'Concede and leave' : 'Back to the lobby') + '</button></div>';
  }
  menuBtn.addEventListener('click', function () { if (menuPop.hidden) renderMenu(); toggle(menuPop, menuBtn); });
  menuPop.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return; var m = b.getAttribute('data-m'), g = b.getAttribute('data-guide'), c = b.getAttribute('data-clock'), w = b.getAttribute('data-power');
    function again(k, v) { renderMenu(); var n = $('[data-' + k + '="' + v + '"]', menuPop); if (n) n.focus({ preventScroll: true }); }
    if (w) { prefs.power = w; root.setAttribute('data-power', w); savePrefs(); return again('power', w); }
    if (g) { prefs.guide = g; call('setGuide', g); savePrefs(); return again('guide', g); } if (c !== null) { prefs.clock = Number(c); call('setShotClock', prefs.clock); savePrefs(); return again('clock', c); }
    if (m === 'sound') { sound(); return again('m', m); } closePops(); if (m === 'fs') fullscreen(); else if (m === 'help') help(); else if (m === 'rack') newRack(); else if (m === 'leave') askLeave();
  });
  function sound() { prefs.sound = !prefs.sound; savePrefs(); call('setSound', prefs.sound); }
  function newRack() { if (ui.kind === 'coin') return; var go = function () { startLocal(Object.assign({}, ui.last, { again: true })); }; if (busy()) confirmBox('Start a new rack?', 'This one will be scrapped.', 'New rack', 'Keep playing', go); else go(); }
  function askLeave() {
    if (!busy()) return leave();
    if (ui.kind === 'coin') { var m = ui.match; confirmBox('Concede this match?', m.friendly ? 'It counts as a loss for you in this friendly.' : m.free ? 'You will be out of the tournament.' : 'Your ' + E.fmt(ui.venue.stake) + ' coin stake goes to ' + ui.people[1 - ui.seat].name + ', and leaving costs more XP than losing.', 'Concede', 'Keep playing', function () { ui.leaving = true; B.send({ t: 'resign' }); }); }
    else confirmBox('Leave this rack?', 'Free play is not saved.', 'Leave', 'Keep playing', leave);
  }

  /* ---------- pop-overs and layers ---------- */
  var popEl = null, popOwner = null;
  function toggle(p, o) { if (popEl === p) return closePops(); closePops(); p.hidden = false; popEl = p; popOwner = o; o.setAttribute('aria-expanded', 'true'); var f = p !== spinPop && $('button', p); if (f) f.focus({ preventScroll: true }); }
  function closePops() { if (popEl) popEl.hidden = true; if (popOwner) popOwner.setAttribute('aria-expanded', 'false'); popEl = popOwner = null; }
  document.addEventListener('pointerdown', function (e) { if (popEl && !popEl.contains(e.target) && !popOwner.contains(e.target)) closePops(); }, true);
  var lastFocus = null;
  function showLayer(s) { var l = $(s); l.hidden = false; requestAnimationFrame(function () { l.classList.add('is-open'); }); syncPause(); }
  function hideLayer(s) { var l = $(s); l.classList.remove('is-open'); l.hidden = true; syncPause(); }
  function modal() { var o = ['.cp-confirm', '.cp-help', '.cp-over']; for (var i = 0; i < 3; i++) if (!$(o[i]).hidden) return o[i]; return null; }
  function syncPause() { call('setClockPaused', !!modal() || document.hidden); }
  document.addEventListener('visibilitychange', syncPause);
  function openModal(s) { lastFocus = document.activeElement; showLayer(s); var f = $(s + ' [data-autofocus]') || $(s + ' button'); if (f) f.focus({ preventScroll: true }); }
  function closeModal(s) { hideLayer(s); if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true }); lastFocus = null; }
  var confirmCb = null;
  function confirmBox(title, body, ok, no, cb) { confirmCb = cb; $('.cp-confirm').innerHTML = '<div class="cp-sheet is-small" role="alertdialog" aria-modal="true" aria-labelledby="cp-cf-t"><h3 id="cp-cf-t">' + esc(title) + '</h3><p>' + esc(body) + '</p><div class="cp-actions"><button type="button" class="cp-btn" data-cf="no" data-autofocus>' + esc(no) + '</button><button type="button" class="cp-btn is-warn" data-cf="yes">' + esc(ok) + '</button></div></div>'; openModal('.cp-confirm'); }
  $('.cp-confirm').addEventListener('click', function (e) { var b = e.target.closest('[data-cf]'); if (!b && e.target !== e.currentTarget) return; var cb = confirmCb; confirmCb = null; closeModal('.cp-confirm'); if (b && b.getAttribute('data-cf') === 'yes' && cb) cb(); });
  function kbd(k) { return '<kbd>' + k + '</kbd>'; }
  $('.cp-help').innerHTML = '<div class="cp-sheet is-wide" role="dialog" aria-modal="true" aria-labelledby="cp-h-t"><button type="button" class="cp-key cp-x" data-close aria-label="Close">' + ICON.close + '</button><h3 id="cp-h-t">How to play</h3><div class="cp-help-grid">' +
    '<section><h4>Shooting</h4><ul><li><b>Aim</b> by moving the mouse. The ring shows where the cue ball will meet its target.</li><li><b>Pull the power bar down</b> and <b>let go</b> to shoot. Slide it back to the top to change your mind.</li><li>With a mouse you can also hold on the table and pull back.</li><li>On a phone, tap to point the cue and drag to turn it. A slow drag is a fine one.</li><li>The <b>ridged wheel</b> beside the table is for very fine aim.</li><li>Tap the white ball to add spin. The bright green line shows where the cue ball goes.</li></ul></section>' +
    '<section><h4>8-ball</h4><ul><li>Break from behind the line. Pot one or send four balls to a cushion.</li><li>Your first legal pot after the break decides solids or stripes.</li><li>Hit your own group first, then pot or reach a cushion.</li><li>Clear your group, call a pocket, sink the 8. Early or in the wrong pocket loses.</li></ul><h4>9-ball</h4><ul><li>Always hit the lowest number first. Any legal pot keeps you shooting.</li><li>Whoever sinks the 9 on a legal shot wins.</li></ul></section>' +
    '<section><h4>Fouls</h4><ul><li>A foul, or running out of time, gives the other player ball in hand.</li><li>Three time-outs in a row and you forfeit.</li></ul><h4>Keys</h4><dl><dt>' + kbd('&larr;') + kbd('&rarr;') + '</dt><dd>Aim</dd><dt>' + kbd('&uarr;') + kbd('&darr;') + '</dt><dd>Fine aim</dd><dt>' + kbd('Space') + '</dt><dd>Shoot</dd><dt>' + kbd('B') + '</dt><dd>Pick up the cue ball</dd><dt>' + kbd('M') + '</dt><dd>Sound</dd><dt>' + kbd('F') + '</dt><dd>Full screen</dd></dl></section></div><div class="cp-actions"><button type="button" class="cp-btn is-cta" data-close data-autofocus>Got it</button></div></div>';
  $('.cp-help').addEventListener('click', function (e) { if (e.target === e.currentTarget || e.target.closest('[data-close]')) closeModal('.cp-help'); });
  function help() { closePops(); openModal('.cp-help'); }

  /* ---------- results ---------- */
  // the heading already says who won
  function reasonOf(o) { var t = String(o.reason || ''), n = S && S.players[o.winner] ? S.players[o.winner].name : ''; ['s!', '!', 's.', '.'].some(function (x) { var k = n + ' win' + x; if (t.slice(-k.length) !== k) return false; t = t.slice(0, -k.length).trim(); return true; }); return t; }
  function showOver() {
    if (ui.shown || !ui.open) return; if (ui.leaving && ui.end) { ui.leaving = false; ui.shown = true; B.send({ t: 'rematch', on: false }); return leave(); }
    ui.shown = true; netState('open'); netBar.hidden = true;
    var o = ui.over || {}, coin = ui.kind === 'coin', e = ui.end, won, title, kick, body = '', win, acts;
    if (coin) {
      win = e.result.winner === ui.seat; won = win; var m = ui.match, st = e.settle || {}, foe = ui.people[1 - ui.seat];
      title = win ? 'You win' : foe.name + ' wins'; kick = m.friendly ? 'Friendly' : m.label || ui.venue.name;
      if (!m.friendly) {
        if (!m.free) body += '<div class="cp-coins ' + (win ? 'is-up' : 'is-down') + '">' + jewel('coin', 34) + '<b data-count="' + (win ? ui.venue.pot : -ui.venue.stake) + '">' + (win ? '+0' : sign(-ui.venue.stake)) + '</b></div>';
        body += xpBox(st);
      }
      acts = '<button type="button" class="cp-btn' + (m.free ? ' is-cta' : '') + '" data-o="lobby">' + (m.free ? 'See the bracket' : 'Lobby') + '</button>' + (m.free ? '' : e.canRematch && !foe.bot ? '<button type="button" class="cp-btn is-cta" data-o="rematch" data-autofocus>Rematch</button>' : '') + (m.free || m.friendly ? '' : '<button type="button" class="cp-btn' + (foe.bot || !e.canRematch ? ' is-cta" data-autofocus' : '"') + ' data-o="again">Play again</button>');
    } else {
      var pr = ui.mode === 'practice'; win = pr || ui.mode === 'local' || o.winner === 0; title = pr ? 'Table cleared' : ui.mode === 'cpu' ? (o.winner === 0 ? 'You win' : BOTS[ui.difficulty].name + ' wins') : ui.people[o.winner].name + ' wins'; kick = pr ? 'Practice' : 'Free play';
      if (!pr) body = '<p class="cp-tally">' + esc(ui.people[0].name) + ' <b>' + ui.score[0] + '</b> &ndash; <b>' + ui.score[1] + '</b> ' + esc(ui.people[1].name) + '</p>';
      acts = '<button type="button" class="cp-btn" data-o="lobby">Lobby</button><button type="button" class="cp-btn is-cta" data-o="rack" data-autofocus>' + (pr ? 'Rack again' : 'Next rack') + '</button>';
    }
    var face = coin ? ui.people[e.result.winner] : ui.people[ui.mode === 'practice' ? 0 : o.winner];
    $('.cp-over').innerHTML = '<div class="cp-sheet cp-result' + (win ? ' is-win' : '') + '" role="dialog" aria-modal="true" aria-labelledby="cp-o-t"><div class="cp-res-av">' + avatar(face.avatar) + '</div><p class="cp-kick">' + esc(kick) + '</p><h3 id="cp-o-t">' + esc(title) + '</h3><p class="cp-why">' + esc(reasonOf(o)) + '</p>' + body + '<p class="cp-re" role="status" hidden></p><div class="cp-actions">' + acts + '</div></div>';
    openModal('.cp-over'); animateResult(); if (win) burst();
  }
  function xpBox(st) {
    var x = st.xp; if (!x) return ''; var a = E.levelInfo(x.before), b = E.levelInfo(x.after), up = b.level > a.level, held = x.total < 0 && x.after - x.before !== x.total;
    return '<div class="cp-xpbox"><ul>' + x.lines.map(function (l) { return '<li><span>' + esc(l[0]) + '</span><b class="' + (l[1] < 0 ? 'is-neg' : '') + '">' + sign(l[1]) + '</b></li>'; }).join('') + '<li class="is-sum"><span>XP</span><b class="' + (x.total < 0 ? 'is-neg' : '') + '">' + sign(x.after - x.before) + '</b></li></ul>' +
      '<div class="cp-xpbar" data-from="' + (up ? 0 : a.pct) + '" data-to="' + b.pct + '"><span class="cp-lv">' + b.level + '</span><i><em style="width:' + ((up ? 0 : a.pct) * 100).toFixed(1) + '%"></em></i><small>' + (b.max ? 'Top level' : E.fmt(b.toNext) + ' to go') + '</small></div>' +
      (up ? '<p class="cp-up">Level up: ' + b.level + (b.title !== a.title ? ', ' + esc(b.title) : '') + '</p>' : held ? '<p class="cp-held">You never drop below the start of a level.</p>' : '') +
      '<div class="cp-marks"><span>Rating <b class="' + (st.rating < 0 ? 'is-neg' : '') + '">' + sign(st.rating) + '</b></span><span>League <b>' + sign(st.points) + '</b></span></div></div>';
  }
  function animateResult() {
    var c = $('.cp-over [data-count]'), bar = $('.cp-over .cp-xpbar'); if (bar) setTimeout(function () { $('em', bar).style.width = (Number(bar.getAttribute('data-to')) * 100).toFixed(1) + '%'; }, 350);
    if (!c) return; var to = Number(c.getAttribute('data-count')); if (to < 0 || calm()) { c.textContent = sign(to); return; } var t0 = performance.now(); (function f(t) { var k = clamp((t - t0) / 900, 0, 1); c.textContent = sign(Math.round(to * (1 - Math.pow(1 - k, 3)))); if (k < 1 && document.contains(c)) requestAnimationFrame(f); })(t0);
  }
  $('.cp-over').addEventListener('click', function (e) {
    var b = e.target.closest('[data-o]'); if (!b) return; var a = b.getAttribute('data-o');
    if (a === 'lobby') { B.send({ t: 'rematch', on: false }); leave(); } else if (a === 'rack') { ui.breaker = 1 - ui.breaker; startLocal(Object.assign({}, ui.last, { again: true })); }
    else if (a === 'rematch') { b.disabled = true; B.send({ t: 'rematch', on: true }); re('Asked for a rematch. Waiting for ' + ui.people[1 - ui.seat].name + '.'); }
    else if (a === 'again') { var v = ui.venue, g = ui.game, bot = ui.people[1 - ui.seat].bot; if (B.profile.coins < v.stake) return re('You need ' + E.fmt(v.stake) + ' coins to sit here again.'); if (bot) { b.disabled = true; B.house(v.id, g); } else { leave(); shell('find', v.id, g); } }
  });
  function re(t) { var p = $('.cp-re'); if (p) { p.textContent = t; p.hidden = !t; } }

  /* ---------- confetti ---------- */
  var cRaf = 0;
  function stopConfetti() { cancelAnimationFrame(cRaf); cRaf = 0; confetti.getContext('2d').clearRect(0, 0, confetti.width, confetti.height); }
  function burst() {
    if (calm()) return; stopConfetti(); var d = Math.min(window.devicePixelRatio || 1, 2), w = app.clientWidth, h = app.clientHeight, c = confetti.getContext('2d'); confetti.width = w * d; confetti.height = h * d; c.setTransform(d, 0, 0, d, 0, 0);
    var col = ['#ffd15c', '#ff5e4d', '#ee2a7b', '#45f0d3', '#1592ff', '#ffffff'], ps = [], i; for (i = 0; i < 150; i++) ps.push({ x: i % 2 ? w * 0.08 : w * 0.92, y: h * 0.8, vx: (i % 2 ? 1 : -1) * (3 + Math.random() * 9), vy: -(9 + Math.random() * 11), r: 3 + Math.random() * 4, a: Math.random() * 6, v: (Math.random() - 0.5) * 0.4, c: col[i % 6] });
    var t0 = performance.now(), last = t0; (function f(t) { var k = Math.min(3, (t - last) / 16.7); last = t; c.clearRect(0, 0, w, h); ps.forEach(function (p) { p.vy += 0.26 * k; p.vx *= Math.pow(0.99, k); p.x += p.vx * k; p.y += p.vy * k; p.a += p.v * k; c.save(); c.translate(p.x, p.y); c.rotate(p.a); c.globalAlpha = Math.max(0, 1 - (t - t0) / 3400); c.fillStyle = p.c; c.fillRect(-p.r, -p.r * 0.45 * Math.abs(Math.cos(p.a * 2)), p.r * 2, p.r * 0.9); c.restore(); }); if (t - t0 < 3400) cRaf = requestAnimationFrame(f); else stopConfetti(); })(t0);
  }

  /* ---------- full screen, keys, layout ---------- */
  // 'app': opened from the Home Screen, already full screen. 'full': the browser's own full screen is on. 'can': it could be. 'no': iPhones, where no website may do it
  function screenMode() {
    var d = document, e = d.documentElement; if (d.fullscreenElement || d.webkitFullscreenElement) return 'full';
    try { if (window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: fullscreen)').matches && touch) return 'app'; } catch (er) { /* ignore */ }
    return e.requestFullscreen || e.webkitRequestFullscreen ? 'can' : 'no';
  }
  function fullscreen() {
    var m = screenMode(), d = document, e = d.documentElement, r; if (m === 'app') return; if (m === 'no') return homeHelp();
    try { r = m === 'full' ? (d.exitFullscreen || d.webkitExitFullscreen).call(d) : (e.requestFullscreen || e.webkitRequestFullscreen).call(e); if (r && r.catch) r.catch(homeHelp); if (m === 'can' && touch && r && r.then) r.then(function () { var o = window.screen && window.screen.orientation; if (o && o.lock) return o.lock('landscape'); }).catch(function () { /* the page turns itself instead */ }); } catch (er) { homeHelp(); }
  }
  // an iPhone then keeps the address as it is, which is what carries a guest's progress over (see moveOut in backend.js)
  if (screenMode() === 'no') { var mf = document.querySelector('link[rel="manifest"]'); if (mf) mf.remove(); }
  /* how to get rid of the browser bars where a website is not allowed to: add the game to the Home Screen */
  var home = null, homeBack = null;
  function homeHelp() {
    if (home) return; var guest = B && B.mode === 'guest', share = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3.5M8 7l4-4 4 4M7 10.5H5.5v10h13v-10H17"/></svg>', add = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/></svg>';
    homeBack = document.activeElement; home = el('div', 'cp-home');
    home.innerHTML = '<div class="cp-home__box" role="dialog" aria-modal="true" aria-labelledby="cp-home-t"><img src="icons/icon-180.png" alt="" width="84" height="84"><h2 id="cp-home-t">Play full screen</h2><p>Your phone does not let websites hide its bars. Add Corner Pocket to your Home Screen and it opens full screen, like an app.</p>' +
      '<ol><li>' + share + '<span>Tap <b>Share</b> in your browser. It may be inside the <b>&hellip;</b> menu.</span></li><li>' + add + '<span>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</span></li><li><img src="icons/icon-180.png" alt="" width="26" height="26"><span>Open Corner Pocket from its new icon and hold your phone sideways.</span></li></ol>' +
      '<p class="cp-home__n">' + (busy() && ui.kind === 'coin' ? 'Finish this match first, then open this again' + (guest ? ' so your coins and level come along.' : '.') : guest ? 'Your coins and level come along if you add it while this message is open. After that the two copies are separate.' : 'You will be asked to sign in once.') + '</p><button type="button">Got it</button></div>';
    document.body.appendChild(home); View.up('home', true); if (guest && !busy()) B.moveOut(true);
    home.addEventListener('click', function (e) { if (e.target === home || e.target.closest('button')) homeDone(); });
    home.addEventListener('keydown', function (e) { if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); if (e.key === 'Escape') homeDone(); } e.stopPropagation(); }); $('button', home).focus({ preventScroll: true });
  }
  function homeDone() { if (!home) return; home.remove(); home = null; View.up('home', false); if (B && B.moveOut) B.moveOut(false); if (homeBack && document.contains(homeBack)) homeBack.focus({ preventScroll: true }); }
  document.addEventListener('keydown', function (e) {
    if (!ui.open) return; var tag = e.target && e.target.tagName; if (tag === 'INPUT' || tag === 'TEXTAREA' || e.ctrlKey || e.metaKey || e.altKey) return; var m = modal(), k = e.key;
    if (k === 'Escape') { if (popEl) { var o = popOwner; closePops(); o.focus(); } else if (m === '.cp-help' || m === '.cp-confirm') closeModal(m); else return; e.preventDefault(); return; }
    if (k === 'Tab' && m) { var f = $all(m + ' button:not([disabled])').filter(function (n) { return n.offsetParent; }), a = document.activeElement; if (f.length) { if (e.shiftKey && a === f[0]) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0].focus(); } } return; }
    if (m) return; if (k === 'm' || k === 'M') sound(); else if (k === 'f' || k === 'F') fullscreen(); else if (k === 'h' || k === 'H' || k === '?') help(); else if ((k === 'n' || k === 'N') && ui.kind === 'local') newRack(); else return; e.preventDefault();
  });
  app.addEventListener('keydown', function (e) { var t = e.target; if ((e.key === ' ' || e.key === 'Enter') && t !== canvas && t.tagName === 'BUTTON') e.stopPropagation(); });
  var lay = '';
  function layout(force) {
    if (!ui.open) return; var a = window.CornerPocket.ASPECT, w = stage.clientWidth, h = stage.clientHeight; if (w < 40 || h < 40) return;
    var side = clamp(w * 0.082, 50, 112), long = Math.floor(Math.min(w - side * 2, h * a, 2100)), short = Math.round(long / a), W = root.clientWidth, H = root.clientHeight, k = [long, W, H, w, h, View.side].join('x'); if (!force && k === lay) return; lay = k;
    root.style.setProperty('--tw', long + 'px'); root.style.setProperty('--th', short + 'px'); root.style.setProperty('--gut', Math.floor(Math.min((w - long) / 2, side * 1.18)) + 'px');
    var r = View.rect(root), t = View.rect(wrap); call('resize', { x: t.left - r.left, y: t.top - r.top, w: long }); if (S) renderCall(true);
  }
  var lr = 0; function queueLayout() { cancelAnimationFrame(lr); lr = requestAnimationFrame(function () { layout(); }); }
  if (window.ResizeObserver) new ResizeObserver(queueLayout).observe(stage); View.on(function () { closePops(); queueLayout(); });

  /* ---------- backend ---------- */
  if (B) {
    B.on('match', function (m) { oppGone = 0; startCoin(m); });
    B.on('play', function (m) {
      if (m.t === 'chat') { var c = E.CHAT.filter(function (x) { return x.id === m.id; })[0]; if (c) bubble(plateOf(m.by), c.text); return; }
      if (m.t === 'oppLeft') { oppGone = Date.now() + m.grace * 1000; clearInterval(goneT); goneT = setInterval(function () { netState(B.conn); if (!oppGone) clearInterval(goneT); }, 1000); return netState(B.conn); }
      if (m.t === 'oppBack') { oppGone = 0; return netState(B.conn); }
      call('fromServer', m);
    });
    B.on('matchEnd', function (m) { oppGone = 0; if (ui.kind !== 'coin' || !ui.open) return; ui.end = m; clearTimeout(ui.overT2); var left = (m.result.after || 0) * 1000 + 1600; if (S && S.phase === 'gameOver') { clearTimeout(ui.overT); ui.overT = setTimeout(showOver, ui.leaving ? 0 : 900); } else { clearTimeout(ui.overT); ui.overT = setTimeout(showOver, left + 2500); } });
    B.on('rematch', function (m) { if (!ui.shown) { if (m.state === 'off' && ui.end) ui.end.canRematch = false; return; } var n = ui.people[1 - ui.seat].name; re(m.state === 'offered' ? n + ' wants a rematch.' : m.state === 'off' ? n + ' has left the table.' : 'Waiting for ' + n + '.'); if (m.state === 'off') { var b = $('.cp-over [data-o="rematch"]'); if (b) b.disabled = true; } });
    B.on('conn', netState);
    B.on('error', function (m) { if (ui.open && ui.shown) { re({ coins: 'Not enough coins for another match here.', network: 'No connection right now.' }[m.error] || 'That did not work. Try from the lobby.'); $all('.cp-over button').forEach(function (b) { b.disabled = false; }); } });
    B.on('matchLost', function () { if (ui.open && ui.kind === 'coin' && !ui.end) { leave(); shell('toast', 'That match has already finished.', 'info'); } });
    B.on('signedOut', function () { if (ui.open) leave(); });
    window.addEventListener('beforeunload', function (e) { if (ui.kind === 'coin' && busy() && !ui.match.friendly) { e.preventDefault(); e.returnValue = ''; } });
  }
  setSpin(0, 0); paintPull(); app.hidden = true;
  /* The first table of a session makes the graphics chip compile everything it needs, which can take seconds.
     Do it on a small hidden table while the welcome screen is up, so sitting down is instant. */
  function warm() {
    if (game || ui.open) return; var K = looks(E.VENUES[0]), t = document.createElement('canvas'), k = 420 / P.OW; t.width = 480; t.height = 300; var c = t.getContext('2d'); c.setTransform(k, 0, 0, k, 30, 30);
    try { window.CornerPocketArt.paintTable(c, k, { table: K.table, cloth: K.cloth }); window.CornerPocketArt.paintCue(c, 30, 1650, 20, 46, k, K.cue); } catch (e) { /* only a warm-up */ }
    root.style.visibility = 'hidden'; app.style.zIndex = -1; app.hidden = false; engine(); call('pause', true);
    c = canvas.getContext('2d'); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(t, 0, 0, 2, 2); c.restore(); app.hidden = !ui.open; app.style.zIndex = ''; root.style.visibility = '';
  }
  var warmed = null;
  // resolves once the first real frame after the warm-up is on screen
  function ready() { return warmed || (warmed = new Promise(function (done) { setTimeout(function () { warm(); requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(done, 0); }); }); }, 60); })); }
  window.addEventListener('load', function () { setTimeout(ready, 350); });
  window.CornerPocketUI = { get game() { return game; }, get state() { return ui; }, startLocal: startLocal, warm: ready, fullscreen: fullscreen, screenMode: screenMode, help: help, leave: leave, get playing() { return ui.open; } };
})();
