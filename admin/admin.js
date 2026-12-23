/* Corner Pocket admin page. Text from the server is only ever placed with textContent, never as HTML. */
(function () {
  'use strict';
  var E = window.CornerPocketEconomy, KEY = 'cornerPocket.admin.v1', token = null, me = null;
  try { token = sessionStorage.getItem(KEY); } catch (e) { /* storage blocked: stay signed in until the page closes */ }
  function $(id) { return document.getElementById(id); }
  /* el('td', { class: 'num' }, 'text', node, ...) */
  function el(tag, attrs) {
    var n = document.createElement(tag), k, i;
    for (k in attrs || {}) if (k === 'on') Object.keys(attrs.on).forEach(function (ev) { n.addEventListener(ev, attrs.on[ev]); }); else if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) n.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    for (i = 2; i < arguments.length; i++) if (arguments[i] !== null && arguments[i] !== undefined && arguments[i] !== false) n.append(arguments[i]);
    return n;
  }

  /* ---------- words and numbers ---------- */
  var ERRORS = { network: 'The server did not answer. Is it running?', server: 'Something went wrong on the server.', rate: 'Too many tries. Wait a few minutes and try again.', 'bad-login': 'That username and password do not match.', disabled: 'That account is disabled.', forbidden: 'You are not an admin any more.',
    'bad-username': 'A username is 3 to 20 letters, numbers, dots, dashes or underscores.', 'bad-name': 'A display name is 2 to 16 letters, numbers and simple punctuation.', 'username-taken': 'That username is already in use.', 'bad-password': 'A password needs at least 8 characters.', 'no-user': 'That player does not exist.',
    self: 'You cannot do that to your own account.', 'bad-amount': 'Enter a whole number of coins or gems.', 'bad-reason': 'Give a short reason. It is kept in the log.' };
  function say(code) { return ERRORS[code] || 'That did not work (' + code + ').'; }
  var WHY = { welcome: 'Welcome gift', stake: 'Stake', pot: 'Pot won', refund: 'Stake returned', level: 'Level up', daily: 'Daily reward', tip: 'Tip jar', bailout: 'On the house', wheel: 'Prize wheel', mission: 'Mission', achievement: 'Achievement', season: 'Season track', crate: 'Crate', duplicate: 'Duplicate item', league: 'League reward', store: 'Store', upgrade: 'Cue upgrade', exchange: 'Gems for coins', tournament: 'Tournament prize', 'tournament-entry': 'Tournament entry', admin: 'Changed by an admin' };
  function full(n) { return Math.round(n).toLocaleString('en-GB'); }
  function signed(n) { return el('span', { class: n > 0 ? 'up' : n < 0 ? 'down' : null }, (n > 0 ? '+' : n < 0 ? '\u2212' : '') + full(Math.abs(n))); }
  function when(ms) { if (!ms) return 'Never'; var d = new Date(ms), o = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }; if (d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric'; return d.toLocaleString('en-GB', o); }
  function ago(ms) { if (!ms) return 'Never'; var s = (Date.now() - ms) / 1000; return s < 90 ? 'Just now' : s < 5400 ? Math.round(s / 60) + ' min ago' : s < 129600 ? Math.round(s / 3600) + ' hours ago' : s < 2592000 ? Math.round(s / 86400) + ' days ago' : when(ms); }
  function venue(id) { return E && E.VENUE[id] ? E.VENUE[id].name : id; }
  function status(p) { return p.status.charAt(0).toUpperCase() + p.status.slice(1); }

  /* ---------- talking to the server ---------- */
  function call(method, path, body) {
    var h = {}; if (body) h['Content-Type'] = 'application/json'; if (token) h.Authorization = 'Bearer ' + token;
    return fetch('/api/' + path, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' })
      .then(function (r) { return r.json().catch(function () { return { ok: false, error: 'server' }; }).then(function (j) { if (me && (j.error === 'bad-session' || j.error === 'forbidden')) signedOut(j.error === 'forbidden' ? say('forbidden') : 'You were signed out. Sign in again.'); return j; }); })
      .catch(function () { return { ok: false, error: 'network' }; });
  }
  function get(p) { return call('GET', 'admin/' + p); }
  function post(p, b) { return call('POST', 'admin/' + p, b || {}); }
  function keep(t) { token = t; try { if (t) sessionStorage.setItem(KEY, t); else sessionStorage.removeItem(KEY); } catch (e) { /* storage blocked */ } }

  /* ---------- signing in and out ---------- */
  function signedOut(text) { keep(null); me = null; clearInterval(poll); [$('detail'), $('box')].forEach(function (d) { if (d.open) d.close(); }); $('desk').hidden = true; $('signin').hidden = false; $('si-error').textContent = text || ''; $('si-pass').value = ''; $('si-user').focus(); }
  var poll = 0;
  function open(user) {
    me = user; $('signin').hidden = true; $('desk').hidden = false; $('who').textContent = 'Signed in as ' + user.username; $('temp-warning').hidden = !user.tempPassword;
    refresh(); clearInterval(poll); poll = setInterval(function () { if (!document.hidden) refresh(true); }, 15000);
  }
  $('signin-form').addEventListener('submit', function (e) {
    e.preventDefault(); var b = this.querySelector('button'), err = $('si-error'); err.textContent = ''; b.disabled = true;
    call('POST', 'login', { username: $('si-user').value.trim(), password: $('si-pass').value }).then(function (j) {
      b.disabled = false; if (!j.ok) { err.textContent = say(j.error); return; }
      if (j.user.role !== 'admin') { token = j.token; call('POST', 'logout', {}); token = null; err.textContent = 'That is a player account, not an admin.'; return; }
      $('si-pass').value = ''; keep(j.token); open(j.user);
    });
  });
  $('signout').addEventListener('click', function () { call('POST', 'logout', {}); signedOut(); });

  /* ---------- small dialogs ---------- */
  function box(title) { var b = $('box-body'); b.replaceChildren(el('h2', { id: 'box-title' }, title)); for (var i = 1; i < arguments.length; i++) if (arguments[i]) b.append(arguments[i]); if (!$('box').open) $('box').showModal(); }
  function closeBox() { $('box').close(); }
  function cancel(text) { return el('button', { type: 'button', class: 'btn', on: { click: closeBox } }, text || 'Cancel'); }
  function confirmBox(title, text, label, danger, go) {
    var err = el('p', { class: 'error', role: 'alert' }), yes = el('button', { type: 'button', class: 'btn ' + (danger ? 'btn-danger' : 'btn-gold') }, label);
    yes.addEventListener('click', function () { yes.disabled = true; go().then(function (j) { yes.disabled = false; if (!j.ok) err.textContent = say(j.error); }); });
    box(title, el('p', { class: 'muted' }, text), err, el('div', { class: 'foot' }, cancel(), yes));
  }
  /* fields: [{ id, label, type, max, auto, hint }] ; go(values) -> promise of a reply */
  function formBox(title, text, fields, label, go) {
    var err = el('p', { class: 'error', role: 'alert' }), b = el('button', { type: 'submit', class: 'btn btn-gold' }, label), f = el('form', { novalidate: true }), inputs = {};
    if (text) f.append(el('p', { class: 'muted' }, text));
    fields.forEach(function (x) { inputs[x.id] = el('input', { type: x.type || 'text', maxlength: x.max, autocomplete: x.auto || 'off', autocapitalize: 'none', spellcheck: 'false' }); f.append(el('label', null, x.label, inputs[x.id], x.hint && el('span', { class: 'muted small' }, x.hint))); });
    f.append(err, el('div', { class: 'foot' }, cancel(), b));
    f.addEventListener('submit', function (e) { e.preventDefault(); err.textContent = ''; b.disabled = true; var v = {}; Object.keys(inputs).forEach(function (k) { v[k] = inputs[k].value; }); go(v).then(function (j) { b.disabled = false; if (!j.ok) err.textContent = say(j.error); }); });
    box(title, f); inputs[fields[0].id].focus();
  }
  function secretBox(username, password) {
    var copy = el('button', { type: 'button', class: 'btn' }, 'Copy');
    copy.addEventListener('click', function () {
      var done = function () { copy.textContent = 'Copied'; };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(password).then(done, function () {}); else { var r = document.createRange(); r.selectNodeContents(code); var s = getSelection(); s.removeAllRanges(); s.addRange(r); if (document.execCommand('copy')) done(); }
    });
    var code = el('div', { class: 'secret' }, password);
    box('Temporary password', el('p', { class: 'muted' }, 'Pass this on to ' + username + '. It is shown once only, and they should change it after signing in.'), code, el('div', { class: 'foot' }, copy, el('button', { type: 'button', class: 'btn btn-gold', on: { click: closeBox } }, 'Done')));
  }
  var toastT = 0;
  function toast(text) { var t = $('toast'); t.textContent = text; t.setAttribute('popover', 'manual'); try { if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); } catch (e) { /* older browser: it shows under an open dialog */ } t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); try { t.hidePopover(); } catch (e) { /* as above */ } }, 3200); }
  $('change-pass').addEventListener('click', function () {
    formBox('Change your password', 'This signs you out on your other devices.', [{ id: 'old', label: 'Current password', type: 'password', max: 200, auto: 'current-password' }, { id: 'new', label: 'New password', type: 'password', max: 200, auto: 'new-password', hint: 'At least 8 characters.' }], 'Change password', function (v) {
      return call('POST', 'password', v).then(function (j) { if (j.ok) { me = j.user; $('temp-warning').hidden = true; closeBox(); toast('Password changed'); } else if (j.error === 'bad-login') return { ok: false, error: 'bad-old' }; return j; });
    });
  });
  ERRORS['bad-old'] = 'The current password is not right.';

  /* ---------- overview ---------- */
  function showOverview() {
    return get('overview').then(function (o) {
      if (!o.ok) { if (o.error === 'network') toast(say('network')); return; }
      var S = [['Players', full(o.players)], ['Online now', full(o.online), true], ['In a match', full(o.playing), true], ['Active this week', full(o.active7)], ['Matches today', full(o.matchesToday)], ['Sign-ins today', full(o.signinsToday)], ['Coins in circulation', E.fmt(o.coins), false, full(o.coins)], ['Gems', E.fmt(o.gems), false, full(o.gems)]];
      $('overview').replaceChildren.apply($('overview'), S.map(function (s) { return el('div', { class: s[2] ? 'live' : null, title: s[3] }, el('dt', null, s[0]), el('dd', null, s[1])); }));
    });
  }

  /* ---------- players ---------- */
  var COLS = [['name', 'Player'], ['level', 'Level', 'num'], ['coins', 'Coins', 'num'], ['gems', 'Gems', 'num opt'], ['rating', 'Rating', 'num opt'], ['played', 'Played', 'num opt'], ['wins', 'Wins', 'num opt'], ['lastSeen', 'Last seen', 'opt'], ['status', 'Status']];
  var view = { q: '', sort: 'lastSeen', dir: 'desc', page: 1 }, ask = 0;
  function showPlayers() {
    var n = ++ask;
    return get('players?q=' + encodeURIComponent(view.q) + '&sort=' + view.sort + '&dir=' + view.dir + '&page=' + view.page).then(function (j) {
      if (!j.ok || n !== ask) return; view.page = j.page;
      var had = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.key : null;
      $('players').tHead.rows[0].replaceChildren.apply($('players').tHead.rows[0], COLS.map(function (c) {
        var on = view.sort === c[0];
        return el('th', { class: 'sort ' + (c[2] || ''), scope: 'col', 'aria-sort': on ? (view.dir === 'asc' ? 'ascending' : 'descending') : null }, el('button', { type: 'button', 'data-key': 'sort-' + c[0], on: { click: function () { if (on) view.dir = view.dir === 'asc' ? 'desc' : 'asc'; else { view.sort = c[0]; view.dir = c[0] === 'name' ? 'asc' : 'desc'; } view.page = 1; showPlayers(); } } }, c[1]));
      }));
      $('players').tBodies[0].replaceChildren.apply($('players').tBodies[0], j.rows.map(function (p) {
        return el('tr', { on: { click: function () { showPlayer(p.id); } } },
          el('td', null, el('button', { type: 'button', class: 'name', 'data-key': 'p-' + p.id }, p.name), p.role === 'admin' && el('span', { class: 'tag admin' }, 'Admin'), el('span', { class: 'sub' }, p.username)),
          el('td', { class: 'num' }, String(p.level)), el('td', { class: 'num', title: full(p.coins) }, E.fmt(p.coins)), el('td', { class: 'num opt' }, full(p.gems)), el('td', { class: 'num opt' }, full(p.rating)), el('td', { class: 'num opt' }, full(p.played)), el('td', { class: 'num opt' }, full(p.wins)),
          el('td', { class: 'opt', title: when(p.lastSeen) }, ago(p.lastSeen)), el('td', null, el('span', { class: 'tag ' + p.status }, status(p))));
      }));
      if (had) { var again = document.querySelector('[data-key="' + had + '"]'); if (again) again.focus(); }
      $('players').parentNode.hidden = !j.rows.length; $('players-empty').hidden = !!j.rows.length; $('players-empty').textContent = view.q ? 'No player matches \u201c' + view.q + '\u201d.' : 'No players yet.';
      pages($('players-pages'), j, function (p) { view.page = p; showPlayers(); });
    });
  }
  function pages(box, j, go) {
    if (j.pages < 2) return box.replaceChildren();
    box.replaceChildren(el('button', { type: 'button', class: 'btn', disabled: j.page <= 1, on: { click: function () { go(j.page - 1); } } }, 'Previous'), 'Page ' + j.page + ' of ' + j.pages, el('button', { type: 'button', class: 'btn', disabled: j.page >= j.pages, on: { click: function () { go(j.page + 1); } } }, 'Next'));
  }
  var typing = 0; $('search').addEventListener('input', function () { clearTimeout(typing); var v = this.value.trim(); typing = setTimeout(function () { view.q = v; view.page = 1; showPlayers(); }, 200); });
  $('add').addEventListener('click', function () {
    formBox('Add a player', 'They get a temporary password that you pass on.', [{ id: 'username', label: 'Username', max: 20, hint: 'Letters, numbers, dots, dashes and underscores.' }, { id: 'name', label: 'Display name', max: 16, hint: 'What others see. Leave empty to use the username.' }], 'Create account', function (v) {
      return post('create', { username: v.username.trim(), name: v.name.trim() }).then(function (j) { if (j.ok) { refresh(); secretBox(j.player.username, j.password); } return j; });
    });
  });

  /* ---------- one player ---------- */
  var openId = null;
  function table(title, heads, rows, none) {
    return el('section', { class: 'block' }, el('h3', null, title), rows.length ? el('div', { class: 'table-wrap' }, el('table', null, el('thead', null, add(el('tr'), heads.map(function (h) { return el('th', { scope: 'col', class: h[1] }, h[0]); }))), add(el('tbody'), rows))) : el('p', { class: 'empty' }, none));
  }
  function add(node, kids) { node.append.apply(node, kids); return node; }
  function showPlayer(id, quiet) {
    return get('player/' + id).then(function (j) {
      if (!j.ok) { toast(say(j.error)); return; }
      var p = j.player, mine = me && p.id === me.id, d = $('detail'); openId = id;
      function done(text) { return function (r) { if (r.ok) { closeBox(); toast(text); refresh(); showPlayer(id, true); } return r; }; }
      var acts = mine ? el('p', { class: 'muted small' }, 'This is you. You cannot disable, demote or reset your own account here.') : el('div', { class: 'actions' },
        el('button', { type: 'button', class: 'btn', on: { click: function () { confirmBox('Reset password?', p.name + ' (' + p.username + ') will be signed out everywhere and will need the new temporary password.', 'Reset password', false, function () { return post('reset', { id: id }).then(function (r) { if (r.ok) { refresh(); showPlayer(id, true); secretBox(p.username, r.password); } return r; }); }); } } }, 'Reset password'),
        p.role === 'admin' ? el('button', { type: 'button', class: 'btn', on: { click: function () { confirmBox('Remove admin?', p.name + ' keeps their account but can no longer open this page.', 'Remove admin', false, function () { return post('role', { id: id, role: 'player' }).then(done(p.name + ' is a player again')); }); } } }, 'Remove admin')
          : el('button', { type: 'button', class: 'btn', disabled: p.status === 'disabled', on: { click: function () { confirmBox('Make admin?', p.name + ' will be able to see and change every account, including coins and passwords.', 'Make admin', false, function () { return post('role', { id: id, role: 'admin' }).then(done(p.name + ' is now an admin')); }); } } }, 'Make admin'),
        p.status === 'disabled' ? el('button', { type: 'button', class: 'btn', on: { click: function () { post('status', { id: id, disabled: false }).then(done(p.name + ' can sign in again')).then(function (r) { if (!r.ok) toast(say(r.error)); }); } } }, 'Enable account')
          : el('button', { type: 'button', class: 'btn btn-danger', on: { click: function () { confirmBox('Disable account?', p.name + ' will be signed out and cannot sign in until you enable the account. Nothing is deleted. If they are in a match, they lose it unless you enable them within 45 seconds.', 'Disable account', true, function () { return post('status', { id: id, disabled: true }).then(done(p.name + ' is disabled')); }); } } }, 'Disable account'));
      var kept = quiet && $('d-body').firstChild ? $('adjust-form') : null, top = quiet ? d.scrollTop : 0;
      $('d-body').replaceChildren(
        el('div', { class: 'd-head' }, el('div', null, el('h2', { id: 'd-name' }, p.name), el('span', { class: 'muted' }, p.username), el('div', { class: 'tags' }, el('span', { class: 'tag ' + p.status }, status(p)), p.role === 'admin' && el('span', { class: 'tag admin' }, 'Admin'), p.tempPassword && el('span', { class: 'tag' }, 'Temporary password'))), el('button', { type: 'button', class: 'btn', on: { click: function () { d.close(); } } }, 'Close')),
        add(el('dl', { class: 'facts' }), [['Coins', full(p.coins)], ['Gems', full(p.gems)], ['Level', String(p.level)], ['Rating', full(p.rating)], ['Matches', full(p.played) + ' (' + full(p.wins) + ' won)'], ['Last seen', ago(p.lastSeen)], ['Joined', when(p.created)], ['Signed-in devices', String(j.sessions)]].map(function (f) { return el('div', null, el('dt', null, f[0]), el('dd', null, f[1])); })),
        acts, kept && kept.dataset.id === String(id) ? kept : adjustForm(p),
        table('Recent matches', [['When'], ['Opponent'], ['Table', 'opt'], ['Result'], ['Coins', 'num']], j.matches.map(function (m) { return el('tr', null, el('td', null, when(m.at)), el('td', null, m.oppName, m.oppBot && el('span', { class: 'sub' }, 'House player')), el('td', { class: 'opt' }, venue(m.venue), el('span', { class: 'sub' }, m.tourney ? 'Tournament' : m.friendly ? 'Friendly' : m.game === '9ball' ? '9-ball' : '8-ball')), el('td', { class: m.won ? 'up' : 'down' }, m.won ? 'Won' : 'Lost'), el('td', { class: 'num' }, signed(m.coins))); }), 'No matches yet.'),
        table('Coins and gems', [['When'], ['What for'], ['Change', 'num'], ['Balance', 'num']], j.ledger.map(function (l) { return el('tr', null, el('td', null, when(l.at)), el('td', null, WHY[l.why] || l.why, l.note && el('span', { class: 'sub' }, l.note)), el('td', { class: 'num' }, signed(l.delta), ' ' + l.kind), el('td', { class: 'num' }, full(l.balance))); }), 'Nothing yet.'),
        table('Recent sign-ins', [['When'], ['Browser']], j.signins.map(function (s) { return el('tr', null, el('td', null, when(s.at)), el('td', null, s.agent)); }), 'Has not signed in yet.'),
        table('Admin changes', [['When'], ['Admin'], ['Action']], j.audit.map(function (a) { return el('tr', null, el('td', null, when(a.at)), el('td', null, a.admin), el('td', null, a.action.charAt(0).toUpperCase() + a.action.slice(1), a.detail && el('span', { class: 'sub' }, a.detail))); }), 'None.'));
      if (!d.open) d.showModal(); d.scrollTop = top;
    });
  }
  function adjustForm(p) {
    var coins = el('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', maxlength: 22 }), gems = el('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', maxlength: 12 }), why = el('input', { type: 'text', maxlength: 200, autocomplete: 'off' }), err = el('p', { class: 'error', role: 'alert' }), b = el('button', { type: 'submit', class: 'btn btn-gold' }, 'Save change');
    var give = el('input', { type: 'radio', name: 'way', value: 'give', checked: true }), take = el('input', { type: 'radio', name: 'way', value: 'take' });
    function num(i) { var s = i.value.replace(/[\s,]/g, ''); return s === '' ? 0 : /^\d+$/.test(s) ? Number(s) : NaN; }
    return el('form', { id: 'adjust-form', class: 'adjust', 'data-id': p.id, novalidate: true, on: { submit: function (e) {
      e.preventDefault(); err.textContent = ''; var c = num(coins), g = num(gems), s = take.checked ? -1 : 1;
      if (!Number.isSafeInteger(c) || !Number.isSafeInteger(g) || (!c && !g)) { err.textContent = say('bad-amount'); return; }
      b.disabled = true; post('give', { id: p.id, coins: c * s || 0, gems: g * s || 0, reason: why.value }).then(function (r) { b.disabled = false; if (!r.ok) { err.textContent = say(r.error); return; } coins.value = gems.value = why.value = ''; toast('Balance is now ' + full(r.player.coins) + ' coins and ' + full(r.player.gems) + ' gems'); refresh(); showPlayer(p.id, true); });
    } } }, el('h3', null, 'Coins and gems'), el('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Give or take' }, el('label', null, give, 'Give'), el('label', null, take, 'Take')),
      el('div', { class: 'row' }, el('label', null, 'Coins', coins), el('label', null, 'Gems', gems)), el('label', null, 'Reason', why), err, el('div', null, b));
  }
  $('detail').addEventListener('close', function () { openId = null; });
  $('detail').addEventListener('click', function (e) { if (e.target === this) this.close(); });

  /* ---------- log and tabs ---------- */
  var logPage = 1;
  function showAudit() {
    return get('audit?page=' + logPage).then(function (j) {
      if (!j.ok) return;
      $('audit').tBodies[0].replaceChildren.apply($('audit').tBodies[0], j.rows.map(function (a) { return el('tr', null, el('td', null, when(a.at)), el('td', null, a.admin), el('td', null, a.action.charAt(0).toUpperCase() + a.action.slice(1)), el('td', null, a.targetId ? el('button', { type: 'button', class: 'name', on: { click: function () { showPlayer(a.targetId); } } }, a.target) : ''), el('td', null, a.detail || '')); }));
      $('audit').parentNode.hidden = !j.rows.length; $('audit-empty').hidden = !!j.rows.length; pages($('audit-pages'), j, function (p) { logPage = p; showAudit(); });
    });
  }
  var tabs = [['tab-players', 'panel-players'], ['tab-audit', 'panel-audit']], tab = 0;
  function pick(i, focus) { tab = i; tabs.forEach(function (t, k) { $(t[0]).setAttribute('aria-selected', String(k === i)); $(t[0]).tabIndex = k === i ? 0 : -1; $(t[1]).hidden = k !== i; }); if (focus) $(tabs[i][0]).focus(); refresh(); }
  tabs.forEach(function (t, i) { $(t[0]).addEventListener('click', function () { pick(i); }); $(t[0]).addEventListener('keydown', function (e) { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') pick(1 - i, true); }); });
  function refresh(timer) { showOverview(); if (tab === 0) showPlayers(); else showAudit(); if (timer && openId && !$('box').open && !$('d-body').contains(document.activeElement)) showPlayer(openId, true); }

  if (token) call('GET', 'me').then(function (j) { if (j.ok && j.user.role === 'admin') open(j.user); else signedOut(j.error === 'network' ? say('network') : ''); }); else signedOut();
})();
