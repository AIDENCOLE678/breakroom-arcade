/* Corner Pocket: game UI (HUD, player cards, avatars, power row, overlays).
 * Owned by the UI agent. Mounts inside #cp-app and drives window.CornerPocket.
 * Plain ES5-friendly JS, no build step, no external loads. */
(function () {
  'use strict';

  var app = document.getElementById('cp-app');
  if (!app) return;

  /* ------------------------------------------------------------------ */
  /* Small helpers                                                       */
  /* ------------------------------------------------------------------ */
  var STORE_KEY = 'cornerPocket.ui.v1';
  var reducedMotion = false;
  try { reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* ignore */ }

  function loadPrefs() {
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      return raw ? JSON.parse(raw) || {} : {};
    } catch (e) { return {}; }
  }
  function savePrefs() {
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify(prefs)); } catch (e) { /* storage blocked */ }
  }
  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }
  function $(sel, root) { return (root || app).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || app).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  var prefs = loadPrefs();
  prefs.names = prefs.names || {};
  prefs.avatars = prefs.avatars || {};
  var MODES = ['practice', 'cpu', 'local'];
  var DIFFS = ['easy', 'medium', 'hard'];
  var CUES = ['neon', 'solar', 'aurora', 'classic'];
  if (MODES.indexOf(prefs.mode) < 0) prefs.mode = 'practice';
  if (DIFFS.indexOf(prefs.difficulty) < 0) prefs.difficulty = 'medium';
  if (CUES.indexOf(prefs.cue) < 0) prefs.cue = 'neon';
  if (typeof prefs.sound !== 'boolean') prefs.sound = true;
  var GAMES = ['8ball', '9ball'], GUIDES = ['full', 'standard', 'pro'], CLOCKS = [0, 15, 30, 45, 60];
  if (GAMES.indexOf(prefs.game) < 0) prefs.game = '8ball';
  if (GUIDES.indexOf(prefs.guide) < 0) prefs.guide = 'standard';
  if (CLOCKS.indexOf(prefs.clock) < 0) prefs.clock = 45;

  /* local career stats + XP (this browser only) */
  var STATS_KEY = 'cornerPocket.stats.v1';
  function loadStats() {
    var s = {};
    try { s = JSON.parse(window.localStorage.getItem(STATS_KEY) || '{}') || {}; } catch (e) { s = {}; }
    var d = { xp: 0, played: 0, wins: 0, losses: 0, streak: 0, bestStreak: 0, pots: 0, fouls: 0, bestRun: 0, banks: 0, combos: 0,
      vs: { easy: [0, 0], medium: [0, 0], hard: [0, 0] }, nineWins: 0, breakNines: 0, bestClear: 0, clears: 0 };
    for (var k in d) if (!(k in s) || typeof s[k] !== typeof d[k]) s[k] = d[k];
    ['easy', 'medium', 'hard'].forEach(function (k) { if (!Array.isArray(s.vs[k])) s.vs[k] = [0, 0]; });
    return s;
  }
  var stats = loadStats();
  function saveStats() { try { window.localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch (e) { /* storage blocked */ } }
  // level n needs 150 * n * (n + 1) / 2 XP in total
  function levelOf(xp) { var n = 1; while (150 * n * (n + 1) / 2 <= xp) n++; return n; }
  function levelFloor(n) { return 150 * (n - 1) * n / 2; }
  var RANKS = ['Rookie', 'Regular', 'Hustler', 'Shark', 'Pro', 'Master', 'Legend'];
  function rankOf(lv) { return RANKS[Math.min(RANKS.length - 1, Math.floor((lv - 1) / 3))]; }

  var DEFAULT_NAMES = { me: 'You', l0: 'Alex', l1: 'Sam' };
  var DEFAULT_AVATARS = { me: 0, l0: 1, l1: 4 };

  /* ------------------------------------------------------------------ */
  /* Icons (inline SVG, stroke style)                                    */
  /* ------------------------------------------------------------------ */
  function ico(body, extra) {
    return '<svg class="cp-ico' + (extra ? ' ' + extra : '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + body + '</svg>';
  }
  var ICON = {
    target: ico('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" class="f"/>'),
    robot: ico('<rect x="5" y="8" width="14" height="11" rx="3.5"/><path d="M12 8V4.5"/><circle cx="12" cy="3.6" r="1.1" class="f"/><circle cx="9.3" cy="13.2" r="1.3" class="f"/><circle cx="14.7" cy="13.2" r="1.3" class="f"/><path d="M3 12.5v3M21 12.5v3"/>'),
    users: ico('<circle cx="8.5" cy="8.5" r="3.2"/><path d="M2.8 19c.6-3.3 2.9-5 5.7-5s5.1 1.7 5.7 5"/><circle cx="16.5" cy="9" r="2.6"/><path d="M15.6 14.2c2.9-.4 5 1.2 5.6 4.6"/>'),
    volume: ico('<path d="M4 9.5h3.5L12 5.5v13L7.5 14.5H4z" class="f"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>'),
    mute: ico('<path d="M4 9.5h3.5L12 5.5v13L7.5 14.5H4z" class="f"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
    expand: ico('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
    shrink: ico('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>'),
    rack: ico('<circle cx="12" cy="7" r="3"/><circle cx="8.5" cy="13" r="3"/><circle cx="15.5" cy="13" r="3"/><circle cx="5" cy="19" r="2.6"/><circle cx="12" cy="19" r="2.6"/><circle cx="19" cy="19" r="2.6"/>'),
    help: ico('<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.5v.6"/><circle cx="12" cy="16.9" r="1" class="f"/>'),
    chevron: ico('<path d="M7 10l5 5 5-5"/>'),
    close: ico('<path d="M6 6l12 12M18 6 6 18"/>'),
    lock: ico('<rect x="5.5" y="11" width="13" height="9" rx="2" class="f"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>'),
    pencil: ico('<path d="M5 19l1-4L16 5l3 3L9 18z"/>'),
    trophy: ico('<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H4.5a3 3 0 0 0 3.5 4M16 6h3.5a3 3 0 0 1-3.5 4M12 13v4M8.5 20h7M9.5 17h5"/>'),
    alert: ico('<path d="M12 3.5 21.5 20h-19z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.2" r="1" class="f"/>'),
    check: ico('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.8 2.8L16.5 9.5"/>'),
    arrow: ico('<path d="M5 12h14M13 6l6 6-6 6"/>'),
    hand: ico('<path d="M8 13V6.5a1.5 1.5 0 0 1 3 0V12M11 11V5a1.5 1.5 0 0 1 3 0v6M14 11V6.5a1.5 1.5 0 0 1 3 0V14c0 3.5-2.4 6-6 6-2.5 0-4-1.2-5.4-3.4L4 13.6a1.5 1.5 0 0 1 2.5-1.6L8 14"/>'),
    info: ico('<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r="1" class="f"/>'),
    gear: ico('<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.9 1.9M16.6 16.6l1.9 1.9M5.5 18.5l1.9-1.9M16.6 7.4l1.9-1.9"/>'),
    chart: ico('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
    clock: ico('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2.5h5"/>')
  };

  /* ------------------------------------------------------------------ */
  /* Avatars: original illustrated SVG portraits                         */
  /* ------------------------------------------------------------------ */
  var AVATARS = [
    { name: 'Maya', bg: ['#2ad1b3', '#0e7d84'], skin: '#8a5530', hair: '#1a1210', style: 'afro', shirt: '#ff7a59', acc: ['hoops'] },
    { name: 'Leo', bg: ['#ffb547', '#e2621b'], skin: '#f2c48d', hair: '#5a3418', style: 'short', shirt: '#2b59c3', acc: ['cap'], cap: '#e23b4a' },
    { name: 'Priya', bg: ['#a98bff', '#5b3fd1'], skin: '#c68a55', hair: '#21140e', style: 'long', shirt: '#13b98a', acc: ['glasses'] },
    { name: 'Kenji', bg: ['#5ab8ff', '#2155c9'], skin: '#f3cfa6', hair: '#141418', style: 'spiky', shirt: '#26262e', acc: ['headset'] },
    { name: 'Zara', bg: ['#ff8fc6', '#c93c8c'], skin: '#6b3e22', hair: '#130c0a', style: 'bun', shirt: '#ffd24a', acc: ['hoops'] },
    { name: 'Finn', bg: ['#c7f25a', '#4d9b23'], skin: '#ffdcc0', hair: '#c4521f', style: 'messy', shirt: '#3d3a8c', acc: ['freckles'] },
    { name: 'Omar', bg: ['#ffd75a', '#d99a12'], skin: '#a86c48', hair: '#1d1410', style: 'buzz', shirt: '#7a2fd0', acc: ['beard', 'beanie'], cap: '#1f8f7c' },
    { name: 'Rosa', bg: ['#ff9a7a', '#d6453b'], skin: '#e3ad72', hair: '#4a2511', style: 'ponytail', shirt: '#ffffff', acc: ['headband'], cap: '#26b3ff' },
    { name: 'Sven', bg: ['#8fa3c7', '#3f4f75'], skin: '#f7d9c4', hair: '#e8c46a', style: 'short', shirt: '#e8563f', acc: ['glasses', 'beard'] },
    { name: 'Ada', bg: ['#7ff0cf', '#1d9e84'], skin: '#d9a27a', hair: '#d9dbe4', style: 'bob', shirt: '#3b2f6e', acc: ['glasses'] }
  ];
  var BOTS = {
    easy: { name: 'Rookie Bot', bg: ['#a8f06a', '#3c9a2a'], eye: '#b6ff6a', body: '#cfd8e6', mood: 'happy' },
    medium: { name: 'Ace Bot', bg: ['#ffcf5a', '#d78512'], eye: '#ffd34a', body: '#c3ccd8', mood: 'calm' },
    hard: { name: 'Shark Bot', bg: ['#ff7a7a', '#b2213a'], eye: '#ff4d5e', body: '#9aa6b8', mood: 'fierce' }
  };
  var svgUid = 0;

  function shade(hex, amt) {
    var n = parseInt(hex.slice(1), 16);
    var r = clamp((n >> 16) + amt, 0, 255), g = clamp(((n >> 8) & 255) + amt, 0, 255), b = clamp((n & 255) + amt, 0, 255);
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  function avatarSVG(a) {
    var id = 'cpav' + (++svgUid);
    var has = function (k) { return a.acc && a.acc.indexOf(k) >= 0; };
    var skinD = shade(a.skin, -28), hairL = shade(a.hair, 34);
    var s = '<svg class="cp-av-svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false">' +
      '<defs>' +
      '<radialGradient id="' + id + 'b" cx="35%" cy="28%" r="80%"><stop offset="0" stop-color="' + a.bg[0] + '"/><stop offset="1" stop-color="' + a.bg[1] + '"/></radialGradient>' +
      '<linearGradient id="' + id + 's" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + shade(a.shirt, 18) + '"/><stop offset="1" stop-color="' + shade(a.shirt, -40) + '"/></linearGradient>' +
      '<radialGradient id="' + id + 'f" cx="42%" cy="38%" r="70%"><stop offset="0" stop-color="' + shade(a.skin, 14) + '"/><stop offset="1" stop-color="' + a.skin + '"/></radialGradient>' +
      '<clipPath id="' + id + 'c"><circle cx="50" cy="50" r="50"/></clipPath>' +
      '</defs>' +
      '<circle cx="50" cy="50" r="50" fill="url(#' + id + 'b)"/>' +
      '<g clip-path="url(#' + id + 'c)">' +
      '<circle cx="22" cy="20" r="26" fill="#fff" opacity=".10"/>';

    /* hair behind head */
    if (a.style === 'long') s += '<path d="M27 50C25 27 37 20 50 20s25 7 23 30l3 34c-9 6-43 6-52 0z" fill="' + a.hair + '"/>';
    if (a.style === 'bob') s += '<path d="M28 50C27 28 38 21 50 21s23 7 22 29l1 18c-6 4-40 4-46 0z" fill="' + a.hair + '"/>';
    if (a.style === 'afro') s += '<circle cx="50" cy="36" r="27" fill="' + a.hair + '"/><circle cx="28" cy="46" r="11" fill="' + a.hair + '"/><circle cx="72" cy="46" r="11" fill="' + a.hair + '"/>';
    if (a.style === 'ponytail') s += '<path d="M66 30c14 2 18 18 13 34-2 7-8 9-10 4 4-10 4-22-5-30z" fill="' + a.hair + '"/>';
    if (a.style === 'bun') s += '<circle cx="50" cy="19" r="10" fill="' + a.hair + '"/><circle cx="47" cy="16" r="3" fill="' + hairL + '" opacity=".5"/>';

    /* body */
    s += '<path d="M10 104C12 84 28 75 50 75s38 9 40 29z" fill="url(#' + id + 's)"/>' +
      '<path d="M41 64h18v12c-5 5-13 5-18 0z" fill="' + skinD + '"/>' +
      '<path d="M40 75c3 6 7 9 10 9s7-3 10-9" fill="none" stroke="' + shade(a.shirt, -55) + '" stroke-width="2.4" stroke-linecap="round"/>';
    if (a.shirt === '#ffffff') s += '<path d="M10 104C12 84 28 75 50 75s38 9 40 29" fill="none" stroke="#d5d9e4" stroke-width="1.5"/>';

    /* ears + head */
    s += '<circle cx="31" cy="51" r="5.2" fill="' + a.skin + '"/><circle cx="69" cy="51" r="5.2" fill="' + a.skin + '"/>' +
      '<circle cx="31" cy="51" r="2.4" fill="' + skinD + '" opacity=".5"/><circle cx="69" cy="51" r="2.4" fill="' + skinD + '" opacity=".5"/>' +
      '<ellipse cx="50" cy="48" rx="19" ry="21.5" fill="url(#' + id + 'f)"/>';

    /* beard sits under the facial features */
    if (has('beard')) s += '<path d="M31.5 50c0 15 8 21.5 18.5 21.5S68.5 65 68.5 50c-3 6-6 8.5-9 8.5-3-2.6-6-3.6-9.5-3.6S43.5 56 40.5 58.5c-3 0-6-2.5-9-8.5z" fill="' + a.hair + '"/>';

    /* front hair */
    var front = {
      short: '<path d="M30.5 47C29 30 39 23.5 50.5 23.5 63 23.5 72 31 69.5 47c-2-6-5-9.5-9-10.5-4 3-14 4-21 1.5-4 2-7 5-9 9z" fill="' + a.hair + '"/>',
      spiky: '<path d="M30 47c-2-9 0-15 4-19l-2-6 7 3 3-7 5 5 4-7 3 7 6-5 1 7 7-2-2 7c4 5 5 11 4 17-2-6-6-9-10-10-6 3-15 3-21 0-4 2-7 5-9 9z" fill="' + a.hair + '"/>',
      afro: '<path d="M31 45c0-12 8-19 19-19s19 7 19 19c-5-6-12-8-19-8s-14 2-19 8z" fill="' + a.hair + '"/>',
      long: '<path d="M30 49C29 31 40 24.5 51 24.5 63 25 71 33 70 49c-5-8-12-12-21-12-7 2-12 6-15 12z" fill="' + a.hair + '"/>',
      bun: '<path d="M31 46c0-13 8-20 19-20s19 7 19 20c-4-6-11-9-19-9s-15 3-19 9z" fill="' + a.hair + '"/>',
      messy: '<path d="M30 48c-3-11 1-21 10-24 4-3 12-4 18-1 7 2 12 8 12 15l1 9c-3-5-5-8-8-9l-2 4-4-5-4 4-4-5-5 4-3-3c-4 3-6 6-11 11z" fill="' + a.hair + '"/>',
      buzz: '<path d="M31 45c0-13 8-19.5 19-19.5S69 32 69 45c-5-5-11-7.5-19-7.5S36 40 31 45z" fill="' + a.hair + '" opacity=".85"/>',
      ponytail: '<path d="M30.5 47C30 31 39 24.5 50.5 24.5 62 24.5 70.5 31 69.5 47c-3-7-8-10-14-11-6 1-13 1-18-1-3 3-5 7-7 12z" fill="' + a.hair + '"/>',
      bob: '<path d="M30 52c-1-17 8-26 20-26 13 0 21 9 20 26-3-8-7-13-12-15-4 3-14 4-20 1-4 3-6 8-8 14z" fill="' + a.hair + '"/>'
    };
    s += front[a.style] || front.short;
    if (a.style !== 'buzz' && a.style !== 'afro') s += '<path d="M42 30c4-2 9-2.5 13-1" stroke="' + hairL + '" stroke-width="2" fill="none" stroke-linecap="round" opacity=".55"/>';

    /* face */
    s += '<ellipse cx="38.5" cy="57" rx="4" ry="2.6" fill="#ff6f7d" opacity=".22"/><ellipse cx="61.5" cy="57" rx="4" ry="2.6" fill="#ff6f7d" opacity=".22"/>' +
      '<path d="M38.6 44.6q4-2.6 7.6-.6M54 44q3.6-2 7.6.6" stroke="' + shade(a.hair, a.hair === '#d9dbe4' ? -90 : 0) + '" stroke-width="2.1" fill="none" stroke-linecap="round"/>' +
      '<ellipse cx="42.4" cy="50.4" rx="2.6" ry="3.2" fill="#24160f"/><ellipse cx="57.6" cy="50.4" rx="2.6" ry="3.2" fill="#24160f"/>' +
      '<circle cx="43.3" cy="49.3" r="1" fill="#fff"/><circle cx="58.5" cy="49.3" r="1" fill="#fff"/>' +
      '<path d="M49.4 52.5q-1.6 3.6.9 4.2" stroke="' + skinD + '" stroke-width="1.6" fill="none" stroke-linecap="round"/>' +
      '<path d="M43.8 60.2q6.2 6.4 12.4 0z" fill="#7a2531"/><path d="M45.2 60.6q4.8 1.6 9.6 0l-.4 1.2q-4.4 1.2-8.8 0z" fill="#fff"/>';

    if (has('freckles')) s += '<g fill="' + skinD + '" opacity=".7"><circle cx="37" cy="55" r=".8"/><circle cx="39.5" cy="56.5" r=".8"/><circle cx="36.4" cy="57.6" r=".8"/><circle cx="63" cy="55" r=".8"/><circle cx="60.5" cy="56.5" r=".8"/><circle cx="63.6" cy="57.6" r=".8"/></g>';
    if (has('glasses')) s += '<g fill="rgba(255,255,255,.18)" stroke="#1c1a24" stroke-width="1.9"><rect x="35.5" y="45.4" width="12.2" height="10" rx="3.6"/><rect x="52.3" y="45.4" width="12.2" height="10" rx="3.6"/></g><path d="M47.7 49.6q2.3-1.6 4.6 0M35.5 48.5l-4-1.5M64.5 48.5l4-1.5" stroke="#1c1a24" stroke-width="1.7" fill="none"/>';
    if (has('hoops')) s += '<circle cx="30" cy="58.5" r="3.4" fill="none" stroke="#ffd34a" stroke-width="1.5"/><circle cx="70" cy="58.5" r="3.4" fill="none" stroke="#ffd34a" stroke-width="1.5"/>';
    if (has('headband')) s += '<path d="M31 39.5c6-6 32-6 38 0" stroke="' + a.cap + '" stroke-width="4.2" fill="none" stroke-linecap="round"/>';
    if (has('cap')) s += '<path d="M29.5 43C29 28 38 20.5 50 20.5S71 28 70.5 43c-12-4-29-4-41 0z" fill="' + a.cap + '"/>' +
      '<path d="M47 41.5c10-2.4 25-1.6 32 2.6-8 3-21 3.2-32 1.2z" fill="' + shade(a.cap, -40) + '"/>' +
      '<circle cx="50" cy="21.4" r="2" fill="' + shade(a.cap, -40) + '"/><path d="M40 25c-4 4-5 10-5 15" stroke="#fff" stroke-width="1.6" opacity=".35" fill="none"/>';
    if (has('beanie')) s += '<path d="M29.5 44C29 27 38 19 50 19s21 8 20.5 25z" fill="' + a.cap + '"/>' +
      '<rect x="28" y="38" width="44" height="8" rx="4" fill="' + shade(a.cap, -30) + '"/><circle cx="50" cy="17" r="4.5" fill="' + shade(a.cap, 30) + '"/>';
    if (has('headset')) s += '<path d="M28.5 50C27 24 73 24 71.5 50" stroke="#2e3140" stroke-width="3.6" fill="none"/>' +
      '<rect x="24.5" y="44" width="8" height="14" rx="3.6" fill="#ff4d6d"/><rect x="67.5" y="44" width="8" height="14" rx="3.6" fill="#ff4d6d"/>' +
      '<path d="M29 57c1 8 6 10 13 9.5" stroke="#2e3140" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="43" cy="66.4" r="2.2" fill="#2e3140"/>';
    s += '</g></svg>';
    return s;
  }

  function botSVG(b) {
    var id = 'cpbot' + (++svgUid);
    var eyes;
    if (b.mood === 'happy') eyes = '<path d="M38 50q4.5-6 9 0M53 50q4.5-6 9 0" stroke="' + b.eye + '" stroke-width="3.4" fill="none" stroke-linecap="round"/>';
    else if (b.mood === 'calm') eyes = '<circle cx="42.5" cy="48.5" r="4.2" fill="' + b.eye + '"/><circle cx="57.5" cy="48.5" r="4.2" fill="' + b.eye + '"/><circle cx="43.6" cy="47.3" r="1.3" fill="#fff"/><circle cx="58.6" cy="47.3" r="1.3" fill="#fff"/>';
    else eyes = '<path d="M37 45.5l10 3.6v3.2l-10-1.4zM63 45.5l-10 3.6v3.2l10-1.4z" fill="' + b.eye + '"/>';
    return '<svg class="cp-av-svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><defs>' +
      '<radialGradient id="' + id + 'b" cx="35%" cy="28%" r="80%"><stop offset="0" stop-color="' + b.bg[0] + '"/><stop offset="1" stop-color="' + b.bg[1] + '"/></radialGradient>' +
      '<linearGradient id="' + id + 'm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="' + b.body + '"/><stop offset="1" stop-color="' + shade(b.body, -70) + '"/></linearGradient>' +
      '<filter id="' + id + 'g" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.6"/></filter>' +
      '<clipPath id="' + id + 'c"><circle cx="50" cy="50" r="50"/></clipPath></defs>' +
      '<circle cx="50" cy="50" r="50" fill="url(#' + id + 'b)"/><g clip-path="url(#' + id + 'c)">' +
      '<circle cx="22" cy="20" r="26" fill="#fff" opacity=".10"/>' +
      '<path d="M12 104c2-18 16-27 38-27s36 9 38 27z" fill="url(#' + id + 'm)"/>' +
      '<rect x="40" y="82" width="20" height="8" rx="3" fill="#2a2f3d"/><circle cx="45" cy="86" r="1.6" fill="' + b.eye + '"/><circle cx="55" cy="86" r="1.6" fill="' + b.eye + '"/>' +
      '<rect x="44" y="66" width="12" height="12" rx="2" fill="#5d6678"/>' +
      (b.mood === 'fierce' ? '<path d="M47 22l10-12 2 12z" fill="' + shade(b.body, -40) + '"/>' : '<path d="M50 24V15" stroke="#5d6678" stroke-width="2.4"/><circle cx="50" cy="13" r="3.6" fill="' + b.eye + '"/>') +
      '<rect x="27" y="40" width="5" height="14" rx="2.5" fill="#5d6678"/><rect x="68" y="40" width="5" height="14" rx="2.5" fill="#5d6678"/>' +
      '<rect x="29" y="23" width="42" height="45" rx="15" fill="url(#' + id + 'm)"/>' +
      '<rect x="33.5" y="38" width="33" height="20" rx="9" fill="#151826"/>' +
      '<g filter="url(#' + id + 'g)" opacity=".8">' + eyes + '</g>' + eyes +
      '<path d="M43 63h14" stroke="#5d6678" stroke-width="2" stroke-linecap="round"/>' +
      '<path d="M35 30c3-3 8-4 12-4" stroke="#fff" stroke-width="2.2" stroke-linecap="round" opacity=".7" fill="none"/>' +
      '</g></svg>';
  }

  /* ------------------------------------------------------------------ */
  /* Balls                                                               */
  /* ------------------------------------------------------------------ */
  var BALL_COLORS = ['#ffffff', '#f6c21c', '#1f4fd1', '#d8262b', '#5b2a9e', '#f07818', '#127a3c', '#7a1f24', '#151515'];
  function ballColor(n) {
    var CP = window.CornerPocket;
    if (CP && typeof CP.ballColor === 'function') {
      try { var c = CP.ballColor(n); if (typeof c === 'string' && c) return c; } catch (e) { /* fall back */ }
    }
    return n === 8 ? BALL_COLORS[8] : BALL_COLORS[((n - 1) % 8) + 1];
  }
  function ballHTML(n, cls) {
    return '<span class="cp-ball' + (n > 8 ? ' is-stripe' : '') + (cls ? ' ' + cls : '') + '" data-n="' + n + '" style="--c:' + ballColor(n) + '" role="img" aria-label="' + n + ' ball"></span>';
  }

  /* ------------------------------------------------------------------ */
  /* State                                                               */
  /* ------------------------------------------------------------------ */
  var game = null;
  var S = null;               /* last engine state snapshot */
  var ui = {
    mode: prefs.mode, difficulty: prefs.difficulty, cue: prefs.cue, sound: prefs.sound,
    game: prefs.game, guide: prefs.guide, clock: prefs.clock, clockState: null, match: null, breaker: 0,
    gameRec: { pots: 0, fouls: 0, bestRun: 0, banks: 0, combos: 0, counted: false },
    slider: 0.75, livePower: null, spin: { x: 0, y: 0 }, shots: 0, started: false,
    lastPhase: null, overDelay: null
  };

  function slotKey(i) {
    if (ui.mode === 'local') return i === 0 ? 'l0' : 'l1';
    return i === 0 ? 'me' : null;
  }
  function nameFor(i) {
    if (ui.mode === 'cpu' && i === 1) return 'Computer';
    var k = slotKey(i) || 'me';
    var n = prefs.names[k];
    return (typeof n === 'string' && n.trim()) ? n.trim() : DEFAULT_NAMES[k];
  }
  function avatarIndex(i) {
    var k = slotKey(i) || 'me';
    var v = prefs.avatars[k];
    return (typeof v === 'number' && v >= 0 && v < AVATARS.length) ? v : DEFAULT_AVATARS[k];
  }
  function avatarMarkup(i) {
    if (ui.mode === 'cpu' && i === 1) return botSVG(BOTS[ui.difficulty]);
    return avatarSVG(AVATARS[avatarIndex(i)]);
  }
  function playersArg() {
    if (ui.mode === 'practice') return [{ name: nameFor(0) }, { name: nameFor(0) }];
    return [{ name: nameFor(0) }, { name: nameFor(1) }];
  }
  function isHumanTurn(st) {
    if (!st) return false;
    var p = st.players && st.players[st.turn];
    if (p && typeof p.isCpu === 'boolean') return !p.isCpu;
    if (st.mode === 'cpu') return st.turn === 0;
    return true;
  }
  function inProgress() {
    if (!S || S.phase === 'gameOver') return false;
    if (S.mode === 'practice') return false;
    return !S.isBreak || (S.pottedAll && S.pottedAll.length > 0) || ui.shots > 0;
  }

  /* ------------------------------------------------------------------ */
  /* DOM                                                                 */
  /* ------------------------------------------------------------------ */
  function segBtn(group, value, label, icon, pressed) {
    return '<button type="button" class="cp-seg-btn" data-' + group + '="' + value + '" aria-pressed="' + (pressed ? 'true' : 'false') + '">' + (icon || '') + '<span>' + label + '</span></button>';
  }

  app.classList.add('cp-app');
  app.innerHTML =
    '<div class="cp-root" data-mode="' + ui.mode + '">' +
    '<div class="cp-col">' +
    /* top bar */
    '<div class="cp-bar" role="toolbar" aria-label="Game controls">' +
    '<div class="cp-seg cp-seg-mode" role="group" aria-label="Game mode">' +
    segBtn('mode', 'practice', 'Practice', ICON.target).replace('<button ', '<button aria-label="Practice" ') +
    segBtn('mode', 'cpu', '<span class="cp-l-long">Play computer</span><span class="cp-l-short">Computer</span>', ICON.robot).replace('<button ', '<button aria-label="Play computer" ') +
    segBtn('mode', 'local', '2 players', ICON.users).replace('<button ', '<button aria-label="2 players" ') +
    '</div>' +
    '<div class="cp-seg cp-seg-diff" role="group" aria-label="Computer difficulty">' +
    segBtn('diff', 'easy', 'Easy') + segBtn('diff', 'medium', 'Medium') + segBtn('diff', 'hard', 'Hard') +
    '</div>' +
    '<div class="cp-seg cp-seg-game" role="group" aria-label="Game type">' +
    segBtn('game', '8ball', '8-ball') + segBtn('game', '9ball', '9-ball') +
    '</div>' +
    '<div class="cp-bar-spacer"></div>' +
    '<div class="cp-pop-anchor">' +
    '<button type="button" class="cp-btn cp-icon-btn cp-set-btn" aria-haspopup="true" aria-expanded="false" title="Table settings" aria-label="Table settings">' + ICON.gear + '</button>' +
    '<div class="cp-pop cp-set-pop" role="dialog" aria-label="Table settings" hidden></div>' +
    '</div>' +
    '<button type="button" class="cp-btn cp-icon-btn cp-stats-btn" title="Your stats" aria-label="Your stats">' + ICON.chart + '</button>' +
    '<div class="cp-pop-anchor">' +
    '<button type="button" class="cp-btn cp-cue-btn" aria-haspopup="true" aria-expanded="false" title="Cue style"><span class="cp-cue-swatch"></span><span class="cp-btn-label">Cue</span>' + ICON.chevron + '</button>' +
    '<div class="cp-pop cp-cue-pop" role="menu" aria-label="Cue style" hidden></div>' +
    '</div>' +
    '<button type="button" class="cp-btn cp-icon-btn cp-sound-btn" aria-pressed="true" title="Sound (M)"></button>' +
    '<button type="button" class="cp-btn cp-icon-btn cp-fs-btn" title="Fullscreen (F)" aria-label="Fullscreen">' + ICON.expand + '</button>' +
    '<button type="button" class="cp-btn cp-rack-btn" title="New rack (N)">' + ICON.rack + '<span class="cp-btn-label">New rack</span></button>' +
    '<button type="button" class="cp-btn cp-icon-btn cp-help-btn" title="How to play (H)" aria-label="How to play">' + ICON.help + '</button>' +
    '</div>' +
    /* players */
    '<div class="cp-players">' +
    '<div class="cp-card cp-card-0" data-slot="0"></div>' +
    '<div class="cp-vs" aria-hidden="false"><span class="cp-vs-badge"></span><span class="cp-vs-word">VS</span><span class="cp-vs-turn"></span></div>' +
    '<div class="cp-card cp-card-1" data-slot="1"></div>' +
    '</div>' +
    /* stage */
    '<div class="cp-stage">' +
    '<div class="cp-table-wrap"><canvas class="cp-canvas" aria-label="Pool table. Move the mouse to aim, hold and pull back to set power, release to shoot."></canvas>' +
    '<div class="cp-toasts" aria-hidden="true"></div>' +
    '<div class="cp-hint" hidden></div>' +
    '<div class="cp-layer cp-call" hidden></div>' +
    '</div>' +
    '</div>' +
    /* power row */
    '<div class="cp-power">' +
    '<button type="button" class="cp-spin" aria-label="Cue ball spin: centre. Click the ball or use arrow keys." title="Spin: click where to strike the cue ball"><span class="cp-spin-dot"></span></button>' +
    '<div class="cp-meter-box">' +
    '<div class="cp-meter-head"><span class="cp-meter-label">Power</span><span class="cp-meter-val">75%</span></div>' +
    '<div class="cp-meter"><div class="cp-meter-fill"></div><div class="cp-meter-ticks"></div>' +
    '<input class="cp-range" type="range" min="0" max="100" step="1" value="75" aria-label="Shot power for the Shoot button"></div>' +
    '</div>' +
    '<div class="cp-status" role="status" aria-live="polite"><span class="cp-status-dot"></span><span class="cp-status-text">Free to play. Pick a mode to start.</span></div>' +
    '<button type="button" class="cp-shoot">' + '<span>Shoot</span>' + ICON.arrow + '</button>' +
    '</div>' +
    '<p class="cp-mobile-note">' + ICON.info + '<span>Best on desktop with a mouse. You can still try it here.</span></p>' +
    '</div>' +
    /* layers */
    '<div class="cp-layer cp-start" hidden></div>' +
    '<div class="cp-layer cp-over" hidden></div>' +
    '<div class="cp-layer cp-modal-layer cp-help" hidden></div>' +
    '<div class="cp-layer cp-modal-layer cp-stats" hidden></div>' +
    '<div class="cp-layer cp-modal-layer cp-confirm" hidden></div>' +
    '<div class="cp-pop cp-avatar-pop" role="dialog" aria-label="Choose an avatar" hidden></div>' +
    '<canvas class="cp-confetti" aria-hidden="true"></canvas>' +
    '</div>';

  var root = $('.cp-root');
  var col = $('.cp-col');
  var bar = $('.cp-bar');
  var playersRow = $('.cp-players');
  var stage = $('.cp-stage');
  var wrap = $('.cp-table-wrap');
  var canvas = $('.cp-canvas');
  var powerRow = $('.cp-power');
  var toasts = $('.cp-toasts');
  var hint = $('.cp-hint');
  var confetti = $('.cp-confetti');
  var statusText = $('.cp-status-text');
  var statusBox = $('.cp-status');
  var range = $('.cp-range');
  var meter = $('.cp-meter');
  var meterVal = $('.cp-meter-val');
  var shootBtn = $('.cp-shoot');
  var spinBtn = $('.cp-spin');

  /* ------------------------------------------------------------------ */
  /* Engine wiring                                                       */
  /* ------------------------------------------------------------------ */
  function call(fn) {
    if (!game || typeof game[fn] !== 'function') return undefined;
    var args = Array.prototype.slice.call(arguments, 1);
    try { return game[fn].apply(game, args); } catch (e) {
      if (window.console) console.warn('[Corner Pocket UI] ' + fn + ' failed', e);
      return undefined;
    }
  }

  function createEngine() {
    if (!window.CornerPocket || typeof window.CornerPocket.createGame !== 'function') {
      showStatus('The game engine did not load. Please refresh the page to try again.', 'foul');
      return;
    }
    try {
      game = window.CornerPocket.createGame({
        canvas: canvas, mode: ui.mode, difficulty: ui.difficulty, cueStyle: ui.cue,
        players: playersArg(), sound: ui.sound, game: ui.game, guide: ui.guide, shotClock: ui.clock
      });
    } catch (e) {
      if (window.console) console.error('[Corner Pocket UI] createGame failed', e);
      showStatus('The game could not start. Please refresh the page to try again.', 'foul');
      return;
    }
    game.on('state', onState);
    game.on('message', onMessage);
    game.on('foul', onFoul);
    game.on('pot', onPot);
    game.on('power', onPower);
    game.on('gameOver', onGameOver);
    game.on('clock', onClock);
    game.on('callout', onCallout);
    game.on('run', onRun);
    call('setPower', ui.slider);
    if (typeof game.setSpin !== 'function') spinBtn.hidden = true;
    var st = call('getState');
    if (st && st.phase) onState(st);
  }

  function startGame(mode, difficulty, gameType, rematch) {
    if (mode && mode !== ui.mode) ui.match = null;
    if (difficulty && difficulty !== ui.difficulty) ui.match = null;
    if (gameType && gameType !== ui.game) ui.match = null;
    if (mode) ui.mode = mode;
    if (difficulty) ui.difficulty = difficulty;
    if (gameType) ui.game = gameType;
    prefs.mode = ui.mode; prefs.difficulty = ui.difficulty; prefs.game = ui.game; savePrefs();
    if (!rematch) { ui.match = null; ui.breaker = 0; }
    ui.shots = 0; ui.gameRec = { pots: 0, fouls: 0, bestRun: 0, banks: 0, combos: 0, counted: false };
    hideOver();
    hideLayer('.cp-call');
    clearTimeout(ui.overDelay);
    root.setAttribute('data-mode', ui.mode);
    syncBar();
    renderCards();
    call('newGame', { mode: ui.mode, difficulty: ui.difficulty, players: playersArg(), game: ui.game, guide: ui.guide, shotClock: ui.clock, breaker: ui.mode === 'practice' ? 0 : ui.breaker });
    call('setPower', ui.slider);
    if (ui.spin.x || ui.spin.y) call('setSpin', ui.spin.x, ui.spin.y);
    syncPause();
    var st = call('getState');
    if (st && st.phase) onState(st);
    layout();
  }

  function guardedStart(mode, difficulty, gameType) {
    if (inProgress()) {
      confirmDialog('Start a new game?', 'The current rack will be lost.', 'New game', function () { startGame(mode, difficulty, gameType); });
    } else startGame(mode, difficulty, gameType);
  }

  /* ------------------------------------------------------------------ */
  /* Events from the engine                                              */
  /* ------------------------------------------------------------------ */
  function onState(st) {
    if (!st) return;
    var prev = S;
    S = st;
    if (st.mode && st.mode !== ui.mode && MODES.indexOf(st.mode) >= 0) {
      ui.mode = st.mode; root.setAttribute('data-mode', ui.mode); syncBar();
    }
    if (typeof st.shots === 'number') ui.shots = st.shots;
    else if (st.phase === 'moving' && (!prev || prev.phase !== 'moving')) ui.shots++;
    if (st.phase !== 'pulling' && st.phase !== 'cpuThinking' && ui.livePower != null) { ui.livePower = null; paintMeter(); }
    root.setAttribute('data-phase', st.phase || '');
    if (st.phase === 'ballInHand' && st.cueMove && isHumanTurn(st)) ui.movedHint = true;
    renderCards();
    renderVs();
    renderHint();
    renderCall();
    syncShoot();
    if (st.phase === 'gameOver' && (!prev || prev.phase !== 'gameOver')) scheduleOver(st.winner, null);
    if (st.phase !== 'gameOver' && !$('.cp-over').hidden) hideOver();
  }

  var lastToast = { text: '', at: 0 };
  function onMessage(m) {
    if (!m || !m.text) return;
    showStatus(m.text, m.kind || 'info');
    var now = Date.now();
    if (m.text === lastToast.text && now - lastToast.at < 1200) return;
    lastToast = { text: m.text, at: now };
    var dup = $all('.cp-toast', toasts).filter(function (t) { return t.getAttribute('data-text') === m.text && !t.classList.contains('is-leaving'); });
    dup.forEach(function (t) { t.parentNode.removeChild(t); });
    toast(m.text, m.kind || 'info');
  }
  /* is engine player i the person whose stats this browser keeps? */
  function tracked(i) { return ui.mode === 'practice' ? i === 0 : (ui.mode === 'cpu' && i === 0); }
  function onClock(c) {
    if (!c) return;
    ui.clockState = c;
    paintClock();
  }
  function paintClock() {
    var c = ui.clockState;
    for (var i = 0; i < 2; i++) {
      var card = $('.cp-card-' + i);
      if (!card) continue;
      var on = !!c && !c.off && c.total > 0 && c.turn === i && !c.cpu && S && S.phase !== 'gameOver';
      card.classList.toggle('is-timed', on);
      card.classList.toggle('is-hurry', on && c.left <= 10);
      card.style.setProperty('--cp-clock', on ? String(clamp(c.left / c.total, 0, 1)) : '1');
      var lab = $('.cp-clock-num', card);
      if (lab) lab.textContent = on ? String(Math.ceil(c.left)) : '';
    }
  }
  function onCallout(c) {
    if (!c || !tracked(c.by)) return;
    if (/bank/i.test(c.text)) ui.gameRec.banks++;
    if (/combo/i.test(c.text)) ui.gameRec.combos++;
  }
  function onRun(r) {
    if (!r || !tracked(r.by)) return;
    ui.gameRec.bestRun = Math.max(ui.gameRec.bestRun, r.run);
  }
  function onFoul(f) {
    if (!f) return;
    if (tracked(f.by)) ui.gameRec.fouls++;
    var card = $('.cp-card-' + (f.by === 1 ? 1 : 0));
    if (card && !reducedMotion) { card.classList.remove('is-fouled'); void card.offsetWidth; card.classList.add('is-fouled'); }
  }
  function onPot(p) {
    if (!p) return;
    if (tracked(p.by)) ui.gameRec.pots++;
    window.setTimeout(function () {
      $all('.cp-card .cp-ball[data-n="' + p.ball + '"]').forEach(function (b) {
        b.classList.remove('is-popping'); void b.offsetWidth; b.classList.add('is-popping');
      });
    }, 30);
  }
  function onPower(p) {
    if (!p || typeof p.power !== 'number') return;
    ui.livePower = clamp(p.power, 0, 1);
    paintMeter();
  }
  var overInfo = { winner: null, reason: '' };
  function onGameOver(g) {
    overInfo = { winner: g ? g.winner : null, reason: g && g.reason ? g.reason : '', code: g ? g.code : '' };
    overInfo.xp = recordResult(overInfo.winner, overInfo.code);
    if (ui.mode !== 'practice' && overInfo.winner != null) {
      ui.match = ui.match || { score: [0, 0] };
      ui.match.score[overInfo.winner]++;
    }
    paintClock();
    scheduleOver(overInfo.winner, overInfo.reason);
  }
  /* bank the finished rack into the local stats; returns the XP breakdown for the result sheet */
  function recordResult(w, code) {
    var r = ui.gameRec;
    if (!r || r.counted) return null;
    r.counted = true;
    var before = stats.xp, lines = [];
    function add(label, n) { if (n > 0) { lines.push([label, n]); stats.xp += n; } }
    stats.pots += r.pots; stats.fouls += r.fouls; stats.banks += r.banks; stats.combos += r.combos;
    stats.bestRun = Math.max(stats.bestRun, r.bestRun);
    if (ui.mode === 'practice') {
      if (code === 'cleared') {
        stats.clears++;
        if (!stats.bestClear || ui.shots < stats.bestClear) stats.bestClear = ui.shots;
        add('Table cleared', 60);
      }
      add('Balls potted', r.pots * 3);
    } else if (ui.mode === 'cpu') {
      var mult = { easy: 1, medium: 1.6, hard: 2.4 }[ui.difficulty] || 1, won = w === 0;
      stats.played++;
      if (won) {
        stats.wins++; stats.streak++; stats.bestStreak = Math.max(stats.bestStreak, stats.streak); stats.vs[ui.difficulty][0]++;
        if (ui.game === '9ball') stats.nineWins++;
        if (code === 'nine-break') stats.breakNines++;
        add('Win vs ' + cap(ui.difficulty) + ' computer', Math.round(100 * mult));
        if (stats.streak >= 2) add('Win streak x' + stats.streak, Math.min(5, stats.streak) * 10);
      } else { stats.losses++; stats.streak = 0; stats.vs[ui.difficulty][1]++; add('Good game', 20); }
      add('Balls potted', r.pots * 5);
      add('Bank shots and combos', (r.banks + r.combos) * 10);
      if (r.bestRun >= 3) add('Best run (' + r.bestRun + ')', r.bestRun * 5);
    } else {
      add('Local match played', 15);
    }
    saveStats();
    return { lines: lines, before: before, after: stats.xp };
  }

  /* ------------------------------------------------------------------ */
  /* Rendering: player cards                                             */
  /* ------------------------------------------------------------------ */
  var cardsSig = '';
  function groupList(g) { return g === 'solids' ? [1, 2, 3, 4, 5, 6, 7] : [9, 10, 11, 12, 13, 14, 15]; }
  function onTable(n) { return !S || !S.ballsOnTable || S.ballsOnTable.indexOf(n) >= 0; }

  function renderCards() {
    var st = S || { phase: 'aiming', turn: 0, players: [{}, {}], ballsOnTable: null, pottedAll: [] };
    var sig = JSON.stringify([ui.mode, ui.difficulty, st.turn, st.phase, st.players, st.ballsOnTable, prefs.names, prefs.avatars, ui.shots, st.game, st.lowest, stats.xp]);
    if (sig === cardsSig) return;
    cardsSig = sig;
    var practice = ui.mode === 'practice';
    for (var i = 0; i < 2; i++) {
      var card = $('.cp-card-' + i);
      if (practice && i === 1) { card.hidden = true; continue; }
      card.hidden = false;
      var p = (st.players && st.players[i]) || {};
      var active = st.phase !== 'gameOver' && (practice || st.turn === i);
      var editable = !(ui.mode === 'cpu' && i === 1);
      var name = nameFor(i);
      var sub, balls = '';
      if (practice) {
        var potted = 0;
        for (var n = 1; n <= 15; n++) if (!onTable(n)) potted++;
        sub = 'Solo practice &middot; <b>' + potted + '</b> / 15 pocketed';
        for (var m = 1; m <= 15; m++) balls += ballHTML(m, onTable(m) ? '' : 'is-potted');
      } else if (st.game === '9ball') {
        var mine = (p.potted || []).slice().sort(function (a, b) { return a - b; });
        sub = active && st.lowest ? 'Ball on <span class="cp-on-ball">' + ballHTML(st.lowest) + '</span>' : '9-ball';
        if (mine.length) mine.forEach(function (b) { balls += ballHTML(b); });
        else balls = '<span class="cp-rack-empty">No balls sunk yet</span>';
      } else {
        var g = p.group || null;
        sub = g ? (g === 'solids' ? 'Solids' : 'Stripes') : 'Open table';
        if (g) {
          var list = groupList(g);
          var left = 0;
          list.forEach(function (b) { if (onTable(b)) left++; balls += ballHTML(b, onTable(b) ? '' : 'is-potted'); });
          var live = left === 0;
          balls += '<span class="cp-ball-8wrap' + (live ? ' is-live' : '') + '" title="' + (live ? 'The 8 is live: call a pocket and sink it' : 'The 8 unlocks when your group is clear') + '">' + ballHTML(8, live ? '' : 'is-locked') + (live ? '' : '<span class="cp-lock">' + ICON.lock + '</span>') + '</span>';
        } else {
          for (var k = 0; k < 7; k++) balls += '<span class="cp-slot"></span>';
          balls += '<span class="cp-ball-8wrap" title="The 8 unlocks when your group is clear">' + ballHTML(8, 'is-locked') + '<span class="cp-lock">' + ICON.lock + '</span></span>';
        }
      }
      var tag = '';
      if (ui.mode === 'cpu' && i === 1) tag = '<span class="cp-tag is-' + ui.difficulty + '">' + BOTS[ui.difficulty].name + '</span>';
      var timed = card.classList.contains('is-timed'), hurry = card.classList.contains('is-hurry');
      card.className = 'cp-card cp-card-' + i + (active ? ' is-active' : '') + (st.phase === 'gameOver' && st.winner === i ? ' is-winner' : '') +
        (timed ? ' is-timed' : '') + (hurry ? ' is-hurry' : '');
      var lv = slotKey(i) === 'me' ? levelOf(stats.xp) : 0;
      card.innerHTML =
        '<button type="button" class="cp-avatar' + (editable ? '' : ' is-static') + '" ' + (editable ? 'aria-label="Change avatar for ' + esc(name) + '" title="Change avatar"' : 'tabindex="-1" aria-hidden="true"') + ' data-slot="' + i + '">' +
        '<span class="cp-ring"></span><span class="cp-clock" aria-hidden="true"></span><span class="cp-av-disc">' + avatarMarkup(i) + '</span>' +
        '<span class="cp-clock-num" aria-hidden="true"></span>' +
        (lv ? '<span class="cp-lv" title="Level ' + lv + ' ' + rankOf(lv) + '">' + lv + '</span>' : '') + '</button>' +
        '<div class="cp-card-info">' +
        '<div class="cp-name-row">' +
        (editable ? '<button type="button" class="cp-name" data-slot="' + i + '" title="Click to rename" aria-label="Rename ' + esc(name) + '"><span class="cp-name-text">' + esc(name) + '</span>' + ICON.pencil + '</button>'
          : '<span class="cp-name is-static"><span class="cp-name-text">' + esc(name) + '</span></span>') +
        tag + '</div>' +
        '<div class="cp-group' + (practice ? '' : (p.group ? ' is-' + p.group : ' is-open')) + '">' + sub + '</div>' +
        '<div class="cp-rack" aria-label="' + esc(name) + ' balls">' + balls + '</div>' +
        '</div>' +
        (practice ? '<div class="cp-practice-side"><span class="cp-practice-k">Shots</span><span class="cp-practice-v">' + ui.shots + '</span><span class="cp-practice-k">' + (stats.bestClear ? 'Best ' + stats.bestClear : 'Unlimited') + '</span></div>' : '');
    }
    paintClock();
  }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }

  function renderVs() {
    var vs = $('.cp-vs');
    var st = S;
    var badge = (ui.mode === 'cpu' ? cap(ui.difficulty) + ' computer' : ui.mode === 'local' ? 'Local match' : 'Practice') + ' · ' + (ui.game === '9ball' ? '9-ball' : '8-ball');
    $('.cp-vs-badge', vs).textContent = badge;
    var sc = ui.match && ui.mode !== 'practice' ? ui.match.score : null;
    var word = $('.cp-vs-word', vs);
    word.textContent = sc ? sc[0] + ' – ' + sc[1] : 'VS';
    word.classList.toggle('is-score', !!sc);
    word.setAttribute('title', sc ? 'Racks won this session' : '');
    var t = '';
    if (st) {
      var who = nameFor(st.turn === 1 ? 1 : 0);
      switch (st.phase) {
        case 'cpuThinking': t = who + ' is lining up'; break;
        case 'moving': t = 'Balls rolling'; break;
        case 'ballInHand': t = who + ': ball in hand'; break;
        case 'callPocket': t = who + ': call the 8'; break;
        case 'gameOver': t = st.winner == null ? 'Rack over' : (nameFor(st.winner) === 'You' ? 'You win' : nameFor(st.winner) + ' wins'); break;
        default: {
          var gp = st.players && st.players[st.turn] && st.players[st.turn].group;
          t = who + ' \u00b7 ' + (st.isBreak ? 'Break' : st.game === '9ball' ? 'on the ' + st.lowest : gp ? cap(gp) : 'Open table');
        }
      }
    }
    var turnEl = $('.cp-vs-turn', vs);
    turnEl.textContent = t;
    vs.classList.toggle('is-thinking', !!st && st.phase === 'cpuThinking');
    vs.setAttribute('data-turn', st ? String(st.turn) : '0');
  }

  function renderHint() {
    var st = S;
    var human = st && isHumanTurn(st);
    if (human && st.phase === 'ballInHand') {
      hint.innerHTML = ICON.hand + (st.cueMove === 'kitchen'
        ? '<span><b>Break set-up.</b> Drop the cue ball anywhere behind the line, then aim at the rack.</span>'
        : '<span><b>Ball in hand.</b> Drag the cue ball to any clear spot, then aim and shoot.</span>');
      hint.hidden = false;
    } else if (human && st.phase === 'aiming' && st.cueMove && !ui.movedHint) {
      var html = ICON.hand + '<span><b>' + (st.cueMove === 'kitchen' ? 'Your break.' : 'Ball in hand.') + '</b> Grab the cue ball to move it' + (st.cueMove === 'kitchen' ? ' behind the line' : '') + ', or just aim and shoot.</span>';
      var hk = st.shots + ':' + st.turn + ':' + st.cueMove;
      if (ui.hintKey !== hk) {
        ui.hintKey = hk;
        hint.innerHTML = html; hint.hidden = false; hint.classList.add('is-soft');
        clearTimeout(ui.hintTimer);
        ui.hintTimer = setTimeout(function () { if (hint.classList.contains('is-soft')) hint.hidden = true; }, 5000);
      }
      return;
    } else hint.hidden = true;
    hint.classList.remove('is-soft');
  }

  /* ------------------------------------------------------------------ */
  /* Pocket call prompt                                                  */
  /* ------------------------------------------------------------------ */
  var POCKETS = [
    { id: 0, label: 'Top left' }, { id: 1, label: 'Top middle' }, { id: 2, label: 'Top right' },
    { id: 3, label: 'Bottom left' }, { id: 4, label: 'Bottom middle' }, { id: 5, label: 'Bottom right' }
  ];
  function renderCall() {
    var layer = $('.cp-call');
    var show = S && S.phase === 'callPocket' && isHumanTurn(S);
    if (!show) { if (!layer.hidden) hideLayer('.cp-call'); return; }
    if (!layer.hidden) return;
    var who = nameFor(S.turn === 1 ? 1 : 0);
    var btns = POCKETS.map(function (p) {
      return '<button type="button" class="cp-pocket cp-pocket-' + p.id + '" data-pocket="' + p.id + '" aria-label="' + p.label + ' pocket"><span class="cp-pocket-hole"></span><span class="cp-pocket-lbl">' + p.label + '</span></button>';
    }).join('');
    layer.innerHTML = '<div class="cp-sheet cp-call-sheet" role="dialog" aria-modal="false" aria-labelledby="cp-call-t">' +
      '<div class="cp-call-text"><div class="cp-call-title">' + ballHTML(8, 'cp-ball-lg') + '<h3 id="cp-call-t">' + (who === 'You' ? 'Call your pocket' : esc(who) + ', call your pocket') + '</h3></div>' +
      '<p>Click a pocket here or on the table (keys 1 to 6). Sink the 8 in any other pocket and you lose.</p></div>' +
      '<div class="cp-mini-table"><div class="cp-mini-felt"></div>' + btns + '</div>' +
      '</div>';
    showLayer('.cp-call');
    var first = $('.cp-pocket', layer);
    if (first) first.focus({ preventScroll: true });
  }
  $('.cp-call').addEventListener('click', function (e) {
    var b = e.target.closest('[data-pocket]');
    if (!b) return;
    var id = parseInt(b.getAttribute('data-pocket'), 10);
    hideLayer('.cp-call');
    call('callPocket', id);
    showStatus(POCKETS[id].label + ' pocket called. Sink the 8 there to win.', 'info');
  });

  /* ------------------------------------------------------------------ */
  /* Toasts and status                                                   */
  /* ------------------------------------------------------------------ */
  var KIND_ICON = { foul: ICON.alert, pot: ICON.check, turn: ICON.arrow, win: ICON.trophy, lose: ICON.info, info: ICON.info };
  var KIND_TITLE = { foul: 'Foul', pot: 'Potted', turn: 'Turn', win: 'Winner', lose: 'Game over', info: '' };
  function toast(text, kind) {
    if (!KIND_ICON[kind]) kind = 'info';
    var t = el('div', 'cp-toast is-' + kind);
    t.setAttribute('data-text', text);
    t.innerHTML = '<span class="cp-toast-ico">' + KIND_ICON[kind] + '</span><span class="cp-toast-body">' +
      (KIND_TITLE[kind] ? '<b>' + KIND_TITLE[kind] + '</b>' : '') + '<span>' + esc(text) + '</span></span>';
    toasts.appendChild(t);
    while (toasts.children.length > 3) toasts.removeChild(toasts.firstChild);
    var life = kind === 'foul' ? 5200 : kind === 'info' ? 3600 : 2600;
    window.setTimeout(function () { t.classList.add('is-leaving'); }, life);
    window.setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, life + 400);
  }
  function showStatus(text, kind) {
    statusText.textContent = text;
    statusBox.setAttribute('data-kind', kind || 'info');
  }

  /* ------------------------------------------------------------------ */
  /* Power, spin, shoot                                                  */
  /* ------------------------------------------------------------------ */
  function paintMeter() {
    var live = ui.livePower != null;
    var p = live ? ui.livePower : ui.slider;
    meter.style.setProperty('--p', p.toFixed(3));
    meter.classList.toggle('is-live', live);
    meterVal.textContent = Math.round(p * 100) + '%';
    $('.cp-meter-label').textContent = live ? 'Pulling' : 'Power';
  }
  range.addEventListener('input', function () {
    ui.slider = clamp(parseInt(range.value, 10) / 100, 0, 1);
    call('setPower', ui.slider);
    paintMeter();
  });
  range.addEventListener('keydown', function (e) { e.stopPropagation(); });

  function canShoot() {
    return !!S && S.phase === 'aiming' && isHumanTurn(S);
  }
  function syncShoot() {
    var ok = canShoot();
    shootBtn.disabled = !ok;
    shootBtn.setAttribute('aria-label', 'Shoot at ' + Math.round(ui.slider * 100) + '% power');
  }
  shootBtn.addEventListener('click', function () {
    if (!canShoot()) return;
    if (ui.slider < 0.03) { ui.slider = 0.03; range.value = 3; paintMeter(); }
    call('setPower', ui.slider);
    call('shoot');
  });

  function paintSpin() {
    var dot = $('.cp-spin-dot');
    dot.style.left = (50 + ui.spin.x * 36) + '%';
    dot.style.top = (50 - ui.spin.y * 36) + '%';
    var parts = [];
    if (ui.spin.y > 0.15) parts.push('top spin'); else if (ui.spin.y < -0.15) parts.push('back spin');
    if (ui.spin.x > 0.15) parts.push('right english'); else if (ui.spin.x < -0.15) parts.push('left english');
    spinBtn.setAttribute('aria-label', 'Cue ball spin: ' + (parts.length ? parts.join(', ') : 'centre') + '. Click the ball or use arrow keys; 0 resets.');
    spinBtn.classList.toggle('is-set', parts.length > 0);
  }
  function setSpin(x, y) {
    var r = Math.sqrt(x * x + y * y);
    if (r > 1) { x /= r; y /= r; }
    ui.spin = { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
    call('setSpin', ui.spin.x, ui.spin.y);
    paintSpin();
  }
  spinBtn.addEventListener('click', function (e) {
    var r = spinBtn.getBoundingClientRect();
    if (e.detail === 0) return; /* keyboard activation: ignore */
    var x = ((e.clientX - r.left) / r.width - 0.5) / 0.36;
    var y = -((e.clientY - r.top) / r.height - 0.5) / 0.36;
    if (Math.abs(x) < 0.12 && Math.abs(y) < 0.12) { x = 0; y = 0; }
    setSpin(x, y);
  });
  spinBtn.addEventListener('dblclick', function () { setSpin(0, 0); });
  spinBtn.addEventListener('keydown', function (e) {
    var d = 0.25, k = e.key;
    if (k === 'ArrowLeft') setSpin(ui.spin.x - d, ui.spin.y);
    else if (k === 'ArrowRight') setSpin(ui.spin.x + d, ui.spin.y);
    else if (k === 'ArrowUp') setSpin(ui.spin.x, ui.spin.y + d);
    else if (k === 'ArrowDown') setSpin(ui.spin.x, ui.spin.y - d);
    else if (k === '0' || k === 'Home') setSpin(0, 0);
    else return;
    e.preventDefault(); e.stopPropagation();
  });

  /* ------------------------------------------------------------------ */
  /* Top bar                                                             */
  /* ------------------------------------------------------------------ */
  var CUE_INFO = {
    neon: 'Neon tide', solar: 'Solar flare', aurora: 'Aurora', classic: 'Classic maple'
  };
  function syncBar() {
    $all('[data-mode]', bar).forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-mode') === ui.mode)); });
    $all('[data-diff]', bar).forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-diff') === ui.difficulty)); });
    $all('[data-game]', bar).forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-game') === ui.game)); });
    root.setAttribute('data-game', ui.game);
    $('.cp-seg-diff').hidden = ui.mode !== 'cpu';
    var sb = $('.cp-sound-btn');
    sb.innerHTML = ui.sound ? ICON.volume : ICON.mute;
    sb.setAttribute('aria-pressed', String(ui.sound));
    sb.setAttribute('aria-label', ui.sound ? 'Sound on' : 'Sound off');
    $('.cp-cue-swatch').setAttribute('data-cue', ui.cue);
    $('.cp-cue-btn').setAttribute('aria-label', 'Cue style: ' + CUE_INFO[ui.cue]);
  }
  bar.addEventListener('click', function (e) {
    var m = e.target.closest('[data-mode]');
    if (m) { var mv = m.getAttribute('data-mode'); if (mv !== ui.mode || (S && S.phase === 'gameOver')) guardedStart(mv); return; }
    var d = e.target.closest('[data-diff]');
    if (d) { var dv = d.getAttribute('data-diff'); if (dv !== ui.difficulty) guardedStart(null, dv); return; }
    var gt = e.target.closest('[data-game]');
    if (gt) { var gv = gt.getAttribute('data-game'); if (gv !== ui.game) guardedStart(null, null, gv); return; }
  });

  /* settings popover: shot clock + aim guide */
  var setPop = $('.cp-set-pop'), setBtn = $('.cp-set-btn');
  var GUIDE_INFO = {
    full: ['Full', 'Simulated paths for both balls, banks and where the cue ball stops'],
    standard: ['Standard', 'Object-ball line plus the cue ball’s real path with your spin and power'],
    pro: ['Pro', 'Short straight lines only, for players who know their angles']
  };
  function renderSetPop() {
    setPop.innerHTML =
      '<div class="cp-pop-title">' + ICON.clock + ' Shot clock</div>' +
      '<div class="cp-set-row" role="radiogroup" aria-label="Shot clock">' +
      CLOCKS.map(function (c) { return '<button type="button" class="cp-chip" role="radio" data-clock="' + c + '" aria-checked="' + (c === ui.clock) + '" aria-pressed="' + (c === ui.clock) + '">' + (c ? c + 's' : 'Off') + '</button>'; }).join('') +
      '</div><p class="cp-set-note">Runs out and it’s a foul: ball in hand to your opponent. Never runs in practice.</p>' +
      '<div class="cp-pop-title">Aim guide</div>' +
      '<div class="cp-set-list" role="radiogroup" aria-label="Aim guide">' +
      GUIDES.map(function (g) {
        return '<button type="button" class="cp-set-opt" role="radio" data-guide="' + g + '" aria-checked="' + (g === ui.guide) + '"><b>' + GUIDE_INFO[g][0] + '</b><span>' + GUIDE_INFO[g][1] + '</span></button>';
      }).join('') +
      '</div><p class="cp-set-note">Practice always shows the full guide unless you pick Pro.</p>';
  }
  setBtn.addEventListener('click', function () {
    if (setPop.hidden) { renderSetPop(); openPop(setPop, setBtn); var f = $('[aria-checked="true"]', setPop); if (f) f.focus(); }
    else closePops();
  });
  setPop.addEventListener('click', function (e) {
    var c = e.target.closest('[data-clock]'), g = e.target.closest('[data-guide]');
    if (c) { ui.clock = parseInt(c.getAttribute('data-clock'), 10); prefs.clock = ui.clock; call('setShotClock', ui.clock); }
    else if (g) { ui.guide = g.getAttribute('data-guide'); prefs.guide = ui.guide; call('setGuide', ui.guide); }
    else return;
    savePrefs(); renderSetPop();
    var f = $(c ? '[data-clock="' + ui.clock + '"]' : '[data-guide="' + ui.guide + '"]', setPop); if (f) f.focus();
  });
  $('.cp-stats-btn').addEventListener('click', openStats);
  $('.cp-sound-btn').addEventListener('click', toggleSound);
  function toggleSound() {
    ui.sound = !ui.sound; prefs.sound = ui.sound; savePrefs();
    call('setSound', ui.sound); syncBar();
  }
  $('.cp-rack-btn').addEventListener('click', newRack);
  function newRack() {
    if (inProgress()) confirmDialog('Re-rack the balls?', 'The current game will end and a new rack starts.', 'New rack', function () { startGame(); });
    else startGame();
  }
  $('.cp-help-btn').addEventListener('click', openHelp);
  $('.cp-fs-btn').addEventListener('click', toggleFullscreen);

  /* cue picker */
  var cuePop = $('.cp-cue-pop');
  var cueBtn = $('.cp-cue-btn');
  cuePop.innerHTML = CUES.map(function (c) {
    return '<button type="button" class="cp-cue-opt" role="menuitemradio" data-cue="' + c + '"><span class="cp-cue-swatch" data-cue="' + c + '"></span><span>' + CUE_INFO[c] + '</span></button>';
  }).join('');
  function syncCuePop() {
    $all('.cp-cue-opt', cuePop).forEach(function (o) { o.setAttribute('aria-checked', String(o.getAttribute('data-cue') === ui.cue)); });
  }
  cueBtn.addEventListener('click', function () {
    if (cuePop.hidden) { syncCuePop(); openPop(cuePop, cueBtn); var c = $('[aria-checked="true"]', cuePop); if (c) c.focus(); }
    else closePops();
  });
  cuePop.addEventListener('click', function (e) {
    var o = e.target.closest('[data-cue]');
    if (!o) return;
    ui.cue = o.getAttribute('data-cue'); prefs.cue = ui.cue; savePrefs();
    call('setCueStyle', ui.cue); syncBar(); closePops(); cueBtn.focus();
  });

  /* ------------------------------------------------------------------ */
  /* Popovers (cue, avatar)                                              */
  /* ------------------------------------------------------------------ */
  var openPopEl = null, popOwner = null;
  function openPop(pop, owner) {
    closePops();
    pop.hidden = false; openPopEl = pop; popOwner = owner;
    if (owner) owner.setAttribute('aria-expanded', 'true');
  }
  function closePops() {
    if (openPopEl) openPopEl.hidden = true;
    if (popOwner) popOwner.setAttribute('aria-expanded', 'false');
    openPopEl = null; popOwner = null;
  }
  document.addEventListener('pointerdown', function (e) {
    if (!openPopEl) return;
    if (openPopEl.contains(e.target) || (popOwner && popOwner.contains(e.target))) return;
    closePops();
  }, true);

  var avatarPop = $('.cp-avatar-pop');
  function openAvatarPicker(slot, btn) {
    var k = slotKey(slot);
    if (!k) return;
    var cur = avatarIndex(slot);
    avatarPop.innerHTML = '<div class="cp-pop-title">Pick an avatar for ' + esc(nameFor(slot)) + '</div><div class="cp-av-grid">' +
      AVATARS.map(function (a, i) {
        return '<button type="button" class="cp-av-opt" data-av="' + i + '" aria-pressed="' + (i === cur) + '" aria-label="' + a.name + '" title="' + a.name + '">' + avatarSVG(a) + '</button>';
      }).join('') + '</div>';
    avatarPop.setAttribute('data-slot', String(slot));
    openPop(avatarPop, btn);
    var ar = app.getBoundingClientRect(), br = btn.getBoundingClientRect();
    var pw = avatarPop.offsetWidth;
    var left = slot === 1 && ui.mode !== 'practice' ? br.right - ar.left - pw : br.left - ar.left;
    left = clamp(left, 8, Math.max(8, ar.width - pw - 8));
    avatarPop.style.left = left + 'px';
    avatarPop.style.top = (br.bottom - ar.top + 8) + 'px';
    var c = $('[aria-pressed="true"]', avatarPop);
    if (c) c.focus({ preventScroll: true });
  }
  avatarPop.addEventListener('click', function (e) {
    var o = e.target.closest('[data-av]');
    if (!o) return;
    var slot = parseInt(avatarPop.getAttribute('data-slot'), 10);
    prefs.avatars[slotKey(slot)] = parseInt(o.getAttribute('data-av'), 10);
    savePrefs(); closePops(); cardsSig = ''; renderCards();
    var b = $('.cp-card-' + slot + ' .cp-avatar'); if (b) b.focus({ preventScroll: true });
  });

  playersRow.addEventListener('click', function (e) {
    var av = e.target.closest('.cp-avatar');
    if (av && !av.classList.contains('is-static')) {
      var slot = parseInt(av.getAttribute('data-slot'), 10);
      if (openPopEl === avatarPop && avatarPop.getAttribute('data-slot') === String(slot)) closePops();
      else openAvatarPicker(slot, av);
      return;
    }
    var nm = e.target.closest('button.cp-name');
    if (nm) beginRename(parseInt(nm.getAttribute('data-slot'), 10), nm);
  });

  /* rename */
  function beginRename(slot, btn) {
    var k = slotKey(slot);
    if (!k) return;
    var input = el('input', 'cp-name-input');
    input.type = 'text'; input.maxLength = 14; input.value = nameFor(slot);
    input.setAttribute('aria-label', 'Player name');
    input.setAttribute('autocomplete', 'off');
    btn.replaceWith(input);
    input.focus(); input.select();
    var done = false;
    function finish(save) {
      if (done) return; done = true;
      if (save) {
        var v = input.value.replace(/\s+/g, ' ').trim().slice(0, 14);
        var other = ui.mode === 'local' ? nameFor(1 - slot) : null;
        if (v && v.toLowerCase() === 'computer' && ui.mode === 'cpu') v = '';
        if (v && other && v.toLowerCase() === other.toLowerCase()) v = v + ' 2';
        prefs.names[k] = v || DEFAULT_NAMES[k];
        savePrefs();
        if (game && typeof game.setPlayerNames === 'function') call('setPlayerNames', playersArg().map(function (p) { return p.name; }));
        else if (S && S.phase !== 'gameOver' && !inProgress() && !ui.shots) call('newGame', { mode: ui.mode, difficulty: ui.difficulty, players: playersArg() });
        else if (S && S.phase !== 'gameOver') toast('Name saved. Game messages use it from the next rack.', 'info');
      }
      cardsSig = ''; renderCards(); renderVs();
      var nb = $('.cp-card-' + slot + ' button.cp-name'); if (nb) nb.focus({ preventScroll: true });
    }
    input.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    });
    input.addEventListener('keyup', function (e) { e.stopPropagation(); });
    input.addEventListener('blur', function () { finish(true); });
  }

  /* ------------------------------------------------------------------ */
  /* Layers: modal helpers                                               */
  /* ------------------------------------------------------------------ */
  var lastFocus = null;
  function showLayer(sel) {
    var l = $(sel); l.hidden = false;
    requestAnimationFrame(function () { l.classList.add('is-open'); });
    syncPause();
  }
  function hideLayer(sel) {
    var l = $(sel); l.classList.remove('is-open'); l.hidden = true;
    syncPause();
  }
  /* the shot clock stands still while a window covers the table or the tab is hidden */
  function syncPause() {
    if (!game) return;
    call('setClockPaused', !!topModal() || document.hidden);
  }
  document.addEventListener('visibilitychange', syncPause);
  function trapFocus(layer, e) {
    var f = $all('button:not([disabled]), [href], input, [tabindex]:not([tabindex="-1"])', layer).filter(function (n) { return n.offsetParent !== null; });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  function openModal(sel) {
    lastFocus = document.activeElement;
    showLayer(sel);
    var l = $(sel);
    var f = $('[data-autofocus]', l) || $('button', l);
    if (f) f.focus({ preventScroll: true });
  }
  function closeModal(sel) {
    hideLayer(sel);
    if (lastFocus && lastFocus.focus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
    lastFocus = null;
  }
  function topModal() {
    var order = ['.cp-confirm', '.cp-help', '.cp-stats', '.cp-over', '.cp-start'];
    for (var i = 0; i < order.length; i++) if (!$(order[i]).hidden) return order[i];
    return null;
  }

  /* confirm mini dialog */
  var confirmCb = null;
  function confirmDialog(title, body, okLabel, cb) {
    confirmCb = cb;
    var l = $('.cp-confirm');
    l.innerHTML = '<div class="cp-sheet cp-confirm-sheet" role="alertdialog" aria-modal="true" aria-labelledby="cp-cf-t" aria-describedby="cp-cf-b">' +
      '<h3 id="cp-cf-t">' + esc(title) + '</h3><p id="cp-cf-b">' + esc(body) + '</p>' +
      '<div class="cp-sheet-actions"><button type="button" class="cp-btn cp-btn-ghost" data-cf="no" data-autofocus>Keep playing</button>' +
      '<button type="button" class="cp-btn cp-btn-cta" data-cf="yes">' + esc(okLabel) + '</button></div></div>';
    openModal('.cp-confirm');
  }
  $('.cp-confirm').addEventListener('click', function (e) {
    var b = e.target.closest('[data-cf]');
    if (!b && e.target !== e.currentTarget) return;
    var yes = b && b.getAttribute('data-cf') === 'yes';
    var cb = confirmCb; confirmCb = null;
    closeModal('.cp-confirm');
    if (yes && cb) cb();
    syncBar();
  });

  /* help */
  function kbd(k) { return '<kbd>' + k + '</kbd>'; }
  $('.cp-help').innerHTML =
    '<div class="cp-sheet cp-help-sheet" role="dialog" aria-modal="true" aria-labelledby="cp-help-t">' +
    '<button type="button" class="cp-close" data-close aria-label="Close">' + ICON.close + '</button>' +
    '<h3 id="cp-help-t">How to play Corner Pocket</h3>' +
    '<div class="cp-help-grid">' +
    '<section><h4>Shooting</h4><ol class="cp-steps">' +
    '<li><b>Aim</b> by moving the mouse. The ghost ball shows where the cue ball meets the object ball.</li>' +
    '<li><b>Hold</b> the mouse button and <b>pull back</b> to set power. Watch the power bar.</li>' +
    '<li><b>Release</b> to shoot. A click without pulling does nothing, and Esc cancels.</li>' +
    '<li>Prefer buttons? Set the power slider and press <b>Shoot</b>. Click the small cue ball to add spin: the cyan line shows where the cue ball really goes with that spin and power.</li>' +
    '<li><b>Fine aim:</b> scroll the mouse wheel, or hold <b>Shift</b> while you move the mouse.</li>' +
    '<li>On the break, and with ball in hand, <b>grab the cue ball</b> to move it before you shoot.</li>' +
    '</ol></section>' +
    '<section><h4>8-ball</h4><ul class="cp-rules">' +
    '<li>Break from behind the line. Pot a ball or drive four to a cushion, or the table is re-racked for the opponent.</li>' +
    '<li>The table stays open after the break. Your first legal pot decides Solids or Stripes.</li>' +
    '<li>Hit your own group first, then pot a ball or send any ball to a cushion.</li>' +
    '<li>Clear your group, call a pocket, then sink the 8 there to win. An early 8 or the wrong pocket loses.</li>' +
    '</ul><h4 class="cp-h4-gap">9-ball</h4><ul class="cp-rules">' +
    '<li>Always hit the lowest numbered ball first. Pot any ball on a legal shot and you shoot again.</li>' +
    '<li>Sink the 9 on any legal shot to win, even on the break or off a combination.</li>' +
    '<li>A weak break (nothing potted, fewer than four balls to a cushion) is a foul.</li>' +
    '</ul><h4 class="cp-h4-gap">Fouls and the clock</h4><ul class="cp-rules">' +
    '<li>Any foul gives your opponent ball in hand anywhere on the table.</li>' +
    '<li>With the shot clock on, running out of time is a foul. Change it in the settings menu.</li>' +
    '</ul></section>' +
    '<section class="cp-keys"><h4>Keyboard</h4><dl>' +
    '<dt>' + kbd('&larr;') + kbd('&rarr;') + '</dt><dd>Fine-tune aim</dd>' +
    '<dt>' + kbd('&uarr;') + kbd('&darr;') + '</dt><dd>Super-fine aim</dd>' +
    '<dt>' + kbd('Space') + kbd('Enter') + '</dt><dd>Shoot with slider power</dd>' +
    '<dt>' + kbd('B') + '</dt><dd>Pick up the cue ball (break and ball in hand)</dd>' +
    '<dt>' + kbd('Esc') + '</dt><dd>Cancel the pull or close a window</dd>' +
    '<dt>' + kbd('N') + '</dt><dd>New rack</dd>' +
    '<dt>' + kbd('F') + '</dt><dd>Fullscreen</dd>' +
    '<dt>' + kbd('M') + '</dt><dd>Sound on or off</dd>' +
    '<dt>' + kbd('H') + kbd('?') + '</dt><dd>This help</dd>' +
    '</dl></section>' +
    '</div>' +
    '<div class="cp-sheet-actions"><button type="button" class="cp-btn cp-btn-cta" data-close data-autofocus>Got it</button></div>' +
    '</div>';
  function openHelp() { closePops(); openModal('.cp-help'); }

  /* stats */
  function xpBar(xp) {
    var lv = levelOf(xp), lo = levelFloor(lv), hi = levelFloor(lv + 1);
    return { lv: lv, pct: clamp((xp - lo) / (hi - lo), 0, 1), toNext: hi - xp };
  }
  function openStats() {
    closePops();
    var b = xpBar(stats.xp), winPct = stats.played ? Math.round(100 * stats.wins / stats.played) : 0;
    function tile(k, v) { return '<div class="cp-stat"><span class="cp-stat-v">' + v + '</span><span class="cp-stat-k">' + k + '</span></div>'; }
    function vs(d) { var r = stats.vs[d]; return '<div class="cp-vsrow"><span class="cp-tag is-' + d + '">' + BOTS[d].name + '</span><b>' + r[0] + '</b> won <span>&middot;</span> <b>' + r[1] + '</b> lost</div>'; }
    $('.cp-stats').innerHTML =
      '<div class="cp-sheet cp-stats-sheet" role="dialog" aria-modal="true" aria-labelledby="cp-stats-t">' +
      '<button type="button" class="cp-close" data-close aria-label="Close">' + ICON.close + '</button>' +
      '<div class="cp-stats-head"><span class="cp-lv cp-lv-lg">' + b.lv + '</span><div><span class="cp-over-kicker">' + rankOf(b.lv) + '</span>' +
      '<h3 id="cp-stats-t">Level ' + b.lv + '</h3><div class="cp-xp"><span style="width:' + (b.pct * 100).toFixed(1) + '%"></span></div>' +
      '<p class="cp-xp-note">' + stats.xp + ' XP &middot; ' + b.toNext + ' to level ' + (b.lv + 1) + '</p></div></div>' +
      '<div class="cp-stat-grid">' +
      tile('Games vs computer', stats.played) + tile('Win rate', winPct + '%') + tile('Win streak', stats.streak) + tile('Best streak', stats.bestStreak) +
      tile('Balls potted', stats.pots) + tile('Best run', stats.bestRun) + tile('Banks and combos', stats.banks + stats.combos) +
      tile('Fastest clearance', stats.bestClear ? stats.bestClear + ' shots' : '&ndash;') +
      '</div>' +
      '<div class="cp-vslist">' + vs('easy') + vs('medium') + vs('hard') + '</div>' +
      '<p class="cp-set-note">Stats live in this browser only. Earn XP by beating the computer, potting balls, banks, combos and long runs.</p>' +
      '<div class="cp-sheet-actions"><button type="button" class="cp-btn cp-btn-ghost" data-reset-stats>Reset stats</button><button type="button" class="cp-btn cp-btn-cta" data-close data-autofocus>Close</button></div>' +
      '</div>';
    openModal('.cp-stats');
  }
  $('.cp-stats').addEventListener('click', function (e) {
    if (e.target.closest('[data-reset-stats]')) {
      closeModal('.cp-stats');
      confirmDialog('Reset your stats?', 'Your level, XP and records in this browser go back to zero.', 'Reset', function () {
        try { window.localStorage.removeItem(STATS_KEY); } catch (er) { /* ignore */ }
        stats = loadStats(); cardsSig = ''; renderCards();
      });
      return;
    }
    if (e.target === e.currentTarget || e.target.closest('[data-close]')) closeModal('.cp-stats');
  });
  $('.cp-help').addEventListener('click', function (e) {
    if (e.target === e.currentTarget || e.target.closest('[data-close]')) closeModal('.cp-help');
  });

  /* ------------------------------------------------------------------ */
  /* Start overlay                                                       */
  /* ------------------------------------------------------------------ */
  function renderStart() {
    var l = $('.cp-start');
    l.innerHTML =
      '<div class="cp-start-inner" role="dialog" aria-modal="true" aria-labelledby="cp-start-t">' +
      '<div class="cp-start-head"><span class="cp-pill">Free to play</span><h3 id="cp-start-t">How do you want to play?</h3>' +
      '<div class="cp-start-game" role="group" aria-label="Game type">' +
      '<button type="button" class="cp-chip" data-sgame="8ball" aria-pressed="' + (ui.game === '8ball') + '">' + ballHTML(8) + '8-ball</button>' +
      '<button type="button" class="cp-chip" data-sgame="9ball" aria-pressed="' + (ui.game === '9ball') + '">' + ballHTML(9) + '9-ball</button>' +
      '</div></div>' +
      '<div class="cp-start-cards">' +
      '<button type="button" class="cp-mode-card" data-start="practice" data-autofocus>' +
      '<span class="cp-mode-art cp-art-practice">' + ballHTML(1) + ballHTML(11) + ballHTML(6) + '</span>' +
      '<span class="cp-mode-name">Practice</span><span class="cp-mode-desc">Solo table, unlimited shots</span></button>' +
      '<div class="cp-mode-card is-cpu" data-start="cpu" role="button" tabindex="0">' +
      '<span class="cp-mode-art cp-art-cpu"><span class="cp-mini-av">' + botSVG(BOTS[ui.difficulty]) + '</span></span>' +
      '<span class="cp-mode-name">Play computer</span>' +
      '<span class="cp-diff-chips" role="group" aria-label="Difficulty">' +
      DIFFS.map(function (d) { return '<button type="button" class="cp-chip" data-sdiff="' + d + '" aria-pressed="' + (d === ui.difficulty) + '">' + cap(d) + '</button>'; }).join('') +
      '</span></div>' +
      '<button type="button" class="cp-mode-card" data-start="local">' +
      '<span class="cp-mode-art cp-art-local"><span class="cp-mini-av">' + avatarSVG(AVATARS[prefs.avatars.l0 != null ? prefs.avatars.l0 : 1]) + '</span><span class="cp-mini-av">' + avatarSVG(AVATARS[prefs.avatars.l1 != null ? prefs.avatars.l1 : 4]) + '</span></span>' +
      '<span class="cp-mode-name">2 players</span><span class="cp-mode-desc">Take turns on one device</span></button>' +
      '</div>' +
      '<p class="cp-start-foot">Or just click the table to start practising.</p>' +
      '</div>';
  }
  function openStart() {
    renderStart();
    hideOver();
    openModal('.cp-start');
  }
  function closeStart() {
    hideLayer('.cp-start');
    ui.started = true;
    if (/Pick a mode to start/.test(statusText.textContent)) showStatus(ui.mode === 'practice' ? 'Practice table racked. Grab the cue ball to set up your break, then shoot.' : 'Your break. Aim and shoot.', 'turn');
    try { app.scrollIntoView({ block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' }); } catch (e) { /* ignore */ }
    canvas.focus && canvas.setAttribute('tabindex', '0');
  }
  $('.cp-start').addEventListener('click', function (e) {
    var sg = e.target.closest('[data-sgame]');
    if (sg) {
      e.stopPropagation();
      ui.game = sg.getAttribute('data-sgame'); prefs.game = ui.game; savePrefs();
      $all('[data-sgame]', $('.cp-start')).forEach(function (b) { b.setAttribute('aria-pressed', String(b === sg)); });
      return;
    }
    var chip = e.target.closest('[data-sdiff]');
    if (chip) {
      e.stopPropagation();
      ui.difficulty = chip.getAttribute('data-sdiff');
      prefs.difficulty = ui.difficulty; savePrefs();
      closeStart(); startGame('cpu', ui.difficulty, ui.game);
      return;
    }
    var card = e.target.closest('[data-start]');
    if (card) {
      var m = card.getAttribute('data-start');
      closeStart();
      if (m === 'practice' && ui.mode === 'practice' && !inProgress() && S && S.game === ui.game) { syncBar(); return; }
      startGame(m, null, ui.game);
      return;
    }
    if (!e.target.closest('.cp-start-cards') && !e.target.closest('.cp-start-head')) {
      /* clicked the dimmed table: instant practice */
      closeStart();
      if (ui.mode !== 'practice' || (S && S.game !== ui.game)) startGame('practice', null, ui.game);
    }
  });
  $('.cp-start').addEventListener('keydown', function (e) {
    var card = e.target.closest && e.target.closest('div[data-start]');
    if (card && e.target === card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); closeStart(); startGame('cpu', ui.difficulty, ui.game); }
  });

  /* ------------------------------------------------------------------ */
  /* Game over                                                           */
  /* ------------------------------------------------------------------ */
  function scheduleOver(winner, reason) {
    clearTimeout(ui.overDelay);
    if (reason != null) overInfo.reason = reason;
    if (winner !== undefined) overInfo.winner = winner;
    ui.overDelay = window.setTimeout(showOver, reducedMotion ? 300 : 1000);
  }
  function showOver() {
    if (!S || S.phase !== 'gameOver') return;
    var w = overInfo.winner != null ? overInfo.winner : S.winner;
    var practice = ui.mode === 'practice';
    var humanWon = practice || w == null || ui.mode === 'local' || w === 0;
    var title, kicker;
    if (practice || w == null) { title = 'Rack cleared!'; kicker = 'Practice complete'; }
    else if (ui.mode === 'cpu' && w === 1) { title = 'Computer wins'; kicker = 'So close'; }
    else { title = nameFor(w) === 'You' ? 'You win!' : nameFor(w) + ' wins!'; kicker = ui.mode === 'cpu' ? cap(ui.difficulty) + ' computer beaten' : 'Winner'; }
    var reason = overInfo.reason || (practice ? 'All 15 balls pocketed in ' + ui.shots + ' shots.' : '');
    var av = w == null ? avatarMarkup(0) : avatarMarkup(w);
    var xpHtml = '', x = overInfo.xp;
    if (x && x.lines.length) {
      var b0 = xpBar(x.before), b1 = xpBar(x.after), up = b1.lv > b0.lv;
      xpHtml = '<div class="cp-xpbox">' +
        '<ul>' + x.lines.map(function (r) { return '<li><span>' + esc(r[0]) + '</span><b>+' + r[1] + ' XP</b></li>'; }).join('') + '</ul>' +
        '<div class="cp-xp-row"><span class="cp-lv">' + b1.lv + '</span><div class="cp-xp"><span style="width:' + (b1.pct * 100).toFixed(1) + '%"></span></div></div>' +
        (up ? '<p class="cp-levelup">Level up! You are now level ' + b1.lv + ', ' + rankOf(b1.lv) + '.</p>' : '<p class="cp-xp-note">' + b1.toNext + ' XP to level ' + (b1.lv + 1) + '</p>') +
        '</div>';
    }
    var sc = ui.match && !practice ? '<p class="cp-over-score">Session: ' + esc(nameFor(0)) + ' <b>' + ui.match.score[0] + '</b> &ndash; <b>' + ui.match.score[1] + '</b> ' + esc(nameFor(1)) + '</p>' : '';
    var l = $('.cp-over');
    l.innerHTML =
      '<div class="cp-sheet cp-over-sheet' + (humanWon ? ' is-win' : ' is-lose') + '" role="dialog" aria-modal="true" aria-labelledby="cp-over-t">' +
      '<div class="cp-over-av"><span class="cp-over-burst"></span><span class="cp-av-disc">' + av + '</span><span class="cp-over-medal">' + ICON.trophy + '</span></div>' +
      '<span class="cp-over-kicker">' + esc(kicker) + '</span>' +
      '<h3 id="cp-over-t">' + esc(title) + '</h3>' +
      (reason ? '<p class="cp-over-reason">' + esc(reason) + '</p>' : '') + sc + xpHtml +
      '<div class="cp-sheet-actions"><button type="button" class="cp-btn cp-btn-ghost" data-over="mode">Change mode</button>' +
      '<button type="button" class="cp-btn cp-btn-cta" data-over="again" data-autofocus>' + (practice ? 'Rack again' : 'Next rack') + '</button></div>' +
      '</div>';
    openModal('.cp-over');
    if (humanWon) burstConfetti();
  }
  function hideOver() {
    var l = $('.cp-over');
    if (!l.hidden) hideLayer('.cp-over');
    stopConfetti();
  }
  $('.cp-over').addEventListener('click', function (e) {
    var b = e.target.closest('[data-over]');
    if (!b) return;
    if (b.getAttribute('data-over') === 'again') { ui.breaker = 1 - ui.breaker; startGame(null, null, null, true); }
    else openStart();
  });

  /* confetti */
  var confettiRaf = 0;
  function stopConfetti() {
    cancelAnimationFrame(confettiRaf); confettiRaf = 0;
    var c = confetti.getContext('2d'); c.clearRect(0, 0, confetti.width, confetti.height);
    confetti.classList.remove('is-on');
  }
  function burstConfetti() {
    if (reducedMotion) return;
    stopConfetti();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = app.clientWidth, H = app.clientHeight;
    confetti.width = W * dpr; confetti.height = H * dpr;
    var c = confetti.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    confetti.classList.add('is-on');
    var cols = ['#e8c57c', '#f8e2a8', '#52e2c6', '#19b3a0', '#ff9a5c', '#ffffff'];
    var parts = [];
    var wr = wrap.getBoundingClientRect(), ar = app.getBoundingClientRect();
    var x0 = wr.left - ar.left, x1 = wr.right - ar.left, yb = wr.top - ar.top + wr.height * 0.85;
    for (var i = 0; i < 170; i++) {
      var fromLeft = i % 2 === 0;
      parts.push({
        x: fromLeft ? x0 + 10 : x1 - 10, y: yb - Math.random() * wr.height * 0.3,
        vx: (fromLeft ? 1 : -1) * (4 + Math.random() * 7), vy: -(8 + Math.random() * 9),
        r: 3 + Math.random() * 4, a: Math.random() * 6, va: (Math.random() - 0.5) * 0.4,
        col: cols[i % cols.length], shape: i % 3
      });
    }
    var t0 = performance.now();
    function frame(t) {
      var el2 = t - t0;
      c.clearRect(0, 0, W, H);
      parts.forEach(function (p) {
        p.vy += 0.28; p.vx *= 0.99; p.vy *= 0.99; p.x += p.vx; p.y += p.vy; p.a += p.va;
        c.save(); c.translate(p.x, p.y); c.rotate(p.a);
        c.globalAlpha = Math.max(0, 1 - el2 / 3600);
        c.fillStyle = p.col;
        if (p.shape === 0) c.fillRect(-p.r, -p.r * 0.45, p.r * 2, p.r * 0.9);
        else if (p.shape === 1) { c.beginPath(); c.arc(0, 0, p.r * 0.6, 0, 6.3); c.fill(); }
        else { c.beginPath(); c.moveTo(0, -p.r); c.lineTo(p.r, p.r); c.lineTo(-p.r, p.r); c.fill(); }
        c.restore();
      });
      if (el2 < 3600) confettiRaf = requestAnimationFrame(frame); else stopConfetti();
    }
    confettiRaf = requestAnimationFrame(frame);
  }

  /* ------------------------------------------------------------------ */
  /* Fullscreen                                                          */
  /* ------------------------------------------------------------------ */
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function toggleFullscreen() {
    try {
      if (fsElement()) {
        var ex = document.exitFullscreen || document.webkitExitFullscreen;
        if (ex) { var r = ex.call(document); if (r && r.catch) r.catch(function () {}); }
        return;
      }
      var req = app.requestFullscreen || app.webkitRequestFullscreen;
      if (!req) { toast('Fullscreen is not available in this browser.', 'info'); return; }
      var p = req.call(app);
      if (p && p.catch) p.catch(function () { toast('Fullscreen was blocked by the browser.', 'info'); });
    } catch (e) { toast('Fullscreen was blocked by the browser.', 'info'); }
  }
  function onFsChange() {
    var on = fsElement() === app;
    root.classList.toggle('is-fullscreen', on);
    app.classList.toggle('cp-is-fs', on);
    var b = $('.cp-fs-btn');
    b.innerHTML = on ? ICON.shrink : ICON.expand;
    b.setAttribute('aria-label', on ? 'Exit fullscreen' : 'Fullscreen');
    b.setAttribute('title', on ? 'Exit fullscreen (F)' : 'Fullscreen (F)');
    closePops();
    layout();
  }
  document.addEventListener('fullscreenchange', onFsChange);
  document.addEventListener('webkitfullscreenchange', onFsChange);

  /* ------------------------------------------------------------------ */
  /* Keyboard                                                            */
  /* ------------------------------------------------------------------ */
  document.addEventListener('keydown', function (e) {
    var tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var modal = topModal();
    if (e.key === 'Escape') {
      if (openPopEl) { var o = popOwner; closePops(); if (o) o.focus(); e.preventDefault(); return; }
      if (modal === '.cp-confirm' || modal === '.cp-help' || modal === '.cp-stats') { e.preventDefault(); closeModal(modal); return; }
      if (modal === '.cp-start') { e.preventDefault(); closeStart(); return; }
      return;
    }
    if (e.key === 'Tab' && modal) { trapFocus($(modal), e); return; }
    if (modal && modal !== '.cp-over') return;
    if (!app.contains(document.activeElement) && document.activeElement !== document.body) return;
    var k = e.key;
    if (k === 'n' || k === 'N') { e.preventDefault(); newRack(); }
    else if (k === 'f' || k === 'F') { e.preventDefault(); toggleFullscreen(); }
    else if (k === 'm' || k === 'M') { e.preventDefault(); toggleSound(); }
    else if (k === 'h' || k === 'H' || k === '?') { e.preventDefault(); openHelp(); }
  });
  /* keep Space/Enter on our own buttons from reaching a window-level engine handler */
  app.addEventListener('keydown', function (e) {
    var t = e.target;
    if ((e.key === ' ' || e.key === 'Enter') && t && t !== canvas && (t.tagName === 'BUTTON' || t.getAttribute('role') === 'button')) {
      e.stopPropagation();
    }
  });

  /* ------------------------------------------------------------------ */
  /* Layout: size the table to fit one screen                            */
  /* ------------------------------------------------------------------ */
  var MAX_W = 1240;
  function aspect() {
    var a = (window.CornerPocket && Number(window.CornerPocket.ASPECT)) || (game && Number(game.aspect)) || 2;
    return a > 0.5 && a < 4 ? a : 2;
  }
  function headerH() {
    if (root.classList.contains('is-fullscreen')) return 0;
    var v = 0;
    var h = document.querySelector('.br-header, body > header');
    if (h && !app.contains(h)) {
      var pos = getComputedStyle(h).position;
      if (pos === 'sticky' || pos === 'fixed') v = h.getBoundingClientRect().height;
    } else {
      try { v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--br-header-h')) || 0; } catch (e) { v = 0; }
    }
    return clamp(v, 0, 120);
  }
  var lastLayout = '';
  function layout() {
    var a = aspect();
    var fs = root.classList.contains('is-fullscreen');
    var cs = getComputedStyle(root);
    var padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    var availW = Math.max(240, (fs ? window.innerWidth : app.clientWidth) - padX);
    var hh = headerH();
    app.style.scrollMarginTop = (hh + 4) + 'px';
    /* Fit the whole game below where #cp-app really starts on the page (header + title strip),
       so bar + cards + table + power row are visible on first load without scrolling. */
    var top = fs ? 0 : clamp(app.getBoundingClientRect().top + (window.scrollY || window.pageYOffset || 0), hh, 220);
    var availH = window.innerHeight - top - (fs ? 0 : 8);
    var sp = getComputedStyle(stage);
    var stagePadX = parseFloat(sp.paddingLeft) + parseFloat(sp.paddingRight);
    var stagePadY = parseFloat(sp.paddingTop) + parseFloat(sp.paddingBottom);
    availW -= stagePadX;
    var gap = parseFloat(getComputedStyle(col).rowGap) || 8;
    var tableW = Math.min(availW, MAX_W);
    for (var pass = 0; pass < 2; pass++) {
      col.style.width = (Math.max(tableW, Math.min(availW, 880)) + stagePadX) + 'px';
      var chrome = bar.offsetHeight + playersRow.offsetHeight + powerRow.offsetHeight + gap * 3 + stagePadY +
        parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
      var note = $('.cp-mobile-note');
      if (note.offsetParent) chrome += note.offsetHeight + gap;
      var byH = (availH - chrome) * a;
      var minW = Math.min(availW, 300);
      tableW = Math.floor(clamp(Math.min(availW, MAX_W, byH), minW, MAX_W));
    }
    var tableH = Math.round(tableW / a);
    var key = tableW + 'x' + tableH + (fs ? 'fs' : '');
    col.style.width = (Math.max(tableW, Math.min(availW, 880)) + stagePadX) + 'px';
    root.style.setProperty('--cp-table-w', tableW + 'px');
    if (key === lastLayout) return;
    lastLayout = key;
    wrap.style.width = tableW + 'px';
    wrap.style.height = tableH + 'px';
    call('resize');
  }
  var layoutRaf = 0;
  function queueLayout() { cancelAnimationFrame(layoutRaf); layoutRaf = requestAnimationFrame(layout); }
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(queueLayout);
    ro.observe(app);
  }
  window.addEventListener('resize', queueLayout);

  /* ------------------------------------------------------------------ */
  /* Boot                                                                */
  /* ------------------------------------------------------------------ */
  /* the site shell may already show its own "best on desktop" note above the app */
  if (document.querySelector('.br-mobile-note')) $('.cp-mobile-note').classList.add('is-site-dup');
  syncBar();
  paintMeter();
  paintSpin();
  renderCards();
  layout();
  createEngine();
  layout();
  renderVs();
  syncShoot();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(queueLayout).catch(function () {});
  openStart();
  ui.started = false;

  /* Tiny read-only hook for page scripts and tests. */
  window.CornerPocketUI = {
    get game() { return game; },
    openHelp: openHelp,
    start: function (mode, difficulty, gameType) { closeStart(); startGame(mode, difficulty, gameType); }
  };
})();
