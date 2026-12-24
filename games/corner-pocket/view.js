/*! Corner Pocket view: the game is always played sideways, the way you hold a phone for a film.
    On a touch screen held upright (or with its rotation locked) the whole page is drawn a quarter turn round, so turning the phone is all it takes.
    window.CPView = { w, h, side, touch, pt(event), rect(element), up(reason, on), on(fn) }
      w, h     size of the stage as the player sees it, in CSS pixels. Use these, never window.innerWidth
      pt       where a pointer event landed on the stage       rect   where an element sits on the stage
      up       keep the page upright while there is a reason to: signing in, typing, reading browser instructions
    Styles read the same things from html.is-side, --W, --H and the safe area insets --st --sr --sb --sl (shell.css). */
(function () {
  'use strict';
  var win = window, el = document.documentElement, reasons = {}, fns = [], last = '';
  function mm(q) { try { return win.matchMedia(q).matches; } catch (e) { return false; } }
  var V = { w: 0, h: 0, side: false, touch: mm('(pointer: coarse)') };

  function glass() {
    var w = win.innerWidth, h = win.innerHeight, s = win.screen;
    // opened from an iPhone's Home Screen, an upright page reports itself shorter than the glass by the height of the status bar
    if (win.navigator.standalone === true && s) {
      var a = Math.min(s.width, s.height), b = Math.max(s.width, s.height), W = w > h ? b : a, H = w > h ? a : b;
      if (W >= w && W - w < 130 && H >= h && H - h < 130) { w = W; h = H; }
    }
    return [w, h];
  }
  function apply() {
    var g = glass(), upright = g[1] > g[0], side = V.touch && upright && !Object.keys(reasons).length, k = g.join('x') + side; if (k === last || !g[0] || !g[1]) return; last = k;
    V.side = side; V.w = side ? g[1] : g[0]; V.h = side ? g[0] : g[1];
    el.classList.toggle('is-side', side); el.style.setProperty('--W', V.w + 'px'); el.style.setProperty('--H', V.h + 'px');
    fns.forEach(function (f) { try { f(V); } catch (e) { console.error(e); } });
  }
  V.on = function (f) { fns.push(f); };
  V.up = function (why, on) { if (!!reasons[why] === !!on) return; if (on) reasons[why] = 1; else delete reasons[why]; apply(); };
  V.pt = function (e) { return V.side ? { x: e.clientY, y: V.h - e.clientX } : { x: e.clientX, y: e.clientY }; };
  V.rect = function (n) {
    var r = n.getBoundingClientRect(); if (!V.side) return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    return { left: r.top, top: V.h - r.right, right: r.bottom, bottom: V.h - r.left, width: r.height, height: r.width };
  };

  // some phones report the new size a moment after they have turned
  var t1 = 0; function soon() { apply(); clearTimeout(t1); t1 = setTimeout(apply, 350); }
  win.addEventListener('resize', soon); win.addEventListener('orientationchange', soon); win.addEventListener('pageshow', soon);

  // the keyboard comes up the way the phone is held, so the page stands up with it
  function typing(n) { return !!n && (n.tagName === 'TEXTAREA' || n.tagName === 'INPUT' && !/^(range|checkbox|radio|button|submit)$/.test(n.type)); }
  document.addEventListener('focusin', function (e) { if (V.side && typing(e.target)) setTimeout(function () { if (typing(document.activeElement)) V.up('typing', true); }, 60); });
  document.addEventListener('focusout', function () { setTimeout(function () { if (!typing(document.activeElement)) V.up('typing', false); }, 220); });

  /* browsers do not agree on which way a finger scrolls a page that is drawn turned, so while it is turned the finger is followed here,
     with the same glide after letting go. Things that handle their own dragging say so in the list below */
  var pan = null, glide = 0, quiet = 0, now = function () { return performance.now(); };
  function scroller(n, x) {
    for (; n && n.nodeType === 1 && n !== el; n = n.parentElement) {
      if (x ? n.scrollWidth - n.clientWidth < 2 : n.scrollHeight - n.clientHeight < 2) continue;
      var o = win.getComputedStyle(n)[x ? 'overflowX' : 'overflowY']; if (o === 'auto' || o === 'scroll') return n;
    } return null;
  }
  document.addEventListener('pointerdown', function (e) {
    var moving = !!glide; quiet = 0; cancelAnimationFrame(glide); glide = 0; if (!V.side || e.pointerType === 'mouse' || pan) return; if (moving) quiet = now() + 400;
    if (e.target.closest && e.target.closest('.cp-canvas, .cp-pull, .cp-dial, .cp-spin-big, .cs-deck__row')) return;
    var p = V.pt(e); pan = { id: e.pointerId, from: e.target, x: p.x, y: p.y, px: p.x, py: p.y, t: now(), v: 0, box: null };
  }, true);
  document.addEventListener('pointermove', function (e) {
    var q = pan; if (!q || e.pointerId !== q.id) return; var p = V.pt(e), t = now();
    if (!q.box) {
      var dx = p.x - q.x, dy = p.y - q.y; if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      q.across = Math.abs(dx) > Math.abs(dy); q.box = scroller(q.from, q.across); if (!q.box) { pan = null; return; } q.px = p.x; q.py = p.y; q.t = t; return;
    }
    var d = q.across ? p.x - q.px : p.y - q.py; if (q.across) q.box.scrollLeft -= d; else q.box.scrollTop -= d;
    q.v = q.v * 0.7 + d / Math.max(1, t - q.t) * 0.3; q.px = p.x; q.py = p.y; q.t = t;
  }, true);
  function lift(e) {
    var q = pan; if (!q || e.pointerId !== q.id) return; pan = null; if (!q.box) return; quiet = now() + 120; if (now() - q.t > 80 || Math.abs(q.v) < 0.05) return;
    var v = q.v, t = now(), at = q.across ? q.box.scrollLeft : q.box.scrollTop; (function step() {
      var n = now(), dt = Math.min(40, n - t); t = n; at -= v * dt; v *= Math.pow(0.9975, dt); if (q.across) q.box.scrollLeft = at; else q.box.scrollTop = at;
      glide = Math.abs(v) > 0.02 && at > 0 && at < (q.across ? q.box.scrollWidth - q.box.clientWidth : q.box.scrollHeight - q.box.clientHeight) ? requestAnimationFrame(step) : 0;
    })();
  }
  document.addEventListener('pointerup', lift, true); document.addEventListener('pointercancel', lift, true);
  document.addEventListener('click', function (e) { if (now() < quiet) { quiet = 0; e.stopPropagation(); e.preventDefault(); } }, true);
  apply();
  win.CPView = V;
})();
