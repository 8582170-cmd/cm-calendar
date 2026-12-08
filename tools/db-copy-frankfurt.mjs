#!/usr/bin/env node
/* העתקת מסד הנתונים של MyLuach מטוקיו לפרויקט החדש בפרנקפורט (העתקה בלבד – האתר ממשיך לעבוד מול טוקיו בלי שינוי).
   מה מועתק: כל הטבלאות (public), המשתמשים הרשומים (כולל כניסה עם גוגל וסיסמאות), והקבצים שבאחסון (Storage).
   מהמסד הישן רק קוראים. בפרויקט החדש הכל נמחק ונכתב מחדש בכל הרצה, כך שאפשר להריץ שוב ושוב.
   בסוף: בדיקה מחמירה – מספר שורות וחתימה (md5) של כל טבלה בשני המסדים, ובדיקת כל הקבצים.

   הרצה (Node 18 ומעלה, בלי התקנות):
     node db-copy-frankfurt.mjs --old-key <מפתח service_role/secret של טוקיו> --new-key <מפתח service_role/secret של פרנקפורט>
   גיבוי הפוך (רק אחרי המעבר לפרנקפורט): node db-copy-frankfurt.mjs --reverse --old-key <מפתח פרנקפורט> --new-key <מפתח טוקיו>
   המפתחות: בלוח הבקרה של Supabase, בכל פרויקט: Project Settings → API Keys (המפתח הסודי, לא ה-anon/publishable).
   אפשרויות: --old-url / --new-url (ברירת מחדל: הפרויקטים של MyLuach), --no-files (בלי קבצים), --check (רק בדיקה, בלי העתקה),
   --delta (אחרי המעבר: מוסיף רק מה שחסר, בלי למחוק), --sync-files (רק קבצים חסרים) */
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const has = n => process.argv.includes('--' + n);
/* --reverse: גיבוי בכיוון ההפוך (פרנקפורט → טוקיו), אחרי שהאתר יעבור לפרנקפורט. המסד החי חסום לכתיבה בתוך המסד עצמו (mig.role), כך שטעות בכיוון לא יכולה למחוק אותו */
const TOKYO = 'https://dhawbefhdxqfmpovgnwn.supabase.co', FRA = 'https://rvqpwtgpsmypvdhcmzct.supabase.co', REV = has('reverse');
const nm = u => u.includes('dhawbefhdxqfmpovgnwn') ? 'טוקיו' : u.includes('rvqpwtgpsmypvdhcmzct') ? 'פרנקפורט' : u;
const OLD = { url: arg('old-url', REV ? FRA : TOKYO).replace(/\/$/, ''), key: arg('old-key', process.env.OLD_KEY || '') }; OLD.name = nm(OLD.url);
const NEW = { url: arg('new-url', REV ? TOKYO : FRA).replace(/\/$/, ''), key: arg('new-key', process.env.NEW_KEY || '') }; NEW.name = nm(NEW.url);
log0(`מעתיק מ${OLD.name} אל ${NEW.name}. ב${OLD.name} רק קוראים; ${NEW.name} נמחק ונכתב מחדש.`);
if (!OLD.key || !NEW.key) { console.log('חסר --old-key או --new-key. ראה הוראות בראש הקובץ.'); process.exit(1); }
if (OLD.url === NEW.url || OLD.key === NEW.key) { console.log('עצירה: הישן והחדש זהים. בדוק את הכתובות והמפתחות.'); process.exit(1); }

function log0(s) { console.log(s); }
const hdr = (p, extra = {}) => ({ apikey: p.key, ...(p.key.startsWith('eyJ') ? { Authorization: 'Bearer ' + p.key } : {}), ...extra });
async function req(p, path, opt = {}, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(p.url + path, { ...opt, headers: hdr(p, opt.headers), signal: AbortSignal.timeout(60000) });
      if (r.ok) return r;
      const t = await r.text();
      if (r.status >= 500 && i < tries) { await new Promise(s => setTimeout(s, 1500 * i)); continue; }
      throw new Error(`${p.name} ${path} → HTTP ${r.status}: ${t.slice(0, 300)}`);
    } catch (e) { if (i >= tries || /HTTP 4\d\d/.test(e.message)) throw e; await new Promise(s => setTimeout(s, 1500 * i)); }
  }
}
/* פונקציה שלא מחזירה כלום (void) עונה בתשובה ריקה (204), ולכן קוראים טקסט ולא json ישר */
const rpc = async (p, fn, body = {}) => { const x = await (await req(p, '/rest/v1/rpc/' + fn, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).text(); return x ? JSON.parse(x) : null; };
const log = (...a) => console.log(...a);
const fail = []; const t0 = Date.now();

/* ---------- טבלאות ---------- */
const T_OLD = await rpc(OLD, 'mig_tables'), T_NEW = await rpc(NEW, 'mig_tables');
const missing = T_OLD.filter(t => !T_NEW.includes(t)); if (missing.length) { log('⚠ טבלאות שחסרות ב' + NEW.name + ':', missing.join(', ')); fail.push('חסרות טבלאות: ' + missing.join(', ')); }
const TABLES = T_OLD.filter(t => T_NEW.includes(t));

/* --delta: העתקה משלימה אחרי המעבר. מוסיף לחדש רק שורות שחסרות בו (לפי המפתח), בלי למחוק ובלי לשנות שורות קיימות,
   מקדם מונים, מסנכרן קבצים חסרים, ומדווח על שורות שהשתנו בישן אחרי ההעתקה (אותן בודקים ומעבירים ידנית) */
if (has('delta')) {
  log('\nהעתקה משלימה: מוסיף רק מה שחסר, בלי למחוק…'); let add = 0; const changed = [];
  const all = async (p, t) => { const out = []; for (let off = 0; ; off += 500) { const d = await rpc(p, 'mig_export', { tbl: t, off, lim: 500 }); out.push(...d); if (d.length < 500) break; } return out; };
  for (const t of TABLES) {
    const A = await all(OLD, t); if (!A.length) continue;
    let n = 0; for (let i = 0; i < A.length; i += 200) n += await rpc(NEW, 'mig_merge', { tbl: t, data: A.slice(i, i + 200) });
    if (n) { log(`   ${t}: נוספו ${n}`); add += n; }
    const B = new Set((await all(NEW, t)).map(r => JSON.stringify(r))), diff = A.filter(r => !B.has(JSON.stringify(r)));
    if (diff.length) changed.push(`${t}: ${diff.length} שורות שונות (${diff.slice(0, 5).map(r => r.id || r.key || r.slug || r.user_id || r.phone || '?').join(', ')})`);
  }
  log(`   מונים שקודמו: ${await rpc(NEW, 'mig_seqfix')}`);
  log(`\nנוספו בסך הכל ${add} שורות.`);
  if (changed.length) { log('שורות ששונות בין הישן לחדש (שלח לי, אבדוק כל אחת):'); changed.forEach(x => log('  • ' + x)); } else log('אין שורות ששונו בישן אחרי ההעתקה.');
  log('\nעכשיו מריצים גם: node db-copy-frankfurt.mjs --sync-files'); process.exit(0);
}
/* --sync-files: רק קבצים שחסרים בצד השני או שונים בגודל, בלי למחוק ובלי לגעת בטבלאות (לשימוש אחרי המעבר, לקבצים שנשמרו בדקות המעבר) */
if (has('sync-files')) {
  log('\nמסנכרן קבצים חסרים בלבד (בלי מחיקה)…'); let n = 0;
  for (const b of await (await req(OLD, '/storage/v1/bucket')).json()) {
    const A = await listAll(OLD, b.id), B = new Map((await listAll(NEW, b.id).catch(() => [])).map(f => [f.name, f]));
    for (const f of A.filter(f => !B.has(f.name) || +((B.get(f.name).metadata || {}).size) !== +((f.metadata || {}).size))) {
      const body = Buffer.from(await (await req(OLD, '/storage/v1/object/' + b.id + '/' + encPath(f.name))).arrayBuffer()), m = f.metadata || {};
      await req(NEW, '/storage/v1/object/' + b.id + '/' + encPath(f.name), { method: 'POST', headers: { 'Content-Type': m.mimetype || 'application/octet-stream', 'x-upsert': 'true' }, body }); n++; log('   ' + b.id + '/' + f.name);
    }
  }
  log(`הועתקו ${n} קבצים.`); process.exit(0);
}
if (!has('check')) {
  log(`\n1) מנקה את ${NEW.name} ומעתיק ${TABLES.length} טבלאות…`);
  try { await rpc(NEW, 'mig_reset'); }
  catch (e) { if (/BLOCKED/.test(e.message)) { log(`\n⛔ עצירה: ${NEW.name} מסומן כמסד החי, והוא חסום למחיקה. לא נגעתי בכלום.`); process.exit(1); } throw e; }
  for (const t of TABLES) {
    let off = 0, n = 0;
    for (;;) { const data = await rpc(OLD, 'mig_export', { tbl: t, off, lim: 200 }); if (!data.length) break; n += await rpc(NEW, 'mig_import', { tbl: t, data }); off += data.length; if (data.length < 200) break; }
    if (n) log(`   ${t}: ${n}`);
  }
  await rpc(NEW, 'mig_finish'); log('   מונים (id) עודכנו.');

  /* ---------- קבצים ---------- */
  if (!has('no-files')) {
    log('\n2) מעתיק קבצים…');
    const buckets = await (await req(OLD, '/storage/v1/bucket')).json();
    for (const b of buckets) {
      const files = await listAll(OLD, b.id); let ok = 0;
      for (const f of files) {
        try {
          const body = Buffer.from(await (await req(OLD, '/storage/v1/object/' + b.id + '/' + encPath(f.name))).arrayBuffer());
          const m = f.metadata || {};
          await req(NEW, '/storage/v1/object/' + b.id + '/' + encPath(f.name), { method: 'POST', headers: { 'Content-Type': m.mimetype || 'application/octet-stream', 'x-upsert': 'true', ...(m.cacheControl ? { 'Cache-Control': m.cacheControl } : {}) }, body });
          ok++;
        } catch (e) { fail.push('קובץ ' + b.id + '/' + f.name + ': ' + e.message.slice(0, 120)); }
      }
      log(`   ${b.id}: ${ok}/${files.length}`);
    }
  }
}

/* ---------- בדיקה מחמירה ---------- */
log('\n3) בדיקה: משווה כל טבלה (מספר שורות + חתימה)…');
let same = 0, diffRows = [];
for (const t of TABLES) {
  const [a, b] = await Promise.all([rpc(OLD, 'mig_check', { tbl: t }), rpc(NEW, 'mig_check', { tbl: t })]);
  if (a.n === b.n && a.md5 === b.md5) same++;
  else diffRows.push(`${t}: ${OLD.name} ${a.n} שורות, ${NEW.name} ${b.n}${a.n === b.n ? ' (תוכן שונה)' : ''}`);
}
log(`   זהות לגמרי: ${same}/${TABLES.length}`);
if (diffRows.length) { log('   הבדלים (אם האתר קיבל הזמנות/כניסות בזמן ההעתקה – זה צפוי, הרץ שוב עם --check):'); diffRows.forEach(x => log('    • ' + x)); }
if (!has('no-files')) {
  const buckets = await (await req(OLD, '/storage/v1/bucket')).json();
  for (const b of buckets) {
    const A = await listAll(OLD, b.id), B = new Map((await listAll(NEW, b.id).catch(() => [])).map(f => [f.name, f]));
    const bad = A.filter(f => !B.has(f.name) || +((B.get(f.name).metadata || {}).size) !== +((f.metadata || {}).size));
    log(`   קבצים ${b.id}: ${A.length - bad.length}/${A.length} זהים`); bad.slice(0, 10).forEach(f => fail.push('קובץ חסר/שונה: ' + b.id + '/' + f.name));
  }
}
log(`\n===== סיכום (${Math.round((Date.now() - t0) / 1000)} שניות) =====`);
if (!fail.length && !diffRows.length) log(`✔ ההעתקה הושלמה והכל זהה בין ${OLD.name} ל${NEW.name}.`);
else { log('✘ יש מה לבדוק:'); fail.forEach(x => log('  • ' + x)); diffRows.length && log('  • ' + diffRows.length + ' טבלאות שונות (ראה למעלה)'); }
log('שלח לי את כל הפלט.');

/* כל הקבצים בדלי, כולל תיקיות פנימיות */
async function listAll(p, bucket, prefix = '') {
  const out = [];
  for (let off = 0; ; off += 1000) {
    const L = await (await req(p, '/storage/v1/object/list/' + bucket, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefix, limit: 1000, offset: off, sortBy: { column: 'name', order: 'asc' } }) })).json();
    for (const it of L) { const full = prefix ? prefix + '/' + it.name : it.name; if (it.id == null) out.push(...await listAll(p, bucket, full)); else out.push({ ...it, name: full }); }
    if (L.length < 1000) break;
  }
  return out;
}
function encPath(s) { return s.split('/').map(encodeURIComponent).join('/'); }
