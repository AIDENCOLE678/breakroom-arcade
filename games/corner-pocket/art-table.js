/*! Corner Pocket art: tables, cloths, balls and cues. Everything is drawn with Canvas 2D from code, no image files.
    window.CornerPocketArt = { paintTable, paintCue, ballTexture, ballColor, clothColors, thumb }   (contract: docs/DESIGN.md)
    Geometry comes from CornerPocketPhysics (millimetres, origin at the top-left cushion nose). All randomness is seeded,
    so repainting the same item always gives the same picture. Light: three overhead lamps, falling from the top left. */
(function () {
  'use strict';
  var P = window.CornerPocketPhysics;
  if (!P) return;
  var PI = Math.PI, TAU = PI * 2, DEG = PI / 180;
  var W = P.W, H = P.H, R = P.R, CUSH = P.CUSH, WOOD = P.WOOD, RAIL = P.RAIL, OW = P.OW, OH = P.OH, KN = P.KN;
  var POCKETS = P.POCKETS, CUSHIONS = P.CUSHIONS, HEAD = P.HEAD, FOOT = P.FOOT;
  var LAMPS = [W * 0.18, W * 0.5, W * 0.82];

  /* ------------------------------------------------------------------ */
  /* Small helpers                                                      */
  /* ------------------------------------------------------------------ */
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function hyp(x, y) { return Math.sqrt(x * x + y * y); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(a, b, v) { var t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function mk(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  var RGB = {};
  function rgb(h) {
    var v = RGB[h]; if (v) return v;
    var s = h.replace('#', ''); if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    return (RGB[h] = [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)]);
  }
  function hex(r, g, b) { return '#' + ((1 << 24) + (clamp(Math.round(r), 0, 255) << 16) + (clamp(Math.round(g), 0, 255) << 8) + clamp(Math.round(b), 0, 255)).toString(16).slice(1); }
  function mix(a, b, t) { var A = rgb(a), B = rgb(b); return hex(lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)); }
  function lite(a, t) { return mix(a, '#ffffff', t); }
  function dark(a, t) { return mix(a, '#000000', t); }
  function rgba(h, a) { var v = rgb(h); return 'rgba(' + v[0] + ',' + v[1] + ',' + v[2] + ',' + (Math.round(a * 1000) / 1000) + ')'; }
  function wht(a) { return 'rgba(255,255,255,' + (Math.round(a * 1000) / 1000) + ')'; }
  function blk(a) { return 'rgba(0,0,0,' + (Math.round(a * 1000) / 1000) + ')'; }

  // gradients from flat stop lists: [0, '#fff', 0.5, '#888', ...]
  function stops(g, s) { for (var i = 0; i < s.length; i += 2) g.addColorStop(s[i], s[i + 1]); return g; }
  function lin(c, x0, y0, x1, y1, s) { return stops(c.createLinearGradient(x0, y0, x1, y1), s); }
  function rad(c, x0, y0, r0, x1, y1, r1, s) { return stops(c.createRadialGradient(x0, y0, r0, x1, y1, r1), s); }
  function cone(c, a, x, y, s) { return c.createConicGradient ? stops(c.createConicGradient(a, x, y), s) : null; }

  function rrect(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.arcTo(x + w, y, x + w, y + r, r);
    c.lineTo(x + w, y + h - r); c.arcTo(x + w, y + h, x + w - r, y + h, r);
    c.lineTo(x + r, y + h); c.arcTo(x, y + h, x, y + h - r, r);
    c.lineTo(x, y + r); c.arcTo(x, y, x + r, y, r); c.closePath();
  }
  function poly(c, a, open) { c.beginPath(); c.moveTo(a[0], a[1]); for (var i = 2; i < a.length; i += 2) c.lineTo(a[i], a[i + 1]); if (!open) c.closePath(); }
  function circ(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, TAU); }
  function disc(c, x, y, r, fill) { circ(c, x, y, r); c.fillStyle = fill; c.fill(); }
  function line(c, x0, y0, x1, y1, st, lw) { c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.strokeStyle = st; if (lw) c.lineWidth = lw; c.stroke(); }
  function star(c, x, y, r0, r1, n, a) { c.beginPath(); for (var i = 0; i < n * 2; i++) { var r = i % 2 ? r1 : r0, t = (a || 0) - PI / 2 + i * PI / n; if (i) c.lineTo(x + Math.cos(t) * r, y + Math.sin(t) * r); else c.moveTo(x + Math.cos(t) * r, y + Math.sin(t) * r); } c.closePath(); }
  function lozenge(c, x, y, a, b) { poly(c, [x - a, y, x, y - b, x + a, y, x, y + b]); }
  // inside bevel for the current path: light from the top left
  function bevel(c, path, w, hi, lo) {
    c.save(); path(); c.clip(); c.lineWidth = w * 2; c.lineJoin = 'round';
    c.save(); c.translate(-w * 0.7, -w * 0.7); path(); c.strokeStyle = lo; c.stroke(); c.restore();
    c.save(); c.translate(w * 0.7, w * 0.7); path(); c.strokeStyle = hi; c.stroke(); c.restore();
    c.restore();
  }

  /* value noise on a 256 lattice (tileable when asked), 2D and 3D */
  var PERM = new Uint8Array(1024), RV = new Float32Array(256);
  (function () {
    var r = rng(4711), i, j, t; for (i = 0; i < 256; i++) { PERM[i] = i; RV[i] = r(); }
    for (i = 255; i > 0; i--) { j = (r() * (i + 1)) | 0; t = PERM[i]; PERM[i] = PERM[j]; PERM[j] = t; }
    for (i = 256; i < 1024; i++) PERM[i] = PERM[i & 255];
  })();
  function n2(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    xi &= 255; yi &= 255; xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf);
    var a = PERM[xi] + yi, b = PERM[xi + 1] + yi;
    var p = RV[PERM[a]], q = RV[PERM[b]], r = RV[PERM[a + 1]], s = RV[PERM[b + 1]];
    p += (q - p) * xf; r += (s - r) * xf; return p + (r - p) * yf;
  }
  // periodic version: px, py are whole numbers of lattice cells (<= 256)
  function n2p(x, y, px, py) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf);
    var x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px, y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
    var a = PERM[x0], b = PERM[x1];
    var p = RV[PERM[a + y0]], q = RV[PERM[b + y0]], r = RV[PERM[a + y1]], s = RV[PERM[b + y1]];
    p += (q - p) * xf; r += (s - r) * xf; return p + (r - p) * yf;
  }
  function fbm(x, y, o) { var v = 0, a = 0.5, t = 0; for (var i = 0; i < o; i++) { v += n2(x, y) * a; t += a; a *= 0.5; x = x * 2.03 + 17.3; y = y * 2.03 + 9.1; } return v / t; }
  function n3(x, y, z) {
    var xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
    xi &= 255; yi &= 255; zi &= 255; xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf); zf = zf * zf * (3 - 2 * zf);
    var A = PERM[xi] + yi, B = PERM[xi + 1] + yi, AA = PERM[A] + zi, AB = PERM[A + 1] + zi, BA = PERM[B] + zi, BB = PERM[B + 1] + zi;
    var a = RV[PERM[AA]], b = RV[PERM[BA]], d = RV[PERM[AB]], e = RV[PERM[BB]], f = RV[PERM[AA + 1]], g = RV[PERM[BA + 1]], h = RV[PERM[AB + 1]], k = RV[PERM[BB + 1]];
    a += (b - a) * xf; d += (e - d) * xf; f += (g - f) * xf; h += (k - h) * xf; a += (d - a) * yf; f += (h - f) * yf; return a + (f - a) * zf;
  }
  function fbm3(x, y, z, o) { var v = 0, a = 0.5, t = 0; for (var i = 0; i < o; i++) { v += n3(x, y, z) * a; t += a; a *= 0.5; x = x * 2.03 + 7.3; y = y * 2.03 + 3.1; z = z * 2.03 + 5.7; } return v / t; }

  // colour lookup table from hex stops, 256 steps
  function lut(cols) {
    var o = new Uint8ClampedArray(768), n = cols.length - 1;
    for (var i = 0; i < 256; i++) { var t = i / 255 * n, k = Math.min(n - 1, t | 0), A = rgb(cols[k]), B = rgb(cols[k + 1]); t -= k; for (var j = 0; j < 3; j++) o[i * 3 + j] = A[j] + (B[j] - A[j]) * t; }
    return o;
  }
  // per-pixel texture: f(x, y, out) writes r,g,b(,a) into out
  function pix(w, h, f) {
    var cv = mk(w, h), c = cv.getContext('2d'), im = c.createImageData(cv.width, cv.height), d = im.data, o = [0, 0, 0, 255], i = 0;
    for (var y = 0; y < cv.height; y++) for (var x = 0; x < cv.width; x++) { f(x, y, o); d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2]; d[i + 3] = o[3]; i += 4; }
    c.putImageData(im, 0, 0); return cv;
  }
  // small cache for materials, thumbs and ball textures (oldest thrown away first)
  function Cache(max) { var m = {}, q = []; return function (key, make) { var v = m[key]; if (v) return v; v = m[key] = make(); q.push(key); if (q.length > max) delete m[q.shift()]; return v; }; }
  var matCache = Cache(48), thumbCache = Cache(140), texCache = Cache(34);

  /* ------------------------------------------------------------------ */
  /* Materials: textures in px, s = px per mm, grain runs along x        */
  /* ------------------------------------------------------------------ */
  // o: cols (dark to light), ring (rings per mm), cath (cathedral arches), warp, fibre, pore, curl [freq, strength], fleck, seed
  function woodTex(key, wmm, hmm, s, o) {
    return matCache('w|' + key + '|' + Math.round(wmm) + '|' + Math.round(hmm) + '|' + s, function () {
      var L = lut(o.cols), sd = (o.seed || 1) * 13.7, ring = o.ring || 0.12, warp = o.warp || 10, cath = o.cath || 0, fib = o.fibre === undefined ? 0.3 : o.fibre, pore = o.pore || 0, cf = o.curl ? o.curl[0] : 0, cs = o.curl ? o.curl[1] : 0, fl = o.fleck || 0, rs = o.rings === undefined ? 0.42 : o.rings, sw = o.swirl || 0;
      return pix(wmm * s, hmm * s, function (x, y, out) {
        var u = x / s, v = y / s, bend = (n2(u * 0.0042 + sd, v * 0.012 + sd) - 0.5) * 2;
        var wv = v + bend * warp;
        if (sw) wv += (fbm(u * 0.012 + sd, v * 0.022 + 5, 3) - 0.5) * sw;
        if (cath) { var dv = (wv - hmm * 0.5) / hmm; wv += cath * (n2(u * 0.0026 + sd * 3, 1.5) - 0.5) * 2 * (1 - Math.min(1, Math.abs(dv) * 2)); }
        var q = wv * ring + n2(u * 0.002 + sd, wv * 0.03) * 2.2, r = q - Math.floor(q);
        var t = r < 0.78 ? r / 0.78 : (1 - r) / 0.22;                      // slow early wood, sharp late-wood line
        var k = 0.62 - rs * t * (0.6 + 0.4 * n2(q * 0.7, sd));
        k += (n2(u * 0.018 + sd, v * 1.9) - 0.5) * fib + (n2(u * 0.006, v * 0.05 + sd * 2) - 0.5) * 0.34;
        if (cs) k += (n2(u * cf + (v + bend * 20) * cf * 0.35 + sd, v * 0.012 + bend) - 0.5) * cs;
        if (pore) { var p = n2(u * 0.045 + sd, v * 2.6 + 31); if (p > 0.7) k -= (p - 0.7) * pore; }
        if (fl) { var f = n2(u * 0.09 + v * 0.05 + sd, v * 0.42 + 63); if (f > 0.74) k += (f - 0.74) * fl; }
        var i3 = (k < 0 ? 0 : k > 1 ? 255 : (k * 255) | 0) * 3;
        out[0] = L[i3]; out[1] = L[i3 + 1]; out[2] = L[i3 + 2];
      });
    });
  }
  // burr: nested swirls and little dark eyes
  function burrTex(key, wmm, hmm, s, cols, seed, f) {
    return matCache('b|' + key + '|' + Math.round(wmm) + '|' + Math.round(hmm) + '|' + s, function () {
      var L = lut(cols), sd = seed * 7.7; f = f || 0.02;
      return pix(wmm * s, hmm * s, function (x, y, out) {
        var u = x / s * f, v = y / s * f, a = fbm(u + sd, v + 3, 2), b = fbm(u + 11 + a * 2.4, v + sd + a * 2, 2);
        var q = (a * 3 + b * 6) * 1.6, r = q - Math.floor(q), k = 0.3 + 0.4 * (r < 0.8 ? 1 - r / 0.8 * 0.7 : 0.3 + (r - 0.8) * 3.5) + (b - 0.5) * 0.7;
        k += (n2(u * 9, v * 9 + 40) - 0.5) * 0.16;
        var e = n2(u * 3.3 + 70, v * 3.3 + sd); if (e > 0.83) k -= (e - 0.83) * 3.4;
        var i3 = (k < 0 ? 0 : k > 1 ? 255 : (k * 255) | 0) * 3; out[0] = L[i3]; out[1] = L[i3 + 1]; out[2] = L[i3 + 2];
      });
    });
  }
  function marbleTex(key, wmm, hmm, s, o) {
    return matCache('m|' + key + '|' + Math.round(wmm) + '|' + Math.round(hmm) + '|' + s, function () {
      var L = lut(o.cols), V = rgb(o.vein), V2 = rgb(o.vein2 || o.vein), sd = (o.seed || 1) * 9.1, f = o.f || 0.011, sharp = o.sharp || 16, sk = o.skew === undefined ? 0.7 : o.skew;
      return pix(wmm * s, hmm * s, function (x, y, out) {
        var u = x / s * f, v = y / s * f, w1 = fbm(u * 1.3 + sd, v * 1.3 + 2, 3), w2 = n2(u * 3.7 + 9, v * 3.7 + sd);
        var a = u * sk + v * 1.25 + w1 * 2.1 + w2 * 0.22, b2 = u * 1.3 - v * 0.8 + w1 * 1.6 - w2 * 0.3, k = 0.08 + w1 * 0.85 + (w2 - 0.5) * 0.26;
        var i3 = (k < 0 ? 0 : k > 1 ? 255 : (k * 255) | 0) * 3, r = a * 0.9 - Math.floor(a * 0.9), p = 1 - Math.min(1, Math.abs(r - 0.5) * sharp), t = b2 * 1.7 - Math.floor(b2 * 1.7), q = 1 - Math.min(1, Math.abs(t - 0.5) * sharp * 1.3), m = n2(u * 1.9 + 60, v * 1.9 + sd);
        p = p * p * (o.vk || 0.8) * smooth(0.25, 0.75, m); q = q * q * (o.vk2 === undefined ? 0.4 : o.vk2) * smooth(0.35, 0.8, 1 - m); if (p > 1) p = 1; p += (1 - Math.min(1, Math.abs(r - 0.5) * sharp * 0.16)) * 0.16 * m; if (p > 1) p = 1;
        for (var j = 0; j < 3; j++) { var b = L[i3 + j]; b += (V[j] - b) * p; b += (V2[j] - b) * q; out[j] = b; }
      });
    });
  }
  // brushed metal: long streaks along x
  function brushTex(key, wmm, hmm, s, cols, seed, str) {
    return matCache('s|' + key + '|' + Math.round(wmm) + '|' + Math.round(hmm) + '|' + s, function () {
      var L = lut(cols), sd = seed * 5.3; str = str || 1;
      return pix(wmm * s, hmm * s, function (x, y, out) {
        var u = x / s, k = 0.5 + (n2(u * 0.006 + sd, y * 0.97) - 0.5) * 0.34 * str + (n2(u * 0.02 + 7, y * 1.9 + sd) - 0.5) * 0.22 * str + (n2(u * 0.0045 + 50, sd) - 0.5) * 0.75;
        var i3 = (k < 0 ? 0 : k > 1 ? 255 : (k * 255) | 0) * 3; out[0] = L[i3]; out[1] = L[i3 + 1]; out[2] = L[i3 + 2];
      });
    });
  }
  // hammered sheet: every blow leaves a shallow dish, lit from the top left
  function hammerTex(key, wmm, hmm, s, o) {
    return matCache('h|' + key + '|' + Math.round(wmm) + '|' + Math.round(hmm) + '|' + s, function () {
      var L = lut(o.cols), cell = o.cell || 15, rnd = rng(o.seed || 5), GX = 64, GY = 64, px = new Float32Array(GX * GY), py = new Float32Array(GX * GY), pat = o.patina ? rgb(o.patina) : null;
      for (var i = 0; i < GX * GY; i++) { px[i] = rnd() * 0.8 + 0.1; py[i] = rnd() * 0.8 + 0.1; }
      return pix(wmm * s, hmm * s, function (x, y, out) {
        var u = x / s / cell, v = y / s / cell, cx = Math.floor(u), cy = Math.floor(v), b = 9, b2 = 9, bx = 0, by = 0, sw = 0;
        for (var j = -1; j <= 1; j++) for (var i = -1; i <= 1; i++) {
          var gx = cx + i, gy = cy + j, id = ((gy & 63) << 6) + (gx & 63), dx = gx + px[id] - u, dy = gy + py[id] - v, d = dx * dx + dy * dy, wt = 1 / (d * d * d + 0.0006); sw += wt; bx += dx * wt; by += dy * wt;
          if (d < b) { b2 = b; b = d; } else if (d < b2) b2 = d;
        }
        bx /= sw; by /= sw; var edge = Math.sqrt(b2) - Math.sqrt(b), k = 0.46 + (bx * 0.8 + by) * 0.5 * (o.depth || 1); // dish: the far wall catches the light
        if (edge < 0.2) k += (0.2 - edge) * 0.55;
        k += (n2(u * 0.4 + 3, v * 0.4) - 0.5) * 0.3 + (n2(u * 6, v * 6) - 0.5) * 0.06;
        var i3 = (k < 0 ? 0 : k > 1 ? 255 : (k * 255) | 0) * 3, r = L[i3], g = L[i3 + 1], bl = L[i3 + 2];
        if (pat) { var p = smooth(0.7, 0.92, n2(u * 0.33 + 40, v * 0.5 + 7) * 0.7 + n2(u * 1.7, v * 1.7 + 20) * 0.3) * 0.6 * (0.6 + k * 0.5); r += (pat[0] - r) * p; g += (pat[1] - g) * p; bl += (pat[2] - bl) * p; }
        out[0] = r; out[1] = g; out[2] = bl;
      });
    });
  }

  // polished metal ramps, dark to light
  var MET = {
    brass: ['#3e2a0c', '#8a6426', '#c99b4b', '#f6dea0', '#fff6da'], gold: ['#5a3a08', '#b07a1c', '#e6b542', '#ffe38a', '#fffbe2'],
    antique: ['#2b1d0c', '#6a4b22', '#9c7538', '#d2b06c', '#f3e2b6'], steel: ['#2c3136', '#6d757c', '#a5adb3', '#dfe5e9', '#ffffff'],
    chrome: ['#1d242b', '#6b7a86', '#b9c7d1', '#f0f6fa', '#ffffff'], rose: ['#54251d', '#a8604f', '#dc9b86', '#ffd6c6', '#fff3ec'],
    copper: ['#3d1508', '#8e3f1c', '#cc6f3a', '#f6ae7a', '#ffe6cf'], titan: ['#23262b', '#4d535b', '#7d858f', '#b9c1ca', '#eef3f8'],
    silver: ['#3b4048', '#8a929c', '#c3cad1', '#f1f4f7', '#ffffff'], gun: ['#0c0f12', '#262c32', '#434b53', '#7d8791', '#cdd6de'],
    black: ['#020304', '#0d0f12', '#1d2126', '#4b525a', '#a3adb7'], ivory: ['#8f7f5c', '#cdbf9b', '#eee4c9', '#fbf6e6', '#ffffff']
  };
  // flat polished surface seen under the lamps: diagonal bands of light and dark
  function sheen(c, x0, y0, x1, y1, m) { m = MET[m] || m; return lin(c, x0, y0, x1, y1, [0, m[3], 0.16, m[2], 0.32, m[4], 0.42, m[2], 0.62, m[1], 0.8, m[2], 0.92, m[3], 1, m[1]]); }
  // turned metal ring: conic highlights, bright towards the light (top left) and a weaker answer opposite
  function turned(c, x, y, m) {
    m = MET[m] || m;
    return cone(c, -0.75 * PI, x, y, [0, m[4], 0.05, m[3], 0.16, m[1], 0.27, m[2], 0.36, m[0], 0.46, m[2], 0.52, m[3], 0.6, m[1], 0.7, m[0], 0.8, m[2], 0.9, m[1], 0.96, m[3], 1, m[4]]) || lin(c, x - 90, y - 90, x + 90, y + 90, [0, m[4], 0.5, m[1], 1, m[2]]);
  }
  function annulus(c, x, y, r0, r1, fill) { c.beginPath(); c.arc(x, y, r1, 0, TAU); c.arc(x, y, r0, 0, TAU, true); c.closePath(); c.fillStyle = fill; c.fill(); }
  // raised ring with a rounded section
  function torus(c, x, y, r0, r1, m) {
    var q = MET[m] || m; annulus(c, x, y, r0, r1, turned(c, x, y, m));
    var w = r1 - r0; annulus(c, x, y, r0, r1, rad(c, x, y, r0, x, y, r1, [0, rgba(q[0], 0.85), 0.22, rgba(q[0], 0.15), 0.45, wht(0.28), 0.62, wht(0.04), 1, rgba(q[0], 0.8)]));
    c.beginPath(); c.arc(x, y, r1 - w * 0.42, -PI * 0.92, -PI * 0.58); c.strokeStyle = wht(0.75); c.lineWidth = Math.max(0.8, w * 0.14); c.lineCap = 'round'; c.stroke(); c.lineCap = 'butt';
  }
  function rivet(c, x, y, r, m) {
    m = MET[m] || m; disc(c, x + r * 0.18, y + r * 0.28, r * 1.12, blk(0.45));
    disc(c, x, y, r, rad(c, x - r * 0.4, y - r * 0.45, r * 0.05, x, y, r, [0, m[4], 0.35, m[3], 0.7, m[1], 1, m[0]]));
  }
  function bolt(c, x, y, r, m, kind, a) {
    m = MET[m] || m; disc(c, x + r * 0.2, y + r * 0.3, r * 1.1, blk(0.4));
    disc(c, x, y, r, lin(c, x - r, y - r, x + r, y + r, [0, m[4], 0.5, m[2], 1, m[0]]));
    disc(c, x, y, r * 0.8, lin(c, x - r, y - r, x + r, y + r, [0, m[1], 0.5, m[2], 1, m[3]]));
    c.save(); c.translate(x, y); c.rotate(a || 0);
    if (kind === 'slot') { c.fillStyle = m[0]; c.fillRect(-r * 0.62, -r * 0.13, r * 1.24, r * 0.26); c.fillStyle = wht(0.35); c.fillRect(-r * 0.62, r * 0.13, r * 1.24, r * 0.08); }
    else { c.beginPath(); for (var i = 0; i < 6; i++) c.lineTo(Math.cos(i * PI / 3) * r * 0.5, Math.sin(i * PI / 3) * r * 0.5); c.closePath(); c.fillStyle = m[0]; c.fill(); }
    c.restore();
  }
  // brilliant-cut stone seen from above
  function gem(c, x, y, r, col, n, a) {
    n = n || 8; a = a || 0; var i, t, t2, Lx = -0.6, Ly = -0.8;
    disc(c, x + r * 0.12, y + r * 0.2, r * 1.06, blk(0.4));
    for (i = 0; i < n; i++) {
      t = a + i * TAU / n; t2 = a + (i + 1) * TAU / n; var tm = (t + t2) / 2, l = Math.cos(tm) * Lx + Math.sin(tm) * Ly;
      poly(c, [x + Math.cos(t) * r, y + Math.sin(t) * r, x + Math.cos(t2) * r, y + Math.sin(t2) * r, x + Math.cos(t2) * r * 0.55, y + Math.sin(t2) * r * 0.55, x + Math.cos(t) * r * 0.55, y + Math.sin(t) * r * 0.55]);
      c.fillStyle = l > 0 ? mix(col, '#ffffff', l * 0.85) : mix(col, '#000000', -l * 0.62); c.fill();
      poly(c, [x, y, x + Math.cos(t) * r * 0.56, y + Math.sin(t) * r * 0.56, x + Math.cos(t2) * r * 0.56, y + Math.sin(t2) * r * 0.56]);
      c.fillStyle = i % 2 ? mix(col, '#ffffff', 0.22 - l * 0.2) : mix(col, '#000000', 0.12 + l * 0.12); c.fill();
    }
    poly(c, [x - r * 0.42, y - r * 0.3, x - r * 0.05, y - r * 0.46, x - r * 0.14, y - r * 0.12]); c.fillStyle = wht(0.9); c.fill();
    disc(c, x + r * 0.26, y + r * 0.3, r * 0.1, wht(0.55));
  }
  // cushion/pearl cabochon
  function pearl(c, x, y, r, tint) {
    disc(c, x, y, r, rad(c, x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r, [0, '#ffffff', 0.45, mix('#f2f4f4', tint || '#cfe0e6', 0.35), 0.8, mix('#c3cfd4', tint || '#cfe0e6', 0.5), 1, '#7f8f96']));
    disc(c, x + r * 0.25, y + r * 0.3, r * 0.4, rgba('#ffd9ec', 0.25));
  }

  /* ------------------------------------------------------------------ */
  /* Cloth                                                              */
  /* ------------------------------------------------------------------ */
  // palettes: hi (under a lamp), mid, lo, edge (shadowed corners), nose (lit cushion edge). fx: optional faint pattern
  function pal(hi, mid, lo, edge, nose) { return { hi: hi, mid: mid, lo: lo, edge: edge, nose: nose }; }
  var CLOTHS = {
    house: { pal: pal('#27c2a8', '#12998a', '#0a6f68', '#064642', '#58e9cf') },
    tournament: { pal: pal('#41b0f0', '#1c88d6', '#115fa9', '#0a3b72', '#82d4ff') },
    racing: { pal: pal('#3cbc68', '#1c984d', '#106c38', '#084222', '#76e59a') },
    burgundy: { pal: pal('#d43d6b', '#ab2351', '#7c143a', '#4a0a22', '#f27096') },
    slate: { pal: pal('#8798b8', '#66779a', '#485675', '#2a344b', '#b6c5e0') },
    plum: { pal: pal('#ab5fd6', '#853fb4', '#5e2987', '#371654', '#d091f3') },
    camel: { pal: pal('#e3b06a', '#c78f49', '#9a6930', '#65431b', '#f7d39e') },
    midnight: { pal: pal('#3f57c4', '#293c9a', '#19276b', '#0c143f', '#7189f2'), fx: fxNight },
    coral: { pal: pal('#ff8d76', '#ee6854', '#bd463b', '#7f2b27', '#ffb6a4') },
    electric: { pal: pal('#8f68ff', '#6b42ee', '#4b29bd', '#2c167b', '#b9a1ff'), fx: fxElectric },
    snow: { pal: pal('#b4c9d6', '#9cb4c3', '#7d96a6', '#5a7180', '#d8e7f0'), fx: fxSnow },
    goldleaf: { pal: pal('#d2a03a', '#b38424', '#8c6416', '#5f420c', '#f2cc68'), fx: fxLeaf }
  };

  function clothTile() { // felt at pixel size: a fine twill plus fuzzy fibre noise, neutral grey so it works on any colour
    return texCache('clothTile', function () {
      var r = rng(77), N = 192;
      return pix(N, N, function (x, y, o) {
        var tw = ((x + y * 2) % 6) / 5 - 0.5, k = (r() - 0.5) * 1.25 + tw * 0.4 + (n2p(x / 3, y / 1.5, 64, 128) - 0.5) * 0.45;
        o[0] = o[1] = o[2] = k > 0 ? 255 : 0; o[3] = Math.min(255, Math.abs(k) * (k > 0 ? 9 : 13));
      });
    });
  }
  function mottle() { // big soft unevenness of a brushed nap
    return texCache('mottle', function () { return pix(256, 128, function (x, y, o) { var k = (n2p(x / 32, y / 16, 8, 8) - 0.5) * 2; o[0] = o[1] = o[2] = k > 0 ? 255 : 0; o[3] = Math.abs(k) * (k > 0 ? 9 : 15); }); });
  }
  function felt(c, x, y, w, h, sc) { // tile drawn 1:1 in device pixels
    c.save(); c.translate(x, y); c.scale(1 / sc, 1 / sc); c.imageSmoothingEnabled = false;
    c.fillStyle = c.createPattern(clothTile(), 'repeat'); c.fillRect(0, 0, w * sc, h * sc); c.restore();
  }
  function fxNight(c, x, y, w, h, sc, rnd) {
    var i, a = w * h; c.save(); c.globalCompositeOperation = 'lighter';
    for (i = 0; i < 9; i++) { var nx = x + rnd() * w, ny = y + rnd() * h, nr = h * (0.18 + rnd() * 0.3); c.fillStyle = rad(c, nx, ny, 0, nx, ny, nr, [0, i % 2 ? 'rgba(80,110,220,0.10)' : 'rgba(140,90,210,0.08)', 1, 'rgba(0,0,0,0)']); c.fillRect(nx - nr, ny - nr, nr * 2, nr * 2); }
    var n = clamp(a / 11000, 20, 300) | 0;
    for (i = 0; i < n; i++) { var r = rnd(), s = r * r * r; disc(c, x + rnd() * w, y + rnd() * h, 0.9 + s * 1.7, 'rgba(205,220,255,' + (0.14 + s * 0.4).toFixed(3) + ')'); }
    c.restore();
  }
  function fxElectric(c, x, y, w, h, sc, rnd) {
    c.save(); c.globalCompositeOperation = 'lighter'; c.lineJoin = 'round';
    function bolt1(px, py, ang, len, lw, al, d) {
      c.beginPath(); c.moveTo(px, py); var a = ang, step = 13, n = len / step, wa = 0;
      for (var i = 0; i < n; i++) { wa = wa * 0.86 + (rnd() - 0.5) * 0.5; a = ang + wa + (rnd() - 0.5) * 1.1; px += Math.cos(a) * step; py += Math.sin(a) * step; c.lineTo(px, py); if (d < 2 && rnd() < 0.07) kids.push([px, py, ang + (rnd() - 0.5) * 1.6, len * 0.4, lw * 0.6, al * 0.75, d + 1]); }
      [[13, 0.12], [7, 0.2], [3, 0.4]].forEach(function (g) { c.strokeStyle = 'rgba(140,96,255,' + (al * g[1]).toFixed(3) + ')'; c.lineWidth = lw * g[0]; c.stroke(); }); c.strokeStyle = 'rgba(205,190,255,' + al.toFixed(3) + ')'; c.lineWidth = lw; c.stroke();
    }
    var kids = [], n = 9, k;
    for (k = 0; k < n; k++) { var top = k % 2, bx = x + w * (k + 0.5) / n; kids.push([bx, top ? y : y + h, (top ? 1 : -1) * PI / 2 + (rnd() - 0.5) * 0.7, h * (0.3 + rnd() * 0.3), 1.5, 0.15, 0]); }
    while (kids.length) { var q = kids.shift(); bolt1.apply(null, q); }
    c.restore();
  }
  function snowflake(c, x, y, r, a) {
    c.save(); c.translate(x, y); c.rotate(a); c.beginPath();
    for (var i = 0; i < 6; i++) { c.rotate(PI / 3); c.moveTo(0, 0); c.lineTo(0, -r); [0.45, 0.7].forEach(function (k) { var b = r * (k > 0.6 ? 0.22 : 0.3); c.moveTo(0, -r * k); c.lineTo(b, -r * k - b * 0.8); c.moveTo(0, -r * k); c.lineTo(-b, -r * k - b * 0.8); }); }
    c.stroke(); c.restore();
  }
  function fxSnow(c, x, y, w, h, sc, rnd) {
    var t = texCache('drift', function () { return pix(200, 100, function (px, py, o) { var k = (fbm(px * 0.035 + 4, py * 0.06 + (n2(px * 0.02, 3)) * 2, 4) - 0.5) * 2; o[0] = o[1] = o[2] = k > 0 ? 255 : 30; o[1] = k > 0 ? 255 : 58; o[2] = k > 0 ? 255 : 84; o[3] = Math.abs(k) * 72; }); });
    c.save(); c.imageSmoothingQuality = 'high'; c.drawImage(t, x, y, w, h);
    c.strokeStyle = wht(0.15); c.lineCap = 'round'; var n = clamp(w * h / 90000, 3, 38) | 0, i;
    for (i = 0; i < n; i++) { var r = 16 + rnd() * 34; c.lineWidth = 1.6 + r * 0.03; snowflake(c, x + ((i + 0.2 + rnd() * 0.6) / n) * w, y + rnd() * h, r, rnd() * PI); }
    n = clamp(w * h / 7000, 20, 480) | 0;
    for (i = 0; i < n; i++) { var s = rnd(); disc(c, x + rnd() * w, y + rnd() * h, 1 + s, wht(0.12 + s * s * 0.45)); }
    c.restore();
  }
  function fxLeaf(c, x, y, w, h, sc, rnd) { // overlapping squares of beaten leaf with fine cracks
    c.save(); var cell = 118, i, j, nx = Math.ceil(w / cell) + 1, ny = Math.ceil(h / cell) + 1, a;
    c.beginPath(); c.rect(x, y, w, h); c.clip();
    for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) {
      var px = x + (i - 0.3) * cell + (rnd() - 0.5) * 12, py = y + (j - 0.3) * cell + (rnd() - 0.5) * 12, q = cell * 1.06, k = rnd();
      a = rnd() * PI; var gx = Math.cos(a) * q * 0.6, gy = Math.sin(a) * q * 0.6, mx = px + q / 2, my = py + q / 2;
      poly(c, [px + rnd() * 6, py + rnd() * 6, px + q - rnd() * 6, py + rnd() * 7, px + q - rnd() * 7, py + q - rnd() * 6, px + rnd() * 7, py + q - rnd() * 7]);
      c.fillStyle = lin(c, mx - gx, my - gy, mx + gx, my + gy, [0, 'rgba(255,240,170,' + (0.03 + k * 0.2).toFixed(3) + ')', 0.5, 'rgba(255,220,120,0.01)', 1, 'rgba(70,40,0,' + (0.04 + (1 - k) * 0.17).toFixed(3) + ')']); c.fill();
      c.strokeStyle = 'rgba(80,48,0,0.10)'; c.lineWidth = 1; c.stroke();
    }
    var n = clamp(w * h / 26000, 8, 130) | 0; c.lineCap = 'round';
    for (i = 0; i < n; i++) { px = x + rnd() * w; py = y + rnd() * h; a = rnd() * TAU; c.beginPath(); c.moveTo(px, py); for (j = 0; j < 5; j++) { a += (rnd() - 0.5) * 1.1; px += Math.cos(a) * 17; py += Math.sin(a) * 17; c.lineTo(px, py); } c.strokeStyle = i % 3 ? 'rgba(255,243,190,0.16)' : 'rgba(70,40,0,0.15)'; c.lineWidth = 0.9 + rnd(); c.stroke(); }
    for (i = 0; i < n * 2; i++) { px = x + rnd() * w; py = y + rnd() * h; a = 2 + rnd() * 5; poly(c, [px, py - a, px + a * 0.8, py, px + a * 0.1, py + a * 0.8, px - a * 0.7, py + a * 0.1]); c.fillStyle = 'rgba(255,246,200,' + (0.1 + rnd() * 0.22).toFixed(3) + ')'; c.fill(); }
    c.restore();
  }
  // patterns that belong to a table's own cloth
  function fxFans(c, x, y, w, h) { // deco scallops, one row along each cushion
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.strokeStyle = 'rgba(240,214,140,0.17)'; c.lineWidth = 2;
    function fan(px, py, r, a0) { for (var k = 1; k <= 3; k++) { c.beginPath(); c.arc(px, py, r * k / 3, a0, a0 + PI); c.stroke(); } for (k = 1; k < 6; k++) { var a = a0 + k * PI / 6; c.beginPath(); c.moveTo(px + Math.cos(a) * r / 3, py + Math.sin(a) * r / 3); c.lineTo(px + Math.cos(a) * r, py + Math.sin(a) * r); c.stroke(); } }
    var n = 16, r = W / n / 2, i, m = 8, r2 = H / m / 2;
    for (i = 0; i < n; i++) { fan((i + 0.5) * W / n, 0, r, 0); fan((i + 0.5) * W / n, H, r, PI); }
    for (i = 0; i < m; i++) { fan(0, (i + 0.5) * H / m, r2, -PI / 2); fan(W, (i + 0.5) * H / m, r2, PI / 2); }
    c.restore();
  }
  function fxCaustic(c, x, y, w, h) {
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.12; water(c, x, y, w, h); c.restore();
  }
  function causticTex() { // light through ripples: the walls between drifting cells, tileable
    return texCache('caustic', function () {
      var N = 440, G = 8, r = rng(31), gx = [], gy = [], i, q = N / G; for (i = 0; i < G * G; i++) { gx[i] = r(); gy[i] = r(); }
      return pix(N, N, function (x, y, o) {
        var wx = x + (n2p(x / 55, y / 55, 8, 8) - 0.5) * 70, wy = y + (n2p(x / 55 + 3.5, y / 55 + 1.5, 8, 8) - 0.5) * 70, u = wx / q, v = wy / q, cx = Math.floor(u), cy = Math.floor(v), a = 9, b = 9;
        for (var j = -1; j <= 1; j++) for (var k = -1; k <= 1; k++) { var id = (((cy + j) % G + G) % G) * G + (((cx + k) % G + G) % G), dx = cx + k + gx[id] - u, dy = cy + j + gy[id] - v, d = dx * dx + dy * dy; if (d < a) { b = a; a = d; } else if (d < b) b = d; }
        var e = Math.sqrt(b) - Math.sqrt(a), l = Math.pow(1 - Math.min(1, e * 1.25), 5) + 0.10 * (1 - Math.min(1, e)); o[0] = 170; o[1] = 246; o[2] = 255; o[3] = Math.min(255, l * 190);
      });
    });
  }
  function water(c, x, y, w, h) { c.save(); c.translate(x, y); c.scale(2.1, 2.1); c.fillStyle = c.createPattern(causticTex(), 'repeat'); c.fillRect(0, 0, w / 2.1, h / 2.1); c.restore(); }
  function fxGrid(col, step, lw) { return function (c, x, y, w, h) { c.save(); c.strokeStyle = col; c.lineWidth = lw || 1.5; c.beginPath(); for (var i = step; i < W; i += step) { c.moveTo(i, y); c.lineTo(i, y + h); } for (i = step; i < H; i += step) { c.moveTo(x, i); c.lineTo(x + w, i); } c.stroke(); c.restore(); }; }
  function fxBorder(col, d, corner) { // printed border line inside the cushions, with scooped corners
    return function (c) {
      c.save(); c.strokeStyle = col; [[d, 3.2], [d + 11, 1.3]].forEach(function (q) {
        var e = q[0], r = corner; c.lineWidth = q[1]; c.beginPath(); c.moveTo(e + r, e); c.lineTo(W - e - r, e); c.arc(W - e, e, r, PI, PI / 2, true); c.lineTo(W - e, H - e - r); c.arc(W - e, H - e, r, -PI / 2, PI, true);
        c.lineTo(e + r, H - e); c.arc(e, H - e, r, 0, -PI / 2, true); c.lineTo(e, e + r); c.arc(e, e, r, PI / 2, 0, true); c.closePath(); c.stroke();
      });
      c.restore();
    };
  }
  function fxDamask(col, step) {
    return function (c, x, y, w, h) {
      c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.fillStyle = col; var row = 0;
      for (var py = 0; py <= H + step; py += step * 0.5, row++) for (var px = (row % 2) * step * 0.5; px <= W + step; px += step) {
        var s = step * 0.17; c.beginPath(); c.moveTo(px, py - s * 1.5); c.bezierCurveTo(px + s * 1.2, py - s * 0.6, px + s * 0.5, py, px, py + s * 1.5); c.bezierCurveTo(px - s * 0.5, py, px - s * 1.2, py - s * 0.6, px, py - s * 1.5); c.fill();
        c.beginPath(); c.arc(px - s * 0.95, py + s * 0.5, s * 0.34, 0, TAU); c.arc(px + s * 0.95, py + s * 0.5, s * 0.34, 0, TAU); c.fill();
      }
      c.restore();
    };
  }

  // the bed: colour, pattern, nap, lamp light. Works on any rectangle so thumbs can use it as well
  function paintBed(c, sc, cl, x, y, w, h, seed) {
    var p = cl.pal, rnd = rng(seed), i;
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
    c.fillStyle = rad(c, W / 2, H / 2, 60, W / 2, H / 2, W * 0.62, [0, mix(p.hi, p.nose, 0.3), 0.3, p.hi, 0.62, mix(p.hi, p.mid, 0.85), 0.88, mix(p.mid, p.lo, 0.75), 1, mix(p.lo, p.edge, 0.35)]); c.fillRect(x, y, w, h);
    c.globalAlpha = 0.3; c.drawImage(mottle(), x, y, w, h); c.globalAlpha = 1;
    if (cl.fx) cl.fx(c, x, y, w, h, sc, rng(seed + 9));
    felt(c, x, y, w, h, sc);
    c.lineCap = 'round';                                              // nap brushed head to foot
    for (i = 0; i < 110; i++) {
      var yy = y + rnd() * h, xx = x + rnd() * w - 100, ll = 120 + rnd() * 460;
      line(c, xx, yy, xx + ll, yy + (rnd() - 0.5) * 3, rnd() < 0.5 ? wht(0.02) : blk(0.028), 1 + rnd() * 2);
    }
    c.lineCap = 'butt';
    var glow = mix(mix(p.hi, p.nose, 0.35), '#fff3d2', 0.16);
    LAMPS.forEach(function (lx) {
      c.save(); c.translate(lx, H / 2); c.scale(1, 1.22);
      c.fillStyle = rad(c, 0, 0, 0, 0, 0, 600, [0, rgba(glow, 0.2), 0.35, rgba(glow, 0.12), 0.7, rgba(glow, 0.04), 1, rgba(glow, 0)]); c.fillRect(-600, -600, 1200, 1200); c.restore();
    });
    c.restore();
  }
  function bedMarks(c) {
    c.fillStyle = wht(0.3); [HEAD, FOOT].forEach(function (s) { circ(c, s.x, s.y, 5); c.fill(); });
    c.fillStyle = wht(0.075); c.fillRect(HEAD.x - 1.2, 0, 2.4, H);
    // cushion shadows: long under the top and left rails, short on the other two
    [[0, 0, 0, 1, 46, 0.5], [0, H, 0, -1, 20, 0.34], [0, 0, 1, 0, 42, 0.46], [W, 0, -1, 0, 20, 0.34]].forEach(function (s) {
      var d = s[4], v = s[2] === 0; c.fillStyle = v ? lin(c, 0, s[1], 0, s[1] + s[3] * d, [0, blk(s[5]), 0.4, blk(s[5] * 0.42), 1, blk(0)]) : lin(c, s[0], 0, s[0] + s[2] * d, 0, [0, blk(s[5]), 0.4, blk(s[5] * 0.42), 1, blk(0)]);
      if (v) c.fillRect(0, s[3] > 0 ? 0 : H - d, W, d); else c.fillRect(s[2] > 0 ? 0 : W - d, 0, d, H);
    });
  }
  function cushionPath(c, pts) {
    c.beginPath(); c.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length - 1; i++) c.arcTo(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, KN);
    c.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
  }
  function paintCushions(c, sc, p, strip) {
    CUSHIONS.forEach(function (pts) {
      var a = pts[1], b = pts[2], dx = b.x - a.x, dy = b.y - a.y, L = hyp(dx, dy), nx = dy / L, ny = -dx / L, lit = nx * -0.5 + ny * -0.8; // back of the cushion facing the light = nose in shade
      var k = lit > 0 ? 0 : 1, bx = Math.min(pts[0].x, pts[1].x, pts[2].x, pts[3].x), by = Math.min(pts[0].y, pts[1].y, pts[2].y, pts[3].y), bw = Math.max(pts[0].x, pts[1].x, pts[2].x, pts[3].x) - bx, bh = Math.max(pts[0].y, pts[1].y, pts[2].y, pts[3].y) - by;
      cushionPath(c, pts); c.closePath();
      c.fillStyle = lin(c, a.x, a.y, a.x + nx * CUSH, a.y + ny * CUSH, [0, k ? lite(p.nose, 0.1) : p.nose, 0.1, k ? p.nose : mix(p.nose, p.mid, 0.5), 0.2, p.mid, 0.62, p.lo, 0.9, p.edge, 1, dark(p.edge, 0.35)]); c.fill();
      c.save(); c.clip(); felt(c, bx, by, bw, bh, sc);
      // the ends dip towards the pockets
      [[a, -1], [b, 1]].forEach(function (e) { var q = e[0], ux = dx / L * e[1], uy = dy / L * e[1]; c.fillStyle = lin(c, q.x + ux * 4, q.y + uy * 4, q.x - ux * 66, q.y - uy * 66, [0, blk(0.42), 0.45, blk(0.13), 1, blk(0)]); c.fillRect(bx - 5, by - 5, bw + 10, bh + 10); });
      if (bw > bh) LAMPS.forEach(function (lx) { c.fillStyle = rad(c, lx, a.y, 10, lx, a.y, 300, [0, wht(0.12), 1, wht(0)]); c.fillRect(lx - 300, by, 600, bh); });
      else { c.fillStyle = rad(c, a.x, H / 2, 10, a.x, H / 2, 420, [0, wht(0.1), 1, wht(0)]); c.fillRect(bx, by, bw, bh); }
      c.restore();
      cushionPath(c, pts); c.strokeStyle = rgba(lite(p.nose, 0.55), k ? 0.62 : 0.42); c.lineWidth = 2; c.stroke();
      var p0 = pts[3], p1 = pts[0]; var ex = p0.x - p1.x, ey = p0.y - p1.y, el = hyp(ex, ey), e0 = Math.abs(p0.x - W / 2) < 90 ? 0 : 17, e1 = Math.abs(p1.x - W / 2) < 90 ? 0 : 17; ex /= el; ey /= el; line(c, p0.x - ex * e0, p0.y - ey * e0, p1.x + ex * e1, p1.y + ey * e1, blk(0.72), 4.4); // stops where the cup begins
      if (!strip) line(c, p0.x + nx * 4, p0.y + ny * 4, p1.x + nx * 4, p1.y + ny * 4, wht(0.16), 1.8);
    });
  }
  function paintStrips(c, m) { // metal feather strip where the rail meets the cushion
    m = MET[m]; CUSHIONS.forEach(function (pts) {
      var p0 = pts[3], p1 = pts[0], dx = pts[2].x - pts[1].x, dy = pts[2].y - pts[1].y, L = hyp(dx, dy), nx = dy / L * 5, ny = -dx / L * 5;
      line(c, p0.x + nx, p0.y + ny, p1.x + nx, p1.y + ny, lin(c, p0.x, p0.y, p1.x, p1.y, [0, m[1], 0.2, m[3], 0.4, m[2], 0.5, m[4], 0.62, m[2], 0.8, m[3], 1, m[1]]), 3.6);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Tables: shared construction                                        */
  /* ------------------------------------------------------------------ */
  // Every table is assembled in the same order: frame, four mitred rails (material + lacquer light), inlays, bed,
  // pocket castings + cups, cushions, sights, top ornaments. A design supplies the painters for those parts.
  // Rail painters work in rail space: x runs along the rail, y from the frame (0) to the cushion (D).
  function outline(c, d) { rrect(c, -RAIL + d, -RAIL + d, OW - d * 2, OH - d * 2, Math.max(6, 70 - d)); }
  function railClip(c) { c.beginPath(); c.rect(-RAIL - 60, -RAIL - 60, OW + 120, OH + 120); c.rect(-CUSH, -CUSH, W + CUSH * 2, H + CUSH * 2); c.clip('evenodd'); }
  function beyondClip(c, p) { var b = p.beyond; poly(c, [b[0].x, b[0].y, b[1].x, b[1].y, b[2].x, b[2].y, b[3].x, b[3].y]); c.clip(); }
  // local pocket space: every corner looks like the top left one, both sides look like the top one
  function loc(c, p) {
    if (p.kind === 'corner') { c.translate(p.dir.x < 0 ? 0 : W, p.dir.y < 0 ? 0 : H); c.scale(p.dir.x < 0 ? 1 : -1, p.dir.y < 0 ? 1 : -1); }
    else { c.translate(W / 2, p.dir.y < 0 ? 0 : H); c.scale(1, p.dir.y < 0 ? 1 : -1); }
  }
  function inLoc(c, p, fn) { c.save(); loc(c, p); fn(); c.restore(); }
  // the hole you see: cup circle joined to the cushion jaws by tangents, so there is never a step or a sliver
  function holeShape(c, p) {
    inLoc(c, p, function () {
      c.beginPath();
      if (p.kind === 'corner') { c.arc(20, 20, p.r, 0, TAU); c.closePath(); [[104, 0, 112, -8, 100, -20, 86, -14], [0, 104, -14, 86, -20, 100, -8, 112]].forEach(function (q) { c.moveTo(q[0], q[1]); c.lineTo(q[2], q[3]); c.lineTo(q[4], q[5]); c.lineTo(q[6], q[7]); c.closePath(); }); } // extra bits run under the rounded cushion noses
      else {
        var cy = -(p.r * p.r - 72 * 72 > 0 ? Math.sqrt(p.r * p.r - 72 * 72) : 0), qx = 81, qy = -CUSH, d = hyp(qx, qy - cy), t = Math.atan2(qy - cy, qx) - Math.acos(Math.min(1, p.r / d));
        c.moveTo(-86, 0); c.lineTo(-86, qy + 14); c.lineTo(-qx, qy); c.arc(0, cy, p.r, PI - t - TAU, t, false); c.lineTo(qx, qy); c.lineTo(86, qy + 14); c.lineTo(86, 0); c.closePath();
      }
    });
  }
  // casting outlines that cover the rail around a pocket. a = reach at the frame, b = reach at the cushion
  function castShape(c, p, style, a, b) {
    var T0 = -RAIL - 4, B0 = -CUSH + 6;
    inLoc(c, p, function () {
      c.beginPath();
      function edge(sgn, swap, back) { // one side, from frame to cushion (or back again)
        var q = [], i, t; function pt(u, v) { u *= sgn; q.push(swap ? [v, u] : [u, v]); }
        if (style === 'cut') { pt(a, T0); pt(a, -RAIL + 34); pt(b, B0 - 26); pt(b, B0); }
        else if (style === 'scoop') { for (i = 0; i <= 14; i++) { t = i / 14; pt(lerp(a, b, t) - Math.sin(t * PI) * (a - b + 34) * 0.42, lerp(T0, B0, t)); } }
        else if (style === 'ogee') { for (i = 0; i <= 18; i++) { t = i / 18; pt(lerp(a, b, t) + Math.sin(t * TAU) * 17, lerp(T0, B0, t)); } }
        else if (style === 'bulge') { for (i = 0; i <= 14; i++) { t = i / 14; pt(lerp(a, b, t) + Math.sin(t * PI) * 24, lerp(T0, B0, t)); } }
        else if (style === 'step') { for (i = 0; i < 4; i++) { pt(lerp(a, b, i / 3), lerp(T0, B0, i / 4)); pt(lerp(a, b, i / 3), lerp(T0, B0, (i + 1) / 4)); } }
        else { pt(a, T0); pt(b, B0); }
        if (back) q.reverse(); q.forEach(function (v) { c.lineTo(v[0], v[1]); });
      }
      if (p.kind === 'corner') { c.moveTo(T0, T0); edge(1, false, false); c.lineTo(b, 60); c.lineTo(60, b); edge(1, true, true); }
      else { edge(-1, false, true); edge(1, false, false); c.lineTo(b, 0); c.lineTo(-b, 0); }
      c.closePath();
    });
  }
  // cast metal/leather cover: shadow on the rail, fill, bevelled edge, then any engraving
  function casting(E, p, style, a, b, fill, o) {
    var c = E.c; o = o || {};
    c.save(); beyondClip(c, p); railClip(c); outline(c, E.bz); c.clip();
    function path() { castShape(c, p, style, a, b); }
    c.save(); c.shadowColor = blk(0.65); c.shadowBlur = 12 * E.sc; c.shadowOffsetX = 2 * E.sc; c.shadowOffsetY = 4 * E.sc; path(); c.fillStyle = o.under || '#111'; c.fill(); c.restore();
    c.save(); path(); c.clip();
    if (typeof fill === 'function') fill(c, p); else { c.fillStyle = fill; c.fillRect(p.x - 420, p.y - 420, 840, 840); }
    c.restore();
    bevel(c, path, o.bw || 2.4, o.hi || wht(0.6), o.lo || blk(0.55));
    path(); c.strokeStyle = o.line || blk(0.7); c.lineWidth = 1.4; c.stroke();
    if (o.inset) { c.save(); path(); c.clip(); castShape(c, p, style, a - o.inset, b - o.inset); c.strokeStyle = o.insetCol || blk(0.35); c.lineWidth = o.insetW || 1.6; c.stroke(); c.restore(); }
    if (o.detail) o.detail(c, p);
    c.restore();
  }
  function polished(m) { return function (c, p) { var s = p.kind === 'corner' ? 190 : 150; c.fillStyle = sheen(c, p.x + p.dir.x * 60 - s, p.y + p.dir.y * 60 - s, p.x + p.dir.x * 60 + s, p.y + p.dir.y * 60 + s, m); c.fillRect(p.x - 420, p.y - 420, 840, 840); }; }
  function ringed(E, p, fn) { var c = E.c; c.save(); beyondClip(c, p); fn(c, p.x, p.y, p.r); c.restore(); }
  function ringShadow(E, p, r) { var c = E.c; c.save(); beyondClip(c, p); railClip(c); disc(c, p.x + 3, p.y + 6, r + 7, rad(c, p.x + 3, p.y + 6, r - 6, p.x + 3, p.y + 6, r + 9, [0, blk(0.6), 0.5, blk(0.3), 1, blk(0)])); c.restore(); }
  // places around the visible part of a pocket ring (angles are measured from the pocket's own direction)
  function around(p, r, angs, fn) { var a0 = Math.atan2(p.dir.y, p.dir.x); angs.forEach(function (a, i) { var t = a0 + a * DEG; fn(p.x + Math.cos(t) * r, p.y + Math.sin(t) * r, t, i); }); }

  function cup(E, p) { // the drop: far wall catches the lamps, the bottom is black, cloth rolls in over the slate
    var c = E.c, k = E.T.cup || {}, inner = k.inner || '#4a3220', r = p.r;
    c.save(); beyondClip(c, p); holeShape(c, p); c.fillStyle = '#020202'; c.fill(); c.save(); holeShape(c, p); c.clip();
    c.fillStyle = rad(c, p.x - r * 0.2, p.y - r * 0.26, r * 0.62, p.x - r * 0.04, p.y - r * 0.05, r * 1.06, [0, rgba(inner, 0), 0.45, rgba(dark(inner, 0.55), 0.55), 0.8, rgba(dark(inner, 0.15), 0.85), 1, rgba(inner, 0.95)]); c.fillRect(p.x - 120, p.y - 120, 240, 240);
    // collar just inside the rim
    annulus(c, p.x, p.y, r * 0.8, r + 8, rad(c, p.x, p.y, r * 0.8, p.x, p.y, r, [0, rgba(inner, 0), 0.35, rgba(dark(inner, 0.45), 0.7), 0.8, rgba(inner, 0.9), 1, rgba(lite(inner, 0.22), 0.95)]));
    if (k.kind === 'net') { // leather net seen from above, fading into the dark
      c.lineWidth = 2.6; for (var d = -1; d <= 1; d += 2) for (var i = 0; i < 20; i++) {
        c.beginPath(); for (var t = 0; t <= 1.001; t += 0.125) { var a = i / 20 * TAU + d * t * 0.72, q = r * (1 - t * 0.62); c.lineTo(p.x + Math.cos(a) * q, p.y + Math.sin(a) * q); }
        c.strokeStyle = rad(c, p.x, p.y, r * 0.4, p.x, p.y, r, [0, rgba(k.net || '#b98a55', 0), 0.55, rgba(k.net || '#b98a55', 0.28), 1, rgba(k.net || '#b98a55', 0.8)]); c.stroke();
      }
    }
    if (k.glow) { c.fillStyle = rad(c, p.x, p.y, r * 0.55, p.x, p.y, r, [0, rgba(k.glow, 0), 0.7, rgba(k.glow, 0.16), 1, rgba(k.glow, 0.6)]); c.fillRect(p.x - 120, p.y - 120, 240, 240); }
    if (k.kind === 'void') { for (i = 0; i < 3; i++) { c.beginPath(); for (t = 0; t < 26; t++) { a = i * TAU / 3 + t * 0.2; q = r * (1 - t * 0.024); c.lineTo(p.x + Math.cos(a) * q, p.y + Math.sin(a) * q); } c.strokeStyle = rgba(['#ffb36b', '#c79bff', '#7fd8ff'][i], 0.4); c.lineWidth = 3; c.stroke(); } c.fillStyle = rad(c, p.x, p.y, r * 0.5, p.x, p.y, r, [0, '#000', 0.4, blk(0.7), 1, blk(0)]); c.fillRect(p.x - 120, p.y - 120, 240, 240); }
    // shade under the rim on the side nearest the light
    c.beginPath(); c.arc(p.x + 5, p.y + 8, r + 6, 0, TAU); c.strokeStyle = blk(0.55); c.lineWidth = 13; c.stroke();
    c.fillStyle = lin(c, p.mx, p.my, p.mx + p.dir.x * 26, p.my + p.dir.y * 26, [0, rgba(E.pal.lo, 0.95), 0.3, rgba(E.pal.edge, 0.8), 0.65, rgba(dark(E.pal.edge, 0.6), 0.45), 1, blk(0)]); c.fillRect(p.x - 160, p.y - 160, 320, 320);
    c.restore(); c.restore();
  }

  function eachRail(E, bz, fn) { // clipped, mitred, in rail space
    var c = E.c, D = RAIL - CUSH - bz, a = -RAIL + bz, L1 = OW - bz * 2, L2 = OH - bz * 2;
    for (var i = 0; i < 4; i++) {
      c.save(); outline(c, bz); c.clip();
      if (i === 0) c.translate(a, a); else if (i === 1) { c.translate(a + L1, a + L2); c.rotate(PI); } else if (i === 2) { c.translate(a, a + L2); c.rotate(-PI / 2); } else { c.translate(a + L1, a); c.rotate(PI / 2); }
      var len = i < 2 ? L1 : L2; poly(c, [-0.6, -0.6, len + 0.6, -0.6, len - D, D + 0.6, D, D + 0.6]); c.clip();
      fn(c, len, D, i, i === 0 || i === 2); c.restore();
    }
  }
  function railLight(c, len, D, i, lit, g) { // lacquer over a softly crowned rail. g = gloss
    if (lit) c.fillStyle = lin(c, 0, 0, 0, D, [0, blk(0.3), 0.05, wht(0.10 * g), 0.13, wht(0.34 * g), 0.2, wht(0.12 * g), 0.42, wht(0.02), 0.72, blk(0.1), 0.92, blk(0.3), 1, blk(0.62)]);
    else c.fillStyle = lin(c, 0, 0, 0, D, [0, blk(0.5), 0.12, blk(0.22), 0.45, blk(0.05), 0.68, wht(0.08 * g), 0.8, wht(0.26 * g), 0.86, wht(0.08 * g), 0.95, blk(0.12), 1, blk(0.5)]);
    c.fillRect(0, 0, len, D);
    var spots = i < 2 ? [len / 2 - W * 0.32, len / 2, len / 2 + W * 0.32] : [len / 2];
    spots.forEach(function (sx) {
      c.save(); c.translate(sx, D * (lit ? 0.3 : 0.66)); c.scale(i < 2 ? 5.4 : 5.8, 0.62);
      c.fillStyle = rad(c, 0, 0, 0, 0, 0, 50, [0, 'rgba(255,246,228,' + (0.42 * g).toFixed(3) + ')', 0.4, 'rgba(255,246,228,' + (0.17 * g).toFixed(3) + ')', 1, 'rgba(255,246,228,0)']); c.fillRect(-50, -50, 100, 100); c.restore();
    });
  }
  function mitres(E, bz, col, w) { var c = E.c, a = -RAIL + bz + 8; [[a, a, 1, 1], [W - a, a, -1, 1], [a, H - a, 1, -1], [W - a, H - a, -1, -1]].forEach(function (s) { var d = -CUSH - a; line(c, s[0], s[1], s[0] + s[2] * d, s[1] + s[3] * d, col || blk(0.6), w || 1.8); line(c, s[0] + 1.6, s[1], s[0] + s[2] * d + 1.6, s[1] + s[3] * d, wht(0.1), 1); }); }
  // Rails are built like the real thing: each long rail is two pieces that meet behind the middle pocket. All six pieces come
  // from one sheet of two planks, so a material is only computed once per size.
  function planks(make) {
    return function (c, len, D, i, E) {
      var t = make(E.ts, E.crop || OH - 20, 240), hh = t.height / 2, cw = t.width / E.ts;
      if (E.crop) { if (i === 0) c.drawImage(t, 0, 0, t.width, hh, 0, 0, cw, D + 1); else if (i === 2) c.drawImage(t, 0, hh, t.width, hh, len - cw, 0, cw, D + 1); return; } // store picture: only the top left corner is in view
      var sw = Math.min(t.width, (i < 2 ? len / 2 : len) * E.ts);
      if (i > 1) { c.drawImage(t, t.width - sw, i === 2 ? 0 : hh, sw, hh, 0, 0, len, D + 1); return; }
      c.drawImage(t, 0, i * hh, sw, hh, 0, 0, len / 2 + 0.5, D + 1); c.drawImage(t, t.width - sw, (1 - i) * hh, sw, hh, len / 2, 0, len / 2, D + 1);
      c.fillStyle = blk(0.55); c.fillRect(len / 2 - 1, 0, 2, D); c.fillStyle = wht(0.14); c.fillRect(len / 2 + 1, 0, 1, D);
    };
  }
  function frame(E, o) { // outer moulding, with the drop shadow on the floor
    var c = E.c, x = -RAIL, y = -RAIL;
    c.save(); c.shadowColor = blk(0.75); c.shadowBlur = 58 * E.sc; c.shadowOffsetX = 6 * E.sc; c.shadowOffsetY = 24 * E.sc; outline(c, 0.5); c.fillStyle = '#060504'; c.fill(); c.restore();
    outline(c, 0); c.fillStyle = typeof o.fill === 'function' ? o.fill(c) : lin(c, x, y, x + OW * 0.35, y + OH, o.fill); c.fill();
    if (o.tex) { c.save(); outline(c, 0); c.clip(); o.tex(c); c.restore(); }
    bevel(c, function () { outline(c, 0.6); }, o.bw || 3, o.hi || wht(0.3), o.lo || blk(0.65));
    outline(c, E.bz); c.strokeStyle = blk(0.85); c.lineWidth = 4; c.stroke();
  }
  function trim(E, d, w, m, edge) { // metal line let into the rails, following the outline
    var c = E.c, q = MET[m] || m; if (edge !== false) { outline(c, d); c.strokeStyle = blk(0.55); c.lineWidth = w + 1.8; c.stroke(); }
    outline(c, d); c.lineWidth = w;
    c.strokeStyle = lin(c, -RAIL, -RAIL, W + RAIL, H + RAIL, [0, q[3], 0.1, q[2], 0.22, q[4], 0.34, q[1], 0.5, q[3], 0.62, q[2], 0.74, q[4], 0.86, q[1], 1, q[3]]); c.stroke();
  }
  function innerTrim(c, len, D, y, w, m) { m = MET[m] || m; c.fillStyle = blk(0.5); c.fillRect(0, y - 0.9, len, w + 1.8); var s = [], n = Math.round(len / 240); for (var i = 0; i <= n; i++) s.push(i / n, m[[3, 1, 4, 2][i % 4]]); c.fillStyle = lin(c, 0, 0, len, 0, s); c.fillRect(0, y, len, w); }
  function goldGrad(c, x0, y0, x1, y1, m) { m = MET[m || 'gold']; return lin(c, x0, y0, x1, y1, [0, m[4], 0.25, m[3], 0.5, m[2], 0.7, m[1], 0.85, m[2], 1, m[3]]); }
  // sight positions in rail space
  function sightXs(i, bz) { var o = RAIL - bz, r = [], k; if (i < 2) { for (k = 1; k < 8; k++) if (k !== 4) r.push(W * k / 8 + o); } else for (k = 1; k < 4; k++) r.push(H * k / 4 + o); return r; }

  // relief stroke: dark offset below, metal on top, thin highlight
  function relief(c, path, w, m, fill) {
    m = MET[m || 'gold']; c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
    c.save(); c.translate(1, 1.7); path(); c.strokeStyle = blk(0.6); c.lineWidth = w + 0.8; c.stroke(); if (fill) { c.fillStyle = blk(0.6); c.fill(); } c.restore();
    path(); c.strokeStyle = m[2]; c.lineWidth = w; c.stroke(); if (fill) { c.fillStyle = m[2]; c.fill(); }
    c.save(); c.translate(-w * 0.12, -w * 0.2); path(); c.strokeStyle = m[4]; c.globalAlpha = 0.75; c.lineWidth = w * 0.36; c.stroke(); c.restore(); c.restore();
  }
  function spiral(c, x, y, r, a0, turns, dir) { var n = Math.ceil(turns * 14); for (var i = 0; i <= n; i++) { var t = i / n, q = r * (1 - t * 0.86), a = a0 + dir * t * turns * TAU, px = x + Math.cos(a) * q, py = y + Math.sin(a) * q; if (i || x === null) c.lineTo(px, py); else c.lineTo(px, py); } }
  // a symmetrical scroll ornament, w wide and h high, centred on x, y
  function flourish(c, x, y, w, h, m, lw) {
    var hw = w / 2;
    relief(c, function () {
      c.beginPath();
      [-1, 1].forEach(function (s) {
        c.moveTo(x, y + h * 0.1); c.bezierCurveTo(x + s * hw * 0.16, y - h * 0.62, x + s * hw * 0.42, y - h * 0.52, x + s * hw * 0.5, y); spiral(c, x + s * hw * 0.36, y + h * 0.02, hw * 0.14, s > 0 ? 0 : PI, 1.25, s);
        c.moveTo(x + s * hw * 0.42, y - h * 0.18); c.bezierCurveTo(x + s * hw * 0.62, y + h * 0.62, x + s * hw * 0.86, y + h * 0.42, x + s * hw * 0.94, y + h * 0.02); spiral(c, x + s * hw * 0.82, y - h * 0.02, hw * 0.12, s > 0 ? 0 : PI, 1.2, -s);
      });
    }, lw || 3, m);
    relief(c, function () {
      c.beginPath(); function leaf(px, py, l, a) { var ca = Math.cos(a), sa = Math.sin(a), b = l * 0.3; c.moveTo(px, py); c.quadraticCurveTo(px + ca * l * 0.5 - sa * b, py + sa * l * 0.5 + ca * b, px + ca * l, py + sa * l); c.quadraticCurveTo(px + ca * l * 0.5 + sa * b, py + sa * l * 0.5 - ca * b, px, py); }
      leaf(x, y + h * 0.12, h * 0.56, -PI / 2); leaf(x, y + h * 0.12, h * 0.46, -PI / 2 - 0.75); leaf(x, y + h * 0.12, h * 0.46, -PI / 2 + 0.75);
      [-1, 1].forEach(function (s) { var a = s > 0 ? 0 : PI; leaf(x + s * hw * 0.94, y, h * 0.36, a - s * 0.9); leaf(x + s * hw * 0.94, y, h * 0.4, a); leaf(x + s * hw * 0.52, y - h * 0.1, h * 0.34, a - s * 0.9); });
    }, 0.6, m, true);
  }
  function texScale(sc) { return sc <= 0.32 ? 0.32 : sc <= 0.46 ? 0.46 : sc <= 0.62 ? 0.62 : 0.85; }

  /* sights */
  function sPearl(m) { return function (c, x, y) { disc(c, x + 1, y + 2, 13, blk(0.4)); disc(c, x, y, 12.5, turned(c, x, y, m)); disc(c, x, y, 10, '#1a120a'); pearl(c, x, y, 9.2); }; }
  function sDiamond(a, b, fillHi, fillLo, edge) { return function (c, x, y, i, horiz) { var p = horiz ? a : b, q = horiz ? b : a; lozenge(c, x + 1, y + 1.8, p + 1, q + 1); c.fillStyle = blk(0.45); c.fill(); lozenge(c, x, y, p, q); c.fillStyle = lin(c, x - p, y - q, x + p, y + q, [0, fillHi, 1, fillLo]); c.fill(); c.strokeStyle = edge; c.lineWidth = 1.8; c.stroke(); }; }

  /* ------------------------------------------------------------------ */
  /* The sixteen tables                                                 */
  /* ------------------------------------------------------------------ */
  var TABLES = {};

  // dark red ribbon-figured mahogany, black lacquer, brass and pearl: the club's own table
  TABLES.mahogany = {
    cloth: CLOTHS.house, cup: { inner: '#5a3820' }, strip: 'brass',
    frame: { fill: [0, '#33201a', 0.4, '#160c08', 1, '#070403'] },
    rail: planks(function (s, w, h) { return woodTex('mahog', w, h, s, { cols: ['#1c0604', '#43140a', '#6e2812', '#93401f', '#b86134'], ring: 0.055, rings: 0.26, warp: 16, fibre: 0.32, pore: 0.75, curl: [0.013, 0.42], seed: 3 }); }),
    gloss: 1, mitre: 1,
    over: function (E) { trim(E, 15, 3.6, 'brass'); trim(E, 25, 1.4, 'brass'); },
    pocket: function (E, p) {
      ringShadow(E, p, p.r + 33);
      ringed(E, p, function (c, x, y, r) { torus(c, x, y, r + 22, r + 33, 'brass'); annulus(c, x, y, r + 9, r + 23, turned(c, x, y, ['#4a3110', '#8d6828', '#b98c3f', '#e3c27c', '#fff0c4'])); torus(c, x, y, r - 1, r + 10, 'brass'); });
      ringed(E, p, function () { around(p, p.r + 16, p.kind === 'corner' ? [-62, 0, 62] : [-52, 0, 52], function (x, y, a) { bolt(E.c, x, y, 5, 'antique', 'slot', a * 2.3 + 0.4); }); });
    },
    sight: sPearl('brass')
  };

  // honest pale oak with arched grain, walnut butterfly keys over the mitres, stitched tan leather pockets
  TABLES.oak = {
    cloth: { pal: pal('#3c8a58', '#2c7247', '#1d5532', '#103821', '#56ab74') }, cup: { inner: '#7a512c', kind: 'net', net: '#d9ab6c' },
    frame: { fill: [0, '#b98548', 0.5, '#8c5f2e', 1, '#5b3a18'], hi: 'rgba(255,232,190,0.55)', tex: function (c) { c.strokeStyle = 'rgba(70,38,10,0.35)'; for (var i = 1; i < 6; i++) { outline(c, i * 2.4); c.lineWidth = 0.7; c.stroke(); } } },
    rail: planks(function (s, w, h) { return woodTex('oak', w, h, s, { cols: ['#7a4c1e', '#ab7434', '#cb9650', '#dfb26c', '#efcd92'], ring: 0.052, rings: 0.5, cath: 150, warp: 6, fibre: 0.26, pore: 1.7, fleck: 0.5, seed: 8 }); }),
    gloss: 0.5, mitre: 1,
    over: function (E) { var c = E.c; outline(c, 27); c.strokeStyle = 'rgba(66,36,12,0.75)'; c.lineWidth = 3; c.stroke(); outline(c, 28.6); c.strokeStyle = 'rgba(255,236,200,0.35)'; c.lineWidth = 1; c.stroke(); },
    pocket: function (E, p) { leatherPad(E, p, 38, ['#4a2a12', '#7d4c24', '#a86c38', '#cf9659'], '#f3dcae'); },
    sight: sDiamond(15, 8.5, '#6b4021', '#2e1809', 'rgba(255,230,185,0.45)')
  };
  function leatherPad(E, p, w, q, thread) {
    ringShadow(E, p, p.r + w);
    ringed(E, p, function (c, x, y, r) {
      annulus(c, x, y, r - 2, r + w, rad(c, x, y, r, x, y, r + w, [0, q[0], 0.14, q[1], 0.45, q[2], 0.6, q[3], 0.78, q[2], 0.94, q[1], 1, q[0]]));
      c.save(); c.beginPath(); c.arc(x, y, r + w, 0, TAU); c.clip(); c.fillStyle = lin(c, x - r - w, y - r - w, x + r + w, y + r + w, [0, wht(0.3), 0.4, wht(0.04), 0.6, blk(0.05), 1, blk(0.45)]); c.fillRect(x - r - w, y - r - w, (r + w) * 2, (r + w) * 2);
      var rnd = rng(55 + p.id); for (var i = 0; i < 260; i++) { var a = rnd() * TAU, d = r + rnd() * w; disc(c, x + Math.cos(a) * d, y + Math.sin(a) * d, 0.8 + rnd() * 1.3, rnd() < 0.5 ? blk(0.12) : wht(0.07)); }
      c.restore();
      [[r + w - 7, 3.2], [r + 8, 2.6]].forEach(function (s) {
        c.save(); c.setLineDash([9, 6]); c.beginPath(); c.arc(x, y + 1.2, s[0], 0, TAU); c.strokeStyle = blk(0.5); c.lineWidth = s[1]; c.stroke(); c.beginPath(); c.arc(x, y, s[0], 0, TAU); c.strokeStyle = thread; c.lineWidth = s[1] * 0.75; c.stroke(); c.restore();
      });
    });
  }

  // brushed steel with panel seams, hex bolts and a ruler engraved along the cushions
  TABLES.steel = {
    cloth: { pal: pal('#4b87a8', '#38708f', '#27536d', '#183748', '#6eaecb') }, cup: { inner: '#59636b' }, strip: 'steel',
    frame: { fill: [0, '#5b646c', 0.45, '#2a3036', 1, '#12161a'], hi: wht(0.45) },
    rail: function (c, len, D, i, E, lit) {
      planks(function (s, w, h) { return brushTex('steel', w, h, s, ['#5b656d', '#818c95', '#9aa5ad', '#b4bec4', '#dde4e8'], 3, 0.55); })(c, len, D, i, E);
      c.fillStyle = blk(0.22); for (var x = 0, k = 0; x < len; x += W / 160, k++) { var h = k % 10 === 0 ? 20 : k % 5 === 0 ? 14 : 8; c.fillRect(x, D - 9 - h, 1.6, h); }
      var xs = sightXs(i, E.bz), j;
      for (j = 0; j < xs.length - 1; j++) { var m = (xs[j] + xs[j + 1]) / 2; if (Math.abs(m - len / 2) < 20 && i < 2) continue; c.fillStyle = blk(0.6); c.fillRect(m - 1.4, 0, 2.8, D); c.fillStyle = wht(0.65); c.fillRect(m + 1.4, 0, 1.4, D); }
    },
    gloss: 0.75, mitre: 1,
    over: function (E) { trim(E, 22, 2, 'gun'); },
    top: function (E) { // bolts beside each seam
      var c = E.c, y = CUSH + WOOD * 0.74, k; [1.5, 2.5, 5.5, 6.5].forEach(function (q) { [-1, 1].forEach(function (s) { bolt(c, W * q / 8 + s * 17, -y, 6.5, 'steel', 'hex', q); bolt(c, W * q / 8 + s * 17, H + y, 6.5, 'steel', 'hex', q + 1); }); });
      for (k = 1.5; k < 3; k++) [-1, 1].forEach(function (s) { bolt(c, -y, H * k / 4 + s * 17, 6.5, 'steel', 'hex', k); bolt(c, W + y, H * k / 4 + s * 17, 6.5, 'steel', 'hex', k + 1); });
    },
    pocket: function (E, p) {
      var side = p.kind !== 'corner';
      casting(E, p, 'cut', side ? 118 : 158, side ? 146 : 176, polished(['#2a3036', '#5b646c', '#8b959d', '#c9d1d7', '#ffffff']), { bw: 3, hi: wht(0.85), detail: function (c) { inLoc(c, p, function () { (side ? [[-104, -138], [104, -138]] : [[128, -138], [-138, 128], [-126, -126]]).forEach(function (q) { bolt(c, q[0], q[1], 10, 'steel', 'hex', 0.3); }); }); } });
      ringed(E, p, function (c, x, y, r) { torus(c, x, y, r - 1, r + 13, 'chrome'); annulus(c, x, y, r + 13, r + 16, blk(0.6)); });
    },
    sight: function (c, x, y) { disc(c, x + 1, y + 2, 13, blk(0.4)); disc(c, x, y, 12, turned(c, x, y, 'steel')); disc(c, x, y, 7.5, '#14181c'); disc(c, x, y, 5, '#39c8ff'); disc(c, x - 1.5, y - 1.6, 1.8, '#e6fbff'); }
  };

  // dark walnut, swirling figure, twin maple stringing, scooped antique brass
  TABLES.walnut = {
    cloth: CLOTHS.camel, cup: { inner: '#4c3520' }, strip: 'antique',
    frame: { fill: [0, '#4c3324', 0.5, '#24160e', 1, '#0e0805'] },
    rail: planks(function (s, w, h) { return woodTex('walnut', w, h, s, { cols: ['#120a06', '#2c1a10', '#4a2f1e', '#6c4a31', '#8f6a4a'], ring: 0.075, rings: 0.5, warp: 14, swirl: 62, fibre: 0.32, pore: 1.6, curl: [0.02, 0.24], seed: 12 }); }),
    gloss: 0.85, mitre: 1,
    over: function (E) { var c = E.c; [[31, 5, '#e9c88d'], [31, 1.6, '#26150b'], [41, 1.8, '#d9b271']].forEach(function (q) { outline(c, q[0]); c.strokeStyle = q[2]; c.lineWidth = q[1]; c.stroke(); }); eachRail(E, E.bz, function (cc, len, D) { cc.fillStyle = '#d9b271'; cc.fillRect(0, D - 17, len, 1.8); }); },
    pocket: function (E, p) {
      var side = p.kind !== 'corner'; casting(E, p, 'scoop', side ? 142 : 176, side ? 118 : 150, polished('antique'), { hi: 'rgba(255,240,200,0.75)', inset: 9, insetCol: 'rgba(40,24,6,0.7)' });
      ringed(E, p, function (c, x, y, r) { torus(c, x, y, r - 1, r + 13, 'antique'); });
    },
    sight: function (c, x, y, i, hz) { var d = sDiamond(9, 6.5, '#fffbe9', '#cbb98e', '#2a190d'), s = hz ? [1, 0] : [0, 1]; sDiamond(12, 8.5, '#fffdf2', '#d8c79d', '#2a190d')(c, x, y, i, hz); d(c, x - s[0] * 24, y - s[1] * 24, i, hz); d(c, x + s[0] * 24, y + s[1] * 24, i, hz); }
  };

  // white lacquer that is also the office whiteboard: magnets for sights, half-rubbed-out shot plans in the gloss
  TABLES.whiteboard = {
    cloth: { pal: pal('#2fa3c9', '#1f88ad', '#146684', '#0b4358', '#63cbe8'), fx: fxGrid('rgba(255,255,255,0.045)', W / 32) }, cup: { inner: '#4d5a63' }, strip: 'chrome',
    frame: { fill: [0, '#e9eef1', 0.5, '#a9b4bb', 1, '#69747c'], hi: wht(0.95), lo: 'rgba(30,42,50,0.6)' },
    rail: function (c, len, D, i, E, lit) {
      c.fillStyle = lin(c, 0, 0, 0, D, lit ? [0, '#ffffff', 0.5, '#f4f7f8', 1, '#dce3e7'] : [0, '#d9e0e4', 0.5, '#eff3f5', 1, '#fbfcfd']); c.fillRect(0, 0, len, D);
      var r = rng(90 + i), cols = ['#2563c9', '#d43b3b', '#1f9d63', '#33414c'], xs = sightXs(i, E.bz); c.lineCap = 'round'; c.lineJoin = 'round';
      for (var k = 0; k < xs.length - 1; k++) { // faint marker: aim lines, balls, arrows, crosses
        var x0 = xs[k] + 40, x1 = xs[k + 1] - 40; if (x1 - x0 > 400) continue; var col = cols[(k + i) % 4], y0 = D * 0.7, y1 = D * 0.34; c.strokeStyle = rgba(col, 0.36); c.lineWidth = 3;
        circ(c, x0 + 10, y0, 11); c.stroke(); c.setLineDash([12, 10]); line(c, x0 + 26, y0 - 6, (x0 + x1) / 2, y1 - 4, rgba(col, 0.32), 3); line(c, (x0 + x1) / 2, y1 - 4, x1 - 24, y0 - 2, rgba(col, 0.32), 3); c.setLineDash([]);
        poly(c, [x1 - 32, y0 - 20, x1 - 16, y0, x1 - 42, y0 + 4], true); c.stroke(); c.strokeStyle = rgba(cols[(k + i + 1) % 4], 0.34); if (k % 2) { line(c, x1 - 6, y0 - 12, x1 + 12, y0 + 6, c.strokeStyle, 3); line(c, x1 + 12, y0 - 12, x1 - 6, y0 + 6, c.strokeStyle, 3); } else { circ(c, x1 + 2, y0 - 2, 11); c.stroke(); }
      }
      c.lineCap = 'butt';
    },
    gloss: 0.9, soft: 0.45, mitre: 'rgba(80,96,106,0.5)',
    over: function (E) { trim(E, 16, 3, 'chrome'); eachRail(E, E.bz, function (c, len, D) { c.fillStyle = '#1fa7c6'; c.fillRect(0, D - 15, len, 4); }); },
    pocket: function (E, p) { ringShadow(E, p, p.r + 27); ringed(E, p, function (c, x, y, r) { annulus(c, x, y, r + 12, r + 27, turned(c, x, y, ['#aeb9c0', '#d5dde2', '#eef3f5', '#ffffff', '#ffffff'])); annulus(c, x, y, r + 25.4, r + 27, blk(0.35)); torus(c, x, y, r - 1, r + 12, 'chrome'); }); },
    sight: function (c, x, y, i) { var q = ['#e2433f', '#2e74d8', '#f2b21c', '#1fa971', '#8d55c9', '#26323b'][i % 6]; disc(c, x + 2.5, y + 4.5, 14.5, 'rgba(20,34,44,0.35)'); disc(c, x, y, 14, lin(c, x - 14, y - 14, x + 14, y + 14, [0, lite(q, 0.35), 0.5, q, 1, dark(q, 0.42)])); disc(c, x, y, 9.5, lin(c, x - 9, y - 9, x + 9, y + 9, [0, dark(q, 0.12), 1, lite(q, 0.25)])); c.beginPath(); c.arc(x, y, 11.6, -PI * 0.95, -PI * 0.5); c.strokeStyle = wht(0.7); c.lineWidth = 2; c.stroke(); }
  };

  // hand-hammered copper, riveted seams, a breath of verdigris
  TABLES.copper = {
    cloth: { pal: pal('#5f7a45', '#4c6535', '#384c26', '#222f15', '#7f9d60') }, cup: { inner: '#7a3a1c' }, strip: 'copper',
    frame: { fill: [0, '#a9583a', 0.4, '#66301a', 1, '#260f07'], hi: 'rgba(255,205,170,0.6)' },
    rail: planks(function (s, w, h) { return hammerTex('copper', w, h, s, { cols: ['#3b1307', '#7d3517', '#b55a2b', '#dc8a52', '#f8bd8b', '#fff0de'], cell: 27, depth: 0.95, seed: 6, patina: '#3f8f7c' }); }),
    gloss: 0.55, mitre: 1,
    over: function (E) { // raised riveted strap round the outside
      var c = E.c; outline(c, 25); c.strokeStyle = blk(0.5); c.lineWidth = 24; c.stroke(); outline(c, 24); c.strokeStyle = lin(c, -RAIL, -RAIL, W + RAIL, H + RAIL, [0, '#f0a878', 0.2, '#a85428', 0.45, '#e79a66', 0.7, '#8c401c', 1, '#d08050']); c.lineWidth = 20; c.stroke(); outline(c, 15.5); c.strokeStyle = 'rgba(255,220,195,0.6)'; c.lineWidth = 1.6; c.stroke(); outline(c, 34); c.strokeStyle = blk(0.4); c.lineWidth = 1.6; c.stroke();
      var e = RAIL - 24, i, n = 34, m = 18; for (i = 1; i < n; i++) { var x = -e + 40 + i * (W + 2 * e - 80) / n; rivet(c, x, -e, 5.2, 'copper'); rivet(c, x, H + e, 5.2, 'copper'); } for (i = 1; i < m; i++) { var y = -e + 40 + i * (H + 2 * e - 80) / m; rivet(c, -e, y, 5.2, 'copper'); rivet(c, W + e, y, 5.2, 'copper'); }
    },
    pocket: function (E, p) {
      ringShadow(E, p, p.r + 36);
      ringed(E, p, function (c, x, y, r) { annulus(c, x, y, r + 11, r + 36, turned(c, x, y, ['#5e2610', '#a1512a', '#cb7a48', '#f3b78c', '#ffe4d0'])); annulus(c, x, y, r + 33.5, r + 36, blk(0.45)); annulus(c, x, y, r + 11, r + 14, 'rgba(74,167,140,0.55)'); torus(c, x, y, r - 1, r + 12, ['#4d1c0a', '#a14c22', '#d97f48', '#ffc59c', '#fff2e6']); around(p, r + 24, p.kind === 'corner' ? [-84, -56, -28, 0, 28, 56, 84] : [-70, -42, -14, 14, 42, 70], function (a, b) { rivet(c, a, b, 5, 'copper'); }); });
    },
    sight: function (c, x, y) { disc(c, x + 1, y + 2.5, 15, blk(0.45)); disc(c, x, y, 14, turned(c, x, y, 'copper')); disc(c, x, y, 9.6, '#103d38'); disc(c, x, y, 9, rad(c, x - 3, y - 4, 0.5, x, y, 9, [0, '#d6fff4', 0.35, '#5fd6bd', 0.8, '#1f8b78', 1, '#0f5a4e'])); }
  };

  // ebony with a run of piano keys along the frame, ivory everywhere else
  TABLES.ebony = {
    cloth: CLOTHS.burgundy, cup: { inner: '#3a3431' }, strip: 'ivory',
    frame: { fill: [0, '#2b2725', 0.4, '#0e0c0b', 1, '#030303'], hi: wht(0.35) },
    rail: function (c, len, D, i, E) {
      planks(function (s, w, h) { return woodTex('ebony', w, h, s, { cols: ['#050404', '#100d0c', '#1c1715', '#2f2622', '#4b3d35'], ring: 0.09, rings: 0.4, warp: 9, fibre: 0.42, pore: 1, seed: 21 }); })(c, len, D, i, E);
      var kw = len / Math.round(len / 25), h0 = 9, h1 = 43, n = Math.round(len / kw), k; c.fillStyle = '#000'; c.fillRect(0, h0 - 3, len, h1 - h0 + 6);
      for (k = 0; k < n; k++) { c.fillStyle = lin(c, 0, h0, 0, h1, [0, '#cfc6ae', 0.12, '#fbf7ea', 0.8, '#efe8d3', 1, '#b7ac90']); c.fillRect(k * kw + 0.8, h0, kw - 1.6, h1 - h0); }
      for (k = 0; k < n; k++) if ([0, 1, 3, 4, 5].indexOf(k % 7) >= 0) { var x = (k + 1) * kw; c.fillStyle = blk(0.35); c.fillRect(x - 6, h0, 16, 22); c.fillStyle = '#0a0909'; c.fillRect(x - 7.5, h0 - 2, 15, 22); c.fillStyle = lin(c, x - 7, 0, x + 7, 0, [0, wht(0.35), 0.3, wht(0.08), 1, wht(0)]); c.fillRect(x - 5.5, h0 - 1, 9, 17); }
      c.fillStyle = '#e9dfc6'; c.fillRect(0, D - 16, len, 2.2);
    },
    gloss: 0.9, soft: 0.8, mitre: 1,
    pocket: function (E, p) { ringShadow(E, p, p.r + 34); ringed(E, p, function (c, x, y, r) { annulus(c, x, y, r + 8, r + 34, '#0b0a0a'); annulus(c, x, y, r + 26, r + 33, turned(c, x, y, 'ivory')); for (var k = 0; k < 40; k++) { c.beginPath(); c.arc(x, y, r + 24, k * TAU / 40, (k + 0.5) * TAU / 40); c.arc(x, y, r + 13, (k + 0.5) * TAU / 40, k * TAU / 40, true); c.closePath(); c.fillStyle = '#e8dfc8'; c.fill(); } torus(c, x, y, r - 1, r + 11, 'ivory'); }); },
    sight: sDiamond(17, 8, '#ffffff', '#cfc3a2', '#000')
  };

  // black lacquer and gold leaf: sunbursts behind every pocket, speed lines between the sights
  TABLES.deco = {
    cloth: { pal: pal('#1f7d86', '#15656e', '#0d4951', '#072f35', '#3ba3ab'), fx: fxFans }, cup: { inner: '#5c4318' }, strip: 'gold',
    frame: { fill: [0, '#f0cf7e', 0.2, '#a97a24', 0.45, '#e2b955', 0.7, '#7f5815', 1, '#c79a3c'], hi: 'rgba(255,250,220,0.8)' },
    rail: function (c, len, D, i, E) {
      c.fillStyle = '#0c0d10'; c.fillRect(0, 0, len, D);
      function burst(x, y, r0, r1, a0, a1, n, m) { for (var k = 0; k < n; k++) { var t = a0 + (a1 - a0) * (k + 0.5) / n, d = (a1 - a0) / n * 0.27; poly(c, [x + Math.cos(t - d * 0.5) * r0, y + Math.sin(t - d * 0.5) * r0, x + Math.cos(t - d) * r1, y + Math.sin(t - d) * r1, x + Math.cos(t + d) * r1, y + Math.sin(t + d) * r1, x + Math.cos(t + d * 0.5) * r0, y + Math.sin(t + d * 0.5) * r0]); c.fillStyle = m; c.fill(); } }
      var g = lin(c, 0, 0, len, D * 3, [0, '#fff0bd', 0.12, '#cf9f42', 0.25, '#ffe59c', 0.4, '#a97a26', 0.55, '#ffe9aa', 0.7, '#b88730', 0.85, '#fff0bd', 1, '#b98a34']);
      c.save(); c.beginPath(); c.rect(0, 10, len, D - 26); c.clip();
      var xs = sightXs(i, E.bz), m0 = (xs[0] + xs[1]) / 2; // sunburst panels round the pockets, plain lacquer with speed lines between
      function panel(a, b, x, y, n) { c.save(); c.beginPath(); c.rect(a, 0, b - a, D); c.clip(); burst(x, y, 60, 900, -PI, 0, n, g); c.restore(); [[a, 4], [a - 10, 2], [b, 4], [b + 10, 2]].forEach(function (q) { c.fillStyle = g; c.fillRect(q[0] - q[1] / 2, 0, q[1], D); }); }
      panel(-20, m0, 188, D + 70, 61); panel(len - m0, len + 20, len - 188, D + 70, 61);
      if (i < 2) { var m1 = (xs[1] + xs[2]) / 2; panel(m1, len - m1, len / 2, D + 46, 71); }
      (i < 2 ? [[m0, m1], [len - m1, len - m0]] : [[m0, len - m0]]).forEach(function (q) { c.fillStyle = g; for (var k = 0; k < 4; k++) c.fillRect(q[0] + 12, 26 + k * 13, q[1] - q[0] - 24, k === 0 ? 3.4 : 2.4 - k * 0.3); });
      c.restore();
      sightXs(i, E.bz).forEach(function (x) { // jade and gold fan over each sight
        c.save(); c.beginPath(); c.rect(x - 82, 10, 164, D - 26); c.clip(); c.fillStyle = '#0c0d10'; c.beginPath(); c.arc(x, D - 12, 84, 0, TAU); c.fill();
        [[80, g, 3.5], [70, '#2aa39a', 7], [58, g, 2.5]].forEach(function (q) { c.beginPath(); c.arc(x, D - 14, q[0], PI, TAU); c.strokeStyle = q[1]; c.lineWidth = q[2]; c.stroke(); }); burst(x, D - 14, 24, 52, -PI, 0, 11, g); c.restore();
      });
      c.fillStyle = g; c.fillRect(0, 7, len, 3.4); c.fillRect(0, D - 16, len, 3.4); c.fillRect(0, D - 9, len, 1.6);
    },
    gloss: 0.8, soft: 0.75,
    pocket: function (E, p) {
      var side = p.kind !== 'corner'; casting(E, p, 'step', side ? 92 : 104, side ? 134 : 166, polished('gold'), { hi: 'rgba(255,252,225,0.9)' });
      ringed(E, p, function (c, x, y, r) { annulus(c, x, y, r + 9, r + 19, '#0c0d10'); for (var k = 0; k < 48; k++) { c.beginPath(); c.arc(x, y, r + 17.5, k * TAU / 48, (k + 0.45) * TAU / 48); c.arc(x, y, r + 11, (k + 0.45) * TAU / 48, k * TAU / 48, true); c.closePath(); c.fillStyle = '#e6bd62'; c.fill(); } torus(c, x, y, r - 1, r + 10, 'gold'); });
    },
    sight: function (c, x, y, i, hz) { c.save(); c.translate(x, y); if (!hz) c.rotate(PI / 2); [[0, 28], [-10, 18], [10, 18]].forEach(function (q) { c.fillStyle = blk(0.5); c.fillRect(q[0] - 2.6 + 1, -q[1] / 2 + 1.6, 6, q[1]); c.fillStyle = lin(c, 0, -q[1] / 2, 0, q[1] / 2, [0, '#fff6d2', 0.5, '#e8bd58', 1, '#a87820']); c.fillRect(q[0] - 3, -q[1] / 2, 6, q[1]); }); c.restore(); }
  };

  // book-matched green marble slabs in a gold mount
  TABLES.marble = {
    cloth: { pal: pal('#5d6a70', '#4a565c', '#353f45', '#20282c', '#80929a') }, cup: { inner: '#5f4a1c' }, strip: 'gold',
    frame: { fill: [0, '#ffe9a6', 0.15, '#c8922e', 0.4, '#f3cf74', 0.65, '#8b5f14', 1, '#d9aa48'], hi: 'rgba(255,252,230,0.85)' },
    rail: function (c, len, D, i, E) {
      planks(function (s, w, h) { return marbleTex('verde', w, h, s, { cols: ['#021a12', '#07301f', '#0e4a31', '#1b6a48', '#3a8f68'], vein: '#eaf7e8', vein2: '#dcb95f', f: 0.0088, seed: 5, sharp: 17, vk: 0.95, vk2: 0.85 }); })(c, len, D, i, E);
      var xs = sightXs(i, E.bz); for (var k = 0; k < xs.length - 1; k++) { var m = (xs[k] + xs[k + 1]) / 2; if (xs[k + 1] - xs[k] > 400) continue; c.fillStyle = blk(0.5); c.fillRect(m - 1.2, 0, 2.4, D); c.fillStyle = '#e0b551'; c.fillRect(m - 0.7, 0, 1.8, D); }
    },
    gloss: 1.15, mitre: '#d6a945',
    over: function (E) { trim(E, 24, 3, 'gold'); eachRail(E, E.bz, function (c, len, D) { innerTrim(c, len, D, D - 15, 3, 'gold'); }); },
    pocket: function (E, p) { ringShadow(E, p, p.r + 37); ringed(E, p, function (c, x, y, r) { torus(c, x, y, r + 24, r + 37, 'gold'); annulus(c, x, y, r + 11, r + 25, '#0b3b27'); c.save(); c.beginPath(); c.arc(x, y, r + 25, 0, TAU); c.arc(x, y, r + 11, 0, TAU, true); c.clip(); c.drawImage(marbleTex('verde2', 260, 260, 0.6, { cols: ['#042317', '#0c4530', '#1b6a48', '#3f9a72'], vein: '#f2fbee', vein2: '#e6c56e', f: 0.02, seed: 9, sharp: 13, vk: 1 }), x - 130, y - 130, 260, 260); c.restore(); torus(c, x, y, r - 1, r + 12, 'gold'); }); },
    sight: function (c, x, y) { disc(c, x + 1, y + 2.5, 14, blk(0.5)); torus(c, x, y, 9, 14, 'gold'); disc(c, x, y, 9.4, '#0a2c1e'); star(c, x, y, 9, 3, 4); c.fillStyle = lin(c, x - 8, y - 8, x + 8, y + 8, [0, '#fff8d8', 1, '#cf9a34']); c.fill(); }
  };

  // matt black rails lit by real tubes: magenta round the outside, cyan along the cushions
  TABLES['neon-frame'] = {
    cloth: { pal: pal('#4a379f', '#392a83', '#271c60', '#160f3b', '#6d55d6'), fx: fxGrid('rgba(120,230,255,0.05)', W / 20, 2) }, cup: { inner: '#2a1450', glow: '#ff3fd0' },
    frame: { fill: [0, '#2c2d3a', 0.4, '#101118', 1, '#050508'], hi: 'rgba(190,200,255,0.35)' },
    rail: function (c, len, D, i) {
      c.fillStyle = lin(c, 0, 0, 0, D, [0, '#181924', 0.5, '#12121b', 1, '#0b0b12']); c.fillRect(0, 0, len, D); c.strokeStyle = 'rgba(150,160,220,0.09)'; c.lineWidth = 1.4; // honeycomb panels
      var s = 17, hx = s * 1.5, hy = s * 0.866; c.beginPath(); for (var a = 0, k = 0; a < len + s; a += hx, k++) for (var b = (k % 2) * hy; b < D + s; b += hy * 2) for (var q = 0; q < 3; q++) { var t = q * PI / 3; c.moveTo(a + Math.cos(t) * s, b + Math.sin(t) * s); c.lineTo(a + Math.cos(t + PI / 3) * s, b + Math.sin(t + PI / 3) * s); } c.stroke();
    },
    gloss: 0.35,
    over: function (E) { var c = E.c; tube(E, function () { outline(c, 32); }, '#ff2fc8', 7); },
    pocket: function (E, p) {
      ringShadow(E, p, p.r + 30); ringed(E, p, function (c, x, y, r) { annulus(c, x, y, r - 1, r + 30, turned(c, x, y, ['#07070c', '#191a25', '#262838', '#3f4258', '#6d7190'])); annulus(c, x, y, r + 28, r + 30, blk(0.6)); });
      E.c.save(); beyondClip(E.c, p); tube(E, function () { circ(E.c, p.x, p.y, p.r + 15); }, p.kind === 'corner' ? '#2fe6ff' : '#ffe14a', 7); E.c.restore();
    },
    top: function (E) { // cyan tubes between the pocket rings, with their electrodes
      var c = E.c, y = CUSH + 19, a = 158, b = W / 2 - 134; function seg(x0, y0, x1, y1) { tube(E, function () { c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); }, '#2fe6ff', 6.5); [[x0, y0], [x1, y1]].forEach(function (q) { disc(c, q[0], q[1], 8.5, '#0a0a10'); disc(c, q[0], q[1], 7, lin(c, q[0] - 6, q[1] - 6, q[0] + 6, q[1] + 6, [0, '#c9d2e8', 1, '#3b3f55'])); }); }
      [-y, H + y].forEach(function (v) { seg(a, v, b, v); seg(W - b, v, W - a, v); }); [-y, W + y].forEach(function (v) { seg(v, a, v, H - a); });
    },
    sight: function (c, x, y, i, hz) { c.save(); c.translate(x, y); if (!hz) c.rotate(PI / 2); c.fillStyle = rad(c, 0, 0, 2, 0, 0, 34, [0, 'rgba(255,225,74,0.5)', 1, 'rgba(255,225,74,0)']); c.fillRect(-34, -34, 68, 68); rrect(c, -15, -6, 30, 12, 6); c.fillStyle = '#050508'; c.fill(); rrect(c, -12.5, -3.8, 25, 7.6, 3.8); c.fillStyle = '#ffe14a'; c.fill(); rrect(c, -10, -1.8, 20, 3.2, 1.6); c.fillStyle = '#fffde2'; c.fill(); c.restore(); }
  };
  function tube(E, path, col, w) {
    var c = E.c; c.save(); c.lineCap = 'round'; c.save(); c.translate(3, 7); path(); c.strokeStyle = blk(0.55); c.lineWidth = w; c.stroke(); c.restore();
    c.globalCompositeOperation = 'lighter'; for (var g = 14; g > 0; g--) { path(); c.strokeStyle = rgba(col, 0.012 + 0.05 * Math.pow(1 - g / 14, 2)); c.lineWidth = w * (1.2 + g * g * 0.055 + g * 0.18); c.stroke(); }
    c.globalCompositeOperation = 'source-over'; path(); c.strokeStyle = mix(col, '#ffffff', 0.12); c.lineWidth = w; c.stroke(); path(); c.strokeStyle = mix(col, '#ffffff', 0.86); c.lineWidth = w * 0.42; c.stroke(); c.restore();
  }

  // twill carbon under clear coat, titanium castings, one red line
  TABLES.carbon = {
    cloth: { pal: pal('#b83140', '#9b2432', '#751824', '#4b0d16', '#e05a68') }, cup: { inner: '#3b4148' }, strip: 'titan',
    frame: { fill: [0, '#59616a', 0.45, '#2b3036', 1, '#101316'], hi: wht(0.5) },
    rail: function (c, len, D, i, E) { c.save(); c.scale(1 / E.ts, 1 / E.ts); c.fillStyle = c.createPattern(twill(E.ts), 'repeat'); c.fillRect(0, 0, len * E.ts, D * E.ts + 1); c.restore(); },
    gloss: 1.05, mitre: 'rgba(0,0,0,0.8)',
    over: function (E) { var c = E.c; trim(E, 16, 2.4, 'titan'); outline(c, 27); c.strokeStyle = blk(0.8); c.lineWidth = 7; c.stroke(); outline(c, 27); c.strokeStyle = '#ff2b3a'; c.lineWidth = 4; c.stroke(); outline(c, 26); c.strokeStyle = 'rgba(255,190,195,0.6)'; c.lineWidth = 1; c.stroke(); },
    pocket: function (E, p) {
      var side = p.kind !== 'corner'; casting(E, p, 'cut', side ? 132 : 184, side ? 112 : 132, polished('titan'), { bw: 3, hi: wht(0.75), detail: function (c) { inLoc(c, p, function () { (side ? [[-108, -140], [108, -140]] : [[146, -140], [-140, 146], [-128, -128]]).forEach(function (q) { bolt(c, q[0], q[1], 9, 'gun', 'hex', 0.5); }); }); } });
      ringed(E, p, function (c, x, y, r) { annulus(c, x, y, r + 9, r + 15, '#ff2b3a'); annulus(c, x, y, r + 14, r + 16, blk(0.6)); torus(c, x, y, r - 1, r + 10, 'gun'); });
    },
    sight: function (c, x, y) { c.beginPath(); for (var k = 0; k < 6; k++) c.lineTo(x + Math.cos(k * PI / 3) * 14, y + Math.sin(k * PI / 3) * 14); c.closePath(); c.fillStyle = lin(c, x - 12, y - 12, x + 12, y + 12, [0, '#eef3f8', 0.5, '#8a939d', 1, '#33383e']); c.fill(); c.strokeStyle = blk(0.8); c.lineWidth = 1.6; c.stroke(); disc(c, x, y, 7, '#0b0d0f'); disc(c, x, y, 4.6, '#ff2b3a'); disc(c, x - 1.4, y - 1.5, 1.5, '#ffd5d8'); }
  };
  function twill(s) { // 2/2 twill, one tow = 9.5 mm
    return texCache('twill' + s, function () {
      var q = Math.max(4, Math.round(9.5 * s)), N = q * 8; return pix(N, N, function (x, y, o) {
        var i = (x / q) | 0, j = (y / q) | 0, fx = (x % q + 0.5) / q, fy = (y % q + 0.5) / q, warp = ((i + j) & 3) < 2, run = warp ? ((j + i) & 3) : ((i + j) & 3) - 2, t = warp ? fx : fy, l = ((warp ? fy : fx) + run) / 2;
        var k = (warp ? 0.36 : 0.16) + 0.34 * Math.sin(l * PI) * (warp ? 1 : 0.62) - Math.pow(Math.abs(t - 0.5) * 2, 4) * 0.22 + (n2p(warp ? x * 0.9 : x * 0.1, warp ? y * 0.1 : y * 0.9, 256, 256) - 0.5) * 0.1;
        o[0] = 10 + k * 118; o[1] = 12 + k * 124; o[2] = 15 + k * 134;
      });
    });
  }

  // satin rose gold with blush enamel panels engraved by a rose engine, crystal sights
  TABLES.rosegold = {
    cloth: { pal: pal('#8d5f7c', '#774d68', '#58374c', '#38212f', '#b1829e') }, cup: { inner: '#6e3a30' }, strip: 'rose',
    frame: { fill: [0, '#ffe0d2', 0.2, '#c27a66', 0.5, '#f3b8a4', 0.75, '#8d4a3b', 1, '#d99582'], hi: 'rgba(255,248,244,0.9)' },
    rail: function (c, len, D, i, E, lit) {
      c.fillStyle = lin(c, 0, 0, 0, D, lit ? [0, '#ffeae0', 0.16, '#f2bda9', 0.4, '#c98069', 0.475, '#94503e', 0.5, '#ffdccd', 0.62, '#eeb19c', 0.85, '#c07a64', 1, '#8d4b3a'] : [0, '#a35d4a', 0.2, '#cf8a74', 0.45, '#efb7a3', 0.5, '#8a4837', 0.53, '#c47c66', 0.75, '#ffe1d4', 0.9, '#e2a08a', 1, '#9a5442']); c.fillRect(0, 0, len, D); // polished: one hard horizon line
      c.save(); c.globalAlpha = 0.3; planks(function (s, w, h) { return brushTex('rose', w, h, s, ['#84402f', '#b26a55', '#d48f78', '#edb29c', '#ffe2d4'], 11, 0.6); })(c, len, D, i, E); c.restore();
      var xs = sightXs(i, E.bz), y0 = 27, y1 = D - 27, k; for (k = 0; k < xs.length - 1; k++) {
        var a = xs[k] + 44, b = xs[k + 1] - 44; if (b - a > 400) continue; c.save(); rrect(c, a, y0, b - a, y1 - y0, (y1 - y0) / 2); c.clip(); c.fillStyle = lin(c, a, y0, b, y1, [0, '#6d2746', 0.5, '#4d1731', 1, '#36101f']); c.fillRect(a, y0, b - a, D);
        c.lineWidth = 1.5; for (var n = 0; n < 9; n++) { c.beginPath(); for (var x = a; x <= b; x += 5) c.lineTo(x, (y0 + y1) / 2 + Math.sin((x - a) / (b - a) * PI * 8 + n * 0.7) * (y1 - y0) * 0.42); c.strokeStyle = 'rgba(255,190,168,0.5)'; c.stroke(); } c.restore();
        function pill() { rrect(c, a, y0, b - a, y1 - y0, (y1 - y0) / 2); } bevel(c, pill, 3, blk(0.55), wht(0.35)); pill(); c.strokeStyle = '#ffd9c8'; c.lineWidth = 3; c.stroke();
      }
    },
    gloss: 0.7, soft: 0.45, mitre: 'rgba(90,34,22,0.7)',
    over: function (E) { trim(E, 18, 2.4, 'rose'); },
    pocket: function (E, p) {
      ringShadow(E, p, p.r + 36); ringed(E, p, function (c, x, y, r) { torus(c, x, y, r + 26, r + 36, 'rose'); annulus(c, x, y, r + 10, r + 27, '#7a3a2d'); torus(c, x, y, r - 1, r + 11, 'rose'); var a = []; for (var k = -9; k <= 9; k++) a.push(k * 12.5); around(p, r + 18.5, a, function (px, py, t) { gem(c, px, py, 6.6, '#ffe9e6', 6, t); }); });
    },
    sight: function (c, x, y) { disc(c, x + 1, y + 2.5, 15, 'rgba(70,20,10,0.5)'); disc(c, x, y, 14.5, turned(c, x, y, 'rose')); gem(c, x, y, 11, '#ffdcd9', 8, 0.2); }
  };

  // a tank under glass: sand, weed, coral, a dozen fish and moving light
  TABLES.aquarium = {
    cloth: { pal: pal('#1f8fb0', '#147594', '#0c5670', '#063747', '#4cbcd8'), fx: fxCaustic }, cup: { inner: '#1c5a6e', glow: '#58e0ff' }, strip: 'chrome',
    frame: { fill: [0, '#f2f8fb', 0.2, '#8b9ba6', 0.45, '#dbe6ec', 0.7, '#5d6c76', 1, '#aebcc5'], hi: wht(0.95) },
    rail: function (c, len, D) { c.fillStyle = '#0d5e78'; c.fillRect(0, 0, len, D); },
    gloss: 0,
    over: tank,
    pocket: function (E, p) { ringShadow(E, p, p.r + 27); ringed(E, p, function (c, x, y, r) { annulus(c, x, y, r + 10, r + 27, rad(c, x, y, r + 8, x, y, r + 27, [0, 'rgba(215,250,255,0.85)', 0.35, 'rgba(120,215,235,0.5)', 0.75, 'rgba(200,248,255,0.6)', 1, 'rgba(255,255,255,0.95)'])); c.beginPath(); c.arc(x, y, r + 19, -PI * 0.95, -PI * 0.55); c.strokeStyle = wht(0.9); c.lineWidth = 4; c.lineCap = 'round'; c.stroke(); torus(c, x, y, r - 1, r + 11, 'chrome'); }); },
    sight: function (c, x, y) { disc(c, x + 1.5, y + 4, 13.5, 'rgba(0,30,40,0.45)'); disc(c, x, y, 13, turned(c, x, y, 'chrome')); pearl(c, x, y, 10.5, '#a8ecff'); }
  };
  function fishTop(c, x, y, s, a, body, band, tail) { // seen from above: lozenge body, fins out to the sides, swaying tail
    c.save(); c.translate(x + s * 0.2, y + s * 0.42); c.rotate(a); c.scale(s, s); c.fillStyle = 'rgba(0,22,32,0.36)'; c.beginPath(); c.ellipse(0, 0, 1, 0.34, 0, 0, TAU); c.fill(); c.restore();
    c.save(); c.translate(x, y); c.rotate(a); c.scale(s, s);
    c.fillStyle = rgba(tail, 0.82); c.beginPath(); c.moveTo(-0.72, 0); c.quadraticCurveTo(-1.2, -0.16, -1.75, -0.5); c.quadraticCurveTo(-1.5, 0, -1.68, 0.3); c.quadraticCurveTo(-1.2, 0.18, -0.72, 0); c.fill();
    [-1, 1].forEach(function (q) { c.beginPath(); c.moveTo(0.25, q * 0.24); c.quadraticCurveTo(0.02, q * 0.8, -0.4, q * 0.72); c.quadraticCurveTo(-0.2, q * 0.42, -0.12, q * 0.26); c.fill(); });
    function b() { c.beginPath(); c.moveTo(1, 0); c.bezierCurveTo(0.7, -0.4, -0.2, -0.44, -0.86, -0.06); c.quadraticCurveTo(-0.92, 0, -0.86, 0.06); c.bezierCurveTo(-0.2, 0.44, 0.7, 0.4, 1, 0); c.closePath(); }
    b(); c.fillStyle = lin(c, 0, -0.36, 0, 0.36, [0, dark(body, 0.25), 0.4, lite(body, 0.28), 0.6, body, 1, dark(body, 0.4)]); c.fill();
    c.save(); b(); c.clip(); c.fillStyle = band; [[0.3, 0.16], [-0.22, 0.2], [-0.66, 0.1]].forEach(function (q) { c.fillRect(q[0], -0.5, q[1], 1); }); c.fillStyle = blk(0.25); c.fillRect(-0.8, -0.03, 1.5, 0.06); c.restore();
    c.fillStyle = '#0a0a0a'; c.beginPath(); c.arc(0.72, -0.2, 0.075, 0, TAU); c.arc(0.72, 0.2, 0.075, 0, TAU); c.fill(); c.restore();
  }
  function tank(E) {
    var c = E.c, rnd = rng(808), i, k, x, y, D = RAIL - CUSH;
    c.save(); outline(c, E.bz); c.clip(); railClip(c);
    c.fillStyle = lin(c, 0, -RAIL, 0, H + RAIL, [0, '#1787a8', 0.5, '#0c6786', 1, '#084c66']); c.fillRect(-RAIL, -RAIL, OW, OH);
    // sand drifts against the outer glass, pebbles
    for (i = 12; i > 0; i--) { outline(c, 14); c.strokeStyle = 'rgba(240,222,172,0.11)'; c.lineWidth = i * 7.5; c.stroke(); }
    function ringPt(t, d) { var a = W + 2 * d, b = H + 2 * d, q = t * 2 * (a + b); if (q < a) return [-d + q, -d]; q -= a; if (q < b) return [W + d, -d + q]; q -= b; if (q < a) return [W + d - q, H + d]; q -= a; return [-d, H + d - q]; }
    for (i = 0; i < 420; i++) { k = ringPt(rnd(), 138 + rnd() * 28); var pr = 1.6 + rnd() * 4.5; c.beginPath(); c.ellipse(k[0], k[1], pr * 1.3, pr, rnd() * 3, 0, TAU); c.fillStyle = ['#c9b283', '#f3e6c3', '#8fa7a6', '#a7805e', '#e8d3a4'][(rnd() * 5) | 0]; c.fill(); }
    // coral fans and weed, rooted at the outer glass
    var cor = ['#ff7d6b', '#ff9fc0', '#c58cff', '#ffc15e', '#4fd08a', '#2fae74', '#7fe0a2'];
    for (i = 0; i < 38; i++) {
      var t = (i + 0.3 + rnd() * 0.5) / 38; k = ringPt(t, 160); var n = [clamp(k[0], 0, W) - k[0], clamp(k[1], 0, H) - k[1]], l = hyp(n[0], n[1]) || 1; n[0] /= l; n[1] /= l; var col = cor[(rnd() * 7) | 0], weed = rnd() < 0.5, m = weed ? 6 : 9, h = 34 + rnd() * 34; c.lineCap = 'round';
      if (weed) { col = cor[4 + ((rnd() * 3) | 0)]; for (var j = 0; j < m; j++) { var o = (j - m / 2) * 7, sw = (j - m / 2 + 0.5) * 11 + (rnd() - 0.5) * 26, hh = h * (0.6 + rnd() * 0.7), bx = k[0] - n[1] * o, by = k[1] + n[0] * o, tx = bx + n[0] * hh - n[1] * sw, ty = by + n[1] * hh + n[0] * sw, qx = bx + n[0] * hh * 0.55 + n[1] * sw * 0.2, qy = by + n[1] * hh * 0.55 - n[0] * sw * 0.2, wd = 4 + rnd() * 3; c.beginPath(); c.moveTo(bx + n[1] * wd, by - n[0] * wd); c.quadraticCurveTo(qx + n[1] * wd, qy - n[0] * wd, tx, ty); c.quadraticCurveTo(qx - n[1] * wd, qy + n[0] * wd, bx - n[1] * wd, by + n[0] * wd); c.closePath(); c.fillStyle = j % 2 ? dark(col, 0.3) : j % 3 ? col : lite(col, 0.25); c.fill(); } }
      else for (j = 0; j < m; j++) { var an = Math.atan2(n[1], n[0]) + (j - (m - 1) / 2) * 0.21, r2 = h * (0.75 + rnd() * 0.35); line(c, k[0], k[1], k[0] + Math.cos(an) * r2, k[1] + Math.sin(an) * r2, j % 2 ? col : dark(col, 0.18), 5); disc(c, k[0] + Math.cos(an) * r2, k[1] + Math.sin(an) * r2, 4.4, lite(col, 0.35)); }
    }
    c.lineCap = 'butt'; c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.5; water(c, -RAIL, -RAIL, OW, OH); c.restore();
    var F = [['#ff8a1f', '#ffffff', '#ff8a1f'], ['#ffd12e', '#23304a', '#ffd12e'], ['#3f8cff', '#ffe24d', '#ffe24d'], ['#f3f6fa', '#1a1f2b', '#f3f6fa'], ['#ff4f6d', '#ffd9df', '#ff7d92'], ['#6be3d0', '#1f7f86', '#a7fff1']];
    [[476, -108, 31, 0, 0.1], [800, -120, 24, 1, 3.3], [1090, -118, 22, 2, 0.2], [1745, -106, 32, 3, 3.0], [2060, -116, 26, 5, 0.15], [2385, -120, 24, 4, 3.2], [W + 112, 200, 25, 1, 1.5], [W + 108, 470, 31, 4, 1.7], [W + 116, 800, 26, 0, -1.5], [W + 108, 1090, 23, 2, 1.45],
      [2065, H + 112, 30, 0, 3.0], [1750, H + 118, 25, 5, 0.1], [1450, H + 118, 22, 1, 0.2], [800, H + 108, 32, 3, 3.25], [480, H + 116, 26, 2, 3.0], [180, H + 116, 23, 4, 0.1], [-110, 1085, 24, 5, -1.6], [-114, 795, 31, 0, -1.4], [-108, 478, 25, 1, 1.6], [-114, 205, 22, 3, -1.5]
    ].forEach(function (f) { var z = F[f[3]]; fishTop(c, f[0], f[1], f[2], f[4], z[0], z[1], z[2]); });
    for (i = 0; i < 90; i++) { k = ringPt(((i % 15) + 0.5) / 15 + (rnd() - 0.5) * 0.02, 70 + rnd() * 86); var br = 1.8 + rnd() * rnd() * 8; circ(c, k[0], k[1], br); c.fillStyle = 'rgba(210,250,255,0.18)'; c.fill(); c.strokeStyle = 'rgba(235,255,255,0.7)'; c.lineWidth = 1.1; c.stroke(); disc(c, k[0] - br * 0.35, k[1] - br * 0.4, br * 0.25, wht(0.9)); }
    c.restore();
    // glass lid: bright bevelled edges and long lamp reflections
    eachRail(E, E.bz, function (cc, len, DD, ii, lit) {
      cc.fillStyle = lin(cc, 0, 0, 0, DD, lit ? [0, wht(0.75), 0.05, wht(0.12), 0.16, wht(0.32), 0.26, wht(0.03), 0.8, wht(0), 0.93, 'rgba(0,40,55,0.3)', 1, 'rgba(0,30,42,0.7)'] : [0, wht(0.45), 0.05, 'rgba(0,40,55,0.25)', 0.3, wht(0), 0.72, wht(0.03), 0.82, wht(0.26), 0.9, wht(0.04), 1, 'rgba(0,30,42,0.55)']); cc.fillRect(0, 0, len, DD);
      for (var g = 120; g < len; g += 470) { poly(cc, [g, 0, g + 80, 0, g + 80 - DD * 0.8, DD, g - DD * 0.8, DD]); cc.fillStyle = wht(0.09); cc.fill(); poly(cc, [g + 95, 0, g + 112, 0, g + 112 - DD * 0.8, DD, g + 95 - DD * 0.8, DD]); cc.fill(); }
    });
    mitres(E, E.bz, wht(0.5), 2.4);
  }

  // deep space under the lacquer: nebulae, planets, gold constellations that join the sights
  TABLES.starfield = {
    cloth: { pal: pal('#28418c', '#1c3070', '#122050', '#0a1332', '#4160bb'), fx: fxNight }, cup: { inner: '#241a4a', kind: 'void' }, strip: 'gold',
    frame: { fill: [0, '#5e5a8f', 0.3, '#221f42', 0.6, '#3c3869', 1, '#0b0a1a'], hi: 'rgba(220,215,255,0.6)' },
    rail: function (c, len, D) { c.fillStyle = '#080a1c'; c.fillRect(0, 0, len, D); },
    gloss: 0, over: space,
    pocket: function (E, p) { // accretion disc
      E.c.save(); beyondClip(E.c, p); railClip(E.c); outline(E.c, E.bz); E.c.clip(); E.c.globalCompositeOperation = 'lighter'; disc(E.c, p.x, p.y, p.r + 74, rad(E.c, p.x, p.y, p.r, p.x, p.y, p.r + 74, [0, 'rgba(255,170,90,0.75)', 0.3, 'rgba(210,110,220,0.4)', 1, 'rgba(60,40,160,0)'])); E.c.restore();
      ringed(E, p, function (c, x, y, r) { for (var k = 0; k < 9; k++) { c.beginPath(); c.arc(x, y, r + 3 + k * 3.1, k * 0.7, k * 0.7 + TAU * (0.72 + (k % 3) * 0.1)); c.strokeStyle = ['#fff6dc', '#ffdf9a', '#ffbd6b', '#ff9a63', '#f07ba0', '#c36be0', '#8e5bea', '#5d50d8', '#4038a0'][k]; c.lineWidth = 3.6; c.stroke(); } annulus(c, x, y, r - 1, r + 5, turned(c, x, y, ['#b98a4a', '#ffd48a', '#ffe9bd', '#fff7e2', '#ffffff'])); });
    },
    sight: function (c, x, y) { c.save(); c.globalCompositeOperation = 'lighter'; disc(c, x, y, 34, rad(c, x, y, 0, x, y, 34, [0, 'rgba(255,240,200,0.7)', 0.3, 'rgba(180,190,255,0.25)', 1, 'rgba(120,130,255,0)'])); c.restore(); star(c, x, y, 21, 3.6, 4); c.fillStyle = '#fff'; c.fill(); star(c, x, y, 10, 2.6, 4, PI / 4); c.fillStyle = '#ffe9b0'; c.fill(); }
  };
  function space(E) {
    var c = E.c, rnd = rng(1969), i, k, D = -CUSH - WOOD * 0.47;
    var t = matCache('nebula', function () {
      var s = 0.17, A = rgb('#090b22'), cols = [rgb('#2a1c66'), rgb('#7a2f8f'), rgb('#1f5fae'), rgb('#e0709a')];
      return pix(OW * s, OH * s, function (x, y, o) {
        var u = x / s - RAIL, v = y / s - RAIL; if (u > -CUSH + 6 && u < W + CUSH - 6 && v > -CUSH + 6 && v < H + CUSH - 6) return;
        var a = fbm(u * 0.0036 + 3, v * 0.0036 + 8, 4), b = fbm(u * 0.0052 + 30 + a * 1.6, v * 0.0052 + 2, 4), d = n2(u * 0.0016 + 60, v * 0.0016 + 60), k0 = smooth(0.38, 0.72, a), k1 = smooth(0.48, 0.74, b) * d, k2 = smooth(0.5, 0.76, b) * (1 - d) * 0.9, k3 = smooth(0.6, 0.8, a * 0.5 + b * 0.5) * 0.8;
        for (var j = 0; j < 3; j++) { var q = A[j]; q += (cols[0][j] - q) * k0; q += (cols[1][j] - q) * k1; q += (cols[2][j] - q) * k2; q += (cols[3][j] - q) * k3; o[j] = q; }
      });
    });
    c.save(); outline(c, E.bz); c.clip(); railClip(c); c.imageSmoothingQuality = 'high'; c.drawImage(t, -RAIL, -RAIL, OW, OH);
    for (i = 0; i < 1500; i++) { var h = rnd() < 0.62, x = h ? -RAIL + rnd() * OW : (rnd() < 0.5 ? -RAIL + rnd() * 134 : W + CUSH + rnd() * 134), y = h ? (rnd() < 0.5 ? -RAIL + rnd() * 134 : H + CUSH + rnd() * 134) : -RAIL + rnd() * OH, m = rnd(); m = m * m * m * m; disc(c, x, y, 0.6 + m * 1.7, ['rgba(255,255,255,', 'rgba(190,210,255,', 'rgba(255,225,180,'][i % 3] + (0.35 + m * 0.6).toFixed(2) + ')'); }
    // constellations: gold threads between the sights
    var my = CUSH + WOOD * 0.47; function chain(a, b, horiz, base) { var pts = [[a, base]], n = 3 + ((rnd() * 2) | 0); for (var q = 1; q < n; q++) pts.push([lerp(a, b, (q + (rnd() - 0.5) * 0.5) / n), base + (rnd() - 0.5) * 74]); pts.push([b, base]); c.beginPath(); pts.forEach(function (p) { if (horiz) c.lineTo(p[0], p[1]); else c.lineTo(p[1], p[0]); }); if (n > 3) { var z = pts[2], e = [z[0] + 22, z[1] + (z[1] > base ? -46 : 46)]; if (horiz) { c.moveTo(z[0], z[1]); c.lineTo(e[0], e[1]); } else { c.moveTo(z[1], z[0]); c.lineTo(e[1], e[0]); } pts.push(e); } c.strokeStyle = 'rgba(245,214,140,0.62)'; c.lineWidth = 1.7; c.stroke(); pts.forEach(function (p) { var X = horiz ? p[0] : p[1], Y = horiz ? p[1] : p[0]; disc(c, X, Y, 9, rad(c, X, Y, 0, X, Y, 9, [0, 'rgba(255,240,200,0.6)', 1, 'rgba(255,240,200,0)'])); disc(c, X, Y, 3.4, '#fff3cf'); }); }
    [-my, H + my].forEach(function (b) { [[1, 2], [2, 3], [5, 6], [6, 7]].forEach(function (s) { chain(W * s[0] / 8, W * s[1] / 8, true, b); }); }); [-my, W + my].forEach(function (b) { [[1, 2], [2, 3]].forEach(function (s) { chain(H * s[0] / 4, H * s[1] / 4, false, b); }); });
    // planets
    function planet(x, y, r, a, b, ring) { if (ring) { c.save(); c.translate(x, y); c.rotate(-0.5); c.scale(1, 0.32); c.beginPath(); c.arc(0, 0, r * 1.85, PI, TAU); c.strokeStyle = rgba(ring, 0.8); c.lineWidth = r * 0.42; c.stroke(); c.restore(); } c.save(); circ(c, x, y, r); c.clip(); c.fillStyle = a; c.fillRect(x - r, y - r, r * 2, r * 2); c.translate(x, y); c.rotate(-0.45); for (var q = -4; q < 5; q++) { c.fillStyle = rgba(q % 2 ? b : lite(a, 0.3), 0.45); c.fillRect(-r * 1.2, q * r * 0.24, r * 2.4, r * (0.1 + (q & 1) * 0.07)); } c.rotate(0.45); c.fillStyle = rad(c, -r * 0.45, -r * 0.5, r * 0.1, -r * 0.1, -r * 0.1, r * 1.15, [0, wht(0.5), 0.35, wht(0), 0.7, 'rgba(4,4,20,0.5)', 1, 'rgba(4,4,20,0.92)']); c.fillRect(-r, -r, r * 2, r * 2); c.restore(); if (ring) { c.save(); c.translate(x, y); c.rotate(-0.5); c.scale(1, 0.32); c.beginPath(); c.arc(0, 0, r * 1.85, 0, PI); c.strokeStyle = rgba(ring, 0.9); c.lineWidth = r * 0.42; c.stroke(); c.restore(); } }
    planet(W * 0.405, -118, 34, '#d9a066', '#8a4f2c', '#f0d9a8'); planet(W * 0.595, H + 116, 30, '#5aa9e6', '#e8f4ff'); planet(-116, H * 0.62, 30, '#c65a4a', '#6d2418'); planet(W + 116, H * 0.38, 28, '#8fd6c0', '#2f7f86', '#d8f5ff'); planet(W * 0.6, -128, 11, '#cfd3da', '#8a8f9a'); planet(W * 0.4, H + 126, 12, '#e7d7ff', '#8f6fd0');
    c.restore(); eachRail(E, E.bz, function (cc, len, DD, ii, lit) { railLight(cc, len, DD, ii, lit, 0.55); }); trim(E, 17, 2, 'gold');
  }

  // violet lacquer, gold scrollwork, a crown on every corner
  TABLES.royal = {
    cloth: { pal: pal('#a02a4e', '#86203f', '#62142c', '#3d0a1a', '#ca5478'), fx: fxDamask('rgba(255,214,140,0.045)', 160) }, cup: { inner: '#5c3f10' }, strip: 'gold',
    frame: { fill: [0, '#fff0bd', 0.15, '#cf9b34', 0.4, '#f6d680', 0.65, '#8f6416', 1, '#e0b352'], hi: 'rgba(255,252,230,0.9)', tex: function (c) { var i, e = RAIL - 7, n = 150, m = 84; for (i = 0; i <= n; i++) { var x = -RAIL + 66 + i * (OW - 132) / n; rivet(c, x, -e, 4.6, 'gold'); rivet(c, x, H + e, 4.6, 'gold'); } for (i = 0; i <= m; i++) { var y = -RAIL + 66 + i * (OH - 132) / m; rivet(c, -e, y, 4.6, 'gold'); rivet(c, W + e, y, 4.6, 'gold'); } } },
    rail: function (c, len, D, i, E) {
      c.fillStyle = lin(c, 0, 0, 0, D, [0, '#2c0c54', 0.5, '#48158a', 1, '#2a0b50']); c.fillRect(0, 0, len, D); var x, m = 46; c.fillStyle = 'rgba(190,130,255,0.10)'; // tone-on-tone lozenges
      for (x = 0; x < len; x += m) for (var y = 0, k = 0; y <= D; y += m / 2, k++) { lozenge(c, x + (k % 2) * m / 2, y, m * 0.4, m * 0.2); c.fill(); }
      c.save(); c.beginPath(); c.rect(0, 0, len, D); c.clip(); var xs = sightXs(i, E.bz); for (k = 0; k < xs.length - 1; k++) { var a = xs[k], b = xs[k + 1]; if (b - a > 400) continue; flourish(c, (a + b) / 2, D * 0.52, (b - a) - 52, 74, 'gold', 3.6); } c.restore();
    },
    gloss: 0.95, soft: 0.9,
    over: function (E) { trim(E, 23, 3.4, 'gold'); trim(E, 30, 1.2, 'gold', false); eachRail(E, E.bz, function (c, len, D) { innerTrim(c, len, D, D - 15, 3, 'gold'); }); },
    pocket: function (E, p) {
      var side = p.kind !== 'corner'; casting(E, p, 'ogee', side ? 136 : 172, side ? 132 : 158, polished('gold'), { bw: 3, hi: 'rgba(255,253,230,0.95)', inset: 9, insetCol: 'rgba(92,40,0,0.7)', insetW: 1.8 });
      ringed(E, p, function (c, x, y, r) { annulus(c, x, y, r + 10, r + 30, '#3a0f6e'); annulus(c, x, y, r + 28, r + 31, turned(c, x, y, 'gold')); torus(c, x, y, r - 1, r + 11, 'gold'); var a = []; for (var k = -5; k <= 5; k++) a.push(k * (side ? 17 : 20)); around(p, r + 19.5, a, function (px, py, t, n) { if (n % 2) gem(c, px, py, 8.2, n % 4 === 1 ? '#e01f4f' : '#2f6bff', 8, t); else rivet(c, px, py, 4.6, 'gold'); }); });
    },
    top: function (E) { POCKETS.forEach(function (p) { if (p.kind === 'corner') { var c = E.c; c.save(); c.translate(p.x + p.dir.x * 172, p.y + p.dir.y * 172); c.rotate(p.dir.x * p.dir.y * -PI / 4); crown(c, 0, 0, 30); c.restore(); } }); },
    sight: function (c, x, y, i) { disc(c, x + 1, y + 3, 17, blk(0.5)); for (var k = 0; k < 8; k++) rivet(c, x + Math.cos(k * PI / 4) * 14, y + Math.sin(k * PI / 4) * 14, 3.6, 'gold'); disc(c, x, y, 12.5, turned(c, x, y, 'gold')); gem(c, x, y, 9.6, i % 2 ? '#e01f4f' : '#2f6bff', 8, 0.39); }
  };
  function crown(c, x, y, s) {
    function path() { c.beginPath(); c.moveTo(x - s, y + s * 0.55); c.lineTo(x - s * 1.12, y - s * 0.42); c.lineTo(x - s * 0.5, y + s * 0.02); c.lineTo(x, y - s * 0.72); c.lineTo(x + s * 0.5, y + s * 0.02); c.lineTo(x + s * 1.12, y - s * 0.42); c.lineTo(x + s, y + s * 0.55); c.closePath(); }
    c.save(); c.translate(1.5, 2.5); path(); c.fillStyle = blk(0.5); c.fill(); c.restore(); path(); c.fillStyle = lin(c, x - s, y - s, x + s, y + s, [0, '#8a5d10', 0.5, '#5a3806', 1, '#7a500c']); c.fill(); c.strokeStyle = '#fff1bd'; c.lineWidth = s * 0.09; c.lineJoin = 'round'; c.stroke();
    c.fillStyle = '#ffe9a8'; c.fillRect(x - s * 0.98, y + s * 0.34, s * 1.96, s * 0.2); [[-1.12, -0.46], [0, -0.76], [1.12, -0.46]].forEach(function (q) { rivet(c, x + q[0] * s, y + q[1] * s, s * 0.15, 'gold'); }); gem(c, x, y + s * 0.12, s * 0.22, '#e01f4f', 6, 0); disc(c, x - s * 0.55, y + s * 0.2, s * 0.09, '#8fb6ff'); disc(c, x + s * 0.55, y + s * 0.2, s * 0.09, '#8fb6ff');
  }

  // the chairman's own: burr walnut and onyx, rope and key in solid gold, emeralds and diamonds
  TABLES['corner-office-table'] = {
    bz: 18, cloth: { pal: pal('#1c7a52', '#126243', '#0a462f', '#052c1d', '#38a175'), fx: fxBorder('rgba(243,207,120,0.34)', 78, 74) }, cup: { inner: '#6b4a12' }, strip: 'gold',
    frame: { fill: [0, '#fff3c6', 0.12, '#d6a23a', 0.35, '#ffe08c', 0.55, '#9a6c18', 0.8, '#f1c763', 1, '#a87a22'], hi: 'rgba(255,253,235,0.95)', tex: function (c) { // twisted rope moulding
      var e = 9, i, n; c.lineCap = 'round'; function run(x0, y0, x1, y1) { var L = hyp(x1 - x0, y1 - y0), ux = (x1 - x0) / L, uy = (y1 - y0) / L; n = Math.round(L / 11); for (i = 0; i <= n; i++) { var x = x0 + ux * L * i / n, y = y0 + uy * L * i / n; line(c, x - ux * 5 - uy * 5.5, y - uy * 5 + ux * 5.5, x + ux * 5 + uy * 5.5, y + uy * 5 - ux * 5.5, 'rgba(86,52,4,0.75)', 3); line(c, x - ux * 2 - uy * 5, y - uy * 2 + ux * 5, x + ux * 7 + uy * 4.5, y + uy * 7 - ux * 4.5, 'rgba(255,248,214,0.7)', 1.8); } }
      var a = -RAIL + e, b = 60; run(a + b, a, W - a - b, a); run(a + b, H - a, W - a - b, H - a); run(a, a + b, a, H - a - b); run(W - a, a + b, W - a, H - a - b); } },
    rail: function (c, len, D, i, E) {
      planks(function (s, w, h) { return burrTex('chair', w, h, s, ['#180803', '#3a1708', '#642c10', '#8c481d', '#b06a30', '#cf9350'], 4, 0.03); })(c, len, D, i, E);
      c.fillStyle = lin(c, 0, 0, 0, 34, [0, '#17181b', 0.4, '#050506', 1, '#101114']); c.fillRect(0, 0, len, 34);       // onyx band with a gold Greek key
      var u = 5.1, st = u * 6, n = Math.floor((len - 80) / st), x0 = (len - n * st) / 2, g = lin(c, 0, 0, len, 0, [0, '#ffe79a', 0.13, '#c8912c', 0.27, '#fff0bb', 0.42, '#b98325', 0.56, '#ffe59a', 0.7, '#d09a34', 0.85, '#fff3c6', 1, '#c8912c']);
      c.beginPath(); for (var k = 0; k < n; k++) { var x = x0 + k * st, y = 5; [[0, 4.4], [0, 0], [4.6, 0], [4.6, 3], [2.1, 3], [2.1, 1.7]].forEach(function (q, j) { var X = x + q[0] * u, Y = y + q[1] * u; if (j) c.lineTo(X, Y); else c.moveTo(X, Y); }); c.moveTo(x, y + 4.4 * u); c.lineTo(x + st, y + 4.4 * u); }
      c.strokeStyle = g; c.lineWidth = 2.6; c.stroke(); c.fillStyle = g; c.fillRect(0, 33, len, 4); c.fillRect(0, D - 16, len, 4); c.fillRect(0, D - 9, len, 1.8);
      var xs = sightXs(i, E.bz); for (k = 0; k < xs.length - 1; k++) { var a = xs[k], b = xs[k + 1]; if (b - a > 400) continue; flourish(c, (a + b) / 2, D * 0.6, (b - a) - 96, 42, 'gold', 2.8); }
    },
    gloss: 1, soft: 0.95, mitre: 'rgba(230,180,80,0.9)',
    pocket: function (E, p) {
      var side = p.kind !== 'corner'; casting(E, p, 'ogee', side ? 158 : 196, side ? 140 : 172, polished(['#6a430a', '#bd8522', '#efc152', '#ffe99e', '#fffdf0']), { bw: 3.4, hi: 'rgba(255,254,240,1)', inset: 10, insetCol: 'rgba(100,58,0,0.75)', insetW: 2, detail: function (c) {
        inLoc(c, p, function () { c.strokeStyle = 'rgba(110,64,2,0.55)'; c.lineWidth = 1.6; for (var k = 0; k < 30; k++) { var a = -PI + k * PI / 29; if (!side) a = -PI * 1.12 + k * PI * 0.74 / 29 + 0; c.beginPath(); c.moveTo((side ? 0 : 20) + Math.cos(a) * (p.r + 36), (side ? -30 : 20) + Math.sin(a) * (p.r + 36)); c.lineTo((side ? 0 : 20) + Math.cos(a) * (p.r + 58), (side ? -30 : 20) + Math.sin(a) * (p.r + 58)); c.stroke(); } });
      } });
      ringed(E, p, function (c, x, y, r) { annulus(c, x, y, r + 11, r + 32, '#08090a'); torus(c, x, y, r + 29, r + 36, 'gold'); torus(c, x, y, r - 1, r + 12, 'gold'); var a = []; for (var k = -7; k <= 7; k++) a.push(k * (side ? 13 : 15)); around(p, r + 20.5, a, function (px, py, t, n) { if (n % 2) gem(c, px, py, 8.6, '#0fae66', 8, t); else gem(c, px, py, 6, '#eaf6ff', 6, t); }); });
    },
    top: function (E) { // an emerald in a ring of diamonds on every corner
      POCKETS.forEach(function (p) { if (p.kind !== 'corner') return; var c = E.c, x = p.x + p.dir.x * 186, y = p.y + p.dir.y * 186; disc(c, x + 2, y + 3, 28, blk(0.4)); torus(c, x, y, 20, 28, 'gold'); disc(c, x, y, 21, '#0a0b0c'); for (var k = 0; k < 10; k++) gem(c, x + Math.cos(k * TAU / 10) * 17.4, y + Math.sin(k * TAU / 10) * 17.4, 3.8, '#eaf6ff', 6, k); gem(c, x, y, 13, '#0fae66', 10, 0.3); });
    },
    sight: function (c, x, y) { disc(c, x + 1, y + 3, 17, blk(0.5)); torus(c, x, y, 12, 17, 'gold'); gem(c, x, y, 12.5, '#e6f4ff', 10, 0.2); }
  };

  /* the painter: ctx is already scaled by sc px per mm */
  function paintTable(c, sc, opt) { renderTable(c, sc, opt || {}, 0); }
  function renderTable(c, sc, opt, crop) {
    var id = TABLES.hasOwnProperty(opt.table) ? opt.table : 'mahogany', T = TABLES[id], cl = CLOTHS.hasOwnProperty(opt.cloth) ? CLOTHS[opt.cloth] : T.cloth;
    var E = { c: c, sc: sc, crop: crop, ts: crop ? Math.min(0.62, texScale(sc)) : texScale(sc), T: T, id: id, pal: cl.pal, bz: T.bz || 14 }, i;
    c.save(); c.lineCap = 'butt'; c.lineJoin = 'miter'; c.setLineDash([]);
    frame(E, T.frame);
    eachRail(E, E.bz, function (cc, len, D, k, lit) { cc.save(); T.rail(cc, len, D, k, E, lit); cc.restore(); if (T.gloss) { cc.globalAlpha = T.soft || 1; railLight(cc, len, D, k, lit, T.gloss); cc.globalAlpha = 1; } });
    if (T.mitre) mitres(E, E.bz, T.mitre === 1 ? 0 : T.mitre);
    if (T.over) T.over(E);
    paintBed(c, sc, cl, -CUSH, -CUSH, W + CUSH * 2, H + CUSH * 2, 20251126); bedMarks(c);
    if (T.strip) paintStrips(c, T.strip);
    POCKETS.forEach(function (p) { if (crop && p.id) return; T.pocket(E, p); cup(E, p); });
    paintCushions(c, sc, cl.pal, T.strip);
    if (T.top) T.top(E);
    var my = CUSH + WOOD * 0.47, n = 0;
    for (i = 1; i < 8; i++) if (i !== 4) T.sight(c, W * i / 8, -my, n++, true); for (i = 1; i < 4; i++) T.sight(c, W + my, H * i / 4, n++, false);
    for (i = 7; i > 0; i--) if (i !== 4) T.sight(c, W * i / 8, H + my, n++, true); for (i = 3; i > 0; i--) T.sight(c, -my, H * i / 4, n++, false);
    outline(c, 0); c.fillStyle = rad(c, W / 2, H / 2, H * 0.4, W / 2, H / 2, OW * 0.62, [0, blk(0), 0.7, blk(0.04), 1, blk(0.26)]); c.fill();
    c.restore();
  }

  /* ------------------------------------------------------------------ */
  /* Balls                                                              */
  /* ------------------------------------------------------------------ */
  // equirectangular 512 x 256: numbers at the middle and on the seam, stripe round the equator, white caps at the poles
  var TW = 512, TH = 256, GEO = null, FIELD = null, F800 = '"Arial Black", "Segoe UI Black", Arial, Helvetica, sans-serif';
  function set(cols, white, o) { o.col = cols; o.white = white; return o; }
  var BALLS = {
    classic: set([[247, 245, 238], [246, 192, 22], [30, 82, 210], [216, 38, 42], [104, 48, 158], [244, 122, 26], [20, 132, 70], [132, 30, 34], [20, 20, 22]], [250, 248, 240], { ink: '#16161a', font: F800, wt: 800, dots: [206, 28, 40] }),
    vintage: set([[240, 227, 196], [221, 166, 46], [42, 76, 140], [184, 52, 42], [98, 58, 118], [212, 112, 44], [44, 112, 74], [116, 42, 38], [40, 35, 32]], [239, 225, 190], { ink: '#3a2a1c', font: 'Georgia, "Times New Roman", serif', wt: 700, big: 1.1, ring: ['#6b4a2a', 2.2], dots: [168, 44, 36], one: true,
      px: function (i, o, n, cap) { var f = FIELD.a[i], g = FIELD.b[i], k = 0.93 + (f - 0.5) * 0.26, s = FIELD.s[i]; if (s > 0.86) k -= (s - 0.86) * 1.5; var q = Math.abs(g - 0.5); if (q < 0.012) k -= 0.13 * (1 - q / 0.012); o[0] = o[0] * k + 5; o[1] = o[1] * k + 3; o[2] = o[2] * k; } }),
    pastel: set([[255, 252, 248], [255, 219, 118], [134, 176, 240], [255, 132, 140], [186, 154, 232], [255, 183, 126], [136, 212, 166], [180, 116, 118], [82, 82, 98]], [255, 251, 246], { ink: '#55556c', font: '"Arial Rounded MT Bold", "Trebuchet MS", "Segoe UI", Arial, sans-serif', wt: 700, ring: ['rgba(120,120,150,0.35)', 2], dots: [255, 132, 140],
      px: function (i, o) { var k = 1 + (FIELD.a[i] - 0.5) * 0.07; o[0] *= k; o[1] *= k; o[2] *= k; } }),
    tv: set([[255, 255, 255], [255, 207, 0], [0, 86, 224], [234, 14, 32], [148, 54, 206], [255, 116, 0], [0, 156, 82], [158, 88, 40], [12, 12, 15]], [255, 255, 255], { ink: '#0b0b0e', font: F800, wt: 800, big: 1.12, disc: 34, ring: ['#0b0b0e', 3], ring2: true, dots: [234, 14, 32], dotR: 8.5, pin: [12, 12, 15] }),
    marbled: set([[246, 244, 238], [240, 180, 24], [28, 78, 196], [204, 32, 40], [104, 44, 160], [236, 112, 26], [18, 126, 70], [136, 28, 40], [22, 22, 26]], [246, 243, 236], { ink: '#1a1613', font: 'Georgia, "Times New Roman", serif', wt: 700, big: 1.1, ring: ['#c99b3f', 3.2], dots: [201, 155, 63],
      px: function (i, o, n, cap) {
        var j = shiftField(i, n), a = FIELD.w[j], b = FIELD.a[j], v = Math.pow(1 - Math.abs(a - 0.5) * 2, 9), d = smooth(0.35, 0.72, b);
        if (cap || n === 0) { var g = 1 - v * 0.34 - d * 0.10; o[0] *= g; o[1] *= g; o[2] *= g * 1.01; }
        else { var k = 1.16 - d * 0.5; for (var q = 0; q < 3; q++) { o[q] *= k; o[q] += ((n === 8 ? 190 : 255) - o[q]) * v * 0.62; } }
      } }),
    'neon-balls': set([[238, 250, 255], [255, 236, 0], [22, 122, 255], [255, 34, 62], [176, 52, 255], [255, 126, 0], [0, 240, 112], [196, 18, 112], [15, 15, 22]], [17, 17, 27], { ink: '#ffffff', font: F800, wt: 800, disc: 32, discCol: '#0d0d16', neon: true, dots: [0, 210, 255], dotR: 7,
      px: function (i, o, n, cap, lat) { if (n > 8 || n === 0) return; var k = 1 + (FIELD.a[i] - 0.5) * 0.1; o[0] = o[0] * k + 8; o[1] = o[1] * k + 8; o[2] = o[2] * k + 8; } }),
    metallic: set([[226, 230, 235], [222, 164, 28], [24, 78, 186], [188, 22, 30], [100, 42, 158], [220, 98, 26], [12, 124, 72], [112, 22, 38], [38, 41, 48]], [212, 217, 224], { ink: '#1b1e23', font: F800, wt: 800, disc: 32, discCol: '#dfe3e8', ring: ['#6d757e', 3], ring2: true, dots: [120, 128, 138],
      px: function (i, o, n, cap) { var v = (i / TW) | 0, l = FIELD.l[v], s = FIELD.s[i], k = 0.86 + (l - 0.5) * 0.34 + (FIELD.a[i] - 0.5) * 0.12, sp = s > 0.9 ? (s - 0.9) * 620 : 0; o[0] = o[0] * k + sp; o[1] = o[1] * k + sp; o[2] = o[2] * k + sp; } }),
    galaxy: set([[236, 234, 250], [255, 196, 40], [30, 104, 255], [255, 38, 38], [142, 58, 236], [255, 122, 34], [16, 186, 104], [168, 18, 56], [26, 26, 40]], [232, 229, 248], { ink: '#ffffff', font: F800, wt: 800, disc: 32, discCol: '#0b0a20', ring: ['#e9c25e', 3.4], dots: [142, 58, 236],
      px: function (i, o, n, cap) {
        var j = shiftField(i, n), a = FIELD.w[j], b = FIELD.a[j], c = FIELD.b[j], s = FIELD.s[j], q, k;
        if (cap || n === 0) { k = 1 - smooth(0.45, 0.75, b) * 0.2; o[0] = o[0] * k - 6 * c; o[1] = o[1] * k - 14 * c; o[2] = o[2] * (k * 0.5 + 0.5); return; }
        var S0 = [o[0], o[1], o[2]]; k = 0.24 + smooth(0.3, 0.68, b) * 0.86; var h = smooth(0.52, 0.8, a) * (n === 8 ? 0.3 : 0.62), t = smooth(0.55, 0.8, c) * (n === 7 || n === 15 ? 0.12 : 0.35), tw = n % 8 === 2 || n % 8 === 6 ? [90, 60, 220] : [60, 120, 255];
        for (q = 0; q < 3; q++) { o[q] = o[q] * k + [10, 6, 26][q]; o[q] += (tw[q] - o[q]) * t * 0.6; o[q] += (Math.min(255, S0[q] * 0.55 + 125) - o[q]) * h * 0.7; }
        if (s > 0.955) { k = Math.min(1, (s - 0.955) * 60); for (q = 0; q < 3; q++) o[q] += (255 - o[q]) * k; }
      } })
  };
  function shiftField(i, n) { var u = i % TW, v = (i / TW) | 0; if (n % 2) v = TH - 1 - v; return v * TW + (u + n * 67) % TW; } // same noise, turned round the axis: every ball gets its own marbling
  function ballGeo() {
    if (GEO) return GEO; var N = TW * TH, lat = new Float32Array(TH), dsc = new Float32Array(N), X = new Float32Array(N), Y = new Float32Array(N), i = 0;
    for (var v = 0; v < TH; v++) { lat[v] = PI / 2 - (v + 0.5) / TH * PI; var cl = Math.cos(lat[v]); for (var u = 0; u < TW; u++, i++) { var lon = (u + 0.5) / TW * TAU - PI; X[i] = cl * Math.cos(lon); Y[i] = cl * Math.sin(lon); dsc[i] = Math.acos(Math.min(1, Math.abs(X[i]))); } }
    return (GEO = { lat: lat, dsc: dsc, X: X, Y: Y });
  }
  function ballFields() { // seamless noise sampled on the sphere, shared by all sets
    if (FIELD) return FIELD; var g = ballGeo(), N = TW * TH, a = new Float32Array(N), b = new Float32Array(N), w = new Float32Array(N), s = new Float32Array(N), l = new Float32Array(TH), i = 0, r = rng(99);
    for (var v = 0; v < TH; v++) { var z = Math.sin(g.lat[v]); l[v] = n2(v * 0.9, 3) * 0.6 + n2(v * 0.23, 9) * 0.4; for (var u = 0; u < TW; u++, i++) { var x = g.X[i] * 1.7 + 9, y = g.Y[i] * 1.7 + 5, zz = z * 1.7 + 7; a[i] = fbm3(x, y, zz, 3); b[i] = fbm3(x * 1.8 + 20, y * 1.8, zz * 1.8 + 4, 2); w[i] = n3(x * 1.15 + a[i] * 3.2, y * 1.15 + b[i] * 3.2, zz * 1.15 + a[i] * 2.4); s[i] = r(); } }
    return (FIELD = { a: a, b: b, w: w, s: s, l: l });
  }
  function clean(id) { return BALLS.hasOwnProperty(id) ? id : 'classic'; }
  function ballTexture(id, n) {
    id = clean(id); n = clamp(Math.round(n) || 0, 0, 15);
    return texCache('ball|' + id + '|' + n, function () { return drawBall(BALLS[id], n); });
  }
  function drawBall(S, n) {
    var G = ballGeo(), cv = mk(TW, TH), c = cv.getContext('2d', { willReadFrequently: true }), im = c.createImageData(TW, TH), d = im.data, stripe = n > 8, col = S.col[stripe ? n - 8 : n], wh = S.white, o = [0, 0, 0];
    if (S.px) ballFields();
    var bandA = 34 * DEG, aaw = 1.6 * PI / TH, discA = (S.disc || 31) * DEG, dc = S.discCol ? rgb(S.discCol) : [Math.min(255, S.white[0]), S.white[1], S.white[2]], i = 0, k, q, dotR = (S.dotR || 6.5) * DEG;
    if (!S.discCol && S.white[0] < 60) dc = [255, 255, 255];
    for (var v = 0; v < TH; v++) {
      var la = Math.abs(G.lat[v]), cap = stripe ? clamp((la - bandA) / aaw + 0.5, 0, 1) : 0, pin = stripe && S.pin ? clamp(1.5 - Math.abs(la - bandA - 0.045) / 0.013, 0, 1) : 0, glow = stripe && S.neon ? Math.exp(-Math.max(0, la - bandA) * 9) * 0.42 : 0, core = stripe && S.neon ? Math.max(0, 1 - Math.abs(la - bandA + 0.05) / 0.035) * 0.55 : 0;
      for (var u = 0; u < TW; u++, i++) {
        if (cap < 1) { o[0] = col[0]; o[1] = col[1]; o[2] = col[2]; if (S.px) S.px(i, o, n, false, la); if (core) for (q = 0; q < 3; q++) o[q] += (255 - o[q]) * core; }
        if (cap > 0) { var r = o[0], g = o[1], b = o[2]; o[0] = wh[0]; o[1] = wh[1]; o[2] = wh[2]; if (S.px) S.px(i, o, n, true, la); if (glow) for (q = 0; q < 3; q++) o[q] += (col[q] - o[q]) * glow; if (cap < 1) { o[0] = r + (o[0] - r) * cap; o[1] = g + (o[1] - g) * cap; o[2] = b + (o[2] - b) * cap; } }
        if (pin) for (q = 0; q < 3; q++) o[q] += (S.pin[q] - o[q]) * pin;
        if (n === 0) { // spots on the cue ball show the spin
          var z = Math.sin(G.lat[v]), m = S.one ? Math.abs(G.X[i]) : Math.max(Math.abs(G.X[i]), Math.abs(G.Y[i]), Math.abs(z)); if (m > 0.97) { k = clamp((dotR - Math.acos(Math.min(1, m))) / aaw + 0.5, 0, 1); for (q = 0; q < 3; q++) o[q] += (S.dots[q] - o[q]) * k; }
        } else { k = clamp((discA - G.dsc[i]) / aaw + 0.5, 0, 1); if (k > 0) for (q = 0; q < 3; q++) o[q] += (dc[q] - o[q]) * k; }
        var j = i * 4; d[j] = o[0]; d[j + 1] = o[1]; d[j + 2] = o[2]; d[j + 3] = 255;
      }
    }
    c.putImageData(im, 0, 0);
    if (n > 0) {
      var txt = String(n), two = n > 9, sz = (two ? 50 : 56) * (S.big || 1), rr = (S.disc || 31) / 180 * TH;
      [TW / 2, 0, TW].forEach(function (cx) {
        c.save(); c.translate(cx, TH / 2);
        if (S.neon) { circ(c, 0, 0, rr - 3.5); c.strokeStyle = 'rgb(' + (n === 8 ? '235,240,255' : col.join(',')) + ')'; c.lineWidth = 5; c.stroke(); }
        if (S.ring) { circ(c, 0, 0, rr - S.ring[1] * 0.5 - 1); c.strokeStyle = S.ring[0]; c.lineWidth = S.ring[1]; c.stroke(); }
        if (S.ring2) { circ(c, 0, 0, rr - 7.5); c.strokeStyle = 'rgb(' + col.join(',') + ')'; c.lineWidth = 3; c.stroke(); }
        c.font = S.wt + ' ' + Math.round(sz * (S.ring2 ? 0.84 : 0.96)) + 'px ' + S.font; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.scale(two ? (S.ring2 ? 0.68 : 0.74) : 0.92, 1);
        var mt = c.measureText(txt), up = mt.actualBoundingBoxAscent || sz * 0.72, dn = mt.actualBoundingBoxDescent || 0, by = (up - dn) / 2 - (n === 6 || n === 9 ? 3 : 0); // optically centred whatever the font
        if (S.neon) { c.shadowColor = 'rgb(' + col.join(',') + ')'; c.shadowBlur = 8; }
        c.fillStyle = S.ink; c.fillText(txt, 0, by); if (n === 6 || n === 9) c.fillRect(-13, by + dn + 4, 26, 5);
        c.restore();
      });
    }
    return cv;
  }
  function ballColor(id, n) { var S = BALLS[clean(id)]; n = clamp(Math.round(n) || 0, 0, 15); return 'rgb(' + S.col[n > 8 ? n - 8 : n].join(',') + ')'; }

  // shaded sphere for store pictures: same light as the table (soft bar lamp, hot spot, cloth bounce)
  function sphere(c, x, y, r, tex, yaw, pitch, roll, bounce) {
    var S = Math.ceil(r * 2 + 4), cv = mk(S, S), k = cv.getContext('2d'), im = k.createImageData(S, S), o = im.data, td = tex.getContext('2d').getImageData(0, 0, TW, TH).data, h = S / 2;
    var L = [-0.32, -0.45, -1], l = Math.sqrt(L[0] * L[0] + L[1] * L[1] + 1); L = [L[0] / l, L[1] / l, L[2] / l]; var Hx = L[0], Hy = L[1], Hz = L[2] - 1; l = Math.sqrt(Hx * Hx + Hy * Hy + Hz * Hz); Hx /= l; Hy /= l; Hz /= l;
    var cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll), B = rgb(bounce || '#2a6a5c');
    for (var j = 0; j < S; j++) for (var i = 0; i < S; i++) {
      var px = (i + 0.5 - h) / r, py = (j + 0.5 - h) / r, d = hyp(px, py), cov = clamp((1 - d) * r + 0.5, 0, 1); if (cov <= 0) continue; if (d > 0.995) { px *= 0.995 / d; py *= 0.995 / d; }
      var pz = Math.sqrt(Math.max(0, 1 - px * px - py * py)), a = px * cr + py * sr, b = -px * sr + py * cr, e = b * cp - pz * sp, f = b * sp + pz * cp, X = f * cy - a * sy, Y = f * sy + a * cy, Z = -e;
      var tu = (Math.atan2(Y, X) / TAU + 0.5) * TW - 0.5, tv = Math.acos(clamp(Z, -1, 1)) / PI * TH - 0.5, u0 = Math.floor(tu), v0 = Math.max(0, Math.floor(tv)), fu = tu - u0, fv = clamp(tv - v0, 0, 1), v1 = Math.min(TH - 1, v0 + 1), u1 = (u0 + 1 + TW) % TW; u0 = (u0 + TW) % TW;
      var diff = Math.max(0, px * L[0] + py * L[1] - pz * L[2]), nh = Math.max(0, px * Hx + py * Hy - pz * Hz), sh = (0.26 + 0.88 * diff) * (0.76 + 0.24 * pz), rz = 1 - 2 * pz * pz, bar = 0;
      if (rz < -0.05) { var lx = 2 * pz * px / -rz + 0.2, ly = 2 * pz * py / -rz + 0.28; bar = clamp((0.4 - Math.abs(lx + 0.05)) / 0.08, 0, 1) * clamp((0.12 - Math.abs(ly + 0.14)) / 0.05, 0, 1); }
      var spc = 255 * (0.46 * bar + 0.6 * Math.pow(nh, 160) + 0.13 * Math.pow(nh, 12)), rm = Math.pow(1 - pz, 2.2) * (0.3 + 0.7 * Math.max(0, px * 0.55 + py * 0.8)) * 0.9, q = (j * S + i) * 4;
      for (var m = 0; m < 3; m++) { var A = td[(v0 * TW + u0) * 4 + m], C = td[(v0 * TW + u1) * 4 + m], D = td[(v1 * TW + u0) * 4 + m], E = td[(v1 * TW + u1) * 4 + m], t = A + (C - A) * fu; t += ((D + (E - D) * fu) - t) * fv; o[q + m] = t * sh + spc + rm * B[m]; }
      o[q + 3] = cov * 255;
    }
    k.putImageData(im, 0, 0); c.drawImage(cv, x - h, y - h);
  }

  /* ------------------------------------------------------------------ */
  /* Cues: the workshop                                                 */
  /* ------------------------------------------------------------------ */
  // A cue is painted flat into its own layer (tip at u = 0, butt at u = L, across = y), part by part: shaft, ferrule, tip,
  // joint, forearm, wrap, sleeve, rings, cap. The round shading goes on last, over whatever outline the parts left behind.
  // Zone painters get (c, len, h, z): x 0..len, y -h..h, z = { q: size unit, hw(x): half width, rnd, S, K }.
  function Kit(c, L, w0, w1, S, seed) {
    var K = { c: c, L: L, S: S, q: w1 / 46, w1: w1, rnd: rng(seed), rs: S <= 0.7 ? 0.9 : S <= 1.4 ? 1.5 : 2.4 };
    K.hw = function (u) { return (w0 + (w1 - w0) * Math.pow(clamp(u / L, 0, 1), 0.85)) / 2; };
    K.path = function (a, b) { var n = Math.max(1, Math.ceil((b - a) / (L * 0.04))), i, u; c.beginPath(); for (i = 0; i <= n; i++) { u = a + (b - a) * i / n; c.lineTo(u, -K.hw(u)); } for (i = n; i >= 0; i--) { u = a + (b - a) * i / n; c.lineTo(u, K.hw(u)); } c.closePath(); };
    K.band = function (a, b, fill) { K.path(a, b); c.fillStyle = fill; c.fill(); };
    K.cross = function (m, u) { m = MET[m] || m; var h = K.hw(u); return lin(c, 0, -h, 0, h, [0, m[1], 0.14, m[2], 0.26, m[4], 0.36, m[3], 0.52, m[2], 0.7, m[1], 0.86, m[2], 1, m[0]]); };
    K.zone = function (a, b, fn) { c.save(); K.path(a, b); c.clip(); c.translate(a, 0); fn(c, b - a, K.hw(b), { q: K.q, S: S, rnd: K.rnd, K: K, hw: function (x) { return K.hw(a + x); }, rs: K.rs }); c.restore(); };
    // rings: [metal or colour, width in units, ...] starting at u, returns the end
    K.rings = function (u, list) { for (var i = 0; i < list.length; i += 2) { var w = list[i + 1] * K.q, m = list[i]; K.band(u, u + w, MET[m] ? K.cross(m, u + w) : m); if (MET[m] && w > 3.5 * K.q) { K.band(u, u + 0.7 * K.q, blk(0.35)); K.band(u + w - 0.7 * K.q, u + w, blk(0.45)); } u += w; } return u; };
    K.ringW = function (list) { var w = 0; for (var i = 1; i < list.length; i += 2) w += list[i] * K.q; return w; };
    return K;
  }
  function wood(name) { // veneers for cues, picked by name
    var o = {
      maple: { cols: ['#c9a468', '#e2c48d', '#f0d9ac', '#f9ebcb'], ring: 0.16, rings: 0.3, warp: 3, fibre: 0.3, seed: 31 },
      flame: { cols: ['#a9712c', '#d49c4f', '#eec380', '#fbe2b0'], ring: 0.1, rings: 0.16, warp: 3, fibre: 0.2, curl: [0.12, 0.75], seed: 32 },
      ash: { cols: ['#a78a5c', '#cdb283', '#e5cfa5', '#f4e6c6'], ring: 0.22, rings: 0.62, cath: 26, warp: 4, fibre: 0.3, pore: 2, seed: 33 },
      sapele: { cols: ['#3f160a', '#6a2c14', '#8f4422', '#b2633a'], ring: 0.12, rings: 0.3, warp: 4, fibre: 0.4, pore: 1.2, curl: [0.05, 0.3], seed: 34 },
      rose: { cols: ['#1d0806', '#48150d', '#742a18', '#a34a2a'], ring: 0.24, rings: 0.7, warp: 7, fibre: 0.3, seed: 35 },
      ebony: { cols: ['#060505', '#100e0d', '#1c1917', '#332c28'], ring: 0.2, rings: 0.4, warp: 4, fibre: 0.4, seed: 36 },
      walnut: { cols: ['#24140b', '#452a19', '#6a4529', '#90653f'], ring: 0.2, rings: 0.5, warp: 7, swirl: 16, fibre: 0.3, seed: 37 },
      teal: { cols: ['#0b3b38', '#14605a', '#1f837a', '#46ab9f'], ring: 0.16, rings: 0.34, warp: 4, fibre: 0.4, seed: 38 }
    }[name];
    return function (c, len, h, z) { var t = woodTex('cue' + name, 600, 64, z.rs, o); c.drawImage(t, 0, 0, Math.min(t.width, len * z.rs / z.q), t.height, 0, -h, len, h * 2); };
  }
  function burr(c, len, h, z) { var t = burrTex('cueburr', 600, 64, z.rs, ['#1d0a04', '#4a1f0c', '#7c3d18', '#aa6530', '#d59d58'], 7, 0.062); c.drawImage(t, 0, 0, Math.min(t.width, len * z.rs / z.q), t.height, 0, -h, len, h * 2); }
  // classic spliced points: base at x = b (full width), sharp end at x = a. rows: front point plus the two at the edges
  function points(c, a, b, z, cols, turn) {
    var hb = z.hw(b); (turn ? [-0.52, 0.52] : [0, -1, 1]).forEach(function (v) {
      cols.forEach(function (col, i) { var k = 1 - i * 0.2, w = hb * (turn ? 0.5 : 0.46) * k, y = v * hb, a2 = a + (b - a) * i * 0.11; poly(c, [a2, y * z.hw(a) / hb, b + 1, y - w, b + 1, y + w]); c.fillStyle = col; c.fill(); });
    });
  }
  function txt(c, s, x, y, px, fill, font, align) { c.font = (font || '700') + ' ' + px + 'px "Segoe UI", Arial, Helvetica, sans-serif'; c.textAlign = align || 'center'; c.textBaseline = 'middle'; c.fillStyle = fill; c.fillText(s, x, y); }

  /* wraps */
  var WRAP = {
    linen: function (a, b) { return function (c, len, h, z) { c.fillStyle = a; c.fillRect(0, -h, len, h * 2); var p = 2.3 * z.q; for (var x = 0, i = 0; x < len; x += p, i++) { c.fillStyle = blk(0.26); c.fillRect(x, -h, p * 0.3, h * 2); c.fillStyle = wht(0.07); c.fillRect(x + p * 0.5, -h, p * 0.25, h * 2); } var n = len * h * 0.05 / (z.q * z.q); for (i = 0; i < n; i++) { x = z.rnd() * len; var y = (z.rnd() * 2 - 1) * h; c.fillStyle = rgba(b, 0.4 + z.rnd() * 0.5); c.fillRect(x - x % p + p * 0.32, y, p * 0.62, 1.2 * z.q + z.rnd() * 3 * z.q); } }; },
    leather: function (a, st) { return function (c, len, h, z) { c.fillStyle = a; c.fillRect(0, -h, len, h * 2); var n = len * h * 0.22 / (z.q * z.q); for (var i = 0; i < n; i++) disc(c, z.rnd() * len, (z.rnd() * 2 - 1) * h, (0.6 + z.rnd() * 1.1) * z.q, z.rnd() < 0.5 ? blk(0.2) : wht(0.08)); if (st) { c.strokeStyle = blk(0.45); c.lineWidth = 1.2 * z.q; line(c, 0, h * 0.18, len, h * 0.18, blk(0.45), 1.3 * z.q); c.lineCap = 'round'; for (var x = 3 * z.q; x < len; x += 7 * z.q) { line(c, x, -h * 0.03, x + 3.6 * z.q, h * 0.39, st, 1.5 * z.q); } c.lineCap = 'butt'; } }; },
    rubber: function (a) { return function (c, len, h, z) { c.fillStyle = a; c.fillRect(0, -h, len, h * 2); for (var x = 2 * z.q; x < len; x += 8 * z.q) { c.fillStyle = blk(0.6); c.fillRect(x, -h, 2.6 * z.q, h * 2); c.fillStyle = wht(0.2); c.fillRect(x + 2.6 * z.q, -h, 1.1 * z.q, h * 2); } }; },
    ray: function (a, b) { return function (c, len, h, z) { c.fillStyle = a; c.fillRect(0, -h, len, h * 2); var p = 3.5 * z.q; for (var x = 0, i = 0; x < len + p; x += p * 0.86, i++) for (var y = -h - (i % 2) * p / 2; y < h + p; y += p) { var k = 0.62 + z.rnd() * 0.5; disc(c, x + (z.rnd() - 0.5) * p * 0.2, y, p * 0.42 * k, b); disc(c, x - p * 0.1, y - p * 0.12, p * 0.14 * k, wht(0.6)); } }; },
    braid: function (a, b, under) { return function (c, len, h, z) { // crossed silk over an inner layer: a row of diamonds
      WRAP.ray(dark(under, 0.35), under)(c, len, h, z); var n = Math.max(3, Math.round(len / (h * 2.1))), p = len / n; c.lineJoin = 'miter';
      for (var k = 0; k < 2; k++) for (var i = -1; i <= n; i++) { var x0 = i * p, s = k ? 1 : -1; poly(c, [x0 - p * 0.16, -h * s, x0 + p * 0.40, -h * s, x0 + p * 1.16, h * s, x0 + p * 0.60, h * s]); c.save(); c.shadowColor = blk(0.6); c.shadowBlur = 3 * z.S; c.shadowOffsetY = 1.5 * z.S; c.fillStyle = lin(c, x0, 0, x0 + p, 0, [0, a, 0.5, b, 1, a]); c.fill(); c.restore(); for (var t = 1; t < 4; t++) { line(c, x0 - p * 0.16 + p * 0.14 * t, -h * s, x0 + p * 0.60 + p * 0.14 * t, h * s, blk(0.22), 0.8 * z.q); } } }; },
    quilt: function (a, stud) { return function (c, len, h, z) { c.fillStyle = a; c.fillRect(0, -h, len, h * 2); var p = h * 1.05, n = Math.round(len / p); p = len / n; for (var i = -1; i <= n; i++) for (var j = -1; j <= 1; j++) { var x = i * p + (j & 1 ? p / 2 : 0), y = j * h * 0.98; lozenge(c, x + p / 2, y, p * 0.5, h * 0.98); c.fillStyle = rad(c, x + p * 0.42, y - h * 0.24, 0, x + p / 2, y, h, [0, lite(a, 0.24), 0.55, a, 1, dark(a, 0.6)]); c.fill(); } for (i = 0; i <= n; i++) { rivet(c, i * p, 0, 2.5 * z.q, stud); rivet(c, i * p + p / 2, -h * 0.98, 2.5 * z.q, stud); rivet(c, i * p + p / 2, h * 0.98, 2.5 * z.q, stud); } }; },
    pin: function (a, b, slant) { return function (c, len, h, z) { c.fillStyle = a; c.fillRect(0, -h, len, h * 2); c.fillStyle = b; if (slant) { var p = 26 * z.q; for (var x = -h * 2; x < len + h * 2; x += p) { poly(c, [x, -h, x + p * 0.3, -h, x + p * 0.3 - h * 1.5, h, x - h * 1.5, h]); c.fill(); poly(c, [x + p * 0.4, -h, x + p * 0.46, -h, x + p * 0.46 - h * 1.5, h, x + p * 0.4 - h * 1.5, h]); c.fill(); } } else for (var i = -3; i <= 3; i++) for (x = 0; x < len; x += 3 * z.q) c.fillRect(x, i * h / 3.2 - 0.6 * z.q, 1.9 * z.q, 1.2 * z.q); }; },
    croc: function (a) { return function (c, len, h, z) { c.fillStyle = dark(a, 0.6); c.fillRect(0, -h, len, h * 2); var p = 11 * z.q; for (var x = 0, i = 0; x < len; x += p, i++) for (var j = -2; j <= 2; j++) { var y = j * h * 0.46 + (i % 2) * h * 0.2 - h * 0.1, r = [p * 0.45, h * 0.21]; rrect(c, x + (p - r[0] * 2) / 2, y - r[1], r[0] * 2, r[1] * 2, 3 * z.q); c.fillStyle = lin(c, x, y - r[1], x + p, y + r[1], [0, lite(a, 0.22), 0.5, a, 1, dark(a, 0.35)]); c.fill(); } }; }
  };

  function paintCue(ctx, x0, L, w0, w1, sc, id) { renderCue(ctx, x0, L, w0, w1, sc, id, true); }
  function renderCue(ctx, x0, L, w0, w1, sc, id, halo) {
    var key = CUES.hasOwnProperty(id) ? id : 'house', d = CUES[key], m = ctx.getTransform ? ctx.getTransform() : null, S = m ? hyp(m.a, m.b) : sc; if (!(S > 0)) S = sc || 1;
    var q = w1 / 46, pad = 32 * q, flat = !!m && Math.abs(m.b) < 1e-6 && Math.abs(m.c) < 1e-6 && m.a > 0 && m.d > 0, dx = flat ? m.a * x0 + m.e : 0, dy = flat ? m.f : 0;
    var px = Math.floor(dx - pad * S), py = Math.floor(dy - (w1 / 2 + pad) * S), cv = mk(Math.ceil((L + pad * 2) * S) + 2, Math.ceil((w1 + pad * 2) * S) + 2), c = cv.getContext('2d'), ox = dx - px, oy = dy - py;
    c.setTransform(S, 0, 0, S, ox, oy);
    var K = Kit(c, L, w0, w1, S, hash(key)), at = d.at || {}, J = L * (at.J || 0.40), WA = L * (at.WA || 0.685), WB = L * (at.WB || 0.865), CP = L * (at.CP || 0.972), FE = 22 * q, TP = 11 * q;
    K.J = J; K.WA = WA; K.WB = WB; K.CP = CP;
    if (d.whole) d.whole(K, c);
    else {
      K.band(CP - 1, L - 4 * q, dark(typeof d.cap === 'string' && !MET[d.cap] ? d.cap : '#111111', 0.2));
      K.zone(WB - 1, CP + 1, d.sleeve || d.fore); K.zone(WA - 1, WB + 1, d.wrap || d.fore); K.zone(J - 1, WA + 1, d.fore);
      // cap: rounded end
      c.save(); var hc = K.hw(L); c.beginPath(); c.moveTo(CP, -K.hw(CP)); c.lineTo(L - 5 * q, -hc); c.quadraticCurveTo(L, -hc, L, -hc * 0.55); c.lineTo(L, hc * 0.55); c.quadraticCurveTo(L, hc, L - 5 * q, hc); c.lineTo(CP, K.hw(CP)); c.closePath(); c.globalCompositeOperation = 'source-over'; c.fillStyle = MET[d.cap] ? K.cross(d.cap, L) : (d.cap || '#111'); c.fill(); if (d.capArt) { c.clip(); c.translate(CP, 0); d.capArt(c, L - CP, hc, { q: q, S: S, rnd: K.rnd, K: K }); } c.restore();
      var r = d.rings || ['silver', 5]; K.rings(WA - K.ringW(r) / 2, r); K.rings(WB - K.ringW(r) / 2, r); K.rings(CP - K.ringW(d.capRings || r) / 2, d.capRings || r);
    }
    if (!d.ownShaft) {
      K.zone(FE - 1, J + 1, typeof d.shaft === 'function' ? d.shaft : wood(d.shaft || 'maple')); if (d.shaftArt) K.zone(FE, J, d.shaftArt);
      var jr = d.joint || ['black', 3, 'steel', 15, 'black', 3]; K.rings(J - K.ringW(jr) * 0.6, jr);
      K.band(TP, FE, d.ferrule || '#f4eedd'); K.band(FE - 1.2 * q, FE, d.ferRing || blk(0.4));
      var h0 = K.hw(0); c.beginPath(); c.moveTo(TP, -K.hw(TP)); c.lineTo(4.5 * q, -h0 + 0.4); c.quadraticCurveTo(-1, 0, 4.5 * q, h0 - 0.4); c.lineTo(TP, K.hw(TP)); c.closePath(); c.fillStyle = d.tip || '#3b74d4'; c.fill();
      K.band(TP - 2.4 * q, TP, dark(d.tip && d.tip[0] === '#' ? d.tip : '#3b2a1c', 0.45));
    }
    // round the stick: whole pixel columns, so there are no seams along the taper
    var g = d.gloss === undefined ? 1 : d.gloss, st = 5, e0 = d.shade ? d.shade[0] * L : -1e9, e1 = d.shade ? d.shade[1] * L : 1e9; c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-atop';
    for (var X = 0; X < cv.width; X += st) { var u = (X + st / 2 - ox) / S; if (u < e0 || u > e1) continue; var h = K.hw(u) * S; c.fillStyle = lin(c, 0, oy - h, 0, oy + h, [0, blk(0.56), 0.08, blk(0.26), 0.17, wht(0.12 * g), 0.25, wht(0.55 * g), 0.31, wht(0.46 * g), 0.4, wht(0.1 * g), 0.55, blk(0.03), 0.78, blk(0.24), 0.94, blk(0.56), 1, blk(0.66)]); c.fillRect(X, 0, st, cv.height); }
    c.restore();
    if (d.post) d.post(K, c);
    ctx.save(); if (flat) { ctx.setTransform(1, 0, 0, 1, 0, 0); } else { ctx.translate(x0, 0); ctx.scale(1 / S, 1 / S); px = -ox; py = -oy; }
    if (d.glow && halo) { ctx.shadowColor = d.glow; ctx.shadowBlur = 15 * q * S; } ctx.drawImage(cv, px, py); ctx.restore();
  }

  /* ------------------------------------------------------------------ */
  /* The thirty-five cues                                               */
  /* ------------------------------------------------------------------ */
  function fill(c, len, h, f) { c.fillStyle = f; c.fillRect(-2, -h - 2, len + 4, h * 2 + 4); }
  function along(c, len, s) { return lin(c, 0, 0, len, 0, s); }
  function glowLine(c, path, col, w, S) { c.save(); c.lineCap = 'round'; c.lineJoin = 'round'; for (var g = 6; g > 0; g--) { path(); c.strokeStyle = rgba(col, 0.05 + 0.035 * (6 - g)); c.lineWidth = w * (1 + g * 0.9); c.stroke(); } path(); c.strokeStyle = lite(col, 0.15); c.lineWidth = w; c.stroke(); path(); c.strokeStyle = lite(col, 0.8); c.lineWidth = w * 0.4; c.stroke(); c.restore(); }
  function gear(c, x, y, r, n, m, a) { m = MET[m]; c.save(); c.translate(x, y); c.rotate(a || 0); function p() { c.beginPath(); for (var i = 0; i < n; i++) { var t = i * TAU / n, d = TAU / n; [[0.0, 1], [0.32, 1], [0.44, 0.82], [0.88, 0.82]].forEach(function (k) { c.lineTo(Math.cos(t + d * k[0]) * r * k[1], Math.sin(t + d * k[0]) * r * k[1]); }); } c.closePath(); } c.save(); c.translate(r * 0.08, r * 0.14); p(); c.fillStyle = blk(0.55); c.fill(); c.restore(); p(); c.fillStyle = lin(c, -r, -r, r, r, [0, m[4], 0.4, m[2], 1, m[1]]); c.fill(); c.strokeStyle = m[0]; c.lineWidth = r * 0.05; c.stroke(); annulus(c, 0, 0, r * 0.5, r * 0.6, rgba(m[0], 0.55)); for (var i = 0; i < 5; i++) { c.rotate(TAU / 5); disc(c, r * 0.36, 0, r * 0.11, m[0]); } disc(c, 0, 0, r * 0.17, m[0]); disc(c, 0, 0, r * 0.1, '#e23b4e'); c.restore(); }
  function feather(c, x, y, l, w, a, col, edge) { c.save(); c.translate(x, y); c.rotate(a); function p() { c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(l * 0.2, -w, l * 0.75, -w * 0.9, l, 0); c.bezierCurveTo(l * 0.75, w * 0.9, l * 0.2, w, 0, 0); c.closePath(); } p(); c.fillStyle = lin(c, 0, 0, l, 0, [0, dark(col, 0.5), 0.6, col, 1, lite(col, 0.4)]); c.fill(); c.save(); p(); c.clip(); c.strokeStyle = rgba(edge, 0.55); c.lineWidth = l * 0.018; for (var i = 1; i < 12; i++) { var t = i / 12 * l; c.beginPath(); c.moveTo(t, 0); c.lineTo(t + w * 0.8, -w); c.moveTo(t, 0); c.lineTo(t + w * 0.8, w); c.stroke(); } c.restore(); p(); c.strokeStyle = edge; c.lineWidth = l * 0.03; c.stroke(); line(c, 0, 0, l * 0.96, 0, edge, l * 0.03); c.restore(); }
  function cloud(c, x, y, s, a, tint) { [[0, 0, 1], [-0.95, 0.22, 0.68], [0.98, 0.2, 0.74], [0.42, -0.42, 0.72], [-0.45, -0.32, 0.66], [1.7, 0.42, 0.44], [-1.65, 0.44, 0.4]].forEach(function (p) { var X = x + p[0] * s, Y = y + p[1] * s, r = s * p[2]; disc(c, X, Y, r, rad(c, X - r * 0.25, Y - r * 0.4, 0, X, Y, r, [0, 'rgba(255,255,255,' + a + ')', 0.6, rgba(tint || '#eaf2fb', a * 0.8), 1, rgba(tint || '#eaf2fb', 0)])); }); }
  function koiFish(c, x, y, l, a, base, spot, rnd) {
    c.save(); c.translate(x + l * 0.06, y + l * 0.1); c.rotate(a); c.scale(l, l); c.fillStyle = blk(0.35); c.beginPath(); c.ellipse(0, 0, 0.5, 0.13, 0, 0, TAU); c.fill(); c.restore();
    c.save(); c.translate(x, y); c.rotate(a); c.scale(l, l); c.fillStyle = rgba(lite(base, 0.3), 0.75);
    c.beginPath(); c.moveTo(-0.36, 0); c.bezierCurveTo(-0.55, -0.05, -0.7, -0.24, -0.88, -0.18); c.bezierCurveTo(-0.74, -0.06, -0.74, 0.04, -0.92, 0.16); c.bezierCurveTo(-0.68, 0.2, -0.54, 0.05, -0.36, 0); c.fill();
    [-1, 1].forEach(function (s) { c.beginPath(); c.moveTo(0.22, s * 0.11); c.quadraticCurveTo(0.1, s * 0.34, -0.06, s * 0.3); c.quadraticCurveTo(0.02, s * 0.18, 0.04, s * 0.12); c.fill(); c.beginPath(); c.moveTo(-0.18, s * 0.08); c.quadraticCurveTo(-0.26, s * 0.2, -0.36, s * 0.17); c.quadraticCurveTo(-0.3, s * 0.1, -0.28, s * 0.05); c.fill(); });
    function b() { c.beginPath(); c.moveTo(0.5, 0); c.bezierCurveTo(0.44, -0.15, 0.05, -0.19, -0.42, -0.03); c.lineTo(-0.42, 0.03); c.bezierCurveTo(0.05, 0.19, 0.44, 0.15, 0.5, 0); c.closePath(); }
    b(); c.fillStyle = lin(c, 0, -0.17, 0, 0.17, [0, dark(base, 0.22), 0.35, lite(base, 0.4), 0.65, base, 1, dark(base, 0.35)]); c.fill(); c.save(); b(); c.clip(); c.fillStyle = spot; [[0.36, 0.03, 0.12, 0.1], [0.1, -0.07, 0.15, 0.1], [-0.14, 0.06, 0.13, 0.09], [-0.34, -0.01, 0.08, 0.07]].forEach(function (s) { c.beginPath(); c.ellipse(s[0], s[1] * (0.6 + rnd()), s[2], s[3], rnd() * 2, 0, TAU); c.fill(); }); c.restore();
    line(c, 0.2, 0, -0.32, 0, rgba(dark(base, 0.4), 0.4), 0.02); c.fillStyle = '#111'; c.beginPath(); c.arc(0.4, -0.075, 0.018, 0, TAU); c.arc(0.4, 0.075, 0.018, 0, TAU); c.fill(); c.restore();
  }
  function scalesArt(c, len, h, z, s, colf) { for (var x = -s, i = 0; x < len + s * 1.8; x += s * 0.62, i++) for (var j = -4; j <= 4; j++) { var t = (j + (i % 2) * 0.5) / 3.6; if (Math.abs(t) > 1.15) continue; var y = Math.sin(clamp(t, -1, 1) * PI / 2) * h * 1.02, r = s * 0.66 * Math.max(0.35, Math.cos(clamp(t, -1, 1) * PI / 2.3)); colf(x, y, s * 0.62, r, i, j); } }
  function dotText(c, s, x, y, p, col) { // LED matrix lettering, 5 x 7
    var F = { A: '7E1111117E', B: '7F49494936', C: '3E41414122', D: '7F4141221C', E: '7F49494941', G: '3E4149497A', I: '00417F4100', K: '7F08142241', L: '7F40404040', N: '7F0408107F', O: '3E4141413E', P: '7F09090906', R: '7F09192946', S: '4649494931', T: '01017F0101', U: '3F4040403F', V: '1F2040201F', Y: '0708700807', '0': '3E5149453E', '1': '00427F4000', '2': '4261514946', '3': '2141454B31', '4': '1814127F10', '5': '2745454539', '6': '3C4A494930', '7': '0171090503', '8': '3649494936', '9': '064949291E', '.': '0060600000', '^': '080C0E0C08', 'v': '0818381808', ' ': '0000000000', '-': '0808080808', '+': '08083E0808', '%': '2313086462' };
    for (var k = 0; k < s.length; k++) { var g = F[s[k]] || F[' ']; for (var i = 0; i < 5; i++) { var b = parseInt(g.substr(i * 2, 2), 16); for (var j = 0; j < 7; j++) { var on = (b >> j) & 1; c.fillStyle = on ? (typeof col === 'function' ? col(k) : col) : wht(0.05); c.fillRect(x + (k * 6 + i) * p, y + (j - 3.5) * p, p * 0.78, p * 0.78); } } } return s.length * 6 * p;
  }
  var CUES = {};

  /* -- common: plain and honest -- */
  CUES.house = { cap: '#1a1a1a', rings: ['#2a1a10', 2], capRings: ['#0c0c0c', 3], joint: ['#5b3a1e', 2.4], gloss: 0.8, tip: '#3f76d2',
    fore: function (c, len, h, z) { wood('maple')(c, len, h, z); points(c, len * 0.18, len, z, ['#5a2f17', '#7d4824']); points(c, len * 0.42, len, z, ['#5a2f17'], true); }, wrap: function (c, len, h, z) { wood('sapele')(c, len, h, z); fill(c, len, h, 'rgba(40,16,6,0.35)'); },
    sleeve: function (c, len, h, z) { wood('sapele')(c, len, h, z); fill(c, len, h, 'rgba(40,16,6,0.35)'); txt(c, 'HOUSE', len * 0.5, 0, 13 * z.q, 'rgba(240,215,170,0.75)', '700'); } };

  CUES.canteen = { shaft: 'ash', cap: '#7d1c1c', rings: ['silver', 4], joint: ['silver', 12, '#b52b2b', 3], tip: '#c43a3a',
    fore: function (c, len, h, z) { wood('ash')(c, len, h, z); [0.72, 0.82, 0.92].forEach(function (k) { c.fillStyle = '#b52b2b'; c.fillRect(len * k, -h, 5 * z.q, h * 2); }); txt(c, 'CANTEEN No 7', len * 0.36, 0, 12 * z.q, 'rgba(120,36,28,0.85)', '800'); },
    wrap: WRAP.linen('#a82a2a', '#f1d9c4'), sleeve: function (c, len, h, z) { gingham(c, len, h, z, '#f7f2e6', '#c22f2f'); } };
  function gingham(c, len, h, z, a, b) { var p = h * 2 / 4; fill(c, len, h, a); c.fillStyle = rgba(b, 0.55); for (var x = 0; x < len; x += p * 2) c.fillRect(x, -h, p, h * 2); for (var y = -h; y < h; y += p * 2) c.fillRect(0, y, len, p); }

  CUES.postie = { shaft: 'maple', cap: '#7c1014', rings: ['brass', 4], joint: ['brass', 14], tip: '#2b4b9b',
    fore: function (c, len, h, z) { fill(c, len, h, '#b3171d'); poly(c, [-2, -h - 2, len * 0.17, 0, -2, h + 2]); c.fillStyle = '#f4ead2'; c.fill(); poly(c, [-2, -h - 2, len * 0.17, 0, -2, h + 2], true); c.strokeStyle = '#8e7a52'; c.lineWidth = 1.6 * z.q; c.stroke(); disc(c, len * 0.17, 0, 6 * z.q, '#7c1014');
      var x = len * 0.52; c.strokeStyle = 'rgba(255,240,225,0.85)'; c.lineWidth = 1.7 * z.q; circ(c, x, 0, h * 0.78); c.stroke(); circ(c, x, 0, h * 0.5); c.stroke(); txt(c, '09.15', x, 0, 9.5 * z.q, 'rgba(255,240,225,0.95)', '700'); for (var j = -2; j <= 2; j++) { c.beginPath(); for (var k = 0; k <= 20; k++) c.lineTo(x + h * 0.9 + k * len * 0.0155, j * h * 0.26 + Math.sin(k * 0.95) * h * 0.09); c.stroke(); } },
    wrap: function (c, len, h, z) { fill(c, len, h, '#b88d5b'); for (var i = 0; i < len / z.q * 2.4; i++) { c.fillStyle = z.rnd() < 0.5 ? 'rgba(90,58,24,0.28)' : 'rgba(255,236,200,0.22)'; c.fillRect(z.rnd() * len, (z.rnd() * 2 - 1) * h, 5 * z.q, 0.8 * z.q); } [0.25, 0.5, 0.75].forEach(function (k) { c.fillStyle = '#e9ddc3'; c.fillRect(len * k, -h, 3 * z.q, h * 2); c.fillStyle = blk(0.3); c.fillRect(len * k + 3 * z.q, -h, 1.2 * z.q, h * 2); }); line(c, 0, 0, len, 0, '#e9ddc3', 2.4 * z.q); },
    sleeve: function (c, len, h, z) { fill(c, len, h, '#f7f1e2'); var p = 13 * z.q; for (var x = -h * 2, i = 0; x < len + h * 2; x += p, i++) { poly(c, [x, -h, x + p * 0.55, -h, x + p * 0.55 - h * 0.9, h, x - h * 0.9, h]); c.fillStyle = i % 2 ? '#2b4b9b' : '#c8202a'; c.fill(); } c.fillStyle = '#f7f1e2'; c.fillRect(0, -h * 0.52, len, h * 1.04); txt(c, 'BY HAND', len / 2, 0, 11 * z.q, '#2b4b9b', '800'); } };

  CUES.forklift = { shaft: 'ash', cap: '#151515', rings: ['steel', 6], joint: ['black', 3, 'steel', 18, 'black', 3], tip: '#222831',
    fore: function (c, len, h, z) { fill(c, len, h, '#f2b705'); c.fillStyle = '#1b1c1e'; [[0.0, 0.05], [0.86, 0.06]].forEach(function (k) { c.fillRect(len * k[0], -h, len * k[1], h * 2); }); rrect(c, len * 0.3, -h * 0.55, len * 0.4, h * 1.1, 4 * z.q); c.fillStyle = '#1b1c1e'; c.fill(); txt(c, 'MAX 2500 KG', len * 0.5, 0.5 * z.q, Math.min(13 * z.q, len * 0.052), '#f6c417', '800'); bolt(c, len * 0.2, 0, 6.5 * z.q, 'steel', 'hex', 0.2); bolt(c, len * 0.79, 0, 6.5 * z.q, 'steel', 'hex', 0.6); for (var i = 0; i < 26; i++) { c.fillStyle = 'rgba(90,60,0,0.28)'; c.fillRect(z.rnd() * len, (z.rnd() * 2 - 1) * h, 3 + z.rnd() * 9 * z.q, 0.9 * z.q); } },
    wrap: WRAP.rubber('#26282b'), sleeve: function (c, len, h, z) { fill(c, len, h, '#f2b705'); var p = 24 * z.q; c.fillStyle = '#1b1c1e'; for (var x = -h * 2; x < len + h * 2; x += p) { poly(c, [x, -h, x + p / 2, -h, x + p / 2 - h * 1.3, h, x - h * 1.3, h]); c.fill(); } } };

  CUES['night-owl'] = { shaft: 'ash', cap: '#14131f', rings: ['antique', 4], joint: ['antique', 12], tip: '#d99a26',
    fore: function (c, len, h, z) { fill(c, len, h, '#2b2331'); var s = 17 * z.q, col = ['#8a6547', '#6b4a38', '#a98159', '#544056']; scalesArt(c, len, h, z, s, function (x, y, rx, ry, i, j) { c.beginPath(); c.ellipse(x, y, rx * 1.25, ry * 0.95, 0, PI / 2, PI * 1.5); c.closePath(); c.fillStyle = lin(c, x - rx * 1.2, y, x, y, [0, lite(col[(i * 3 + j + 8) % 4], 0.25), 1, dark(col[(i * 3 + j + 8) % 4], 0.45)]); c.fill(); c.strokeStyle = 'rgba(25,16,24,0.7)'; c.lineWidth = 0.9 * z.q; c.stroke(); line(c, x - rx * 1.1, y, x, y, 'rgba(240,215,170,0.45)', 0.8 * z.q); });
      c.fillStyle = along(c, len, [0, 'rgba(20,16,30,0.9)', 0.16, 'rgba(20,16,30,0.55)', 0.3, 'rgba(20,16,30,0)']); c.fillRect(0, -h, len, h * 2); [-1, 1].forEach(function (k) { var y = k * h * 0.46, x = len * 0.115, r = h * 0.42; disc(c, x, y, r * 1.12, '#d8bd8c'); disc(c, x, y, r, rad(c, x, y, r * 0.2, x, y, r, [0, '#ffd95a', 0.7, '#f39a1b', 1, '#8a4a08'])); disc(c, x, y, r * 0.5, '#0a0810'); disc(c, x - r * 0.2, y - r * 0.22, r * 0.16, '#fff'); }); poly(c, [len * 0.15, 0, len * 0.115, -h * 0.14, len * 0.115, h * 0.14]); c.fillStyle = '#d9a441'; c.fill(); },
    wrap: WRAP.linen('#2a2540', '#8f86b8'), sleeve: function (c, len, h, z) { fill(c, len, h, along(c, len, [0, '#1a1a38', 1, '#2b2a55'])); for (var i = 0; i < 30; i++) disc(c, z.rnd() * len, (z.rnd() * 2 - 1) * h, (0.5 + z.rnd()) * z.q, wht(0.3 + z.rnd() * 0.6)); disc(c, len * 0.5, 0, h * 0.6, '#f6e3a6'); disc(c, len * 0.5 + h * 0.28, -h * 0.12, h * 0.5, '#20204a'); } };

  /* -- rare -- */
  CUES.inkwell = { cap: 'brass', rings: ['brass', 3, '#0f1b3d', 2, 'brass', 3], joint: ['brass', 5, '#101d42', 7, 'brass', 5], tip: '#16275c',
    fore: function (c, len, h, z) { var t = matCache('ink' + z.rs, function () { var W0 = 480 * z.rs, H0 = 60 * z.rs, A = rgb('#f3ead3'), B = rgb('#14265e'), C = rgb('#3454a8'); return pix(W0, H0, function (x, y, o) { var u = x / W0, v = y / z.rs, uu = x / z.rs, e = u * 1.25 - 0.36 + (fbm(uu * 0.022 + 4, v * 0.05 + 2, 4) - 0.5) * 1.15, k = smooth(0.1, 0.13, e), m = smooth(0.13, 0.5, e + (n2(uu * 0.05, v * 0.08) - 0.5) * 0.3), g = smooth(0.04, 0.1, e) * 0.22; for (var j = 0; j < 3; j++) { var i = C[j] + (B[j] - C[j]) * m, p = A[j] + (C[j] - A[j]) * g; o[j] = p + (i - p) * k; } }); });
      c.drawImage(t, 0, -h, len, h * 2); for (var i = 0; i < 13; i++) { var x = len * (0.05 + z.rnd() * 0.34), y = (z.rnd() * 2 - 1) * h * 0.8, r = (0.8 + z.rnd() * z.rnd() * 5) * z.q; disc(c, x, y, r, '#16285f'); disc(c, x - r * 0.3, y - r * 0.3, r * 0.2, wht(0.6)); }
      c.save(); c.translate(len * 0.7, 0); var n = h * 1.2; c.beginPath(); c.moveTo(-n * 2.6, 0); c.bezierCurveTo(-n * 1.5, -n * 0.2, -n * 0.9, -n * 0.74, 0, -n * 0.62); c.lineTo(n * 0.7, -n * 0.62); c.lineTo(n * 0.7, n * 0.62); c.lineTo(0, n * 0.62); c.bezierCurveTo(-n * 0.9, n * 0.74, -n * 1.5, n * 0.2, -n * 2.6, 0); c.closePath(); c.save(); c.shadowColor = blk(0.6); c.shadowBlur = 5 * z.S; c.shadowOffsetY = 2 * z.S; c.fillStyle = goldGrad(c, -n * 2, -n, n, n); c.fill(); c.restore(); line(c, -n * 2.5, 0, -n * 0.3, 0, '#3d2a05', 1.5 * z.q); disc(c, -n * 0.28, 0, 3.4 * z.q, '#101d42'); c.restore(); },
    wrap: WRAP.leather('#15224f', '#d8b25a'), sleeve: function (c, len, h, z) { fill(c, len, h, '#f6eeda'); for (var j = -3; j <= 3; j++) line(c, 0, j * h * 0.3, len, j * h * 0.3, 'rgba(90,130,200,0.45)', 0.9 * z.q); c.strokeStyle = '#1a2d6b'; c.lineWidth = 1.7 * z.q; [-0.32, 0.28].forEach(function (y) { c.beginPath(); for (var x = len * 0.08, i = 0; x < len * 0.92; x += 1.6 * z.q, i++) c.lineTo(x + Math.sin(i * 1.3) * 1.6 * z.q, y * h + Math.cos(i * 1.3) * h * 0.24 * n2(i * 0.31, y * 9)); c.stroke(); }); } };

  CUES.skyline = { shaft: 'maple', cap: '#10122a', rings: ['silver', 4], joint: ['silver', 4, '#ff9d5c', 3, 'silver', 9], tip: '#4a5bb8',
    fore: skylineArt, wrap: WRAP.leather('#1d2042', '#8c93d6'), sleeve: function (c, len, h, z) { fill(c, len, h, '#151833'); var p = 7.5 * z.q; for (var x = p * 0.6; x < len; x += p) for (var y = -h + p * 0.5; y < h; y += p) { c.fillStyle = z.rnd() < 0.5 ? ['#ffd98a', '#ffc15e', '#fff0c4'][(z.rnd() * 3) | 0] : '#262b55'; c.fillRect(x, y, p * 0.56, p * 0.62); } } };
  function skylineArt(c, len, h, z) { fill(c, len, h, along(c, len, [0, '#ffb067', 0.25, '#f0718a', 0.55, '#7a4aa8', 1, '#232457'])); disc(c, len * 0.13, -h * 0.02, h * 0.55, rad(c, len * 0.13, 0, 0, len * 0.13, 0, h * 0.55, [0, '#fff6d0', 0.55, '#ffe08a', 1, 'rgba(255,190,110,0.2)'])); var x = 0, r = z.rnd;
    [[0.55, '#5b3a7a', 0.55], [1, '#171a3a', 1]].forEach(function (L, k) { for (x = -4; x < len;) { var w = (11 + r() * 17) * z.q, t = (0.25 + r() * 0.95) * h * (k ? 1.08 : 1.6), y = h - t; c.fillStyle = L[1]; c.fillRect(x, y, w, t + 2); if (r() < 0.4) { c.fillRect(x + w * 0.44, y - h * 0.22, w * 0.1, h * 0.24); } if (r() < 0.3) c.fillRect(x + w * 0.2, y - h * 0.1, w * 0.6, h * 0.12); if (k) for (var a = x + 2.4 * z.q; a < x + w - 2.6 * z.q; a += 4 * z.q) for (var b = y + 2.6 * z.q; b < h; b += 4.4 * z.q) if (r() < 0.55) { c.fillStyle = r() < 0.8 ? '#ffd57a' : '#9fe0ff'; c.fillRect(a, b, 2 * z.q, 2.5 * z.q); } x += w + (k ? 0.8 : 3) * z.q; } }); }

  CUES.mainframe = { shaft: 'ash', cap: '#c9c2ae', rings: ['#b9b29d', 3, '#22292b', 2, '#b9b29d', 3], joint: ['#b9b29d', 5, '#22292b', 7, '#b9b29d', 5], tip: '#2b9f6c',
    fore: function (c, len, h, z) { fill(c, len, h, '#1b2224'); // cabinet panels, neat green traces, blinking lamps and two tape reels
      c.lineWidth = 1.3 * z.q; for (var j = -4; j <= 4; j++) { var y = j * h * 0.21, x = 0; c.beginPath(); c.moveTo(0, y); while (x < len) { x += (18 + z.rnd() * 50) * z.q; c.lineTo(x, y); if (z.rnd() < 0.5) { var d = (z.rnd() < 0.5 ? -1 : 1) * h * 0.105; x += h * 0.105; y += d; c.lineTo(x, y); } } c.strokeStyle = j % 2 ? 'rgba(74,222,150,0.75)' : 'rgba(46,150,104,0.8)'; c.stroke(); }
      for (var i = 0; i < 26; i++) { x = z.rnd() * len; y = (((z.rnd() * 9) | 0) - 4) * h * 0.21; disc(c, x, y, 2.5 * z.q, '#6dffb4'); disc(c, x, y, 1.1 * z.q, '#0c1412'); }
      [[0.2, 0.13], [0.74, 0.13]].forEach(function (p) { var a = len * p[0], w = Math.max(len * p[1], h * 1.7); rrect(c, a - w / 2, -h * 0.74, w, h * 1.48, 3 * z.q); c.fillStyle = '#d5ceb9'; c.fill(); c.strokeStyle = '#0c1011'; c.lineWidth = 1.2 * z.q; c.stroke(); }); [0.2 * len - h * 0.4, 0.2 * len + h * 0.4].forEach(function (a) { disc(c, a, 0, h * 0.36, '#2b3336'); annulus(c, a, 0, h * 0.18, h * 0.31, '#6d4a2c'); disc(c, a, 0, h * 0.12, '#e8e3d2'); for (var k = 0; k < 3; k++) disc(c, a + Math.cos(k * 2.09) * h * 0.24, Math.sin(k * 2.09) * h * 0.24, 1.4 * z.q, '#d5ceb9'); });
      for (i = 0; i < 6; i++) for (j = 0; j < 3; j++) { var q = len * 0.74 + (i - 2.5) * h * 0.25; disc(c, q, (j - 1) * h * 0.38, 2.7 * z.q, ['#ff5747', '#ffc53d', '#59f29c', '#33413f'][(i * 5 + j * 3) % 4]); } },
    wrap: WRAP.rubber('#2a3235'), sleeve: function (c, len, h, z) { fill(c, len, h, '#ecdfb8'); c.fillStyle = 'rgba(160,120,60,0.4)'; for (var j = -2; j <= 2; j++) c.fillRect(0, j * h * 0.36 - 0.4 * z.q, len, 0.8 * z.q); c.fillStyle = '#1b2224'; for (var x = 6 * z.q; x < len - 6 * z.q; x += 7 * z.q) for (j = -2; j <= 2; j++) if (z.rnd() < 0.45) c.fillRect(x, j * h * 0.36 - 3 * z.q, 3 * z.q, 6 * z.q); } };

  CUES.elevator = { shaft: 'maple', cap: 'brass', rings: ['brass', 6], joint: ['brass', 18], tip: '#7a1722',
    fore: function (c, len, h, z) { var t = brushTex('lift', 600, 64, z.rs, ['#6f7378', '#a6abaf', '#c9cccd', '#e6e8e8'], 5, 0.7); c.drawImage(t, 0, -h, len, h * 2); rrect(c, len * 0.04, -h * 0.62, len * 0.3, h * 1.24, 5 * z.q); c.fillStyle = '#8a6a2c'; c.fill(); rrect(c, len * 0.05, -h * 0.5, len * 0.28, h, 4 * z.q); c.fillStyle = '#120b06'; c.fill(); var p = Math.min(h * 0.115, len * 0.28 / 26); dotText(c, '94 ^', len * 0.19 - p * 11.5, 0, p, '#ffb12e');
      var fl = ['G', '1', '2', '5', '9', '20', '47', '94'], a = len * 0.42, b = len * 0.95, s = (b - a) / 7, r = Math.min(h * 0.44, s * 0.4); line(c, a, 0, b, 0, 'rgba(60,44,12,0.7)', 2 * z.q); fl.forEach(function (f, i) { var x = a + s * i, on = i === 7; disc(c, x, 0, r * 1.16, '#7d5c1f'); disc(c, x, 0, r, on ? rad(c, x, 0, 0, x, 0, r, [0, '#fff7d6', 1, '#ffb12e']) : lin(c, x - r, -r, x + r, r, [0, '#ffffff', 1, '#a9adb0'])); txt(c, f, x, 0.5 * z.q, r * 1.02, on ? '#7a3b00' : '#33383c', '800'); }); },
    wrap: function (c, len, h, z) { fill(c, len, h, '#7a1420'); var p = h * 1.0; for (var x = 0, i = 0; x < len + p; x += p / 2, i++) for (var y = -h + (i % 2) * p * 0.5; y <= h; y += p) { lozenge(c, x, y, p * 0.2, p * 0.2); c.fillStyle = '#d2a24a'; c.fill(); } for (i = 0; i < len * h * 0.12 / z.q; i++) { c.fillStyle = blk(0.14); c.fillRect(z.rnd() * len, (z.rnd() * 2 - 1) * h, 1.2 * z.q, 2.4 * z.q); } },
    sleeve: function (c, len, h, z) { fill(c, len, h, '#17181a'); [[0.3, -1, '#59f29c'], [0.7, 1, '#ff5747']].forEach(function (k) { var x = len * k[0], s = h * 0.62; c.fillStyle = rad(c, x, 0, 0, x, 0, h * 1.3, [0, rgba(k[2], 0.45), 1, rgba(k[2], 0)]); c.fillRect(x - h * 1.3, -h, h * 2.6, h * 2); poly(c, [x + k[1] * s * 0.7, 0, x - k[1] * s * 0.55, -s, x - k[1] * s * 0.55, s]); c.fillStyle = k[2]; c.fill(); }); } };

  CUES.tidebreaker = { shaft: 'maple', cap: '#0b2a4a', rings: ['silver', 4], joint: ['silver', 5, '#0b2a4a', 6, 'silver', 5], tip: '#1f86b8',
    fore: function (c, len, h, z) { fill(c, len, h, along(c, len, [0, '#bfeaf2', 0.3, '#4fb6d2', 0.65, '#1a6fa5', 1, '#0c3560'])); // rolling breakers
      var cols = ['#7fd3e6', '#3ba5cc', '#1f7fb4', '#145d92', '#0d4273']; for (var k = 0; k < 5; k++) { var y0 = -h * 0.62 + k * h * 0.4, l = (74 - k * 5) * z.q, a = h * 0.30; var path = function (dy) { c.beginPath(); c.moveTo(-10, h + 9); c.lineTo(-10, y0 + dy); for (var x = -((k * 37) % 74) * z.q; x < len + l; x += l) { c.bezierCurveTo(x + l * 0.28, y0 + dy, x + l * 0.42, y0 + dy - a * 1.5, x + l * 0.66, y0 + dy - a * 1.1); c.bezierCurveTo(x + l * 0.84, y0 + dy - a * 0.8, x + l * 0.82, y0 + dy - a * 0.15, x + l * 0.68, y0 + dy - a * 0.25); c.bezierCurveTo(x + l * 0.74, y0 + dy + a * 0.2, x + l * 0.9, y0 + dy + a * 0.1, x + l, y0 + dy); } c.lineTo(len + l, h + 9); c.closePath(); }; path(0); c.fillStyle = cols[k]; c.fill(); c.strokeStyle = 'rgba(245,253,255,0.95)'; c.lineWidth = 2.3 * z.q; c.stroke(); path(h * 0.13); c.strokeStyle = 'rgba(210,243,252,0.35)'; c.lineWidth = 1.1 * z.q; c.stroke(); }
      for (k = 0; k < 40; k++) disc(c, z.rnd() * len, (z.rnd() * 1.5 - 1) * h, (0.5 + z.rnd() * 1.6) * z.q, wht(0.85)); },
    wrap: WRAP.linen('#113a63', '#cfe9f5'), sleeve: function (c, len, h, z) { fill(c, len, h, '#0d3a66'); var r = h * 0.52; for (var i = 0, x = len + r; x > -r; x -= r * 0.52, i++) for (var y = -h - (i % 2) * r; y <= h + r; y += r * 2) [1, 0.74, 0.48, 0.22].forEach(function (k, j) { disc(c, x, y, r * k, j % 2 ? '#0d3a66' : '#8fd6ea'); }); } };

  CUES.greenhouse = { shaft: 'maple', cap: '#123524', rings: ['brass', 4], joint: ['brass', 5, '#123524', 6, 'brass', 5], tip: '#2f8f57',
    fore: function (c, len, h, z) { fill(c, len, h, along(c, len, [0, '#f2efdd', 0.4, '#dbe8cd', 1, '#0f3a27'])); var cols = ['#0f4a2e', '#1c6b41', '#2f8f57', '#58b26f'];
      function frond(x, y, l, a, col) { c.save(); c.translate(x, y); c.rotate(a); c.strokeStyle = dark(col, 0.25); c.lineWidth = 1.5 * z.q; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-l * 0.5, -l * 0.05, -l, -l * 0.15); c.stroke(); for (var i = 1; i < 17; i++) { var t = i / 17, px = -l * t, py = -l * 0.05 * t * 2 * (0.6 + t * 0.9), s = l * 0.21 * Math.sin(PI * Math.pow(t, 0.62)) * (1 - t * 0.25) + 1; [-1, 1].forEach(function (d) { c.beginPath(); c.moveTo(px, py); c.quadraticCurveTo(px - s * 0.1, py + d * s * 0.75, px - s * 0.72, py + d * s); c.quadraticCurveTo(px - s * 0.62, py + d * s * 0.35, px, py); c.fillStyle = d < 0 ? lite(col, 0.14) : col; c.fill(); }); } c.restore(); }
      for (var i = 0; i < 13; i++) { var k = i / 13; frond(len * (0.24 + k * 0.84), (i % 2 ? 1 : -1) * h * (0.95 - z.rnd() * 0.3), h * (2.5 + z.rnd() * 0.9), (i % 2 ? 1 : -1) * (0.22 + z.rnd() * 0.24), cols[(i * 3) % 4]); } },
    wrap: WRAP.leather('#1a4a31', '#d9c88a'), sleeve: function (c, len, h, z) { fill(c, len, h, along(c, len, [0, '#cfeadf', 0.5, '#9fd0bd', 1, '#d8efe6'])); for (var i = 0; i < 9; i++) { c.beginPath(); c.ellipse(z.rnd() * len, (z.rnd() * 2 - 1) * h, h * 0.5, h * 0.2, z.rnd() * 3, 0, TAU); c.fillStyle = 'rgba(28,107,65,0.55)'; c.fill(); } c.strokeStyle = '#f8fbf7'; c.lineWidth = 2.3 * z.q; for (var x = 0, p = len / 5; x <= len + 1; x += p) { line(c, x, -h, x, h, '#f8fbf7', 2.3 * z.q); } line(c, 0, -h * 0.34, len, -h * 0.34, '#f8fbf7', 1.9 * z.q); line(c, 0, h * 0.4, len, h * 0.4, '#f8fbf7', 1.9 * z.q); } };

  /* -- epic -- */
  CUES.ticker = { shaft: 'maple', cap: 'gold', rings: ['gold', 3, '#0c1210', 3, 'gold', 3], joint: ['gold', 5, '#0c1210', 6, 'gold', 7], tip: '#1d8a55',
    fore: function (c, len, h, z) { fill(c, len, h, '#080d0c'); c.fillStyle = '#e4ba55'; c.fillRect(0, -h * 0.82, len, 1.8 * z.q); c.fillRect(0, h * 0.82 - 1.8 * z.q, len, 1.8 * z.q); var s = 'CPA 412.5 ^1.8  BRK 88.1 v0.4  TEA 7.20 ^3.1  GLD 1945 ^0.6  ', col = [], cur = '#ffc53d'; for (var i = 0; i < s.length; i++) { if (s[i] === '^') cur = '#42f08d'; else if (s[i] === 'v') cur = '#ff5b4d'; else if (s[i] === ' ' && s[i + 1] === ' ') cur = '#ffc53d'; col.push(cur); } var p = h * 0.155, x = 4 * z.q; while (x < len) x += dotText(c, s, x, 0, p, function (k) { return col[k]; }); },
    wrap: WRAP.pin('#18203a', 'rgba(235,238,250,0.75)'), sleeve: function (c, len, h, z) { fill(c, len, h, '#0b1412'); for (var j = -2; j <= 2; j++) line(c, 0, j * h * 0.36, len, j * h * 0.36, 'rgba(120,220,170,0.13)', 0.8 * z.q); var n = 15, p = len / n, y = h * 0.5; for (var i = 0; i < n; i++) { var o = y; y = clamp(h * 0.55 - i / n * h * 1.05 + (z.rnd() - 0.5) * h * 0.6, -h * 0.8, h * 0.8); var up = y < o, cc = up ? '#42f08d' : '#ff5b4d', X = p * (i + 0.5); line(c, X, Math.min(y, o) - h * 0.14, X, Math.max(y, o) + h * 0.14, cc, 1 * z.q); c.fillStyle = cc; c.fillRect(X - p * 0.31, Math.min(y, o), p * 0.62, Math.max(2 * z.q, Math.abs(y - o))); } } };

  CUES.velour = { shaft: 'maple', cap: 'rose', rings: ['rose', 4], joint: ['rose', 6, '#120a10', 5, 'rose', 6], tip: '#4a1230',
    fore: function (c, len, h, z) { fill(c, len, h, along(c, len, [0, '#5d1a3c', 0.5, '#3a0f28', 1, '#14060f'])); var n = Math.round(len / (h * 1.9)), p = len / n; for (var i = -1; i <= n; i++) for (var j = -1; j <= 1; j++) { var x = i * p + (j & 1 ? p / 2 : 0) + p / 2, y = j * h; lozenge(c, x, y, p / 2, h); c.fillStyle = rad(c, x - p * 0.1, y - h * 0.3, 0, x, y, h * 1.05, [0, 'rgba(190,84,132,0.55)', 0.5, 'rgba(90,24,60,0.2)', 1, blk(0.55)]); c.fill(); c.strokeStyle = '#d99682'; c.lineWidth = 1 * z.q; c.stroke(); } for (i = 0; i <= n; i++) { gem(c, i * p, 0, 4.2 * z.q, '#ffd9cf', 6, i); } },
    wrap: WRAP.quilt('#1b0d17', 'rose'), sleeve: function (c, len, h, z) { fill(c, len, h, '#1b0d17'); flourish(c, len / 2, 0, len * 0.94, h * 1.05, 'rose', 1.8 * z.q); } };

  CUES.carrara = { shaft: 'maple', cap: 'gold', rings: ['gold', 8], joint: ['gold', 4, '#f3f1ec', 8, 'gold', 6], ferrule: '#fbfaf5', tip: '#6f7a86',
    fore: function (c, len, h, z) { marbleArt(c, len, h, z); c.strokeStyle = blk(0.25); // one crack, mended with gold
      function crack() { c.beginPath(); var x = len * 0.02, y = -h * 0.5; c.moveTo(x, y); for (var i = 0; i < 26; i++) { x += len * 0.038; y = y * 0.72 + (n2(i * 0.9, 4) - 0.5) * h * 1.5; c.lineTo(x, y); if (i % 6 === 3) { c.lineTo(x + h * 0.5, y + (i % 4 ? 1 : -1) * h * 0.8); c.moveTo(x, y); } } } relief(c, crack, 1.9 * z.q, 'gold'); },
    wrap: WRAP.leather('#3b3f46', '#e2b550'), sleeve: marbleArt };
  function marbleArt(c, len, h, z) { var t = marbleTex('carr', 600, 64, z.rs, { cols: ['#b9bfc5', '#dadde0', '#f1f1ef', '#fbfaf7', '#ffffff'], vein: '#5f6a75', vein2: '#939da6', f: 0.022, seed: 14, sharp: 7, vk: 0.8, vk2: 0.6 }); c.drawImage(t, 0, 0, Math.min(t.width, len * z.rs / z.q), t.height, 0, -h, len, h * 2); }

  CUES.pendulum = { shaft: 'flame', cap: 'brass', rings: ['brass', 3, '#101a3c', 2, 'brass', 3], joint: ['brass', 20], tip: '#23336e',
    fore: function (c, len, h, z) { fill(c, len, h, along(c, len, [0, '#1b2a63', 1, '#0c1433'])); c.strokeStyle = 'rgba(210,170,90,0.22)'; c.lineWidth = 0.9 * z.q; for (var k = 0; k < 16; k++) { circ(c, len * 0.5, 0, h * (0.8 + k * 0.55)); c.stroke(); } var x = h * 0.7, i = 0, r; while (x < len + h) { r = h * [0.86, 0.5, 0.7, 0.42][i % 4]; gear(c, x, [-0.12, 0.42, -0.2, 0.46][i % 4] * h, r, [16, 10, 13, 9][i % 4], i % 2 ? 'copper' : 'brass', i * 0.37); x += r + h * [0.44, 0.62, 0.38, 0.78][i % 4]; i++; } },
    wrap: WRAP.leather('#5a3420', '#e3c384'), sleeve: function (c, len, h, z) { fill(c, len, h, '#101a3c'); var x = len / 2, r = h * 0.9; disc(c, x, 0, r, turned(c, x, 0, 'brass')); disc(c, x, 0, r * 0.86, '#fbf6e6'); for (var i = 0; i < 12; i++) { var a = i * PI / 6; line(c, x + Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62, x + Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78, '#1b2a63', (i % 3 ? 1.2 : 2.4) * z.q); } c.lineCap = 'round'; line(c, x, 0, x - r * 0.3, -r * 0.34, '#14141c', 2.4 * z.q); line(c, x, 0, x + r * 0.5, -r * 0.4, '#14141c', 1.7 * z.q); disc(c, x, 0, 2.2 * z.q, '#c22f3e'); c.lineCap = 'butt'; [-1, 1].forEach(function (s) { gear(c, x + s * h * 1.75, 0, h * 0.62, 12, 'brass', s); gear(c, x + s * h * 2.8, s * h * 0.3, h * 0.42, 9, 'copper', s); }); } };

  function facets(c, len, h, z, s, colf, edge) { // cut planes in three rows
    var n = Math.round(len / s), p = len / n, P2 = [], i, j; for (i = 0; i <= n + 1; i++) { P2[i] = []; for (j = 0; j < 4; j++) P2[i][j] = [i * p - p / 2 + (j % 2 ? p / 2 : 0) + (z.rnd() - 0.5) * p * 0.62, (j / 3 * 2 - 1) * h * 1.06 + (j % 3 ? (z.rnd() - 0.5) * h * 0.36 : 0)]; }
    for (i = 0; i <= n; i++) for (j = 0; j < 3; j++) { var a = P2[i][j], b = P2[i + 1][j], d = P2[i + 1][j + 1], e = P2[i][j + 1]; [[a, b, e], [b, d, e]].forEach(function (t, k) { poly(c, [t[0][0], t[0][1], t[1][0], t[1][1], t[2][0], t[2][1]]); var v = z.rnd(); c.fillStyle = colf(v, i / n, t, k); c.fill(); c.strokeStyle = edge; c.lineWidth = 0.9 * z.q; c.stroke(); }); }
  }
  CUES.glacier = { shaft: 'ash', cap: 'chrome', rings: ['chrome', 4], joint: ['chrome', 6, '#7fd3f2', 4, 'chrome', 8], ferrule: '#f4fbff', tip: '#3fa8d8', glow: 'rgba(130,215,255,0.5)',
    fore: function (c, len, h, z) { var R0 = ['#0f4a7a', '#1c74a8', '#4eaed6', '#8fd6ee', '#c9eefa', '#f4fcff']; facets(c, len, h, z, 21 * z.q, function (v, u, t, k) { var q = clamp(v * 0.72 + (1 - u) * 0.34, 0, 0.999), i = (q * 6) | 0; return lin(c, t[0][0], t[0][1], t[2][0], t[2][1], [0, R0[Math.min(5, i + 1)], 1, R0[i]]); }, 'rgba(245,253,255,0.65)'); for (var i = 0; i < 7; i++) { star(c, z.rnd() * len, (z.rnd() * 1.4 - 0.7) * h, 8 * z.q, 1.2 * z.q, 4); c.fillStyle = '#fff'; c.fill(); } },
    wrap: WRAP.ray('#2c6f97', '#d7f2fc'), sleeve: function (c, len, h, z) { var R0 = ['#2a84b6', '#6cc3e4', '#aee4f5', '#e9f9fe']; facets(c, len, h, z, 24 * z.q, function (v, u, t) { return lin(c, t[0][0], t[0][1], t[2][0], t[2][1], [0, R0[(v * 4) | 0], 1, '#f6fdff']); }, 'rgba(255,255,255,0.8)'); } };

  /* -- legendary -- */
  CUES.meridian = { shaft: 'flame', cap: 'gold', rings: ['gold', 3, '#0d2348', 2, 'gold', 5, '#0d2348', 2, 'gold', 3], joint: ['gold', 4, '#0d2348', 3, 'gold', 12, '#0d2348', 3, 'gold', 4], ferrule: '#fbf5e3', tip: '#1b3f7d', shaftArt: function (c, len, h, z) { points(c, len * 0.72, len, z, ['#caa04a', '#0d2348', '#f2dca0']); },
    fore: function (c, len, h, z) { fill(c, len, h, along(c, len, [0, '#14407a', 0.5, '#0d2f60', 1, '#081c3d'])); // chart: graticule, coasts, compass rose
      var t = matCache('chart' + z.rs, function () { var A = rgb('#1b7f86'), B = rgb('#d9b45c'); return pix(480 * z.rs, 60 * z.rs, function (x, y, o) { var u = x / z.rs * 0.02, v = y / z.rs * 0.034, k = fbm(u + 12, v + 5, 4), l = smooth(0.55, 0.56, k), e = Math.max(0, 1 - Math.abs(k - 0.555) / 0.012); for (var j = 0; j < 3; j++) o[j] = A[j] + (B[j] - A[j]) * e; o[3] = Math.max(l * 150, e * 255); }); }); c.drawImage(t, 0, -h, len, h * 2);
      c.strokeStyle = 'rgba(244,214,134,0.62)'; c.lineWidth = 1 * z.q; var p = h * 1.05, x; for (x = -h; x < len + h; x += p) { c.beginPath(); c.ellipse(x, 0, h * 0.42, h * 1.02, 0, -PI / 2, PI / 2); c.stroke(); } [-0.62, -0.28, 0.28, 0.62].forEach(function (y) { line(c, 0, y * h, len, y * h, 'rgba(244,214,134,0.4)', 0.8 * z.q); }); line(c, 0, 0, len, 0, 'rgba(255,232,160,0.9)', 1.5 * z.q);
      x = len * 0.3; disc(c, x, 0, h * 0.92, 'rgba(7,22,48,0.88)'); c.strokeStyle = '#f0cf7c'; c.lineWidth = 1.3 * z.q; circ(c, x, 0, h * 0.88); c.stroke(); circ(c, x, 0, h * 0.62); c.stroke(); star(c, x, 0, h * 0.72, h * 0.12, 4, PI / 4); c.fillStyle = '#b98a34'; c.fill(); star(c, x, 0, h * 0.95, h * 0.15, 4); c.fillStyle = lin(c, x - h, -h, x + h, h, [0, '#fff8dc', 0.5, '#e9bf5c', 1, '#8f6416']); c.fill(); disc(c, x, 0, 2.6 * z.q, '#c22f3e'); },
    wrap: WRAP.braid('#0d2348', '#2a4f8f', '#f0dfae'), sleeve: function (c, len, h, z) { fill(c, len, h, '#0d2348'); c.fillStyle = '#efcf80'; for (var i = 0, n = len / h > 6.5 ? 60 : 30; i <= n; i++) { var x = i / n * len, t = i % 10 === 0 ? 0.5 : i % 5 === 0 ? 0.36 : 0.22; c.fillRect(x - 0.6 * z.q, -h, 1.2 * z.q, h * t); c.fillRect(x - 0.6 * z.q, h - h * t, 1.2 * z.q, h * t); } txt(c, '0\u00b0', len * 0.5, 0, 17 * z.q, '#ffe6a3', '800'); var e = Math.min(9.5 * z.q, len * 0.07); txt(c, '30\u00b0W', len * 0.17, 0, e, '#efcf80', '700'); txt(c, '30\u00b0E', len * 0.83, 0, e, '#efcf80', '700'); } };

  CUES.leviathan = { shaft: 'ash', cap: 'antique', rings: ['antique', 3, '#0c1f1c', 2, 'antique', 6, '#0c1f1c', 2, 'antique', 3], joint: ['antique', 5, '#0c1f1c', 4, 'antique', 13], ferrule: '#efe6cc', tip: '#0f6b5b', glow: 'rgba(40,220,170,0.28)', shaftArt: function (c, len, h, z) { points(c, len * 0.76, len, z, ['#0f3f38', '#2fae8e']); },
    fore: function (c, len, h, z) { fill(c, len, h, '#071a17'); scalesArt(c, len, h, z, 26 * z.q, function (x, y, rx, ry, i, j) { ry *= 0.92; var u = x / len, q = 0.5 + 0.5 * Math.sin(i * 0.55 + j * 1.2), b = mix(mix('#22c08e', '#1c6fc0', q), '#0b3a34', clamp(u * 0.5, 0, 1)); c.beginPath(); c.moveTo(x, y - ry); c.quadraticCurveTo(x - rx * 1.1, y - ry * 0.9, x - rx * 1.7, y); c.quadraticCurveTo(x - rx * 1.1, y + ry * 0.9, x, y + ry); c.closePath(); c.fillStyle = lin(c, x - rx * 1.7, y - ry, x, y + ry * 0.6, [0, lite(b, 0.7), 0.3, b, 1, dark(b, 0.8)]); c.fill(); c.strokeStyle = 'rgba(230,196,112,0.85)'; c.lineWidth = 1.1 * z.q; c.stroke(); });
      var x = len * 0.13, r = h * 0.62; c.save(); c.beginPath(); c.moveTo(x - r * 2, 0); c.quadraticCurveTo(x, -r * 1.75, x + r * 2, 0); c.quadraticCurveTo(x, r * 1.75, x - r * 2, 0); c.closePath(); c.fillStyle = '#04100e'; c.fill(); c.strokeStyle = '#d6b260'; c.lineWidth = 2 * z.q; c.stroke(); c.clip(); disc(c, x, 0, r * 0.96, rad(c, x, 0, r * 0.1, x, 0, r, [0, '#f7ff9a', 0.5, '#f2b61b', 0.85, '#b34a08', 1, '#3b1203'])); c.beginPath(); c.ellipse(x, 0, r * 0.16, r * 0.92, 0, 0, TAU); c.fillStyle = '#050505'; c.fill(); disc(c, x - r * 0.34, -r * 0.36, r * 0.16, '#fff'); c.restore(); },
    wrap: WRAP.ray('#08201c', '#3f9e87'), sleeve: function (c, len, h, z) { fill(c, len, h, '#0a2420'); var n = 11, p = len / n; [-1, 1].forEach(function (s) { for (var i = 0; i < n; i++) { var x = i * p; c.beginPath(); c.moveTo(x + p * 0.05, s * (h + 1)); c.quadraticCurveTo(x + p * 0.3, s * h * 0.3, x + p * 0.75, s * h * 0.08); c.quadraticCurveTo(x + p * 0.8, s * h * 0.6, x + p * 0.95, s * (h + 1)); c.closePath(); c.fillStyle = lin(c, x, 0, x + p, 0, [0, '#fffbe9', 0.6, '#e6d6ac', 1, '#9b8450']); c.fill(); } }); } };

  CUES.stratus = { shaft: 'maple', cap: 'silver', rings: ['silver', 3, '#bfe0f7', 2, 'silver', 6, '#bfe0f7', 2, 'silver', 3], joint: ['silver', 5, '#e9b659', 3, 'silver', 14], ferrule: '#ffffff', tip: '#5aa7e0', glow: 'rgba(200,230,255,0.45)',
    fore: function (c, len, h, z) { fill(c, len, h, along(c, len, [0, '#ffd9a8', 0.16, '#ffc3a8', 0.36, '#a9c8ee', 0.7, '#4f8fd6', 1, '#24559c'])); var x = len * 0.09; for (var i = 0; i < 14; i++) { var a = -0.95 + i * 0.146; poly(c, [x, 0, x + Math.cos(a) * len * 0.5, Math.sin(a) * len * 0.5 - 3 * z.q, x + Math.cos(a) * len * 0.5, Math.sin(a) * len * 0.5 + 4 * z.q]); c.fillStyle = 'rgba(255,246,214,0.28)'; c.fill(); } disc(c, x, 0, h * 0.66, rad(c, x, 0, 0, x, 0, h * 0.66, [0, '#fffdf0', 0.6, '#ffe9a6', 1, 'rgba(255,220,130,0.1)']));
      for (i = 0; i < 34; i++) { var u = 0.14 + (i / 34) * 0.9, k = z.rnd(); cloud(c, len * u, (k * 1.7 - 0.75) * h, h * (0.26 + z.rnd() * 0.3), 0.92, i % 3 ? '#dfeaf8' : '#ffe9da'); } },
    wrap: WRAP.braid('#dfe7ef', '#ffffff', '#7fb2e0'), sleeve: function (c, len, h, z) { fill(c, len, h, along(c, len, [0, '#24559c', 1, '#6fa9e4'])); for (var i = 0; i < 15; i++) cloud(c, len * (i / 14), h * (0.62 - Math.abs((i % 4) - 1.5) * 0.18), h * 0.42, 1, '#dbe8f8'); c.beginPath(); [[0.42, -0.95], [0.36, -0.1], [0.48, -0.1], [0.4, 0.7], [0.62, -0.32], [0.5, -0.32], [0.58, -0.95]].forEach(function (p) { c.lineTo(len * p[0], h * p[1]); }); c.closePath(); c.fillStyle = '#ffd65c'; c.fill(); } };

  CUES.borealis = { shaft: 'ash', cap: 'silver', rings: ['silver', 3, '#58f0b0', 2, 'silver', 6, '#58f0b0', 2, 'silver', 3], joint: ['silver', 5, '#58f0b0', 3, 'silver', 14], ferrule: '#f3fffa', tip: '#1fae7f', glow: 'rgba(80,255,180,0.42)', shaftArt: function (c, len, h, z) { points(c, len * 0.74, len, z, ['#0c1c3a', '#46e6a4', '#0c1c3a']); },
    fore: northern, wrap: WRAP.braid('#0d1a36', '#1f3564', '#7af0c4'), sleeve: northern };
  function northern(c, len, h, z) { fill(c, len, h, lin(c, 0, -h, 0, h, [0, '#050b22', 0.7, '#0f2a4c', 1, '#1a4a5e'])); var i, x; for (i = 0; i < len / z.q * 0.32; i++) disc(c, z.rnd() * len, -h + z.rnd() * h * 1.5, (0.4 + z.rnd() * z.rnd() * 1.3) * z.q, wht(0.45 + z.rnd() * 0.5));
    c.save(); c.globalCompositeOperation = 'lighter'; [['#2dff9b', 0.05, 1.35, 3], ['#3fd0ff', -0.2, 1.0, 17], ['#c45bff', -0.35, 0.95, 31]].forEach(function (k) { var st = 1.8 * z.q; for (x = 0; x < len; x += st) { var u = x / (h * 2.6), y = (k[1] + (n2(u + k[3], 2) - 0.5) * 1.1) * h, a = 0.18 + 0.62 * Math.pow(n2(u * 2.7 + k[3], 9), 1.6) * (0.55 + 0.45 * n2(x / z.q * 0.32, k[3])), t = h * k[2]; c.fillStyle = lin(c, 0, y - t, 0, y + h * 0.16, [0, rgba(k[0], 0), 0.75, rgba(k[0], a * 0.7), 0.92, rgba(k[0], a), 1, rgba(k[0], 0)]); c.fillRect(x, y - t, st + 0.4, t + h * 0.2); } }); c.restore();
    c.fillStyle = '#dcecf5'; c.beginPath(); c.moveTo(-2, h + 2); for (x = -2; x <= len + 8; x += 7 * z.q) c.lineTo(x, h * 0.74 + (n2(x / z.q * 0.03, 5) - 0.5) * h * 0.3); c.lineTo(len + 8, h + 2); c.closePath(); c.fill(); for (x = 0; x < len;) { var t = h * (0.4 + z.rnd() * 0.75), w = t * 0.42, b = h * 0.86; c.fillStyle = z.rnd() < 0.5 ? '#06121f' : '#0a1d2b'; for (i = 0; i < 3; i++) { poly(c, [x, b - t * (1 - i * 0.24), x + w * (0.34 + i * 0.18), b - t * (0.52 - i * 0.26), x - w * (0.34 + i * 0.18), b - t * (0.52 - i * 0.26)]); c.fill(); } x += w * (0.7 + z.rnd() * 1.5); } }

  CUES.tranquility = { shaft: 'maple', cap: 'gold', rings: ['silver', 4, '#d23b3b', 2, 'silver', 4], joint: ['silver', 6, 'gold', 5, 'silver', 9], ferrule: '#ffffff', tip: '#7d8590', glow: 'rgba(215,225,240,0.3)', shaftArt: function (c, len, h, z) { points(c, len * 0.74, len, z, ['#14161d', '#c9ced6', '#14161d']); },
    fore: function (c, len, h, z) { var i; fill(c, len, h, '#05060c'); for (i = 0; i < 90; i++) disc(c, z.rnd() * len * 0.3, (z.rnd() * 2 - 1) * h, (0.35 + z.rnd() * 0.9) * z.q, wht(0.4 + z.rnd() * 0.6)); var ex = len * 0.095, r = h * 0.62; disc(c, ex, 0, r * 1.25, rad(c, ex, 0, r * 0.9, ex, 0, r * 1.25, [0, 'rgba(120,190,255,0.6)', 1, 'rgba(120,190,255,0)'])); c.save(); circ(c, ex, 0, r); c.clip(); c.fillStyle = '#1c5fb8'; c.fillRect(ex - r, -r, r * 2, r * 2); [[-0.3, -0.4, 0.5, 0.3], [0.35, 0.1, 0.35, 0.5], [-0.4, 0.45, 0.3, 0.25]].forEach(function (p) { c.beginPath(); c.ellipse(ex + p[0] * r, p[1] * r, p[2] * r, p[3] * r, 0.6, 0, TAU); c.fillStyle = '#3f9d5a'; c.fill(); }); [[-0.1, -0.1, 0.8, 0.12], [0.1, 0.55, 0.6, 0.1], [0.2, -0.65, 0.5, 0.09]].forEach(function (p) { c.beginPath(); c.ellipse(ex + p[0] * r, p[1] * r, p[2] * r, p[3] * r, -0.3, 0, TAU); c.fillStyle = wht(0.8); c.fill(); }); c.fillStyle = rad(c, ex - r * 0.4, -r * 0.4, r * 0.3, ex, 0, r * 1.2, [0, 'rgba(0,0,10,0)', 1, 'rgba(0,0,14,0.8)']); c.fillRect(ex - r, -r, r * 2, r * 2); c.restore();
      c.save(); var a = len * 0.24, R1 = h * 4.4; c.beginPath(); c.moveTo(a + R1 - Math.sqrt(R1 * R1 - h * h * 1.1), -h * 1.05); c.arc(a + R1, 0, R1, PI + 0.24, PI - 0.24, true); c.lineTo(len + 4, h * 1.05); c.lineTo(len + 4, -h * 1.05); c.closePath(); c.clip(); moonArt(c, len, h, z, a); c.restore(); },
    wrap: function (c, len, h, z) { fill(c, len, h, '#e9ecef'); for (var i = 0, n = Math.round(len / (13 * z.q)); i <= n; i++) { var x = i * len / n; c.fillStyle = lin(c, x - 6 * z.q, 0, x + 6 * z.q, 0, [0, blk(0), 0.5, blk(0.26), 1, blk(0)]); c.fillRect(x - 6 * z.q, -h, 12 * z.q, h * 2); } [0.12, 0.88].forEach(function (k) { c.fillStyle = '#c9303a'; c.fillRect(len * k - 6 * z.q, -h, 12 * z.q, h * 2); }); },
    sleeve: function (c, len, h, z) { var R0 = ['#7a4d0a', '#b97e1e', '#e6b343', '#ffdf83', '#fff6d0']; facets(c, len, h, z, 13 * z.q, function (v, u, t) { var i = (v * 5) | 0; return lin(c, t[0][0], t[0][1], t[2][0], t[2][1], [0, R0[i], 1, R0[Math.max(0, i - 1)]]); }, 'rgba(120,70,0,0.35)'); } };
  function moonArt(c, len, h, z, a) { var t = matCache('moon' + z.rs, function () { return pix(480 * z.rs, 60 * z.rs, function (x, y, o) { var u = x / z.rs, v = y / z.rs, k = 0.35 + fbm(u * 0.03 + 5, v * 0.045 + 3, 4) * 0.75 + (n2(u * 0.9, v * 0.9) - 0.5) * 0.12; o[0] = 70 + k * 138; o[1] = 72 + k * 138; o[2] = 78 + k * 136; }); }); c.drawImage(t, 0, -h, len, h * 2);
    for (var i = 0; i < 52; i++) { var x = a + z.rnd() * (len - a), y = (z.rnd() * 2 - 1) * h, r = (1.6 + Math.pow(z.rnd(), 3) * 12) * z.q; disc(c, x, y, r, lin(c, x - r, y - r, x + r, y + r, [0, 'rgba(38,40,46,0.85)', 0.5, 'rgba(110,113,120,0.55)', 1, 'rgba(240,242,246,0.75)'])); c.beginPath(); c.arc(x, y, r * 1.06, PI * 0.75, PI * 1.75); c.strokeStyle = 'rgba(250,250,252,0.7)'; c.lineWidth = r * 0.13; c.stroke(); c.beginPath(); c.arc(x, y, r * 1.08, -PI * 0.25, PI * 0.75); c.strokeStyle = 'rgba(30,32,38,0.45)'; c.stroke(); } }

  CUES['corner-office-cue'] = { shaft: 'flame', cap: 'gold', ferrule: '#fffaf0', tip: '#0d6b45', glow: 'rgba(255,214,120,0.3)', rings: ['gold', 3, '#fbf6e6', 2, '#0c0c0e', 4, '#fbf6e6', 2, 'gold', 3], joint: ['gold', 4, '#0c0c0e', 3, 'gold', 14, '#0c0c0e', 3, 'gold', 4],
    shaftArt: function (c, len, h, z) { points(c, len * 0.62, len, z, ['#c99a3a', '#0c0c0e', '#f6e3a8', '#0f7a4e']); },
    fore: function (c, len, h, z) { wood('ebony')(c, len, h, z); points(c, len * 0.44, len, z, ['#e2b550', '#0c0c0e', '#fbf3da', '#8c481d']); points(c, len * 0.66, len, z, ['#e2b550', '#0f7a4e'], true);
      function sig() { // one pen stroke: a big looped capital, a run of small letters, a tall ascender, a long tail back underneath
        var a = len * 0.045, X = len * 0.4 / 100, Y = h * 0.92; c.beginPath(); c.moveTo(a + 20 * X, -Y * 0.42);
        [[14, -1.0, 2, -0.75, 1, 0.05], [0, 0.8, 13, 0.75, 18, 0.12], [21, -0.35, 12, -0.5, 12, 0.0], [12, 0.35, 21, 0.45, 25, 0.1], [27, -0.2, 29, -0.3, 30, 0.0], [30, 0.35, 32, 0.32, 34, 0.05], [35.5, -0.25, 38, -0.3, 38.5, 0.02], [39, 0.34, 41, 0.3, 43, 0.0], [47, -0.6, 50, -1.15, 46.5, -0.95], [43.5, -0.7, 45, 0.3, 48, 0.28], [51, 0.25, 52, -0.2, 54, -0.18], [57, -0.16, 53, 0.36, 57, 0.28], [60, 0.2, 60, -0.24, 63, -0.2], [66, -0.12, 62, 0.34, 66, 0.26], [71, 0.1, 73, -1.05, 70.5, -1.0], [67.5, -0.9, 69, 0.1, 71, 0.24], [74, 0.4, 77, -0.15, 80, -0.05], [84, 0.1, 90, -0.32, 99, -0.5], [92, 0.35, 60, 0.42, 26, 0.86], [40, 0.6, 70, 0.55, 92, 0.72]].forEach(function (q) { c.bezierCurveTo(a + q[0] * X, q[1] * Y, a + q[2] * X, q[3] * Y, a + q[4] * X, q[5] * Y); }); } relief(c, sig, 1.7 * z.q, 'gold'); },
    wrap: WRAP.croc('#1c1a1a'), sleeve: function (c, len, h, z) { burr(c, len, h, z); c.fillStyle = '#e2b550'; c.fillRect(0, -h * 0.72, len, 1.5 * z.q); c.fillRect(0, h * 0.72 - 1.5 * z.q, len, 1.5 * z.q); [0.14, 0.86].forEach(function (k) { gem(c, len * k, 0, 4.6 * z.q, '#eaf6ff', 8, 0.2); }); [0.32, 0.68].forEach(function (k) { gem(c, len * k, 0, 6.6 * z.q, '#0fae66', 8, 0.3); }); disc(c, len / 2, 0, 11.5 * z.q, turned(c, len / 2, 0, 'gold')); gem(c, len / 2, 0, 9.4 * z.q, '#eaf6ff', 10, 0.1); }, capArt: function (c, len, h, z) { gem(c, len * 0.5, 0, Math.min(len * 0.36, h * 0.6), '#0fae66', 8, 0.2); } };

  /* -- bought with gems -- */
  CUES.neon = { shaft: function (c, len, h) { fill(c, len, h, along(c, len, [0, '#effcff', 1, '#a9e9ff'])); }, cap: '#120a24', rings: ['#0a0716', 2, '#2ff3ff', 3, '#0a0716', 2], joint: ['#0a0716', 3, 'chrome', 12, '#ff2fd6', 3, '#0a0716', 2], ferrule: '#ffffff', tip: '#ff2fd6', glow: 'rgba(60,220,255,0.75)',
    fore: function (c, len, h) { fill(c, len, h, along(c, len, [0, '#1b0b3a', 0.5, '#0d0824', 1, '#1a0a38'])); }, wrap: function (c, len, h, z) { WRAP.linen('#140c2c', '#5b46a8')(c, len, h, z); }, sleeve: function (c, len, h) { fill(c, len, h, '#120a28'); },
    post: function (K, c) { [['#ff2fd6', 0, 1], ['#2ff3ff', PI, 1], ['#8a5bff', PI / 2, 0.6]].forEach(function (w) { [[K.J, K.WA], [K.WB, K.CP]].forEach(function (r) { K.zone(r[0] + 12 * K.q, r[1] - 5 * K.q, function (cc, len, h, z) { glowLine(cc, function () { cc.beginPath(); for (var x = -4; x <= len + 4; x += 3 * z.q) cc.lineTo(x, Math.sin(x / h * 1.25 + w[1]) * h * 0.62 * w[2]); }, w[0], 2.7 * z.q, z.S); }); }); }); } };

  CUES.solar = { shaft: function (c, len, h, z) { wood('maple')(c, len, h, z); fill(c, len, h, along(c, len, [0, 'rgba(255,214,140,0.1)', 1, 'rgba(255,140,40,0.45)'])); }, cap: '#2a0f04', rings: ['gold', 4], joint: ['gold', 5, '#ff5a1f', 4, 'gold', 9], tip: '#e2501a', glow: 'rgba(255,150,40,0.7)',
    fore: function (c, len, h, z) { solarArt(c, len, h, z, 1); }, wrap: WRAP.leather('#2b1510', '#ff9a3d'), sleeve: function (c, len, h, z) { solarArt(c, len, h, z, 0); var x = len / 2; star(c, x, 0, h * 1.5, h * 0.6, 14); c.fillStyle = 'rgba(255,196,70,0.8)'; c.fill(); disc(c, x, 0, h * 0.72, rad(c, x, 0, 0, x, 0, h * 0.72, [0, '#fffbe0', 0.6, '#ffd84a', 1, '#ff8a1f'])); } };
  function solarArt(c, len, h, z, k) { var t = matCache('solar' + z.rs, function () { var L = lut(['#3a0702', '#a51d04', '#f0500e', '#ffa01f', '#ffe066', '#fffbe0']); return pix(480 * z.rs, 60 * z.rs, function (x, y, o) { var u = x / z.rs * 0.02, v = y / z.rs * 0.06, a = fbm(u + 3, v + 3, 3), b = fbm(u * 1.5 + a * 3, v * 1.6 + a * 2.2 + 20, 4), q = clamp((1 - Math.abs(b - 0.5) * 4.2) * 0.62 + (a - 0.3) * 0.95, 0, 1), i = (q * 255 | 0) * 3; o[0] = L[i]; o[1] = L[i + 1]; o[2] = L[i + 2]; }); }); c.drawImage(t, 0, -h, len, h * 2); c.fillStyle = along(c, len, [0, 'rgba(255,240,170,0.35)', 0.4, 'rgba(255,120,20,0)', 1, k ? 'rgba(50,6,0,0.6)' : 'rgba(255,120,20,0)']); c.fillRect(0, -h, len, h * 2); }

  CUES.aurora = { shaft: function (c, len, h) { fill(c, len, h, along(c, len, [0, '#ffffff', 1, '#d2f4ea'])); }, cap: 'silver', rings: ['silver', 4], joint: ['silver', 5, '#7a6bff', 4, 'silver', 9], ferrule: '#ffffff', tip: '#2bbfa5', glow: 'rgba(120,235,215,0.5)',
    fore: ribbons, wrap: WRAP.pin('#e8fbf6', 'rgba(90,110,220,0.55)', true), sleeve: ribbons };
  function ribbons(c, len, h, z) { fill(c, len, h, along(c, len, [0, '#e9fff8', 0.5, '#d6e8ff', 1, '#f1e3ff'])); [['#19d3b0', 0.0, 0.9], ['#5a6bff', 2.0, 0.95], ['#c46bff', 4.0, 0.8], ['#4ff0c8', 5.2, 0.6], ['#ff8fd0', 1.1, 0.5]].forEach(function (r, k) { var f = 0.62 / h; c.beginPath(); for (var x = -3; x <= len + 3; x += 3 * z.q) c.lineTo(x, Math.sin(x * f + r[1]) * h * 0.72 + Math.sin(x * f * 0.37 + k) * h * 0.3); for (x = len + 3; x >= -3; x -= 3 * z.q) c.lineTo(x, Math.sin(x * f + r[1] + 0.95) * h * 0.72 + Math.sin(x * f * 0.37 + k) * h * 0.3 + h * 0.12); c.closePath(); c.fillStyle = lin(c, 0, -h, 0, h, [0, rgba(lite(r[0], 0.5), r[2]), 0.5, rgba(r[0], r[2]), 1, rgba(dark(r[0], 0.35), r[2])]); c.fill(); c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 0.9 * z.q; c.stroke(); }); }

  CUES.circuit = { shaft: function (c, len, h) { fill(c, len, h, along(c, len, [0, '#e8f3f0', 1, '#9fc9bf'])); }, cap: '#0a1413', rings: ['#0a1413', 2, 'gold', 4, '#0a1413', 2], joint: ['gold', 4, '#0a1413', 5, 'gold', 9], tip: '#ffd23f', glow: 'rgba(82,226,198,0.6)',
    fore: function (c, len, h, z) { fill(c, len, h, '#04211d'); c.fillStyle = 'rgba(82,226,198,0.07)'; for (var x = 0; x < len; x += 6 * z.q) c.fillRect(x, -h, 0.8 * z.q, h * 2); }, wrap: WRAP.rubber('#0f1c1a'), sleeve: function (c, len, h) { fill(c, len, h, '#04211d'); },
    post: function (K, c) { [[K.J + 14 * K.q, K.WA - 5 * K.q], [K.WB + 5 * K.q, K.CP - 4 * K.q]].forEach(function (r, s) { K.zone(r[0], r[1], function (cc, len, h, z) { var R0 = rng(77 + s), i;
      for (i = -3; i <= 3; i++) { var pts = [], y = i * h * 0.27, x = R0() * 20 * z.q; pts.push([x, y]); while (x < len) { x += (14 + R0() * 34) * z.q; pts.push([x, y]); if (R0() < 0.62) { var d = (R0() < 0.5 ? -1 : 1) * h * 0.13; if (Math.abs(y + d) < h * 0.9) { x += h * 0.13; y += d; pts.push([x, y]); } } } var col = i % 3 === 0 ? '#ffd23f' : '#52e2c6'; glowLine(cc, function () { cc.beginPath(); pts.forEach(function (p) { cc.lineTo(p[0], p[1]); }); }, col, 1.35 * z.q, z.S); [pts[0], pts[2], pts[5]].forEach(function (p) { if (p) { disc(cc, p[0], p[1], 3 * z.q, col); disc(cc, p[0], p[1], 1.3 * z.q, '#03110f'); } }); }
      var chips = s ? [0.5] : [0.2, 0.68]; chips.forEach(function (k, n) { var X = len * k, w = h * (n ? 1.5 : 2.3), t = h * 1.2; for (var p = -4; p <= 4; p++) { cc.fillStyle = '#e8c57c'; cc.fillRect(X + p * w / 10 - 1.1 * z.q, -t / 2 - 3.6 * z.q, 2.2 * z.q, t + 7.2 * z.q); } rrect(cc, X - w / 2, -t / 2, w, t, 2.5 * z.q); cc.fillStyle = lin(cc, X, -t / 2, X, t / 2, [0, '#2a3230', 1, '#0a0f0e']); cc.fill(); if (n) txt(cc, 'CP4', X, 0, 8.5 * z.q, '#52e2c6', '700'); else { poly(cc, [X + h * 0.12, -h * 0.5, X - h * 0.36, h * 0.1, X - h * 0.02, h * 0.06, X - h * 0.14, h * 0.5, X + h * 0.36, -h * 0.1, X + h * 0.03, -h * 0.06]); cc.fillStyle = '#ffd23f'; cc.fill(); } }); }); }); } };

  CUES.phoenix = { shaft: 'flame', cap: 'gold', rings: ['gold', 3, '#7a0d0d', 2, 'gold', 6, '#7a0d0d', 2, 'gold', 3], joint: ['gold', 5, '#a81414', 4, 'gold', 13], ferrule: '#fff6e6', tip: '#d2381c', glow: 'rgba(255,120,40,0.5)', shaftArt: function (c, len, h, z) { points(c, len * 0.7, len, z, ['#e2b550', '#a81414', '#ffdf8a']); },
    fore: function (c, len, h, z) { fill(c, len, h, along(c, len, [0, '#d2261c', 0.5, '#a01016', 1, '#5a060c'])); var G = ['#ffcf4a', '#ff9a2e', '#ffe89a', '#f26a1d'], i, n = Math.round(len / (h * 0.42)); for (i = n + 3; i >= 0; i--) { var u = i / n, s = i % 2 ? 1 : -1, k = (i >> 1) % 3; feather(c, len * (0.2 + u * 0.84), s * h * [0.04, 0.3, 0.62][k], h * [3, 2.5, 2.1][k], h * [0.6, 0.52, 0.46][k], PI + s * [0.10, 0.2, 0.26][k], G[(i >> 1) % 4], '#8c1408'); }
      for (i = 0; i < 40; i++) disc(c, z.rnd() * len * 0.2, (z.rnd() * 2 - 1) * h, (0.5 + z.rnd() * 1.3) * z.q, i % 2 ? '#ffe89a' : '#ffb13d'); },
    wrap: WRAP.braid('#2a0608', '#7a1216', '#f0c050'), sleeve: function (c, len, h, z) { fill(c, len, h, '#8c0d12'); for (var i = 0, n = Math.max(4, Math.round(len / (h * 0.62))); i <= n; i++) { var x = len * i / n; [0, 1, 2].forEach(function (k) { var r = h * (1.3 - k * 0.36); c.beginPath(); c.moveTo(x - r * 0.42, h + 2); c.bezierCurveTo(x - r * 0.6, h - r * 0.8, x + r * 0.05, h - r * 0.8, x + r * 0.12, h - r * 1.5); c.bezierCurveTo(x + r * 0.5, h - r * 0.9, x + r * 0.5, h - r * 0.4, x + r * 0.42, h + 2); c.closePath(); c.fillStyle = ['#f26a1d', '#ffb13d', '#fff0b0'][k]; c.fill(); }); } } };

  CUES.obsidian = { shaft: function (c, len, h, z) { wood('ebony')(c, len, h, z); fill(c, len, h, along(c, len, [0, 'rgba(120,120,135,0.55)', 0.4, 'rgba(60,60,72,0.3)', 1, 'rgba(0,0,0,0.1)'])); }, cap: 'black', rings: ['black', 3, '#b78cff', 1.6, 'chrome', 5, '#b78cff', 1.6, 'black', 3], joint: ['black', 4, 'chrome', 14, '#b78cff', 2, 'black', 4], ferrule: '#d9dbe2', tip: '#5a3fb0', glow: 'rgba(150,110,255,0.4)', gloss: 1.2,
    fore: blackGlass, wrap: WRAP.ray('#050507', '#33313f'), sleeve: blackGlass };
  function blackGlass(c, len, h, z) { facets(c, len, h, z, 34 * z.q, function (v, u, t) { var hi = v > 0.8 ? '#8f7ad0' : v > 0.55 ? '#3b3650' : v > 0.3 ? '#1b1a24' : '#0b0b10'; return lin(c, t[0][0], t[0][1], t[2][0], t[2][1], [0, hi, 0.55, '#0a0a0f', 1, '#020203']); }, 'rgba(190,170,255,0.38)'); c.lineCap = 'round'; for (var i = 0; i < len / (h * 2.4); i++) { var x = z.rnd() * len, y = (z.rnd() * 1.4 - 0.7) * h, a = -0.5 + z.rnd() * 0.5, r = h * (0.7 + z.rnd()); for (var k = 0; k < 4; k++) { c.beginPath(); c.arc(x, y + r, r + k * 4.4 * z.q, -PI / 2 + a - 0.32, -PI / 2 + a + 0.4 - k * 0.05); c.strokeStyle = 'rgba(205,195,255,' + (0.4 - k * 0.09) + ')'; c.lineWidth = 0.9 * z.q; c.stroke(); } } c.lineCap = 'butt'; }

  /* -- found in crates -- */
  function spoonPath(c, x, l, r) { c.beginPath(); c.moveTo(x, 0); c.bezierCurveTo(x + l * 0.08, -r * 1.06, x + l * 0.56, -r * 1.12, x + l * 0.86, -r * 0.66); c.bezierCurveTo(x + l * 1.05, -r * 0.34, x + l * 1.05, r * 0.34, x + l * 0.86, r * 0.66); c.bezierCurveTo(x + l * 0.56, r * 1.12, x + l * 0.08, r * 1.06, x, 0); c.closePath(); }
  CUES.teaspoon = { shaft: 'maple', tip: '#8a5a34', joint: ['silver', 5, '#2b5fa8', 3, 'silver', 9], shade: [0, 0.62], glow: 'rgba(230,238,245,0.25)',
    whole: function (K, c) { var L = K.L, q = K.q, J = K.J, A = L * 0.62, B = L * 0.862, sl = L - B, m = MET.silver;
      K.zone(J - 1, A + 1, function (cc, len, h, z) { fill(cc, len, h, '#f8f6f0'); // teacup china with a blue willow band
        cc.fillStyle = '#2b5fa8'; [0.03, 0.09, 0.86, 0.94].forEach(function (k, i) { cc.fillRect(len * k, -h, (i % 2 ? 1.6 : 4) * z.q, h * 2); }); for (var i = 0, n = Math.round(len * 0.7 / (h * 1.5)); i < n; i++) { var x = len * 0.16 + (i + 0.5) * len * 0.66 / n, s = h * 0.62; for (var p = 0; p < 6; p++) { var a = p * PI / 3; cc.beginPath(); cc.ellipse(x + Math.cos(a) * s * 0.52, Math.sin(a) * s * 0.52, s * 0.42, s * 0.2, a, 0, TAU); cc.fillStyle = p % 2 ? '#2b5fa8' : '#5e8cc9'; cc.fill(); } disc(cc, x, 0, s * 0.2, '#e9b84e'); cc.beginPath(); cc.arc(x + h * 0.76, -h * 0.4, h * 0.34, 0.3, 2.6); cc.strokeStyle = '#2b5fa8'; cc.lineWidth = 1.3 * z.q; cc.stroke(); } });
      // stem: narrows towards the bowl like any canteen spoon
      var h0 = K.hw(A), sm = L * 0.77; function stem() { c.beginPath(); c.moveTo(A, -h0); c.bezierCurveTo(A + L * 0.05, -h0 * 1.02, sm - L * 0.03, -h0 * 0.5, sm, -h0 * 0.42); c.lineTo(B + sl * 0.2, -h0 * 0.36); c.lineTo(B + sl * 0.2, h0 * 0.36); c.lineTo(sm, h0 * 0.42); c.bezierCurveTo(sm - L * 0.03, h0 * 0.5, A + L * 0.05, h0 * 1.02, A, h0); c.closePath(); }
      stem(); c.fillStyle = lin(c, 0, -h0, 0, h0, [0, m[1], 0.18, m[3], 0.34, '#ffffff', 0.5, m[2], 0.78, m[1], 1, m[0]]); c.fill(); c.save(); stem(); c.clip(); c.strokeStyle = 'rgba(50,58,68,0.6)'; c.lineWidth = 1.3 * q; c.beginPath(); c.moveTo(A + 8 * q, -h0 * 0.66); c.bezierCurveTo(A + L * 0.05, -h0 * 0.66, sm - L * 0.04, -h0 * 0.26, sm, 0); c.bezierCurveTo(sm - L * 0.04, h0 * 0.26, A + L * 0.05, h0 * 0.66, A + 8 * q, h0 * 0.66); c.stroke(); txt(c, 'PROPERTY OF THE CANTEEN', A + L * 0.066, 0.4 * q, 6.6 * q * Math.min(1, L / 1650 * 1.1 + 0.1), 'rgba(45,52,62,0.85)', '800'); c.restore();
      var r = 44 * q; spoonPath(c, B, sl, r); c.fillStyle = lin(c, B, -r, B + sl * 0.6, r, [0, '#ffffff', 0.2, m[3], 0.5, m[2], 0.8, m[1], 1, m[0]]); c.fill(); c.strokeStyle = 'rgba(40,46,54,0.7)'; c.lineWidth = 1.2 * q; c.stroke();
      c.save(); c.translate(B + sl * 0.08, 0); c.scale(0.86, 0.82); spoonPath(c, 0, sl, r); c.fillStyle = lin(c, 0, -r, sl * 0.4, r, [0, '#4c545e', 0.28, '#8e979f', 0.55, '#d5dbe0', 0.8, '#ffffff', 1, '#b7bfc6']); c.fill(); c.clip(); c.beginPath(); c.ellipse(sl * 0.62, r * 0.42, sl * 0.24, r * 0.2, 0.25, 0, TAU); c.fillStyle = wht(0.85); c.fill(); c.beginPath(); c.ellipse(sl * 0.4, -r * 0.5, sl * 0.24, r * 0.24, -0.2, 0, TAU); c.fillStyle = 'rgba(30,36,44,0.35)'; c.fill(); c.restore(); K.rings(A - 4 * q, ['silver', 4, '#2b5fa8', 2.4, 'silver', 4]); } };

  CUES.highlighter = { ownShaft: false, shaft: function (c, len, h) { fill(c, len, h, '#fbfdf4'); c.fillStyle = '#e4ff1a'; c.fillRect(0, -h * 0.34, len, h * 0.68); }, ferrule: '#22262a', tip: '#dcff00', joint: ['#22262a', 5, '#e4ff1a', 4, '#22262a', 9], cap: '#22262a', rings: ['#22262a', 4], glow: 'rgba(225,255,40,0.55)', gloss: 0.9,
    fore: function (c, len, h, z) { fill(c, len, h, '#dcff00'); c.fillStyle = 'rgba(150,190,0,0.35)'; c.fillRect(0, h * 0.2, len, h); c.fillStyle = '#fbfff0'; c.fillRect(len * 0.1, -h * 0.72, len * 0.8, h * 1.44); c.fillStyle = '#dcff00'; c.fillRect(len * 0.1, h * 0.4, len * 0.8, h * 0.32); txt(c, 'HIGHLIGHTER', len * 0.13, -h * 0.14, Math.min(h * 0.86, len * 0.075), '#1a1d20', '800', 'left'); c.fillStyle = '#1a1d20'; for (var i = 0, x = len * 0.7; i < 22; i++) { var w = (0.8 + z.rnd() * 2) * z.q; if (x + w > len * 0.87) break; c.fillRect(x, -h * 0.55, w, h * 0.8); x += w + (0.8 + z.rnd() * 1.3) * z.q; } },
    wrap: WRAP.rubber('#2b3035'), sleeve: function (c, len, h, z) { fill(c, len, h, '#dcff00'); rrect(c, len * 0.05, -h * 0.3, len * 0.92, h * 0.6, h * 0.26); c.fillStyle = blk(0.3); c.fill(); rrect(c, len * 0.05, -h * 0.38, len * 0.92, h * 0.6, h * 0.26); c.fillStyle = lin(c, 0, -h * 0.4, 0, h * 0.3, [0, '#4a5157', 1, '#1a1d20']); c.fill(); disc(c, len * 0.88, -h * 0.08, h * 0.16, '#dcff00'); } };

  CUES.paperclip = { shaft: function (c, len, h) { fill(c, len, h, lin(c, 0, -h, 0, h, [0, '#7d8790', 0.3, '#ffffff', 0.55, '#aeb7bf', 1, '#525b64'])); }, ferrule: '#e23b4e', ferRing: 'rgba(120,20,30,0.7)', tip: '#c42e40', joint: ['chrome', 6, '#e23b4e', 4, 'chrome', 6], shade: [0, 0.405], glow: 'rgba(210,225,240,0.25)',
    whole: function (K, c) { var L = K.L, q = K.q, a = K.J - 6 * q, m = MET.chrome, w = 8.4 * q; // one long bent wire, butt end in the usual three turns
      var R1 = K.w1 * 0.5 + 9 * q, R2 = R1 - 11 * q, R3 = R2 - 10.5 * q, x1 = L - R1 - 1, x0 = L * 0.52, y0 = -R1 + w * 0.5;
      function wire() { c.beginPath(); c.moveTo(a, 0); c.lineTo(a + L * 0.035, 0); c.bezierCurveTo(a + L * 0.06, 0, a + L * 0.06, -R1 + w / 2, a + L * 0.1, -R1 + w / 2); c.lineTo(x1, -R1 + w / 2); c.arc(x1, 0, R1 - w / 2, -PI / 2, PI / 2); c.lineTo(x0 + R2, R1 - w / 2); c.arc(x0 + R2, R1 - w / 2 - (R2 - 1), R2 - 1, PI / 2, PI * 1.5); c.lineTo(x1 - 16 * q, R1 - w / 2 - (R2 - 1) * 2); var yb = R1 - w / 2 - (R2 - 1) * 2; c.arc(x1 - 16 * q, yb + R3, R3, -PI / 2, PI / 2); c.lineTo(x0 + L * 0.09, yb + R3 * 2); }
      c.lineCap = 'round'; c.lineJoin = 'round'; c.save(); c.translate(1.5 * q, 3 * q); wire(); c.strokeStyle = blk(0.32); c.lineWidth = w; c.stroke(); c.restore();
      [[w, m[0]], [w * 0.86, m[1]], [w * 0.62, m[2]]].forEach(function (s) { wire(); c.strokeStyle = s[1]; c.lineWidth = s[0]; c.stroke(); }); c.save(); c.translate(-w * 0.08, -w * 0.17); wire(); c.strokeStyle = m[3]; c.lineWidth = w * 0.32; c.stroke(); wire(); c.strokeStyle = '#ffffff'; c.lineWidth = w * 0.14; c.stroke(); c.restore();
      // a red-taped grip keeps it honest
      var g0 = L * 0.7, g1 = L * 0.8; c.save(); rrect(c, g0, -R1 - 0.5 * q, g1 - g0, R1 * 2 + q, 5 * q); c.clip(); c.fillStyle = '#d42f43'; c.fillRect(g0, -R1 - 2, g1 - g0, R1 * 2 + 4); for (var x = g0 - R1 * 2; x < g1 + R1; x += 11 * q) { line(c, x, -R1, x + R1 * 0.8, R1, 'rgba(110,8,22,0.7)', 1.4 * q); line(c, x + 1.6 * q, -R1, x + 1.6 * q + R1 * 0.8, R1, 'rgba(255,190,196,0.45)', 0.9 * q); } c.fillStyle = lin(c, 0, -R1, 0, R1, [0, blk(0.45), 0.2, wht(0.22), 0.32, wht(0.3), 0.5, blk(0), 0.8, blk(0.25), 1, blk(0.6)]); c.fillRect(g0, -R1 - 2, g1 - g0, R1 * 2 + 4); c.restore(); c.lineCap = 'butt'; } };

  CUES['lava-lamp'] = { shaft: function (c, len, h, z) { wood('maple')(c, len, h, z); fill(c, len, h, along(c, len, [0, 'rgba(255,255,255,0)', 1, 'rgba(200,70,160,0.4)'])); }, cap: 'copper', rings: ['copper', 5], joint: ['copper', 16, '#ff7a3d', 3], tip: '#c43aa0', glow: 'rgba(255,90,140,0.6)',
    fore: lava, wrap: function (c, len, h, z) { var t = brushTex('lavab', 600, 64, z.rs, ['#7a3a1c', '#b8683a', '#e0966a', '#ffd0ae'], 9, 0.8); c.drawImage(t, 0, -h, len, h * 2); [0.06, 0.12, 0.88, 0.94].forEach(function (k) { c.fillStyle = blk(0.45); c.fillRect(len * k, -h, 1.8 * z.q, h * 2); c.fillStyle = wht(0.4); c.fillRect(len * k + 1.8 * z.q, -h, 1 * z.q, h * 2); }); }, sleeve: lava };
  function lava(c, len, h, z) { fill(c, len, h, along(c, len, [0, '#6a1a9a', 0.5, '#a01c8a', 1, '#e0386a'])); c.fillStyle = lin(c, 0, -h, 0, h, [0, blk(0.35), 0.5, 'rgba(255,120,200,0.22)', 1, blk(0.35)]); c.fillRect(0, -h, len, h * 2); // glowing wax: blobs that lean into each other
    var S1 = Math.max(0.6, Math.min(z.S, 2)), t = mk(len * S1, h * 2 * S1), k = t.getContext('2d'), im = k.createImageData(t.width, t.height), B = [], x = 0, n = 0; while (x < len) { var r = h * (0.22 + z.rnd() * z.rnd() * 0.62); B.push([x, (z.rnd() * 1.7 - 0.85) * (h - r * 0.7), r]); x += r * (1.5 + z.rnd() * 1.6) + h * 0.12; }
    var C0 = rgb('#ff5a1f'), C1 = rgb('#ffd84a'); for (var j = 0; j < t.height; j++) for (var i = 0; i < t.width; i++, n += 4) { var px = i / S1, py = j / S1 - h, f = 0, gy = 0; for (var b = 0; b < B.length; b++) { var dx = px - B[b][0]; if (dx > h * 3 || dx < -h * 3) continue; var dy = py - B[b][1], w = B[b][2] * B[b][2] / (dx * dx + dy * dy + 0.5); w *= w; f += w; gy += w * (dy + dx * 0.4) / B[b][2]; } var a = smooth(0.9, 1.08, f); if (a <= 0) continue; var q = clamp(0.5 - gy / f * 0.55, 0, 1); im.data[n] = 255; im.data[n + 1] = C0[1] + (C1[1] - C0[1]) * q; im.data[n + 2] = C0[2] + (C1[2] - C0[2]) * q * 1.4; im.data[n + 3] = a * 255; }
    k.putImageData(im, 0, 0); c.save(); c.shadowColor = 'rgba(255,170,60,0.9)'; c.shadowBlur = 7 * z.S * z.q; c.drawImage(t, 0, -h, len, h * 2); c.restore(); }

  CUES.koi = { shaft: 'flame', cap: 'gold', rings: ['gold', 3, '#0d2f38', 2, 'gold', 5, '#0d2f38', 2, 'gold', 3], joint: ['gold', 5, '#c8321e', 4, 'gold', 12], ferrule: '#fffaf0', tip: '#c8321e', glow: 'rgba(80,210,200,0.32)', shaftArt: function (c, len, h, z) { points(c, len * 0.74, len, z, ['#e2b550', '#0d4a50', '#e2b550']); },
    fore: function (c, len, h, z) { pond(c, len, h, z); var F = [[-0.1, 0.16, '#fff8ee', '#e8431c'], [0.12, PI - 0.14, '#ff8a2a', '#fff3e2'], [-0.12, 0.12, '#fffdf6', '#1b1b1f'], [0.12, PI + 0.16, '#f2b53a', '#fff3d2'], [-0.1, 0.1, '#fff8ee', '#e8431c'], [0.1, PI, '#ff8a2a', '#fff3e2']], n = clamp(Math.round(len / (h * 4.2)), 2, 6), p = len / n; // as many fish as the pond has room for
      for (var i = 0; i < n; i++) { var k = F[i]; if (i) lily(c, p * i, (i % 2 ? 0.58 : -0.58) * h, h * 0.46, i * 1.7, i % 2 === 1, z); koiFish(c, p * (i + 0.52), k[0] * h, Math.min(h * 2.7, p * 0.72), k[1], k[2], k[3], z.rnd); } },
    wrap: WRAP.braid('#0c2a33', '#1b5560', '#e9d6a2'), sleeve: function (c, len, h, z) { pond(c, len, h, z); koiFish(c, len * 0.36, 0, h * 2.7, 0.1, '#fff8ee', '#e8431c', z.rnd); lily(c, len * 0.74, 0.1 * h, h * 0.62, 1.2, true, z); } };
  function pond(c, len, h, z) { fill(c, len, h, along(c, len, [0, '#1c7f86', 0.5, '#0f5a66', 1, '#0a3844'])); c.lineWidth = 0.9 * z.q; for (var i = 0; i < len / (h * 1.5); i++) { var x = z.rnd() * len, y = (z.rnd() * 2 - 1) * h; for (var k = 1; k < 5; k++) { c.beginPath(); c.ellipse(x, y, h * 0.3 * k, h * 0.2 * k, 0, 0, TAU); c.strokeStyle = 'rgba(190,245,240,' + (0.36 - k * 0.07) + ')'; c.stroke(); } } }
  function lily(c, x, y, r, a, bloom, z) { c.save(); c.translate(x + r * 0.12, y + r * 0.18); c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, r, a + 0.32, a - 0.32 + TAU); c.closePath(); c.fillStyle = blk(0.35); c.fill(); c.translate(-r * 0.12, -r * 0.18); c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, r, a + 0.32, a - 0.32 + TAU); c.closePath(); c.fillStyle = lin(c, -r, -r, r, r, [0, '#8fd07a', 0.5, '#3f9a57', 1, '#1a5f3c']); c.fill(); c.strokeStyle = 'rgba(210,245,190,0.6)'; c.lineWidth = 0.7 * z.q; for (var i = 1; i < 8; i++) { var t = a + 0.32 + i * (TAU - 0.64) / 8; line(c, 0, 0, Math.cos(t) * r * 0.9, Math.sin(t) * r * 0.9, 'rgba(210,245,190,0.5)', 0.7 * z.q); } if (bloom) { for (i = 0; i < 8; i++) { t = i * TAU / 8; c.beginPath(); c.ellipse(Math.cos(t) * r * 0.32, Math.sin(t) * r * 0.32, r * 0.32, r * 0.14, t, 0, TAU); c.fillStyle = i % 2 ? '#ffd3e2' : '#ff9cc0'; c.fill(); } disc(c, 0, 0, r * 0.15, '#ffd84a'); } c.restore(); }

  CUES['golden-stapler'] = { shaft: 'maple', cap: '#17181a', rings: ['black', 3, 'gold', 6, 'black', 3], joint: ['gold', 5, 'black', 4, 'gold', 13], ferrule: '#fff8e6', tip: '#17181a', glow: 'rgba(255,205,90,0.42)', shaftArt: function (c, len, h, z) { points(c, len * 0.76, len, z, ['#d9a73a', '#17181a', '#ffe28a']); },
    fore: function (c, len, h, z) { fill(c, len, h, along(c, len, [0, '#f4cf6a', 0.18, '#c18a22', 0.34, '#ffe9a6', 0.5, '#d39c30', 0.72, '#fff0bc', 0.86, '#c48e26', 1, '#f0c85e'])); // magazine loaded with a stick of staples
      var a = len * 0.07, b = len * 0.62; rrect(c, a, -h * 0.56, b - a, h * 1.12, 4 * z.q); c.fillStyle = '#17181a'; c.fill(); for (var x = a + 4 * z.q, p = 4.4 * z.q; x < b - 6 * z.q; x += p) { c.fillStyle = lin(c, x, 0, x + p, 0, [0, '#8b949c', 0.4, '#ffffff', 0.75, '#aab3ba', 1, '#3f474e']); c.fillRect(x, -h * 0.4, p * 0.86, h * 0.8); } c.fillStyle = blk(0.35); c.fillRect(a, h * 0.1, b - a, h * 0.08);
      bolt(c, len * 0.71, 0, h * 0.5, 'gold', 'slot', 0.7); txt(c, 'No. 1', len * 0.86, 0, 15 * z.q, '#6a4408', '800'); txt(c, 'No. 1', len * 0.86, -0.8 * z.q, 15 * z.q, 'rgba(255,248,210,0.55)', '800'); },
    wrap: function (c, len, h, z) { fill(c, len, h, '#17181a'); for (var x = 4 * z.q, i = 0; x < len; x += 9 * z.q, i++) for (var j = -2; j <= 2; j++) { rrect(c, x, j * h * 0.4 + (i % 2) * h * 0.1 - 2 * z.q, 6 * z.q, 4 * z.q, 1.8 * z.q); c.fillStyle = '#34373b'; c.fill(); } },
    sleeve: function (c, len, h, z) { fill(c, len, h, along(c, len, [0, '#ffe9a6', 0.3, '#c18a22', 0.55, '#fff0bc', 0.8, '#c9942c', 1, '#f4cf6a'])); for (var i = 0; i < 5; i++) { var x = len * (0.16 + i * 0.17); c.save(); c.translate(x, 0); c.strokeStyle = blk(0.5); c.lineWidth = 3.4 * z.q; c.lineCap = 'round'; c.beginPath(); c.moveTo(-5 * z.q, h * 0.48); c.lineTo(-5 * z.q, -h * 0.4); c.lineTo(6 * z.q, -h * 0.4); c.lineTo(6 * z.q, h * 0.48); c.stroke(); c.strokeStyle = '#eef3f7'; c.lineWidth = 2.1 * z.q; c.stroke(); c.restore(); } } };

  CUES['employee-of-the-month'] = { shaft: 'maple', cap: 'gold', rings: ['gold', 5], joint: ['gold', 5, '#17336b', 5, 'gold', 9], tip: '#c9303a', glow: 'rgba(255,214,120,0.28)',
    fore: function (c, len, h, z) { fill(c, len, h, along(c, len, [0, '#1f4a96', 0.5, '#17336b', 1, '#0c1d42'])); star(c, len * 0.09, 0, h * 0.8, h * 0.36, 5); c.fillStyle = goldGrad(c, len * 0.09 - h, -h, len * 0.09 + h, h); c.fill(); c.strokeStyle = '#7a5210'; c.lineWidth = 1 * z.q; c.stroke();
      var a = len * 0.19, b = len * 0.735; rrect(c, a, -h * 0.68, b - a, h * 1.36, 3 * z.q); c.fillStyle = sheen(c, a, -h * 2, b, h * 2, 'gold'); c.fill(); c.strokeStyle = '#6a4408'; c.lineWidth = 1.2 * z.q; c.stroke(); var s = 'EMPLOYEE OF THE MONTH', px = Math.min(h * 0.74, (b - a) / 13.8); txt(c, s, (a + b) / 2, 0.8 * z.q, px, 'rgba(255,250,220,0.8)', '800'); txt(c, s, (a + b) / 2, 0, px, '#4a2e04', '800');
      var x = len * 0.87, w = h * 1.62; c.save(); c.translate(x, 0); c.fillStyle = goldGrad(c, -w / 2, -h, w / 2, h); c.fillRect(-w / 2, -h * 0.86, w, h * 1.72); c.fillStyle = '#bfe0ee'; c.fillRect(-w * 0.38, -h * 0.68, w * 0.76, h * 1.36); c.beginPath(); c.rect(-w * 0.38, -h * 0.68, w * 0.76, h * 1.36); c.clip(); disc(c, 0, h * 0.78, h * 0.52, '#c9303a'); disc(c, 0, -h * 0.05, h * 0.36, '#f0c39a'); c.beginPath(); c.arc(0, -h * 0.13, h * 0.38, PI, TAU); c.fillStyle = '#4a2c18'; c.fill(); disc(c, -h * 0.13, 0, 1.4 * z.q, '#222'); disc(c, h * 0.13, 0, 1.4 * z.q, '#222'); c.beginPath(); c.arc(0, h * 0.06, h * 0.17, 0.2, PI - 0.2); c.strokeStyle = '#7a2a1a'; c.lineWidth = 1.4 * z.q; c.stroke(); c.restore(); },
    wrap: WRAP.pin('#a3202c', '#f1e2c0', true), sleeve: function (c, len, h, z) { fill(c, len, h, '#17336b'); var x = len / 2, i; [-1, 1].forEach(function (s) { for (i = 0; i < 9; i++) [-1, 1].forEach(function (t) { c.save(); c.translate(x + s * (h * 0.95 + i * len * 0.036), t * h * (0.16 + 0.05 * i * 0.4)); c.rotate(s * t * 0.75 + (s < 0 ? PI : 0)); c.beginPath(); c.ellipse(h * 0.2, 0, h * 0.27, h * 0.1, 0, 0, TAU); c.fillStyle = i % 2 ? '#e8bd58' : '#ffe39a'; c.fill(); c.restore(); }); }); for (i = 0; i < 16; i++) { var a = i * PI / 8; disc(c, x + Math.cos(a) * h * 0.62, Math.sin(a) * h * 0.62, h * 0.2, i % 2 ? '#c9303a' : '#e2505a'); } disc(c, x, 0, h * 0.56, goldGrad(c, x - h, -h, x + h, h)); txt(c, '1', x, 0.5 * z.q, h * 0.86, '#6a4408', '800'); } };

  /* ------------------------------------------------------------------ */
  /* Store pictures                                                     */
  /* ------------------------------------------------------------------ */
  function softShadow(c, x, y, rx, ry, a) { c.save(); c.translate(x, y); c.scale(rx, ry); c.fillStyle = rad(c, 0, 0, 0, 0, 0, 1, [0, blk(a), 0.45, blk(a * 0.66), 0.75, blk(a * 0.2), 1, blk(0)]); c.fillRect(-1, -1, 2, 2); c.restore(); }
  function thumbBalls(c, w, h, id) {
    var list = [[1, 0.0, 0.0], [10, 1, 0.0], [4, 2, 0.0], [3, 0.5, 1], [8, 1.5, 1], [14, -0.5, 1], [0, 2.5, 1]], r = Math.min(h * 0.235, w * 0.118), x0 = w / 2 - r * 2.02, y0 = h * 0.36, i;
    list.forEach(function (q) { q[3] = x0 + q[1] * r * 2.02; q[4] = y0 + q[2] * r * 1.42; });
    list.forEach(function (q) { softShadow(c, q[3] + r * 0.22, q[4] + r * 0.62, r * 1.3, r * 0.95, 0.62); });
    for (i = 0; i < list.length; i++) { var q = list[i], R0 = rng(hash(id) + i * 17); if (i === 3) for (var j = 0; j < 3; j++) softShadow(c, list[j][3] + r * 0.1, list[j][4] + r * 0.95, r * 1.1, r * 0.6, 0.5); sphere(c, q[3], q[4], r, ballTexture(id, q[0]), -0.2 + (R0() - 0.5) * 0.34, -0.22 + (R0() - 0.5) * 0.22, (R0() - 0.5) * 0.55, '#3a2f90'); }
  }
  function thumbCloth(c, w, h, id, s) { // draped felt with a ball on it
    var cl = CLOTHS[id], p = cl.pal, mm = 1.9 / s, fw = w * mm, fh = h * mm, flat = mk(w, h), f = flat.getContext('2d'), sc = 1 / mm; // sc = device px per mm
    f.setTransform(sc, 0, 0, sc, -(W / 2 - fw / 2) * sc, -(H / 2 - fh / 2) * sc);
    f.fillStyle = p.mid; f.fillRect(0, 0, W, H); if (cl.fx) cl.fx(f, W / 2 - fw / 2 - 10, H / 2 - fh / 2 - 10, fw + 20, fh + 20, sc, rng(hash(id))); felt(f, W / 2 - fw / 2, H / 2 - fh / 2, fw, fh, sc);
    var im = f.getImageData(0, 0, w, h), sd = im.data, out = c.createImageData(w, h), d = out.data, hs = new Float32Array((w + 1) * (h + 1)), x, y, u, v;
    for (y = 0; y <= h; y++) for (x = 0; x <= w; x++) { // folds run diagonally and die out towards the lower left
      u = x / w; v = y / h * h / w; var t = u * 0.92 + v * 0.42 - 0.3, wob = (n2(u * 1.6 + 3, v * 1.9 + 8) - 0.5) * 0.3, q = (t + wob) * (2.7 + u * 1.1), a = smooth(0.02, 0.42, t + wob * 0.5);
      hs[y * (w + 1) + x] = (Math.pow(0.5 + 0.5 * Math.sin(q * TAU - 0.6), 1.7) * a * 0.052 + (n2(u * 2.4 + 20, v * 2.4) - 0.5) * 0.03) * w;
    }
    var hi = rgb(lite(p.hi, 0.12)), i = 0;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++, i += 4) {
      var k = y * (w + 1) + x, gx = hs[k + 1] - hs[k], gy = hs[k + w + 1] - hs[k], l = 1 / Math.sqrt(gx * gx + gy * gy + 1), nl = (-gx * 0.5 - gy * 0.5 + 0.72) * l, sx = clamp(Math.round(x + gx * 2.5 * s), 0, w - 1), sy = clamp(Math.round(y + gy * 2.5 * s), 0, h - 1), j = (sy * w + sx) * 4;
      var g = 0.44 + nl * 0.84, vig = 1 - 0.34 * Math.pow(hyp(x / w - 0.42, (y / h - 0.42) * 0.8) * 1.5, 2), rim = Math.pow(1 - l, 1.5) * 0.35; g *= vig;
      for (var m = 0; m < 3; m++) d[i + m] = sd[j + m] * g + (hi[m] * 0.9) * rim * vig; d[i + 3] = 255;
    }
    c.putImageData(out, 0, 0);
    var r = Math.min(h * 0.21, w * 0.135), bx = w * 0.24, by = h * 0.6; softShadow(c, bx + r * 0.34, by + r * 0.46, r * 1.5, r * 1.4, 0.7); sphere(c, bx, by, r, ballTexture('classic', { burgundy: 1, coral: 2, camel: 2, goldleaf: 2, racing: 3, house: 3, snow: 3 }[id] || 1), -0.22, -0.24, 0.3, p.nose);
  }
  function thumb(type, id, w, h, dpr) {
    dpr = dpr || 1; w = Math.max(8, Math.round(w || 200)); h = Math.max(8, Math.round(h || 120));
    if (type === 'venue') return thumbVenue(id.split('/'), w, h, dpr);
    var known = { cue: CUES, table: TABLES, cloth: CLOTHS, balls: BALLS }, def = { cue: 'house', table: 'mahogany', cloth: 'house', balls: 'classic' }; if (!known[type]) type = 'cue'; if (!known[type].hasOwnProperty(id)) id = def[type];
    var pic = thumbCache([type, id, w, h, dpr].join('|'), function () {
      var cv = mk(w * dpr, h * dpr), c = cv.getContext('2d'); ({ cue: thumbCue, table: thumbTable, cloth: thumbCloth, balls: thumbBalls })[type](c, cv.width, cv.height, id, dpr); return cv;
    });
    if (!pic.parentNode) return pic; var copy = mk(pic.width, pic.height); copy.getContext('2d').drawImage(pic, 0, 0); return copy; // the cached one is already on the page: hand out a copy
  }
  function thumbVenue(look, w, h, dpr) {
    var cv = mk(w * dpr, h * dpr), c = cv.getContext('2d'), sc = Math.min(cv.width / OW, cv.height / OH), rk = [1, 11, 5, 2, 8, 10, 9, 7, 14, 4, 6, 15, 13, 3, 12], balls = [[0, HEAD.x, HEAD.y]], n = 0;
    for (var a = 0; a < 5; a++) for (var b = 0; b <= a; b++) balls.push([rk[n++], FOOT.x + a * R * 1.75, FOOT.y + (b - a / 2) * R * 2.04]);
    c.translate(cv.width / 2 - W / 2 * sc, cv.height / 2 - H / 2 * sc); c.save(); c.scale(sc, sc); renderTable(c, sc, { table: look[0], cloth: look[1] }, 0); balls.forEach(function (q) { softShadow(c, q[1] + 9, q[2] + 14, R * 1.55, R * 1.5, 0.55); }); c.restore();
    balls.forEach(function (q) { sphere(c, q[1] * sc, q[2] * sc, R * 1.15 * sc, ballTexture('classic', q[0]), 0, 0, 0, '#ffffff'); }); return cv;
  }
  function thumbTable(c, w, h, id, s) {
    var whole = w / s >= 420, sc, i; c.fillStyle = lin(c, 0, 0, w, h, [0, '#4a3bc0', 1, '#17114a']); c.fillRect(0, 0, w, h);
    var balls;
    if (whole) { sc = Math.min(w / (OW + 150), h / (OH + 150)); c.translate(w / 2 - W / 2 * sc, h / 2 - H / 2 * sc - 6 * s); balls = [[0, HEAD.x, HEAD.y]]; var rk = [1, 11, 5, 2, 8, 10, 9, 7, 14, 4, 6, 15, 13, 3, 12], n = 0; for (var a = 0; a < 5; a++) for (var b = 0; b <= a; b++) balls.push([rk[n++], FOOT.x + a * R * 1.75, FOOT.y + (b - a / 2) * R * 2.04]); }
    else { sc = Math.max(w / 760, h / 470); c.translate((RAIL + 34) * sc, (RAIL + 34) * sc); balls = [[0, 330, 178], [3, 214, 90], [9, 420, 74], [8, 480, 232]]; }
    c.save(); c.scale(sc, sc); renderTable(c, sc, { table: id, cloth: 'default' }, whole ? 0 : 860); balls.forEach(function (q) { softShadow(c, q[1] + 9, q[2] + 14, R * 1.55, R * 1.5, 0.62); }); c.restore();
    balls.forEach(function (q, k) { var r = rng(k * 31 + 5); sphere(c, q[1] * sc, q[2] * sc, R * sc, ballTexture('classic', q[0]), (r() - 0.5) * 0.9, (r() - 0.5) * 0.8, (r() - 0.5) * 1.1, TABLES[id].cloth.pal.nose); });
  }
  function thumbCue(c, w, h, id, s) {
    // the two halves laid side by side on a diagonal: butt in front, shaft behind, a little stouter than life so the work shows
    var wide = w / h > 3.4, L = wide ? 1650 : 1000, w0 = wide ? 26 : 31, w1 = wide ? 60 : 78, q = w1 / 46, pad = 32 * q, ang = wide ? 0 : -Math.min(1.1, Math.atan2(h * 0.58, w)), ca = Math.cos(ang), sa = Math.abs(Math.sin(ang));
    var show = wide ? L * 1.03 : L * 0.615, sc = Math.min(w * 0.97 / (show * ca + w1 * sa), h * 0.94 / (show * sa + w1 * ca * (wide ? 1.15 : 1.62)));
    var cv = mk((L + pad * 2) * sc, (w1 + pad * 2) * sc), k = cv.getContext('2d'), J = CUES[id].whole ? 0.4 : 0.391; k.setTransform(sc, 0, 0, sc, 0, cv.height / 2); renderCue(k, pad, L, w0, w1, sc, id, false);
    c.imageSmoothingQuality = 'high'; var glow = CUES[id].glow;
    function put(from, to, cx, cy) { var X0 = Math.max(0, (pad + from * L) * sc), X1 = Math.min(cv.width, (pad + to * L) * sc); c.save(); c.translate(cx, cy); c.rotate(ang); [1, 0].forEach(function (g) { if (g && !glow) return; c.shadowColor = g ? glow : blk(0.6); c.shadowBlur = (g ? Math.min(26, w1 * sc / s * 0.7) : 9) * s; c.shadowOffsetX = g ? 0 : 3 * s; c.shadowOffsetY = g ? 0 : 6 * s; c.drawImage(cv, X0, 0, X1 - X0, cv.height, -(X1 - X0) / 2, -cv.height / 2, X1 - X0, cv.height); }); c.restore(); }
    if (wide) { put(-0.02, 1.02, w / 2, h / 2); return; }
    var nx = Math.sin(ang), ny = -Math.cos(ang), d = w1 * sc * 0.42; // unit normal pointing up and left
    put(-0.03, J, w / 2 + nx * d * 1.35 - w * 0.02, h / 2 + ny * d * 1.35 + h * 0.01); put(J, 1.02, w / 2 - nx * d * 0.62, h / 2 - ny * d * 0.62);
  }
  // clothColors('default', tableId) gives the colours of that table's own cloth
  function clothColors(id, tableId) { var p = (CLOTHS.hasOwnProperty(id) ? CLOTHS[id] : id === 'default' && TABLES.hasOwnProperty(tableId) ? TABLES[tableId].cloth : CLOTHS.house).pal; return { hi: p.hi, mid: p.mid, lo: p.lo, edge: p.edge, nose: p.nose }; }

  window.CornerPocketArt = { paintTable: paintTable, paintCue: paintCue, ballTexture: ballTexture, ballColor: ballColor, clothColors: clothColors, thumb: thumb };
})();
