'use strict';
/* node server/cli.js ... : owner's commands. Safe to use while the server is running. */
const path = require('node:path');
const Config = require('./config.js');
const { tempPassword } = require('./accounts.js');

const HELP = `Corner Pocket commands

  node server/cli.js create-admin <username>     make an admin (new account, or promote an existing player)
  node server/cli.js reset-password <username>   give a player a new temporary password
  node server/cli.js list                        list the accounts
  node server/cli.js backup [file]               save a copy of all the data
`;

async function main(argv) {
  const [what, arg] = argv, cfg = Config.complete(Config.fromEnv(process.env, []));
  if (!['create-admin', 'reset-password', 'list', 'backup'].includes(what)) { console.log(HELP); return what && what !== 'help' && what !== '--help' ? 1 : 0; }
  if ((what === 'create-admin' || what === 'reset-password') && !arg) { console.error('Add a username, for example: node server/cli.js ' + what + ' sam'); return 1; }
  const app = { cfg, log: console.error, hub: null };
  app.db = require('./db.js').open(cfg.dataDir); app.limits = require('./limits.js').create(cfg.limits);
  app.profiles = require('./profiles.js').create(app); app.accounts = require('./accounts.js').create(app);
  const { q, tx } = app.db;
  const audit = (action, u) => q("INSERT INTO audit (at, admin_id, admin_name, action, target_id, target_name) VALUES (?, NULL, 'command line', ?, ?, ?)").run(Date.now(), action, u.id, u.username);
  const show = (u, pw) => console.log('  Username: ' + u.username + '\n  Password: ' + pw + '\nWrite the password down now: it will not be shown again. Change it after signing in.');
  try {
    if (what === 'create-admin') {
      const u = app.accounts.byUsername(arg);
      if (u) {
        if (u.role === 'admin' && !u.disabled) { console.log(u.username + ' is already an admin.'); return 0; }
        tx(() => { q("UPDATE users SET role = 'admin', disabled = 0 WHERE id = ?").run(u.id); audit('make admin', u); });
        console.log(u.username + ' is now an admin. Their password has not changed.'); return 0;
      }
      const pw = tempPassword(), r = await app.accounts.add({ username: arg, password: pw, name: arg.slice(0, 16), role: 'admin', temp: true });
      if (r.error) { console.error('A username is 3 to 20 letters, numbers, dots, dashes or underscores.'); return 1; }
      audit('create admin', r.user); console.log('Admin created.'); show(r.user, pw); return 0;
    }
    if (what === 'reset-password') {
      const u = app.accounts.byUsername(arg); if (!u) { console.error('There is no player called ' + arg + '.'); return 1; }
      const pw = tempPassword(); await app.accounts.setPassword(u.id, pw, { temp: true }); audit('reset password', u);
      console.log('Password changed. They have been signed out everywhere.'); show(u, pw); return 0;
    }
    if (what === 'list') {
      const rows = q('SELECT username, name, role, disabled, level, coins, last_seen FROM users ORDER BY username COLLATE NOCASE').all();
      console.log(rows.length + ' account' + (rows.length === 1 ? '' : 's'));
      for (const u of rows) console.log('  ' + u.username.padEnd(21) + u.name.padEnd(18) + ('level ' + u.level).padEnd(11) + (u.coins.toLocaleString('en-GB') + ' coins').padEnd(26) + (u.last_seen ? new Date(u.last_seen).toISOString().slice(0, 10) : 'never').padEnd(12) + (u.disabled ? 'disabled' : u.role));
      return 0;
    }
    const file = path.resolve(arg || path.join(cfg.dataDir, 'backups', 'corner-pocket-' + new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-') + '.sqlite'));
    app.db.backup(file); console.log('Backup saved to ' + file); return 0;
  } finally { app.db.close(); }
}
main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { console.error(e.message || e); process.exitCode = 1; });
