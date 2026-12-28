/* דף הניהול: קריאה ושמירה של המחירים, המבצע והקופונים, ורשימת הזמנות אחרונות.
   הגישה בסיסמה: משתנה הסביבה ADMIN_PASSWORD ב-Vercel. */
'use strict';
const crypto = require('node:crypto');
const { LP, PAID, loadConfig, publicPricing, env, db, readBody, json } = require('./_lib');

function okPass(given) {
  const real = env('ADMIN_PASSWORD');
  if (!real || real.length < 8) return false;
  const a = crypto.createHash('sha256').update(String(given || '')).digest();
  const b = crypto.createHash('sha256').update(real).digest();
  return crypto.timingSafeEqual(a, b);
}

const fpts = p => { if (!Array.isArray(p) || p.length < 3) return undefined; return p.slice(0, 32).map(q => { q = Array.isArray(q) ? q : []; const f = v => { v = Number(v); return isFinite(v) ? Math.round(Math.max(-0.1, Math.min(1.1, v)) * 1000) / 1000 : 0.5; }; return q[2] ? [f(q[0]), f(q[1]), 1] : [f(q[0]), f(q[1])]; }); };
const num = (v, lo, hi) => { if (v == null || v === '') return null; v = Number(v); return isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v * 100) / 100)) : null; };
const date = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '';
const planList = v => (Array.isArray(v) ? v : []).filter(x => PAID.indexOf(x) >= 0 || x === 'event');

/* מנקים את מה שהגיע מהדפדפן לפני שמירה */
function clean(c) {
  const out = { plans: {}, sale: null, coupons: [] };
  PAID.forEach(id => {
    const o = (c.plans || {})[id] || {};
    /* מחיר 0 למסלול בתשלום אינו תקף: נשמר כריק, כלומר המחיר שבקובץ */
    const pos = v => { v = num(v, 0, 100000); return v > 0 ? v : null; };
    out.plans[id] = { ils: pos(o.ils), usd: pos(o.usd), intro: num(o.intro, 0, 100) };
  });
  const s = c.sale || {};
  out.sale = { on: !!s.on, percent: num(s.percent, 0, 100) || 0, plans: planList(s.plans), until: date(s.until), label: String(s.label || '').slice(0, 60) };
  const seen = {};
  (c.coupons || []).forEach(x => {
    const code = String(x.code || '').trim().toUpperCase().replace(/[^A-Z0-9א-ת_-]/g, '').slice(0, 30);
    if (!code || seen[code]) return; seen[code] = 1;
    out.coupons.push({ code, percent: num(x.percent, 0, 100) || 0, plans: planList(x.plans), until: date(x.until), max: Math.max(0, parseInt(x.max, 10) || 0), on: !!x.on, note: String(x.note || '').slice(0, 80) });
  });
  const t = c.ticker || {};
  const ints = v => [...new Set((Array.isArray(v) ? v : []).map(x => parseInt(x, 10)).filter(x => x >= 0 && x < 100000))].slice(0, 20000);
  out.pay = ['paypal', 'sumit', 'yesh', 'upay'].includes(c.pay) ? c.pay : 'nedarim';
  out.payAlso = (Array.isArray(c.payAlso) ? c.payAlso : []).filter((x, i, l) => ['nedarim', 'paypal', 'sumit', 'yesh', 'upay'].includes(x) && x !== out.pay && l.indexOf(x) === i);
  /* קבלות ללקוח, לכל חברת תשלום שמאפשרת לשלוט בזה מהאתר: SUMIT (לשלוח או לא), יש חשבונית (להפיק, לשלוח, סוג מסמך) */
  { const R = c.rcpt || {}, S = R.sumit || {}, Y = R.yesh || {};
    const other = k => { const X = R[k] || {}; return { by: ['sumit', 'yesh'].includes(X.by) ? X.by : '', send: X.send !== false }; };
    /* נדרים פלוס, ביט ו-PayPal לא מפיקים קבלה דרך האתר: אפשר להפיק להם קבלה ב-SUMIT או ביש חשבונית אחרי התשלום */
    out.rcpt = { upay: { to: ['owner', 'customer'].includes((R.upay || {}).to) ? R.upay.to : (R.upay || {}).create === true ? 'customer' : 'none' }, sumit: { send: S.send !== false }, yesh: { create: Y.create !== false, send: Y.send !== false, doc: [6, 9, 11].includes(+Y.doc) ? +Y.doc : 6 },
      nedarim: other('nedarim'), bit: other('bit'), paypal: other('paypal'), sumitDoc: +R.sumitDoc === 1 ? 1 : 2 }; }
  out.sumitCap = Math.max(0, Math.min(100000, parseInt(c.sumitCap, 10) || 0));
  out.sumitOps = Math.max(1, Math.min(20, parseInt(c.sumitOps, 10) || 2));
  out.sumitPeriod = c.sumitPeriod === 'rolling' ? 'rolling' : 'month';
  out.payAfter = ['nedarim', 'upay'].includes(c.payAfter) ? c.payAfter : 'paypal';
  out.ppAcct = !!c.ppAcct;
  out.ppGpay = !!c.ppGpay;
  out.bitOff = !!c.bitOff;
  /* מסלולים קבועים שהוסתרו מהמכירה */
  out.off = (Array.isArray(c.off) ? c.off : []).filter(x => ['basic', 'family', 'full', 'cdbasic', 'cdfull'].includes(x));
  /* נוסח המיילים */
  { const T = c.mailTpl || {}; out.mailTpl = {};
    for (const k of Object.keys(require('./_paid').DEFAULTS)) { const t = T[k] || {}, o = {}; for (const f of ['subject', 'title', 'body', 'button', 'foot']) if (t[f] != null && String(t[f]).trim() !== '') o[f] = String(t[f]).slice(0, f === 'body' ? 3000 : 200); if (Object.keys(o).length) out.mailTpl[k] = o; } }
  /* מסלולים נוספים מהניהול */
  out.extra = (Array.isArray(c.extra) ? c.extra : []).slice(0, 20).map(x => ({
    id: /^x[a-z0-9]{1,12}$/.test(String(x.id || '')) ? String(x.id) : 'x' + Math.random().toString(36).slice(2, 8),
    name: String(x.name || '').trim().slice(0, 30) || 'מסלול חדש', base: ['basic', 'family', 'full', 'cdbasic', 'cdfull'].includes(x.base) ? x.base : 'full',
    ils: num(x.ils, 0, 100000) || 0, usd: num(x.usd, 0, 100000) || 0,
    downloads: x.downloads === '' || x.downloads == null ? null : Math.max(0, Math.min(100, parseInt(x.downloads, 10) || 0)),
    events: x.events === '' || x.events == null ? null : Math.max(0, Math.min(100000, parseInt(x.events, 10) || 0)),
    tagline: String(x.tagline || '').slice(0, 80), bullets: (Array.isArray(x.bullets) ? x.bullets : String(x.bullets || '').split('\n')).map(t => String(t).trim().slice(0, 90)).filter(Boolean).slice(0, 8),
    cd: !!x.cd, on: !!x.on
  }));
  { const r = c.renew || {}, P = {}; Object.entries(r.plans || {}).forEach(([k, v]) => { if (/^[\w-]{1,30}$/.test(k) && v !== '' && v != null) P[k] = num(v, 0, 100) || 0; }); out.renew = { on: !!r.on, percent: num(r.percent, 0, 100) || 0, plans: P }; }
  out.sampleImgRate = Math.max(0, Math.min(100, parseInt(c.sampleImgRate == null ? 20 : c.sampleImgRate, 10) || 0));
  { const sh = c.shabbat || {}; out.shabbat = { on: sh.on !== false, yt: sh.yt !== false, before: Math.max(0, Math.min(120, parseInt(sh.before, 10) || 0)), after: Math.max(0, Math.min(120, parseInt(sh.after, 10) || 0)), deg: Math.max(3, Math.min(20, parseFloat(sh.deg) || 8.5)) }; }
  out.sampleKeepDays = Math.max(0, Math.min(3650, parseInt(c.sampleKeepDays == null ? 365 : c.sampleKeepDays, 10) || 0));
  out.torah = { on: !!(c.torah && c.torah.on) };
  out.sampleImgPx = Math.max(80, Math.min(1600, parseInt(c.sampleImgPx, 10) || 220));
  out.sampleImgQ = Math.max(20, Math.min(95, parseInt(c.sampleImgQ, 10) || 55));
  out.sampleRate = Math.max(0, Math.min(100, parseInt(c.sampleRate == null ? 100 : c.sampleRate, 10) || 0));
  out.ticker = { mode: ['auto', 'selected', 'off'].includes(t.mode) ? t.mode : 'auto', ids: ints(t.ids), hide: ints(t.hide) };
  return out;
}

/* יומן פעולות הניהול (settings → adminlog, 600 אחרונות). פעולות קריאה בלבד לא נרשמות */
const ALOG_RO = /^(mailalert|dir_(books|search|blocklist|cfgget)|gmget|receipt|subsget|pdfget|pdfstats|signlist|signget|prodget|cu_search|schedget|fbget|custget|evpget|fin|giftlist|greet(fonts|stick|tpl)?get|indexqueue|mailplan|mailpreview|msgget|snapget|usage|yzready|yzsearch|yzday|page(slist|get)|libget|secget|ev_(stats|list|get)|cu_extra|cu_recent|health|alog|maintget)$/;
async function alogAdd(req, b, act, st) {
  const { loadSetting, saveSetting } = require('./_lib'), SEC = require('./_sec');
  const ip = SEC.ipOf(req) || '', now = new Date().toISOString();
  let L = await loadSetting('adminlog').catch(() => []); if (!Array.isArray(L)) L = [];
  /* כניסה: נרשמת פעם בחצי שעה לכל כתובת */
  if (act === 'login' && L.some(x => x.a === 'login' && x.ip === ip && Date.now() - Date.parse(x.t) < 1800e3)) return;
  const pick = ['slug', 'email', 'to', 'id', 'name', 'plan', 'code', 'k', 'phone', 'page', 'key', 'cat'];
  let d = ''; for (const k of pick) { const v = b[k]; if (v != null && v !== '' && typeof v !== 'object') { d = k + ': ' + String(v).slice(0, 60); break; } }
  if (act === 'table' && b.del) d = (b.name || '') + ' · ' + (Array.isArray(b.del) ? b.del.length : 0) + ' שורות';
  if (act === 'ev_credit') d += ' · ' + ['emails', 'sms', 'calls'].filter(k => +b[k]).map(k => k + ' ' + b[k]).join(' ');
  if (act === 'refund') d += ' · ' + (b.amount || 'הכל') + ' ₪';
  if (act === 'maintset') d = b.on ? (b.full ? 'סגירת האתר' : 'פס תחזוקה') + (b.buy ? ' + חסימת רכישות' : '') : (b.buy ? 'חסימת רכישות' : 'כבוי');
  if (b.why || b.note) d += ' · ' + String(b.why || b.note).slice(0, 80);
  L.unshift({ t: now, a: act, d, ok: st < 400, ip, ua: SEC.uaInfo ? String(SEC.uaInfo(req.headers['user-agent'] || '') || '').slice(0, 60) : '' });
  await saveSetting('adminlog', L.slice(0, 600));
}
/* הפונקציה מחכה גם לרישום ביומן הפעולות, כדי שהתשובה תישלח רק אחריו (אחרת ב-Cloudflare התשובה יוצאת ריקה) */
module.exports = async (req, res) => { await main(req, res); if (res.__logP) await res.__logP; };
async function main(req, res) {
  const b = readBody(req), SEC = require('./_sec');
  /* הגבלת ניסיונות: אחרי 5 סיסמאות שגויות מאותה כתובת, נעילה ל-5 דקות, אחר כך 15, שעה, 4 שעות, יום */
  const lock = await SEC.loginLocked(req).catch(() => null);
  if (lock) return json(res, 429, { error: 'locked', until: lock.until, level: lock.level });
  if (!okPass(req.headers['x-admin-password'] || b.password)) {
    await new Promise(r => setTimeout(r, 800));
    if (!env('ADMIN_PASSWORD')) return json(res, 503, { error: 'ADMIN_PASSWORD not set' });
    const nl = await SEC.loginResult(req, false).catch(() => null);
    if (nl) return json(res, 429, { error: 'locked', until: nl.until, level: nl.level });
    return json(res, 401, { error: 'wrong password' });
  }
  await SEC.loginResult(req, true).catch(() => {});
  /* יומן פעולות: כל פעולה שמשנה משהו (וכניסה לניהול) נרשמת אחרי שהיא מסתיימת */
  { const act = String(b.action || '');
    if (req.method === 'GET' ? !act : (act && !ALOG_RO.test(act) && !(act === 'table' && !b.del))) {
      const end0 = res.end.bind(res); let once = false;
      res.end = function (...a) { if (once) return end0(...a); once = true; res.__logP = alogAdd(req, b, act || 'login', res.statusCode).catch(() => {}).then(() => end0(...a)); return res; };
    } }
  try {
    /* בדיקת מערכת, יומן פעולות, מצב תחזוקה */
    if (req.method === 'POST' && b.action === 'health') return json(res, 200, await require('./_health').run());
    if (req.method === 'POST' && b.action === 'alog') { const L = await require('./_lib').loadSetting('adminlog').catch(() => []); return json(res, 200, { items: Array.isArray(L) ? L : [] }); }
    /* הפקת קבלה ב-UPAY להזמנה ששולמה (נשלחת רק לבעל האתר) */
    if (req.method === 'POST' && b.action === 'uprcpt') {
      const U = require('./_upay'); if (!U.ready()) return json(res, 400, { error: 'חסרים UPAY_EMAIL / UPAY_KEY' });
      if (!/^[0-9a-f]{24}$/.test(String(b.id || ''))) return json(res, 400, { error: 'מספר הזמנה' });
      if (b.mode === 'url') return json(res, 200, { url: U.rcptUrl(String(b.id)) });
      if (b.mode === 'send') { try { return json(res, 200, await U.sendReceipt(String(b.id), b.to)); } catch (e) { return json(res, 200, { ok: false, err: String(e.message || e).slice(0, 300) }); } }
      const em = String(b.email || '').trim(), r = await U.receiptForOrder(String(b.id), /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em) ? { email: em.slice(0, 120) } : {});
      /* קבלה חדשה (לא קיימת מקודם): נשלחת גם אליך במייל, כמו בהפקה האוטומטית */
      if (r.ok && !r.existed) r.mailed = !!(await U.mailOwner(String(b.id)).catch(() => ({}))).ok;
      return json(res, 200, r);
    }
    /* בדיקות חשבוניות UPAY (לפי תיעוד לא רשמי). report/tx: קריאה בלבד. draft: טיוטה (create=0), בלי מסמך רשמי */
    if (req.method === 'POST' && b.action === 'uptest') {
      const U = require('./_upay'); if (!U.ready()) return json(res, 400, { error: 'חסרים UPAY_EMAIL / UPAY_KEY' });
      const d = /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : new Date().toISOString().slice(0, 10), cid = String(b.cashier || '').replace(/\D/g, '').slice(0, 15);
      const day = (x, e) => x + (e ? 'T23:59:59.999z' : 'T00:00:00.000z'), out = {};
      if (b.what === 'last') {
        const rows = await require('./_lib').db('orders?select=id,amount,plan,paid_at,txn,callback&status=eq.paid&callback->upay=not.is.null&order=paid_at.desc&limit=8').catch(() => []);
        return json(res, 200, { orders: (rows || []).map(o => { const lg = ((o.callback || {}).upay || {}).log || [], ok = lg.filter(x => x.ok).pop() || {}, bd = ok.body || {};
          return { id: o.id, amount: o.amount, plan: o.plan, paid_at: o.paid_at, txn: bd.transactionid || o.txn || '', cashier: bd.depositcashierid || '' }; }) });
      }
      try {
        if (b.what === 'report') {
          out.byDate = U.scrub(await U.api('TRANSACTIONSINFO', 'GETSENDINVOICESREPORT', { fromdate: d, todate: d }));
          out.byTime = U.scrub(await U.api('TRANSACTIONSINFO', 'GETSENDINVOICESREPORT', { starttime: day(d), endtime: day(d, 1) }));
          if (cid) out.byCashier = U.scrub(await U.api('TRANSACTIONSINFO', 'GETSENDINVOICESREPORT', { cashierid: cid }));
        } else if (b.what === 'tx') {
          out.byDate = U.scrub(await U.api('TRANSACTIONSINFO', 'GETTRANSACTIONS', { fromdate: d, todate: d }));
          if (cid) out.byCashier = U.scrub(await U.api('TRANSACTIONSINFO', 'GETTRANSACTIONS', { cashierids: [cid] }));
        } else if (b.what === 'draft') {
          if (!cid) return json(res, 400, { error: 'צריך מספר עסקה' });
          out.draft = U.scrub(await U.api('CUSTOMEROFFICE', 'CREATECLIENTINVOICE', { create: 0, cashierid: cid, creationdate: d, invoicetypename: 'INVOICEANDRECEIPT', connectiontype: 1 }));
        } else if (b.what === 'file') {
          if (!cid) return json(res, 400, { error: 'צריך מספר עסקה' });
          const doc = await U.findDoc(cid); out.doc = doc ? { clientinvoiceid: doc.clientinvoiceid, invoicetype: doc.invoicetype, copylink: doc.copylink } : null;
          /* תשובות ארוכות (כמו קובץ) מוצגות מקוצרות, עם האורך */
          const cut = v => JSON.parse(JSON.stringify(v, (k, x) => typeof x === 'string' && x.length > 300 ? x.slice(0, 120) + '…[' + x.length + ' chars]' : x));
          if (doc && doc.copylink) for (const ft of ['r', 'i']) out['download_' + ft] = cut(U.scrub(await U.api('TRANSACTIONSINFO', 'DOWNLOADFILE', { filename: doc.copylink, filetype: ft }).catch(e => ({ error: e.message }))));
          const gr = await U.api('TRANSACTIONSINFO', 'GETRECEIPT', { transactionid: cid, copy: 1 }).catch(e => ({ error: e.message }));
          const msg = String(((gr || {}).result || {}).message || '');
          out.getreceipt_links = [...new Set((msg.match(/https?:\/\/[^"'\s<>]+/g) || []))].slice(0, 15);
          out.getreceipt_text = msg.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600);
          out.getreceipt = cut(U.scrub(gr));
          /* ניסיונות נוספים להורדה: שם הקובץ בגרסאות שונות, וכתובות ישירות אפשריות */
          if (doc && doc.copylink) {
            const base = doc.copylink.replace(/\.pdf$/, ''), names = [doc.copylink, base, base.replace(/equal/g, '='), base.replace(/equal/g, '=') + '.pdf'];
            out.dl_tries = [];
            for (const fn of names) for (const ft of ['pdf', 'e', 'c']) { const r = await U.api('TRANSACTIONSINFO', 'DOWNLOADFILE', { filename: fn, filetype: ft }).catch(e => ({ ok: false, header: { errormessage: e.message } }));
              out.dl_tries.push({ fn: fn.slice(0, 12) + '…' + fn.slice(-10), ft, ok: r.ok, msg: (r.header || {}).errormessage, keys: Object.keys(r.result || {}) }); if (r.ok) { out.dl_ok = cut(U.scrub(r)); break; } }
            out.url_tries = [];
            for (const u of ['https://app.upay.co.il/BANKRESOURCES/UPAY/invoices/' + doc.copylink, 'https://app.upay.co.il/BANKRESOURCES/UPAY/copyinvoices/' + doc.copylink, 'https://app.upay.co.il/API6/invoices/' + doc.copylink, 'https://app.upay.co.il/BANKRESOURCES/UPAY/files/' + doc.copylink]) {
              try { const r = await fetch(u, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(8000) }); out.url_tries.push({ u: u.replace(doc.copylink, '<copylink>'), status: r.status, type: r.headers.get('content-type'), len: r.headers.get('content-length') }); try { r.body && r.body.cancel(); } catch (e) {} } catch (e) { out.url_tries.push({ u: u.replace(doc.copylink, '<copylink>'), err: e.message }); } }
          }
        } else return json(res, 400, { error: 'what?' });
      } catch (e) { out.error = String(e.message || e).slice(0, 300); }
      try { const { loadSetting, saveSetting } = require('./_lib'), lg = await loadSetting('upaylog'), L = Array.isArray(lg.items) ? lg.items : []; L.unshift({ at: new Date().toISOString(), method: 'ADMIN-TEST ' + b.what, raw: JSON.stringify(out).slice(0, 6000) }); await saveSetting('upaylog', { items: L.slice(0, 60) }); } catch (e) { out.logErr = String(e.message || e).slice(0, 200); }
      try { await require('./_lib').saveSetting('uptest_' + b.what, { at: new Date().toISOString(), out }); } catch (e) { out.logErr2 = String(e.message || e).slice(0, 200); }
      return json(res, 200, out);
    }
    /* שליחת ברכה מעוצבת במייל מאתר הברכות */
    if (req.method === 'POST' && (b.action === 'gmget' || b.action === 'gmset')) {
      const { loadSetting, saveSetting } = require('./_lib');
      if (b.action === 'gmset') await saveSetting('greetmail', { on: !!b.on, free: !!b.free, perDay: Math.max(1, Math.min(500, parseInt(b.perDay, 10) || 20)) });
      return json(res, 200, (await loadSetting('greetmail').catch(() => null)) || {});
    }
    /* עריכת PDF (api/_pdfpay.js): עריכה חינמית, מה חסום בה, ומחירים */
    if (req.method === 'POST' && (b.action === 'pdfget' || b.action === 'pdfset')) {
      const PP = require('./_pdfpay');
      if (b.action === 'pdfset') await require('./_lib').saveSetting('pdf', PP.clean(b.pdf || {}));
      return json(res, 200, { pdf: await PP.cfg(), feats: Object.entries(PP.FEATS) });
    }
    /* חתימה דיגיטלית מוצפנת ועמוד אימות (api/_pdfsign.js) */
    if (req.method === 'POST' && (b.action === 'signget' || b.action === 'signset' || b.action === 'signgen')) {
      const SG = require('./_pdfsign'), L = require('./_lib');
      if (b.action === 'signset') await L.saveSetting('sign', SG.clean(b.sign || {}));
      if (b.action === 'signgen') {
        if ((process.env.MYLUACH_SIGN_KEY && process.env.MYLUACH_SIGN_CERT)) return json(res, 200, { error: 'env', message: 'התעודה מוגדרת במשתני הסביבה של השרת, ולא ניתן ליצור אותה מכאן.' });
        const ex = await SG.loadKey(); if (ex && !b.replace) return json(res, 200, { error: 'exists', message: 'כבר יש תעודה. ליצירה מחדש (החתימות הקודמות ימשיכו להיבדק, אבל אדובי יראה תעודה אחרת) צריך לאשר החלפה.' });
        const k = await SG.makeKey(String(b.name || '').slice(0, 60) || undefined); await L.saveSetting('signkey', k); SG.reset();
      }
      const K = await SG.loadKey().catch(() => null);
      return json(res, 200, { sign: await SG.cfg(), has: !!K, fp: K ? K.fp : '', env: !!(process.env.MYLUACH_SIGN_KEY && process.env.MYLUACH_SIGN_CERT) });
    }
    /* עריכת PDF: סקירה (הורדות, מכירות, חתימות) ורשימת המסמכים החתומים, כולל ביטול חתימה */
    if (req.method === 'POST' && b.action === 'pdfstats') {
      const rows = (await db('orders?select=plan,amount,coupon,paid_at,created_at&status=eq.paid&or=(plan.eq.pdf,plan.like.psingle*,plan.like.ppack*,plan.like.psub*)&order=created_at.desc&limit=5000').catch(() => [])) || [];
      const sg = (await db('settings?key=like.vf:*&select=value&limit=2000').catch(() => [])) || [];
      const now = Date.now(), D30 = now - 30 * 864e5, D1 = now - 864e5, ts = o => new Date(o.paid_at || o.created_at).getTime();
      const dl = { total: 0, d30: 0, d1: 0, via: {} }, sales = { n: 0, sum: 0, n30: 0, sum30: 0, kinds: {} }, sig = { total: sg.length, d30: 0 };
      for (const o of rows) {
        const t = ts(o);
        if (o.plan === 'pdf') { dl.total++; if (t > D30) dl.d30++; if (t > D1) dl.d1++; const v = o.coupon || '?'; dl.via[v] = (dl.via[v] || 0) + 1; }
        else { const k = String(o.plan).slice(0, 5) === 'psing' ? 'single' : String(o.plan).slice(0, 5) === 'ppack' ? 'pack' : 'sub', a = +o.amount || 0; sales.n++; sales.sum += a; if (t > D30) { sales.n30++; sales.sum30 += a; } const K = sales.kinds[k] || (sales.kinds[k] = { n: 0, sum: 0 }); K.n++; K.sum += a; }
      }
      for (const r of sg) { const t = r.value && r.value.at ? new Date(r.value.at).getTime() : 0; if (t > D30) sig.d30++; }
      return json(res, 200, { dl, sales, sig, capped: rows.length >= 5000 });
    }
    if (req.method === 'POST' && b.action === 'signlist') {
      const rows = (await db('settings?key=like.vf:*&select=value&order=updated_at.desc&limit=200').catch(() => [])) || [];
      return json(res, 200, { items: rows.map(r => r.value || {}).filter(v => v.id).map(v => ({ id: v.id, at: v.at, name: v.name || '', org: v.org || '', pages: v.pages || 0, ts: !!v.ts, by: v.by || '', rv: v.rv || '' })) });
    }
    if (req.method === 'POST' && b.action === 'signrevoke') {
      const L = require('./_lib'), id = String(b.id || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20), r = id ? await L.loadSetting('vf:' + id) : null;
      if (!r || !r.id) return json(res, 404, { error: 'not found' });
      await L.saveSetting('vf:' + id, { ...r, rv: b.on ? new Date().toISOString() : '' });
      return json(res, 200, { ok: true, id, rv: b.on ? 1 : 0 });
    }
    /* המוצרים באתר: מה מוצג בדף "עוד מוצרים" ומה נכלל באינדוקס של גוגל (api/_products.js) */
    if (req.method === 'POST' && (b.action === 'prodget' || b.action === 'prodset')) {
      const PR = require('./_products');
      if (b.action === 'prodset') await require('./_lib').saveSetting('products', PR.clean(b.products || {}));
      return json(res, 200, { products: await PR.cfg() });
    }
    /* מנויים וחבילות (api/_subs.js) */
    if (req.method === 'POST' && (b.action === 'subsget' || b.action === 'subsset')) {
      const SB = require('./_subs');
      if (b.action === 'subsset') await require('./_lib').saveSetting('subs', SB.clean(b.subs || {}));
      return json(res, 200, { subs: await SB.cfg(), plans: PAID.map(id => [id, (LP.PLANS.find(p => p.id === id) || {}).name || id]) });
    }
    /* חיבור עדכוני הסירובים של נדרים פלוס לאתר (כדי לשלוח ללקוח מייל כשחיוב חודשי נכשל) */
    if (req.method === 'POST' && b.action === 'nedhook') {
      const N = require('./_nedarim'); if (!N.apiReady()) return json(res, 400, { error: 'חסר NEDARIM_API_PASSWORD' });
      const site = (env('SITE_URL') || 'https://www.myluach.org').replace(/\/$/, ''), r = await N.setSiruvHook(site + '/api/nedarim-callback');
      return r.Result === 'OK' ? json(res, 200, { ok: true, url: r.Url }) : json(res, 400, { error: String(r.Message || r.text || 'שגיאה').slice(0, 200) });
    }
    /* קבלה מנדרים פלוס להזמנה (קישור לצפייה) */
    if (req.method === 'POST' && b.action === 'receipt') {
      const id = String(b.id || ''); if (!/^[0-9a-f]{24}$/.test(id)) return json(res, 400, { error: 'id' });
      const o = ((await db('orders?id=eq.' + id + '&select=txn')) || [])[0]; if (!o) return json(res, 404, { error: 'not found' });
      const N = require('./_nedarim'); if (!N.apiReady()) return json(res, 400, { error: 'חסר NEDARIM_API_PASSWORD' });
      const u = await N.receipt(o.txn).catch(() => null); return u ? json(res, 200, { url: u }) : json(res, 404, { error: 'לא נמצאה קבלה לעסקה הזאת בנדרים פלוס' });
    }
    /* תזמון התזכורות: לוח (cal) ואירועים (ev), מייל ושיחה בנפרד */
    if (req.method === 'POST' && (b.action === 'schedget' || b.action === 'schedset')) {
      const { loadSetting, saveSetting } = require('./_lib');
      const S = (await loadSetting('sched').catch(() => null)) || {};
      if (b.action === 'schedset' && (b.part === 'cal' || b.part === 'ev')) {
        /* שעות מדויקות "HH:MM" (עד 12 לכל חלק) */
        const hrs = v => [...new Set((Array.isArray(v) ? v : []).map(t => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t).trim()); return m && +m[1] < 24 && +m[2] < 60 ? String(+m[1]).padStart(2, '0') + ':' + m[2] : null; }).filter(Boolean))].sort().slice(0, 12);
        const d = b.data || {}, one = x => ({ times: hrs((x || {}).times), rep: !!(x || {}).rep });
        S[b.part] = b.part === 'cal' ? { mail: one(d.mail), voice: one(d.voice) } : { mail: { times: hrs((d.mail || {}).times) }, voice: { on: !!(d.voice || {}).on, days: Math.max(0, Math.min(7, parseInt((d.voice || {}).days, 10) || 1)), times: hrs((d.voice || {}).times) } };
        await saveSetting('sched', S);
      }
      return json(res, 200, { sched: S, hourlast: await loadSetting('hourlast').catch(() => null), cronlast: await loadSetting('cronlast').catch(() => null) });
    }
    if (req.method === 'POST' && (b.action === 'maintget' || b.action === 'maintset')) {
      const { loadSetting, saveSetting } = require('./_lib');
      if (b.action === 'maintset') await saveSetting('maint', { on: !!b.on, full: !!b.on && !!b.full, buy: !!b.buy, text: String(b.text || '').replace(/<[^>]*>/g, '').slice(0, 400), at: new Date().toISOString() });
      return json(res, 200, (await loadSetting('maint').catch(() => null)) || {});
    }
    if (req.method === 'POST' && b.action === 'save') {
      const value = clean(b.config || {});
      await db('settings', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify({ key: 'pricing', value, updated_at: new Date().toISOString() }) });
      return json(res, 200, { ok: true, config: value });
    }
    /* דוחות כספיים */
    if (req.method === 'POST' && b.action === 'fin') {
      try { return json(res, 200, await require('./_finance')(b)); }
      catch (e) { console.error('finance', e); return json(res, 500, { error: String(e.message || e).slice(0, 200) }); }
    }
    /* כרטיס לקוח מאוחד: אירועים, תזכורות, פניות, הערה, חסימה, מסלול במתנה, קופון אישי */
    if (req.method === 'POST' && /^cu_[a-z]+$/.test(b.action || '')) {
      try { const out = await require('./_custadmin')(b); return json(res, out.error ? 400 : 200, out); }
      catch (e) { console.error('custadmin', e); return json(res, 500, { error: String(e.message || e).slice(0, 200) }); }
    }
    /* ספרי טלפונים (api/_dir.js) */
    if (req.method === 'POST' && /^dir_[a-z]+$/.test(b.action || '')) {
      try { const out = await require('./_dir').admin(b); return json(res, out.error ? 400 : 200, out); }
      catch (e) { console.error('dir', e); return json(res, 500, { error: String(e.message || e).slice(0, 200) }); }
    }
    /* ניהול האירועים (admin-events.html) */
    if (req.method === 'POST' && /^ev_[a-z]+$/.test(b.action || '')) {
      try { const out = await require('./_evadmin')(b); return json(res, out.error ? 400 : 200, out); }
      catch (e) { console.error('evadmin', e); return json(res, 500, { error: String(e.message || e).slice(0, 200) }); }
    }
    /* דפים ומאמרים שנוצרים בניהול */
    if (req.method === 'POST' && /^page(slist|get|save|delete)$/.test(b.action || '')) {
      try { const out = await require('./_pages').adminAction(b); return json(res, out.error ? 400 : 200, out); }
      catch (e) { console.error('pages', e); return json(res, 500, { error: String(e.message || e).slice(0, 200) }); }
    }
    /* ברכות והזמנות: מדבקות ואלמנטים (קטגוריות + קבצים שהועלו) */
    if (req.method === 'POST' && (b.action === 'greetstickget' || b.action === 'greetsticksave')) {
      const { loadSetting, saveSetting } = require('./_lib');
      const g = (await loadSetting('greetstickers')) || {};
      if (b.action === 'greetsticksave') {
        const str = (v, n) => String(v == null ? '' : v).replace(/[<>]/g, '').slice(0, n);
        const url = v => /^https:\/\/[^\s"'<>]+$/.test(String(v || '')) ? String(v) : '';
        g.cats = (Array.isArray(b.cats) ? b.cats : []).slice(0, 100).map(c => ({ id: str(c.id, 30).replace(/[^\w-]/g, ''), name: str(c.name, 40) })).filter(c => c.id && c.name);
        const ids = new Set(g.cats.map(c => c.id));
        g.items = (Array.isArray(b.items) ? b.items : []).slice(0, 3000).map(i => ({ id: str(i.id, 40).replace(/[^\w-]/g, ''), cat: str(i.cat, 30), url: url(i.url), thumb: url(i.thumb), r: Math.max(0.05, Math.min(20, Number(i.r) || 1)), on: i.on !== false })).filter(i => i.url && ids.has(i.cat));
        await saveSetting('greetstickers', g);
      }
      return json(res, 200, { cats: g.cats || [], items: g.items || [] });
    }
    /* ברכות והזמנות: עיצובים (רקע שהועלה + אזור הטקסט + פסקאות התחלה) וקטגוריות אירועים */
    if (req.method === 'POST' && (b.action === 'greettplget' || b.action === 'greettplsave')) {
      const { loadSetting, saveSetting } = require('./_lib');
      const g = await loadSetting('greettpl');
      if (b.action === 'greettplsave') {
        const str = (v, n) => String(v == null ? '' : v).replace(/[<>]/g, '').slice(0, n);
        const num = (v, a, z) => Math.max(a, Math.min(z, Number(v) || 0));
        const col = v => /^(#[0-9a-f]{3,8}|@[A-Z]{1,8})$/i.test(String(v || '')) ? String(v) : '#14213d';
        g.cats = (Array.isArray(b.cats) ? b.cats : []).slice(0, 80).map(c => ({ id: str(c.id, 30).replace(/[^\w-]/g, ''), name: str(c.name, 40) })).filter(c => c.id && c.name);
        g.hideCats = (Array.isArray(b.hideCats) ? b.hideCats : []).slice(0, 200).map(x => str(x, 30));
        /* השדות האישיים לכל אירוע: איזה שדות מוצגים ובאיזה שם */
        const FK = ['name', 'name2', 'groom', 'bride', 'details', 'times', 'sign'];
        g.fields = {};
        const one = v => { const keys = (Array.isArray((v || {}).keys) ? v.keys : []).filter(k => FK.includes(k)); const labels = {}; Object.entries((v || {}).labels || {}).forEach(([k, l]) => { if (FK.includes(k) && String(l || '').trim()) labels[k] = str(l, 60); }); return keys.length ? { keys, labels } : null; };
        Object.entries(b.fields && typeof b.fields === 'object' ? b.fields : {}).slice(0, 200).forEach(([cid, v]) => {
          cid = str(cid, 30).replace(/[^\w-]/g, ''); if (!cid || !v) return;
          const gr = one(v.greeting), iv = one(v.invite);
          if (gr && iv) g.fields[cid] = { greeting: gr, invite: iv };
        });
        g.templates = (Array.isArray(b.templates) ? b.templates : []).slice(0, 600).map(x => ({
          id: str(x.id, 40).replace(/[^\w-]/g, '') || ('u' + Date.now().toString(36)), title: str(x.title, 80), cat: str(x.cat, 30).replace(/[^\w-]/g, ''),
          kind: x.kind === 'invite' ? 'invite' : 'greeting', type: ['bg', 'frame'].includes(x.type) ? x.type : 'design', land: x.land == null ? undefined : !!x.land, noArea: x.noArea ? true : undefined, fit: ['cover', 'contain', 'containc', 'stretch'].includes(x.fit) ? x.fit : undefined, areaSet: x.areaSet ? true : undefined, areaName: x.areaName ? str(x.areaName, 30) : undefined, rot: [1, 2, 3].includes(+x.rot) ? +x.rot : undefined, areas2: Array.isArray(x.areas2) && x.areas2.length ? x.areas2.slice(0, 5).map(z => ({ x: num((z || {}).x, 0, 1123), y: num((z || {}).y, 0, 1123), w: num((z || {}).w, 40, 1123), h: num((z || {}).h, 40, 1123), valign: (z || {}).valign === 'top' ? 'top' : 'center', s: ['ellipse', 'arch', 'archb', 'trap', 'trapi', 'diamond', 'hex', 'free'].includes((z || {}).s) ? z.s : undefined, p: (z || {}).s === 'free' ? fpts(z.p) : undefined, a: (z || {}).a ? num(z.a, -45, 45) : undefined, k: (z || {}).k != null ? num(z.k, 0.15, 0.95) : undefined, tt: (z || {}).tt === false ? false : undefined, name: (z || {}).name ? str(z.name, 30) : undefined, bsd: (z || {}).bsd ? true : undefined })) : undefined, tshape: x.tshape && ['ellipse', 'arch', 'archb', 'trap', 'trapi', 'diamond', 'hex', 'rect', 'free'].includes(x.tshape.s) ? { s: x.tshape.s, p: x.tshape.s === 'free' ? fpts(x.tshape.p) : undefined, a: num(x.tshape.a, -45, 45), k: x.tshape.k != null ? num(x.tshape.k, 0.15, 0.95) : undefined, tt: x.tshape.tt === false ? false : undefined } : undefined, price: num(x.price, 0, 10000), on: x.on !== false, draft: !!x.draft, order: num(x.order, 0, 100000),
          bg: { hi: /^https:\/\/[^\s"'<>]+$/.test(String((x.bg || {}).hi || '')) ? String(x.bg.hi) : undefined, img: /^https:\/\/[^\s"'<>]+$/.test(String((x.bg || {}).img || '')) ? String(x.bg.img) : '', thumb: /^https:\/\/[^\s"'<>]+$/.test(String((x.bg || {}).thumb || '')) ? String(x.bg.thumb) : '' },
          variants: (Array.isArray(x.variants) ? x.variants : []).slice(0, 40).map(v => ({ cat: str(v.cat, 30).replace(/[^\w-]/g, ''), kind: v.kind === 'invite' ? 'invite' : 'greeting', preset: str(v.preset, 40).replace(/[^\w-]/g, '') })).filter(v => v.cat),
          area: { x: num((x.area || {}).x, 0, 1123), y: num((x.area || {}).y, 0, 1123), w: num((x.area || {}).w, 40, 1123), h: num((x.area || {}).h, 40, 1123), valign: (x.area || {}).valign === 'top' ? 'top' : 'center' },
          blocks: (Array.isArray(x.blocks) ? x.blocks : []).slice(0, 40).map(k => k.type === 'divider'
            ? { type: 'divider', style: str(k.style, 12), color: col(k.color), width: num(k.width, 0.1, 1), gap: num(k.gap, 0, 300) }
            : { type: 'text', k: str(k.k, 20), text: str(k.text, 3000), text2: str(k.text2, 1000), cols: !!k.cols, font: str(k.font, 60), size: num(k.size, 6, 140), bold: !!k.bold, color: col(k.color), align: ['right', 'center', 'left'].includes(k.align) ? k.align : 'center', lh: num(k.lh, 0.8, 3), gap: num(k.gap, 0, 300), ar: k.ar ? num(k.ar, 0, 5) : undefined })
        })).filter(x => x.bg.img);
        const P = b.pay || {}, ph = Number(P.editHours), pd = Number(P.dlDays);
        g.pay = { editHours: isFinite(ph) && ph >= 1 ? Math.min(720, Math.round(ph)) : 48, dlDays: isFinite(pd) && pd >= 0 ? Math.min(365, Math.round(pd)) : 30 };
        g.updated = new Date().toISOString();
        await saveSetting('greettpl', g);
      }
      return json(res, 200, { cats: g.cats || [], hideCats: g.hideCats || [], fields: g.fields || {}, templates: g.templates || [], pay: g.pay || { editHours: 48, dlDays: 30 } });
    }
    /* ברכות והזמנות: אילו גופנים מוצגים ללקוחות, השם והסוג של כל גופן */
    if (req.method === 'POST' && (b.action === 'greetfontsget' || b.action === 'greetfontssave')) {
      const { loadSetting, saveSetting } = require('./_lib');
      const g = await loadSetting('greetfonts');
      if (b.action === 'greetfontssave') {
        const CATS = ['STAM', 'CLASSIC', 'HAND', 'OUTLINE', 'DISPLAY', 'FUN', 'NEW', 'SERIF', 'SANS_SERIF', 'HANDWRITING'], out = {};
        Object.entries(b.fonts || {}).slice(0, 3000).forEach(([id, v]) => {
          if (!/^[\w .+-]{1,80}$/.test(id) || !v) return;
          const o = {};
          if (typeof v.on === 'boolean') o.on = v.on;
          if (v.label) o.label = String(v.label).replace(/[<>]/g, '').slice(0, 60);
          if (CATS.includes(v.cat)) o.cat = v.cat;
          if (['ok', 'no', 'chk'].includes(v.lic)) o.lic = v.lic;
          if (Object.keys(o).length) out[id] = o;
        });
        g.fonts = out; g.updated = new Date().toISOString();
        await saveSetting('greetfonts', g);
      }
      return json(res, 200, { fonts: g.fonts || {} });
    }
    /* ברכות והזמנות: נוסחים מוכנים */
    if (req.method === 'POST' && (b.action === 'greetget' || b.action === 'greetsave')) {
      const { loadSetting, saveSetting } = require('./_lib');
      const g = await loadSetting('greetings');
      if (b.action === 'greetsave') {
        const str = (v, n) => String(v == null ? '' : v).replace(/<[^>]*>/g, '').slice(0, n);
        const key = /^[a-z][a-zA-Z0-9]{0,20}$/;
        g.presets = (Array.isArray(b.presets) ? b.presets : []).slice(0, 1000).map(p => {
          const fields = {};
          Object.entries(p.fields || {}).slice(0, 30).forEach(([k, v]) => { if (key.test(k) && String(v || '').trim()) fields[k] = str(v, 3000); });
          return { id: str(p.id, 40).replace(/[^\w-]/g, '') || Math.random().toString(36).slice(2, 10), title: str(p.title, 120), cat: str(p.cat, 30).replace(/[^\w]/g, '') || 'all',
            kind: ['greeting', 'invite', 'all'].includes(p.kind) ? p.kind : 'all', on: p.on !== false, price: Math.max(0, Math.min(10000, Number(p.price) || 0)), fields };
        });
        g.updated = new Date().toISOString();
        await saveSetting('greetings', g);
      }
      return json(res, 200, { presets: g.presets || [] });
    }
    /* העברת התמונות שהועלו מ-Supabase ל-Cloudflare R2 (הדלי הציבורי), בכמה קבצים בכל פעם. הקבצים ב-Supabase נשארים כגיבוי */
    if (req.method === 'POST' && b.action === 'mediamigrate') {
      const R = require('./_r2'), M = R.media();
      if (!M) return json(res, 400, { error: 'הדלי הציבורי ב-Cloudflare לא מוגדר: צריך ב-Vercel את R2_MEDIA_BUCKET ואת R2_MEDIA_URL (ואת R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET)' });
      const { loadSetting, saveSetting } = require('./_lib');
      /* כל ההגדרות שמופיעה בהן תמונה מהמאגר ב-Supabase (רקעים, מדבקות, מאגר, מאמרים, טקסטים ועוד) */
      const S = {}; for (const r of (await db('settings?select=key,value&limit=1000')) || []) { const t = JSON.stringify(r.value || {}); if (t.includes('/storage/v1/object/public/library/')) S[r.key] = t; }
      /* וגם עיצובי ברכות של לקוחות (דלי shared ב-Supabase) */
      const sbu = env('SUPABASE_URL').replace(/\/$/, ''), sk = env('SUPABASE_SERVICE_ROLE_KEY'), SH = { apikey: sk, ...(sk.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + sk }) };
      try {
        const walkShared = async (prefix, out) => { for (let off = 0; ; off += 1000) { const r = await fetch(sbu + '/storage/v1/object/list/shared', { method: 'POST', headers: { ...SH, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefix, limit: 1000, offset: off }) }); const L = r.ok ? await r.json() : [];
          for (const x of L) { const p = (prefix ? prefix + '/' : '') + x.name; if (x.id) out.push(p); else await walkShared(p, out); } if (L.length < 1000) return out; } };
        for (const p of await walkShared('', [])) { const t = await fetch(sbu + '/storage/v1/object/shared/' + p, { headers: SH }).then(r => r.ok ? r.text() : ''); if (t.includes('/storage/v1/object/public/library/')) S['shared:' + p] = t; }
      } catch (e) { console.error('migrate shared', e.message); }
      const KEYS = Object.keys(S);
      const rx = /https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/library\/([^\s"'<>?\\]+)/g, all = new Set();
      KEYS.forEach(k => { for (const m of S[k].matchAll(rx)) all.add(m[0]); });
      const skip = new Set((Array.isArray(b.skip) ? b.skip : []).slice(0, 1000)), list = [...all].filter(u => !skip.has(u)), take = b.dry ? [] : list.slice(0, Math.max(1, Math.min(8, +b.n || 3))), errors = [], bad = [];
      let moved = 0;
      /* כמה קבצים במקביל (בלי העתקה מיותרת לזיכרון), והחלפת הכתובות בסוף */
      const done = await Promise.all(take.map(async url => {
        try {
          const path = decodeURIComponent(url.split('/object/public/library/')[1]);
          const dest = M.url + '/' + path.split('/').map(x => encodeURIComponent(x)).join('/');
          const g = await fetch(url);
          /* הקובץ כבר נמחק מ-Supabase אבל קיים ב-Cloudflare (הועבר קודם): רק מעדכנים את הכתובת */
          if (!g.ok) { const h = await fetch(R.presign('HEAD', path, 300, null, M), { method: 'HEAD' }).catch(() => null); if (h && h.ok) return [url, dest]; throw new Error('הורדה ' + g.status); }
          const type = g.headers.get('content-type') || 'application/octet-stream', body = await g.arrayBuffer();
          const put = await fetch(R.presign('PUT', path, 900, null, M), { method: 'PUT', headers: { 'Content-Type': type }, body });
          if (!put.ok) throw new Error('העלאה ' + put.status);
          return [url, M.url + '/' + path.split('/').map(x => encodeURIComponent(x)).join('/')];
        } catch (e) { errors.push(String(e.message || e).slice(0, 120)); bad.push(url); return null; }
      }));
      for (const r of done) if (r) { KEYS.forEach(k => { S[k] = S[k].split(r[0]).join(r[1]); }); moved++; }
      if (moved) for (const k of KEYS) {
        if (k.startsWith('shared:')) await fetch(sbu + '/storage/v1/object/shared/' + k.slice(7), { method: 'POST', headers: { ...SH, 'Content-Type': 'application/json', 'x-upsert': 'true' }, body: S[k] });
        else await saveSetting(k, JSON.parse(S[k]));
      }
      return json(res, 200, { total: list.length + skip.size, moved, remaining: list.length - moved - bad.length, failed: bad, errors });
    }
    /* מאגר התמונות ללקוחות */
    if (req.method === 'POST' && /^lib(get|upload|import|save|delete|media|cat)$/.test(b.action || '')) {
      try { const out = await require('./_lib_img').adminAction(b); return json(res, out.error ? 400 : 200, out); }
      catch (e) { console.error('lib', e); return json(res, 500, { error: String(e.message || e).slice(0, 200) }); }
    }
    /* עריכת טקסטים וצבעים של דפי האתר */
    if (req.method === 'POST' && ['contentget', 'contentsave', 'contentreset'].includes(b.action)) {
      const { loadSetting, saveSetting } = require('./_lib');
      const page = String(b.page || '').replace(/[^\w-]/g, '').slice(0, 40); if (!page) return json(res, 400, { error: 'page' });
      const all = await loadSetting('content'); all.pages = all.pages || {};
      if (b.action === 'contentsave') {
        const d = b.data || {}, texts = {}, vars = {};
        Object.entries(d.texts || {}).slice(0, 2000).forEach(([k, v]) => { if (/^[a-z0-9]+-[a-z0-9]+$/.test(k)) texts[k] = String(v).replace(/<\/?(script|style|iframe|object|embed)[^>]*>/gi, '').replace(/\son\w+="[^"]*"/gi, '').slice(0, 5000); });
        Object.entries(d.vars || {}).slice(0, 60).forEach(([k, v]) => { if (/^--[\w-]+$/.test(k) && /^#[0-9a-f]{3,8}$/i.test(v)) vars[k] = v; });
        const styles = {}, pg = {}, FN = /^(?:[A-Za-z ]{2,30}|ml-[a-z0-9-]{2,40})$/;
        Object.entries(d.styles || {}).slice(0, 2000).forEach(([k, o]) => { if (!/^[a-z0-9]+-[a-z0-9]+$/.test(k) || !o || typeof o !== 'object') return; const x = {};
          if (FN.test(o.ff || '')) x.ff = o.ff; if (+o.fs >= 8 && +o.fs <= 120) x.fs = Math.round(+o.fs); if (o.fw === 'b' || o.fw === 'n') x.fw = o.fw; if (o.fi === 'i' || o.fi === 'n') x.fi = o.fi;
          if (/^#[0-9a-f]{3,8}$/i.test(o.c || '')) x.c = o.c; if (/^(right|center|left)$/.test(o.al || '')) x.al = o.al; if (Object.keys(x).length) styles[k] = x; });
        if (d.page && FN.test(d.page.ff || '')) pg.ff = d.page.ff; if (d.page && FN.test(d.page.hf || '')) pg.hf = d.page.hf;
        all.pages[page] = { texts, vars, styles, page: pg, updated: new Date().toISOString() }; await saveSetting('content', all);
      }
      if (b.action === 'contentreset') { delete all.pages[page]; await saveSetting('content', all); }
      return json(res, 200, { data: all.pages[page] || null });
    }
    /* IndexNow: מודיע לבינג (ולמנועים נוספים) על כל דפי האתר מתוך מפת האתר */
    /* הרצה ידנית של משימת הלילה (תזכורות, גיבוי, ניקוי). בשבת ובחג המשימה עוצרת מעצמה */
    if (req.method === 'POST' && b.action === 'cronrun') {
      const { env: E } = require('./_lib'), out = { code: 0, body: '' };
      const fake = { statusCode: 200, setHeader() {}, end(t) { out.code = this.statusCode; out.body = String(t || ''); } };
      await require('./cron-reminders')({ method: 'GET', query: {}, headers: { authorization: 'Bearer ' + (E('CRON_SECRET') || '') } }, fake);
      let r; try { r = JSON.parse(out.body); } catch (e) { r = { raw: out.body.slice(0, 300) }; }
      return json(res, 200, { code: out.code, result: r });
    }
    /* שליחת מייל מעוצב מדף הניהול (גם תשובה לפנייה). preview = רק להציג איך ייראה */
    if (req.method === 'POST' && b.action === 'mailcompose') {
      const { sendMail, frame, escH, textToHtml } = require('./_mail');
      const to = String(b.to || '').trim(), subject = String(b.subject || '').trim().slice(0, 200), title = String(b.title || subject).trim().slice(0, 200);
      const url = /^https:\/\/[^\s"'<>]+$/.test(String(b.url || '').trim()) ? String(b.url).trim() : '', button = url ? String(b.button || 'לפרטים').slice(0, 60) : '';
      const en = b.lang === 'en';
      const html = frame({ title: escH(title), body: textToHtml(b.body), button: button ? escH(button) : null, url, foot: b.foot ? textToHtml(b.foot) : (en ? 'You can simply reply to this email.' : 'אפשר פשוט לענות למייל הזה.'), lang: en ? 'en' : 'he', size: b.size, accent: b.accent, ink: b.ink });
      if (b.preview) return json(res, 200, { html });
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return json(res, 400, { error: 'כתובת מייל לא תקינה' });
      if (!subject || String(b.body || '').trim().length < 2) return json(res, 400, { error: 'חסרים נושא או תוכן' });
      try { const via = await sendMail({ to, subject, html, text: title + '\n\n' + String(b.body || ''), replyTo: env('MAIL_REPLY_TO') || env('OWNER_EMAIL') || undefined }, 'manual'); return json(res, 200, { ok: true, via }); }
      catch (e) { return json(res, 502, { error: String(e.message || e).slice(0, 300) }); }
    }
    /* אבטחה: כתובות IP חסומות וניסיונות כניסה שגויים */
    if (req.method === 'POST' && /^sec(get|block|unblock|clear)$/.test(b.action || '')) {
      const { loadSetting } = require('./_lib'), ip = String(b.ip || '').trim().slice(0, 45);
      const okIp = /^[0-9a-f:.]{3,45}$/i.test(ip);
      if (b.action === 'secblock') { if (!okIp) return json(res, 400, { error: 'כתובת IP לא תקינה' }); if (ip === SEC.ipOf(req)) return json(res, 400, { error: 'זו הכתובת שלכם. אי אפשר לחסום אותה.' });
        const h = +b.hours || 0; await SEC.block(ip, String(b.reason || 'נחסם ידנית').slice(0, 200), h > 0 ? h * 3600e3 : 0, false); }
      if (b.action === 'secunblock' && okIp) await SEC.unblock(ip);
      if (b.action === 'secclear' && okIp) await SEC.clearFails(ip);
      const B = (await loadSetting('ipblock')) || {}, F = (await loadSetting('secfails')) || {}, now = Date.now();
      return json(res, 200, { me: SEC.ipOf(req),
        blocks: Object.entries(B).map(([ip, v]) => ({ ip, ...v, active: !v.until || now < v.until })).sort((a, b) => String(b.t).localeCompare(String(a.t))),
        fails: Object.entries(F).map(([ip, v]) => ({ ip, total: v.total || 0, level: v.lvl || 0, at: v.at, until: v.until && now < v.until ? v.until : null })).sort((a, b) => (b.at || 0) - (a.at || 0)) });
    }
    /* לקוח: חיפוש לפי מייל (הזמנות, הורדות, מצב המסלול), והוספת הורדות */
    if (req.method === 'POST' && (b.action === 'custget' || b.action === 'custbonus')) {
      const { loadSetting, saveSetting, planInfo } = require('./_lib');
      const em = String(b.email || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return json(res, 400, { error: 'כתובת מייל לא תקינה' });
      if (b.action === 'custbonus') {
        const n = parseInt(b.n, 10); if (!n || Math.abs(n) > 50) return json(res, 400, { error: 'מספר לא תקין' });
        const B = (await loadSetting('dlbonus')) || {}, e = B[em] || { n: 0, log: [] };
        e.n = (+e.n || 0) + n; e.log = [{ t: new Date().toISOString(), n, note: String(b.note || '').slice(0, 200) }].concat(e.log || []).slice(0, 50);
        B[em] = e; await saveSetting('dlbonus', B);
      }
      const prof = await db('profiles?select=user_id,email,phone,created_at,updated_at,ip,ip_geo&email=eq.' + encodeURIComponent(em) + '&limit=1').catch(() => db('profiles?select=user_id,email,phone,created_at,updated_at&email=eq.' + encodeURIComponent(em) + '&limit=1').catch(() => []));
      const p = (prof || [])[0] || null, uid = p && p.user_id;
      const or = 'or=(' + (uid ? 'user_id.eq.' + uid + ',' : '') + 'email.eq.' + encodeURIComponent(em) + ')';
      const [orders, dls] = await Promise.all([
        db('orders?select=id,plan,amount,status,coupon,txn,created_at,paid_at,ip,ip_geo,ua&' + or + '&order=created_at.desc&limit=50').catch(() => db('orders?select=id,plan,amount,status,coupon,created_at,paid_at,ip,ip_geo&' + or + '&order=created_at.desc&limit=50')).catch(() => db('orders?select=id,plan,amount,status,coupon,created_at,paid_at&' + or + '&order=created_at.desc&limit=50')).catch(() => []),
        db('downloads?select=created_at,kind,plan,cal,view,size,pages,page,ip,ip_geo,ua,snap&' + or + '&order=created_at.desc&limit=60').catch(() => db('downloads?select=created_at,kind,plan,cal,view,size,pages,page,ip,ip_geo&' + or + '&order=created_at.desc&limit=60')).catch(() => db('downloads?select=created_at,kind,plan,cal,view,size,pages,page&' + or + '&order=created_at.desc&limit=60')).catch(() => [])]);
      let plan = null, cd = null; if (uid) { try { plan = await planInfo({ id: uid, email: em }, false); } catch (e) {} try { cd = await planInfo({ id: uid, email: em }, true); } catch (e) {} }
      const B = (await loadSetting('dlbonus')) || {};
      /* הלוחות השמורים בחשבון (מתוך קובץ האינדקס): שם, מתי נשמר לאחרונה, גודל */
      let cals = null;
      if (uid) { try { const key = env('SUPABASE_SERVICE_ROLE_KEY'), r = await fetch(env('SUPABASE_URL').replace(/\/$/, '') + '/storage/v1/object/calendars/' + uid + '/index.json', { headers: { apikey: key, ...(key.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + key }) } });
        if (r.ok) { const ix = await r.json(); cals = Object.keys(ix).filter(k => !k.startsWith('__')).map(k => ({ id: k, name: ix[k].name, updated: ix[k].updated, size: ix[k].size, store: ix[k].store || 'supabase' })).sort((a, b2) => String(b2.updated).localeCompare(String(a.updated))); } else cals = []; } catch (e) { cals = null; } }
      return json(res, 200, { email: em, profile: p, orders: orders || [], downloads: dls || [], plan, cd, cals, bonus: B[em] || { n: 0, log: [] } });
    }
    /* תחזית מיילים לימים הקרובים */
    if (req.method === 'POST' && b.action === 'mailplan') { try { return json(res, 200, await require('./_mailplan').plan(b.days)); } catch (e) { return json(res, 200, { error: String(e.message || e).slice(0, 200) }); } }
    /* דף הזמנה לאירוע בתשלום: מחירים */
    if (req.method === 'POST' && (b.action === 'evpget' || b.action === 'evpset')) {
      const { loadSetting, saveSetting } = require('./_lib'), E = require('./_eventpay');
      if (b.action === 'evpset') { const P = {}; Object.keys(E.DEF).forEach(k => { const v = Number((b.prices || {})[k]); if (isFinite(v) && v >= 0 && v <= 100000) P[k] = v; });
        const OLD0 = ((await loadSetting('eventpay').catch(() => null)) || {}); await saveSetting('eventpay', { freeFeats: b.freeFeats && typeof b.freeFeats === 'object' ? E.cleanFeats(b.freeFeats) : OLD0.freeFeats, freeName: b.freeName != null ? String(b.freeName).replace(/[<>]/g, '').slice(0, 40) : OLD0.freeName, freeDesc: b.freeDesc != null ? String(b.freeDesc).replace(/[<>]/g, '').slice(0, 300) : OLD0.freeDesc, agFree: b.agFree != null && isFinite(+b.agFree) ? +b.agFree : OLD0.agFree, agMax: b.agMax != null && isFinite(+b.agMax) ? +b.agMax : OLD0.agMax, mailsPerGuest: b.mailsPerGuest != null && isFinite(+b.mailsPerGuest) ? +b.mailsPerGuest : OLD0.mailsPerGuest, on: b.on === true, prices: P, plans: Array.isArray(b.plans) ? E.cleanPlans(b.plans) : ((await loadSetting('eventpay').catch(() => null)) || {}).plans, smsOn: b.smsOn === true, giftOn: b.giftOn === true, giftTracks: Array.isArray(b.giftTracks) ? E.cleanTracks(b.giftTracks) : OLD0.giftTracks, giftPct: +b.giftPct || 0, giftFixed: +b.giftFixed || 0, giftMin: +b.giftMin || 18, giftMax: +b.giftMax || 5000, voiceOn: b.voiceOn === true, freeEmails: +b.freeEmails, freeMax: +b.freeMax, mediaDays: +b.mediaDays, vFrom: +b.vFrom, vTo: +b.vTo, vTests: +b.vTests, voiceDirect: b.voiceDirect === true, vGiftPath: String(b.vGiftPath == null ? (((await loadSetting('eventpay').catch(() => null)) || {}).vGiftPath || '') : b.vGiftPath).replace(/[^0-9/]/g, '').replace(/^\/+|\/+$/g, '').slice(0, 30), voicePath: String(b.voicePath || '').replace(/[^0-9/]/g, '').replace(/^\/+|\/+$/g, '').slice(0, 30), voiceTpl: String(b.voiceTpl || '').replace(/\D/g, '').slice(0, 12), voiceTplRem: String(b.voiceTplRem || '').replace(/\D/g, '').slice(0, 12), ivrtxt: b.ivrtxt && typeof b.ivrtxt === 'object' ? E.ivrClean(b.ivrtxt) : ((await loadSetting('eventpay').catch(() => null)) || {}).ivrtxt, vtxt: b.vtxt && typeof b.vtxt === 'object' ? E.vtxtClean(b.vtxt) : ((await loadSetting('eventpay').catch(() => null)) || {}).vtxt, vkey: (await E.prices()).vkey || require('crypto').randomBytes(12).toString('hex') }); }
      const x = await E.prices(); let vReady = false; try { vReady = !!(await require('./_voice').cfg()).token; } catch (e) {}
      return json(res, 200, { ...x, tiers: E.TIERS, feats: E.FEATS, mailpk: E.MAILPK, sms: E.SMS, voice: E.VOICE, smsReady: await require('./_sms').ready(), vReady, vtxtDef: require('./_ivoice').VTXT, ivrDef: require('./_ivoice').IVR, site: (require('./_lib').env('SITE_URL') || 'https://www.myluach.org').replace(/\/$/, '') });
    }
    /* מתנות באשראי: דוח לפי אירוע, וסימון שהכסף הועבר לבעל האירוע */
    if (req.method === 'POST' && (b.action === 'giftlist' || b.action === 'giftdone')) {
      if (b.action === 'giftdone') { const sl = String(b.slug || '').toLowerCase(); if (!/^[a-z0-9-]{3,40}$/.test(sl)) return json(res, 400, { error: 'slug' }); await db('timer_gift?slug=eq.' + sl + '&status=eq.paid&payout=in.(open,requested)', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ payout: 'done' }) }); }
      const L = await db('timer_gift?status=eq.paid&select=slug,amount,fee,net,payout,paid_at&order=paid_at.desc&limit=5000').catch(() => null);
      if (L === null) return json(res, 200, { setup: true, events: [] });
      const by = {}; L.forEach(g => { const e = by[g.slug] = by[g.slug] || { slug: g.slug, n: 0, amount: 0, fee: 0, owed: 0, paidOut: 0, requested: false, last: g.paid_at }; e.n++; e.amount += +g.amount; e.fee += +g.fee; if (g.payout === 'done') e.paidOut += +g.net; else { e.owed += +g.net; if (g.payout === 'requested') e.requested = true; } });
      return json(res, 200, { events: Object.values(by) });
    }
    if (req.method === 'POST' && b.action === 'smstest') { try { await require('./_sms').send(String(b.phone || ''), 'בדיקת SMS מ-MyLuach ✓'); return json(res, 200, { ok: true }); } catch (e) { return json(res, 200, { ok: false, error: String(e.message).slice(0, 200) }); }
    }
    /* הודעות לגולשים: מוצגות בראש הדפים שנבחרו (דף הבית, הבונים, הלוח המקוון, הברכות) */
    if (req.method === 'POST' && (b.action === 'msgget' || b.action === 'msgsave')) {
      const { loadSetting, saveSetting } = require('./_lib');
      let L = await loadSetting('sitemsgs'); if (!Array.isArray(L)) L = [];
      if (b.action === 'msgsave') {
        const str = (v, n) => String(v == null ? '' : v).replace(/<[^>]*>/g, '').slice(0, n), dt = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '';
        const old = {}; L.forEach(m => { if (m && m.id) old[m.id] = m; });
        L = (Array.isArray(b.items) ? b.items : []).slice(0, 20).map(m => {
          const id = str(m.id, 16).replace(/[^\w]/g, '') || Math.random().toString(36).slice(2, 10), text = str(m.text, 600), title = str(m.title, 80);
          const o = old[id], same = o && o.text === text && o.title === title;
          return { id, v: same ? o.v : Date.now().toString(36), on: !!m.on, title, text, style: ['info', 'ok', 'warn', 'sale'].includes(m.style) ? m.style : 'info',
            areas: (Array.isArray(m.areas) ? m.areas : []).filter(x => ['home', 'builder', 'online', 'brachot', 'invite', 'event', 'dir', 'info'].includes(x)), from: dt(m.from), until: dt(m.until), close: m.close !== false, lang: ['he', 'en', 'yi'].includes(m.lang) ? m.lang : '' };
        });
        await saveSetting('sitemsgs', L);
      }
      return json(res, 200, { items: L });
    }
    /* משובים ופניות מהאתר: רשימה, סימון אילו משובים להציג באתר, ומחיקה */
    if (req.method === 'POST' && (b.action === 'fbget' || b.action === 'fbpub' || b.action === 'fbdel')) {
      const { loadSetting, saveSetting } = require('./_lib');
      let L = await loadSetting('feedback'); if (!Array.isArray(L)) L = [];
      if (b.action !== 'fbget') {
        const i = L.findIndex(x => x && x.t === String(b.t || ''));
        if (i < 0) return json(res, 404, { error: 'nf' });
        if (b.action === 'fbdel') L.splice(i, 1);
        else { L[i].pub = !!b.pub; L[i].pubName = String(b.pubName == null ? (L[i].pubName || '') : b.pubName).replace(/<[^>]*>/g, '').slice(0, 40); }
        await saveSetting('feedback', L);
      }
      return json(res, 200, { items: L });
    }
    /* שליחת דפים למנועי החיפוש, רק כמה שאפשר היום:
       בינג מגביל שליחות (מכסה יומית ב-Bing Webmaster, ו-IndexNow עונה 429 כשנשלחים יותר מדי). לכן שומרים מתי נשלח כל דף,
       ובכל לחיצה שולחים קודם דפים חשובים שלא נשלחו לאחרונה, אחר כך דפים שמעולם לא נשלחו, ואחר כך את הוותיקים ביותר.
       אם יש BING_API_KEY (מ-Bing Webmaster: הגדרות > גישה ל-API), בודקים את המכסה שנשארה ושולחים בדיוק כמה שמותר. */
    if (req.method === 'POST' && (b.action === 'indexnow' || b.action === 'indexqueue' || b.action === 'indexmark')) {
      const { loadSetting, saveSetting } = require('./_lib');
      const KEY = 'a0e5a04b6480773e2788f0eb3f1ba9c1', host = 'www.myluach.org', SITE = 'https://' + host;
      let urls = [];
      try { const smr = globalThis.__ASSETS ? await globalThis.__ASSETS.fetch(SITE + '/sitemap.xml') : await fetch(SITE + '/sitemap.xml'); const sm = await smr.text(); urls = sm.split('<loc>').slice(1).map(x => x.slice(0, x.indexOf('<'))); } catch (e) {}
      try { urls = urls.concat(await require('./_pages').publicUrls()); } catch (e) {}
      if (!urls.length) urls = [SITE + '/'];
      urls = [...new Set(urls.map(u => u.replace(/\.html$/, '').replace(/\/index$/, '/')))];
      const today = new Date().toISOString().slice(0, 10), ago = d => d ? (Date.parse(today) - Date.parse(d)) / 864e5 : 1e9;
      let sent = {}; try { sent = (await loadSetting('indexsent')) || {}; } catch (e) {}
      const k = u => u.replace(SITE, '') || '/';
      /* דפים חשובים: נשלחים שוב אם עברו 7 ימים. שאר הדפים: פעם ב-30 יום */
      const PRI = ['/', '/timer', '/timer-en', '/app', '/simple', '/countdown', '/online/', '/en', '/pricing', '/gallery'];
      const pri = urls.filter(u => PRI.includes(k(u)) && ago(sent[k(u)]) >= 7).sort((x, y) => PRI.indexOf(k(x)) - PRI.indexOf(k(y)));
      const fresh = urls.filter(u => !pri.includes(u) && !sent[k(u)]);
      const old = urls.filter(u => !pri.includes(u) && sent[k(u)] && ago(sent[k(u)]) >= 30).sort((x, y) => (sent[k(x)] < sent[k(y)] ? -1 : 1));
      const queue = pri.concat(fresh, old), extra = (Array.isArray(b.urls) ? b.urls : []).filter(u => typeof u === 'string' && u.startsWith(SITE + '/')).slice(0, 20);
      const want = [...new Set(extra.concat(queue))];
      /* שליחה מהדפדפן של המנהל (כשבינג חוסם את השרתים של Cloudflare): הדפדפן מקבל את הרשימה, שולח בעצמו, ומסמן כאן מה נשלח */
      if (b.action === 'indexqueue') { const L = want.slice(0, Math.max(1, Math.min(+b.max || 50, 200))); return json(res, 200, { ok: true, urls: L, key: KEY, keyLocation: SITE + '/' + KEY + '.txt', host, total: urls.length, queue: want.length }); }
      if (b.action === 'indexmark') { const L = (Array.isArray(b.urls) ? b.urls : []).filter(u => typeof u === 'string' && u.startsWith(SITE + '/')).slice(0, 500);
        L.forEach(u => { sent[k(u)] = today; }); try { await saveSetting('indexsent', sent); } catch (e) {} return json(res, 200, { ok: true, marked: L.length, left: want.filter(u => !L.includes(u)).length, total: urls.length }); }
      const BK = env('BING_API_KEY'), out = { queue: want.length, total: urls.length, hasKey: !!BK };
      /* המכסה של בינג (אם יש מפתח API) */
      let limit = Math.max(1, Math.min(+b.max || 100, 500));
      if (BK) {
        try { const q = await (await fetch('https://ssl.bing.com/webmaster/api.svc/json/GetUrlSubmissionQuota?siteUrl=' + encodeURIComponent(SITE + '/') + '&apikey=' + BK, { signal: AbortSignal.timeout(15000) })).json();
          if (q && q.ErrorCode) out.quotaErr = (q.Message || ('ErrorCode ' + q.ErrorCode)).slice(0, 160);
          out.quota = q && q.d ? q.d.DailyQuota : null; out.monthly = q && q.d ? q.d.MonthlyQuota : null; if (out.quota != null) limit = Math.min(limit, out.quota); } catch (e) { out.quotaErr = String(e.message || e).slice(0, 120); }
      }
      const batch = want.slice(0, limit); out.count = batch.length; out.left = want.length - batch.length;
      if (!batch.length) return json(res, 200, { ok: true, ...out, nothing: true });
      let okAny = false;
      if (BK && out.quota) {
        try { const r = await fetch('https://ssl.bing.com/webmaster/api.svc/json/SubmitUrlBatch?apikey=' + BK, { method: 'POST', signal: AbortSignal.timeout(20000), headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ siteUrl: SITE + '/', urlList: batch }) });
          out.bing = r.status; const tx = await r.text().catch(() => ''); if (r.ok && !/ErrorCode/i.test(tx)) okAny = true; else { out.bing = r.ok ? 400 : r.status; out.bingErr = tx.slice(0, 200); } } catch (e) { out.bingErr = String(e.message || e).slice(0, 120); }
      }
      try {
        const r = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', signal: AbortSignal.timeout(20000), headers: { 'Content-Type': 'application/json; charset=utf-8' },
          body: JSON.stringify({ host, key: KEY, keyLocation: SITE + '/' + KEY + '.txt', urlList: batch }) });
        out.status = r.status; if (r.ok || r.status === 202) okAny = true; else out.error = 'IndexNow ' + r.status + ': ' + (await r.text().catch(() => '')).slice(0, 200);
      } catch (e) { out.error = 'IndexNow: ' + String(e.message || e).slice(0, 200); }
      if (okAny) { batch.forEach(u => { sent[k(u)] = today; }); try { await saveSetting('indexsent', sent); } catch (e) {} }
      /* בינג חוסם את כתובות השרתים של Cloudflare (ThrottleIP / 429)? אם הוגדר INDEX_PROXY (כתובת האתר ב-Vercel, למשל https://xxx.vercel.app),
         מעבירים את אותה בקשה לשם, ושם היא יוצאת מכתובות אחרות. שם צריך גם ADMIN_PASSWORD זהה ו-BING_API_KEY. */
      const PX = (env('INDEX_PROXY') || '').replace(/\/$/, '');
      if (!okAny && !b.noProxy && /^https:\/\//.test(PX)) {
        try { const r = await fetch(PX + '/api/admin', { method: 'POST', signal: AbortSignal.timeout(25000), headers: { 'Content-Type': 'application/json', 'x-admin-password': String(req.headers['x-admin-password'] || b.password || '') }, body: JSON.stringify({ ...b, password: undefined, noProxy: true }) });
          const j = await r.json(); return json(res, 200, { ...j, via: 'vercel', first: { status: out.status, quotaErr: out.quotaErr } }); }
        catch (e) { out.proxyErr = String(e.message || e).slice(0, 120); }
      }
      /* תמיד 200: Cloudflare מחליף תשובות 502 בדף שגיאה משלו, ואז לא רואים מה בינג ענה */
      return json(res, 200, { ok: okAny, ...out });
    }
    /* מאגר דברי הימים: שמירה אחרי ייבוא אקסל */
    if (req.method === 'POST' && b.action === 'yzsave') { try { const out = await require('./_yzadmin').save(b); return json(res, out.error ? (out.error === 'notoken' ? 200 : 400) : 200, out); } catch (e) { return json(res, 502, { error: String(e.message || e).slice(0, 300) }); } }
    if (req.method === 'POST' && b.action === 'yzready') return json(res, 200, { ok: !!env('GITHUB_TOKEN') });
    /* גיבוי לגוגל שיטס עכשיו */
    if (req.method === 'POST' && b.action === 'backup') { const B = require('./_backup'); if (!B.ready()) return json(res, 200, { notReady: true }); try { return json(res, 200, await B.run()); } catch (e) { return json(res, 502, { error: String(e.message || e).slice(0, 200) }); } }
    /* מחיקה ידנית של דוגמיות או של לוחות ישנים של משתמשים (עם בדיקה לפני) */
    if (req.method === 'POST' && b.action === 'purge') { try { const U = require('./_usage'), bk = String(b.bucket || ''), r = await U.purge(bk, b.days, !!b.dry); if (bk === 'calendars') { const x = await U.purgeR2(Math.max(30, parseInt(b.days, 10) || 0), !!b.dry); r.files += x.files; r.bytes += x.bytes; r.deleted += x.deleted; } return json(res, 200, r); } catch (e) { return json(res, 400, { error: String(e.message || e).slice(0, 200) }); } }
    /* החזר תשלום. פייפל: החזר אמיתי דרך פייפל (מלא או חלקי). נדרים פלוס / חינם: רק סימון שההזמנה הוחזרה (ההחזר עצמו נעשה בנדרים פלוס).
       החזר מלא מבטל ללקוח את המסלול (ההזמנה כבר לא "שולם"). */
    if (req.method === 'POST' && b.action === 'refund') {
      const id = String(b.id || ''); if (!/^[0-9a-f]{24}$/.test(id)) return json(res, 400, { error: 'id' });
      const rows = await db('orders?id=eq.' + id + '&select=*'); const o = rows && rows[0];
      if (!o) return json(res, 404, { error: 'ההזמנה לא נמצאה' });
      if (o.status !== 'paid') return json(res, 400, { error: 'אפשר להחזיר רק הזמנה ששולמה' });
      const cb = o.callback && typeof o.callback === 'object' ? o.callback : {}, pp = cb.paypal || null;
      const done = (cb.refunds || []).reduce((a, r) => a + (+r.amount || 0), 0), left = Math.round(((+o.amount || 0) - done) * 100) / 100;
      let amt = b.amount === '' || b.amount == null ? left : Math.round(Number(b.amount) * 100) / 100;
      if (!(amt > 0) || amt > left + 0.001) return json(res, 400, { error: 'סכום ההחזר לא תקין (נשאר להחזרה: ' + left + ' ₪)' });
      let rec = { at: new Date().toISOString(), amount: amt, via: 'manual', note: String(b.note || '').slice(0, 200) };
      /* נדרים פלוס: ביטול (עסקה מהיום) או זיכוי, דרך ה-API (אם הוגדר NEDARIM_API_PASSWORD) */
      const N = require('./_nedarim'), nedTid = !pp && !cb.sumit && !cb.bit && !cb.yesh && !cb.upay && /^\d{4,}$/.test(String(o.txn || '')) ? o.txn : null;
      if (nedTid && N.apiReady() && b.manual !== true) {
        try { const r = await N.refund(nedTid, amt, amt >= left - 0.001 && !done); rec = { ...rec, via: 'nedarim', how: r.how }; }
        catch (e) { return json(res, 400, { error: 'נדרים פלוס: ' + e.message }); }
      }
      if (pp && pp.txn && b.manual !== true) {
        try { const r = await require('./_paypal').refund(pp.txn, amt, id + '-' + (cb.refunds || []).length, b.note); rec = { ...rec, via: 'paypal', id: r.id, status: r.status }; }
        catch (e) { const M = { CAPTURE_FULLY_REFUNDED: 'התשלום כבר הוחזר במלואו בפייפל', REFUND_AMOUNT_EXCEEDED: 'הסכום גבוה מהסכום שנגבה', REFUND_TIME_LIMIT_EXCEEDED: 'עברו יותר מ־180 יום מהתשלום; החזר רק דרך התמיכה של פייפל', PERMISSION_DENIED: 'לאפליקציה בפייפל אין הרשאה להחזרים' }; return json(res, 502, { error: M[e.issue] || ('פייפל: ' + e.message) }); }
      }
      const full = amt >= left - 0.001;
      await db('orders?id=eq.' + id, { method: 'PATCH', body: JSON.stringify({ callback: { ...cb, refunds: [...(cb.refunds || []), rec] }, ...(full ? { status: 'refunded' } : {}) }) });
      if (b.mail !== false) await require('./_paid').refundMail(o, amt);
      return json(res, 200, { ok: true, via: rec.via, full, amount: amt });
    }
    /* תצוגה מקדימה של המיילים ללקוח ולבעל האתר */
    /* יש חשבונית: אילו מסופי סליקה מחוברים לחשבון (בלי מסוף מחובר דף התשלום לא יעבוד) */
    if (req.method === 'POST' && b.action === 'yeshplugins') {
      const Y = require('./_yesh'); if (!Y.ready()) return json(res, 400, { error: 'חסרים YESH_SECRET / YESH_USERKEY בהגדרות השרת' });
      try { return json(res, 200, { plugins: await Y.plugins() }); } catch (e) { return json(res, 502, { error: e.message }); }
    }
    if (req.method === 'POST' && b.action === 'mailpreview') {
      const P = require('./_paid'), cfg = await loadConfig();
      return json(res, 200, { mails: P.previews(b.tpl || cfg.mailTpl), tpl: cfg.mailTpl || {}, defaults: P.DEFAULTS, kinds: P.KINDS, owner: env('OWNER_EMAIL') || env('ALERT_EMAIL') || '' });
    }
    /* מד שימוש באחסון ובמסד הנתונים */
    if (req.method === 'POST' && b.action === 'usage') { try { return json(res, 200, await require('./_usage').usage()); } catch (e) { return json(res, 500, { error: String(e.message || e).slice(0, 200) }); } }
    /* דוגמית של לוח שהורד: התוכן המלא (בלי תמונות), לפתיחה בבונה לקריאה בלבד */
    if (req.method === 'POST' && b.action === 'snapget') {
      const p0 = String(b.path || ''), inR2 = p0.startsWith('r2/'), p = inR2 ? p0.slice(3) : p0; if (!/^[0-9]{4}-[0-9]{2}\/[a-z0-9]{8,40}\.json$/.test(p)) return json(res, 400, { error: 'path' });
      const url = env('SUPABASE_URL').replace(/\/$/, ''), key = env('SUPABASE_SERVICE_ROLE_KEY');
      const r = inR2 ? await fetch(require('./_r2').presign('GET', 'samples/' + p, 300)) : await fetch(url + '/storage/v1/object/samples/' + p, { headers: { apikey: key, ...(key.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + key }) } });
      if (!r.ok) return json(res, 404, { error: 'הדוגמית לא נמצאה' });
      return json(res, 200, { snap: JSON.parse(await r.text()) });
    }
    /* צפייה במסד הנתונים (קריאה בלבד) */
    if (req.method === 'POST' && b.action === 'table') {
      const T = {
        profiles: { cols: 'email,phone,phone_verified_at,created_at,updated_at', order: 'created_at.desc', search: ['email', 'phone'] },
        reminders: { cols: 'email,name,rule,notice,status,last_sent,created_at', order: 'created_at.desc', search: ['email', 'name'], pk: 'id' },
        appointments: { cols: 'email,date,start_t,title,place,notify,created_at', order: 'created_at.desc', search: ['email', 'title'], pk: 'id' },
        voice_reminders: { cols: 'phone,name,rule,notice,status,last_sent,created_at', order: 'created_at.desc', search: ['phone', 'name'], pk: 'id' },
        orders: { cols: 'created_at,plan,amount,status,email,coupon,paid_at,id', order: 'created_at.desc', search: ['email', 'plan', 'coupon'], pk: 'id' },
        free_lite: { cols: 'email,used_at', order: 'used_at.desc', search: ['email'], pk: 'user_id' },
        downloads: { cols: 'created_at,email,kind,plan,cal,view,size,pages,page,snap', order: 'created_at.desc', search: ['email', 'kind', 'cal'], pk: 'id' },
        email_log: { cols: 'created_at,kind,to_email,subject,provider,ok,error', order: 'created_at.desc', search: ['to_email', 'subject', 'kind'], pk: 'id' }
      };
      const t = T[b.name]; if (!t) return json(res, 400, { error: 'table' });
      /* מחיקת שורות לפי המפתח (לא בטבלת המשתמשים) */
      if (b.del) {
        if (!t.pk) return json(res, 400, { error: 'אי אפשר למחוק בטבלה הזאת' });
        const ids = (Array.isArray(b.del) ? b.del : []).map(String).filter(x => /^[A-Za-z0-9-]{1,64}$/.test(x)).slice(0, 1000);
        if (!ids.length) return json(res, 400, { error: 'ids' });
        try { await db(b.name + '?' + t.pk + '=in.(' + ids.map(x => encodeURIComponent('"' + x + '"')).join(',') + ')', { method: 'DELETE', headers: { Prefer: 'return=minimal' } }); return json(res, 200, { deleted: ids.length }); }
        catch (e) { return json(res, 500, { error: String(e.message).slice(0, 200) }); }
      }
      const lim = b.all ? 5000 : 50, off = Math.max(0, parseInt(b.offset, 10) || 0);
      const q = String(b.q || '').trim().replace(/[(),*]/g, ' ').slice(0, 80);
      /* בטבלאות שנשמרים בהן IP ומכשיר: מוסיפים את העמודות (ואם עוד לא נוספו במסד הנתונים, בלעדיהן) */
      const withIp = ['profiles', 'reminders', 'voice_reminders', 'orders', 'downloads'].includes(b.name);
      const build = cols => { let p = b.name + '?select=' + cols + (t.pk && cols.split(',').indexOf(t.pk) < 0 ? ',' + t.pk : '') + '&order=' + t.order + '&limit=' + (lim + 1) + '&offset=' + off;
        if (q) p += '&or=(' + t.search.map(c => c + '.ilike.*' + encodeURIComponent(q) + '*').join(',') + ')'; return p; };
      const tries = withIp ? [t.cols + ',ip,ip_geo,ua', t.cols + ',ip,ip_geo', t.cols] : [t.cols];
      for (let i = 0; i < tries.length; i++) {
        try { const rows = await db(build(tries[i])); return json(res, 200, { rows: (rows || []).slice(0, lim), more: (rows || []).length > lim, cols: tries[i].split(','), pk: t.pk || null }); }
        catch (e) { if (i < tries.length - 1 && /column|42703|PGRST204/i.test(e.message)) continue; return json(res, 200, { rows: [], cols: t.cols.split(','), error: /does not exist|42P01|PGRST205/.test(e.message) ? 'הטבלה עוד לא נוצרה ב-Supabase' : String(e.message).slice(0, 200) }); }
      }
    }
    /* הגדרות תזכורות קוליות (ימות המשיח). הטוקן לא חוזר לדפדפן במלואו */
    if (req.method === 'POST' && ['voiceget', 'voicesave', 'voicetest'].includes(b.action)) {
      const V = require('./_voice'); const { loadSetting, saveSetting } = require('./_lib');
      if (b.action === 'voicesave') {
        const cur = await loadSetting('voice'), v = b.voice || {}, out = {};
        const str = (k, n) => { out[k] = String(v[k] == null ? '' : v[k]).slice(0, n || 400); };
        ['callerId', 'smsFrom', 'smsMethod', 'smsPhones', 'smsText', 'smsFromParam', 'ttsMethod', 'ttsPhones', 'ttsText', 'ttsCallerParam'].forEach(k => str(k, 80));
        ['codeSms', 'codeCall', 'remCall'].forEach(k => str(k, 400)); str('base', 200);
        out.enabled = !!v.enabled; out.codeVia = ['sms', 'call', 'both'].includes(v.codeVia) ? v.codeVia : 'both';
        out.max = Math.max(1, Math.min(500, parseInt(v.max, 10) || 50));
        out.token = v.token && !/^•+/.test(v.token) ? String(v.token).trim().slice(0, 200) : (cur.token || '');
        if (v.clearToken) out.token = '';
        await saveSetting('voice', out); V.clearCache();
      }
      if (b.action === 'voicetest') {
        V.clearCache(); const ph = V.normPhone(b.phone); if (!ph) return json(res, 400, { error: 'מספר טלפון לא תקין' });
        if (!(await V.cfg()).token) return json(res, 400, { error: 'לא הוגדר טוקן' });
        try { if (b.kind === 'call') await V.callTTS(ph, 'זוהי שיחת בדיקה ממיי לוח. ההגדרות עובדות.'); else await V.sendSms(ph, 'MyLuach: הודעת בדיקה. ההגדרות עובדות.'); return json(res, 200, { ok: true }); }
        catch (e) { return json(res, 502, { error: String(e.message || e).slice(0, 300) }); }
      }
      const c = { ...V.DEF, ...(await loadSetting('voice')) };
      const t = c.token || ''; c.hasToken = !!t; c.token = t ? '••••••' + t.slice(-3) : ''; c.envToken = !!env('YEMOT_TOKEN');
      return json(res, 200, { voice: c });
    }
    /* מבזקי דברי הימים: אירועים של תאריך עברי מסוים, או חיפוש */
    if (req.method === 'POST' && (b.action === 'yzday' || b.action === 'yzsearch')) {
      const { loadYZ } = require('./_yz'); const { list } = loadYZ();
      if (b.action === 'yzsearch') { const q = String(b.q || '').trim(); if (q.length < 2) return json(res, 200, { items: [] }); return json(res, 200, { items: list.filter(e => e.t.includes(q)).slice(0, 200) }); }
      const { HDate } = await import('./_hdate/index.js'); const ds = String(b.date || '');
      const d = /^\d{4}-\d{2}-\d{2}$/.test(ds) ? new Date(+ds.slice(0, 4), +ds.slice(5, 7) - 1, +ds.slice(8, 10), 12) : new Date();
      const h = new HDate(d), m = h.getMonth(), day = h.getDate(), leap = HDate.isLeapYear(h.getFullYear());
      return json(res, 200, { heb: h.renderGematriya(true), items: list.filter(e => e.d === day && (e.m === m || (!leap && m === 12 && e.m === 13))) });
    }
    /* התראות על עצירת מיילים בגלל מכסה (נכתבות ב-_mail.js) */
    if (req.method === 'POST' && (b.action === 'mailalert' || b.action === 'mailalertack')) {
      const A = (await loadSetting('mailalert').catch(() => null)) || {}, L = Array.isArray(A.list) ? A.list : [];
      if (b.action === 'mailalertack') { L.forEach(x => { x.ack = true; }); await saveSetting('mailalert', { list: L }); }
      return json(res, 200, { list: L });
    }
    if (req.method === 'POST' && b.action === 'mailroute') {
      /* ניתוב מיילים: אילו ספקים (לפי סדר) שולחים הזמנות, ואילו את שאר האתר, ומכסות לכל ספק */
      const PN = ['resend', 'brevo', 'mailjet', 'ses', 'cloudflare'], nm = v => (Array.isArray(v) ? v : String(v || '').split(',')).map(x => String(x).trim().toLowerCase()).filter((k, i, a) => PN.includes(k) && a.indexOf(k) === i);
      const caps = {}; PN.forEach(k => { const o = (b.caps || {})[k] || {}, c = {}; ['day', 'month', 'hour'].forEach(f => { if (o[f] !== '' && o[f] != null && isFinite(+o[f]) && +o[f] >= 0) c[f] = Math.min(10000000, Math.round(+o[f])); }); if (Object.keys(c).length) caps[k] = c; });
      await saveSetting('mailroute', { inv: nm(b.inv), other: nm(b.other), caps });
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && b.action === 'mailtest') {
      const { sendMail, frame, configured } = require('./_mail');
      const to = String(b.to || '').trim(), prov = String(b.provider || '');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return json(res, 400, { error: 'כתובת מייל לא תקינה' });
      if (!configured()[prov]) return json(res, 400, { error: 'הספק ' + prov + ' לא מוגדר ב-Vercel' });
      try {
        await sendMail({ to, subject: 'בדיקת שליחה דרך ' + prov, text: 'מייל בדיקה מ-MyLuach דרך ' + prov,
          html: frame({ title: 'בדיקת שליחה', body: 'המייל הזה נשלח דרך <b>' + prov + '</b>. אם קיבלתם אותו, הספק עובד.' }) }, 'test', prov);
        return json(res, 200, { ok: true });
      } catch (e) { return json(res, 502, { error: String(e.message || e).slice(0, 300) }); }
    }
    const cfg = await loadConfig();
    /* הורדות: 30 הימים האחרונים לפי סוג */
    let dl = null;
    try {
      const since = new Date(Date.now() - 30 * 864e5).toISOString(), day = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }), wk = Date.now() - 7 * 864e5;
      const rows = await db('downloads?select=kind,created_at,email&created_at=gte.' + encodeURIComponent(since) + '&limit=50000');
      dl = { today: {}, week: {}, month: {}, users: 0 }; const us = new Set();
      (rows || []).forEach(r => { const t = new Date(r.created_at); dl.month[r.kind] = (dl.month[r.kind] || 0) + 1; if (t.getTime() >= wk) dl.week[r.kind] = (dl.week[r.kind] || 0) + 1;
        if (t.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }) === day) dl.today[r.kind] = (dl.today[r.kind] || 0) + 1; if (r.email) us.add(r.email); });
      dl.users = us.size;
    } catch (e) { dl = { missing: /does not exist|42P01|PGRST205/.test(e.message) }; }
    const orders = (await db('orders?select=id,plan,amount,status,coupon,email,created_at,paid_at,callback&order=created_at.desc&limit=100') || []).map(o => {
      const cb = o.callback && typeof o.callback === 'object' ? o.callback : {};
      const via = cb.paypal ? 'paypal' : cb.sumit ? 'sumit' : cb.yesh ? 'yesh' : cb.upay ? 'upay' : cb.bit ? 'bit' : !(+o.amount) ? 'free' : Object.keys(cb).some(k => /^[A-Z]/.test(k)) ? 'nedarim' : '';
      const refunded = (cb.refunds || []).reduce((a, r) => a + (+r.amount || 0), 0), rc = cb.receipt || null;
      const rcpt = rc ? { by: rc.by, ok: !rc.error, err: rc.error || '', num: rc.number || '', sent: ((rc.sent || []).slice(-1)[0] || {}).at || '' } : null; delete o.callback; return { ...o, via, refunded, rcpt };
    });
    const uses = {};
    (orders || []).forEach(o => { if (o.coupon && o.status === 'paid') uses[o.coupon] = (uses[o.coupon] || 0) + 1; });
    const defaults = {};
    LP.PLANS.filter(p => PAID.indexOf(p.id) >= 0).forEach(p => { defaults[p.id] = { name: p.name, ils: p.price.ils, usd: p.price.usd, intro: p.intro || 0 }; });
    /* מיילים היום (לפי שעון ישראל) ותזכורות פעילות. אם הטבלאות עוד לא נוצרו: ריק */
    let mail = null;
    try {
      const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
      const logs = await db('email_log?select=provider,kind,ok&created_at=gte.' + day + 'T00:00:00%2B03:00&limit=5000');
      const rem = await db('reminders?select=status&limit=20000');
      mail = { providers: require('./_mail').configured(), route: await require('./_mail').getRoute(), routeEnv: { inv: env('MAIL_INVITE_ORDER') || '', other: env('MAIL_OTHER_ORDER') || '' }, month: {}, today: {}, failed: 0, reminders: { active: 0, pending: 0, off: 0 } };
      (logs || []).forEach(l => { if (l.ok) mail.today[l.provider] = (mail.today[l.provider] || 0) + 1; else mail.failed++; });
      (rem || []).forEach(r => { mail.reminders[r.status] = (mail.reminders[r.status] || 0) + 1; });
      /* דוח: 30 ימים אחרונים לפי יום ושרת, ו-200 המיילים האחרונים */
      const since = new Date(Date.now() - 30 * 864e5).toISOString();
      const all = await db('email_log?select=created_at,provider,ok,kind&created_at=gte.' + encodeURIComponent(since) + '&order=created_at.desc&limit=20000');
      const byDay = {};
      (all || []).forEach(l => {
        const d = new Date(l.created_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
        if (l.ok && d.slice(0, 7) === day.slice(0, 7)) mail.month[l.provider] = (mail.month[l.provider] || 0) + 1;
        const o = byDay[d] = byDay[d] || { failed: 0 };
        if (l.ok) o[l.provider] = (o[l.provider] || 0) + 1; else o.failed++;
      });
      mail.byDay = byDay;
      const byKind = {}; (all || []).forEach(l => { const k = l.kind || 'other'; const o = byKind[k] = byKind[k] || { ok: 0, failed: 0 }; if (l.ok) o.ok++; else o.failed++; }); mail.byKind = byKind;
      mail.recent = await db('email_log?select=*&order=created_at.desc&limit=200');
      try {
        const pr = await db('profiles?select=phone_verified_at&limit=100000');
        const vr = await db('voice_reminders?status=eq.active&select=id&limit=100000');
        mail.users = { total: (pr || []).length, phones: (pr || []).filter(x => x.phone_verified_at).length, voice: (vr || []).length };
      } catch (e) { mail.users = null; }
    } catch (e) { mail = null; }
    let smUsed = null; try { const mStart = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }).slice(0, 7) + '-01T00:00:00+02:00'), since = cfg.sumitPeriod === 'rolling' ? new Date(Date.now() - 30 * 864e5) : mStart;
      smUsed = ((await db('orders?select=id&status=in.(paid,refunded)&paid_at=gte.' + encodeURIComponent(since.toISOString()) + '&callback->sumit=not.is.null&limit=1000')) || []).length; } catch (e) {}
    const payStatus = { nedApi: require('./_nedarim').apiReady(), smUsed, sumit: require('./_sumit').ready(), yesh: require('./_yesh').ready(), upay: require('./_upay').ready(), upTest: env('UPAY_TEST_AMOUNT') || '', yeshTest: env('YESH_TEST_AMOUNT') || '', smTest: env('SUMIT_TEST_AMOUNT') || '', nedarim: !!(env('NEDARIM_MOSAD') && env('NEDARIM_API_VALID')), paypal: !!(env('PAYPAL_CLIENT_ID') && env('PAYPAL_SECRET')), mode: env('PAYPAL_MODE') === 'sandbox' ? 'sandbox' : 'live', ppTest: env('PAYPAL_TEST_AMOUNT') || '' };
    json(res, 200, { config: cfg, defaults, effective: publicPricing(cfg), orders, uses, mail, dl, payStatus, testAmount: env('NEDARIM_TEST_AMOUNT') || '' });
  } catch (e) {
    console.error('admin', e);
    json(res, 500, { error: 'server error', message: String(e.message || e).slice(0, 200) });
  }
}
