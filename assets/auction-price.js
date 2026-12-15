/* מכירה סינית: חישוב המחיר לפי המוצרים, הכמויות והחבילה. מקור אחד לדפדפן (window.AuctionPrice) ולשרת (api/_auction_core.js) */
(function (root) {
'use strict';
const r2 = n => Math.round(n * 100) / 100;
const MAXQ = 5000;

/* אילו מוצרים החבילה מכסה: רשימת מזהים, או הכול */
const covers = (pkg, id) => !Array.isArray(pkg.products) || !pkg.products.length || pkg.products.map(String).includes(String(id));

/* products: [{id, price, active, cfg}], pkg: שורת חבילה או null, items: [{p, n}]
   מחזיר { amount, count, lines: [{p, n, pkg}], left, pkgPrice, extra } או { error } */
function price(products, pkg, items, bpick) {
  const P = new Map((products || []).filter(p => p.active !== false).map(p => [String(p.id), p]));
  const want = new Map();
  for (const it of items || []) {
    const id = String(it && it.p), n = Math.floor(Number(it && it.n));
    if (!(n > 0)) continue;
    if (!P.has(id)) return { error: 'product', message: 'אחד המוצרים לא קיים במכירה' };
    want.set(id, (want.get(id) || 0) + n);
    if (want.get(id) > MAXQ) return { error: 'qty', message: 'כמות הכרטיסים גדולה מדי' };
  }
  const pm = pkg ? (+pkg.maxPer || +((pkg.cfg || {}).maxPer) || 0) : 0; /* מגבלה לכל מוצר בחבילה הזאת */
  /* מגבלה של המוצר עצמו: לא ניתן לקנות יותר. מגבלה של החבילה: החבילה מכסה עד pm כרטיסים לכל מוצר, ומה שמעבר בתשלום רגיל */
  for (const [id, n] of want) { const m1 = +((P.get(id).cfg || {}).maxPer) || 0; if (m1 && n > m1) return { error: 'max', message: 'אפשר לקנות עד ' + m1 + ' כרטיסים למוצר "' + P.get(id).name + '"' }; }
  const lines = new Map(); /* id → { n, pkg } */
  const add = (id, n, fromPkg) => { const L = lines.get(id) || { n: 0, pkg: 0 }; L.n += n; if (fromPkg) L.pkg += n; lines.set(id, L); };
  let extra = 0, left = null;
  const kind = pkg ? pkg.kind : '';
  if (!pkg) { for (const [id, n] of want) { add(id, n, false); extra += n * +P.get(id).price; } }
  else if (kind === 'free') {
    /* החבילה מכסה קודם את הכרטיסים היקרים (לטובת הרוכש). מה שמעבר לכמות, או מוצר שהחבילה לא חלה עליו: במחיר רגיל */
    let q = Math.max(0, Math.floor(+pkg.qty || 0));
    const order = [...want].sort((a, b) => +P.get(b[0]).price - +P.get(a[0]).price);
    for (const [id, n] of order) {
      const c = covers(pkg, id) ? Math.min(n, q, pm || Infinity) : 0;
      if (c) { add(id, c, true); q -= c; }
      if (n - c) { add(id, n - c, false); extra += (n - c) * +P.get(id).price; }
    }
    left = { tickets: q };
  } else if (kind === 'fixed') {
    /* הרכב קבוע: מה שהוגדר בחבילה (או qty כרטיסים, ברירת מחדל אחד, בכל מוצר שהחבילה חלה עליו: "כל הקטלוג"). כל מה שנבחר בנוסף: במחיר רגיל */
    const comp = Array.isArray(pkg.comp) && pkg.comp.length ? pkg.comp : [...P.keys()].filter(id => covers(pkg, id)).map(id => ({ p: id, n: Math.max(1, Math.floor(+pkg.qty || 1)) }));
    for (const c of comp) { const id = String(c.p), n = Math.floor(+c.n || 0); if (P.has(id) && n > 0) add(id, n, true); }
    for (const [id, n] of want) { add(id, n, false); extra += n * +P.get(id).price; }
  } else if (kind === 'credit') {
    /* לפי שווי: הכרטיסים של המוצרים שהחבילה חלה עליהם יורדים מהשווי. מה שמעבר: בתשלום רגיל */
    let cr = Math.max(0, +pkg.credit || 0);
    const order = [...want].sort((a, b) => +P.get(b[0]).price - +P.get(a[0]).price);
    for (const [id, n] of order) {
      const pr = +P.get(id).price, c0 = covers(pkg, id) && pr > 0 ? Math.min(n, Math.floor(cr / pr + 1e-9)) : (covers(pkg, id) && !pr ? n : 0), c = pm ? Math.min(c0, pm) : c0;
      if (c) { add(id, c, true); cr = r2(cr - c * pr); }
      if (n - c) { add(id, n - c, false); extra += (n - c) * pr; }
    }
    left = { credit: cr };
  } else return { error: 'pkg', message: 'החבילה לא תקינה' };
  const out = [...lines].map(([p, L]) => ({ p, n: L.n, pkg: L.pkg }));
  /* בונוס כרטיסים (products.tb = { per, add, max }): על כל "per" כרטיסים בתשלום מאותו מחיר, "add" כרטיסים במתנה.
     הרוכש בוחר לאיזה מוצרים (bpick: [{p, n}], רק מוצר באותו מחיר). מה שלא נבחר נכנס למוצר שנרכשו ממנו הכי הרבה כרטיסים באותו מחיר. לא משנה את הסכום */
  let bonus = 0; const bgroups = [];
  const BP = new Map(); for (const x of (Array.isArray(bpick) ? bpick : []).slice(0, 200)) { const id = String(x && x.p), n = Math.floor(Number(x && x.n)); if (n > 0 && P.has(id)) BP.set(id, (BP.get(id) || 0) + n); }
  const lineOf = id => { let L = out.find(x => String(x.p) === id); if (!L) { L = { p: id, n: 0, pkg: 0 }; out.push(L); } return L; };
  const tb = products && products.tb;
  if (tb && ((Array.isArray(tb.tiers) && tb.tiers.length) || (+tb.per > 0 && +tb.add > 0))) {
    const G = new Map();
    for (const L of out) {
      const pr = +P.get(String(L.p)).price, paid = L.n - L.pkg;
      if (!(pr > 0) || paid <= 0) continue;
      const g = G.get(pr) || { sum: 0, best: null }; g.sum += paid; if (!g.best || paid > g.best.paid) g.best = { L, paid }; G.set(pr, g);
    }
    let left = +tb.max > 0 ? Math.floor(+tb.max) : Infinity;
    for (const [pr, g] of [...G.entries()].sort((a, b) => b[0] - a[0])) {
      let b = 0; if (Array.isArray(tb.tiers) && tb.tiers.length) { for (const t of tb.tiers) if (g.sum >= t[0]) b = t[1]; } else b = Math.floor(g.sum / Math.floor(+tb.per)) * Math.floor(+tb.add); b = Math.min(b, left);
      if (!(b > 0)) continue;
      let r = b, picked = 0;
      for (const [id, n] of BP) { if (r <= 0) break; if (+P.get(id).price !== pr) continue; const c = Math.min(n, r); if (c > 0) { const L = lineOf(id); L.n += c; L.bonus = (L.bonus || 0) + c; r -= c; picked += c; BP.set(id, n - c); } }
      if (r > 0) { g.best.L.n += r; g.best.L.bonus = (g.best.L.bonus || 0) + r; }
      bonus += b; left -= b; bgroups.push({ price: pr, n: b, picked });
    }
  }
  const count = out.reduce((s, L) => s + L.n, 0);
  if (!count) return { error: 'empty', message: 'לא נבחרו כרטיסים' };
  const pkgPrice = pkg ? +pkg.price || 0 : 0;
  return { amount: r2(pkgPrice + extra), count, lines: out, left, pkgPrice, extra: r2(extra), bonus, bgroups };
}

var api = { price: price, covers: covers };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.AuctionPrice = api;
})(typeof window !== 'undefined' ? window : this);
