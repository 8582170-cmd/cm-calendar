/* עזרים משותפים לפונקציות השרת. משתני סביבה (Vercel → Settings → Environment Variables):
   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  — מסד הנתונים (טבלת orders)
   NEDARIM_MOSAD                           — קוד המוסד בנדרים פלוס
   NEDARIM_API_VALID                       — קוד האימות לטופס המוטמע (בממשק הניהול של נדרים פלוס, תחת "מפתחות API")
   NEDARIM_CALLBACK_MAIL_ERROR             — אופציונלי: מייל לעדכון אם ההודעה לאתר נכשלה
   NEDARIM_TEST_AMOUNT                     — אופציונלי: לבדיקה, כל חיוב יהיה בסכום הזה (למשל 1)
   NEDARIM_GROUPE                          — אופציונלי: הקטגוריה (Groupe) שתופיע בנדרים פלוס לכל עסקה
   NEDARIM_GROUPE_DONATION                 — אופציונלי: קטגוריה אחרת לתרומות (אם ריק, אותה קטגוריה)
   NEDARIM_CALLBACK_IPS                    — אופציונלי: רשימת כתובות IP מותרות לקריאה החוזרת, מופרדות בפסיק
   YESH_SECRET, YESH_USERKEY               — יש חשבונית: מפתח API מהחשבון (דף תשלום + קבלה אוטומטית; צריך מסוף סליקה מחובר אצלם)
   YESH_TEST_AMOUNT                        — אופציונלי: לבדיקה, כל חיוב ביש חשבונית יהיה בסכום הזה
   YESH_LOGO_URL                           — אופציונלי: לוגו (https) שיוצג בדף התשלום של יש חשבונית
   SITE_URL                                — אופציונלי, ברירת מחדל https://www.myluach.org */
'use strict';
/* המחירים נקראים מאותו קובץ שהאתר מציג (assets/plans.js), כך שיש מקור אחד בלבד למחירים ולמבצעים. */
globalThis.window = globalThis.window || {};
require('../assets/plans.js');
const LP = globalThis.window.MyLuachPlans;
const PLAN_NAMES = Object.fromEntries(LP.PLANS.filter(p => p.price.ils > 0).map(p => [p.id, p.name]));
const PAID = Object.keys(PLAN_NAMES);

/* הגדרות מדף הניהול (טבלת settings, מפתח 'pricing'). אם אין או שיש תקלה: המחירים שבקובץ. */
/* מסלולים נוספים מהניהול: מוסיפים לרשימת המסלולים בשרת (כדי שהתשלום וההרשאות יכירו אותם) */
function extendPlans(cfg) {
  const list = (cfg && cfg.extra) || []; if (!list.length) return;
  LP.addPlans(list);
  list.forEach(x => { const p = LP.PLANS.find(q => q.id === x.id); if (!p || !(p.price.ils > 0)) return; PLAN_NAMES[p.id] = p.name; if (PAID.indexOf(p.id) < 0) PAID.push(p.id); });
}
async function loadConfig() {
  try {
    const rows = await db('settings?key=eq.pricing&select=value');
    const cfg = (rows && rows[0] && rows[0].value) || {};
    extendPlans(cfg);
    return cfg;
  } catch (e) { console.error('config', e.message); return {}; }
}

/* אותן הגדרות, עם זיכרון של דקה: לשלוחות הטלפון ולדפים הציבוריים, שכל בקשה בהם צריכה להיות מהירה */
let CFGC = null;
async function loadConfigCached() { return shared('cfg', 60000, loadConfig); }

/* זיכרון משותף לכל מופעי השרת באותו מרכז נתונים של Cloudflare, עם רענון ברקע.
   מופע חדש לא צריך ללכת למסד הרחוק: הוא לוקח את הנתונים מהזיכרון המשותף תוך מילי־שניות.
   כשהנתונים בני יותר מ-ttl, הבקשה מקבלת מיד את הגרסה הקיימת והעדכון מהמסד נעשה מאחורי הקלעים.
   רק אם אין נתונים בכלל (או שהם בני יותר מ-15 דקות) מחכים למסד. במחשב/ורסל, בלי caches, זה פשוט זיכרון מקומי. */
const SH = new Map(), SHL = new Map(), STALE_MAX = 15 * 60000;
/* המפתח כולל את המסד (טוקיו / פרנקפורט), כדי שאתר בדיקה שעובד מול מסד אחר לא יקבל נתונים של האתר החי ולהפך */
const shKey = k => 'https://shared-cache.myluach.internal/v1/' + ((env('SUPABASE_URL').match(/\/\/([^.]+)/) || [])[1] || 'db') + '/' + encodeURIComponent(k);
const shCache = () => (typeof caches !== 'undefined' && caches.default) ? caches.default : null;
const bg = p => { if (globalThis.__waitUntil) globalThis.__waitUntil(p); };
function shRefresh(key, fn) {
  if (SHL.has(key)) return SHL.get(key);
  const p = (async () => {
    const v = await fn(), e = { at: Date.now(), v }; SH.set(key, e); if (SH.size > 300) SH.delete(SH.keys().next().value);
    const C = shCache(); if (C) bg(C.put(shKey(key), new Response(JSON.stringify(e), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=900' } })).catch(() => {}));
    return v;
  })().finally(() => SHL.delete(key));
  SHL.set(key, p); return p;
}
async function shared(key, ttl, fn) {
  let e = SH.get(key); if (e && Date.now() - e.at < ttl) return e.v;
  const C = shCache();
  if (C) { try { const r = await C.match(shKey(key)); if (r) { const x = await r.json(); if (x && (!e || x.at > e.at)) { e = x; SH.set(key, x); } } } catch (err) {} }
  if (e && Date.now() - e.at < ttl) return e.v;
  if (e && Date.now() - e.at < STALE_MAX) { const p = shRefresh(key, fn).catch(err => console.error('shared refresh', key, err.message)); bg(p); return e.v; }
  try { return await shRefresh(key, fn); } catch (err) { if (e) return e.v; throw err; }
}
/* אחרי שינוי בניהול: לשכוח מיד (במופע הזה ובמרכז הנתונים הזה; במקומות אחרים זה מתעדכן תוך דקה) */
function sharedDrop(key) { SH.delete(key); const C = shCache(); if (C) bg(C.delete(shKey(key)).catch(() => {})); }

/* הגדרה כללית מטבלת settings לפי מפתח (למשל 'voice', 'content'). אין: {} */
async function loadSetting(key) {
  try { const rows = await db('settings?key=eq.' + encodeURIComponent(key) + '&select=value'); return (rows && rows[0] && rows[0].value) || {}; }
  catch (e) { console.error('setting', key, e.message); return {}; }
}
async function saveSetting(key, value) {
  await db('settings', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key, value, updated_at: new Date().toISOString() }) });
}

/* היום לפי שעון ישראל, בפורמט YYYY-MM-DD, להשוואה מול תאריכי סיום */
function today() { return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }); }
const live = x => x && (!x.until || today() <= x.until);

const isNum = v => typeof v === 'number' && isFinite(v) && v >= 0;
/* המחירים, הנחות ההיכרות והמבצע הכללי — מה שמוצג לכולם */
function publicPricing(cfg) {
  const plans = {};
  LP.PLANS.forEach(p => {
    const o = (cfg.plans || {})[p.id] || {};
    plans[p.id] = {
      /* במסלול בתשלום מחיר 0 או ריק = המחיר שבקובץ (הגנה מפני שמירה ריקה בניהול) */
      ils: isNum(o.ils) && (o.ils > 0 || !(p.price.ils > 0)) ? +o.ils : p.price.ils,
      usd: isNum(o.usd) && (o.usd > 0 || !(p.price.usd > 0)) ? +o.usd : p.price.usd,
      intro: isNum(o.intro) ? +o.intro : (p.intro || 0)
    };
  });
  const s = cfg.sale;
  const sale = s && s.on && +s.percent > 0 && live(s) ? { percent: +s.percent, plans: s.plans && s.plans.length ? s.plans : PAID, until: s.until || '', label: s.label || '' } : null;
  return { plans, sale, off: (cfg.off || []).slice(), extra: (cfg.extra || []).map(x => ({ id: x.id, name: x.name, base: x.base, ils: x.ils, usd: x.usd, downloads: x.downloads, events: x.events, tagline: x.tagline, bullets: x.bullets, cd: !!x.cd, on: !!x.on })), pay: ['paypal', 'sumit', 'yesh'].includes(cfg.pay) ? cfg.pay : 'nedarim', ppAcct: !!cfg.ppAcct, ppGpay: !!cfg.ppGpay, ppMode: env('PAYPAL_MODE') === 'sandbox' ? 'sandbox' : 'live', ppc: env('PAYPAL_CLIENT_ID') || '', renew: cfg.renew && cfg.renew.on && +cfg.renew.percent > 0 ? +cfg.renew.percent : 0, snapImg: cfg.sampleImgRate == null ? 20 : +cfg.sampleImgRate, snapPx: +cfg.sampleImgPx || 220, snapQ: +cfg.sampleImgQ || 55, torah: !!(cfg.torah && cfg.torah.on) };
}

/* קופון בתוקף? מחזיר את הקופון או הודעת שגיאה */
async function checkCoupon(cfg, code, plan) {
  code = String(code || '').trim().toUpperCase();
  if (!code) return null;
  const c = (cfg.coupons || []).find(x => String(x.code || '').toUpperCase() === code);
  if (!c || !c.on || !(+c.percent > 0)) return { error: 'הקוד לא קיים או לא פעיל' };
  if (!live(c)) return { error: 'תוקף הקוד הסתיים' };
  if (c.plans && c.plans.length && c.plans.indexOf(plan) < 0) return { error: 'הקוד לא תקף למסלול הזה' };
  if (+c.max > 0) {
    const used = await db('orders?coupon=eq.' + encodeURIComponent(code) + '&status=eq.paid&select=id');
    if ((used || []).length >= +c.max) return { error: 'הקוד נוצל עד הסוף' };
  }
  return { code, percent: +c.percent };
}

/* המחיר הסופי: ההנחה הגבוהה מבין היכרות, מבצע וקופון (לא מצטברות) */
function finalPrice(pub, plan, coupon, renew) {
  const p = pub.plans[plan];
  if (!p || !(p.ils > 0) || PAID.indexOf(plan) < 0) return null;
  let off = p.intro || 0, why = off ? 'intro' : '';
  if (pub.sale && pub.sale.plans.indexOf(plan) >= 0 && pub.sale.percent > off) { off = pub.sale.percent; why = 'sale'; }
  if (coupon && coupon.percent > off) { off = coupon.percent; why = 'coupon'; }
  if (renew && renew.percent > off) { off = renew.percent; why = 'renew'; }
  off = Math.min(100, Math.max(0, off));
  return { amount: Math.round(p.ils * (100 - off)) / 100, base: p.ils, off, why };
}

function priceFor(plan) { const r = finalPrice(publicPricing({}), plan); return r && r.amount; }

function env(k) { return String(process.env[k] || '').trim(); }

/* כתובת ה-IP של הגולש ומיקום משוער (מדינה · עיר), לשמירה בהזמנות, הורדות, תזכורות והתחברות */
function reqMeta(req) {
  const H = (req && req.headers) || {};
  const ip = String(H['cf-connecting-ip'] || H['x-real-ip'] || H['x-forwarded-for'] || '').split(',')[0].trim().slice(0, 45);
  if (!ip) return null;
  let city = String(H['x-vercel-ip-city'] || ''); try { city = decodeURIComponent(city); } catch (e) {}
  let ua = null; try { ua = require('./_sec').uaInfo(H['user-agent']); } catch (e) {}
  return { ip, ip_geo: [String(H['x-vercel-ip-country'] || ''), city].filter(Boolean).join(' · ').slice(0, 80) || null, ...(ua ? { ua } : {}) };
}
/* opts.meta: מוסיף את ip/ip_geo לרשומה. אם העמודות עוד לא נוספו במסד הנתונים, שומרים בלעדיהן */
/* Supabase מחזיר לכל היותר 1000 שורות בבקשה (max_rows), גם כשמבקשים limit גבוה יותר, ובלי שום סימן לכך שהרשימה נחתכה.
   לכן קריאה שהחזירה בדיוק 1000 שורות, בלי offset בכתובת, ממשיכה לבד לעמודים הבאים עד ה-limit שביקשו (או עד הסוף).
   כל עמוד הוא פנייה נפרדת (מגבלת 50 הפניות בבקשה ב-Cloudflare), ולכן עד 40 עמודים (40 אלף שורות); מעבר לזה נזרקת שגיאה, ולא חוזרת רשימה חסרה */
const PAGE = 1000;
async function db(path, opts = {}) {
  const res = await db1(path, opts), read = !opts.method || opts.method === 'GET';
  if (!read || !Array.isArray(res) || res.length !== PAGE || /[?&]offset=/.test(path) || (opts.headers && (opts.headers.Range || opts.headers.range))) return res;
  const m = /[?&]limit=(\d+)/.exec(path), lim = m ? +m[1] : Infinity; if (lim <= PAGE) return res;
  const base = path.replace(/([?&])limit=\d+&?/, '$1').replace(/[?&]$/, ''), sep = base.includes('?') ? '&' : '?', out = res.slice();
  for (let off = PAGE, n = 1; off < lim; off += PAGE, n++) {
    if (n >= 40) throw new Error('db too many rows (over 40000): ' + path.split('?')[0]);
    const L = await db1(base + sep + 'limit=' + Math.min(PAGE, lim - off) + '&offset=' + off, opts);
    if (!Array.isArray(L)) break; out.push(...L); if (L.length < Math.min(PAGE, lim - off)) break;
  }
  return out;
}
/* ספירת שורות בלי להוריד אותן (כותרת Content-Range של Supabase): פנייה אחת, גם לטבלה גדולה */
async function dbCount(path) {
  const url = env('SUPABASE_URL').replace(/\/$/, ''), key = env('SUPABASE_SERVICE_ROLE_KEY');
  const r = await fetch(url + '/rest/v1/' + path + (path.includes('?') ? '&' : '?') + 'limit=1', { method: 'HEAD', headers: { apikey: key, ...(key.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + key }), Prefer: 'count=exact' } });
  const m = /\/(\d+)$/.exec(r.headers.get('content-range') || ''); if (!r.ok || !m) throw new Error('db count ' + r.status); return +m[1];
}
async function db1(path, opts = {}) {
  if (opts.meta && opts.body && /^(POST|PATCH)$/.test(opts.method || '')) {
    const { meta, ...rest } = opts; let o = null; try { o = JSON.parse(rest.body); } catch (e) {}
    if (!o || typeof o !== 'object' || Array.isArray(o)) return db1(path, rest);
    /* אם חסרות עמודות במסד הנתונים: מנסים שוב עם פחות שדות (קודם רק IP, ואז בלי כלום) */
    const tries = [meta, meta.ip ? { ip: meta.ip, ip_geo: meta.ip_geo } : null, {}].filter(Boolean);
    for (let i = 0; i < tries.length; i++) {
      try { return await db1(path, { ...rest, body: JSON.stringify({ ...o, ...tries[i] }) }); }
      catch (e) { if (i === tries.length - 1 || !/PGRST204|column|schema cache/i.test(e.message)) throw e; }
    }
  }
  if (opts.meta !== undefined) { const { meta, ...rest } = opts; opts = rest; }
  const url = env('SUPABASE_URL').replace(/\/$/, ''), key = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY');
  /* מגבלת זמן לכל פנייה (שהמתקשר לא ייתקע בשקט), וניסיון חוזר אחד בקריאה בלבד (לא בכתיבה, כדי לא לכתוב פעמיים) כשהמסד עמוס או שהחיבור נפל */
  const read = !opts.method || opts.method === 'GET', T = read ? 4500 : 12000;
  for (let att = 0; ; att++) {
    const ac = typeof AbortController === 'function' ? new AbortController() : null, tm = ac ? setTimeout(() => ac.abort(), T) : null;
    let r, txt;
    try {
      r = await fetch(url + '/rest/v1/' + path, {
        ...opts, ...(ac ? { signal: ac.signal } : {}),
        /* מפתח מהסוג החדש (sb_secret_...) עובר רק בכותרת apikey; מפתח JWT ישן עובר גם כ-Bearer */
        headers: { apikey: key, ...(key.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + key }), 'Content-Type': 'application/json', Prefer: 'return=representation', ...(opts.headers || {}) }
      });
      txt = await r.text();
    } catch (e) { if (tm) clearTimeout(tm); if (read && att < 1) { await new Promise(z => setTimeout(z, 250)); continue; } throw new Error('db network ' + (e.name === 'AbortError' ? 'timeout' : e.message)); }
    if (tm) clearTimeout(tm);
    if (!r.ok && read && att < 1 && (r.status >= 500 || r.status === 429)) { await new Promise(z => setTimeout(z, 300)); continue; }
    if (!r.ok) throw new Error('db ' + r.status + ' ' + txt.slice(0, 300));
    return txt ? JSON.parse(txt) : null;
  }
}

/* גוף הבקשה בכל צורה: JSON (גם בלי Content-Type), טופס, או פרמטרים בכתובת */
function readBody(req) {
  let b = req.body;
  if (Buffer.isBuffer(b)) b = b.toString('utf8');
  if (typeof b === 'string') {
    const s = b.trim();
    try { b = JSON.parse(s); } catch (e) { b = Object.fromEntries(new URLSearchParams(s)); }
  }
  return { ...(req.query || {}), ...(b && typeof b === 'object' ? b : {}) };
}

/* המשתמש המחובר, לפי אסימון הכניסה שהדפדפן שולח (Authorization: Bearer ...). אין אסימון או לא תקף: null */
async function getUser(req) {
  const h = String(req.headers.authorization || req.headers.Authorization || '');
  const token = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!token) return null;
  const url = env('SUPABASE_URL').replace(/\/$/, ''), key = env('SUPABASE_SERVICE_ROLE_KEY');
  try {
    const r = await fetch(url + '/auth/v1/user', { headers: { apikey: key, Authorization: 'Bearer ' + token } });
    if (!r.ok) return null;
    const u = await r.json();
    if (!u || !u.id) return null;
    const em = String(u.email || '').toLowerCase();
    /* לקוח שנחסם בכרטיס הלקוח בניהול */
    try { if (await require('./_custadmin').blocked(em)) return null; } catch (e) {}
    return { id: u.id, email: em };
  } catch (e) { return null; }
}

/* המסלול הגבוה ביותר ששולם ב-400 הימים האחרונים (לפי חשבון או מייל) */
/* אילו רכישות פותחות את לוח הספירה: מסלולי ספירה, המסלול המלא (או מסלול שמבוסס עליו), והזמנות מלפני שנוספו מסלולי הספירה */
const CD_SPLIT = '2026-10-22T13:45:00Z';
function cdUsable(o) { const p = LP.PLANS.find(x => x.id === o.plan) || {}; return !!p.cd || LP.rank(o.plan) >= 3 || (!!o.paid_at && o.paid_at < CD_SPLIT); }
async function bestPlan(user) {
  await loadConfig();
  const since = new Date(Date.now() - 400 * 864e5).toISOString();
  const or = 'or=(user_id.eq.' + user.id + (user.email ? ',email.eq.' + encodeURIComponent(user.email) : '') + ')';
  const rows = await db('orders?select=plan&status=eq.paid&paid_at=gte.' + encodeURIComponent(since) + '&' + or);
  const rank = id => LP.rank(id), cdOnly = id => !!(LP.PLANS.find(p => p.id === id) || {}).cd;
  let plan = null; (rows || []).forEach(o => { if (PAID.indexOf(o.plan) >= 0 && !cdOnly(o.plan) && (!plan || rank(o.plan) > rank(plan))) plan = o.plan; });
  return plan;
}
/* המסלול ששולם, ממתי, וכמה הורדות בתשלום נוצלו מאז (טבלת downloads; אם עוד לא נוצרה: used=null) */
async function planInfo(user, cd) {
  await loadConfig();
  const since = new Date(Date.now() - 400 * 864e5).toISOString();
  const or = 'or=(user_id.eq.' + user.id + (user.email ? ',email.eq.' + encodeURIComponent(user.email) : '') + ')';
  const rows = await db('orders?select=plan,paid_at&status=eq.paid&paid_at=gte.' + encodeURIComponent(since) + '&' + or + '&order=paid_at.asc');
  const rank = id => LP.rank(id);
  const cdOnly = id => !!(LP.PLANS.find(p => p.id === id) || {}).cd;
  let best = null; (rows || []).forEach(o => { if (PAID.indexOf(o.plan) >= 0 && (cd ? cdUsable(o) : !cdOnly(o.plan)) && (!best || rank(o.plan) >= rank(best.plan))) best = o; });
  if (!best) return { plan: null, limit: 0, used: 0, left: 0 };
  /* הורדות נוספות שבעל האתר הוסיף ללקוח בדף הניהול (settings → dlbonus, לפי מייל) */
  let bonus = 0; try { const B = (await loadSetting('dlbonus')) || {}, e = B[String(user.email || '').toLowerCase()]; bonus = e ? (+e.n || 0) : 0; } catch (e) {}
  const limit = Math.max(0, ((LP.PLANS.find(p => p.id === best.plan) || {}).downloads || 0) + bonus);
  let used = null;
  try { const d = await db('downloads?select=id&kind=eq.paid&user_id=eq.' + user.id + '&created_at=gte.' + encodeURIComponent(best.paid_at) + '&limit=1000'); used = (d || []).length; } catch (e) { used = null; }
  return { plan: best.plan, since: best.paid_at, limit, bonus, used, left: used == null ? null : Math.max(0, limit - used) };
}
/* רישום המשתמש במאגר (מייל, ובהמשך טלפון) */
async function upsertProfile(user, extra, req) {
  try { await db('profiles', { meta: req ? reqMeta(req) : null, method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: user.id, email: user.email, updated_at: new Date().toISOString(), ...(extra || {}) }) }); } catch (e) { console.error('profile', e.message); }
}

function json(res, code, obj) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}

/* מגבלת הפניות של Cloudflare: low(k) = נשארו פחות מ-k פניות לבקשה הזאת (בלולאות: לעצור ולהשאיר מקום לשמירה). במחשב / בבדיקות: תמיד false */
const subLeft = () => (typeof globalThis.__subLeft === 'function' ? globalThis.__subLeft() : 1e9);
const low = k => subLeft() < (k || 10);
/* רישום בקשה שהגיעה ל-40 פניות (מוצג בבדיקת המערכת): עד 30 אחרונות */
globalThis.__subRecord = async label => { const o = (await loadSetting('subwarn').catch(() => null)) || {}, L = Array.isArray(o.list) ? o.list : []; L.unshift({ l: String(label || '').slice(0, 80), at: new Date().toISOString() }); await saveSetting('subwarn', { list: L.slice(0, 30) }); };
module.exports = { subLeft, low, dbCount, shared, sharedDrop, loadConfigCached, reqMeta, cdUsable, loadSetting, saveSetting, bestPlan, planInfo, upsertProfile, getUser, PLAN_NAMES, PAID, LP, priceFor, loadConfig, publicPricing, checkCoupon, finalPrice, today, env, db, readBody, json };
