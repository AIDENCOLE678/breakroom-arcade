/*! Corner Pocket physics + rules core. Runs unchanged in the browser (window.CornerPocketPhysics) and in Node (require).
    The server is authoritative for online matches, so everything here must stay deterministic: only + - * / and sqrt inside
    the stepper, and strike velocities are rounded so tiny differences in Math.sin/cos/pow between browsers cannot leak in. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CornerPocketPhysics = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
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

  function groupOf(n) { return n > 0 && n < 8 ? 'solids' : (n > 8 ? 'stripes' : null); }
  function groupBalls(g) { return g === 'solids' ? [1, 2, 3, 4, 5, 6, 7] : [9, 10, 11, 12, 13, 14, 15]; }

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function hyp(x, y) { return Math.sqrt(x * x + y * y); }
  // mul: the cue's power stat (see statsToPhysics); 1 = house cue
  function powerToSpeed(p, mul) { return MIN_SPEED + (MAX_SPEED * (mul || 1) - MIN_SPEED) * Math.pow(clamp(p, 0, 1), POW_EXP); }
  function speedToPower(v, mul) { return Math.pow(clamp((v - MIN_SPEED) / (MAX_SPEED * (mul || 1) - MIN_SPEED), 0, 1), 1 / POW_EXP); }
  function gauss(rnd) { rnd = rnd || Math.random; var u = 1 - rnd(), v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v); }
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

  // velocities are rounded so every browser and the server start the shot from bit-identical numbers
  function q4(v) { return Math.round(v * 1e4) / 1e4; }
  function applyStrike(cue, angle, speed, spin, spinMul) {
    var dx = Math.cos(angle), dy = Math.sin(angle), sm = spinMul || 1;
    var sx = (spin ? spin.x : 0) * sm, sy = (spin ? spin.y : 0) * sm;
    cue.vx = q4(dx * speed); cue.vy = q4(dy * speed);
    var f = sy * (sy < 0 ? 0.85 : 1.1);
    cue.wx = q4(f * cue.vy / R); cue.wy = q4(-f * cue.vx / R);
    cue.wz = q4(-0.75 * sx * speed / R);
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
    for (var v = 0; v <= MAX_SPEED * 1.2 + DIST_STEP; v += DIST_STEP) {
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
  /* Cue stats -> physics. Every cue has four stats, 0 to 10.            */
  /* ------------------------------------------------------------------ */
  function statsToPhysics(st) {
    st = st || {};
    function v(k, d) { var n = Number(st[k]); return isFinite(n) ? clamp(n, 0, 10) : d; }
    return {
      power: 0.88 + 0.024 * v('power', 5),    // top speed: 0.88x to 1.12x, 5 = house cue
      spin: 0.70 + 0.06 * v('spin', 5),       // spin transfer: 0.70x to 1.30x
      aim: 0.55 + 0.09 * v('aim', 5),         // guide line length: 0.55x to 1.45x
      time: Math.round(v('time', 0))          // extra seconds on the shot clock
    };
  }

  /* ------------------------------------------------------------------ */
  /* Racking and spotting (rnd: function returning 0..1)                 */
  /* ------------------------------------------------------------------ */
  // mulberry32: small seeded generator for racks and server bots
  function rng(seed) {
    var a = seed >>> 0;
    return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function shuffle(a, rnd) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function restBall(b) { b.on = true; b.vx = b.vy = b.wx = b.wy = b.wz = 0; b.moving = false; b.sink = null; }
  function placeRack(balls, order, rows, rnd) {
    var gap = 0.12, k = 0;
    for (var row = 0; row < rows.length; row++) for (var j = 0; j < rows[row]; j++) {
      var b = balls[order[k++]]; restBall(b);
      b.x = q4(FOOT.x + row * (D + gap) * 0.8660254 + (rnd() - 0.5) * 0.08);
      b.y = q4(FOOT.y + (j - (rows[row] - 1) / 2) * (D + gap) + (rnd() - 0.5) * 0.08);
    }
    restBall(balls[0]); balls[0].x = HEAD.x; balls[0].y = HEAD.y;
  }
  function rack8(balls, rnd) {
    rnd = rnd || Math.random;
    var solids = shuffle([1, 2, 3, 4, 5, 6, 7], rnd), stripes = shuffle([9, 10, 11, 12, 13, 14, 15], rnd), order = new Array(15);
    order[4] = 8;
    var sFirst = rnd() < 0.5;
    order[10] = sFirst ? solids.pop() : stripes.pop();
    order[14] = sFirst ? stripes.pop() : solids.pop();
    var rest = shuffle(solids.concat(stripes), rnd);
    for (var i = 0; i < 15; i++) if (order[i] === undefined) order[i] = rest.pop();
    placeRack(balls, order, [1, 2, 3, 4, 5], rnd);
  }
  // 9-ball: diamond of nine, 1 at the apex on the foot spot, 9 in the middle
  function rack9(balls, rnd) {
    rnd = rnd || Math.random;
    var mid = shuffle([2, 3, 4, 5, 6, 7, 8], rnd);
    placeRack(balls, [1, mid.pop(), mid.pop(), mid.pop(), 9, mid.pop(), mid.pop(), mid.pop(), mid.pop()], [1, 2, 3, 2, 1], rnd);
    for (var n = 10; n <= 15; n++) { restBall(balls[n]); balls[n].on = false; balls[n].x = -999; balls[n].y = -999; }
  }
  function spotFree(balls, x, y, skip) {
    for (var i = 0; i < 16; i++) { var b = balls[i]; if (!b.on || b === skip) continue; if (hyp(b.x - x, b.y - y) < D + 0.5) return false; }
    return x >= R && x <= W - R && y >= R && y <= H - R;
  }
  function freeSpotNear(balls, x, y, skip) {
    if (spotFree(balls, x, y, skip)) return { x: x, y: y };
    for (var r = 10; r < 1200; r += 10) for (var a = 0; a < TAU; a += 0.3) {
      var px = x + Math.cos(a) * r, py = y + Math.sin(a) * r; if (spotFree(balls, px, py, skip)) return { x: q4(px), y: q4(py) };
    }
    return { x: x, y: y };
  }
  // put a potted 8 (or 9) back on the foot spot, or as close behind it as it fits
  function respot(balls, n) {
    var b = balls[n], x = FOOT.x;
    while (x < W - R && !spotFree(balls, x, FOOT.y, b)) x += 2;
    if (!spotFree(balls, x, FOOT.y, b)) { x = FOOT.x; while (x > R && !spotFree(balls, x, FOOT.y, b)) x -= 2; }
    b.x = x; b.y = FOOT.y; restBall(b);
  }
  function lowestOn(balls) { for (var i = 1; i <= 15; i++) if (balls[i].on) return i; return 0; }
  function cloneBalls(src) {
    return src.map(function (b) { return { n: b.n, x: b.x, y: b.y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, on: b.on, moving: false, sink: null }; });
  }

  return {
    PI: PI, TAU: TAU, DEG: DEG, W: W, H: H, R: R, D: D, CUSH: CUSH, WOOD: WOOD, RAIL: RAIL, OW: OW, OH: OH, ASPECT: ASPECT, KN: KN,
    MIN_SPEED: MIN_SPEED, MAX_SPEED: MAX_SPEED, H_STEP: H_STEP, PULL_MAX: PULL_MAX, CUE_LEN: CUE_LEN, HEAD: HEAD, FOOT: FOOT,
    POCKET_NAMES: POCKET_NAMES, CUSHIONS: CUSHIONS, CAPS: CAPS, POCKETS: POCKETS,
    groupOf: groupOf, groupBalls: groupBalls, clamp: clamp, hyp: hyp, powerToSpeed: powerToSpeed, speedToPower: speedToPower,
    gauss: gauss, angDiff: angDiff, prng: prng, rng: rng, shuffle: shuffle, pastMouth: pastMouth,
    newBall: newBall, restBall: restBall, rotateBall: rotateBall, stepWorld: stepWorld, applyStrike: applyStrike, statsToPhysics: statsToPhysics,
    newRecord: newRecord, makeRecorder: makeRecorder, distFor: distFor, speedForDist: speedForDist, vNeeded: vNeeded,
    segDist2: segDist2, segSegDist: segSegDist, capsClear: capsClear, ballsClear: ballsClear, judge: judge, judge9: judge9,
    rack8: rack8, rack9: rack9, spotFree: spotFree, freeSpotNear: freeSpotNear, respot: respot, lowestOn: lowestOn, cloneBalls: cloneBalls
  };
});
