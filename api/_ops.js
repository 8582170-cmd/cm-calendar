/* משימות תחזוקה שמופעלות מבחוץ (GitHub Actions, .github/workflows/ops.yml):
   a=keep  : פנייה קטנה למסד (ולמסד השני אם הוגדרו SUPABASE_URL_2 ו-SUPABASE_SERVICE_ROLE_KEY_2) כדי ש-Supabase (בתוכנית החינמית) לא ישהה את הפרויקט אחרי שבוע בלי פעילות.
             רצה בימי שני וחמישי. בשבת ובחג לא עושה כלום, ובימי שלישי ושישי משלימה רק אם הפנייה הקודמת לא קרתה (למשל כי היה חג).
   a=keep גם: אם Brevo לא שלח 14 יום, דוח שימוש קצר דרכו (כדי שהחשבון החינמי לא יימחק).
   a=holy  : האם עכשיו שבת או חג (לגיבוי היומי ב-.github/workflows/backup.yml).
   a=usage : בדיקת כמות הבקשות היום ב-Cloudflare (המגבלה בתוכנית החינמית: 100,000 ביום). מעל 70% נשלח מייל לבעל האתר, פעם אחת ביום.
             צריך במשתני הסביבה של Cloudflare: CF_API_TOKEN (הרשאת Account Analytics: Read) ו-CF_ACCOUNT_ID. */
'use strict';
const { db, env, loadSetting, saveSetting, loadConfigCached } = require('./_lib');

const IL = { il: true, tz: 'Asia/Jerusalem', lat: 31.778, lng: 35.235 };
const json = (res, code, o) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(o)); };
async function holyNow() { try { return (await require('./_shabbat').status(Date.now(), IL, (c => ({ ...c, shabbat: { ...(c.shabbat || {}), on: true, yt: true } }))(await loadConfigCached()))).closed; } catch (e) { return false; } }

async function keep(req, res) {
  if (await holyNow()) return json(res, 200, { skipped: 'shabbat' });
  const S = (await loadSetting('opsKeep').catch(() => null)) || {}, last = Date.parse(S.last || 0) || 0;
  const dow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Jerusalem' })).getDay(); /* 1 שני, 4 חמישי */
  const main = dow === 1 || dow === 4;
  if (!main && Date.now() - last < 2.5 * 864e5) return json(res, 200, { skipped: 'recent', last: S.last });
  await db('auction_sale?select=id&limit=1').catch(() => null);
  /* מסד שני (גיבוי/העתק), אם הוגדר: SUPABASE_URL_2 + SUPABASE_SERVICE_ROLE_KEY_2. גם הוא צריך פנייה כדי לא להיות מושהה */
  const u2 = env('SUPABASE_URL_2').replace(/\/$/, ''), k2 = env('SUPABASE_SERVICE_ROLE_KEY_2'); let second = 'none';
  if (u2 && k2) second = await fetch(u2 + '/rest/v1/settings?select=key&limit=1', { headers: { apikey: k2, ...(k2.startsWith('eyJ') ? { Authorization: 'Bearer ' + k2 } : {}) }, signal: AbortSignal.timeout(10000) }).then(r => r.ok ? 'ok' : 'HTTP ' + r.status).catch(e => 'error ' + e.message);
  await saveSetting('opsKeep', { last: new Date().toISOString() });
  const brevo = await brevoPing().catch(e => 'error ' + e.message);
  return json(res, 200, { ok: true, second, brevo });
}
/* Brevo משמש כגיבוי וכמעט לא שולח, וחשבון חינמי לא פעיל נמחק. אם עברו 14 יום מאז שליחה מוצלחת דרכו:
   דוח שימוש קצר לבעל האתר דרך Brevo בלבד. אם Brevo נכשל: התראה דרך שאר הספקים */
async function brevoPing() {
  if (!env('BREVO_API_KEY')) return 'none';
  const to = env('OWNER_EMAIL'); if (!to) return 'noowner';
  const L = await db('email_log?provider=eq.brevo&ok=eq.true&select=created_at&order=created_at.desc&limit=1').catch(() => []);
  if (L && L[0] && Date.now() - Date.parse(L[0].created_at) < 14 * 864e5) return 'recent';
  const m0 = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }).slice(0, 7) + '-01T00:00:00%2B02:00';
  const R = (await db('email_log?ok=eq.true&created_at=gte.' + m0 + '&select=provider&limit=50000').catch(() => [])) || [], C = {};
  R.forEach(r => { C[r.provider] = (C[r.provider] || 0) + 1; });
  const { sendMail, frame } = require('./_mail'), rows = Object.keys(C).sort((a, b) => C[b] - C[a]).map(k => k + ': ' + C[k]).join('<br>') || 'לא נשלחו מיילים החודש';
  try {
    await sendMail({ to, subject: 'דוח שימוש במיילים (דו־שבועי)', html: frame({ title: 'דוח שימוש במיילים', body: 'מיילים שנשלחו החודש לפי ספק:<br>' + rows + '<br><br>המייל הזה נשלח דרך Brevo, כדי שהחשבון שם יישאר פעיל (חשבון חינמי שלא בשימוש נמחק).' }) }, 'opsreport', 'brevo');
    return 'sent';
  } catch (e) {
    await sendMail({ to, subject: 'שימו לב: השליחה דרך Brevo נכשלה', html: frame({ title: 'Brevo לא שולח', body: 'ניסיון שליחה של הדוח הדו־שבועי דרך Brevo נכשל: ' + String(e.message || e).replace(/[<>&]/g, ' ').slice(0, 300) + '<br><br>כדאי להיכנס לחשבון ב־Brevo ולבדוק שהוא פעיל ושהמפתח תקין. Brevo משמש כגיבוי, והוא השולח הראשי של ההזמנות הדיגיטליות.' }) }, 'opsalert').catch(() => {});
    return 'failed';
  }
}

async function usage(req, res) {
  if (await holyNow()) return json(res, 200, { skipped: 'shabbat' });
  const tok = env('CF_API_TOKEN'), acc = env('CF_ACCOUNT_ID');
  if (!tok || !acc) return json(res, 200, { skipped: 'no token' });
  const day = new Date().toISOString().slice(0, 10); /* המגבלה של Cloudflare מתאפסת בחצות לפי UTC */
  const q = 'query($a:String!,$d:Date!){viewer{accounts(filter:{accountTag:$a}){workersInvocationsAdaptive(limit:1000,filter:{date:$d}){sum{requests}}}}}';
  const r = await fetch('https://api.cloudflare.com/client/v4/graphql', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: q, variables: { a: acc, d: day } }) }).then(x => x.json()).catch(e => ({ errors: [{ message: e.message }] }));
  if (r.errors && r.errors.length) return json(res, 200, { error: r.errors[0].message });
  const rows = (((r.data || {}).viewer || {}).accounts || [])[0], n = ((rows && rows.workersInvocationsAdaptive) || []).reduce((t, x) => t + (+((x.sum || {}).requests) || 0), 0);
  const LIM = 100000, pct = Math.round(n / LIM * 100), S = (await loadSetting('opsUsage').catch(() => null)) || {};
  await saveSetting('opsUsage', { ...S, day, n, at: new Date().toISOString() });
  if (pct < 70 || S.mailed === day) return json(res, 200, { day, requests: n, pct });
  const to = env('OWNER_EMAIL');
  if (to) {
    const { sendMail, frame } = require('./_mail');
    await sendMail({ to, subject: 'התראה: ' + pct + '% מהבקשות היומיות ב-Cloudflare נוצלו', html: frame({ title: 'קרוב למגבלה היומית של Cloudflare', body: 'היום (לפי שעון UTC) נוצלו ' + n.toLocaleString('en-US') + ' בקשות מתוך 100,000 בתוכנית החינמית (' + pct + '%).<br><br>כשמגיעים למגבלה, השרת של האתר והשלוחות הטלפוניות מפסיקים לענות עד חצות UTC (02:00 בלילה שעון ישראל בחורף). כדי למנוע את זה אפשר לעבור ל-Workers Paid (כ-5 דולר לחודש) בלוח הבקרה של Cloudflare.' }) }, 'ops').catch(e => console.error('ops mail', e.message));
  }
  await saveSetting('opsUsage', { ...S, day, n, at: new Date().toISOString(), mailed: day });
  return json(res, 200, { day, requests: n, pct, mailed: !!to });
}

module.exports = async (req, res) => {
  const a = String((req.query || {}).a || '');
  try {
    if (a === 'holy') return json(res, 200, { holy: !!(await holyNow()) }); /* לגיבוי ב-GitHub (backup.yml): לא רץ בשבת ובחג */
    if (a === 'keep') return await keep(req, res);
    if (a === 'usage') return await usage(req, res);
    /* בדיקת המערכת היומית (מ-GitHub, לא תלויה ב-Worker של משימת הלילה): מייל לבעל האתר כשיש תקלה (פעם ביום לאותה רשימה) */
    if (a === 'health') { if (await holyNow()) return json(res, 200, { skipped: 'shabbat' }); const r = await require('./_health').alert(); return json(res, 200, r || { skipped: 'no mail' }); }
    return json(res, 404, { error: 'no' });
  } catch (e) { console.error('ops', e.message); return json(res, 500, { error: 'ops' }); }
};
