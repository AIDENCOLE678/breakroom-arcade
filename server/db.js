'use strict';
/* The database: one SQLite file. All calls are synchronous, so a tx() block can never interleave with another request. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  name TEXT NOT NULL,
  pass_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('player', 'admin')),
  disabled INTEGER NOT NULL DEFAULT 0,
  temp_pass INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL DEFAULT 0,
  profile TEXT NOT NULL,
  inbox TEXT NOT NULL DEFAULT '[]',
  avatar TEXT NOT NULL DEFAULT 'p0',
  xp INTEGER NOT NULL DEFAULT 0, level INTEGER NOT NULL DEFAULT 1, rating INTEGER NOT NULL DEFAULT 1000,
  coins INTEGER NOT NULL DEFAULT 0, gems INTEGER NOT NULL DEFAULT 0,
  played INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0,
  league_week TEXT NOT NULL DEFAULT '', league_points INTEGER NOT NULL DEFAULT 0, league_tier INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL, seen_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, agent TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS signins (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, at INTEGER NOT NULL, agent TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS signins_user ON signins(user_id, id);
CREATE INDEX IF NOT EXISTS signins_at ON signins(at);
CREATE TABLE IF NOT EXISTS ledger (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, at INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('coins', 'gems')), why TEXT NOT NULL, delta INTEGER NOT NULL, balance INTEGER NOT NULL, note TEXT
) STRICT;
CREATE INDEX IF NOT EXISTS ledger_user ON ledger(user_id, id);
CREATE TABLE IF NOT EXISTS live_matches (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, venue TEXT NOT NULL, game TEXT NOT NULL, created_at INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS stakes (
  ref TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, amount INTEGER NOT NULL CHECK (amount > 0),
  created_at INTEGER NOT NULL, PRIMARY KEY (ref, user_id)
) STRICT;
CREATE TABLE IF NOT EXISTS history (
  id INTEGER PRIMARY KEY, match_id TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, at INTEGER NOT NULL,
  venue TEXT NOT NULL, game TEXT NOT NULL, kind TEXT NOT NULL, opp_id INTEGER, opp_name TEXT NOT NULL, opp_bot INTEGER NOT NULL,
  won INTEGER NOT NULL, code TEXT NOT NULL, coins INTEGER NOT NULL, xp INTEGER NOT NULL, rating INTEGER NOT NULL,
  UNIQUE (match_id, user_id)
) STRICT;
CREATE INDEX IF NOT EXISTS history_user ON history(user_id, id);
CREATE INDEX IF NOT EXISTS history_at ON history(at);
CREATE TABLE IF NOT EXISTS friends (
  from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, to_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  accepted INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (from_id, to_id)
) STRICT;
CREATE INDEX IF NOT EXISTS friends_to ON friends(to_id);
CREATE TABLE IF NOT EXISTS blocks (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, other_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at INTEGER NOT NULL, PRIMARY KEY (user_id, other_id)
) STRICT;
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY, at INTEGER NOT NULL, admin_id INTEGER, admin_name TEXT NOT NULL,
  action TEXT NOT NULL, target_id INTEGER, target_name TEXT, detail TEXT
) STRICT;
`;
const FILE = 'corner-pocket.sqlite', VERSION = 1, LOCK_FRESH = 30000;

function open(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, FILE), sql = new DatabaseSync(file);
  try {
    sql.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
    const v = sql.prepare('PRAGMA user_version').get().user_version;
    if (v > VERSION) throw new Error('This database was made by a newer version of Corner Pocket. Update the game files first.');
    sql.exec(SCHEMA);
    if (v < VERSION) sql.exec('PRAGMA user_version = ' + VERSION);
  } catch (e) { sql.close(); throw e; }

  const cache = new Map();                     // finite: every statement is written out in this code base
  function q(text) { let s = cache.get(text); if (!s) { s = sql.prepare(text); cache.set(text, s); } return s; }

  let inTx = false, after = [];
  /* run fn as one transaction. Work queued with afterCommit() runs once it is safely on disk. A nested tx joins the outer one. */
  function tx(fn) {
    if (inTx) return fn();
    let r;
    sql.exec('BEGIN IMMEDIATE'); inTx = true;
    try { r = fn(); sql.exec('COMMIT'); } catch (e) {
      after = [];
      try { sql.exec('ROLLBACK'); } catch { /* sqlite already rolled back */ }
      throw e;
    } finally { inTx = false; }
    const todo = after; after = [];
    todo.forEach((f) => f());
    return r;
  }
  function afterCommit(fn) { if (inTx) after.push(fn); else fn(); }

  /* Only one server may use a data folder: a second one would refund stakes that are still in play. */
  function lock() {
    const row = q('SELECT value FROM meta WHERE key = ?').get('lock'), me = { pid: process.pid, host: os.hostname() };
    if (row) {
      let l = null; try { l = JSON.parse(row.value); } catch { /* unreadable: take it over */ }
      const fresh = l && Date.now() - l.at < LOCK_FRESH, same = l && l.host === me.host;
      if (fresh && !(same && (l.pid === me.pid || !alive(l.pid)))) throw new Error('Corner Pocket is already running with this data folder (' + dataDir + ').');
    }
    beat();
  }
  function beat() { q('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run('lock', JSON.stringify({ pid: process.pid, host: os.hostname(), at: Date.now() })); }
  function unlock() { q('DELETE FROM meta WHERE key = ?').run('lock'); }
  function alive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }

  function backup(to) {
    if (fs.existsSync(to)) throw new Error('There is already a file at ' + to);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    q('VACUUM INTO ?').run(to);
  }
  function close() { cache.clear(); if (sql.isOpen) sql.close(); }
  return { file, q, tx, afterCommit, lock, beat, unlock, backup, close };
}

module.exports = { open };
