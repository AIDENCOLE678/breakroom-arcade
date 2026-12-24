/*! Corner Pocket engine - Breakroom Arcade. The table on screen: art, input, local rules flow, AI turns, online play, sound.
    Physics, rules and AI live in shared/*.js so the server runs exactly the same code. Exposes window.CornerPocket. */
(function (global) {
  'use strict';

  var VERSION = '5.0.0';
  var P0 = global.CornerPocketPhysics, AI = global.CornerPocketAI, Art = global.CornerPocketArt || null, View = global.CPView || null;
  var PI = P0.PI, TAU = P0.TAU, DEG = P0.DEG, W = P0.W, H = P0.H, R = P0.R, D = P0.D, CUSH = P0.CUSH, RAIL = P0.RAIL, OW = P0.OW, OH = P0.OH, ASPECT = P0.ASPECT, KN = P0.KN;
  var MAX_SPEED = P0.MAX_SPEED, H_STEP = P0.H_STEP, PULL_MAX = P0.PULL_MAX, CUE_LEN = P0.CUE_LEN, HEAD = P0.HEAD, FOOT = P0.FOOT;
  var POCKET_NAMES = P0.POCKET_NAMES, CUSHIONS = P0.CUSHIONS, CAPS = P0.CAPS, POCKETS = P0.POCKETS;
  var groupOf = P0.groupOf, groupBalls = P0.groupBalls, clamp = P0.clamp, hyp = P0.hyp, powerToSpeed = P0.powerToSpeed, speedToPower = P0.speedToPower, angDiff = P0.angDiff;
  var newBall = P0.newBall, rotateBall = P0.rotateBall, stepWorld = P0.stepWorld, applyStrike = P0.applyStrike, newRecord = P0.newRecord, makeRecorder = P0.makeRecorder;
  var pastMouth = P0.pastMouth, judge = P0.judge, judge9 = P0.judge9, cloneBalls = P0.cloneBalls;
  function q4(v) { return Math.round(v * 1e4) / 1e4; }
  var FONT = 'Archivo, "Arial Black", Arial, sans-serif', AQUA = 'rgba(69,240,211,';

  var BALL_RGB = {
    0: [247, 245, 238], 1: [246, 192, 22], 2: [30, 82, 210], 3: [216, 38, 42], 4: [104, 48, 158],
    5: [244, 122, 26], 6: [20, 132, 70], 7: [132, 30, 34], 8: [20, 20, 22]
  };
  function baseRGB(n) { return BALL_RGB[n > 8 ? n - 8 : n]; }
  function ballColor(n, set) {
    if (Art && Art.ballColor) { try { return Art.ballColor(set || 'classic', n); } catch (e) { /* fall through */ } }
    var c = baseRGB(n); return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
  }

  // hole outline = throat polygon + bowl circle (both clockwise so nonzero clipping is a clean union)
  function holePath(c, p) {
    c.beginPath();
    var t = p.throat; c.moveTo(t[0].x, t[0].y); for (var i = 1; i < t.length; i++) c.lineTo(t[i].x, t[i].y); c.closePath();
    c.moveTo(p.x + p.r, p.y); c.arc(p.x, p.y, p.r, 0, TAU, false); c.closePath();
  }
  function beyondPath(c, p) { polyPath(c, p.beyond); }

  /* ------------------------------------------------------------------ */
  /* Sound (WebAudio, synthesized, lazily created on a user gesture)    */
  /* ------------------------------------------------------------------ */
  var AC = null, master = null, noiseBuf = null;
  function ensureAudio() {
    try {
      if (!AC) {
        var Ctor = global.AudioContext || global.webkitAudioContext;
        if (!Ctor) return null;
        AC = new Ctor();
        var comp = AC.createDynamicsCompressor();
        comp.threshold.value = -12; comp.ratio.value = 5; comp.attack.value = 0.002; comp.release.value = 0.15;
        master = AC.createGain(); master.gain.value = 0.85;
        master.connect(comp); comp.connect(AC.destination);
        noiseBuf = AC.createBuffer(1, Math.floor(AC.sampleRate * 1.2), AC.sampleRate);
        var d = noiseBuf.getChannelData(0);
        for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (AC.state === 'suspended') AC.resume();
    } catch (e) { /* audio unavailable */ }
    return AC;
  }
  function onFirstGesture() {
    ensureAudio();
    global.removeEventListener('pointerdown', onFirstGesture, true);
    global.removeEventListener('keydown', onFirstGesture, true);
  }
  if (global.addEventListener) {
    global.addEventListener('pointerdown', onFirstGesture, true);
    global.addEventListener('keydown', onFirstGesture, true);
  }
  function audioReady() { return AC && AC.state === 'running'; }
  function envGain(t, a, peak, dur) {
    var g = AC.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dur);
    return g;
  }
  function tone(type, f0, f1, t, dur, peak, filt) {
    var o = AC.createOscillator(), g = envGain(t, 0.002, peak, dur);
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    var node = o;
    if (filt) { var f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filt; o.connect(f); node = f; }
    node.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(t, dur, ftype, freq, q, peak, attack) {
    var s = AC.createBufferSource(); s.buffer = noiseBuf;
    var f = AC.createBiquadFilter(); f.type = ftype; f.frequency.value = freq; f.Q.value = q;
    var g = envGain(t, attack || 0.001, peak, dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  var lastClickT = 0;
  var SFX = {
    cue: function (p) {
      if (!audioReady()) return; var t = AC.currentTime;
      noise(t, 0.05, 'bandpass', 2400, 0.9, 0.2 + 0.55 * p);
      tone('sine', 320, 110, t, 0.09, 0.25 + 0.45 * p);
      tone('triangle', 1500, 900, t, 0.03, 0.06 + 0.16 * p);
    },
    click: function (v) {
      if (!audioReady()) return; var t = AC.currentTime;
      var vol = Math.pow(clamp(v / 5200, 0.015, 1), 0.75);
      if (t - lastClickT < 0.012 && vol < 0.5) return; lastClickT = t;
      tone('sine', 2500 + Math.random() * 800, 2100, t, 0.045, vol * 0.55);
      noise(t, 0.022, 'highpass', 3800, 0.7, vol * 0.45);
      tone('sine', 1150, 950, t, 0.025, vol * 0.18);
    },
    cushion: function (v) {
      if (!audioReady()) return; var t = AC.currentTime;
      var vol = Math.pow(clamp(v / 5200, 0.02, 1), 0.8) * 0.75;
      if (vol < 0.03) return;
      tone('sine', 140, 70, t, 0.12, vol);
      noise(t, 0.07, 'lowpass', 520, 0.7, vol * 0.55);
    },
    pocket: function (v) {
      if (!audioReady()) return; var t = AC.currentTime;
      var vol = 0.35 + 0.45 * clamp(v / 3000, 0, 1);
      tone('sine', 170, 55, t, 0.2, vol * 0.8);
      noise(t, 0.05, 'bandpass', 900, 1.1, vol * 0.3);
      noise(t + 0.06, 0.5, 'lowpass', 420, 2.5, vol * 0.22, 0.06);
      tone('sine', 1900, 1500, t + 0.24, 0.04, vol * 0.18);
      tone('sine', 1700, 1400, t + 0.38, 0.035, vol * 0.1);
    },
    foul: function () {
      if (!audioReady()) return; var t = AC.currentTime;
      tone('sawtooth', 160, 150, t, 0.3, 0.16, 900);
      tone('sawtooth', 119, 112, t + 0.02, 0.32, 0.12, 700);
    },
    win: function () {
      if (!audioReady()) return; var t = AC.currentTime;
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach(function (f, i) {
        tone('triangle', f, f, t + i * 0.09, 0.55 - i * 0.04, 0.2);
        tone('sine', f * 2, f * 2, t + i * 0.09, 0.3, 0.05);
      });
    },
    lose: function () {
      if (!audioReady()) return; var t = AC.currentTime;
      [392, 330, 262].forEach(function (f, i) { tone('triangle', f, f * 0.98, t + i * 0.14, 0.4, 0.16); });
    },
    place: function () {
      if (!audioReady()) return; var t = AC.currentTime;
      tone('sine', 900, 700, t, 0.04, 0.12);
    },
    tick: function (left) {
      if (!audioReady()) return; var t = AC.currentTime, hi = left <= 3;
      tone('square', hi ? 1320 : 990, hi ? 1320 : 990, t, 0.04, hi ? 0.07 : 0.045, 3000);
    },
    combo: function (k) {
      if (!audioReady()) return; var t = AC.currentTime, base = 660 * Math.pow(1.122, Math.min(6, k));
      tone('triangle', base, base, t, 0.12, 0.09); tone('triangle', base * 1.5, base * 1.5, t + 0.07, 0.16, 0.08);
    },
    call: function () {
      if (!audioReady()) return; var t = AC.currentTime;
      tone('sine', 880, 880, t, 0.08, 0.1); tone('sine', 1320, 1320, t + 0.07, 0.1, 0.08);
    }
  };

  /* ------------------------------------------------------------------ */
  /* Ball art: equirectangular textures + per-pixel sphere shading      */
  /* ------------------------------------------------------------------ */
  function mkCanvas(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; }
  var TEX_SETS = {}; // set id -> [ball] -> [{w, data}, ...]: octahedral maps at three sizes, built the first time a ball is drawn
  function textureFor(set, n) {
    var T = TEX_SETS[set] || (TEX_SETS[set] = []);
    return T[n] || (T[n] = buildBallTexture(set, n));
  }
  // fallback set, also the reference for the classic colours
  function plainBallTexture(n) {
    var TW = 512, TH = 256, cv = mkCanvas(TW, TH), c = cv.getContext('2d');
    var img = c.createImageData(TW, TH), d = img.data;
    var col = baseRGB(n), stripe = n > 8, isCue = n === 0;
    var white = [250, 248, 240], red = [206, 28, 40];
    var bandA = 34 * DEG, discA = 31 * DEG, aaw = 1.6 * PI / TH;
    var dots = [[1, 0, 0, 6.5], [-1, 0, 0, 6.5], [0, 1, 0, 4.5], [0, -1, 0, 4.5], [0, 0, 1, 4.5], [0, 0, -1, 4.5]];
    for (var v = 0; v < TH; v++) {
      var lat = PI / 2 - (v + 0.5) / TH * PI, sl = Math.sin(lat), cl = Math.cos(lat);
      for (var u = 0; u < TW; u++) {
        var lon = (u + 0.5) / TW * TAU - PI, px = cl * Math.cos(lon), py = cl * Math.sin(lon), pz = sl;
        var r, g, b, k;
        if (isCue) {
          r = white[0]; g = white[1]; b = white[2];
          for (var q = 0; q < dots.length; q++) {
            var dt = dots[q], dd = px * dt[0] + py * dt[1] + pz * dt[2];
            if (dd > 0.97) {
              k = clamp((dt[3] * DEG - Math.acos(Math.min(1, dd))) / aaw + 0.5, 0, 1);
              r += (red[0] - r) * k; g += (red[1] - g) * k; b += (red[2] - b) * k;
            }
          }
        } else {
          r = col[0]; g = col[1]; b = col[2];
          if (stripe) {
            var la = Math.asin(Math.abs(pz));
            k = clamp((la - bandA) / aaw + 0.5, 0, 1);
            r += (white[0] - r) * k; g += (white[1] - g) * k; b += (white[2] - b) * k;
          }
          var ax = Math.abs(px);
          if (ax > 0.8) {
            k = clamp((discA - Math.acos(Math.min(1, ax))) / aaw + 0.5, 0, 1);
            r += (white[0] - r) * k; g += (white[1] - g) * k; b += (white[2] - b) * k;
          }
        }
        var o = (v * TW + u) * 4;
        d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
      }
    }
    c.putImageData(img, 0, 0);
    if (!isCue) {
      var txt = String(n), two = txt.length > 1;
      var size = two ? 50 : 56;
      c.fillStyle = '#16161a';
      c.font = '800 ' + size + 'px "Arial Black", Arial, Helvetica, sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      [TW / 2, 0, TW].forEach(function (cx) {
        c.save(); c.translate(cx, TH / 2 + 2); c.scale(two ? 0.74 : 0.92, 1);
        c.fillText(txt, 0, 0);
        if (n === 6 || n === 9) c.fillRect(-13, size * 0.4, 26, 5);
        c.restore();
      });
    }
    return cv;
  }
  function buildBallTexture(set, n) {
    var TW = 512, TH = 256, cv = null, c;
    if (Art && Art.ballTexture) { try { cv = Art.ballTexture(set, n); } catch (e) { if (global.console) console.error(e); } }
    if (!cv) cv = plainBallTexture(n);
    c = cv.getContext('2d');
    // resample into an octahedral map: lookups need no trig, just abs/divide
    var eq = c.getImageData(0, 0, TW, TH).data, OS = 320, oc = mkCanvas(OS, OS), ox2 = oc.getContext('2d'), oimg = ox2.createImageData(OS, OS), od = oimg.data;
    for (var j = 0; j < OS; j++) {
      for (var i = 0; i < OS; i++) {
        var ou = (i + 0.5) / OS * 2 - 1, ov = (j + 0.5) / OS * 2 - 1, oz = 1 - Math.abs(ou) - Math.abs(ov);
        if (oz < 0) { var tu = (1 - Math.abs(ov)) * (ou < 0 ? -1 : 1), tv = (1 - Math.abs(ou)) * (ov < 0 ? -1 : 1); ou = tu; ov = tv; }
        var ln = Math.sqrt(ou * ou + ov * ov + oz * oz), dx = ou / ln, dy = ov / ln, dz = oz / ln;
        var eu = ((Math.atan2(dy, dx) / TAU + 0.5) * TW) | 0, ev = (Math.acos(clamp(dz, -1, 1)) / PI * TH) | 0;
        if (eu >= TW) eu = TW - 1; if (ev >= TH) ev = TH - 1;
        var si = (ev * TW + eu) * 4, di = (j * OS + i) * 4;
        od[di] = eq[si]; od[di + 1] = eq[si + 1]; od[di + 2] = eq[si + 2]; od[di + 3] = 255;
      }
    }
    ox2.putImageData(oimg, 0, 0);
    var levels = [], src = oc;
    [OS, 160, 80].forEach(function (w) {
      var lc;
      if (w === OS) lc = oc;
      else { lc = mkCanvas(w, w); var lx = lc.getContext('2d'); lx.imageSmoothingQuality = 'high'; lx.drawImage(src, 0, 0, w, w); src = lc; }
      levels.push({ w: w, data: lc.getContext('2d').getImageData(0, 0, w, w).data });
    });
    return levels;
  }

  var LIGHT = (function () { var x = -0.32, y = -0.45, z = -1, l = hyp(hyp(x, y), z); return [x / l, y / l, z / l]; })();
  var HALF = (function () { var x = LIGHT[0], y = LIGHT[1], z = LIGHT[2] - 1, l = hyp(hyp(x, y), z); return [x / l, y / l, z / l]; })();

  function buildBallGeom(rpx) {
    var S = Math.ceil(rpx * 2 + 3), c = S / 2, N = S * S;
    var g = { S: S, rpx: rpx, n: 0, idx: new Int32Array(N), nx: new Float32Array(N), ny: new Float32Array(N), nz: new Float32Array(N),
      sh: new Float32Array(N), sp: new Float32Array(N), rm: new Float32Array(N), a: new Uint8Array(N) };
    for (var y = 0; y < S; y++) {
      for (var x = 0; x < S; x++) {
        var px = (x + 0.5 - c) / rpx, py = (y + 0.5 - c) / rpx, d = hyp(px, py);
        var cov = clamp((1 - d) * rpx + 0.5, 0, 1);
        if (cov <= 0) continue;
        if (d > 0.995) { px *= 0.995 / d; py *= 0.995 / d; }
        var pz = Math.sqrt(Math.max(0, 1 - px * px - py * py));
        var nx = px, ny = py, nz = -pz;
        var diff = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
        var nh = Math.max(0, nx * HALF[0] + ny * HALF[1] + nz * HALF[2]);
        var k = g.n++;
        g.idx[k] = (y * S + x) * 4; g.nx[k] = nx; g.ny[k] = ny; g.nz[k] = nz;
        g.sh[k] = (0.26 + 0.86 * diff) * (0.78 + 0.22 * pz);
        // overhead lamp: a soft rectangular bar reflection + a tight hot spot + broad sheen
        var rz = 1 - 2 * nz * nz, bar = 0;
        if (rz < -0.05) {
          var lx = (-2 * nz * nx) / -rz + 0.2, ly = (-2 * nz * ny) / -rz + 0.28;
          var ex = clamp((0.46 - Math.abs(lx)) / 0.1, 0, 1), ey = clamp((0.12 - Math.abs(ly)) / 0.06, 0, 1);
          bar = ex * ey;
        }
        g.sp[k] = 255 * (0.55 * bar + 0.7 * Math.pow(nh, 160) + 0.14 * Math.pow(nh, 12));
        g.rm[k] = Math.pow(1 - pz, 2.4) * (0.35 + 0.65 * Math.max(0, px * 0.55 + py * 0.8));
        g.a[k] = Math.round(cov * 255);
      }
    }
    return g;
  }

  function rrect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.arcTo(x + w, y, x + w, y + r, r);
    c.lineTo(x + w, y + h - r); c.arcTo(x + w, y + h, x + w - r, y + h, r);
    c.lineTo(x + r, y + h); c.arcTo(x, y + h, x, y + h - r, r);
    c.lineTo(x, y + r); c.arcTo(x, y, x + r, y, r); c.closePath();
  }
  function polyPath(c, pts) { c.beginPath(); c.moveTo(pts[0].x, pts[0].y); for (var i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y); c.closePath(); }
  function cushionPath(c, pts) {
    c.beginPath(); c.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length - 1; i++) c.arcTo(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, KN);
    c.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
  }
  function woodClip(c) {
    c.beginPath();
    c.rect(-RAIL - 20, -RAIL - 20, OW + 40, OH + 40);
    c.rect(-CUSH, -CUSH, W + CUSH * 2, H + CUSH * 2);
    c.clip('evenodd');
  }

  /* Static table art lives in art-table.js; this plain table only shows if that file failed to load */
  function drawTable(c, sc, look) {
    if (Art && Art.paintTable) { try { Art.paintTable(c, sc, look); return; } catch (e) { if (global.console) console.error(e); } }
    rrect(c, -RAIL, -RAIL, OW, OH, 60); c.fillStyle = '#4a210f'; c.fill();
    c.fillStyle = '#167562'; c.fillRect(-CUSH, -CUSH, W + CUSH * 2, H + CUSH * 2);
    POCKETS.forEach(function (p) { holePath(c, p); c.fillStyle = '#050302'; c.fill(); });
    CUSHIONS.forEach(function (pts) { cushionPath(c, pts); c.closePath(); c.fillStyle = '#0f5a4b'; c.fill(); });
  }

  /* ------------------------------------------------------------------ */
  /* Game factory                                                       */
  /* ------------------------------------------------------------------ */
  var GUIDES = ['full', 'standard', 'pro'];
  function clockVal(v, def) { v = Number(v); return v === 0 || (v >= 10 && v <= 120) ? v : def; }

  function createGame(opts) {
    opts = opts || {};
    var canvas = opts.canvas;
    if (!canvas || !canvas.getContext) throw new Error('CornerPocket.createGame needs a canvas');
    var ctx = canvas.getContext('2d');

    var cfg = {
      mode: opts.mode || 'cpu', difficulty: opts.difficulty || 'medium',
      players: normPlayers(opts.players), sound: opts.sound !== false,
      game: opts.game === '9ball' ? '9ball' : '8ball',
      shotClock: clockVal(opts.shotClock, 45),
      guide: GUIDES.indexOf(opts.guide) >= 0 ? opts.guide : 'standard',
      cues: ['house', 'house'], look: { table: 'mahogany', cloth: 'default' }, ballSet: 'classic', seat: 0
    };
    var phys = [P0.statsToPhysics({ power: 5, aim: 5, spin: 5 }), P0.statsToPhysics({ power: 5, aim: 5, spin: 5 })];
    // online play: the server decides, this table plays the same shot and then takes on the server's state
    var net = { auth: null, queue: [], shotNo: 0, clockEnd: 0, openAt: 0, wait: false, aim: null, resolving: false, sentAt: 0, sentKey: '', last: null };
    var handlers = {};
    var balls = []; for (var bi = 0; bi <= 15; bi++) balls.push(newBall(bi));
    var cue = balls[0];
    var phase = 'aiming', turn = 0, isBreak = true, tableOpen = true, groups = [null, null], calledPocket = null, winner = null;
    var sliderPower = 0.7, pullPower = 0, spin = { x: 0, y: 0 }, aim = 0, shotsTaken = 0, potOrder = [];
    var shot = null, shotTime = 0, acc = 0, timers = [];
    var pointer = { x: HEAD.x + 600, y: HEAD.y, inside: false }, pull = null, touchAim = false, bih = { x: HEAD.x, y: HEAD.y, drag: false }, hoverPocket = -1;
    var anim = { strike: null, follow: null, shake: null, glow: [0, 0, 0, 0, 0, 0], particles: [], flourish: 0, texts: [] };
    var cueMove = null;               // null | 'kitchen' | 'anywhere': cue ball may still be picked up this turn
    var clockLeft = 0, clockPaused = false, clockTick = -1;
    var potsBy = [[], []], run = 0;   // balls each player has sunk (9-ball cards), current run of the shooter
    var pred = null, predKey = '';    // trajectory preview cache
    var cpu = null, autoplay = false, fastThink = false, destroyed = false;
    var frameBox = null, frameKey = '';   // where the table sits inside a larger canvas (css px)
    var paused = false, lookKey = 'mahogany/default';
    var dpr = 1, sc = 0.4, ox = 0, oy = 0, bw = 0, bh = 0, staticCv = null, geom = null, sprites = [], shadowCv = null;
    var reduced = false, mq = null, raf = 0, lastTs = 0, clock = 0;
    var stats = { show: false, fps: 60, ms: 0, max: 0, paints: 0, frames: 0 };

    try { mq = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)'); reduced = !!(mq && mq.matches); } catch (e) { mq = null; }
    function onMq() { reduced = !!(mq && mq.matches); }
    if (mq) { if (mq.addEventListener) mq.addEventListener('change', onMq); else if (mq.addListener) mq.addListener(onMq); }

    function normPlayers(p) {
      var a = (p && p[0] && p[0].name) ? String(p[0].name) : 'You';
      var b = (p && p[1] && p[1].name) ? String(p[1].name) : 'Computer';
      return [{ name: a }, { name: b }];
    }

    /* ---------- events ---------- */
    function on(ev, fn) { (handlers[ev] = handlers[ev] || []).push(fn); return api; }
    function off(ev, fn) { var l = handlers[ev]; if (!l) return api; if (!fn) handlers[ev] = []; else handlers[ev] = l.filter(function (f) { return f !== fn; }); return api; }
    function emit(ev, payload) {
      var l = handlers[ev]; if (!l || !l.length) return;
      l.slice().forEach(function (fn) { try { fn(payload); } catch (e) { if (global.console) console.error(e); } });
    }
    function msg(text, kind) { emit('message', { text: text, kind: kind || 'info' }); }

    /* ---------- names / grammar ---------- */
    function isYou(i) { return /^you$/i.test(cfg.players[i].name.trim()); }
    function N(i) { return cfg.players[i].name; }
    function n_(i) { return isYou(i) ? 'you' : cfg.players[i].name; }
    function V(i, plural, single) { return isYou(i) ? plural : single; }
    function poss(i) { return isYou(i) ? 'your' : cfg.players[i].name + "'s"; }
    function listBalls(arr) {
      if (!arr.length) return 'nothing';
      if (arr.length === 1) return 'the ' + arr[0] + '-ball';
      return 'the ' + arr.slice(0, -1).join(', ') + ' and ' + arr[arr.length - 1];
    }

    /* ---------- state ---------- */
    function isCpu(i) { return (cfg.mode === 'cpu' && i === 1) || (autoplay && cfg.mode !== 'practice'); }
    function remote() { return cfg.mode === 'remote'; }
    function mine() { return !remote() || (turn === cfg.seat && !net.wait && Date.now() >= net.openAt); }
    function nine() { return cfg.game === '9ball'; }
    function groupLeft(g) { return g ? groupBalls(g).filter(function (n) { return balls[n].on; }) : []; }
    function onEight(i) { return !nine() && cfg.mode !== 'practice' && !isBreak && !!groups[i] && groupLeft(groups[i]).length === 0 && balls[8].on; }
    function lowestOn(bs) { return P0.lowestOn(bs || balls); }
    function clockOn() { return cfg.shotClock > 0 && cfg.mode !== 'practice' && phase !== 'gameOver'; }
    function snapshot() {
      var onT = [], i;
      for (i = 1; i <= 15; i++) if (balls[i].on || (balls[i].sink && balls[i].sink.t < 1 && potOrder.indexOf(i) < 0)) onT.push(i);
      var pl = [0, 1].map(function (k) {
        var g = groups[k], rem, pot;
        if (cfg.mode === 'practice') {
          rem = k === 0 ? onT.slice() : []; pot = k === 0 ? potOrder.slice() : [];
        } else if (nine()) {
          rem = onT.slice(); pot = potsBy[k].slice();
        } else if (g) {
          rem = groupBalls(g).filter(function (n) { return balls[n].on; });
          pot = groupBalls(g).filter(function (n) { return !balls[n].on; });
        } else { rem = []; pot = []; }
        return { name: cfg.players[k].name, group: g, remaining: rem, potted: pot, onEight: onEight(k), isCpu: isCpu(k) };
      });
      return {
        mode: cfg.mode, difficulty: cfg.difficulty, phase: phase, turn: turn, isBreak: isBreak, tableOpen: tableOpen,
        players: pl, ballsOnTable: onT, pottedAll: potOrder.slice(), calledPocket: calledPocket, winner: winner,
        power: phase === 'pulling' || (phase === 'cpuThinking' && pullPower > 0) ? pullPower : sliderPower,
        spin: { x: spin.x, y: spin.y }, cues: cfg.cues.slice(), sound: cfg.sound, seat: remote() ? cfg.seat : null, remote: remote(), shots: shotsTaken,
        game: cfg.game, lowest: lowestOn(), guide: cfg.guide, shotClock: cfg.shotClock, cueMove: cueMove, run: run
      };
    }
    function emitState() { emit('state', snapshot()); }

    /* ---------- racking ---------- */
    function setOrientation(b, tilt) {
      var m = [0, 1, 0, 0, 0, -1, -1, 0, 0];
      b.m = m; b.rv++;
      var save = [b.wx, b.wy, b.wz];
      b.wz = 1; b.wx = 0; b.wy = 0; rotateBall(b, (Math.random() - 0.5) * 0.7);
      if (tilt) { var a = Math.random() * TAU; b.wx = Math.cos(a); b.wy = Math.sin(a); b.wz = 0; rotateBall(b, (Math.random() - 0.5) * 0.45); }
      b.wx = save[0]; b.wy = save[1]; b.wz = save[2];
    }
    function rack() {
      if (nine()) P0.rack9(balls, Math.random); else P0.rack8(balls, Math.random);
      for (var i = 0; i < 16; i++) if (balls[i].on) setOrientation(balls[i], true);
      potOrder = []; aim = 0; pointer.x = FOOT.x; pointer.y = FOOT.y;
    }
    function resetBall(b) { b.on = true; b.vx = b.vy = b.wx = b.wy = b.wz = 0; b.moving = false; b.sink = null; }
    function spotFree(x, y, skip) { return P0.spotFree(balls, x, y, skip); }
    function respotEight(num) {
      var n = num || 8;
      if (potOrder.indexOf(n) >= 0) potOrder.splice(potOrder.indexOf(n), 1);
      [0, 1].forEach(function (k) { var i = potsBy[k].indexOf(n); if (i >= 0) potsBy[k].splice(i, 1); });
      P0.respot(balls, n);
    }
    function freeSpotNear(x, y) { return P0.freeSpotNear(balls, x, y, cue); }
    function respotCue() { var p = freeSpotNear(HEAD.x, HEAD.y); cue.x = p.x; cue.y = p.y; resetBall(cue); }

    /* ---------- game flow ---------- */
    function clearAnims() {
      timers = []; cpu = null; pull = null; anim.strike = null; anim.follow = null; anim.particles = []; anim.flourish = 0; anim.texts = [];
      cueMove = null; pred = null; predKey = '';
      anim.glow = [0, 0, 0, 0, 0, 0]; shot = null; acc = 0; pullPower = 0;
    }
    function newGame(o) {
      o = o || {};
      if (o.mode) cfg.mode = o.mode;
      if (o.difficulty) cfg.difficulty = o.difficulty;
      if (o.players) cfg.players = normPlayers(o.players);
      dress(o);
      cfg.seat = o.seat === 1 ? 1 : 0;
      if (typeof o.sound === 'boolean') cfg.sound = o.sound;
      if (o.game) cfg.game = o.game === '9ball' ? '9ball' : '8ball';
      if (o.shotClock !== undefined) cfg.shotClock = clockVal(o.shotClock, cfg.shotClock);
      if (GUIDES.indexOf(o.guide) >= 0) cfg.guide = o.guide;
      clearAnims();
      rack();
      isBreak = true; tableOpen = true; groups = [null, null]; calledPocket = null; winner = null; shotsTaken = 0;
      potsBy = [[], []]; run = 0;
      turn = o.breaker === 1 && cfg.mode !== 'practice' ? 1 : 0;
      var what = nine() ? '9-ball' : '8-ball';
      net.queue = []; net.auth = null; net.wait = false; net.aim = null; net.openAt = 0;
      if (o.silent) return;
      if (cfg.mode === 'practice') msg('Practice ' + what + ' racked. Take your time.', 'turn');
      else if (isCpu(turn) || !mine()) msg(N(turn) + ' to break (' + what + ').', 'turn');
      else msg(N(turn) + ' to break (' + what + ').', 'turn');
      startTurn(turn, false);
    }
    /* cues, stats and looks */
    function dress(o) {
      if (o.cues) cfg.cues = [o.cues[0] || 'house', o.cues[1] || 'house'];
      if (o.stats) phys = [0, 1].map(function (i) { return P0.statsToPhysics(o.stats[i] || { power: 5, aim: 5, spin: 5 }); });
      if (o.balls && o.balls !== cfg.ballSet) { cfg.ballSet = o.balls; sprites = []; }
      if (o.look) { var k = o.look.table + '/' + o.look.cloth; cfg.look = { table: o.look.table || 'mahogany', cloth: o.look.cloth || 'default' }; if (k !== lookKey) { lookKey = k; if (staticCv) { staticCv = null; resize(); } } }
    }
    function later(sec, fn) { timers.push({ t: sec, fn: fn }); }

    /* ---------- shot clock ---------- */
    function clockRunning() {
      return clockOn() && !remote() && !clockPaused && !isCpu(turn) && !anim.strike &&
        (phase === 'aiming' || phase === 'pulling' || phase === 'ballInHand' || phase === 'callPocket');
    }
    function updateClock(dt) {
      if (remote()) return remoteClock();
      if (!clockRunning()) return;
      clockLeft = Math.max(0, clockLeft - dt);
      var tenth = Math.ceil(clockLeft * 10);
      if (tenth !== clockTick) {
        if (cfg.sound && clockLeft <= 5 && Math.ceil(clockLeft) !== Math.ceil(clockTick / 10)) SFX.tick(clockLeft);
        clockTick = tenth;
        emit('clock', { left: clockLeft, total: cfg.shotClock, turn: turn });
      }
      if (clockLeft <= 0) timeoutFoul();
    }
    function timeoutFoul() {
      var p = turn, o = 1 - p;
      pull = null; pullPower = 0; bih.drag = false;
      emit('foul', { reason: 'Shot clock ran out', code: 'timeout', by: p });
      if (cfg.sound) SFX.foul();
      emit('clock', { left: 0, total: cfg.shotClock, turn: p });
      if (isBreak) {
        if (!cue.on) { cue.x = HEAD.x; cue.y = HEAD.y; resetBall(cue); }
        msg('Time! ' + N(p) + ' ran out the shot clock on the break. ' + N(o) + ' ' + V(o, 'break', 'breaks') + ' instead.', 'foul');
        startTurn(o, false);
      } else {
        msg('Time! ' + N(p) + ' ran out the shot clock. ' + N(o) + ' ' + V(o, 'have', 'has') + ' ball in hand.', 'foul');
        startTurn(o, true);
      }
    }

    function startTurn(pl, ballInHand) {
      if (net.resolving) return;            // online: the server's state follows in a moment
      if (pl !== turn || ballInHand) run = 0;
      turn = pl; calledPocket = null; hoverPocket = -1; restAim = aim; hold = null; touchAim = false; pullPower = 0; pull = null; pred = null; predKey = '';
      cueMove = isBreak ? 'kitchen' : (ballInHand ? 'anywhere' : null);
      clockLeft = cfg.shotClock; clockTick = -1;
      emit('clock', { left: clockLeft, total: cfg.shotClock, turn: pl, cpu: isCpu(pl), off: !(cfg.shotClock > 0 && cfg.mode !== 'practice') });
      if (ballInHand) {
        var start = cue.on ? { x: cue.x, y: cue.y } : (cue.sink ? HEAD : { x: cue.x, y: cue.y });
        cue.on = false; cue.sink = null;
        bih.x = clamp(start.x, R, W - R); bih.y = clamp(start.y, R, H - R); bih.drag = false;
      }
      if (isCpu(pl)) { startCpu(!!ballInHand); return; }
      if (remote() && pl !== cfg.seat) { phase = 'watching'; net.aim = { a: aim, p: 0, x: bih.x, y: bih.y, sa: aim, sp: 0 }; emitState(); return; }
      if (ballInHand) phase = 'ballInHand';
      else if (onEight(pl)) phase = 'callPocket';
      else phase = 'aiming';
      if (onEight(pl)) msg(N(pl) + ' ' + V(pl, 'are', 'is') + ' on the 8-ball. Call a pocket' + (ballInHand ? ' after placing the cue ball.' : '.'), 'info');
      emitState();
    }

    function validPlacement(x, y) {
      if (cueMove === 'kitchen' && x > HEAD.x) return false;
      return x >= R && x <= W - R && y >= R && y <= H - R && spotFree(x, y, cue);
    }
    function clampBih(x, y) {
      bih.x = clamp(x, R, cueMove === 'kitchen' ? HEAD.x : W - R); bih.y = clamp(y, R, H - R);
    }
    // pick the cue ball back up (ball in hand / break set-up) before the shot
    function pickUpCue() {
      if (!cueMove || phase !== 'aiming' || !cue.on) return false;
      bih.x = cue.x; bih.y = cue.y; cue.on = false; bih.drag = true; phase = 'ballInHand'; pred = null;
      emitState(); return true;
    }
    function tryPlace(x, y) {
      if (phase !== 'ballInHand' || !validPlacement(x, y)) return false;
      cue.x = q4(x); cue.y = q4(y); resetBall(cue);
      if (cfg.sound) SFX.place();
      phase = onEight(turn) && calledPocket === null ? 'callPocket' : 'aiming';
      var dx = pointer.x - cue.x, dy = pointer.y - cue.y; if (hyp(dx, dy) > R) aim = Math.atan2(dy, dx); restAim = aim;
      emitState();
      return true;
    }
    function doCallPocket(k, silent) {
      k = Number(k);
      if (!(k >= 0 && k <= 5) || isCpu(turn) || !mine() || !onEight(turn)) return false;
      if (phase !== 'callPocket' && phase !== 'aiming') return false;
      calledPocket = k;
      if (cfg.sound) SFX.call();
      if (!silent) msg(N(turn) + ' called the ' + POCKET_NAMES[k] + ' pocket. Tap another to change it.', 'info');
      phase = 'aiming';
      emitState();
      return true;
    }

    function shotContext(pl) {
      return { isBreak: isBreak, tableOpen: tableOpen, group: groups[pl], onEight: onEight(pl), calledPocket: calledPocket, groupLeft: groupLeft(groups[pl]),
        game: cfg.game, lowest: lowestOn() };
    }

    function strike(power, angle, sp, byCpu) {
      if (!cue.on) return false;
      power = clamp(power, 0, 1);
      if (remote() && turn === cfg.seat) {
        if (net.wait) return false;
        net.last = { t: 'shoot', n: net.shotNo, angle: angle, power: power, spin: { x: sp.x, y: sp.y }, cue: cueMove ? { x: cue.x, y: cue.y } : undefined, pocket: calledPocket === null ? undefined : calledPocket };
        net.auth = null; emit('remoteShoot', net.last);
      }
      phase = 'moving'; cueMove = null; pred = null; predKey = '';
      var back = byCpu ? pullPower * 240 : (pull ? pullPower * 240 : 90 + power * 120);
      anim.strike = { t: 0, dur: 0.055 + 0.06 * (1 - power), from: back, power: power, angle: angle, spin: { x: sp.x, y: sp.y } };
      pull = null;
      emitState();
      return true;
    }
    function contact(s) {
      var ph = phys[turn], speed = powerToSpeed(s.power, ph.power);
      shot = newRecord(turn);
      shot.ctx = shotContext(turn);
      shot.sink = makeRecorder(shot, mainSink);
      shot.start = balls.map(function (b) { return { x: b.x, y: b.y }; }); shot.potN = 0;
      applyStrike(cue, s.angle, speed, s.spin, ph.spin);
      if (s.v) { cue.vx = s.v[0]; cue.vy = s.v[1]; cue.wx = s.v[2]; cue.wy = s.v[3]; cue.wz = s.v[4]; }
      shotTime = 0; acc = 0;
      if (cfg.sound) SFX.cue(s.power);
      if (shot.ctx.isBreak && s.power > 0.7 && !reduced) anim.shake = { t: 0, dur: 0.38, amp: 7 * s.power };
      anim.follow = { t: 0, angle: s.angle, x: cue.x, y: cue.y, who: turn };
      emit('shot', { by: turn, power: s.power });
      pullPower = 0;
    }
    var mainSink = {
      hit: function (a, b, rel) { if (cfg.sound) SFX.click(rel); },
      cushion: function (b, v) { if (cfg.sound) SFX.cushion(v); },
      pot: function (b, k) {
        if (cfg.sound) SFX.pocket(b.sink ? b.sink.v : 1000);
        anim.glow[k] = 1;
        if (b.n !== 0) { potOrder.push(b.n); emit('pot', { ball: b.n, by: shot ? shot.by : turn, pocket: k }); callout(b, k); }
      }
    };
    // arcade feedback for good pots: banks, combos, long pots, doubles
    function callout(b, k) {
      if (!shot || !shot.start) return;
      var p = POCKETS[k], tx = p.x - p.dir.x * 210, ty = p.y - p.dir.y * 170, c = shot.ctx;
      shot.potN++;
      if (c.isBreak) {
        if (shot.potN >= 2) { anim.texts = anim.texts.filter(function (t) { return !t.brk; }); floatText(shot.potN + ' on the break!', W / 2, H * 0.3, '#ffd23f', 60); anim.texts[anim.texts.length - 1].brk = true; }
        return;
      }
      var mine = cfg.mode === 'practice' || nine() || (c.tableOpen ? b.n !== 8 : (c.onEight ? b.n === 8 : groupOf(b.n) === c.group));
      if (!mine) return;
      var label = null, col = '#ffd23f';
      if ((shot.cush[b.n] || 0) > 0) { label = 'Bank shot!'; col = '#7fe3ff'; }
      else if (shot.cueTouched.indexOf(b.n) < 0) { label = 'Combo!'; col = '#ff9de2'; }
      else {
        var s0 = shot.start[b.n], d = hyp(p.x - s0.x, p.y - s0.y), cs = shot.start[0], dc = hyp(s0.x - cs.x, s0.y - cs.y);
        if (d + dc > 2600) label = 'Long pot!';
        else {
          // cut angle between the cue ball's line to the object ball and the object ball's line to the pocket
          var ux = s0.x - cs.x, uy = s0.y - cs.y, vx = p.x - s0.x, vy = p.y - s0.y;
          var cosA = (ux * vx + uy * vy) / ((hyp(ux, uy) * hyp(vx, vy)) || 1);
          if (cosA < 0.42) { label = 'Thin cut!'; col = '#b6f24a'; }
        }
      }
      if (shot.potN === 2) { floatText('Double!', tx, ty - 60, '#ffb347', 58); if (cfg.sound) SFX.combo(2); }
      else if (shot.potN >= 3) { floatText(shot.potN === 3 ? 'Triple!' : shot.potN + ' balls!', tx, ty - 60, '#ffb347', 62); if (cfg.sound) SFX.combo(shot.potN); }
      if (label) { floatText(label, tx, ty, col, 50); emit('callout', { text: label, ball: b.n, by: shot.by }); }
    }

    function anyMoving() { for (var i = 0; i < 16; i++) if (balls[i].on && balls[i].moving) return true; return false; }
    function anySinking() { for (var i = 0; i < 16; i++) if (balls[i].sink && balls[i].sink.t < 1) return true; return false; }

    function resolveShot() {
      var rec = shot; shot = null; shotsTaken++;
      if (remote()) { phase = 'waiting'; net.resolving = true; try { announce(rec); } finally { net.resolving = false; } net.wait = true; if (net.auth) takeAuth(net.auth); else later(0.5, function () { if (phase === 'waiting') emitState(); }); return; }
      announce(rec);
    }
    // work out what the shot meant, tell the players and move the game on
    function announce(rec) {
      var p = rec.by, o = 1 - p;
      if (cfg.mode === 'practice') return resolvePractice(rec);
      if (nine()) return resolveNine(rec);
      var cx = rec.ctx, out = judge(rec, cx), txt;
      var obj = rec.potted.filter(function (n) { return n !== 8; });
      if (cx.isBreak) {
        isBreak = false;
        if (out.respot8) respotEight();
        if (out.illegalBreak) {
          var k = rec.cushionBalls.length;
          txt = 'Illegal break: no ball potted and only ' + k + (k === 1 ? ' ball' : ' balls') + ' reached a cushion. ' + N(o) + ' ' + V(o, 're-rack', 're-racks') + ' and ' + V(o, 'break', 'breaks') + '.';
          emit('foul', { reason: 'Illegal break', code: 'illegal-break', by: p });
          msg(txt, 'foul'); if (cfg.sound) SFX.foul();
          if (net.resolving) return;
          phase = 'moving'; emitState();
          later(1.2, function () { rack(); isBreak = true; tableOpen = true; groups = [null, null]; startTurn(o, false); });
          return;
        }
        if (out.foul) {
          txt = 'Foul on the break: ' + N(p) + ' scratched the cue ball. ' + (out.respot8 ? 'The 8-ball was re-spotted. ' : '') + N(o) + ' ' + V(o, 'have', 'has') + ' ball in hand and the table is open.';
          emit('foul', { reason: 'Scratch on the break', code: 'break-scratch', by: p });
          msg(txt, 'foul'); if (cfg.sound) SFX.foul();
          startTurn(o, true); return;
        }
        if (out.cont) {
          txt = obj.length ? N(p) + ' potted ' + listBalls(obj) + ' on the break.' : 'The 8-ball dropped on the break.';
          if (out.respot8) txt += ' The 8-ball was re-spotted.';
          txt += ' The table is still open, ' + n_(p) + ' ' + V(p, 'shoot', 'shoots') + ' again.';
          msg(txt, 'pot'); startTurn(p, false); return;
        }
        msg('Legal break, but nothing dropped. The table is open. Over to ' + n_(o) + '.', 'turn');
        startTurn(o, false); return;
      }
      if (out.eight) {
        var reasons = {
          'win': N(p) + ' potted the 8-ball in the called pocket. ' + N(p) + ' ' + V(p, 'win', 'wins') + '!',
          'lose-early': N(p) + ' potted the 8-ball before clearing ' + poss(p) + ' group. ' + N(o) + ' ' + V(o, 'win', 'wins') + '.',
          'lose-with-last': N(p) + ' potted the 8-ball on the same shot as ' + poss(p) + ' last group ball. ' + N(o) + ' ' + V(o, 'win', 'wins') + '.',
          'lose-pocket': N(p) + ' potted the 8-ball in the ' + POCKET_NAMES[rec.eightPocket] + ' pocket' + (cx.calledPocket === null ? ' without calling it' : ' instead of the called ' + POCKET_NAMES[cx.calledPocket]) + '. ' + N(o) + ' ' + V(o, 'win', 'wins') + '.',
          'lose-foul': N(p) + ' potted the 8-ball but fouled (' + foulShort(out.foul, rec, cx) + '). ' + N(o) + ' ' + V(o, 'win', 'wins') + '.'
        };
        if (out.eight !== 'win') emit('foul', { reason: out.eight === 'lose-foul' ? '8-ball on a foul' : (out.eight === 'lose-pocket' ? '8-ball in the wrong pocket' : '8-ball potted early'), code: out.eight, by: p });
        finish(out.eight === 'win' ? p : o, out.eight, reasons[out.eight]);
        return;
      }
      if (out.foul) {
        txt = foulText(out.foul, rec, cx, p) + ' ' + N(o) + ' ' + V(o, 'have', 'has') + ' ball in hand.';
        emit('foul', { reason: foulShort(out.foul, rec, cx), code: out.foul, by: p });
        msg(txt, 'foul'); if (cfg.sound) SFX.foul();
        startTurn(o, true); return;
      }
      if (out.assign) {
        groups[p] = out.assign; groups[o] = out.assign === 'solids' ? 'stripes' : 'solids'; tableOpen = false;
        txt = N(p) + ' potted ' + listBalls(obj) + '. ' + N(p) + ' ' + V(p, 'are', 'is') + ' ' + groups[p] + ', ' + n_(o) + ' ' + V(o, 'are', 'is') + ' ' + groups[o] + '. ' + N(p) + ' ' + V(p, 'shoot', 'shoots') + ' again.';
        msg(txt, 'pot'); bumpRun(p, obj.filter(function (n) { return groupOf(n) === groups[p]; }).length); startTurn(p, false); return;
      }
      if (out.cont) {
        msg(N(p) + ' potted ' + listBalls(obj) + '. ' + N(p) + ' ' + V(p, 'shoot', 'shoots') + ' again.', 'pot');
        bumpRun(p, obj.filter(function (n) { return groupOf(n) === groups[p]; }).length); startTurn(p, false); return;
      }
      if (obj.length) txt = N(p) + ' potted ' + listBalls(obj) + ' for ' + n_(o) + '. Over to ' + n_(o) + '.';
      else txt = 'No ball potted. Over to ' + n_(o) + '.';
      msg(txt, 'turn'); startTurn(o, false);
    }
    function bumpRun(p, k) {
      var before = run; run += k;
      if (run >= 3 && Math.floor(run) > before) {
        floatText(run + ' in a row!', W / 2, H * 0.22, '#b6f24a', 60);
        if (cfg.sound) SFX.combo(run);
      }
      emit('run', { by: p, run: run });
    }
    function resolveNine(rec) {
      var p = rec.by, o = 1 - p, cx = rec.ctx, out = judge9(rec, cx), txt;
      var obj = rec.potted.slice(), wasBreak = cx.isBreak;
      obj.forEach(function (n) { if (potsBy[p].indexOf(n) < 0) potsBy[p].push(n); });
      isBreak = false;
      if (out.nine === 'win') {
        var early = obj.length > 1 || cx.lowest !== 9;
        finish(p, wasBreak ? 'nine-break' : 'nine', N(p) + (wasBreak ? ' sank the 9-ball on the break!' : ' potted the 9-ball' + (early ? ' off the ' + cx.lowest + '-ball' : '') + '.') + ' ' + N(p) + ' ' + V(p, 'win', 'wins') + '.');
        return;
      }
      if (out.respot9) respotEight(9);
      var next = lowestOn();
      if (out.foul) {
        txt = foulText9(out.foul, rec, cx, p) + (out.respot9 ? ' The 9-ball was re-spotted.' : '') + ' ' + N(o) + ' ' + V(o, 'have', 'has') + ' ball in hand on the ' + next + '-ball.';
        emit('foul', { reason: foulShort(out.foul, rec, cx), code: out.foul, by: p });
        msg(txt, 'foul'); if (cfg.sound) SFX.foul();
        startTurn(o, true); return;
      }
      if (out.cont) {
        msg(N(p) + ' potted ' + listBalls(obj) + '. ' + N(p) + ' ' + V(p, 'shoot', 'shoots') + ' again, the ' + next + '-ball is on.', 'pot');
        bumpRun(p, obj.length); startTurn(p, false); return;
      }
      msg((wasBreak ? 'Legal break, nothing dropped. ' : 'No ball potted. ') + 'Over to ' + n_(o) + ', the ' + next + '-ball is on.', 'turn');
      startTurn(o, false);
    }
    function foulText9(code, rec, cx, p) {
      if (code === 'wrong-first') return 'Foul: ' + N(p) + ' hit the ' + rec.firstHit + '-ball first, but the ' + cx.lowest + '-ball was on.';
      if (code === 'weak-break') return 'Foul: weak break. No ball dropped and only ' + rec.cushionBalls.length + ' reached a cushion.';
      return foulText(code, rec, cx, p);
    }
    function foulShort(code, rec, cx) {
      switch (code) {
        case 'weak-break': return 'weak break';
        case 'scratch': return 'cue ball potted';
        case 'no-contact': return 'missed every ball';
        case 'wrong-first': return rec.firstHit === 8 && !cx.onEight ? 'hit the 8-ball first' : 'hit the ' + rec.firstHit + '-ball first';
        case 'no-rail': return 'no cushion after contact';
        default: return 'foul';
      }
    }
    function foulText(code, rec, cx, p) {
      switch (code) {
        case 'scratch': return 'Foul: ' + N(p) + ' scratched, the cue ball went in.';
        case 'no-contact': return 'Foul: ' + N(p) + ' missed every ball.';
        case 'wrong-first':
          if (cx.tableOpen) return 'Foul: ' + N(p) + ' hit the 8-ball first while the table was open.';
          if (cx.onEight) return 'Foul: ' + N(p) + ' had to hit the 8-ball first but hit the ' + rec.firstHit + '-ball.';
          return 'Foul: ' + N(p) + ' hit the ' + rec.firstHit + '-ball first, but ' + poss(p) + ' group is ' + cx.group + '.';
        case 'no-rail': return 'Foul: no ball reached a cushion after ' + poss(p) + ' contact.';
        default: return 'Foul.';
      }
    }
    function resolvePractice(rec) {
      var parts = [];
      isBreak = false;
      var obj = rec.potted.slice();
      if (obj.length) parts.push('Potted ' + listBalls(obj) + '.');
      if (rec.scratch) parts.push('Scratch: you have ball in hand, place the cue ball anywhere.');
      var left = 0; for (var i = 1; i <= 15; i++) if (balls[i].on) left++;
      if (!left) {
        if (rec.scratch && !cue.on) respotCue();
        finish(0, 'cleared', 'Table cleared in ' + shotsTaken + ' shots. Nice work!');
        return;
      }
      if (parts.length) msg(parts.join(' ') + ' ' + left + (left === 1 ? ' ball' : ' balls') + ' left.', rec.scratch ? 'foul' : 'pot');
      if (rec.scratch) { startTurn(0, true); return; }
      if (obj.length) bumpRun(0, obj.length); else run = 0;
      phase = 'aiming'; turn = 0; cueMove = null; emitState();
    }
    function finish(w, code, text) {
      phase = 'gameOver'; winner = w; cpu = null;
      var kind = remote() ? (w === cfg.seat ? 'win' : 'lose') : cfg.mode === 'cpu' && !autoplay ? (w === 0 ? 'win' : 'lose') : 'win';
      msg(text, kind);
      emit('gameOver', { winner: w, reason: text, code: code });
      if (cfg.sound) { if (kind === 'win') SFX.win(); else SFX.lose(); }
      if (kind === 'win') startFlourish();
      emitState();
    }

    /* ---------- online play ---------- */
    // take on the server's picture of the rack
    function loadState(v, spinBalls) {
      v.balls.forEach(function (d) {
        var b = balls[d[0]], was = b.on; b.x = d[1]; b.y = d[2];
        if (d[3]) { resetBall(b); if (spinBalls || !was) setOrientation(b, true); }
        else { b.on = false; b.moving = false; b.vx = b.vy = b.wx = b.wy = b.wz = 0; if (spinBalls) b.sink = null; }
      });
      isBreak = v.isBreak; tableOpen = v.tableOpen; groups = v.groups.slice(); potOrder = v.potOrder.slice(); potsBy = [v.potsBy[0].slice(), v.potsBy[1].slice()];
      net.shotNo = v.shotNo;
    }
    function startRemote(m) {
      var now0 = Date.now();
      newGame({ mode: 'remote', seat: m.seat, game: m.game, players: m.names, breaker: m.state.turn, cues: m.cues, stats: m.stats, look: m.look, balls: m.ballSet, shotClock: m.clock, silent: true });
      loadState(m.state, true);
      net.openAt = now0 + (m.wait || 0) * 1000; net.clockEnd = net.openAt + m.left * 1000;
      if (m.state.winner !== null) { finish(m.state.winner, m.state.endCode, endText(m.state)); return; }
      startTurn(m.state.turn, m.state.cueMove === 'anywhere'); run = m.state.run;
      if (m.resumed) msg('Back at the table. ' + N(turn) + ' ' + V(turn, 'are', 'is') + ' up.', 'turn');
      else msg(N(turn) + ' to break (' + (nine() ? '9-ball' : '8-ball') + ').', 'turn');
      later((m.wait || 0) + 0.02, emitState);
    }
    function endText(v) {
      var w = v.winner, l = 1 - w, why = { resign: N(l) + ' conceded. ', left: N(l) + ' left the table. ', away: N(l) + ' ran out of time three turns in a row. ' }[v.endCode] || '';
      return why + N(w) + ' ' + V(w, 'win', 'wins') + '!';
    }
    function fromServer(m) {
      if (!remote()) return;
      if (m.t === 'aim') { var A = net.aim; if (!A || phase !== 'watching') return; if (m.a !== undefined) A.a = m.a; A.p = m.p || 0; if (m.x !== undefined && m.y !== undefined) { A.x = clamp(m.x, R, W - R); A.y = clamp(m.y, R, H - R); } return; }
      if (m.t === 'reject') {
        shot = null; anim.strike = null; anim.follow = null; net.auth = null; net.wait = false; net.queue = []; loadState(m.state);
        startTurn(m.state.turn, m.state.cueMove === 'anywhere');
        msg({ 'bad-cue-spot': 'The cue ball cannot go there. Place it again.', 'call-pocket': 'Call a pocket for the 8-ball first.' }[m.error] || 'That shot did not reach the table in time. Shoot again.', 'info');
        return;
      }
      m.at = Date.now(); m.clockEnd = m.at + (m.t === 'shot' ? m.seconds * 1000 + 900 + (m.outcome.rerack ? 1200 : 0) : 600) + m.clock * 1000;
      if (m.t === 'shot' && m.by === cfg.seat && (shot || anim.strike || net.wait) && !net.queue.length) { net.auth = m; if (net.wait && !shot && !anim.strike) takeAuth(m); return; }
      if (m.t === 'skip' && m.next.winner !== null) { shot = null; anim.strike = null; pull = null; net.queue = []; return takeAuth(m); }
      net.queue.push(m); pump();
    }
    function pump() {
      if (!net.queue.length || shot || anim.strike || (net.auth && phase === 'moving')) return;
      var m = net.queue.shift();
      if (m.t === 'skip') {
        pull = null; pullPower = 0;
        emit('foul', { reason: 'Shot clock ran out', code: 'timeout', by: m.by }); if (cfg.sound) SFX.foul();
        msg('Time! ' + N(m.by) + ' ran out the shot clock. ' + N(1 - m.by) + ' ' + (m.next.isBreak ? V(1 - m.by, 'break', 'breaks') : V(1 - m.by, 'have', 'has') + ' ball in hand') + '.', 'foul');
        return takeAuth(m);
      }
      // came back from another tab: skip straight to where the table is now
      if (net.queue.length || m.at + m.seconds * 1000 + 1500 < Date.now()) return takeAuth(m);
      loadStart(m);
    }
    function loadStart(m) {
      m.start.forEach(function (d) { var b = balls[d[0]]; if (d[3]) { b.x = d[1]; b.y = d[2]; resetBall(b); } });
      turn = m.by; calledPocket = m.shot.pocket; cueMove = null; net.auth = m; aim = m.shot.angle; phase = 'moving';
      if (calledPocket !== null) msg(N(turn) + ' called the ' + POCKET_NAMES[calledPocket] + ' pocket.', 'info');
      var pw = m.shot.power;
      anim.strike = { t: 0, dur: 0.055 + 0.06 * (1 - pw), from: Math.max(net.aim ? net.aim.sp : 0, pw * 0.8) * 240, power: pw, angle: m.shot.angle, spin: m.shot.spin, v: m.strike };
      emitState();
    }
    function takeAuth(m) {
      var v = m.next;
      // both sides run the same physics, so this should be zero; kept as a health check
      if (m.t === 'shot' && phase === 'waiting' || phase === 'gameOver') v.balls.forEach(function (d) { var b = balls[d[0]]; if (d[3] && b.on && !(m.outcome && (m.outcome.rerack || m.scratch)) && d[0]) net.drift = Math.max(net.drift || 0, hyp(b.x - d[1], b.y - d[2])); });
      net.auth = null; net.wait = false; net.openAt = 0; loadState(v, !!(m.outcome && m.outcome.rerack));
      cfg.shotClock = m.clock || cfg.shotClock; net.clockEnd = m.clockEnd;
      if (v.winner !== null) { if (phase !== 'gameOver') finish(v.winner, v.endCode, endText(v)); winner = v.winner; return; }
      startTurn(v.turn, v.cueMove === 'anywhere'); run = v.run;
      pump();
    }
    function remoteClock() {
      if (phase === 'moving' || phase === 'gameOver' || anim.strike || shot) return;
      clockLeft = clamp((net.clockEnd - Date.now()) / 1000, 0, cfg.shotClock);
      var tenth = Math.ceil(clockLeft * 10);
      if (tenth !== clockTick) {
        if (cfg.sound && turn === cfg.seat && clockLeft > 0 && clockLeft <= 5 && Math.ceil(clockLeft) !== Math.ceil(clockTick / 10)) SFX.tick(clockLeft);
        clockTick = tenth; emit('clock', { left: clockLeft, total: cfg.shotClock, turn: turn });
      }
      if (clockLeft <= 0 && turn === cfg.seat && !net.wait) { pull = null; pullPower = 0; bih.drag = false; net.wait = true; phase = 'waiting'; emitState(); }
    }
    function remoteTick(dt) {
      var A = net.aim, t = Date.now();
      if (phase === 'watching' && A) {
        var k = Math.min(1, dt * 14); A.sa += angDiff(A.sa, A.a) * k; A.sp += (A.p - A.sp) * k;
        if (cueMove) { var bx = cue.on ? cue : bih; bx.x += (A.x - bx.x) * k; bx.y += (A.y - bx.y) * k; }
      } else if (mine() && (phase === 'aiming' || phase === 'pulling' || phase === 'ballInHand' || phase === 'callPocket') && t - net.sentAt > 70) {
        var c = cue.on ? cue : bih, key = aim.toFixed(4) + '|' + pullPower.toFixed(2) + '|' + c.x.toFixed(0) + ',' + c.y.toFixed(0);
        if (key !== net.sentKey) { net.sentKey = key; net.sentAt = t; emit('aimSync', { a: q4(aim), p: Math.round(pullPower * 100) / 100, x: Math.round(c.x), y: Math.round(c.y) }); }
      }
    }

    /* ---------- AI ---------- */
    function startCpu(ballInHand) {
      phase = 'cpuThinking';
      var think = fastThink ? 0.05 : 0.8 + Math.random() * 0.7;
      cpu = { t: 0, think: think, gen: null, plan: null, bih: ballInHand, placed: !ballInHand, pt: 0, stage: 'plan', disp: aim, hint: null, wob: Math.random() * 6, from: { x: bih.x, y: bih.y } };
      cpu.gen = AI.plan({ game: cfg.game, balls: balls, turn: turn, groups: groups, tableOpen: tableOpen, isBreak: isBreak, difficulty: cfg.difficulty, ballInHand: ballInHand, aim: aim, mul: phys[turn].power, onHint: function (a) { if (cpu) cpu.hint = a; } });
      emitState();
    }
    function updateCpu(dt) {
      if (!cpu || phase !== 'cpuThinking') return;
      cpu.t += dt;
      if (!cpu.plan) {
        var t0 = now(), guard = 0;
        while (now() - t0 < 7 && guard++ < 200) {
          var r = cpu.gen.next();
          if (r.done) { cpu.plan = r.value; planReady(); break; }
        }
      }
      var target = cpu.plan ? cpu.plan.angle : (cpu.hint !== null ? cpu.hint : cpu.disp + Math.sin(cpu.t * 2.3 + cpu.wob) * 0.02);
      var dd = angDiff(cpu.disp, target);
      cpu.disp += dd * Math.min(1, dt * (cpu.plan ? 7 : 4));
      if (!cpu.plan || cpu.stage === 'done') { if (cpu.plan && cpu.stage === 'done') return; return; }
      if (!cpu.placed) {
        cpu.pt += dt / (fastThink ? 0.05 : 0.5);
        var k = Math.min(1, cpu.pt), e = k * k * (3 - 2 * k);
        bih.x = cpu.from.x + (cpu.plan.place.x - cpu.from.x) * e;
        bih.y = cpu.from.y + (cpu.plan.place.y - cpu.from.y) * e;
        if (k >= 1) {
          var px = cpu.plan.place.x, py = cpu.plan.place.y;
          if (!spotFree(px, py, cue)) { var f = freeSpotNear(px, py); px = f.x; py = f.y; }
          cue.x = px; cue.y = py; resetBall(cue); cpu.placed = true; cpu.pt = 0;
          cpu.disp = cpu.plan.angle + 0.5 * (Math.random() < 0.5 ? -1 : 1);
          if (cfg.sound) SFX.place();
          emitState();
        }
        return;
      }
      if (cpu.stage === 'plan') {
        if (cpu.t >= cpu.think && Math.abs(angDiff(cpu.disp, cpu.plan.angle)) < 0.004) { cpu.stage = 'pull'; cpu.pt = 0; }
        return;
      }
      if (cpu.stage === 'pull') {
        cpu.pt += dt;
        var dur = fastThink ? 0.05 : 0.45;
        var kk = Math.min(1, cpu.pt / dur);
        pullPower = cpu.plan.power * (1 - Math.pow(1 - kk, 2));
        emit('power', { power: pullPower });
        if (cpu.pt >= dur + (fastThink ? 0 : 0.12)) {
          var pl = cpu.plan; cpu.stage = 'done';
          aim = pl.angle; cpu = null;
          strike(pl.power, pl.angle, pl.spin, true);
        }
      }
    }
    function planReady() {
      var pl = cpu.plan;
      if (onEight(turn) && pl.pocket !== null && pl.pocket !== undefined && pl.kind === 'pot') {
        calledPocket = pl.pocket;
        msg(N(turn) + ' ' + V(turn, 'call', 'calls') + ' the ' + POCKET_NAMES[pl.pocket] + ' pocket.', 'info');
        emitState();
      }
    }
    function now() { return (global.performance && performance.now) ? performance.now() : Date.now(); }

    /* ---------- particles / flourish ---------- */
    function startFlourish() {
      anim.flourish = 1;
      if (reduced) return;
      var cols = ['#ffd23f', '#45f0d3', '#1592ff', '#ee2a7b', '#ffffff', '#ff5e4d'];
      for (var i = 0; i < 160; i++) {
        var a = -PI / 2 + (Math.random() - 0.5) * 2.2, s = 900 + Math.random() * 1500;
        anim.particles.push({ x: W / 2 + (Math.random() - 0.5) * 300, y: H / 2, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1.6 + Math.random() * 1.2, t: 0,
          c: cols[i % cols.length], w: 10 + Math.random() * 12, h: 5 + Math.random() * 6, r: Math.random() * TAU, vr: (Math.random() - 0.5) * 14 });
      }
    }

    /* ---------- update loop ---------- */
    function update(dt) {
      clock += dt;
      for (var i = timers.length - 1; i >= 0; i--) { timers[i].t -= dt; if (timers[i].t <= 0) { var f = timers[i].fn; timers.splice(i, 1); f(); } }
      if (anim.strike) {
        var s = anim.strike; s.t += dt;
        if (s.t >= s.dur) { anim.strike = null; contact(s); }
      }
      if (anim.follow) { anim.follow.t += dt; if (anim.follow.t > 0.45) anim.follow = null; }
      if (shot) {
        acc += dt; var steps = 0;
        while (acc >= H_STEP && steps < 240) {
          for (var pi = 0; pi < 16; pi++) { balls[pi].px = balls[pi].x; balls[pi].py = balls[pi].y; }
          stepWorld(balls, H_STEP, shot.sink, true); acc -= H_STEP; steps++;
        }
        if (steps >= 240) acc = 0;
        shotTime += steps * H_STEP;
        if (shotTime >= 30) { for (i = 0; i < 16; i++) { balls[i].vx = balls[i].vy = balls[i].wx = balls[i].wy = balls[i].wz = 0; balls[i].moving = false; } }
      }
      for (i = 0; i < 16; i++) { var b = balls[i]; if (b.sink && b.sink.t < 1) b.sink.t = Math.min(1, b.sink.t + dt / 0.3); }
      if (shot && !anyMoving() && !anySinking() && !anim.strike) resolveShot();
      updateCpu(dt);
      if (remote()) remoteTick(dt);
      updateClock(dt);
      if (anim.texts.length) anim.texts = anim.texts.filter(function (tx) { tx.t += dt; return tx.t < tx.life; });
      for (i = 0; i < 6; i++) if (anim.glow[i] > 0) anim.glow[i] = Math.max(0, anim.glow[i] - dt / 0.7);
      if (anim.shake) { anim.shake.t += dt; if (anim.shake.t > anim.shake.dur) anim.shake = null; }
      if (anim.particles.length) {
        anim.particles = anim.particles.filter(function (p) {
          p.t += dt; p.vy += 1600 * dt; p.vx *= (1 - 0.8 * dt); p.vy *= (1 - 0.8 * dt);
          p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt; return p.t < p.life;
        });
      }
      if (anim.flourish > 0) anim.flourish = Math.max(0, anim.flourish - dt / 2.5);
    }
    function frame(ts) {
      if (destroyed) return;
      raf = global.requestAnimationFrame(frame);
      if (paused) { lastTs = 0; return; }
      var dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 1 / 60;
      lastTs = ts;
      var t0 = now();
      try { update(dt); render(); } catch (e) { if (global.console) console.error(e); }
      var used = now() - t0;
      stats.ms = stats.ms * 0.95 + used * 0.05; stats.max = Math.max(stats.max * 0.995, used);
      if (dt > 0) stats.fps = stats.fps * 0.95 + (1 / dt) * 0.05;
      stats.frames++;
    }
    function ix(b) { return shot && b.px !== undefined ? b.px + (b.x - b.px) * clamp(acc / H_STEP, 0, 1) : b.x; }
    function iy(b) { return shot && b.py !== undefined ? b.py + (b.y - b.py) * clamp(acc / H_STEP, 0, 1) : b.y; }
    function drawStats() {
      if (!stats.show) return;
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      var fs = 12 * dpr;
      ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(6 * dpr, 6 * dpr, 210 * dpr, 40 * dpr);
      ctx.fillStyle = '#b6f24a'; ctx.font = '700 ' + fs + 'px monospace'; ctx.textBaseline = 'top';
      ctx.fillText(Math.round(stats.fps) + ' fps  script ' + stats.ms.toFixed(2) + ' ms', 12 * dpr, 11 * dpr);
      ctx.fillText('max ' + stats.max.toFixed(1) + ' ms  sprite paints ' + stats.paints, 12 * dpr, 27 * dpr);
      ctx.restore();
    }

    /* ---------- rendering ---------- */
    // the whole page may be drawn a quarter turn round (view.js), so ask it where things are
    function boxOf() { return View ? View.rect(canvas) : canvas.getBoundingClientRect(); }
    function ptOf(e) { return View ? View.pt(e) : { x: e.clientX, y: e.clientY }; }
    function resize() {
      if (destroyed) return;
      var rect = boxOf();
      var cw = Math.max(60, rect.width || canvas.clientWidth || 600), ch = Math.max(40, rect.height || canvas.clientHeight || cw / ASPECT);
      dpr = Math.min(global.devicePixelRatio || 1, cw * ch < 450000 ? 3 : 2);   // phones get every pixel they have
      // cap the backing store (~4.2 MP) so huge fullscreen/4K canvases stay cheap to composite at 120 Hz
      var MAXPX = 4.2e6; if (cw * ch * dpr * dpr > MAXPX) dpr = Math.max(1, Math.sqrt(MAXPX / (cw * ch)));
      var w2 = Math.round(cw * dpr), h2 = Math.round(ch * dpr);
      if (canvas.width !== w2 || canvas.height !== h2) { canvas.width = w2; canvas.height = h2; }
      var fk = frameBox ? [frameBox.x, frameBox.y, frameBox.w].join() : '';
      if (w2 === bw && h2 === bh && staticCv && fk === frameKey) return;
      bw = w2; bh = h2; frameKey = fk;
      if (frameBox) { sc = frameBox.w * dpr / OW; ox = frameBox.x * dpr + RAIL * sc; oy = frameBox.y * dpr + RAIL * sc; }
      else { sc = Math.min(bw / OW, bh / OH); ox = (bw - OW * sc) / 2 + RAIL * sc; oy = (bh - OH * sc) / 2 + RAIL * sc; }
      staticCv = mkCanvas(bw, bh);
      var sctx = staticCv.getContext('2d');
      sctx.setTransform(sc, 0, 0, sc, ox, oy);
      drawTable(sctx, sc, cfg.look);
      geom = buildBallGeom(R * sc);
      sprites = []; cueSpr = {};
      var sr = Math.ceil(R * sc * 1.9), ss = sr * 2;
      shadowCv = mkCanvas(ss, ss);
      var shx = shadowCv.getContext('2d'), sg = shx.createRadialGradient(sr, sr, 0, sr, sr, sr);
      sg.addColorStop(0, 'rgba(0,0,0,0.5)'); sg.addColorStop(0.42, 'rgba(0,0,0,0.32)'); sg.addColorStop(0.7, 'rgba(0,0,0,0.1)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
      shx.fillStyle = sg; shx.fillRect(0, 0, ss, ss);
      render();
    }
    function texFor(n) {
      var lv = textureFor(cfg.ballSet, n), need = geom.S * 2.2;
      for (var i = lv.length - 1; i >= 0; i--) if (lv[i].w >= need) return lv[i];
      return lv[0];
    }
    function spriteFor(b) {
      var s = sprites[b.n];
      if (!s || s.S !== geom.S) {
        var cv = mkCanvas(geom.S, geom.S), c2 = cv.getContext('2d', { willReadFrequently: true });
        s = sprites[b.n] = { S: geom.S, cv: cv, ctx: c2, img: c2.createImageData(geom.S, geom.S), rv: -1 };
      }
      if (s.rv !== b.rv) {
        // orientation bucket: repaint only when the ball has turned more than ~2 degrees since the last paint
        var m = b.m, lm = s.m, tr = lm ? m[0] * lm[0] + m[1] * lm[1] + m[2] * lm[2] + m[3] * lm[3] + m[4] * lm[4] + m[5] * lm[5] + m[6] * lm[6] + m[7] * lm[7] + m[8] * lm[8] : -9;
        if (tr < 2.9982) { paintSprite(b, s); s.m = m.slice(); stats.paints++; }
        s.rv = b.rv;
      }
      return s;
    }
    function paintSprite(b, s) {
      var gm = geom, m = b.m, tex = texFor(b.n), td = tex.data, OS = tex.w, HS = OS * 0.5, OM = OS - 1, out = s.img.data;
      var m0 = m[0], m1 = m[1], m2 = m[2], m3 = m[3], m4 = m[4], m5 = m[5], m6 = m[6], m7 = m[7], m8 = m[8];
      for (var k = 0; k < gm.n; k++) {
        var nx = gm.nx[k], ny = gm.ny[k], nz = gm.nz[k];
        var bx = m0 * nx + m3 * ny + m6 * nz, by = m1 * nx + m4 * ny + m7 * nz, bz = m2 * nx + m5 * ny + m8 * nz;
        var ax = bx < 0 ? -bx : bx, ay = by < 0 ? -by : by, sm = 1 / (ax + ay + (bz < 0 ? -bz : bz));
        var ou = bx * sm, ov = by * sm;
        if (bz < 0) { var au = ou < 0 ? -ou : ou, av = ov < 0 ? -ov : ov; var t1 = ou < 0 ? av - 1 : 1 - av; ov = ov < 0 ? au - 1 : 1 - au; ou = t1; }
        var u = ((ou + 1) * HS) | 0, v = ((ov + 1) * HS) | 0;
        if (u > OM) u = OM; else if (u < 0) u = 0;
        if (v > OM) v = OM; else if (v < 0) v = 0;
        var ti = (v * OS + u) << 2, o = gm.idx[k], sh = gm.sh[k], sp = gm.sp[k], rm = gm.rm[k];
        out[o] = td[ti] * sh + sp + rm * 70;
        out[o + 1] = td[ti + 1] * sh + sp + rm * 150;
        out[o + 2] = td[ti + 2] * sh + sp + rm * 140;
        out[o + 3] = gm.a[k];
      }
      s.ctx.putImageData(s.img, 0, 0);
    }
    function X(x) { return ox + x * sc; }
    function Y(y) { return oy + y * sc; }

    function render() {
      if (!staticCv) return;
      var shx = 0, shy = 0;
      if (anim.shake && !reduced) {
        var k = 1 - anim.shake.t / anim.shake.dur, a = anim.shake.amp * k * k * dpr;
        shx = (Math.random() - 0.5) * 2 * a; shy = (Math.random() - 0.5) * 2 * a;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, bw, bh);
      ctx.setTransform(1, 0, 0, 1, shx, shy);
      ctx.drawImage(staticCv, 0, 0);
      ox += shx; oy += shy;
      try {
        ctx.setTransform(sc, 0, 0, sc, ox, oy);
        drawPocketFx();
        drawSinking();
        drawCueMoveFx();
        drawShadows();
        if (showGuides()) drawGuides(); else if (phase === 'watching') drawWatchLine();
        var cueInfo = cueDrawInfo();
        if (cueInfo) drawCue(cueInfo, true);
        drawBalls();
        drawBallInHand();
        if (cueInfo) { ctx.setTransform(sc, 0, 0, sc, ox, oy); drawCue(cueInfo, false); }
        drawCallFx();
        drawTexts();
        drawParticles();
        drawStats();
      } finally { ox -= shx; oy -= shy; }
    }
    function showGuides() {
      return cue.on && !isCpu(turn) && mine() && (phase === 'aiming' || phase === 'pulling') && !anim.strike;
    }
    function drawPocketFx() {
      for (var i = 0; i < 6; i++) {
        var g = anim.glow[i]; if (g <= 0) continue;
        var p = POCKETS[i], a = reduced ? 0.35 * Math.min(1, g * 2) : g;
        ctx.save(); woodClip(ctx);
        var rg = ctx.createRadialGradient(p.x, p.y, p.r * 0.6, p.x, p.y, p.capR + 30 * (1 - g));
        rg.addColorStop(0, 'rgba(255,206,110,0)'); rg.addColorStop(0.55, 'rgba(255,206,110,' + (0.8 * a).toFixed(3) + ')'); rg.addColorStop(1, 'rgba(255,206,110,0)');
        ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(p.x, p.y, p.capR + 40, 0, TAU); ctx.fill();
        ctx.restore();
      }
      if (calledPocket !== null && phase !== 'gameOver') {
        var cp = POCKETS[calledPocket], pulse = 0.65 + 0.35 * Math.sin(clock * 4);
        ctx.save(); woodClip(ctx);
        ctx.beginPath(); ctx.arc(cp.x, cp.y, cp.cupR + 3, 0, TAU);
        ctx.strokeStyle = 'rgba(255,210,63,' + (reduced ? 0.9 : pulse).toFixed(3) + ')'; ctx.lineWidth = 7; ctx.stroke();
        ctx.restore();
        drawBadge(cp, '8');
      }
    }
    function drawBadge(p, text) {
      var bx = p.x + p.dir.x * (p.capR + 4), by = p.y + p.dir.y * (p.capR + 4);
      if (p.kind === 'side') by = p.y + p.dir.y * (p.capR - 6);
      ctx.save();
      ctx.beginPath(); ctx.arc(bx, by, 24, 0, TAU); ctx.fillStyle = '#ffd23f'; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.stroke();
      ctx.fillStyle = '#1a1206'; ctx.font = '800 28px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text, bx, by + 1);
      ctx.restore();
    }
    function drawSinking() {
      for (var i = 0; i < 16; i++) {
        var b = balls[i]; if (!b.sink || b.sink.t >= 1) continue;
        var p = POCKETS[b.sink.p], t = b.sink.t, e = 1 - Math.pow(1 - t, 2);
        var x = b.sink.x + (p.x - b.sink.x) * e, y = b.sink.y + (p.y - b.sink.y) * e;
        var s = spriteFor(b), scl = 1 - 0.42 * t;
        ctx.save();
        beyondPath(ctx, p); ctx.clip(); holePath(ctx, p); ctx.clip();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1 - t * 0.85;
        var S = s.S * scl;
        ctx.drawImage(s.cv, X(x) - S / 2, Y(y) - S / 2, S, S);
        ctx.globalAlpha = 0.7 * t;
        ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(X(x), Y(y), S / 2, 0, TAU); ctx.fill();
        ctx.restore();
      }
    }
    function drawShadows() {
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      var ss = shadowCv.width;
      for (var i = 0; i < 16; i++) {
        var b = balls[i]; if (!b.on) continue;
        var bx = ix(b), by = iy(b), dx = (bx - W / 2) * 0.016 + 5, dy = (by - H / 2) * 0.016 + 9;
        ctx.globalAlpha = 0.9;
        ctx.drawImage(shadowCv, X(bx + dx) - ss / 2, Y(by + dy) - ss / 2);
      }
      if ((phase === 'ballInHand' || phase === 'watching' || (phase === 'cpuThinking' && cpu && !cpu.placed)) && !cue.on) {
        ctx.globalAlpha = 0.5; ctx.drawImage(shadowCv, X(bih.x + 6) - ss / 2, Y(bih.y + 9) - ss / 2);
      }
      ctx.restore();
    }
    function drawBalls() {
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      for (var i = 15; i >= 0; i--) {
        var b = balls[i]; if (!b.on) continue;
        var s = spriteFor(b);
        ctx.drawImage(s.cv, X(ix(b)) - s.S / 2, Y(iy(b)) - s.S / 2);
      }
      ctx.restore();
    }
    function drawBallInHand() {
      var cpuPlacing = phase === 'cpuThinking' && cpu && !cpu.placed;
      var watch = phase === 'watching' && !cue.on;
      if (cue.on || !(phase === 'ballInHand' || cpuPlacing || watch)) return;
      if (watch) cpuPlacing = true;
      var valid = cpuPlacing || validPlacement(bih.x, bih.y);
      var s = spriteFor(cue);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = valid ? 0.95 : 0.55;
      ctx.drawImage(s.cv, X(bih.x) - s.S / 2, Y(bih.y) - s.S / 2);
      ctx.restore();
      ctx.save();
      var pulse = reduced ? 0 : Math.sin(clock * 5) * 3;
      ctx.beginPath(); ctx.arc(bih.x, bih.y, R + 12 + pulse, 0, TAU);
      ctx.strokeStyle = valid ? AQUA + '0.95)' : 'rgba(255,90,110,0.95)'; ctx.lineWidth = 4;
      ctx.setLineDash([12, 8]); ctx.lineDashOffset = -clock * 30; ctx.stroke(); ctx.setLineDash([]);
      if (!cpuPlacing) {
        ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = '700 34px ' + FONT; ctx.textAlign = 'center';
        ctx.fillText(valid ? (cueMove === 'kitchen' ? 'Break from behind the line' : 'Ball in hand') : 'Blocked', clamp(bih.x, 240, W - 240), bih.y > 150 ? bih.y - R - 30 : bih.y + R + 58);
      }
      ctx.restore();
    }

    function drawCueMoveFx() {
      if (!cueMove || isCpu(turn) || !mine() || (phase !== 'aiming' && phase !== 'ballInHand')) return;
      ctx.save();
      if (cueMove === 'kitchen') {
        ctx.save(); ctx.beginPath(); ctx.rect(0, 0, HEAD.x, H);
        [0, 3].forEach(function (i) { var p = POCKETS[i]; var h = p.half + 60; ctx.moveTo(p.mx - p.tx * h, p.my - p.ty * h); ctx.lineTo(p.mx + p.tx * h, p.my + p.ty * h); ctx.lineTo(p.mx + p.tx * h + p.dir.x * 300, p.my + p.ty * h + p.dir.y * 300); ctx.lineTo(p.mx - p.tx * h + p.dir.x * 300, p.my - p.ty * h + p.dir.y * 300); ctx.closePath(); });
        ctx.clip('evenodd');
        ctx.fillStyle = 'rgba(255,255,255,0.035)'; ctx.fillRect(0, 0, HEAD.x, H); ctx.restore();
        ctx.strokeStyle = 'rgba(255,230,160,0.55)'; ctx.lineWidth = 3; ctx.setLineDash([18, 12]);
        ctx.beginPath(); ctx.moveTo(HEAD.x, 0); ctx.lineTo(HEAD.x, H); ctx.stroke(); ctx.setLineDash([]);
      }
      if (phase === 'aiming' && cue.on) {
        var pulse = reduced ? 0 : Math.sin(clock * 4) * 2;
        ctx.beginPath(); ctx.arc(cue.x, cue.y, R + 10 + pulse, 0, TAU);
        ctx.strokeStyle = nearCue(pointer) ? AQUA + '0.95)' : AQUA + '0.55)'; ctx.lineWidth = 3;
        ctx.setLineDash([8, 8]); ctx.lineDashOffset = -clock * 20; ctx.stroke(); ctx.setLineDash([]);
      }
      ctx.restore();
    }
    function drawTexts() {
      if (!anim.texts.length) return;
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      anim.texts.forEach(function (tx) {
        var k = tx.t / tx.life, rise = reduced ? 0 : 90 * (1 - Math.pow(1 - k, 2)), pop = reduced ? 1 : Math.min(1, tx.t / 0.12);
        var a = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3, size = tx.size * (0.7 + 0.3 * pop);
        ctx.globalAlpha = Math.max(0, a);
        ctx.font = '900 ' + size.toFixed(0) + 'px ' + FONT;
        ctx.lineWidth = 9; ctx.strokeStyle = 'rgba(18,12,46,0.85)'; ctx.lineJoin = 'round';
        ctx.strokeText(tx.text, tx.x, tx.y - rise); ctx.fillStyle = tx.col; ctx.fillText(tx.text, tx.x, tx.y - rise);
      });
      ctx.restore();
    }
    function floatText(text, x, y, col, size) {
      x = clamp(x, 260, W - 260); y = clamp(y, 90, H - 60);
      // stack callouts that land on top of each other
      anim.texts.forEach(function (o) { if (Math.abs(o.x - x) < 300 && Math.abs(o.y - y) < 60 && o.t < 0.6) y -= 64; });
      anim.texts.push({ text: text, x: x, y: y, col: col || '#ffd23f', size: size || 54, t: 0, life: 1.6 });
    }

    function legalTargetFor(n) {
      if (cfg.mode === 'practice') return true;
      if (nine()) return n === lowestOn();
      if (isBreak) return true;
      if (tableOpen || !groups[turn]) return n !== 8;
      if (onEight(turn)) return n === 8;
      return groupOf(n) === groups[turn];
    }
    function rayCast(sx, sy, dx, dy) {
      var best = Infinity, hit = null, kind = null, nx = 0, ny = 0, i;
      for (i = 1; i < 16; i++) {
        var b = balls[i]; if (!b.on) continue;
        var fx = sx - b.x, fy = sy - b.y, bq = fx * dx + fy * dy, cq = fx * fx + fy * fy - D * D, disc = bq * bq - cq;
        if (disc < 0) continue;
        var t = -bq - Math.sqrt(disc);
        if (t > 0 && t < best) { best = t; hit = b; kind = 'ball'; }
      }
      var rr = R + KN;
      for (i = 0; i < CAPS.length; i++) {
        var c = CAPS[i], L = Math.sqrt(c.l2), ux = c.dx / L, uy = c.dy / L, cnx = -uy, cny = ux;
        for (var sgn = -1; sgn <= 1; sgn += 2) {
          var ax = c.ax + cnx * rr * sgn, ay = c.ay + cny * rr * sgn;
          var den = dx * uy - dy * ux; if (Math.abs(den) < 1e-9) continue;
          var t2 = ((ax - sx) * uy - (ay - sy) * ux) / den, s2 = ((ax - sx) * dy - (ay - sy) * dx) / den;
          if (t2 > 0 && s2 >= 0 && s2 <= L && t2 < best) { best = t2; hit = null; kind = 'cushion'; nx = cnx * sgn; ny = cny * sgn; }
        }
        [[c.ax, c.ay], [c.bx, c.by]].forEach(function (pt) {
          var fx2 = sx - pt[0], fy2 = sy - pt[1], b2 = fx2 * dx + fy2 * dy, c2 = fx2 * fx2 + fy2 * fy2 - rr * rr, d2 = b2 * b2 - c2;
          if (d2 < 0) return; var t3 = -b2 - Math.sqrt(d2);
          if (t3 > 0 && t3 < best) { best = t3; hit = null; kind = 'cushion'; var hx = sx + dx * t3 - pt[0], hy = sy + dy * t3 - pt[1], hl = hyp(hx, hy); nx = hx / hl; ny = hy / hl; }
        });
      }
      for (i = 0; i < 6; i++) {
        var p = POCKETS[i], den3 = dx * p.dir.x + dy * p.dir.y;
        if (den3 <= 1e-6) continue;
        var t4 = (0.01 - pastMouth(p, sx, sy)) / den3;
        if (t4 <= 0 || t4 >= best) continue;
        var hx3 = sx + dx * t4 - p.mx, hy3 = sy + dy * t4 - p.my;
        if (Math.abs(hx3 * p.tx + hy3 * p.ty) < p.half + R) { best = t4; hit = null; kind = 'pocket'; }
      }
      return { t: best, ball: hit, kind: kind, nx: nx, ny: ny };
    }
    /* ---------- trajectory preview: a short run of the real physics with the current power and spin ---------- */
    var predAt = 0;
    function getPrediction(gmode) {
      var pw = phase === 'pulling' && pullPower > 0.02 ? pullPower : sliderPower;
      var key = gmode + '|' + aim.toFixed(5) + '|' + pw.toFixed(3) + '|' + spin.x.toFixed(2) + ',' + spin.y.toFixed(2) + '|' + cue.x.toFixed(1) + ',' + cue.y.toFixed(1);
      if (key === predKey && pred) return pred;
      // aim sweeps re-simulate at most ~40 times a second; the last answer is reused in between
      var t = now();
      if (pred && t - predAt < 24) return pred;
      predAt = t; predKey = key;
      pred = predict(aim, pw, spin, gmode === 'full');
      pred.shotNo = shotsTaken;
      return pred;
    }
    function predict(angle, power, sp, full) {
      var bs = cloneBalls(balls), c0 = bs[0];
      var st = { ev: 0, cue: [], obj: null, objN: -1, objDone: !full, cueDone: false, objPot: -1, cuePot: -1, objCush: 0, len: 0, stop: null, truncated: false };
      // the cue ball's after-contact line is a short hint (direction + spin bend), not a full replay
      var maxEv = 1, cap = (full ? 380 : 290) * phys[turn].aim;
      function pt(arr, b) { arr.push({ x: b.x, y: b.y }); }
      function cueEvent() { st.ev++; if (st.ev > maxEv) { st.cueDone = true; pt(st.cue, c0); } }
      var sink = {
        hit: function (a, b) {
          var cueInv = a.n === 0 || b.n === 0, other = a.n === 0 ? b : a;
          if (cueInv) {
            if (st.objN < 0) { st.objN = other.n; if (full) { st.obj = []; pt(st.obj, other); st.objDone = false; } }
            if (st.ev === 0) { st.ev = 1; pt(st.cue, c0); }
            else if (!st.cueDone && other.n !== st.objN) cueEvent();
            else if (!st.cueDone && st.ev > 0 && st.cue.length > 2) cueEvent();
          } else if (st.obj && !st.objDone && (a.n === st.objN || b.n === st.objN)) { st.objDone = true; pt(st.obj, bs[st.objN]); }
        },
        cushion: function (b) {
          if (b.n === 0 && !st.cueDone) { if (st.ev === 0) { st.ev = 1; pt(st.cue, c0); } else cueEvent(); }
          if (b.n === st.objN && st.obj && !st.objDone && ++st.objCush > 1) { st.objDone = true; pt(st.obj, b); }
        },
        pot: function (b, k) {
          if (b.n === 0 && !st.cueDone) { st.cueDone = true; st.cuePot = k; pt(st.cue, b); }
          if (b.n === st.objN && st.obj && !st.objDone) { st.objDone = true; st.objPot = k; pt(st.obj, b); }
          else if (b.n === st.objN && st.objPot < 0) st.objPot = k;
        }
      };
      applyStrike(c0, angle, powerToSpeed(power, phys[turn].power), sp, phys[turn].spin);
      var lx = c0.x, ly = c0.y;
      for (var s = 0; s < 480 * 7; s++) {
        var moving = stepWorld(bs, H_STEP, sink, false);
        if ((s & 3) === 0) {
          if (st.ev > 0 && !st.cueDone && c0.on) {
            st.len += hyp(c0.x - lx, c0.y - ly); lx = c0.x; ly = c0.y; pt(st.cue, c0);
            if (st.len > cap) { st.cueDone = true; st.truncated = true; }
          } else { lx = c0.x; ly = c0.y; }
          if (st.obj && !st.objDone && bs[st.objN].on) {
            var ob = bs[st.objN], lp = st.obj[st.obj.length - 1];
            st.objLen = (st.objLen || 0) + hyp(ob.x - lp.x, ob.y - lp.y); pt(st.obj, ob);
            if (st.objLen > 950 * phys[turn].aim) st.objDone = true;
          }
        }
        if (!moving) break;
        if (st.ev > 0 && st.cueDone && (!st.obj || st.objDone)) break;
      }
      if (c0.on && !c0.moving && !st.truncated && st.cuePot < 0) { st.stop = { x: c0.x, y: c0.y }; if (!st.cueDone) pt(st.cue, c0); }
      return st;
    }
    function drawPath(pts, rgb, w, a0, dashed) {
      if (!pts || pts.length < 2) return;
      ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      if (dashed) ctx.setLineDash([12, 10]);
      var n = pts.length;
      for (var i = 1; i < n; i++) {
        ctx.strokeStyle = rgb + (a0 * (1 - 0.75 * i / n)).toFixed(3) + ')';
        ctx.beginPath(); ctx.moveTo(pts[i - 1].x, pts[i - 1].y); ctx.lineTo(pts[i].x, pts[i].y); ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    function drawCuePath(P, lw) {
      if (!P.cue || P.cue.length < 2) return;
      drawPath(P.cue, AQUA, lw * 1.1, 0.9, false);
      if (P.cuePot >= 0) { drawPotMark(P.cuePot, false); return; }
      if (P.stop) {
        ctx.beginPath(); ctx.arc(P.stop.x, P.stop.y, R, 0, TAU);
        ctx.setLineDash([6, 6]); ctx.strokeStyle = AQUA + '0.8)'; ctx.lineWidth = lw; ctx.stroke(); ctx.setLineDash([]);
      }
    }
    function drawPotMark(k, good) {
      var p = POCKETS[k];
      ctx.save(); woodClip(ctx);
      ctx.beginPath(); ctx.arc(p.x, p.y, p.cupR + 2, 0, TAU);
      ctx.strokeStyle = good ? 'rgba(99,227,154,0.95)' : 'rgba(255,90,90,0.95)'; ctx.lineWidth = 8; ctx.stroke();
      ctx.restore();
    }

    // what you see of the other player's aim: just the line to the first contact
    function drawWatchLine() {
      if (!net.aim) return;
      var c = cue.on ? cue : bih, dx = Math.cos(net.aim.sa), dy = Math.sin(net.aim.sa), r = rayCast(c.x, c.y, dx, dy); if (!isFinite(r.t)) return;
      ctx.save(); ctx.lineWidth = 1.8 * dpr / sc; ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.setLineDash([14, 14]);
      ctx.beginPath(); ctx.moveTo(c.x + dx * (R + 4), c.y + dy * (R + 4)); ctx.lineTo(c.x + dx * r.t, c.y + dy * r.t); ctx.stroke(); ctx.setLineDash([]);
      if (r.kind !== 'pocket') { ctx.beginPath(); ctx.arc(c.x + dx * r.t, c.y + dy * r.t, R, 0, TAU); ctx.stroke(); }
      ctx.restore();
    }
    function drawGuides() {
      var dx = Math.cos(aim), dy = Math.sin(aim), r = rayCast(cue.x, cue.y, dx, dy);
      if (!isFinite(r.t)) return;
      var gx = cue.x + dx * r.t, gy = cue.y + dy * r.t, lw = 2.2 * dpr / sc;
      var illegal = r.ball && !legalTargetFor(r.ball.n);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cue.x + dx * (R + 4), cue.y + dy * (R + 4)); ctx.lineTo(gx - dx * R, gy - dy * R);
      ctx.strokeStyle = 'rgba(8,6,30,0.22)'; ctx.lineWidth = lw * 2.4; ctx.stroke(); ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = lw; ctx.stroke();
      if (r.kind !== 'pocket') {
        ctx.beginPath(); ctx.arc(gx, gy, R, 0, TAU);
        ctx.fillStyle = illegal ? 'rgba(255,80,80,0.16)' : 'rgba(255,255,255,0.14)'; ctx.fill();
        ctx.strokeStyle = illegal ? 'rgba(255,100,100,0.95)' : 'rgba(255,255,255,0.9)'; ctx.lineWidth = lw; ctx.stroke();
      }
      var gmode = cfg.mode === 'practice' && cfg.guide === 'standard' ? 'full' : cfg.guide;
      var P = gmode === 'pro' ? null : getPrediction(gmode);
      if (r.ball) {
        var b = r.ball, nx = b.x - gx, ny = b.y - gy, nl = hyp(nx, ny); nx /= nl; ny /= nl;
        var cos = clamp(dx * nx + dy * ny, 0, 1), sin = Math.sqrt(1 - cos * cos);
        if (illegal) {
          ctx.strokeStyle = 'rgba(255,100,100,0.95)'; ctx.lineWidth = lw * 1.6;
          ctx.beginPath(); ctx.moveTo(b.x - 14, b.y - 14); ctx.lineTo(b.x + 14, b.y + 14); ctx.moveTo(b.x + 14, b.y - 14); ctx.lineTo(b.x - 14, b.y + 14); ctx.stroke();
        } else if (P && gmode === 'full' && P.obj && P.objN === b.n && P.obj.length > 1) {
          drawPath(P.obj, 'rgba(255,255,255,', lw * 1.3, 0.95, false);
          if (P.objPot >= 0) drawPotMark(P.objPot, true);
        } else {
          var L1 = (gmode === 'pro' ? 60 + 220 * cos : 110 + 520 * cos) * phys[turn].aim;
          var og = ctx.createLinearGradient(b.x, b.y, b.x + nx * L1, b.y + ny * L1);
          og.addColorStop(0, 'rgba(255,255,255,1)'); og.addColorStop(0.55, 'rgba(255,255,255,0.85)'); og.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.strokeStyle = og; ctx.lineWidth = lw * 1.3;
          ctx.beginPath(); ctx.moveTo(b.x + nx * R, b.y + ny * R); ctx.lineTo(b.x + nx * L1, b.y + ny * L1); ctx.stroke();
        }
        if (!illegal && P) drawCuePath(P, lw);
        else if (!illegal) {
          var tx = dx - cos * nx, ty = dy - cos * ny, tl = hyp(tx, ty);
          if (tl > 0.02) {
            tx /= tl; ty /= tl;
            var L2 = 40 + 160 * sin;
            var cg = ctx.createLinearGradient(gx, gy, gx + tx * L2, gy + ty * L2);
            cg.addColorStop(0, AQUA + '0.9)'); cg.addColorStop(1, AQUA + '0)');
            ctx.strokeStyle = cg; ctx.lineWidth = lw;
            ctx.beginPath(); ctx.moveTo(gx + tx * R, gy + ty * R); ctx.lineTo(gx + tx * L2, gy + ty * L2); ctx.stroke();
          }
        }
      } else if (r.kind === 'cushion' && P) {
        drawCuePath(P, lw);
      } else if (r.kind === 'cushion') {
        var dn = dx * r.nx + dy * r.ny, rx = dx - 2 * dn * r.nx, ry = dy - 2 * dn * r.ny;
        var rg = ctx.createLinearGradient(gx, gy, gx + rx * 260, gy + ry * 260);
        rg.addColorStop(0, 'rgba(255,255,255,0.55)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.strokeStyle = rg; ctx.lineWidth = lw; ctx.setLineDash([10, 10]);
        ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx + rx * 260, gy + ry * 260); ctx.stroke(); ctx.setLineDash([]);
      }
      ctx.restore();
    }

    function cueDrawInfo() {
      if (phase === 'watching' && net.aim && !anim.strike) return { angle: net.aim.sa, back: net.aim.sp * 240, alpha: 1, x: cue.on ? cue.x : bih.x, y: cue.on ? cue.y : bih.y };
      if (!cue.on) return null;
      if (anim.strike) {
        var s = anim.strike, k = Math.min(1, s.t / s.dur);
        return { angle: s.angle, back: s.from * (1 - k * k) - 4 * k, alpha: 1 };
      }
      if (anim.follow) {
        var f = anim.follow, ft = f.t;
        var back = -Math.min(1, ft / 0.06) * 26;
        // follow the cue ball's start point, fading out
        return { angle: f.angle, back: back, alpha: Math.max(0, 1 - ft / 0.45), fixed: true, who: f.who };
      }
      if (phase === 'aiming' && !isCpu(turn)) return { angle: aim, back: 0, alpha: 1 };
      if (phase === 'pulling') return { angle: aim, back: pullPower * 240, alpha: 1 };
      if (phase === 'cpuThinking' && cpu && cpu.placed) return { angle: cpu.disp, back: cpu.stage === 'pull' ? pullPower * 240 : 0, alpha: 1 };
      return null;
    }
    var cueSpr = {};
    function cueSprite(id) {
      if (cueSpr[id]) return cueSpr[id];
      var L = CUE_LEN, w0 = 21, w1 = 52, pad = 30, cw = Math.ceil((L + pad * 2) * sc), ch = Math.ceil((w1 + pad * 2) * sc);
      var cv = mkCanvas(cw, ch), c2 = cv.getContext('2d'), ok = false;
      c2.setTransform(sc, 0, 0, sc, 0, ch / 2);
      if (Art && Art.paintCue) { try { Art.paintCue(c2, pad, L, w0, w1, sc, id); ok = true; } catch (e) { if (global.console) console.error(e); } }
      if (!ok) { c2.fillStyle = '#caa06a'; c2.beginPath(); c2.moveTo(pad, -w0 / 2); c2.lineTo(pad + L, -w1 / 2); c2.lineTo(pad + L, w1 / 2); c2.lineTo(pad, w0 / 2); c2.fill(); }
      // soft shadow sprite: silhouette blurred with the canvas shadow (drawn off-canvas, shadow offset back in)
      var sv = mkCanvas(cw + Math.ceil(40 * sc), ch + Math.ceil(40 * sc)), s2 = sv.getContext('2d'), off = 10000;
      s2.shadowColor = 'rgba(0,0,0,1)'; s2.shadowBlur = Math.max(2, 22 * sc); s2.shadowOffsetX = off;
      s2.setTransform(sc, 0, 0, sc, Math.ceil(20 * sc) - off, sv.height / 2);
      s2.beginPath(); s2.moveTo(pad, -w0 / 2); s2.lineTo(pad + L, -w1 / 2); s2.lineTo(pad + L, w1 / 2); s2.lineTo(pad, w0 / 2); s2.closePath();
      s2.fillStyle = '#000'; s2.fill();
      return (cueSpr[id] = { cv: cv, sh: sv, pad: pad, shPad: Math.ceil(20 * sc) });
    }
    function drawCue(info, shadowPass) {
      if (info.alpha <= 0) return;
      var spr = cueSprite(cfg.cues[info.who === undefined ? turn : info.who] || 'house');
      var bx = info.fixed ? anim.follow.x : info.x !== undefined ? info.x : cue.x, by = info.fixed ? anim.follow.y : info.y !== undefined ? info.y : cue.y;
      var s0 = R + 7 + info.back;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (shadowPass) {
        ctx.globalAlpha = info.alpha * 0.42;
        ctx.translate(X(bx + 14), Y(by + 24)); ctx.rotate(info.angle + PI);
        ctx.drawImage(spr.sh, (s0 - spr.pad) * sc - spr.shPad, -spr.sh.height / 2);
      } else {
        ctx.globalAlpha = info.alpha;
        ctx.translate(X(bx), Y(by)); ctx.rotate(info.angle + PI);
        ctx.drawImage(spr.cv, (s0 - spr.pad) * sc, -spr.cv.height / 2);
      }
      ctx.restore();
    }
    function drawCallFx() {
      if (phase !== 'callPocket') return;
      ctx.save();
      for (var i = 0; i < 6; i++) {
        var p = POCKETS[i], hot = i === hoverPocket, pulse = reduced ? 0.6 : 0.45 + 0.3 * Math.sin(clock * 4 + i);
        ctx.save(); woodClip(ctx);
        ctx.beginPath(); ctx.arc(p.x, p.y, p.cupR + 4, 0, TAU);
        ctx.strokeStyle = hot ? 'rgba(255,210,63,1)' : AQUA + (pulse + 0.2).toFixed(3) + ')';
        ctx.lineWidth = hot ? 11 : 7; ctx.stroke();
        ctx.restore();
        if (hot) drawBadge(p, '8');
      }
      ctx.restore();
    }
    function drawParticles() {
      if (anim.flourish > 0 && !reduced) {
        var f = anim.flourish, g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W * 0.5);
        g.addColorStop(0, 'rgba(255,214,90,' + (0.22 * f).toFixed(3) + ')'); g.addColorStop(1, 'rgba(255,214,90,0)');
        ctx.fillStyle = g; ctx.fillRect(-CUSH, -CUSH, W + CUSH * 2, H + CUSH * 2);
      }
      if (!anim.particles.length) return;
      ctx.save();
      anim.particles.forEach(function (p) {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
        ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
        ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2 * Math.abs(Math.cos(p.r * 2)), p.w, p.h * Math.abs(Math.cos(p.r * 2)) + 1);
        ctx.restore();
      });
      ctx.restore();
    }

    /* ---------- input ---------- */
    function toTable(e) {
      var rect = boxOf(), q = ptOf(e), px = (q.x - rect.left) * (bw / (rect.width || 1)), py = (q.y - rect.top) * (bh / (rect.height || 1));
      return { x: (px - ox) / sc, y: (py - oy) / sc };
    }
    function humanTurn() { return !isCpu(turn) && mine() && phase !== 'gameOver'; }
    var lastPAng = null, restAim = 0, movedAt = 0, hold = null, tap = null;
    // The mouse aims by hovering, so a trip to the power bar or Shoot would drag the aim along with it: go back to where it last rested.
    // After a scroll, a key or a Shift move the aim is held until the mouse really moves, so a nudge does not undo the fine work.
    function mouseAim(e, p) {
      if (hold && !e.shiftKey) { if (hyp(e.clientX - hold.x, e.clientY - hold.y) < 7) return; hold = null; }
      var t = now(); if (t - movedAt > 180) restAim = aim; movedAt = t;
      setAimTo(p, e.shiftKey); if (e.shiftKey) { restAim = aim; hold = { x: e.clientX, y: e.clientY }; }
    }
    // fingers: a tap points the cue there, a drag turns it from where it is, so the finger never has to cover the target. Slow is fine, fast is far
    function dragAim(e, p) {
      var T = touchAim, a = Math.atan2(p.y - cue.y, p.x - cue.x); if (!T.moved && hyp(e.clientX - T.x, e.clientY - T.y) < 8) return;
      var d = hyp(e.clientX - T.lx, e.clientY - T.ly); T.lx = e.clientX; T.ly = e.clientY;
      if (T.moved) aim += angDiff(T.a, a) * Math.min(1, 0.26 + d / 20); T.moved = true; T.a = a; restAim = aim; lastPAng = null;
    }
    function grip(e, p) { return { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, a: Math.atan2(p.y - cue.y, p.x - cue.x), moved: false }; }
    function holdAim() { restAim = aim; lastPAng = null; if (pointer.cx !== undefined) hold = { x: pointer.cx, y: pointer.cy }; }
    function setAimTo(p, fine) {
      var dx = p.x - cue.x, dy = p.y - cue.y; if (hyp(dx, dy) <= R * 0.6) return;
      var a = Math.atan2(dy, dx);
      // Shift = precision: the cue turns at 1/10 of the pointer's sweep
      if (fine && lastPAng !== null) aim += angDiff(lastPAng, a) * 0.1; else aim = a;
      lastPAng = a;
    }
    function nearCue(p) { return cue.on && hyp(p.x - cue.x, p.y - cue.y) < R * 1.7; }
    function onWheel(e) {
      if (!humanTurn() || (phase !== 'aiming' && phase !== 'pulling')) return;
      if (e.cancelable) e.preventDefault();
      var d = e.deltaY || e.deltaX; if (!d) return;
      aim += (d > 0 ? 1 : -1) * (e.shiftKey ? 0.5 : 0.05) * DEG;
      holdAim();
    }
    function pocketAt(p, within) {
      var best = -1, bd = within || 190;
      for (var i = 0; i < 6; i++) { var d = hyp(p.x - POCKETS[i].x, p.y - POCKETS[i].y); if (d < bd) { bd = d; best = i; } }
      return best;
    }
    function updateCursor() {
      var c = 'default';
      if (humanTurn()) {
        if (phase === 'aiming') c = cueMove && nearCue(pointer) ? 'grab' : 'crosshair';
        else if (phase === 'pulling') c = 'grabbing';
        else if (phase === 'ballInHand') c = 'none';
        else if (phase === 'callPocket') c = hoverPocket >= 0 ? 'pointer' : 'default';
      }
      if (canvas.style.cursor !== c) canvas.style.cursor = c;
    }
    function onDown(e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      ensureAudio();
      var p = toTable(e); pointer.x = p.x; pointer.y = p.y;
      if (!humanTurn()) return;
      try { canvas.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
      if (e.cancelable) e.preventDefault();
      if (canvas.focus) { try { canvas.focus({ preventScroll: true }); } catch (er2) { /* ignore */ } }
      if (phase === 'aiming') {
        tap = p;
        if (cueMove && nearCue(p)) { pickUpCue(); updateCursor(); return; }
        if (e.pointerType !== 'mouse' && hyp(p.x - cue.x, p.y - cue.y) > R * 5) { touchAim = grip(e, p); return; }
        pull = { x: p.x, y: p.y, id: e.pointerId };
        pullPower = 0; phase = 'pulling';
        emitState(); emit('power', { power: 0 });
      } else if (phase === 'pulling' && !pull && e.pointerType !== 'mouse') {
        touchAim = grip(e, p);                               // one thumb on the power bar, the other still aiming
      } else if (phase === 'ballInHand') {
        bih.drag = true; clampBih(p.x, p.y);
      } else if (phase === 'callPocket') {
        hoverPocket = pocketAt(p);
      }
      updateCursor();
    }
    function onMove(e) {
      var p = toTable(e); pointer.x = p.x; pointer.y = p.y; pointer.cx = e.clientX; pointer.cy = e.clientY;
      if (!humanTurn()) { updateCursor(); return; }
      if (phase === 'aiming') { if (touchAim) dragAim(e, p); else if (e.pointerType === 'mouse') mouseAim(e, p); }
      else if (phase === 'pulling' && touchAim) dragAim(e, p);
      else if (phase === 'pulling' && pull) {
        var back = -((p.x - pull.x) * Math.cos(aim) + (p.y - pull.y) * Math.sin(aim));
        var np = clamp(back / PULL_MAX, 0, 1);
        if (Math.abs(np - pullPower) > 0.002) { pullPower = np; emit('power', { power: pullPower }); }
      } else if (phase === 'ballInHand') {
        if (e.pointerType === 'mouse' || bih.drag) clampBih(p.x, p.y);
      } else if (phase === 'callPocket') hoverPocket = pocketAt(p);
      updateCursor();
    }
    function onUp(e) {
      var p = toTable(e);
      try { canvas.releasePointerCapture(e.pointerId); } catch (er) { /* ignore */ }
      if (touchAim) { var still = !touchAim.moved, was = calledPocket; touchAim = false; recall(p); if (still && was === calledPocket) setAimTo(p); return; }
      if (!humanTurn()) return;
      if (phase === 'pulling') {
        if (!pull) return;
        if (pullPower >= 0.02) strike(pullPower, aim, spin, false);
        else { phase = 'aiming'; pull = null; pullPower = 0; emitState(); recall(p); }
      } else if (phase === 'ballInHand') {
        if (bih.drag || e.pointerType === 'mouse') { clampBih(p.x, p.y); tryPlace(bih.x, bih.y); }
        bih.drag = false;
      } else if (phase === 'callPocket') {
        var k = pocketAt(p); if (k >= 0) doCallPocket(k);
      }
      updateCursor();
    }
    // changed your mind about the 8: a click on another pocket calls that one instead
    function recall(p) { var k = calledPocket === null || !tap || hyp(p.x - tap.x, p.y - tap.y) > 40 ? -1 : pocketAt(p, 110); if (k >= 0 && k !== calledPocket) doCallPocket(k); }
    function onCancel() {
      touchAim = false; bih.drag = false;
      if (phase === 'pulling') { phase = 'aiming'; pull = null; pullPower = 0; emitState(); }
    }
    function onLeave(e) { pointer.inside = false; if (e.pointerType === 'mouse' && phase === 'aiming' && humanTurn()) { aim = restAim; lastPAng = null; } }
    function keyAllowed(e) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return false;
      var t = e.target, tag = t && t.tagName ? t.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button' || tag === 'a' || (t && t.isContentEditable)) return false;
      if (!canvas.isConnected) return false;
      var ae = document.activeElement;
      if (ae && ae !== document.body && ae !== canvas && ae !== document.documentElement) {
        var wrap = (canvas.closest && canvas.closest('#cp-app')) || canvas.parentElement;
        if (!wrap || !wrap.contains(ae)) return false;
      }
      return true;
    }
    function onKey(e) {
      if (e.key === '`' && keyAllowed(e)) { stats.show = !stats.show; return; }
      if (!keyAllowed(e) || !humanTurn()) return;
      var key = e.key, handled = true, step = e.shiftKey ? 2 * DEG : 0.35 * DEG, fine = e.shiftKey ? 0.5 * DEG : 0.06 * DEG;
      if (phase === 'aiming' || phase === 'pulling') {
        if (key === 'ArrowLeft') aim -= step;
        else if (key === 'ArrowRight') aim += step;
        else if (key === 'ArrowUp') aim -= fine;
        else if (key === 'ArrowDown') aim += fine;
        if (/^Arrow/.test(key)) holdAim();
        else if ((key === ' ' || key === 'Enter') && phase === 'aiming') { if (!e.repeat) api.shoot(); }
        else if ((key === 'b' || key === 'B') && phase === 'aiming' && cueMove) { pickUpCue(); bih.drag = false; }
        else if (key === 'Escape' && phase === 'pulling') onCancel();
        else handled = false;
      } else if (phase === 'ballInHand') {
        var mv = e.shiftKey ? 40 : 10;
        if (key === 'ArrowLeft') clampBih(bih.x - mv, bih.y);
        else if (key === 'ArrowRight') clampBih(bih.x + mv, bih.y);
        else if (key === 'ArrowUp') clampBih(bih.x, bih.y - mv);
        else if (key === 'ArrowDown') clampBih(bih.x, bih.y + mv);
        else if (key === 'Enter' || key === ' ') { if (!tryPlace(bih.x, bih.y)) msg('That spot is blocked, move the cue ball to a clear spot.', 'info'); }
        else handled = false;
      } else if (phase === 'callPocket') {
        if (/^[1-6]$/.test(key)) doCallPocket(Number(key) - 1);
        else if ((key === 'Enter' || key === ' ') && hoverPocket >= 0) doCallPocket(hoverPocket);
        else handled = false;
      } else handled = false;
      if (handled) e.preventDefault();
    }

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onCancel);
    canvas.addEventListener('pointerleave', onLeave);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    global.addEventListener('keydown', onKey);
    canvas.style.touchAction = 'none';
    if (!canvas.hasAttribute('tabindex')) canvas.setAttribute('tabindex', '0');
    if (!canvas.hasAttribute('aria-label')) canvas.setAttribute('aria-label', 'Pool table. Move to aim, press and pull back to set power, release to shoot.');
    // a hidden tab is frozen: once back, do not replay a shot that finished long ago
    function onSeen() {
      var a = net.auth; if (document.hidden || !remote() || !a || a.t !== 'shot' || !(shot || anim.strike) || a.at + a.seconds * 1000 + 900 > Date.now()) return;
      shot = null; anim.strike = null; anim.follow = null; takeAuth(a);
    }
    document.addEventListener('visibilitychange', onSeen);
    var ro = null;
    if (global.ResizeObserver) { ro = new ResizeObserver(function () { resize(); }); ro.observe(canvas); }
    global.addEventListener('resize', resize);

    /* ---------- public API ---------- */
    var api = {
      on: on, off: off,
      newGame: function (o) { newGame(o); return api; },
      /* { cues: [id, id], stats: [cueStats, cueStats], look: { table, cloth }, balls: setId } */
      dress: function (o) { dress(o || {}); render(); emitState(); return api; },
      startRemote: function (m) { startRemote(m); return api; },
      fromServer: function (m) { fromServer(m); return api; },
      pause: function (b) { paused = !!b; if (!paused) lastTs = 0; return api; },
      setSound: function (b) { cfg.sound = !!b; if (cfg.sound) ensureAudio(); emitState(); return api; },
      setPower: function (p) { sliderPower = clamp(Number(p) || 0, 0, 1); return api; },
      setSpin: function (x, y) {
        if (x && typeof x === 'object') { y = x.y; x = x.x; }
        x = clamp(Number(x) || 0, -1, 1); y = clamp(Number(y) || 0, -1, 1);
        var l = hyp(x, y); if (l > 1) { x /= l; y /= l; }
        spin = { x: x, y: y }; return api;
      },
      setPlayerNames: function (names) {
        if (!names) return api;
        var a = names.map ? names.map(function (n) { return typeof n === 'string' ? { name: n } : n; }) : [];
        var np = normPlayers([a[0] || cfg.players[0], a[1] || cfg.players[1]]);
        cfg.players = np; emitState(); return api;
      },
      getSpin: function () { return { x: spin.x, y: spin.y }; },
      setGuide: function (g) { if (GUIDES.indexOf(g) >= 0) { cfg.guide = g; pred = null; predKey = ''; emitState(); } return api; },
      setShotClock: function (s) {
        cfg.shotClock = clockVal(s, cfg.shotClock);
        clockLeft = Math.min(clockLeft || cfg.shotClock, cfg.shotClock) || cfg.shotClock;
        emit('clock', { left: clockLeft, total: cfg.shotClock, turn: turn }); emitState(); return api;
      },
      setClockPaused: function (b) { clockPaused = !!b; return api; },
      pickUpCue: function () { var ok = pickUpCue(); bih.drag = false; return ok; },
      shoot: function () {
        if (phase !== 'aiming' || !humanTurn() || !cue.on) return false;
        ensureAudio();
        if (sliderPower < 0.01) { msg('Set some power first.', 'info'); return false; }
        return strike(sliderPower, aim, spin, false);
      },
      // the power bar beside the table: pull(0..1) draws the cue back, release() plays the shot, pull(null) puts the cue down
      pull: function (p) {
        if (!humanTurn() || !cue.on || pull || (phase !== 'aiming' && phase !== 'pulling')) return false;
        if (p === null) { onCancel(); return true; }
        ensureAudio(); if (phase === 'aiming') { pullPower = 0; phase = 'pulling'; emitState(); }
        pullPower = clamp(Number(p) || 0, 0, 1); emit('power', { power: pullPower }); return true;
      },
      release: function () { if (phase !== 'pulling' || pull || !humanTurn()) return false; touchAim = false; if (pullPower < 0.03) { onCancel(); return false; } return strike(pullPower, aim, spin, false); },
      nudge: function (rad) { if (!humanTurn() || (phase !== 'aiming' && phase !== 'pulling')) return false; aim += rad; holdAim(); return true; },
      callPocket: function (k) { return doCallPocket(k); },
      resize: function (box) { if (box) frameBox = box; resize(); return api; },
      getState: snapshot,
      destroy: function () {
        destroyed = true; global.cancelAnimationFrame(raf);
        canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('pointercancel', onCancel);
        canvas.removeEventListener('pointerleave', onLeave); canvas.removeEventListener('wheel', onWheel);
        global.removeEventListener('keydown', onKey); global.removeEventListener('resize', resize);
        if (ro) ro.disconnect(); document.removeEventListener('visibilitychange', onSeen);
        if (mq) { if (mq.removeEventListener) mq.removeEventListener('change', onMq); else if (mq.removeListener) mq.removeListener(onMq); }
        handlers = {}; cpu = null; timers = [];
      },
      ASPECT: ASPECT
    };
    // hidden automation hooks (not part of the contract)
    api._debug = {
      balls: function () { return balls.map(function (b) { return { n: b.n, x: b.x, y: b.y, on: b.on, moving: b.moving, vx: b.vx, vy: b.vy }; }); },
      place: function (n, x, y, onTable) { var b = balls[n]; b.x = x; b.y = y; resetBall(b); if (onTable === false) b.on = false; return api._debug.balls()[n]; },
      setAim: function (a) { aim = a; },
      aimAt: function (x, y) { aim = Math.atan2(y - cue.y, x - cue.x); return aim; },
      shootRaw: function (angle, power, sx, sy) { if (!cue.on) return false; aim = angle; phase = 'aiming'; return strike(power, angle, { x: sx || 0, y: sy || 0 }, false); },
      advance: function (sec, step) { step = step || 1 / 60; for (var t = 0; t < sec; t += step) update(step); render(); return snapshot(); },
      autoplay: function (v) { autoplay = !!v; if (autoplay && (phase === 'aiming' || phase === 'ballInHand' || phase === 'callPocket')) { var inHand = phase === 'ballInHand'; startCpu(inHand); } return autoplay; },
      fastThink: function (v) { fastThink = !!v; },
      internals: function () { return { phase: phase, turn: turn, groups: groups.slice(), tableOpen: tableOpen, isBreak: isBreak, calledPocket: calledPocket, winner: winner, shotTime: shotTime, sc: sc, dpr: dpr, aim: aim, cpu: cpu ? { stage: cpu.stage, plan: cpu.plan, t: cpu.t } : null }; },
      setGroups: function (a, b) { groups = [a, b]; tableOpen = !a; isBreak = false; },
      setBreak: function (v) { isBreak = !!v; },
      setTurn: function (t, inHand) { startTurn(t, !!inHand); },
      pocketGeom: function () { return { pockets: POCKETS, caps: CAPS, cushions: CUSHIONS, W: W, H: H, R: R, RAIL: RAIL }; },
      toScreen: function (x, y) { var r = boxOf(); return { x: r.left + X(x) * r.width / bw, y: r.top + Y(y) * r.height / bh }; },
      render: render,
      roll: function (n, x, y, vx, vy) {
        var b = balls[n]; b.x = x; b.y = y; resetBall(b); b.vx = vx; b.vy = vy; b.moving = true;
        for (var i = 0; i < 16; i++) { balls[i].px = balls[i].x; balls[i].py = balls[i].y; }
        shot = newRecord(turn); shot.ctx = shotContext(turn); shot.sink = makeRecorder(shot, mainSink); shotTime = 0; acc = 0; phase = 'moving';
      },
      pastMouth: function (k, x, y) { return pastMouth(POCKETS[k], x, y); },
      stats: function () { return stats; },
      net: function () { return net; },
      speedToPower: speedToPower,
      judge: judge
    };
    CornerPocket._debug.last = api;

    resize();
    newGame({});
    raf = global.requestAnimationFrame(frame);
    return api;
  }

  var CornerPocket = {
    VERSION: VERSION,
    ASPECT: ASPECT,
    TABLE: { width: W, height: H, rail: RAIL, ballRadius: R },
    POCKET_NAMES: POCKET_NAMES.slice(),
    ballColor: ballColor,
    createGame: createGame,
    _debug: { last: null }
  };
  global.CornerPocket = CornerPocket;
})(typeof window !== 'undefined' ? window : this);
