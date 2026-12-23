/*! Corner Pocket match core: a headless, authoritative rack of 8-ball or 9-ball.
    The server owns one of these per online match. A client only ever sends intent (angle, power, spin, cue ball spot, pocket);
    the core simulates the shot, applies the rules and returns the next state. Mirrors the rule flow in engine.js. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./physics.js'));
  else root.CornerPocketMatch = factory(root.CornerPocketPhysics);
})(typeof self !== 'undefined' ? self : this, function (P) {
  'use strict';
  var MAX_STEPS = 480 * 30, SINK_SEC = 0.3;

  function num(v) { return typeof v === 'number' && isFinite(v); }
  function q(v) { return Math.round(v * 1e4) / 1e4; }
  function newTally() { return { shots: 0, pots: 0, fouls: 0, bestRun: 0, banks: 0, combos: 0, breakPots: 0, timeouts: 0 }; }

  /* opts: { game, seed, breaker, stats: [cueStats, cueStats] } */
  function Match(opts) {
    opts = opts || {};
    this.game = opts.game === '9ball' ? '9ball' : '8ball';
    this.rnd = P.rng(opts.seed === undefined ? Math.floor(Math.random() * 4294967296) : opts.seed);
    this.phys = [0, 1].map(function (i) { return P.statsToPhysics(opts.stats && opts.stats[i]); });
    this.balls = []; for (var i = 0; i <= 15; i++) this.balls.push(P.newBall(i));
    this.turn = opts.breaker === 1 ? 1 : 0;
    this.shotNo = 0;                 // counts every state change a client must follow (shots and timeouts)
    this.isBreak = true; this.tableOpen = true; this.groups = [null, null];
    this.cueMove = 'kitchen';        // null | 'kitchen' | 'anywhere'
    this.potOrder = []; this.potsBy = [[], []]; this.run = 0;
    this.winner = null; this.endCode = null;
    this.tally = [newTally(), newTally()];
    this._rack();
  }
  var M = Match.prototype;

  M._rack = function () { if (this.game === '9ball') P.rack9(this.balls, this.rnd); else P.rack8(this.balls, this.rnd); this.potOrder = []; this.potsBy = [[], []]; };
  M._left = function (g) { var b = this.balls; return g ? P.groupBalls(g).filter(function (n) { return b[n].on; }) : []; };
  M.onEight = function (s) { return this.game === '8ball' && !this.isBreak && !!this.groups[s] && this._left(this.groups[s]).length === 0 && this.balls[8].on; };
  M.context = function (s, pocket) {
    return { isBreak: this.isBreak, tableOpen: this.tableOpen, group: this.groups[s], onEight: this.onEight(s), calledPocket: pocket === undefined ? null : pocket,
      groupLeft: this._left(this.groups[s]), game: this.game, lowest: P.lowestOn(this.balls) };
  };
  M.ballList = function () { return this.balls.map(function (b) { return [b.n, q(b.x), q(b.y), b.on ? 1 : 0]; }); };
  /* everything a client needs to draw and resume the rack */
  M.view = function () {
    return { game: this.game, shotNo: this.shotNo, turn: this.turn, isBreak: this.isBreak, tableOpen: this.tableOpen, groups: this.groups.slice(),
      cueMove: this.cueMove, onEight: [this.onEight(0), this.onEight(1)], balls: this.ballList(), potOrder: this.potOrder.slice(),
      potsBy: [this.potsBy[0].slice(), this.potsBy[1].slice()], run: this.run, winner: this.winner, endCode: this.endCode };
  };
  /* state for CornerPocketAI.plan */
  M.aiContext = function (difficulty, rnd) {
    var cue = this.balls[0];
    return { game: this.game, balls: this.balls, turn: this.turn, groups: this.groups, tableOpen: this.tableOpen, isBreak: this.isBreak,
      difficulty: difficulty, ballInHand: this.cueMove === 'anywhere' || !cue.on, mul: this.phys[this.turn].power, rnd: rnd };
  };

  M._begin = function (seat, inHand) {
    if (seat !== this.turn || inHand) this.run = 0;
    this.turn = seat;
    this.cueMove = this.isBreak ? 'kitchen' : (inHand ? 'anywhere' : null);
    if (!this.balls[0].on) {         // scratched: rest the cue ball on a free spot so there is always a legal default
      var f = P.freeSpotNear(this.balls, P.HEAD.x, P.HEAD.y, this.balls[0]);
      P.restBall(this.balls[0]); this.balls[0].x = f.x; this.balls[0].y = f.y;
    }
  };
  M._finish = function (w, code) { this.winner = w; this.endCode = code; };

  /* shot: { angle, power, spin: {x, y}, cue?: {x, y}, pocket? }  ->  { ok, error } or the full result */
  M.shoot = function (seat, shot) {
    if (this.winner !== null) return { ok: false, error: 'over' };
    if (seat !== this.turn) return { ok: false, error: 'not-your-turn' };
    if (!shot || !num(shot.angle) || !num(shot.power) || Math.abs(shot.angle) > 1e4) return { ok: false, error: 'bad-shot' };
    if (shot.power < 0.01 || shot.power > 1) return { ok: false, error: 'bad-power' };
    var sx = shot.spin && num(shot.spin.x) ? shot.spin.x : 0, sy = shot.spin && num(shot.spin.y) ? shot.spin.y : 0, sl = P.hyp(sx, sy);
    if (sl > 1) { sx /= sl; sy /= sl; }
    var cue = this.balls[0], i;
    if (shot.cue && this.cueMove) {
      if (!num(shot.cue.x) || !num(shot.cue.y)) return { ok: false, error: 'bad-cue-spot' };
      if (this.cueMove === 'kitchen' && shot.cue.x > P.HEAD.x + 0.01) return { ok: false, error: 'bad-cue-spot' };
      if (!P.spotFree(this.balls, shot.cue.x, shot.cue.y, cue)) return { ok: false, error: 'bad-cue-spot' };
    }
    var needPocket = this.onEight(seat), pocket = null;
    if (needPocket) {
      if (!num(shot.pocket) || shot.pocket < 0 || shot.pocket > 5 || shot.pocket % 1) return { ok: false, error: 'call-pocket' };
      pocket = shot.pocket;
    }
    if (shot.cue && this.cueMove) { cue.x = q(shot.cue.x); cue.y = q(shot.cue.y); }

    var cx = this.context(seat, pocket), rec = P.newRecord(seat), ph = this.phys[seat], start = this.ballList(), balls = this.balls;
    for (i = 0; i < 16; i++) { balls[i].sink = null; balls[i].x = q(balls[i].x); balls[i].y = q(balls[i].y); }
    P.applyStrike(cue, shot.angle, P.powerToSpeed(shot.power, ph.power), { x: sx, y: sy }, ph.spin);
    var strike = [cue.vx, cue.vy, cue.wx, cue.wy, cue.wz], sink = P.makeRecorder(rec, null), steps = 0, lastPot = 0, pots = 0;
    while (steps < MAX_STEPS && P.stepWorld(balls, P.H_STEP, sink, false)) {
      steps++;
      if (rec.pots.length !== pots) { pots = rec.pots.length; lastPot = steps; }
    }
    for (i = 0; i < 16; i++) { var b = balls[i]; b.vx = b.vy = b.wx = b.wy = b.wz = 0; b.moving = false; b.sink = null; }

    this.shotNo++;
    var out = this._resolve(seat, rec, cx);
    return {
      ok: true, by: seat, shotNo: this.shotNo,
      shot: { angle: shot.angle, power: shot.power, spin: { x: sx, y: sy }, pocket: pocket },
      strike: strike, start: start, steps: steps,
      seconds: Math.max(steps * P.H_STEP, lastPot * P.H_STEP + SINK_SEC),
      potted: rec.potted.slice(), scratch: rec.scratch, outcome: out, next: this.view()
    };
  };

  M._resolve = function (p, rec, cx) {
    var o = 1 - p, self = this, t = this.tally[p], nine = this.game === '9ball', res = P.judge(rec, cx);
    var obj = rec.potted.filter(function (n) { return nine || n !== 8; });
    t.shots++;
    rec.potted.forEach(function (n) { self.potOrder.push(n); if (nine) self.potsBy[p].push(n); });
    function unpot(n) {
      P.respot(self.balls, n);
      self.potOrder = self.potOrder.filter(function (k) { return k !== n; });
      self.potsBy = self.potsBy.map(function (l) { return l.filter(function (k) { return k !== n; }); });
    }
    function credit(list) {
      t.pots += list.length;
      if (cx.isBreak) { t.breakPots += list.length; return; }
      list.forEach(function (n) { if ((rec.cush[n] || 0) > 0) t.banks++; else if (rec.cueTouched.indexOf(n) < 0) t.combos++; });
    }
    function run(k) { self.run += k; t.bestRun = Math.max(t.bestRun, self.run); }
    function foul(code) { t.fouls++; self._begin(o, true); return { kind: 'foul', code: code, by: p }; }

    if (nine) {
      this.isBreak = false;
      if (res.nine === 'win') { credit(obj); run(obj.length); this._finish(p, cx.isBreak ? 'nine-break' : 'nine'); return { kind: 'win', code: this.endCode, by: p }; }
      if (res.respot9) unpot(9);
      if (res.foul) return foul(res.foul);
      if (res.cont) { credit(obj); if (this.turn !== p) this.run = 0; run(obj.length); this._begin(p, false); return { kind: 'pot', by: p }; }
      this._begin(o, false); return { kind: 'miss', by: p };
    }
    if (cx.isBreak) {
      if (res.respot8) unpot(8);
      if (res.illegalBreak) { t.fouls++; this._rack(); this.isBreak = true; this.tableOpen = true; this.groups = [null, null]; this._begin(o, false); return { kind: 'foul', code: 'illegal-break', by: p, rerack: true }; }
      this.isBreak = false;
      if (res.foul) return foul(res.foul);
      if (res.cont) { credit(obj); this._begin(p, false); return { kind: 'pot', by: p }; }
      this._begin(o, false); return { kind: 'miss', by: p };
    }
    if (res.eight) {
      if (res.eight === 'win') { credit([8]); run(1); } else t.fouls++;
      this._finish(res.eight === 'win' ? p : o, res.eight);
      return { kind: res.eight === 'win' ? 'win' : 'loss', code: res.eight, by: p };
    }
    if (res.foul) return foul(res.foul);
    if (res.assign) { this.groups[p] = res.assign; this.groups[o] = res.assign === 'solids' ? 'stripes' : 'solids'; this.tableOpen = false; }
    if (res.cont) {
      var mine = obj.filter(function (n) { return P.groupOf(n) === self.groups[p]; });
      credit(mine); run(mine.length); this._begin(p, false);
      return { kind: 'pot', by: p, assign: res.assign || undefined };
    }
    this._begin(o, false); return { kind: 'miss', by: p };
  };

  /* the shot clock ran out: ball in hand to the opponent, or the break passes over */
  M.timeout = function (seat) {
    if (this.winner !== null || seat !== this.turn) return { ok: false, error: 'not-your-turn' };
    this.tally[seat].timeouts++; this.tally[seat].fouls++; this.shotNo++;
    this._begin(1 - seat, !this.isBreak);
    return { ok: true, by: seat, shotNo: this.shotNo, outcome: { kind: 'foul', code: 'timeout', by: seat }, next: this.view() };
  };
  M.forfeit = function (seat, code) {
    if (this.winner !== null) return { ok: false, error: 'over' };
    this.shotNo++; this._finish(1 - seat, code || 'forfeit');
    return { ok: true, by: seat, shotNo: this.shotNo, outcome: { kind: 'loss', code: this.endCode, by: seat }, next: this.view() };
  };

  return { create: function (o) { return new Match(o); }, Match: Match };
});
