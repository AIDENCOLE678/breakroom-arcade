'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { serve, Client, tempDir, removeDir, sleep, until } = require('./helpers.js');
const { resolve } = require('../static.js');
const ROOT = path.resolve(__dirname, '..', '..');

// fetch() tidies paths before sending them, so ask with the raw path
const raw = (port, p, headers, method) => new Promise((done, fail) => { const r = http.request({ host: '127.0.0.1', port, path: p, method: method || 'GET', headers }, (res) => { const b = []; res.on('data', (d) => b.push(d)); res.on('end', () => done({ status: res.statusCode, headers: res.headers, body: Buffer.concat(b) })); }); r.on('error', fail); r.end(); });

test('website files: only what is on the list', async (t) => {
  const s = await serve(t), get = (p, h, m) => raw(s.app.port, p, h, m);
  for (const [p, type] of [['/', 'text/html'], ['/index.html', 'text/html'], ['/site.css', 'text/css'], ['/games/corner-pocket/', 'text/html'], ['/games/corner-pocket/shared/economy.js', 'text/javascript'], ['/games/corner-pocket/ui.css?v=2', 'text/css'], ['/admin/', 'text/html'], ['/admin/admin.js', 'text/javascript']]) {
    const r = await get(p); assert.equal(r.status, 200, p); assert.ok(r.headers['content-type'].startsWith(type), p); assert.equal(r.headers['x-content-type-options'], 'nosniff'); assert.match(r.headers['content-security-policy'], /script-src 'self';.*frame-ancestors 'self'/); assert.ok(r.headers['referrer-policy']);
  }
  const bad = ['/server/index.js', '/server/', '/data/corner-pocket.sqlite', '/package.json', '/package-lock.json', '/.gitignore', '/.git/config', '/docs/DESIGN.md', '/node_modules/ws/package.json', '/Dockerfile', '/games/../server/index.js', '/games/%2e%2e/package.json', '/games/..%2f..%2fpackage.json', '/games/..%5cpackage.json', '/games\\..\\package.json', '/admin/../../../../Windows/win.ini', '//etc/passwd', '/C:/Windows/win.ini', '/games/%00', '/%', '/%zz', '/games/corner-pocket/ui.js.', '/games/corner-pocket/ui.js::$DATA', '/games/corner-pocket/ui.js%20', '/SERVER/index.js', '/site.css/', '/games/.git/config', '/GAMES~1/', 'games', '/index.html/../package.json'];
  for (const p of bad) { const r = await get(p); assert.ok(r.status === 404 || r.status === 400, p + ' gave ' + r.status); }
  const dir = await get('/games/corner-pocket'); assert.equal(dir.status, 308); assert.equal(dir.headers.location, '/games/corner-pocket/');
  assert.equal(resolve(ROOT, '/games/a/../../server/app.js'), null);

  const one = await get('/site.css'), tag = one.headers.etag; assert.ok(tag); assert.equal(one.headers['cache-control'], 'no-cache'); assert.equal((await get('/site.css', { 'If-None-Match': tag })).status, 304);
  const z = await get('/site.css', { 'Accept-Encoding': 'gzip' }); assert.equal(z.headers['content-encoding'], 'gzip'); assert.deepEqual(require('node:zlib').gunzipSync(z.body), fs.readFileSync(path.join(ROOT, 'site.css')));
  assert.equal((await get('/site.css', null, 'POST')).status, 405); const head = await get('/site.css', null, 'HEAD'); assert.equal(head.status, 200); assert.equal(head.body.length, 0);
});

test('other websites: only the ones on the list may talk to the server', async (t) => {
  const s = await serve(t, { allowedOrigins: new Set(['https://pool.example.com']) }), r = await s.register('ann');
  const yes = await fetch(s.url + '/api/health', { headers: { Origin: 'https://pool.example.com' } }); assert.equal(yes.headers.get('access-control-allow-origin'), 'https://pool.example.com'); assert.equal(yes.headers.get('vary'), 'Origin');
  assert.equal((await fetch(s.url + '/api/health', { headers: { Origin: 'https://evil.example' } })).headers.get('access-control-allow-origin'), null);
  assert.equal((await raw(s.app.port, '/api/login', { Origin: 'https://pool.example.com' }, 'OPTIONS')).status, 204); assert.equal((await raw(s.app.port, '/api/login', { Origin: 'https://evil.example' }, 'OPTIONS')).status, 403);
  for (const origin of ['https://pool.example.com', s.url]) { const c = await s.connect(r.token, { ws: { origin } }); assert.ok(c.user); }
  const bad = new Client(s, r.token, { ws: { origin: 'https://evil.example' } }); s.clients.push(bad); await bad.gone(); assert.equal(bad.log.length, 0);
  const wrong = new Client(s, 'x'.repeat(43)); s.clients.push(wrong); assert.equal(await wrong.gone(), 4001);
});

test('a silent or signed-out socket is closed', async (t) => {
  const s = await serve(t, { times: { authWait: 80, heartbeat: 60 } }), r = await s.register('ann'), c = await s.connect(r.token);
  const quiet = new Client(s, ''); quiet.ws.removeAllListeners('open'); s.clients.push(quiet); assert.equal(await quiet.gone(), 1008);
  const dead = await s.connect((await s.register('bob')).token); dead.ws._socket.pause(); await until(() => !s.app.hub.online(dead.id));      // no pong: gone
  assert.ok(s.app.hub.online(c.id)); s.app.db.q('DELETE FROM sessions WHERE user_id = ?').run(c.id); assert.equal(await c.gone(), 4001, 'the command line ended the session');
});

function launch(dir) {                       // loopback only: listening on the network can make Windows Firewall ask questions
  const p = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, HOST: '127.0.0.1', PORT: '0', DATA_DIR: dir, CP_FAST: '1' } }), o = { p, out: '' };
  p.stdout.on('data', (d) => { o.out += d; }); p.stderr.on('data', (d) => { o.out += d; });
  o.exit = new Promise((r) => p.on('exit', (code) => { o.code = code; r(code); }));
  o.ready = until(() => { const m = /localhost:(\d+)/.exec(o.out); if (m) return Number(m[1]); if (o.code !== undefined) throw new Error('server stopped: ' + o.out); }, 15000);
  return o;
}

test('the real thing: killed in mid-match, started again, stakes returned', async (t) => {
  const dir = tempDir(), procs = []; t.after(async () => { for (const x of procs) { x.p.kill('SIGKILL'); await x.exit; } removeDir(dir); });
  const one = launch(dir); procs.push(one); const s = { url: 'http://127.0.0.1:' + await one.ready }; assert.match(one.out, /Only this computer can connect/);
  const reg = async (u) => (await fetch(s.url + '/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, name: u, password: 'password-' + u }) })).json();
  const j = [await reg('ann'), await reg('bob')], [a, b] = j.map((x) => new Client(s, x.token)); await Promise.all([a.wait('hello'), b.wait('hello')]);
  for (const c of [a, b]) c.send({ t: 'queue', venue: 'break-room', game: '8ball' }); await Promise.all([a.wait('matchStart'), b.wait('matchStart')]); assert.equal(a.profile.coins, 475);
  one.p.kill('SIGKILL'); await one.exit; await a.gone();

  const two = launch(dir); procs.push(two); s.url = 'http://127.0.0.1:' + await two.ready; assert.match(two.out, /returned 2 stakes/);
  const c = new Client(s, j[0].token), h = await c.wait('hello'); assert.equal(h.inMatch, false); assert.equal(h.profile.coins, 500); assert.equal((await c.wait('profile')).why, 'refund');

  // a second copy on the same data refuses to start, and leaves the first one's stakes alone
  c.send({ t: 'house', venue: 'break-room', game: '8ball' }); await c.wait('matchStart');
  const three = launch(dir); three.ready.catch(() => {}); assert.equal(await three.exit, 1); assert.match(three.out, /already running/);
  const cli = (...x) => execFileSync(process.execPath, ['server/cli.js', ...x], { cwd: ROOT, env: { ...process.env, DATA_DIR: dir }, encoding: 'utf8' });
  assert.match(cli('list'), /2 accounts[\s\S]*ann[\s\S]*bob/); assert.equal((await fetch(s.url + '/api/me', { headers: { Authorization: 'Bearer ' + j[0].token } }).then((r) => r.json())).profile.coins, 475, 'still in play');

  // the command line works next to a running server
  const made = cli('create-admin', 'boss'), pw = /Password: (\S+)/.exec(made)[1], login = async (u, p) => (await fetch(s.url + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: p }) })).json();
  assert.equal((await login('boss', pw)).user.role, 'admin'); assert.match(cli('create-admin', 'bob'), /now an admin/); assert.equal((await login('bob', 'password-bob')).user.role, 'admin');
  const np = /Password: (\S+)/.exec(cli('reset-password', 'bob'))[1]; assert.equal((await login('bob', 'password-bob')).error, 'bad-login'); assert.equal((await login('bob', np)).ok, true);
  const copy = path.join(dir, 'copy.sqlite'); cli('backup', copy); assert.ok(fs.statSync(copy).size > 10000); assert.throws(() => execFileSync(process.execPath, ['server/cli.js', 'reset-password', 'nobody'], { cwd: ROOT, env: { ...process.env, DATA_DIR: dir }, stdio: 'pipe' }));
  c.ws.terminate(); b.ws.terminate();
});

test('settings that make no sense are refused with a reason', () => {
  const { fromEnv } = require('../config.js');
  assert.throws(() => fromEnv({ PORT: 'eighty' }), /PORT/); assert.throws(() => fromEnv({ ALLOWED_ORIGINS: 'pool.example.com' }), /ALLOWED_ORIGINS/); assert.throws(() => fromEnv({ TRUST_PROXY: 'yes' }), /TRUST_PROXY/);
  const c = fromEnv({ PORT: '9000', ALLOWED_ORIGINS: 'https://a.example/, https://b.example', TRUST_PROXY: '1', REGISTRATION: 'Closed', JOIN_CODE: ' tea ' }, ['--office']);
  assert.equal(c.port, 9000); assert.equal(c.host, '0.0.0.0'); assert.deepEqual([...c.allowedOrigins], ['https://a.example', 'https://b.example']); assert.equal(c.registration, 'closed'); assert.equal(c.joinCode, 'tea');
  assert.equal(c.trustProxy, 1); assert.equal(fromEnv({}, []).host, '127.0.0.1');
});

test('behind a proxy, limits use the address the proxy saw', async (t) => {
  const s = await serve(t, { trustProxy: 1, limits: { loginIp: [2, 60000] } }), go = (xff) => s.api('POST', 'login', { username: 'u' + Math.random().toString(36).slice(2, 8), password: 'guess guess' }, null, { 'X-Forwarded-For': xff });
  assert.equal((await go('1.1.1.1, 9.9.9.9')).error, 'bad-login'); assert.equal((await go('2.2.2.2, 9.9.9.9')).error, 'bad-login'); assert.equal((await go('3.3.3.3, 9.9.9.9')).error, 'rate', 'a made-up address does not help'); assert.equal((await go('9.9.9.9, 4.4.4.4')).error, 'bad-login');
});

test('a client that ignores being signed out is not listened to, and is soon cut off', async (t) => {
  const s = await serve(t, { times: { closing: 400 } }), r = await s.register('ann'), c = await s.connect(r.token), b = await s.player('bob'); let cut = false;
  c.ws._receiver.removeAllListeners('conclude'); c.ws._socket.on('close', () => { cut = true; });         // never answers the close
  const other = await s.api('POST', 'login', { username: 'ann', password: 'password-ann' }); assert.equal((await s.api('POST', 'password', { old: 'password-ann', new: 'a brand new one' }, other.token)).ok, true);
  b.send({ t: 'roomOpen', venue: 'break-room', game: '8ball' }); const code = (await b.wait('room')).code;
  c.send({ t: 'roomJoin', code }); c.send({ t: 'house', venue: 'break-room', game: '8ball' }); await sleep(150);
  assert.equal(cut, false); assert.equal(s.app.matches.busy(c.id), false, 'the old session cannot stake coins'); assert.equal(s.coins(c.id), 500);
  await until(() => cut);
});

test('health says how many proxies are in front, for setting TRUST_PROXY', async (t) => {
  const s = await serve(t), n = async (xff) => (await (await fetch(s.url + '/api/health', xff ? { headers: { 'X-Forwarded-For': xff } } : {})).json()).proxies;
  assert.equal(await n(), 0); assert.equal(await n('1.2.3.4'), 1); assert.equal(await n('1.2.3.4, 10.0.0.1,'), 2);
});
