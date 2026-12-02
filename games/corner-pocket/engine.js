/*! Corner Pocket engine - Breakroom Arcade. Canvas 8-ball pool: table art, physics, input, rules, AI, sound.
    Self-contained, no dependencies. Exposes window.CornerPocket. */
(function (global) {
  'use strict';

  var VERSION = '3.0.0';
  var PI = Math.PI, TAU = PI * 2, DEG = PI / 180;

  /* ------------------------------------------------------------------ */
  /* Table geometry (logical units = mm; origin = top-left cushion nose) */
  /* ------------------------------------------------------------------ */
  var W = 2540, H = 1270, R = 34, D = R * 2;
  var CUSH = 50, WOOD = 132, RAIL = CUSH + WOOD;
  var OW = W + RAIL * 2, OH = H + RAIL * 2, ASPECT = OW / OH;
  var KN = 9;                       // knuckle / cushion rounding radius
  var CA = 104, CJ = 1.0;            // corner: knuckle distance from the corner, jaw slope
  var SS = 72, SF = 9;             // side: half mouth at the nose line, jaw flare (throat widens into the hole)
  // pocket cups: circles drawn through both knuckles, so the cushion noses run straight into a round hole
  var CHD = -20, CHR = Math.sqrt((CA + CHD) * (CA + CHD) + CHD * CHD); // corner: centre on the diagonal just inside the mouth (~2.5 balls wide)
  var SHD = 30, SHR = Math.sqrt(SS * SS + SHD * SHD);                  // side: centre set back behind the nose line

  /* Physics */
  var G = 9810, MU_S = 0.2, ROLL_A = 300, ROLL_C = 0.42, SPIN_DEC = 26;
  var E_BALL = 0.94, E_CUSH = 0.78;
  var MIN_SPEED = 160, MAX_SPEED = 10350, POW_EXP = 1.45;
  var H_STEP = 1 / 480, REST_V = 7, EDGE = CA + 4;
  var PULL_MAX = 460, CUE_LEN = 1650;
  var HEAD = { x: W * 0.25, y: H / 2 }, FOOT = { x: W * 0.75, y: H / 2 };
  var POCKET_NAMES = ['top-left corner', 'top side', 'top-right corner', 'bottom-left corner', 'bottom side', 'bottom-right corner'];

  var BALL_RGB = {
    0: [247, 245, 238], 1: [246, 192, 22], 2: [30, 82, 210], 3: [216, 38, 42], 4: [104, 48, 158],
    5: [244, 122, 26], 6: [20, 132, 70], 7: [132, 30, 34], 8: [20, 20, 22]
  };
  function baseRGB(n) { return BALL_RGB[n > 8 ? n - 8 : n]; }
  function ballColor(n) { var c = baseRGB(n); return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; }
  function groupOf(n) { return n > 0 && n < 8 ? 'solids' : (n > 8 ? 'stripes' : null); }
  function groupBalls(g) { return g === 'solids' ? [1, 2, 3, 4, 5, 6, 7] : [9, 10, 11, 12, 13, 14, 15]; }

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function hyp(x, y) { return Math.sqrt(x * x + y * y); }
  function powerToSpeed(p) { return MIN_SPEED + (MAX_SPEED - MIN_SPEED) * Math.pow(clamp(p, 0, 1), POW_EXP); }
  function speedToPower(v) { return Math.pow(clamp((v - MIN_SPEED) / (MAX_SPEED - MIN_SPEED), 0, 1), 1 / POW_EXP); }
  function gauss() { var u = 1 - Math.random(), v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v); }
  function angDiff(a, b) { var d = (b - a) % TAU; if (d > PI) d -= TAU; if (d < -PI) d += TAU; return d; }
  function prng(seed) { var s = seed >>> 0; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

  /* Cushion pieces: point lists ordered so that the solid cushion lies on the (dy,-dx) side */
  function mirX(p) { return { x: W - p.x, y: p.y }; }
  function mirY(p) { return { x: p.x, y: H - p.y }; }
  function mapPts(pts, f, rev) { var o = pts.map(f); if (rev) o.reverse(); return o; }
  var TOP_L = [{ x: CA - CJ * CUSH, y: -CUSH }, { x: CA, y: 0 }, { x: W / 2 - SS, y: 0 }, { x: W / 2 - SS - SF, y: -CUSH }];
  var LEFT = [{ x: -CUSH, y: H - CA + CJ * CUSH }, { x: 0, y: H - CA }, { x: 0, y: CA }, { x: -CUSH, y: CA - CJ * CUSH }];
  var CUSHIONS = [
    TOP_L,
    mapPts(TOP_L, mirX, true),
    mapPts(TOP_L, mirY, true),
    mapPts(TOP_L, function (p) { return mirY(mirX(p)); }, false),
    LEFT,
    mapPts(LEFT, mirX, true)
  ];

  /* Collision capsules: cushion lines offset by KN into the rubber, radius KN => exact rounded knuckles */
  var CAPS = (function () {
    var caps = [];
    CUSHIONS.forEach(function (pts) {
      var lines = [], i;
      for (i = 0; i < pts.length - 1; i++) {
        var a = pts[i], b = pts[i + 1], dx = b.x - a.x, dy = b.y - a.y, L = hyp(dx, dy);
        var ux = dx / L, uy = dy / L, nx = uy, ny = -ux;
        lines.push({ ax: a.x + nx * KN, ay: a.y + ny * KN, bx: b.x + nx * KN, by: b.y + ny * KN, ux: ux, uy: uy });
      }
      var q = [{ x: lines[0].ax - lines[0].ux * 40, y: lines[0].ay - lines[0].uy * 40 }];
      for (i = 1; i < lines.length; i++) {
        var l1 = lines[i - 1], l2 = lines[i];
        var den = l1.ux * l2.uy - l1.uy * l2.ux;
        var t = ((l2.ax - l1.ax) * l2.uy - (l2.ay - l1.ay) * l2.ux) / den;
        q.push({ x: l1.ax + l1.ux * t, y: l1.ay + l1.uy * t });
      }
      var ll = lines[lines.length - 1];
      q.push({ x: ll.bx + ll.ux * 40, y: ll.by + ll.uy * 40 });
      for (i = 0; i < q.length - 1; i++) {
        var dx2 = q[i + 1].x - q[i].x, dy2 = q[i + 1].y - q[i].y;
        caps.push({ ax: q[i].x, ay: q[i].y, bx: q[i + 1].x, by: q[i + 1].y, dx: dx2, dy: dy2, l2: dx2 * dx2 + dy2 * dy2 });
      }
    });
    return caps;
  })();

  /* Pockets. The hole ("bowl") starts exactly at the mouth line between the two knuckles: the felt opens
     straight into it. Physics: a ball whose centre crosses the mouth line drops (no dead zone in the jaws). */
  function orientCW(pts) {
    var a = 0; for (var i = 0; i < pts.length; i++) { var p = pts[i], q = pts[(i + 1) % pts.length]; a += p.x * q.y - q.x * p.y; }
    return a < 0 ? pts.slice().reverse() : pts;
  }
  var POCKETS = (function () {
    function finish(o, k1, k2, P) {
      var mx = (k1.x + k2.x) / 2, my = (k1.y + k2.y) / 2, tx = k2.x - k1.x, ty = k2.y - k1.y, L = hyp(tx, ty);
      o.mx = mx; o.my = my; o.tx = tx / L; o.ty = ty / L; o.half = L / 2;
      o.throat = orientCW(o.throat);
      // half-plane beyond the mouth line (used to clip the bowl so it is flush with the nose line)
      var B = 900;
      o.beyond = [{ x: mx - o.tx * B, y: my - o.ty * B }, { x: mx + o.tx * B, y: my + o.ty * B },
        { x: mx + o.tx * B + o.dir.x * B, y: my + o.ty * B + o.dir.y * B }, { x: mx - o.tx * B + o.dir.x * B, y: my - o.ty * B + o.dir.y * B }];
      return o;
    }
    function corner(id, sx, sy) {
      var ox = sx < 0 ? 0 : W, oy = sy < 0 ? 0 : H;
      function P(x, y) { return { x: ox - sx * x, y: oy - sy * y }; }
      var c = P(-CHD, -CHD), jl = CA - CJ * CUSH;
      return finish({
        id: id, kind: 'corner', x: c.x, y: c.y, r: CHR, cupR: CHR + 6, capR: CHR + 16,
        dir: { x: sx * Math.SQRT1_2, y: sy * Math.SQRT1_2 }, minCos: 0.32,
        throat: [P(CA, 0), P(jl, -CUSH), P(-CUSH, jl), P(0, CA)],
        aims: [P(10, 10), P(26, -6), P(-6, 26)]
      }, P(CA, 0), P(0, CA), P);
    }
    function side(id, sy) {
      function P(x, y) { return { x: W / 2 + x, y: sy < 0 ? y : H - y }; }
      var c = P(0, -SHD);
      return finish({
        id: id, kind: 'side', x: c.x, y: c.y, r: SHR, cupR: SHR + 6, capR: SHR + 16,
        dir: { x: 0, y: sy }, minCos: 0.5,
        throat: [P(-SS, 0), P(-SS - SF, -CUSH), P(SS + SF, -CUSH), P(SS, 0)],
        aims: [P(0, -4), P(-14, -4), P(14, -4)]
      }, P(-SS, 0), P(SS, 0), P);
    }
    return [corner(0, -1, -1), side(1, -1), corner(2, 1, -1), corner(3, -1, 1), side(4, 1), corner(5, 1, 1)];
  })();
  // hole outline = throat polygon + bowl circle (both clockwise so nonzero clipping is a clean union)
  function holePath(c, p) {
    c.beginPath();
    var t = p.throat; c.moveTo(t[0].x, t[0].y); for (var i = 1; i < t.length; i++) c.lineTo(t[i].x, t[i].y); c.closePath();
    c.moveTo(p.x + p.r, p.y); c.arc(p.x, p.y, p.r, 0, TAU, false); c.closePath();
  }
  function beyondPath(c, p) { polyPath(c, p.beyond); }
  // depth past the mouth line (positive = inside the pocket)
  function pastMouth(p, x, y) { return (x - p.mx) * p.dir.x + (y - p.my) * p.dir.y; }

  /* ------------------------------------------------------------------ */
  /* Physics                                                            */
  /* ------------------------------------------------------------------ */
  function newBall(n) {
    return { n: n, x: 0, y: 0, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, on: true, moving: false, sink: null, m: [0, 1, 0, 0, 0, -1, -1, 0, 0], rv: 0, rc: 0 };
  }

  function rotateBall(b, h) {
    var ax = b.wx, ay = b.wy, az = b.wz, w = Math.sqrt(ax * ax + ay * ay + az * az);
    if (w < 1e-6) return;
    var th = w * h; ax /= w; ay /= w; az /= w;
    var s = Math.sin(th), c = Math.cos(th), t = 1 - c;
    var r0 = t * ax * ax + c, r1 = t * ax * ay - s * az, r2 = t * ax * az + s * ay;
    var r3 = t * ax * ay + s * az, r4 = t * ay * ay + c, r5 = t * ay * az - s * ax;
    var r6 = t * ax * az - s * ay, r7 = t * ay * az + s * ax, r8 = t * az * az + c;
    var m = b.m, i, a0, a1, a2;
    for (i = 0; i < 3; i++) {
      a0 = m[i]; a1 = m[3 + i]; a2 = m[6 + i];
      m[i] = r0 * a0 + r1 * a1 + r2 * a2;
      m[3 + i] = r3 * a0 + r4 * a1 + r5 * a2;
      m[6 + i] = r6 * a0 + r7 * a1 + r8 * a2;
    }
    b.rv++;
    if (++b.rc > 120) { b.rc = 0; orthonormalize(m); }
  }
  function orthonormalize(m) {
    // columns c0, c1; c2 = c0 x c1
    var x0 = m[0], y0 = m[3], z0 = m[6], l = Math.sqrt(x0 * x0 + y0 * y0 + z0 * z0);
    x0 /= l; y0 /= l; z0 /= l;
    var x1 = m[1], y1 = m[4], z1 = m[7], d = x0 * x1 + y0 * y1 + z0 * z1;
    x1 -= d * x0; y1 -= d * y0; z1 -= d * z0; l = Math.sqrt(x1 * x1 + y1 * y1 + z1 * z1);
    x1 /= l; y1 /= l; z1 /= l;
    m[0] = x0; m[3] = y0; m[6] = z0; m[1] = x1; m[4] = y1; m[7] = z1;
    m[2] = y0 * z1 - z0 * y1; m[5] = z0 * x1 - x0 * z1; m[8] = x0 * y1 - y0 * x1;
  }

  function integrateBall(b, h, visual) {
    var ux = b.vx + R * b.wy, uy = b.vy - R * b.wx;
    var us = Math.sqrt(ux * ux + uy * uy), sp;
    if (us > 1.5) {
      var dec = MU_S * G * h;
      if (3.5 * dec >= us) {
        b.vx -= ux / 3.5; b.vy -= uy / 3.5;
        b.wx = b.vy / R; b.wy = -b.vx / R;
      } else {
        var fx = ux / us, fy = uy / us;
        b.vx -= dec * fx; b.vy -= dec * fy;
        b.wx += 2.5 * dec * fy / R; b.wy -= 2.5 * dec * fx / R;
      }
      var k = 1 - ROLL_C * h; b.vx *= k; b.vy *= k;
    } else {
      sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
      if (sp > 0) {
        var ns = sp - (ROLL_A + ROLL_C * sp) * h;
        if (ns <= 0) { b.vx = 0; b.vy = 0; } else { b.vx *= ns / sp; b.vy *= ns / sp; }
      }
      b.wx = b.vy / R; b.wy = -b.vx / R;
    }
    if (b.wz) { var dz = SPIN_DEC * h; if (Math.abs(b.wz) <= dz) b.wz = 0; else b.wz -= b.wz > 0 ? dz : -dz; }
    sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
    if (sp < REST_V && Math.abs(b.wx) * R < REST_V && Math.abs(b.wy) * R < REST_V) {
      b.vx = b.vy = b.wx = b.wy = b.wz = 0; b.moving = false; return;
    }
    b.x += b.vx * h; b.y += b.vy * h;
    if (visual) rotateBall(b, h);
  }

  function cushionCollide(b, sink) {
    var rr = R + KN, rr2 = rr * rr;
    for (var i = 0; i < CAPS.length; i++) {
      var c = CAPS[i];
      var px = b.x - c.ax, py = b.y - c.ay;
      var t = (px * c.dx + py * c.dy) / c.l2;
      if (t < 0) t = 0; else if (t > 1) t = 1;
      var qx = c.ax + c.dx * t, qy = c.ay + c.dy * t;
      var dx = b.x - qx, dy = b.y - qy, d2 = dx * dx + dy * dy;
      if (d2 >= rr2) continue;
      var d = Math.sqrt(d2) || 1e-6, nx = dx / d, ny = dy / d;
      b.x = qx + nx * rr; b.y = qy + ny * rr;
      var vn = b.vx * nx + b.vy * ny;
      if (vn < 0) {
        var sp = hyp(b.vx, b.vy) || 1, ix = b.vx / sp, iy = b.vy / sp;
        var e = E_CUSH - 0.1 * Math.min(1, -vn / 7000);
        b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny;
        var tx = -ny, ty = nx, vt = b.vx * tx + b.vy * ty;
        var dvt = -vt * 0.05;
        var eng = -b.wz * R * 0.22, rt = (-iy) * tx + ix * ty;
        dvt += eng * rt * Math.min(1, -vn / 1200);
        b.vx += tx * dvt; b.vy += ty * dvt;
        b.wz *= 0.5; b.wx *= 0.45; b.wy *= 0.45;
        b.moving = true;
        if (sink) sink.cushion(b, -vn);
      }
    }
  }

  function capture(b, k, sink) {
    var p = POCKETS[k];
    b.sink = { p: k, t: 0, x: b.x, y: b.y, v: hyp(b.vx, b.vy) };
    b.on = false; b.moving = false;
    b.vx = b.vy = b.wx = b.wy = b.wz = 0;
    if (sink) sink.pot(b, k, p);
  }

  function pocketCheck(b, sink) {
    for (var k = 0; k < 6; k++) {
      var p = POCKETS[k], dx = b.x - p.mx, dy = b.y - p.my;
      if (dx * p.dir.x + dy * p.dir.y > 0 && Math.abs(dx * p.tx + dy * p.ty) < p.half + R) { capture(b, k, sink); return; }
    }
    if (b.x < -R || b.x > W + R || b.y < -R || b.y > H + R) {
      var best = 0, bd = Infinity;
      for (k = 0; k < 6; k++) { var dd = hyp(b.x - POCKETS[k].x, b.y - POCKETS[k].y); if (dd < bd) { bd = dd; best = k; } }
      capture(b, best, sink);
    }
  }

  function stepWorld(bs, h, sink, visual) {
    var i, j, b, c, n = bs.length, any = false;
    for (i = 0; i < n; i++) {
      b = bs[i];
      if (!b.on || !b.moving) continue;
      any = true;
      integrateBall(b, h, visual);
    }
    if (!any) return false;
    var DD = D * D;
    for (i = 0; i < n; i++) {
      b = bs[i]; if (!b.on) continue;
      for (j = i + 1; j < n; j++) {
        c = bs[j]; if (!c.on || (!b.moving && !c.moving)) continue;
        var dx = c.x - b.x, dy = c.y - b.y;
        if (dx > D || dx < -D || dy > D || dy < -D) continue;
        var d2 = dx * dx + dy * dy;
        if (d2 >= DD) continue;
        var d = Math.sqrt(d2), nx, ny;
        if (d < 1e-6) { nx = 1; ny = 0; d = 0; } else { nx = dx / d; ny = dy / d; }
        var rel = (b.vx - c.vx) * nx + (b.vy - c.vy) * ny;
        if (rel > 0) {
          var jm = rel * (1 + E_BALL) * 0.5;
          b.vx -= jm * nx; b.vy -= jm * ny; c.vx += jm * nx; c.vy += jm * ny;
          b.moving = true; c.moving = true;
          if (sink) sink.hit(b, c, rel);
        }
        var ov = (D - d) * 0.5 + 0.0005;
        b.x -= nx * ov; b.y -= ny * ov; c.x += nx * ov; c.y += ny * ov;
      }
    }
    for (i = 0; i < n; i++) {
      b = bs[i]; if (!b.on) continue;
      if (b.x > EDGE && b.x < W - EDGE && b.y > EDGE && b.y < H - EDGE) continue;
      cushionCollide(b, sink);
      if (b.on) pocketCheck(b, sink);
    }
    return true;
  }

  function applyStrike(cue, angle, speed, spin) {
    var dx = Math.cos(angle), dy = Math.sin(angle);
    var sx = spin ? spin.x : 0, sy = spin ? spin.y : 0;
    cue.vx = dx * speed; cue.vy = dy * speed;
    var f = sy * (sy < 0 ? 0.85 : 1.1);
    cue.wx = f * cue.vy / R; cue.wy = -f * cue.vx / R;
    cue.wz = -0.75 * sx * speed / R;
    cue.moving = true;
  }

  function newRecord(by) {
    return { by: by, firstHit: null, cushionAfter: false, cushionBalls: [], potted: [], scratch: false, eightPocket: null, pots: [], cush: {}, cueTouched: [] };
  }
  function makeRecorder(rec, extra) {
    return {
      hit: function (a, b, rel) {
        if (rec.firstHit === null) { if (a.n === 0) rec.firstHit = b.n; else if (b.n === 0) rec.firstHit = a.n; }
        if (a.n === 0 && rec.cueTouched.indexOf(b.n) < 0) rec.cueTouched.push(b.n);
        else if (b.n === 0 && rec.cueTouched.indexOf(a.n) < 0) rec.cueTouched.push(a.n);
        if (extra) extra.hit(a, b, rel);
      },
      cushion: function (b, v) {
        // rail contacts only: rattling a pocket jaw on the way in is not a bank
        var jaw = false;
        for (var k = 0; k < 6 && !jaw; k++) if (hyp(b.x - POCKETS[k].mx, b.y - POCKETS[k].my) < 230) jaw = true;
        if (!jaw) rec.cush[b.n] = (rec.cush[b.n] || 0) + 1;
        if (b.n !== 0 && rec.cushionBalls.indexOf(b.n) < 0) rec.cushionBalls.push(b.n);
        if (rec.firstHit !== null) rec.cushionAfter = true;
        if (extra) extra.cushion(b, v);
      },
      pot: function (b, k, p) {
        if (b.n === 0) rec.scratch = true;
        else { rec.potted.push(b.n); if (b.n === 8) rec.eightPocket = k; }
        rec.pots.push({ n: b.n, k: k });
        if (extra) extra.pot(b, k, p);
      }
    };
  }

  /* travel-distance table for the AI (single ball from stun, no cushions) */
  var DIST_STEP = 100, DIST = (function () {
    var out = [];
    for (var v = 0; v <= MAX_SPEED + DIST_STEP; v += DIST_STEP) {
      var b = newBall(1); b.vx = v; b.moving = v > 0; var dist = 0, x0 = 0, guard = 0;
      while (b.moving && guard++ < 20000) { x0 = b.x; integrateBall(b, H_STEP, false); dist += b.x - x0; }
      out.push(dist);
    }
    return out;
  })();
  function distFor(v) {
    var f = clamp(v / DIST_STEP, 0, DIST.length - 1.001), i = Math.floor(f), t = f - i;
    return DIST[i] + (DIST[i + 1] - DIST[i]) * t;
  }
  function speedForDist(d) {
    var lo = 0, hi = MAX_SPEED * 1.5;
    for (var it = 0; it < 30; it++) { var mid = (lo + hi) / 2; if (distFor(mid) < d) lo = mid; else hi = mid; }
    return hi;
  }
  function vNeeded(d, vEnd) { return speedForDist(distFor(vEnd) + d); }

  /* geometry helpers */
  function segDist2(px, py, ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    t = clamp(t, 0, 1);
    var qx = ax + dx * t - px, qy = ay + dy * t - py;
    return qx * qx + qy * qy;
  }
  function segSegDist(ax, ay, bx, by, cx, cy, dx, dy) {
    var d1x = bx - ax, d1y = by - ay, d2x = dx - cx, d2y = dy - cy;
    var den = d1x * d2y - d1y * d2x;
    if (Math.abs(den) > 1e-9) {
      var t = ((cx - ax) * d2y - (cy - ay) * d2x) / den, u = ((cx - ax) * d1y - (cy - ay) * d1x) / den;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return 0;
    }
    return Math.sqrt(Math.min(segDist2(ax, ay, cx, cy, dx, dy), segDist2(bx, by, cx, cy, dx, dy),
      segDist2(cx, cy, ax, ay, bx, by), segDist2(dx, dy, ax, ay, bx, by)));
  }
  function capsClear(ax, ay, bx, by, margin) {
    var need = R + KN - (margin || 0);
    for (var i = 0; i < CAPS.length; i++) {
      var c = CAPS[i];
      if (segSegDist(ax, ay, bx, by, c.ax, c.ay, c.bx, c.by) < need) return false;
    }
    return true;
  }
  function ballsClear(bs, ax, ay, bx, by, skipA, skipB, rad) {
    var r2 = rad * rad;
    for (var i = 0; i < bs.length; i++) {
      var b = bs[i];
      if (!b.on || b.n === skipA || b.n === skipB) continue;
      if (segDist2(b.x, b.y, ax, ay, bx, by) < r2) return false;
    }
    return true;
  }

  /* ------------------------------------------------------------------ */
  /* Rules judge (shared by the game and the AI simulations)             */
  /* ------------------------------------------------------------------ */
  // 9-ball: hit the lowest ball first; any legal pot keeps the turn; the 9 wins whenever it drops on a legal shot
  function judge9(rec, cx) {
    var out = { foul: null, nine: null, eight: null, cont: false, respot9: false };
    var nineDown = rec.potted.indexOf(9) >= 0;
    if (rec.scratch) out.foul = 'scratch';
    else if (rec.firstHit === null) out.foul = 'no-contact';
    else if (rec.firstHit !== cx.lowest) out.foul = 'wrong-first';
    else if (cx.isBreak && !rec.potted.length && rec.cushionBalls.length < 4) out.foul = 'weak-break';
    else if (!cx.isBreak && !rec.potted.length && !rec.cushionAfter) out.foul = 'no-rail';
    if (nineDown) { if (out.foul) out.respot9 = true; else out.nine = out.eight = 'win'; }
    if (!out.foul && !out.nine) out.cont = rec.potted.length > 0;
    return out;
  }
  function judge(rec, cx) {
    if (cx.game === '9ball') return judge9(rec, cx);
    var out = { foul: null, eight: null, assign: null, cont: false, illegalBreak: false, respot8: false };
    var obj = rec.potted.filter(function (n) { return n !== 8; });
    var eightDown = rec.potted.indexOf(8) >= 0;
    if (cx.isBreak) {
      if (eightDown) out.respot8 = true;
      if (!rec.potted.length && rec.cushionBalls.length < 4) { out.illegalBreak = true; return out; }
      if (rec.scratch) { out.foul = 'break-scratch'; return out; }
      out.cont = rec.potted.length > 0;
      return out;
    }
    if (rec.scratch) out.foul = 'scratch';
    else if (rec.firstHit === null) out.foul = 'no-contact';
    else if (cx.tableOpen ? rec.firstHit === 8 : (cx.onEight ? rec.firstHit !== 8 : groupOf(rec.firstHit) !== cx.group)) out.foul = 'wrong-first';
    else if (!rec.potted.length && !rec.cushionAfter) out.foul = 'no-rail';
    if (eightDown) {
      if (!cx.onEight) {
        var withLast = cx.group && cx.groupLeft.length && cx.groupLeft.every(function (n) { return rec.potted.indexOf(n) >= 0; });
        out.eight = withLast ? 'lose-with-last' : 'lose-early';
      } else if (out.foul) out.eight = 'lose-foul';
      else if (rec.eightPocket !== cx.calledPocket) out.eight = 'lose-pocket';
      else out.eight = 'win';
      return out;
    }
    if (out.foul) return out;
    if (cx.tableOpen) {
      if (obj.length) { out.assign = groupOf(obj[0]); out.cont = true; }
    } else {
      out.cont = obj.some(function (n) { return groupOf(n) === cx.group; });
    }
    return out;
  }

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
  var TEX = null; // TEX[n] = [{w,h,data}, ...] levels 512,256,128
  function buildTextures() {
    if (TEX) return TEX;
    TEX = [];
    for (var n = 0; n <= 15; n++) TEX[n] = buildBallTexture(n);
    return TEX;
  }
  function buildBallTexture(n) {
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

  /* ------------------------------------------------------------------ */
  /* Cue styles                                                         */
  /* ------------------------------------------------------------------ */
  var CUE_STYLES = {
    neon: { shaft: ['#e9fbff', '#7fe3ff'], butt: ['#ff2fd6', '#8a2cff', '#22e6ff'], wrap: '#1a0f36', ring: '#7ef9ff', points: '#22e6ff', glow: 'rgba(34,230,255,0.75)', cap: '#120a24' },
    solar: { shaft: ['#fff0cc', '#ffc46b'], butt: ['#ff4e1a', '#ff9a1f', '#ffd43b'], wrap: '#3a1606', ring: '#ffe08a', points: '#ff3d1f', glow: 'rgba(255,160,40,0.7)', cap: '#2a0f04' },
    aurora: { shaft: ['#effff8', '#8ff0d0'], butt: ['#2de2c4', '#6f5cff', '#45e07a'], wrap: '#0e2238', ring: '#c4fff1', points: '#b18cff', glow: 'rgba(80,230,190,0.7)', cap: '#0a1626' },
    classic: { shaft: ['#f3dfb4', '#e0bf82'], butt: ['#6b2a14', '#4a1a0b', '#2a0d05'], wrap: '#26221f', ring: '#d9b45a', points: '#151010', glow: null, cap: '#111' }
  };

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

  /* Static table art, rendered once per resize into an offscreen canvas.
     Look: deep championship cloth under three overhead lamps, dark lacquered mahogany rails,
     brass pocket plates, leather cups, mother-of-pearl sights. */
  var CLOTH = { hi: '#1f8f78', mid: '#167562', lo: '#0f5a4b', edge: '#093f35', nose: '#2aa68b' };
  function drawTable(c, sc) {
    var rnd = prng(20251126);
    var X0 = -RAIL, Y0 = -RAIL, TW_ = W + 2 * RAIL, TH_ = H + 2 * RAIL, RR = 70, BZ = 14, i;
    var LAMPS = [W * 0.18, W * 0.5, W * 0.82];

    // floor shadow + black lacquer frame
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.75)'; c.shadowBlur = 60 * sc; c.shadowOffsetY = 22 * sc;
    rrect(c, X0, Y0, TW_, TH_, RR); c.fillStyle = '#0b0705'; c.fill();
    c.restore();
    var fr = c.createLinearGradient(0, Y0, 0, Y0 + TH_);
    fr.addColorStop(0, '#2a1a12'); fr.addColorStop(0.5, '#120a06'); fr.addColorStop(1, '#070403');
    rrect(c, X0, Y0, TW_, TH_, RR); c.fillStyle = fr; c.fill();

    // mahogany rail top
    var WX = X0 + BZ, WY = Y0 + BZ, WW = TW_ - BZ * 2, WH = TH_ - BZ * 2, WR = RR - BZ;
    var wg = c.createLinearGradient(0, WY, 0, WY + WH);
    wg.addColorStop(0, '#5c2a13'); wg.addColorStop(0.5, '#4a210f'); wg.addColorStop(1, '#3a190b');
    rrect(c, WX, WY, WW, WH, WR); c.fillStyle = wg; c.fill();
    // thin brass inlay between frame and rail
    var gold = c.createLinearGradient(X0, Y0, X0 + TW_, Y0 + TH_);
    gold.addColorStop(0, '#f7dc9c'); gold.addColorStop(0.3, '#b8873e'); gold.addColorStop(0.55, '#ffeec4'); gold.addColorStop(0.8, '#a87a34'); gold.addColorStop(1, '#e9c47a');
    rrect(c, WX - 1, WY - 1, WW + 2, WH + 2, WR + 1); c.strokeStyle = gold; c.lineWidth = 3.5; c.stroke();

    var rails = [
      { poly: [{ x: WX, y: WY }, { x: WX + WW, y: WY }, { x: W + CUSH, y: -CUSH }, { x: -CUSH, y: -CUSH }], horiz: true, a: WY, b: -CUSH },
      { poly: [{ x: WX, y: WY + WH }, { x: WX + WW, y: WY + WH }, { x: W + CUSH, y: H + CUSH }, { x: -CUSH, y: H + CUSH }], horiz: true, a: WY + WH, b: H + CUSH },
      { poly: [{ x: WX, y: WY }, { x: -CUSH, y: -CUSH }, { x: -CUSH, y: H + CUSH }, { x: WX, y: WY + WH }], horiz: false, a: WX, b: -CUSH },
      { poly: [{ x: WX + WW, y: WY }, { x: W + CUSH, y: -CUSH }, { x: W + CUSH, y: H + CUSH }, { x: WX + WW, y: WY + WH }], horiz: false, a: WX + WW, b: W + CUSH }
    ];
    rails.forEach(function (rl) {
      c.save();
      rrect(c, WX, WY, WW, WH, WR); c.clip();
      polyPath(c, rl.poly); c.clip();
      var len = rl.horiz ? WW : WH, start = rl.horiz ? WX : WY;
      // fine figured grain
      for (var k = 0; k < 110; k++) {
        var across = rl.a + (rl.b - rl.a) * rnd(), amp = 0.5 + rnd() * 2.4, ph = rnd() * 10, fq = 0.002 + rnd() * 0.005;
        c.beginPath();
        for (var s = 0; s <= len; s += 30) {
          var wob = Math.sin(s * fq + ph) * amp + Math.sin(s * fq * 3.1 + ph * 2) * amp * 0.35;
          var px = rl.horiz ? start + s : across + wob, py = rl.horiz ? across + wob : start + s;
          if (s === 0) c.moveTo(px, py); else c.lineTo(px, py);
        }
        var dark = rnd() < 0.7;
        c.strokeStyle = dark ? 'rgba(20,6,0,' + (0.08 + rnd() * 0.22).toFixed(3) + ')' : 'rgba(255,170,110,' + (0.03 + rnd() * 0.06).toFixed(3) + ')';
        c.lineWidth = 0.6 + rnd() * 2.2; c.stroke();
      }
      // rounded rail profile: dark outer roll, glossy crown, shadowed inner lip
      var bg = rl.horiz ? c.createLinearGradient(0, rl.a, 0, rl.b) : c.createLinearGradient(rl.a, 0, rl.b, 0);
      bg.addColorStop(0, 'rgba(0,0,0,0.55)'); bg.addColorStop(0.1, 'rgba(0,0,0,0.12)');
      bg.addColorStop(0.3, 'rgba(255,200,150,0.10)'); bg.addColorStop(0.4, 'rgba(255,225,190,0.30)'); bg.addColorStop(0.5, 'rgba(255,200,150,0.06)');
      bg.addColorStop(0.8, 'rgba(0,0,0,0.12)'); bg.addColorStop(1, 'rgba(0,0,0,0.55)');
      c.fillStyle = bg; polyPath(c, rl.poly); c.fill();
      // overhead lamp reflections in the lacquer
      var spots = rl.horiz ? LAMPS : [H / 2];
      spots.forEach(function (sp) {
        var mx = rl.horiz ? sp : (rl.a + rl.b) / 2 - (rl.b - rl.a) * 0.1, my = rl.horiz ? (rl.a + rl.b) / 2 - (rl.b - rl.a) * 0.1 : sp;
        c.save(); c.translate(mx, my); c.scale(rl.horiz ? 5 : 0.7, rl.horiz ? 0.7 : 4);
        var lr = c.createRadialGradient(0, 0, 0, 0, 0, 50);
        lr.addColorStop(0, 'rgba(255,240,215,0.34)'); lr.addColorStop(0.5, 'rgba(255,240,215,0.1)'); lr.addColorStop(1, 'rgba(255,240,215,0)');
        c.fillStyle = lr; c.fillRect(-50, -50, 100, 100); c.restore();
      });
      c.restore();
    });
    // mitre joints
    c.strokeStyle = 'rgba(15,4,0,0.65)'; c.lineWidth = 2;
    [[WX, WY, -CUSH, -CUSH], [WX + WW, WY, W + CUSH, -CUSH], [WX, WY + WH, -CUSH, H + CUSH], [WX + WW, WY + WH, W + CUSH, H + CUSH]].forEach(function (s) {
      c.beginPath(); c.moveTo(s[0] + (s[2] - s[0]) * 0.3, s[1] + (s[3] - s[1]) * 0.3); c.lineTo(s[2], s[3]); c.stroke();
    });

    // cloth
    var fg = c.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.62);
    fg.addColorStop(0, CLOTH.hi); fg.addColorStop(0.45, CLOTH.mid); fg.addColorStop(0.8, CLOTH.lo); fg.addColorStop(1, CLOTH.edge);
    c.fillStyle = fg; c.fillRect(-CUSH, -CUSH, W + CUSH * 2, H + CUSH * 2);
    var nc = mkCanvas(160, 160), nx = nc.getContext('2d'), nimg = nx.createImageData(160, 160), nd = nimg.data;
    for (i = 0; i < nd.length; i += 4) { var val = rnd() < 0.5 ? 0 : 255; nd[i] = nd[i + 1] = nd[i + 2] = val; nd[i + 3] = Math.floor(rnd() * 13); }
    nx.putImageData(nimg, 0, 0);
    c.save();
    c.beginPath(); c.rect(-CUSH, -CUSH, W + CUSH * 2, H + CUSH * 2); c.clip();
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = c.createPattern(nc, 'repeat'); c.fillRect(0, 0, c.canvas.width, c.canvas.height);
    c.restore();
    // nap: faint brushed streaks running head to foot
    for (i = 0; i < 320; i++) {
      var yy = rnd() * (H + CUSH * 2) - CUSH, xx = rnd() * W, ll = 120 + rnd() * 500;
      c.strokeStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.025)';
      c.lineWidth = 1 + rnd() * 2; c.beginPath(); c.moveTo(xx, yy); c.lineTo(xx + ll, yy + (rnd() - 0.5) * 3); c.stroke();
    }
    // three overhead lamps
    LAMPS.forEach(function (lx) {
      c.save(); c.translate(lx, H / 2); c.scale(1, 1.25);
      var lg = c.createRadialGradient(0, 0, 0, 0, 0, 560);
      lg.addColorStop(0, 'rgba(255,248,225,0.13)'); lg.addColorStop(0.5, 'rgba(255,248,225,0.05)'); lg.addColorStop(1, 'rgba(255,248,225,0)');
      c.fillStyle = lg; c.fillRect(-600, -600, 1200, 1200); c.restore();
    });
    c.fillStyle = 'rgba(255,255,255,0.28)';
    [HEAD, FOOT].forEach(function (s) { c.beginPath(); c.arc(s.x, s.y, 5, 0, TAU); c.fill(); });
    c.fillStyle = 'rgba(255,255,255,0.06)'; c.fillRect(HEAD.x - 1.2, 0, 2.4, H);
    // cushions cast a soft shadow onto the bed
    [[0, 0, 0, 1], [0, H, 0, -1], [0, 0, 1, 0], [W, 0, -1, 0]].forEach(function (s) {
      var horiz = s[2] === 0, g2 = horiz ? c.createLinearGradient(0, s[1], 0, s[1] + s[3] * 36) : c.createLinearGradient(s[0], 0, s[0] + s[2] * 36, 0);
      g2.addColorStop(0, 'rgba(0,20,15,0.5)'); g2.addColorStop(1, 'rgba(0,20,15,0)');
      c.fillStyle = g2;
      if (horiz) c.fillRect(0, s[3] > 0 ? 0 : H - 36, W, 36); else c.fillRect(s[2] > 0 ? 0 : W - 36, 0, 36, H);
    });
    c.restore();

    // pockets: brass plate on the rail, then a deep leather cup that the cushion noses run straight into
    POCKETS.forEach(function (p) {
      c.save(); woodClip(c);
      var pr = p.r + (p.kind === 'corner' ? 34 : 28);
      c.save(); c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = 10 * sc; c.shadowOffsetY = 3 * sc;
      var plate = c.createRadialGradient(p.x - p.dir.x * 20, p.y - p.dir.y * 20, p.r * 0.6, p.x, p.y, pr);
      plate.addColorStop(0, '#5a3d14'); plate.addColorStop(0.55, '#8c6424'); plate.addColorStop(0.72, '#f2d58f'); plate.addColorStop(0.84, '#c39446'); plate.addColorStop(1, '#6b4718');
      c.beginPath(); c.arc(p.x, p.y, pr, 0, TAU); c.fillStyle = plate; c.fill();
      c.restore();
      c.lineWidth = 2; c.strokeStyle = 'rgba(40,22,4,0.85)'; c.stroke();
      // brushed sheen across the plate
      var sh = c.createLinearGradient(p.x - pr, p.y - pr, p.x + pr, p.y + pr);
      sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(0.45, 'rgba(255,250,230,0.22)'); sh.addColorStop(0.55, 'rgba(255,250,230,0)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = sh; c.beginPath(); c.arc(p.x, p.y, pr, 0, TAU); c.fill();
      c.restore();

      c.save(); beyondPath(c, p); c.clip();
      holePath(c, p);
      // leather cup: darkest at the back where the ball drops, lighter leather lip at the rim
      var hg = c.createRadialGradient(p.x, p.y, p.r * 0.1, p.x, p.y, p.r * 1.3);
      hg.addColorStop(0, '#000'); hg.addColorStop(0.7, '#020101'); hg.addColorStop(0.95, '#0a0705'); hg.addColorStop(1, '#120c08');
      c.fillStyle = hg; c.fill();
      // inner wall catching the lamp on the far side
      c.save(); c.clip();
      c.beginPath(); c.arc(p.x - p.dir.x * p.r * 0.12, p.y - p.dir.y * p.r * 0.12, p.r * 0.92, 0, TAU);
      c.strokeStyle = 'rgba(0,0,0,0.75)'; c.lineWidth = p.r * 0.22; c.stroke();
      c.restore();
      // cloth rolling over the mouth into the cup
      var lip = c.createLinearGradient(p.mx, p.my, p.mx + p.dir.x * 20, p.my + p.dir.y * 20);
      lip.addColorStop(0, 'rgba(10,52,43,0.85)'); lip.addColorStop(0.5, 'rgba(3,18,14,0.4)'); lip.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = lip; holePath(c, p); c.fill();
      c.restore();
      // brass rim edge around the cup on the rail side
      c.save(); woodClip(c);
      c.beginPath(); c.arc(p.x, p.y, p.r + 1.5, 0, TAU); c.strokeStyle = 'rgba(255,226,150,0.55)'; c.lineWidth = 2.5; c.stroke();
      c.restore();
    });

    // cushions: cloth-covered rubber with a lit nose line
    CUSHIONS.forEach(function (pts) {
      var a = pts[1], b = pts[2], dx = b.x - a.x, dy = b.y - a.y, L = hyp(dx, dy), nx2 = dy / L, ny2 = -dx / L;
      cushionPath(c, pts); c.closePath();
      var cg = c.createLinearGradient(a.x, a.y, a.x + nx2 * CUSH, a.y + ny2 * CUSH);
      cg.addColorStop(0, CLOTH.nose); cg.addColorStop(0.12, CLOTH.mid); cg.addColorStop(0.6, CLOTH.lo); cg.addColorStop(1, '#073129');
      c.fillStyle = cg; c.fill();
      cushionPath(c, pts);
      c.strokeStyle = 'rgba(200,255,235,0.32)'; c.lineWidth = 2; c.stroke();
      var p0 = pts[pts.length - 1], p1 = pts[0];
      c.beginPath(); c.moveTo(p0.x, p0.y); c.lineTo(p1.x, p1.y);
      c.strokeStyle = 'rgba(10,3,0,0.75)'; c.lineWidth = 5; c.stroke();
    });
    c.save(); woodClip(c);
    c.strokeStyle = 'rgba(255,200,140,0.22)'; c.lineWidth = 2;
    CUSHIONS.forEach(function (pts) {
      var p0 = pts[pts.length - 1], p1 = pts[0], dx = p1.x - p0.x, dy = p1.y - p0.y, L = hyp(dx, dy), nx3 = -dy / L, ny3 = dx / L;
      c.beginPath(); c.moveTo(p0.x - nx3 * 3, p0.y - ny3 * 3); c.lineTo(p1.x - nx3 * 3, p1.y - ny3 * 3); c.stroke();
    });
    c.restore();

    // mother-of-pearl sights set in brass
    function sight(x, y) {
      c.beginPath(); c.arc(x, y, 10, 0, TAU);
      var rg = c.createRadialGradient(x - 3, y - 3, 1, x, y, 10);
      rg.addColorStop(0, '#ffffff'); rg.addColorStop(0.5, '#eaf0f2'); rg.addColorStop(0.8, '#bfd0d6'); rg.addColorStop(1, '#8a9aa0');
      c.fillStyle = rg; c.fill(); c.strokeStyle = '#c9a04f'; c.lineWidth = 2.5; c.stroke();
    }
    var my = CUSH + WOOD * 0.47;
    for (i = 1; i < 8; i++) { if (i === 4) continue; sight(W * i / 8, -my); sight(W * i / 8, H + my); }
    for (i = 1; i < 4; i++) { sight(-my, H * i / 4); sight(W + my, H * i / 4); }

    var vg = c.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, OW * 0.62);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(0.7, 'rgba(0,0,0,0.05)'); vg.addColorStop(1, 'rgba(0,0,0,0.3)');
    rrect(c, WX, WY, WW, WH, WR); c.fillStyle = vg; c.fill();
  }

  /* ------------------------------------------------------------------ */
  /* Game factory                                                       */
  /* ------------------------------------------------------------------ */
  var AI_PARAMS = {
    easy: { aim: 1.5 * DEG, pow: 0.12, sims: 0, breakPow: 0.86, top: 3 },
    medium: { aim: 0.55 * DEG, pow: 0.06, sims: 5, breakPow: 0.95, top: 1 },
    hard: { aim: 0.16 * DEG, pow: 0.03, sims: 10, breakPow: 1, top: 1 }
  };

  var GUIDES = ['full', 'standard', 'pro'];
  function clockVal(v, def) { v = Number(v); return v === 0 || (v >= 10 && v <= 120) ? v : def; }

  function createGame(opts) {
    opts = opts || {};
    var canvas = opts.canvas;
    if (!canvas || !canvas.getContext) throw new Error('CornerPocket.createGame needs a canvas');
    var ctx = canvas.getContext('2d');
    buildTextures();

    var cfg = {
      mode: opts.mode || 'cpu', difficulty: opts.difficulty || 'medium', cueStyle: CUE_STYLES[opts.cueStyle] ? opts.cueStyle : 'neon',
      players: normPlayers(opts.players), sound: opts.sound !== false,
      game: opts.game === '9ball' ? '9ball' : '8ball',
      shotClock: clockVal(opts.shotClock, 45),
      guide: GUIDES.indexOf(opts.guide) >= 0 ? opts.guide : 'standard'
    };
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
    function nine() { return cfg.game === '9ball'; }
    function groupLeft(g) { return g ? groupBalls(g).filter(function (n) { return balls[n].on; }) : []; }
    function onEight(i) { return !nine() && cfg.mode !== 'practice' && !isBreak && !!groups[i] && groupLeft(groups[i]).length === 0 && balls[8].on; }
    function lowestOn(bs) { for (var i = 1; i <= 15; i++) if ((bs || balls)[i].on) return i; return 0; }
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
        spin: { x: spin.x, y: spin.y }, cueStyle: cfg.cueStyle, sound: cfg.sound, shots: shotsTaken,
        game: cfg.game, lowest: lowestOn(), guide: cfg.guide, shotClock: cfg.shotClock, cueMove: cueMove, run: run
      };
    }
    function emitState() { emit('state', snapshot()); }

    /* ---------- racking ---------- */
    function setOrientation(b, tilt) {
      var m = [0, 1, 0, 0, 0, -1, -1, 0, 0];
      b.m = m; b.rv++;
      var save = [b.wx, b.wy, b.wz];
      b.wz = 1; b.wx = 0; b.wy = 0; rotateBall(b, (Math.random() - 0.5) * 1.2);
      if (tilt) { var a = Math.random() * TAU; b.wx = Math.cos(a); b.wy = Math.sin(a); b.wz = 0; rotateBall(b, (Math.random() - 0.5) * 0.9); }
      b.wx = save[0]; b.wy = save[1]; b.wz = save[2];
    }
    function rack() {
      if (nine()) return rackNine();
      var solids = [1, 2, 3, 4, 5, 6, 7], stripes = [9, 10, 11, 12, 13, 14, 15];
      shuffle(solids); shuffle(stripes);
      var order = new Array(15);
      order[4] = 8;
      var sFirst = Math.random() < 0.5;
      order[10] = sFirst ? solids.pop() : stripes.pop();
      order[14] = sFirst ? stripes.pop() : solids.pop();
      var rest = shuffle(solids.concat(stripes));
      for (var i = 0; i < 15; i++) if (order[i] === undefined) order[i] = rest.pop();
      var gap = 0.12, k = 0;
      for (var row = 0; row < 5; row++) {
        for (var j = 0; j <= row; j++) {
          var b = balls[order[k++]];
          b.x = FOOT.x + row * (D + gap) * 0.8660254 + (Math.random() - 0.5) * 0.08;
          b.y = FOOT.y + (j - row / 2) * (D + gap) + (Math.random() - 0.5) * 0.08;
          resetBall(b); setOrientation(b, true);
        }
      }
      cue.x = HEAD.x; cue.y = HEAD.y; resetBall(cue); setOrientation(cue, true);
      potOrder = []; aim = 0; pointer.x = FOOT.x; pointer.y = FOOT.y;
    }
    // 9-ball: diamond of nine, 1 on the foot spot at the apex, 9 in the middle
    function rackNine() {
      var mid = shuffle([2, 3, 4, 5, 6, 7, 8]), rows = [1, 2, 3, 2, 1], gap = 0.12, k = 0;
      var order = [1, mid.pop(), mid.pop(), mid.pop(), 9, mid.pop(), mid.pop(), mid.pop(), mid.pop()];
      for (var row = 0; row < 5; row++) {
        var cnt = rows[row];
        for (var j = 0; j < cnt; j++) {
          var b = balls[order[k++]];
          b.x = FOOT.x + row * (D + gap) * 0.8660254 + (Math.random() - 0.5) * 0.08;
          b.y = FOOT.y + (j - (cnt - 1) / 2) * (D + gap) + (Math.random() - 0.5) * 0.08;
          resetBall(b); setOrientation(b, true);
        }
      }
      for (var n = 10; n <= 15; n++) { resetBall(balls[n]); balls[n].on = false; balls[n].x = -999; balls[n].y = -999; }
      cue.x = HEAD.x; cue.y = HEAD.y; resetBall(cue); setOrientation(cue, true);
      potOrder = []; aim = 0; pointer.x = FOOT.x; pointer.y = FOOT.y;
    }
    function resetBall(b) { b.on = true; b.vx = b.vy = b.wx = b.wy = b.wz = 0; b.moving = false; b.sink = null; }
    function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
    function spotFree(x, y, skip) {
      for (var i = 0; i < 16; i++) { var b = balls[i]; if (!b.on || b === skip) continue; if (hyp(b.x - x, b.y - y) < D + 0.5) return false; }
      return x >= R && x <= W - R && y >= R && y <= H - R;
    }
    function respotEight(num) {
      var n = num || 8, b = balls[n];
      if (potOrder.indexOf(n) >= 0) potOrder.splice(potOrder.indexOf(n), 1);
      [0, 1].forEach(function (k) { var i = potsBy[k].indexOf(n); if (i >= 0) potsBy[k].splice(i, 1); });
      var x = FOOT.x;
      while (x < W - R && !spotFree(x, FOOT.y, b)) x += 2;
      if (!spotFree(x, FOOT.y, b)) { x = FOOT.x; while (x > R && !spotFree(x, FOOT.y, b)) x -= 2; }
      b.x = x; b.y = FOOT.y; resetBall(b);
    }
    function freeSpotNear(x, y) {
      if (spotFree(x, y, cue)) return { x: x, y: y };
      for (var r = 10; r < 1200; r += 10) for (var a = 0; a < TAU; a += 0.3) {
        var px = x + Math.cos(a) * r, py = y + Math.sin(a) * r; if (spotFree(px, py, cue)) return { x: px, y: py };
      }
      return { x: x, y: y };
    }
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
      if (o.cueStyle && CUE_STYLES[o.cueStyle]) cfg.cueStyle = o.cueStyle;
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
      if (cfg.mode === 'practice') msg('Practice ' + what + ' racked. Drag the cue ball anywhere behind the line, then break.', 'turn');
      else if (isCpu(turn)) msg(N(turn) + ' to break (' + what + ').', 'turn');
      else msg(N(turn) + ' to break (' + what + '). Drag the cue ball behind the line to set up, then pot a ball or drive 4 to a cushion.', 'turn');
      startTurn(turn, false);
    }
    function later(sec, fn) { timers.push({ t: sec, fn: fn }); }

    /* ---------- shot clock ---------- */
    function clockRunning() {
      return clockOn() && !clockPaused && !isCpu(turn) && !anim.strike &&
        (phase === 'aiming' || phase === 'pulling' || phase === 'ballInHand' || phase === 'callPocket');
    }
    function updateClock(dt) {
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
      if (pl !== turn || ballInHand) run = 0;
      turn = pl; calledPocket = null; hoverPocket = -1; pullPower = 0; pull = null; pred = null; predKey = '';
      cueMove = isBreak ? 'kitchen' : (ballInHand ? 'anywhere' : null);
      clockLeft = cfg.shotClock; clockTick = -1;
      emit('clock', { left: clockLeft, total: cfg.shotClock, turn: pl, cpu: isCpu(pl), off: !(cfg.shotClock > 0 && cfg.mode !== 'practice') });
      if (ballInHand) {
        var start = cue.on ? { x: cue.x, y: cue.y } : (cue.sink ? HEAD : { x: cue.x, y: cue.y });
        cue.on = false; cue.sink = null;
        bih.x = clamp(start.x, R, W - R); bih.y = clamp(start.y, R, H - R); bih.drag = false;
      }
      if (isCpu(pl)) { startCpu(!!ballInHand); return; }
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
      cue.x = x; cue.y = y; resetBall(cue);
      if (cfg.sound) SFX.place();
      phase = onEight(turn) && calledPocket === null ? 'callPocket' : 'aiming';
      var dx = pointer.x - cue.x, dy = pointer.y - cue.y; if (hyp(dx, dy) > R) aim = Math.atan2(dy, dx);
      emitState();
      return true;
    }
    function doCallPocket(k, silent) {
      k = Number(k);
      if (!(k >= 0 && k <= 5) || isCpu(turn) || !onEight(turn)) return false;
      if (phase !== 'callPocket' && phase !== 'aiming') return false;
      calledPocket = k;
      if (cfg.sound) SFX.call();
      if (!silent) msg(N(turn) + ' called the ' + POCKET_NAMES[k] + ' pocket.', 'info');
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
      phase = 'moving'; cueMove = null; pred = null; predKey = '';
      var back = byCpu ? pullPower * 240 : (pull ? pullPower * 240 : 90 + power * 120);
      anim.strike = { t: 0, dur: 0.055 + 0.06 * (1 - power), from: back, power: power, angle: angle, spin: { x: sp.x, y: sp.y } };
      pull = null;
      emitState();
      return true;
    }
    function contact(s) {
      var speed = powerToSpeed(s.power);
      shot = newRecord(turn);
      shot.ctx = shotContext(turn);
      shot.sink = makeRecorder(shot, mainSink);
      shot.start = balls.map(function (b) { return { x: b.x, y: b.y }; }); shot.potN = 0;
      applyStrike(cue, s.angle, speed, s.spin);
      shotTime = 0; acc = 0;
      if (cfg.sound) SFX.cue(s.power);
      if (shot.ctx.isBreak && s.power > 0.7 && !reduced) anim.shake = { t: 0, dur: 0.38, amp: 7 * s.power };
      anim.follow = { t: 0, angle: s.angle, x: cue.x, y: cue.y };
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
      var kind = cfg.mode === 'cpu' && !autoplay ? (w === 0 ? 'win' : 'lose') : 'win';
      msg(text, kind);
      emit('gameOver', { winner: w, reason: text, code: code });
      if (cfg.sound) { if (kind === 'win') SFX.win(); else SFX.lose(); }
      if (kind === 'win') startFlourish();
      emitState();
    }

    /* ---------- AI ---------- */
    function cloneBalls(src) {
      return src.map(function (b) { return { n: b.n, x: b.x, y: b.y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, on: b.on, moving: false, sink: null }; });
    }
    function simulate(base, angle, speed, sp) {
      var bs = cloneBalls(base), rec = newRecord(turn), sink = makeRecorder(rec, null);
      applyStrike(bs[0], angle, speed, sp);
      for (var s = 0; s < 480 * 16; s++) if (!stepWorld(bs, H_STEP, sink, false)) break;
      return { rec: rec, balls: bs };
    }
    function targetsFor(bs, pl, tOpen, grp) {
      var out = [], i;
      if (nine()) { var lo = lowestOn(bs); return lo ? [lo] : []; }
      if (tOpen || !grp) { for (i = 1; i <= 15; i++) if (i !== 8 && bs[i].on) out.push(i); }
      else { groupBalls(grp).forEach(function (n) { if (bs[n].on) out.push(n); }); }
      if (!out.length && bs[8].on) out.push(8);
      return out;
    }
    function findShots(bs, targets, cpos) {
      var res = [], C = cpos || bs[0];
      targets.forEach(function (n) {
        var O = bs[n]; if (!O.on) return;
        POCKETS.forEach(function (p) {
          var best = null;
          p.aims.forEach(function (T) {
            var ux = T.x - O.x, uy = T.y - O.y, d2 = hyp(ux, uy); if (d2 < 1) return;
            ux /= d2; uy /= d2;
            var pc = ux * p.dir.x + uy * p.dir.y; if (pc < p.minCos) return;
            var Gx = O.x - ux * D, Gy = O.y - uy * D;
            if (Gx < R - 1 || Gx > W - R + 1 || Gy < R - 1 || Gy > H - R + 1) return;
            var cx = Gx - C.x, cy = Gy - C.y, d1 = hyp(cx, cy); if (d1 < 1) return;
            var cos = (cx * ux + cy * uy) / d1; if (cos < 0.17) return;
            if (!ballsClear(bs, O.x, O.y, T.x, T.y, 0, n, D + 1)) return;
            if (!capsClear(O.x, O.y, T.x, T.y, 0.5)) return;
            if (!ballsClear(bs, C.x, C.y, Gx, Gy, 0, n, D + 1)) return;
            if (!capsClear(C.x, C.y, Gx, Gy, 1)) return;
            var vO = vNeeded(d2 + 40, 450), vC = vO / (cos * 0.97), v0 = vNeeded(d1, vC) * 1.06;
            if (v0 > MAX_SPEED * 0.97) return;
            var score = Math.pow(cos, 1.6) / (1 + d1 / 2600) / (1 + d2 / 1700) * (0.55 + 0.45 * pc) * (T === p.aims[0] ? 1 : 0.93);
            if (!best || score > best.score) best = { n: n, pocket: p.id, angle: Math.atan2(cy, cx), speed: Math.max(v0, 500), score: score, cos: cos };
          });
          if (best) res.push(best);
        });
      });
      res.sort(function (a, b) { return b.score - a.score; });
      return res;
    }
    function bestScore(bs, targets) { var s = findShots(bs, targets); return s.length ? s[0].score : 0; }
    function simOutcome(rec, cx) { return judge(rec, cx); }

    function* aiPlan(ballInHand) {
      var me = turn, P = AI_PARAMS[cfg.difficulty] || AI_PARAMS.medium, diff = cfg.difficulty;
      var base = cloneBalls(balls);
      var cx = shotContext(me);
      var plan = { place: null, angle: aim, power: 0.5, spin: { x: 0, y: 0 }, pocket: null, kind: 'pot' };
      if (ballInHand) {
        base[0].on = false;
        var targets0 = targetsFor(base, me, tableOpen, groups[me]);
        var spots = [];
        var geo = findShotsNoCue(base, targets0);
        yield 0;
        geo.slice(0, 14).forEach(function (g) {
          [200, 340, 520, 760].forEach(function (dist) {
            [0, 0.2, -0.2, 0.42, -0.42].forEach(function (off) {
              var a = g.ang + off, x = g.Gx - Math.cos(a) * dist, y = g.Gy - Math.sin(a) * dist;
              if (x < R + 2 || x > W - R - 2 || y < R + 2 || y > H - R - 2) return;
              var ok = true;
              for (var i = 1; i < 16; i++) { var b = base[i]; if (b.on && hyp(b.x - x, b.y - y) < D + 2) { ok = false; break; } }
              if (!ok || !ballsClear(base, x, y, g.Gx, g.Gy, 0, g.n, D + 1)) return;
              var sc2 = g.score * Math.pow(Math.cos(off), 2) / (1 + dist / 2600) * (dist < 260 ? 0.85 : 1);
              spots.push({ x: x, y: y, score: sc2 });
            });
          });
        });
        spots.sort(function (a, b) { return b.score - a.score; });
        var pick = spots[0];
        if (diff === 'easy' && spots.length > 3) pick = spots[Math.floor(Math.random() * Math.min(8, spots.length))];
        if (!pick) { var fp = freeSpotNear(HEAD.x, HEAD.y); pick = { x: fp.x, y: fp.y }; }
        plan.place = { x: pick.x, y: pick.y };
        base[0].on = true; base[0].x = pick.x; base[0].y = pick.y;
        yield 0;
      }
      if (cx.isBreak) {
        var apex = null, bx = Infinity;
        for (var i = 1; i < 16; i++) if (base[i].on && base[i].x < bx) { bx = base[i].x; apex = base[i]; }
        var ay = apex ? apex.y + (Math.random() - 0.5) * R * 0.25 : FOOT.y;
        plan.angle = Math.atan2(ay - base[0].y, (apex ? apex.x : FOOT.x) - base[0].x);
        plan.power = P.breakPow; plan.kind = 'break';
        cpu.hint = plan.angle;
        return plan;
      }
      var targets = targetsFor(base, me, tableOpen, groups[me]);
      var shots = findShots(base, targets);
      yield 0;
      var chosen = null;
      if (diff === 'easy') {
        if (shots.length) chosen = shots[Math.floor(Math.random() * Math.min(P.top, shots.length))];
      } else {
        var bestS = -Infinity;
        for (var si = 0; si < Math.min(P.sims, shots.length); si++) {
          var sh = shots[si]; cpu.hint = sh.angle;
          var spins = diff === 'hard' && si < 5 ? [{ x: 0, y: 0 }, { x: 0, y: -0.45 }, { x: 0, y: 0.4 }] : [{ x: 0, y: 0 }];
          var mults = diff === 'hard' ? [1, 1.35] : [1.12];
          for (var a = 0; a < spins.length; a++) for (var b2 = 0; b2 < mults.length; b2++) {
            var spd = Math.min(MAX_SPEED, sh.speed * mults[b2]);
            var ccx = shotContext(me); ccx.calledPocket = sh.pocket;
            var r = simulate(base, sh.angle, spd, spins[a]);
            yield 1;
            var oc = simOutcome(r.rec, ccx);
            var good = oc.eight === 'win' || (!oc.eight && !oc.foul && oc.cont);
            if (!good) continue;
            var s2 = sh.score + 1;
            if (oc.eight === 'win') s2 += 5;
            else if (diff === 'hard') {
              var g2 = oc.assign || groups[me];
              s2 += 0.8 * bestScore(r.balls, targetsFor(r.balls, me, !g2, g2));
              var robust = 0;
              for (var rj = -1; rj <= 1; rj += 2) {
                var rr = simulate(base, sh.angle + rj * 0.22 * DEG, spd, spins[a]); yield 1;
                var oc2 = simOutcome(rr.rec, ccx);
                if (oc2.eight === 'win' || (!oc2.eight && !oc2.foul && oc2.cont)) robust++;
              }
              s2 += robust * 0.25;
            }
            if (s2 > bestS) { bestS = s2; chosen = { n: sh.n, pocket: sh.pocket, angle: sh.angle, speed: spd, spin: spins[a] }; cpu.hint = sh.angle; }
          }
        }
        if (!chosen && diff === 'hard') chosen = yield* safety(base, me, targets);
        if (!chosen && shots.length) chosen = shots[0];
      }
      if (!chosen) chosen = fallback(base, targets);
      plan.angle = chosen.angle + gauss() * P.aim;
      plan.power = clamp(speedToPower(chosen.speed) * (1 + gauss() * P.pow), 0.05, 1);
      plan.spin = chosen.spin || { x: 0, y: 0 };
      plan.pocket = chosen.pocket !== undefined ? chosen.pocket : null;
      plan.kind = chosen.safety ? 'safety' : 'pot';
      return plan;
    }
    function findShotsNoCue(bs, targets) {
      var res = [];
      targets.forEach(function (n) {
        var O = bs[n]; if (!O.on) return;
        POCKETS.forEach(function (p) {
          var T = p.aims[0], ux = T.x - O.x, uy = T.y - O.y, d2 = hyp(ux, uy); if (d2 < 1) return;
          ux /= d2; uy /= d2;
          var pc = ux * p.dir.x + uy * p.dir.y; if (pc < p.minCos) return;
          if (!ballsClear(bs, O.x, O.y, T.x, T.y, 0, n, D + 1) || !capsClear(O.x, O.y, T.x, T.y, 0.5)) return;
          var Gx = O.x - ux * D, Gy = O.y - uy * D;
          if (Gx < R || Gx > W - R || Gy < R || Gy > H - R) return;
          res.push({ n: n, pocket: p.id, Gx: Gx, Gy: Gy, ang: Math.atan2(uy, ux), score: (0.55 + 0.45 * pc) / (1 + d2 / 1700) });
        });
      });
      res.sort(function (a, b) { return b.score - a.score; });
      return res;
    }
    function* safety(base, me, targets) {
      var opp = 1 - me, best = null, bestS = -Infinity, C = base[0];
      for (var ti = 0; ti < targets.length; ti++) {
        var O = base[targets[ti]];
        var d = hyp(O.x - C.x, O.y - C.y);
        if (!ballsClear(base, C.x, C.y, O.x, O.y, 0, O.n, D - 2)) continue;
        var ang0 = Math.atan2(O.y - C.y, O.x - C.x);
        var offs = [-0.6, 0, 0.6];
        var pows = [0.16, 0.24, 0.34];
        for (var oi = 0; oi < offs.length; oi++) for (var pi = 0; pi < pows.length; pi++) {
          var ang = ang0 + Math.asin(clamp(offs[oi] * D / Math.max(d, D), -0.9, 0.9));
          cpu.hint = ang;
          var r = simulate(base, ang, powerToSpeed(pows[pi]) + d * 0.6, { x: 0, y: 0 });
          yield 1;
          var cx = shotContext(me), oc = simOutcome(r.rec, cx);
          if (oc.foul || oc.eight) continue;
          var og = groups[opp];
          var s = -bestScore(r.balls, targetsFor(r.balls, opp, !og, og)) + (oc.cont ? 1 : 0);
          if (s > bestS) { bestS = s; best = { angle: ang, speed: powerToSpeed(pows[pi]) + d * 0.6, safety: true, spin: { x: 0, y: 0 } }; }
        }
      }
      return best;
    }
    function fallback(base, targets) {
      var C = base[0], best = null, bd = Infinity;
      targets.forEach(function (n) {
        var O = base[n], d = hyp(O.x - C.x, O.y - C.y), clear = ballsClear(base, C.x, C.y, O.x, O.y, 0, n, D - 2);
        var s = d + (clear ? 0 : 5000);
        if (s < bd) { bd = s; best = { angle: Math.atan2(O.y - C.y, O.x - C.x), speed: Math.min(MAX_SPEED * 0.6, vNeeded(d + 900, 0)), spin: { x: 0, y: 0 } }; }
      });
      return best || { angle: Math.random() * TAU, speed: 3000, spin: { x: 0, y: 0 } };
    }

    function startCpu(ballInHand) {
      phase = 'cpuThinking';
      var think = fastThink ? 0.05 : 0.8 + Math.random() * 0.7;
      cpu = { t: 0, think: think, gen: null, plan: null, bih: ballInHand, placed: !ballInHand, pt: 0, stage: 'plan', disp: aim, hint: null, wob: Math.random() * 6, from: { x: bih.x, y: bih.y } };
      cpu.gen = aiPlan(ballInHand);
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
      var cols = ['#ffd23f', '#b6f24a', '#22e6ff', '#ff4fd8', '#ffffff', '#ff7a18'];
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
        shotTime += dt;
        if (shotTime > 30) { for (i = 0; i < 16; i++) { balls[i].vx = balls[i].vy = balls[i].wx = balls[i].wy = balls[i].wz = 0; balls[i].moving = false; } }
      }
      for (i = 0; i < 16; i++) { var b = balls[i]; if (b.sink && b.sink.t < 1) b.sink.t = Math.min(1, b.sink.t + dt / 0.3); }
      if (shot && !anyMoving() && !anySinking() && !anim.strike) resolveShot();
      updateCpu(dt);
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
    function resize() {
      if (destroyed) return;
      var rect = canvas.getBoundingClientRect();
      var cw = Math.max(60, rect.width || canvas.clientWidth || 600), ch = Math.max(40, rect.height || canvas.clientHeight || cw / ASPECT);
      dpr = Math.min(global.devicePixelRatio || 1, 2);
      // cap the backing store (~4.2 MP) so huge fullscreen/4K canvases stay cheap to composite at 120 Hz
      var MAXPX = 4.2e6; if (cw * ch * dpr * dpr > MAXPX) dpr = Math.max(1, Math.sqrt(MAXPX / (cw * ch)));
      var w2 = Math.round(cw * dpr), h2 = Math.round(ch * dpr);
      if (canvas.width !== w2 || canvas.height !== h2) { canvas.width = w2; canvas.height = h2; }
      if (w2 === bw && h2 === bh && staticCv) return;
      bw = w2; bh = h2;
      sc = Math.min(bw / OW, bh / OH);
      ox = (bw - OW * sc) / 2 + RAIL * sc; oy = (bh - OH * sc) / 2 + RAIL * sc;
      staticCv = mkCanvas(bw, bh);
      var sctx = staticCv.getContext('2d');
      sctx.setTransform(sc, 0, 0, sc, ox, oy);
      drawTable(sctx, sc);
      geom = buildBallGeom(R * sc);
      sprites = [];
      var sr = Math.ceil(R * sc * 1.9), ss = sr * 2;
      shadowCv = mkCanvas(ss, ss);
      var shx = shadowCv.getContext('2d'), sg = shx.createRadialGradient(sr, sr, 0, sr, sr, sr);
      sg.addColorStop(0, 'rgba(0,0,0,0.5)'); sg.addColorStop(0.42, 'rgba(0,0,0,0.32)'); sg.addColorStop(0.7, 'rgba(0,0,0,0.1)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
      shx.fillStyle = sg; shx.fillRect(0, 0, ss, ss);
      render();
    }
    function texFor(n) {
      var lv = TEX[n], need = geom.S * 2.2;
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
        if (showGuides()) drawGuides();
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
      return cue.on && !isCpu(turn) && (phase === 'aiming' || phase === 'pulling') && !anim.strike;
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
      ctx.fillStyle = '#1a1206'; ctx.font = '800 28px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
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
      if ((phase === 'ballInHand' || (phase === 'cpuThinking' && cpu && !cpu.placed)) && !cue.on) {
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
      if (cue.on || !(phase === 'ballInHand' || cpuPlacing)) return;
      var valid = cpuPlacing || validPlacement(bih.x, bih.y);
      var s = spriteFor(cue);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = valid ? 0.95 : 0.55;
      ctx.drawImage(s.cv, X(bih.x) - s.S / 2, Y(bih.y) - s.S / 2);
      ctx.restore();
      ctx.save();
      var pulse = reduced ? 0 : Math.sin(clock * 5) * 3;
      ctx.beginPath(); ctx.arc(bih.x, bih.y, R + 12 + pulse, 0, TAU);
      ctx.strokeStyle = valid ? 'rgba(182,242,74,0.95)' : 'rgba(255,90,90,0.95)'; ctx.lineWidth = 4;
      ctx.setLineDash([12, 8]); ctx.lineDashOffset = -clock * 30; ctx.stroke(); ctx.setLineDash([]);
      if (!cpuPlacing) {
        ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = '700 30px Arial, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(valid ? (cueMove === 'kitchen' ? 'Break from behind the line' : 'Ball in hand') : 'Blocked', bih.x, bih.y - R - 30);
      }
      ctx.restore();
    }

    function drawCueMoveFx() {
      if (!cueMove || isCpu(turn) || (phase !== 'aiming' && phase !== 'ballInHand')) return;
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
        ctx.strokeStyle = nearCue(pointer) ? 'rgba(182,242,74,0.95)' : 'rgba(182,242,74,0.5)'; ctx.lineWidth = 3;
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
        ctx.font = '900 ' + size.toFixed(0) + 'px "Arial Black", Arial, sans-serif';
        ctx.lineWidth = 9; ctx.strokeStyle = 'rgba(10,8,4,0.85)'; ctx.lineJoin = 'round';
        ctx.strokeText(tx.text, tx.x, tx.y - rise);
        ctx.fillStyle = tx.col; ctx.fillText(tx.text, tx.x, tx.y - rise);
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
      return pred;
    }
    function predict(angle, power, sp, full) {
      var bs = cloneBalls(balls), c0 = bs[0];
      var st = { ev: 0, cue: [], obj: null, objN: -1, objDone: !full, cueDone: false, objPot: -1, cuePot: -1, objCush: 0, len: 0, stop: null, truncated: false };
      // the cue ball's after-contact line is a short hint (direction + spin bend), not a full replay
      var maxEv = 1, cap = full ? 380 : 290;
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
      applyStrike(c0, angle, powerToSpeed(power), sp);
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
            if (st.objLen > 950) st.objDone = true;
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
      drawPath(P.cue, 'rgba(120,230,255,', lw * 1.1, 0.9, false);
      if (P.cuePot >= 0) { drawPotMark(P.cuePot, false); return; }
      if (P.stop) {
        ctx.beginPath(); ctx.arc(P.stop.x, P.stop.y, R, 0, TAU);
        ctx.setLineDash([6, 6]); ctx.strokeStyle = 'rgba(120,230,255,0.75)'; ctx.lineWidth = lw; ctx.stroke(); ctx.setLineDash([]);
      }
    }
    function drawPotMark(k, good) {
      var p = POCKETS[k];
      ctx.save(); woodClip(ctx);
      ctx.beginPath(); ctx.arc(p.x, p.y, p.cupR + 2, 0, TAU);
      ctx.strokeStyle = good ? 'rgba(99,227,154,0.95)' : 'rgba(255,90,90,0.95)'; ctx.lineWidth = 8; ctx.stroke();
      ctx.restore();
    }

    function drawGuides() {
      var dx = Math.cos(aim), dy = Math.sin(aim), r = rayCast(cue.x, cue.y, dx, dy);
      if (!isFinite(r.t)) return;
      var gx = cue.x + dx * r.t, gy = cue.y + dy * r.t, lw = 2.2 * dpr / sc;
      var illegal = r.ball && !legalTargetFor(r.ball.n);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.setLineDash([16, 12]);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = lw;
      ctx.beginPath(); ctx.moveTo(cue.x + dx * (R + 4), cue.y + dy * (R + 4)); ctx.lineTo(gx - dx * R, gy - dy * R); ctx.stroke();
      ctx.setLineDash([]);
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
          var L1 = gmode === 'pro' ? 60 + 220 * cos : 110 + 520 * cos;
          var og = ctx.createLinearGradient(b.x, b.y, b.x + nx * L1, b.y + ny * L1);
          og.addColorStop(0, 'rgba(255,255,255,0.95)'); og.addColorStop(1, 'rgba(255,255,255,0)');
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
            cg.addColorStop(0, 'rgba(120,230,255,0.85)'); cg.addColorStop(1, 'rgba(120,230,255,0)');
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
      if (!cue.on) return null;
      if (anim.strike) {
        var s = anim.strike, k = Math.min(1, s.t / s.dur);
        return { angle: s.angle, back: s.from * (1 - k * k) - 4 * k, alpha: 1 };
      }
      if (anim.follow) {
        var f = anim.follow, ft = f.t;
        var back = -Math.min(1, ft / 0.06) * 26;
        // follow the cue ball's start point, fading out
        return { angle: f.angle, back: back, alpha: Math.max(0, 1 - ft / 0.45), fx: f.x, fixed: true };
      }
      if (phase === 'aiming' && !isCpu(turn)) return { angle: aim, back: 0, alpha: 1 };
      if (phase === 'pulling') return { angle: aim, back: pullPower * 240, alpha: 1 };
      if (phase === 'cpuThinking' && cpu && cpu.placed) return { angle: cpu.disp, back: cpu.stage === 'pull' ? pullPower * 240 : 0, alpha: 1 };
      return null;
    }
    var cueSpr = null;
    function buildCueSprites() {
      var st = CUE_STYLES[cfg.cueStyle] || CUE_STYLES.neon, L = CUE_LEN, w0 = 20, w1 = 46, pad = 30;
      var cw = Math.ceil((L + pad * 2) * sc), ch = Math.ceil((w1 + pad * 2) * sc);
      var cv = mkCanvas(cw, ch), c2 = cv.getContext('2d');
      c2.setTransform(sc, 0, 0, sc, 0, ch / 2);
      paintCue(c2, pad, st, L, w0, w1);
      // soft shadow sprite: silhouette blurred with the canvas shadow (drawn off-canvas, shadow offset back in)
      var sv = mkCanvas(cw + Math.ceil(40 * sc), ch + Math.ceil(40 * sc)), s2 = sv.getContext('2d'), off = 10000;
      s2.shadowColor = 'rgba(0,0,0,1)'; s2.shadowBlur = Math.max(2, 22 * sc); s2.shadowOffsetX = off;
      s2.setTransform(sc, 0, 0, sc, Math.ceil(20 * sc) - off, sv.height / 2);
      s2.beginPath(); s2.moveTo(pad, -w0 / 2); s2.lineTo(pad + L, -w1 / 2); s2.lineTo(pad + L, w1 / 2); s2.lineTo(pad, w0 / 2); s2.closePath();
      s2.fillStyle = '#000'; s2.fill();
      cueSpr = { style: cfg.cueStyle, sc: sc, cv: cv, sh: sv, pad: pad, shPad: Math.ceil(20 * sc) };
    }
    function drawCue(info, shadowPass) {
      if (info.alpha <= 0) return;
      if (!cueSpr || cueSpr.style !== cfg.cueStyle || cueSpr.sc !== sc) buildCueSprites();
      var bx = info.fixed ? anim.follow.x : cue.x, by = info.fixed ? anim.follow.y : cue.y;
      var s0 = R + 7 + info.back;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (shadowPass) {
        ctx.globalAlpha = info.alpha * 0.42;
        ctx.translate(X(bx + 14), Y(by + 24)); ctx.rotate(info.angle + PI);
        ctx.drawImage(cueSpr.sh, (s0 - cueSpr.pad) * sc - cueSpr.shPad, -cueSpr.sh.height / 2);
      } else {
        ctx.globalAlpha = info.alpha;
        ctx.translate(X(bx), Y(by)); ctx.rotate(info.angle + PI);
        ctx.drawImage(cueSpr.cv, (s0 - cueSpr.pad) * sc, -cueSpr.cv.height / 2);
      }
      ctx.restore();
    }
    function paintCue(ctx, s0, st, L, w0, w1) {
      function wAt(s) { return w0 + (w1 - w0) * Math.pow(s / L, 0.85); }
      function band(a, b, fill) {
        var wa = wAt(a) / 2, wb = wAt(b) / 2;
        ctx.beginPath(); ctx.moveTo(s0 + a, -wa); ctx.lineTo(s0 + b, -wb); ctx.lineTo(s0 + b, wb); ctx.lineTo(s0 + a, wa); ctx.closePath();
        ctx.fillStyle = fill; ctx.fill();
      }
      function outline() {
        ctx.beginPath(); ctx.moveTo(s0 + 4, -w0 / 2);
        for (var s = 0; s <= L; s += 50) ctx.lineTo(s0 + s, -wAt(s) / 2);
        for (s = L; s >= 0; s -= 50) ctx.lineTo(s0 + s, wAt(s) / 2);
        ctx.lineTo(s0 + 4, w0 / 2); ctx.quadraticCurveTo(s0 - 2, 0, s0 + 4, -w0 / 2); ctx.closePath();
      }
      var J = L * 0.40, PT = L * 0.15, WA = L * 0.69, WB = L * 0.89, CAP = L * 0.025;
      if (st.glow) { ctx.save(); ctx.shadowColor = st.glow; ctx.shadowBlur = 26 * sc; outline(); ctx.fillStyle = 'rgba(0,0,0,0.01)'; ctx.fill(); ctx.restore(); }
      // butt: forearm gradient
      var bg = ctx.createLinearGradient(s0 + J, 0, s0 + L, 0);
      bg.addColorStop(0, st.butt[0]); bg.addColorStop(0.45, st.butt[1]); bg.addColorStop(1, st.butt[2]);
      band(J, L, bg);
      // maple shaft with faint grain
      var sg = ctx.createLinearGradient(s0, 0, s0 + J, 0);
      sg.addColorStop(0, st.shaft[0]); sg.addColorStop(1, st.shaft[1]);
      band(22, J, sg);
      ctx.strokeStyle = 'rgba(120,80,30,0.10)'; ctx.lineWidth = 1;
      for (var gq = -2; gq <= 2; gq++) { ctx.beginPath(); ctx.moveTo(s0 + 40, gq * 1.6); ctx.lineTo(s0 + J, gq * wAt(J) / 6); ctx.stroke(); }
      // four long inlaid points from the forearm into the joint, each with a veneer edge
      for (var q = -1; q <= 1; q += 2) {
        var wj = wAt(J) / 2, tipX = s0 + J + PT * 0.05;
        ctx.beginPath(); ctx.moveTo(s0 + J + PT, q * wAt(J + PT) / 2); ctx.lineTo(tipX - PT * 0.0 + PT * 0.0 + 2, q * wj * 0.15); ctx.lineTo(s0 + J + PT, q * wAt(J + PT) * 0.12); ctx.closePath();
        ctx.fillStyle = st.points; ctx.fill(); ctx.strokeStyle = st.ring; ctx.lineWidth = 1.4; ctx.stroke();
      }
      // linen wrap with a woven texture
      band(WA, WB, st.wrap);
      ctx.lineWidth = 1.6;
      for (var wv = WA + 6; wv < WB; wv += 11) {
        var ww = wAt(wv) / 2;
        ctx.strokeStyle = 'rgba(255,255,255,0.10)'; ctx.beginPath(); ctx.moveTo(s0 + wv, -ww); ctx.lineTo(s0 + wv + 6, ww); ctx.stroke();
        ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.moveTo(s0 + wv + 5, -ww); ctx.lineTo(s0 + wv + 11, ww); ctx.stroke();
      }
      // metal joint collar + trim rings
      var met = ctx.createLinearGradient(0, -w1 / 2, 0, w1 / 2);
      met.addColorStop(0, '#6f7378'); met.addColorStop(0.3, '#ffffff'); met.addColorStop(0.55, '#b9bec4'); met.addColorStop(1, '#3d4045');
      band(J - 16, J + 6, met);
      band(J + 6, J + 10, st.ring);
      band(WA - 10, WA, st.ring); band(WB, WB + 10, st.ring);
      band(L - CAP - 8, L - CAP, met);
      band(L - CAP, L, st.cap);
      // ivory ferrule + rounded chalked tip
      band(10, 26, '#f6f1e4');
      ctx.beginPath(); ctx.moveTo(s0 + 12, -wAt(12) / 2); ctx.lineTo(s0 + 4, -w0 / 2 + 0.5); ctx.quadraticCurveTo(s0 - 2, 0, s0 + 4, w0 / 2 - 0.5); ctx.lineTo(s0 + 12, wAt(12) / 2); ctx.closePath();
      ctx.fillStyle = '#3d74db'; ctx.fill();
      // round the stick: cylindrical light along the whole taper
      outline(); ctx.save(); ctx.clip();
      for (var sl = 0; sl < L; sl += 60) {
        var wv2 = wAt(sl + 30);
        var cyl = ctx.createLinearGradient(0, -wv2 / 2, 0, wv2 / 2);
        cyl.addColorStop(0, 'rgba(0,0,0,0.45)'); cyl.addColorStop(0.22, 'rgba(255,255,255,0.38)'); cyl.addColorStop(0.32, 'rgba(255,255,255,0.12)');
        cyl.addColorStop(0.7, 'rgba(0,0,0,0.10)'); cyl.addColorStop(1, 'rgba(0,0,0,0.55)');
        ctx.fillStyle = cyl; ctx.fillRect(s0 + sl, -wv2 / 2 - 1, 61, wv2 + 2);
      }
      ctx.restore();
      outline(); ctx.lineWidth = 1.4; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.stroke();
    }
    function drawCallFx() {
      if (phase !== 'callPocket') return;
      ctx.save();
      for (var i = 0; i < 6; i++) {
        var p = POCKETS[i], hot = i === hoverPocket, pulse = reduced ? 0.6 : 0.45 + 0.3 * Math.sin(clock * 4 + i);
        ctx.save(); woodClip(ctx);
        ctx.beginPath(); ctx.arc(p.x, p.y, p.cupR + 4, 0, TAU);
        ctx.strokeStyle = hot ? 'rgba(255,210,63,1)' : 'rgba(182,242,74,' + (pulse + 0.2).toFixed(3) + ')';
        ctx.lineWidth = hot ? 11 : 7; ctx.stroke();
        ctx.restore();
        if (hot) drawBadge(p, '8');
      }
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      rrect(ctx, W / 2 - 330, H / 2 - 50, 660, 100, 50); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = '700 44px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('Click a pocket for the 8-ball', W / 2, H / 2 + 2);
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
      var rect = canvas.getBoundingClientRect();
      var px = (e.clientX - rect.left) * (bw / (rect.width || 1)), py = (e.clientY - rect.top) * (bh / (rect.height || 1));
      return { x: (px - ox) / sc, y: (py - oy) / sc };
    }
    function humanTurn() { return !isCpu(turn) && phase !== 'gameOver'; }
    var lastPAng = null;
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
      lastPAng = null;
    }
    function pocketAt(p) {
      var best = -1, bd = 190;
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
        if (cueMove && nearCue(p)) { pickUpCue(); updateCursor(); return; }
        if (e.pointerType !== 'mouse' && hyp(p.x - cue.x, p.y - cue.y) > R * 5) { touchAim = true; setAimTo(p); return; }
        pull = { x: p.x, y: p.y, id: e.pointerId };
        pullPower = 0; phase = 'pulling';
        emitState(); emit('power', { power: 0 });
      } else if (phase === 'ballInHand') {
        bih.drag = true; clampBih(p.x, p.y);
      } else if (phase === 'callPocket') {
        hoverPocket = pocketAt(p);
      }
      updateCursor();
    }
    function onMove(e) {
      var p = toTable(e); pointer.x = p.x; pointer.y = p.y;
      if (!humanTurn()) { updateCursor(); return; }
      if (phase === 'aiming') { if (e.pointerType === 'mouse' || touchAim) setAimTo(p, e.shiftKey); }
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
      if (touchAim) { touchAim = false; return; }
      if (!humanTurn()) return;
      if (phase === 'pulling') {
        if (pullPower >= 0.02) strike(pullPower, aim, spin, false);
        else { phase = 'aiming'; pull = null; pullPower = 0; emitState(); }
      } else if (phase === 'ballInHand') {
        if (bih.drag || e.pointerType === 'mouse') { clampBih(p.x, p.y); tryPlace(bih.x, bih.y); }
        bih.drag = false;
      } else if (phase === 'callPocket') {
        var k = pocketAt(p); if (k >= 0) doCallPocket(k);
      }
      updateCursor();
    }
    function onCancel() {
      touchAim = false; bih.drag = false;
      if (phase === 'pulling') { phase = 'aiming'; pull = null; pullPower = 0; emitState(); }
    }
    function onLeave() { pointer.inside = false; }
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
    var ro = null;
    if (global.ResizeObserver) { ro = new ResizeObserver(function () { resize(); }); ro.observe(canvas); }
    global.addEventListener('resize', resize);

    /* ---------- public API ---------- */
    var api = {
      on: on, off: off,
      newGame: function (o) { newGame(o); return api; },
      setCueStyle: function (s) { if (CUE_STYLES[s]) { cfg.cueStyle = s; emitState(); } return api; },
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
      callPocket: function (k) { return doCallPocket(k); },
      resize: function () { resize(); return api; },
      getState: snapshot,
      destroy: function () {
        destroyed = true; global.cancelAnimationFrame(raf);
        canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('pointercancel', onCancel);
        canvas.removeEventListener('pointerleave', onLeave); canvas.removeEventListener('wheel', onWheel);
        global.removeEventListener('keydown', onKey); global.removeEventListener('resize', resize);
        if (ro) ro.disconnect();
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
      toScreen: function (x, y) { var r = canvas.getBoundingClientRect(); return { x: r.left + X(x) * r.width / bw, y: r.top + Y(y) * r.height / bh }; },
      render: render,
      roll: function (n, x, y, vx, vy) {
        var b = balls[n]; b.x = x; b.y = y; resetBall(b); b.vx = vx; b.vy = vy; b.moving = true;
        for (var i = 0; i < 16; i++) { balls[i].px = balls[i].x; balls[i].py = balls[i].y; }
        shot = newRecord(turn); shot.ctx = shotContext(turn); shot.sink = makeRecorder(shot, mainSink); shotTime = 0; acc = 0; phase = 'moving';
      },
      pastMouth: function (k, x, y) { return pastMouth(POCKETS[k], x, y); },
      stats: function () { return stats; },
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
    CUE_STYLES: Object.keys(CUE_STYLES),
    ballColor: ballColor,
    createGame: createGame,
    _debug: { last: null }
  };
  global.CornerPocket = CornerPocket;
})(typeof window !== 'undefined' ? window : this);
