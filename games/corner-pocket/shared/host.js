/*! Corner Pocket match host: runs one match between two seats (people or house players).
    Transport-agnostic: the server plugs sockets in, guest mode plugs the local screen in. Owns the clock, turn order, bots and results. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./physics.js'), require('./match.js'), require('./ai.js'), require('./economy.js'));
  else root.CornerPocketHost = factory(root.CornerPocketPhysics, root.CornerPocketMatch, root.CornerPocketAI, root.CornerPocketEconomy);
})(typeof self !== 'undefined' ? self : this, function (P, Match, AI, E) {
  'use strict';
  var SETTLE = 900, LAG = 1500, LEFT_GRACE = 45000, MAX_TIMEOUTS = 3;
  var CHAT = {}; E.CHAT.forEach(function (c) { CHAT[c.id] = c; });
  function now() { return Date.now(); }

  /* o: { id, game, venue, seed?, breaker?, friendly?, free?, players: [pub, pub], send(seat, msg), onEnd(result), fast? }
     pub: { id, name, avatar, level, title, rating, cue: { id, level, stats }, balls, bot?: 'bot1'..'bot6' } */
  function Host(o) {
    this.o = o; this.id = o.id; this.players = o.players; this.venue = E.VENUE[o.venue] || E.VENUES[0]; this.over = false; this.startedAt = now();
    this.match = Match.create({ game: o.game, seed: o.seed, breaker: o.breaker, stats: [o.players[0].cue && o.players[0].cue.stats, o.players[1].cue && o.players[1].cue.stats] });
    this.timers = {}; this.connected = [true, true]; this.leftTimer = [null, null]; this.misses = [0, 0]; this.lastChat = [0, 0]; this.lastAim = [0, 0];
    this.rnd = P.rng((o.seed === undefined ? Math.floor(Math.random() * 4294967296) : o.seed) ^ 0x5bd1e995); this.playFrom = 0; this.deadline = 0; this.botRun = 0;
  }
  var H = Host.prototype;
  H._set = function (k, ms, fn) { var self = this; clearTimeout(this.timers[k]); this.timers[k] = setTimeout(function () { if (!self.over) fn.call(self); }, Math.max(0, ms)); };
  H._send = function (seat, msg) { if (!this.players[seat].bot) this.o.send(seat, msg); };
  H._both = function (msg) { this._send(0, msg); this._send(1, msg); };
  H.clockFor = function (seat) { return this.venue.clock + this.match.phys[seat].time; };
  H._pub = function (i) { var p = this.players[i]; return { id: p.id, name: p.name, avatar: p.avatar, level: p.level, title: p.title, rating: p.rating, cue: p.cue, balls: p.balls, bot: !!p.bot, clock: this.clockFor(i) }; };

  /* the full picture, also used when a player reconnects */
  H.startMsg = function (seat, resumed) {
    var t = now();
    return { t: 'matchStart', id: this.id, seat: seat, resumed: !!resumed, game: this.match.game, venue: this.venue.id, friendly: !!this.o.friendly, free: !!this.o.free, label: this.o.label || null,
      players: [this._pub(0), this._pub(1)], state: this.match.view(), clock: this.clockFor(this.match.turn), left: Math.max(0, Math.min(this.clockFor(this.match.turn), (this.deadline - LAG - t) / 1000)), wait: Math.max(0, (this.playFrom - t) / 1000) };
  };
  H.start = function () {
    // a house player never turns up wearing your face
    var p = this.players, b = p[1].bot ? 1 : p[0].bot ? 0 : -1; if (b >= 0 && p[0].avatar === p[1].avatar) p[b] = Object.assign({}, p[b], { avatar: 'p' + (Number(String(p[b].avatar).slice(1)) + 7) % 23 });
    var intro = this.o.fast ? 0 : 3200; this._openTurn(intro); this._send(0, this.startMsg(0)); this._send(1, this.startMsg(1)); return this; };
  // the turn opens once both screens have finished playing the last shot
  H._openTurn = function (delay) {
    var seat = this.match.turn, t = now(); this.playFrom = t + delay; this.deadline = this.playFrom + this.clockFor(seat) * 1000 + LAG;
    this._set('clock', this.deadline - t, this._timeout);
    if (this.players[seat].bot) this._bot(seat, delay);
  };
  H._timeout = function () {
    var seat = this.match.turn, r = this.match.timeout(seat); if (!r.ok) return;
    this.misses[seat]++; r.t = 'skip'; r.clock = this.clockFor(this.match.turn); this._both(r);
    if (this.misses[seat] >= MAX_TIMEOUTS) return this.forfeit(seat, 'away');
    this._openTurn(600);
  };
  H.handle = function (seat, m) {
    if (this.over || !m) return;
    var t = now();
    if (m.t === 'shoot') {
      if (seat !== this.match.turn || t < this.playFrom - 1200) return this._send(seat, { t: 'reject', error: 'not-your-turn', state: this.match.view() });
      if (m.n !== undefined && m.n !== this.match.shotNo) return this._send(seat, { t: 'reject', error: 'stale', state: this.match.view() });
      var r = this.match.shoot(seat, m); if (!r.ok) return this._send(seat, { t: 'reject', error: r.error, state: this.match.view() });
      this.misses[seat] = 0; this._played(r);
    } else if (m.t === 'aim') {
      if (seat !== this.match.turn || t - this.lastAim[seat] < 30) return; this.lastAim[seat] = t;
      function n(v) { return typeof v === 'number' && isFinite(v) ? v : undefined; }
      this._send(1 - seat, { t: 'aim', a: n(m.a), p: n(m.p), x: n(m.x), y: n(m.y), k: n(m.k) });
    } else if (m.t === 'chat') {
      if (typeof m.id !== 'string' || !Object.prototype.hasOwnProperty.call(CHAT, m.id) || t - this.lastChat[seat] < 1200) return; this.lastChat[seat] = t; this._both({ t: 'chat', by: seat, id: m.id });
      if (this.players[1 - seat].bot && this.rnd() < 0.45) { var bs = 1 - seat, reply = { gl: 'gl', nice: 'thanks', wp: 'thanks', gg: 'gg', oops: 'close', hurry: 'oops' }[m.id]; if (reply) setTimeout(function (s) { if (!s.over) s._both({ t: 'chat', by: bs, id: reply }); }, 1400, this); }
    } else if (m.t === 'resign') this.forfeit(seat, 'resign');
  };
  H._played = function (r) {
    r.t = 'shot'; r.clock = this.match.winner === null ? this.clockFor(this.match.turn) : 0; this._both(r);
    var ms = this.o.fast ? 0 : r.seconds * 1000 + SETTLE + (r.outcome.rerack ? 1200 : 0);
    clearTimeout(this.timers.clock); clearTimeout(this.timers.bot);
    if (this.match.winner !== null) { this.over = true; this._end(ms); return; }
    this._openTurn(ms);
  };
  H.forfeit = function (seat, code) { if (this.over) return; var r = this.match.forfeit(seat, code); if (!r.ok) return; this.over = true; r.t = 'skip'; r.clock = 0; this._both(r); this.quitter = seat; this._end(0); };
  // results are final straight away; `after` tells the screens how long the last shot still takes to play
  H._end = function (after) {
    var k, self = this; for (k in this.timers) clearTimeout(this.timers[k]); this.leftTimer.forEach(clearTimeout);
    var res = { id: this.id, venue: this.venue.id, game: this.match.game, winner: this.match.winner, code: this.match.endCode, quitter: this.quitter === undefined ? null : this.quitter, tally: this.match.tally, shots: this.match.shotNo, seconds: Math.round((now() - this.startedAt) / 1000), friendly: !!this.o.friendly, free: !!this.o.free, after: after / 1000 };
    setTimeout(function () { self.o.onEnd(res); }, 0);
  };
  H.stop = function () { this.over = true; for (var k in this.timers) clearTimeout(this.timers[k]); this.leftTimer.forEach(clearTimeout); };
  H.setConnected = function (seat, on) {
    if (this.over || this.connected[seat] === on) return; this.connected[seat] = on; clearTimeout(this.leftTimer[seat]); var self = this;
    this._send(1 - seat, { t: on ? 'oppBack' : 'oppLeft', grace: LEFT_GRACE / 1000 });
    if (!on) this.leftTimer[seat] = setTimeout(function () { self.forfeit(seat, 'left'); }, LEFT_GRACE);
  };

  /* ---------- house players ---------- */
  H._bot = function (seat, delay) {
    var self = this, run = ++this.botRun, hint = null, fast = this.o.fast, shown = null;
    this._set('bot', delay, function () {
      var ctx = this.match.aiContext(this.players[seat].bot, this.rnd); ctx.onHint = function (a) { hint = a; };
      var gen = AI.plan(ctx), think = fast ? 0 : 900 + this.rnd() * 1700, t0 = now(), cueAt = null;
      function live() { return !self.over && run === self.botRun; }
      function show(a, p) { self._send(1 - seat, { t: 'aim', a: a, p: p || 0, x: cueAt ? cueAt.x : undefined, y: cueAt ? cueAt.y : undefined }); }
      function step() {
        if (!live()) return;
        var s = now(), r; do { r = gen.next(); } while (!r.done && now() - s < 8);
        if (!r.done) { if (hint !== null && hint !== shown) { shown = hint; show(hint); } return self._set('bot', fast ? 0 : 12, step); }
        var pl = r.value; cueAt = pl.place; show(pl.angle);
        self._set('bot', fast ? 0 : Math.max(350, think - (now() - t0)), function () { if (live()) pull(pl, 0); });
      }
      function pull(pl, i) {
        if (!live()) return;
        if (i < 6 && !fast) { show(pl.angle, pl.power * (i + 1) / 6); return self._set('bot', 70, function () { pull(pl, i + 1); }); }
        var sh = { angle: pl.angle, power: P.clamp(pl.power, 0.02, 1), spin: pl.spin, cue: pl.place || undefined, pocket: pl.pocket === null || pl.pocket === undefined ? 0 : pl.pocket };
        var res = self.match.shoot(seat, sh);
        if (!res.ok) { delete sh.cue; res = self.match.shoot(seat, sh); }
        if (res.ok) { self.misses[seat] = 0; self._played(res); } else self._timeout();
      }
      step();
    });
  };

  var NAMES = ['Marge, Accounts', 'Big Trev', 'Dot from HR', 'Reggie', 'Nadia', 'Old Tom', 'Pixel', 'Winnie', 'Deshawn', 'Ingrid', 'Paolo', 'Mei', 'Gaz', 'Ottoline', 'Farid', 'Bernie', 'Suki', 'Magnus', 'Lola', 'Cyril'];
  /* a house player suited to a venue. Always flagged bot: true, so the screens say so */
  function housePlayer(venueId, rnd) {
    var v = E.VENUE[venueId] || E.VENUES[0]; rnd = rnd || Math.random;
    var lv = Math.min(100, v.level + Math.floor(rnd() * 5)), cues = E.CATALOG.cue.filter(function (c) { return c.level <= lv && c.via !== 'season'; }), c = cues[Math.max(0, cues.length - 1 - Math.floor(rnd() * 4))];
    return { id: 'house-' + Math.floor(rnd() * 1e9).toString(36), name: NAMES[Math.floor(rnd() * NAMES.length)], avatar: 'p' + Math.floor(rnd() * 23), level: lv, title: E.titleOf(lv), rating: v.botRating + Math.round((rnd() - 0.5) * 80), cue: { id: c.id, level: 1 + Math.floor(rnd() * 3), stats: E.cueStats(c.id, 1) }, balls: 'classic', bot: v.bot };
  }
  /* the public card for a real player's profile */
  function publicPlayer(id, name, profile) {
    var lv = E.levelOf(profile.xp), q = profile.equip.cue, l = profile.owned.cue[q] || 1;
    return { id: id, name: name, avatar: profile.equip.avatar, level: lv, title: E.titleOf(lv), rating: profile.rating, cue: { id: q, level: l, stats: E.cueStats(q, l) }, balls: profile.equip.balls };
  }
  return { create: function (o) { return new Host(o); }, housePlayer: housePlayer, publicPlayer: publicPlayer };
});
