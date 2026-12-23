/*! Corner Pocket career: everything that can happen to a player's profile (coins, XP, store, rewards).
    Works on a plain JSON profile. The server runs it on database rows, guests run the same code on localStorage.
    Every action mutates the profile and returns { ok: true, events: [...] } or { ok: false, error: code } with nothing changed. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./economy.js'));
  else root.CornerPocketCareer = factory(root.CornerPocketEconomy);
})(typeof self !== 'undefined' ? self : this, function (E) {
  'use strict';
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayKey(ms) { var d = new Date(ms); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function monthKey(ms) { return dayKey(ms).slice(0, 7); }
  // the Monday (UTC) that starts the week
  function weekKey(ms) { var d = new Date(ms), w = (d.getUTCDay() + 6) % 7; return dayKey(ms - w * 864e5); }
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function no(error) { return { ok: false, error: error }; }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  var STAT0 = { played: 0, wins: 0, losses: 0, quits: 0, streak: 0, bestStreak: 0, pots: 0, banks: 0, combos: 0, fouls: 0, bestRun: 0, breakPots: 0, nineWins: 0, breakNines: 0, cleanWins: 0, tourneyWins: 0, coinsWon: 0, biggestWin: 0, bestRating: E.START.rating };
  function create(now) {
    var p = { v: 1, coins: E.START.coins, gems: E.START.gems, xp: 0, rating: E.START.rating, stats: {}, venueWins: {},
      owned: { cue: { house: 1 }, table: ['mahogany'], cloth: ['house'], balls: ['classic'], room: ['break-room'], avatar: [] },
      equip: { cue: 'house', table: 'venue', cloth: 'default', balls: 'classic', room: 'venue', avatar: 'p0' },
      daily: { last: '', streak: 0 }, wheel: { last: '' }, tip: { at: 0 }, bail: { at: 0 }, firstWin: '', missions: { day: '', list: [] }, ach: {},
      crates: { wood: 0, brass: 0, onyx: 0 }, league: { week: '', tier: 0, points: 0 }, season: { id: '', xp: 0, claimed: [] }, created: now || 0 };
    for (var k in STAT0) p.stats[k] = STAT0[k];
    return p;
  }
  /* fill in anything missing (older saves) and roll daily, weekly and monthly state forward. salt: a stable per-player string.
     Returns events for a finished league week. Call before reading or acting on a profile. */
  function refresh(p, now, salt) {
    var d = create(now), ev = [], k;
    for (k in d) if (p[k] === undefined || p[k] === null || typeof p[k] !== typeof d[k]) p[k] = d[k];
    for (k in d.stats) if (typeof p.stats[k] !== 'number') p.stats[k] = d.stats[k];
    ['owned', 'equip', 'crates'].forEach(function (s) { for (var j in d[s]) if (p[s][j] === undefined) p[s][j] = d[s][j]; });
    var lv = E.levelOf(p.xp), day = dayKey(now), wk = weekKey(now), mo = monthKey(now);
    if (p.missions.day !== day) {
      var pool = E.MISSIONS.slice(), seed = hash((salt || 'guest') + day), list = [];
      while (list.length < 3) { seed = Math.imul(seed ^ (seed >>> 15), 2246822519) >>> 0; var m = pool.splice(seed % pool.length, 1)[0]; if (!list.some(function (x) { return E.MISSION[x.id].metric === m.metric; })) list.push({ id: m.id, n: 0, done: false }); }
      p.missions = { day: day, list: list };
    }
    if (p.league.week !== wk) {
      if (p.league.week && p.league.points > 0) {
        var L = E.LEAGUES[p.league.tier], nt = E.leagueResult(p.league.tier, p.league.points), c = E.nice(L.coins * (100 + E.bestStake(lv) * 0.5));
        coins(p, c, 'league', ev); gems(p, L.gems, 'league', ev);
        ev.push({ type: 'league', from: p.league.tier, to: nt, points: p.league.points, coins: c, gems: L.gems });
        p.league.tier = nt;
      } else if (p.league.week) p.league.tier = E.leagueResult(p.league.tier, 0);
      p.league.week = wk; p.league.points = 0;
    }
    if (p.season.id !== mo) p.season = { id: mo, xp: 0, claimed: [] };
    return ev;
  }

  /* ---------- ledger helpers ---------- */
  function coins(p, n, why, ev) { if (!n) return; p.coins = Math.max(0, Math.min(E.MAX_COINS, p.coins + n)); ev.push({ type: 'coins', delta: n, why: why }); }
  function gems(p, n, why, ev) { if (!n) return; p.gems = Math.max(0, p.gems + n); ev.push({ type: 'gems', delta: n, why: why }); }
  function crate(p, kind, ev) { if (!kind) return; p.crates[kind] = (p.crates[kind] || 0) + 1; ev.push({ type: 'crate', crate: kind }); }
  function xp(p, n, why, ev) {
    if (!n) return;
    var r = E.applyXp(p.xp, n); p.xp = r.xp; if (n > 0) p.season.xp += n;      // the season track keeps going at the top level
    ev.push({ type: 'xp', delta: r.gained, asked: n, why: why });
    r.ups.forEach(function (u) { coins(p, u.coins, 'level', ev); gems(p, u.gems, 'level', ev); crate(p, u.crate, ev); ev.push({ type: 'level', level: u.level, reward: u }); });
  }
  function owns(p, type, id) {
    if (!own(E.ITEMS, type) || !own(E.ITEMS[type], id)) return false;
    var it = E.ITEMS[type][id];
    if (type === 'cue') return own(p.owned.cue, id);
    return it.via === 'free' || p.owned[type].indexOf(id) >= 0;
  }
  function grant(p, type, id, ev) { if (type === 'cue') p.owned.cue[id] = p.owned.cue[id] || 1; else if (p.owned[type].indexOf(id) < 0) p.owned[type].push(id); ev.push({ type: 'item', item: type, id: id }); }

  /* ---------- matches ---------- */
  function canPlay(p, venueId) { var v = own(E.VENUE, venueId) && E.VENUE[venueId]; if (!v) return no('no-venue'); if (E.levelOf(p.xp) < v.level) return no('level'); if (p.coins < v.stake) return no('coins'); return { ok: true, events: [] }; }
  function payStake(p, venueId) { var c = canPlay(p, venueId); if (!c.ok) return c; var ev = []; coins(p, -E.VENUE[venueId].stake, 'stake', ev); return { ok: true, events: ev }; }
  function refundStake(p, venueId) { var ev = []; coins(p, E.VENUE[venueId].stake, 'refund', ev); return { ok: true, events: ev }; }
  /* m: { venue, game, won, quit, tally, code, oppRating, friendly?, walkover? (the other player left almost at once), free? (tournament rounds: no pot, stake was the entry fee) }
     The stake must already have been taken with payStake. rnd decides the crate drop. */
  function settle(p, m, now, rnd) {
    var ev = [], v = E.VENUE[m.venue], s = p.stats, t = m.tally || {}, won = !!m.won, day = dayKey(now), lv0 = E.levelOf(p.xp), first = won && p.firstWin !== day, before = p.xp;
    if (m.friendly) return { ok: true, events: ev, xp: { lines: [], total: 0, before: before, after: before }, rating: 0, points: 0 };
    if (won && m.walkover) {
      if (!m.free) { coins(p, v.pot, 'pot', ev); s.coinsWon += v.stake; s.biggestWin = Math.max(s.biggestWin, v.stake); } s.played++; s.wins++;
      return { ok: true, events: ev, xp: { lines: [['They left before it got going', 0]], total: 0, before: before, after: before }, rating: 0, points: 0 };
    }
    s.played++; ['pots', 'banks', 'combos', 'fouls', 'breakPots'].forEach(function (k) { s[k] += t[k] || 0; });
    s.bestRun = Math.max(s.bestRun, t.bestRun || 0);
    if (won) { s.wins++; s.streak++; s.bestStreak = Math.max(s.bestStreak, s.streak); if (m.game === '9ball') s.nineWins++; if (m.code === 'nine-break') s.breakNines++; if (!t.fouls) s.cleanWins++; } else { s.losses++; s.streak = 0; if (m.quit) s.quits++; }
    var X = E.matchXp({ venue: v, won: won, quit: m.quit, tally: t, streak: s.streak, firstWin: first, rating: p.rating, oppRating: m.oppRating || p.rating, level: lv0 });
    var rd = E.ratingDelta(p.rating, m.oppRating || p.rating, won, s.played); p.rating += rd; s.bestRating = Math.max(s.bestRating, p.rating);
    if (won) {
      if (!m.free) { coins(p, v.pot, 'pot', ev); s.coinsWon += v.stake; s.biggestWin = Math.max(s.biggestWin, v.stake); }
      p.venueWins[v.id] = (p.venueWins[v.id] || 0) + 1;
      if (p.venueWins[v.id] >= 25 && !owns(p, 'room', v.id)) grant(p, 'room', v.id, ev);
      if (first) p.firstWin = day;
      crate(p, E.crateDrop(v.i, rnd || Math.random), ev);
    }
    var pts = won ? v.points : m.quit ? 0 : 2; p.league.points += pts;
    xp(p, X.total, 'match', ev);
    progress(p, { played: 1, wins: won ? 1 : 0, pots: t.pots || 0, banks: t.banks || 0, combos: t.combos || 0, breakPots: t.breakPots || 0, bestRun: t.bestRun || 0, nineWins: won && m.game === '9ball' ? 1 : 0, cleanWins: won && !t.fouls ? 1 : 0, streak: s.streak }, ev);
    return { ok: true, events: ev, xp: { lines: X.lines, total: X.total, before: before, after: p.xp }, rating: rd, points: pts };
  }
  function progress(p, d, ev) {
    p.missions.list.forEach(function (m) {
      var M = E.MISSION[m.id], was = m.n; if (!M || m.done) return;
      m.n = Math.min(M.goal, M.max ? Math.max(m.n, d[M.metric] || 0) : m.n + (d[M.metric] || 0));
      if (m.n >= M.goal && was < M.goal) ev.push({ type: 'mission', id: m.id });
    });
  }
  function tourneyPrize(p, tid, place, ev0) { var t = E.TOURNAMENTS.filter(function (x) { return x.id === tid; })[0], ev = ev0 || []; if (!t) return no('no-tournament'); if (place < 3) coins(p, t.prizes[place], 'tournament', ev); if (place === 0) { p.stats.tourneyWins++; crate(p, 'brass', ev); } return { ok: true, events: ev }; }
  function payTourney(p, tid) { var t = E.TOURNAMENTS.filter(function (x) { return x.id === tid; })[0], ev = []; if (!t) return no('no-tournament'); if (E.levelOf(p.xp) < t.level) return no('level'); if (p.coins < t.entry) return no('coins'); coins(p, -t.entry, 'tournament-entry', ev); return { ok: true, events: ev }; }

  /* ---------- store ---------- */
  function buy(p, type, id) {
    if (!own(E.ITEMS, type) || !own(E.ITEMS[type], id)) return no('no-item');
    var it = E.ITEMS[type][id], ev = [];
    if (owns(p, type, id)) return no('owned');
    if (it.via === 'crate' || it.via === 'season') return no('not-for-sale');
    if (E.levelOf(p.xp) < it.level) return no('level');
    if (it.gems) { if (p.gems < it.gems) return no('gems'); gems(p, -it.gems, 'store', ev); }
    else { if (p.coins < it.coins) return no('coins'); coins(p, -it.coins, 'store', ev); }
    grant(p, type, id, ev); return { ok: true, events: ev };
  }
  function equip(p, type, id) {
    if (!own(p.equip, type)) return no('no-item');
    var house = (type === 'table' || type === 'room') && id === 'venue' || type === 'cloth' && id === 'default';
    if (!house && !owns(p, type, id)) return no('not-owned');
    p.equip[type] = id; return { ok: true, events: [{ type: 'equip', item: type, id: id }] };
  }
  function upgradeCue(p, id) {
    if (!owns(p, 'cue', id)) return no('not-owned');
    var l = p.owned.cue[id], ev = []; if (l >= E.CUE_MAX) return no('max');
    var c = E.upgradeCost(id, l); if (p.coins < c) return no('coins');
    coins(p, -c, 'upgrade', ev); p.owned.cue[id] = l + 1; ev.push({ type: 'upgrade', id: id, level: l + 1 }); return { ok: true, events: ev };
  }
  function buyCoins(p, pack) { var k = E.COIN_PACKS.filter(function (x) { return x.id === pack; })[0], ev = []; if (!k) return no('no-item'); if (p.gems < k.gems) return no('gems'); gems(p, -k.gems, 'exchange', ev); coins(p, E.packCoins(pack, E.levelOf(p.xp)), 'exchange', ev); return { ok: true, events: ev }; }

  /* ---------- free rewards ---------- */
  function claimDaily(p, now) {
    var day = dayKey(now), ev = []; if (p.daily.last === day) return no('claimed');
    p.daily.streak = p.daily.last === dayKey(now - 864e5) ? p.daily.streak + 1 : 1; p.daily.last = day;
    var r = E.dailyReward(p.daily.streak - 1, E.levelOf(p.xp)); coins(p, r.coins, 'daily', ev); gems(p, r.gems, 'daily', ev); crate(p, r.crate, ev);
    return { ok: true, events: ev, reward: r };
  }
  function spin(p, now, rnd) {
    var day = dayKey(now), ev = [], free = p.wheel.last !== day;
    if (!free) { if (p.gems < E.WHEEL_COST) return no('gems'); gems(p, -E.WHEEL_COST, 'wheel', ev); } else p.wheel.last = day;
    var x = rnd() * 100, i = 0; while (i < E.WHEEL.length - 1 && x >= E.WHEEL[i].weight) { x -= E.WHEEL[i].weight; i++; }
    var z = E.wheelPrize(i, E.levelOf(p.xp)); coins(p, z.coins, 'wheel', ev); gems(p, z.gems, 'wheel', ev); crate(p, z.crate, ev);
    return { ok: true, events: ev, prize: z };
  }
  function claimTip(p, now) {
    var ev = [];
    if (p.coins < E.BAIL.below && now - p.bail.at >= E.BAIL.every) { p.bail.at = now; coins(p, E.BAIL.coins, 'bailout', ev); return { ok: true, events: ev }; }
    if (now - p.tip.at < E.TIP.every) return no('wait');
    p.tip.at = now; coins(p, E.tipJar(E.levelOf(p.xp)), 'tip', ev); return { ok: true, events: ev };
  }
  function claimMission(p, i) {
    if (typeof i !== 'number' || i % 1 || i < 0) return no('no-mission');
    var m = p.missions.list[i], ev = []; if (!m) return no('no-mission'); if (m.done) return no('claimed'); if (m.n < E.MISSION[m.id].goal) return no('not-done');
    m.done = true; var r = E.missionReward(m.id, E.levelOf(p.xp)); coins(p, r.coins, 'mission', ev); gems(p, r.gems, 'mission', ev); xp(p, r.xp, 'mission', ev); return { ok: true, events: ev, reward: r };
  }
  function metric(p, k) { return k === 'level' ? E.levelOf(p.xp) : k === 'cues' ? Object.keys(p.owned.cue).length : p.stats[k] || 0; }
  function achState(p) { return E.ACHIEVEMENTS.map(function (a) { var t = p.ach[a.id] || 0, max = t >= a.goals.length, g = a.goals[Math.min(t, a.goals.length - 1)], n = metric(p, a.metric); return { id: a.id, name: a.name, text: a.text.replace('{n}', E.fmt(g)), tier: t, tiers: a.goals.length, n: Math.min(n, g), goal: g, gems: max ? 0 : a.gems[t], ready: !max && n >= g, max: max }; }); }
  function claimAch(p, id) { var a = achState(p).filter(function (x) { return x.id === id; })[0], ev = []; if (!a) return no('no-achievement'); if (!a.ready) return no(a.max ? 'claimed' : 'not-done'); p.ach[id] = a.tier + 1; gems(p, a.gems, 'achievement', ev); return { ok: true, events: ev }; }
  function claimSeason(p, t) {
    t = Number(t); var ev = []; if (!(t >= 1 && t <= E.SEASON.tiers) || t % 1) return no('no-tier'); if (p.season.claimed.indexOf(t) >= 0) return no('claimed'); if (p.season.xp < t * E.SEASON.xpPer) return no('not-done');
    p.season.claimed.push(t); var r = E.seasonReward(t, E.levelOf(p.xp)); coins(p, r.coins, 'season', ev); gems(p, r.gems, 'season', ev); crate(p, r.crate, ev);
    if (r.cue) { if (owns(p, 'cue', r.cue)) gems(p, 50, 'season', ev); else grant(p, 'cue', r.cue, ev); }
    return { ok: true, events: ev, reward: r };
  }
  function openCrate(p, kind, rnd) {
    if (!own(E.CRATES, kind)) return no('no-crate'); if (!(p.crates[kind] > 0)) return no('none');
    var C = E.CRATES[kind], lv = E.levelOf(p.xp), ev = [], loot = { coins: 0, gems: 0, item: null, dupe: 0 }; p.crates[kind]--;
    loot.coins = E.nice(C.base + E.bestStake(lv) * (C.coins[0] + rnd() * (C.coins[1] - C.coins[0]))); loot.gems = C.gems[0] + Math.floor(rnd() * (C.gems[1] - C.gems[0] + 1));
    coins(p, loot.coins, 'crate', ev); gems(p, loot.gems, 'crate', ev);
    if (rnd() < C.item) {
      var w = C.rarity.map(function (r) { return E.RARITY[r].weight; }), x = rnd() * w.reduce(function (a, b) { return a + b; }, 0), ri = 0; while (ri < w.length - 1 && x >= w[ri]) { x -= w[ri]; ri++; }
      var rar = C.rarity[ri], pool = [];
      E.CATALOG.cue.forEach(function (c) { if (c.via === 'crate' && c.rarity === rar) pool.push(c, c, c); });
      ['cloth', 'balls', 'avatar'].forEach(function (t) { E.CATALOG[t].forEach(function (c) { if (c.via !== 'free' && c.rarity === rar && c.level <= lv + 10) pool.push(c); }); });
      if (pool.length) { var it = pool[Math.floor(rnd() * pool.length)]; loot.item = { type: it.type, id: it.id }; if (owns(p, it.type, it.id)) { loot.dupe = { common: 3, rare: 8, epic: 20, legendary: 60 }[rar]; gems(p, loot.dupe, 'duplicate', ev); } else grant(p, it.type, it.id, ev); }
    }
    return { ok: true, events: ev, loot: loot };
  }

  /* what the screens need, worked out from a profile */
  function summary(p, now) {
    var L = E.levelInfo(p.xp), t = p.coins < E.BAIL.below ? Math.min(p.bail.at + E.BAIL.every, p.tip.at + E.TIP.every) : p.tip.at + E.TIP.every;
    return { level: L, league: { tier: p.league.tier, name: E.LEAGUES[p.league.tier].name, points: p.league.points, next: E.leagueResult(p.league.tier, p.league.points) }, dailyReady: p.daily.last !== dayKey(now), wheelFree: p.wheel.last !== dayKey(now), tipAt: t, tipReady: now >= t,
      missionsReady: p.missions.list.filter(function (m) { return !m.done && m.n >= E.MISSION[m.id].goal; }).length, achReady: achState(p).filter(function (a) { return a.ready; }).length,
      seasonTier: Math.min(E.SEASON.tiers, Math.floor(p.season.xp / E.SEASON.xpPer)), seasonReady: Array.from({ length: Math.min(E.SEASON.tiers, Math.floor(p.season.xp / E.SEASON.xpPer)) }, function (_, i) { return i + 1; }).filter(function (n) { return p.season.claimed.indexOf(n) < 0; }).length,
      crates: p.crates.wood + p.crates.brass + p.crates.onyx, cueStats: E.cueStats(p.equip.cue, p.owned.cue[p.equip.cue]) };
  }
  return { create: create, refresh: refresh, summary: summary, canPlay: canPlay, payStake: payStake, refundStake: refundStake, settle: settle, payTourney: payTourney, tourneyPrize: tourneyPrize,
    owns: owns, buy: buy, equip: equip, upgradeCue: upgradeCue, buyCoins: buyCoins, claimDaily: claimDaily, spin: spin, claimTip: claimTip, claimMission: claimMission, achState: achState, claimAch: claimAch, claimSeason: claimSeason, openCrate: openCrate, dayKey: dayKey, weekKey: weekKey };
});
