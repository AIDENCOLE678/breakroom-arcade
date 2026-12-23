'use strict';
/* Puts the parts together: one HTTP server for the website, the API and the sockets. */
const http = require('node:http');
const Config = require('./config.js');

function createApp(options) {
  const cfg = Config.complete(options || {}), app = { cfg, startedAt: Date.now() };
  app.log = (s) => { if (!cfg.quiet) console.error('[' + new Date().toISOString().slice(0, 19).replace('T', ' ') + '] ' + s); };
  app.clientIp = (req) => {
    if (cfg.trustProxy) {                      // count from the right: anything further left can be made up by the visitor
      const l = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean), ip = l[l.length - cfg.trustProxy];
      if (ip) return ip.slice(0, 60);
    }
    return req.socket.remoteAddress || '?';
  };
  app.db = require('./db.js').open(cfg.dataDir);
  app.limits = require('./limits.js').create(cfg.limits);
  app.accounts = require('./accounts.js').create(app);
  app.profiles = require('./profiles.js').create(app);
  app.hub = require('./hub.js').create(app);
  app.friends = require('./friends.js').create(app);
  app.matches = require('./matches.js').create(app);
  app.tourneys = require('./tournaments.js').create(app);
  app.admin = require('./admin.js').create(app);
  app.route = (uid, m) => app.matches.handle(uid, m) || app.tourneys.handle(uid, m);
  const api = require('./api.js').create(app), site = require('./static.js').create(app);

  const server = http.createServer({ headersTimeout: 10000, requestTimeout: 20000, keepAliveTimeout: 10000, maxHeaderSize: 16384 }, (req, res) => {
    res.on('error', () => {});
    const url = String(req.url), cut = url.indexOf('?'), path = cut < 0 ? url : url.slice(0, cut), search = cut < 0 ? '' : url.slice(cut + 1);
    if (path.startsWith('/api/')) return api.handle(req, res, path.slice(5), search);
    site.serve(req, res, path).catch((e) => { app.log('serving a file failed: ' + e.message); if (!res.headersSent) res.writeHead(500); res.end(); });
  });
  server.on('upgrade', app.hub.upgrade);
  server.on('clientError', (e, socket) => { if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'); else socket.destroy(); });

  const timers = []; let closed = null;
  function every(ms, fn) { timers.push(setInterval(() => { try { fn(); } catch (e) { app.log('housekeeping failed: ' + e.message); } }, ms)); }

  /* Take the port first: if another copy is running we must not touch its stakes. */
  app.listen = () => new Promise((done, fail) => {
    server.once('error', (e) => { app.hub.stop(); app.db.close(); fail(e); });
    server.listen(cfg.port, cfg.host, () => {
      try {
        app.db.lock();
        const n = app.profiles.refundAll(); if (n) app.log('returned ' + n + ' stake' + (n === 1 ? '' : 's') + ' from matches that never finished');
        app.accounts.sweep(); app.accounts.warm().catch(() => {});
      } catch (e) { server.close(); server.closeAllConnections(); app.hub.stop(); app.db.close(); return fail(e); }
      let day = new Date().getUTCDate();
      every(10000, () => app.db.beat());
      every(60000, () => {
        app.limits.sweep();
        const d = new Date().getUTCDate();     // new day: fresh missions and the daily reward appear without a reload
        if (d !== day) { day = d; app.accounts.sweep(); app.hub.ids().forEach((id) => app.profiles.push(id)); }
      });
      app.port = server.address().port; done(app);
    });
  });

  /* Stop politely: end every match, give the stakes back, tell the screens to reconnect. */
  app.close = () => closed || (closed = new Promise((done) => {
    timers.forEach(clearInterval);
    app.matches.stop(); app.tourneys.stop();
    app.hub.all({ t: 'notice', text: 'The server is restarting. Any coins in play are being returned.' });
    app.hub.stop();
    let n = 0;
    try { n = app.profiles.refundAll(); app.db.unlock(); } catch (e) { app.log('stakes will be returned at the next start: ' + e.message); }
    if (n) app.log('returned ' + n + ' stake' + (n === 1 ? '' : 's'));
    const end = () => { app.db.close(); done(); };
    if (!server.listening) return end();
    server.close(end); server.closeIdleConnections();
    setTimeout(() => server.closeAllConnections(), 600).unref();
  }));
  return app;
}
module.exports = { createApp };
