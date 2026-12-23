/*! Corner Pocket AI: shot planning for computer opponents. Shared by the browser game and the server's house players.
    plan(ctx) is a generator: it yields between simulations so callers can spread the work over frames or event-loop ticks. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./physics.js'));
  else root.CornerPocketAI = factory(root.CornerPocketPhysics);
})(typeof self !== 'undefined' ? self : this, function (P) {
  'use strict';
  var W = P.W, H = P.H, R = P.R, D = P.D, TAU = P.TAU, DEG = P.DEG, HEAD = P.HEAD, FOOT = P.FOOT, POCKETS = P.POCKETS;
  var hyp = P.hyp, clamp = P.clamp, cloneBalls = P.cloneBalls, ballsClear = P.ballsClear, capsClear = P.capsClear, vNeeded = P.vNeeded;

  /* aim: random aiming error (radians, 1 sigma), pow: power error, sims: shots simulated, think: position play depth */
  var LEVELS = {
    easy:   { aim: 1.5 * DEG, pow: 0.12, sims: 0, breakPow: 0.86, top: 3 },
    medium: { aim: 0.55 * DEG, pow: 0.06, sims: 5, breakPow: 0.95, top: 1 },
    hard:   { aim: 0.16 * DEG, pow: 0.03, sims: 10, breakPow: 1, top: 1, deep: true },
    // house players on the coin tables
    bot1:   { aim: 1.7 * DEG, pow: 0.13, sims: 0, breakPow: 0.82, top: 3 },
    bot2:   { aim: 1.1 * DEG, pow: 0.09, sims: 3, breakPow: 0.88, top: 2 },
    bot3:   { aim: 0.75 * DEG, pow: 0.07, sims: 5, breakPow: 0.93, top: 1 },
    bot4:   { aim: 0.48 * DEG, pow: 0.05, sims: 6, breakPow: 0.96, top: 1 },
    bot5:   { aim: 0.30 * DEG, pow: 0.04, sims: 8, breakPow: 1, top: 1, deep: true },
    bot6:   { aim: 0.19 * DEG, pow: 0.03, sims: 10, breakPow: 1, top: 1, deep: true }
  };

  /* ctx = { game, balls, turn, groups, tableOpen, isBreak, difficulty, ballInHand, aim?, mul? (cue power), rnd?, onHint? } */
  function makePlanner(ctx) {
    var rnd = ctx.rnd || Math.random, mul = ctx.mul || 1, balls = ctx.balls, groups = ctx.groups, tableOpen = ctx.tableOpen, turn = ctx.turn;
    var L = LEVELS[ctx.difficulty] || LEVELS.medium, MAXV = P.MAX_SPEED * mul;
    function hint(a) { if (ctx.onHint) ctx.onHint(a); }
    function nine() { return ctx.game === '9ball'; }
    function groupLeft(g) { return g ? P.groupBalls(g).filter(function (n) { return balls[n].on; }) : []; }
    function onEight(i) { return !nine() && !ctx.isBreak && !!groups[i] && groupLeft(groups[i]).length === 0 && balls[8].on; }
    function shotContext(pl) {
      return { isBreak: ctx.isBreak, tableOpen: tableOpen, group: groups[pl], onEight: onEight(pl), calledPocket: null, groupLeft: groupLeft(groups[pl]),
        game: ctx.game, lowest: P.lowestOn(balls) };
    }
    function simulate(base, angle, speed, sp) {
      var bs = cloneBalls(base), rec = P.newRecord(turn), sink = P.makeRecorder(rec, null);
      P.applyStrike(bs[0], angle, speed, sp);
      for (var s = 0; s < 480 * 16; s++) if (!P.stepWorld(bs, P.H_STEP, sink, false)) break;
      return { rec: rec, balls: bs };
    }
    function targetsFor(bs, pl, tOpen, grp) {
      var out = [], i;
      if (nine()) { var lo = P.lowestOn(bs); return lo ? [lo] : []; }
      if (tOpen || !grp) { for (i = 1; i <= 15; i++) if (i !== 8 && bs[i].on) out.push(i); }
      else P.groupBalls(grp).forEach(function (n) { if (bs[n].on) out.push(n); });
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
            if (v0 > MAXV * 0.97) return;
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
    function simOutcome(rec, cx) { return P.judge(rec, cx); }

    function* plan(ballInHand) {
      var me = turn;
      var base = cloneBalls(balls);
      var cx = shotContext(me), spots = null;
      var plan = { place: null, angle: ctx.aim || 0, power: 0.5, spin: { x: 0, y: 0 }, pocket: null, kind: 'pot' };
      if (ballInHand) {
        base[0].on = false;
        var targets0 = targetsFor(base, me, tableOpen, groups[me]);
        spots = [];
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
        if (L.sims === 0 && spots.length > 3) pick = spots[Math.floor(rnd() * Math.min(8, spots.length))];
        if (!pick) { var fp = P.freeSpotNear(base, HEAD.x, HEAD.y, base[0]); pick = { x: fp.x, y: fp.y }; }
        plan.place = { x: pick.x, y: pick.y };
        base[0].on = true; base[0].x = pick.x; base[0].y = pick.y;
        yield 0;
      }
      if (cx.isBreak) {
        var apex = null, bx = Infinity;
        for (var i = 1; i < 16; i++) if (base[i].on && base[i].x < bx) { bx = base[i].x; apex = base[i]; }
        var ay = apex ? apex.y + (rnd() - 0.5) * R * 0.25 : FOOT.y;
        plan.angle = Math.atan2(ay - base[0].y, (apex ? apex.x : FOOT.x) - base[0].x);
        plan.power = L.breakPow; plan.kind = 'break';
        hint(plan.angle);
        return plan;
      }
      var targets = targetsFor(base, me, tableOpen, groups[me]);
      var chosen = null, legal = null, shots = [];
      // with ball in hand, a spot whose every pot scratches is no good: try the next few spots before settling
      var tries = L.sims && spots ? Math.min(5, spots.length) : 1;
      for (var tr = 0; tr < Math.max(1, tries) && !chosen; tr++) {
        if (tr > 0) { var alt = spots[Math.floor(tr * spots.length / tries)]; base[0].x = alt.x; base[0].y = alt.y; plan.place = { x: alt.x, y: alt.y }; }
        shots = findShots(base, targets);
        yield 0;
        chosen = yield* pickShot();
      }
      if (!chosen && legal) { chosen = legal; if (legal.place) { plan.place = legal.place; base[0].x = legal.place.x; base[0].y = legal.place.y; } }
      if (!chosen && shots.length && L.sims === 0) chosen = shots[0];
      if (!chosen) chosen = yield* legalFallback(base, me, targets);
      plan.angle = chosen.angle + P.gauss(rnd) * L.aim;
      plan.power = clamp(P.speedToPower(chosen.speed, mul) * (1 + P.gauss(rnd) * L.pow), 0.05, 1);
      plan.spin = chosen.spin || { x: 0, y: 0 };
      plan.pocket = chosen.pocket !== undefined ? chosen.pocket : null;
      plan.kind = chosen.safety ? 'safety' : 'pot';
      return plan;

      function* pickShot() {
        var chosen = null;
        if (L.sims === 0) {
          if (shots.length) chosen = shots[Math.floor(rnd() * Math.min(L.top, shots.length))];
        } else {
          var bestS = -Infinity;
          for (var si = 0; si < Math.min(L.sims, shots.length); si++) {
            var sh = shots[si]; hint(sh.angle);
            var spins = L.deep && si < 5 ? [{ x: 0, y: 0 }, { x: 0, y: -0.45 }, { x: 0, y: 0.4 }] : [{ x: 0, y: 0 }];
            var mults = L.deep ? [1, 1.35] : [1.12];
            for (var a = 0; a < spins.length; a++) for (var b2 = 0; b2 < mults.length; b2++) {
              var spd = Math.min(MAXV, sh.speed * mults[b2]);
              var ccx = shotContext(me); ccx.calledPocket = sh.pocket;
              var r = simulate(base, sh.angle, spd, spins[a]);
              yield 1;
              var oc = simOutcome(r.rec, ccx);
              var good = oc.eight === 'win' || (!oc.eight && !oc.foul && oc.cont);
              if (!good) {
                if (!legal && !oc.foul && !oc.eight) legal = { n: sh.n, pocket: sh.pocket, angle: sh.angle, speed: spd, spin: spins[a], place: plan.place ? { x: base[0].x, y: base[0].y } : null };
                continue;
              }
              var s2 = sh.score + 1;
              if (oc.eight === 'win') s2 += 5;
              else if (L.deep) {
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
              if (s2 > bestS) { bestS = s2; chosen = { n: sh.n, pocket: sh.pocket, angle: sh.angle, speed: spd, spin: spins[a] }; hint(sh.angle); }
            }
          }
          if (!chosen && L.deep) chosen = yield* safety(base, me, targets);
        }
        return chosen;
      }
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
          hint(ang);
          var r = simulate(base, ang, P.powerToSpeed(pows[pi]) + d * 0.6, { x: 0, y: 0 });
          yield 1;
          var cx = shotContext(me), oc = simOutcome(r.rec, cx);
          if (oc.foul || oc.eight) continue;
          var og = groups[opp];
          var s = -bestScore(r.balls, targetsFor(r.balls, opp, !og, og)) + (oc.cont ? 1 : 0);
          if (s > bestS) { bestS = s; best = { angle: ang, speed: P.powerToSpeed(pows[pi]) + d * 0.6, safety: true, spin: { x: 0, y: 0 } }; }
        }
      }
      return best;
    }
    // nothing pots cleanly: search simple hits for one that is at least legal, then hit the nearest ball and hope
    function* legalFallback(base, me, targets) {
      var first = fallback(base, targets);
      if (L.sims === 0) return first;
      var offs = [0, 0.35, -0.35, 0.7, -0.7, 0.9, -0.9], sp = [1, 0.6, 1.5];
      for (var i = 0; i < offs.length; i++) for (var j = 0; j < sp.length; j++) {
        var ang = first.angle + Math.asin(clamp(offs[i] * D / Math.max(first.dist || D, D), -0.9, 0.9)), v = clamp(first.speed * sp[j], 900, MAXV * 0.9);
        var r = simulate(base, ang, v, { x: 0, y: 0 }); yield 1;
        var oc = simOutcome(r.rec, shotContext(me));
        if (!oc.foul && !oc.eight) return { angle: ang, speed: v, spin: { x: 0, y: 0 }, safety: true };
      }
      return first;
    }
    function fallback(base, targets) {
      var C = base[0], best = null, bd = Infinity;
      targets.forEach(function (n) {
        var O = base[n], d = hyp(O.x - C.x, O.y - C.y), clear = ballsClear(base, C.x, C.y, O.x, O.y, 0, n, D - 2);
        var s = d + (clear ? 0 : 5000);
        if (s < bd) { bd = s; best = { angle: Math.atan2(O.y - C.y, O.x - C.x), speed: Math.min(MAXV * 0.6, vNeeded(d + 900, 0)), spin: { x: 0, y: 0 }, dist: d }; }
      });
      return best || { angle: rnd() * TAU, speed: 3000, spin: { x: 0, y: 0 } };
    }

    return plan;
  }

  function plan(ctx) { return makePlanner(ctx)(!!ctx.ballInHand); }
  /* run a whole plan in one go (tests, or small tables) */
  function planSync(ctx) { var g = plan(ctx), r; do { r = g.next(); } while (!r.done); return r.value; }

  return { LEVELS: LEVELS, plan: plan, planSync: planSync };
});
