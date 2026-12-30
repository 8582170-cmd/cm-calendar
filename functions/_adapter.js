/* Cloudflare Pages Functions: מריץ את פונקציות השרת שב-api/ (שנכתבו בסגנון Node/Vercel: req, res)
   בתוך Cloudflare. ככה יש קוד אחד שעובד בשני המקומות. */
import { AsyncLocalStorage } from 'node:async_hooks';
const H = {};
/* מונה פניות החוצה לכל בקשה (מגבלת Cloudflare בתוכנית החינמית: 50 בבקשה). globalThis.__subLeft() = כמה נשארו לבקשה הנוכחית.
   ב-40 נרשמת אזהרה (בדיקת המערכת מציגה אותה), כדי שמקרה חדש שמתקרב למגבלה ייראה לפני שמשהו נכשל בשקט */
const ALS = new AsyncLocalStorage(), SUBMAX = 50;
if (!globalThis.__subPatched) {
  globalThis.__subPatched = true; const f0 = globalThis.fetch;
  globalThis.fetch = function (...a) {
    const st = ALS.getStore();
    if (st) { st.n++; if (st.n === 40 && !st.warned) { st.warned = true; console.warn('subrequests reached 40', st.label); try { if (globalThis.__subRecord) { const pr = Promise.resolve(globalThis.__subRecord(st.label)).catch(() => {}); if (globalThis.__waitUntil) globalThis.__waitUntil(pr); } } catch (e) {} } }
    return f0.apply(this, a);
  };
  globalThis.__subLeft = () => { const st = ALS.getStore(); return st ? SUBMAX - st.n : 1e9; };
}
export function register(name, fn) { H[name] = fn; }
function setEnv(env) {
  if (typeof process === 'undefined') globalThis.process = { env: {} };
  process.env = process.env || {};
  for (const [k, v] of Object.entries(env || {})) if (typeof v === 'string') process.env[k] = v;
}
export function run(handler, context, extraQuery) { return ALS.run({ n: 0, label: '' }, () => run0(handler, context, extraQuery)); }
async function run0(handler, context, extraQuery) {
  const { request, env } = context, t0 = Date.now();
  setEnv(env);
  /* עבודה ברקע אחרי שהתשובה כבר נשלחה (למשל מיילים אחרי תשלום), כדי שהמתקשר/הגולש לא יחכה לה */
  if (typeof context.waitUntil === 'function') globalThis.__waitUntil = p => { try { context.waitUntil(p); } catch (e) {} };
  /* גישה לקבצים הסטטיים של האתר מתוך השרת, בלי לצאת לאינטרנט (למשל מפת האתר) */
  if (env && env.ASSETS) globalThis.__ASSETS = env.ASSETS;
  const url = new URL(request.url);
  const query = Object.fromEntries(url.searchParams);
  Object.assign(query, extraQuery || {});
  const headers = {};
  request.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
  /* המיקום והכתובת של הגולש, באותם שמות כמו ב-Vercel */
  const cf = request.cf || {};
  if (cf.latitude != null) headers['x-vercel-ip-latitude'] = String(cf.latitude);
  if (cf.longitude != null) headers['x-vercel-ip-longitude'] = String(cf.longitude);
  if (cf.timezone) headers['x-vercel-ip-timezone'] = String(cf.timezone);
  if (cf.country) headers['x-vercel-ip-country'] = String(cf.country);
  const ip = headers['cf-connecting-ip'];
  if (ip) { headers['x-forwarded-for'] = ip; headers['x-real-ip'] = ip; }
  let body, txt;
  if (!['GET', 'HEAD'].includes(request.method)) {
    txt = await request.text();
    const ct = headers['content-type'] || '';
    if (/json/.test(ct)) { try { body = JSON.parse(txt || 'null'); } catch (e) { body = txt; } }
    else if (/x-www-form-urlencoded/.test(ct)) body = Object.fromEntries(new URLSearchParams(txt));
    else body = txt;
  }
  { const st = ALS.getStore(); if (st) st.label = (url.pathname + ' ' + [query.c, query.a, body && typeof body === 'object' ? body.a || body.action || body.act : '', /* שלוחה טלפונית: סוג השלוחה וכמה הקשות כבר היו בשיחה, כדי לדעת איזה שלב עבר את המגבלה */ query.k ? (query.mode || 'main') + ' x' + Object.keys(query).filter(k => /^X\d+$/.test(k)).length : ''].filter(Boolean).join(' ')).slice(0, 80); }
  const req = { method: request.method, url: url.pathname + url.search, headers, query, body, rawBody: typeof txt === 'string' ? txt : undefined };
  const out = { status: 200, headers: new Headers(), chunks: [] };
  let done; const finished = new Promise(r => { done = r; });
  const res = {
    get statusCode() { return out.status; }, set statusCode(v) { out.status = v; },
    setHeader(k, v) { out.headers.set(k, Array.isArray(v) ? v.join(', ') : String(v)); return res; },
    getHeader(k) { return out.headers.get(k); },
    write(c) { if (c != null) out.chunks.push(c); return true; },
    end(c) { if (c != null) out.chunks.push(c); done(); return res; }
  };
  const p = Promise.resolve(handler(req, res));
  await Promise.race([finished, p.then(() => new Promise(r => setTimeout(r, 0)))]);
  await p.catch(e => { if (!out.chunks.length) { out.status = 500; out.chunks.push(JSON.stringify({ error: 'server error' })); } console.error(e); });
  const body2 = out.chunks.length === 1 ? out.chunks[0] : out.chunks.map(c => typeof c === 'string' ? c : new TextDecoder().decode(c)).join('');
  /* Cloudflare מחליף תשובות 502/504 בדף שגיאה משלו (ואז ההודעה האמיתית לא מגיעה לדפדפן): שולחים 500 עם אותו תוכן */
  const st = out.status === 502 || out.status === 504 ? 500 : out.status;
  /* כמה זמן השרת עצמו עבד על הבקשה (כולל המתנה למסד), לבדיקות עומס: מפריד בין זמן השרת לזמן הרשת */
  if (!out.headers.has('Server-Timing')) out.headers.set('Server-Timing', 'app;dur=' + (Date.now() - t0));
  return new Response(request.method === 'HEAD' ? null : body2, { status: st, headers: out.headers });
}
