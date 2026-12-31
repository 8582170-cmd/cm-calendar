/* המחירים והמבצעים הפעילים, לתצוגה באתר (בלי קופונים) */
'use strict';
const { loadConfig, publicPricing, json } = require('./_lib');
module.exports = async (req, res) => {
  /* CORS לטופס של נדרים פלוס (matara.pro): הטופס טוען את המוצרים ומבקש חישוב סכום מהדפדפן. בלי עוגיות; פעולות ניהול דורשות אסימון שרק האתר מחזיק */
  { const og = String((req.headers || {}).origin || ''); if (og === 'https://matara.pro' || og === 'https://www.matara.pro') { res.setHeader('Access-Control-Allow-Origin', og); res.setHeader('Vary', 'Origin'); res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS'); res.setHeader('Access-Control-Allow-Headers', 'Content-Type'); res.setHeader('Access-Control-Max-Age', '86400'); }
    if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); } }
  /* תוכן שנערך בדף הניהול לדף מסוים: ?c=index */
  /* דפים ומאמרים שנוצרו בניהול: /p/<slug> */
  if ((req.query || {}).pg) return require('./_pages').handle(req, res);
  /* ימות המשיח מוסיפים "?" לסוף הכתובת גם כשכבר יש בה "?", וכך נוצרת כתובת כמו ?c=_auctionivr?s=abc&k=..., שבה הפרמטר הראשון נדבק לערך של c. מפצלים אותו בחזרה */
  if (req.query && typeof req.query.c === 'string' && req.query.c.indexOf('?') > 0) {
    const i = req.query.c.indexOf('?'), rest = req.query.c.slice(i + 1);
    req.query.c = req.query.c.slice(0, i);
    for (const [k, v] of new URLSearchParams(rest)) if (req.query[k] == null) req.query[k] = v;
  }
  const cp = String((req.query || {}).c || '');
  /* מאגר התמונות (רק תמונות פעילות) */
  if (cp === '_lib') {
    let lib = { items: [], hideSeed: [] };
    try { lib = await require('./_lib_img').publicList(); } catch (e) { console.error('lib', e.message); }
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60');
    return json(res, 200, lib);
  }
  /* ברכות והזמנות: נוסחים מוכנים */
  if (cp === '_greetings') return require('./_greetings')(req, res);
  /* ברכות בתשלום: הקישור האישי, שמירה בזמן העריכה ושליחת הקישור למייל */
  if (cp === '_greetpay') { res.setHeader('Cache-Control', 'private, no-store'); return require('./_greetpay')(req, res); }
  /* אזור אישי של ספרי הטלפונים: עדכון / מחיקה של המייל, הסרה מהשיחות */
  if (cp === '_dirme') { res.setHeader('Cache-Control', 'private, no-store'); if (req.method !== 'POST') return json(res, 405, {});
    try { const out = await require('./_dir').me(require('./_lib').readBody(req) || {}); return json(res, out.status || 200, out); } catch (e) { console.error('dirme', e); return json(res, 500, { error: 'server' }); } }
  /* חיפוש מיקום (מיקוד / כתובת / נקודה) */
  if (cp === '_geo') return require('./_geo')(req, res, json);
  /* אתר שומר שבת: האם עכשיו שבת או חג במיקום של הגולש */
  if (cp === '_shabbat') {
    res.setHeader('Cache-Control', 'private, no-store');
    try { const S = require('./_shabbat'); return json(res, 200, await S.status(Date.now(), S.placeOf(req), await loadConfig())); }
    catch (e) { console.error('shabbat', e.message); return json(res, 200, { on: false, closed: false, err: String(e.message || e).slice(0, 160) }); }
  }
  /* המיקום המשוער של הגולש לפי הרשת (בלי לשאול), להצעת עיר בבונה. לא נשמר בשום מקום */
  if (cp === '_ipgeo') {
    res.setHeader('Cache-Control', 'private, no-store');
    const H = req.headers || {}, cf = req.cf || {};
    const lat = parseFloat(H['x-vercel-ip-latitude'] || cf.latitude), lng = parseFloat(H['x-vercel-ip-longitude'] || cf.longitude);
    const ok = Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
    let city = String(H['x-vercel-ip-city'] || cf.city || ''); try { city = decodeURIComponent(city); } catch (e) {}
    return json(res, 200, ok ? { lat, lng, cc: String(H['x-vercel-ip-country'] || cf.country || ''), city: city.slice(0, 60), tz: String(H['x-vercel-ip-timezone'] || cf.timezone || '') } : {});
  }
  /* הודעות לגולשים מדף הניהול: רק הפעילות, בתאריכים שנקבעו */
  if (cp === '_msgs') {
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60');
    let L = []; try { L = await require('./_lib').loadSetting('sitemsgs'); } catch (e) {}
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
    const items = (Array.isArray(L) ? L : []).filter(m => m && m.on && m.text && (!m.from || m.from <= today) && (!m.until || m.until >= today))
      .map(m => ({ id: m.id, v: m.v, title: m.title || '', text: m.text, style: m.style || 'info', areas: m.areas || [], close: m.close !== false, lang: m.lang || '' }));
    let maint = null; try { const MT = await require('./_lib').loadSetting('maint'); if (MT && MT.on) maint = { text: String(MT.text || ''), full: !!MT.full, v: MT.at || '' }; } catch (e) {}
    return json(res, 200, { items, maint });
  }
  /* משובים שבעל האתר סימן בדף הניהול להצגה באתר (ברירת מחדל: אף אחד) */
  if (cp === '_reviews') {
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=120');
    let L = []; try { L = await require('./_lib').loadSetting('feedback'); } catch (e) {}
    const items = (Array.isArray(L) ? L : []).filter(x => x && x.pub && x.kind === 'feedback').slice(0, 30).map(x => {
      const v = Object.values(x.r || {}).filter(n => n >= 1 && n <= 5);
      return { stars: v.length ? Math.round(v.reduce((a, n) => a + n, 0) / v.length * 2) / 2 : 0, text: String(x.text || '').slice(0, 600), name: String(x.pubName || ''), t: String(x.t || '').slice(0, 10) };
    });
    return json(res, 200, { items });
  }
  /* משוב על בניית הלוח, וטופס פנייה מהדף הראשי: נשמר לדף הניהול ונשלח במייל לבעל האתר */
  /* מנויים וחבילות שנמכרים כרגע (ברכות והזמנות, תזכורות בלוח) */
  if (cp === '_subs') { res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=120'); try { return json(res, 200, await require('./_subs').pub()); } catch (e) { return json(res, 200, { on: false }); } }
  if (cp === '_unblock') return require('./_sec').unblockPage(req, res);
  if (cp === '_cdimg') return require('./_cdimg')(req, res);
  if (cp === '_timer') return require('./_timer')(req, res);
  /* מכירה סינית: הדפים והניהול, ושלוחת הטלפון בימות המשיח */
  if (cp === '_auction') return require('./_auction')(req, res);
  if (cp === '_auctionivr') return require('./_auction_ivr')(req, res);
  /* משימות תחזוקה (GitHub Actions): מניעת השהיה של המסד, התראה על שימוש */
  if (cp === '_ops') return require('./_ops')(req, res);
  /* אתר התרמה (קמפיינים, נציגים, קבוצות) */
  if (cp === '_products') { res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300'); return require('./_lib').json(res, 200, { list: (await require('./_products').cfg()).map(x => ({ k: x.k, show: x.show, index: x.index })) }); }
  /* גופנים מסחריים שהודלקו בניהול (api/_xfonts.js): ללוח, לעורך הדפים ולעורך ה-PDF */
  if (cp === '_xfonts') { res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300'); return json(res, 200, { fonts: await require('./_xfonts').list() }); }
  if (cp === '_pdfpay') return require('./_pdfpay')(req, res);
  if (cp === '_sign') return require('./_pdfsign')(req, res);
  if (cp === '_give') return require('./_give')(req, res);
  /* זימון תורים */
  if (cp === '_book') return require('./_book')(req, res);
  if (cp === '_giveivr') return require('./_give_ivr')(req, res);
  if (cp === '_ivr') return require('./_timer').ivr(req, res);
  if (cp === '_ivrcb') return require('./_timer').ivrcb(req, res);
  if (cp === '_contact') {
    res.setHeader('Cache-Control', 'private, no-store');
    if (req.method !== 'POST') return json(res, 405, { error: 'method' });
    const { readBody, env, loadSetting, saveSetting } = require('./_lib'), b = readBody(req) || {};
    if (b.hp) return json(res, 200, { ok: true });
    const cl = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
    const kind = b.kind === 'contact' ? 'contact' : 'feedback', R = {};
    for (const k of ['opt', 'design', 'ease']) { const v = parseInt((b.r || {})[k], 10); if (v >= 1 && v <= 5) R[k] = v; }
    const it = { t: new Date().toISOString(), kind, r: R, text: cl(b.text, 2000), name: cl(b.name, 80), email: cl(b.email, 120), phone: cl(b.phone, 30), page: cl(b.page, 60), plan: cl(b.plan, 20) };
    { const m = require('./_lib').reqMeta(req); if (m) { it.ip = m.ip; if (m.ip_geo) it.geo = m.ip_geo; if (m.ua) it.ua = m.ua; } }
    const okMail = v => /^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/.test(v), okPhone = v => { const d = v.replace(/[\s\-().]/g, ''); return /^0\d{8,9}$/.test(d) || /^(\+|00)?972\d{8,9}$/.test(d) || /^(\+|00)[1-9]\d{7,14}$/.test(d); };
    if (kind === 'contact' && (it.text.length < 3 || !okMail(it.email) || (it.phone && !okPhone(it.phone)))) return json(res, 400, { error: 'bad' });
    if (kind === 'feedback' && !Object.keys(R).length && it.text.length < 2) return json(res, 400, { error: 'bad' });
    try { const L = (await loadSetting('feedback')) || []; await saveSetting('feedback', [it].concat(Array.isArray(L) ? L : []).slice(0, 500)); } catch (e) { console.error('feedback save', e.message); }
    const to = env('OWNER_EMAIL') || env('ALERT_EMAIL');
    if (to) {
      const { sendMail, frame, escH } = require('./_mail'), NM = { opt: 'אפשרויות', design: 'עיצובים', ease: 'נוחות' };
      const st = Object.entries(R).map(([k, v]) => NM[k] + ': ' + '★'.repeat(v) + '☆'.repeat(5 - v)).join('<br>');
      const avg = Object.keys(R).length ? (Object.values(R).reduce((a, x) => a + x, 0) / Object.keys(R).length).toFixed(1) : '';
      const who = [it.name, it.email, it.phone].filter(Boolean).map(escH).join(' · ');
      const body = (st ? st + '<br><br>' : '') + (it.text ? '<b>' + (kind === 'contact' ? 'ההודעה' : 'הצעות לשיפור') + ':</b><br>' + escH(it.text).replace(/\n/g, '<br>') + '<br><br>' : '') + (who ? '<b>מאת:</b> ' + who + '<br>' : '') + '<small>' + escH(it.page) + (it.plan ? ' · מסלול ' + escH(it.plan) : '') + '</small>';
      const okMail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(it.email);
      try { await sendMail({ to, subject: kind === 'contact' ? 'פנייה מהאתר' + (it.name ? ': ' + it.name : '') : 'משוב על בניית לוח' + (avg ? ' ★' + avg : ''), html: frame({ title: kind === 'contact' ? 'פנייה חדשה מהאתר' : 'משוב חדש', body, foot: kind === 'contact' ? 'אפשר להשיב ישירות למייל הזה' + (okMail ? '' : ' (לא נמסר מייל: ' + escH(it.phone) + ')') : 'נשלח מטופס המשוב בבונה הלוח' }), text: it.text, ...(okMail ? { replyTo: it.email } : {}) }, kind === 'contact' ? 'contact' : 'feedback'); } catch (x) { console.error('contact mail', x.message); }
    }
    return json(res, 200, { ok: true });
  }
  /* שיתוף לוח עם המשפחה: המשתתפים (בלי הרשמה) */
  if (cp === '_share') return require('./_share').pub(req, res);
  /* לוח ציבורי מהלוח המקוון: myluach.org/<שם> */
  if (cp === '_pubcal') return require('./_pubcal').read(req, res);
  /* UPAY: עדכון על תשלום להזמנה (ipnurl חתום) */
  if (cp === '_upaycb') return require('./_upay').callback(req, res);
  /* קובץ הקבלה של הזמנה (קישור חתום) */
  if (cp === '_uprc') return require('./_upay').serveReceipt(req, res);
  /* UPAY: קישור בדיקה של ₪1 שנוצר אוטומטית (הסכום והכתובות נקבעים כאן), לבדיקת החיבור */
  if (cp === '_upaytest') {
    const { env } = require('./_lib'), em = env('UPAY_EMAIL');
    if (!em) return json(res, 400, { error: 'חסר UPAY_EMAIL בהגדרות השרת' });
    const site = 'https://myluach.org', q = new URLSearchParams({ email: em, amount: '1', returnurl: site + '/pay-return.html?ok=1&via=upay', ipnurl: site + '/api/pricing?c=_upayipn&t=test',
      paymentdetails: 'בדיקת חיבור MyLuach', maxpayments: '1', livesystem: '1', commissionreduction: '', createinvoiceandreceipt: '1', createinvoice: '0', createreceipt: '0', refername: 'UPAY', lang: 'HE', currency: 'NIS' });
    res.statusCode = 302; res.setHeader('Location', 'https://app.upay.co.il/API6/clientsecure/redirectpage.php?' + q); res.setHeader('Cache-Control', 'no-store'); return res.end();
  }
  /* UPAY: בדיקה דרך ה-API עם המפתח (כמו שספקים כמו EasyCard עובדים): יצירת דף תשלום של ₪1. התשובה נשמרת ביומן ומוצגת */
  if (cp === '_upaytest2') {
    const { env, loadSetting, saveSetting } = require('./_lib'), em = env('UPAY_EMAIL'), key = env('UPAY_KEY');
    if (!em || !key) return json(res, 400, { error: 'חסר UPAY_EMAIL או UPAY_KEY בהגדרות השרת' });
    const site = 'https://myluach.org', H = { refername: 'UPAY', livesystem: 1, language: 'HE' };
    const msgs = [
      { header: H, request: { mainaction: 'CONNECTION', minoraction: 'LOGIN', encoding: 'json', numbertemplate: 1, parameters: { email: em, key } } },
      { header: H, request: { mainaction: 'CASHIER', minoraction: 'REDIRECTDEPOSITCREDITCARDTRANSFER', encoding: 'json', numbertemplate: 1, parameters: {
        transfers: [{ email: em, amount: '1', numberpayments: '1', currency: 'NIS', commissionreduction: '1', acceptedtransaction: '1', comment: 'בדיקת חיבור MyLuach (API)',
          ipnurl: site + '/api/pricing?c=_upayipn&t=api', returnurl: site + '/pay-return.html?ok=1&via=upay', createinvoiceandreceipt: '1' }],
        key, cardreader: '0', creditcardcompanytype: 'ISR', creditcardtype: 'MA' } } }];
    let txt = '', st = 0;
    try { const r = await fetch('https://app.upay.co.il/API6/clientsecure/json.php', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ msgs: JSON.stringify(msgs) }), signal: AbortSignal.timeout(25000) }); st = r.status; txt = await r.text(); }
    catch (e) { txt = 'ERR ' + e.message; }
    const safe = txt.split(key).join('[KEY]').split(em).join('[EMAIL]').replace(/("sessionid"\s*:\s*")[^"]+/gi, '$1[SID]');
    try { const log = await loadSetting('upaylog'), L = Array.isArray(log.items) ? log.items : []; L.unshift({ at: new Date().toISOString(), method: 'API-TEST', status: st, raw: safe.slice(0, 6000) }); await saveSetting('upaylog', { items: L.slice(0, 40) }); } catch (e) {}
    const urls = (txt.match(/https?:\\?\/\\?\/[^"'\s<>]+/g) || []).map(u => u.replace(/\\\//g, '/')).filter(u => /upay/i.test(u) && !/myluach/.test(u));
    res.statusCode = 200; res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.setHeader('Cache-Control', 'no-store');
    return res.end('<!doctype html><meta charset="utf-8"><body dir="rtl" style="font:16px Arial;padding:20px"><h2>בדיקת UPAY דרך המפתח</h2>' +
      (urls.length ? '<p><a style="font-size:20px" href="' + urls[0].replace(/"/g, '&quot;') + '">➜ מעבר לדף התשלום של ₪1</a></p>' : '<p>לא התקבל קישור לדף תשלום. התשובה נשמרה ואני אבדוק אותה.</p>') +
      '<details><summary>תשובת UPAY</summary><pre dir="ltr" style="white-space:pre-wrap;font-size:12px">' + safe.replace(/</g, '&lt;').slice(0, 6000) + '</pre></details></body>');
  }
  /* UPAY: הודעת שרת על תשלום (קישור לעדכון שרת / IPN). בשלב הבדיקה רק נרשם, כדי לראות מה הם שולחים */
  if (cp === '_upayipn') {
    try {
      const { loadSetting, saveSetting, readBody } = require('./_lib');
      const b = readBody(req); delete b.c; ['identitynumber', 'cardownername', 'expirydate', 'email', 'emailnotify', 'cellphonenotify'].forEach(k => delete b[k]); /* לא שומרים פרטים אישיים של המשלם */
      const h = {}; ['content-type', 'user-agent', 'x-forwarded-for', 'cf-connecting-ip', 'x-real-ip'].forEach(k => { if (req.headers[k]) h[k] = String(req.headers[k]).slice(0, 200); });
      const raw = typeof req.body === 'string' ? req.body : Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
      const log = await loadSetting('upaylog'); const L = Array.isArray(log.items) ? log.items : [];
      L.unshift({ at: new Date().toISOString(), method: req.method, data: Object.fromEntries(Object.entries(b).slice(0, 80).map(([k, v]) => [String(k).slice(0, 60), typeof v === 'object' ? JSON.stringify(v).slice(0, 800) : String(v).slice(0, 800)])), raw: raw.slice(0, 3000), h });
      await saveSetting('upaylog', { items: L.slice(0, 40) });
    } catch (e) { console.error('upayipn', e.message); }
    res.statusCode = 200; res.setHeader('Content-Type', 'text/plain'); res.setHeader('Cache-Control', 'no-store'); return res.end('OK');
  }
  /* עריכת דפים: אילו דפים נערכו (כדי שכל דף לא יפנה לשרת סתם) */
  if (cp === '_cmsix') {
    const { loadSetting } = require('./_lib');
    const all = await loadSetting('content').catch(() => null), P = (all && all.pages) || {};
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=60');
    return json(res, 200, { pages: Object.keys(P).filter(k => P[k] && (Object.keys(P[k].texts || {}).length || Object.keys(P[k].vars || {}).length || Object.keys(P[k].styles || {}).length || Object.keys(P[k].page || {}).length)) });
  }
  if (cp) {
    const { loadSetting } = require('./_lib');
    const all = await loadSetting('content'), c = ((all && all.pages) || {})[cp] || null;
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=30');
    return json(res, 200, { content: c });
  }
  const pub = publicPricing(await loadConfig());
  /* אילו שירותים פעילים (למשל תזכורות קוליות, שאפשר לכבות לגמרי בדף הניהול) */
  try { pub.voice = await require('./_voice').ready(); } catch (e) { pub.voice = false; }
  try { pub.smsRem = await require('./_sms').ready(); } catch (e) { pub.smsRem = false; }
  try { pub.bit = await require('./_nedarim').bitOn(); } catch (e) { pub.bit = false; }
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60');
  res.statusCode = 200; res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(pub));
};
