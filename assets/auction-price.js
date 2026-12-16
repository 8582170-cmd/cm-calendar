/* מכירה סינית: חישוב המחיר לפי המוצרים, הכמויות והחבילה. מקור אחד לדפדפן (window.AuctionPrice) ולשרת (api/_auction_core.js) */
(function (root) {
'use strict';
const r2 = n => Math.round(n * 100) / 100;
const MAXQ = 5000;

/* אילו מוצרים החבילה מכסה: רשימת מזהים, או הכול */
const covers = (pkg, id) => !Array.isArray(pkg.products) || !pkg.products.length || pkg.products.map(String).includes(String(id));

/* products: [{id, price, active, cfg}], pkg: שורת חבילה, מערך חבילות או null, items: [{p, n}]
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
  /* חבילה אחת או כמה (מערך). קודם החבילות הקבועות (ההרכב שלהן), אחר כך החבילות לבחירה חופשית ולפי שווי - כל אחת לפי הסדר מכסה מהכרטיסים שנבחרו ועוד לא כוסו. מה שנשאר: בתשלום רגיל */
  const K = (Array.isArray(pkg) ? pkg : pkg ? [pkg] : []).filter(Boolean);
  for (const k of K) if (!['free', 'fixed', 'credit'].includes(k.kind)) return { error: 'pkg', message: 'החבילה לא תקינה' };
  /* מגבלה של המוצר עצמו: לא ניתן לקנות יותר. מגבלה של החבילה: החבילה מכסה עד pm כרטיסים לכל מוצר, ומה שמעבר בתשלום רגיל */
  for (const [id, n] of want) { const m1 = +((P.get(id).cfg || {}).maxPer) || 0; if (m1 && n > m1) return { error: 'max', message: 'אפשר לקנות עד ' + m1 + ' כרטיסים למוצר "' + P.get(id).name + '"' }; }
  const lines = new Map(); /* id → { n, pkg } */
  const add = (id, n, fromPkg) => { const L = lines.get(id) || { n: 0, pkg: 0 }; L.n += n; if (fromPkg) L.pkg += n; lines.set(id, L); };
  let extra = 0, left = null; const pks = [];
  const rest = new Map(want); /* כרטיסים שנבחרו ועוד לא כוסו בחבילה */
  for (const k of K.filter(k => k.kind === 'fixed')) {
    /* הרכב קבוע: מה שהוגדר בחבילה (או qty כרטיסים, ברירת מחדל אחד, בכל מוצר שהחבילה חלה עליו: "כל הקטלוג"). כל מה שנבחר בנוסף: במחיר רגיל */
    const comp = Array.isArray(k.comp) && k.comp.length ? k.comp : [...P.keys()].filter(id => covers(k, id)).map(id => ({ p: id, n: Math.max(1, Math.floor(+k.qty || 1)) }));
    for (const c of comp) { const id = String(c.p), n = Math.floor(+c.n || 0); if (P.has(id) && n > 0) add(id, n, true); }
    pks.push({ id: k.id, left: null });
  }
  for (const k of K.filter(k => k.kind !== 'fixed')) {
    const pm = +k.maxPer || +((k.cfg || {}).maxPer) || 0; /* מגבלה לכל מוצר בחבילה הזאת */
    /* החבילה מכסה קודם את הכרטיסים היקרים (לטובת הרוכש) */
    const order = [...rest].filter(x => x[1] > 0).sort((a, b) => +P.get(b[0]).price - +P.get(a[0]).price);
    if (k.kind === 'free') {
      let q = Math.max(0, Math.floor(+k.qty || 0));
      for (const [id, n] of order) { const c = covers(k, id) ? Math.min(n, q, pm || Infinity) : 0; if (c) { add(id, c, true); q -= c; rest.set(id, n - c); } }
      pks.push({ id: k.id, left: { tickets: q } }); left = left || {}; left.tickets = (left.tickets || 0) + q;
    } else {
      let cr = Math.max(0, +k.credit || 0);
      for (const [id, n] of order) { const pr = +P.get(id).price, c0 = covers(k, id) && pr > 0 ? Math.min(n, Math.floor(cr / pr + 1e-9)) : (covers(k, id) && !pr ? n : 0), c = pm ? Math.min(c0, pm) : c0;
        if (c) { add(id, c, true); cr = r2(cr - c * pr); rest.set(id, n - c); } }
      pks.push({ id: k.id, left: { credit: cr } }); left = left || {}; left.credit = r2((left.credit || 0) + cr);
    }
  }
  /* מה שלא כוסה בחבילות: במחיר רגיל. הסדר נשמר כמו בבחירה */
  for (const [id, n] of rest) if (n > 0) { add(id, n, false); extra += n * +P.get(id).price; }
  const out = [...lines].map(([p, L]) => ({ p, n: L.n, pkg: L.pkg }));
  /* בונוס כרטיסים (products.tb = { per, add, max }): על כל "per" כרטיסים בתשלום מאותו מחיר, "add" כרטיסים במתנה.
     הרוכש בוחר לאיזה מוצרים (bpick: [{p, n}], רק מוצר באותו מחיר). מה שלא נבחר נכנס למוצר שנרכשו ממנו הכי הרבה כרטיסים באותו מחיר. לא משנה את הסכום */
  let bonus = 0; const bgroups = [];
  const BP = new Map(); for (const x of (Array.isArray(bpick) ? bpick : []).slice(0, 200)) { const id = String(x && x.p), n = Math.floor(Number(x && x.n)); if (n > 0 && P.has(id)) BP.set(id, (BP.get(id) || 0) + n); }
  const lineOf = id => { let L = out.find(x => String(x.p) === id); if (!L) { L = { p: id, n: 0, pkg: 0 }; out.push(L); } return L; };
  const tb = products && products.tb, EX = new Set(((tb && tb.ex) || []).map(String)); /* tb.ex: מוצרים בלי בונוס (למשל חצי קופה) */
  if (tb && ((Array.isArray(tb.tiers) && tb.tiers.length) || (+tb.per > 0 && +tb.add > 0))) {
    const G = new Map();
    for (const L of out) {
      const pr = +P.get(String(L.p)).price, paid = L.n - L.pkg;
      if (!(pr > 0) || paid <= 0 || EX.has(String(L.p))) continue;
      const g = G.get(pr) || { sum: 0, best: null, ls: [] }; g.sum += paid; g.ls.push(L); if (!g.best || paid > g.best.paid) g.best = { L, paid }; G.set(pr, g);
    }
    let left = +tb.max > 0 ? Math.floor(+tb.max) : Infinity;
    for (const [pr, g] of [...G.entries()].sort((a, b) => b[0] - a[0])) {
      const bOf = n => { let b = 0; if (Array.isArray(tb.tiers) && tb.tiers.length) { for (const t of tb.tiers) if (n >= t[0]) b = t[1]; } else b = Math.floor(n / Math.floor(+tb.per)) * Math.floor(+tb.add); return Math.max(0, Math.min(b, left)); };
      /* כרטיסים שנבחרו מעבר למדרגה הופכים לבונוס (משלמים פחות): מחפשים את מספר הכרטיסים בתשלום הקטן ביותר שיחד עם הבונוס שלו מכסה את כל מה שנבחר.
         למשל 5=1: בחירת 6 = תשלום על 5 והשישי במתנה. מה שנשאר מהבונוס אחרי זה: לבחירה, כמו קודם */
      let np = 0; while (np < g.sum && np + bOf(np) < g.sum) np++;
      const b = bOf(np), auto = Math.min(g.sum - np, b);
      if (!(b > 0)) continue;
      { let k = auto; for (const L of g.ls.slice().reverse()) { if (k <= 0) break; const c = Math.min(k, L.n - L.pkg - (L.bonus || 0)); if (c > 0) { L.bonus = (L.bonus || 0) + c; k -= c; } } extra -= auto * pr; }
      let r = b - auto, picked = 0;
      for (const [id, n] of BP) { if (r <= 0) break; if (+P.get(id).price !== pr || EX.has(id)) continue; const c = Math.min(n, r); if (c > 0) { const L = lineOf(id); L.n += c; L.bonus = (L.bonus || 0) + c; r -= c; picked += c; BP.set(id, n - c); } }
      if (r > 0) { g.best.L.n += r; g.best.L.bonus = (g.best.L.bonus || 0) + r; }
      bonus += b; left -= b; bgroups.push({ price: pr, n: b - auto, picked, auto });
    }
  }
  const count = out.reduce((s, L) => s + L.n, 0);
  if (!count) return { error: 'empty', message: 'לא נבחרו כרטיסים' };
  const pkgPrice = r2(K.reduce((s, k) => s + (+k.price || 0), 0));
  return { amount: r2(pkgPrice + extra), count, lines: out, left, pkgPrice, extra: r2(extra), bonus, bgroups, pks };
}

var api = { price: price, covers: covers };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.AuctionPrice = api;
})(typeof window !== 'undefined' ? window : this);
