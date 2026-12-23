'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { WebSocket } = require('ws');
const { createApp } = require('../app.js');
const P = require('../../games/corner-pocket/shared/physics.js');
const AI = require('../../games/corner-pocket/shared/ai.js');

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'corner-pocket-test-'));
function removeDir(dir) { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } catch { /* Windows may still hold the file */ } }

/* a server on a random port with its own data folder, tidied up after the test */
async function serve(t, o = {}) {
  const dataDir = o.dataDir || tempDir(), { times, ...rest } = o;
  const app = createApp({ port: 0, dataDir, fast: true, quiet: true, scryptN: 1024, times: Object.assign({ presence: 20, pairTick: 50 }, times), ...rest });
  await app.listen();
  const s = { app, dataDir, url: 'http://127.0.0.1:' + app.port, clients: [] };
  s.api = async (method, p, body, token, headers) => {
    const r = await fetch(s.url + '/api/' + p, { method, headers: Object.assign(body === undefined ? {} : { 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}, headers), body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    const j = await r.json(); j.status = r.status; return j;
  };
  s.register = async (username, more) => { const j = await s.api('POST', 'register', Object.assign({ username, password: 'password-' + username, name: username.slice(0, 16) }, more)); if (!j.ok) throw new Error('register ' + username + ': ' + j.error); return j; };
  s.player = async (username) => { const j = await s.register(username); const c = await s.connect(j.token); c.username = username; return c; };
  s.connect = async (token, o2) => { const c = new Client(s, token, o2); s.clients.push(c); await c.wait('hello'); return c; };
  s.coins = (id) => app.accounts.byId(id).coins;
  s.stop = async () => { s.clients.forEach((c) => c.ws.terminate()); await app.close(); };
  t.after(async () => { await s.stop(); removeDir(dataDir); });
  return s;
}

/* one player's screen: keeps every message, and can play whole matches by itself */
class Client {
  constructor(s, token, o) {
    this.s = s; this.token = token; this.log = []; this.waits = []; this.closed = null; this.state = null; this.seat = null; this.auto = null;
    this.ws = new WebSocket(s.url.replace('http', 'ws') + '/ws', o && o.ws);
    this.ws.on('open', () => this.send({ t: 'auth', token }));
    this.ws.on('error', () => {});
    this.ws.on('message', (d) => this._got(JSON.parse(d.toString())));
    this.ws.on('close', (code) => { this.closed = code; this._check(); });
  }
  get id() { return this.user.id; }
  send(m) { this.ws.send(typeof m === 'string' ? m : JSON.stringify(m)); }
  _got(m) {
    this.log.push(m);
    if (m.t === 'hello') this.user = m.user;
    if (m.profile) this.profile = m.profile;
    if (m.t === 'matchStart') { this.seat = m.seat; this.state = m.state; }
    if (m.t === 'shot' || m.t === 'skip') this.state = m.next;
    if (m.t === 'reject') this.state = m.state;
    if (m.t === 'matchEnd') this.state = null;
    this._check();
    if (this.auto && this.state && this.state.winner === null && this.state.turn === this.seat && /^(matchStart|shot|skip|reject)$/.test(m.t)) setImmediate(() => this.shoot(m.t === 'reject'));
  }
  shoot(plain) {
    const st = this.state; if (!st || st.winner !== null || st.turn !== this.seat || this.ws.readyState !== 1) return;
    const balls = st.balls.map(([n, x, y, on]) => { const b = P.newBall(n); b.x = x; b.y = y; b.on = !!on; return b; });
    const pl = AI.planSync({ game: st.game, balls, turn: st.turn, groups: st.groups, tableOpen: st.tableOpen, isBreak: st.isBreak, difficulty: this.auto || 'bot2', ballInHand: st.cueMove === 'anywhere' || !balls[0].on });
    this.send({ t: 'shoot', n: st.shotNo, angle: pl.angle, power: Math.max(0.02, Math.min(1, pl.power)), spin: pl.spin, cue: plain ? undefined : pl.place || undefined, pocket: pl.pocket === null ? 0 : pl.pocket });
  }
  _check() { for (const w of this.waits.slice()) w(); }
  /* the first message of a type (from `from` onwards) that passes the test */
  wait(type, test, ms = 15000, from = 0) {
    return new Promise((done, fail) => {
      const look = () => {
        const m = this.log.find((x, i) => i >= from && x.t === type && (!test || test(x)));
        if (m) { end(); done(m); } else if (this.closed !== null) { end(); fail(new Error('socket closed (' + this.closed + ') while waiting for ' + type)); }
      };
      const tm = setTimeout(() => { end(); fail(new Error('no "' + type + '" within ' + ms + ' ms; saw: ' + this.log.slice(-8).map((x) => x.t + (x.error ? ':' + x.error : '')).join(', '))); }, ms);
      const end = () => { clearTimeout(tm); this.waits = this.waits.filter((w) => w !== look); };
      this.waits.push(look); look();
    });
  }
  // the same, but only counting messages that arrive after now
  next(type, test, ms) { return this.wait(type, test, ms, this.log.length); }
  gone(ms = 5000) { return new Promise((done, fail) => { const tm = setTimeout(() => fail(new Error('socket still open')), ms), look = () => { if (this.closed !== null) { clearTimeout(tm); done(this.closed); } }; this.waits.push(look); look(); }); }
  count(type) { return this.log.filter((m) => m.t === type).length; }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/* wait until a condition holds */
async function until(fn, ms = 5000) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('condition not met: ' + fn); await sleep(10); } }

module.exports = { serve, tempDir, removeDir, Client, sleep, until };
