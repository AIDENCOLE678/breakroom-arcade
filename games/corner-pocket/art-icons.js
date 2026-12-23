/*! Corner Pocket icons. Original artwork as SVG strings, no external assets.
    window.CornerPocketIcons.<name>(size = 20)  ->  '<svg ...>'
    Illustrated: coin gem xp star trophy chips wheel punchcard stickynote lanyard, crate(kind, size), league(tierIndex, size), pack(id, size)
    Line (24 grid, stroke = currentColor): everything else in CornerPocketIcons.names */
(function (root) {
  'use strict';
  var uid = 0, I = {}, LINE = [], ART = [];
  function svg(name, size, vb, body, extra) {
    return '<svg class="cpi cpi-' + name + '" width="' + size + '" height="' + size + '" viewBox="0 0 ' + vb + ' ' + vb + '" aria-hidden="true" focusable="false"' + (extra || '') + '>' + body + '</svg>';
  }
  function stops(s) { var o = ''; for (var i = 0; i < s.length; i += 2) o += '<stop offset="' + s[i] + '" stop-color="' + s[i + 1] + '"/>'; return o; }
  // linear: dir v, h or d (diagonal). radial: from the upper left
  function lin(id, s, dir) { return '<linearGradient id="' + id + '" x1="0" y1="0" x2="' + (dir === 'v' ? 0 : 1) + '" y2="' + (dir === 'h' ? 0 : 1) + '">' + stops(s) + '</linearGradient>'; }
  function rad(id, s) { return '<radialGradient id="' + id + '" cx=".36" cy=".3" r=".8">' + stops(s) + '</radialGradient>'; }
  var GOLD = [0, '#fff3c9', 0.28, '#f3d48d', 0.55, '#d9a94f', 0.8, '#a9782f', 1, '#7c5420'], GOLDH = [0, '#8a6228', 0.2, '#fff0c0', 0.42, '#e3b660', 0.75, '#b07d33', 1, '#6b4719'];
  function P(d, f, x) { return '<path d="' + d + '" fill="' + f + '"' + (x ? ' ' + x : '') + '/>'; }
  function C(x, y, r, f, e) { return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + f + '"' + (e ? ' ' + e : '') + '/>'; }
  function E(x, y, a, b, f, e) { return '<ellipse cx="' + x + '" cy="' + y + '" rx="' + a + '" ry="' + b + '" fill="' + f + '"' + (e ? ' ' + e : '') + '/>'; }
  function R(x, y, w, h, r, f, e) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + r + '" fill="' + f + '"' + (e ? ' ' + e : '') + '/>'; }
  function S(d, c, w, e) { return '<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"' + (e ? ' ' + e : '') + '/>'; }
  function art(name, vb, def, draw) { ART.push(name); I[name] = function (size) { var id = 'cpi' + (++uid); return svg(name, size || def, vb, draw(function (k) { return id + k; }, function (k) { return 'url(#' + id + k + ')'; })); }; }

  /* ---------- the mark: a corner of the table, its pocket, one ball on the way in ---------- */
  function mark(cx, cy, s, dark, light) { // s = half width
    function n(v) { return Math.round(v * 100) / 100; } // an L of cushions cut back at the jaws, a round pocket tucked into the corner, a ball rolling at it
    var l = cx - s * 0.92, t = cy - s * 0.92, w = s * 0.34, j = s * 0.70, e = s * 1.84;
    return P('M' + n(l + j) + ' ' + n(t) + 'H' + n(l + e) + 'v' + n(w) + 'H' + n(l + j + w) + 'zM' + n(l) + ' ' + n(t + j) + 'V' + n(t + e) + 'h' + n(w) + 'V' + n(t + j + w) + 'z', dark, 'stroke="' + dark + '" stroke-width="' + n(s * 0.09) + '" stroke-linejoin="round"') + C(n(l + s * 0.34), n(t + s * 0.34), n(s * 0.36), dark) + C(n(cx + s * 0.26), n(cy + s * 0.26), n(s * 0.46), light);
  }

  art('coin', 24, 20, function (id, u) {
    var ticks = ''; for (var i = 0; i < 24; i++) { var a = i * Math.PI / 12; ticks += 'M' + (12 + Math.cos(a) * 9.9).toFixed(2) + ' ' + (12 + Math.sin(a) * 9.9).toFixed(2) + 'L' + (12 + Math.cos(a) * 10.9).toFixed(2) + ' ' + (12 + Math.sin(a) * 10.9).toFixed(2); }
    return '<defs>' + lin(id('a'), GOLD) + lin(id('b'), [0, '#b07d33', 0.5, '#e6bd6b', 1, '#fff0c0']) + rad(id('c'), [0, '#ffeeb8', 0.5, '#ecc06a', 1, '#c18f3e']) + '</defs>' + C(12, 12.5, 11.2, '#4b3110') + C(12, 11.9, 11.1, u('a')) + S(ticks, '#7c5420', 0.7, 'opacity=".6"') + C(12, 11.9, 9.1, u('b')) + C(12, 11.9, 8.3, u('c')) +
      '<g transform="translate(.35 .5)" opacity=".75">' + mark(12, 12, 5.4, '#fff4cf', '#fff4cf') + '</g>' + mark(12, 12, 5.4, '#8a5c20', '#fff6d6') + C(13.46, 13.46, 2.6, 'none', 'stroke="#8a5c20" stroke-width=".6"') + E(12.7, 12.5, 0.8, 0.5, '#ffffff', 'transform="rotate(-35 12.7 12.5)"') + S('M4.6 8.6A8.4 8.4 0 0 1 9.4 4', '#fffbe8', 1.1, 'opacity=".9"');
  });
  art('gem', 24, 20, function (id, u) {
    return '<defs>' + lin(id('a'), [0, '#d6fff4', 0.5, '#5fe8d0', 1, '#1fa694'], 'v') + lin(id('b'), [0, '#2fcbb4', 1, '#0b6a63'], 'v') + '</defs>' + P('M6 3h12l5 6.6L12 22 1 9.6z', '#06403c') + P('M6.4 3.7h11.2l4.4 5.8H2z', u('a')) + P('M2 9.9h5.7L12 21z', '#25b9a4') + P('M22 9.9h-5.7L12 21z', '#0c756c') + P('M7.7 9.9h8.6L12 21z', u('b')) +
      P('M6.4 3.7 2 9.5h5.7z', '#8ff5e0') + P('M6.4 3.7h5.6L7.7 9.5z', '#e6fffa') + P('M12 3.7 7.7 9.5h8.6z', '#a4f7e6') + P('M12 3.7h5.6l-1.3 5.8z', '#58dfc9') + P('M17.6 3.7 22 9.5h-5.7z', '#2aa997') + S('M2.2 9.7h19.6', '#eafffa', 0.5, 'opacity=".8"') + P('M8.6 11l2 0 1 5.4z', '#c9fff2', 'opacity=".55"') + S('M19.6 1.4v2.8M18.2 2.8H21', '#ffffff', 0.9);
  });
  art('xp', 24, 20, function (id, u) {
    return '<defs>' + lin(id('a'), [0, '#7df5dd', 0.5, '#2fc7af', 1, '#0e7d72']) + lin(id('b'), [0, '#154a47', 1, '#0a2a2a'], 'v') + '</defs>' + P('M12 .8 22 6.4v11.2L12 23.2 2 17.6V6.4z', '#06302d') + P('M12 1.4 21.4 6.7v10.6L12 22.6 2.6 17.3V6.7z', u('a')) + P('M12 3.8 19.3 8v8L12 20.2 4.7 16V8z', u('b')) + S('M6.7 9.2l4.1 5.6M10.8 9.2l-4.1 5.6M13.3 14.8V9.2h2.2a1.75 1.75 0 0 1 0 3.5h-2.2', '#d8fff5', 1.6) + S('M12 2.6 5 6.6', '#eafffa', 0.9, 'opacity=".9"');
  });
  art('star', 24, 20, function (id, u) {
    return '<defs>' + lin(id('a'), GOLD) + '</defs>' + P('M12 1.2l3.2 6.9 7.5.9-5.5 5.2 1.4 7.5L12 18l-6.6 3.7 1.4-7.5L1.3 9l7.5-.9z', '#6b4719') + P('M12 2.4l2.8 6 6.5.8-4.8 4.5 1.3 6.5L12 17z', '#d9a94f') + P('M12 2.4l-2.8 6-6.5.8 4.8 4.5-1.3 6.5L12 17z', u('a')) + P('M12 2.4l2.8 6L12 12zM21.3 9.2l-4.8 4.5L12 12zM17.8 20.2 12 17v-5zM6.2 20.2l1.3-6.5L12 12z', '#8a6228', 'opacity=".38"') + S('M5 10l3.6-.5L10 6.4', '#fffbe8', 0.9);
  });
  art('trophy', 24, 20, function (id, u) {
    return '<defs>' + lin(id('a'), GOLDH, 'h') + lin(id('b'), [0, '#4a5a5e', 1, '#141f22'], 'v') + '</defs>' + S('M6.6 5.2H3.2c0 4 1.6 6.4 4.6 6.8M17.4 5.2h3.4c0 4-1.6 6.4-4.6 6.8', '#8a6228', 2.4) + S('M6.6 5.2H3.2c0 4 1.6 6.4 4.6 6.8M17.4 5.2h3.4c0 4-1.6 6.4-4.6 6.8', '#e3b660', 1.3) + P('M6 2.4h12v5.8c0 4.4-2.6 7-6 7s-6-2.6-6-7z', u('a')) + E(12, 2.6, 6, 1.1, '#8a6228') + E(12, 2.5, 5.2, 0.7, '#5c3f14') + P('M11 14.8h2l.6 3.6h-3.2z', u('a')) + R(7.4, 18.2, 9.2, 1.6, 0.6, u('a')) + R(6.2, 19.6, 11.6, 3, 0.8, u('b')) + R(9.6, 20.5, 4.8, 1.2, 0.3, '#e3b660') + C(12, 8.3, 3, '#1c2a2d') + C(12, 8.3, 1.75, '#fff6dd') + C(12, 7.65, 0.55, 'none', 'stroke="#1c2a2d" stroke-width=".45"') + C(12, 8.85, 0.68, 'none', 'stroke="#1c2a2d" stroke-width=".45"');
  });
  function chip(x, y, c, dark, w) { w = w || 7; return E(x, y + 2, w, 2.5, dark) + R(x - w, y, 2 * w, 2, 0, dark) + E(x, y, w, 2.5, c) + S('M' + (x - w * 0.62) + ' ' + (y + 2.3) + 'v1.4M' + x + ' ' + (y + 2.9) + 'v1.4M' + (x + w * 0.62) + ' ' + (y + 2.3) + 'v1.4', '#fff4dc', 1.1, 'stroke-linecap="butt"') + E(x, y, w * 0.6, 1.4, 'none', 'stroke="#fff4dc" stroke-width=".7" stroke-dasharray="1.6 1"'); }
  art('chips', 24, 20, function () { return chip(15.6, 17.4, '#e0b25c', '#8a6228', 6.4) + chip(15.6, 14.2, '#e0b25c', '#8a6228', 6.4) + chip(8.4, 18.2, '#c8503f', '#7a2418', 6.6) + chip(8.4, 14.8, '#35b8a4', '#12655c', 6.6) + chip(8.4, 11.4, '#c8503f', '#7a2418', 6.6) + chip(8.4, 8, '#22343a', '#0c1619', 6.6) + E(6.4, 7.4, 2.4, 0.6, '#ffffff', 'opacity=".35"'); });
  art('wheel', 24, 20, function (id, u) {
    var cols = ['#35b8a4', '#f0e4c4', '#c8503f', '#e0b25c', '#2f7f9a', '#f0e4c4', '#d98a3a', '#1f6a62'], s = ''; for (var i = 0; i < 8; i++) { var a = i * Math.PI / 4 - Math.PI / 8, b = a + Math.PI / 4; s += P('M12 13L' + (12 + Math.cos(a) * 8.2).toFixed(2) + ' ' + (13 + Math.sin(a) * 8.2).toFixed(2) + 'A8.2 8.2 0 0 1 ' + (12 + Math.cos(b) * 8.2).toFixed(2) + ' ' + (13 + Math.sin(b) * 8.2).toFixed(2) + 'z', cols[i]); }
    var d = ''; for (i = 0; i < 8; i++) { a = i * Math.PI / 4 - Math.PI / 8; d += C((12 + Math.cos(a) * 9.1).toFixed(2), (13 + Math.sin(a) * 9.1).toFixed(2), 0.62, '#fff8e0'); }
    return '<defs>' + lin(id('a'), GOLD) + rad(id('b'), [0, '#ffffff', 0.5, 'rgba(255,255,255,0)', 1, 'rgba(0,0,0,.45)']) + '</defs>' + C(12, 13.4, 10.2, '#4b3110') + C(12, 13, 10.1, u('a')) + s + d + C(12, 13, 8.2, u('b'), 'opacity=".5"') + C(12, 13, 2.3, u('a')) + C(12, 13, 1, '#6b4719') + P('M12 7.4 8.9 1.4a1 1 0 0 1 .9-1.2h4.4a1 1 0 0 1 .9 1.2z', '#7a2418') + P('M12 6.4 9.6 1.4h4.8z', '#ff7a62');
  });
  art('punchcard', 24, 20, function (id, u) {
    var h = ''; [[0, 1, 1], [1, 1, 0], [0, 0, 0]].forEach(function (row, y) { row.forEach(function (on, x) { h += on ? C(8 + x * 4, 11 + y * 3.6, 1.15, '#1c2a2d') + S('M' + (7.2 + x * 4) + ' ' + (11.9 + y * 3.6) + 'a1.2 1.2 0 0 0 1.7 0', '#fff8e4', 0.4) : C(8 + x * 4, 11 + y * 3.6, 1.05, 'none', 'stroke="#b99a62" stroke-width=".6"'); }); });
    return '<defs>' + lin(id('a'), [0, '#fff8e4', 1, '#e0cda0'], 'v') + '</defs><g transform="rotate(-7 12 12)">' + P('M4.6 2.8h12.2l2.6 2.8v15.8H4.6z', '#0a1719', 'opacity=".5" transform="translate(.6 .8)"') + P('M4.6 2.4h12.2l2.6 2.8v16H4.6z', u('a')) + P('M16.8 2.4v2.8h2.6z', '#c9b07c') + R(4.6, 6, 14.8, 2.4, 0, '#35b8a4') + S('M6.6 4.2h6', '#8a7448', 0.9) + h + '</g>' + C(18.6, 18.6, 4.4, '#0c3f3a') + C(18.6, 18.4, 4, '#35b8a4') + S('M16.8 18.5l1.4 1.4 2.4-2.8', '#ffffff', 1.3);
  });
  art('stickynote', 24, 20, function (id, u) {
    return '<defs>' + lin(id('a'), [0, '#fff0a0', 0.6, '#ffd95e', 1, '#eab83a'], 'v') + '</defs><g transform="rotate(-5 12 12)">' + P('M4 4h16v12l-4.6 4.8H4z', '#0a1719', 'opacity=".45" transform="translate(.6 1)"') + P('M4 3.6h16v12L15.4 20H4z', u('a')) + P('M20 15.6h-3.6a1 1 0 0 0-1 1V20z', '#c9932a') + S('M7.2 9.8l1.2 1.2 2-2.4M12.6 10h4.2M7.2 14.8l1.2 1.2 2-2.4M12.6 15h2.6', '#6b4d12', 1.3) + '</g>' + C(12, 3.8, 2.3, '#7a2418') + C(11.8, 3.3, 2.1, '#e8604a') + C(11.1, 2.7, 0.65, '#ffd8cc');
  });
  art('lanyard', 24, 20, function (id, u) {
    return '<defs>' + lin(id('a'), [0, '#fff8e4', 1, '#d9ccac'], 'v') + lin(id('b'), [0, '#52e2c6', 1, '#17786c'], 'v') + lin(id('c'), GOLDH, 'h') + '</defs>' + P('M4.6 0h3.6l5 8.6h-2.6z', '#0f5f56') + P('M19.4 0h-3.6l-5 8.6h2.6z', u('b')) + R(10.3, 7.4, 3.4, 3, 1, u('c')) + R(5.2, 10, 13.6, 13.4, 1.8, '#0a1719', 'opacity=".5"') + R(5.2, 9.6, 13.6, 13.4, 1.8, u('a')) + R(10, 10.6, 4, 1, 0.5, '#4a5a5e') + P('M5.2 18.6h13.6v2.6a1.8 1.8 0 0 1-1.8 1.8H7a1.8 1.8 0 0 1-1.8-1.8z', '#c8503f') + C(12, 14.4, 1.7, '#22343a') + P('M8.9 18.6c.2-2 1.5-2.6 3.1-2.6s2.9.6 3.1 2.6z', '#22343a') + P('M12 19.3l.5 1 1.1.1-.8.8.2 1.1-1-.5-1 .5.2-1.1-.8-.8 1.1-.1z', '#fff3c9');
  });

  /* ---------- crates ---------- */
  var CR = {
    wood: { body: ['#d79a5c', '#a86c38', '#6d4020'], lid: ['#ecb878', '#b87a42'], band: ['#5c6a6e', '#aebbbd', '#364246'], dark: '#3a2010' },
    brass: { body: ['#f3cf86', '#c08c3e', '#744c1a'], lid: ['#ffe9b4', '#d3a04c'], band: ['#24565a', '#5fb8b0', '#123a3d'], dark: '#3f2809' },
    onyx: { body: ['#46585e', '#1b272b', '#070d0f'], lid: ['#6d828a', '#26353a'], band: ['#a9782f', '#fff0c0', '#7c5420'], dark: '#030708' }
  };
  I.crate = function (kind, size) {
    if (typeof kind === 'number') { size = kind; kind = 'wood'; } var c = CR[kind] || CR.wood, k = CR[kind] ? kind : 'wood', id = 'cpi' + (++uid), u = function (s) { return 'url(#' + id + s + ')'; };
    var d = '<defs>' + lin(id + 'a', [0, c.body[0], 0.5, c.body[1], 1, c.body[2]], 'v') + lin(id + 'l', [0, c.lid[0], 1, c.lid[1]], 'v') + lin(id + 'b', [0, c.band[0], 0.35, c.band[1], 1, c.band[2]], 'h') + lin(id + 'g', GOLD) + rad(id + 'j', [0, '#e6fffa', 0.4, '#52e2c6', 1, '#0c6a60']) + '<radialGradient id="' + id + 's"><stop offset="0" stop-color="' + (k === 'onyx' ? '#52e2c6' : '#f8d98a') + '" stop-opacity=".65"/><stop offset="1" stop-color="' + (k === 'onyx' ? '#52e2c6' : '#f8d98a') + '" stop-opacity="0"/></radialGradient></defs>';
    var s = d + (k !== 'wood' ? E(32, 34, 31, 27, u('s'), 'opacity=".55"') : '') + E(32, 56.5, 25, 4.4, '#020708', 'opacity=".55"');
    if (k === 'wood') {
      s += P('M9 27h46v27a2.5 2.5 0 0 1-2.5 2.5h-41A2.5 2.5 0 0 1 9 54z', c.dark) + R(10.5, 28.5, 43, 7.6, 1, u('a')) + R(10.5, 37.4, 43, 7.6, 1, u('a')) + R(10.5, 46.3, 43, 8.4, 1, u('a')) + S('M14 31.6h14M34 33.4h14M16 40.4h20M42 42.4h8M15 50h10M31 51.6h17', '#5a3216', 0.8, 'opacity=".6"') + P('M10.5 28.5h7L53.500 47.8v6.9h-7L10.5 35z', '#e2a868') + S('M17.5 28.5 53.5 47.8M10.5 35l36 19.700', '#7a4a24', 0.8) +
        P('M6.500 17.500 12 12.500h40l5.500 5v10.500h-51z', c.dark) + P('M7.500 18.500h49v8.500h-49z', u('l')) + P('M12.400 13.500h39.200l4.900 4.500h-49z', '#f6cf96') + S('M11 22.600h16M33 24.200h18', '#8a5426', 0.8, 'opacity=".7"') + R(10.5, 28, 5, 27, 0.8, u('b')) + R(48.5, 28, 5, 27, 0.8, u('b')) + [31.500, 41, 51].map(function (y) { return C(13, y, 1.1, '#e9f2f0') + C(51, y, 1.1, '#e9f2f0'); }).join('') + R(27, 22, 10, 13, 1.6, '#27343a') + R(28, 23, 8, 11, 1.2, u('b')) + C(32, 27, 1.7, '#0c1619') + P('M31.200 27.600h1.600l.5 3.600h-2.600z', '#0c1619');
    } else {
      s += P('M8 30h48v24a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3z', c.dark) + R(9.5, 31, 45, 24.6, 2, u('a')) + P('M7 30c0-12.500 7-20 25-20s25 7.500 25 20v2H7z', c.dark) + P('M8.500 30.500C8.500 19 15 11.500 32 11.500S55.500 19 55.500 30.500z', u('l')) + P('M12 26c1-7 6-11.600 16-12.600-6 3-8.500 7.500-9.500 12.600z', '#ffffff', 'opacity=".' + (k === 'onyx' ? '20' : '45') + '"') + R(8, 29, 48, 4, 1, u('b')) +
        [[14, 6], [44, 6]].map(function (q) { return P('M' + q[0] + ' 55.600V' + (k === 'onyx' ? 18.600 : 18.600) + 'q3-3 6-4.300v41.300z', u('b')) + C(q[0] + 3, 36.500, 1.100, '#fff6dd') + C(q[0] + 3, 51.500, 1.100, '#fff6dd') + C(q[0] + 3, 22, 1.100, '#fff6dd'); }).join('') + P('M9.500 47v6.600a2 2 0 0 0 2 2H18zM54.500 47v6.600a2 2 0 0 1-2 2H46z', u('b'));
      s += k === 'onyx' ? P('M32 23.500l9 6.500-9 13-9-13z', c.dark) + P('M32 25l7.400 5.200H24.600z', '#c9fff2') + P('M24.600 30.200h14.800L32 41z', u('j')) + P('M29 30.200h6L32 41z', '#8ff5e0') + S('M32 24l8 6-8 12-8-12z', '#f3d48d', 1.500) + S('M12.500 39h4M47.500 39h4M22 50h20', '#52e2c6', 1, 'opacity=".55"') + S('M50 11v6M47 14h6', '#eafffa', 1.200) : C(32, 32, 7.400, c.dark) + C(32, 32, 6.400, u('g')) + C(32, 32, 4.300, '#17393b') + C(32, 31.200, 1.500, '#ffe9b4') + P('M31.200 31.600h1.600l.7 3.200h-3z', '#ffe9b4') + S('M23 44h18M23 48h18', '#744c1a', 1.200, 'opacity=".6"');
    }
    return svg('crate cpi-crate-' + k, size || 56, 64, s);
  };

  /* ---------- league badges, one material each, richer as they climb ---------- */
  var LG = [
    { id: 'chalk', rim: ['#e8f4f8', '#8fb8c8', '#466a7a'], face: ['#3f7f9a', '#1c4658'] }, { id: 'maple', rim: ['#ffe2b0', '#c98f50', '#744620'], face: ['#a8642c', '#5a2f14'] },
    { id: 'brass', rim: ['#fff3c9', '#d9a94f', '#7c5420'], face: ['#246a66', '#0c3634'] }, { id: 'slate', rim: ['#f0f6f6', '#93a7ab', '#3f5257'], face: ['#52676d', '#1f2e33'] },
    { id: 'onyx', rim: ['#fff0c0', '#b8863a', '#5c3f14'], face: ['#2a363a', '#05090a'] }, { id: 'diamond', rim: ['#ffffff', '#8ff0e0', '#1f9c8c'], face: ['#174f66', '#071d2c'] }
  ];
  I.league = function (tier, size) {
    var t = Math.max(0, Math.min(5, tier | 0)), L = LG[t], id = 'cpi' + (++uid), u = function (s) { return 'url(#' + id + s + ')'; }, s = '<defs>' + lin(id + 'r', [0, L.rim[0], 0.5, L.rim[1], 1, L.rim[2]]) + lin(id + 'f', [0, L.face[0], 1, L.face[1]], 'v') + lin(id + 'g', GOLD) + lin(id + 'w', [0, L.rim[0], 1, L.rim[2]], 'v') + '</defs>', i;
    if (t >= 4) { // wings or laurel behind
      [-1, 1].forEach(function (q) { s += '<g transform="translate(32 34) scale(' + q + ' 1)">'; if (t === 5) s += P('M14-14C24-20 29-19 32-22c0 6-3 9-6 10 3 0 4 0 5-1-1 5-4 7-7 7 2 1 3 1 4 0-1 5-6 7-12 6z', u('w'), 'stroke="#0f5f63" stroke-width=".8"') + S('M16-11c5-3 8-4 11-6M16-6c4-1 7-2 9-4M15-2c4 0 6-1 8-2', '#0f6f70', 0.8); else for (i = 0; i < 6; i++) { var a = -0.75 + i * 0.36, x = 24.5 * Math.cos(a), y = 24.500 * Math.sin(a); s += '<ellipse cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" rx="2.500" ry="6" transform="rotate(' + (a * 57.3 + 24).toFixed(0) + ' ' + x.toFixed(1) + ' ' + y.toFixed(1) + ')" fill="' + u('g') + '" stroke="#5c3f14" stroke-width=".6"/>'; } s += '</g>'; });
    }
    var shield = t < 2 ? 'M32 7c6 4 13 5.500 20 5.500 0 20-4 34-20 44.500C16 46.500 12 32.500 12 12.500 19 12.500 26 11 32 7z' : t < 4 ? 'M32 5l21 8.500c1 19-4 34-21 45.500C15 47.500 10 32.500 11 13.500z' : 'M32 5l9 5 12 2.500-1.500 13L54 34 43.500 49 32 59 20.500 49 10 34l2.500-8.500L11 12.500 23 10z';
    s += '<g transform="translate(0 1.400)">' + P(shield, '#020708', 'opacity=".55"') + '</g>' + P(shield, u('r')) + '<g transform="translate(32 32) scale(.83) translate(-32 -32)">' + P(shield, L.rim[2]) + '</g><g transform="translate(32 32) scale(.79) translate(-32 -32)">' + P(shield, u('f')) + '</g>';
    if (t === 0) s += P('M21 26l11-5 11 5v13l-11 6-11-6z', '#8fd0e6') + P('M21 26l11 5 11-5-11-5z', '#d9f4fb') + P('M32 31v14l-11-6V26z', '#5aa9c6') + P('M32 31v14l11-6V26z', '#357f9e') + E(32, 26, 5, 2.200, '#5aa9c6') + S('M23.500 36.500v-6.500', '#ffffff', 1, 'opacity=".6"');
    if (t === 1) s += P('M32 17l3 6.500 5-2-1 5.500 6 1-4.500 4.500 3 3-7 1.500.5 4-5-2.500-5 2.500.5-4-7-1.500 3-3-4.500-4.500 6-1-1-5.500 5 2z', '#ffb35c', 'stroke="#ffe2b0" stroke-width=".9" stroke-linejoin="round"') + S('M32 22v25M32 33l6-5M32 33l-6-5M32 38l6-2M32 38l-6-2', '#8a4a1c', 1.200);
    if (t === 2) { for (i = 0; i < 12; i++) s += R(30, 15.500, 4, 5, 0.8, u('g'), 'transform="rotate(' + i * 30 + ' 32 32)"'); s += C(32, 32, 13, u('g')) + C(32, 32, 9.500, '#0f4542') + mark(32, 32, 7.500, '#f3d48d', '#fff6dd'); }
    if (t === 3) s += P('M18 38l14 7 14-7-14-7z', '#2f4147') + P('M18 38v3.500l14 7v-3.500zM46 38v3.500l-14 7v-3.500z', '#17252a') + P('M18 31l14 7 14-7-14-7z', '#6d858b') + P('M18 31v3.500l14 7v-3.500zM46 31v3.500l-14 7v-3.500z', '#33474d') + P('M18 24l14 7 14-7-14-7z', '#c4d4d6') + P('M18 24v3.500l14 7v-3.500z', '#7d949a') + P('M46 24v3.500l-14 7v-3.500z', '#55696f') + S('M24 24l8-4M29 25.500l9-4.500', '#ffffff', 0.9, 'opacity=".8"');
    if (t === 4) s += C(32, 32, 14.500, u('g')) + C(32, 32, 12.800, '#0a1113') + P('M23 26a11.500 11.500 0 0 1 9-5.500', 'none', 'stroke="#8aa0a6" stroke-width="2.200" stroke-linecap="round"') + C(33, 32.500, 6.800, '#fff6dd') + C(33, 29.900, 1.900, 'none', 'stroke="#0a1113" stroke-width="1.600"') + C(33, 34.900, 2.400, 'none', 'stroke="#0a1113" stroke-width="1.600"');
    if (t === 5) s += '<g transform="translate(32 33) scale(1.340) translate(-12 -12.500)">' + P('M6 3h12l5 6.600L12 22 1 9.600z', '#063a4a') + P('M6.400 3.700 2 9.500h5.700z', '#c9fff6') + P('M6.400 3.700H12L7.700 9.500z', '#ffffff') + P('M12 3.700 7.700 9.500h8.600z', '#dffcff') + P('M12 3.700h5.600l-1.300 5.800z', '#9fe8f4') + P('M17.600 3.700 22 9.500h-5.700z', '#5fc4dc') + P('M2 9.900h5.700L12 21z', '#7fe0ea') + P('M22 9.900h-5.700L12 21z', '#2f90b4') + P('M7.700 9.900h8.600L12 21z', '#b4f4fa') + '</g>' + S('M46 14v5M43.500 16.500h5M18 43v4M16 45h4', '#ffffff', 1.200);
    if (t >= 2) { var n = [0, 0, 1, 2, 3, 3][t]; for (i = 0; i < n; i++) s += P('M0-3.800l1.100 2.400 2.600.3-1.900 1.800.5 2.600L0 2l-2.300 1.300.5-2.600-1.900-1.800 2.600-.3z', '#fff3c9', 'stroke="#7c5420" stroke-width=".7" transform="translate(' + (32 + (i - (n - 1) / 2) * 7.600) + ' ' + (t > 3 ? 12.500 - (i === 1 ? 1.800 : 0) : 13.500 - (n === 1 ? 1.500 : 0)) + ') scale(.95)"'); }
    return svg('league cpi-league-' + L.id, size || 56, 64, s + S(t < 2 ? 'M15.500 16.500c5 0 10-1 15-4' : 'M14 16.500 29.500 10', '#ffffff', 1.300, 'opacity=".7"'));
  };

  /* ---------- coin piles for the exchange counter ---------- */
  function disc(x, y, w, u) { return E(x, y + 2.300, w, w * 0.340, '#6b4719') + R(x - w, y, 2 * w, 2.300, 0, u('h')) + E(x, y, w, w * 0.340, u('t')) + E(x, y, w * 0.700, w * 0.220, 'none', 'stroke="#a9782f" stroke-width=".7"'); }
  function stack(x, y, n, w, u) { var s = ''; for (var i = 0; i < n; i++) s += disc(x + (i % 2 ? 0.500 : -0.300), y - i * 3.100, w, u); return s; }
  function face(x, y, r, u, rot) { return '<g transform="translate(' + x + ' ' + y + ') rotate(' + (rot || 0) + ')">' + C(0, 0.7, r, '#5c3f14') + C(0, 0, r, u('g')) + C(0, 0, r * 0.780, u('t')) + mark(0, 0, r * 0.520, '#8a5c20', '#fff6d6') + '</g>'; }
  I.pack = function (kind, size) {
    var id = 'cpi' + (++uid), u = function (s) { return 'url(#' + id + s + ')'; }, s = '<defs>' + lin(id + 'g', GOLD) + lin(id + 'h', GOLDH, 'h') + lin(id + 't', [0, '#fff3c9', 1, '#e0b25c'], 'v') + lin(id + 'm', [0, '#dbe8e8', 0.350, '#8fa6aa', 1, '#33474d'], 'd') + lin(id + 'k', [0, '#48696d', 1, '#152427'], 'v') + '<radialGradient id="' + id + 's"><stop offset="0" stop-color="#ffd87a" stop-opacity=".7"/><stop offset="1" stop-color="#ffd87a" stop-opacity="0"/></radialGradient></defs>', i;
    if (kind === 'jar') {
      s += E(32, 57, 19, 3.500, '#020708', 'opacity=".5"') + P('M15 24c0-4 3-6 5-7h24c2 1 5 3 5 7v28a5 5 0 0 1-5 5H20a5 5 0 0 1-5-5z', '#bfe9e4', 'opacity=".24"') + '<clipPath id="' + id + 'c"><path d="M16.500 24h31v27a4.500 4.500 0 0 1-4.500 4.500H21a4.500 4.500 0 0 1-4.500-4.500z"/></clipPath><g clip-path="url(#' + id + 'c)">' + stack(23, 52, 4, 7, u) + stack(41, 52, 5, 7, u) + stack(32, 53, 6, 7, u) + face(24, 37, 6, u, -18) + face(39, 34.500, 6.200, u, 22) + face(31.500, 41, 6, u, 8) + '</g>' + P('M15 24c0-4 3-6 5-7h24c2 1 5 3 5 7v28a5 5 0 0 1-5 5H20a5 5 0 0 1-5-5z', 'none', 'stroke="#dff7f2" stroke-width="1.700" opacity=".85"') + S('M19.500 25v24', '#ffffff', 2.200, 'opacity=".65"') + S('M44.800 28v12', '#ffffff', 1.200, 'opacity=".5"') + R(18, 12, 28, 6, 2, '#0a2a28') + R(18.500, 11.500, 27, 5.600, 1.800, '#35b8a4') + S('M21 13.300h20', '#c9fff2', 1, 'opacity=".8"') + face(32, 7, 5.400, u, -10) + R(22, 45, 20, 8, 1.200, '#fff6dd', 'transform="rotate(-3 32 49)"') + S('M25.6 47.400h3.200M27.200 47.400v3.600M31.600 47.400v3.600M34.600 51v-3.600h1.700a1.100 1.100 0 0 1 0 2.200h-1.700', '#5c3f14', 0.9);
    } else if (kind === 'safe') {
      s += E(32, 40, 31, 22, u('s'), 'opacity=".6"') + E(32, 57.500, 27, 3.800, '#020708', 'opacity=".55"') + R(12, 54, 7, 4, 1, '#0c1619') + R(39, 54, 7, 4, 1, '#0c1619') + R(8, 9, 42, 46, 4, '#081214') + R(9, 9.500, 40, 44.500, 3.500, u('k')) + R(13, 14, 32, 35.500, 2, '#050b0d') + R(13, 14, 32, 35.500, 2, u('s')) + stack(21, 46, 6, 6, u) + stack(36.500, 46, 4, 6, u) + stack(29, 47, 8, 6, u) + R(16, 21.500, 26, 1.800, 0, '#33474d') + P('M17 21.500h9l1.500-4h-9zM29 21.500h9l1.500-4h-9z', u('g')) +
        P('M45 12.500l13-4.500a1.500 1.500 0 0 1 2 1.400v46a1.500 1.500 0 0 1-2 1.400l-13-5z', '#081214') + P('M46 13.500l12-4v46.300l-12-4.500z', u('m')) + P('M48 17l8-2.500v36L48 47.500z', '#5f797e') + E(52, 32, 3, 5.400, '#17252a') + E(52, 32, 2.200, 4.300, u('g')) + S('M52 28v8M50.300 32h3.400', '#6b4719', 0.8) + S('M11.500 12.500h25', '#9fc0c0', 1, 'opacity=".7"') + face(17, 53.500, 5.600, u, -15) + face(53, 56, 5.200, u, 18);
    } else if (kind === 'vault') {
      s += E(32, 34, 32, 29, u('s'), 'opacity=".8"') + E(32, 58, 29, 4, '#020708', 'opacity=".55"') + C(31, 29, 25.500, '#081214') + C(31, 28.500, 25, u('m')) + C(31, 28.500, 20.500, '#081214') + C(31, 28.500, 19.600, '#e0a848') + C(31, 26, 15, '#fff0c0', 'opacity=".75"'); for (i = 0; i < 16; i++) s += C((31 + Math.cos(i * Math.PI / 8) * 22.700).toFixed(1), (28.500 + Math.sin(i * Math.PI / 8) * 22.700).toFixed(1), 1.150, '#f4fbfa', 'stroke="#33474d" stroke-width=".5"');
      s += '<g transform="translate(55 28.500) scale(.340 1)">' + C(2, 0, 25, '#081214') + C(0, 0, 24.500, u('m')) + C(0, 0, 18, 'none', 'stroke="#33474d" stroke-width="2.500"') + S('M-14 0H14M0-14V14M-10-10 10 10M10-10-10 10', '#e3b660', 3) + C(0, 0, 5, '#fff0c0') + '</g>';
      [[13, 54, 6], [48, 55, 4], [22, 56, 9], [40, 56, 7], [31, 57, 12]].forEach(function (q) { s += stack(q[0], q[1], q[2], 6.800, u); }); s += '<g transform="translate(9 50)">' + P('M0 8h14l-2.500-6h-9z', u('g'), 'stroke="#7c5420" stroke-width=".7"') + '</g>' + face(51, 52, 6, u, 16) + face(15, 45.500, 5.200, u, -20) + S('M44 8v6M41 11h6', '#ffffff', 1.300);
    } else { // pocketful: a turned-out waistcoat pocket
      kind = 'pocket'; s += E(32, 57, 21, 3.800, '#020708', 'opacity=".5"') + face(24, 21, 8, u, -16) + face(40.500, 20, 8, u, 18) + face(32, 15.500, 8.600, u, 4) + P('M10 25h44v18c0 9-10 14-22 14S10 52 10 43z', '#0a2a30') + P('M11 25.500h42V43c0 8-9.500 13-21 13s-21-5-21-13z', '#2c6f7c') + P('M11 25.500h42V43c0 8-9.500 13-21 13z', '#1c515c', 'opacity=".55"') + P('M9 22.500h46v7.500H9z', '#0a2a30') + R(9.700, 23, 44.600, 6.600, 1.200, '#3f8f9c') + S('M12 28h40', '#f3d48d', 0.9, 'stroke-dasharray="2.200 1.800"') + S('M14.500 34v9c0 6 8 9.500 17.500 9.500S49.500 49 49.500 43v-9', '#f3d48d', 0.9, 'stroke-dasharray="2.200 1.800"') + C(32, 33.500, 2.800, '#6b4719') + C(32, 33, 2.600, u('g')) + S('M31 32.500l2 1M31 33.700l2-1.300', '#6b4719', 0.6) + face(51, 53.500, 5.600, u, 20);
    }
    return svg('pack cpi-pack-' + kind, size || 56, 64, s);
  };

  /* ---------- line icons ---------- */
  function ico(name, body) { LINE.push(name); I[name] = function (size) { return svg(name, size || 20, 24, body.replace(/@/g, 'fill="currentColor" stroke="none"'), ' fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"'); }; }
  ico('home', '<path d="M3.500 11.200 12 4l8.500 7.200"/><path d="M5.800 9.600V20h12.400V9.600"/><path d="M10 20v-5.200h4V20"/>');
  ico('store', '<path d="M4 9.500 5.600 4h12.800L20 9.500"/><path d="M4 9.500a2.700 2.700 0 0 0 5.300 0 2.700 2.700 0 0 0 5.400 0 2.700 2.700 0 0 0 5.300 0"/><path d="M5.500 12.300V20h13v-7.700"/><path d="M13.200 20v-4.600h3V20"/>');
  ico('cue', '<path d="M4 20 15.200 8.800"/><path d="M4 20l5.800-5.800" stroke-width="3.200"/><circle cx="18" cy="6" r="2.700"/>');
  ico('friends', '<circle cx="9" cy="8.500" r="3.400"/><path d="M2.800 19.500c.3-3.600 2.800-5.500 6.200-5.500s5.900 1.900 6.200 5.500"/><path d="M15.600 5.400a3.200 3.200 0 0 1 0 6.200M17.800 14.400c2 .7 3.200 2.400 3.400 5.100"/>');
  ico('users', '<circle cx="12" cy="8" r="3.200"/><path d="M6.200 19.500c.2-3.600 2.500-5.300 5.800-5.300s5.600 1.700 5.800 5.300"/><path d="M5.600 6.200a2.500 2.500 0 0 0 .2 4.900M18.400 6.200a2.500 2.500 0 0 1-.2 4.900M4.600 13.800c-1.500.7-2.400 2.100-2.600 4.200M19.400 13.800c1.500.7 2.400 2.100 2.600 4.200"/>');
  ico('user', '<circle cx="12" cy="8.200" r="3.800"/><path d="M4.800 20c.3-4 3-6 7.200-6s6.900 2 7.200 6"/>');
  ico('chart', '<path d="M3.500 20.500h17"/><path d="M6.500 17v-5M12 17V4.500M17.500 17V8.500" stroke-width="3"/>');
  ico('gear', '<circle cx="12" cy="12" r="3.100"/><path d="M10.300 3.200h3.400l.5 2.500 1.700.7 2.100-1.400 2.400 2.400-1.400 2.100.7 1.700 2.500.5v.6l-2.500 1.500-.7 1.700 1.400 2.100-2.400 2.400-2.100-1.400-1.700.7-.5 2.500h-3.400l-.5-2.500-1.700-.7L6 20l-2.400-2.400L5 15.500l-.7-1.700-2.500-.5v-2.600l2.500-.5L5 8.500 3.600 6.400 6 4l2.100 1.400 1.700-.7z"/>');
  ico('bell', '<path d="M5.500 16.800V11a6.500 6.500 0 0 1 13 0v5.800l1.500 1.700H4z"/><path d="M10 21.200h4"/><path d="M12 4.500V2.800"/>');
  ico('lock', '<rect x="5" y="10.500" width="14" height="10" rx="2.400"/><path d="M8.200 10.500V7.800a3.800 3.800 0 0 1 7.600 0v2.700"/><path d="M12 14.600v2.200"/>');
  ico('check', '<path d="M4.500 12.800 9.600 18 19.500 6.500" stroke-width="2.200"/>');
  ico('close', '<path d="M6 6l12 12M18 6 6 18" stroke-width="2.200"/>');
  ico('back', '<path d="M19.500 12h-15M10.500 5.500 4 12l6.500 6.500"/>');
  ico('arrow', '<path d="M4.500 12h15M13.500 5.500 20 12l-6.500 6.500"/>');
  ico('chevron', '<path d="M9 5l7 7-7 7" stroke-width="2.200"/>');
  ico('plus', '<path d="M12 5v14M5 12h14" stroke-width="2.200"/>');
  ico('minus', '<path d="M5 12h14" stroke-width="2.200"/>');
  ico('play', '<path d="M7.500 4.800v14.400a.8.8 0 0 0 1.200.7l11.400-7.200a.8.8 0 0 0 0-1.400L8.700 4.100a.8.8 0 0 0-1.200.7z" fill="currentColor"/>');
  ico('search', '<circle cx="10.500" cy="10.500" r="6.300"/><path d="M15.200 15.200 20.500 20.500"/>');
  ico('swap', '<path d="M4 8.500h15M15.200 4.500l4 4-4 4M20 15.500H5M8.800 11.500l-4 4 4 4"/>');
  ico('refresh', '<path d="M19.800 12a7.800 7.800 0 1 1-2.500-5.700"/><path d="M20 3.500v4.300h-4.300"/>');
  ico('clock', '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.200V12l3.200 2.200"/>');
  ico('bolt', '<path d="M13.200 2.800 5 13.600h6.200L10.200 21.200 19 10h-6.600z"/>');
  ico('spin', '<circle cx="12" cy="12" r="8.500"/><path d="M12 12c1.400-2.400 5-1.400 4.300 1.300-.8 2.800-5 3.700-7 1.300-2-2.600-.8-6.900 2.900-7.600"/>');
  ico('target', '<circle cx="12" cy="12" r="7.300"/><circle cx="12" cy="12" r="1.500" @/><path d="M12 2.500v4M12 17.500v4M2.500 12h4M17.500 12h4"/>');
  ico('eye', '<path d="M2.500 12S6 5.800 12 5.800 21.500 12 21.500 12 18 18.200 12 18.200 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>');
  ico('eyeoff', '<path d="M9.800 6.100A9 9 0 0 1 12 5.800C18 5.800 21.500 12 21.500 12a16 16 0 0 1-2.600 3.200M6 7.900A15.500 15.500 0 0 0 2.500 12S6 18.200 12 18.200a9 9 0 0 0 4-.9"/><path d="M10 10.100a2.800 2.800 0 0 0 3.900 3.900M4 4l16 16"/>');
  ico('chat', '<path d="M4.500 5h15a1.500 1.500 0 0 1 1.500 1.500v8.800a1.500 1.500 0 0 1-1.500 1.500H11l-4.600 3.700v-3.700H4.500A1.500 1.500 0 0 1 3 15.300V6.500A1.500 1.500 0 0 1 4.500 5z"/><path d="M8.200 11h.01M12 11h.01M15.800 11h.01" stroke-width="2.400"/>');
  ico('flag', '<path d="M5.500 21V3.500"/><path d="M5.500 4.500c4-2 6.500 1.800 13 0v9c-6.500 1.800-9-2-13 0"/>');
  ico('sound', '<path d="M3.500 9.500v5h3.800L12 18.700V5.300L7.300 9.500z"/><path d="M15.300 9a4.300 4.300 0 0 1 0 6M18 6.300a8 8 0 0 1 0 11.400"/>');
  ico('mute', '<path d="M3.500 9.500v5h3.800L12 18.700V5.300L7.300 9.500z"/><path d="M16 9.500l5 5M21 9.500l-5 5"/>');
  ico('expand', '<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>');
  ico('shrink', '<path d="M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5"/>');
  ico('info', '<circle cx="12" cy="12" r="8.700"/><path d="M12 11.200v5"/><circle cx="12" cy="7.800" r="1.150" @/>');
  ico('help', '<circle cx="12" cy="12" r="8.700"/><path d="M9.400 9.600a2.700 2.700 0 1 1 3.900 2.500c-.9.500-1.300 1-1.300 2"/><circle cx="12" cy="17" r="1.150" @/>');
  ico('alert', '<path d="M12 3.800 21.300 20H2.700z"/><path d="M12 10v4.300"/><circle cx="12" cy="17.200" r="1.100" @/>');
  ico('logout', '<path d="M13.500 4H6a1.500 1.500 0 0 0-1.500 1.500v13A1.500 1.500 0 0 0 6 20h7.500"/><path d="M10 12h10.500M17 8.200l3.800 3.800-3.800 3.800"/>');
  ico('mail', '<rect x="3" y="5.500" width="18" height="13" rx="2"/><path d="M3.800 7l8.200 6.300L20.200 7"/>');
  ico('key', '<circle cx="8" cy="15.500" r="4.500"/><path d="M11.200 12.300 20 3.500M16 7.500l3 3M13.300 10.200l1.800 1.800"/>');
  ico('crown', '<path d="M4 17.500 2.800 7.200l5.200 4L12 4.500l4 6.700 5.200-4L20 17.500z"/><path d="M4.500 20.500h15"/>');
  ico('robot', '<rect x="4.500" y="8" width="15" height="11" rx="3"/><path d="M12 8V4.700M2.500 12v3.500M21.500 12v3.500M9.500 16h5"/><circle cx="12" cy="3.700" r="1.100" @/><circle cx="9" cy="12.500" r="1.300" @/><circle cx="15" cy="12.500" r="1.300" @/>');
  ico('rack', '<path d="M12 3.200a1.500 1.500 0 0 1 1.300.8l7.600 14.200a1.500 1.500 0 0 1-1.300 2.200H4.400a1.500 1.500 0 0 1-1.300-2.200L10.700 4a1.500 1.500 0 0 1 1.300-.8z"/><circle cx="12" cy="10" r="1.700"/><circle cx="9.900" cy="13.600" r="1.700"/><circle cx="14.100" cy="13.600" r="1.700"/><circle cx="7.800" cy="17.200" r="1.700"/><circle cx="12" cy="17.200" r="1.700"/><circle cx="16.200" cy="17.200" r="1.700"/>');
  ico('hand', '<path d="M8 13V6.300a1.500 1.500 0 0 1 3 0V11M11 11V4.800a1.500 1.500 0 0 1 3 0V11M14 11V6.300a1.500 1.500 0 0 1 3 0V14c0 4-2.300 6.700-6 6.700-2.700 0-4.300-1.200-5.700-3.500L3.700 14.300a1.500 1.500 0 0 1 2.500-1.700L8 14.500"/>');
  ico('gift', '<rect x="3.500" y="8" width="17" height="4" rx="1"/><path d="M5 12v8.500h14V12M12 8v12.500M12 8C8 8 6.800 6.600 7 5.200 7.300 3.200 11 3 12 8zM12 8c4 0 5.200-1.400 5-2.800C16.700 3.200 13 3 12 8z"/>');
  ico('calendar', '<rect x="3.800" y="5" width="16.400" height="15.500" rx="2.200"/><path d="M3.800 9.800h16.400M8.200 3v4M15.800 3v4"/><path d="M8.800 14.800l2.200 2.200 4.200-4.400"/>');
  ico('pencil', '<path d="M4.500 19.500l1-4.200L16.300 4.500a1.600 1.600 0 0 1 2.300 0l.9.900a1.600 1.600 0 0 1 0 2.300L8.700 18.500z"/><path d="M14.300 6.500l3.200 3.200"/>');
  ico('copy', '<rect x="8.500" y="8.500" width="12" height="12" rx="2"/><path d="M15.500 5.500v-.5a1.500 1.500 0 0 0-1.500-1.500H5A1.500 1.500 0 0 0 3.500 5v9A1.500 1.500 0 0 0 5 15.500h.5"/>');
  ico('menu', '<path d="M4 6.500h16M4 12h16M4 17.500h16"/>');
  ico('table', '<rect x="2.800" y="6" width="18.400" height="12" rx="2.600"/><rect x="5.600" y="8.800" width="12.800" height="6.400" rx=".8"/><path d="M12 6v1.200M12 16.800V18"/>');

  I.art = ART.concat(['crate', 'league', 'pack']); I.line = LINE; I.names = I.art.concat(LINE);
  root.CornerPocketIcons = I;
})(typeof window !== 'undefined' ? window : this);
