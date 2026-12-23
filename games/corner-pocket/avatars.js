/*! Corner Pocket avatars: 24 original illustrated portraits as SVG strings.
    window.CornerPocketAvatars { svg(id), name(id), ids }. p0-p9 are the staff everyone starts with, p10-p23 come from the store. Unknown ids fall back to p0. */
(function (root) {
  'use strict';
  var uid = 0;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function shade(hex, amt) {
    var n = parseInt(hex.slice(1), 16);
    var r = clamp((n >> 16) + amt, 0, 255), g = clamp(((n >> 8) & 255) + amt, 0, 255), b = clamp((n & 255) + amt, 0, 255);
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  /* ---------- the staff portrait: head and shoulders, light from the upper left ---------- */
  function person(a) {
    var id = 'cpavx' + (++uid);
    var has = function (k) { return a.acc && a.acc.indexOf(k) >= 0; };
    var skinD = shade(a.skin, -28), hairL = shade(a.hair, 34);
    var s = '<svg class="cp-av-svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false">' +
      '<defs>' +
      '<radialGradient id="' + id + 'b" cx="35%" cy="28%" r="80%"><stop offset="0" stop-color="' + a.bg[0] + '"/><stop offset="1" stop-color="' + a.bg[1] + '"/></radialGradient>' +
      '<linearGradient id="' + id + 's" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + shade(a.shirt, 18) + '"/><stop offset="1" stop-color="' + shade(a.shirt, -40) + '"/></linearGradient>' +
      '<radialGradient id="' + id + 'f" cx="42%" cy="38%" r="70%"><stop offset="0" stop-color="' + shade(a.skin, 14) + '"/><stop offset="1" stop-color="' + a.skin + '"/></radialGradient>' +
      '<clipPath id="' + id + 'c"><circle cx="50" cy="50" r="50"/></clipPath>' +
      (a.defs ? a.defs(id) : '') + '</defs>' +
      '<circle cx="50" cy="50" r="50" fill="url(#' + id + 'b)"/>' +
      '<g clip-path="url(#' + id + 'c)">' +
      '<circle cx="22" cy="20" r="26" fill="#fff" opacity=".10"/>' + (a.back ? a.back(id) : '');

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
    if (a.coat) s += a.coat(id);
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
    s += a.style === 'none' ? '' : front[a.style] || front.short;
    if (a.style !== 'buzz' && a.style !== 'afro' && a.style !== 'none') s += '<path d="M42 30c4-2 9-2.5 13-1" stroke="' + hairL + '" stroke-width="2" fill="none" stroke-linecap="round" opacity=".55"/>';

    /* face */
    if (a.face) s += a.face(id, skinD); else s += '<ellipse cx="38.5" cy="57" rx="4" ry="2.6" fill="#ff6f7d" opacity=".22"/><ellipse cx="61.5" cy="57" rx="4" ry="2.6" fill="#ff6f7d" opacity=".22"/>' +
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
    if (a.front) s += a.front(id);
    s += '</g></svg>';
    return s;
  }

  var STAFF = [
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


  /* ---------- drawing shorthand for the characters ---------- */
  function P(d, f, x) { return '<path d="' + d + '" fill="' + f + '"' + (x ? ' ' + x : '') + '/>'; }
  function S(d, c, w, x) { return '<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"' + (x ? ' ' + x : '') + '/>'; }
  function C(x, y, r, f, e) { return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + f + '"' + (e ? ' ' + e : '') + '/>'; }
  function E(x, y, a, b, f, e) { return '<ellipse cx="' + x + '" cy="' + y + '" rx="' + a + '" ry="' + b + '" fill="' + f + '"' + (e ? ' ' + e : '') + '/>'; }
  function R(x, y, w, h, r, f, e) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + r + '" fill="' + f + '"' + (e ? ' ' + e : '') + '/>'; }
  function st(s) { var o = ''; for (var i = 0; i < s.length; i += 2) o += '<stop offset="' + s[i] + '" stop-color="' + s[i + 1] + '"/>'; return o; }
  function lin(id, s, dir) { return '<linearGradient id="' + id + '" x1="0" y1="0" x2="' + (dir === 'v' ? 0 : 1) + '" y2="' + (dir === 'h' ? 0 : 1) + '">' + st(s) + '</linearGradient>'; }
  function rad(id, s, cx, cy, r) { return '<radialGradient id="' + id + '" cx="' + (cx || 0.36) + '" cy="' + (cy || 0.3) + '" r="' + (r || 0.8) + '">' + st(s) + '</radialGradient>'; }
  var GOLD = [0, '#fff3c9', 0.3, '#f0cd82', 0.6, '#d9a94f', 1, '#8a6228'], EYE = '#24160f';
  function eyes(o) { // o: brow colour, tilt (angry +, worried -), lid 0-1, iris
    var t = o.tilt || 0, i = o.iris || EYE, w = o.white, s = ''; if (w) s += E(42.4, 50.4, 4.4, 3.7, '#fff') + E(57.6, 50.4, 4.4, 3.7, '#fff');
    s += E(42.4, 50.4, 2.6, 3.2, i) + E(57.6, 50.4, 2.6, 3.2, i); if (o.iris) s += C(42.4, 50.6, 1.3, '#160a0a') + C(57.6, 50.6, 1.3, '#160a0a'); s += C(43.3, 49.3, 1, '#fff') + C(58.5, 49.3, 1, '#fff');
    if (o.lid) s += P('M37.4 ' + (46.4) + 'h10v' + (o.lid * 4.6) + 'q-5-1.6-10 0zM52.600 46.400h10v' + (o.lid * 4.6) + 'q-5-1.600-10 0z', o.skin); return s + S('M37.600 ' + (44.6 - t) + 'q4.400-2.600 8.800 ' + (t * 1.5 - 0.4) + 'M53.600 ' + (44.2 + t * 0.5) + 'q4.400-2.200 8.800 ' + (0.4 - t * 1.5), o.brow, o.bw || 2.3);
  }
  function nose(c) { return S('M49.400 52.500q-1.600 3.600.9 4.200', c, 1.6); }
  function blush(o) { return E(38.5, 57, 4, 2.6, '#ff6f7d', 'opacity="' + (o || 0.22) + '"') + E(61.5, 57, 4, 2.6, '#ff6f7d', 'opacity="' + (o || 0.22) + '"'); }
  var SMILE = P('M43.800 60.200q6.200 6.400 12.400 0z', '#7a2531') + P('M45.200 60.600q4.800 1.600 9.600 0l-.4 1.200q-4.400 1.200-8.800 0z', '#fff');
  function rays(n, c, o) { var s = '', i; for (i = 0; i < n; i++) { var a = i * 2 * Math.PI / n, b = a + Math.PI / n; s += 'M50 46L' + (50 + 75 * Math.cos(a)).toFixed(1) + ' ' + (46 + 75 * Math.sin(a)).toFixed(1) + 'L' + (50 + 75 * Math.cos(b)).toFixed(1) + ' ' + (46 + 75 * Math.sin(b)).toFixed(1) + 'z'; } return P(s, c, 'opacity="' + o + '"'); }
  function dots(list, c, o) { return list.map(function (q) { return C(q[0], q[1], q[2], c, 'opacity="' + (o || 0.8) + '"'); }).join(''); }
  // jacket opening: shirt, lapels, buttons
  function suit(c, lap, shirt) { return P('M39 75 50 98l11-23-5-1.500H44z', shirt || '#f6f2e6') + P('M39.500 73.500 27 79.500l4 11 5-1 9 14.500 5-7z', lap || shade(c, 22)) + P('M60.500 73.500 73 79.500l-4 11-5-1-9 14.500-5-7z', shade(lap || c, -14)) + S('M27 79.500l4 11 5-1 9 14.500M73 79.500l-4 11-5-1-9 14.500', shade(c, -34), 0.9, 'opacity=".7"'); }
  function bow(y, c) { return P('M50 ' + y + 'l-9.500-5v10zM50 ' + y + 'l9.500-5v10z', c) + P('M50 ' + y + 'l-9.500-5v5zM50 ' + y + 'l9.500-5v5z', '#fff', 'opacity=".22"') + R(47.6, y - 2.6, 4.8, 5.2, 1.4, shade(c, -30)); }
  function eight(x, y, r) { return C(x, y, r, '#14191b') + C(x, y, r * 0.58, '#fff6dd') + C(x, y - r * 0.2, r * 0.17, 'none', 'stroke="#14191b" stroke-width="' + r * 0.14 + '"') + C(x, y + r * 0.2, r * 0.21, 'none', 'stroke="#14191b" stroke-width="' + r * 0.14 + '"') + E(x - r * 0.4, y - r * 0.55, r * 0.24, r * 0.14, '#fff', 'opacity=".7"'); }
  // a round portrait that is not a person
  function creature(bg, defs, draw) { var id = 'cpavx' + (++uid); return '<svg class="cp-av-svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><defs>' + rad(id + 'b', [0, bg[0], 1, bg[1]], 0.35, 0.28) + '<clipPath id="' + id + 'c"><circle cx="50" cy="50" r="50"/></clipPath>' + defs(id) + '</defs>' + C(50, 50, 50, 'url(#' + id + 'b)') + '<g clip-path="url(#' + id + 'c)">' + C(22, 20, 26, '#fff', 'opacity=".10"') + draw(id, function (k) { return 'url(#' + id + k + ')'; }) + '</g></svg>'; }

  var CAST = {
    p10: { name: 'The Temp', make: function () { // first week, one sticky note too many
      return person({ bg: ['#cfe6dc', '#5f9490'], skin: '#f0c49a', hair: '#7a4a28', style: 'messy', shirt: '#eef2ee',
        coat: function () { return P('M44.500 76.500 50 81l5.500-4.500 1.500 3.500-7 4-7-4z', '#d3dbd8') + P('M47.200 81.500h5.600l-1.300 4.500 2.800 16H45.700l2.800-16z', '#d4543f') + S('M39.500 75.500 47 97M60.500 75.500 53 97', '#2fb8a4', 2.600) + R(59, 87, 15, 12, 1.600, '#fff8e4', 'transform="rotate(7 66 92)"') + R(61, 89, 5, 6, 0.8, '#5f9490', 'transform="rotate(7 66 92)"') + S('M68.500 91.500l4 .5M68.300 94l3.500.4', '#8a9a96', 1); },
        face: function (id, d) { return blush(0.2) + S('M39 55.400q3.400 1.800 6.600 0M54.400 55.400q3.400 1.800 6.600 0', d, 1.200, 'opacity=".7"') + eyes({ brow: '#5a3418', tilt: -1.4 }) + nose(d) + S('M44.500 62.200q2.800-2 5.500 0t5.500-.4', '#7a2531', 2); },
        front: function () { return '<g transform="rotate(9 60 32)">' + R(51.500, 24.500, 17, 16, 1, '#0a1719', 'opacity=".25"') + P('M51 23.500h17v12.500l-4 4H51z', '#ffe07a') + P('M68 36h-3a1 1 0 0 0-1 1v3z', '#e0ac34') + S('M54 28.500h10.500M54 32h8M54 35.500h5', '#8a6a1c', 1.500) + '</g>'; } }); } },
    p11: { name: 'Night Porter', make: function () { // brass buttons, moon, keys
      return person({ bg: ['#3f5f9a', '#101d3c'], skin: '#7a4a2c', hair: '#d9dbe0', style: 'buzz', shirt: '#8f2434', defs: function (id) { return lin(id + 'g', GOLD) + lin(id + 'h', [0, '#c23a4a', 1, '#6d1624'], 'v'); },
        back: function () { return C(79, 21, 9.500, '#fff3cf') + C(75, 18.500, 8.600, '#33508a') + dots([[14, 34, 1.200], [22, 14, 0.9], [88, 44, 1], [62, 8, 0.8], [9, 52, 0.8]], '#ffffff', 0.9); },
        coat: function (id) { return P('M38 73.500h24l2.500 9.500H35.500z', '#6d1624') + S('M36 82.500h28M38.500 74h23', 'url(#' + id + 'g)', 1.700) + S('M50 84v18', '#5c1220', 1.500) + [88, 95].map(function (y) { return C(44.500, y, 2, 'url(#' + id + 'g)') + C(55.500, y, 2, 'url(#' + id + 'g)'); }).join('') + P('M13 90c2-6 8-9.500 14-11l4 7c-7 1-12 4-15 9z', 'url(#' + id + 'g)') + P('M87 90c-2-6-8-9.500-14-11l-4 7c7 1 12 4 15 9z', 'url(#' + id + 'g)'); },
        face: function (id, d) { return blush(0.14) + eyes({ brow: '#c9ccd4', tilt: 0.2 }) + nose(d) + S('M44.500 63.500q5.500 3 11 0', '#4a1a1c', 2) + P('M50 57.800c-4-2.400-8.500-.8-11.500 3 4.500.6 8.500.8 11.500-.6 3 1.400 7 1.200 11.500.6-3-3.800-7.500-5.400-11.500-3z', '#eceef2'); },
        front: function (id) { return P('M30 36c-1-11 6-19.500 20-19.500S71 25 70 36z', 'url(#' + id + 'h)') + P('M29 33.500c12-4.500 30-4.500 42 0v5.500c-12-3.600-30-3.600-42 0z', '#4a0f1a') + S('M29.500 34c12-4.300 29-4.300 41 0M29.500 38.800c12-3.500 29-3.500 41 0', 'url(#' + id + 'g)', 1.500) + E(50, 16.800, 11, 2.400, '#d9525f', 'opacity=".55"') + C(50, 27, 4.200, 'url(#' + id + 'g)') + S('M50 25v4M48.400 26l1.600-1 1.600 1M48.500 29h3', '#6b4719', 0.9) + P('M31.500 24c2-4 5-6 9-7', 'none', 'stroke="#ff9aa2" stroke-width="1.600" stroke-linecap="round" opacity=".6"'); } }); } },
    p12: { name: 'Head Chef', make: function () {
      return person({ bg: ['#ffb36a', '#c8402c'], skin: '#f0bd90', hair: '#2a1812', style: 'none', shirt: '#f4f1e8', defs: function (id) { return lin(id + 'w', [0, '#ffffff', 0.6, '#f1ece0', 1, '#c4baa6'], 'h'); },
        back: function () { return S('M14 40q4-5 0-10t0-10M86 42q4-5 0-10t0-10', '#fff', 2.400, 'opacity=".28"'); },
        coat: function () { return S('M38 78 46 103M62 78c-4 4-7 6-12 7', '#c9c0ae', 1.400) + [[41.500, 90], [55, 89], [44, 97], [57.500, 96]].map(function (q) { return C(q[0], q[1], 1.700, '#2b3436'); }).join('') + P('M37 73c6 6 20 6 26 0l2 5c-7 7-23 7-30 0z', '#d4322f') + P('M46 80l-5 10 7-3 2 6 3-11z', '#a81f22') + S('M38 76c7 5 17 5 24 0', '#ff8a7a', 1.100, 'opacity=".7"'); },
        face: function (id, d) { return blush(0.36) + eyes({ brow: '#2a1812', tilt: -0.6, bw: 2.800 }) + nose(d) + S('M46 63.800q4 2.400 8 0', '#7a2531', 2) + P('M50 58c-3.500-2.200-8-1-10 1.600-1.200 1.600-3.400 1.800-4.600.2-.4 3.400 3 5.200 6.400 4.400 3.600-.8 6-2.600 8.200-2.700 2.200.1 4.600 1.900 8.200 2.700 3.400.8 6.800-1 6.400-4.400-1.200 1.600-3.400 1.400-4.600-.2-2-2.600-6.500-3.800-10-1.600z', '#2a1812'); },
        front: function (id) { return P('M30.500 37.500l-.8-11c-8-1-9-12-.5-13.500 1-7 11-8.500 14.500-4C48 3 57 4 59 9.500c7-2.500 13.500 3 11.500 9.500 3 4-.2 8-4.200 8l-.8 10.500c-10-3.500-25-3.500-35 0z', 'url(#' + id + 'w)') + P('M30.400 32.500c11-3.600 28-3.600 39.200 0l-.4 6c-11-3.600-27.400-3.600-38.400 0z', '#ffffff') + S('M38 27l-1-9M46 25.500V14M55 25.500l1-10M62.500 26.500l2-7', '#cfc5b2', 1.500) + S('M31 32.500c11-3.500 27-3.500 38 0', '#cfc5b2', 1); } }); } },
    p13: { name: 'DJ Toner', make: function () {
      return person({ bg: ['#ff5fae', '#4a1f9a'], skin: '#a8683f', hair: '#26c6e8', style: 'spiky', shirt: '#1b1d28', defs: function (id) { return lin(id + 'v', [0, '#26e0f0', 0.5, '#8a6bff', 1, '#ff4fa8'], 'h'); },
        back: function () { var s = '', x, y; for (y = 0; y < 7; y++) for (x = 0; x < 9; x++) s += C(x * 12 + (y % 2) * 6, 100 - y * 9, 3.400 - y * 0.45, '#ffd23c'); return '<g opacity=".34">' + s + '</g>'; },
        coat: function () { return P('M38 86h24v14H38z', 'none') + C(44, 92, 4.600, '#26c6e8', 'opacity=".9"') + C(50, 92, 4.600, '#ff4fa8', 'opacity=".85"') + C(56, 92, 4.600, '#ffd23c', 'opacity=".85"'); },
        face: function (id, d) { return nose(d) + S('M44 61.500q6 4.500 12-1', '#4a1a1c', 2.200) + P('M46 62.600q4 1.800 8-.4l-.6 1.200q-3.600 1.400-6.800.2z', '#fff') + P('M33.500 45.500c10-2.600 23-2.600 33 0l-1 8.500c-2 3.600-10 4-13 1l-2.500-2.500L47.500 55c-3 3-11 2.600-13-1z', '#12131c') + P('M35 46.600c9.500-2.200 20.500-2.200 30 0l-.8 6.600c-2 2.800-8.400 3-11 .6L50 50.800l-3.200 3c-2.600 2.400-9 2.200-11-.6z', 'url(#' + id + 'v)') + P('M38 47.200l7-.8-5.500 8-2.600-.6z', '#fff', 'opacity=".5"'); },
        front: function () { return S('M27.500 50C25.500 21 74.500 21 72.500 50', '#12131c', 6) + S('M29 44C30 25 70 25 71 44', '#5a5f78', 1.500) + R(20.500, 41, 12, 20, 5.500, '#12131c') + R(67.500, 41, 12, 20, 5.500, '#12131c') + R(20.500, 43.500, 5, 15, 2.500, '#ff4fa8') + R(74.500, 43.500, 5, 15, 2.500, '#26c6e8') + S('M23 46.500v6', '#fff', 1.300, 'opacity=".8"'); } }); } },
    p14: { name: 'Captain', make: function () {
      return person({ bg: ['#7fd4e4', '#175f86'], skin: '#e0a47a', hair: '#e4e6e4', style: 'none', shirt: '#1d3050', acc: ['beard'], defs: function (id) { return lin(id + 'g', GOLD); },
        back: function () { return S('M-4 70q8-7 16 0t16 0 16 0 16 0 16 0 16 0 16 0', '#fff', 2.400, 'opacity=".3"') + S('M-10 60q8-7 16 0t16 0M70 60q8-7 16 0t16 0', '#fff', 2, 'opacity=".2"') + P('M29 46c-1-6 0-10 3-13h36c3 3 4 7 3 13l-3 6H32z', '#d3d6d4'); },
        coat: function (id) { return suit('#1d3050', '#2a4470') + P('M47.500 79h5l2 18-4.500 5-4.500-5z', '#12203a') + [87, 95].map(function (y) { return C(37.500, y, 1.900, 'url(#' + id + 'g)') + C(62.500, y, 1.900, 'url(#' + id + 'g)'); }).join('') + P('M12 88c2-5 7-8.500 13-10l3 5.500c-6 1.500-10 4-13 9z', 'url(#' + id + 'g)') + P('M88 88c-2-5-7-8.500-13-10l-3 5.500c6 1.500 10 4 13 9z', 'url(#' + id + 'g)') + S('M12 92l2 5M16 90l1.500 5M88 92l-2 5M84 90l-1.500 5', '#e8c57c', 1.500); },
        face: function (id, d) { return E(38.500, 55.500, 4, 2.400, '#ff6f5d', 'opacity=".34"') + E(61.500, 55.500, 4, 2.400, '#ff6f5d', 'opacity=".34"') + eyes({ brow: '#f0f2f0', tilt: 0.7, bw: 3 }) + S('M37 53.500l-3-1M63 53.500l3-1', d, 1) + nose(d) + P('M50 58.200c-3.600-2-8.600-.6-11 3.200 4 1.400 8 1 11-.6 3 1.600 7 2 11 .6-2.400-3.800-7.400-5.200-11-3.200z', '#f6f8f6') + S('M46 63.500q4 2 8 0', '#8a3a34', 2) + S('M42 67q2 3 5 3.500M58 67q-2 3-5 3.500', '#c4c8c6', 1.200); },
        front: function (id) { return P('M25 27.500C27 16 38 13 50 13s23 3 25 14.500c-3 4.500-7 6-7 6H32s-4-1.500-7-6z', '#ffffff') + P('M25 27.500c1 1.800 4 4.500 7 6h36s4-1.500 7-6c-8 3.500-42 3.500-50 0z', '#cfd8da') + P('M31.500 32.500h37l.6 6.500H31z', '#14223c') + S('M32 33.300h36', 'url(#' + id + 'g)', 1.400) + P('M30 38.500c12-3 28-3 40 0 2 .8 2.600 3 .6 4-11-2.800-30-2.800-41.200 0-2-1-1.400-3.200.6-4z', '#0b1426') + S('M35 40.200c9-1.700 21-1.700 30 0', '#5a7098', 1.100) + C(50, 27.500, 6, 'url(#' + id + 'g)') + S('M50 24.500v6.200M47.800 26.300h4.400M46.600 28.500c.6 1.800 2 2.500 3.400 2.500s2.800-.7 3.400-2.500', '#14223c', 1.200) + S('M41 29.500q-2-2-1.500-4.500M59 29.500q2-2 1.500-4.500', '#d9a94f', 1.800) + S('M31 22c4-4 9-5.500 14-6', '#fff', 1.500, 'opacity=".9"'); } }); } },
    p15: { name: 'The Auditor', make: function () { // nothing gets past the lens
      return person({ bg: ['#8fc8a0', '#1f5c4c'], skin: '#f2d0b4', hair: '#b9bfc8', style: 'bun', shirt: '#2f343e', acc: ['hoops'], defs: function (id) { return lin(id + 'g', GOLD) + rad(id + 'l', [0, '#ffffff', 0.6, '#d8f4ee', 1, '#9fd4cc']); },
        back: function () { var s = ''; for (var i = 0; i < 9; i++) s += 'M0 ' + (8 + i * 12) + 'h100'; return S(s, '#fff', 1, 'opacity=".22"') + S('M20 0v100M82 0v100', '#ff8a7a', 1.200, 'opacity=".4"'); },
        coat: function () { return suit('#2f343e', '#444b58') + S('M46 80l4 3 4-3', '#cfc8b8', 1.400) + R(66, 90, 9, 2, 1, '#e8c57c'); },
        face: function (id, d) { return blush(0.14) + eyes({ brow: '#6d727c', tilt: 1.500 }) + nose(d) + S('M44.500 62.200q5.500 1 10.500-1.200', '#a8283a', 2.400) + S('M33.500 49h4.500a5.500 5 0 0 0 9.600 0h4.800', '#22252c', 1.500); },
        front: function (id) { return '<g transform="rotate(14 60 51)">' + R(57.800, 63, 4.600, 25, 2.200, '#5c3018') + R(58.300, 64, 1.500, 22, 0.7, '#b87848') + R(57.300, 61.500, 5.600, 4, 1, 'url(#' + id + 'g)') + C(60, 51, 12, 'url(#' + id + 'g)') + C(60, 51, 9.800, 'url(#' + id + 'l)') + '</g>' + E(59, 51, 6, 4.900, '#fff') + C(59, 51.200, 4, '#3a8a78') + C(59, 51.200, 2.100, '#10201c') + C(60.500, 49.600, 1.200, '#fff') + S('M52.500 45.500q6-3.800 12.500-.4', '#6d727c', 2.200) + S('M53.500 44.500a9 9 0 0 1 7-2.800', '#ffffff', 1.600, 'opacity=".85"'); } }); } },
    p16: { name: 'Pilot', make: function () {
      return person({ bg: ['#a4dcf4', '#3f86c4'], skin: '#d9a070', hair: '#3a2214', style: 'none', shirt: '#7a4a2a', defs: function (id) { return lin(id + 'g', GOLD) + lin(id + 'l', [0, '#a86a3c', 0.6, '#7a4524', 1, '#4a2612']) + lin(id + 'v', [0, '#d8fbff', 0.5, '#5fb4d4', 1, '#1f5f8a']); },
        back: function () { return '<g fill="#fff" opacity=".75"><circle cx="13" cy="62" r="8"/><circle cx="22" cy="58" r="10"/><circle cx="32" cy="63" r="8"/><circle cx="84" cy="33" r="6"/><circle cx="91" cy="30" r="8"/><circle cx="99" cy="34" r="7"/></g>'; },
        coat: function () { return P('M27 79c5-4 9-5 13-5l10 14 10-14c4 0 8 1 13 5l-6 13-8-4-9 15-9-15-8 4z', '#f0e2c4') + S('M31 82l4 3M36 78l4 4M69 82l-4 3M64 78l-4 4M34 88l3-2M66 88l-3-2', '#c9b48c', 1.500) + P('M39 73.500c6 5 16 5 22 0l2.500 6c-8 6-19 6-27 0z', '#e8e2d0') + P('M58 80l11 11-7 6-9-14z', '#f8f4e6') + S('M39 77c7 4.500 15 4.500 22 0', '#c4bca4', 1); },
        face: function (id, d) { return blush(0.24) + eyes({ brow: '#3a2214', tilt: 0.4 }) + nose(d) + P('M43 60q7 6.600 14-1-1.500 6.500-6.500 6.500T43 60z', '#7a2531') + P('M44.500 61q5.500 2.600 11-.4l-.6 1.300q-5 2-9.600.3z', '#fff'); },
        front: function (id) { return P('M28.500 58C24 32 34 17.500 50 17.500S76 32 71.500 58c-2 5-6 6-7 2 1.500-7 2-13 1-18-10-4.500-21-4.500-31 0-1 5-.5 11 1 18-1 4-5 3-7-2z', 'url(#' + id + 'l)') + S('M34.500 42c10-4.500 21-4.500 31 0', '#3a1d0e', 1.300) + S('M50 18v19', '#3a1d0e', 1.200, 'opacity=".7"') + C(31, 55, 2.600, 'url(#' + id + 'g)') + C(69, 55, 2.600, 'url(#' + id + 'g)') + S('M28 33c14-5 30-5 44 0', '#2c1c12', 4) + R(32, 25.500, 17, 13, 6, 'url(#' + id + 'g)') + R(51, 25.500, 17, 13, 6, 'url(#' + id + 'g)') + R(34, 27.500, 13, 9, 4.300, 'url(#' + id + 'v)') + R(53, 27.500, 13, 9, 4.300, 'url(#' + id + 'v)') + R(48, 30, 4, 4, 1, '#8a6228') + S('M36.500 33l4-4M55.500 33l4-4', '#fff', 1.500, 'opacity=".9"'); } }); } },
    p17: { name: 'Astronaut', make: function () {
      return person({ bg: ['#5a6fd0', '#141338'], skin: '#8f5a38', hair: '#1c120e', style: 'afro', shirt: '#e8ecee', defs: function (id) { return lin(id + 'h', [0, '#ffffff', 0.55, '#dbe2e6', 1, '#7d8a94']) + rad(id + 'v', [0, '#bfe9ff', 0.4, '#4f7fd0', 1, '#0f1c4a'], 0.3, 0.25, 0.95); },
        back: function (id) { return dots([[12, 28, 1.200], [20, 12, 0.9], [84, 14, 1.300], [92, 40, 0.9], [8, 58, 0.9], [70, 6, 0.8], [30, 6, 0.7]], '#fff', 0.95) + C(86, 66, 9, '#f0a05a') + E(86, 66, 15, 3.400, 'none', 'stroke="#ffe0a8" stroke-width="1.800" transform="rotate(-18 86 66)"') + C(50, 46, 34.500, 'url(#' + id + 'h)') + C(50, 46, 28.500, 'url(#' + id + 'v)'); },
        coat: function (id) { return P('M30 76c10 7 30 7 40 0l3 8c-13 8-33 8-46 0z', 'url(#' + id + 'h)') + S('M29 82c13 7 29 7 42 0', '#f0803c', 2.400) + R(39, 89, 22, 12, 2.500, '#3a4660') + C(44.500, 94, 1.900, '#ff6a5c') + C(50, 94, 1.900, '#52e2c6') + C(55.500, 94, 1.900, '#ffd34a'); },
        front: function () { return P('M50 15.500a30.500 30.500 0 1 0 0 61 30.500 30.500 0 0 0 0-61zm0 4a26.500 26.500 0 1 1 0 53 26.500 26.500 0 0 1 0-53z', '#f6f9fa', 'fill-rule="evenodd"') + S('M50 17.500a28.500 28.500 0 0 1 20 48.500', '#8d9aa4', 2, 'opacity=".6"') + P('M28 38c2-8 8-14 16-16-7 5-11 11-12.500 18z', '#fff', 'opacity=".62"') + C(70, 60, 2.200, '#fff', 'opacity=".5"') + R(16.500, 40, 6.500, 14, 3, '#f0803c') + R(77, 40, 6.500, 14, 3, '#f0803c') + S('M18.500 43v5', '#ffd0a8', 1.300); } }); } },
    p18: { name: 'Robo Clerk', make: function () {
      return creature(['#52e2c6', '#0d5f5c'], function (id) { return lin(id + 'm', [0, '#fff6dc', 0.35, '#e6c07a', 1, '#8a6228']) + lin(id + 'v', [0, '#4fd08a', 1, '#12683f'], 'v') + lin(id + 's', [0, '#12343a', 1, '#06161a'], 'v') + '<filter id="' + id + 'g" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="1.500"/></filter>'; }, function (id, u) {
        var f = S('M39.500 50.500q3-5.500 6 0M54.500 50.500q3-5.500 6 0', '#7dffe0', 2.800) + S('M43.500 58q6.500 5 13 0', '#7dffe0', 2.400); return S('M0 20h22l6 8M100 26H82l-6 8M0 74h12M100 66H86', '#c9fff2', 1.500, 'opacity=".4"') + C(22, 20, 1.800, '#c9fff2', 'opacity=".5"') +
          P('M12 104c2-18 16-26 38-26s36 8 38 26z', u('m')) + P('M36 80l14 24 14-24z', '#f6f2e6') + bow(84, '#c8443a') + R(24, 90, 9, 14, 1.500, '#12343a') + S('M26 93h5M26 96h5', '#7dffe0', 1) + S('M72 88v10', '#8a6228', 1.500) + R(43, 68, 14, 11, 2, '#6b4d22') + S('M44 71.500h12M44 75h12', '#d9b36a', 1.200) + S('M70 28V14', '#8a6228', 2.400) + C(70, 12.500, 3.800, '#ff7a5a') + C(69, 11.400, 1.200, '#ffd8c8') + R(24.500, 42, 6.500, 16, 3, '#8a6228') + R(69, 42, 6.500, 16, 3, '#8a6228') + R(28, 26, 44, 45, 13, u('m')) + R(33, 40, 34, 25, 8, u('s')) + '<g filter="' + u('g') + '" opacity=".9">' + f + '</g>' + f + P('M36 42.500l9-1.500-7 14-3-2z', '#fff', 'opacity=".13"') + P('M26 36c5-5 14-7 24-7s19 2 24 7c2.500 2 1.500 5-1.500 5.400C60 38.600 40 38.600 27.500 41.400 24.500 41 23.500 38 26 36z', u('v'), 'opacity=".95"') + S('M29 35.500c5-3 12-4.500 19-4.700', '#d4ffe4', 1.500, 'opacity=".85"') + C(33, 67.500, 1.300, '#8a6228') + C(67, 67.500, 1.300, '#8a6228') + S('M35 30.500q6-2.500 12-2.500', '#fff', 1.800, 'opacity=".8"') + '<g transform="rotate(38 74 32)">' + R(66, 30, 17, 3.600, 1, '#ffd34a') + P('M83 30l4 1.800-4 1.800z', '#f0d8b0') + R(63.500, 30, 3.500, 3.600, 1, '#ff8a9a') + '</g>'; }); } },
    p19: { name: 'Panda', make: function () {
      return creature(['#c4ec8f', '#3f8f56'], function (id) { return rad(id + 'w', [0, '#ffffff', 0.6, '#f4f2ea', 1, '#cbc8ba'], 0.4, 0.32) + rad(id + 'k', [0, '#4a4f5a', 0.6, '#1f2229', 1, '#101216'], 0.36, 0.3) + lin(id + 'j', [0, '#2f8f86', 1, '#12504c'], 'v'); }, function (id, u) {
        return [[10, 5], [88, -4]].map(function (q) { return '<g transform="translate(' + q[0] + ' 0) rotate(' + q[1] + ')">' + R(-3, -4, 6, 110, 2, '#2f7a48', 'opacity=".7"') + S('M-3 24h6M-3 52h6M-3 80h6', '#c4ec8f', 1.400, 'opacity=".6"') + P('M3 24c8-6 13-5 17-1-6 3-11 4-17 1zM-3 52c-7-6-11-5-15-1 5 3 10 4 15 1z', '#2f7a48', 'opacity=".7"') + '</g>'; }).join('') + P('M10 104c2-19 17-28 40-28s38 9 40 28z', u('k')) + P('M34 79c5 4 27 4 32 0l5 25H29z', u('j')) + P('M41 77.500 50 98l9-20.500z', '#fff8ea') + bow(83, '#e8b33f') + C(28.500, 26, 11, u('k')) + C(71.500, 26, 11, u('k')) + C(29.500, 27, 5.200, '#5a5f6c', 'opacity=".55"') + C(70.500, 27, 5.200, '#5a5f6c', 'opacity=".55"') + E(50, 48, 29.500, 27, u('w')) + E(37.500, 48.500, 7.600, 9.200, u('k'), 'transform="rotate(28 37.500 48.500)"') + E(62.500, 48.500, 7.600, 9.200, u('k'), 'transform="rotate(-28 62.500 48.500)"') + C(39.500, 48.500, 4, '#fff') + C(60.500, 48.500, 4, '#fff') + C(39.900, 48.900, 2.900, '#14100e') + C(60.100, 48.900, 2.900, '#14100e') + C(41, 47.600, 1.100, '#fff') + C(61.200, 47.600, 1.100, '#fff') + E(50, 59.500, 11, 8.500, '#ffffff') + P('M45.500 56h9c1.200 3-2 5.400-4.500 5.400S44.300 59 45.500 56z', '#1a1b20') + E(48.500, 57, 1.500, 0.8, '#fff', 'opacity=".6"') + S('M50 61.500v2M44.500 63.500q2.800 3 5.500 0 2.700 3 5.500 0', '#1a1b20', 1.800) + E(31, 58, 4, 2.400, '#ff8fa0', 'opacity=".4"') + E(69, 58, 4, 2.400, '#ff8fa0', 'opacity=".4"') + S('M34 27.500c5-4 10-5.500 16-5.500', '#fff', 2, 'opacity=".9"'); }); } },
    p20: { name: 'Fox', make: function () {
      return creature(['#ffd98a', '#c4562a'], function (id) { return lin(id + 'o', [0, '#ffab54', 0.5, '#ee7a2a', 1, '#b8481a']) + lin(id + 'w', [0, '#fffaf0', 1, '#ecd8bc'], 'v') + lin(id + 'g', GOLD) + lin(id + 't', [0, '#2f6f6a', 1, '#123836'], 'v'); }, function (id, u) {
        return P('M12 104c2-18 16-27 38-27s36 9 38 27z', u('t')) + S('M24 88v16M33 84v20M67 84v20M76 88v16', '#5fb0a4', 1, 'opacity=".5"') + P('M36 78l14 26 14-26z', u('w')) + P('M47 82h6l2.500 16-5.500 6-5.500-6z', '#c8443a') + P('M39 76.500 27 82l9 11 7-6zM61 76.500 73 82l-9 11-7-6z', '#1c4a47') +
          P('M21 10c10 3 18 10 22 20L27 44c-6-10-8-22-6-34zM79 10c-10 3-18 10-22 20l16 14c6-10 8-22 6-34z', u('o')) + P('M25 17c6 3 11 8 13.500 14.500L29 39c-3.500-7-5-14-4-22zM75 17c-6 3-11 8-13.500 14.500L71 39c3.500-7 5-14 4-22z', '#4a1f14') + P('M27 22c4 3 7 6.500 8.500 11l-6 5c-2-5-3-10-2.500-16zM73 22c-4 3-7 6.500-8.500 11l6 5c2-5 3-10 2.500-16z', '#ffd9b0', 'opacity=".55"') +
          P('M50 24c14 0 24 8 26 22 1 7-1 12-6 17-6 6-13 12-20 12s-14-6-20-12c-5-5-7-10-6-17 2-14 12-22 26-22z', u('o')) + P('M24 50c7-1 14 2 18.500 9l7.500 9.500L57.500 59C62 52 69 49 76 50c0 5-2 9-6 13-6 6-13 12-20 12s-14-6-20-12c-4-4-6-8-6-13z', u('w')) + P('M50 27c2.500 7 3 14 0 22-3-8-2.500-15 0-22z', '#ffcf8a', 'opacity=".6"') + S('M34.500 45.500q5-3.800 9.500.8M56 46.300q4.500-4.600 9.500-.8', '#5c2410', 2.200) + P('M35 51.500q5-6 10.500.8-5 3.600-10.500-.8zM65 51.500q-5-6-10.500.8 5 3.600 10.500-.8z', '#fff6d8') + C(40.600, 50.800, 2.600, '#24160f') + C(59.400, 50.800, 2.600, '#24160f') + C(41.500, 49.800, 0.9, '#fff') + C(60.300, 49.800, 0.9, '#fff') + P('M45.500 63h9c1 2.800-2 5-4.500 5s-5.500-2.200-4.500-5z', '#1f1412') + E(48.500, 64, 1.500, 0.8, '#fff', 'opacity=".6"') + S('M50 68v1.500M45 70.500q2.500 2.400 5-1 2.500 3.400 7.500-.6', '#5c2410', 1.700) + S('M30 60l-9-1.500M30.500 63l-8 1.500M70 60l9-1.500M69.500 63l8 1.500', '#fff6e4', 1, 'opacity=".8"') + C(59.600, 51, 8, 'none', 'stroke="' + u('g') + '" stroke-width="2"') + P('M54.500 47.500a7 7 0 0 1 6-3.200l-5 9z', '#fff', 'opacity=".35"') + S('M67 54.500c3 8 2 18-3 25', '#e8c57c', 1.200) + S('M34 32c4-3.500 9-5 14-5', '#ffe2b8', 2, 'opacity=".8"'); }); } },
    p21: { name: 'Ninja', make: function () {
      return creature(['#e85a4a', '#5a1226'], function (id) { return lin(id + 'n', [0, '#46507c', 0.5, '#2a3158', 1, '#141830']) + rad(id + 'f', [0, '#f6cfa4', 1, '#d9a272']); }, function (id, u) {
        return C(50, 42, 35, '#ffd9a0', 'opacity=".34"') + S('M5 78q12-9 20-24M12 60l-6-4M18 52l2-8', '#2c0814', 2, 'opacity=".55"') + dots([[4, 55, 2.600], [20, 42, 2.600], [27, 52, 2.200], [11, 70, 2.200]], '#ffb8b0', 0.75) + P('M69 34c10-3 17-1 25 5-6 0-9 1-12 3 5 2 9 6 11 12-9-7-18-9-26-11z', '#a81a24') + P('M69 34c10-3 17-1 25 5-8-1-15 0-25 0z', '#ff6a5c') + '<g transform="rotate(38 24 82)">' + R(21.500, 46, 5, 30, 2, '#14171c') + S('M22 51l4 3M22 57l4 3M22 63l4 3M22 69l4 3', '#d9a94f', 1.300) + E(24, 76.500, 7, 2.600, '#d9a94f') + '</g>' +
          P('M10 104c2-20 17-29 40-29s38 9 40 29z', u('n')) + P('M34 78l16 20 16-20 5 4-17 22h-8L29 82z', '#1a1f3c') + S('M34 78l16 20 16-20', '#6d78a8', 1.200, 'opacity=".7"') + R(12, 97, 76, 8, 0, '#a81a24') + P('M27 48C26 28 36 19 50 19s24 9 23 29c0 16-9 28-23 28S27 64 27 48z', u('n')) + P('M30 44c12-4.500 28-4.500 40 0l-1 11.500c-12 3.500-26 3.500-38 0z', u('f')) + P('M30 44c12-4.500 28-4.500 40 0l-.3 3c-12-4-27-4-39.400 0z', '#7a4a34', 'opacity=".4"') + P('M34 47.500l12.500 3-1.500 4.400c-4 1-9-.8-11-7.400zM66 47.500l-12.500 3 1.500 4.400c4 1 9-.8 11-7.400z', '#fff') + C(41.800, 51.500, 2.500, '#1c1210') + C(58.200, 51.500, 2.500, '#1c1210') + C(42.600, 50.700, 0.8, '#fff') + C(59, 50.700, 0.8, '#fff') + S('M33 45.500l13.500 4.300M67 45.500l-13.500 4.300', '#1c1210', 2.900) + S('M32 60c10 5 26 5 36 0M35 66c8 4 22 4 30 0', '#141830', 1.500, 'opacity=".7"') + P('M28 33.500c13-5 31-5 44 0v7c-13-4.500-31-4.500-44 0z', '#c8242c') + S('M29 34.500c13-4.500 29-4.500 42 0', '#ff8a7a', 1.200, 'opacity=".8"') + R(42.500, 30, 15, 9, 2, '#c4ccd0') + R(43.500, 31, 13, 7, 1.500, '#8d999e') + eight(50, 34.500, 2.900) + S('M33 27c4-4 9-5.500 14-6', '#8d98c8', 1.800, 'opacity=".7"'); }); } },
    p22: { name: 'Vampire', make: function () {
      return person({ bg: ['#8a5ad0', '#1c0f34'], skin: '#dfe0ea', hair: '#16121e', style: 'none', shirt: '#1b1624', defs: function (id) { return lin(id + 'r', [0, '#e0304a', 1, '#6d0f22'], 'v') + lin(id + 'g', GOLD); },
        back: function (id) { return C(74, 26, 17, '#ffe9c0', 'opacity=".85"') + '<g fill="#1c0f34"><path d="M10 26c3-3 5-3 6-1l1.500-2 1.500 2c1-2 3-2 6 1-3 0-5 1-5.500 3-1-1-3-1-4 0-.5-2-2.500-3-5.500-3z"/><path d="M78 14c2.500-2.500 4-2.500 5-1l1.200-1.600 1.200 1.600c1-1.500 2.500-1.500 5 1-2.500 0-4 .8-4.400 2.500-.9-.8-2.700-.8-3.600 0-.4-1.700-1.900-2.500-4.400-2.500z"/></g>' + P('M22 98C14 78 16 60 24 48l18 32zM78 98c8-20 6-38-2-50L58 80z', '#120d1a') + P('M25 98c-5-17-5-31 0-42l17 26zM75 98c5-17 5-31 0-42L58 82z', 'url(#' + id + 'r)'); },
        coat: function (id) { return P('M41 75l9 26 9-26z', '#f4f2f6') + S('M46 86l4 2 4-2M47 92l3 1.500 3-1.500', '#cfc9d8', 1) + bow(81, '#a81a30') + P('M40 74 28 80l12 24h8zM60 74l12 6-12 24h-8z', '#241c30') + C(50, 97, 3, 'url(#' + id + 'g)') + C(50, 97, 1.700, '#e0304a'); },
        face: function (id, d) { return E(42.400, 53, 5, 2.600, '#8a7aa8', 'opacity=".35"') + E(57.600, 53, 5, 2.600, '#8a7aa8', 'opacity=".35"') + eyes({ brow: '#16121e', tilt: 2, iris: '#d4203a', white: 1, bw: 2.600 }) + nose('#b4b2c4') + P('M42.500 60.500q7.500 4.600 15 0-1.500 5.500-7.500 5.500t-7.500-5.500z', '#5c0f1e') + P('M44.800 61.600l1.300 4.200 1.500-3.200zM55.200 61.600l-1.300 4.200-1.500-3.200z', '#fff') + S('M42 60.200q8 4.400 16 0', '#8a1a30', 1.300); },
        front: function () { return P('M30.500 50c-3-18 5-28.500 19.500-28.500S72.500 32 69.500 50c-1-6-3-10-6-13-4 1-9 2.500-13.500 8C45.500 39.500 40.500 38 36.500 37c-3 3-5 7-6 13z', '#16121e') + S('M37 31c4-4 9-5.500 15-5M36 35c3-1 6-1 9 .5', '#6d5a9a', 1.900, 'opacity=".8"') + P('M29.500 45l-4-6 6 3zM70.500 45l4-6-6 3z', '#dfe0ea'); } }); } },
    p23: { name: 'The Chairman', make: function () {
      return person({ bg: ['#5c4a22', '#0f0c08'], skin: '#c48a5c', hair: '#eceff0', style: 'none', shirt: '#14181c', defs: function (id) { return lin(id + 'g', GOLD) + lin(id + 'v', [0, '#2f4a44', 1, '#0c1a18'], 'v') + lin(id + 'h', [0, '#ffffff', 0.6, '#d4dadc', 1, '#8a9498'], 'v'); },
        back: function (id) { return rays(18, '#f0cd82', 0.34) + C(50, 46, 33, '#17130c', 'opacity=".55"') + C(50, 50, 48.300, 'none', 'stroke="url(#' + id + 'g)" stroke-width="3"'); },
        coat: function (id) { return P('M10 104C12 84 28 75 50 75s38 9 40 29z', 'url(#' + id + 'v)') + P('M40.500 74.500 50 101l9.500-26.500z', '#fffaf0') + C(50, 91, 1.300, '#14181c') + P('M40 73.500C31 78 27 84 28 92l14 12h6zM60 73.500c9 4.500 13 10.500 12 18.500l-14 12h-6z', '#0c1012') + S('M40 73.500C31 78 27 84 28 92l14 12M60 73.500c9 4.500 13 10.500 12 18.500l-14 12', 'url(#' + id + 'g)', 1.500) + P('M50 81.500l-10.500-5.500v11zM50 81.500l10.500-5.500v11z', 'url(#' + id + 'g)') + R(47.300, 78.500, 5.400, 6, 1.500, '#a9782f') + eight(31, 88, 4) + C(31, 88, 4.500, 'none', 'stroke="#f0cd82" stroke-width="1"') + P('M65 88h9l-1 5h-7z', '#d4322f') + P('M65 88l2.500-3 2 3 2-3.500 2.500 3.500z', '#ff6a5c'); },
        face: function (id, d) { return S('M36 55.500q1 3 3 4.500M64 55.500q-1 3-3 4.500', d, 1.200) + eyes({ brow: '#f4f6f6', tilt: 1.300, bw: 3 }) + nose(d) + P('M50 58.800c-3.200-1.800-7-.8-9 1.800 3 1.200 6.400 1 9-.2 2.600 1.200 6 1.400 9 .2-2-2.600-5.800-3.600-9-1.800z', '#f4f6f6') + S('M45.500 63q4.500 2.200 9.500-.6', '#7a2531', 1.900) + P('M44.500 66.500q5.500 1.600 11 0c0 5-2 9-5.500 9s-5.500-4-5.500-9z', '#eceff0'); },
        front: function (id) { return P('M30.500 50c-3.500-17 4-28 19-28.500C64 21 73.500 31 69.500 50c-.6-5-2.200-9-4.800-11.500-3-3.500-7-6-12-6.500-6 3-12 5-16.500 7.500-3 2.500-5 6-5.700 10.500z', 'url(#' + id + 'h)') + S('M37 34c6-1.500 11-4 14.500-7.500M36 38c4-1 8-2.400 11-4.200M58 27c4 2 6.500 5 8 9', '#a4aeb2', 1.300) + C(57.600, 50.600, 7.200, 'none', 'stroke="url(#' + id + 'g)" stroke-width="2.200"') + P('M53 47.500a6 6 0 0 1 5-3l-4.500 8.500z', '#fff', 'opacity=".45"') + S('M64.500 53.500c3 9 2.500 18-1 26', '#f0cd82', 1.200); } }); } }
  };

  var IDS = STAFF.map(function (s, i) { return 'p' + i; }).concat(Object.keys(CAST));
  root.CornerPocketAvatars = {
    ids: IDS,
    svg: function (id) { if (CAST.hasOwnProperty(id)) return CAST[id].make(); var i = IDS.indexOf(id); return person(STAFF[i >= 0 && i < STAFF.length ? i : 0]); },
    name: function (id) { if (CAST.hasOwnProperty(id)) return CAST[id].name; var i = IDS.indexOf(id); return STAFF[i >= 0 && i < STAFF.length ? i : 0].name; }
  };
})(typeof window !== 'undefined' ? window : this);
