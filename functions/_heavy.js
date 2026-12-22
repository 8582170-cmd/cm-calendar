/* בקשות כבדות (דוחות, רשימות, סטטיסטיקות) מכל חלקי האתר עוברות לשרת נפרד (server/heavy.js ב-Google Cloud Run), כדי לא להיחתך במגבלת זמן העיבוד של Cloudflare.
   כבוי כל עוד לא הוגדרו ב-Cloudflare המשתנים HEAVY_URL (כתובת השרת) ו-HEAVY_KEY (מפתח סודי משותף). HEAVY_RULES (לא חובה): רשימת כללים במקום ברירת המחדל.
   אם השרת הכבד לא עונה בזמן, הבקשה מטופלת כאן כמו תמיד. השרת נרדם כשאין שימוש, ולכן מסך הניהול שולח "heavyWake" כשהוא נטען */
/* ברירת המחדל: הפעולות הכבדות בכל האתר. כל כלל: <קובץ api>:<c בכתובת, או * לכל>:<פעולות מופרדות בפסיק>. HEAVY_RULES בהגדרות מחליף את הרשימה */
const DEF = [
  'pricing:_auction:report,tickets,orders,customers,pview,get,siteStats,products,pkgs,reps', /* מכירה סינית: דוחות, רשימות, מסך הניהול, קישורי צפייה, סטטיסטיקות האתר, שמירת מוצרים, חבילות ומגייסים */
  'pricing:_give:report,donations,get,siteStats,repsSave,teamsSave',                         /* אתר התרמה: דוח, רשימת תרומות, מסך הניהול, סטטיסטיקות, שמירת נציגים וקבוצות */
  'admin:*:fin,health,pdfstats,signlist,backup'                           /* הניהול של האתר: כספים, בדיקת מערכת, סטטיסטיקות, גיבוי */
].join(';');
const TIMEOUT = 12000;
/* פעולות ששומרות (רשימות בניהול): אם השרת הכבד לא ענה בזמן, ייתכן שכבר שמר חלק. לא מריצים אותן שוב כאן (כדי לא ליצור שורות כפולות),
   אלא מחזירים שגיאה, והמסך מציג מה לא נשמר. רק כשאי אפשר בכלל להתחבר אליו, מטפלים כאן כרגיל */
const WRITES = ['products', 'pkgs', 'reps', 'repsSave', 'teamsSave'];
const notSaved = () => new Response(JSON.stringify({ error: 'heavy', message: 'השרת לא ענה בזמן. ייתכן שחלק נשמר: רעננו את הדף ובדקו לפני ששומרים שוב' }), { status: 504, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const rules = env => String((env && env.HEAVY_RULES) || DEF).split(';').map(r => r.trim().split(':')).filter(r => r.length === 3).map(([n, c, a]) => ({ n, c, a: a.split(',').map(x => x.trim()).filter(Boolean) }));
export function heavyOn(env) { return !!(env && /^https:\/\//.test(env.HEAVY_URL || '') && (env.HEAVY_KEY || '').length >= 16); }
/* הפעולה בבקשה: a או action, בכתובת או בגוף (JSON) */
async function actionOf(request) {
  const q = new URL(request.url).searchParams; let a = q.get('a') || q.get('action') || '';
  if (!a && request.method === 'POST' && /json/.test(request.headers.get('content-type') || '')) { try { const j = await request.clone().json() || {}; a = String(j.a || j.action || ''); } catch (e) { } }
  return a;
}
export async function maybeHeavy(context, name, local) {
  const { request, env, waitUntil } = context;
  const q = new URL(request.url).searchParams, ok = () => new Response('{"ok":true}', { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  /* השכמה: GET /api/pricing?a=heavyWake (בלי גוף, בלי עבודה כאן) */
  if (name === 'pricing' && q.get('a') === 'heavyWake') { if (heavyOn(env) && waitUntil) waitUntil(fetch(env.HEAVY_URL.replace(/\/$/, '') + '/healthz').catch(() => {})); return ok(); }
  if (!heavyOn(env)) return local(); /* כבוי: בלי שום עבודה נוספת */
  const c = q.get('c') || '', R = rules(env).filter(r => r.n === name && (r.c === '*' || r.c === c)); if (!R.length) return local(); /* בלי לקרוא את הגוף כשאין כלל לכתובת הזאת */
  const a = await actionOf(request); if (!a || !R.some(r => r.a.includes(a))) return local();
  const u = new URL(request.url), h = new Headers(request.headers);
  h.set('x-heavy-key', env.HEAVY_KEY); h.set('x-heavy-ip', request.headers.get('cf-connecting-ip') || ''); h.delete('host');
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), TIMEOUT);
  try {
    const body = ['GET', 'HEAD'].includes(request.method) ? undefined : await request.clone().arrayBuffer();
    const r = await fetch(env.HEAVY_URL.replace(/\/$/, '') + u.pathname + u.search, { method: request.method, headers: h, body, signal: ac.signal });
    clearTimeout(t);
    if (r.status >= 500 || r.status === 403 || r.status === 404) { console.error('heavy', a, r.status); if (WRITES.includes(a) && r.status >= 500) return notSaved(); return local(); } /* תקלה בשרת הכבד: מטפלים כאן (שמירה: לא מריצים שוב) */
    const oh = new Headers(r.headers); oh.set('x-heavy', '1');
    return new Response(r.body, { status: r.status, headers: oh });
  } catch (e) { clearTimeout(t); console.error('heavy', a, e.message); if (WRITES.includes(a) && e.name === 'AbortError') return notSaved(); return local(); }
}
