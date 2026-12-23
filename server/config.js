'use strict';
/* Settings. Everything the owner can change comes from environment variables (see docs/SERVER.md). */
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

// not for owners: the tests shorten these
const TIMES = {
  challenge: 30000, room: 10 * 60000, rematch: 30000,
  tourneyFill: 25000, tourneyBreak: 5000,
  heartbeat: 25000, authWait: 8000, closing: 5000, presence: 1000, pairTick: 1000,
  session: 30 * 864e5
};
const LIMITS = {
  loginUser: [10, 10 * 60000],      // wrong passwords for one username
  loginIp: [60, 10 * 60000],        // wrong passwords from one address (an office can share an address)
  registerIp: [120, 60 * 60000],    // well-formed sign-ups
  badCodeIp: [20, 15 * 60000],
  apiIp: [600, 10000],
  apiUser: [150, 10000],
  friendAdd: [30, 10 * 60000],
  challenge: [15, 60000],           // also joining rooms and tournaments
  matchStart: [20, 60000],          // matches one player can start, however they start (rematches included)
  socketRate: [60, 150]             // messages a second, burst
};

function origins(v) {
  const out = new Set();
  for (const s of String(v || '').split(',').map((x) => x.trim()).filter(Boolean)) {
    try { out.add(new URL(s).origin); } catch { throw new Error('ALLOWED_ORIGINS: "' + s + '" is not a web address. Use the form https://example.com'); }
  }
  return out;
}

function fromEnv(env, argv) {
  env = env || {}; argv = argv || [];
  const port = env.PORT === undefined || env.PORT === '' ? 8080 : Number(env.PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT must be a number from 1 to 65535');
  const hops = Number(env.TRUST_PROXY || 0);
  if (!Number.isInteger(hops) || hops < 0 || hops > 5) throw new Error('TRUST_PROXY must be 1 (behind one proxy) or left out');
  const office = argv.includes('--office');
  return {
    host: office ? '0.0.0.0' : env.HOST || '127.0.0.1',
    port,
    dataDir: path.resolve(env.DATA_DIR || path.join(ROOT, 'data')),
    allowedOrigins: origins(env.ALLOWED_ORIGINS),
    joinCode: String(env.JOIN_CODE || '').trim(),
    registration: String(env.REGISTRATION || 'open').trim().toLowerCase() === 'closed' ? 'closed' : 'open',
    trustProxy: hops,
    fast: env.CP_FAST === '1'
  };
}

function complete(o) {
  const cfg = Object.assign({ host: '127.0.0.1', port: 8080, dataDir: path.join(ROOT, 'data'), allowedOrigins: new Set(), joinCode: '', registration: 'open', trustProxy: 0, fast: false, scryptN: 32768, quiet: false }, o);
  cfg.root = ROOT;
  cfg.times = Object.assign({}, TIMES, cfg.fast ? { tourneyBreak: 60 } : null, o.times);
  cfg.limits = Object.assign({}, LIMITS, o.limits);
  return cfg;
}

module.exports = { ROOT, fromEnv, complete };
