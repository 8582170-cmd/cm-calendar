/* מכירה סינית (myluach.org/auction): השרת.
   כתובת: /api/pricing?c=_auction, פעולה בשדה a.
   ציבורי:  sale, checkout, status, progress, rep
   מנהל המכירה (מחובר, בעל המכירה או בעל האתר): mine, create, get, save, products, pkgs, reps, customers, customer,
             orders, order, manual, report, draw, draws, audioUrl, audioSet, close, open
   בעל האתר: site (הגדרות האגף)
   שלוחת הטלפון: /api/pricing?c=_auctionivr&s=<כתובת>&k=<מפתח>, בקובץ _auction_ivr.js
   הטבלאות: tools/supabase_auction.sql */
'use strict';
const crypto = require('node:crypto');
const { db, json, readBody, getUser, env, loadSetting, saveSetting, reqMeta } = require('./_lib');
const C = require('./_auction_core'), PAY = require('./_auction_pay');

const r2 = n => Math.round(n * 100) / 100;
/* כניסה מונפשת (אוצרות). כבויה כברירת מחדל */
const hexC = (v, d) => (/^#[0-9a-fA-F]{6}$/.test(String(v || '')) ? String(v) : d);
const cleanJourney = x => { x = x && typeof x === 'object' ? x : {}; return { on: !!x.on, path: x.path !== false, prog: x.prog !== false, doors: false, fly: x.fly === true, auto: 0, chapters: [] }; };
const cleanPos = v => (v == null || v === '' || isNaN(+v)) ? null : Math.max(-50, Math.min(50, Math.round(+v)));
const cleanSway = v => Math.max(0, Math.min(40, Math.round(+v || 0)));
const cleanSwayT = v => Math.max(2, Math.min(20, Math.round(+v || 6)));
const cleanRect = r => { if (!Array.isArray(r) || r.length !== 4) return null; const v = r.map(n => Math.round(+n * 100) / 100); if (v.some(n => !isFinite(n))) return null; const x = Math.max(0, Math.min(99, v[0])), y = Math.max(0, Math.min(99, v[1])); return [x, y, Math.max(1, Math.min(100 - x, v[2])), Math.max(1, Math.min(100 - y, v[3]))]; };
const cleanScene = x => { x = x && typeof x === 'object' ? x : {}; const bg = /^(https:\/\/|\/assets\/[\w.-]+$)/.test(x.bg || '') ? String(x.bg).slice(0, 500) : ''; const o = { on: !!x.on, bg };
  if (bg && Array.isArray(x.slots)) { const sl = x.slots.slice(0, 8).map(t => { const hot = cleanRect(t && t.hot); return hot ? { pid: t.pid != null && t.pid !== '' && isFinite(+t.pid) ? Math.round(+t.pid) : null, hot, price: cleanRect(t.price), desc: cleanRect(t.desc) } : null; }).filter(Boolean); if (sl.length) { o.slots = sl; o.ar = Math.max(.3, Math.min(6, Math.round((+x.ar || 2.5) * 1000) / 1000)); } }
  return o; };
const cleanCat = x => { x = x && typeof x === 'object' ? x : {}; const ok = u => /^(https:\/\/|\/assets\/[\w.-]+$)/.test(u || '') ? String(u).slice(0, 500) : '';
  let src = Array.isArray(x.pages) ? x.pages : (x.bg ? [{ bg: x.bg, ar: x.ar, areas: x.areas }] : []), left = 600;
  const pages = src.slice(0, 150).map(g => { const bg = ok(g && g.bg); if (!bg) return null; const a = (Array.isArray(g.areas) ? g.areas : []).slice(0, Math.min(80, left)).map(t => { const hot = cleanRect(t && t.hot), id = Math.round(+(t && t.id)); return hot && isFinite(id) && (t.t === 'p' || t.t === 'k' || t.t === 'b') ? { t: t.t, id, hot } : null; }).filter(Boolean); left -= a.length; return { bg, ar: Math.max(.3, Math.min(6, Math.round((+g.ar || 1.4) * 1000) / 1000)), join: !!g.join, full: !!g.full, areas: a }; }).filter(Boolean);
  return { on: !!x.on, mode: x.mode === 'book' ? 'book' : '', only: !!x.only, side: !!x.side, pages }; };
const cleanLockIn = x => { x = x && typeof x === 'object' ? x : {}; return { on: !!x.on, bg: /^(https:\/\/|\/assets\/[\w.-]+$)/.test(x.bg || '') ? String(x.bg).slice(0, 500) : '', t1: clean(x.t1, 60), t2: clean(x.t2, 80), cd: x.cd !== false, pot: x.pot !== false }; };
const TOPC = new Map();
/* לוגואים של נותן החסות למוצר: עד 3 כתובות (https או קובץ באתר), שורה לכל לוגו */
const logosOf = v => (Array.isArray(v) ? v : String(v || '').split(/[\n,]+/)).map(x => String(x || '').trim()).filter(x => /^(https:\/\/[^\s"'<>]+|\/assets\/[\w\/.-]+)$/.test(x) && !/\.\./.test(x)).slice(0, 3).map(x => x.slice(0, 500));
const cleanCine = x => { x = x && typeof x === 'object' ? x : {}; const u = v => /^(https:\/\/|\/assets\/[\w\/.-]+$)/.test(v || '') && !/\.\./.test(v) ? String(v).slice(0, 500) : ''; const n = (v, a, b, d) => { v = parseFloat(v); return isFinite(v) ? Math.max(a, Math.min(b, v)) : d; };
  return { on: !!x.on, prods: !!x.prods, look: ['vault', 'vault2'].includes(x.look) ? x.look : '', heroK: clean(x.heroK, 80), heroT: clean(x.heroT, 120), heroB1: clean(x.heroB1, 40), heroB2: clean(x.heroB2, 40), centersUntil: clean(x.centersUntil, 80), top: x.top !== false, topT: clean(x.topT, 40), topN: clean(x.topN, 200), bv: u(x.bv), bvh: u(x.bvh), bvo: !!x.bvo, bvp: u(x.bvp), cam: u(x.cam), rev: u(x.rev), logo: u(x.logo), seal: u(x.seal), kx: n(x.kx, 5, 95, 46), ky: n(x.ky, 5, 95, 67.9), sparks: !!x.sparks, color: /^#[0-9a-f]{6}$/i.test(x.color || '') ? x.color : '', b1: clean(x.b1, 60), b2: clean(x.b2, 60), sub: clean(x.sub, 120), hint: clean(x.hint, 60), rt: clean(x.rt, 40), rs: clean(x.rs, 60), alt: clean(x.alt, 120), halls: String(x.halls || '').replace(/[<>]/g, '').slice(0, 600), unit: clean(x.unit, 20), ph: clean(x.ph, 50), lt: n(x.lt, -600, 200, 0), causeT: clean(x.causeT, 40), cause: String(x.cause || '').replace(/[<>]/g, '').slice(0, 1800), causeImg: u(x.causeImg), pot: x.pot === true, potPid: Math.max(0, Math.round(+x.potPid) || 0), potAmt: x.potAmt !== false, potCd: x.potCd !== false, potAll: x.potAll === true, hundredPid: Math.max(0, Math.round(+x.hundredPid) || 0), hundredN: Math.max(1, Math.min(20, Math.round(+x.hundredN) || 1)), hundredX: clean(x.hundredX, 300), potT: clean(x.potT, 40), potTxt: clean(x.potTxt, 160), potImg: u(x.potImg), hundredT: clean(x.hundredT, 40), hundred: clean(x.hundred, 220), hundredImg: u(x.hundredImg), donT: clean(x.donT, 40), donTxt: clean(x.donTxt, 220), donUrl: /^https:\/\//.test(x.donUrl || '') ? String(x.donUrl).slice(0, 400) : '', centersT: clean(x.centersT, 40), donOn: x.donOn === true, donAmts: String(x.donAmts || '').replace(/[^\d,\s]/g, '').slice(0, 60), centers: String(x.centers || '').replace(/[<>]/g, '').slice(0, 4500) }; };
const cleanProdBg = x => { x = x && typeof x === 'object' ? x : {}; const u = /^(https:\/\/|\/assets\/[\w.-]+$)/.test(x.img || '') ? String(x.img).slice(0, 500) : ''; return { preset: x.preset === 'lockkey' || x.preset === 'hall' ? x.preset : '', img: u, op: Math.max(4, Math.min(100, Math.round(+x.op || 18))), mode: x.mode === 'cover' ? 'cover' : 'tile' }; };
const cleanIntro = x => { x = x && typeof x === 'object' ? x : {}; return { on: !!x.on, nohead: !!x.nohead, lsz: Math.max(40, Math.min(180, Math.round(+x.lsz || 100))), lx: Math.max(-50, Math.min(50, Math.round(+x.lx || 0))), kind: ['image', 'both'].includes(x.kind) ? x.kind : 'treasure', title: clean(x.title, 40), org: clean(x.org, 40), l1: clean(x.l1, 60), l2: clean(x.l2, 60), l3: clean(x.l3, 60), l4: clean(x.l4, 60), cta: clean(x.cta, 30), c1: hexC(x.c1, ''), c2: hexC(x.c2, ''), pic: /^https:\/\//.test(x.pic || '') ? String(x.pic).slice(0, 500) : '', logo: /^(https:\/\/|\/assets\/[\w.-]+$)/.test(x.logo || '') ? String(x.logo).slice(0, 500) : '', cut: /^(https:\/\/|\/assets\/[\w.-]+$)/.test(x.cut || '') ? String(x.cut).slice(0, 500) : '', pic2: /^https:\/\//.test(x.pic2 || '') ? String(x.pic2).slice(0, 500) : '', hot: /^\d{1,3}(\.\d)?(,\d{1,3}(\.\d)?){3}$/.test(String(x.hot || '')) ? String(x.hot) : '', once: x.once === true }; };
const clean = (v, n) => String(v == null ? '' : v).replace(/[<>]/g, '').trim().slice(0, n || 200);
const phoneN = v => { v = String(v || '').replace(/[^\d+]/g, '').replace(/^00(?=[1-9])/, '+'); if (/^\+?972/.test(v)) v = '0' + v.replace(/^\+?972/, ''); if (/^\+[1-9]\d{7,14}$/.test(v)) return v; return /^0\d{8,9}$/.test(v) ? v : ''; };
const mailN = v => { v = String(v || '').trim().toLowerCase(); return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v) && v.length <= 120 ? v : ''; };
const SLUG = /^[a-z0-9][a-z0-9-]{2,39}$/;
const SITE = () => (env('SITE_URL') || 'https://www.myluach.org').replace(/\/$/, '');
const enc = encodeURIComponent;
/* מראות כלליים וסוגי אתר חי שמותרים בהגדרות */
const STYLES = ['soft', 'bold', 'elegant', 'glass', 'dark', 'bento', 'warm', 'gala', 'fresh', 'otzrot'], LOOKS = ['live', 'aurora', 'fireworks', 'gold', 'balloons', 'studio'];

/* כל השורות (Supabase מחזיר עד 1000 בכל פעם) */
async function all(path) {
  const out = []; for (let off = 0; off < 200000; off += 1000) { const L = await db(path + (path.includes('?') ? '&' : '?') + 'limit=1000&offset=' + off); out.push(...(L || [])); if (!L || L.length < 1000) break; }
  return out;
}
/* הגדרות האגף (בעל האתר): open = כל משתמש יכול לפתוח מכירה, sitePay / kehilot = ספקי סליקה נוספים */
/* רשימת אתרים מותרים להטמעה: שמות דומיין בלבד (בלי כתובת מלאה, נתיב או פורט), עד 100 */
function embedHosts(v) { const L = (Array.isArray(v) ? v : String(v || '').split(/[\s,;]+/)).map(x => String(x || '').trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/[\/?#:].*$/, '').replace(/^www\./, '').replace(/\.$/, '')).filter(x => /^[a-z0-9\u0590-\u05ff-]+(\.[a-z0-9\u0590-\u05ff-]+)+$/.test(x)); return [...new Set(L)].slice(0, 100); }
async function site() { const s = await loadSetting('auction').catch(() => ({})); return { open: s.open === true, reqPay: s.reqPay === true, sitePay: s.sitePay === true, kehilot: s.kehilotOff !== true, cancel: s.cancel === true, note: String(s.note || ''), intro: String(s.intro || ''), infoText: String(s.infoText || ''), giveAllow: s.giveAllow === 'none' ? 'none' : 'all', embedAllow: s.embedAllow === 'list' ? 'list' : 'all', embedSites: Array.isArray(s.embedSites) ? s.embedSites : [], fee: FEE.feeOf(s.fee) }; }
const FEE = require('./_fee');
/* האם המכירה יכולה להפעיל במקביל התרמה לארגון: לפי מה שבעל האתר קבע למכירה הזאת, אחרת לפי ברירת המחדל */
const giveOk = (s, S) => { const g = ((s.cfg || {}).admin || {}).give; return g === 'yes' ? true : g === 'no' ? false : S.giveAllow !== 'none'; };
const admins = () => [env('OWNER_EMAIL'), ...env('AUCTION_ADMINS').split(',')].map(s => s.trim().toLowerCase()).filter(Boolean);
const isAdmin = u => !!u && admins().includes(String(u.email || '').toLowerCase());

/* המכירה, עם מטמון קצר לבקשות הציבוריות והטלפון (המהירות חשובה בשיחה) */
const CACHE = new Map();
const PUBC = new Map(); /* תשובת "sale" הציבורית לפי כתובת, ל-30 שניות: חוסכת שאילתות למסד בכל כניסה */
/* בונוס כרטיסים: על כל 'per' כרטיסים מאותו מחיר, 'add' במתנה (assets/auction-price.js) */
const tiersOf = s => String(s || '').split(/[\n,;]+/).map(l => l.split('=').map(x => Math.floor(+x.trim()))).filter(t => t.length === 2 && t[0] >= 2 && t[0] <= 999 && t[1] >= 1 && t[1] <= 99).sort((x, y) => x[0] - y[0]).slice(0, 8);
const tbOf = c => { const t = c && c.tb; if (!t || !t.on) return null; const tiers = tiersOf(t.tiers); if (!tiers.length && !(+t.per >= 2)) return null; /* חצי קופה לא משתתפת בבונוס: כל כרטיס בה חייב להכניס לקופה את מחירו */
  const k = c.cine || {}, pot = k.pot && !k.potAll && Math.round(+k.potPid) > 0 ? [Math.round(+k.potPid)] : [];
  return { per: Math.min(99, Math.floor(+t.per) || 0), add: Math.max(1, Math.min(20, Math.floor(+t.add) || 1)), max: Math.max(0, Math.min(999, Math.floor(+t.max) || 0)), tiers, ex: pot }; };
const LOADING = new Map();
async function load(slug, fresh, ttl) {
  slug = String(slug || '').toLowerCase(); if (!SLUG.test(slug)) return null;
  const c = CACHE.get(slug); if (!fresh && c && Date.now() - c.at < (ttl || 20000)) return c.v;
  /* מופע חדש של השרת (זיכרון ריק): לוקחים את המכירה מהזיכרון המשותף של מרכז הנתונים, אם היא בת פחות מאותו ttl. אף פעם לא ישנה יותר ממה שהיה עד עכשיו */
  if (!fresh && !c) { const x = await saleCacheGet(slug); if (x && x.v && Date.now() - x.at < (ttl || 20000)) { const v = x.v; v.products.tb = tbOf(v.cfg); CACHE.set(slug, { at: x.at, v }); return v; } }
  /* כמה בקשות באותו רגע שצריכות את אותה מכירה: פנייה אחת למסד, וכולן מחכות לה */
  if (!fresh && LOADING.has(slug)) return LOADING.get(slug);
  const p = load0(slug, fresh); LOADING.set(slug, p);
  /* אם המסד לא עונה: ממשיכים עם הנתונים האחרונים שבזיכרון, במקום להפיל את השיחה או הדף */
  try { return await p; } catch (e) { if (c) { console.error('load stale', slug, e.message); return c.v; } throw e; } finally { LOADING.delete(slug); }
}
async function load0(slug, fresh) {
  /* שאילתה אחת במקום שלוש בשני שלבים: המסד רחוק, וכל סבב הלוך-חזור עולה זמן */
  let s = null, P = null, K = null;
  try {
    const E = await db('auction_sale?slug=eq.' + enc(slug) + '&select=*,auction_product(*),auction_pkg(*)&auction_product.order=sort.asc,num.asc&auction_pkg.order=sort.asc,id.asc&limit=1');
    if (E && E[0] && Array.isArray(E[0].auction_product) && Array.isArray(E[0].auction_pkg)) { const { auction_product, auction_pkg, ...rest } = E[0]; s = rest; P = auction_product; K = auction_pkg; }
    else if (E && !E[0]) { CACHE.delete(slug); return null; }
  } catch (e) { s = null; }
  if (!s) {
    const L = await db('auction_sale?slug=eq.' + enc(slug) + '&select=*&limit=1'); s = L && L[0]; if (!s) { CACHE.delete(slug); return null; }
    [P, K] = await Promise.all([db('auction_product?sale_id=eq.' + s.id + '&select=*&order=sort.asc,num.asc'), db('auction_pkg?sale_id=eq.' + s.id + '&select=*&order=sort.asc,id.asc')]);
  }
  const v = { ...s, products: P || [], pkgs: K || [] }; v.products.tb = tbOf(s.cfg); CACHE.set(slug, { at: Date.now(), v }); if (CACHE.size > 200) CACHE.delete(CACHE.keys().next().value);
  saleCachePut(slug, v);
  return v;
}
/* זיכרון משותף (Cache API של Cloudflare, רק במרכז הנתונים הזה, פנימי ולא ציבורי). במחשב / בבדיקות: אין, ולא קורה כלום */
const saleCC = () => (typeof caches !== 'undefined' && caches.default) ? caches.default : null;
const saleKey = slug => 'https://shared-cache.myluach.internal/v1/' + ((env('SUPABASE_URL').match(/\/\/([^.]+)/) || [])[1] || 'db') + '/sale/' + encodeURIComponent(slug);
async function saleCacheGet(slug) { const C = saleCC(); if (!C) return null; try { const r = await C.match(saleKey(slug)); return r ? await r.json() : null; } catch (e) { return null; } }
function saleCachePut(slug, v) { const C = saleCC(); if (!C) return; const p = C.put(saleKey(slug), new Response(JSON.stringify({ at: Date.now(), v }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=60' } })).catch(() => {}); if (globalThis.__waitUntil) globalThis.__waitUntil(p); }
const drop = slug => { { const C = saleCC(); if (C) { const p = C.delete(saleKey(String(slug || '').toLowerCase())).catch(() => {}); if (globalThis.__waitUntil) globalThis.__waitUntil(p); } } CACHE.delete(String(slug || '').toLowerCase()); PUBC.delete(String(slug || '').toLowerCase()); require('./_lib').sharedDrop('auc:' + String(slug || '').toLowerCase()); };
/* האם המכירה פתוחה לרכישה עכשיו */
function isOpen(s) { if (!s || s.status !== 'open') return false; const c = s.cfg || {}; const t = Date.now(); if (c.openAt && Date.parse(c.openAt) > t) return false; if (c.closeAt && Date.parse(c.closeAt) <= t) return false; return true; }
/* ההגדרות עם ברירות מחדל */
/* טקסטים שהמנהל יכול לשנות בדף המכירה (ברירות המחדל נמצאות ב-assets/auction-txt.js, ויש לשמור על התאמה) */
const PG = require('./_auction_page');
const RPOOL = new Map();
const ROLL = 26000; /* משך הערבוב בהגרלה החיה, באלפיות שנייה: כך גם המנהל וגם הצופים רואים את אותה אנימציה */
/* איך מציגים זוכה לציבור (רשימת הזוכים והצפייה החיה). short = אות ראשונה של השם הפרטי ושם משפחה (כמו עד עכשיו), first = שם פרטי ואות ראשונה של המשפחה, full = שם מלא */
function winName(mode, x) {
  const n = String((x && x.name) || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (mode === 'full' && n.length) return n.join(' ');
  if (mode === 'init' && n.length >= 2) return n[0].charAt(0) + '. ' + n[n.length - 1].charAt(0) + '.';
  if (mode === 'first' && n.length >= 2) return n[0] + ' ' + n.slice(1).map(w => w.charAt(0) + '.').slice(0, 1).join('');
  if (n.length >= 2) return n[0].charAt(0) + '. ' + n.slice(1).join(' ');
  if (n.length === 1) return n[0];
  const ph = String((x && x.phone) || ''); return ph ? 'רוכש בטלפון (מסתיים ב־' + ph.slice(-3) + ')' : 'רוכש';
}
/* שם הזוכה מתפרסם רק אחרי שהמנהל אישר אותו (cfg.namePub[מזהה ההגרלה] = {n: השם שאושר}). עד אז לציבור: מספר הרכישה ושתי הספרות או האותיות האחרונות של הטלפון או המייל.
   rows: שורות auction_draw (עם ticket_id). מחזיר Map: מזהה ההגרלה -> {name, city, pend}. שלוש קריאות למסד לכל היותר */
/* הזמנות לפי רשימת מזהים, במנות של 80 (כתובת הבקשה לא ארוכה מדי כשיש הרבה זוכים) */
async function ordersIn(ids, sel) { const out = []; for (let i = 0; i < ids.length; i += 80) { const L = await db('auction_order?id=in.(' + ids.slice(i, i + 80).map(x => '"' + x + '"').join(',') + ')&select=' + sel).catch(() => []); out.push(...(L || [])); } return out; }
async function pubWho(s, rows, mode, withCity) {
  /* namePol: auto = השם מתפרסם מיד (בלי אישור), ono / tail = האם להציג עד האישור את מספר הרכישה / את הטלפון או המייל בכוכביות */
  const POL = { auto: false, ono: true, tail: true, ...((s.cfg || {}).namePol || {}) }, NP = POL.auto ? {} : (s.cfg || {}).namePub || {}, out = new Map(), cids = [...new Set(rows.map(r => r.customer_id).filter(Boolean))], tids = [...new Set(rows.map(r => r.ticket_id).filter(Boolean))]; /* כל השורות: שם הזוכה נלקח מהרכישה שבה נקנה הכרטיס */
  const [CU, TK] = await Promise.all([cids.length ? db('auction_customer?id=in.(' + cids.join(',') + ')&select=id,name,city,phone,email').catch(() => []) : [], tids.length ? db('auction_ticket?id=in.(' + tids.join(',') + ')&select=id,order_id').catch(() => []) : []]);
  const oids = [...new Set((TK || []).map(x => x.order_id).filter(Boolean))], O = await ordersIn(oids, 'id,no,name,phone,email');
  const cu = new Map((CU || []).map(x => [x.id, x])), tk = new Map((TK || []).map(x => [x.id, x.order_id])), oo = new Map((O || []).map(x => [x.id, x.no])), oF = new Map((O || []).map(x => [x.id, x]));
  for (const r of rows) {
    /* שם, טלפון ומייל: מהרכישה של הכרטיס הזוכה (ולא מהתורם, שיכול לאחד כמה רכישות מאותו טלפון). אם ברכישה אין שם: מהתורם */
    const c0 = cu.get(r.customer_id) || {}, oR = oF.get(tk.get(r.ticket_id)) || {}, c = { ...c0, name: String(oR.name || '').replace(/\s+/g, ' ').trim() || c0.name, phone: oR.phone || c0.phone, email: oR.email || c0.email }, np = NP[r.id];
    /* pre: תואר או טקסט לפני כל השמות. nt: המנהל סימן לזוכה הזה "בלי התואר". השם (גם מתוקן) מקוצר לפי צורת השם שנבחרה */
    const pre = POL.pre ? POL.pre + ' ' : '';
    if (POL.auto) { out.set(r.id, { name: pre + winName(mode, c), city: withCity ? c.city || '' : '', pend: false }); continue; }
    if (np && np.n) { out.set(r.id, { name: (np.nt ? '' : pre) + (np.fl ? np.n : winName(mode, { name: np.n })), city: withCity ? c.city || '' : '', pend: false }); continue; }
    /* טלפון: שתי הספרות הראשונות, כוכבית לכל ספרה באמצע, ושתי האחרונות (05******67). מייל: שתי האותיות האחרונות לפני ה־@ */
    const no = oo.get(tk.get(r.ticket_id)), ph = String(c.phone || '').replace(/\D/g, '').replace(/^972/, '0'), em = String(c.email || '').split('@')[0];
    const tail = ph.length >= 6 ? '\u200E' + ph.slice(0, 2) + '*'.repeat(ph.length - 4) + ph.slice(-2) : em.length >= 2 ? '\u200E****' + em.slice(-2) + '@' : '';
    out.set(r.id, { name: '', city: '', pend: true, ono: POL.ono && no ? String(no) : '', tail: POL.tail ? tail : '' });
  }
  return out;
}
const TXT_KEYS = ['kick', 'pkgs', 'prods', 'sum', 'price', 'noPkg', 'prodNo', 'pay', 'faq', 'terms', 'listen', 'badge', 'badgeMid'];
const txtOf = t => { t = t && typeof t === 'object' ? t : {}; const o = {}; for (const k of TXT_KEYS) { const v = clean(t[k], 40); if (v) o[k] = v; } const i = clean(t.intro, 600), f = clean(t.foot, 400), th = clean(t.thanks, 400); if (i) o.intro = i; if (f) o.foot = f; if (th) o.thanks = th; return o; };
const wantList = l => Array.isArray(l) ? l.map(x => clean(x, 40)).filter(Boolean).slice(0, 12) : [];
/* סדר ההגרלות: לפי מה שנקבע בניהול, ומוצרים שלא סודרו בסוף לפי מספר */
/* הגרלת המאה תמיד ראשונה: הזוכה בה מקבל כרטיסים בשאר ההגרלות (hundredGrant) */
const hpOf = s => { const k = (s.cfg || {}).cine || {}, id = Math.round(+k.hundredPid) || 0; return id && s.products.some(p => p.id === id && p.active !== false) ? id : 0; };
const drawSort = (s, L) => { const o = ((s.cfg || {}).drawOrder || []), hp = hpOf(s), ix = id => { if (hp && +id === hp) return -1; const i = o.indexOf(+id); return i < 0 ? 1e9 : i; }; return L.slice().sort((x, y) => ix(x.id) - ix(y.id) || x.num - y.num); };
function cfgOf(s) {
  const c = s.cfg || {};
  return { title: c.title || s.name || '', sub: c.sub || '', drawAt: c.drawAt || '', drawTime: c.drawTime || '', winners: c.winners !== false, cd: { open: !(c.cd && c.cd.open === false), close: !(c.cd && c.cd.close === false), draw: !(c.cd && c.cd.draw === false) }, openAt: c.openAt || '', closeAt: c.closeAt || '', phoneLine: c.phoneLine || '', goal: +c.goal || 0,
    repWeb: ['start', 'end', 'both', 'after', 'off'].includes(c.repWeb) ? c.repWeb : 'end', repPhone: ['start', 'pay', 'both', 'after', 'last', 'off'].includes(c.repPhone) ? c.repPhone : 'pay', repAfterWeb: !!c.repAfterWeb || c.repWeb === 'after', repAfterPhone: !!c.repAfterPhone || c.repPhone === 'after', /* לבקש קוד נציג גם אחרי התשלום (למי שלא הקיש לפני) */
    expIn: c.expMode === 'in', giftNote: c.giftNote || '', repSkip: c.repSkip !== false, priceMode: c.priceMode === 'one' ? 'one' : 'each',
    allowUnpaid: c.allowUnpaid === true, repOrders: ['pending', 'paid'].includes(c.repOrders) ? c.repOrders : 'off', cashRep: c.cashRep === true, repCard: c.repCard === true, repPay: payList(c.repPay) || ['cash'], hearCart: c.hearCart === true,
    winNames: ['first', 'full', 'init'].includes(c.winNames) ? c.winNames : '', winCity: c.winCity !== false, progress: { on: !!(c.progress && c.progress.on), amount: !(c.progress && c.progress.amount === false), reps: !(c.progress && c.progress.reps === false), groups: !(c.progress && c.progress.groups === false), products: !(c.progress && c.progress.products === false) },
    color: /^#[0-9a-f]{6}$/i.test(c.color || '') ? c.color : '', logo: /^https:\/\//.test(c.logo || '') ? c.logo : '', terms: c.terms || '',
    banner: /^https:\/\//.test(c.banner || '') ? c.banner : '', video: /^https:\/\//.test(c.video || '') ? c.video : '', faq: Array.isArray(c.faq) ? c.faq : [], termsAgree: c.termsAgree !== false, notice: { on: !!(c.notice && c.notice.on), text: String((c.notice && c.notice.text) || ''), mode: (c.notice && c.notice.mode) || 'bar' }, intro: cleanIntro(c.intro), journey: cleanJourney(c.journey), scene: cleanScene(c.scene), catalog: cleanCat(c.catalog), detail: c.detail === true, logoSz: Math.max(40, Math.min(300, Math.round(+c.logoSz || 100))), logoX: Math.max(-50, Math.min(50, Math.round(+c.logoX || 0))), logoPos: cleanPos(c.logoPos), logoSway: cleanSway(c.logoSway), logoSwayT: cleanSwayT(c.logoSwayT), noHead: c.noHead === true, imgFit: c.imgFit === 'fill' ? 'fill' : '', descHide: c.descHide === true, prodBg: c.prodBg && (c.prodBg.preset || c.prodBg.img) ? cleanProdBg(c.prodBg) : null, lockIn: c.lockIn && c.lockIn.on ? cleanLockIn(c.lockIn) : null, cine: c.cine && (c.cine.on || c.cine.prods) ? cleanCine(c.cine) : null, cartBtn: c.cartBtn === true, tb: (c.tb && c.tb.on) ? tbOf(c) : null, fullW: c.fullW === true, bnFull: c.bnFull === true, noShelf: c.noShelf === true, imgNat: c.imgNat === true, noStrip: c.noStrip === true, look: LOOKS.includes(c.look) ? c.look : '', style: STYLES.includes(c.style) ? c.style : '', bannerMode: c.bannerMode === 'bg' ? 'bg' : '', vidMode: ['loop', 'bg'].includes(c.vidMode) ? c.vidMode : '', txt: txtOf(c.txt), wantMode: ['on', 'off'].includes(c.wantMode) ? c.wantMode : '', wantList: wantList(c.wantList), prodSize: ['sm', 'lg', 'xl'].includes(c.prodSize) ? c.prodSize : '', pages: PG.pagesOf(c.pages), notes: PG.notesOf(c.notes), fields: PG.fieldsOf(c.fields), live: PG.liveOf(c.live), loadFx: ['curtain', 'rings', 'text', 'off', 'logo'].includes(c.loadFx) ? c.loadFx : '', loadClr: /^(rose|#[0-9a-f]{6})$/.test(c.loadClr || '') ? c.loadClr : '' };
}
/* מה שהציבור רואה על מוצר / חבילה */
const pubProd = p => ({ id: p.id, num: p.num, name: p.name, descr: p.descr || '', price: +p.price, draws: +p.draws || 1, img: p.img || '', audio: p.audio || '', maxPer: +((p.cfg || {}).maxPer) || 0, sponsor: (p.cfg || {}).sponsor || '', size: ['wide', 'full', 'screen'].includes((p.cfg || {}).size) ? p.cfg.size : '', hl: !!(p.cfg || {}).hl, fit: (p.cfg || {}).fit === 'fill' ? 'fill' : '', tag: (p.cfg || {}).tag || '', want: (p.cfg || {}).want || '', logos: logosOf((p.cfg || {}).logos) });
const pubPkg = k => ({ id: k.id, name: k.name, descr: k.descr || '', kind: k.kind, price: +k.price, qty: +k.qty || 0, credit: +k.credit || 0, products: Array.isArray(k.products) && k.products.length ? k.products : null, comp: Array.isArray(k.comp) && k.comp.length ? k.comp : null, until: (k.cfg || {}).until || '', maxPer: +((k.cfg || {}).maxPer) || 0, bonus: (k.cfg || {}).bonus || null });
const pkgLive = k => k.active !== false && (!(k.cfg || {}).until || (k.cfg.until + 'T23:59:59+02:00') >= new Date().toISOString());

/* נציג לפי קוד נציג (2 עד 8 ספרות) או לפי מספר טלפון רשום, ראשי או נוסף (9 עד 10 ספרות) */
/* אמצעי התשלום שמוקד יכול לרשום בדף האישי: ברירת מחדל במכירה (cfg.repPay), ואפשר לשנות לכל נציג (auction_rep.pay). null = לפי המכירה */
const PAYM = { cash: 'מזומן', check: "צ'ק", transfer: 'העברה בנקאית', card: 'אשראי', ccout: 'אשראי שבוצע מחוץ לאתר' }; /* ccout: נרשם כשולם, בלי חיוב באתר */
const payList = v => { if (!Array.isArray(v)) return null; const L = Object.keys(PAYM).filter(k => v.includes(k)); return L.length ? L : null; }; /* ריק = לפי ברירת המחדל */
const paysOf = (r, c) => payList(r && r.pay) || payList(c.repPay) || ['cash'];
/* מוקד או מתרים: רק מוקד רושם רכישות (מזומן וכו'). kind = center / fund ידנית בניהול; בלי סימון - מוקד אם הטלפון שלו ברשימת "מוקדי המכירה" שבאתר */
const centerPhones = s => { const t = String((((s && s.cfg) || {}).cine || {}).centers || ''); return new Set(t.split('\n').map(l => phoneN(String(l.split('|')[2] || '').replace(/\D/g, ''))).filter(Boolean)); };
const isCenter = (s, r, P) => { if (!r) return false; if (r.kind === 'center' || r.kind === 'manager') return true; /* מנהל: מוקד עם הרשאות מיוחדות בדף האישי */ if (r.kind === 'fund') return false; P = P || centerPhones(s); return !!((r.phone && P.has(phoneN(r.phone))) || (r.phone2 && P.has(phoneN(r.phone2)))); };
const permOf = (s, r, c) => !isCenter(s, r) ? 'off' : (['off', 'pending', 'paid'].includes(r.perm) ? r.perm : (c || cfgOf(s)).repOrders);
const repQ = code => { code = String(code || '').replace(/\D/g, ''); if (!code) return ''; if (code.length >= 9) { const p = phoneN(code); return p ? 'or=(phone.eq.' + p + ',phone2.eq.' + p + ')' : ''; } return 'code=eq.' + code; };
async function repBy(saleId, code) { const f = repQ(code); if (!f) return null; const L = await db('auction_rep?sale_id=eq.' + saleId + '&' + f + '&active=is.true&select=id,code,name,grp&limit=1').catch(() => []); return (L && L[0]) || null; }
/* מי מקבל את הרכישה: מי שהגיע מקישור של מגייס, הרכישה שלו בכל מקרה (אי אפשר להחליף בקוד אחר). אחרת: הקוד שהוקש */
async function pickRep(s, link, typed) {
  const a = link ? await repBy(s.id, link) : null;
  if (a) return { rep: a, src: 'link' };
  const b = typed ? await repBy(s.id, typed) : null;
  if (typed && !b) return { error: 'rep', message: 'קוד הנציג לא נמצא' };
  return b ? { rep: b, src: 'code' } : { rep: null };
}
/* לקוח לפי טלפון או מייל במכירה. אין: נוצר */
/* תשלום בטלפון (סליקת ימות מול נדרים פלוס): נדרים לא מפיקים לו קבלה אוטומטית ולא משייכים קטגוריה.
   עם מפתח API של המוסד (cfg.pay.apiKey, npk_...): עדכון העסקה (UpdateRagil: קטגוריה, שם, כתובת, טלפון) והפקת קבלה (TamalCreate, cfg.pay.rcpType).
   מזהה העסקה בנדרים: השדה השלישי בתשובת ימות (CreditCard_All), בתנאי שהסכום שבתשובה תואם להזמנה. התוצאה נשמרת ב-callback.ned */
const nedTid = (o) => { const a = String((((o || {}).callback || {}).phonecc || {}).all || '').split('#'); return a[0] === 'OK' && /^\d{5,12}$/.test(a[2] || '') && Math.abs((+a[10] || 0) - (+o.amount || 0)) < 0.01 ? a[2] : ''; };
async function nedPhone(s, oid, force) {
  const P = (s.cfg || {}).pay || {}; if (!P.apiKey || !/^\d{3,10}$/.test(String(P.mosad || '')) || ((s.cfg || {}).ivr || {}).cc && (s.cfg.ivr.cc.type || 'nedarim_plus') !== 'nedarim_plus') return { skip: 'config' };
  const o = (await db('auction_order?id=eq.' + oid + '&select=id,no,amount,status,name,phone,email,answers,callback,lines,pkg_id,pkgs,don&limit=1'))[0]; if (!o || o.status !== 'paid') return { skip: 'order' };
  /* תרומה בלי כרטיסים: קטגוריה וסוג קבלה משלה (אם הוגדרו) */
  const isDon = !(o.lines || []).length && !o.pkg_id && !(o.pkgs || []).length && +o.don > 0, GR = (isDon && P.groupeDon) || P.groupe, RT = (isDon && P.rcpTypeDon) || P.rcpType;
  const tid = nedTid(o); if (!tid) return { skip: 'tid' };
  const N = (o.callback || {}).ned || {}; if (N.rcp === 'OK' && !force) return { skip: 'done' };
  const call = async (url, p) => { const q = new URLSearchParams({ MosadId: String(P.mosad), ApiPassword: P.apiKey, ...p }); const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: q.toString(), signal: AbortSignal.timeout(20000) }); const x = (await r.text()).trim(); try { const j = JSON.parse(x); return j.Result === 'OK' ? 'OK' : String(j.Message || j.Result || x).slice(0, 200); } catch (e) { return x.slice(0, 200); } };
  const an = o.answers || {}, adr = [an.addr, an.city].filter(Boolean).join(', '), up = { Action: 'UpdateRagil', TransactionId: tid, RagilId: tid };
  if (GR) up.Groupe = String(GR).slice(0, 500);
  /* שם: כשימות שואלים את שם בעל הכרטיס (nameStt) - לא נוגעים בו בנדרים; שם הרוכש נכנס להערת העסקה */
  const nameStt = !!((((s.cfg || {}).ivr || {}).cc || {}).nameStt);
  if (o.name && !nameStt) up.ClientName = String(o.name).slice(0, 100);
  up.Avour = ((isDon ? 'תרומה ' : 'רכישה ') + (o.no || '') + (o.name ? ' · רוכש: ' + o.name : '')).replace(/[<>]/g, '').slice(0, 480); if (adr) up.Adresse = adr.slice(0, 100); if (o.phone) up.Phone = String(o.phone).slice(0, 50); if (o.email) up.Mail = String(o.email).slice(0, 50);
  const res = { tid, at: new Date().toISOString() };
  try { res.upd = await call('https://matara.pro/nedarimplus/Reports/Manage3.aspx', up); } catch (e) { res.upd = 'ERR ' + e.message; }
  if (RT && N.rcp !== 'OK') { try { res.rcp = await call('https://matara.pro/nedarimplus/Reports/Tamal3.aspx', { Action: 'TamalCreate', TransactionId: tid, TamalType: RT }); } catch (e) { res.rcp = 'ERR ' + e.message; } } else if (N.rcp === 'OK') res.rcp = 'OK';
  const o2 = (await db('auction_order?id=eq.' + oid + '&select=callback&limit=1'))[0] || {};
  await db('auction_order?id=eq.' + oid, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ callback: { ...(o2.callback || {}), ned: res } }) });
  return res;
}
/* ===== קבלות בנדרים על תשלומים שלא באשראי רגיל (מזומן, צ'ק, העברה, אשראי מחוץ לאתר) =====
   לפי התיעוד: SaveAchnasot (Manage3, רישום הכנסה חיצונית) ואז CreateInvoice (Tamal3, Type=Achnasot) ו-ShowInvoice (קישור לקבלה).
   הגדרות: cfg.pay.ach = { mode: off|manual|auto, type: 400|405|320, mail: true }. נדרים לא שולחים מייל: האתר שולח לרוכש את הקישור.
   מגבלה של נדרים: 20 רישומים בשעה למוסד (לכל כתובת IP), לכן האתר סופר עד 18 בשעה, והשאר ממתינים בתור (callback.ach.q) */
const ACH_T = { 1: 'מזומן', 2: "צ'ק", 3: 'העברה בנקאית', 4: 'אשראי חיצוני', 6: 'אחר' };
function achType(o) { /* סוג ההכנסה בנדרים לפי אמצעי התשלום שנרשם. null = אשראי רגיל (כבר בנדרים / קשר) או לא ידוע */
  const x = String(o.txn || ''), m = String(((o.callback || {}).method) || '');
  if (!/^(rep|manual):/.test(x)) return null;
  if (/מחוץ לאתר|במסוף/.test(m)) return 4; if (/מזומן/.test(m)) return 1; if (/צ'ק|צ׳ק/.test(m)) return 2; if (/העברה/.test(m)) return 3;
  if (/^אחר$/.test(m)) return 6; return null;
}
const achBudget = async (s, use) => { const k = 'nedach:' + s.id, h = new Date().toISOString().slice(0, 13), S = (await loadSetting(k).catch(() => null)) || {}, n = S.h === h ? +S.n || 0 : 0;
  if (!use) return 18 - n; if (n >= 18) return -1; await saveSetting(k, { h, n: n + 1 }).catch(() => {}); return 18 - n - 1; };
async function nedAch(s, oid, opt) {
  opt = opt || {}; const P = (s.cfg || {}).pay || {}, A0 = P.ach || {};
  if (!P.apiKey || !/^\d{3,10}$/.test(String(P.mosad || ''))) return { err: 'חסר מפתח API או מספר מוסד של נדרים בהגדרות הסליקה' };
  const o = (await db('auction_order?id=eq.' + enc(oid) + '&sale_id=eq.' + s.id + '&select=id,no,amount,status,name,phone,email,answers,txn,callback,paid_at,customer_id&limit=1'))[0];
  if (!o) return { err: 'ההזמנה לא נמצאה' }; if (o.status !== 'paid') return { err: 'אפשר להפיק קבלה רק להזמנה ששולמה' }; if (!(+o.amount > 0)) return { err: 'סכום 0' };
  const cb = o.callback || {}, st = { ...(cb.ach || {}) }; if (st.rcp === 'OK' && !opt.force) return { skip: 'done', link: st.link || '' };
  if (!/^(rep|manual):/.test(String(o.txn || '')) || /^אשראי$/.test(String(cb.method || ''))) return { err: 'זו עסקת אשראי רגילה (בנדרים או בקשר). הקבלה עליה מופקת אצל חברת הסליקה' };
  const T = +opt.type || achType(o); if (!ACH_T[T]) return { err: 'לא ידוע אמצעי התשלום של ההזמנה. בוחרים סוג בחלון ההפקה', needType: true };
  const RT = ['400', '405', '320'].includes(String(opt.rcpType || A0.type)) ? String(opt.rcpType || A0.type) : '400';
  const save = async x => { Object.assign(st, x, { at: new Date().toISOString() }); const o2 = (await db('auction_order?id=eq.' + o.id + '&select=callback&limit=1'))[0] || {}; await db('auction_order?id=eq.' + o.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ callback: { ...(o2.callback || {}), ach: st } }) }); };
  const form = p => new URLSearchParams(Object.entries({ MosadId: String(P.mosad), ApiPassword: P.apiKey, ...p }).map(([k, v]) => [k, String(v == null ? '' : v).replace(/[<>]/g, ' ')]));
  const ask = async (url, p, post) => { const q = form(p); const r = await fetch(post ? url : url + '?' + q.toString(), post ? { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: q.toString(), signal: AbortSignal.timeout(20000) } : { signal: AbortSignal.timeout(20000) }); const tx = (await r.text()).trim(); try { return JSON.parse(tx); } catch (e) { return { Result: /^OK/.test(tx) ? 'OK' : 'Error', Message: tx.slice(0, 300) }; } };
  const M3 = 'https://matara.pro/nedarimplus/Reports/Manage3.aspx', T3 = 'https://matara.pro/nedarimplus/Reports/Tamal3.aspx';
  /* 1. רישום ההכנסה (פעם אחת: אם כבר נרשמה, רק מפיקים קבלה) */
  if (!st.id) {
    const note = String(cb.note || ''), dg = (opt.asmahta != null ? String(opt.asmahta) : note).replace(/\D+/g, ' ').trim().split(' ').filter(Boolean);
    const asm = T === 2 ? (opt.asmahta != null ? String(opt.asmahta).replace(/\D/g, '') : (dg[0] || '')) : T === 4 ? ((opt.asmahta != null ? String(opt.asmahta).replace(/\D/g, '') : (dg.find(x => x.length === 4) || '')).slice(-4)) : T === 3 ? String(opt.asmahta != null ? opt.asmahta : '').slice(0, 50) : T === 6 ? (String(cb.method || '') + ' ' + note).trim().slice(0, 50) || 'אחר' : '';
    if (T === 2 && !asm) { await save({ q: false, err: "לצ'ק נדרש מספר צ'ק" }); return { err: "לצ'ק נדרש מספר צ'ק. מקלידים אותו בחלון ההפקה", needAsm: true }; }
    if (T === 4 && asm.length !== 4) { await save({ q: false, err: 'לאשראי חיצוני נדרשות 4 ספרות אחרונות של הכרטיס' }); return { err: 'לאשראי חיצוני נדרשות 4 ספרות אחרונות של הכרטיס. מקלידים אותן בחלון ההפקה', needAsm: true }; }
    if ((await achBudget(s, true)) < 0) { await save({ q: true, err: 'ממתין: הגענו למגבלה של נדרים (20 בשעה). יישלח אוטומטית בשעה הבאה' }); return { queued: true }; }
    const an = o.answers || {}, cu = o.customer_id ? (await db('auction_customer?id=eq.' + o.customer_id + '&select=name,city,addr&limit=1').catch(() => []))[0] || {} : {};
    const adr = [an.addr || cu.addr, an.city || cu.city].filter(Boolean).join(', '), d = new Date(o.paid_at || Date.now()), dd = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
    const p = { Action: 'SaveAchnasot', Type: T, Amount: (+o.amount).toFixed(2), Date: dd, Currency: 1, SpecialName: String(o.name || cu.name || o.phone || 'רוכש').slice(0, 80), Avour: ('רכישה ' + (o.no || '') + ' · ' + (cfgOf(s).title || 'מכירה סינית')).slice(0, 400), CheckDouble: 1 };
    if (P.groupe) p.Groupe = String(P.groupe).slice(0, 500); if (adr) p.SpecialAdresse = adr.slice(0, 100); if (asm && T !== 1) p.Asmahta = asm; if (opt.skipDouble) p.SkipDouble = 1;
    const r1 = await ask(M3, p, true);
    if (r1.Result === 'Double') { await save({ err: 'נמצאה בנדרים הכנסה דומה, ולא נרשמה שוב', dbl: (r1.Doubles || []).slice(0, 3).map(x => ({ id: x.ID, amount: x.Amount, date: x.DateText, name: x.SpecialName || [x.ToremFirstName, x.ToremLastName].filter(Boolean).join(' '), rcp: x.HasKabala })) }); return { double: true, list: st.dbl }; }
    if (!r1.ID) { await save({ err: 'נדרים: ' + String(r1.Message || 'לא נרשם').slice(0, 200), q: false }); return { err: 'נדרים: ' + (r1.Message || 'לא נרשם') }; }
    await save({ id: String(r1.ID), type: T, q: false, err: '' });
  }
  /* 2. הפקת הקבלה */
  let r2 = await ask(T3, { Action: 'CreateInvoice', ID: st.id, Type: 'Achnasot', TamalType: RT });
  if (r2.Result !== 'OK' && /ASKYEAR/.test(String(r2.Message || ''))) r2 = await ask(T3, { Action: 'CreateInvoice', ID: st.id, Type: 'Achnasot', TamalType: RT, Tkufa: new Date(o.paid_at || Date.now()).getFullYear() });
  if (r2.Result !== 'OK') { await save({ err: 'ההכנסה נרשמה בנדרים, אבל הקבלה לא הופקה: ' + String(r2.Message || '').slice(0, 200) }); return { err: 'ההכנסה נרשמה, אבל הקבלה לא הופקה: ' + (r2.Message || '') }; }
  /* 3. קישור לקבלה, ומייל לרוכש */
  const r3 = await ask(T3, { Action: 'ShowInvoice', AchnasotId: st.id }).catch(() => ({})), link = r3.Result === 'OK' && /^https?:\/\//.test(String(r3.Message || '')) ? String(r3.Message) : '';
  await save({ rcp: 'OK', rcpType: RT, link, err: '', by: opt.by || 'auto' });
  let mailed = false;
  if (A0.mail !== false && o.email && link) { const { sendMail, frame, escH } = require('./_mail'), c = cfgOf(s), nm = senderName(s, c.title) || undefined;
    await sendMail({ to: o.email, fromName: nm, subject: 'קבלה על רכישה ' + (o.no ? 'מספר ' + o.no + ' ' : '') + '· ' + c.title, html: frame({ brand: nm, title: 'קבלה על הרכישה שלכם', body: '<p>שלום' + (o.name ? ' ' + escH(o.name) : '') + ',</p><p>תודה על הרכישה במכירה הסינית של ' + escH(c.title) + (o.no ? ' (רכישה מספר ' + o.no + ')' : '') + ', בסך ' + (+o.amount) + ' ₪.</p><p>הקבלה מוכנה, ואפשר לצפות בה ולהוריד אותה בקישור.</p>', button: 'לצפייה בקבלה', url: link }) }, 'auction').then(() => { mailed = true; }).catch(e => console.error('ach mail', e.message));
    if (mailed) await save({ mailed: true }); }
  return { ok: true, link, mailed };
}
/* תור הקבלות (מצב אוטומטי): ההזמנות שממתינות, עד המגבלה השעתית */
async function achRun(s, max) {
  const A0 = (((s.cfg || {}).pay || {}).ach) || {}; if (A0.mode !== 'auto') return { skip: 'mode' };
  const L = (await db('auction_order?sale_id=eq.' + s.id + '&status=eq.paid&callback->ach->>q=eq.true&select=id&order=paid_at.asc&limit=' + (max || 4)).catch(() => [])) || [], out = [];
  for (const o of L) { if ((await achBudget(s, false)) <= 0) break; out.push(await nedAch(s, o.id).catch(e => ({ err: e.message }))); }
  return { done: out.length, out };
}
const nameKey = n => String(n || '').normalize('NFKD').replace(/[\u0591-\u05C7]/g, '').replace(/["'`׳״.,\-()]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase().split(' ').sort().join(' '); /* סדר המילים לא משנה: "כהן לאה" = "לאה כהן" */
async function customer(s, o, meta) {
  const ph = phoneN(o.phone), em = mailN(o.email);
  const row = { name: clean(o.name, 80) || null, city: clean(o.city, 60) || null, addr: clean(o.addr, 160) || null };
  /* תורם = טלפון (או מייל) + שם. רכישה מאותו טלפון בשם אחר היא תורם נפרד. בלי שם ברכישה: התורם של הטלפון (הראשון) */
  const nk = nameKey(row.name), pick = L => { L = L || []; if (!nk) return L[0]; return L.find(c => nameKey(c.name) === nk) || L.find(c => !nameKey(c.name)); };
  let c = null;
  if (ph) c = pick(await db('auction_customer?sale_id=eq.' + s.id + '&phone=eq.' + ph + '&select=*&order=id.asc&limit=50').catch(() => []));
  if (!c && em && !ph) c = pick(await db('auction_customer?sale_id=eq.' + s.id + '&email=eq.' + enc(em) + '&select=*&order=id.asc&limit=50').catch(() => []));
  const L = c ? [c] : [];
  if (L && L[0]) {
    const c = L[0], up = {}; Object.keys(row).forEach(k => { if (row[k] && row[k] !== c[k]) up[k] = row[k]; }); if (ph && !c.phone) up.phone = ph; if (em && !c.email) up.email = em;
    if (Object.keys(up).length) await db('auction_customer?id=eq.' + c.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(up) }).catch(() => {});
    return { ...c, ...up };
  }
  const N = await db('auction_customer', { meta: meta || null, method: 'POST', body: JSON.stringify({ sale_id: s.id, ...row, phone: ph || null, email: em || null }) });
  return N && N[0];
}
/* פרטים שהגיעו אחרי שההזמנה נוצרה (שם מנדרים, עיר/כתובת מהטלפון): עם שם - ההזמנה והכרטיסים עוברים לתורם של השם הזה (מאותו טלפון);
   בלי שם - העיר והכתובת נשמרות בתורם של ההזמנה עצמה (לא בתורם הראשון של הטלפון) */
async function orderDonor(s, o, info) {
  const nm = clean(info.name, 80), city = clean(info.city, 60), addr = clean(info.addr, 160);
  if (nm && (phoneN(o.phone) || mailN(o.email))) { const cN = await customer(s, { phone: o.phone, email: o.email, name: nm, city, addr }).catch(() => null);
    if (cN && cN.id && cN.id !== o.customer_id) { await db('auction_order?id=eq.' + o.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ customer_id: cN.id }) });
      await db('auction_ticket?order_id=eq.' + o.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ customer_id: cN.id }) }); }
    return cN; }
  if (o.customer_id && (city || addr)) await db('auction_customer?id=eq.' + o.customer_id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ ...(city ? { city } : {}), ...(addr ? { addr } : {}) }) }).catch(() => {});
  return null;
}
const newId = () => 'au' + crypto.randomBytes(11).toString('hex');
/* החבילות של הזמנה: pkgs (כמה) או pkg_id (אחת) */
/* שמות חבילות בלי חזרות: "אוצר הנחת × 20" */
const grpNames = L => { const m = new Map(); L.forEach(x => m.set(x, (m.get(x) || 0) + 1)); return [...m].map(([x, n]) => n > 1 ? x + ' × ' + n : x).join(' + '); };
const pkgIdsOf = o => Array.isArray(o && o.pkgs) && o.pkgs.length ? o.pkgs.map(Number) : (o && o.pkg_id ? [+o.pkg_id] : []);

/* יצירת הזמנה (אתר, טלפון או ידנית). מחזיר את ההזמנה או שגיאה */
/* הרשאות מיוחדות ביצירת הזמנה (חבילה כפולה, מחיר ידני, בונוס בחינם, בלי מגבלה): רק כשהקוד שלנו מסמן אותן במפתח Symbol, שאי אפשר לשלוח מהדפדפן ב-JSON */
const PRIV = Symbol('priv');
async function makeOrder(s, b, channel, meta, id) {
  const PV = b && b[PRIV] === true;
  if (channel !== 'manual' && channel !== 'kiosk' && !isOpen(s)) return { error: 'closed', message: 'המכירה סגורה כרגע' };
  /* חבילה אחת (b.pkg) או כמה (b.pkgs: מזהים, בלי כפילויות) */
  const ask0 = (Array.isArray(b.pkgs) && b.pkgs.length ? b.pkgs : b.pkg ? [b.pkg] : []).map(String);
  /* dupOk (דף מוקד באתר): אותה חבילה כמה פעמים (עד 50). בשאר הערוצים בלי כפילויות */
  const ask = PV && b.dupOk === true ? ask0.slice(0, 50) : [...new Set(ask0)].slice(0, 20);
  const K = ask.map(id => s.pkgs.find(k => String(k.id) === id && pkgLive(k)));
  if (K.some(k => !k)) return { error: 'pkg', message: 'החבילה לא זמינה' };
  const pkg = K[0] || null;
  /* noLimit (מנהל): בלי מגבלת כרטיסים למוצר בחבילה */
  const KP = PV && b.noLimit === true ? K.map(k => ({ ...k, maxPer: 0, cfg: { ...(k.cfg || {}), maxPer: 0 } })) : K;
  let pr = C.price(s.products, KP.length > 1 ? KP : KP[0] || null, b.items, b.bpick);
  /* בונוס מיוחד בחינם (מנהל): כרטיסים נוספים בלי תשלום, בלי מגבלות החבילה. נשמרים כבונוס בשורה (bonus) ומסומנים sp */
  const FREE = []; if (PV && Array.isArray(b.extraFree)) { for (const x of b.extraFree.slice(0, 500)) { const n = Math.floor(+(x && x.n)); const p = s.products.find(q => String(q.id) === String(x && x.p) && q.active !== false); if (n > 0 && n <= 5000 && p) FREE.push({ p: p.id, n }); } }
  if (FREE.length && pr.error === 'empty') pr = { amount: 0, count: 0, lines: [], left: null, pkgPrice: 0, extra: 0, bonus: 0 };
  /* תרומה (cfg.cine.donOn): נוספת לסכום ההזמנה ונשמרת בנפרד, כדי שלא תיספר בכרטיסים ובחצי הקופה */
  const kc = cleanCine((s.cfg || {}).cine), don = ((channel === 'web' || channel === 'kiosk') && kc.donOn) || (channel === 'phone' && (((s.cfg || {}).ivr || {}).menu || []).some(r => r.a === 'don')) ? Math.max(0, Math.min(50000, Math.floor(+b.don) || 0)) : 0;
  if (pr.error === 'empty' && don > 0) pr = { amount: 0, count: 0, lines: [], left: null, pkgPrice: 0, extra: 0, bonus: 0 };
  if (pr.error) return pr;
  if (FREE.length) { for (const f of FREE) { let L = pr.lines.find(x => String(x.p) === String(f.p)); if (!L) { L = { p: String(f.p), n: 0, pkg: 0 }; pr.lines.push(L); } L.n += f.n; L.bonus = (L.bonus || 0) + f.n; L.sp = (L.sp || 0) + f.n; pr.count += f.n; } }
  /* מתנת בונוס לכל חבילה: b.bonus מחרוזת (חבילה אחת) או { מזהה חבילה: בחירה } */
  const dupK = new Set(K.map(k => k.id)).size < K.length;
  const BV = []; for (let i = 0; i < K.length; i++) { const k = K[i]; const pick = Array.isArray(b.bonus) ? b.bonus[i] : b.bonus && typeof b.bonus === 'object' ? b.bonus[k.id] : (K.length === 1 ? b.bonus : ''); const BO = bonusOf(k, pick, channel === 'web'); /* נציג (בדף או בטלפון): מתנה לא חובה, הדף רק מזכיר */ if (BO.error) return BO; if (BO.value) BV.push(K.length > 1 ? k.name + (dupK ? ' ' + (K.slice(0, i + 1).filter(x => x.id === k.id).length) : '') + ': ' + BO.value : BO.value); }
  /* מחיר סופי ידני (מנהל): מחליף את הסכום המחושב. נשמר גם המחיר המקורי, ההערה ומי שינה */
  let amt = pr.amount;
  if (PV && b.priceSet != null && b.priceSet !== '' && isFinite(+b.priceSet) && +b.priceSet >= 0) { amt = r2(Math.min(10000000, +b.priceSet)); b.fx = Object.assign({}, b.fx, { priceOrig: pr.amount, priceSet: amt, priceNote: clean(b.priceNote, 200), priceBy: clean(b.priceBy, 80) }); }
  if (FREE.length) b.fx = Object.assign({}, b.fx, { freeSp: FREE.map(f => ({ p: f.p, n: f.n })) });
  /* מתנות בונוס מיוחדות (מנהל): מהרשימה או בכתיבה חופשית, עם כמות. נוספות לשורת המתנות של ההזמנה */
  const GS = PV ? giftsSp(b.extraGifts) : [];
  if (GS.length) { BV.push(...GS.map(giftTxt)); b.fx = Object.assign({}, b.fx, { giftSp: GS, ...(clean(b.giftNote, 200) ? { giftNote: clean(b.giftNote, 200) } : {}), giftBy: clean(b.priceBy, 80) || null }); }
  if (BV.length) b.fx = Object.assign({}, b.fx, { bonus: BV.join(' · ') });
  const R = b.repId ? { rep: { id: b.repId }, src: b.repSrc || 'line' } : await pickRep(s, b.link, b.rep);
  if (R.error) return R;
  const c = cfgOf(s);
  /* קוד נציג חובה רק כשהוא נשאל לפני התשלום (לא כש"לא לשאול" או "רק אחרי התשלום") */
  if (channel === 'web' && !c.repSkip && !R.rep && ['start', 'end', 'both'].includes(c.repWeb)) return { error: 'rep', message: 'צריך להזין קוד נציג' };
  const cu = await customer(s, b, meta);
  const row = { id: id || newId(), sale_id: s.id, customer_id: cu ? cu.id : null, rep_id: R.rep ? R.rep.id : null, rep_src: R.rep ? R.src : null, channel, pkg_id: pkg ? pkg.id : null, pkgs: K.length > 1 ? K.map(k => k.id) : null,
    items: (b.items || []).filter(i => +i.n > 0).map(i => ({ p: +i.p, n: Math.floor(+i.n) })), lines: pr.lines, pkg_left: pr.left, amount: r2(amt + don), don, status: 'pending',
    name: clean(b.name, 80) || (channel !== 'phone' && cu && cu.name) || null, /* קו הרוכשים: השם של הרכישה הוא השם שנאמר בתשלום (מגיע מנדרים), לא שם של קונה קודם מאותו טלפון */ phone: phoneN(b.phone) || (cu && cu.phone) || null, email: mailN(b.email) || (cu && cu.email) || null };
  await db('auction_order', { meta: meta || null, method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(row) });
  if (b.fx && Object.keys(b.fx).length) await db('auction_order?id=eq.' + row.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ answers: b.fx }) }).catch(e => console.error('auction answers', e.message));
  return { order: row, price: pr, pkg, pkgs: K, rep: R.rep };
}

/* ===== עמדות נדרים פלוס (טופס אחד לכל המכירות; שם המכירה במשתנה s) =====
   GET  ?c=_auction&a=kiosk&s=SLUG      : המוצרים, המחירים והחבילות (JSON) לטעינה בטופס
   POST ?c=_auction&a=kioskHook&s=SLUG  : נדרים שולחים אחרי תשלום שהצליח (רק מהכתובות הקבועות שלהם).
   שדות: בכל צורה של שם וערך (אובייקט, או מערך של {Name,Value}). קוד מוצר = מספר המוצר באתר, הערך = כמות.
   חבילה: קוד P ואחריו מזהה החבילה (P1), הערך = כמות. שם, טלפון או מייל, עמדה, מספר עסקה, סכום */
const KIOSK_IPS = ['18.194.219.73', '18.196.146.117'];
const kc0 = k => { const B = (k.cfg || {}).bonus; return B && Array.isArray(B.items) && B.items.length ? { mode: B.mode === 'auto' ? 'auto' : 'choose', items: B.items } : undefined; }; /* מתנת בונוס בחבילה: auto = כולן, choose = בוחרים אחת */
function kioskData(s) {
  const c = cfgOf(s), P = s.products.filter(p => p.active !== false), byId = new Map(P.map(p => [String(p.id), p]));
  const kc = cleanCine((s.cfg || {}).cine), F0 = c.fields || {};
  return { sale: { s: s.slug, title: c.title || s.name || '', open: isOpen(s), closeAt: (s.cfg || {}).closeAt || null, drawAt: c.drawAt || null, terms: c.terms ? SITE() + '/auction?s=' + s.slug + '&view=terms' : null, maxTashlumim: 12 },
    rep: { ask: !c.repSkip && ['start', 'end', 'both'].includes(c.repWeb) ? 'required' : 'optional' }, /* קוד מתרים: אפשר תמיד לשלוח; required = במכירה הזאת הוא נשאל באתר */
    donation: kc.donOn ? { on: true, amounts: String(kc.donAmts || '').split(/[^\d]+/).map(Number).filter(n => n > 0).slice(0, 8) } : { on: false },
    fields: { phoneMail: F0.phoneMail || 'either', city: F0.city || '', addr: F0.addr || '', extra: (F0.extra || []).map(x => ({ id: 'f_' + x.id, label: x.label, type: x.type, req: !!x.req, options: x.type === 'select' ? x.opts : undefined })) },
    products: P.map(p => ({ code: String(p.num), name: p.name, price: +p.price, draws: +p.draws || 1 })),
    packages: s.pkgs.filter(pkgLive).map(k => { const kc = k.cfg || {}, all = k.kind === 'fixed' && !(Array.isArray(k.comp) && k.comp.length);
      const B = kc0(k);
      return { code: 'P' + k.id, name: k.name, price: +k.price, kind: k.kind, /* free = בוחרים כרטיסים בחבילה; fixed = קבועה */ gift: B,
        tickets: k.kind === 'free' ? +k.qty || 0 : null, perProduct: all ? +k.qty || 1 : null, allCatalog: all || undefined, maxPerProduct: +kc.maxPer || null,
        products: k.kind === 'free' && Array.isArray(k.products) && k.products.length ? k.products.map(id => byId.get(String(id))).filter(Boolean).map(p => String(p.num)) : undefined,
        comp: Array.isArray(k.comp) && k.comp.length ? k.comp.filter(x => +x.n > 0).map(x => ({ code: String((byId.get(String(x.p)) || {}).num || ''), n: +x.n })).filter(x => x.code) : undefined }; }) };
}
/* שדות מהטופס: מפה של שם → ערך (שמות באותיות קטנות, בלי רווחים) */
function kioskFields(b) {
  const M = new Map(), put = (k, v) => { if (k == null) return; const K = String(k).trim().toLowerCase().replace(/\s+/g, ''); if (K && v != null && typeof v !== 'object') M.set(K, String(v).trim()); };
  const walk = (o, d) => { if (!o || d > 3) return; if (Array.isArray(o)) { o.forEach(x => { if (x && typeof x === 'object' && ('Name' in x || 'name' in x || 'Key' in x || 'key' in x)) put(x.Name ?? x.name ?? x.Key ?? x.key, x.Value ?? x.value); else walk(x, d + 1); }); return; }
    if (typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (v && typeof v === 'object') walk(v, d + 1); else put(k, v); } };
  walk(b, 0); return M;
}
/* מתוך מפת שדות (Callback / משיכה): מתרים, מתנה, תרומה, עיר, כתובת ושדות נוספים (לפי f_מזהה או לפי הכותרת שלהם) */
const kExtras = (s, F) => { const fl = {}, nz = x => String(x || '').trim().toLowerCase().replace(/\s+/g, ''); for (const x of ((cfgOf(s).fields || {}).extra || [])) { const v = F.get('f_' + x.id) || F.get(nz(x.label)); if (v) fl['f_' + x.id] = v; }
  return { rep: kGet(F, ['rep', 'repcode', 'קודמתרים', 'מתרים', 'קודנציג', 'נציג']), gift: kGet(F, ['gift', 'bonus', 'מתנה', 'מתנתבונוס']), don: kGet(F, ['don', 'donation', 'תרומה']).replace(/[^\d.]/g, ''), city: kGet(F, ['city', 'עיר']), addr: kGet(F, ['addr', 'address', 'כתובת']), fields: fl }; };
const kGet = (F, names) => { for (const n of names) { const v = F.get(n); if (v) return v; } return ''; };
async function kioskBad(s, why, raw) { try { const k = 'kioskbad:' + s.id, L = ((await loadSetting(k).catch(() => null)) || {}).L || []; L.unshift({ at: new Date().toISOString(), why, raw: JSON.stringify(raw).slice(0, 4000) }); await saveSetting(k, { L: L.slice(0, 50) }); } catch (e) { console.error('kioskBad', e.message); } }
/* בחירה (מוצרים לפי קוד = מספר המוצר, חבילות לפי P+מזהה) מתוך מפת השדות */
function kioskPick(s, F) {
  const byNum = new Map(s.products.filter(p => p.active !== false).map(p => [String(p.num), p])), items = [], pkgs = [];
  const add = (code, n) => { code = String(code == null ? '' : code).trim().toLowerCase().replace(/\s+/g, ''); n = Math.floor(+String(n).replace(/[^\d.]/g, '')); if (!(n > 0) || n > 5000) return;
    const pk = code.match(/^p(?:kg)?(\d+)$/), pc = code.match(/^(?:p|מוצר|product|code)?(\d{1,9})$/);
    if (pk && s.pkgs.some(x => String(x.id) === pk[1])) { for (let i = 0; i < Math.min(n, 50); i++) pkgs.push(pk[1]); return; }
    if (pc && byNum.has(pc[1])) { const p = byNum.get(pc[1]), L = items.find(x => x.p === p.id); if (L) L.n += n; else items.push({ p: p.id, n }); } };
  for (const [k, v] of F) add(k, v);
  /* כל הבחירות בשדה אחד (מגבלת שדות בטופס): items / pkgs = "105:2,P1:1" (גם ; או רווח, גם * או =) */
  for (const k of ['items', 'pkgs', 'מוצרים', 'חבילות']) kList(F.get(k)).forEach(([c, n]) => add(k === 'pkgs' || k === 'חבילות' ? kPk(s, c) : c, n));
  const pk1 = kGet(F, ['pkg', 'package', 'חבילה']).replace(/^p/i, ''); if (pk1 && !pkgs.length && s.pkgs.some(x => String(x.id) === pk1)) pkgs.push(pk1);
  return { items, pkgs, add };
}
/* בחירה מגוף JSON מסודר (ממשק API): items [{code|num, qty}], pkgs [{code|id, qty}] או pkg */
/* קוד בשדה החבילות: P1, או מספר חבילה קיים (1); מספר אחר = קוד מוצר */
const kPk = (s, c) => /^p/i.test(c) ? c : s.pkgs.some(k => String(k.id) === String(c)) ? 'P' + c : c;
const kList = v => String(v == null ? '' : v).split(/[,;\s]+/).map(x => x.trim()).filter(Boolean).map(x => { const m = x.match(/^([A-Za-z]?\d{1,9})\s*[:*=x]\s*(\d{1,5})$/i) || x.match(/^([A-Za-z]?\d{1,9})$/); return m ? [m[1], m[2] || 1] : null; }).filter(Boolean);
function apiPick(s, b) {
  const R = kioskPick(s, new Map());
  if (typeof b.items === 'string') { kList(b.items).forEach(([c, n]) => R.add(c, n)); b = { ...b, items: [] }; }
  if (typeof b.pkgs === 'string') { kList(b.pkgs).forEach(([c, n]) => R.add(kPk(s, c), n)); b = { ...b, pkgs: [] }; }
  (Array.isArray(b.items) ? b.items : []).slice(0, 300).forEach(x => x && R.add(x.code != null ? x.code : x.num, x.qty != null ? x.qty : x.n));
  (Array.isArray(b.pkgs) ? b.pkgs : b.pkg != null ? [{ code: b.pkg, qty: 1 }] : []).slice(0, 50).forEach(x => { const c = x && typeof x === 'object' ? (x.code != null ? x.code : x.id) : x; R.add(/^p/i.test(String(c)) ? c : 'P' + c, x && typeof x === 'object' && x.qty != null ? x.qty : 1); });
  return { items: R.items, pkgs: R.pkgs };
}
function kioskQuote(s, pick, don) {
  const kc = cleanCine((s.cfg || {}).cine), D = kc.donOn ? Math.max(0, Math.min(50000, Math.floor(+don) || 0)) : 0;
  const q = kioskQuote0(s, pick); if (q.error && q.error === 'empty' && D > 0) return { ok: true, amount: D, tickets: 0, don: D, lines: [] };
  if (q.error) return q; if (D) { q.amount = r2(q.amount + D); q.don = D; } return q;
}
function kioskQuote0(s, pick) {
  const K = pick.pkgs.map(id => s.pkgs.find(k => String(k.id) === id && pkgLive(k)));
  if (K.some(k => !k)) return { error: 'pkg', message: 'החבילה לא זמינה' };
  const pr = C.price(s.products, K.length > 1 ? K : K[0] || null, pick.items);
  if (pr.error) return pr;
  const byId = new Map(s.products.map(p => [String(p.id), p]));
  return { ok: true, amount: pr.amount, tickets: pr.count, pkgPrice: pr.pkgPrice || 0, extra: pr.extra || 0, left: pr.left || null,
    lines: pr.lines.map(L => { const p = byId.get(String(L.p)) || {}; return { code: String(p.num), name: p.name, tickets: +L.n, fromPkg: +L.pkg || 0, bonus: +L.bonus || 0 }; }) };
}
/* בדיקת עסקה מול נדרים (GetHistoryJson, עסקה בודדת): קיימת, שייכת למוסד של המכירה, הסכום והזמן */
async function nedTx(s, tid) {
  const P = (s.cfg || {}).pay || {}; if (!P.apiKey || !/^\d{3,10}$/.test(String(P.mosad || ''))) return { error: 'nokey' };
  if (!/^\d{1,15}$/.test(String(tid))) return { error: 'tid' };
  const q = new URLSearchParams({ Action: 'GetHistoryJson', MosadId: String(P.mosad), ApiPassword: P.apiKey, LastId: String(+tid - 1), MaxId: '1' });
  try { const r = await fetch('https://matara.pro/nedarimplus/Reports/Manage3.aspx', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: q.toString(), signal: AbortSignal.timeout(15000) }), x = await r.text(); let j; try { j = JSON.parse(x); } catch (e) { return { error: 'ned', message: x.slice(0, 120) }; }
    const arr = Array.isArray(j) ? j : Array.isArray(j.Data) ? j.Data : Array.isArray(j.data) ? j.data : null; if (!arr) return { error: 'ned', message: String(j.Message || j.Result || '').slice(0, 120) };
    const t = arr.find(z => String(z.TransactionId || '') === String(tid)); if (!t) return { error: 'notfound' };
    return { ok: true, amount: +t.Amount || 0, currency: +t.Currency || 1, time: String(t.TransactionTime || ''), name: String(t.ClientName || '').trim(), phone: String(t.Phone || ''), mail: String(t.Mail || ''), masof: String(t.MasofName || t.MasofId || ''), call: String(t.CallId || ''), comments: String(t.Comments || ''), cbid: String(t.CallBackId || '') };
  } catch (e) { return { error: 'ned', message: e.message }; }
}
const nedTime = s => { const m = String(s).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/); if (m) return Date.parse(m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') + 'T' + (m[4] || '12').padStart(2, '0') + ':' + (m[5] || '00') + ':00+02:00'); const d = Date.parse(s); return isNaN(d) ? null : d; };
/* יצירת רכישה מעמדה או מממשק חיצוני. verify: לבדוק את העסקה מול נדרים לפני הנפקת כרטיסים */
async function kioskProcess(s, o) {
  const { tid, pick, buyer, src, ip, raw } = o, txn = 'kiosk:' + String(tid).slice(0, 60);
  const dup = ((await db('auction_order?or=(txn.eq.' + enc(txn) + ',txn.eq.' + enc(String(tid)) + ',answers->>kioskTid.eq.' + enc(String(tid).slice(0, 60)) + ')&select=id,sale_id,status&limit=1').catch(() => [])) || [])[0];
  if (dup) { if (dup.sale_id !== s.id) return { st: 409, ok: false, error: 'used', message: 'מספר העסקה כבר שימש לרכישה אחרת' }; return { st: 200, ok: true, dup: true, ...(await kioskOut(s, dup.id)) }; }
  const donOn = cleanCine((s.cfg || {}).cine).donOn, don = donOn ? Math.max(0, Math.min(50000, Math.floor(+buyer.don) || 0)) : 0;
  if (!pick.items.length && !pick.pkgs.length && !don) { if (raw) await kioskBad(s, 'לא נמצאו מוצרים או חבילות', raw); return { st: 400, ok: false, error: 'items', message: 'לא נבחרו מוצרים' }; }
  let q = kioskQuote(s, pick, don), note = null;
  if (q.error && pick.pkgs.length) { note = 'החבילה לא נקלטה (' + (q.message || q.error) + '), נרשמו הכרטיסים בלבד'; pick.pkgs = []; q = kioskQuote(s, pick, don); }
  if (q.error) { if (raw) await kioskBad(s, q.message || q.error, raw); return { st: 400, ok: false, error: 'items', message: q.message || 'בחירה לא תקינה' }; }
  let amount = +o.amount || 0, held = null, V = null;
  if (o.verify) {
    V = await nedTx(s, tid);
    if (V.ok) {
      if (V.call) return { st: 409, ok: false, error: 'used', message: 'העסקה שייכת לתשלום בטלפון' };
      if (/\bau[0-9a-f]{22}\b/.test(V.comments)) return { st: 409, ok: false, error: 'used', message: 'העסקה שייכת לרכישה באתר' };
      const tm = nedTime(V.time); if (tm && Date.now() - tm > 3 * 864e5) return { st: 409, ok: false, error: 'old', message: 'העסקה ישנה מדי (יותר מ־3 ימים)' };
      amount = V.amount; if (V.currency !== 1) held = 'העסקה לא בשקלים';
      else if (Math.abs(V.amount - q.amount) > 0.5) held = 'הסכום בנדרים (' + V.amount + ') שונה מהמחיר (' + q.amount + ')';
    } else if (V.error === 'notfound') return { st: 404, ok: false, error: 'notfound', message: 'העסקה לא נמצאה בנדרים פלוס' };
    else held = V.error === 'nokey' ? 'אין מפתח API של נדרים בהגדרות הסליקה, לא ניתן לבדוק את העסקה' : 'לא ניתן לבדוק מול נדרים כרגע';
  }
  const name = clean(buyer.name || (V && V.name) || '', 80), phone = buyer.phone || (V && V.phone) || '', email = buyer.email || (V && V.mail) || '', kiosk = clean(buyer.kiosk || (V && V.masof) || '', 60);
  /* שדות נוספים של המכירה (עיר, כתובת, שדות שהמנהל הגדיר): כמו בקנייה באתר; שדה לא תקין לא מפיל רכישה ששולמה */
  const F0 = cfgOf(s).fields || {}, FX = {}; for (const x of (F0.extra || [])) { const v = (buyer.fields || {})['f_' + x.id] ?? (buyer.fields || {})[x.id] ?? (buyer.fields || {})[x.label]; if (v != null && v !== '') FX[x.id] = v; }
  const AN = PG.checkAnswers({ ...F0, city: '', addr: '', extra: (F0.extra || []).map(x => ({ ...x, req: false })) }, { fx: FX });
  const base = { name, phone, email, city: clean(buyer.city, 60), addr: clean(buyer.addr, 160), rep: clean(buyer.rep, 30) || undefined, bonus: buyer.gift ? (typeof buyer.gift === 'object' ? buyer.gift : clean(buyer.gift, 60)) : undefined, don,
    items: pick.items, pkgs: pick.pkgs, dupOk: true, noLimit: true, [PRIV]: true, ...(amount > 0 ? { priceSet: r2(Math.max(0, amount - don)), /* התרומה נוספת בנפרד בהזמנה */ priceNote: src === 'api' ? 'ממשק חיצוני' : 'שולם בעמדה', priceBy: src === 'api' ? 'ממשק' : 'עמדה' } : {}),
    fx: { ...((AN && AN.answers) || {}), kiosk: kiosk || null, kioskTid: String(tid).slice(0, 60), kioskSrc: src, ...(note ? { kioskNote: note } : {}), ...(held ? { kioskHeld: held } : {}), ...(amount > 0 && Math.abs(amount - q.amount) > 0.5 ? { kioskDiff: true } : {}), ...(o.verify && V && V.ok ? { kioskVerified: 1 } : {}) } };
  let r = await makeOrder(s, base, 'kiosk', { ip });
  if (r.error === 'rep') r = await makeOrder(s, { ...base, rep: undefined, fx: { ...base.fx, kioskNote: (base.fx.kioskNote ? base.fx.kioskNote + ' · ' : '') + 'קוד המתרים ' + base.rep + ' לא נמצא' } }, 'kiosk', { ip });
  if (r.error) { if (raw) await kioskBad(s, r.message || r.error, raw); return { st: 400, ok: false, error: r.error, message: r.message }; }
  if (held) { await db('auction_order?id=eq.' + r.order.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ txn, callback: { via: src, held, raw: raw || null } }) }).catch(() => {}); return { st: 202, ok: true, held: true, order: r.order.id, message: 'הרכישה נקלטה ותאושר על ידי מנהל המכירה' }; }
  await markPaid(r.order.id, { txn, callback: { via: src, kiosk: kiosk || null, ip, raw: raw || null } });
  return { st: 200, ok: true, ...(await kioskOut(s, r.order.id)) };
}
/* מה מחזירים לממשק: מספר ההזמנה ומספרי הכרטיסים לפי מוצר */
async function kioskOut(s, id) {
  const o = ((await db('auction_order?id=eq.' + enc(id) + '&select=id,no,status,amount&limit=1').catch(() => [])) || [])[0] || {};
  const T = (await db('auction_ticket?order_id=eq.' + enc(id) + '&void=is.false&select=serial,product_id&order=serial.asc&limit=5000').catch(() => [])) || [], byId = new Map(s.products.map(p => [String(p.id), p])), G = new Map();
  T.forEach(x => { const p = byId.get(String(x.product_id)) || {}, k = String(p.num); if (!G.has(k)) G.set(k, { code: k, name: p.name || '', serials: [] }); G.get(k).serials.push(+x.serial); });
  return { order: id, orderNo: o.no || null, status: o.status === 'paid' ? 'paid' : 'held', amount: +o.amount || 0, tickets: [...G.values()], message: o.no ? 'תודה! מספר ההזמנה ' + o.no : 'תודה! הרכישה נקלטה' };
}
async function kioskHook(s, b, ip) {
  const F = kioskFields(b);
  const tid = kGet(F, ['transactionid', 'transactionnumber', 'tid', 'מספרעסקה', 'confirmation', 'shovar', 'id']);
  if (!tid) { await kioskBad(s, 'אין מספר עסקה', b); return { st: 400, error: 'tid' }; }
  const mos = kGet(F, ['mosadid', 'mosad', 'מוסד']), my = String((((s.cfg || {}).pay || {}).mosad) || '').trim();
  if (mos && my && mos.replace(/\D/g, '') !== my.replace(/\D/g, '')) { await kioskBad(s, 'מספר מוסד לא תואם', b); return { st: 403, error: 'mosad' }; }
  const st = kGet(F, ['status', 'transactionstatus']); if (st && /fail|error|נכשל|declin/i.test(st)) return { st: 200, ok: true, ignored: 'status' };
  const buyer = { name: kGet(F, ['name', 'fullname', 'clientname', 'שם', 'שםמלא', 'firstname']) + (F.get('lastname') ? ' ' + F.get('lastname') : ''), phone: kGet(F, ['phone', 'tel', 'telephone', 'mobile', 'טלפון', 'נייד']), email: kGet(F, ['mail', 'email', 'מייל', 'אימייל']), kiosk: kGet(F, ['kiosk', 'emda', 'emdaid', 'emdaname', 'terminal', 'terminalid', 'station', 'device', 'deviceid', 'masofname', 'masofid', 'עמדה', 'שםעמדה']), ...kExtras(s, F) };
  const r = await kioskProcess(s, { tid, pick: kioskPick(s, F), buyer, src: 'callback', ip, raw: b, amount: +kGet(F, ['amount', 'sum', 'total', 'סכום']).replace(/[^\d.]/g, '') || 0, verify: false });
  return { ...r, st: r.st === 202 ? 200 : r.st >= 400 && r.error === 'items' ? 200 : r.st };
}
/* משיכת רשומות טופס מנדרים (חינם): cfg.kiosk = { tofes, param (GetJsonParam: השמות שלנו ← העמודות בטופס) } */
async function kioskPull(s, max) {
  const P = (s.cfg || {}).pay || {}, K = (s.cfg || {}).kiosk || {};
  if (!K.tofes || !K.param || !P.apiKey || !P.mosad) return { skip: 'config' };
  const SK = 'kioskpull:' + s.id, st = (await loadSetting(SK).catch(() => null)) || {}, last = +st.last || 0;
  let par = K.param; try { par = JSON.stringify(typeof par === 'string' ? JSON.parse(par) : par); } catch (e) { return { error: 'param' }; }
  const q = new URLSearchParams({ Action: 'GetJson', MosadId: String(P.mosad), ApiPassword: P.apiKey, TofesId: String(K.tofes), MaxId: String(Math.min(50, max || 20)), LastId: String(last), GetJsonParam: par });
  let arr; try { const r = await fetch('https://matara.pro/nedarimplus/Forms/Manage.aspx', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: q.toString(), signal: AbortSignal.timeout(20000) }), x = await r.text(), j = JSON.parse(x); arr = Array.isArray(j) ? j : null; if (!arr) return { error: String(j.Message || x).slice(0, 160) }; } catch (e) { return { error: e.message }; }
  let hi = last, done = 0, held = 0, bad = 0;
  for (const rec of arr) {
    const id = +rec.ID || 0; if (id <= last) continue;
    if (!rec.TransactionId) { hi = Math.max(hi, id); continue; } /* טופס בלי תשלום: מדלגים */
    const F = kioskFields(rec), buyer = { name: kGet(F, ['name', 'fullname', 'שם', 'שםמלא']), phone: kGet(F, ['phone', 'tel', 'טלפון']), email: kGet(F, ['mail', 'email', 'מייל']), kiosk: kGet(F, ['kiosk', 'עמדה']) || String(rec.MasofId || ''), ...kExtras(s, F) };
    const r = await kioskProcess(s, { tid: String(rec.TransactionId), pick: kioskPick(s, F), buyer, src: 'pull', raw: rec, verify: true });
    if (r.ok && r.held) held++; else if (r.ok) done++; else { bad++; if (r.error !== 'used') await kioskBad(s, r.message || r.error, rec); }
    hi = Math.max(hi, id);
  }
  await saveSetting(SK, { last: hi, at: new Date().toISOString() });
  return { ok: true, got: arr.length, done, held, bad, last: hi };
}

/* תשלום עבר: מסמנים שולם (פעם אחת בלבד), נותנים מספרים סידוריים לכרטיסים ושולחים מייל ללקוח */
async function markPaid(id, extra) {
  const U = await db('auction_order?id=eq.' + enc(id) + '&status=neq.paid', { method: 'PATCH', body: JSON.stringify({ ...(extra || {}), status: 'paid', paid_at: new Date().toISOString() }) });
  const o = U && U[0]; if (!o) return { already: true };
  /* מתרים שהוקש בטלפון לפני התשלום (answers.pendRep): הרכישה נרשמת על שמו רק עכשיו, כשהיא שולמה */
  const pr0 = +((o.answers || {}).pendRep); if (pr0 && !o.rep_id) { await db('auction_order?id=eq.' + enc(o.id) + '&rep_id=is.null', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ rep_id: pr0, rep_src: 'last' }) }).catch(e => console.error('pendRep', e.message)); o.rep_id = pr0; }
  const n = (o.lines || []).reduce((t, L) => t + (+L.n || 0), 0);
  if (n > 0) {
    let first = await db('rpc/auction_serials', { method: 'POST', body: JSON.stringify({ p_sale: o.sale_id, p_n: n }) });
    first = +(Array.isArray(first) ? first[0] : first); if (!(first > 0)) throw new Error('serials');
    const T = []; let k = first;
    (o.lines || []).forEach(L => { for (let i = 0; i < +L.n; i++) T.push({ sale_id: o.sale_id, serial: k++, product_id: +L.p, order_id: o.id, customer_id: o.customer_id, pkg: i < (+L.pkg || 0) }); });
    for (let i = 0; i < T.length; i += 500) await db('auction_ticket', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(T.slice(i, i + 500)) });
  }
  /* מספר רכישה רץ למכירה (מתחיל ב-1220), רק להזמנות ששולמו. תקלה במספור לא מפילה את התשלום */
  try { const no = await db('rpc/auction_order_no', { method: 'POST', body: JSON.stringify({ p_order: o.id }) }); o.no = +(Array.isArray(no) ? no[0] : no) || null; } catch (e) { console.error('order no', e.message); }
  /* ממתינים לשליחת המיילים (עד 6 שניות): בקוד שרץ ב-Cloudflare, פעולה שלא ממתינים לה נקטעת ברגע שהתשובה חוזרת, ולכן המייל לא נשלח */
  const mails = Promise.allSettled([mailBuyer(o).catch(e => console.error('auction mail', e.message)), notifyPaid(o).catch(e => console.error('auction notify', e.message))]);
  /* ב-Cloudflare המיילים נשלחים ברקע, והתשובה (גם למתקשר בטלפון) לא מחכה להם. במקום אחר: עד 6 שניות */
  if (globalThis.__waitUntil) globalThis.__waitUntil(mails); else await Promise.race([mails, new Promise(r => setTimeout(r, 6000))]);
  /* קבלה בנדרים על תשלום שלא באשראי רגיל, אם הוגדר "אוטומטי": נכנס לתור ונשלח מיד (ברקע), או בשעה הבאה אם הגענו למגבלה */
  if (achType(o)) { const kick = achKick(o).catch(e => console.error('ach kick', e.message)); if (globalThis.__waitUntil) globalThis.__waitUntil(kick); else await Promise.race([kick, new Promise(r => setTimeout(r, 8000))]); }
  return { ok: true, order: o };
}
async function achKick(o) {
  const S = await db('auction_sale?id=eq.' + o.sale_id + '&select=slug,cfg->pay->ach&limit=1').catch(() => []), x = S && S[0];
  if (!x || !x.ach || x.ach.mode !== 'auto') return;
  const o2 = (await db('auction_order?id=eq.' + o.id + '&select=callback&limit=1'))[0] || {};
  await db('auction_order?id=eq.' + o.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ callback: { ...(o2.callback || {}), ach: { ...(((o2.callback || {}).ach) || {}), q: true } } }) });
  const s = await load(x.slug, true); if (s) await nedAch(s, o.id);
}
/* עדכון מנדרים פלוס (מנותב מ-nedarim-callback.js כש-Param1 מתחיל ב-au) */
/* Webhook "עדכוני עסקאות" של מוסד הארגון (נדרים): כתובת ?au=<slug>. לתשלום בטלפון (סליקת ימות) - לוקחים מנדרים את השם שימות קלטו.
   נשמר ב-auction_ned_hook לפי מזהה העסקה, כי העדכון יכול להגיע לפני שימות מחזירים את המתקשר אלינו */
async function nedHook(p, ip, slug) {
  const s = (await db('auction_sale?slug=eq.' + enc(String(slug || '').toLowerCase()) + '&select=id,slug,cfg&limit=1'))[0]; if (!s) return { skipped: 'sale' };
  const P = (s.cfg || {}).pay || {}; if (!P.mosad || String(p.MosadNumber || '') !== String(P.mosad)) return { skipped: 'mosad' };
  if (/^au[0-9a-f]{22}$/.test(String(p.Param1 || ''))) return nedPaid(p, ip); /* תשלום מהאתר: כמו CallBack רגיל */
  const tid = String(p.TransactionId || ''); if (!/^\d{5,12}$/.test(tid)) return { skipped: 'tid' };
  const data = { ClientName: String(p.ClientName || '').slice(0, 120), Adresse: String(p.Adresse || '').slice(0, 200), Phone: String(p.Phone || '').slice(0, 30), Mail: String(p.Mail || '').slice(0, 80), Amount: String(p.Amount || ''), Groupe: String(p.Groupe || '').slice(0, 200), Comments: String(p.Comments || '').slice(0, 120), _ip: ip || '' };
  await db('auction_ned_hook', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ tid, sale_id: s.id, data, at: new Date().toISOString() }) }).catch(e => console.error('ned hook save', e.message));
  return nedHookApply(s, null, tid);
}
/* משיכת שמות מנדרים (GetHistoryJson) לתשלומים בטלפון שעוד אין להם שם באתר - במקום Webhook (כשבמוסד כבר מוגדרת כתובת אחרת).
   המגבלה של נדרים: 20 פניות בשעה למוסד, לכן לכל היותר פעם ב-4 דקות (בלחיצה בניהול: פעם בדקה). פניה אחת מביאה את כל העסקאות מהממתינה הוותיקה ואילך */
async function nedPull(s, force) {
  const P = (s.cfg || {}).pay || {}; if (!P.apiKey || !/^\d{3,10}$/.test(String(P.mosad || ''))) return { skip: 'config' };
  const L = ((await db('auction_order?sale_id=eq.' + s.id + '&channel=eq.phone&status=eq.paid&answers->>nedName=is.null&answers->>nedChecked=is.null&select=id,amount,callback,answers,name,phone&order=paid_at.asc&limit=300').catch(() => [])) || []).map(o => ({ o, tid: nedTid(o) })).filter(x => x.tid);
  if (!L.length) return { none: true };
  const KEY = 'pull:' + s.id, last = (await db('auction_ned_hook?tid=eq.' + encodeURIComponent(KEY) + '&select=at&limit=1').catch(() => []))[0];
  if (last && Date.now() - Date.parse(last.at) < (force ? 60e3 : 4 * 60e3)) return { skip: 'throttle', wait: Math.ceil(((force ? 60e3 : 4 * 60e3) - (Date.now() - Date.parse(last.at))) / 1000) };
  await db('auction_ned_hook', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ tid: KEY, sale_id: s.id, data: {}, at: new Date().toISOString() }) }).catch(() => {});
  const lo = Math.min(...L.map(x => +x.tid)) - 1;
  const q = new URLSearchParams({ Action: 'GetHistoryJson', MosadId: String(P.mosad), ApiPassword: P.apiKey, LastId: String(lo), MaxId: '2000' });
  let arr; try { const r = await fetch('https://matara.pro/nedarimplus/Reports/Manage3.aspx', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: q.toString(), signal: AbortSignal.timeout(25000) }), x = await r.text(), j = JSON.parse(x);
    arr = Array.isArray(j) ? j : Array.isArray(j.Data) ? j.Data : Array.isArray(j.data) ? j.data : null; if (!arr) return { error: String(j.Message || j.Result || x).slice(0, 200) }; } catch (e) { return { error: e.message }; }
  const by = {}; let hi = 0; arr.forEach(r => { const id = String(r.TransactionId || ''); if (id) { by[id] = r; hi = Math.max(hi, +id); } });
  let found = 0, empty = 0;
  for (const { o, tid } of L) {
    const r = by[tid]; if (!r) continue;
    const nm = String(r.ClientName || '').trim();
    if (nm) { await db('auction_ned_hook', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ tid, sale_id: s.id, data: { ClientName: nm.slice(0, 120), Adresse: String(r.Adresse || '').slice(0, 200), Amount: String(r.Amount || ''), Groupe: String(r.Groupe || '').slice(0, 200), src: 'pull' }, at: new Date().toISOString() }) }).catch(() => {});
      const a2 = await nedHookApply(s, o.id, tid).catch(() => null); if (a2 && a2.ok) found++; }
    else { empty++; await db('auction_order?id=eq.' + o.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ answers: { ...(o.answers || {}), nedChecked: 1 } }) }).catch(() => {}); }
  }
  return { ok: true, pending: L.length, found, empty, got: arr.length };
}
async function nedHookApply(s, oid, tid) {
  let o = null;
  if (oid) o = (await db('auction_order?id=eq.' + oid + '&select=id,sale_id,amount,status,name,phone,answers,callback,customer_id&limit=1'))[0];
  else o = (await db('auction_order?sale_id=eq.' + s.id + '&channel=eq.phone&callback->phonecc->>all=like.' + encodeURIComponent('*#' + tid + '#*') + '&select=id,sale_id,amount,status,name,phone,answers,callback,customer_id&limit=1'))[0];
  if (!o) return { pending: true };
  const t2 = nedTid(o); if (!t2 || (tid && t2 !== tid)) return { skipped: 'tid' };
  const h = (await db('auction_ned_hook?tid=eq.' + t2 + '&select=data&limit=1'))[0]; if (!h) return { pending: true };
  const D = h.data || {}; if (D.Amount && Math.abs(+D.Amount - +o.amount) > 0.01) return { skipped: 'amount' };
  const nm = String(D.ClientName || '').trim(), an = { ...(o.answers || {}) };
  if (nm) an.nedName = nm; const setNm = !!(nm && !o.name);
  await db('auction_order?id=eq.' + o.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ ...(setNm ? { name: nm } : {}), answers: an }) });
  /* השם מנדרים (שם בעל הכרטיס) הגיע אחרי שההזמנה נוצרה: ההזמנה והכרטיסים עוברים לתורם עם השם הזה (מאותו טלפון), אם הוא לא התורם הנוכחי */
  if (setNm && o.phone) await orderDonor(s, o, { name: nm }).catch(e => console.error('ned donor', e.message));
  /* בנדרים: שם בעל הכרטיס, ובסוגריים שם הרוכש מהאתר (כשהם שונים). פעם אחת לעסקה */
  const P = (s.cfg || {}).pay || {}, bn = String(o.name || '').trim();
  if (nm && bn && bn !== nm && nm.indexOf('(') < 0 && !an.nedJoin && P.apiKey && P.mosad) {
    try { const q = new URLSearchParams({ Action: 'UpdateRagil', MosadId: String(P.mosad), ApiPassword: P.apiKey, TransactionId: t2, RagilId: t2, ClientName: (nm + ' (' + bn + ')').replace(/[<>]/g, '').slice(0, 100) });
      const r = await fetch('https://matara.pro/nedarimplus/Reports/Manage3.aspx', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: q.toString(), signal: AbortSignal.timeout(20000) }), x = await r.text();
      let ok = false; try { ok = JSON.parse(x).Result === 'OK'; } catch (e) {}
      if (ok) await db('auction_order?id=eq.' + o.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ answers: { ...an, nedJoin: 1 } }) });
    } catch (e) { console.error('ned join name', e.message); } }
  return { ok: true, name: !!nm };
}
/* תשלום שהגיע אחרי סגירת המכירה: עד 15 דקות (cfg.lateMin) אחרי הסגירה מתקבל כרגיל.
   אחר כך, או אחרי שההגרלה הראשונה התחילה: הכסף נרשם, אבל בלי כרטיסים (מצב late), והמנהל מחליט בניהול */
async function lateCheck(saleId) {
  const L = await db('auction_sale?id=eq.' + saleId + '&select=*&limit=1'), s = L && L[0]; if (!s || isOpen(s)) return null;
  const c = s.cfg || {}, t = Date.now(); if (s.status === 'open' && c.openAt && Date.parse(c.openAt) > t) return null;
  const D = await db('auction_draw?sale_id=eq.' + saleId + '&select=id&limit=1').catch(() => []); if (D && D[0]) return { s, why: 'draw' };
  let at = 0; const ca = c.closeAt ? Date.parse(c.closeAt) : 0, cl = c.closedAt ? Date.parse(c.closedAt) : 0;
  if (ca && ca <= t) at = ca; if (s.status !== 'open' && cl && (!at || cl < at)) at = cl;
  const grace = Math.max(0, Math.min(240, c.lateMin != null ? +c.lateMin : 15)) * 60000;
  if (at && t <= at + grace) return null; return { s, why: 'late' };
}
async function autoPaid(id, saleId, extra) {
  const L = await lateCheck(saleId).catch(e => { console.error('lateCheck', e.message); return null; }); if (!L) return markPaid(id, extra);
  const U = await db('auction_order?id=eq.' + enc(id) + '&status=not.in.(paid,late)', { method: 'PATCH', body: JSON.stringify({ ...(extra || {}), status: 'late', paid_at: new Date().toISOString(), callback: { ...((extra || {}).callback || {}), late: { why: L.why, at: new Date().toISOString() } } }) });
  const o = U && U[0]; if (!o) return { already: true };
  try { const s = await load(L.s.slug); const { escH } = require('./_mail');
    if (s) await notify(s, 'תשלום הגיע אחרי סגירת המכירה', '<p>הזמנה ' + o.id.slice(2, 10) + ' (' + escH(o.name || o.phone || o.email || '') + ', ' + (+o.amount) + ' ₪) שולמה ' + (L.why === 'draw' ? 'אחרי שההגרלה כבר התחילה' : 'יותר מ־15 דקות אחרי סגירת המכירה') + '. הכסף התקבל, אבל לא הונפקו כרטיסים.</p><p>בניהול, במסך ההזמנות, אפשר להנפיק לה כרטיסים, או לסמן שהכסף הוחזר.</p>'); } catch (e) { console.error('late notify', e.message); }
  return { late: true, order: o };
}
async function nedPaid(p, ip) {
  if (ip) p = { ...p, _ip: ip };
  const id = String(p.Param1 || p.param1 || ''); if (!/^au[0-9a-f]{22}$/.test(id)) return { skipped: 'id' };
  const L = await db('auction_order?id=eq.' + id + '&select=id,amount,status,sale_id&limit=1'); const o = L && L[0]; if (!o) return { error: 'no order' };
  if (o.status === 'paid') return { already: true };
  const ok = /^(ok|1|true|success)$/i.test(String(p.Status || p.status || '')), paid = Number(p.Amount || p.amount || 0);
  const txn = String(p.TransactionId || p.TransactionID || p.Id || p.ID || '');
  if (ok && (!paid || paid + 0.001 >= +o.amount)) return autoPaid(id, o.sale_id, { txn, callback: p });
  await db('auction_order?id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: ok ? 'underpaid' : 'failed', txn, callback: p }) });
  if (ok) notifyBySale(o.sale_id, 'תשלום חלקי במכירה', '<p>התקבל תשלום חלקי (' + (+paid) + ' ₪ מתוך ' + (+o.amount) + ' ₪) בהזמנה ' + id.slice(2, 10) + '. ההזמנה לא סומנה כשולמה.</p>').catch(() => {});
  return { ok: true, failed: true };
}
/* המספרים הסידוריים של הכרטיסים בהזמנה, לפי מוצר */
async function ticketsOf(o, s) {
  const T = await db('auction_ticket?order_id=eq.' + enc(o.id) + '&void=is.false&select=serial,product_id&order=serial.asc&limit=5000').catch(() => []);
  const by = {}; (T || []).forEach(t => { (by[t.product_id] = by[t.product_id] || []).push(t.serial); });
  return (s.products || []).filter(p => by[p.id]).map(p => ({ num: p.num, name: p.name, serials: by[p.id] }));
}
async function mailBuyer(o, upd) {
  if (!o.email) return; const S = await db('auction_sale?id=eq.' + o.sale_id + '&select=slug&limit=1'); const s = S && S[0] && await load(S[0].slug); if (!s) return;
  const { sendMail, frame, escH } = require('./_mail'), c = cfgOf(s), T = await ticketsOf(o, s);
  const rows = T.map(t => '<tr><td style="padding:6px 10px;border-bottom:1px solid #eee"><b>' + t.num + '</b> · ' + escH(t.name) + '</td><td style="padding:6px 10px;border-bottom:1px solid #eee;direction:ltr;text-align:left">' + t.serials.join(', ') + '</td></tr>').join('');
  const th = ((c.txt || {}).thanks) || 'תודה על רכישת אוצרות, תזכו למצוות ולאוצרות מלאים כל טוב!', don = +o.don || 0, paidTk = T.length > 0;
  const body = (upd ? '<p style="background:#fff7e0;padding:8px 12px;border-radius:8px"><b>רשימת הכרטיסים שלכם עודכנה.</b> זו הרשימה המעודכנת.</p>' : '') + '<p><b>' + escH(th) + '</b></p><p>תודה רבה על ההשתתפות במכירה הסינית של ' + escH(c.title) + '.</p><p>סכום ששולם: <b>' + (+o.amount) + ' ₪</b>' + (don && paidTk ? ' (מתוכו תרומה ' + don + ' ₪)' : '') + ' · מספר רכישה: <b>' + (o.no || o.id.slice(2, 10)) + '</b></p>'
    + (paidTk ? '<p style="margin:14px 0 6px"><b>מספרי הכרטיסים שלכם:</b></p><table style="border-collapse:collapse;width:100%;font-size:15px">' + rows + '</table>' : '')
    + (don && !paidTk ? '<p>התקבלה תרומה בסך <b>' + don + ' ₪</b>, ללא השתתפות בהגרלה. יישר כוח!</p>' : '')
    + (paidTk && c.drawAt ? '<p style="margin-top:14px">ההגרלה: ' + escH(c.drawAt) + '. בהצלחה!</p>' : paidTk ? '<p style="margin-top:14px">בהצלחה בהגרלה!</p>' : '');
  const mn = senderName(s, ''), rt = notifyList(s)[0];
  await sendMail({ to: o.email, subject: (upd ? 'עדכון: ' : '') + (paidTk ? 'הכרטיסים שלכם במכירה הסינית של ' : 'תודה על תרומתכם למכירה הסינית של ') + c.title, html: frame({ title: paidTk ? 'הכרטיסים שלכם' : 'תודה על תרומתכם', body, button: 'לדף המכירה', url: SITE() + '/auction?s=' + s.slug, brand: mn || undefined }), ...(mn ? { fromName: mn } : {}), ...(mn && rt ? { replyTo: rt } : {}) }, 'auction');
}

/* ===== התראות למנהלי המכירה (עד 3 כתובות בהגדרות) ===== */
const notifyList = s => (Array.isArray((s.cfg || {}).notify) ? s.cfg.notify : []).map(mailN).filter(Boolean).slice(0, 3); /* עד 3 כתובות: מגבלת המיילים היומית של שירותי השליחה */
async function notify(s, subject, body, list) {
  const to = list && list.length ? list : notifyList(s); if (!to.length) return;
  const { sendMail, frame } = require('./_mail'), c = cfgOf(s);
  const nm = senderName(s, c.title) || undefined;
  const html = frame({ brand: nm, title: subject, body: body + '<p style="color:#666;font-size:13px">המכירה הסינית של ' + require('./_mail').escH(c.title) + '</p>', button: 'לניהול המכירה', url: SITE() + '/auction-manage?s=' + s.slug });
  for (const m of to) await sendMail({ to: m, subject: subject + ' · ' + c.title, html, fromName: nm }, 'auction').catch(e => console.error('notify', m, e.message));
}
async function notifyBySale(saleId, subject, body) { const S = await db('auction_sale?id=eq.' + saleId + '&select=slug&limit=1'); const s = S && S[0] && await load(S[0].slug); if (s) await notify(s, subject, body); }
async function notifyPaid(o) {
  const S = await db('auction_sale?id=eq.' + o.sale_id + '&select=slug&limit=1'); const s = S && S[0] && await load(S[0].slug); if (!s || !notifyList(s).length) return;
  const { escH } = require('./_mail'), n = (o.lines || []).reduce((t, L) => t + (+L.n || 0), 0);
  const rep = o.rep_id ? (await db('auction_rep?id=eq.' + o.rep_id + '&select=name,code&limit=1').catch(() => []))[0] : null;
  const pkL = pkgIdsOf(o).map(id => s.pkgs.find(k => k.id === id)).filter(Boolean), pk = pkL.length ? { name: grpNames(pkL.map(k => k.name)) } : null;
  const lines = (o.lines || []).map(L => { const p = s.products.find(x => x.id === +L.p) || {}; return L.n + ' × ' + p.num + ' ' + escH(p.name || ''); }).join('<br>');
  await notify(s, 'רכישה חדשה: ' + (+o.amount) + ' ₪', '<p><b>' + escH(o.name || o.phone || 'רוכש') + '</b> · ' + ({ web: 'באתר', phone: 'בטלפון', manual: 'ידנית', rep: 'דרך נציג' }[o.channel] || '') + '</p><p>סכום: <b>' + (+o.amount) + ' ₪</b> · ' + n + ' כרטיסים' + (pk ? ' · חבילה: ' + escH(pk.name) : '') + (rep ? ' · מגייס: ' + escH(rep.name || rep.code) : '') + '</p><p style="font-size:14px">' + lines + '</p>' + (o.phone ? '<p>טלפון: ' + escH(o.phone) + '</p>' : '') + (o.email ? '<p>מייל: ' + escH(o.email) + '</p>' : ''));
}

/* קשר / קהילות: בדיקת עסקה שחזרה מדף התשלום, וסימון ההזמנה כשולמה */
async function kesherPaid(s, id, num) {
  const L = await db('auction_order?id=eq.' + enc(id) + '&sale_id=eq.' + s.id + '&select=id,amount,status,callback&limit=1'), o = L && L[0];
  if (!o) return { status: 404, error: 'no order' };
  if (o.status === 'paid' || o.status === 'late') return { status: 200, already: true };
  num = String(num || '').replace(/\D/g, ''); if (!num) return { status: 400, error: 'num', message: 'חסר מספר עסקה' };
  const used = await db('auction_order?txn=eq.K-' + num + '&select=id&limit=1').catch(() => []);
  if (used && used[0] && used[0].id !== o.id) return { status: 409, error: 'used', message: 'העסקה הזאת כבר שויכה להזמנה אחרת' };
  const r = await PAY.kesherCheck(s, num);
  if (!r.ok) return { status: 402, error: 'notpaid', message: r.msg || 'העסקה לא אושרה בקשר' };
  if (r.amount + 0.01 < +o.amount) return { status: 402, error: 'amount', message: 'הסכום בעסקה (' + r.amount + ' ₪) קטן מסכום ההזמנה' };
  const m = await autoPaid(o.id, s.id, { txn: 'K-' + r.num, callback: { ...(o.callback || {}), kesher: r.raw } });
  return { status: 200, ok: true, ...m };
}

/* ההתרמה המקבילה, כפי שהיא מוצגת בדף המכירה */
const GSUM = new Map(); /* סיכום ההתרמה מחושב פעם אחת לכל בקשה (ולכמה שניות): הוא כבד, והוצג פעמיים */
const gsum = slug => { const c = GSUM.get(slug); if (c && Date.now() - c.at < 20000) return c.p; const p = require('./_give').summary(slug); GSUM.set(slug, { at: Date.now(), p }); p.catch(() => GSUM.delete(slug)); if (GSUM.size > 50) GSUM.delete(GSUM.keys().next().value); return p; };
async function crossLink(s, S) {
  const g = (s.cfg || {}).give; if (!g || !g.slug || !giveOk(s, S) || !(((s.cfg || {}).org || {}).cross || {}).on) return null;
  try { const x = await gsum(g.slug); return x && x.status !== 'draft' ? { url: x.url, label: 'התרמה' } : null; } catch (e) { return null; }
}
async function giveBox(s, S) {
  const g = (s.cfg || {}).give; if (!g || !g.on || !g.slug || !giveOk(s, S)) return null;
  try { const x = await gsum(g.slug); return x && x.status !== 'draft' ? { mode: g.mode === 'button' ? 'button' : 'progress', ...x } : null; } catch (e) { return null; }
}

/* ===== ניהול ===== */
/* מי מנהל את המכירה: מי שפתח אותה, המיילים שבעל האתר / המנהל הוסיף (cfg.managers), ובעלי האתר */
const managersOf = s => (Array.isArray((s.cfg || {}).managers) ? s.cfg.managers : []).map(mailN).filter(Boolean);
const canManage = (s, u) => !!u && (s.user_id === u.id || isAdmin(u) || managersOf(s).includes(String(u.email || '').toLowerCase()));
/* הרשאות למנהלי המכירה (cfg.mperm, לפי מייל): לשוניות (t) ופעולות בהזמנות (x). בעל המכירה ובעלי האתר: הכל.
   מנהל בלי רשומה: הכל (כמו לפני ההרשאות). רק בעל המכירה קובע הרשאות ומוסיף מנהלים */
const PT = ['ov', 'set', 'des', 'pay', 'prod', 'pkg', 'rep', 'ord', 'cus', 'rpt', 'ivr', 'draw', 'pgs', 'org', 'give'], PX = ['tkedit', 'paid', 'setrep', 'manual', 'ach'];
const isOwner = (s, u) => !!u && (s.user_id === u.id || isAdmin(u));
const mgrPerm = (s, u) => { if (!u || isOwner(s, u)) return null; const m = ((s.cfg || {}).mperm || {})[String(u.email || '').toLowerCase()]; if (!m) return null; return { t: new Set(m.t || []), x: new Set(m.x || []) }; };
const can = (P, k) => !P || [].concat(k).some(x => P.t.has(x) || P.x.has(x));
const mpermClean = (v, mg) => { const o = {}; if (v && typeof v === 'object') for (const m of mg) { const e = v[m]; if (e && typeof e === 'object') o[m] = { t: PT.filter(k => [].concat(e.t || []).includes(k)), x: PX.filter(k => [].concat(e.x || []).includes(k)) }; } return o; };
/* לאיזו לשונית שייך כל מפתח בהגדרות (בשמירה, מפתח של לשונית בלי הרשאה נשאר כמו שהיה). מה שלא כאן: "הגדרות" */
const KT = { pay: 'pay', expMode: 'pay', kiosk: 'pay', tb: 'pkg', ivr: 'ivr', ivrtxt: 'ivr', ivrAdd: ['ivr', 'pkg', 'prod'], drawOrder: 'draw', namePol: 'draw', live: 'draw', winNames: ['set', 'draw'], notes: 'pgs', pages: 'pgs', fields: 'pgs', org: 'org', give: 'give' };
'color look prodSize detail logoSz loadFx loadClr style wantMode wantList txt logo banner video bannerMode vidMode intro journey scene catalog prodBg lockIn cine cartBtn fullW bnFull'.split(' ').forEach(k => { KT[k] = 'des'; });
/* פעולות בניהול שמשנות משהו, ואיזו הרשאה צריך לכל אחת (קריאה בלבד לא נחסמת) */
const AG = { kioskPullNow: 'pay', open: ['ov', 'set', 'draw'], close: ['ov', 'set', 'draw'], feePlan: ['ov', 'set'], viewAdd: 'ov', viewDel: 'ov', products: 'prod', pkgs: 'pkg', manual: 'manual', xSave: 'draw', xDel: 'draw', xDraw: 'draw', xWinEdit: 'draw', draw: 'draw', livePub: 'draw', namePub: 'draw', altPub: 'draw', ivrApply: 'ivr', holdUrl: 'ivr', holdSet: 'ivr', sysUrl: 'ivr', sysSet: 'ivr', sysExts: 'ivr', sysPush: 'ivr', ivrSil: 'ivr', ivrSync: 'ivr', msgAudioUrl: 'ivr', msgAudioSet: 'ivr', nedPull: 'pay', nedHookSet: 'pay', nedFix: 'pay', nedAch: 'ach', orgmsgDel: 'org', giveCreate: 'give', audioUrl: ['prod', 'pkg', 'ivr'], audioSet: ['prod', 'pkg', 'ivr'], msgAddSave: ['ivr', 'pkg', 'prod'], msgAddUrl: ['ivr', 'pkg', 'prod'], msgAddRec: ['ivr', 'pkg', 'prod'] };
const ODO = { paid: 'paid', refund: 'paid', lateRef: 'paid', setRep: 'setrep', tkChange: 'tkedit', tkVoid: 'tkedit', tkAdd: 'tkedit' };
function permNeed(a, b) { if (AG[a]) return AG[a]; if (a === 'reps' && b.list) return 'rep'; if (a === 'customer' && b.set) return 'cus'; if (a === 'order' && ODO[b.do]) return ODO[b.do]; return null; }
/* שם שולח בטוח לכותרת המייל: בלי תווים שמשבשים את הכתובת */
const senderName = (s, dflt) => String(((s.cfg || {}).mailName) || dflt || '').replace(/[<>"\\,;@]/g, '').trim().slice(0, 60);
async function inviteManagers(s, list, by) {
  const { sendMail, frame, escH } = require('./_mail'), c = cfgOf(s);
  for (const m of list) await sendMail({ to: m, subject: 'הוזמנתם לנהל את המכירה הסינית של ' + c.title, fromName: senderName(s, c.title) || undefined, html: frame({ brand: senderName(s, c.title) || undefined, title: 'ניהול המכירה הסינית', body: '<p>' + escH(by || 'מנהל האתר') + ' הוסיף אתכם כמנהלים של המכירה הסינית <b>' + escH(c.title) + '</b>.</p><p>הכניסה לניהול היא עם כתובת המייל הזאת (' + escH(m) + '): בכניסה הראשונה שולחים לכם קישור למייל, ואפשר גם לקבוע סיסמה.</p>', button: 'לניהול המכירה', url: SITE() + '/auction-manage?s=' + s.slug }) }, 'auction').catch(e => console.error('invite', m, e.message));
}
async function mineOr403(req, res, b) {
  const u = await getUser(req); if (!u) { json(res, 401, { error: 'login' }); return null; }
  const s = await load(b.s, true); if (!s) { json(res, 404, { error: 'no sale' }); return null; }
  if (!canManage(s, u)) { json(res, 403, { error: 'not yours' }); return null; }
  return { u, s };
}
/* ההגדרות כפי שמנהל המכירה רואה אותן (בלי הטוקן של ימות) */
const hasTz = s => !!s && (s.slug === 'otzroteinu' || (((s.cfg || {}).admin || {}).treasure === 'yes'));
function mgrView(s, S) {
  const c = { ...(s.cfg || {}) }, iv = { ...(c.ivr || {}) }; const hasTok = !!iv.token; delete iv.token; if (Array.isArray(iv.lines)) iv.lines = iv.lines.map(x => ({ hasToken: !!x.token })); c.ivr = { ...iv, hasToken: hasTok };
  if (iv.cc) { const cc = { ...iv.cc }; const hp = !!cc.password; delete cc.password; c.ivr.cc = { ...cc, hasPassword: hp }; }
  if (c.pay && c.pay.apiKey) { const p = { ...c.pay }; delete p.apiKey; c.pay = { ...p, hasApiKey: true }; }
  if (c.pay && c.pay.kesher) { const k = { ...c.pay.kesher }; const hp = !!k.password; delete k.password; c.pay = { ...c.pay, kesher: { ...k, hasPassword: hp } }; }
  return { treasure: hasTz(s), openFee: require('./_openfee').need(s, S), feePlans: FEE.plansPub(s.cfg, S.fee), id: s.id, slug: s.slug, name: s.name, status: s.status, open: isOpen(s), cfg: c, eff: cfgOf(s), products: s.products, pkgs: s.pkgs, provs: PAY.provs(s, S),
    ivrUrl: SITE() + '/api/pricing?c=_auctionivr&s=' + s.slug + '&k=' + (iv.key || ''), ivrBase: SITE() + '/api/pricing?c=_auctionivr', ivrSlug: s.slug, ivrKey: iv.key || '', site: S, managers: managersOf(s), ivrDefaults: Object.fromEntries(Object.entries(require('./_auction_ivr').MSG).map(([k, v]) => [k, [v[0], v[1], require('./_auction_ivr').partsOf(v[1])]])), ivrHold: ((s.cfg || {}).ivr || {}).hold || null, giveOk: giveOk(s, S), give: (s.cfg || {}).give || null, fee: FEE.pub(FEE.eff(s.cfg, S.fee)) };
}
/* שם תיקייה בימות: אותיות באנגלית וספרות בלבד (קו תחתון או מקף גורמים לתיקייה לא להיפתח בניהול של ימות). אפשר נתיב עם / */
const holdFolder = x => String(x || '').replace(/[^A-Za-z0-9\/]/g, '').replace(/\/+/g, '/').replace(/^\/|\/$/g, '').slice(0, 60) || 'HoldApi';
function cleanCfg(old, b) {
  const c = { ...(old || {}) }, str = (k, n) => { if (b[k] != null) c[k] = clean(b[k], n); }, iso = k => { if (b[k] != null) c[k] = b[k] && !isNaN(Date.parse(b[k])) ? new Date(b[k]).toISOString() : ''; };
  if (b.org && typeof b.org === 'object') c.org = require('./_orgpages').clean(b.org, c.org);
  str('title', 120); str('sub', 600); str('drawAt', 120); str('phoneLine', 30); str('terms', 20000); str('color', 7); str('logo', 400); str('banner', 400); str('video', 400);
  if (b.termsAgree != null) c.termsAgree = !!b.termsAgree;
  if (b.kiosk && typeof b.kiosk === 'object') { const tf = String(b.kiosk.tofes || '').replace(/\D/g, '').slice(0, 10); let pa = String(b.kiosk.param || '').trim().slice(0, 4000); if (pa) { try { const o = JSON.parse(pa); pa = o && typeof o === 'object' && !Array.isArray(o) ? JSON.stringify(o) : ''; } catch (e) { pa = ''; } } c.kiosk = tf ? { tofes: tf, param: pa } : null; }
  if (b.giftNote != null) c.giftNote = String(b.giftNote).trim().slice(0, 400); /* הודעה למי שקיבל מתנת בונוס (דף התודה ושלוחת הקונים) */
  if (b.expMode != null) c.expMode = b.expMode === 'in' ? 'in' : 'sep'; /* תוקף הכרטיס: sep = חודש ושנה בשדות שלנו (ברירת מחדל), in = בתוך הטופס של נדרים */
  /* הודעה לרוכשים: פס בראש דף המכירה (אחרי הפתיחה). on + text */
  if (b.notice && typeof b.notice === 'object') c.notice = { on: b.notice.on === true, text: String(b.notice.text || '').replace(/\r/g, '').slice(0, 1500), mode: ['bar', 'pop', 'both'].includes(b.notice.mode) ? b.notice.mode : 'bar' };
  if (b.look != null) c.look = LOOKS.includes(b.look) ? b.look : '';
  if (b.style != null) c.style = STYLES.includes(b.style) ? b.style : '';
  if (b.txt && typeof b.txt === 'object') c.txt = txtOf(b.txt);
  if (b.wantMode != null) c.wantMode = ['on', 'off'].includes(b.wantMode) ? b.wantMode : '';
  if (Array.isArray(b.wantList)) c.wantList = wantList(b.wantList);
  if (Array.isArray(b.pages)) c.pages = PG.pagesOf(b.pages);
  if (Array.isArray(b.notes)) c.notes = PG.notesOf(b.notes);
  if (b.fields && typeof b.fields === 'object') c.fields = PG.fieldsOf(b.fields);
  if (b.live && typeof b.live === 'object') c.live = PG.liveOf(b.live);
  if (b.intro && typeof b.intro === 'object') c.intro = cleanIntro(b.intro);
  if (b.journey && typeof b.journey === 'object') c.journey = cleanJourney(b.journey);
  if (b.bannerMode != null) c.bannerMode = b.bannerMode === 'bg' ? 'bg' : '';
  if (b.vidMode != null) c.vidMode = ['loop', 'bg'].includes(b.vidMode) ? b.vidMode : '';
  if (b.scene && typeof b.scene === 'object') c.scene = cleanScene(b.scene);
  if (b.catalog && typeof b.catalog === 'object') c.catalog = cleanCat(b.catalog);
  if (b.detail != null) c.detail = b.detail === true;
  if (b.logoSz != null) c.logoSz = Math.max(40, Math.min(300, Math.round(+b.logoSz || 100)));
  if (b.logoX != null) c.logoX = Math.max(-50, Math.min(50, Math.round(+b.logoX || 0)));
  if ('logoPos' in b) c.logoPos = cleanPos(b.logoPos);
  if (b.logoSway != null) c.logoSway = cleanSway(b.logoSway);
  if (b.logoSwayT != null) c.logoSwayT = cleanSwayT(b.logoSwayT);
  if ('loadFx' in b) c.loadFx = ['curtain', 'rings', 'text', 'off', 'logo'].includes(b.loadFx) ? b.loadFx : '';
  if ('loadClr' in b) c.loadClr = /^(rose|#[0-9a-f]{6})$/i.test(String(b.loadClr || '')) ? String(b.loadClr).toLowerCase() : '';
  if (b.noHead != null) c.noHead = b.noHead === true;
  if (b.imgFit != null) c.imgFit = b.imgFit === 'fill' ? 'fill' : '';
  if (b.descHide != null) c.descHide = b.descHide === true;
  if (b.prodBg && typeof b.prodBg === 'object') c.prodBg = cleanProdBg(b.prodBg);
  if (b.lockIn && typeof b.lockIn === 'object') c.lockIn = cleanLockIn(b.lockIn);
  if (b.cine && typeof b.cine === 'object') c.cine = cleanCine(b.cine);
  if (b.cartBtn != null) c.cartBtn = b.cartBtn === true;
  if (b.tb != null) { const t = b.tb || {}; c.tb = { on: t.on === true, tiers: tiersOf(t.tiers).map(x => x.join('=')).join('\n'), per: Math.max(2, Math.min(99, Math.floor(+t.per) || 5)), add: Math.max(1, Math.min(20, Math.floor(+t.add) || 1)), max: Math.max(0, Math.min(999, Math.floor(+t.max) || 0)) }; }
  if (b.fullW != null) c.fullW = b.fullW === true;
  if (b.bnFull != null) c.bnFull = b.bnFull === true;
  if (b.noShelf != null) c.noShelf = b.noShelf === true;
  if (b.imgNat != null) c.imgNat = b.imgNat === true;
  if (b.noStrip != null) c.noStrip = b.noStrip === true;
  if (b.prodSize != null) c.prodSize = ['sm', 'lg', 'xl'].includes(b.prodSize) ? b.prodSize : '';
  if (Array.isArray(b.faq)) c.faq = b.faq.map(x => ({ q: clean(x && x.q, 300), a: clean(x && x.a, 3000) })).filter(x => x.q && x.a).slice(0, 60);
  iso('openAt'); iso('closeAt'); iso('drawTime');
  if (b.winners != null) c.winners = !!b.winners;
  if (b.namePol && typeof b.namePol === 'object') c.namePol = { auto: !!b.namePol.auto, ono: b.namePol.ono !== false, tail: b.namePol.tail !== false, pre: clean(b.namePol.pre || '', 30).replace(/\s+/g, ' ').trim() };
  if (b.winNames != null) c.winNames = ['first', 'full', 'init'].includes(b.winNames) ? b.winNames : '';
  if (b.winCity != null) c.winCity = !!b.winCity;
  if (b.drawOrder != null) c.drawOrder = [...new Set((Array.isArray(b.drawOrder) ? b.drawOrder : []).map(x => Math.floor(+x)).filter(x => x > 0))].slice(0, 2000); /* סדר ההגרלות (מזהי מוצרים) */
  if (b.cd && typeof b.cd === 'object') c.cd = { open: b.cd.open !== false, close: b.cd.close !== false, draw: b.cd.draw !== false };
  if (b.goal != null) c.goal = Math.max(0, Math.min(1e9, +b.goal || 0));
  ['repWeb', 'repPhone', 'priceMode'].forEach(k => { if (b[k] != null) c[k] = clean(b[k], 10); });
  ['repAfterWeb', 'repAfterPhone'].forEach(k => { if (b[k] != null) c[k] = !!b[k]; });
  if (b.repSkip != null) c.repSkip = !!b.repSkip;
  if (b.allowCancel != null) c.allowCancel = !!b.allowCancel;
  if (b.phoneCart != null) c.phoneCart = !!b.phoneCart;
  if (b.allowUnpaid != null) c.allowUnpaid = !!b.allowUnpaid;
  if (b.ivrtxt && typeof b.ivrtxt === 'object') { const K = require('./_auction_ivr').MSG, o = {}; Object.keys(K).forEach(k => { const v = clean(b.ivrtxt[k], 400).replace(/[.=&"<>-]/g, ' ').trim(); if (v) o[k] = v; }); c.ivrtxt = o; }
  if (b.cashRep != null) c.cashRep = !!b.cashRep;
  if (b.hearCart != null) c.hearCart = !!b.hearCart;
  if (b.repOrders != null) c.repOrders = ['pending', 'paid'].includes(b.repOrders) ? b.repOrders : 'off';
  if (b.repCard != null) c.repCard = b.repCard === true;
  if (b.repPay != null) c.repPay = payList(b.repPay) || ['cash'];
  if (b.progress && typeof b.progress === 'object') c.progress = { on: !!b.progress.on, amount: b.progress.amount !== false, reps: b.progress.reps !== false, groups: b.progress.groups !== false, products: b.progress.products !== false };
  if (b.pay && typeof b.pay === 'object') { const p = { ...(c.pay || {}) }; if (b.pay.prov != null) p.prov = ['nedarim', 'kehilot', 'site'].includes(b.pay.prov) ? b.pay.prov : 'nedarim';
    if (b.pay.mosad != null) p.mosad = String(b.pay.mosad).replace(/\D/g, '').slice(0, 10); if (b.pay.apiValid != null) p.apiValid = clean(b.pay.apiValid, 60); if (b.pay.groupe != null) p.groupe = clean(b.pay.groupe, 60); if (b.pay.groupeDon != null) p.groupeDon = clean(b.pay.groupeDon, 60);
    if (b.pay.apiKey) { const k = String(b.pay.apiKey).trim(); if (/^npk_[^\s,&=]{6,200}$/.test(k)) p.apiKey = k; } if (b.pay.clearApiKey) delete p.apiKey; if (b.pay.rcpType != null) p.rcpType = ['405', '400', '320'].includes(String(b.pay.rcpType)) ? String(b.pay.rcpType) : ''; if (b.pay.rcpTypeDon != null) p.rcpTypeDon = ['405', '400'].includes(String(b.pay.rcpTypeDon)) ? String(b.pay.rcpTypeDon) : '';
    if (b.pay.ach && typeof b.pay.ach === 'object') p.ach = { mode: ['manual', 'auto'].includes(b.pay.ach.mode) ? b.pay.ach.mode : 'off', type: ['400', '405', '320'].includes(String(b.pay.ach.type)) ? String(b.pay.ach.type) : '400', mail: b.pay.ach.mail !== false }; c.pay = p; }
  if (b.give && typeof b.give === 'object' && c.give) c.give = { ...c.give, on: !!b.give.on, mode: b.give.mode === 'button' ? 'button' : 'progress', prog: !!b.give.prog, ...(b.give.joint != null ? { joint: !!b.give.joint } : {}), ...(b.give.jointReps != null ? { jointReps: !!b.give.jointReps } : {}) };
  if (b.mailName != null) c.mailName = clean(b.mailName, 60);
  if (Array.isArray(b.notify)) c.notify = [...new Set(b.notify.map(mailN).filter(Boolean))].slice(0, 3);
  if (b.pay && b.pay.kesher && typeof b.pay.kesher === 'object') { const k = { ...((c.pay || {}).kesher || {}) }, K = b.pay.kesher;
    if (K.pageUrl != null) k.pageUrl = /^https:\/\/[^\s"<>]+$/.test(String(K.pageUrl).trim()) ? String(K.pageUrl).trim().slice(0, 400) : '';
    if (K.pageId != null) k.pageId = String(K.pageId).replace(/[^\w-]/g, '').slice(0, 40); if (K.userName != null) k.userName = clean(K.userName, 80);
    if (K.password) k.password = String(K.password).trim().slice(0, 200); if (K.clearPassword) delete k.password;
    c.pay = { ...(c.pay || {}), kesher: k }; }
  if (b.ivr && b.ivr.cc && typeof b.ivr.cc === 'object') { const v0 = { ...(c.ivr || {}) }, cc = { ...(v0.cc || {}) }, X = b.ivr.cc;
    if (X.on != null) cc.on = !!X.on; ['type', 'register', 'user', 'terminal', 'okCodes'].forEach(k => { if (X[k] != null) cc[k] = String(X[k]).replace(/[,&=\s]/g, k === 'okCodes' ? '' : '').replace(/[^\w.:;|-]/g, k === 'okCodes' ? ',' : '').slice(0, 60); });
    if (X.okCodes != null) cc.okCodes = String(X.okCodes).split(/[,\s]+/).map(x => x.replace(/[^\w-]/g, '')).filter(Boolean).slice(0, 10).join(',');
    if (X.password) cc.password = String(X.password).trim().replace(/[,&=]/g, '').slice(0, 120); if (X.clearPassword) delete cc.password;
    if (X.maxPay != null) cc.maxPay = Math.max(1, Math.min(36, Math.floor(+X.maxPay) || 12)); if (X.minPay != null) cc.minPay = Math.max(1, Math.min(cc.maxPay || 12, Math.floor(+X.minPay) || 1)); if (X.skipOk != null) cc.skipOk = !!X.skipOk; if (X.sendCat != null) cc.sendCat = !!X.sendCat; if (X.nameStt != null) cc.nameStt = !!X.nameStt;
    c.ivr = { ...v0, cc }; delete b.ivr.cc; }
  if (b.ivr && typeof b.ivr === 'object') { const v = { ...(c.ivr || {}) }; if (!v.key) v.key = crypto.randomBytes(8).toString('hex');
    if (b.ivr.path != null) v.path = String(b.ivr.path).replace(/[^\d/]/g, '').replace(/^\/+|\/+$/g, '').slice(0, 40); if (b.ivr.recDir != null) v.recDir = String(b.ivr.recDir).replace(/[^A-Za-z0-9/]/g, '').replace(/\/{2,}/g, '/').replace(/^\/+|\/+$/g, '').slice(0, 60); if (b.ivr.payPath != null) v.payPath = String(b.ivr.payPath).replace(/[^\d/]/g, '').replace(/^\/+|\/+$/g, '').slice(0, 40);
    if (b.ivr.listChunk != null) v.listChunk = Math.max(3, Math.min(30, Math.floor(+b.ivr.listChunk) || 10));
    if (b.ivr.browse != null) v.browse = ['list', 'auto', 'menu', 'none'].includes(b.ivr.browse) ? b.ivr.browse : 'list';
    if (b.ivr.menu != null) { const AC = ['pkg', 'prod', 'don', 'info', 'all', 'goto'], seen = new Set(); v.menu = (Array.isArray(b.ivr.menu) ? b.ivr.menu : []).slice(0, 10).map(r => ({ k: String((r || {}).k == null ? '' : r.k).replace(/\D/g, '').slice(0, 1), a: AC.includes((r || {}).a) ? r.a : '', to: String((r || {}).to || '').replace(/[^\d/]/g, '').replace(/^\/+|\/+$/g, '').slice(0, 40), say: clean((r || {}).say, 200).replace(/[.=&"<>,-]/g, ' ').replace(/\s+/g, ' ').trim() })).filter(r => r.k !== '' && r.a && (r.a !== 'goto' || r.to) && !['8', '9'].includes(r.k) && !seen.has(r.k) && seen.add(r.k)); if (!v.menu.length) delete v.menu; }
    if (b.ivr.keys && typeof b.ivr.keys === 'object') { const K = {}; ['0', '6', '7', '8', '9', '*'].forEach(k => { const x = b.ivr.keys[k]; if (!x || !['back', 'exit', 'goto'].includes(x.a)) return; const to = String(x.to || '').replace(/[^\d/]/g, '').replace(/^\/+|\/+$/g, '').slice(0, 40); if (x.a === 'goto' && !to) return; K[k] = x.a === 'goto' ? { a: 'goto', to, n: clean(x.n || '', 40) } : { a: x.a }; }); v.keys = K; }
    if (b.ivr.browseWait != null) v.browseWait = Math.max(1, Math.min(8, Math.round(+b.ivr.browseWait) || 2));
    if (b.ivr.repJoin != null) v.repJoin = b.ivr.repJoin === true;
    if (b.ivr.centerKey != null) v.centerKey = /^\d{4,8}$/.test(String(b.ivr.centerKey)) ? String(b.ivr.centerKey) : ''; /* קוד הצטרפות למוקדים (joinAs=centerKey) */
    if (b.ivr.repCat != null) v.repCat = b.ivr.repCat === true; if (b.ivr.noMore != null) v.noMore = b.ivr.noMore === true; if (b.ivr.noProdOk != null) v.noProdOk = b.ivr.noProdOk === true; if (b.ivr.segMax != null) v.segMax = Math.max(20, Math.min(200, Math.round(+b.ivr.segMax) || 60)); if (b.ivr.prodWait != null) v.prodWait = Math.max(0, Math.min(4, Math.round(+b.ivr.prodWait) || 0)); if (b.ivr.prevOrd != null) v.prevOrd = b.ivr.prevOrd === true; if (b.ivr.prodTmo != null) v.prodTmo = Math.max(3, Math.min(15, Math.round(+b.ivr.prodTmo) || 7)); if (b.ivr.say != null) v.say = String(b.ivr.say).replace(/\r/g, '').split('\n').map(x => x.trim()).filter(x => /^[^=]+=.+$/.test(x)).slice(0, 40).join('\n').slice(0, 2000); if (b.ivr.afterWhen != null) v.afterWhen = b.ivr.afterWhen === 'before' ? 'before' : 'after'; if (Array.isArray(b.ivr.after)) { const seen = new Set(); v.after = b.ivr.after.map(x => typeof x === 'string' ? { k: x, m: 'stt', ok: true } : x || {}).filter(x => (['name', 'addr', 'city'].includes(x.k) && ['stt', 'rec', 'kb', 'crec', 'cstt'].includes(x.m) || x.k === 'phone2' && x.m === 'dig') && !seen.has(x.k) && seen.add(x.k)).map(x => ({ k: x.k, m: x.m, ok: x.ok !== false })); }
    if (b.ivr.repGoal != null) v.repGoal = b.ivr.repGoal !== false;
    if (b.ivr.repSale != null) v.repSale = b.ivr.repSale !== false;
    /* מקש 4 בשלוחת הנציגים: העברה לשלוחת מענה (במקום מצב המכירה). to = נתיב שלוחה בקו, say = מה מוקרא בתפריט, who = ctr (מוקדים ומנהלים) או all */
    if (b.ivr.repAns && typeof b.ivr.repAns === 'object') { const a = b.ivr.repAns, to = String(a.to || '').trim().replace(/^ivr2:/, '').replace(/[^\w/]/g, '').replace(/^\/+|\/+$/g, '').slice(0, 60); v.repAns = to ? { to, say: String(a.say || '').replace(/[<>\n]/g, ' ').trim().slice(0, 60) || 'למענה', who: a.who === 'all' ? 'all' : 'ctr', key: /^[1-8]$/.test(String(a.key || '')) ? String(a.key) : '4' } : null; }
    if (b.ivr.join && typeof b.ivr.join === 'object') { const j = b.ivr.join, t = x => ['ask', 'req'].includes(x) ? x : ''; v.join = { name: ['ask', 'req', 'off'].includes(j.name) ? j.name : 'ask', how: ['both', 'stt', 'kb'].includes(j.how) ? j.how : 'both', city: t(j.city), addr: t(j.addr), grp: t(j.grp), phone2: j.phone2 === '' ? '' : 'ask', fields: (Array.isArray(j.fields) ? j.fields : []).slice(0, 15).map(f => ({ label: clean(f && f.label, 60), type: ['text', 'voice', 'heb', 'eng', 'email', 'digits', 'num', 'phone', 'tz', 'price', 'digitskb', 'choice', 'rec'].includes(f && f.type) ? f.type : 'text', req: !!(f && f.req), opts: (f && f.type === 'choice' ? String(Array.isArray(f.opts) ? f.opts.join(',') : f.opts || '').split(/[,\n]+/).map(x => clean(x, 40)).filter(Boolean).slice(0, 9) : []) })).filter(f => f.label) }; }
    if (b.ivr.ext && typeof b.ivr.ext === 'object') { const e = {}; ['num', 'list', 'auto', 'menu', 'rep'].forEach(k => { const x = String(b.ivr.ext[k] || '').replace(/[^\d/]/g, '').replace(/^\/+|\/+$/g, '').slice(0, 40); if (x) e[k] = x; }); v.ext = e; }
    /* קווים נוספים של ימות שמפעילים את אותה מכירה: לכל קו טוקן ותיקיית הקלטות. טוקן ריק = נשאר הטוקן השמור של אותו קו (לפי המיקום) */
    if (Array.isArray(b.ivr.lines)) { const old = Array.isArray(v.lines) ? v.lines : []; v.lines = b.ivr.lines.slice(0, 3).map((x, i) => { x = x || {}; const o = x.i != null && x.i !== '' ? old[+x.i] || {} : {}; return { token: String(x.token || '').trim().slice(0, 200) || o.token || '' }; }).filter(x => x.token); }
    if (b.ivr.token) v.token = String(b.ivr.token).trim().slice(0, 200); if (b.ivr.hold && typeof b.ivr.hold === 'object') { const nm = String(b.ivr.hold.name || '').replace(/[^\w.\-]/g, '').slice(0, 60), o = v.hold || {}; v.hold = { on: !!b.ivr.hold.on, name: nm, folder: holdFolder(b.ivr.hold.folder != null ? b.ivr.hold.folder : o.folder) }; if (o.url) { v.hold.url = o.url; if (o.y) v.hold.y = true; } } if (b.ivr.clearToken) delete v.token; if (b.ivr.on != null) v.on = !!b.ivr.on; if (b.ivr.newKey) v.key = crypto.randomBytes(8).toString('hex'); c.ivr = v; }
  return c;
}
/* מוצרים / חבילות / מגייסים: שמירה של כל הרשימה. שורה בלי id נוצרת, שורה עם del נמחקת (רק אם אין עליה כרטיסים) */
async function saveList(table, s, list, mk) {
  const out = []; let sort = 0;
  for (const x of (Array.isArray(list) ? list : []).slice(0, 500)) {
    /* מגבלת הפניות בבקשה: שורה שלא הספקנו מוחזרת כשגיאה, והניהול מציג מה לא נשמר */
    if (require('./_lib').low(8)) { out.push({ id: x.id || null, error: 'לא נשמר (עומס בשרת). לחצו שוב על שמירה' }); continue; }
    if (x.id && x.del) {
      if (table === 'auction_product') { const t = await db('auction_ticket?product_id=eq.' + (+x.id) + '&select=id&limit=1'); if (t && t.length) { out.push({ id: x.id, error: 'יש כרטיסים על המוצר הזה. אפשר להסתיר אותו במקום למחוק' }); continue; } }
      if (table === 'auction_rep') { const t = await db('auction_order?rep_id=eq.' + (+x.id) + '&select=id&limit=1'); if (t && t.length) { out.push({ id: x.id, error: 'יש רכישות על שם המגייס. אפשר להשבית אותו במקום למחוק' }); continue; } }
      await db(table + '?id=eq.' + (+x.id) + '&sale_id=eq.' + s.id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }); continue;
    }
    const row = mk(x, Number.isInteger(x._i) ? x._i : sort++); sort++; if (row.error) { out.push({ id: x.id || null, error: row.error }); continue; }
    try {
      if (x.id) await db(table + '?id=eq.' + (+x.id) + '&sale_id=eq.' + s.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(row) });
      else await db(table, { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ sale_id: s.id, ...row }) });
    } catch (e) { out.push({ id: x.id || null, error: /duplicate|23505/.test(e.message) ? 'המספר / הקוד כבר קיים במכירה' : 'שגיאה בשמירה' }); }
  }
  drop(s.slug); return out;
}
const mkProduct = (x, i) => {
  const num = Math.floor(+x.num); if (!(num > 0 && num < 100000)) return { error: 'מק"ט חייב להיות מספר בין 1 ל-99999' };
  if (!clean(x.name, 120)) return { error: 'חסר שם מוצר' };
  const cf = x.cfg || {};
  return { num, name: clean(x.name, 120), descr: clean(x.descr, 600) || null, price: Math.max(0, r2(+x.price || 0)), draws: Math.max(1, Math.min(100, Math.floor(+x.draws || 1))), img: /^https:\/\//.test(x.img || '') ? String(x.img).slice(0, 400) : null,
    cfg: { maxPer: Math.max(0, Math.floor(+cf.maxPer || 0)), repeatWin: !!cf.repeatWin, reserves: Math.max(0, Math.min(20, Math.floor(+cf.reserves || 0))), sponsor: clean(cf.sponsor, 600), size: ['wide', 'full', 'screen'].includes(cf.size) ? cf.size : '', hl: !!cf.hl, fit: cf.fit === 'fill' || cf.fit === true ? 'fill' : '', tag: clean(cf.tag, 30), want: clean(cf.want, 40), y: cf.y || '', logos: logosOf(cf.logos) }, sort: i, active: x.active !== false };
};
/* בונוס מתנה לחבילה: auto = כל הרשימה ניתנת אוטומטית, choose = הרוכש בוחר אחד מהרשימה */
const mkBonus = (mode, items) => { const L = (Array.isArray(items) ? items : String(items || '').split('\n')).map(v => clean(v, 60)).filter(Boolean).slice(0, 12); return L.length && ['auto', 'choose'].includes(mode) ? { mode, items: L } : null; };
const giftsSp = A => (Array.isArray(A) ? A : []).slice(0, 30).map(g => ({ t: clean(g && g.t, 60), n: Math.max(1, Math.min(100, Math.floor(+(g && g.n)) || 1)) })).filter(g => g.t);
const giftTxt = g => 'מתנה מיוחדת: ' + g.t + (g.n > 1 ? ' ×' + g.n : '');
const bonusOf = (pkg, pick, need) => { const B = pkg && (pkg.cfg || {}).bonus; if (!B || !B.items || !B.items.length) return { value: '' }; if (B.mode === 'auto') return { value: B.items.join(' + ') }; const v = clean(pick, 60); if (B.items.includes(v)) return { value: v }; return need ? { error: 'bonus', message: 'צריך לבחור בונוס מתנה' } : { value: '' }; };
const mkPkg = (x, i) => {
  if (!['free', 'fixed', 'credit'].includes(x.kind)) return { error: 'סוג חבילה לא תקין' };
  if (!clean(x.name, 80)) return { error: 'חסר שם חבילה' };
  const ids = a => Array.isArray(a) ? a.map(v => +v).filter(v => v > 0).slice(0, 500) : null;
  const cf = x.cfg || {};
  return { name: clean(x.name, 80), descr: clean(x.descr, 300) || null, kind: x.kind, price: Math.max(0, r2(+x.price || 0)), qty: Math.max(0, Math.floor(+x.qty || 0)), credit: Math.max(0, r2(+x.credit || 0)),
    products: ids(x.products) && ids(x.products).length ? ids(x.products) : null, comp: Array.isArray(x.comp) && x.comp.length ? x.comp.map(c => ({ p: +c.p, n: Math.max(1, Math.floor(+c.n || 1)) })).filter(c => c.p > 0).slice(0, 500) : null,
    cfg: { until: /^\d{4}-\d{2}-\d{2}$/.test(cf.until || '') ? cf.until : '', key: Math.max(0, Math.min(9, Math.floor(+cf.key || 0))), maxPer: Math.max(0, Math.min(999, Math.floor(+cf.maxPer || 0))), bonus: cf.bonusMode != null ? mkBonus(cf.bonusMode, cf.bonusItems) : (cf.bonus ? mkBonus(cf.bonus.mode, cf.bonus.items) : null), ...(/^https:\/\//.test(cf.audio || '') ? { audio: cf.audio } : {}), ...(/^au\d+k\d+$/.test(cf.y || '') ? { y: cf.y } : {}), ...(/^https:\/\//.test(cf.audioName || '') ? { audioName: cf.audioName } : {}), ...(/^au\d+kn\d+$/.test(cf.yn || '') ? { yn: cf.yn } : {}) }, sort: i, active: x.active !== false }; /* audio/y: הקלטת "זכיתם ב..." של החבילה */
};
/* קישור מלא + מגייסים משותפים: לוח אחד לפי קוד. סכום ההתרמה של מגייס כבר כולל את הכנסות המכירה עם אותו קוד, ולכן לא מחברים פעמיים */
function jointReps(saleReps, J, g0) {
  if (!(J && g0 && g0.jointReps)) return saleReps;
  const gm = new Map((J.reps || []).map(r => [r.code, r])), seen = new Set(), out = [];
  saleReps.forEach(r => { const g = gm.get(r.code); seen.add(r.code); out.push({ ...r, amount: g ? Math.max(g.amount, r.amount) : r.amount }); });
  (J.reps || []).forEach(g => { if (!seen.has(g.code)) out.push({ name: g.name, code: g.code, amount: g.amount, grp: '' }); });
  return out.sort((x, y) => y.amount - x.amount);
}
/* יוצר בהתרמה מגייסים שחסרים (לפי קוד) מרשימת המגייסים של המכירה */
async function syncGiveReps(s) {
  const g = (s.cfg || {}).give || {}; if (!(g.joint && g.jointReps && g.slug)) return 0;
  const G = await db('give_campaign?slug=eq.' + enc(g.slug) + '&select=id&limit=1'); if (!(G && G[0])) return 0;
  const [GR, AR] = await Promise.all([db('give_rep?campaign_id=eq.' + G[0].id + '&select=code&limit=5000'), db('auction_rep?sale_id=eq.' + s.id + '&active=eq.true&select=code,name,phone,email,goal&limit=5000')]);
  const have = new Set((GR || []).map(r => r.code)); let n = 0;
  for (const r of (AR || []).filter(r => !have.has(r.code) && String(r.code).length <= 8).slice(0, 25)) { if (require('./_lib').low(8)) break; /* עד 25 בכל שמירה (מגבלת הפניות בשרת), השאר בשמירה הבאה */
    if (have.has(r.code) || String(r.code).length > 8) continue;
    await db('give_rep', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ campaign_id: G[0].id, code: r.code, name: r.name || null, phone: r.phone || null, email: r.email || null, goal: +r.goal || 0, active: true, pin: String(1000 + crypto.randomBytes(2).readUInt16BE(0) % 9000) }) }); n++;
  }
  if (n) { try { require('./_give').drop(g.slug); } catch (e) { } }
  return n;
}
/* ===== שינוי הזמנה ששולמה (בעל המכירה בניהול, או מנהל עם הרשאת "שינוי הזמנות" בדף האישי) =====
   פעולה אחת שיכולה לכלול: ביטול כרטיסים מסומנים, הוספת כרטיסים (עד 10 מוצרים), הוספת מתנות בונוס, ושינוי בסכום (החזר / תוספת) */
async function orderTickets(s, o) {
  const T = (await db('auction_ticket?order_id=eq.' + o.id + '&void=is.false&select=id,serial,product_id,pkg&order=serial.asc&limit=5000')) || [];
  const D = (await db('auction_draw?sale_id=eq.' + s.id + '&select=ticket_id,product_id&limit=10000')) || [];
  return { T, won: new Set(D.map(d => d.ticket_id)), drawn: new Set(D.map(d => d.product_id)) };
}
async function orderInfo(s, o) {
  if (o.status !== 'paid') return { status: 409, body: { error: 'state', message: 'אפשר לשנות רק הזמנה ששולמה' } };
  const { T, won, drawn } = await orderTickets(s, o);
  return { body: { id: o.id, no: o.no || null, name: o.name || '', phone: o.phone || '', tickets: T.map(t => ({ serial: t.serial, p: t.product_id, pkg: !!t.pkg, won: won.has(t.id), drawn: drawn.has(t.product_id) })), amount: +o.amount, email: o.email || '', gifts: String((o.answers || {}).bonus || ''), edits: ((o.callback || {}).edits) || [] } };
}
async function orderChange(s, o, b, by) {
  const bad = (m, e) => ({ status: 400, body: { error: e || 'bad', message: m } });
  if (o.status !== 'paid') return { status: 409, body: { error: 'state', message: 'אפשר לשנות רק הזמנה ששולמה' } };
  const { T, won, drawn } = await orderTickets(s, o);
  /* מה לבטל */
  const want = new Set((Array.isArray(b.serials) ? b.serials : []).map(Number)), V = T.filter(t => want.has(+t.serial));
  if (want.size && V.length !== want.size) return bad('חלק מהכרטיסים המסומנים לא נמצאו בהזמנה. מרעננים ומנסים שוב', 'none');
  if (V.some(t => won.has(t.id))) return { status: 409, body: { error: 'won', message: 'אחד הכרטיסים המסומנים כבר זכה בהגרלה' } };
  /* מה להוסיף (גם הצורה הישנה: p + n) */
  const add0 = Array.isArray(b.add) ? b.add : b.p != null ? [{ p: b.p, n: b.n }] : [], ADD = [];
  for (const x of add0.slice(0, 10)) { const n = Math.floor(+(x && x.n) || 0); if (!n) continue; const p = s.products.find(q => String(q.id) === String(x.p));
    if (!p) return bad('המוצר לא נמצא', 'p'); if (!(n >= 1 && n <= 500)) return bad('כמות לא תקינה (1 עד 500)', 'n');
    if (drawn.has(p.id)) return { status: 409, body: { error: 'drawn', message: 'במוצר ' + p.num + ' כבר בוצעה הגרלה' } };
    const e = ADD.find(a => a.p.id === p.id); if (e) e.n += n; else ADD.push({ p, n }); }
  if (ADD.reduce((a, x) => a + x.n, 0) > 1000) return bad('אפשר להוסיף עד 1000 כרטיסים בפעם אחת', 'n');
  const GS = giftsSp(b.gifts);
  if (!V.length && !ADD.length && !GS.length) return bad(b.do === 'tkVoid' ? 'לא סומנו כרטיסים' : 'לא נבחר שום שינוי', 'none');
  let amount = +o.amount;
  const ref = V.length || b.do === 'tkChange' ? Math.max(0, Math.min(amount, Math.round((+b.refund || 0) * 100) / 100)) : 0;
  const extra = Math.max(0, Math.min(1000000, Math.round((+b.extra || 0) * 100) / 100));
  if (ref && extra) return bad('בוחרים החזר או תוספת, לא את שניהם', 'money');
  const ed = { t: 'change', by, at: new Date().toISOString(), note: clean(b.note, 300) }; let lines = (o.lines || []).map(L => ({ ...L }));
  /* קודם ההוספה ואחר כך הביטול: אם ההוספה נכשלת, שום כרטיס לא בוטל */
  if (ADD.length) { ed.add = [];
    for (const a of ADD) {
      let first = await db('rpc/auction_serials', { method: 'POST', body: JSON.stringify({ p_sale: s.id, p_n: a.n }) }); first = +(Array.isArray(first) ? first[0] : first); if (!(first > 0)) throw new Error('serials');
      const NT = []; for (let i = 0; i < a.n; i++) NT.push({ sale_id: s.id, serial: first + i, product_id: a.p.id, order_id: o.id, customer_id: o.customer_id, pkg: false });
      await db('auction_ticket', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(NT) });
      const L = lines.find(x => String(x.p) === String(a.p.id)); if (L) L.n = (+L.n || 0) + a.n; else lines.push({ p: a.p.id, n: a.n, pkg: 0 });
      ed.add.push({ p: a.p.num, n: a.n, serials: NT.map(x => x.serial) }); }
  }
  if (V.length) {
    await db('auction_ticket?id=in.(' + V.map(t => t.id).join(',') + ')', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ void: true }) });
    V.forEach(t => { const L = lines.find(x => String(x.p) === String(t.product_id)); if (L) { L.n = Math.max(0, (+L.n || 0) - 1); if (t.pkg && +L.pkg > 0) L.pkg = +L.pkg - 1; if (+L.bonus > L.n) L.bonus = L.n; if (+L.sp > L.n) L.sp = L.n; } });
    lines = lines.filter(L => +L.n > 0); ed.serials = V.map(t => t.serial);
  }
  amount = Math.round((amount - ref + extra) * 100) / 100; ed.refund = ref; ed.extra = extra; if (extra) ed.how = clean(b.how, 60);
  /* תאימות לתצוגה הישנה של היסטוריית השינויים */
  if (!V.length && ADD.length === 1 && !GS.length) Object.assign(ed, { t: 'add', p: ed.add[0].p, n: ed.add[0].n, serials: ed.add[0].serials });
  else if (V.length && !ADD.length && !GS.length) ed.t = 'void';
  const an = { ...(o.answers || {}) };
  if (GS.length) { ed.gifts = GS; an.giftSp = [...(Array.isArray(an.giftSp) ? an.giftSp : []), ...GS.map(g => ({ ...g, by, at: ed.at }))].slice(-60); an.bonus = [String(an.bonus || '').trim(), ...GS.map(giftTxt)].filter(Boolean).join(' · ').slice(0, 2000); }
  const cb = { ...(o.callback || {}), edits: [...(((o.callback || {}).edits) || []), ed].slice(-50) };
  const U = await db('auction_order?id=eq.' + o.id, { method: 'PATCH', body: JSON.stringify({ lines, amount, callback: cb, ...(GS.length ? { answers: an } : {}) }) }), o2 = (U && U[0]) || { ...o, lines, amount, answers: an };
  let mailed = false; if (b.mail && o2.email) { await mailBuyer(o2, true).then(() => { mailed = true; }).catch(e => console.error('edit mail', e.message)); }
  drop(s.slug); return { body: { ok: true, amount, ed, mailed } };
}
const mkRep = x => {
  const code = String(x.code || '').replace(/\D/g, ''); if (!(code.length >= 2 && code.length <= 8)) return { error: 'קוד נציג: 2 עד 8 ספרות' };
  const pin = String(x.pin || '').replace(/\D/g, '');
  if (pin && (pin.length < 4 || pin.length > 6)) return { error: 'קוד כניסה של נציג: 4 עד 6 ספרות' };
  return { code, name: clean(x.name, 80) || null, phone: phoneN(x.phone) || null, phone2: phoneN(x.phone2) || null, catalogs: Math.max(0, Math.min(1e6, Math.floor(+x.catalogs || 0))), email: mailN(x.email) || null, grp: clean(x.grp, 60) || null, city: clean(x.city, 60) || null, addr: clean(x.addr, 120) || null, pub: x.pub === true, goal: Math.max(0, +x.goal || 0), active: x.active !== false,
    perm: ['off', 'pending', 'paid'].includes(x.perm) ? x.perm : null, kind: ['center', 'fund', 'manager'].includes(x.kind) ? x.kind : null, pay: payList(x.pay), nopin: x.nopin === true, edit: x.edit === true,
    ...(pin ? { pin } : x.id ? {} : { pin: String(1000 + crypto.randomBytes(2).readUInt16BE(0) % 9000) }), ...(x.id ? {} : { token: crypto.randomBytes(12).toString('hex') }) };
};

/* ===== דוחות ===== */
/* דוח לבקשות ציבוריות (התקדמות, חצי קופה): נשמר 30 שניות בכל מופע של השרת, כדי שכל גולש לא יפעיל דוח מלא על כל הכרטיסים */
const REPC = new Map();
/* ספירת הכרטיסים במסד הנתונים (פונקציה auction_ticket_stats), במקום למשוך את כל הכרטיסים לשרת:
   g = [מוצר, ערוץ, מחבילה, כמות] בהזמנות ששולמו, b = רוכשים שונים לכל מוצר, a = כל הכרטיסים התקפים לכל מוצר (בכל סטטוס). null אם נכשל */
async function tStats(s) { try { const r = await db('rpc/auction_ticket_stats', { method: 'POST', body: JSON.stringify({ p_sale: s.id }) }); const v = Array.isArray(r) ? r[0] : r; return v && Array.isArray(v.g) ? v : null; } catch (e) { console.error('ticket stats', e.message); return null; } }
const DAYF = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }); /* פורמט תאריך אחד לכל הבקשות: toLocaleDateString לכל הזמנה בונה פורמט חדש בכל פעם, וזה היה רוב זמן העיבוד של הדוח */
/* דוח רזה לדף ההתקדמות ולחצי הקופה: רק סכום, תרומה, רוכש ונציג של הזמנות ששולמו, ואת הכרטיסים לכל מוצר סופר המסד.
   בלי רשימות המוצרים ופרטי התשלום של כל הזמנה (משיכה מלאה של כל ההזמנות כל 30 שניות חרגה ממכסת התעבורה של Supabase). אם הספירה במסד נכשלה: הדוח המלא */
async function pubReport(s) {
  const [O, TS, R] = await Promise.all([
    all('auction_order?sale_id=eq.' + s.id + '&status=eq.paid&select=customer_id,rep_id,amount,don'), tStats(s),
    db('auction_rep?sale_id=eq.' + s.id + '&select=id,code,name,grp,goal,active&order=code.asc&limit=2000')]);
  if (!TS) return report(s);
  const reps = {}; (R || []).forEach(r => { reps[r.id] = { ...r, amount: 0, orders: 0 }; });
  let amount = 0, don = 0, tickets = 0; const buyers = new Set();
  O.forEach(o => { const d = +o.don || 0, a = (+o.amount || 0) - d; amount += a; don += d; if (o.customer_id) buyers.add(o.customer_id); const r = reps[o.rep_id]; if (r) { r.amount += a; r.orders++; } });
  const P = {}; s.products.forEach(p => { P[p.id] = { id: p.id, num: p.num, name: p.name, price: +p.price, tickets: 0 }; });
  TS.g.forEach(([pid, , , n]) => { n = +n || 0; tickets += n; if (P[pid]) P[pid].tickets += n; });
  const groups = {}; Object.values(reps).forEach(r => { const g = r.grp || 'ללא קבוצה', G = groups[g] = groups[g] || { grp: g, amount: 0 }; G.amount += r.amount; });
  const fx = o => { Object.keys(o).forEach(k => { if (typeof o[k] === 'number') o[k] = r2(o[k]); }); return o; };
  return { totals: { amount: r2(amount), don: r2(don), orders: O.length, tickets, buyers: buyers.size },
    products: Object.values(P), reps: Object.values(reps).map(fx).sort((a, b) => b.amount - a.amount), groups: Object.values(groups).map(fx).sort((a, b) => b.amount - a.amount) };
}
/* נשמר חצי שעה בכל מופע של השרת: מתעדכן בכניסה לדף אחרי חצי שעה, לא כל הזמן */
async function reportC(s) { const C = REPC.get(s.id); if (C && Date.now() - C.t < 1800000) return C.p; const p = pubReport(s); REPC.set(s.id, { t: Date.now(), p }); p.catch(() => REPC.delete(s.id)); return p; }
async function report(s) {
  const [O, TS, R, CU] = await Promise.all([
    all('auction_order?sale_id=eq.' + s.id + '&select=id,customer_id,rep_id,center_id,channel,kio:answers->>kiosk,pkg_id,pkgs,lines,pkg_left,amount,don,status,created_at,paid_at,txn,cbm:callback->>method,cbr:callback->>byRep,cbl:callback->>later,cbv:callback->>via,cbn:callback->>note,pcc:callback->phonecc->>all,tash:callback->>Tashloumim&order=created_at.asc'),
    tStats(s),
    db('auction_rep?sale_id=eq.' + s.id + '&select=id,code,name,grp,goal,active,kind&order=code.asc&limit=2000'),
    all('auction_customer?sale_id=eq.' + s.id + '&select=id,city')]);
  O.forEach(o => { o.don = +o.don || 0; o.amount = (+o.amount || 0) - o.don; });
  const paid = O.filter(o => o.status === 'paid'), oById = new Map(paid.map(o => [o.id, o])), city = new Map(CU.map(c => [c.id, c.city || '']));
  const sum = a => r2(a.reduce((t, o) => t + (+o.amount || 0), 0));
  const P = {}; s.products.forEach(p => { P[p.id] = { id: p.id, num: p.num, name: p.name, price: +p.price, draws: +p.draws || 1, tickets: 0, buyers: new Set(), web: 0, phone: 0, manual: 0, pkg: 0, revenue: 0 }; });
  let paidT = 0;
  if (TS) { TS.g.forEach(([pid, chn, pkg, n]) => { n = +n || 0; paidT += n; const x = P[pid]; if (!x) return; x.tickets += n; x[chn] = (x[chn] || 0) + n; if (pkg) x.pkg += n; else x.revenue += x.price * n; }); Object.values(P).forEach(x => { x.buyers = +(TS.b || {})[x.id] || 0; }); }
  else { /* גיבוי: אם הספירה במסד נכשלה, כמו קודם (משיכת כל הכרטיסים) */
    const T = await all('auction_ticket?sale_id=eq.' + s.id + '&void=is.false&select=product_id,customer_id,order_id,pkg');
    T.forEach(t => { const x = P[t.product_id], o = oById.get(t.order_id); if (!o) return; paidT++; if (!x) return; x.tickets++; if (t.customer_id) x.buyers.add(t.customer_id); x[o.channel] = (x[o.channel] || 0) + 1; if (t.pkg) x.pkg++; else x.revenue += x.price; }); }
  const reps = {}; (R || []).forEach(r => { reps[r.id] = { ...r, amount: 0, orders: 0, tickets: 0 }; });
  const groups = {}, pk = {}, ch = {}, day = {}, cities = {}, pm = {}, pmRep = {}, inst = { orders: 0, amount: 0, first: 0 };
  /* תשלומים: בטלפון מתשובת ימות (מספר תשלומים, סכום לתשלום), באתר מעדכון נדרים (Tashloumim) */
  const instOf = o => { if (o.pcc) { const f = String(o.pcc).split('#'); return { n: +f[18] || 0, p: +f[19] || 0 }; } const n = +o.tash || 0; return { n, p: n ? r2((+o.amount + o.don) / n) : 0 }; };
  /* אמצעי תשלום: לפי סימון העסקה (txn) - קשר, אשראי בטלפון, נציג (מזומן / צ'ק / ...), ידני, תשלום מאוחר; השאר אשראי באתר */
  const payOf = o => { const x = String(o.txn || ''); if (/^YM-/.test(x)) return 'אשראי בטלפון'; if (/^rep:/.test(x) || o.cbr) return 'אצל נציג: ' + (o.cbm || x.split(':')[2] || 'מזומן'); if (/^manual:/.test(x)) return o.cbl ? 'תשלום מאוחר (סומן ידנית)' : 'ידני' + (o.cbm ? ': ' + o.cbm : ''); if (/^K-/.test(x)) return 'אשראי באתר (קהילות)'; return 'אשראי באתר'; };
  s.pkgs.forEach(k => { pk[k.id] = { id: k.id, name: k.name, kind: k.kind, sold: 0, amount: 0, leftTickets: 0, leftCredit: 0 }; });
  paid.forEach(o => {
    const n = (o.lines || []).reduce((t, L) => t + (+L.n || 0), 0);
    if (o.rep_id && reps[o.rep_id]) { const r = reps[o.rep_id]; r.amount += +o.amount; r.orders++; r.tickets += n; }
    { const ids = pkgIdsOf(o); ids.forEach(id => { if (pk[id]) { pk[id].sold++; pk[id].amount += +(s.pkgs.find(x => x.id === id) || {}).price || 0; } }); }
    if (pkgIdsOf(o).length === 1 && pk[o.pkg_id]) { const k = pk[o.pkg_id]; if (o.pkg_left) { k.leftTickets += +o.pkg_left.tickets || 0; k.leftCredit += +o.pkg_left.credit || 0; } }
    const chk = o.channel === 'kiosk' && o.kio ? 'kiosk:' + o.kio : o.channel; const c = ch[chk] = ch[chk] || { channel: chk, orders: 0, amount: 0 }; c.orders++; c.amount += +o.amount;
    { const m = payOf(o), M = pm[m] = pm[m] || { method: m, orders: 0, amount: 0 }; M.orders++; M.amount += +o.amount + o.don;
      if (/^אשראי/.test(m)) { const I = instOf(o); if (I.n > 1) { inst.orders++; inst.amount += +o.amount + o.don; inst.first += I.p || 0; } }
      if (/^אצל נציג/.test(m)) { const rr = reps[+o.cbr] || reps[o.center_id] || reps[o.rep_id] || {}, key = (rr.code || '') + '|' + m, Q = pmRep[key] = pmRep[key] || { code: rr.code || '', name: rr.name || '', method: m.replace('אצל נציג: ', ''), orders: 0, amount: 0 }; Q.orders++; Q.amount += +o.amount + o.don; } }
    const d = DAYF.format(new Date(o.paid_at || o.created_at)); const D = day[d] = day[d] || { day: d, orders: 0, amount: 0 }; D.orders++; D.amount += +o.amount;
    const ci = city.get(o.customer_id) || 'לא ידוע'; const Ci = cities[ci] = cities[ci] || { city: ci, orders: 0, amount: 0, buyers: new Set() }; Ci.orders++; Ci.amount += +o.amount; if (o.customer_id) Ci.buyers.add(o.customer_id);
  });
  Object.values(reps).forEach(r => { const g = r.grp || 'ללא קבוצה'; const G = groups[g] = groups[g] || { grp: g, amount: 0, orders: 0, reps: 0, goal: 0 }; G.amount += r.amount; G.orders += r.orders; G.reps++; G.goal += +r.goal || 0; });
  /* הכנסות לפי נציג: כל הזמנה נזקפת למתרים שלה (rep_id) וגם למוקד שרשם אותה (center_id / byRep), כל אחד פעם אחת. כולל תרומות */
  const inc = {}; (R || []).forEach(r => { inc[r.id] = { code: r.code, name: r.name || '', kind: r.kind || '', total: 0, don: 0, orders: 0, tickets: 0, asRep: 0, forOthers: 0, web: 0, phone: 0, cash: 0, check: 0, transfer: 0, card: 0, other: 0 }; });
  paid.forEach(o => {
    const ids = [...new Set([o.rep_id, o.center_id, +o.cbr || null].filter(x => x && inc[x]))]; if (!ids.length) return;
    const amt = +o.amount + o.don, n = (o.lines || []).reduce((t, L) => t + (+L.n || 0), 0), m = payOf(o);
    const ph = o.channel === 'phone' || /^YM-/.test(String(o.txn || '')) || /בטלפון/.test(o.cbn || '');
    const pk2 = /אשראי/.test(m) ? 'card' : /מזומן/.test(m) ? 'cash' : /צ'ק/.test(m) ? 'check' : /העברה/.test(m) ? 'transfer' : 'other';
    ids.forEach(id => { const x = inc[id]; x.total += amt; x.don += o.don; x.orders++; x.tickets += n; if (id === o.rep_id) x.asRep += amt; else x.forOthers += amt; x[ph ? 'phone' : 'web'] += amt; x[pk2] += amt; });
  });
  const noRep = paid.filter(o => !o.rep_id);
  const fix = o => { Object.keys(o).forEach(k => { if (typeof o[k] === 'number') o[k] = r2(o[k]); }); return o; };
  return {
    totals: { amount: sum(paid), don: r2(paid.reduce((t, o) => t + o.don, 0)), orders: paid.length, tickets: paidT, buyers: new Set(paid.map(o => o.customer_id).filter(Boolean)).size, pending: O.filter(o => o.status === 'pending').length, failed: O.filter(o => /failed|underpaid/.test(o.status)).length, refunded: O.filter(o => o.status === 'refunded').length, goal: cfgOf(s).goal, noRep: { orders: noRep.length, amount: sum(noRep) } },
    products: Object.values(P).map(x => fix({ ...x, buyers: typeof x.buyers === 'number' ? x.buyers : x.buyers.size })),
    reps: Object.values(reps).map(fix).sort((a, b) => b.amount - a.amount),
    groups: Object.values(groups).map(fix).sort((a, b) => b.amount - a.amount),
    pkgs: Object.values(pk).map(fix), channels: Object.values(ch).map(fix),
    pay: Object.values(pm).map(fix).sort((a, b) => b.amount - a.amount), inst: fix(inst), payReps: Object.values(pmRep).map(fix).sort((a, b) => b.amount - a.amount),
    repIncome: Object.values(inc).map(fix).sort((a, b) => b.total - a.total || String(a.code).localeCompare(String(b.code), undefined, { numeric: true })),
    days: Object.values(day).map(fix).sort((a, b) => a.day < b.day ? -1 : 1),
    cities: Object.values(cities).map(x => fix({ ...x, buyers: x.buyers.size })).sort((a, b) => b.amount - a.amount)
  };
}


/* ===== קישורי צפייה פרטיים: רשימת הרכישות (כולל שם וטלפון) בדף ההתקדמות, בלי גישה לניהול. אפשר לבטל כל קישור, ואפשר קוד */
const vHash = (sid, pin) => crypto.createHash('sha256').update('auv:' + sid + ':' + pin).digest('hex');
const payMethod = o => { const x = String(o.txn || ''), cb = o.callback || {}; if (/^YM-/.test(x)) return 'אשראי בטלפון'; if (/^rep:/.test(x) || cb.byRep) return 'אצל נציג: ' + (cb.method || x.split(':')[2] || 'מזומן'); if (/^manual:/.test(x)) return cb.later ? 'תשלום מאוחר' : 'ידני' + (cb.method ? ': ' + cb.method : ''); if (/^K-/.test(x)) return 'אשראי באתר (קהילות)'; return o.status === 'paid' ? 'אשראי באתר' : ''; };
const instOfO = o => { const cb = o.callback || {}, pc = (cb.phonecc || {}).all; if (pc) { const f = String(pc).split('#'); return { n: +f[18] || 0, p: +f[19] || 0 }; } const n = +cb.Tashloumim || 0; return { n, p: n ? r2(+o.amount / n) : 0 }; };
async function viewAuth(s, b) {
  const tok = String(b.v || ''); if (!/^[A-Za-z0-9_-]{20,40}$/.test(tok)) return { st: 404, e: { error: 'nolink' } };
  const L = await db('auction_view?tok=eq.' + tok + '&sale_id=eq.' + s.id + '&select=*&limit=1'), v = L && L[0]; if (!v) return { st: 404, e: { error: 'nolink', message: 'הקישור לא תקף או שבוטל' } };
  if (v.pin_hash) {
    if (v.lock_until && Date.parse(v.lock_until) > Date.now()) return { st: 429, e: { error: 'locked', message: 'יותר מדי ניסיונות. נסו שוב בעוד רבע שעה' } };
    const pin = String(b.pin || '').replace(/\D/g, ''); if (!pin) return { st: 401, e: { error: 'pin' } };
    if (vHash(s.id, pin) !== v.pin_hash) { const f = (+v.fails || 0) + 1; await db('auction_view?id=eq.' + v.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(f >= 5 ? { fails: 0, lock_until: new Date(Date.now() + 15 * 60000).toISOString() } : { fails: f }) }).catch(() => {});
      return { st: 401, e: { error: 'badpin', message: f >= 5 ? 'יותר מדי ניסיונות. נסו שוב בעוד רבע שעה' : 'קוד שגוי' } }; }
  }
  db('auction_view?id=eq.' + v.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ fails: 0, last_at: new Date().toISOString() }) }).catch(() => {});
  return { v };
}
async function viewData(s) {
  const [O, CU, RP, R] = await Promise.all([all('auction_order?sale_id=eq.' + s.id + '&select=id,created_at,paid_at,status,channel,name,phone,email,amount,don,lines,pkg_id,pkgs,customer_id,rep_id,txn,answers,callback&order=created_at.desc'),
    all('auction_customer?sale_id=eq.' + s.id + '&select=id,city,addr'), db('auction_rep?sale_id=eq.' + s.id + '&select=id,code,name&limit=3000'), report(s)]);
  const cu = new Map(CU.map(c => [c.id, c])), rp = new Map((RP || []).map(r => [r.id, r]));
  const bon = o => String((o.answers || {}).bonus || '');
  const orders = O.map(o => { const c = cu.get(o.customer_id) || {}, a = o.answers || {}, r = rp.get(o.rep_id), I = instOfO(o), cb = o.callback || {};
    return { id: o.id, no: o.id.slice(2, 10), at: o.paid_at || o.created_at, status: o.status, channel: o.channel, kiosk: a.kiosk || '', name: o.name || c.name || '', phone: o.phone || c.phone || '', phone2: a.phone2 || '', email: o.email || '', city: c.city || a.city || '', addr: c.addr || a.addr || '', nedName: a.nedName || '',
      amount: +o.amount || 0, don: +o.don || 0, pkg: o.pkg_id || null, pkgs: pkgIdsOf(o), bonus: bon(o), lines: (o.lines || []).map(L => ({ p: L.p, n: +L.n || 0, pkg: +L.pkg || 0, bonus: +L.bonus || 0 })),
      rep: r ? { code: r.code, name: r.name || '' } : null, pay: payMethod(o), inst: I.n > 1 ? I : null, conf: cb.ConfirmationNumber || cb.Confirmation || '', note: cb.note || '' }; });
  return { orders, products: s.products.map(p => ({ id: p.id, num: p.num, name: p.name, price: +p.price })), pkgs: s.pkgs.map(k => ({ id: k.id, name: k.name, price: +k.price, kind: k.kind })),
    stats: { products: R.products.map(p => ({ id: p.id, tickets: p.tickets, pkg: p.pkg, buyers: p.buyers, revenue: p.revenue })), pkgs: R.pkgs.map(k => ({ id: k.id, sold: k.sold, amount: k.amount })), totals: R.totals } };
}

/* ===== הגרלה ===== */
/* הזוכה בהגרלת המאה מקבל hundredN כרטיסים בכל מוצר פעיל, חוץ מהגרלת המאה עצמה וממוצרים שהוחרגו בניהול (hundredX, מספרי מוצרים).
   נרשם כהזמנה בסכום 0 שמסומנת כשולמה, כך שהכרטיסים מקבלים מספרים סידוריים, נשלחים לזוכה במייל ומשתתפים בהגרלות */
async function hundredGrant(s, row, W1, u) {
  const k = cleanCine((s.cfg || {}).cine), N = k.hundredN || 1, X = new Set(String(k.hundredX || '').split(/[\s,]+/).filter(Boolean));
  const P = s.products.filter(p => p.active !== false && p.id !== row.product_id && !X.has(String(p.num)));
  if (!P.length || !row.customer_id) return;
  const ex = await db('auction_order?sale_id=eq.' + s.id + '&txn=eq.' + enc('hundred:' + row.serial) + '&select=id&limit=1').catch(() => []); if (ex && ex.length) return;
  const id = newId(), lines = P.map(p => ({ p: String(p.id), n: N, pkg: 0 }));
  await db('auction_order', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ id, sale_id: s.id, customer_id: row.customer_id, channel: 'manual', items: P.map(p => ({ p: p.id, n: N })), lines, amount: 0, don: 0, status: 'pending', name: W1.name || null, phone: W1.phone || null, email: W1.email || null }) });
  await markPaid(id, { txn: 'hundred:' + row.serial, callback: { manual: true, hundred: true, by: u.email, note: 'זכייה בהגרלת המאה, כרטיס ' + row.serial } });
}
async function doDraw(s, u, b) {
  const p = s.products.find(x => String(x.id) === String(b.product)); if (!p) return { status: 404, error: 'product' };
  if (isOpen(s)) return { status: 409, error: 'open', message: 'קודם סוגרים את המכירה, כדי שרשימת הכרטיסים תינעל' };
  const kind = b.kind === 'reserve' ? 'reserve' : 'win';
  const W = await db('auction_draw?product_id=eq.' + p.id + '&select=*&order=id.asc&limit=500') || [];
  const wins = W.filter(w => w.kind === 'win'), res = W.filter(w => w.kind === 'reserve'), draws = +p.draws || 1, rf = +((p.cfg || {}).reserves) || 0;
  if (kind === 'win' && wins.length >= draws) return { status: 409, error: 'done', message: 'כל ההגרלות במוצר הזה כבר בוצעו' };
  if (kind === 'reserve' && rf && res.length >= rf) return { status: 409, error: 'done', message: 'כל הזוכים החלופיים כבר הוגרלו' };
  const HP = hpOf(s);
  if (HP && p.id !== HP) { const HW = await db('auction_draw?product_id=eq.' + HP + '&kind=eq.win&select=id&limit=1').catch(() => []); if (!(HW && HW.length)) return { status: 409, error: 'hundred', message: 'קודם מגרילים את הגרלת המאה, כי הזוכה בה מקבל כרטיסים בכל שאר ההגרלות' }; }
  const T = await all('auction_ticket?product_id=eq.' + p.id + '&void=is.false&select=id,serial,customer_id&order=serial.asc');
  const E = C.eligible(T, W, !!(p.cfg || {}).repeatWin);
  const d = C.draw(E.map(t => t.serial), 3); if (!d) return { status: 409, error: 'empty', message: 'אין כרטיסים שמשתתפים בהגרלה הזאת' };
  const t = E.find(x => x.serial === d.serial);
  const row = { sale_id: s.id, product_id: p.id, round: kind === 'win' ? wins.length + 1 : res.length + 1, kind, ticket_id: t.id, serial: t.serial, customer_id: t.customer_id, pool: d.pool, pool_hash: d.hash, shuffles: d.shuffles, by_email: u.email };
  try { await db('auction_draw', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(row) }); }
  catch (e) { if (/duplicate|23505/.test(e.message)) return { status: 409, error: 'race', message: 'ההגרלה הזאת כבר בוצעה עכשיו ממקום אחר. רעננו את הדף' }; throw e; }
  if (kind === 'win' && cfgOf(s).live.on) { livePubBg(s); livePubBg(s, ROLL + 400); } /* הצפייה החיה: עכשיו (ערבוב) ואחרי הערבוב (הזוכה) */
  const W1 = await withWho(s, [row]).then(L => L[0]);
  if (HP && p.id === HP && kind === 'win') { try { await hundredGrant(s, row, W1, u); } catch (e) { console.error('auction hundred', e.message); notify(s, 'הגרלת המאה: הוספת הכרטיסים לזוכה נכשלה', '<p>' + require('./_mail').escH(e.message) + '</p>').catch(() => {}); } }
  notify(s, 'הגרלה בוצעה: ' + p.num + ' ' + p.name, '<p>' + (kind === 'win' ? 'זוכה בהגרלה ' + row.round + ' מתוך ' + draws : 'זוכה חלופי ' + row.round) + ': כרטיס <b>' + row.serial + '</b> · ' + require('./_mail').escH(W1.name || W1.phone || '') + (W1.city ? ' · ' + require('./_mail').escH(W1.city) : '') + '</p><p style="font-size:13px;color:#666">' + d.pool + ' כרטיסים השתתפו · 3 ערבובים · בוצע על ידי ' + u.email + '</p>').catch(() => {});
  return { status: 200, draw: W1, roll: ROLL, now: Date.now(), pool: E.map(t => t.serial) };
}
/* ===== הגרלות נוספות (חידה, מבצעים): משתתפים לפי טווח מספרים או רשימה מודבקת (עם שם ופרטים), בלי קשר לכרטיסים של המכירה =====
   auction_xdraw: ההגרלה (שם, פרס, פרס לכל מקום, טווח או רשימה, מספרים מוחרגים, כמה זוכים, norep: מי שזכה לא משתתף בהגרלות נוספות אחרות, live: בצפייה החיה).
   auction_xent: המשתתפים ברשימה (הפענוח של הטקסט במסד, auction_xload). auction_xwin: הזוכים (קבוע, תיעוד מלא).
   הגרלה מרשימה במסד (auction_xpick, אקראיות חזקה), מטווח כאן (crypto). הכל קל, לפי מגבלות Cloudflare */
const XMAX = 1e15;
function xRanges(t) { /* "1200-1210, 1374" -> [[1200,1210],[1374,1374]] ממוזגים */
  const R = []; String(t || '').replace(/(\d{1,15})\s*(?:-|–|עד)\s*(\d{1,15})|(\d{1,15})/g, (m, a, b, c) => { const lo = +(a || c), hi = +(b || c); if (lo <= XMAX && hi <= XMAX) R.push([Math.min(lo, hi), Math.max(lo, hi)]); return m; });
  R.sort((x, y) => x[0] - y[0]); const M = []; for (const r of R) { const l = M[M.length - 1]; if (l && r[0] <= l[1] + 1) l[1] = Math.max(l[1], r[1]); else M.push(r.slice()); } return M.slice(0, 2000);
}
/* הטווחים של הגרלה במצב טווח: כמה טווחים (rng), או טווח אחד (r_from..r_to) בהגרלות הישנות */
const xRng = x => { const L = Array.isArray(x.rng) && x.rng.length ? x.rng : [[+x.r_from, +x.r_to]]; return L.map(r => [+r[0], +r[1]]).filter(r => r[1] >= r[0] && isFinite(r[0])); };
const xSize = L => L.reduce((t, r) => t + r[1] - r[0] + 1, 0);
const xAt = (L, i) => { for (const r of L) { const n = r[1] - r[0] + 1; if (i < n) return r[0] + i; i -= n; } return null; }; /* המספר ה-i בכל הטווחים יחד */
const xIn = (R, n) => { let lo = 0, hi = R.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1; if (n < R[m][0]) hi = m - 1; else if (n > R[m][1]) lo = m + 1; else return true; } return false; };
async function xWinsOf(s, x) { /* המספרים שאסור להגריל שוב: זוכי ההגרלה הזאת, ואם norep גם של שאר ההגרלות הנוספות */
  return ((await db('auction_xwin?sale_id=eq.' + s.id + (x.norep ? '' : '&xdraw_id=eq.' + x.id) + '&select=num,xdraw_id&limit=5000').catch(() => [])) || []).map(w => +w.num);
}
const xMerge = A => { const L = A.map(r => [+r[0], +r[1]]).sort((a, b) => a[0] - b[0]), M = []; for (const r of L) { const l = M[M.length - 1]; if (l && r[0] <= l[1] + 1) l[1] = Math.max(l[1], r[1]); else M.push(r.slice()); } return M; };
/* חלק הרשימה (auction_xent): ספירה או בחירה אקראית, בלי המספרים שבטווחי ההחרגה R */
async function xList(x, R, cnt) { const r = await db('rpc/auction_xpick', { method: 'POST', body: JSON.stringify({ p_x: x.id, p_lo: R.map(r => r[0]), p_hi: R.map(r => r[1]), p_norep: !!x.norep, p_cnt: !!cnt }) }); return Array.isArray(r) ? r[0] : r; }
/* חלק הטווחים: כמה מספרים, וכמה עוד משתתפים (בלי מוחרגים וזוכים קודמים) */
async function xRangeStat(s, x, R) {
  const L = xRng(x), tot = xSize(L); if (!tot) return { total: 0, pool: 0 };
  let ex = 0; for (const [f, t] of L) for (const [a, b] of R) { const lo = Math.max(a, f), hi = Math.min(b, t); if (hi >= lo) ex += hi - lo + 1; }
  const W = new Set((await xWinsOf(s, x)).filter(n => xIn(L, n) && !xIn(R, n)));
  return { total: tot, pool: Math.max(0, tot - ex - W.size) };
}
async function xStat(s, x) {
  const R = xRanges(x.excl);
  if (x.mode === 'list') { const v = await xList(x, R, true).catch(() => null); return { total: +(v && v.total) || 0, pool: +(v && v.pool) || 0 }; }
  const rs = await xRangeStat(s, x, R); if (x.mode !== 'both') return rs;
  /* טווחים ורשימה: מספר מהרשימה שנמצא גם בטווח נספר פעם אחת (בצד הטווחים) */
  const v = await xList(x, xMerge([...R, ...xRng(x)]), true).catch(() => null), lt = +(v && v.total) || 0; /* total ברשימה: כל המספרים שהודבקו */
  return { total: rs.total + lt, pool: rs.pool + (+(v && v.pool) || 0), rng: rs.total, list: lt };
}
async function xPickRange(s, x, R) {
  const G = xRng(x), size = xSize(G); if (!(size > 0)) return null; /* כל מספר בכל הטווחים: סיכוי שווה */
  const W = new Set(await xWinsOf(s, x)), ok = n => !xIn(R, n) && !W.has(n), rnd = () => xAt(G, size <= 281474976710655 ? crypto.randomInt(0, size) : Math.floor(Math.random() * size));
  for (let i = 0; i < 3000; i++) { const n = rnd(); if (ok(n)) return { num: n, name: '', info: '', pool: null }; }
  if (size > 300000) return null; /* כמעט הכל מוחרג בטווח ענק: לא מגרילים */
  const L = []; for (const [f, t] of G) for (let n = f; n <= t; n++) if (ok(n)) L.push(n); return L.length ? { num: L[crypto.randomInt(0, L.length)], name: '', info: '', pool: L.length } : null;
}
async function xPick(s, x) {
  const R = xRanges(x.excl), fromList = async RR => { const v = await xList(x, RR, false); return v && v.num != null ? { num: +v.num, name: v.name || '', info: v.info || '', pool: +v.pool || 0 } : null; };
  if (x.mode === 'list') return fromList(R);
  if (x.mode !== 'both') return xPickRange(s, x, R);
  /* טווחים ורשימה: בוחרים צד לפי מספר המשתתפים שנותרו בכל צד, כך שלכל מספר יש אותו סיכוי */
  const RL = xMerge([...R, ...xRng(x)]), [rs, lv] = await Promise.all([xRangeStat(s, x, R), xList(x, RL, true)]), lp = +(lv && lv.pool) || 0;
  if (!(rs.pool + lp)) return null;
  return crypto.randomInt(0, rs.pool + lp) < rs.pool ? xPickRange(s, x, R) : fromList(RL);
}
/* ===== מצב ההגרלה החיה (לדף הצפייה): אותו מצב לכל הצופים, ולכן נשמר בזיכרון לשנייה וחצי ומתפרסם גם כקובץ ב-R2 ===== */
const LIVEC = new Map();
async function liveData(s, now) {
  const c = cfgOf(s);
  const W0 = (await db('auction_draw?sale_id=eq.' + s.id + "&kind=eq.win&select=id,product_id,round,serial,customer_id,ticket_id,created_at&order=created_at.desc&limit=400").catch(() => [])) || [];
  const pm = new Map(s.products.map(p => [p.id, p]));
  const rolling = W0.filter(w => Date.parse(w.created_at) + ROLL > now)[0] || null, shown = W0.filter(w => Date.parse(w.created_at) + ROLL <= now);
  const PW = await pubWho(s, shown.slice(0, 60), c.winNames || c.live.names, c.winCity);
  /* רשימת מספרי הכרטיסים שהשתתפו בהגרלה שמתנהלת עכשיו (מספרים בלבד, בלי שמות), לאנימציית הקופסה. נשמר בזיכרון לפי מזהה ההגרלה */
  let rpool = null;
  if (rolling) {
    const ck = 'rp' + rolling.id; let hit = RPOOL.get(ck);
    if (!hit) {
      const pr = pm.get(rolling.product_id) || {};
      const [T, PW] = await Promise.all([all('auction_ticket?product_id=eq.' + rolling.product_id + '&void=is.false&select=id,serial,customer_id&order=serial.asc'), db('auction_draw?product_id=eq.' + rolling.product_id + '&select=*&order=id.asc&limit=500').catch(() => [])]);
      const prior = (PW || []).filter(w => w.id < rolling.id), E = C.eligible(T || [], prior, !!(pr.cfg || {}).repeatWin).map(t => t.serial);
      hit = { n: E.length, pool: E.length > 400 ? E.slice().sort(() => Math.random() - .5).slice(0, 400) : E };
      if (RPOOL.size > 20) RPOOL.clear(); RPOOL.set(ck, hit);
    }
    rpool = hit;
  }
  const cnt = {}; shown.forEach(w => { cnt[w.product_id] = (cnt[w.product_id] || 0) + 1; });
  const pv = id => { const p = pm.get(id) || {}; return { num: p.num, name: p.name || '', img: p.img || '', draws: +p.draws || 1 }; };
  /* sv: זמן השינוי האחרון במצב (הגרלה שהתחילה או זוכה שנחשף). הדף משווה אותו בין הקובץ לשרת, כדי לא לחזור למצב ישן */
  let sv = W0.reduce((m, w) => { const t = Date.parse(w.created_at); return Math.max(m, t + ROLL <= now ? t + ROLL : t); }, 0);
  /* הגרלות נוספות שסומנו "בצפייה החיה": מוצגות כמו הגרלה רגילה (שם ההגרלה במקום מוצר, הפרס, ומספר האישור במקום מספר הכרטיס). בלי שם הזוכה */
  const XD = (await db('auction_xdraw?sale_id=eq.' + s.id + '&live=is.true&select=id,name,prize,prizes,mode,r_from,r_to,rng&limit=50').catch(() => [])) || [];
  let xres = [], xroll = null;
  if (XD.length) {
    const xm = new Map(XD.map(x => [x.id, x])), XW = ((await db('auction_xwin?sale_id=eq.' + s.id + '&select=id,xdraw_id,place,num,created_at&order=created_at.desc&limit=60').catch(() => [])) || []).filter(w => xm.has(w.xdraw_id));
    const xp = w => { const x = xm.get(w.xdraw_id); return { num: x.name, name: (x.prizes || [])[w.place - 1] || x.prize, img: '', draws: 1 }; };
    XW.forEach(w => { const t = Date.parse(w.created_at); sv = Math.max(sv, t + ROLL <= now ? t + ROLL : t); });
    xres = XW.filter(w => Date.parse(w.created_at) + ROLL <= now).map(w => ({ id: 'x' + w.id, product: xp(w), round: w.place, serial: +w.num, name: '', city: '', at: Date.parse(w.created_at) }));
    const xr = XW.filter(w => Date.parse(w.created_at) + ROLL > now)[0];
    if (xr && !rolling) { const x = xm.get(xr.xdraw_id); let pool = [];
      if (x.mode !== 'list') { const G = xRng(x), n = xSize(G); for (let i = 0; i < Math.min(60, n); i++) pool.push(xAt(G, Math.floor(Math.random() * n))); }
      if (x.mode !== 'range') pool = pool.concat( (((await db('auction_xent?xdraw_id=eq.' + x.id + '&select=num&limit=60').catch(() => [])) || []).map(e => +e.num))); pool.sort(() => Math.random() - .5); pool = pool.slice(0, 60);
      xroll = { pool, n: pool.length, id: 'x' + xr.id, product: xp(xr), round: xr.place, at: Date.parse(xr.created_at), revealAt: Date.parse(xr.created_at) + ROLL }; }
  }
  return { sv, title: c.title, logo: c.logo, color: c.color, conf: c.live.conf, box: c.live.box, audio: c.live.audio || '', camDefault: !!(c.cine && c.cine.on && !c.cine.cam), now, roll: ROLL, open: isOpen(s),
    rolling: !rolling && xroll ? xroll : rolling ? { pool: rpool ? rpool.pool : [], n: rpool ? rpool.n : 0, id: rolling.id, product: pv(rolling.product_id), round: rolling.round, at: Date.parse(rolling.created_at), revealAt: Date.parse(rolling.created_at) + ROLL } : null,
    results: shown.slice(0, 60).map(w => ({ id: w.id, product: pv(w.product_id), round: w.round, serial: w.serial, ...(PW.get(w.id) || { name: '', city: '' }), at: Date.parse(w.created_at) })).concat(xres).sort((a, b) => b.at - a.at).slice(0, 60),
    products: drawSort(s, s.products.filter(p => p.active !== false)).map(p => ({ ...pv(p.id), done: cnt[p.id] || 0 })) };
}
/* פרסום המצב כקובץ ב-R2 (live/<מכירה>.js בדלי המדיה הציבורי): הצופים קוראים אותו ישירות, בלי בקשה לשרת, כך שמספר הצופים לא נספר במכסת הבקשות.
   הקובץ נכתב כשמגרילים (בלי הזוכה: הוא מתגלה רק בסוף הערבוב) ושוב אחרי הערבוב (עם הזוכה), וגם כשמשנים הגדרות. בלי R2 מוגדר: לא עושה כלום */
async function livePub(s) {
  const R2 = require('./_r2'), M = R2.media(); if (!M) return false;
  const c = cfgOf(s), now = Date.now(), d = c.live.on ? await liveData(s, now) : { off: true };
  LIVEC.delete(s.id);
  const r = await fetch(R2.presign('PUT', 'live/' + s.slug + '.js', 300, null, M), { method: 'PUT', body: '__mlLive(' + JSON.stringify({ ...d, w: now }) + ');', headers: { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=2' } });
  if (!r.ok) console.error('live pub', s.slug, r.status);
  return r.ok;
}
/* ברקע (אחרי שהתשובה נשלחה); delay: לחכות קודם (לסוף הערבוב) */
function livePubBg(s, delay) { const p = (async () => { if (delay) await new Promise(r => setTimeout(r, delay)); const s2 = delay ? (await load(s.slug, true).catch(() => null)) || s : s; await livePub(s2); })().catch(e => console.error('live pub', e.message)); if (globalThis.__waitUntil) globalThis.__waitUntil(p); return p; }
async function withWho(s, rows) {
  const cids = [...new Set(rows.map(r => r.customer_id).filter(Boolean))], tids = rows.map(r => r.ticket_id);
  const [CU, TK] = await Promise.all([cids.length ? db('auction_customer?id=in.(' + cids.join(',') + ')&select=id,name,city,phone,email') : [], tids.length ? db('auction_ticket?id=in.(' + tids.join(',') + ')&select=id,order_id') : []]);
  const oids = [...new Set((TK || []).map(t => t.order_id))], O = await ordersIn(oids, 'id,channel,rep_id,name,phone,email,no');
  const rids = [...new Set((O || []).map(o => o.rep_id).filter(Boolean))], R = rids.length ? await db('auction_rep?id=in.(' + rids.join(',') + ')&select=id,name') : [];
  const cu = new Map((CU || []).map(c => [c.id, c])), tk = new Map((TK || []).map(t => [t.id, t])), oo = new Map((O || []).map(o => [o.id, o])), rr = new Map((R || []).map(r => [r.id, r]));
  return rows.map(r => { const c = cu.get(r.customer_id) || {}, o = oo.get((tk.get(r.ticket_id) || {}).order_id) || {}; return { ...r, name: String(o.name || '').replace(/\s+/g, ' ').trim() || c.name || '', city: c.city || '', phone: o.phone || c.phone || '', email: o.email || c.email || '', no: o.no || null, channel: o.channel || '', rep: (rr.get(o.rep_id) || {}).name || '' }; }); /* שם הזוכה מהרכישה עצמה */
}

/* ===== הכתובת ===== */
module.exports = async (req, res) => {
  const b = readBody(req), a = String(b.a || '');
  try {
    /* --- ציבורי --- */
    if (a === 'sale') {
      res.setHeader('Cache-Control', 'private, no-store');
      const T0 = Date.now(), Sp = site(); Sp.catch(() => {});
      const s = await load(b.s); if (!s || s.status === 'draft' && !b.preview) return json(res, 404, { error: 'no sale' });
      if (s.status === 'draft') { const u = await getUser(req); if (!u || (u.id !== s.user_id && !isAdmin(u))) return json(res, 404, { error: 'no sale' }); }
      const pk = String(s.slug).toLowerCase(), cacheable = !b.m && !b.preview && s.status !== 'draft', hit = cacheable && PUBC.get(pk);
      if (hit && Date.now() - hit.at < 30000) { res.setHeader('Server-Timing', 'cache;dur=' + (Date.now() - T0)); return json(res, 200, hit.v); }
      const T1 = Date.now();
      const c = cfgOf(s), S = await Sp;
      /* קופת ההתרמה כבדה (כמה שאילתות רצופות למסד): אם היא לא מחושבת כבר, הדף נשלח בלי לחכות לה, והדפדפן מבקש אותה בנפרד (a=givebox) */
      const gc = (s.cfg || {}).give, gHit = gc && gc.slug && GSUM.get(gc.slug), gFresh = gHit && Date.now() - gHit.at < 20000, gWant = gc && gc.on && gc.slug && giveOk(s, S);
      if (gWant && !gFresh) gsum(gc.slug).catch(() => {});
      const [rep, GV, XL] = await Promise.all([b.m ? repBy(s.id, b.m) : null, gWant && !gFresh ? { pending: true } : giveBox(s, S), crossLink(s, S)]);
      const OUT = { slug: s.slug, treasure: hasTz(s), cfg: { expIn: c.expIn, title: c.title, sub: c.sub, drawAt: c.drawAt, drawTime: c.drawTime, cd: c.cd, winners: c.winners, openAt: c.openAt, closeAt: c.closeAt, phoneLine: c.phoneLine, repWeb: c.repWeb, repAfterWeb: c.repAfterWeb, repSkip: c.repSkip, color: c.color, logo: c.logo, terms: c.terms, banner: c.banner, video: c.video, faq: c.faq, termsAgree: c.termsAgree, notice: c.notice && c.notice.on && c.notice.text.trim() ? { text: c.notice.text, mode: c.notice.mode } : '', look: c.look, style: c.style, txt: c.txt, wantMode: c.wantMode, wantList: c.wantList, prodSize: c.prodSize, scene: c.scene && c.scene.on ? c.scene : null, catalog: c.catalog && c.catalog.on && c.catalog.pages && c.catalog.pages.length ? c.catalog : null, detail: c.detail === true, logoSz: c.logoSz || 100, logoX: c.logoX || 0, logoPos: cleanPos(c.logoPos), logoSway: c.logoSway || 0, logoSwayT: c.logoSwayT || 6, noHead: c.noHead === true, loadFx: ['curtain', 'rings', 'text', 'off', 'logo'].includes(c.loadFx) ? c.loadFx : '', loadClr: /^(rose|#[0-9a-f]{6})$/.test(c.loadClr || '') ? c.loadClr : '', imgFit: c.imgFit === 'fill' ? 'fill' : '', descHide: c.descHide === true, prodBg: c.prodBg && (c.prodBg.preset || c.prodBg.img) ? cleanProdBg(c.prodBg) : null, lockIn: c.lockIn && c.lockIn.on ? cleanLockIn(c.lockIn) : null, cine: c.cine && (c.cine.on || c.cine.prods) ? cleanCine(c.cine) : null, cartBtn: c.cartBtn === true, tb: c.tb || null /* cfgOf כבר מחזיר את הבונוס מעובד (או null כשכבוי) */, fullW: c.fullW === true, bnFull: c.bnFull === true, noShelf: c.noShelf === true, imgNat: c.imgNat === true, noStrip: c.noStrip === true, intro: c.intro && c.intro.on ? c.intro : null, journey: c.journey && c.journey.on ? c.journey : null, bannerMode: c.bannerMode === 'bg' ? 'bg' : '', vidMode: ['loop', 'bg'].includes(c.vidMode) ? c.vidMode : '', progress: c.progress.on, org: PG.withPages(require('./_orgpages').pub((s.cfg || {}).org, { faq: c.faq, terms: c.terms, cross: XL }), c.pages),
          notes: c.notes.filter(x => PG.noteLive(x, Date.now())).map(x => ({ id: x.id, text: x.text, tone: x.tone })), fields: c.fields, liveOn: c.live.on, },
        embed: { mode: S.embedAllow, sites: S.embedSites }, give: GV, open: isOpen(s), status: s.status, products: s.products.filter(p => p.active !== false).map(pubProd), pkgs: s.pkgs.filter(pkgLive).map(pubPkg), rep: rep ? { name: rep.name || '', code: rep.code } : null, pay: PAY.provs(s, S).length > 0, payVia: PAY.provs(s, S)[0] || '', later: cfgOf(s).allowUnpaid };
      res.setHeader('Server-Timing', 'load;dur=' + (T1 - T0) + ', rest;dur=' + (Date.now() - T1));
      if (cacheable) { PUBC.set(pk, { at: Date.now(), v: OUT }); if (PUBC.size > 100) PUBC.delete(PUBC.keys().next().value); }
      return json(res, 200, OUT);
    }
    if (a === 'givebox') {
      res.setHeader('Cache-Control', 'private, no-store');
      const s = await load(b.s); if (!s || s.status === 'draft') return json(res, 404, { error: 'no sale' });
      return json(res, 200, { give: await giveBox(s, await site()) });
    }
    if (a === 'quote') { const s = await load(b.s); if (!s) return json(res, 404, { error: 'no sale' }); const ids = (Array.isArray(b.pkgs) && b.pkgs.length ? b.pkgs : b.pkg ? [b.pkg] : []).map(String), K = ids.map(id => s.pkgs.find(k => String(k.id) === id && pkgLive(k))).filter(Boolean); return json(res, 200, C.price(s.products, K.length > 1 ? K : K[0] || null, b.items, b.bpick)); }
    if (a === 'checkout') {
      if (req.method !== 'POST') return json(res, 405, {});
      const s = await load(b.s, true); if (!s) return json(res, 404, { error: 'no sale' });
      if (await require('./_shabbat').closedNow(req, await require('./_lib').loadConfig())) return json(res, 423, { error: 'shabbat', message: 'האתר סגור בשבת ובחג' });
      if (!clean(b.name, 80) || !(phoneN(b.phone) || mailN(b.email))) return json(res, 400, { error: 'details', message: 'צריך שם, וטלפון או מייל' });
      const F0 = cfgOf(s).fields, pm = F0.phoneMail;
      if ((pm === 'phone' || pm === 'both') && !phoneN(b.phone)) return json(res, 400, { error: 'details', message: 'נא למלא טלפון תקין' });
      if ((pm === 'email' || pm === 'both') && !mailN(b.email)) return json(res, 400, { error: 'details', message: 'נא למלא מייל תקין' });
      const AN = PG.checkAnswers(F0, b); if (AN.error) return json(res, 400, AN); b.fx = AN.answers;
      { const c0 = cfgOf(s); if (c0.terms && c0.termsAgree && !b.agree) return json(res, 400, { error: 'agree', message: 'צריך לאשר את תקנון המכירה' }); }
      const S = await site(), later = !!b.later;
      if (later && !cfgOf(s).allowUnpaid) return json(res, 403, { error: 'later', message: 'במכירה הזאת אפשר להזמין רק עם תשלום' });
      if (!later && !PAY.provs(s, S).length) return json(res, 409, { error: 'pay', message: 'התשלום באתר עוד לא הוגדר במכירה הזאת' });
      /* הגיע דרך קישור של שגריר (מספר רכישה, או טלפון/מייל בקישורים ישנים): נשמר בהזמנה */{ const am = String(b.am || '').trim().slice(0, 60).replace(/[^\w@.+-]/g, ''); if (am) b.fx = Object.assign({}, b.fx, { amb: am }); }
      const r = await makeOrder(s, b, 'web', reqMeta(req)); if (r.error) return json(res, 400, r);
      /* הזמנה בלי תשלום: נשמרת כממתינה. הכרטיסים מקבלים מספרים רק אחרי שמנהל המכירה מסמן שולם */
      if (later) {
        await db('auction_order?id=eq.' + r.order.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ callback: { later: true } }) }).catch(() => {});
        notify(s, 'הזמנה בלי תשלום', '<p>' + require('./_mail').escH(r.order.name || '') + ' (' + require('./_mail').escH(r.order.phone || r.order.email || '') + ') הזמין ' + r.price.count + ' כרטיסים בסך ' + (+r.order.amount) + ' ₪, לתשלום מאוחר יותר. אחרי הגבייה מסמנים "שולם" בדף ההזמנות.</p>').catch(() => {});
        return json(res, 200, { id: r.order.id, amount: r.order.amount, count: r.price.count, later: true });
      }
      let tx = null; try { tx = await PAY.webTx(s, r.order, S, 'מכירה סינית: ' + cfgOf(s).title); }
      catch (e) { console.error('auction pay', e.message); return json(res, 502, { error: 'pay', message: 'לא הצלחנו לפתוח את דף התשלום: ' + String(e.message).slice(0, 120) }); }
      if (!tx) return json(res, 409, { error: 'pay', message: 'התשלום באתר עוד לא הוגדר במכירה הזאת' });
      return json(res, 200, { id: r.order.id, amount: r.order.amount, count: r.price.count, ...tx });
    }
    if (a === 'status') {
      const id = String(b.id || ''); if (!/^au[0-9a-f]{22}$/.test(id)) return json(res, 400, { error: 'id' });
      const L = await db('auction_order?id=eq.' + id + '&select=id,sale_id,status,amount,don,no,rep_id,gift:answers->>bonus&limit=1'); const o = L && L[0]; if (!o) return json(res, 404, { error: 'no order' });
      const S2 = await db('auction_sale?id=eq.' + o.sale_id + '&select=slug&limit=1'), s = S2 && S2[0] && await load(S2[0].slug);
      return json(res, 200, { status: o.status, amount: +o.amount, don: +o.don || 0, no: o.status === 'paid' ? o.no || null : null, rep: !!o.rep_id, gift: o.status === 'paid' ? String(o.gift || '').slice(0, 300) : '', giftNote: o.status === 'paid' && o.gift && s ? (cfgOf(s).giftNote || '') : '', tickets: o.status === 'paid' && s ? await ticketsOf(o, s) : [] });
    }
    /* בדיקת קוד נציג (או טלפון של נציג) בזמן ההקלדה: מחזיר רק את שם הנציג, כדי שהקונה יראה על שם מי הרכישה תירשם */
    /* סל שנשאר בדפדפן אחרי תשלום שהדף שלו נתקע: האם יש רכישה ששולמה (ב-7 הימים האחרונים) עם אותו טלפון או מייל ובדיוק אותם כרטיסים וחבילות. מחזיר רק כן/לא */
    if (a === 'cartPaid') {
      const s = await load(b.s); if (!s) return json(res, 404, { error: 'no sale' });
      const ph = phoneN(b.phone), em = mailN(b.email); if (!ph && !em) return json(res, 200, { paid: false });
      const key = (it, pk) => JSON.stringify([(Array.isArray(it) ? it : []).filter(x => x && +x.n > 0).map(x => String(x.p) + ':' + (+x.n)).sort(), (Array.isArray(pk) ? pk : []).map(String).sort()]);
      const want = key(b.items, b.pkgs); if (want === '[[],[]]') return json(res, 200, { paid: false });
      const since = new Date(Date.now() - 7 * 864e5).toISOString(), or = [ph ? 'phone.eq.' + ph : '', em ? 'email.eq.' + enc(em) : ''].filter(Boolean).join(',');
      const O = await db('auction_order?sale_id=eq.' + s.id + '&status=in.(paid,late)&created_at=gte.' + since + '&or=(' + or + ')&select=items,pkg_id,pkgs&order=created_at.desc&limit=20').catch(() => []);
      return json(res, 200, { paid: (O || []).some(o => key(o.items, o.pkgs && o.pkgs.length ? o.pkgs : o.pkg_id ? [o.pkg_id] : []) === want) });
    }
    if (a === 'repname') {
      const s = await load(b.s); if (!s) return json(res, 404, { error: 'no sale' });
      const r = await repBy(s.id, b.code); return json(res, r ? 200 : 404, r ? { name: r.name || '', code: r.code } : { error: 'rep' });
    }
    /* קוד נציג אחרי התשלום (cfg.repAfterWeb): רק להזמנה ששולמה, שאין לה נציג, ועד 3 שעות אחרי התשלום. נציג שכבר נרשם על ההזמנה לא מוחלף */
    if (a === 'setrep') {
      const id = String(b.id || ''); if (!/^au[0-9a-f]{22}$/.test(id)) return json(res, 400, { error: 'id' });
      const o = (await db('auction_order?id=eq.' + id + '&select=id,sale_id,status,rep_id,paid_at&limit=1').catch(() => []))[0];
      if (!o || o.status !== 'paid') return json(res, 404, { error: 'no order', message: 'ההזמנה לא נמצאה' });
      if (o.rep_id) return json(res, 409, { error: 'has rep', message: 'הרכישה כבר רשומה על שם נציג' });
      if (!o.paid_at || Date.now() - new Date(o.paid_at) > 3 * 3600e3) return json(res, 410, { error: 'late', message: 'אפשר להוסיף קוד נציג רק בשעות הראשונות אחרי התשלום' });
      const S2 = await db('auction_sale?id=eq.' + o.sale_id + '&select=slug&limit=1'), s = S2 && S2[0] && await load(S2[0].slug, true);
      if (!s || !cfgOf(s).repAfterWeb) return json(res, 403, { error: 'off' });
      const r = await repBy(s.id, b.code); if (!r) return json(res, 404, { error: 'rep', message: 'קוד הנציג לא נמצא' });
      await db('auction_order?id=eq.' + id + '&rep_id=is.null', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ rep_id: r.id, rep_src: 'after' }) });
      return json(res, 200, { ok: true, name: r.name || '' });
    }
    /* דף הפתיחה /auction (בלי כתובת מכירה) */
    if (a === 'home') { res.setHeader('Cache-Control', 'public, max-age=60'); const S = await site(); return json(res, 200, { canOpen: S.open, intro: S.intro, infoText: S.infoText }); }
    /* דפי הארגון: פנייה או הצטרפות לרשימה מדף המכירה */
    if (a === 'orgmsg') {
      if (req.method !== 'POST') return json(res, 405, {});
      const s = await load(b.s); if (!s || s.status === 'draft') return json(res, 404, { error: 'no sale' });
      const r = await require('./_orgpages').submit('auction', s, b, (sub, body) => notify(s, sub, body, (((s.cfg || {}).org || {}).contact || {}).mails || [])); /* פניות: לרשימה של צור קשר, ואם ריקה - למיילי העדכונים */ return json(res, r.status, r.status === 200 ? { ok: true, already: !!r.already } : { error: r.error, message: r.message });
    }
    /* בקשה לפתיחת מכירה (כשפתיחה עצמית סגורה): נשמרת לבעל האתר ונשלחת אליו במייל */
    if (a === 'request') {
      if (req.method !== 'POST') return json(res, 405, {});
      const x = { id: crypto.randomBytes(6).toString('hex'), org: clean(b.org, 120), name: clean(b.name, 80), phone: phoneN(b.phone) || clean(b.phone, 20), email: mailN(b.email), note: clean(b.note, 1500), kind: b.kind === 'info' ? 'info' : 'open', at: new Date().toISOString() };
      if (clean(b.website, 50)) return json(res, 200, { ok: true });
      if (!x.org || !x.name || !(x.email || x.phone)) return json(res, 400, { error: 'details', message: 'צריך שם ארגון, שם איש קשר, ומייל או טלפון' });
      const R0 = await loadSetting('auctionreq').catch(() => []), RL = (Array.isArray(R0) ? R0 : []).slice(-299);
      if (RL.filter(r => r.email && r.email === x.email && Date.now() - Date.parse(r.at) < 3600e3).length >= 3) return json(res, 429, { error: 'many', message: 'הבקשה כבר נשלחה' });
      RL.push(x); await saveSetting('auctionreq', RL);
      const to = admins()[0]; const { sendMail, frame, escH } = require('./_mail');
      if (to) await sendMail({ to, subject: (x.kind === 'info' ? 'בקשה לקבלת פרטים על מכירה סינית: ' : 'בקשה לפתיחת מכירה סינית: ') + x.org, html: frame({ title: x.kind === 'info' ? 'בקשה לקבלת פרטים' : 'בקשה לפתיחת מכירה', body: '<p><b>' + escH(x.org) + '</b></p><p>' + escH(x.name) + ' · ' + escH(x.phone || '') + ' · ' + escH(x.email || '') + '</p>' + (x.note ? '<p style="white-space:pre-line">' + escH(x.note) + '</p>' : ''), button: 'לבקשות', url: SITE() + '/auction-admin' }) }, 'auction').catch(() => {});
      return json(res, 200, { ok: true });
    }
    if (a === 'kcheck') {
      res.setHeader('Cache-Control', 'private, no-store');
      const s = await load(b.s); if (!s) return json(res, 404, { error: 'no sale' });
      const id = String(b.id || ''); if (!/^au[0-9a-f]{22}$/.test(id)) return json(res, 400, { error: 'id' });
      try { const r = await kesherPaid(s, id, b.tn); return json(res, r.status, r); } catch (e) { console.error('kcheck', e.message); return json(res, 502, { error: 'kesher', message: 'לא הצלחנו לבדוק את התשלום מול קשר. נסו שוב בעוד רגע' }); }
    }
    /* רשימת הזוכים לציבור: אות ראשונה של השם הפרטי, שם משפחה ועיר. בלי טלפון ומייל */
    /* צפייה חיה בהגרלות: ציבורי, רק כשמנהל המכירה הפעיל. תוצאה מוצגת רק אחרי שמסתיימת האנימציה (ROLL), כדי שלא תתגלה לפני שהמנהל חושף אותה. זוכים חלופיים לא מוצגים כאן */
    if (a === 'liveState') {
      res.setHeader('Cache-Control', 'private, no-store');
      const s = await load(b.s, false, 5000); if (!s || s.status === 'draft') return json(res, 404, { error: 'no sale' });
      const c = cfgOf(s);
      /* הדגמה: רק כותרת, עיצוב ומוצרים בסדר ההגרלות, בלי זוכים ובלי כרטיסים (עובד גם כשהצפייה החיה כבויה) */
      if (b.demo) return json(res, 200, { title: c.title, logo: c.logo, color: c.color, conf: c.live.conf, box: c.live.box, camDefault: !!(c.cine && c.cine.on && !c.cine.cam), roll: ROLL, rolling: null, results: [],
        products: drawSort(s, s.products.filter(p => p.active !== false)).map(p => ({ num: p.num, name: p.name || '', img: p.img || '', draws: +p.draws || 1, done: 0 })) });
      if (!c.live.on) return json(res, 404, { error: 'off' });
      const ck = s.id, hit = LIVEC.get(ck), now = Date.now();
      /* שמור עד 3.5 שניות, אבל לא אחרי רגע חשיפת הזוכה של ערבוב שבתוכו (שהזוכה לא יתעכב) */
      let d; if (hit && now < hit.exp) d = hit.d; else { d = await liveData(s, now); LIVEC.set(ck, { exp: Math.min(now + 3500, d.rolling ? d.rolling.revealAt : Infinity), d }); if (LIVEC.size > 50) LIVEC.delete(LIVEC.keys().next().value); }
      const M = require('./_r2').media();
      return json(res, 200, { ...d, now, pub: M ? M.url + '/live/' + s.slug + '.js' : '' });
    }
    if (a === 'winners') {
      const s = await load(b.s); if (!s) return json(res, 404, { error: 'no sale' });
      const c = cfgOf(s); if (!c.winners) return json(res, 404, { error: 'off' });
      const ap = (s.cfg || {}).altPub || {};
      const W0 = await db('auction_draw?sale_id=eq.' + s.id + "&select=id,kind,product_id,round,serial,customer_id,ticket_id,created_at&order=round.asc&limit=5000").catch(() => []) || [];
      /* זוכה חלופי שאושר מחליף את הזוכה בהגרלה שנבחרה. חלופי שלא אושר לא מתפרסם */
      const alt = {}; W0.filter(w => w.kind === 'reserve' && ap[w.id]).forEach(w => { alt[w.product_id + ':' + ap[w.id].r] = w; });
      const W = W0.filter(w => w.kind === 'win').map(w => { const x = alt[w.product_id + ':' + w.round]; return x ? { ...x, round: w.round, alt: true } : w; });
      if (!W.length) return json(res, 200, { title: c.title, logo: c.logo, products: [] });
      const PW = await pubWho(s, W, c.winNames, c.winCity);
      const by = {}; W.forEach(w => { (by[w.product_id] = by[w.product_id] || []).push({ round: w.round, serial: w.serial, alt: !!w.alt, ...(PW.get(w.id) || { name: '', city: '' }) }); });
      const products = s.products.filter(p => by[p.id]).sort((x, y) => x.num - y.num).map(p => ({ num: p.num, name: p.name, img: p.img || '', draws: +p.draws || 1, winners: by[p.id] }));
      return json(res, 200, { title: c.title, logo: c.logo, last: W.reduce((m, w) => w.created_at > m ? w.created_at : m, ''), products });
    }
    /* שורת "הכי מבוקשים" בראש הקטלוג (תצוגה קולנועית): לפי מספרי מוצרים שנבחרו בניהול, או לפי מספר הכרטיסים שנמכרו.
       מחזיר רק את המזהים לפי הסדר, בלי מספרים, כדי לא לחשוף נתוני מכירה */
    if (a === 'top') {
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=600');
      const s = await load(b.s); if (!s) return json(res, 404, { error: 'no sale' });
      const kc = cleanCine((s.cfg || {}).cine), t = kc.topT || 'הכי מבוקשים'; if (!kc.top) return json(res, 200, { ids: [], t });
      const act = s.products.filter(p => p.active !== false), nums = String(kc.topN || '').split(/[\s,]+/).filter(Boolean);
      let ids;
      if (nums.length) ids = nums.map(n => act.find(p => String(p.num) === n)).filter(Boolean).map(p => p.id).slice(0, 12);
      else { const C = TOPC.get(s.id); if (C && Date.now() - C.t < 600000) ids = C.ids; else {
        /* ספירה קלה: רק שורות ההזמנות ששולמו (לא כל הכרטיסים), כי הבקשה הזאת נשלחת מכל גולש */
        const O = await all('auction_order?sale_id=eq.' + s.id + '&status=eq.paid&select=lines'), cnt = {}, ok = new Set(act.map(p => p.id));
        O.forEach(o => (o.lines || []).forEach(L => { cnt[L.p] = (cnt[L.p] || 0) + (+L.n || 0); }));
        ids = Object.keys(cnt).map(Number).filter(id => ok.has(id) && cnt[id] > 0).sort((x, y) => cnt[y] - cnt[x]).slice(0, 8); TOPC.set(s.id, { t: Date.now(), ids }); } }
      return json(res, 200, { ids, t });
    }
    /* תור קבלות נדרים (מצב אוטומטי): מופעל פעם בשעה מ-GitHub Actions (ops.yml), עד 3 קבלות בכל פנייה (מגבלת 50 פניות של Cloudflare). לא חושף מידע */
    if (a === 'kiosk') { const s = await load(String(b.s || ''), true); if (!s) return json(res, 404, { error: 'nf', message: 'המכירה לא נמצאה' }); res.setHeader('Cache-Control', 'public, max-age=60'); return json(res, 200, kioskData(s)); }
    if (a === 'kioskQuote') { const s = await load(String(b.s || ''), true); if (!s) return json(res, 404, { ok: false, error: 'nf', message: 'המכירה לא נמצאה' }); res.setHeader('Cache-Control', 'no-store');
      if (!isOpen(s)) return json(res, 200, { ok: false, error: 'closed', message: 'המכירה סגורה כרגע' });
      const r = kioskQuote(s, apiPick(s, b), b.don); return json(res, 200, r.error ? { ok: false, error: r.error === 'empty' ? 'items' : r.error, message: r.message || 'לא נבחרו מוצרים' } : r); }
    if (a === 'kioskRep') { /* בדיקת קוד מתרים: רק השם, ורק לקוד מדויק */
      const s = await load(String(b.s || '')); if (!s) return json(res, 404, { ok: false, error: 'nf', message: 'המכירה לא נמצאה' });
      const code = String(b.code || b.rep || '').replace(/\D/g, '').slice(0, 8); const r = code ? /* קוד בלבד, לא טלפון */ await repBy(s.id, code).catch(() => null) : null;
      return json(res, 200, r && r.active !== false ? { ok: true, code: r.code, name: r.name || '' } : { ok: false, error: 'rep', message: 'קוד המתרים לא נמצא' });
    }
    if (a === 'kioskOrder') {
      if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'method' });
      const s = await load(String(b.s || ''), true); if (!s) return json(res, 404, { ok: false, error: 'nf', message: 'המכירה לא נמצאה' });
      const tid = String(b.txn || b.transactionId || '').trim(); if (!/^\d{1,15}$/.test(tid)) return json(res, 400, { ok: false, error: 'txn', message: 'חסר מספר עסקה של נדרים פלוס' });
      const name = clean(b.name, 80), phone = phoneN(b.phone), email = mailN(b.email);
      if (!name || (!phone && !email)) return json(res, 400, { ok: false, error: 'buyer', message: 'צריך שם מלא וטלפון או מייל' });
      const ip = String(req.headers['cf-connecting-ip'] || req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim();
      const r = await kioskProcess(s, { tid, pick: apiPick(s, b), buyer: { name, phone, email, kiosk: clean(b.device || b.kiosk, 60), rep: b.rep, gift: b.gift, don: b.don, city: b.city, addr: b.addr, fields: b.fields && typeof b.fields === 'object' ? b.fields : {} }, src: 'api', ip, raw: null, verify: true });
      const { st, ...out } = r; return json(res, st || 200, out);
    }
    if (a === 'kioskPull') { /* מתוזמן (ops.yml): משיכת טפסים מנדרים לכל המכירות שהגדירו טופס */
      const L = (await db("auction_sale?status=eq.open&cfg->kiosk->>tofes=not.is.null&select=slug&limit=10").catch(() => [])) || [], out = [];
      for (const x of L.slice(0, 4)) { const s = await load(x.slug, true); if (s) out.push({ s: x.slug, ...(await kioskPull(s, 15).catch(e => ({ error: e.message }))) }); }
      return json(res, 200, { ok: true, out });
    }
    if (a === 'kioskHook') {
      const ip = String(req.headers['cf-connecting-ip'] || req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim();
      if (!KIOSK_IPS.includes(ip)) { console.error('kioskHook ip', ip); return json(res, 403, { error: 'ip' }); }
      const F = kioskFields(b), slug = String(b.s || kGet(F, ['s', 'sale', 'מכירה']) || '');
      const s = await load(slug, true); if (!s) return json(res, 404, { error: 'nf' });
      const r = await kioskHook(s, b, ip); return json(res, r.st || 200, r);
    }
    if (a === 'achCron') {
      const L = (await db("auction_sale?cfg->pay->ach->>mode=eq.auto&select=slug&limit=20").catch(() => [])) || []; let done = 0;
      for (const x of L) { if (done >= 3) break; const s = await load(x.slug, true); if (!s) continue; const r = await achRun(s, 3 - done).catch(e => ({ err: e.message })); done += r.done || 0; }
      return json(res, 200, { ok: true, done });
    }
    if (a === 'progress') {
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=20');
      const s = await load(b.s); if (!s) return json(res, 404, { error: 'no sale' }); const c = cfgOf(s), g0 = (s.cfg || {}).give || {};
      /* קישור מלא: דף התקדמות אחד לשניהם. הסכום הוא מכירה + תרומות + הכפלה (הכנסה שנספרת בשני הקמפיינים מופיעה פעם אחת) */
      let J = null; const S0 = await site();
      if (g0.joint && g0.slug && giveOk(s, S0)) { try { const x = await require('./_give').summary(g0.slug); if (x && x.status !== 'draft') J = x; } catch (e) { } }
      const kcp = cleanCine((s.cfg || {}).cine), potPid = kcp.pot && kcp.potAmt ? kcp.potPid : 0, potAll = kcp.pot && kcp.potAmt && kcp.potAll;
      if (!c.progress.on && !J && !potPid && !potAll) return json(res, 403, { error: 'off' });
      const R = await reportC(s), top = (L, k) => L.filter(x => x[k] > 0).slice(0, 10);
      const jt = J ? { sale: r2(R.totals.amount), give: r2(J.raised), matched: r2(J.matched), total: r2(R.totals.amount + J.raised + J.matched), goal: (+c.goal || 0) + (+J.goal || 0), donors: J.donors, url: J.url, can: J.can, match: J.match } : null;
      const mon = c.progress.on ? !!c.progress.amount : true;
      /* חצי קופה: הסכום הוא רק מכרטיסי המוצר שהוגדר כחצי קופה (לא מכל המכירה), והזוכה מקבל מחצית ממנו */
      const pp = potPid && !potAll ? R.products.find(x => x.id === potPid) : null, pot = potAll ? { amount: Math.floor((R.totals.amount / 2) * 100) / 100, tickets: R.totals.tickets } : pp ? { amount: Math.floor(((pp.tickets || 0) * (+pp.price || 0) / 2) * 100) / 100, tickets: pp.tickets } /* כל כרטיס בחצי קופה, גם מחבילה, מכניס לקופה את מחירו המלא */ : null;
      if (!c.progress.on && !J) return json(res, 200, { pot, title: c.title, closeAt: c.closeAt, openAt: c.openAt, drawTime: c.drawTime, drawAt: c.drawAt, status: s.status });
      return json(res, 200, { pot, joint: jt && mon ? jt : null, title: c.title, closeAt: c.closeAt, openAt: c.openAt, drawTime: c.drawTime, drawAt: c.drawAt, cd: c.cd, status: s.status, goal: c.progress.amount ? c.goal : 0, amount: c.progress.amount ? R.totals.amount : null, don: c.progress.amount ? R.totals.don || 0 : 0, /* תרומות שצורפו לרכישות: מוצגות בשורה נפרדת "כולל תרומות" */ tickets: R.totals.tickets, buyers: R.totals.buyers,
        reps: c.progress.reps || (J && g0.jointReps) ? top(jointReps(R.reps, J, g0), 'amount').map(r => ({ name: r.name || '', amount: c.progress.amount || J ? r.amount : null, grp: r.grp || '' })) : [],
        groups: c.progress.groups ? top(R.groups.filter(g => g.grp !== 'ללא קבוצה'), 'amount').map(g => ({ grp: g.grp, amount: c.progress.amount ? g.amount : null })) : [],
        products: c.progress.products ? R.products.slice().sort((x, y) => y.tickets - x.tickets).slice(0, 10).map(p => ({ num: p.num, name: p.name, tickets: p.tickets })) : [],
        give: !J && (s.cfg.give || {}).prog ? await giveBox(s, await site()) : null });
    }
    if (a === 'pview' || a === 'pviewOrder') {
      res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Robots-Tag', 'noindex');
      if (req.method !== 'POST') return json(res, 405, {});
      const s = await load(b.s); if (!s) return json(res, 404, { error: 'no sale' });
      const A0 = await viewAuth(s, b); if (A0.e) return json(res, A0.st, A0.e);
      if (a === 'pviewOrder') { const id = String(b.id || ''); if (!/^au[0-9a-f]{22}$/.test(id)) return json(res, 400, { error: 'id' });
        const T = await all('auction_ticket?order_id=eq.' + id + '&sale_id=eq.' + s.id + '&void=is.false&select=serial,product_id,pkg&order=serial.asc'); return json(res, 200, { tickets: T }); }
      if (((s.cfg || {}).pay || {}).apiKey) await nedPull(s).catch(e => console.error('ned pull', e.message)); /* שמות מנדרים לתשלומים בטלפון, כמו בניהול (לכל היותר פעם ב-4 דקות) */
      return json(res, 200, { name: A0.v.name, ...(await viewData(s)) });
    }
    if (a === 'repLogin') {
      if (req.method !== 'POST') return json(res, 405, {});
      const s = await load(b.s); if (!s) return json(res, 404, { error: 'no sale' });
      const code = String(b.code || '').replace(/\D/g, ''), pin = String(b.pin || '').replace(/\D/g, '');
      const L = code && pin && repQ(code) ? await db('auction_rep?sale_id=eq.' + s.id + '&' + repQ(code) + '&active=is.true&select=token,pin,phone,phone2,kind&limit=1').catch(() => []) : [];
      const r = L && L[0];
      /* מתרים (לא מוקד): קוד הנציג + הטלפון הרשום, בלי קוד כניסה. רק כשבשדה הראשון קוד נציג ולא טלפון */
      const byPh = r && pin.length >= 9 && code.length < 9 && !isCenter(s, r) && [r.phone, r.phone2].filter(Boolean).includes(phoneN(pin));
      if (!r || (!byPh && (!r.pin || r.pin !== pin))) return json(res, 403, { error: 'bad', message: 'הפרטים שגויים. מוקד: קוד נציג וקוד כניסה. מתרים: קוד נציג ומספר הטלפון הרשום' });
      return json(res, 200, { t: r.token });
    }
    if (a === 'rep' || a === 'repOrder' || a === 'repEdit') {
      res.setHeader('Cache-Control', 'private, no-store');
      const s = await load(b.s, a === 'repOrder' || a === 'repEdit'); const t = String(b.t || ''); if (!s || !/^[0-9a-f]{24}$/.test(t)) return json(res, 404, { error: 'no' });
      const L = await db('auction_rep?sale_id=eq.' + s.id + '&token=eq.' + t + '&active=is.true&select=id,code,name,grp,goal,perm,pin,phone,phone2,kind,pay,nopin,edit&limit=1'), r = L && L[0]; if (!r) return json(res, 404, { error: 'no' });
      const c = cfgOf(s), perm = permOf(s, r, c);
      /* מנהל עם הרשאת "שינוי הזמנות": חיפוש הזמנה במכירה (מספר רכישה, טלפון או שם), ושינוי כרטיסים ומתנות בהזמנה ששולמה */
      if (a === 'repEdit') {
        if (req.method !== 'POST') return json(res, 405, {});
        if (!(perm !== 'off' && r.kind === 'manager' && r.edit)) return json(res, 403, { error: 'off', message: 'אין לך הרשאה לשנות הזמנות' });
        if (r.pin && !r.nopin && String(b.pin || '').replace(/\D/g, '') !== r.pin) return json(res, 403, { error: 'pin', message: 'קוד הכניסה שגוי' });
        const SEL = 'id,no,name,phone,amount,status,lines,created_at';
        if (b.do === 'find') {
          const q = String(b.q || '').trim().slice(0, 60), d = q.replace(/\D/g, ''); let f = '';
          if (/^\d{1,7}$/.test(q)) f = '&no=eq.' + q; else if (d.length >= 9 && phoneN(d)) f = '&phone=eq.' + phoneN(d); else if (q.replace(/[^\p{L}]/gu, '').length >= 2) f = '&name=ilike.' + enc('*' + q.replace(/[*,()]/g, ' ') + '*');
          if (!f) return json(res, 400, { error: 'q', message: 'מחפשים לפי מספר רכישה, טלפון או שם (לפחות 2 אותיות)' });
          const L = await db('auction_order?sale_id=eq.' + s.id + f + '&select=' + SEL + '&order=created_at.desc&limit=20').catch(() => []);
          return json(res, 200, { orders: (L || []).map(o => ({ id: o.id, no: o.no || null, name: o.name || '', phone: o.phone || '', amount: +o.amount, status: o.status, n: (o.lines || []).reduce((x, L) => x + +L.n, 0), at: o.created_at })) });
        }
        const id = String(b.id || ''); if (!/^au[0-9a-f]{22}$/.test(id)) return json(res, 400, { error: 'id' });
        const o = (await db('auction_order?id=eq.' + id + '&sale_id=eq.' + s.id + '&select=*&limit=1'))[0]; if (!o) return json(res, 404, { error: 'no', message: 'ההזמנה לא נמצאה' });
        const R = b.do === 'change' ? await orderChange(s, o, { ...b, do: 'tkChange' }, 'מנהל: ' + (r.name || '') + ' (' + r.code + ')') : await orderInfo(s, o);
        return json(res, R.status || 200, R.body);
      }
      /* נציג רושם הזמנה עבור רוכש שמשלם לו במזומן / צ'ק (אם מנהל המכירה איפשר) */
      if (a === 'repOrder') {
        if (req.method !== 'POST') return json(res, 405, {});
        if (perm === 'off') return json(res, 403, { error: 'off', message: 'אין לך הרשאה לרשום הזמנות במכירה הזאת' });
        if (r.pin && !r.nopin && String(b.pin || '').replace(/\D/g, '') !== r.pin) return json(res, 403, { error: 'pin', message: 'קוד הכניסה שגוי' }); /* nopin: מנהל המכירה ביטל לנציג הזה את הצורך בקוד */
        if (!clean(b.name, 80) || !(phoneN(b.phone) || mailN(b.email))) return json(res, 400, { error: 'details', message: 'צריך שם, וטלפון או מייל של הרוכש' });
        const PM = paysOf(r, c), pm = PM.includes(b.pm) ? b.pm : !b.pm && PM.includes('cash') ? 'cash' : null; /* בלי pm: דף ישן שנשמר בדפדפן, ששולח רק מזומן */ if (!pm) return json(res, 400, { error: 'pm', message: 'אמצעי התשלום הזה לא מאופשר לך' });
        const S1 = pm === 'card' ? await site() : null; if (pm === 'card' && !PAY.provs(s, S1).length) return json(res, 409, { error: 'pay', message: 'התשלום באשראי עוד לא הוגדר במכירה הזאת' });
        /* מוקד שרושם רכישה על שם מתרים: הרכישה נספרת למתרים (rep_id), והמוקד נשמר ב-center_id */
        let fund = null; const fc = String(b.fund || '').replace(/\D/g, ''); if (fc) { const FL = repQ(fc) ? await db('auction_rep?sale_id=eq.' + s.id + '&' + repQ(fc) + '&active=is.true&select=id,code,name&limit=1').catch(() => []) : []; fund = FL && FL[0]; if (!fund) return json(res, 400, { error: 'fund', message: 'קוד המתרים לא נמצא' }); if (fund.id === r.id) fund = null; }
        /* אותה חבילה כמה פעמים (מוקד ומנהל), ומנהל: מחיר ידני, בונוס מיוחד בחינם, בלי מגבלת כרטיסים למוצר בחבילה */
        const MGR = r.kind === 'manager', pn = Math.max(1, Math.min(50, Math.floor(+b.pkgN) || 1)), X = { [PRIV]: true, pkgs: b.pkg ? Array(pn).fill(b.pkg) : null, pkg: null, dupOk: true, noLimit: MGR, bonus: Array.isArray(b.gifts) ? b.gifts.slice(0, 50).map(g => clean(g, 60)) : b.bonus };
        if (MGR) { X.extraFree = Array.isArray(b.free) ? b.free : null; X.extraGifts = Array.isArray(b.giftsSp) ? b.giftsSp : null; X.giftNote = b.giftNote; X.priceBy = (r.name || '') + ' (' + r.code + ')';
          if (b.priceSet != null && b.priceSet !== '') { if (!(isFinite(+b.priceSet) && +b.priceSet >= 0)) return json(res, 400, { error: 'price', message: 'המחיר הסופי לא תקין' }); if (!clean(b.priceNote, 200)) return json(res, 400, { error: 'priceNote', message: 'צריך לכתוב הערה לשינוי המחיר' }); X.priceSet = +b.priceSet; X.priceNote = b.priceNote; X.priceBy = (r.name || '') + ' (' + r.code + ')'; } }
        else { X.priceSet = null; X.extraFree = null; X.extraGifts = null; }
        const R = await makeOrder(s, { ...b, ...X, rep: '', link: '', repId: fund ? fund.id : r.id, repSrc: 'rep' }, 'rep', reqMeta(req)); if (R.error) return json(res, 400, R);
        if (pm === 'card' && !(+R.order.amount > 0)) { await db('auction_order?id=eq.' + R.order.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'failed' }) }).catch(() => {}); return json(res, 400, { error: 'zero', message: 'סכום 0 אי אפשר לשלם באשראי. בוחרים אמצעי תשלום אחר.' }); }
        if (fund) await db('auction_order?id=eq.' + R.order.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ center_id: r.id }) }).catch(() => {});
        const how = PAYM[pm], ref = pm === 'check' || pm === 'transfer' || pm === 'ccout' ? clean(b.ref, 60) : '', note = [ref ? (pm === 'check' ? "צ'ק " : pm === 'ccout' ? 'פרטי התשלום: ' : 'אסמכתא ') + ref : '', clean(b.note, 300)].filter(Boolean).join(' · ');
        await db('auction_order?id=eq.' + R.order.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ callback: { byRep: r.id, method: how, note } }) }).catch(() => {});
        /* אשראי: אותו טופס נדרים פלוס כמו באתר המכירה (כולל תשלומים וקבלה). ההזמנה מסומנת שולמה כשנדרים מאשרים את התשלום */
        if (pm === 'card') { let tx = null; try { tx = await PAY.webTx(s, R.order, S1, 'מכירה סינית: ' + c.title); } catch (e) { console.error('rep card', e.message); return json(res, 502, { error: 'pay', message: 'לא הצלחנו לפתוח את טופס התשלום: ' + String(e.message).slice(0, 120) }); }
          if (!tx || !tx.tx) return json(res, 409, { error: 'pay', message: 'התשלום באשראי אפשרי כרגע רק כשהסליקה במכירה היא נדרים פלוס' });
          return json(res, 200, { id: R.order.id, amount: R.order.amount, count: R.price.count, card: true, tx: tx.tx }); }
        let tickets = [];
        if (perm === 'paid') { await markPaid(R.order.id, { txn: 'rep:' + r.code + ':' + how, callback: { byRep: r.id, method: how, note } }); tickets = await ticketsOf(R.order, s); }
        else notify(s, 'נציג רשם הזמנה', '<p>' + require('./_mail').escH(r.name || r.code) + ' רשם הזמנה עבור ' + require('./_mail').escH(R.order.name || '') + ': ' + R.price.count + ' כרטיסים בסך ' + (+R.order.amount) + ' ₪ (' + require('./_mail').escH(how) + '). ההזמנה ממתינה לאישור קבלת התשלום בדף ההזמנות.</p>').catch(() => {});
        return json(res, 200, { id: R.order.id, amount: R.order.amount, count: R.price.count, paid: perm === 'paid', tickets });
      }
      /* רכישה שמוקד רשם עבור מתרים אחר נספרת לשניהם (כמו בדוח הכנסות לפי נציג) */
      const O = await all('auction_order?or=(rep_id.eq.' + r.id + ',center_id.eq.' + r.id + ')&status=eq.paid&select=amount,lines,channel,name,paid_at&order=paid_at.desc');
      const mine = perm !== 'off' ? await db('auction_order?or=(rep_id.eq.' + r.id + ',center_id.eq.' + r.id + ')&channel=eq.rep&select=id,name,phone,amount,status,lines,created_at,callback,rep_id&order=created_at.desc&limit=200').catch(() => []) : [];
      return json(res, 200, { sale: { title: c.title, slug: s.slug, phoneLine: c.phoneLine, open: isOpen(s) }, rep: { name: r.name || '', code: r.code, grp: r.grp || '', goal: +r.goal || 0 },
        amount: r2(O.reduce((t, o) => t + +o.amount, 0)), orders: O.length, tickets: O.reduce((t, o) => t + (o.lines || []).reduce((x, L) => x + +L.n, 0), 0),
        recent: O.slice(0, 20).map(o => ({ name: String(o.name || '').split(' ')[0] || 'רוכש', amount: +o.amount, channel: o.channel, at: o.paid_at })), link: SITE() + '/auction?s=' + s.slug + '&m=' + r.code,
        expIn: c.expIn, canOrder: perm, pays: perm !== 'off' ? paysOf(r, c) : [], cardOn: perm !== 'off' && paysOf(r, c).includes('card') && PAY.provs(s, await site()).length > 0, center: perm !== 'off', mgr: perm !== 'off' && r.kind === 'manager', edit: perm !== 'off' && r.kind === 'manager' && !!r.edit, needPin: !!r.pin && !r.nopin, tb: perm !== 'off' ? s.products.tb || null : null, products: perm !== 'off' ? s.products.filter(p => p.active !== false).map(pubProd) : [], pkgs: perm !== 'off' ? s.pkgs.filter(pkgLive).map(pubPkg) : [],
        pending: r2((mine || []).filter(o => o.status === 'pending' && (o.callback || {}).method !== 'אשראי').reduce((x, o) => x + +o.amount, 0)),
        mine: (mine || []).map(o => ({ id: o.id.slice(2, 10), name: o.name || '', phone: o.phone || '', amount: +o.amount, status: o.status, n: (o.lines || []).reduce((x, L) => x + +L.n, 0), method: (o.callback || {}).method || ((o.callback || {}).TransactionId ? 'אשראי' : ''), at: o.created_at })) });
    }
    /* --- מנהל המכירה --- */
    if (req.method !== 'POST') return json(res, 405, {});
    res.setHeader('Cache-Control', 'private, no-store');
    if (a === 'site') {
      const u = await getUser(req); if (!isAdmin(u)) return json(res, 403, { error: 'admin' });
      if (b.set) { const old = await loadSetting('auction').catch(() => ({})); await saveSetting('auction', { ...old, open: !!b.set.open, ...(b.set.reqPay != null ? { reqPay: !!b.set.reqPay } : {}), sitePay: !!b.set.sitePay, kehilotOff: !b.set.kehilot, cancel: !!b.set.cancel, note: clean(b.set.note, 1000), ...(b.set.intro != null ? { intro: clean(b.set.intro, 400) } : {}), ...(b.set.infoText != null ? { infoText: clean(b.set.infoText, 3000) } : {}), ...(b.set.giveAllow != null ? { giveAllow: b.set.giveAllow === 'none' ? 'none' : 'all' } : {}), ...(b.set.embedAllow != null ? { embedAllow: b.set.embedAllow === 'list' ? 'list' : 'all' } : {}), ...(b.set.embedSites != null ? { embedSites: embedHosts(b.set.embedSites) } : {}), ...(b.set.fee ? { fee: FEE.feeOf(b.set.fee) } : {}) }); }
      if (b.reqDone != null) { const R0 = await loadSetting('auctionreq').catch(() => []); const RL = Array.isArray(R0) ? R0 : []; const x = RL.find(r => r.id === b.reqDone); if (x) { x.done = x.done || 'נסגר'; await saveSetting('auctionreq', RL); } }
      const RQ = await loadSetting('auctionreq').catch(() => []);
      const R = await db('auction_order?txn=not.is.null&select=callback&order=paid_at.desc.nullslast&limit=300').catch(() => []);
      const ips = [...new Set((R || []).map(o => o.callback && o.callback._ip).filter(Boolean))];
      return json(res, 200, { site: await site(), siteNed: !!PAY.siteNed(), ips, ipsSet: env('NEDARIM_CALLBACK_IPS'), requests: (Array.isArray(RQ) ? RQ : []).slice(-100).reverse() });
    }
    /* בעל האתר: כל המכירות, כמה הזמנות, כמה כסף ובאיזה אמצעי תשלום */
    if (a === 'siteStats') {
      const u = await getUser(req); if (!isAdmin(u)) return json(res, 403, { error: 'admin' });
      const [SL, OL] = await Promise.all([all('auction_sale?select=id,slug,name,status,cfg,email,created_at&order=created_at.desc'), all('auction_order?select=sale_id,amount,status,channel,txn,callback')]);
      const how = o => { const x = String(o.txn || ''), cb = o.callback || {}; if (/^K-/.test(x)) return 'kehilot'; if (/^YM-/.test(x)) return 'phonecc'; if (/^rep:/.test(x) || cb.byRep) return 'rep'; if (/^manual:/.test(x)) return cb.later ? 'later' : 'manual'; if (cb.via === 'site') return 'site'; return 'nedarim'; };
      const by = {}; SL.forEach(s => { by[s.id] = { slug: s.slug, name: s.name, status: s.status, open: isOpen(s), owner: s.email || '', managers: managersOf(s), pay: ((s.cfg || {}).pay || {}).prov || 'nedarim', orders: 0, amount: 0, pending: 0, pendingAmount: 0, tickets: 0, m: {} }; });
      OL.forEach(o => { const x = by[o.sale_id]; if (!x) return; if (o.status === 'paid') { x.orders++; x.amount += +o.amount; const k = how(o); x.m[k] = r2((x.m[k] || 0) + +o.amount); } else if (o.status === 'pending') { x.pending++; x.pendingAmount += +o.amount; } });
      const S0 = await site(), cfgById = new Map(SL.map(s => [s.id, s.cfg]));
      const out = Object.entries(by).map(([id, x]) => ({ ...x, amount: r2(x.amount), pendingAmount: r2(x.pendingAmount), fee: FEE.calc(FEE.eff(cfgById.get(+id), S0.fee), x.amount), feeDef: FEE.eff(cfgById.get(+id), S0.fee), give: ((cfgById.get(+id) || {}).give || {}).slug || '' }));
      const tot = out.reduce((t, x) => { t.amount += x.amount; t.orders += x.orders; Object.keys(x.m).forEach(k => { t.m[k] = r2((t.m[k] || 0) + x.m[k]); }); return t; }, { amount: 0, orders: 0, m: {} });
      return json(res, 200, { sales: out, total: { ...tot, amount: r2(tot.amount), sales: out.length, open: out.filter(x => x.open).length } });
    }
    if (a === 'mine') {
      const u = await getUser(req); if (!u) return json(res, 401, { error: 'login' });
      const L = await all('auction_sale?select=id,slug,name,status,cfg,user_id,created_at&order=created_at.desc');
      const mine = L.filter(s => (isAdmin(u) && b.all) || s.user_id === u.id || managersOf(s).includes(String(u.email || '').toLowerCase()));
      return json(res, 200, { sales: mine.map(s => ({ slug: s.slug, name: s.name, status: s.status, open: isOpen(s), closeAt: (s.cfg || {}).closeAt || '', own: s.user_id === u.id })), admin: isAdmin(u), site: await site(), email: u.email });
    }
    if (a === 'create') {
      const u = await getUser(req); if (!u) return json(res, 401, { error: 'login' });
      const S = await site(); if (!S.open && !isAdmin(u)) return json(res, 403, { error: 'closed', message: 'פתיחת מכירות חדשות עוד לא פתוחה לציבור' });
      const slug = String(b.slug || '').toLowerCase().trim(); if (!SLUG.test(slug)) return json(res, 400, { error: 'slug', message: 'כתובת: 3 עד 40 אותיות באנגלית, ספרות ומקף' });
      const name = clean(b.name, 120); if (!name) return json(res, 400, { error: 'name', message: 'חסר שם' });
      const mg = [...new Set((Array.isArray(b.managers) ? b.managers : [b.managers]).map(mailN).filter(Boolean))].slice(0, 5);
      try { await db('auction_sale', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ slug, name, user_id: u.id, email: u.email, status: 'draft', cfg: { title: name, managers: mg, notify: mg.slice(0, 4), ivr: { key: crypto.randomBytes(8).toString('hex') } } }) }); }
      catch (e) { if (/duplicate|23505/.test(e.message)) return json(res, 409, { error: 'taken', message: 'הכתובת הזאת תפוסה' }); throw e; }
      if (mg.length) { const s1 = await load(slug, true); await inviteManagers(s1, mg.filter(m => m !== u.email), u.email); }
      if (b.req != null) { const R0 = await loadSetting('auctionreq').catch(() => []); const RL = Array.isArray(R0) ? R0 : []; const x = RL.find(r => r.id === b.req); if (x) { x.done = slug; await saveSetting('auctionreq', RL).catch(() => {}); } }
      return json(res, 200, { slug });
    }
    const M = await mineOr403(req, res, b); if (!M) return; const { u, s } = M;
    const PM = mgrPerm(s, u); { const need = permNeed(a, b); if (need && !can(PM, need)) return json(res, 403, { error: 'perm', message: 'אין לך הרשאה לפעולה הזאת. אפשר לבקש מבעל המכירה' }); }
    if (a === 'orgmsgs') return json(res, 200, await require('./_orgpages').list('auction', s));
    if (a === 'views' || a === 'viewAdd' || a === 'viewDel') {
      if (a === 'viewAdd') { const name = clean(b.name, 60); if (!name) return json(res, 400, { error: 'name', message: 'חסר שם לקישור' });
        const pin = String(b.pin || '').replace(/\D/g, ''); if (b.pin && !/^\d{4,8}$/.test(pin)) return json(res, 400, { error: 'pin', message: 'קוד: 4 עד 8 ספרות' });
        const n = await db('auction_view?sale_id=eq.' + s.id + '&select=id'); if ((n || []).length >= 50) return json(res, 409, { error: 'max', message: 'אפשר עד 50 קישורים' });
        await db('auction_view', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ id: 'vw' + crypto.randomBytes(8).toString('hex'), sale_id: s.id, name, tok: crypto.randomBytes(18).toString('base64url'), pin_hash: pin ? vHash(s.id, pin) : null, created_by: u.email }) }); }
      if (a === 'viewDel') await db('auction_view?id=eq.' + String(b.id || '').replace(/[^\w]/g, '') + '&sale_id=eq.' + s.id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      const L = await db('auction_view?sale_id=eq.' + s.id + '&select=id,name,tok,pin_hash,created_at,created_by,last_at&order=created_at.asc');
      return json(res, 200, { views: (L || []).map(v => ({ id: v.id, name: v.name, tok: v.tok, pin: !!v.pin_hash, at: v.created_at, by: v.created_by, last: v.last_at })) });
    }
    if (a === 'orgmsgDel') { await require('./_orgpages').del('auction', s, b.id); return json(res, 200, await require('./_orgpages').list('auction', s)); }
    if (a === 'get') { const S = await site(), g = (s.cfg || {}).give; let gs = null; if (g && g.slug) gs = await gsum(g.slug).catch(() => null); return json(res, 200, { ...mgrView(s, S), amAdmin: isAdmin(u), amOwner: isOwner(s, u), perm: PM ? { t: [...PM.t], x: [...PM.x] } : null, mperm: isOwner(s, u) ? ((s.cfg || {}).mperm || {}) : undefined, giveSum: gs, ...(isAdmin(u) ? { admin: (s.cfg || {}).admin || {} } : {}) }); }
    /* בעל האתר: הגדרות למכירה מסוימת (התרמה במקביל, דמי שימוש) */
    if (a === 'adminSet') {
      if (!isAdmin(u)) return json(res, 403, { error: 'admin' });
      const x = b.set || {}, ad = { ...((s.cfg || {}).admin || {}) };
      if (x.give != null) ad.give = ['yes', 'no'].includes(x.give) ? x.give : '';
      if (x.fee !== undefined) ad.fee = x.fee && x.fee.type ? FEE.feeOf(x.fee) : null;
      if (x.treasure != null) ad.treasure = x.treasure === 'yes' ? 'yes' : '';
      if (x.openPay !== undefined) ad.openPay = x.openPay === 'waive' ? 'waive' : '';
      await db('auction_sale?id=eq.' + s.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ cfg: { ...s.cfg, admin: ad }, updated_at: new Date().toISOString() }) }); drop(s.slug);
      return json(res, 200, { ...mgrView(await load(s.slug, true), await site()), amAdmin: true, admin: ad });
    }
    /* פתיחת קמפיין התרמה לארגון, מקושר למכירה: אותה כתובת (אם פנויה), אותה סליקה ואותם מנהלים */
    if (a === 'giveCreate') {
      const S = await site(); if (!giveOk(s, S)) return json(res, 403, { error: 'give', message: 'התרמה במקביל לא פתוחה למכירה הזאת' });
      const c = cfgOf(s), mode = b.mode === 'button' ? 'button' : 'progress';
      let slug = (s.cfg.give && s.cfg.give.slug) || '';
      if (!slug) {
        for (const cand of [s.slug, (s.slug + '-give').slice(0, 40), (s.slug.slice(0, 33) + '-' + crypto.randomBytes(3).toString('hex'))]) {
          const ex = await db('give_campaign?slug=eq.' + enc(cand) + '&select=id&limit=1').catch(() => null);
          if (ex && !ex.length) { slug = cand; break; }
        }
        if (!slug) return json(res, 500, { error: 'slug', message: 'לא הצלחנו ליצור את הקמפיין. נסו שוב' });
        const P = (s.cfg || {}).pay || {}, mg = [...new Set([...managersOf(s), ...(u.email && u.id !== s.user_id ? [String(u.email).toLowerCase()] : [])])];
        const gc = { title: c.title, logo: c.logo, banner: c.banner, color: c.color, auction: s.slug, pay: P, managers: mg, notify: notifyList(s), mailName: (s.cfg || {}).mailName || '', phoneLine: '' };
        await db('give_campaign', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ slug, name: c.title, user_id: s.user_id || u.id, email: s.email || u.email || null, status: 'draft', cfg: gc }) });
      }
      await db('auction_sale?id=eq.' + s.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ cfg: { ...s.cfg, give: { on: true, mode, slug, prog: true } }, updated_at: new Date().toISOString() }) }); drop(s.slug);
      return json(res, 200, { ...mgrView(await load(s.slug, true), S), amAdmin: isAdmin(u), giveSlug: slug });
    }
    if (a === 'save') {
      const before = managersOf(s), up = { cfg: cleanCfg(s.cfg, b.cfg || {}), updated_at: new Date().toISOString() };
      if (!isOwner(s, u)) { const old = s.cfg || {}; /* מנהל: לא משנה מנהלים והרשאות, ולא הגדרות של לשוניות שאין לו */
        if (b.cfg) delete b.cfg.managers; up.cfg.mperm = old.mperm; if (!old.mperm) delete up.cfg.mperm;
        if (PM) for (const k of new Set([...Object.keys(old), ...Object.keys(up.cfg)])) { if (k === 'managers' || k === 'mperm') continue; if (!can(PM, KT[k] || 'set')) { if (k in old) up.cfg[k] = old[k]; else delete up.cfg[k]; } } }
      if (Array.isArray((b.cfg || {}).managers)) { up.cfg.managers = [...new Set(b.cfg.managers.map(mailN).filter(Boolean))].slice(0, 5); const added = up.cfg.managers.filter(m => !before.includes(m) && m !== u.email); if (added.length) inviteManagers({ ...s, cfg: up.cfg }, added, u.email).catch(() => {}); }
      if (isOwner(s, u)) { const mg = managersOf({ cfg: up.cfg }); up.cfg.mperm = mpermClean((b.cfg || {}).mperm !== undefined ? b.cfg.mperm : (s.cfg || {}).mperm, mg); } if (b.name != null && clean(b.name, 120)) up.name = clean(b.name, 120);
      await db('auction_sale?id=eq.' + s.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(up) }); drop(s.slug);
      /* קישור מלא: ההתרמה סופרת את הכנסות המכירה (אחרת הספירה לא הדדית) */
      if (up.cfg.give && up.cfg.give.slug && !up.cfg.give.joint) { try { require('./_give').drop(up.cfg.give.slug); } catch (e) { } }
      if (up.cfg.give && up.cfg.give.joint && up.cfg.give.slug) { try { const G = await db('give_campaign?slug=eq.' + enc(up.cfg.give.slug) + '&select=id,cfg&limit=1'), gr = G && G[0]; if (gr && (gr.cfg.auction !== s.slug || gr.cfg.auctionCount === false)) { await db('give_campaign?id=eq.' + gr.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ cfg: { ...gr.cfg, auction: s.slug, auctionCount: true }, updated_at: new Date().toISOString() }) }); } try { require('./_give').drop(up.cfg.give.slug); } catch (e) { } } catch (e) { console.error('joint sync', e.message); } }
      try { await syncGiveReps(await load(s.slug, true)); } catch (e) { console.error('give reps sync', e.message); }
      { const s2 = await load(s.slug, true); if (cfgOf(s2).live.on || cfgOf(s).live.on) livePubBg(s2); /* הגדרות הצפייה החיה השתנו: עדכון הקובץ */ return json(res, 200, mgrView(s2, await site())); }
    }
    if (a === 'feePlan') { const r = await require('./_openfee').choosePlan('auction', s, await site(), b.plan); if (r.error) return json(res, 409, { error: 'feeplan', message: r.error }); return json(res, 200, mgrView(await load(s.slug, true), await site())); }
    if (a === 'open' || a === 'close') {
      if (a === 'open' && !isAdmin(u)) { const N = require('./_openfee').need(s, await site()); if (N.choose) return json(res, 402, { error: 'feeplan', message: 'לפני הפתיחה לציבור צריך לבחור מסלול דמי שימוש' }); if (N.required) return json(res, 402, { error: 'openfee', amount: N.amount, message: 'לפני פתיחת המכירה לציבור צריך לשלם דמי פתיחה: ' + N.amount.toLocaleString('he-IL') + ' ₪' }); }
      if (a === 'open') { const S = await site(); if (!PAY.provs(s, S).length && !cfgOf(s).allowUnpaid && cfgOf(s).repOrders === 'off' && !b.force) return json(res, 409, { error: 'pay', message: 'לפני הפתיחה צריך להגדיר סליקה, או לאפשר הזמנה בלי תשלום' }); if (!s.products.some(p => p.active !== false)) return json(res, 409, { error: 'products', message: 'אין מוצרים במכירה' }); }
      const F0 = await db('auction_sale?id=eq.' + s.id + '&select=cfg&limit=1'), cf = { ...((F0 && F0[0] && F0[0].cfg) || s.cfg || {}) }; if (a === 'close') cf.closedAt = new Date().toISOString(); else delete cf.closedAt; /* שעת הסגירה: ל־15 דקות החסד לתשלומים שהיו באמצע */
      await db('auction_sale?id=eq.' + s.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: a === 'open' ? 'open' : 'closed', cfg: cf, updated_at: new Date().toISOString() }) }); drop(s.slug);
      notify(s, a === 'open' ? 'המכירה נפתחה' : 'המכירה נסגרה', '<p>' + (a === 'open' ? 'המכירה נפתחה לרכישה' : 'המכירה נסגרה. אי אפשר לרכוש, ורשימת הכרטיסים נעולה להגרלה') + ' (על ידי ' + u.email + ').</p>').catch(() => {});
      if (cfgOf(s).live.on) { const s2 = await load(s.slug, true).catch(() => null); if (s2) livePubBg(s2); } /* פתוחה/סגורה מוצג בצפייה החיה */
      return json(res, 200, { status: a === 'open' ? 'open' : 'closed' });
    }
    if (a === 'products') { const errs = await saveList('auction_product', s, b.list, mkProduct); return json(res, 200, { errors: errs, products: (await load(s.slug, true)).products }); }
    if (a === 'pkgs') { const errs = await saveList('auction_pkg', s, b.list, mkPkg); return json(res, 200, { errors: errs, pkgs: (await load(s.slug, true)).pkgs }); }
    if (a === 'reps') {
      if (b.list) { const errs = await saveList('auction_rep', s, b.list, mkRep); if (errs.length) return json(res, 200, { errors: errs, reps: await db('auction_rep?sale_id=eq.' + s.id + '&select=*&order=code.asc&limit=2000') }); }
      if (b.list) { try { await syncGiveReps(s); } catch (e) { console.error('give reps sync', e.message); } }
      const L = await db('auction_rep?sale_id=eq.' + s.id + '&select=*&order=code.asc&limit=2000');
      for (const r of (L || []).filter(r => !r.pin).slice(0, 25)) { if (require('./_lib').low(8)) break; /* עד 25 בכל טעינה: מגבלת 50 הפניות למסד בבקשה בשרת. השאר בטעינה הבאה */ r.pin = String(1000 + crypto.randomBytes(2).readUInt16BE(0) % 9000); await db('auction_rep?id=eq.' + r.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ pin: r.pin }) }).catch(() => {}); }
      /* רכישות בטלפון שלא הסתיימו (ניתוק באמצע), לפי נציג: 24 השעות האחרונות, בלי אלה שהמשיכו אותן בשיחה אחרת */
      const DRC = {}; try { const DL = (await db('auction_rep_draft?sale_id=eq.' + s.id + '&done_at=is.null&updated_at=gt.' + new Date(Date.now() - 24 * 3600e3).toISOString() + '&select=id,rep_id,data&limit=2000')) || [], hid = new Set(); DL.forEach(d => ((d.data || {}).chain || []).forEach(x => hid.add(x))); DL.filter(d => !hid.has(d.id)).forEach(d => { DRC[d.rep_id] = (DRC[d.rep_id] || 0) + 1; }); } catch (e) { }
      const CP = centerPhones(s); return json(res, 200, { reps: (L || []).map(r => ({ ...r, ctr: isCenter(s, r, CP), drafts: DRC[r.id] || 0, link: SITE() + '/auction?s=' + s.slug + '&m=' + r.code, page: SITE() + '/auction?s=' + s.slug + '&rep=' + r.token })) });
    }
    if (a === 'customers') {
      const [CU, O] = await Promise.all([all('auction_customer?sale_id=eq.' + s.id + '&select=*&order=id.desc'), all('auction_order?sale_id=eq.' + s.id + '&select=customer_id,rep_id,channel,amount,status,lines')]);
      const agg = {}; O.forEach(o => { if (!o.customer_id) return; const A = agg[o.customer_id] = agg[o.customer_id] || { orders: 0, amount: 0, tickets: 0, pending: 0, ch: {}, rep: null };
        if (o.status === 'paid') { A.orders++; A.amount += +o.amount; A.tickets += (o.lines || []).reduce((t, L) => t + +L.n, 0); A.ch[o.channel] = 1; if (o.rep_id) A.rep = o.rep_id; } else if (o.status === 'pending' || o.status === 'failed') A.pending++; });
      return json(res, 200, { customers: CU.map(c => ({ ...c, ...(agg[c.id] || { orders: 0, amount: 0, tickets: 0, pending: 0, ch: {} }), amount: r2((agg[c.id] || {}).amount || 0), ch: Object.keys((agg[c.id] || {}).ch || {}) })) });
    }
    if (a === 'customer') {
      const id = +b.id; if (!(id > 0)) return json(res, 400, { error: 'id' });
      if (b.set) { const up = {}; ['name', 'city', 'addr', 'note'].forEach(k => { if (b.set[k] != null) up[k] = clean(b.set[k], k === 'note' ? 2000 : 160); }); if (b.set.phone != null) up.phone = phoneN(b.set.phone) || null; if (b.set.email != null) up.email = mailN(b.set.email) || null; if (Array.isArray(b.set.tags)) up.tags = b.set.tags.map(t => clean(t, 40)).filter(Boolean).slice(0, 20);
        await db('auction_customer?id=eq.' + id + '&sale_id=eq.' + s.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(up) }); }
      const [L, O] = await Promise.all([db('auction_customer?id=eq.' + id + '&sale_id=eq.' + s.id + '&select=*&limit=1'), db('auction_order?customer_id=eq.' + id + '&sale_id=eq.' + s.id + '&select=id,channel,amount,status,lines,pkg_id,rep_id,created_at,paid_at&order=created_at.desc&limit=200')]);
      if (!L || !L[0]) return json(res, 404, { error: 'no' });
      const T = await db('auction_ticket?customer_id=eq.' + id + '&sale_id=eq.' + s.id + '&void=is.false&select=serial,product_id,order_id&order=serial.asc&limit=5000');
      return json(res, 200, { customer: L[0], orders: O || [], tickets: T || [] });
    }
    /* האזנה להקלטה שהרוכש השאיר בטלפון (נשמרת בשלוחה בימות, ומורדת דרך הטוקן של הלקוח) */
    if (a === 'rec') {
      const iv = (s.cfg || {}).ivr || {}; if (!iv.token) return json(res, 400, { error: 'ivr', message: 'אין טוקן של ימות המשיח בהגדרות השלוחה' });
      const O = (await db('auction_order?id=eq.' + enc(String(b.order || '')) + '&sale_id=eq.' + s.id + '&select=answers&limit=1').catch(() => []))[0];
      const v = O && O.answers && /^rec_[\w-]+$/.test(String(b.k || '')) ? String(O.answers[b.k] || '') : ''; if (!v) return json(res, 404, { error: 'no', message: 'אין הקלטה' });
      const [dir, base] = v.split('|'), root = 'https://www.call2all.co.il/ym/api/', tryGet = async nm => { const r = await fetch(root + 'DownloadFile?' + new URLSearchParams({ token: iv.token, path: 'ivr2:' + (dir || '') + '/' + nm }), { signal: AbortSignal.timeout(25000) }); const ct = r.headers.get('content-type') || ''; if (!r.ok || /json|text/.test(ct)) return null; return Buffer.from(await r.arrayBuffer()); };
      let buf = await tryGet(base + '.wav').catch(() => null);
      if (!buf) { /* ייתכן שימות הוסיפה תאריך ושעה לשם הקובץ: מחפשים בתיקייה */
        try { const r = await fetch(root + 'GetIVR2Dir?' + new URLSearchParams({ token: iv.token, path: 'ivr2:' + (dir || '') }), { signal: AbortSignal.timeout(20000) }), j = await r.json(), f = ((j && j.files) || []).map(x => x.name || x.fileName || '').filter(n => n.startsWith(base) && /\.wav$/i.test(n)).sort().pop(); if (f) buf = await tryGet(f); } catch (e) { /* בלי קובץ */ }
      }
      if (!buf) return json(res, 404, { error: 'no', message: 'ההקלטה לא נמצאה בימות המשיח' });
      return json(res, 200, { mime: 'audio/wav', b64: buf.toString('base64') });
    }
    if (a === 'orders') {
      if (((s.cfg || {}).pay || {}).apiKey) await nedPull(s).catch(e => console.error('ned pull', e.message)); /* שמות מנדרים לתשלומים בטלפון (לכל היותר פעם ב-4 דקות) */
      const st = ['paid', 'pending', 'failed', 'refunded', 'underpaid', 'late'].includes(b.status) ? '&status=eq.' + b.status : '';
      /* בלי callback המלא (תשובות ספק התשלום) ובלי ua: רק שלושת השדות מ-callback שהמסך מציג */
      const lim = '&order=created_at.desc,id.desc&limit=' + Math.min(500, Math.max(1, +b.limit || 500)) + '&offset=' + Math.max(0, Math.floor(+b.offset) || 0); /* המסך טוען בעמודים של 500 (מגבלת העיבוד של Cloudflare) */
      const O = await db('auction_order?sale_id=eq.' + s.id + st + '&select=id,sale_id,customer_id,rep_id,center_id,rep_src,channel,pkg_id,items,lines,pkg_left,amount,status,txn,name,phone,email,ip,ip_geo,created_at,paid_at,answers,don,no,pkgs,cbl:callback->later,cbm:callback->>method,cbn:callback->>note,cba:callback->ach&order=created_at.desc,id.desc&limit=' + Math.min(500, Math.max(1, +b.limit || 500)) + '&offset=' + Math.max(0, Math.floor(+b.offset) || 0)).catch(e => { console.error('orders select', e.message); return db('auction_order?sale_id=eq.' + s.id + st + '&select=*' + lim).then(L => (L || []).map(o => { const cb = o.callback || {}, { callback, ua, ...x } = o; return { ...x, cbl: cb.later, cbm: cb.method, cbn: cb.note }; })); }); /* גיבוי: כמו קודם */
      return json(res, 200, { orders: (O || []).map(o => { const { cbl, cbm, cbn, cba, ...x } = o; x.callback = { later: !!cbl, method: cbm || '', note: cbn || '' }; x.achT = achType({ txn: o.txn, callback: { method: cbm } }); x.ach = cba ? { ok: cba.rcp === 'OK', link: cba.link || '', err: cba.err || '', q: !!cba.q, mailed: !!cba.mailed } : null; return x; }) });
    }
    if (a === 'order') {
      const id = String(b.id || ''); if (!/^au[0-9a-f]{22}$/.test(id)) return json(res, 400, { error: 'id' });
      const L = await db('auction_order?id=eq.' + id + '&sale_id=eq.' + s.id + '&select=*&limit=1'), o = L && L[0]; if (!o) return json(res, 404, { error: 'no' });
      if (b.do === 'paid') { if (o.status === 'paid') return json(res, 409, { error: 'already' });
        /* תשלום שהגיע אחרי הסגירה: הנפקת כרטיסים בלי לדרוס את פרטי העסקה */
        const r = o.status === 'late' ? await markPaid(id, { callback: { ...(o.callback || {}), lateIssued: { by: u.email, at: new Date().toISOString(), note: clean(b.note, 300) } } }) : await markPaid(id, { txn: 'manual:' + clean(b.note, 80), callback: { manual: true, by: u.email, note: clean(b.note, 300) } }); drop(s.slug); return json(res, 200, r); }
      /* שיוך ידני של מתרים לרכישה (או הסרה): נרשם ב-answers.repLog מי שינה, ממה למה ומתי */
      if (b.do === 'setRep') {
        let to = null; if (b.rep != null && b.rep !== '') { const R1 = (await db('auction_rep?id=eq.' + (+b.rep || 0) + '&sale_id=eq.' + s.id + '&select=id,code,name&limit=1').catch(() => []))[0]; if (!R1) return json(res, 404, { error: 'rep', message: 'המתרים לא נמצא' }); to = R1.id; }
        /* המוקד שרשם את הרכישה (center_id): נשאר, משתנה או מוסר. כך רכישה נזקפת גם למתרים וגם למוקד */
        let ctr = o.center_id || null; if (b.center !== undefined) { if (b.center === '' || b.center == null) ctr = null; else { const C1 = (await db('auction_rep?id=eq.' + (+b.center || 0) + '&sale_id=eq.' + s.id + '&select=id&limit=1').catch(() => []))[0]; if (!C1) return json(res, 404, { error: 'center', message: 'המוקד לא נמצא' }); ctr = C1.id; } }
        if (ctr && ctr === to) ctr = null; /* אותו נציג: לא נספר פעמיים */
        if ((o.rep_id || null) === to && (o.center_id || null) === ctr) return json(res, 200, { ok: true, same: true });
        const A0 = o.answers || {}, log = [...(A0.repLog || []), { from: o.rep_id || null, to, ...((o.center_id || null) !== ctr ? { cfrom: o.center_id || null, cto: ctr } : {}), by: u.email, at: new Date().toISOString(), note: clean(b.note, 200) }].slice(-20);
        await db('auction_order?id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ rep_id: to, rep_src: to ? 'admin' : null, center_id: ctr, answers: { ...A0, repLog: log } }) });
        drop(s.slug); return json(res, 200, { ok: true });
      }
      /* עריכת כרטיסים בהזמנה ששולמה (מנהלי המכירה): ביטול כרטיסים בודדים, או הוספת כרטיסים. כל שינוי נרשם ב-callback.edits */
      if (b.do === 'tkInfo' || b.do === 'tkVoid' || b.do === 'tkAdd' || b.do === 'tkChange') {
        if (!canManage(s, u)) return json(res, 403, { error: 'owner', message: 'רק מנהלי המכירה יכולים לשנות כרטיסים' }); /* בעל המכירה, המיילים שרשומים כמנהלים בהגדרות, ובעלי האתר */
        const R = b.do === 'tkInfo' ? await orderInfo(s, o) : await orderChange(s, o, b, u.email); return json(res, R.status || 200, R.body);
      }
      if (b.do === 'lateRef') { if (o.status !== 'late') return json(res, 409, { error: 'state' });
        await db('auction_order?id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'refunded', callback: { ...(o.callback || {}), refund: { by: u.email, at: new Date().toISOString(), note: clean(b.note, 300), late: true } } }) });
        return json(res, 200, { ok: true }); }
      if (b.do === 'kcheck') { try { const r = await kesherPaid(s, id, b.tn); return json(res, r.status, r); } catch (e) { return json(res, 502, { error: 'kesher', message: String(e.message).slice(0, 160) }); } }
      if (b.do === 'refund') { if (o.status !== 'paid') return json(res, 409, { error: 'not paid' });
        if (!((await site()).cancel && (s.cfg || {}).allowCancel === true)) return json(res, 403, { error: 'nocancel', message: 'ביטול הזמנות לא מאופשר במכירה הזאת' });
        const D = await db('auction_draw?sale_id=eq.' + s.id + '&select=ticket_id&limit=5000'), T = await db('auction_ticket?order_id=eq.' + id + '&select=id&limit=5000');
        const won = new Set((D || []).map(d => d.ticket_id)); if ((T || []).some(t => won.has(t.id))) return json(res, 409, { error: 'won', message: 'אחד הכרטיסים בהזמנה כבר זכה בהגרלה' });
        await db('auction_ticket?order_id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ void: true }) });
        await db('auction_order?id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'refunded', callback: { ...(o.callback || {}), refund: { by: u.email, at: new Date().toISOString(), note: clean(b.note, 300) } } }) });
        notify(s, 'הזמנה בוטלה', '<p>ההזמנה ' + id.slice(2, 10) + ' (' + require('./_mail').escH(o.name || o.phone || '') + ', ' + (+o.amount) + ' ₪) בוטלה על ידי ' + u.email + '. הכרטיסים הוצאו מההגרלה.</p>').catch(() => {});
        return json(res, 200, { ok: true }); }
      const tk = o.status === 'paid' ? await ticketsOf(o, s) : []; delete o.ua; return json(res, 200, { order: o, tickets: tk });
    }
    if (a === 'manual') {
      if (!clean(b.name, 80)) return json(res, 400, { error: 'details', message: 'חסר שם' });
      const r = await makeOrder(s, { ...b, rep: b.rep || '', link: '' }, 'manual', null); if (r.error) return json(res, 400, r);
      if (b.paid !== false) await markPaid(r.order.id, { txn: 'manual:' + clean(b.method, 40), callback: { manual: true, by: u.email, method: clean(b.method, 40), note: clean(b.note, 300) } });
      return json(res, 200, { id: r.order.id, amount: r.order.amount });
    }
    if (a === 'report') return json(res, 200, await report(s));
    if (a === 'tickets') {
      /* מסך ההזמנות צריך רק את מספרי הכרטיסים לכל הזמנה: [הזמנה, מק"ט, מספר כרטיס], בלי שמות ופרטים (פי כמה קטן) */
      if (b.compact) { const T = await all('auction_ticket?sale_id=eq.' + s.id + '&void=is.false&select=serial,product_id,order_id&order=serial.asc'), pn = new Map(s.products.map(p => [p.id, p.num])); return json(res, 200, { t: T.map(t => [t.order_id.slice(2, 10), pn.get(t.product_id), t.serial]) }); }
      const T = await all('auction_ticket?sale_id=eq.' + s.id + '&void=is.false&select=serial,product_id,customer_id,order_id,pkg&order=serial.asc'), CU = await all('auction_customer?sale_id=eq.' + s.id + '&select=id,name,phone,city,addr'), OA = await all('auction_order?sale_id=eq.' + s.id + '&status=eq.paid&select=id,p2:answers->>phone2');
      const cu = new Map(CU.map(c => [c.id, c])), pn = new Map(s.products.map(p => [p.id, p])), p2 = new Map(OA.filter(o => o.p2).map(o => [o.id, o.p2]));
      return json(res, 200, { tickets: T.map(t => { const c = cu.get(t.customer_id) || {}, p = pn.get(t.product_id) || {}; return { serial: t.serial, num: p.num, product: p.name, name: c.name || '', phone: c.phone || '', city: c.city || '', addr: c.addr || '', phone2: p2.get(t.order_id) || '', order: t.order_id.slice(2, 10), pkg: t.pkg }; }) });
    }
    /* ===== הגרלות נוספות ===== */
    if (a === 'xList') {
      const X = (await db('auction_xdraw?sale_id=eq.' + s.id + '&select=*&order=sort.asc,id.asc&limit=100')) || [], W = (await db('auction_xwin?sale_id=eq.' + s.id + '&select=*&order=xdraw_id.asc,place.asc&limit=5000')) || [];
      const out = []; for (const x of X) out.push({ ...x, stat: await xStat(s, x), wins: W.filter(w => w.xdraw_id === x.id) });
      return json(res, 200, { x: out });
    }
    if (a === 'xSave') {
      const v = b.x || {}, name = String(v.name || '').trim().slice(0, 80), prize = String(v.prize || '').trim().slice(0, 120);
      if (!name) return json(res, 400, { error: 'name', message: 'חסר שם להגרלה' }); if (!prize) return json(res, 400, { error: 'prize', message: 'חסר במה זוכים' });
      const mode = v.mode === 'list' ? 'list' : v.mode === 'both' ? 'both' : 'range', hasR = mode !== 'list', hasL = mode !== 'range', row = { sale_id: s.id, name, prize, prizes: (Array.isArray(v.prizes) ? v.prizes : String(v.prizes || '').split('\n')).map(x => String(x).trim().slice(0, 120)).slice(0, 50), mode,
        r_from: hasR ? Math.max(0, Math.min(XMAX, Math.round(+v.from) || 0)) : null, r_to: hasR ? Math.max(0, Math.min(XMAX, Math.round(+v.to) || 0)) : null,
        rng: null, excl: String(v.excl || '').slice(0, 20000), cnt: Math.max(1, Math.min(50, Math.round(+v.cnt) || 1)), norep: v.norep !== false, live: !!v.live, updated_at: new Date().toISOString() };
      if (hasR && Array.isArray(v.ranges)) { /* כמה טווחים: ממוזגים וממוינים; r_from / r_to = הקצוות (לתצוגה ולהגרלות ישנות) */
        const L = []; for (const q of v.ranges.slice(0, 200)) { const f = Math.round(+(q || {}).from), to = Math.round(+(q || {}).to); if (!isFinite(f) || !isFinite(to) || String((q || {}).from).trim() === '' || String((q || {}).to).trim() === '') return json(res, 400, { error: 'range', message: 'יש טווח עם שדה ריק: צריך מספר התחלה ומספר סיום בכל שורה' }); if (to < f || to <= 0 || f < 0 || to > XMAX) return json(res, 400, { error: 'range', message: 'הטווח ' + f + '–' + to + ' לא תקין: "עד מספר" צריך להיות גדול או שווה ל"ממספר"' }); L.push([f, to]); }
        L.sort((a, b2) => a[0] - b2[0]); const M = []; for (const r of L) { const l = M[M.length - 1]; if (l && r[0] <= l[1] + 1) l[1] = Math.max(l[1], r[1]); else M.push(r.slice()); }
        if (!M.length) return json(res, 400, { error: 'range', message: 'צריך לפחות טווח אחד' });
        row.r_from = M[0][0]; row.r_to = M[M.length - 1][1]; row.rng = M.length > 1 ? M : null; }
      if (hasR && !(row.r_to >= row.r_from && row.r_to > 0)) return json(res, 400, { error: 'range', message: 'הטווח לא תקין: צריך מספר התחלה ומספר סיום' });
      if (hasL && v.list != null && String(v.list).length > 3e6) return json(res, 400, { error: 'big', message: 'הרשימה גדולה מדי' });
      let id = +v.id || 0;
      if (id) {
        const cur = ((await db('auction_xdraw?id=eq.' + id + '&sale_id=eq.' + s.id + '&select=id,mode,r_from,r_to,rng&limit=1')) || [])[0]; if (!cur) return json(res, 404, { error: 'nf' });
        const hasW = ((await db('auction_xwin?xdraw_id=eq.' + id + '&select=id&limit=1')) || []).length;
        if (hasW && (cur.mode !== mode || (hasL && v.list != null) || (hasR && JSON.stringify(xRng(cur)) !== JSON.stringify(xRng(row))))) return json(res, 409, { error: 'locked', message: 'כבר הוגרלו זוכים: אי אפשר לשנות את המשתתפים (אפשר לשנות שם, פרס, מוחרגים וכמות זוכים)' });
        await db('auction_xdraw?id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(row) });
      } else { const r = await db('auction_xdraw', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) }); id = r[0].id; }
      let loaded = null; if (hasL && v.list != null) { const r = await db('rpc/auction_xload', { method: 'POST', body: JSON.stringify({ p_x: id, p_text: String(v.list) }) }); loaded = +(Array.isArray(r) ? r[0] : r) || 0; }
      if (mode === 'range') await db('auction_xent?xdraw_id=eq.' + id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }).catch(() => {});
      return json(res, 200, { ok: true, id, loaded });
    }
    if (a === 'xDel') {
      const id = +b.id || 0; if (((await db('auction_xwin?xdraw_id=eq.' + id + '&select=id&limit=1')) || []).length) return json(res, 409, { error: 'locked', message: 'בהגרלה הזאת כבר יש זוכים, ולכן היא לא נמחקת (תיעוד)' });
      await db('auction_xdraw?id=eq.' + id + '&sale_id=eq.' + s.id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }); return json(res, 200, { ok: true });
    }
    if (a === 'xDraw') {
      const x = ((await db('auction_xdraw?id=eq.' + (+b.id || 0) + '&sale_id=eq.' + s.id + '&select=*&limit=1')) || [])[0]; if (!x) return json(res, 404, { error: 'nf' });
      const W = (await db('auction_xwin?xdraw_id=eq.' + x.id + '&select=place&order=place.desc&limit=1')) || [], place = (W[0] ? +W[0].place : 0) + 1;
      if (place > x.cnt) return json(res, 409, { error: 'done', message: 'כבר הוגרלו כל ' + x.cnt + ' הזוכים בהגרלה הזאת' });
      const p = await xPick(s, x); if (!p) return json(res, 409, { error: 'empty', message: 'אין משתתפים להגרלה (אחרי המוחרגים והזוכים הקודמים)' });
      const row = { xdraw_id: x.id, sale_id: s.id, place, num: p.num, name: p.name || null, info: p.info || null, by_email: (u && u.email) || null };
      const r = await db('auction_xwin', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) }).catch(e => ({ err: e }));
      if (!Array.isArray(r)) return json(res, 409, { error: 'retry', message: 'ההגרלה התנגשה עם הגרלה אחרת באותו רגע. נסו שוב' });
      if (x.live && cfgOf(s).live.on) { livePubBg(s); livePubBg(s, ROLL + 400); }
      return json(res, 200, { ok: true, win: r[0], prize: (x.prizes || [])[place - 1] || x.prize, roll: ROLL });
    }
    if (a === 'xWinEdit') {
      const v = { wname: String(b.wname || '').trim().slice(0, 80) || null, wphone: String(b.wphone || '').replace(/[^\d+]/g, '').slice(0, 15) || null };
      await db('auction_xwin?id=eq.' + (+b.id || 0) + '&sale_id=eq.' + s.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(v) }); return json(res, 200, { ok: true });
    }
    if (a === 'draw') { const r = await doDraw(s, u, b); return json(res, r.status, r); }
    if (a === 'livePub') { const ok = await livePub(s).catch(() => false); return json(res, 200, { ok }); } /* מהניהול, בסוף הערבוב: עדכון הקובץ של הצפייה החיה עם הזוכה */
    if (a === 'draws') {
      const W = await db('auction_draw?sale_id=eq.' + s.id + '&select=*&order=id.asc&limit=5000') || [];
      const TS = await tStats(s), by = {};
      if (TS) Object.keys(TS.a || {}).forEach(k => { by[k] = +TS.a[k] || 0; }); else (await all('auction_ticket?sale_id=eq.' + s.id + '&void=is.false&select=product_id')).forEach(t => { by[t.product_id] = (by[t.product_id] || 0) + 1; });
      return json(res, 200, { open: isOpen(s), draws: await withWho(s, W), counts: by, altPub: (s.cfg || {}).altPub || {}, namePub: (s.cfg || {}).namePub || {}, namePol: { auto: false, ono: true, tail: true, pre: '', ...((s.cfg || {}).namePol || {}) }, winNames: (s.cfg || {}).winNames || '' });
    }
    /* פרסום שם של זוכה: name = השם לפרסום (כפי שנרשם, או מתוקן). בלי name: הסתרה חוזרת. מקבל עד 30 בבת אחת (ids) */
    if (a === 'namePub') {
      const ids = (Array.isArray(b.ids) ? b.ids : [b.id]).map(Number).filter(x => x > 0).slice(0, 30); if (!ids.length) return json(res, 400, { error: 'id' });
      const D = await db('auction_draw?sale_id=eq.' + s.id + '&id=in.(' + ids.join(',') + ')&select=id,customer_id,ticket_id') || []; if (!D.length) return json(res, 404, { error: 'no' });
      const s0 = await load(s.slug, true), np = { ...(((s0 || s).cfg || {}).namePub || {}) }, hide = b.name === null || b.hide;
      let CU = new Map(); if (!hide && (b.name == null || b.name === '')) { const W = await withWho(s, D); CU = new Map(W.map(w => [w.id, w.name])); } /* השם מהרכישה של הכרטיס הזוכה */
      for (const d of D) { if (hide) { delete np[d.id]; continue; } const n = clean(b.name != null && b.name !== '' ? b.name : CU.get(d.id) || '', 80).replace(/\s+/g, ' ').trim(); if (n) np[d.id] = { n, ...(b.nt ? { nt: true } : {}), ...(b.fl ? { fl: true } : {}), by: u.email, at: new Date().toISOString() }; }
      await db('auction_sale?id=eq.' + s.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ cfg: { ...((s0 || s).cfg || {}), namePub: np }, updated_at: new Date().toISOString() }) }); drop(s.slug);
      if (cfgOf(s).live.on) { const s2 = await load(s.slug, true).catch(() => null); if (s2) livePubBg(s2); }
      return json(res, 200, { namePub: np });
    }
    /* זוכה חלופי מתפרסם ברשימת הזוכים רק אחרי אישור מפורש של המנהל, ובמקום הזוכה בהגרלה שבחר */
    if (a === 'altPub') {
      const id = +b.id, round = Math.max(0, +b.round || 0);
      const D = await db('auction_draw?sale_id=eq.' + s.id + '&id=eq.' + id + '&kind=eq.reserve&select=id,product_id&limit=1'), d = D && D[0];
      if (!d) return json(res, 404, { error: 'no' });
      const p = s.products.find(x => x.id === d.product_id); if (round && (!p || round > (+p.draws || 1))) return json(res, 400, { error: 'round' });
      const ap = { ...((s.cfg || {}).altPub || {}) };
      if (round) { Object.keys(ap).forEach(k => { if (ap[k].p === d.product_id && ap[k].r === round) delete ap[k]; }); ap[id] = { p: d.product_id, r: round, by: u.email, at: new Date().toISOString() }; } else delete ap[id];
      await db('auction_sale?id=eq.' + s.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ cfg: { ...s.cfg, altPub: ap }, updated_at: new Date().toISOString() }) }); drop(s.slug);
      return json(res, 200, { altPub: ap });
    }
    if (a === 'mediaUrl') {
      /* העלאת תמונה / לוגו / סרטון / תמונת מוצר ישירות מהדפדפן לאחסון הציבורי של האתר */
      const K = { logo: /^(png|jpe?g|webp|svg)$/, banner: /^(png|jpe?g|webp)$/, product: /^(png|jpe?g|webp)$/, video: /^(mp4|webm|mov)$/ }, kind = String(b.kind || ''), ext = String(b.ext || '').toLowerCase();
      if (!K[kind] || !K[kind].test(ext)) return json(res, 400, { error: 'type', message: 'סוג קובץ לא נתמך' });
      const M = require('./_r2').mediaPut('auction/' + s.id + '/' + kind + '-' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex') + '.' + ext);
      if (!M) return json(res, 503, { error: 'storage', message: 'אחסון הקבצים לא מוגדר באתר' }); return json(res, 200, M);
    }
    if (a === 'audioUrl') {
      /* הקלטה למוצר (product) או לחבילה (pkg: "זכיתם ב..." של החבילה) */
      const k = b.pkg ? s.pkgs.find(x => String(x.id) === String(b.pkg)) : null; if (b.pkg && !k) return json(res, 404, { error: 'pkg' });
      const p = k ? null : s.products.find(x => String(x.id) === String(b.product)); if (!k && !p) return json(res, 404, { error: 'product' });
      const ext = /^(mp3|wav|m4a|ogg)$/.test(String(b.ext || '')) ? b.ext : 'mp3', R = require('./_r2'), M = R.mediaPut('auction/' + s.id + '/' + (k ? (b.what === 'name' ? 'kn' : 'k') + k.id : 'p' + p.num) + '-' + Date.now().toString(36) + '.' + ext);
      if (!M) return json(res, 503, { error: 'storage', message: 'אחסון הקבצים לא מוגדר באתר' }); return json(res, 200, M);
    }
    /* כתיבת הגדרות השלוחה (ext.ini) בימות ישירות מהאתר. מחליף את כל הקובץ הקיים */
    if (a === 'ivrApply') {
      const iv = (s.cfg || {}).ivr || {}, hd = iv.hold || {};
      if (!iv.token || !iv.path) return json(res, 400, { error: 'ivr', message: 'צריך להזין קודם את הטוקן ואת מספר השלוחה, ולשמור' });
      if (!iv.key) return json(res, 400, { error: 'key', message: 'חסר מפתח שלוחה, יש לשמור את הגדרות הטלפון' });
      /* השלוחה הראשית, ושלוחה נוספת לכל סוג שהוגדר לו מספר (כניסה ישירה: mode=num / list / auto / menu). כולן מפנות לאותו קוד */
      const mk = m => { const L = ['type=api', 'api_link=' + SITE() + '/api/pricing?c=_auctionivr', 'api_add_0=s=' + s.slug, 'api_add_1=k=' + iv.key]; if (m) L.push('api_add_2=mode=' + m);
        if (hd.on) { L.push('api_wait_answer_music_on_hold=yes', 'api_wait_answer_music_on_hold_continue_all_sends=yes'); if (hd.name) L.push('api_wait_answer_music_on_hold_different=' + hd.name); } return L; };
      const targets = [[iv.path, '']].concat(Object.entries(iv.ext || {}).map(([m, pth]) => [pth, m])), done = [];
      for (const [pth, m] of targets) {
        const lines = mk(m), fd = new URLSearchParams({ token: iv.token, what: 'ivr2:/' + String(pth).replace(/^\/+|\/+$/g, '') + '/ext.ini', contents: lines.join('\n') });
        try {
          const r = await fetch('https://www.call2all.co.il/ym/api/UploadTextFile', { method: 'POST', body: fd, signal: AbortSignal.timeout(20000) }), t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {}
          if (!j || (j.responseStatus && j.responseStatus !== 'OK')) return json(res, 502, { error: 'yemot', done, message: 'ימות המשיח החזירה שגיאה בשלוחה ' + pth + ': ' + String((j && (j.message || j.responseStatus)) || t).slice(0, 140) });
        } catch (e) { return json(res, 502, { error: 'yemot', done, message: 'לא הצלחנו להגיע לימות המשיח (שלוחה ' + pth + '): ' + String(e.message).slice(0, 100) }); }
        done.push(pth);
      }
      return json(res, 200, { ok: true, done, lines: mk('') });
    }
    /* מוזיקת המתנה לשרת: מועלית באתר, ומשם לתיקיית השלוחה בימות (שם הקובץ נרשם אוטומטית ב-ext.ini) */
    if (a === 'holdUrl' || a === 'holdSet') {
      if (a === 'holdUrl') {
        const ext = /^(mp3|wav|m4a|ogg)$/.test(String(b.ext || '')) ? b.ext : 'mp3', M = require('./_r2').mediaPut('auction/' + s.id + '/hold-' + Date.now().toString(36) + '.' + ext);
        if (!M) return json(res, 503, { error: 'storage', message: 'אחסון הקבצים לא מוגדר באתר' }); return json(res, 200, M);
      }
      const MD = require('./_r2').media(), url = String(b.url || ''), iv = { ...((s.cfg || {}).ivr || {}) }; let warn = '';
      if (url && !(MD && url.indexOf(MD.url + '/auction/' + s.id + '/') === 0)) return json(res, 400, { error: 'url' });
      const oh = iv.hold || {}, fo = holdFolder(b.folder != null ? b.folder : oh.folder);
      if (!url) iv.hold = { on: !!oh.on, name: oh.name || '', folder: fo };
      else {
        /* הקובץ עולה לתיקייה שנבחרה (ברירת מחדל HoldApi, מתחת לשורש המערכת). בניהול של ימות צריך ללחוץ עליה קליק ימני ו"יצירת מוזיקה בהמתנה", ואת השם שנוצר לרשום באתר */
        const nm = 'hold' + s.id; iv.hold = { on: !!oh.on, name: oh.name || '', folder: fo, url };
        if (iv.token && iv.path) {
          try { const f = await fetch(url, { signal: AbortSignal.timeout(30000) }); if (!f.ok) throw new Error('fetch ' + f.status); await ymUpload(iv.token, 'ivr2:/' + fo + '/' + nm + '.wav', await f.arrayBuffer()); iv.hold.y = true; }
          catch (e) { warn = 'ההעלאה לימות המשיח נכשלה: ' + String(e.message).slice(0, 120); }
        } else warn = 'הקובץ נשמר באתר. כדי שיועלה לימות, צריך להזין בהגדרות הטלפון את הטוקן ואת מספר השלוחה, ולהעלות שוב';
      }
      await db('auction_sale?id=eq.' + s.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ cfg: { ...s.cfg, ivr: iv }, updated_at: new Date().toISOString() }) }); drop(s.slug);
      return json(res, 200, { ok: true, warn, hold: iv.hold });
    }
    /* הקלטה להודעת שיחה: לחלק קבוע (idx), או אחת לכל ההודעה (idx='all', מחליפה את כל הטקסט). אפשר גם לסמן "בלי טקסט" (mute) */
    /* חלקים נוספים להודעה (cfg.ivrAdd[key] = [{t} טקסט | {url, y} הקלטה, b: לפני ההודעה]): עד 6 לכל הודעה */
    /* הקלטות מערכת של ימות בסליקה (M1600 וכו'): מועלות לכל שלוחה שמפנה למכירה הזאת, בכל הקווים */
    if (/^sys(Url|Set|Exts|List|Push)$/.test(a)) {
      const iv = (s.cfg || {}).ivr || {}, SY = { recs: {}, exts: '', gone: [], ...((s.cfg || {}).ivrSys || {}) }, save = async v => { await db('auction_sale?id=eq.' + s.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ cfg: { ...s.cfg, ivrSys: v }, updated_at: new Date().toISOString() }) }); drop(s.slug); };
      const code = String(b.code || '').toUpperCase(), okCode = /^M\d{4}$/.test(code);
      const allExts = async () => { const D = ((await db('auction_ivr_ext?sale_id=eq.' + s.id + '&select=ext,seen_at&order=ext.asc').catch(() => [])) || []).map(x => x.ext), M = String(SY.exts || '').split(/[\s,]+/).map(x => x.replace(/[^\d/]/g, '').replace(/^\/+|\/+$/g, '')).filter(Boolean), X = [iv.path, iv.payPath].concat(Object.values(iv.ext || {})).filter(Boolean);
        return { seen: D, manual: M, all: [...new Set(D.concat(M, X))].slice(0, 60) }; };
      if (a === 'sysUrl') { if (!okCode) return json(res, 400, { error: 'code' }); const ext = /^(mp3|wav|m4a|ogg)$/.test(String(b.ext || '')) ? b.ext : 'mp3', M = require('./_r2').mediaPut('auction/' + s.id + '/sys-' + code + '-' + Date.now().toString(36) + '.' + ext); if (!M) return json(res, 503, { error: 'storage', message: 'אחסון הקבצים לא מוגדר באתר' }); return json(res, 200, M); }
      if (a === 'sysSet') { if (!okCode) return json(res, 400, { error: 'code' }); const url = String(b.url || ''), MD = require('./_r2').media(), recs = { ...SY.recs }; let gone = (SY.gone || []).filter(x => x !== code);
        if (url) { if (!(MD && url.indexOf(MD.url + '/auction/' + s.id + '/') === 0)) return json(res, 400, { error: 'url' }); recs[code] = { url, at: new Date().toISOString() }; } else { delete recs[code]; gone = gone.concat(code); }
        const v = { ...SY, recs, gone }; await save(v); return json(res, 200, { ok: true, ivrSys: v }); }
      if (a === 'sysExts') { const v = { ...SY, exts: String(b.exts || '').replace(/[^\d/,\s]/g, '').slice(0, 400) }; await save(v); return json(res, 200, { ok: true, ivrSys: v, ...(await allExts()) }); }
      if (a === 'sysList') return json(res, 200, { ok: true, ivrSys: SY, ...(await allExts()) });
      /* העלאה: בכל קריאה עד 4 שלוחות (קו × שלוחה), כדי לא לחרוג ממגבלת הבקשות. רק לשלוחה שה-ext.ini שלה מפנה למכירה הזאת */
      const E = await allExts(), L = ivLines(iv), T = []; E.all.forEach(e => L.forEach(l => T.push([e, l])));
      if (!L.length) return json(res, 400, { error: 'ivr', message: 'חסר טוקן של ימות בהגדרות הטלפון' }); if (!T.length) return json(res, 400, { error: 'none', message: 'עוד לא זוהו שלוחות. הן מזוהות אוטומטית בכל שיחה, ואפשר גם לכתוב אותן ידנית' });
      const from = Math.max(0, +b.from || 0), part = T.slice(from, from + 4), rep = [], bufs = {}, cc = iv.cc || {};
      for (const [c0, r] of Object.entries(SY.recs || {})) { try { const f = await fetch(r.url, { signal: AbortSignal.timeout(20000) }); if (!f.ok) throw new Error('fetch ' + f.status); bufs[c0] = await f.arrayBuffer(); } catch (e) { rep.push(c0 + ': ' + String(e.message).slice(0, 60)); } }
      const YM = 'https://www.call2all.co.il/ym/api/', SK = 0;
      for (const [e, l] of part) { const nm = (l.n ? 'קו ' + (l.n + 1) : 'הקו הראשי') + ' ' + e;
        try { const r = await fetch(YM + 'GetTextFile?' + new URLSearchParams({ token: l.token, what: 'ivr2:/' + e + '/ext.ini' }), { signal: AbortSignal.timeout(15000) }), j = await r.json().catch(() => null), ini = String((j && j.contents) || '');
          if (!/_auctionivr/.test(ini) || ini.indexOf('s=' + s.slug) < 0) { rep.push(nm + ': לא שלוחה של המכירה בקו הזה, דילגנו'); continue; }
          for (const [c0, buf] of Object.entries(bufs)) await ymUpload(l.token, 'ivr2:/' + e + '/' + c0 + '.wav', buf);
          for (const c0 of (SY.gone || [])) await fetch(YM + 'FileAction?' + new URLSearchParams({ token: l.token, action: 'delete', what: 'ivr2:/' + e + '/' + c0 + '.wav' }), { signal: AbortSignal.timeout(15000) }).catch(() => {});
          /* שורות שהמערכת מנהלת ב-ext.ini: דילוג על מספר האישור, קטגוריה בנדרים, שם בעל הכרטיס (זיהוי דיבור של ימות). שורה שהוגדרה ידנית עם ערך אחר מוחלפת */
          const lines = ini.split(/\r?\n/), WANT = {}, PG = String(((s.cfg || {}).pay || {}).groupe || '').replace(/[\r\n]/g, ' ').trim();
          if (cc.skipOk) { WANT.credit_card_skip_play_ok_number = 'yes'; WANT.credit_card_menu_another_confirmation_number_hearing = 'no'; }
          if (cc.sendCat && PG) WANT.credit_card_category_nedarim_plus = PG;
          if (cc.nameStt) WANT.credit_card_name_stt = 'yes';
          /* api_say_tts כבר לא נכתב: ימות משמיעים את מה שזוהה, ואנחנו רק מבקשים אישור. נשאר ברשימה המנוהלת כדי שיוסר משלוחה שבה נכתב */
          const MK = ['credit_card_skip_play_ok_number', 'credit_card_menu_another_confirmation_number_hearing', 'credit_card_category_nedarim_plus', 'credit_card_name_stt', 'api_say_tts'], keyOf = x => x.split('=')[0].trim();
          const ok0 = Object.keys(WANT).every(k => lines.includes(k + '=' + WANT[k])) && !lines.some(x => MK.includes(keyOf(x)) && !(keyOf(x) in WANT));
          let nl = null; if (!ok0) nl = lines.filter(x => !MK.includes(keyOf(x))).concat(Object.keys(WANT).map(k => k + '=' + WANT[k]));
          if (nl) { const w = await fetch(YM + 'UploadTextFile', { method: 'POST', body: new URLSearchParams({ token: l.token, what: 'ivr2:/' + e + '/ext.ini', contents: nl.filter((x, i) => x.trim() || i < nl.length - 1).join('\n') }), signal: AbortSignal.timeout(15000) }), wj = await w.json().catch(() => null); if (!wj || wj.responseStatus !== 'OK') throw new Error('עדכון ext.ini: ' + String((wj && (wj.message || wj.responseStatus)) || w.status).slice(0, 60)); }
          rep.push(nm + ': עודכן'); } catch (er) { rep.push(nm + ': ' + String(er.message).slice(0, 80)); } }
      const next = from + part.length < T.length ? from + part.length : 0;
      if (!next && (SY.gone || []).length) await save({ ...SY, gone: [] });
      return json(res, 200, { ok: true, total: T.length, next, rep });
    }
    /* קבלות ועדכון קטגוריה לתשלומים בטלפון שכבר עברו: one = הזמנה אחת לבדיקה. אחרת עד 5 בכל קריאה (from) */
    /* חיבור עדכוני העסקאות של מוסד הארגון בנדרים לאתר (SetWebhook). כתובת קיימת אחרת לא נדרסת בלי אישור (force) */
    if (a === 'nedPull') return json(res, 200, await nedPull(s, true));
    if (a === 'nedHookSet') {
      const P = (s.cfg || {}).pay || {}; if (!P.apiKey || !P.mosad) return json(res, 400, { error: 'key', message: 'חסר מפתח API או מספר מוסד בהגדרות הסליקה' });
      const url = (env('SITE_URL') || 'https://www.myluach.org').replace(/\/$/, '') + '/api/nedarim-callback?au=' + s.slug;
      const q = new URLSearchParams({ Action: 'SetWebhook', MosadId: String(P.mosad), ApiPassword: P.apiKey, Type: 'Transaction', Url: url }); if (b.force) q.set('Force', '1');
      try { const r = await fetch('https://matara.pro/nedarimplus/Reports/Manage3.aspx', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: q.toString(), signal: AbortSignal.timeout(20000) }), j = JSON.parse(await r.text());
        return json(res, 200, { ok: j.Result === 'OK', url, existing: j.Existing || '', message: j.Message || '', changed: j.Changed }); } catch (e) { return json(res, 502, { error: 'ned', message: 'אין תשובה מנדרים: ' + e.message }); }
    }
    /* קבלה בנדרים על תשלום שלא באשראי רגיל: לרכישה אחת (one, עם type/asmahta/skipDouble לבחירה), רשימת הממתינות (list), או עד 4 בלחיצה (all) */
    if (a === 'kioskPullNow') { const r = await kioskPull(s, 50); return json(res, 200, r); }
    if (a === 'kioskBad') { const L = (((await loadSetting('kioskbad:' + s.id).catch(() => null)) || {}).L || []).map(x => ({ at: x.at, why: x.why, raw: x.raw })); return json(res, 200, { L }); }
    if (a === 'nedAch') {
      const P = (s.cfg || {}).pay || {}; if (!P.apiKey) return json(res, 400, { error: 'key', message: 'חסר מפתח API של נדרים (npk_) בהגדרות הסליקה' });
      if (b.one) { if (!/^au[0-9a-f]{22}$/.test(String(b.one))) return json(res, 400, { error: 'id' }); const r = await nedAch(s, String(b.one), { type: b.type, asmahta: b.asmahta, skipDouble: !!b.skipDouble, rcpType: b.rcpType, force: !!b.force, by: u.email }).catch(e => ({ err: e.message })); return json(res, 200, r); }
      const L = ((await all('auction_order?sale_id=eq.' + s.id + '&status=eq.paid&amount=gt.0&or=(txn.like.rep:*,txn.like.manual:*)&select=id,no,amount,name,txn,cbm:callback->>method,cba:callback->ach&order=paid_at.asc')) || []).filter(o => achType({ txn: o.txn, callback: { method: o.cbm } }) && !(o.cba && o.cba.rcp === 'OK'));
      if (b.list) return json(res, 200, { ok: true, left: L.length, budget: await achBudget(s, false), list: L.slice(0, 300).map(o => ({ id: o.id, no: o.no, amount: +o.amount, name: o.name || '', type: ACH_T[achType({ txn: o.txn, callback: { method: o.cbm } })], err: (o.cba || {}).err || '' })) });
      const part = L.filter(o => !((o.cba || {}).err) || (o.cba || {}).q).slice(0, 4), out = [];
      for (const o of part) { if ((await achBudget(s, false)) <= 0) break; out.push({ no: o.no, ...(await nedAch(s, o.id, { by: u.email }).catch(e => ({ err: e.message }))) }); }
      return json(res, 200, { ok: true, out, left: Math.max(0, L.length - out.filter(x => x.ok).length), budget: await achBudget(s, false) });
    }
    if (a === 'nedFix') {
      const P = (s.cfg || {}).pay || {}; if (!P.apiKey) return json(res, 400, { error: 'key', message: 'חסר מפתח API של נדרים (npk_) בהגדרות הסליקה' });
      const L = ((await db('auction_order?sale_id=eq.' + s.id + '&status=eq.paid&channel=eq.phone&select=id,no,amount,callback&order=paid_at.asc&limit=1000')) || []).filter(o => nedTid(o) && (b.one ? o.id === b.one : ((o.callback || {}).ned || {}).rcp !== 'OK'));
      if (b.list) return json(res, 200, { ok: true, list: L.map(o => ({ id: o.id, no: o.no, amount: +o.amount, ned: (o.callback || {}).ned || null })) });
      const part = b.one ? L.slice(0, 1) : L.slice(0, 5), rep = [];
      for (const o of part) { const r = await nedPhone(s, o.id).catch(e => ({ err: e.message })); rep.push({ no: o.no, id: o.id, ...r }); }
      return json(res, 200, { ok: true, rep, left: b.one ? 0 : Math.max(0, L.length - part.length) });
    }
    if (a === 'msgAddSave' || a === 'msgAddUrl' || a === 'msgAddRec') {
      const IV = require('./_auction_ivr'), key = String(b.key || ''); if (!IV.MSG[key] && !(/^pkgWon@\d+$/.test(key) && s.pkgs.some(k => 'pkgWon@' + k.id === key))) return json(res, 400, { error: 'key' }); /* pkgWon@<חבילה>: הודעה נוספת לחבילה אחת, סביב "זכיתם ב..." */
      const AD = { ...((s.cfg || {}).ivrAdd || {}) }, cur = Array.isArray(AD[key]) ? AD[key] : [], iv = (s.cfg || {}).ivr || {}; let warn = '';
      if (a === 'msgAddUrl') { const ext = /^(mp3|wav|m4a|ogg)$/.test(String(b.ext || '')) ? b.ext : 'mp3', M = require('./_r2').mediaPut('auction/' + s.id + '/x-' + key + '-' + Date.now().toString(36) + '.' + ext);
        if (!M) return json(res, 503, { error: 'storage', message: 'אחסון הקבצים לא מוגדר באתר' }); return json(res, 200, M); }
      let L;
      if (a === 'msgAddRec') {
        const MD = require('./_r2').media(), url = String(b.url || ''); if (!url || !(MD && url.indexOf(MD.url + '/auction/' + s.id + '/') === 0)) return json(res, 400, { error: 'url' });
        if (cur.length >= 6) return json(res, 400, { error: 'max', message: 'אפשר עד 6 חלקים נוספים להודעה' });
        const it = { url, b: !!b.before };
        if (iv.token && recDirOf(iv)) { try { const f = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (!f.ok) throw new Error('fetch ' + f.status); const buf = await f.arrayBuffer(), nm = 'ax' + s.id + key.toLowerCase().replace(/[^a-z0-9]/g, '') + Date.now().toString(36);
          await ymUploadAll(iv, nm, buf).catch(e => { if (!e.extra) throw e; warn = 'הועלה לקו הראשי. ' + e.message; }); it.y = nm; } catch (e) { warn = 'ההעלאה לימות המשיח נכשלה: ' + String(e.message).slice(0, 120); } }
        else warn = 'הקובץ נשמר באתר. כדי שיושמע בטלפון, צריך להזין בהגדרות הטלפון את הטוקן של ימות ואת תיקיית ההקלטות';
        L = cur.concat(it);
      } else {
        /* שמירת הרשימה: טקסטים חדשים או ערוכים, סדר, מיקום, ומחיקה. הקלטות נשמרות רק אם כבר קיימות (לפי הכתובת) */
        L = (Array.isArray(b.items) ? b.items : []).slice(0, 6).map(x => { x = x || {}; if (x.url) { const o = cur.find(c => c.url === x.url); return o ? { url: o.url, ...(o.y ? { y: o.y } : {}), b: !!x.b } : null; } const tx = clean(x.t || '', 300).replace(/[=&"<>]/g, ' ').trim(); return tx ? { t: tx, b: !!x.b } : null; }).filter(Boolean);
      }
      if (L.length) AD[key] = L; else delete AD[key];
      await db('auction_sale?id=eq.' + s.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ cfg: { ...s.cfg, ivrAdd: AD }, updated_at: new Date().toISOString() }) }); drop(s.slug);
      return json(res, 200, { ok: true, warn, ivrAdd: AD });
    }
    if (a === 'msgAudioUrl' || a === 'msgAudioSet') {
      const IV = require('./_auction_ivr'), key = String(b.key || ''), def = IV.MSG[key], isAll = b.idx === 'all', idx = isAll ? 0 : Math.floor(+b.idx || 0), part = def && !isAll && IV.partsOf(def[1])[idx];
      if (!def || (!isAll && (!part || !part.s))) return json(res, 400, { error: 'key', message: 'אי אפשר להעלות שמע לחלק הזה' });
      const ak = isAll ? key + '#all' : key + '#' + idx, tag = isAll ? 'all' : String(idx);
      if (a === 'msgAudioUrl') {
        const ext = /^(mp3|wav|m4a|ogg)$/.test(String(b.ext || '')) ? b.ext : 'mp3', M = require('./_r2').mediaPut('auction/' + s.id + '/m-' + key + tag + '-' + Date.now().toString(36) + '.' + ext);
        if (!M) return json(res, 503, { error: 'storage', message: 'אחסון הקבצים לא מוגדר באתר' }); return json(res, 200, M);
      }
      const MD = require('./_r2').media(), url = String(b.url || '');
      if (url && !(MD && url.indexOf(MD.url + '/auction/' + s.id + '/') === 0)) return json(res, 400, { error: 'url' });
      const ia = { ...((s.cfg || {}).ivrAudio || {}) }, iv = (s.cfg || {}).ivr || {}; let warn = '';
      if (b.mute) ia[ak] = { mute: true };
      else if (!url) { delete ia[ak]; if (idx === 0 && !isAll) delete ia[key]; }
      else if (iv.token && recDirOf(iv)) {
        try { const f = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (!f.ok) throw new Error('fetch ' + f.status); const buf = await f.arrayBuffer(), nm = 'am' + s.id + key.toLowerCase() + tag;
          await ymUploadAll(iv, nm, buf).catch(e => { if (!e.extra) throw e; warn = 'הועלה לקו הראשי. ' + e.message; }); ia[ak] = { url, y: nm }; if (idx === 0 && !isAll) delete ia[key]; }
        catch (e) { warn = 'ההעלאה לימות המשיח נכשלה: ' + String(e.message).slice(0, 120); ia[ak] = { url }; }
      } else { ia[ak] = { url }; warn = 'הקובץ נשמר באתר. כדי שיושמע בטלפון, צריך להזין בהגדרות הטלפון את הטוקן של ימות ואת מספר השלוחה'; }
      await db('auction_sale?id=eq.' + s.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ cfg: { ...s.cfg, ivrAudio: ia }, updated_at: new Date().toISOString() }) }); drop(s.slug);
      return json(res, 200, { ok: true, warn, ivrAudio: ia });
    }
    /* קובץ שקט (sil<שניות>) בתיקיית ההקלטות בכל הקווים: מושמע אחרי הקשת מספר מוצר (cfg.ivr.prodWait) */
    if (a === 'ivrSil') {
      const iv = (s.cfg || {}).ivr || {}, n = silN(iv);
      if (!iv.token || !recDirOf(iv)) return json(res, 400, { error: 'ivr', message: 'צריך להזין קודם את הטוקן ואת מספר השלוחה, ולשמור' });
      if (!n) return json(res, 400, { error: 'ivr', message: 'ההשהיה כבויה (0 שניות)' });
      try { const warn = await silUpload(s, n); return json(res, 200, { ok: true, warn }); } catch (e) { return json(res, 502, { error: 'yemot', message: 'ההעלאה לימות נכשלה: ' + String(e.message).slice(0, 120) }); }
    }
    /* העתקת כל ההקלטות שכבר הועלו לקווים הנוספים (12 קבצים בכל בקשה, from = המקום ברשימה) */
    if (a === 'ivrSync') {
      const iv = (s.cfg || {}).ivr || {}, dest = ivLines(iv).filter(x => x.n > 0 || b.main);
      if (!recDirOf(iv)) return json(res, 400, { error: 'ivr', message: 'חסרה תיקיית ההקלטות' }); if (!dest.length) return json(res, 400, { error: 'none', message: 'אין קו להעתקה' });
      const L = []; Object.values((s.cfg || {}).ivrAudio || {}).forEach(x => { if (x && x.y && x.url) L.push([x.y, x.url]); }); Object.values((s.cfg || {}).ivrAdd || {}).forEach(A2 => (A2 || []).forEach(x => { if (x && x.y && x.url) L.push([x.y, x.url]); }));
      s.products.forEach(p => { if ((p.cfg || {}).y && p.audio) L.push([p.cfg.y, p.audio]); });
      s.pkgs.forEach(k => { const c = k.cfg || {}; if (c.y && c.audio) L.push([c.y, c.audio]); if (c.yn && c.audioName) L.push([c.yn, c.audioName]); });
      const from = Math.max(0, +b.from || 0), part = L.slice(from, from + 12), fail = [];
      for (const [nm, url] of part) { try { const f = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (!f.ok) throw new Error('fetch ' + f.status); const buf = await f.arrayBuffer(); for (const d of dest) await ymUpload(d.token, 'ivr2:/' + d.path + '/' + nm + '.wav', buf); } catch (e) { fail.push(nm + ': ' + String(e.message).slice(0, 60)); } }
      return json(res, 200, { ok: true, total: L.length, next: from + part.length < L.length ? from + part.length : 0, fail, dest: dest.map(x => (x.n ? 'קו ' + (x.n + 1) : 'הקו הראשי') + ' (' + x.path + ')') });
    }
    if (a === 'audioSet' && b.pkg) {
      const k = s.pkgs.find(x => String(x.id) === String(b.pkg)); if (!k) return json(res, 404, { error: 'pkg' });
      const MD = require('./_r2').media(), url = String(b.url || '');
      if (url && !(MD && url.indexOf(MD.url + '/auction/' + s.id + '/') === 0)) return json(res, 400, { error: 'url' });
      const cf = { ...(k.cfg || {}) }, iv = (s.cfg || {}).ivr || {}; let warn = '';
      const fA = b.what === 'name' ? 'audioName' : 'audio', fY = b.what === 'name' ? 'yn' : 'y'; /* name: הקלטה של שם החבילה; אחרת: הקלטה של "זכיתם ב..." */
      if (url && iv.token && recDirOf(iv)) {
        try { const f = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (!f.ok) throw new Error('fetch ' + f.status); const buf = await f.arrayBuffer(); const nm = 'au' + s.id + (b.what === 'name' ? 'kn' : 'k') + k.id;
          await ymUploadAll(iv, nm, buf).catch(e => { if (!e.extra) throw e; warn = 'הועלה לקו הראשי. ' + e.message; }); cf[fY] = nm; }
        catch (e) { warn = 'הקובץ נשמר באתר, אבל ההעלאה לימות המשיח נכשלה: ' + String(e.message).slice(0, 120); }
      } else if (url) warn = 'הקובץ נשמר באתר. כדי שיושמע בטלפון, צריך להזין בהגדרות הטלפון את הטוקן של ימות ואת מספר השלוחה';
      if (url) cf[fA] = url; else { delete cf[fA]; delete cf[fY]; }
      await db('auction_pkg?id=eq.' + k.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ cfg: cf }) }); drop(s.slug);
      return json(res, 200, { ok: true, warn });
    }
    if (a === 'audioSet') {
      const p = s.products.find(x => String(x.id) === String(b.product)); if (!p) return json(res, 404, { error: 'product' });
      const MD = require('./_r2').media(), url = String(b.url || '');
      if (url && !(MD && url.indexOf(MD.url + '/auction/' + s.id + '/') === 0)) return json(res, 400, { error: 'url' });
      const cf = { ...(p.cfg || {}) }; let warn = '';
      const iv = (s.cfg || {}).ivr || {};
      if (url && iv.token && recDirOf(iv)) {
        try { const f = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (!f.ok) throw new Error('fetch ' + f.status); const buf = await f.arrayBuffer(); const nm = 'au' + s.id + 'p' + p.num;
          await ymUploadAll(iv, nm, buf).catch(e => { if (!e.extra) throw e; warn = 'הועלה לקו הראשי. ' + e.message; }); cf.y = nm; }
        catch (e) { warn = 'הקובץ נשמר באתר, אבל ההעלאה לימות המשיח נכשלה: ' + String(e.message).slice(0, 120); }
      } else if (url) warn = 'הקובץ נשמר באתר. כדי שיושמע בטלפון, צריך להזין בהגדרות הטלפון את הטוקן של ימות ואת מספר השלוחה';
      if (!url) delete cf.y;
      await db('auction_product?id=eq.' + p.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ audio: url || null, cfg: cf }) }); drop(s.slug);
      return json(res, 200, { ok: true, warn, y: cf.y || '' });
    }
    return json(res, 400, { error: 'act' });
  } catch (e) {
    console.error('auction', a, e.message);
    return json(res, 500, { error: /relation|does not exist|42P01|42883/.test(e.message) ? 'setup' : 'server', message: /relation|does not exist|42P01|42883/.test(e.message) ? 'צריך להריץ את tools/supabase_auction.sql ב-Supabase' : 'שגיאה בשרת' });
  }
};
/* כל הקווים שמפעילים את המכירה: הקו הראשי (טוקן ותיקייה מהגדרות הטלפון) והקווים הנוספים. כל הקלטה עולה לכולם */
/* תיקיית ההקלטות: שדה נפרד (recDir, אפשר גם שם באנגלית כמו 999/Messages); ריק = תיקיית השלוחה הראשית */
const recDirOf = iv => (iv.recDir || iv.path || '').replace(/^\/+|\/+$/g, '');
const ivLines = iv => [{ token: iv.token }].concat(Array.isArray(iv.lines) ? iv.lines : []).filter(x => x && x.token).map((x, i) => ({ token: x.token, path: recDirOf(iv), n: i }));
/* השהיה אחרי הקשת מספר מוצר בטלפון (cfg.ivr.prodWait, ברירת מחדל שנייה אחת): קובץ שקט sil<שניות> בתיקיית ההקלטות בכל הקווים.
   מועלה אוטומטית בסוף שיחה (api/_auction_ivr.js) כשעוד לא הועלה, או מהניהול (ivrSil). עד שהוא מועלה (silY) לא משמיעים אותו */
function silN(iv) { iv = iv || {}; return iv.prodWait == null || iv.prodWait === '' ? 1 : Math.max(0, Math.min(4, Math.round(+iv.prodWait) || 0)); }
async function silUpload(s, n) {
  const iv0 = (s.cfg || {}).ivr || {}; if (!n || !iv0.token || !recDirOf(iv0)) return '';
  const sr = 8000, len = sr * n * 2, buf = Buffer.alloc(44 + len); buf.write('RIFF', 0); buf.writeUInt32LE(36 + len, 4); buf.write('WAVE', 8); buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(len, 40);
  let warn = ''; try { await ymUploadAll(iv0, 'sil' + n, buf); } catch (e) { if (!e.extra) throw e; warn = e.message; }
  /* שומרים רק את silY על ההגדרות העדכניות (כדי לא לדרוס שינוי שנעשה בינתיים בניהול) */
  const cur = (await db('auction_sale?id=eq.' + s.id + '&select=cfg&limit=1'))[0] || {}, cfg = cur.cfg || {};
  await db('auction_sale?id=eq.' + s.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ cfg: { ...cfg, ivr: { ...(cfg.ivr || {}), silY: n } }, updated_at: new Date().toISOString() }) }); drop(s.slug);
  return warn;
}
async function ymUploadAll(iv, nm, buf) { const L = ivLines(iv), bad = []; for (const x of L) { try { await ymUpload(x.token, 'ivr2:/' + x.path + '/' + nm + '.wav', buf); } catch (e) { if (x.token === iv.token) throw e; bad.push('קו ' + (x.n + 1) + ': ' + String(e.message).slice(0, 60)); } } if (bad.length) throw Object.assign(new Error('קו נוסף: ' + bad.join(' | ')), { extra: true }); }
/* העלאת קובץ שמע למערכת של הארגון בימות (עם הטוקן של המכירה) */
async function ymUpload(token, path, buf) {
  const fd = new FormData(); fd.append('token', token); fd.append('path', path); fd.append('convertAudio', '1'); fd.append('file', new Blob([buf]), path.split('/').pop());
  const r = await fetch('https://www.call2all.co.il/ym/api/UploadFile', { method: 'POST', body: fd, signal: AbortSignal.timeout(40000) });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {}
  if (!j || (j.responseStatus && j.responseStatus !== 'OK')) throw new Error((j && (j.message || j.responseStatus)) || r.status + ' ' + t.slice(0, 80));
}
module.exports.pkgIdsOf = pkgIdsOf; module.exports._hundred = { hpOf, drawSort, hundredGrant }; module.exports.silN = silN; module.exports.silUpload = silUpload;
module.exports.customer = customer; module.exports.orderDonor = orderDonor; module.exports.nedPhone = nedPhone; module.exports.nedHook = nedHook; module.exports.nedHookApply = nedHookApply; module.exports.nedPull = nedPull; module.exports.noteLive = PG.noteLive; module.exports.markPaid = markPaid; module.exports.phoneN = phoneN;; module.exports.drop = drop; module.exports.nedPaid = nedPaid; module.exports.notify = notify; module.exports.load = load; module.exports.tbOf = tbOf; module.exports.makeOrder = makeOrder; module.exports.cfgOf = cfgOf; module.exports.isOpen = isOpen; module.exports.repBy = repBy; module.exports.customer = customer; module.exports.nedPhone = nedPhone; module.exports.markPaid = markPaid; module.exports.pkgLive = pkgLive;
module.exports._live = { livePub, liveData, pubWho }; module.exports._chg = { orderChange, orderInfo, giftsSp }; module.exports._ach = { nedAch, achRun, achType };
module.exports.autoPaid = autoPaid;
module.exports.isCenter = isCenter; module.exports.permOf = permOf; module.exports.centerPhones = centerPhones;
