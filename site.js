/* Breakroom Arcade: site.js (owned by WEBSITE)
   Small site behaviour only: mobile nav, game grid filter + search, favourite toggle,
   and an opt-in scroll reveal that never leaves content hidden. No globals leaked. */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;

  function $(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function $all(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }

  function store(key, value) {
    try {
      if (arguments.length === 1) return window.localStorage.getItem(key);
      if (value === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, value);
    } catch (e) { /* storage blocked: degrade quietly */ }
    return null;
  }

  function reducedMotion() {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }

  /* ---------- Mobile nav ---------- */
  function initMenu() {
    var header = $('[data-br-header]');
    var btn = $('[data-br-menu]');
    if (!header || !btn) return;
    function set(open) {
      header.classList.toggle('is-open', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    btn.addEventListener('click', function () { set(!header.classList.contains('is-open')); });
    $all('.br-nav a', header).forEach(function (a) { a.addEventListener('click', function () { set(false); }); });
    doc.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && header.classList.contains('is-open')) { set(false); btn.focus(); }
    });
  }

  /* ---------- Home: category chips + search ---------- */
  function initGrid() {
    var grid = $('[data-br-grid]');
    if (!grid) return;
    var cards = $all('[data-br-card]', grid);
    var chips = $all('[data-br-chip]');
    var input = $('[data-br-search-local] input');
    var form = $('[data-br-search-local]');
    var empty = $('[data-br-empty]');
    var status = $('[data-br-status]');
    var current = 'all';

    function cats(card) { return (card.getAttribute('data-cat') || '').split(/\s+/); }

    chips.forEach(function (chip) {
      var c = chip.getAttribute('data-br-chip');
      var n = c === 'all' ? cards.length : cards.filter(function (k) { return cats(k).indexOf(c) !== -1; }).length;
      var badge = doc.createElement('span');
      badge.className = 'br-chip__n';
      badge.textContent = String(n);
      badge.setAttribute('aria-hidden', 'true');
      chip.appendChild(badge);
    });

    function apply() {
      var q = (input && input.value || '').trim().toLowerCase();
      var shown = 0;
      cards.forEach(function (card) {
        var inCat = current === 'all' || cats(card).indexOf(current) !== -1;
        var hay = (card.getAttribute('data-search') || card.textContent || '').toLowerCase();
        var ok = inCat && (!q || hay.indexOf(q) !== -1);
        card.hidden = !ok;
        if (ok) shown++;
      });
      chips.forEach(function (chip) {
        chip.setAttribute('aria-pressed', chip.getAttribute('data-br-chip') === current ? 'true' : 'false');
      });
      if (empty) empty.classList.toggle('is-on', shown === 0);
      if (status) {
        status.textContent = q
          ? shown + (shown === 1 ? ' game matches' : ' games match') + ' “' + q + '”'
          : '';
      }
    }

    chips.forEach(function (chip) {
      chip.addEventListener('click', function () { current = chip.getAttribute('data-br-chip'); apply(); });
    });

    var scrolled = false;
    if (input) {
      input.addEventListener('input', function () {
        apply();
        // first keystroke from the header: bring the grid into view so results are visible
        if (!scrolled && input.value) {
          scrolled = true;
          var sec = $('#games');
          if (sec && sec.getBoundingClientRect().top > window.innerHeight * 0.6) {
            sec.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
          }
        }
        if (!input.value) scrolled = false;
      });
    }
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        apply();
        var sec = $('#games');
        if (sec) sec.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
      });
    }
    $all('[data-br-reset]').forEach(function (b) {
      b.addEventListener('click', function () {
        current = 'all';
        if (input) input.value = '';
        apply();
        if (input) input.focus();
      });
    });

    // deep links from the game page: ?q=pool or ?cat=pool
    try {
      var params = new URLSearchParams(window.location.search);
      var q = params.get('q');
      var cat = params.get('cat');
      if (cat && chips.some(function (c) { return c.getAttribute('data-br-chip') === cat; })) current = cat;
      if (q && input) input.value = q.slice(0, 60);
    } catch (e) { /* old browser: ignore */ }
    apply();
  }

  /* ---------- Favourite toggle ---------- */
  function initFav() {
    $all('[data-br-fav]').forEach(function (btn) {
      var key = 'breakroom.fav.' + btn.getAttribute('data-br-fav');
      var label = $('[data-br-fav-label]', btn);
      function render(on) {
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (label) label.textContent = on ? 'Saved to favourites' : 'Save favourite';
      }
      var on = store(key) === '1';
      render(on);
      btn.addEventListener('click', function () {
        on = !on;
        store(key, on ? '1' : null);
        render(on);
      });
    });
  }

  /* ---------- Scroll reveal (opt-in, always ends visible) ---------- */
  function initReveal() {
    var els = $all('.br-reveal');
    if (!els.length || reducedMotion() || !('IntersectionObserver' in window)) return;
    root.classList.add('br-js');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.01 });
    els.forEach(function (el) { io.observe(el); });
    // safety net: whatever happens, nothing stays hidden for long
    window.setTimeout(function () { els.forEach(function (el) { el.classList.add('is-in'); }); }, 2200);
  }

  function start() {
    initMenu();
    initGrid();
    initFav();
    initReveal();
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start);
  else start();
})();
