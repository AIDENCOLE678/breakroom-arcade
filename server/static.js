'use strict';
/* The website files. An allow-list: only what is named here can ever be sent, whatever else sits in the folder. */
const fs = require('node:fs/promises');
const path = require('node:path');
const zlib = require('node:zlib');
const { promisify } = require('node:util');
const gzip = promisify(zlib.gzip);

const FILES = new Set(['index.html', 'site.css', 'site.js']);
const DIRS = new Set(['games', 'admin']);
const TYPES = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', json: 'application/json; charset=utf-8',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', ico: 'image/x-icon',
  woff2: 'font/woff2', woff: 'font/woff', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', webmanifest: 'application/manifest+json'
};
const TEXT = /^(html|css|js|json|svg|webmanifest)$/;
// letters, numbers, - and _ first; so no dotfiles, no "..", no "C:", no "~1", no "file::$DATA"
const SEGMENT = /^[A-Za-z0-9_-](?:[A-Za-z0-9_.-]*[A-Za-z0-9_-])?$/;

/* url path -> { file } | { redirect } | null */
function resolve(root, urlPath) {
  let p; try { p = decodeURIComponent(urlPath); } catch { return null; }
  if (p[0] !== '/') return null;
  const parts = p.slice(1).split('/'), dir = parts[parts.length - 1] === ''; if (dir) parts.pop();
  if (!parts.length) return { file: path.join(root, 'index.html') };
  if (parts.length > 8 || !parts.every((s) => SEGMENT.test(s))) return null;
  if (parts.length === 1 && !dir && FILES.has(parts[0])) return { file: path.join(root, parts[0]) };
  if (!DIRS.has(parts[0])) return null;
  const last = parts[parts.length - 1], ext = last.includes('.') ? last.slice(last.lastIndexOf('.') + 1).toLowerCase() : '';
  if (!dir && !ext) return { redirect: '/' + parts.join('/') + '/' };
  if (!dir && !Object.hasOwn(TYPES, ext)) return null;
  const file = path.join(root, ...parts, dir ? 'index.html' : '');
  return file.startsWith(root + path.sep) ? { file } : null;
}

function csp(req) {
  const h = String(req.headers.host || ''), sock = /^[A-Za-z0-9.:[\]-]{1,255}$/.test(h) ? ` ws://${h} wss://${h}` : '';
  return "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; " +
    `img-src 'self' data: blob:; media-src 'self' data: blob:; worker-src 'self' blob:; connect-src 'self'${sock}; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'`;
}

function create(app) {
  const root = app.cfg.root, zipped = new Map();
  async function serve(req, res, urlPath) {
    const base = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Content-Security-Policy': csp(req), 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()' };
    const text = (code, msg, extra) => { res.writeHead(code, Object.assign({}, base, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }, extra)); res.end(req.method === 'HEAD' ? undefined : msg); };
    if (req.method !== 'GET' && req.method !== 'HEAD') return text(405, 'Method not allowed', { Allow: 'GET, HEAD' });
    const hit = resolve(root, urlPath);
    if (!hit) return text(404, 'Not found');
    if (hit.redirect) return text(308, 'Moved', { Location: hit.redirect });
    let st; try { st = await fs.stat(hit.file); } catch { return text(404, 'Not found'); }
    if (!st.isFile()) return text(404, 'Not found');
    const ext = path.extname(hit.file).slice(1).toLowerCase(), tag = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
    const head = Object.assign({}, base, { 'Content-Type': TYPES[ext], 'Cache-Control': 'no-cache', ETag: 'W/' + tag, 'Last-Modified': st.mtime.toUTCString(), Vary: 'Accept-Encoding' });
    if (String(req.headers['if-none-match'] || '').includes(tag)) { res.writeHead(304, head); return res.end(); }
    let body = await fs.readFile(hit.file);
    if (TEXT.test(ext) && body.length > 1024 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
      const key = hit.file.toLowerCase(), had = zipped.get(key);
      if (had && had.tag === tag) body = had.body;
      else { body = await gzip(body); if (zipped.size > 300) zipped.clear(); zipped.set(key, { tag, body }); }
      head['Content-Encoding'] = 'gzip';
    }
    head['Content-Length'] = body.length;
    res.writeHead(200, head); res.end(req.method === 'HEAD' ? undefined : body);
  }
  return { serve };
}
module.exports = { create, resolve };
