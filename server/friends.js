'use strict';
/* Friends: requests, acceptance, blocking. */
const MAX_LINKS = 300;

function create(app) {
  const { db, accounts, limits } = app, { q } = db;

  function idsOf(uid) { return q('SELECT CASE WHEN from_id = :u THEN to_id ELSE from_id END AS id FROM friends WHERE accepted = 1 AND (from_id = :u OR to_id = :u)').all({ u: uid }).map((r) => r.id); }
  /* true if either of them has blocked the other */
  function blocked(a, b) { return !!q('SELECT 1 AS x FROM blocks WHERE (user_id = :a AND other_id = :b) OR (user_id = :b AND other_id = :a) LIMIT 1').get({ a, b }); }
  function status(uid) { return !app.hub.online(uid) ? 'offline' : app.matches.busy(uid) ? 'playing' : 'online'; }

  function list(uid) {
    const out = { ok: true, friends: [], incoming: [], outgoing: [] };
    const rows = q(`SELECT u.id, u.username, u.name, u.avatar, u.level, u.rating, f.accepted, f.from_id FROM friends f
      JOIN users u ON u.id = CASE WHEN f.from_id = :u THEN f.to_id ELSE f.from_id END
      WHERE (f.from_id = :u OR f.to_id = :u) AND u.disabled = 0 ORDER BY u.name COLLATE NOCASE LIMIT 700`).all({ u: uid });
    for (const r of rows) {
      const f = { id: r.id, username: r.username, name: r.name, avatar: r.avatar, level: r.level, rating: r.rating };
      if (r.accepted) { f.status = status(r.id); out.friends.push(f); } else (r.from_id === uid ? out.outgoing : out.incoming).push(f);
    }
    const order = { online: 0, playing: 1, offline: 2 };
    out.friends.sort((a, b) => order[a.status] - order[b.status]);
    return out;
  }

  const link = (a, b) => q('SELECT * FROM friends WHERE (from_id = :a AND to_id = :b) OR (from_id = :b AND to_id = :a)').get({ a, b });
  const unlink = (a, b) => q('DELETE FROM friends WHERE (from_id = :a AND to_id = :b) OR (from_id = :b AND to_id = :a)').run({ a, b }).changes;
  function tell(...ids) { ids.forEach((id) => app.hub.send(id, { t: 'friends' })); }

  function act(uid, o) {
    const what = o.do;
    if (what === 'add') {
      if (!limits.friendAdd.take(uid)) return { ok: false, error: 'rate' };
      const u = accounts.byUsername(typeof o.username === 'string' ? o.username.trim() : '');
      if (!u || u.disabled) return { ok: false, error: 'no-user' };
      if (u.id === uid) return { ok: false, error: 'self' };
      if (q('SELECT 1 AS x FROM blocks WHERE user_id = ? AND other_id = ?').get(u.id, uid)) return { ok: false, error: 'no-user' };   // do not say they blocked you
      const l = link(uid, u.id);
      if (l && (l.accepted || l.from_id === uid)) return { ok: false, error: 'already' };
      if (!l && q('SELECT COUNT(*) AS n FROM friends WHERE from_id = :u OR to_id = :u').get({ u: uid }).n >= MAX_LINKS) return { ok: false, error: 'full' };
      db.tx(() => {
        q('DELETE FROM blocks WHERE user_id = ? AND other_id = ?').run(uid, u.id);
        if (l) q('UPDATE friends SET accepted = 1, at = ? WHERE from_id = ? AND to_id = ?').run(Date.now(), u.id, uid);          // they had already asked you
        else q('INSERT INTO friends (from_id, to_id, accepted, at) VALUES (?, ?, 0, ?)').run(uid, u.id, Date.now());
      });
      tell(u.id); return list(uid);
    }
    const id = typeof o.id === 'object' ? NaN : Number(o.id);
    if (!['accept', 'decline', 'remove', 'block', 'unblock'].includes(what)) return { ok: false, error: 'bad-action' };
    if (!Number.isSafeInteger(id) || id < 1) return { ok: false, error: 'no-user' };
    if (id === uid) return { ok: false, error: 'self' };
    if (what === 'accept') { if (!q('UPDATE friends SET accepted = 1, at = ? WHERE from_id = ? AND to_id = ? AND accepted = 0').run(Date.now(), id, uid).changes) return { ok: false, error: 'no-request' }; }
    else if (what === 'decline') q('DELETE FROM friends WHERE from_id = ? AND to_id = ? AND accepted = 0').run(id, uid);
    else if (what === 'remove') unlink(uid, id);
    else if (what === 'unblock') q('DELETE FROM blocks WHERE user_id = ? AND other_id = ?').run(uid, id);
    else {
      if (!accounts.byId(id)) return { ok: false, error: 'no-user' };
      db.tx(() => { unlink(uid, id); q('INSERT OR IGNORE INTO blocks (user_id, other_id, at) VALUES (?, ?, ?)').run(uid, id, Date.now()); });
      app.matches.dropChallengesBetween(uid, id);
    }
    tell(id); return list(uid);
  }
  return { list, act, idsOf, blocked };
}
module.exports = { create };
