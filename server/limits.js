'use strict';
/* Rate limits. Fixed windows, kept in memory, always bounded in size. */
const CAP = 20000;

class Windows {
  constructor([max, ms]) { this.max = max; this.ms = ms; this.map = new Map(); }
  // count one use; false once the limit is passed
  take(key) {
    const now = Date.now(); let e = this.map.get(key);
    if (!e || e.end <= now) {
      if (this.map.size >= CAP) { this.sweep(); if (this.map.size >= CAP) this.map.delete(this.map.keys().next().value); }
      e = { n: 0, end: now + this.ms }; this.map.set(key, e);
    }
    return ++e.n <= this.max;
  }
  undo(key) { const e = this.map.get(key); if (e && --e.n <= 0) this.map.delete(key); }
  reset(key) { this.map.delete(key); }
  sweep() { const now = Date.now(); for (const [k, e] of this.map) if (e.end <= now) this.map.delete(k); }
}

// a token bucket for one socket
class Bucket {
  constructor([rate, burst]) { this.rate = rate; this.burst = burst; this.n = burst; this.at = Date.now(); }
  take() {
    const now = Date.now(); this.n = Math.min(this.burst, this.n + (now - this.at) / 1000 * this.rate); this.at = now;
    if (this.n < 1) return false;
    this.n--; return true;
  }
}

function create(limits) {
  const w = {};
  for (const k of Object.keys(limits)) if (k !== 'socketRate') w[k] = new Windows(limits[k]);
  w.socket = () => new Bucket(limits.socketRate);
  w.sweep = () => { for (const k in w) if (w[k] instanceof Windows) w[k].sweep(); };
  return w;
}
module.exports = { create };
