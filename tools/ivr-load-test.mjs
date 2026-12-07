#!/usr/bin/env node
/* בדיקת עומס לשלוחת הטלפון של המכירה הסינית: מדמה הרבה שיחות במקביל, כמו שימות המשיח שולחת אותן.
   כל "שיחה" נכנסת ישר להקשת מספר מוצר (mode=num), בוחרת מוצר, 2 כרטיסים, שומעת את הסל ומסיימת.
   הבדיקה לא יוצרת הזמנות ולא שומרת סלים: בלי מספר טלפון ובלי ניתוק, השרת לא כותב כלום למסד.

   הרצה (צריך Node 18 ומעלה, בלי התקנות):
     node ivr-load-test.mjs --s otzroteinu --k <המפתח של השלוחה> --calls 200 --product 100

   אפשרויות:
     --s        כתובת המכירה (api_add_0=s=...)
     --k        מפתח השלוחה (api_add_1=k=...)
     --calls    כמה שיחות במקביל (ברירת מחדל 200)
     --ramp     תוך כמה שניות כל השיחות נכנסות (ברירת מחדל 20)
     --think    כמה שניות "חושב" המתקשר בין הקשה להקשה (ברירת מחדל 3)
     --product  מספר מוצר שקיים במכירה (ברירת מחדל 100)
     --url      כתובת השלוחה (ברירת מחדל https://www.myluach.org/api/pricing?c=_auctionivr)
*/
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const URL0 = arg('url', 'https://www.myluach.org/api/pricing?c=_auctionivr');
const S = arg('s', ''), K = arg('k', ''), CALLS = +arg('calls', 200), RAMP = +arg('ramp', 20), THINK = +arg('think', 3), PROD = String(arg('product', '100'));
if (!S || !K) { console.log('חסר --s או --k. דוגמה: node ivr-load-test.mjs --s otzroteinu --k 1234abcd --calls 200'); process.exit(1); }

/* המסלול: [הקשה, מה מצפים לראות בתשובה] */
const STEPS = [[null, 'read='], [PROD, 'read='], ['1', 'read='], ['2', 'read='], ['1', 'read='], ['3', 'read=']];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const lat = [], srv = [], errs = {}, perStep = STEPS.map(() => []);
let okCalls = 0, badCalls = 0, active = 0, maxActive = 0;
const err = k => { errs[k] = (errs[k] || 0) + 1; };

async function call(n) {
  const id = 'loadtest-' + Date.now().toString(36) + '-' + n, ans = [];
  active++; maxActive = Math.max(maxActive, active);
  try {
    for (let i = 0; i < STEPS.length; i++) {
      const [key, expect] = STEPS[i];
      if (key != null) ans.push(key);
      const u = new URL(URL0); u.searchParams.set('s', S); u.searchParams.set('k', K); u.searchParams.set('mode', 'num'); u.searchParams.set('ApiCallId', id);
      ans.forEach((a, j) => u.searchParams.set('X' + (j + 1), a));
      const t = performance.now(); let txt = '', st = 0;
      try { const r = await fetch(u, { signal: AbortSignal.timeout(20000) }); st = r.status; txt = await r.text(); const sv = /app;dur=(\d+)/.exec(r.headers.get('server-timing') || ''); if (sv) srv.push(+sv[1]); }
      catch (e) { err(e.name === 'TimeoutError' ? 'timeout 20s' : 'network: ' + e.message); badCalls++; return; }
      const ms = performance.now() - t; lat.push(ms); perStep[i].push(ms);
      if (st !== 200) { err('HTTP ' + st + (txt.includes('blocked') ? ' (חסימה)' : '')); badCalls++; return; }
      if (!txt.startsWith(expect)) { err('תשובה לא צפויה בשלב ' + (i + 1) + ': ' + decodeURIComponent(txt).slice(0, 80)); badCalls++; return; }
      await sleep(THINK * 1000 * (0.6 + Math.random() * 0.8));
    }
    okCalls++;
  } finally { active--; }
}

const pct = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))]); };
console.log(`מתחיל: ${CALLS} שיחות, כניסה תוך ${RAMP} שניות, ${THINK} שניות בין הקשות. מוצר ${PROD}.`);
const t0 = Date.now(), timer = setInterval(() => process.stdout.write(`\r  פעילות עכשיו: ${active}  הצליחו: ${okCalls}  נכשלו: ${badCalls}  בקשות: ${lat.length}   `), 1000);
await Promise.all(Array.from({ length: CALLS }, (_, n) => sleep(RAMP * 1000 * n / CALLS).then(() => call(n))));
clearInterval(timer);
console.log('\n\n===== תוצאות =====');
console.log(`זמן כולל: ${Math.round((Date.now() - t0) / 1000)} שניות · שיא שיחות במקביל: ${maxActive}`);
console.log(`שיחות שהושלמו: ${okCalls} מתוך ${CALLS} · נכשלו: ${badCalls}`);
console.log(`בקשות: ${lat.length} · זמן תגובה: חציון ${pct(lat, 0.5)}ms · 95% עד ${pct(lat, 0.95)}ms · 99% עד ${pct(lat, 0.99)}ms · הכי איטי ${pct(lat, 1)}ms`);
if (srv.length) console.log(`מתוך זה זמן העבודה של השרת עצמו: חציון ${pct(srv, 0.5)}ms · 95% עד ${pct(srv, 0.95)}ms · 99% עד ${pct(srv, 0.99)}ms · הכי איטי ${pct(srv, 1)}ms (השאר: רשת והפעלת השרת)`);
console.log('לפי שלב (חציון / 95%):', perStep.map((a, i) => `${i + 1}: ${pct(a, 0.5)}/${pct(a, 0.95)}ms`).join(' · '));
if (Object.keys(errs).length) { console.log('שגיאות:'); for (const [k, v] of Object.entries(errs)) console.log(`  ${v} × ${k}`); }
console.log(pct(lat, 0.95) < 1500 && !badCalls ? '\nנראה טוב: 95% מהתשובות מתחת לשנייה וחצי, בלי כישלונות.' : '\nכדאי לבדוק: יש כישלונות או תשובות איטיות. שלח לי את הפלט.');
