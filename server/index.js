'use strict';
/* npm start: run the server on this computer.  npm run office: also let colleagues on the same network join. */
const os = require('node:os');
const Config = require('./config.js');
const { createApp } = require('./app.js');

let cfg; try { cfg = Config.fromEnv(process.env, process.argv.slice(2)); } catch (e) { console.error('Settings problem: ' + e.message); process.exit(1); }
let app = null, busy = false; const crashes = [];

function addresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const i of list || []) if (i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.')) out.push(i.address);
  return out;
}
function banner() {
  const p = app.port, open = cfg.host === '0.0.0.0' || cfg.host === '::', on = (h) => 'http://' + h + ':' + p + '/games/corner-pocket/';
  const L = ['', 'Corner Pocket is running.', '  On this computer:   ' + on(open || cfg.host === '127.0.0.1' ? 'localhost' : cfg.host)];
  if (open) { const a = addresses(); a.forEach((h, i) => L.push((i ? '                      ' : '  On your network:    ') + on(h))); if (!a.length) L.push('  No network address found: is this computer connected to the office network?'); else L.push('  (If colleagues cannot connect, allow Node.js through Windows Firewall for private networks.)'); }
  else if (cfg.host === '127.0.0.1') L.push('  Only this computer can connect. To let colleagues in, use: npm run office');
  L.push('  Admin page:         http://localhost:' + p + '/admin/', '  Saved in:           ' + app.db.file);
  if (cfg.fast) L.push('  TEST MODE: CP_FAST=1 skips shot animations. Do not use this for real play.');
  L.push('  Press Ctrl+C to stop.', '');
  console.log(L.join('\n'));
}
async function boot() { app = createApp(cfg); await app.listen(); banner(); }
async function stop(code) {
  if (busy) return; busy = true;
  setTimeout(() => process.exit(code), 5000).unref();
  try { if (app) await app.close(); } catch (e) { console.error(e); }
  process.exit(code);
}
/* A bug must not take the game down for the day: note it, hand stakes back, start again. Five times in a minute and we give up. */
async function crash(e) {
  console.error('Unexpected error:', e);
  if (busy) return; const now = Date.now(); crashes.push(now); while (crashes[0] < now - 60000) crashes.shift();
  if (!app || crashes.length >= 5) return stop(1);
  busy = true; const old = app; app = null;
  try { await old.close(); await boot(); busy = false; console.error('Restarted.'); } catch (e2) { console.error('Could not restart:', e2); process.exit(1); }
}

process.on('uncaughtException', crash);
process.on('unhandledRejection', crash);
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) { try { process.on(s, () => { console.log('Stopping...'); stop(0); }); } catch { /* not on this system */ } }

boot().catch((e) => {
  if (e.code === 'EADDRINUSE') console.error('Port ' + cfg.port + ' is already in use. Corner Pocket may already be running in another window.\nTo use another port, set PORT first, for example in PowerShell: $env:PORT=8090; npm start');
  else console.error('Could not start: ' + (e.message || e));
  process.exit(1);
});
