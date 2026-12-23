'use strict';
/* The REST API. JSON in, JSON out; every reply has `ok`, every error is a short code. */
const MAX_BODY = 8192;
const STATUS = { 'bad-login': 401, 'bad-session': 401, disabled: 403, closed: 403, forbidden: 403, 'bad-code': 403, 'username-taken': 409, rate: 429, 'too-big': 413, 'not-json': 415, 'no-page': 404 };

class Bad extends Error { constructor(code) { super(code); this.code = code; } }

function readBody(req) {
  return new Promise((done, fail) => {
    if (Number(req.headers['content-length'] || 0) > MAX_BODY) return fail(new Bad('too-big'));
    const parts = []; let size = 0;
    req.on('data', (d) => { size += d.length; if (size > MAX_BODY) { fail(new Bad('too-big')); req.pause(); } else parts.push(d); });
    req.on('error', () => fail(new Bad('bad-request')));
    req.on('aborted', () => fail(new Bad('bad-request')));
    req.on('end', () => {
      if (!size) return done({});
      if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return fail(new Bad('not-json'));
      let o; try { o = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { return fail(new Bad('bad-json')); }
      if (!o || typeof o !== 'object' || Array.isArray(o)) return fail(new Bad('bad-json'));
      done(o);
    });
  });
}

function create(app) {
  const { cfg, accounts, profiles, friends, limits } = app;
  const err = (error) => ({ ok: false, error });
  function session(user, token) { return Object.assign({ ok: true, user: accounts.publicUser(user) }, token ? { token } : null, profiles.load(user.id)); }

  // [needs a signed-in player, handler]
  const ROUTES = {
    // proxies: how many addresses the host in front put on this very request. With nothing made up by the visitor, that is the value for TRUST_PROXY
    'GET health': [0, (x) => ({ ok: true, proxies: x.proxies, app: 'corner-pocket', needsCode: !!cfg.joinCode, canRegister: cfg.registration !== 'closed', online: app.hub.count() })],
    'POST register': [0, async (x) => { const r = await accounts.register(x.body, x.ip, x.agent); return r.error ? err(r.error) : session(r.user, r.token); }],
    'POST login': [0, async (x) => { const r = await accounts.login(x.body, x.ip, x.agent); return r.error ? err(r.error) : session(r.user, r.token); }],
    'POST logout': [1, (x) => { accounts.logout(x.hash); app.hub.dropHash(x.me.id, x.hash); return { ok: true }; }],
    'GET me': [1, (x) => session(x.me)],
    'POST action': [1, (x) => profiles.act(x.me.id, x.body)],
    'POST profile': [1, (x) => { const r = accounts.rename(x.me.id, x.body.name); if (r.error) return err(r.error); app.hub.statusChanged(x.me.id); return { ok: true, user: accounts.publicUser(r.user) }; }],
    'POST password': [1, async (x) => { const r = await accounts.changePassword(x.me, x.hash, x.body); return r.error ? Object.assign(err(r.error), r.error === 'bad-login' ? { status: 403 } : null) : { ok: true, user: accounts.publicUser(accounts.byId(x.me.id)) }; }],
    'GET leaderboard': [1, (x) => profiles.leaderboard(x.me.id, x.query.get('board') || 'league')],
    'GET history': [1, (x) => ({ ok: true, rows: profiles.history(x.me.id, 30) })],
    'GET friends': [1, (x) => friends.list(x.me.id)],
    'POST friends': [1, (x) => friends.act(x.me.id, x.body)],
    'GET tournaments': [1, (x) => app.tourneys.list(x.me.id)]
  };

  function reply(req, res, status, obj) {
    const h = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'" };
    cors(req, h);
    if (status === 413) h.Connection = 'close';
    const body = JSON.stringify(obj); h['Content-Length'] = Buffer.byteLength(body);
    res.writeHead(status, h); res.end(body);
  }
  function cors(req, h) {
    if (cfg.allowedOrigins.size) h.Vary = 'Origin';
    const o = req.headers.origin; if (!o || !cfg.allowedOrigins.has(o)) return false;
    h['Access-Control-Allow-Origin'] = o; h['Access-Control-Allow-Headers'] = 'Authorization, Content-Type'; h['Access-Control-Allow-Methods'] = 'GET, POST'; h['Access-Control-Max-Age'] = '600';
    return true;
  }

  async function handle(req, res, path, search) {
    try {
      if (req.method === 'OPTIONS') { const h = { 'Content-Length': 0 }; res.writeHead(cors(req, h) ? 204 : 403, h); return res.end(); }
      const out = await answer(req, path, search), { status, ...body } = out;
      reply(req, res, status || (body.ok || !STATUS[body.error] ? 200 : STATUS[body.error]), body);
    } catch (e) {
      if (res.headersSent) return res.destroy();
      if (e instanceof Bad) return reply(req, res, STATUS[e.code] || 400, err(e.code));
      if (e.code === 'rate') return reply(req, res, 429, err('rate'));
      app.log(req.method + ' /api/' + path.slice(0, 40) + ' failed: ' + (e.stack || e));
      reply(req, res, 500, err('server'));
    }
  }
  async function answer(req, path, search) {
    const ip = app.clientIp(req); if (!limits.apiIp.take(ip)) return err('rate');
    if (req.method !== 'GET' && req.method !== 'POST') return Object.assign(err('no-page'), { status: 405 });
    const x = { ip, proxies: String(req.headers['x-forwarded-for'] || '').split(',').filter((v) => v.trim()).length, agent: req.headers['user-agent'], query: new URLSearchParams(search) }, admin = path.startsWith('admin/'), card = /^player\/(\d{1,15})$/.exec(path);
    const route = Object.hasOwn(ROUTES, req.method + ' ' + path) ? ROUTES[req.method + ' ' + path] : null;
    if (!route && !admin && !(card && req.method === 'GET')) return err('no-page');
    if (!route || route[0]) {
      const m = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(req.headers.authorization || ''), s = m && accounts.auth(m[1]);
      if (!s) return err('bad-session');
      if (!limits.apiUser.take(s.user.id)) return err('rate');
      x.me = s.user; x.hash = s.hash;
    }
    if (admin && x.me.role !== 'admin') return err('forbidden');
    x.body = req.method === 'POST' ? await readBody(req) : {};
    if (admin) return await app.admin.handle(x.me, req.method, path.slice(6), x.query, x.body) || err('no-page');
    if (card) { const c = profiles.card(Number(card[1])); return c ? Object.assign({ ok: true, player: c }, c) : Object.assign(err('no-user'), { status: 404 }); }
    return route[1](x);
  }
  return { handle };
}
module.exports = { create };
