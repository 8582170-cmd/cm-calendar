/* שרת לבקשות הכבדות (Google Cloud Run או כל שרת Node אחר).
   מריץ את אותו קוד שרת של האתר (api/*.js), בלי כפילות. Cloudflare מעביר לכאן רק בקשות מרשימת "כבדות" (functions/_heavy.js),
   עם מפתח סודי בכותרת x-heavy-key. בקשה בלי המפתח הנכון נדחית, כך שאי אפשר לפנות לשרת הזה ישירות.
   משתני סביבה: HEAVY_KEY (חובה, אותו מפתח כמו ב-Cloudflare), PORT (ש-Cloud Run קובע), וכל ההגדרות הסודיות של האתר (SUPABASE_URL וכו'). */
'use strict';
const http = require('node:http');
const crypto = require('node:crypto');
const path = require('node:path');

const API = path.join(__dirname, '..', 'api');
/* אותם שמות כמו ב-functions/api/[name].js */
const NAMES = { admin: 'admin', checkout: 'checkout', ical: 'ical', me: 'me', order: 'order', pricing: 'pricing', ticker: 'ticker', user: 'user' };
const H = {}; const handler = n => H[n] || (H[n] = require(path.join(API, NAMES[n] + '.js')));
const KEY = process.env.HEAVY_KEY || '';
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const MAXB = 5 * 1024 * 1024;

function readRaw(req) { return new Promise((ok, no) => { const ch = []; let n = 0; req.on('data', c => { n += c.length; if (n > MAXB) { no(new Error('too big')); req.destroy(); } else ch.push(c); }); req.on('end', () => ok(Buffer.concat(ch).toString('utf8'))); req.on('error', no); }); }

const server = http.createServer(async (nreq, nres) => {
  const url = new URL(nreq.url, 'http://x');
  const send = (st, body, type) => { nres.writeHead(st, { 'Content-Type': type || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); nres.end(body); };
  /* בדיקת חיים (וגם "השכמה" מהניהול): בלי מפתח, בלי מידע */
  if (url.pathname === '/healthz') return send(200, '{"ok":true}');
  if (!KEY || !same(nreq.headers['x-heavy-key'] || '', KEY)) return send(403, '{"error":"forbidden"}');
  const m = /^\/api\/([a-z-]+)$/.exec(url.pathname); if (!m || !NAMES[m[1]]) return send(404, '{"error":"not found"}');
  /* הבקשה בצורה שקוד השרת מכיר (כמו functions/_adapter.js ב-Cloudflare) */
  const headers = {}; for (const [k, v] of Object.entries(nreq.headers)) headers[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : v;
  delete headers['x-heavy-key'];
  /* הכתובת של הגולש: Cloudflare שולח אותה (רק אחרי שהמפתח נבדק סומכים עליה) */
  if (headers['x-heavy-ip']) { headers['x-forwarded-for'] = headers['x-real-ip'] = headers['cf-connecting-ip'] = headers['x-heavy-ip']; }
  let body, txt;
  if (!['GET', 'HEAD'].includes(nreq.method)) {
    try { txt = await readRaw(nreq); } catch (e) { return send(413, '{"error":"too big"}'); }
    const ct = headers['content-type'] || '';
    if (/json/.test(ct)) { try { body = JSON.parse(txt || 'null'); } catch (e) { body = txt; } }
    else if (/x-www-form-urlencoded/.test(ct)) body = Object.fromEntries(new URLSearchParams(txt));
    else body = txt;
  }
  const req = { method: nreq.method, url: url.pathname + url.search, headers, query: Object.fromEntries(url.searchParams), body, rawBody: txt };
  const bg = []; globalThis.__waitUntil = p => { bg.push(Promise.resolve(p).catch(() => {})); };
  let st = 200, ended = false; const oh = {}, chunks = [];
  const res = {
    get statusCode() { return st; }, set statusCode(v) { st = v; },
    setHeader(k, v) { oh[k] = Array.isArray(v) ? v.join(', ') : String(v); return res; }, getHeader(k) { return oh[k]; },
    write(c) { if (c != null) chunks.push(c); return true; },
    end(c) { if (c != null) chunks.push(c); if (ended) return res; ended = true; const out = chunks.length === 1 ? chunks[0] : chunks.map(x => typeof x === 'string' ? x : Buffer.from(x).toString('utf8')).join(''); nres.writeHead(st, oh); nres.end(req.method === 'HEAD' ? undefined : out); return res; }
  };
  const t0 = Date.now();
  try { await handler(m[1])(req, res); }
  catch (e) { console.error(e); if (!ended) { st = 500; res.setHeader('Content-Type', 'application/json'); res.end('{"error":"server error"}'); } }
  if (!ended) { await new Promise(r => setTimeout(r, 0)); if (!ended) res.end(); }
  if (bg.length) await Promise.all(bg); /* עבודה ברקע (מיילים וכו') מסתיימת לפני שהבקשה נסגרת */
  console.log(nreq.method, url.pathname, url.searchParams.get('c') || '', (req.body && req.body.a) || '', st, (Date.now() - t0) + 'ms');
});
server.listen(+process.env.PORT || 8080, () => console.log('heavy server on', +process.env.PORT || 8080));
