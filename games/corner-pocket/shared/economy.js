/*! Corner Pocket economy: every number in the progression system, in one place.
    Levels 1-100, XP rules, coin tables, store catalogue, rewards. Pure data and pure functions, shared by browser and server.
    See docs/PROGRESSION.md for the plain-English version. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CornerPocketEconomy = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var MAX_LEVEL = 100, MAX_COINS = 900000000000000;      // 900T: safely inside JavaScript's exact integers
  function r5(n) { return Math.round(n / 5) * 5; }
  // round to something a person would print on a price tag: two significant figures
  function nice(n) { if (n < 100) return r5(n); var p = Math.pow(10, Math.floor(Math.log(n) / Math.LN10) - 1); return Math.round(n / p) * p; }

  /* ---------- levels ---------- */
  // XP needed to go from level n to n + 1
  function xpNeed(n) { return n >= MAX_LEVEL ? 0 : r5(100 + 40 * (n - 1) + 2.2 * (n - 1) * (n - 1)); }
  var FLOOR = [0, 0]; (function () { for (var n = 2; n <= MAX_LEVEL; n++) FLOOR[n] = FLOOR[n - 1] + xpNeed(n - 1); })();
  function levelFloor(n) { return FLOOR[Math.max(1, Math.min(MAX_LEVEL, n))]; }
  function levelOf(xp) { var lo = 1, hi = MAX_LEVEL; while (lo < hi) { var m = (lo + hi + 1) >> 1; if (FLOOR[m] <= xp) lo = m; else hi = m - 1; } return lo; }
  function levelInfo(xp) {
    var lv = levelOf(xp), need = xpNeed(lv), into = xp - FLOOR[lv];
    return { level: lv, into: into, need: need, pct: need ? Math.min(1, into / need) : 1, toNext: need ? need - into : 0, max: lv >= MAX_LEVEL, title: titleOf(lv) };
  }
  var TITLES = ['Rookie', 'Trainee', 'Regular', 'Chalk Hand', 'Rail Runner', 'Angle Finder', 'Table Captain', 'Breaker', 'Cue Smith', 'Shot Caller',
    'Bank Manager', 'Closer', 'Night Shift Ace', 'Hall Champion', 'Grandmaster', 'Felt Baron', 'Break Boss', 'Icon', 'Immortal', 'Living Legend'];
  function titleOf(lv) { return lv >= MAX_LEVEL ? 'Corner Office' : TITLES[Math.min(TITLES.length - 1, Math.floor((lv - 1) / 5))]; }

  /* ---------- venues: the coin tables. stake is per person, the winner takes both ---------- */
  // the table and cloth each venue provides
  var VENUE_LOOK = { 'break-room': ['oak', 'house'], 'vending-alley': ['steel', 'racing'], 'mail-room': ['oak', 'burgundy'], 'loading-bay': ['steel', 'tournament'], 'night-canteen': ['mahogany', 'house'], 'print-works': ['walnut', 'slate'], 'rooftop': ['walnut', 'racing'], 'server-vault': ['carbon', 'tournament'], 'sky-lobby': ['whiteboard', 'slate'], 'harbour': ['copper', 'tournament'], 'glasshouse': ['whiteboard', 'racing'], 'exchange': ['deco', 'default'], 'velvet': ['ebony', 'burgundy'], 'atrium': ['marble', 'default'], 'clocktower': ['copper', 'camel'], 'alpine': ['oak', 'snow'], 'observatory': ['copper', 'midnight'], 'undersea': ['aquarium', 'default'], 'cloud': ['rosegold', 'plum'], 'aurora': ['neon-frame', 'midnight'], 'lunar': ['starfield', 'default'], 'corner-office': ['corner-office-table', 'default'] };
  var VENUES = [
    ['break-room', 'The Break Room', 25, 1, 'Where every career starts. Mind the kettle.'],
    ['vending-alley', 'Vending Alley', 50, 1, 'Snacks on the left, sharks on the right.'],
    ['mail-room', 'The Mail Room', 100, 2, 'First class players only.'],
    ['loading-bay', 'Loading Bay', 150, 3, 'Heavy hitters, steel shutters.'],
    ['night-canteen', 'Night Canteen', 500, 5, 'Open late. Nobody leaves early.'],
    ['print-works', 'The Print Works', 1000, 7, 'Ink on the floor, coins on the rail.'],
    ['rooftop', 'Rooftop Garden', 5000, 10, 'City lights and long pots.'],
    ['server-vault', 'Server Vault', 10000, 14, 'Cold room, cooler heads.'],
    ['sky-lobby', 'Sky Lobby', 25000, 18, 'Forty floors up and climbing.'],
    ['harbour', 'Harbour Office', 50000, 22, 'High tide, high stakes.'],
    ['glasshouse', 'The Glasshouse', 100000, 27, 'Everyone can see you miss.'],
    ['exchange', 'The Old Exchange', 250000, 32, 'Fortunes change hands before lunch.'],
    ['velvet', 'Velvet Lounge', 500000, 37, 'Dress code: confidence.'],
    ['atrium', 'Marble Atrium', 1000000, 42, 'Your first million starts here.'],
    ['clocktower', 'The Clocktower', 5000000, 48, 'Time is money. A lot of money.'],
    ['alpine', 'Alpine Retreat', 10000000, 54, 'Thin air, thin cuts.'],
    ['observatory', 'Desert Observatory', 50000000, 60, 'Aim for the stars, pot the eight.'],
    ['undersea', 'Undersea Suite', 100000000, 67, 'Deep pockets required.'],
    ['cloud', 'Cloud Boardroom', 500000000, 74, 'Decisions made above the weather.'],
    ['aurora', 'Aurora Station', 1000000000, 82, 'A billion under the northern lights.'],
    ['lunar', 'Lunar Headquarters', 2500000000, 88, 'One small tap for a cue ball.'],
    ['corner-office', 'The Corner Office', 5000000000, 94, 'Five billion a seat. You made it.']
  ].map(function (v, i) {
    return { id: v[0], i: i, table: VENUE_LOOK[v[0]][0], cloth: VENUE_LOOK[v[0]][1], name: v[1], stake: v[2], level: v[3], blurb: v[4], pot: v[2] * 2,
      xp: r5(50 + 14 * i + 0.9 * i * i),                    // XP for a win; everything else is a share of this
      points: 10 + 2 * i,                                   // weekly league points for a win
      clock: i < 6 ? 40 : i < 14 ? 35 : 30,                 // seconds per shot before the cue's time stat
      bot: 'bot' + Math.min(6, 1 + Math.floor(i / 3.5)), botRating: 850 + 60 * i };
  });
  var VENUE = index(VENUES);
  function index(list) { var o = {}; list.forEach(function (x) { o[x.id] = x; }); return o; }
  function venuesFor(level) { return VENUES.filter(function (v) { return v.level <= level; }); }
  function bestStake(level) { var l = venuesFor(level); return l[l.length - 1].stake; }

  /* what reaching level n pays */
  function levelReward(n) {
    var unlocked = VENUES.filter(function (v) { return v.level === n; }).map(function (v) { return v.id; });
    return { level: n, coins: nice(100 * n + bestStake(n)), gems: n % 10 === 0 ? 25 : n % 5 === 0 ? 10 : 2,
      crate: n % 10 === 0 ? 'onyx' : n % 5 === 0 ? 'brass' : null, venues: unlocked, title: titleOf(n) !== titleOf(n - 1) ? titleOf(n) : null };
  }

  /* ---------- XP: up for playing well, down for losing and quitting ---------- */
  var XP = { learnerLevel: 5, learnerShare: 0.3, lossShare: 0.2, quitShare: 0.5, pot: 3, potCap: 45, bank: 10, combo: 10, runPer: 5, breakPot: 5, bonusCap: 60, streakStep: 0.1, streakCap: 0.5, underdogCap: 0.25 };
  var MIN_SHOTS = 4;       // the other player left before this many shots: the winner takes the pot and nothing else, so walk-outs cannot be farmed
  /* m: { venue, won, quit, tally, streak (wins in a row including this one), firstWin, rating, oppRating, level } -> { lines: [[label, xp]], total } */
  function matchXp(m) {
    var v = typeof m.venue === 'string' ? VENUE[m.venue] : m.venue, b = v.xp, t = m.tally || {}, L = [];
    function add(label, n) { n = Math.round(n); if (n) L.push([label, n]); }
    if (m.won) {
      add('Win at ' + v.name, b);
      if (m.streak >= 2) add('Win streak x' + m.streak, b * Math.min(XP.streakCap, XP.streakStep * (m.streak - 1)));
      if (m.oppRating > m.rating) add('Beat a stronger player', b * Math.min(XP.underdogCap, (m.oppRating - m.rating) / 800));
      if (m.firstWin) add('First win of the day', b);
    } else if (m.quit) add('Left the match', -b * XP.quitShare);
    else if (m.level < XP.learnerLevel) add('Good game', b * XP.learnerShare);
    else add('Lost the match', -b * XP.lossShare);
    if (!m.quit) {
      add('Balls potted', Math.min(XP.potCap, (t.pots || 0) * XP.pot));
      add('Banks and combos', Math.min(XP.bonusCap, (t.banks || 0) * XP.bank + (t.combos || 0) * XP.combo));
      if (t.bestRun >= 3) add('Best run of ' + t.bestRun, Math.min(XP.bonusCap, t.bestRun * XP.runPer));
      add('Potted on the break', Math.min(25, (t.breakPots || 0) * XP.breakPot));
    }
    return { lines: L, total: L.reduce(function (s, l) { return s + l[1]; }, 0) };
  }
  /* XP can fall, but never below the start of the level you are on: a level once earned is kept */
  function applyXp(xp, delta) {
    var lv = levelOf(xp), after = Math.max(FLOOR[lv], Math.min(FLOOR[MAX_LEVEL], xp + delta)), lv2 = levelOf(after), ups = [];
    for (var n = lv + 1; n <= lv2; n++) ups.push(levelReward(n));
    return { xp: after, level: lv2, gained: after - xp, ups: ups };
  }

  /* ---------- skill rating (Elo): the number that really goes up and down ---------- */
  function ratingDelta(mine, theirs, won, played) {
    var k = played < 30 ? 40 : mine > 2000 ? 16 : 24, exp = 1 / (1 + Math.pow(10, (theirs - mine) / 400));
    var d = Math.round(k * ((won ? 1 : 0) - exp)); if (d === 0) d = won ? 1 : -1;
    return mine + d < 100 ? 100 - mine : d;
  }

  /* ---------- weekly league ---------- */
  var LEAGUES = [
    { id: 'chalk', name: 'Chalk', up: 60, down: 0, coins: 0.5, gems: 1 }, { id: 'maple', name: 'Maple', up: 140, down: 20, coins: 1, gems: 3 },
    { id: 'brass', name: 'Brass', up: 260, down: 50, coins: 1.5, gems: 5 }, { id: 'slate', name: 'Slate', up: 420, down: 100, coins: 2, gems: 8 },
    { id: 'onyx', name: 'Onyx', up: 700, down: 180, coins: 3, gems: 12 }, { id: 'diamond', name: 'Diamond', up: Infinity, down: 300, coins: 5, gems: 20 }
  ];
  function leagueResult(tier, points) { var l = LEAGUES[tier]; return points >= l.up ? Math.min(LEAGUES.length - 1, tier + 1) : points < l.down ? Math.max(0, tier - 1) : tier; }

  /* ---------- daily things (coin amounts scale with the best table you have unlocked) ---------- */
  var DAILY = [[100, 0.05, 0], [150, 0.06, 0], [200, 0.08, 1], [300, 0.10, 0], [400, 0.12, 2], [500, 0.15, 0], [1000, 0.40, 5]];
  function dailyReward(day, level) { var d = DAILY[day % 7]; return { day: day % 7, coins: nice(d[0] + d[1] * bestStake(level)), gems: d[2], crate: day % 7 === 6 ? 'brass' : null }; }
  var WHEEL = [ // weight = chance in 100
    { id: 'c1', kind: 'coins', base: 50, share: 0.05, weight: 26, label: 'Coins' }, { id: 'c2', kind: 'coins', base: 100, share: 0.10, weight: 22, label: 'Coins' },
    { id: 'g1', kind: 'gems', gems: 2, weight: 14, label: '2 gems' }, { id: 'c3', kind: 'coins', base: 200, share: 0.25, weight: 14, label: 'Coins' },
    { id: 'k1', kind: 'crate', crate: 'wood', weight: 10, label: 'Wood crate' }, { id: 'c4', kind: 'coins', base: 500, share: 0.75, weight: 7, label: 'Coins' },
    { id: 'g2', kind: 'gems', gems: 10, weight: 5, label: '10 gems' }, { id: 'c5', kind: 'coins', base: 1500, share: 2, weight: 2, label: 'Jackpot' }
  ];
  var WHEEL_COST = 5;                                        // gems for an extra spin
  function wheelPrize(i, level) { var w = WHEEL[i]; return { i: i, kind: w.kind, label: w.label, coins: w.kind === 'coins' ? nice(w.base + w.share * bestStake(level)) : 0, gems: w.gems || 0, crate: w.crate || null }; }
  var TIP = { every: 4 * 3600e3 }; function tipJar(level) { return nice(40 + 0.03 * bestStake(level)); }
  var BAIL = { every: 30 * 60e3, below: 25, coins: 100 };     // out of coins? the house stands you a few games

  /* ---------- crates: earned by winning, never sold for money. Odds are shown in the game ---------- */
  var CRATES = {
    wood: { name: 'Wood crate', coins: [0.1, 0.4], base: 60, gems: [0, 2], item: 0.06, rarity: ['common', 'rare'] },
    brass: { name: 'Brass crate', coins: [0.3, 1], base: 250, gems: [2, 5], item: 0.22, rarity: ['common', 'rare', 'epic'] },
    onyx: { name: 'Onyx crate', coins: [1, 3], base: 1000, gems: [6, 15], item: 0.6, rarity: ['rare', 'epic', 'legendary'] }
  };
  var RARITY = { common: { name: 'Common', weight: 60 }, rare: { name: 'Rare', weight: 28 }, epic: { name: 'Epic', weight: 10 }, legendary: { name: 'Legendary', weight: 2 } };
  function crateDrop(venueI, rnd) { var x = rnd(); return x < 0.02 + venueI * 0.002 ? 'onyx' : x < 0.12 ? 'brass' : x < 0.40 ? 'wood' : null; }

  /* ---------- store ---------- */
  // cues: stats 0-10 [power, aim, spin, time]; max = the same cue at upgrade level 5. via: how you get it
  function cue(id, name, rarity, price, level, a, b, extra) { var c = { id: id, type: 'cue', name: name, rarity: rarity, level: level, stats: st(a), max: st(b), coins: 0, gems: 0, via: 'coins' }; if (extra === 'gems') { c.gems = price; c.via = 'gems'; } else if (extra === 'crate') c.via = 'crate'; else if (extra === 'season') c.via = 'season'; else if (extra === 'free') c.via = 'free'; else c.coins = price; return c; }
  function st(a) { return { power: a[0], aim: a[1], spin: a[2], time: a[3] }; }
  var CUES = [
    cue('house', 'House Cue', 'common', 0, 1, [3, 3, 3, 0], [4, 4, 4, 1], 'free'),
    cue('canteen', 'Canteen Special', 'common', 250, 1, [3.5, 4, 3, 1], [5, 5, 4, 2]),
    cue('postie', 'The Postie', 'common', 600, 2, [4, 3.5, 4, 1], [5, 5, 5, 2]),
    cue('forklift', 'Forklift', 'common', 1500, 3, [6, 3, 3, 1], [7.5, 4, 4, 2]),
    cue('night-owl', 'Night Owl', 'common', 4000, 5, [4, 5, 4, 2], [5, 6.5, 5, 3]),
    cue('inkwell', 'Inkwell', 'rare', 10000, 7, [4.5, 4.5, 6, 2], [6, 5.5, 7.5, 3]),
    cue('skyline', 'Skyline', 'rare', 40000, 10, [5.5, 6, 4.5, 2], [6.5, 7.5, 6, 3]),
    cue('mainframe', 'Mainframe', 'rare', 90000, 14, [6, 6.5, 5, 3], [7, 8, 6, 4]),
    cue('elevator', 'Express Lift', 'rare', 220000, 18, [7, 5, 5.5, 3], [8.5, 6, 6.5, 4]),
    cue('tidebreaker', 'Tidebreaker', 'rare', 450000, 22, [6, 5.5, 7, 3], [7, 6.5, 8.5, 4]),
    cue('greenhouse', 'Hothouse Fern', 'rare', 900000, 27, [6, 7, 6, 4], [7, 8.5, 7, 5]),
    cue('ticker', 'Ticker Tape', 'epic', 2200000, 32, [7, 6.5, 6.5, 4], [8, 8, 7.5, 5]),
    cue('velour', 'Velour Noir', 'epic', 4500000, 37, [6.5, 7.5, 7, 4], [7.5, 9, 8, 5]),
    cue('carrara', 'Carrara', 'epic', 9000000, 42, [7.5, 7, 7, 5], [8.5, 8, 8.5, 6]),
    cue('pendulum', 'Pendulum', 'epic', 45000000, 48, [7, 7.5, 7.5, 7], [8, 8.5, 8.5, 9]),
    cue('glacier', 'Glacier', 'epic', 90000000, 54, [8, 7.5, 7.5, 5], [9, 8.5, 9, 6]),
    cue('meridian', 'Meridian', 'legendary', 400000000, 60, [8, 8.5, 7.5, 6], [9, 9.5, 8.5, 7]),
    cue('leviathan', 'Leviathan', 'legendary', 900000000, 67, [9, 7.5, 8, 6], [10, 8.5, 9, 7]),
    cue('stratus', 'Stratus', 'legendary', 4000000000, 74, [8.5, 8.5, 8.5, 7], [9.5, 9.5, 9.5, 8]),
    cue('borealis', 'Borealis', 'legendary', 9000000000, 82, [9, 8.5, 9, 7], [10, 9.5, 10, 8]),
    cue('tranquility', 'Sea of Tranquility', 'legendary', 20000000000, 88, [9, 9.5, 9, 8], [10, 10, 10, 9]),
    cue('corner-office-cue', 'The Signature', 'legendary', 40000000000, 94, [9.5, 9.5, 9.5, 9], [10, 10, 10, 10]),
    cue('neon', 'Neon Tide', 'rare', 40, 1, [5, 5.5, 5, 2], [6.5, 7, 6.5, 3], 'gems'),
    cue('solar', 'Solar Flare', 'rare', 60, 4, [6.5, 5, 5, 2], [8, 6, 6.5, 3], 'gems'),
    cue('aurora', 'Aurora', 'epic', 120, 8, [6, 6.5, 6.5, 4], [7.5, 8, 8, 5], 'gems'),
    cue('circuit', 'Live Circuit', 'epic', 180, 15, [7, 7.5, 6, 5], [8, 9, 7.5, 6], 'gems'),
    cue('phoenix', 'Phoenix Lacquer', 'legendary', 400, 25, [8.5, 7.5, 8, 6], [9.5, 8.5, 9.5, 7], 'gems'),
    cue('obsidian', 'Obsidian Edge', 'legendary', 650, 40, [8.5, 9, 8.5, 7], [9.5, 10, 9.5, 8], 'gems'),
    cue('teaspoon', 'Stolen Teaspoon', 'rare', 0, 1, [4.5, 5, 6, 3], [6, 6.5, 8, 4], 'crate'),
    cue('highlighter', 'Highlighter', 'rare', 0, 1, [5, 6.5, 4.5, 3], [6, 8.5, 6, 4], 'crate'),
    cue('paperclip', 'Bent Paperclip', 'epic', 0, 1, [5.5, 6, 7.5, 4], [6.5, 7.5, 9.5, 5], 'crate'),
    cue('lava-lamp', 'Lava Lamp', 'epic', 0, 1, [7, 6, 6.5, 5], [8.5, 7.5, 8, 6], 'crate'),
    cue('koi', 'Koi Pond', 'legendary', 0, 1, [7.5, 8, 8, 6], [9, 9, 9.5, 7], 'crate'),
    cue('golden-stapler', 'Golden Stapler', 'legendary', 0, 1, [9, 7.5, 7.5, 6], [10, 9, 8.5, 7], 'crate'),
    cue('employee-of-the-month', 'Employee of the Month', 'epic', 0, 1, [7, 7, 7, 5], [8.5, 8.5, 8.5, 6], 'season')
  ];
  function item(type) { return function (id, name, rarity, coins, gems, level) { return { id: id, type: type, name: name, rarity: rarity, coins: coins, gems: gems, level: level || 1, via: coins || gems ? (gems ? 'gems' : 'coins') : 'free' }; }; }
  var T = item('table'), C = item('cloth'), B = item('balls'), A = item('avatar'), R = item('room');
  // table = frame, rails, pockets and inlay
  var TABLES = [
    T('mahogany', 'Club Mahogany', 'common', 0, 0), T('oak', 'Canteen Oak', 'common', 800, 0, 2), T('steel', 'Brushed Steel', 'common', 5000, 0, 5), T('walnut', 'Dark Walnut', 'rare', 20000, 0, 8),
    T('whiteboard', 'White Lacquer', 'rare', 75000, 0, 12), T('copper', 'Hammered Copper', 'rare', 250000, 0, 18), T('ebony', 'Ebony and Ivory', 'epic', 1000000, 0, 26), T('deco', 'Deco Sunburst', 'epic', 5000000, 0, 34),
    T('marble', 'Green Marble', 'epic', 25000000, 0, 44), T('neon-frame', 'Neon Frame', 'rare', 0, 50, 3), T('carbon', 'Carbon Weave', 'epic', 0, 120, 10), T('rosegold', 'Rose Gold', 'epic', 0, 180, 16),
    T('aquarium', 'Glass Aquarium', 'legendary', 0, 350, 24), T('starfield', 'Starfield', 'legendary', 500000000, 0, 62), T('royal', 'Royal Lacquer', 'legendary', 0, 600, 40), T('corner-office-table', 'Chairman', 'legendary', 10000000000, 0, 90)
  ];
  var CLOTHS = [
    C('house', 'House Teal', 'common', 0, 0), C('tournament', 'Tournament Blue', 'common', 500, 0), C('racing', 'Racing Green', 'common', 500, 0), C('burgundy', 'Burgundy', 'common', 2000, 0, 3), C('slate', 'Slate Grey', 'common', 8000, 0, 6),
    C('plum', 'Plum', 'rare', 30000, 0, 9), C('camel', 'Camel', 'rare', 80000, 0, 13), C('midnight', 'Midnight', 'rare', 0, 30, 1), C('coral', 'Coral', 'rare', 0, 40, 5), C('electric', 'Electric Violet', 'epic', 0, 90, 10), C('snow', 'Snow', 'epic', 4000000, 0, 30), C('goldleaf', 'Gold Leaf', 'legendary', 0, 250, 20)
  ];
  var BALLS = [
    B('classic', 'Classic', 'common', 0, 0), B('vintage', 'Vintage Clay', 'common', 3000, 0, 4), B('pastel', 'Pastel', 'rare', 25000, 0, 9), B('tv', 'Broadcast', 'rare', 120000, 0, 15), B('marbled', 'Marbled', 'epic', 1500000, 0, 28),
    B('neon-balls', 'Neon', 'rare', 0, 45, 3), B('metallic', 'Metallic', 'epic', 0, 130, 12), B('galaxy', 'Galaxy', 'legendary', 0, 300, 22)
  ];
  // walls behind the table. Every venue's own room is also a collectable: win there 25 times or buy it
  var ROOMS = VENUES.map(function (v) { var r = R(v.id, v.name, v.i < 4 ? 'common' : v.i < 11 ? 'rare' : v.i < 17 ? 'epic' : 'legendary', v.i ? v.stake * 8 : 0, 0, v.level); r.wins = 25; return r; });
  var AVATARS = ['Maya', 'Leo', 'Priya', 'Kenji', 'Zara', 'Finn', 'Omar', 'Rosa', 'Sven', 'Ada'].map(function (n, i) { return A('p' + i, n, 'common', 0, 0); }).concat([
    A('p10', 'The Temp', 'common', 500, 0), A('p11', 'Night Porter', 'common', 1500, 0, 3), A('p12', 'Head Chef', 'common', 6000, 0, 5), A('p13', 'DJ Toner', 'rare', 25000, 0, 8), A('p14', 'Captain', 'rare', 100000, 0, 15), A('p15', 'The Auditor', 'rare', 400000, 0, 21),
    A('p16', 'Pilot', 'rare', 0, 35, 1), A('p17', 'Astronaut', 'epic', 0, 90, 6), A('p18', 'Robo Clerk', 'epic', 0, 110, 9), A('p19', 'Panda', 'epic', 0, 140, 12), A('p20', 'Fox', 'epic', 5000000, 0, 34), A('p21', 'Ninja', 'epic', 0, 160, 14), A('p22', 'Vampire', 'legendary', 0, 280, 20), A('p23', 'The Chairman', 'legendary', 1000000000, 0, 75)
  ]);
  var CATALOG = { cue: CUES, table: TABLES, cloth: CLOTHS, balls: BALLS, room: ROOMS, avatar: AVATARS };
  var ITEMS = {}; Object.keys(CATALOG).forEach(function (k) { ITEMS[k] = index(CATALOG[k]); });
  var CUE_MAX = 5;
  function cueStats(id, lvl) {
    var c = ITEMS.cue[id] || CUES[0], k = (Math.max(1, Math.min(CUE_MAX, lvl || 1)) - 1) / (CUE_MAX - 1), o = {};
    ['power', 'aim', 'spin', 'time'].forEach(function (s) { o[s] = Math.round((c.stats[s] + (c.max[s] - c.stats[s]) * k) * 4) / 4; });
    return o;
  }
  // cost to go from upgrade level l to l + 1
  function upgradeCost(id, l) { var c = ITEMS.cue[id], base = c.coins || (c.gems ? c.gems * 250 : { common: 400, rare: 15000, epic: 60000, legendary: 250000 }[c.rarity]); return nice(Math.max(100, base * 0.2 * l)); }
  // gems to coins
  var COIN_PACKS = [{ id: 'pocket', name: 'Pocketful', gems: 10, base: 500, share: 1 }, { id: 'jar', name: 'Tip Jar', gems: 25, base: 1500, share: 3 }, { id: 'safe', name: 'Office Safe', gems: 60, base: 5000, share: 9 }, { id: 'vault', name: 'The Vault', gems: 150, base: 15000, share: 28 }];
  function packCoins(id, level) { var p = COIN_PACKS.filter(function (x) { return x.id === id; })[0]; return p ? nice(p.base + p.share * bestStake(level)) : 0; }

  /* ---------- missions (three a day) and achievements ---------- */
  var MISSIONS = [
    { id: 'play3', text: 'Play 3 matches', metric: 'played', goal: 3, size: 1 }, { id: 'win2', text: 'Win 2 matches', metric: 'wins', goal: 2, size: 2 }, { id: 'win4', text: 'Win 4 matches', metric: 'wins', goal: 4, size: 3 },
    { id: 'pot15', text: 'Pot 15 balls', metric: 'pots', goal: 15, size: 1 }, { id: 'pot35', text: 'Pot 35 balls', metric: 'pots', goal: 35, size: 3 }, { id: 'bank2', text: 'Land 2 bank shots', metric: 'banks', goal: 2, size: 2 },
    { id: 'combo2', text: 'Land 2 combos', metric: 'combos', goal: 2, size: 2 }, { id: 'break3', text: 'Pot 3 balls on the break', metric: 'breakPots', goal: 3, size: 2 }, { id: 'run4', text: 'Pot 4 in a row', metric: 'bestRun', goal: 4, size: 2, max: true },
    { id: 'nine1', text: 'Win a 9-ball match', metric: 'nineWins', goal: 1, size: 2 }, { id: 'clean1', text: 'Win without a foul', metric: 'cleanWins', goal: 1, size: 2 }, { id: 'streak2', text: 'Win 2 in a row', metric: 'streak', goal: 2, size: 3, max: true }
  ];
  var MISSION = index(MISSIONS);
  function missionReward(id, level) { var s = MISSION[id].size; return { coins: nice(60 * s + 0.08 * s * bestStake(level)), xp: 25 * s + 2 * level, gems: s === 3 ? 2 : s === 2 ? 1 : 0 }; }
  function ach(id, name, text, metric, goals, gems) { return { id: id, name: name, text: text, metric: metric, goals: goals, gems: gems }; }
  var ACHIEVEMENTS = [
    ach('wins', 'Winner', 'Win {n} matches', 'wins', [1, 10, 50, 200, 1000], [2, 5, 15, 30, 100]), ach('played', 'Clocked In', 'Play {n} matches', 'played', [10, 100, 500, 2000], [3, 10, 25, 60]),
    ach('pots', 'Pocket Filler', 'Pot {n} balls', 'pots', [50, 500, 2500, 10000], [3, 10, 25, 60]), ach('banks', 'Off the Rail', 'Land {n} bank shots', 'banks', [5, 50, 250], [3, 10, 30]),
    ach('combos', 'Chain Reaction', 'Land {n} combos', 'combos', [5, 50, 250], [3, 10, 30]), ach('run', 'On a Roll', 'Pot {n} in a row', 'bestRun', [4, 6, 8], [3, 10, 30]),
    ach('streak', 'Unstoppable', 'Win {n} in a row', 'bestStreak', [3, 5, 10, 20], [3, 10, 30, 80]), ach('nine', 'Nine Lives', 'Win {n} 9-ball matches', 'nineWins', [1, 25, 100], [2, 10, 30]),
    ach('golden', 'Golden Break', 'Sink the 9 on the break {n} times', 'breakNines', [1, 10], [5, 30]), ach('clean', 'Spotless', 'Win {n} matches without a foul', 'cleanWins', [1, 25, 100], [2, 10, 30]),
    ach('level', 'Career Ladder', 'Reach level {n}', 'level', [10, 25, 50, 75, 100], [5, 15, 40, 80, 200]), ach('cues', 'Rack Collector', 'Own {n} cues', 'cues', [3, 10, 20], [3, 15, 40]),
    ach('tour', 'Trophy Cabinet', 'Win {n} tournaments', 'tourneyWins', [1, 10, 50], [5, 25, 75]), ach('rating', 'Feared', 'Reach a rating of {n}', 'bestRating', [1200, 1500, 1800, 2100], [5, 15, 40, 100])
  ];

  /* ---------- monthly season track: 30 tiers, all free ---------- */
  var SEASON = { tiers: 30, xpPer: 300 };
  function seasonReward(t, level) {
    if (t === 30) return { cue: 'employee-of-the-month', gems: 25 };
    if (t % 10 === 0) return { crate: 'onyx' }; if (t % 5 === 0) return { crate: 'brass', gems: 3 };
    return t % 3 === 0 ? { gems: 2 } : { coins: nice(80 * t + 0.1 * bestStake(level)) };
  }

  /* ---------- eight-player knockouts ---------- */
  var TOURNAMENTS = [['lunch-cup', 'Lunch Break Cup', 100, 2], ['canteen-open', 'Canteen Open', 1000, 7], ['city-classic', 'City Classic', 10000, 14], ['exchange-masters', 'Exchange Masters', 1000000, 42], ['deep-blue', 'Deep Blue Invitational', 100000000, 67], ['chairmans-trophy', "Chairman's Trophy", 1000000000, 82]].map(function (t) {
    var v = VENUES.filter(function (x) { return x.stake <= t[2]; }).pop();
    return { id: t[0], name: t[1], entry: t[2], level: t[3], venue: v.id, size: 8, prizes: [t[2] * 5, t[2] * 2, t[2] * 0.5] };
  });
  /* match chat is picked from this list only: nothing typed ever reaches another player */
  var CHAT = [['gl', 'Good luck!'], ['wp', 'Well played!'], ['nice', 'Nice shot!'], ['wow', 'Wow!'], ['close', 'So close!'], ['oops', 'Oops!'], ['thanks', 'Thanks!'], ['lucky', 'Lucky one!'], ['hurry', 'Tea is getting cold...'], ['rematch', 'Rematch?'], ['gg', 'Good game!'], ['bye', 'Back to work!']].map(function (c) { return { id: c[0], text: c[1] }; });

  var START = { coins: 500, gems: 10, rating: 1000 };

  function fmt(n) {
    n = Math.floor(n || 0); var a = Math.abs(n), U = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
    if (a < 10000) return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    for (var i = 0; i < U.length; i++) if (a >= U[i][0]) { var q = n / U[i][0], d = Math.abs(q) >= 100 ? 0 : Math.abs(q) >= 10 ? 1 : 2, k = Math.pow(10, d); return String(Math.floor(Math.abs(q) * k) / k * (n < 0 ? -1 : 1)) + U[i][1]; }
  }
  return { MAX_LEVEL: MAX_LEVEL, MAX_COINS: MAX_COINS, xpNeed: xpNeed, levelFloor: levelFloor, levelOf: levelOf, levelInfo: levelInfo, titleOf: titleOf, TITLES: TITLES,
    VENUES: VENUES, VENUE: VENUE, venuesFor: venuesFor, bestStake: bestStake, levelReward: levelReward, XP: XP, MIN_SHOTS: MIN_SHOTS, matchXp: matchXp, applyXp: applyXp, ratingDelta: ratingDelta,
    LEAGUES: LEAGUES, leagueResult: leagueResult, DAILY: DAILY, dailyReward: dailyReward, WHEEL: WHEEL, WHEEL_COST: WHEEL_COST, wheelPrize: wheelPrize, TIP: TIP, tipJar: tipJar, BAIL: BAIL,
    CRATES: CRATES, RARITY: RARITY, crateDrop: crateDrop, CATALOG: CATALOG, ITEMS: ITEMS, CUE_MAX: CUE_MAX, cueStats: cueStats, upgradeCost: upgradeCost, COIN_PACKS: COIN_PACKS, packCoins: packCoins,
    MISSIONS: MISSIONS, MISSION: MISSION, missionReward: missionReward, ACHIEVEMENTS: ACHIEVEMENTS, SEASON: SEASON, seasonReward: seasonReward, TOURNAMENTS: TOURNAMENTS, CHAT: CHAT, START: START, fmt: fmt, nice: nice };
});
