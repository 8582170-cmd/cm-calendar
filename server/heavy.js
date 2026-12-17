/* השרת החלופי (Google Cloud Run או כל שרת Node אחר). מריץ את אותו קוד שרת של האתר (api/*.js), בלי כפילות. שני תפקידים:
   1. בקשות כבדות: Cloudflare מעביר לכאן בקשות מרשימת "כבדות" (functions/_heavy.js), עם מפתח סודי בכותרת x-heavy-key.
   2. גיבוי: כש-Cloudflare הגיע למכסת הבקשות היומית, הדפים באתר (assets/apifail.js) ושלוחות הטלפון פונים לכאן ישירות.
      בפנייה ישירה (בלי המפתח) יש אותן הגנות כמו ב-Cloudflare (functions/api/_middleware.js): כתובות חסומות, ו-240 בקשות לדקה לכל כתובת (חוץ מהטלפון).
      דפדפנים מורשים רק מכתובות האתר (CORS).
   משתני סביבה: HEAVY_KEY (אותו מפתח כמו ב-Cloudflare), ALLOW_ORIGINS (לא חובה), PORT (ש-Cloud Run קובע), וכל ההגדרות הסודיות של האתר. */
'use strict';
const http = require('node:http');
const crypto = require('node:crypto');
const path = require('node:path');

const API = path.join(__dirname, '..', 'api');
/* אותם שמות כמו ב-functions/api/[name].js */
const NAMES = { admin: 'admin', checkout: 'checkout', 'cron-reminders': 'cron-reminders', ical: 'ical', me: 'me', 'nedarim-callback': 'nedarim-callback', order: 'order', pricing: 'pricing', 'rem-confirm': 'rem-confirm', 'rem-subscribe': 'rem-subscribe', ticker: 'ticker', user: 'user', 'yesh-callback': '_yesh_callback' };
const ORIGINS = String(process.env.ALLOW_ORIGINS || 'https://myluach.org,https://www.myluach.org').split(',').map(x => x.trim()).filter(Boolean);
/* כמו functions/api/_middleware.js */
const FREE = /^\/api\/(admin|nedarim-callback|yesh-callback|cron-reminders)(\/|$)/, IVR = new Set(['_auctionivr', '_giveivr', '_ivr', '_ivrcb', '_ops']), LIMIT = 240, WINDOW = 60e3, AUTO_MS = 3600e3;
const hits = new Map(); let blk = { at: 0, list: {} }, blkP = null;
async function blocked() {
  if (Date.now() - blk.at < 30e3) return blk.list;
  if (!blkP) blkP = (async () => { try { const L = await require(path.join(API, '_lib.js')).loadSetting('ipblock'); blk = { at: Date.now(), list: L || {} }; } catch (e) { blk.at = Date.now(); } })().finally(() => { blkP = null; });
  if (blk.at > 0) return blk.list; await blkP; return blk.list;
}
function cors(nreq, oh) { const o = nreq.headers.origin; if (o && ORIGINS.includes(o)) { oh['Access-Control-Allow-Origin'] = o; oh['Vary'] = 'Origin'; } }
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
  const viaCF = !!KEY && same(nreq.headers['x-heavy-key'] || '', KEY), oh = {};
  const m = /^\/api\/([a-z-]+)$/.exec(url.pathname); if (!m || !NAMES[m[1]]) return send(404, '{"error":"not found"}');
  let ip = '';
  if (!viaCF) {
    /* פנייה ישירה: דפדפן רק מכתובות האתר; בקשת preflight; כתובות חסומות; הגבלת קצב */
    const o = nreq.headers.origin; if (o && !ORIGINS.includes(o)) return send(403, '{"error":"origin"}');
    cors(nreq, oh);
    if (nreq.method === 'OPTIONS') { nres.writeHead(204, { ...oh, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Max-Age': '600' }); return nres.end(); }
    ip = String(nreq.headers['x-forwarded-for'] || '').split(',')[0].trim() || nreq.socket.remoteAddress || '';
    const cq = url.pathname === '/api/pricing' ? String(url.searchParams.get('c') || '').split('?')[0] : '';
    if (ip && !FREE.test(url.pathname) && cq !== '_unblock' && !IVR.has(cq)) {
      const B = await blocked(), bi = B[ip]; const deny = until => { nres.writeHead(403, { ...oh, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); nres.end(JSON.stringify({ error: 'blocked', message: 'הגישה מהכתובת שלכם נחסמה זמנית בגלל פעילות חריגה. אם זו טעות, כתבו לנו: contact@myluach.org', until: until || null })); };
      if (bi && (!bi.until || Date.now() < bi.until)) return deny(bi.until);
      const now = Date.now(), h = hits.get(ip);
      if (!h || now - h.t > WINDOW) hits.set(ip, { t: now, n: 1 });
      else if (++h.n > LIMIT) { if (!h.blocked) { h.blocked = true; require(path.join(API, '_sec.js')).block(ip, 'כמות חריגה של בקשות לשרת החלופי (' + h.n + ' בדקה)', AUTO_MS, true).catch(() => {}); blk.at = 0; } return deny(now + AUTO_MS); }
      if (hits.size > 5000) for (const [k, v] of hits) if (now - v.t > WINDOW) hits.delete(k);
    }
  }
  /* הבקשה בצורה שקוד השרת מכיר (כמו functions/_adapter.js ב-Cloudflare) */
  const headers = {}; for (const [k, v] of Object.entries(nreq.headers)) headers[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : v;
  delete headers['x-heavy-key'];
  /* הכתובת של הגולש: מ-Cloudflare (x-heavy-ip, רק אחרי שהמפתח נבדק), או בפנייה ישירה מ-Cloud Run (x-forwarded-for) */
  const gip = viaCF ? headers['x-heavy-ip'] : ip; delete headers['x-heavy-ip'];
  if (gip) { headers['x-forwarded-for'] = headers['x-real-ip'] = headers['cf-connecting-ip'] = gip; }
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
  let st = 200, ended = false; const chunks = [];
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
