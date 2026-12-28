/* UPAY: סליקה ישירה (בלי ספק ביניים). השרת מתחבר עם המפתח, מבקש דף תשלום עם הסכום של ההזמנה, ומקבל קישור לדף.
   הלקוח משלם בדף של UPAY (בתוך חלון באתר), ו-UPAY שולחים עדכון לכתובת שלנו (ipnurl) עם תוצאת העסקה.
   משתני סביבה: UPAY_EMAIL (המייל של החשבון ב-UPAY), UPAY_KEY (מפתח ה-API מהאזור האישי; סודי).
   UPAY_TEST_AMOUNT (לא חובה): סכום קבוע לכל רכישה, לבדיקות.
   המבנה לפי ספריות קוד פתוח שעובדות מול UPAY (EasyCard, @smartbill/upay), ונבדק בתשלום אמיתי של ₪1 (26.11.2026). */
'use strict';
const crypto = require('node:crypto');
const { env } = require('./_lib');

const API = 'https://app.upay.co.il/API6/clientsecure/json.php';
const ready = () => !!(env('UPAY_EMAIL') && env('UPAY_KEY'));
const site = () => (env('SITE_URL') || 'https://www.myluach.org').replace(/\/$/, '');

/* חתימה על מספר ההזמנה בכתובת העדכון, כך שרק מי שקיבל את הכתובת מאיתנו (UPAY) יכול לעדכן תשלום */
const sig = id => crypto.createHmac('sha256', env('UPAY_KEY')).update('upay:' + String(id)).digest('hex').slice(0, 32);
function sigOk(id, s) { const exp = sig(id), got = String(s || ''); return got.length === exp.length && crypto.timingSafeEqual(Buffer.from(exp), Buffer.from(got)); }

/* הגדרות הקבלה מהניהול (cfg.rcpt.upay): האם UPAY מפיקים חשבונית מס/קבלה ושולחים ללקוח. ברירת המחדל: לא (הלקוח מקבל רק אישור רכישה מהאתר) */
function rcptOf(cfg) { const R = (cfg && cfg.rcpt && cfg.rcpt.upay) || {}, to = ['owner', 'customer'].includes(R.to) ? R.to : R.create === true ? 'customer' : 'none'; return { create: to !== 'none', to }; }

async function call(msgs) {
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ msgs: JSON.stringify(msgs) }), signal: AbortSignal.timeout(25000) });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {}
  if (!j || !Array.isArray(j.results)) throw new Error('UPAY: תשובה לא צפויה (' + r.status + ')');
  return j.results;
}

/* קריאה כללית ל-API (התחברות + פעולה אחת). לפי תיעוד לא רשמי: github.com/shimondoodkin/upay-api-unofficial */
async function api(mainaction, minoraction, parameters) {
  const em = env('UPAY_EMAIL'), key = env('UPAY_KEY'), H = { refername: 'UPAY', livesystem: 1, language: 'HE' };
  const res = await call([
    { header: H, request: { mainaction: 'CONNECTION', minoraction: 'LOGIN', encoding: 'json', numbertemplate: 1, parameters: { email: em, key } } },
    { header: H, request: { mainaction, minoraction, encoding: 'json', numbertemplate: 1, parameters: parameters || {} } }]);
  const L = res[0] || {}, A = res[1] || {};
  if (!/LOGIN_OK/.test(String((L.header || {}).errormessage || ''))) throw new Error('UPAY login: ' + String((L.header || {}).errordescription || (L.header || {}).errormessage || '').slice(0, 150));
  const code = String((A.header || {}).errorcode || ''), ok = /_OK$/.test(String((A.header || {}).errormessage || '')) || (code && +code % 100 === 0 && +code > 1000);
  return { ok, header: A.header || {}, result: A.result || {} };
}
/* הסתרת פרטים רגישים בתשובות שמוצגות בניהול */
function scrub(o) { const em = env('UPAY_EMAIL'), key = env('UPAY_KEY'); let t = JSON.stringify(o); if (key) t = t.split(key).join('[KEY]'); if (em) t = t.split(em).join('[UPAY_EMAIL]');
  t = t.replace(/("(?:identitynumber|contactcompanyidentity|cardownername|expirydate|sessionid)"\s*:\s*")[^"]*/gi, '$1[hidden]'); return JSON.parse(t); }

/* ===== קבלות (עוסק פטור: RECEIPT) לפי עסקה. מספר העסקה = transactionid מההודעה של UPAY (= cashierid אצלם) ===== */
/* הקבלות של "רק אליי" נרשמות על המייל של החשבון ב-UPAY (UPAY_EMAIL) */
const ownerMail = () => env('UPAY_EMAIL') || env('OWNER_EMAIL') || env('ALERT_EMAIL') || '';
const ilDate = d => new Date(d || Date.now()).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
async function findDoc(cashier) {
  const r = await api('TRANSACTIONSINFO', 'GETSENDINVOICESREPORT', { cashierid: String(cashier) });
  return ((r.result || {}).sentinvoices || []).filter(x => String(x.cashierid) === String(cashier))[0] || null;
}
async function issueReceipt({ cashier, date, email, desc }) {
  const ex = await findDoc(cashier).catch(() => null); if (ex) return { ok: true, existed: true, doc: ex };
  const P = { create: 1, cashierid: String(cashier), creationdate: date || ilDate(), invoicetypename: 'RECEIPT', connectiontype: 1 };
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email || '')) P.contactemail = email;
  let r = await api('CUSTOMEROFFICE', 'CREATECLIENTINVOICE', P);
  if (!r.ok && /PRODUCTDESCRIPTION/.test(String(r.header.errormessage || ''))) { P.products = [{ productdescription: String(desc || 'MyLuach').slice(0, 100), quantity: '1' }]; r = await api('CUSTOMEROFFICE', 'CREATECLIENTINVOICE', P); }
  if (!r.ok && /CASHIERID_EXISTS/.test(String(r.header.errormessage || ''))) return { ok: true, existed: true, doc: await findDoc(cashier).catch(() => null) };
  if (!r.ok) return { ok: false, err: (String(r.header.errormessage || '') + ' ' + String(r.header.errordescription || '')).trim().slice(0, 200) };
  return { ok: true, doc: await findDoc(cashier).catch(() => null) };
}
/* הורדת קובץ המסמך (PDF) מ-UPAY: התחברות לקבלת session, ואז DOWNLOADFILE עם filetype = סוג המסמך (RECEIPT). כך עושה גם האתר של UPAY */
async function downloadDoc(copylink, type) {
  const em = env('UPAY_EMAIL'), key = env('UPAY_KEY'), H = { refername: 'UPAY', livesystem: 1, language: 'HE' };
  const L = (await call([{ header: H, request: { mainaction: 'CONNECTION', minoraction: 'LOGIN', encoding: 'json', numbertemplate: 1, parameters: { email: em, key } } }]))[0] || {};
  const sid = (L.result || {}).sessionid; if (!sid) throw new Error('UPAY login');
  const msg = { header: { sessionid: sid }, request: { mainaction: 'TRANSACTIONSINFO', minoraction: 'DOWNLOADFILE', encoding: 'json', parameters: { filename: copylink, filetype: type || 'RECEIPT' } } };
  const r = await fetch(API + '?msg=' + encodeURIComponent(JSON.stringify(msg)), { signal: AbortSignal.timeout(25000) });
  const buf = new Uint8Array(await r.arrayBuffer());
  if (!r.ok || !(buf.length > 4 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46)) throw new Error('UPAY: הקובץ לא התקבל (' + r.status + ' ' + (r.headers.get('content-type') || '') + ') ' + new TextDecoder().decode(buf.slice(0, 160)));
  return buf;
}
/* קישור חתום לקובץ הקבלה של הזמנה (לניהול, ולמייל ללקוח) */
const rsig = id => crypto.createHmac('sha256', env('UPAY_KEY')).update('rcpt:' + String(id)).digest('hex').slice(0, 32);
const rcptUrl = id => site() + '/api/pricing?c=_uprc&id=' + id + '&s=' + rsig(id);
async function serveReceipt(req, res) {
  const { db, readBody, json } = require('./_lib'), p = readBody(req), id = String(p.id || ''), exp = ready() && /^[0-9a-f]{24}$/.test(id) ? rsig(id) : '', got = String(p.s || '');
  if (!exp || got.length !== exp.length || !crypto.timingSafeEqual(Buffer.from(exp), Buffer.from(got))) return json(res, 403, { error: 'signature' });
  try {
    let o = ((await db('orders?id=eq.' + id + '&select=id,callback')) || [])[0]; if (!o) return json(res, 404, { error: 'no order' });
    let R = (o.callback || {}).receipt || {};
    if (!(R.by === 'upay' && R.link)) { await receiptForOrder(id, {}); o = ((await db('orders?id=eq.' + id + '&select=id,callback')) || [])[0]; R = ((o || {}).callback || {}).receipt || {}; }
    if (!R.link) return json(res, 404, { error: 'אין קבלה להזמנה הזו' });
    const pdf = await downloadDoc(R.link, R.type || 'RECEIPT');
    res.statusCode = 200; res.setHeader('Content-Type', 'application/pdf'); res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', "inline; filename=\"receipt-" + (R.number || id.slice(0, 8)) + ".pdf\"; filename*=UTF-8''" + encodeURIComponent('קבלה-' + (R.number || id.slice(0, 8)) + '.pdf'));
    return res.end(Buffer.from(pdf));
  } catch (e) { console.error('upay rcpt', e.message); return json(res, 502, { error: String(e.message || e).slice(0, 300) }); }
}
/* שליחת הקבלה ללקוח במייל מהאתר (עם הקובץ מצורף וקישור) */
async function sendReceipt(id, to) {
  const { db } = require('./_lib'), P = require('./_paid');
  const o = ((await db('orders?id=eq.' + id + '&select=*')) || [])[0]; if (!o) return { ok: false, err: 'הזמנה לא נמצאה' };
  const email = String(to || o.email || '').trim(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, err: 'אין מייל ללקוח בהזמנה' };
  let R = (o.callback || {}).receipt || {}; if (!(R.by === 'upay' && R.link)) { const x = await receiptForOrder(id, {}); if (!x.ok) return x; R = x.receipt; }
  await downloadDoc(R.link, R.type || 'RECEIPT'); /* לוודא שהקובץ זמין לפני ששולחים */
  const url = rcptUrl(id), V = { ...P.vars({ ...o, via: 'UPAY' }), 'קבלה': R.number || '' };
  const sent = await P.send('rcpt', email, V, { url, attach: { url, name: 'קבלה-' + (R.number || id.slice(0, 8)) + '.pdf', type: 'application/pdf' } }, 'rcpt');
  const cb = o.callback && typeof o.callback === 'object' ? o.callback : {}, sentLog = [...((cb.receipt || {}).sent || []), { at: new Date().toISOString(), to: email }].slice(-5);
  await db('orders?id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ callback: { ...cb, receipt: { ...(cb.receipt || R), sent: sentLog } } }) }).catch(() => {});
  return { ok: true, to: email, via: sent };
}
/* שליחת הקבלה שהופקה לבעל האתר (למייל של החשבון ב-UPAY), כקובץ מצורף. המייל לא נרשם על הקבלה עצמה */
async function mailOwner(id) {
  const to = ownerMail(); if (!to) return { ok: false, err: 'אין מייל' };
  const { db } = require('./_lib'), P = require('./_paid');
  const o = ((await db('orders?id=eq.' + id + '&select=*')) || [])[0]; const R = ((o || {}).callback || {}).receipt || {}; if (!o || !R.link) return { ok: false, err: 'אין קבלה' };
  const url = rcptUrl(id), V = { ...P.vars({ ...o, via: 'UPAY' }), 'קבלה': R.number || '' };
  await P.send('rcptown', to, V, { url: site() + '/admin', attach: { url, name: 'קבלה-' + (R.number || id.slice(0, 8)) + '.pdf', type: 'application/pdf' } }, 'rcptown');
  return { ok: true };
}
/* מספר העסקה של הזמנה ששולמה דרך UPAY */
function cashierOf(o) { const lg = (((o.callback || {}).upay || {}).log || []).filter(x => x.ok).pop(); return String(((lg || {}).body || {}).transactionid || o.txn || '').replace(/\D/g, ''); }
/* הפקת קבלה להזמנה ושמירתה בהזמנה (callback.receipt, כמו בשאר הספקים) */
async function receiptForOrder(id, { email } = {}) {
  const { db } = require('./_lib');
  const o = ((await db('orders?id=eq.' + id + '&select=id,plan,amount,status,paid_at,txn,callback')) || [])[0];
  if (!o) return { ok: false, err: 'הזמנה לא נמצאה' };
  const cashier = cashierOf(o); if (!cashier) return { ok: false, err: 'אין מספר עסקה של UPAY בהזמנה' };
  let r; try { r = await issueReceipt({ cashier, date: ilDate(o.paid_at), email, desc: 'MyLuach · ' + o.plan }); } catch (e) { r = { ok: false, err: String(e.message || e).slice(0, 200) }; }
  const d = r.doc || {}, cb = o.callback && typeof o.callback === 'object' ? o.callback : {};
  const receipt = r.ok ? { by: 'upay', number: String(d.clientinvoiceid || d.invoiceid || ''), link: d.copylink || '', cashier, type: d.invoicetype || 'RECEIPT', at: new Date().toISOString(), existed: !!r.existed, to: email || '' }
    : { by: 'upay', error: r.err, cashier, at: new Date().toISOString() };
  await db('orders?id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ callback: { ...cb, receipt } }) }).catch(() => {});
  return { ...r, receipt };
}

/* יצירת דף תשלום להזמנה. מחזיר את הקישור לדף */
async function createPayment({ id, amount, desc, email, phone, cfg }) {
  const em = env('UPAY_EMAIL'), key = env('UPAY_KEY'), H = { refername: 'UPAY', livesystem: 1, language: 'HE' }, R = rcptOf(cfg);
  const q = 'c=_upaycb&id=' + id + '&s=' + sig(id);
  const tr = { email: em, amount: (Math.round(amount * 100) / 100).toFixed(2), numberpayments: '1', currency: 'NIS', commissionreduction: '1', acceptedtransaction: '1',
    comment: String(desc || 'MyLuach').slice(0, 100), productdescription: String(desc || 'MyLuach').slice(0, 100),
    ipnurl: site() + '/api/pricing?' + q, returnurl: site() + '/pay-return.html?ok=1&via=upay',
    createinvoiceandreceipt: '0', createinvoice: '0', createreceipt: '0' };
  /* הקבלה מופקת על ידי האתר אחרי התשלום (receiptForOrder), לא בדף התשלום של UPAY */
  const ph = String(phone || '').replace(/\D/g, ''); if (/^05\d{8}$/.test(ph)) tr.cellphonenotify = ph;
  const res = await call([
    { header: H, request: { mainaction: 'CONNECTION', minoraction: 'LOGIN', encoding: 'json', numbertemplate: 1, parameters: { email: em, key } } },
    { header: H, request: { mainaction: 'CASHIER', minoraction: 'REDIRECTDEPOSITCREDITCARDTRANSFER', encoding: 'json', numbertemplate: 1, parameters: { transfers: [tr], key, cardreader: '0', creditcardcompanytype: 'ISR', creditcardtype: 'MA' } } }]);
  const L = res[0] || {}, C = res[1] || {};
  if (!L.success || !/LOGIN_OK/.test(String((L.header || {}).errormessage || ''))) throw new Error('UPAY login: ' + String((L.header || {}).errordescription || (L.header || {}).errormessage || '').slice(0, 150));
  const t = ((C.result || {}).transactions || [])[0] || {};
  if (!/_OK$/.test(String((C.header || {}).errormessage || '')) || !/^https:\/\//.test(String(t.url || ''))) throw new Error('UPAY: ' + String((C.header || {}).errordescription || (C.header || {}).errormessage || 'לא נוצר דף תשלום').slice(0, 150));
  return { url: t.url, cashier: String(t.cashierid || '') };
}

/* קריאת העדכון מ-UPAY (מגיע בכתובת, GET). דוגמה אמיתית: errordescription=SUCCESS, providererrorcode=0, amount, transactionid, providerconfirmationnumber */
function parse(p) {
  const d = String(p.errordescription || '').toUpperCase(), code = String(p.providererrorcode ?? '');
  const ok = d === 'SUCCESS' && (code === '' || code === '0') ? true : d === 'FAILURE' || (code && code !== '0') ? false : null;
  const amt = Number(p.amount ?? p.depositamount); 
  return { ok, amount: isFinite(amt) ? amt : null, txn: String(p.transactionid || ''), conf: String(p.providerconfirmationnumber || ''), cashier: String(p.depositcashierid || ''),
    card: String(p.fourdigits || ''), brand: String(p.cardname || p.cardtype || ''), payments: String(p.numberpayments || '') };
}
/* מה שומרים מההודעה (בלי ת"ז, שם בעל הכרטיס ותוקף) */
const keep = p => { const o = {}; ['errordescription', 'providererrorcode', 'providererrordescription', 'amount', 'depositamount', 'depositnetamount', 'transactionid', 'depositcashierid', 'providerconfirmationnumber', 'fourdigits', 'cardtype', 'cardname', 'companytype', 'clearer', 'numberpayments', 'actiondate', 'foreign', 'emailnotify'].forEach(k => { if (p[k] != null && p[k] !== '') o[k] = String(p[k]).slice(0, 120); }); return o; };

/* העדכון מ-UPAY: /api/pricing?c=_upaycb&id=<הזמנה>&s=<חתימה>&...תוצאת העסקה */
async function callback(req, res) {
  const { db, readBody, json } = require('./_lib');
  const p = readBody(req), id = String(p.id || ''), s = p.s;
  /* יומן כל ההודעות (גם כפולות או לא תקינות), בלי פרטים אישיים, לבירורים */
  try { const { loadSetting, saveSetting } = require('./_lib'), lg = await loadSetting('upaylog'), L = Array.isArray(lg.items) ? lg.items : [];
    L.unshift({ at: new Date().toISOString(), method: 'CB ' + req.method, order: id.slice(0, 24), sig: !!s && ready() && /^[0-9a-f]{24}$/.test(id) && sigOk(id, s), data: keep(p) }); await saveSetting('upaylog', { items: L.slice(0, 60) }); } catch (e) {}
  try {
    if (!/^[0-9a-f]{24}$/.test(id) || !ready() || !sigOk(id, s)) return json(res, 403, { error: 'signature' });
    const rows = await db('orders?id=eq.' + id + '&select=*'); const o = rows && rows[0];
    if (!o) return json(res, 404, { error: 'no order' });
    const r = parse(p), cb = o.callback && typeof o.callback === 'object' ? o.callback : {};
    const upay = { ...(cb.upay || {}), log: [...(((cb.upay || {}).log) || []), { at: new Date().toISOString(), ok: r.ok, body: keep(p) }].slice(-6) };
    if (r.conf) upay.conf = r.conf; if (r.card) upay.card = r.card;
    if (o.status === 'paid') { await db('orders?id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ callback: { ...cb, upay } }) }); return json(res, 200, { ok: true, already: true }); }
    const enough = r.amount != null && r.amount + 0.001 >= Number(o.amount);
    if (r.ok === true && enough) {
      await require('./_paid').markPaid(o, { txn: r.txn || o.txn || '', callback: { ...cb, upay } }, 'UPAY');
      /* "רק אליי": האתר מפיק קבלה לעסקה, עם המייל של בעל האתר */
      /* קבלה אוטומטית: "רק אליי" = בלי מייל על הקבלה; "ללקוח" = המייל של הרוכש על הקבלה (UPAY שולחים לו את המקור). בשני המקרים העתק אליך */
      try { const cfg = await require('./_lib').loadConfig(), to = rcptOf(cfg).to;
        if (to === 'owner' || to === 'customer') { const em = to === 'customer' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(o.email || '') ? o.email : ''; const x = await receiptForOrder(id, em ? { email: em } : {}); if (x.ok) await mailOwner(id); } } catch (e) { console.error('upay receipt', e.message); }
      return json(res, 200, { ok: true });
    }
    /* עסקה שנדחתה: ההזמנה נשארת פתוחה, כי הלקוח יכול לנסות כרטיס אחר באותו דף */
    const status = r.ok === true ? 'underpaid' : o.status;
    await db('orders?id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status, callback: { ...cb, upay } }) });
    json(res, 200, { ok: true });
  } catch (e) { console.error('upay callback', e); json(res, 500, { error: 'server error' }); }
}

module.exports = { mailOwner, ready, createPayment, parse, sigOk, callback, rcptOf, api, scrub, findDoc, issueReceipt, receiptForOrder, cashierOf, ownerMail, downloadDoc, rcptUrl, serveReceipt, sendReceipt };
