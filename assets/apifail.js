/* גיבוי לשרת: כש-Cloudflare מגיע למכסת הבקשות היומית (בתוכנית החינמית), הקוד של השרת לא רץ, ובקשה ל-/api/... מחזירה דף HTML
   (דף 404 של האתר, או דף שגיאה 1027) במקום תשובת JSON. אז הדף שולח את אותה בקשה לשרת החלופי (API2, Google Cloud Run),
   וזוכר את זה עד חצות UTC (אז המכסה מתאפסת), כדי שהבקשות הבאות ילכו ישר לשם. בקשה כבדה שנחתכה (שגיאה 1102) נשלחת שוב פעם אחת, בלי לזכור.
   בלי API2 (ריק): לא עושה כלום. נטען בראש כל דף שפונה לשרת, לפני שאר הסקריפטים. */
(function () {
  'use strict';
  var API2 = ''; /* כתובת השרת החלופי, למשל https://api2.myluach.org. נקבעת כשמפעילים אותו */
  if (!API2 || !window.fetch) return;
  var K = 'mlApi2Until', of = window.fetch.bind(window), base = API2.replace(/\/$/, '');
  function until() { try { return +localStorage.getItem(K) || 0; } catch (e) { return 0; } }
  function stick() { var d = new Date(), t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1); try { localStorage.setItem(K, String(t)); } catch (e) { } }
  function api(u) { try { var x = new URL(u, location.href); return x.origin === location.origin && x.pathname.indexOf('/api/') === 0 ? x : null; } catch (e) { return null; } }
  window.fetch = function (input, init) {
    var u = typeof input === 'string' ? input : (input && input.url) || '', x = api(u);
    /* רק בקשות לשרת של האתר, ולא Request עם גוף (אי אפשר לשלוח אותו פעמיים) */
    if (!x || (typeof input !== 'string' && !(input instanceof URL) && input && input.body)) return of(input, init);
    var alt = function () { return of(base + x.pathname + x.search, init); };
    if (until() > Date.now()) return alt().catch(function () { return of(input, init); });
    return of(input, init).then(function (r) {
      if (!/text\/html/i.test(r.headers.get('content-type') || '')) return r;
      return r.clone().text().then(function (t) {
        var cut = /1102/.test(t) && !/1027/.test(t);
        if (!cut) stick();
        return alt().then(function (r2) { return r2; }, function () { return r; });
      }, function () { return r; });
    });
  };
})();
