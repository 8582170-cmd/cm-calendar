/* רץ פעם ביום (Vercel Cron, vercel.json): שולח את התזכורות של היום.
   מוגן ב-CRON_SECRET (Vercel שולח אותו אוטומטית בכותרת Authorization). */
'use strict';
const { env, db, json } = require('./_lib');
const { sendMail, frame, escH } = require('./_mail');
const { hits, hebStr, todayIL, addD, iso } = require('./_rem');
const voice = require('./_voice');

const G_MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const WD = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const when = n => n === 0 ? 'היום' : n === 1 ? 'מחר' : n === 2 ? 'מחרתיים' : n === 7 ? 'בעוד שבוע' : 'בעוד ' + n + ' ימים';
const { isHoly } = require('./_shabbat');

/* חלקי השליחה. כל חלק רץ במשימת הבוקר, או בשעות שנקבעו בניהול (sched) דרך הריצה השעתית. rep = לשלוח שוב גם אם כבר נשלח היום */
async function ctxOf() {
  const site = (env('SITE_URL') || 'https://www.myluach.org').replace(/\/$/, '');
  const today = todayIL(), tIso = iso(today);
  if (await isHoly(today, true, true)) return null;
  const days = [0]; for (let k = 1; k < 4 && await isHoly(addD(today, k), true, true); k++) days.push(k);
  const dueIn = async (r) => { const N = (r.notice || [1]).slice().sort((a, b) => a - b);
    for (const k of days) for (const n of N) { if (await hits(r.rule || {}, addD(today, k + n))) return k + n; } return null; };
  return { site, today, tIso, days, dueIn };
}
/* תזכורות במייל מהלוח */
async function calMail(X, rep) {
  const { site, today, tIso, dueIn } = X; let sent = 0, failed = 0, checked = 0;
    for (let from = 0; ; from += 1000) {
      const rows = await db('reminders?status=eq.active&select=id,email,name,rule,notice,token,last_sent&order=id&offset=' + from + '&limit=1000');
      if (!rows || !rows.length) break;
      for (const r of rows) {
        if (require('./_lib').low(10)) { X.more = true; break; } /* מגבלת הפניות: ממשיכים בבקשה נוספת (מי שקיבל היום מסומן ולא יקבל שוב) */
        checked++;
        if (!rep && r.last_sent === tIso) continue;
        const hitN = await dueIn(r);
        if (hitN === null) continue;
        const day = addD(today, hitN), heb = await hebStr(day);
        const gStr = day.getDate() + ' ב' + G_MONTHS[day.getMonth()] + ' ' + day.getFullYear();
        const off = site + '/api/rem-confirm?t=' + r.token + '&off=1';
        const subject = 'תזכורת: ' + r.name + ' ' + when(hitN);
        try {
          /* הנוסח: בניהול ← המיילים שהלקוחות מקבלים ← reminder. קישור ההסרה תמיד נוסף בסוף */
          await require('./_paid').send('reminder', r.email, { 'שם': r.name, 'מתי': when(hitN), 'יום': WD[day.getDay()], 'תאריך עברי': heb, 'תאריך': gStr, 'כפתור': r.rule && r.rule.url ? 'לדף האירוע' : 'ללוח השנה' },
            { url: site + (r.rule && r.rule.url ? r.rule.url : '/online/'), footHtml: '<a href="' + off + '" style="color:#6b7679">להפסקת התזכורת</a>', text: 'להפסקת התזכורת: ' + off, headers: { 'List-Unsubscribe': '<' + off + '>' } }, 'reminder');
          await db('reminders?id=eq.' + r.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ last_sent: tIso }) });
          sent++;
        } catch (e) { failed++; console.error('reminder send', r.id, e.message); }
      }
      if (rows.length < 1000 || X.more) break;
    }
  return { checked, sent, failed };
}
/* תזכורות קוליות מהלוח */
async function calVoice(X, rep) {
  const { today, tIso, dueIn } = X;
  let vsent = 0, vfailed = 0, ssent = 0, sfailed = 0;
  const vOk = await voice.ready().catch(() => false), sOk = await require('./_sms').ready().catch(() => false);
  if (vOk || sOk) {
    const vc = await voice.cfg();
    const vr = await db('voice_reminders?status=eq.active&select=id,phone,name,rule,notice,last_sent,channel&order=id&limit=5000').catch(() => []);
    for (const r of vr || []) {
      if (require('./_lib').low(10)) { X.more = true; break; }
      const sms = r.channel === 'sms';
      if (sms ? !sOk : !vOk) continue;
      if (!rep && r.last_sent === tIso) continue;
      const hitN = await dueIn(r);
      if (hitN === null) continue;
      const day = addD(today, hitN), heb = await hebStr(day), vars = { name: r.name, when: when(hitN), weekday: WD[day.getDay()], hebdate: heb };
      try {
        if (sms) await require('./_sms').send(r.phone, voice.fill(vc.remSms || 'מיי לוח: תזכורת. {name}, {when}, יום {weekday}, {hebdate}.', vars));
        else await voice.callTTS(r.phone, voice.fill(vc.remCall, vars));
        await db('voice_reminders?id=eq.' + r.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ last_sent: tIso }) });
        if (sms) ssent++; else vsent++;
      } catch (e) { if (sms) sfailed++; else vfailed++; console.error((sms ? 'sms' : 'voice') + ' send', r.id, e.message); }
    }
  }
  return { vsent, vfailed, ssent, sfailed };
}
/* פגישות ביומן (יוצאות יחד עם התזכורות במייל) */
async function calAppts(X, rep) {
  const { site, today, tIso, days } = X;
    let asent = 0;
    try {
      /* בבוקר של היום (ושל שבת/חג שאחריו), ויום לפני (כולל מה שאחרי השבת/החג) */
      const morn = days.map(k => iso(addD(today, k))), before = days.map(k => iso(addD(today, k + 1)));
      const all = [...new Set(morn.concat(before))];
      const ap = await db('appointments?notify=neq.none&date=in.(' + all.join(',') + ')&select=id,email,date,start_t,end_t,title,place,notify,last_sent&order=date,start_t&limit=10000');
      const by = {};
      for (const a of ap || []) {
        if (!a.email || (!rep && a.last_sent === tIso)) continue;
        const ok = (morn.includes(a.date) && ['morning', 'both'].includes(a.notify)) || (before.includes(a.date) && ['daybefore', 'both'].includes(a.notify));
        if (!ok) continue;
        (by[a.email] = by[a.email] || []).push(a);
      }
      const rel = ds => { const [y, m, d] = ds.split('-').map(Number), n = Math.round((new Date(y, m - 1, d, 12) - today) / 864e5); return n <= 2 ? when(n) : 'ביום ' + WD[new Date(y, m - 1, d, 12).getDay()]; };
      for (const [email, L] of Object.entries(by)) {
        if (require('./_lib').low(10)) { X.more = true; break; }
        const line = a => rel(a.date) + (a.start_t ? ' ' + a.start_t + (a.end_t ? '–' + a.end_t : '') : '') + ' · ' + a.title + (a.place ? ' (' + a.place + ')' : '');
        try {
          await sendMail({ to: email, subject: L.length === 1 ? 'תזכורת לפגישה: ' + L[0].title : 'הפגישות שלך: ' + L.length + ' פגישות',
            html: frame({ title: 'הפגישות שלך', body: L.map(a => escH(line(a))).join('<br>'), button: 'ליומן', url: site + '/online/#day', foot: 'קיבלתם את המייל כי ביקשתם תזכורת לפגישה ביומן של MyLuach. אפשר לשנות זאת בעריכת הפגישה.' }),
            text: L.map(line).join('\n') }, 'appointment');
          await db('appointments?id=in.(' + L.map(a => a.id).join(',') + ')', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ last_sent: tIso }) });
          asent++;
        } catch (e) { console.error('appt mail', email, e.message); }
      }
    } catch (e) { console.error('appt cron', e.message); }
  return { asent };
}
async function evMail(X) { return require('./_timer').autoMails(X.days, 300); }
async function evVoice(X, S) { return require('./_timer').autoCalls(X.days, +((S.ev || {}).voice || {}).days || 1); }
/* ההגדרה מהניהול. hours ריק = פעם ביום עם משימת הבוקר */
async function sched() { const S = (await require('./_lib').loadSetting('sched').catch(() => null)) || {}; return S; }
/* השעות שנקבעו, בדקות מתחילת היום (times = "HH:MM"; hours = הגדרה ישנה בשעות שלמות) */
const timesOf = (S, a, b) => { const x = ((S[a] || {})[b] || {}); const T = Array.isArray(x.times) ? x.times.map(t => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t)); return m ? +m[1] * 60 + +m[2] : -1; }) : (Array.isArray(x.hours) ? x.hours.map(h => +h * 60) : []);
  return T.filter(t => t >= 0 && t < 1440).sort((p, q) => p - q); };
const hoursOf = timesOf;
const PARTS = [['cal', 'mail'], ['cal', 'voice'], ['ev', 'mail'], ['ev', 'voice']];
async function runPart(a, b, X, S) {
  const rep = !X.cont && !!(((S[a] || {})[b] || {}).rep); /* בבקשת המשך: אף פעם לא שולחים שוב למי שכבר קיבל היום */
  if (a === 'cal' && b === 'mail') { const m = await calMail(X, rep); let ap = { asent: 0 }; try { ap = await calAppts(X, rep); } catch (e) { console.error('appt cron', e.message); } return { ...m, ...ap }; }
  if (a === 'cal' && b === 'voice') return calVoice(X, rep);
  if (a === 'ev' && b === 'mail') return evMail(X);
  if (a === 'ev' && b === 'voice') return (((S.ev || {}).voice || {}).on) ? evVoice(X, S) : { off: true };
}
/* מהריצה השעתית (pricing?c=_timer&cron=1): מריץ את החלקים שנקבעה להם השעה הזאת, פעם אחת בשעה */
async function slots() {
  /* רץ מה-Worker (כל 5 דקות, או כל שעה). חלק נשלח כשהגיעה אחת השעות שלו (עד 90 דקות אחורה, אם ריצה התפספסה), פעם אחת לכל שעה שנקבעה */
  const S = await sched(), P = {}; new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date()).forEach(x => { P[x.type] = x.value; });
  const h = +P.hour * 60 + +P.minute;
  const D0 = (await require('./_lib').loadSetting('slotsdone').catch(() => null)) || {}, today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const pend = (a, b) => timesOf(S, a, b).filter(t => t <= h && h - t < 90 && !(D0.day === today && ((D0[a + '-' + b] || []).includes(t))));
  const due = PARTS.filter(([a, b]) => pend(a, b).length); try { await require('./_lib').saveSetting('hourlast', { at: new Date().toISOString(), h }); } catch (e) {}
  if (!due.length) return { h, due: 0 };
  /* שבת וחג (כולל כניסת שבת ביום שישי): לא שולחים */
  const T = require('./_timer'); if (T.holyAt && await T.holyAt(Date.now())) return { h, skipped: 'shabbat' };
  const X = await ctxOf(); if (!X) return { h, skipped: 'shabbat' };
  const { saveSetting } = require('./_lib'), done = D0.day === today ? D0 : { day: today };
  const out = { h };
  for (const [a, b] of due) { const k = a + '-' + b, L = pend(a, b); done[k] = (done[k] || []).concat(L); await saveSetting('slotsdone', done);
    try { out[k] = await runPart(a, b, X, S); } catch (e) { out[k] = { error: String(e.message).slice(0, 120) }; console.error('slot', k, e.message); } }
  return out;
}
module.exports = async (req, res) => {
  const secret = env('CRON_SECRET');
  if (secret && req.headers.authorization !== 'Bearer ' + secret) return json(res, 401, { error: 'unauthorized' });
  const site = (env('SITE_URL') || 'https://www.myluach.org').replace(/\/$/, '');
  const today = todayIL(), tIso = iso(today);
  let sent = 0, failed = 0, checked = 0, vsent = 0, vfailed = 0, asent = 0;
  /* שומר שבת: בשבת ובחג לא שולחים כלום. בערב שבת/חג (הריצה בבוקר, לפני 12:00) שולחים גם את מה שהיה אמור לצאת בשבת ובחג */
  const X = await ctxOf();
  if (!X) { try { await require('./_lib').saveSetting('cronlast', { at: new Date().toISOString(), skipped: 'shabbat' }); } catch (e) {} return json(res, 200, { date: tIso, skipped: 'shabbat' }); }

  /* מגבלת Cloudflare: עד 50 פניות לשרתים אחרים בבקשה אחת. לכן המשימה בשלושה שלבים, כל אחד בבקשה נפרדת עם מכסה משלו.
     שלב 1 (הבקשה מה-Worker): רושם שהמשימה התחילה ומפעיל את שלבים 2 ו-3, ואז תזכורות, הזמנות ותורים.
     שלב 2: מנויים, מיילי חידוש וניקוי. שלב 3: גיבוי, בדיקת אחסון ובדיקת מערכת. כל שלב רושם בסוף את התוצאה שלו (cronpart1..3) */
  const stage = +((req.query || {}).stage) || 1, cont = +((req.query || {}).cont) || 0, L = require('./_lib');
  if (stage === 1 && !cont) {
    try { await L.saveSetting('cronlast', { at: new Date().toISOString(), started: true }); } catch (e) {}
    for (const n of [2, 3]) { const p = fetch(site + '/api/cron-reminders?stage=' + n, { headers: { Authorization: 'Bearer ' + (secret || '') } }).then(r => r.text()).then(x => console.log('stage', n, x.slice(0, 200))).catch(e => console.error('stage', n, e.message)); if (globalThis.__waitUntil) globalThis.__waitUntil(p); }
  }
  const done = async (r) => { try { await L.saveSetting('cronpart' + stage, { at: new Date().toISOString(), ...r }); } catch (e) {} };
  if (stage === 2) {
    const r = {};
    try { const cm = await require('./_timer').cleanMedia(); r.media = cm.deleted || 0; } catch (e) { r.media = 'err'; console.error('clean media', e.message); }
    try { const sa = await require('./_subauto').sync(); r.autosubs = sa.checked || 0; } catch (e) { r.autosubs = 'err'; console.error('subauto', e.message); }
    try { const rn = await require('./_subs').renewMails(); r.renew = rn.sent || 0; } catch (e) { r.renew = 'err'; console.error('renew', e.message); }
    try { const cfg = await L.loadConfig(); r.samples = await require('./_usage').cleanSamples(cfg.sampleKeepDays == null ? 365 : +cfg.sampleKeepDays); } catch (e) { r.samples = 'err'; console.error('clean samples', e.message); }
    try { await require('./_share').clean(); r.shares = 'ok'; } catch (e) { r.shares = 'err'; console.error('clean shares', e.message); }
    await done(r); return json(res, 200, { stage, ...r });
  }
  if (stage === 3) {
    const r = {};
    try { r.backup = await require('./_backup').run(); } catch (e) { r.backup = { error: String(e.message).slice(0, 120) }; console.error('backup', e.message); }
    /* התראה במייל כש-R2 מגיע ל-80% מה-10GB החינמיים (פעם בחודש לכל היותר). הכתובת: ALERT_EMAIL ב-Vercel */
    try {
      const R2 = require('./_r2'), to = require('./_lib').env('ALERT_EMAIL');
      if (R2.on() && to) {
        const C = await R2.list('cal/'), I = await R2.list('img/'), used = [...C, ...I].reduce((a, f) => a + f.size, 0), LIM = 10 * 1024 ** 3;
        const { loadSetting, saveSetting } = require('./_lib'), mon = tIso.slice(0, 7), last = await loadSetting('r2alert').catch(() => null);
        if (used > LIM * 0.8 && !(last && last.month === mon)) {
          const gb = (used / 1024 ** 3).toFixed(2);
          await sendMail({ to, subject: 'MyLuach: האחסון ב-R2 הגיע ל-' + Math.round(used / LIM * 100) + '%', html: frame({ title: 'האחסון ב-R2 מתמלא', body: 'הלוחות השמורים ב-Cloudflare R2 תופסים ' + gb + 'GB מתוך 10GB החינמיים.<br>אפשר לפנות מקום בדף הניהול (שימוש באחסון ← פינוי מקום עכשיו), או להמשיך: כל GB נוסף עולה בערך 1.5 סנט לחודש.' }), text: 'R2: ' + gb + 'GB / 10GB' }, 'alert');
          await saveSetting('r2alert', { month: mon, used });
        }
      }
    } catch (e) { console.error('r2 alert', e.message); }
    try { r.health = await require('./_health').alert(); } catch (e) { r.health = 'err'; console.error('health', e.message); }
    await done(r); return json(res, 200, { stage, ...r });
  }
  X.cont = cont; const days = X.days, S = await sched(), parts = {};
  try {
    /* כל חלק שלא נקבעו לו שעות בניהול רץ כאן, בבוקר (כמו תמיד) */
    for (const [a, b] of PARTS) { if (hoursOf(S, a, b).length) { parts[a + '-' + b] = 'scheduled'; continue; }
      try { const r = await runPart(a, b, X, S); parts[a + '-' + b] = r; if (a === 'cal' && b === 'mail') { sent = r.sent; failed = r.failed; checked = r.checked; asent = r.asent; } if (a === 'cal' && b === 'voice') { vsent = r.vsent; vfailed = r.vfailed; } }
      catch (e) { parts[a + '-' + b] = { error: String(e.message).slice(0, 120) }; console.error('part', a, b, e.message); } }
    /* הזמנות לאירוע במייל שעוד בתור (למשל אחרי שהגענו למגבלה היומית של ספקי המייל) */
    try { const inv = await require('./_timer').cronSend(150); if (inv.sent) console.log('invites sent', inv.sent); } catch (e) { console.error('invite queue', e.message); }
    /* תזכורות לתורים שנקבעו בזימון תורים */
    try { const bk = await require('./_book').remind(days.length - 1); if (bk.sent) console.log('book reminders', bk.sent); } catch (e) { console.error('book remind', e.message); }
    try { await L.saveSetting('cronlast', { at: new Date().toISOString(), sent, failed, vsent, vfailed, asent }); } catch (e) {}
    await done({ sent, failed, vsent, vfailed, asent, ...(X.more ? { more: true } : {}) });
    /* לא הספקנו הכל (מגבלת הפניות): בקשה נוספת ממשיכה מאיפה שעצרנו, עד 8 פעמים. מה שכבר נשלח היום מסומן ולא יישלח שוב */
    if (X.more && cont < 8) { const p = fetch(site + '/api/cron-reminders?stage=1&cont=' + (cont + 1), { headers: { Authorization: 'Bearer ' + (secret || '') } }).then(r => r.text()).then(x => console.log('cont', cont + 1, x.slice(0, 160))).catch(e => console.error('cont', e.message)); if (globalThis.__waitUntil) globalThis.__waitUntil(p); }
    json(res, 200, { date: tIso, days: days.length, checked, sent, failed, vsent, vfailed, asent, parts });
  } catch (e) {
    console.error('cron', e);
    try { await require('./_lib').saveSetting('cronlast', { at: new Date().toISOString(), err: String(e.message || e).slice(0, 200), sent, failed }); } catch (x) {}
    json(res, 500, { error: 'server error', sent, failed });
  }
};
module.exports.slots = slots;
