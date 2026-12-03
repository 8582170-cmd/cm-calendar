/* חבילות כסצנת קטלוג (cfg.scene): תמונת רקע (אולם עם חמש ויטרינות) ושכבה חיה מעליה: מחיר, תיאור וכותרת מהנתונים האמיתיים,
   וכפתור לחיצה אמיתי על כל ויטרינה. המיקומים הם בפיקסלים של תמונת הרקע המצורפת (1700x660) ומתורגמים לאחוזים.
   API: MLScene.html(pkgs, selId, open, o) -> מחרוזת HTML; MLScene.wire(el, onPick) */
(function () {
  'use strict';
  var W = 1700, H = 660;
  /* משבצות מימין לשמאל, כמו בקטלוג: [hot x0,y0,x1,y1], [price], [desc] */
  var SLOTS = [
    { hot: [1350, 335, 1575, 630], price: [1297, 468, 1428, 500], desc: [1290, 340, 1380, 465] },
    { hot: [1065, 310, 1290, 630], price: [962, 372, 1098, 410], desc: [962, 280, 1087, 365] },
    { hot: [660, 250, 885, 640], price: [560, 366, 696, 400], desc: [562, 255, 696, 370] },
    { hot: [372, 225, 595, 635], price: [314, 358, 476, 396], desc: [318, 228, 408, 370] },
    { hot: [100, 188, 325, 640], price: [46, 300, 208, 336], desc: [46, 190, 140, 296] }
  ];
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] }) };
  var pc = function (v, t) { return (v / t * 100).toFixed(3) + '%' };
  var rect = function (r) { return 'left:' + pc(r[0], W) + ';top:' + pc(r[1], H) + ';width:' + pc(r[2] - r[0], W) + ';height:' + pc(r[3] - r[1], H) };
  var nis = function (n) { n = Math.round(+n * 100) / 100; return n.toLocaleString('he-IL') + ' ₪' };

  function auto(k) {
    return k.kind === 'free' ? (k.qty + ' כרטיסים\nלחלוקה חופשית') : k.kind === 'fixed' ? ((+k.qty > 1 && !(k.comp && k.comp.length)) ? (k.qty + ' כרטיסים\nמכל מוצר') : (k.comp && k.comp.length ? 'הרכב קבוע\nשל כרטיסים' : 'כרטיס אחד\nמכל מוצר')) : k.kind === 'credit' ? ('כרטיסים בשווי\n' + nis(k.credit) + ' לבחירתכם') : '';
  }
  /* שורה ראשונה גדולה, שאר השורות קטנות */
  function descHtml(t) {
    var L = String(t || '').split(/\n|\|/).map(function (x) { return x.trim() }).filter(Boolean);
    if (!L.length) return '';
    return '<b>' + esc(L[0]) + '</b>' + L.slice(1).map(function (x) { return '<i>' + esc(x) + '</i>' }).join('');
  }
  /* תמונה משלכם: האזורים (cfg.scene.slots) באחוזים מהתמונה, [x, y, רוחב, גובה]. כל אזור משויך לחבילה (pid), ובלי שיוך לפי סדר המחירים */
  var num = function (v, a, b) { v = +v; return isFinite(v) ? Math.max(a, Math.min(b, v)) : a };
  var prc = function (r) { return Array.isArray(r) && r.length === 4 ? [num(r[0], 0, 99), num(r[1], 0, 99), num(r[2], 1, 100), num(r[3], 1, 100)] : null };
  var prect = function (r) { return 'left:' + r[0] + '%;top:' + r[1] + '%;width:' + r[2] + '%;height:' + r[3] + '%' };
  /* כרטיסיות חבילה: כל חבילה היא כפתור אחד, ובו מעל הכרטיס נמצאת התמונה שנגזרה מתמונת האולם. הוויטרינה והכרטיס נבחרים ומודגשים יחד */
  var CROPS = [[1315, 175, 290, 470], [1015, 175, 290, 470], [615, 175, 290, 470], [325, 175, 290, 470], [30, 175, 290, 470]];
  /* תמונת החבילות מהקטלוג הסופי (טבת תשפ"ז): ויטרינה לכל חבילה, אותה פריסה 1700x660 */
  var CARD_BG = '/assets/otz-pkg-cards.jpg?v=1', CROPS2 = [[1330, 81, 312, 498], [1010, 81, 312, 498], [690, 81, 312, 498], [370, 81, 312, 498], [50, 81, 312, 498]];
  function cropStyle(r, imgAr) {
    /* r באחוזים מהתמונה: [x, y, רוחב, גובה]. התמונה כרקע של קופסה בגודל החיתוך בדיוק */
    var w = Math.max(1, Math.min(100, r[2])), h = Math.max(1, Math.min(100, r[3])), x = Math.max(0, Math.min(100 - w, r[0])), y = Math.max(0, Math.min(100 - h, r[1]));
    return 'aspect-ratio:' + (w * imgAr / h).toFixed(4) + ';background-size:' + (10000 / w).toFixed(3) + '% ' + (10000 / h).toFixed(3) + '%;background-position:' + (w >= 100 ? 0 : (x / (100 - w) * 100).toFixed(3)) + '% ' + (h >= 100 ? 0 : (y / (100 - h) * 100).toFixed(3)) + '%';
  }
  function cards(items, P, selId, open, o, bg, imgAr) {
    var shown = {}, h = '<div class="pkc-wrap" dir="rtl"><div class="pkc-row">';
    items.forEach(function (it) {
      var k = it.k, on = selId != null && String(selId) === String(k.id), d = k.descr || auto(k); shown[String(k.id)] = 1;
      h += '<button type="button" class="pkc' + (on ? ' on' : '') + '" data-k="' + k.id + '" aria-pressed="' + on + '"' + (open ? '' : ' disabled') + ' aria-label="' + esc(k.name + ', ' + nis(k.price) + (d ? ', ' + String(d).replace(/\n|\|/g, ' ') : '')) + '">'
        + '<span class="pkc-img" style="background-image:url(&quot;' + esc(bg) + '&quot;);' + cropStyle(it.crop, imgAr) + '" role="presentation"></span>'
        + '<span class="pkc-card"><span class="pkc-nm">' + esc(k.name) + '</span><span class="pkc-d">' + descHtml(d) + '</span><span class="pkc-p">' + nis(k.price) + '</span><span class="pkc-ok" aria-hidden="true">✓ נבחרה</span></span></button>';
    });
    h += '</div></div><p class="pks-hint">החליקו הצידה כדי לראות את כל החבילות</p>';
    h += '<div class="pks-more">' + (selId != null ? [{ id: null, name: o.noPkg || 'ללא חבילה', descr: 'תשלום לפי מחיר הכרטיס של כל מוצר', price: 0 }] : []).concat(P.filter(function (k) { return !shown[String(k.id)] })).map(function (k) {
      var on = (selId == null ? null : selId) === k.id;
      return '<button type="button" class="pkg pks-x" aria-pressed="' + on + '" data-k="' + (k.id == null ? '' : k.id) + '"' + (open ? '' : ' disabled') + '><b>' + esc(k.name) + '</b><span>' + esc(k.descr || auto(k)) + '</span>' + (k.price ? '<span class="pr">' + nis(k.price) + '</span>' : '') + '</button>';
    }).join('') + '</div>';
    return h;
  }
  function htmlCustom(P, slots, selId, open, o, bg) {
    var used = {}, by = {}; P.forEach(function (k) { by[String(k.id)] = k });
    slots.forEach(function (t) { if (t && t.pid != null && by[String(t.pid)]) used[String(t.pid)] = 1 });
    var rest = P.filter(function (k) { return !used[String(k.id)] }), shown = {};
    if (o.old !== true) {
      var its = [];
      slots.forEach(function (t) {
        var hot = prc(t && t.hot); if (!hot) return; var k = t.pid != null && by[String(t.pid)] ? by[String(t.pid)] : rest.shift(); if (!k) return;
        var px = Math.min(12, hot[2] * .12); its.push({ k: k, crop: [hot[0] - px, hot[1], hot[2] + px * 2, hot[3]] });
      });
      if (its.length) return cards(its, P, selId, open, o, bg, num(o.ar || 2.5, .3, 6));
    }
    var h = '<div class="pks-wrap" dir="rtl"><div class="pks pks-c" style="aspect-ratio:' + num(o.ar || 2.5, .3, 6) + '"><img class="pks-bg" src="' + esc(bg) + '" alt="" decoding="async">';
    slots.forEach(function (t, i) {
      var hot = prc(t && t.hot); if (!hot) return;
      var k = t.pid != null && by[String(t.pid)] ? by[String(t.pid)] : rest.shift(); if (!k) return; shown[String(k.id)] = 1;
      var pr = prc(t.price), ds = prc(t.desc), on = selId != null && String(selId) === String(k.id), d = k.descr || auto(k);
      h += '<div class="pks-s' + (on ? ' on' : '') + '" data-i="' + i + '" data-k="' + k.id + '">'
        + '<button type="button" class="pks-h" style="' + prect(hot) + '" aria-pressed="' + on + '" aria-label="' + esc(k.name + ', ' + nis(k.price) + (d ? ', ' + d.replace(/\n|\|/g, ' ') : '')) + '"' + (open ? '' : ' disabled') + '></button>'
        + '<span class="pks-ok" style="left:' + (hot[0] + hot[2] / 2) + '%;top:' + hot[1] + '%" aria-hidden="true">✓ נבחרה</span>'
        + (ds ? '<span class="pks-d" style="' + prect(ds) + '" aria-hidden="true">' + descHtml(d) + '</span>' : '')
        + (pr ? '<span class="pks-p" style="' + prect(pr) + '" aria-hidden="true">' + nis(k.price) + '</span>'
          : '<span class="pks-cap" style="' + prect(hot) + '" aria-hidden="true"><b>' + esc(k.name) + '</b><i>' + nis(k.price) + '</i></span>') + '</div>';
    });
    h += '</div></div><p class="pks-hint">החליקו הצידה כדי לראות את כל החבילות</p>';
    h += '<div class="pks-more">' + (selId != null ? [{ id: null, name: o.noPkg || 'ללא חבילה', descr: 'תשלום לפי מחיר הכרטיס של כל מוצר', price: 0 }] : []).concat(P.filter(function (k) { return !shown[String(k.id)] })).map(function (k) {
      var on = (selId == null ? null : selId) === k.id;
      return '<button type="button" class="pkg pks-x" aria-pressed="' + on + '" data-k="' + (k.id == null ? '' : k.id) + '"' + (open ? '' : ' disabled') + '><b>' + esc(k.name) + '</b><span>' + esc(k.descr || auto(k)) + '</span>' + (k.price ? '<span class="pr">' + nis(k.price) + '</span>' : '') + '</button>';
    }).join('') + '</div>';
    return h;
  }
  function html(pkgs, selId, open, o) {
    o = o || {};
    var P = (pkgs || []).slice().sort(function (a, b) { return a.price - b.price || a.id - b.id }), main = P.slice(0, SLOTS.length), extra = P.slice(SLOTS.length);
    var bg = /^(https:\/\/|\/assets\/[\w.-]+$)/.test(o.bg || '') ? o.bg : '/assets/otz-packages.jpg';
    if (o.slots && o.slots.length && /^(https:\/\/|\/assets\/[\w.-]+$)/.test(o.bg || '')) return htmlCustom(P, o.slots, selId, open, o, bg);
    var own = /^(https:\/\/|\/assets\/[\w.-]+$)/.test(o.bg || '');
    if (o.old !== true) return cards(main.map(function (k, i) { var c = (own ? CROPS : CROPS2)[i]; return { k: k, crop: [c[0] / W * 100, c[1] / H * 100, c[2] / W * 100, c[3] / H * 100] } }), P, selId, open, o, own ? bg : CARD_BG, W / H);
    var h = '<div class="pks-wrap" dir="rtl"><div class="pks" style="aspect-ratio:' + W + '/' + H + '"><img class="pks-bg" src="' + esc(bg) + '" alt="" decoding="async">'
      + '<div class="pks-ttl" aria-hidden="true"><span class="pks-t1">העמיסו את התיבה באוצרות!</span><span class="pks-t2"><em>' + (main.length || '') + ' חבילות</em><em>האוצרות</em><em>לבחירה</em></span></div>';
    SLOTS.forEach(function (s, i) {
      var k = main[i]; if (!k) return;
      var on = selId != null && String(selId) === String(k.id), d = k.descr || auto(k);
      h += '<div class="pks-s' + (on ? ' on' : '') + '" data-i="' + i + '" data-k="' + k.id + '">'
        + '<button type="button" class="pks-h" style="' + rect(s.hot) + '" aria-pressed="' + on + '" aria-label="' + esc(k.name + ', ' + nis(k.price) + (d ? ', ' + d.replace(/\n|\|/g, ' ') : '')) + '"' + (open ? '' : ' disabled') + '></button>'
        + '<span class="pks-ok" style="left:' + pc((s.hot[0] + s.hot[2]) / 2, W) + ';top:' + pc(s.hot[1], H) + '" aria-hidden="true">✓ נבחרה</span>'
        + '<span class="pks-d" style="' + rect(s.desc) + '" aria-hidden="true">' + descHtml(d) + '</span>'
        + '<span class="pks-p" style="' + rect(s.price) + '" aria-hidden="true">' + nis(k.price) + '</span></div>';
    });
    h += '</div></div><p class="pks-hint">החליקו הצידה כדי לראות את כל החבילות</p>';
    h += '<div class="pks-more">' + (selId != null ? [{ id: null, name: o.noPkg || 'ללא חבילה', descr: 'תשלום לפי מחיר הכרטיס של כל מוצר', price: 0 }] : []).concat(extra).map(function (k) {
      var on = (selId == null ? null : selId) === k.id;
      return '<button type="button" class="pkg pks-x" aria-pressed="' + on + '" data-k="' + (k.id == null ? '' : k.id) + '"' + (open ? '' : ' disabled') + '><b>' + esc(k.name) + '</b><span>' + esc(k.descr || auto(k)) + '</span>' + (k.price ? '<span class="pr">' + nis(k.price) + '</span>' : '') + '</button>';
    }).join('') + '</div>';
    return h;
  }
  function wire(el, onPick) {
    el.onclick = function (e) {
      var x = e.target.closest('.pks-x'), s = e.target.closest('.pks-s'), c = e.target.closest('.pkc');
      if (x) { onPick(x.dataset.k || null); return }
      if (c) { if (c.disabled) return; onPick(c.dataset.k); return }
      if (s) { var b = s.querySelector('.pks-h'); if (b && b.disabled) return; onPick(s.dataset.k) }
    };
    /* במסך צר, מציגים את הוויטרינה הנבחרת במרכז */
    var sel = el.querySelector('.pks-s.on .pks-h, .pkc.on'), w = el.querySelector('.pks-wrap, .pkc-wrap');
    if (sel && w && w.scrollWidth > w.clientWidth + 4) { try { sel.scrollIntoView({ inline: 'center', block: 'nearest' }) } catch (e) { } }
  }
  /* קטלוג מוצרים מתמונה (cfg.catalog): אזורים שכל אחד מהם מוביל למוצר (חלון פרטים עם בחירת כמות) או לחבילה (בחירת החבילה) */
  function catalog(C, products, pkgs, qty, selPkg, open, inert) {
    var PG = C && (C.pages || (C.bg ? [{ bg: C.bg, ar: C.ar, areas: C.areas }] : [])); if (!PG || !PG.length) return '';
    if (C.mode === 'book' && !C._one) return book(C, PG, products, pkgs, qty, selPkg, open, inert);
    var okU = function (u) { return /^(https:\/\/|\/assets\/[\w.-]+$)/.test(u || '') }, N = PG.length, h = '';
    if (N > 1) h += '<div class="cat-nav" role="group" aria-label="ניווט בין עמודי הקטלוג"><button type="button" class="cat-b" data-go="prev" aria-label="העמוד הקודם">›</button><label>עמוד <input type="number" class="cat-n" min="1" max="' + N + '" value="1" inputmode="numeric" aria-label="מעבר לעמוד מספר"></label><span>מתוך ' + N + '</span><button type="button" class="cat-b" data-go="next" aria-label="העמוד הבא">‹</button></div>';
    var spOpen = false;
    PG.forEach(function (g, pi) {
      if (!okU(g.bg)) return;
      if (!spOpen && g.join && PG[pi + 1] && okU(PG[pi + 1].bg)) { h += '<div class="cat-sp' + (C.side ? ' sd' : '') + '">'; spOpen = 1 } else if (spOpen === 1) spOpen = 2;
      h += '<div class="pks-wrap cat-pg' + (g.full ? ' scr' : '') + '" data-n="' + (pi + 1) + '" dir="rtl" role="group" aria-label="עמוד ' + (pi + 1) + ' מתוך ' + N + '"><div class="pks pks-c cat" style="aspect-ratio:' + num(g.ar || 1.4, .3, 6) + ';--ar:' + num(g.ar || 1.4, .3, 6) + '"><img class="pks-bg" src="' + esc(g.bg) + '" alt="עמוד ' + (pi + 1) + ' בקטלוג"' + (pi ? ' loading="lazy"' : '') + ' decoding="async">';
      (inert ? [] : (g.areas || [])).forEach(function (t) {
        var hot = prc(t && t.hot), it; if (!hot) return;
        if (t.t === 'b') { var bi = (products || []).filter(function (x) { return String(x.id) === String(t.id) })[0]; if (bi) h += '<div class="cat-bn" role="img" aria-label="' + esc('בונוס מתנה: ' + bi.name + ' (לא לרכישה)') + '" style="' + prect(hot) + '"><span>מתנה</span></div>'; return; }
        it = (t.t === 'p' ? products : pkgs || []).filter(function (x) { return String(x.id) === String(t.id) })[0]; if (!it) return;
        var q = t.t === 'p' ? (qty && qty[it.id]) || 0 : 0, on = t.t === 'k' && selPkg != null && String(selPkg) === String(it.id);
        h += '<div class="pks-s cat-s' + (on ? ' on' : '') + '" data-t="' + t.t + '" data-id="' + it.id + '">'
          + '<button type="button" class="pks-h" style="' + prect(hot) + '" aria-pressed="' + (t.t === 'k' ? on : 'false') + '" aria-label="' + esc((t.t === 'p' ? (it.num != null ? 'מוצר ' + it.num + ': ' : '') : '') + it.name + ', ' + nis(it.price) + (t.t === 'p' ? ', לפרטים ובחירת כמות' : '')) + '"' + (t.t === 'k' && !open ? ' disabled' : '') + '></button>'
          + '<span class="pks-ok" style="left:' + (hot[0] + hot[2] / 2) + '%;top:' + hot[1] + '%" aria-hidden="true">✓ נבחרה</span>'
          + (t.t === 'p' ? '<span class="cat-q" style="left:' + (hot[0] + hot[2]) + '%;top:' + hot[1] + '%"' + (q ? '' : ' hidden') + ' aria-hidden="true">' + q + '</span>' : '') + '</div>';
      });
      h += '</div></div>';
      if (spOpen === 2) { h += '</div>'; spOpen = false }
    });
    if (spOpen) h += '</div>';
    return h;
  }
  /* חוברת (cfg.catalog.mode='book'): ספר עם דפדוף. כל עמוד הוא פנים של דף (leaf); בעברית העמוד הראשון מימין והכריכה לבד. במסך צר עמוד אחד בכל פעם */
  function book(C, PG, products, pkgs, qty, selPkg, open, inert) {
    var okU = function (u) { return /^(https:\/\/|\/assets\/[\w.-]+$)/.test(u || '') }, P = PG.filter(function (g) { return okU(g.bg) }); if (!P.length) return '';
    var ar = num(P[0].ar || 1.4, .3, 6), faces = P.map(function (g, i) { return '<div class="bk-pg" data-i="' + i + '">' + catalog({ pages: [g], _one: 1 }, products, pkgs, qty, selPkg, open, inert) + '</div>' }).join('');
    return '<div class="bk" data-side="' + (C.side ? 1 : '') + '" data-n="' + P.length + '" data-ar="' + ar + '" dir="rtl"><div class="cat-nav bk-bar" role="group" aria-label="דפדוף בחוברת"><button type="button" class="cat-b" data-bk="prev" aria-label="הדפים הקודמים">›</button><span class="bk-ind" role="status" aria-live="polite"></span><button type="button" class="bk-tg" data-bk="wide" aria-pressed="false" hidden>שני עמודים</button><button type="button" class="cat-b" data-bk="next" aria-label="הדפים הבאים">‹</button></div>'
      + '<div class="bk-sc"><div class="bk-stage" tabindex="0" role="group" aria-roledescription="חוברת" aria-label="חוברת הקטלוג. מחליפים דפים בחיצים או בגרירה"><div class="bk-book"></div></div></div><div class="bk-src" hidden>' + faces + '</div></div>';
  }
  function bookWire(el) {
    var bk = el.querySelector('.bk'); if (!bk) return; var sc = bk.querySelector('.bk-sc'), tg = bk.querySelector('.bk-tg'); if (bk._ro) { try { bk._ro.disconnect() } catch (e) { } }
    var N = +bk.dataset.n, ar = +bk.dataset.ar || 1.4, st = bk.querySelector('.bk-stage'), bb = bk.querySelector('.bk-book'), ind = bk.querySelector('.bk-ind'), src = bk.querySelector('.bk-src'),
      RM = matchMedia('(prefers-reduced-motion:reduce)').matches, pages = [].slice.call(src.querySelectorAll('.bk-pg')), single = null, cur = bk._cur || 0, leaves = [], T = 0, t = 0, busy = 0;
    pages.forEach(function (p) { var im = p.querySelector('img.pks-bg'); if (im) { im.removeAttribute('loading'); im.dataset.src = im.getAttribute('src'); im.removeAttribute('src') } });
    function load(i) { var im = pages[i] && pages[i].querySelector('img.pks-bg'); if (im && im.dataset.src && !im.getAttribute('src')) im.setAttribute('src', im.dataset.src) }
    function face(i, cls) { var f = document.createElement('div'); f.className = 'bk-f' + (cls ? ' ' + cls : ''); if (i >= 0 && i < N) f.appendChild(pages[i]); return f }
    function mode() { var w = bk.clientWidth || 800, narrow = w < 640 && !matchMedia('(orientation:landscape)').matches, sd = !!bk.dataset.side || !!bk._wide; return { w: w, narrow: narrow, sd: sd, single: narrow && !sd } }
    function build() {
      var m = mode(), w = m.w, sd = m.sd, s = m.single; single = s; tg.hidden = !m.narrow; tg.setAttribute('aria-pressed', String(!!bk._wide)); tg.textContent = bk._wide ? 'עמוד אחד' : 'שני עמודים'; bb.innerHTML = ''; leaves = [];
      st.style.aspectRatio = s ? String(ar) : String(2 * ar); st.classList.toggle('one', s); st.style.width = !s && w < 600 ? '620px' : 'min(100%,' + Math.round((s ? 1 : 2) * ar * 88) + 'vh)';
      if (s) { for (var i = 0; i < N; i++) { var lf = document.createElement('div'); lf.className = 'bk-lf one'; lf.appendChild(face(i)); bb.appendChild(lf); leaves.push(lf) } T = N - 1 }
      else { var L = Math.ceil(N / 2); for (var k = 0; k < L; k++) { var lf2 = document.createElement('div'); lf2.className = 'bk-lf'; lf2.appendChild(face(2 * k)); lf2.appendChild(face(2 * k + 1, 'b')); bb.appendChild(lf2); leaves.push(lf2) } T = Math.ceil((N - 1) / 2) }
      t = s ? Math.min(cur, T) : Math.min(Math.ceil(cur / 2), T); apply(true); if (st.offsetWidth > sc.clientWidth + 2) sc.scrollLeft = (sc.scrollWidth - sc.clientWidth) / 2
    }
    function apply(now) {
      leaves.forEach(function (lf, k) {
        var turned = single ? k < t : k < t, near = Math.abs(k - t) <= 3 || Math.abs(k - t + 1) <= 3;
        lf.classList.toggle('t', turned); lf.style.display = near ? '' : 'none';
        lf.style.zIndex = turned ? 10 + k : 10 + leaves.length - k;
        if (now) lf.style.transition = 'none';
      });
      if (now) { void bb.offsetWidth; leaves.forEach(function (lf) { lf.style.transition = '' }) }
      var left = single ? -1 : 2 * t - 1, right = single ? t : 2 * t;
      for (var d = -5; d <= 6; d++) { load((single ? t : 2 * t) + d) }
      bb.style.transform = single ? '' : (t === 0 ? 'translateX(-25%)' : (right >= N ? 'translateX(25%)' : ''));
      bk._cur = single ? t : Math.min(N - 1, 2 * t); cur = bk._cur;
      ind.textContent = single ? 'עמוד ' + (t + 1) + ' מתוך ' + N : (left >= 0 && right < N ? 'עמודים ' + left + 1 + '' : '');
      if (!single) { var a = left >= 0 ? left + 1 : 0, b = right < N ? right + 1 : 0; ind.textContent = (a && b ? 'עמודים ' + a + '–' + b : 'עמוד ' + (a || b)) + ' מתוך ' + N }
      var pv = bk.querySelector('[data-bk="prev"]'), nx = bk.querySelector('[data-bk="next"]'); pv.disabled = t <= 0; nx.disabled = t >= T;
    }
    function turn(d) { var n = Math.max(0, Math.min(T, t + d)); if (n === t || busy) return; busy = 1; var k = d > 0 ? t : n; if (leaves[k]) { leaves[k].style.display = ''; leaves[k].style.zIndex = 200 } t = n; apply(); setTimeout(function () { busy = 0; apply() }, RM ? 0 : 800) }
    bk._turn = turn;
    bk.onclick = function (e) { var b = e.target.closest('[data-bk]'); if (b && b.dataset.bk === 'wide') { bk._wide = !bk._wide; cur = bk._cur || 0; build(); e.stopPropagation(); return } if (b) { turn(b.dataset.bk === 'next' ? 1 : -1); e.stopPropagation() } };
    st.onkeydown = function (e) { if (e.key === 'ArrowLeft') { turn(1); e.preventDefault() } else if (e.key === 'ArrowRight') { turn(-1); e.preventDefault() } };
    var sx = null, sy = 0, moved = 0;
    st.onpointerdown = function (e) { sx = e.clientX; sy = e.clientY; moved = 0 };
    st.onpointerup = function (e) { if (sx == null) return; var dx = e.clientX - sx, dy = e.clientY - sy; sx = null; if (st.offsetWidth <= sc.clientWidth + 2 && Math.abs(dx) > 50 && Math.abs(dy) < 45) { moved = 1; turn(dx < 0 ? 1 : -1) } };
    st.addEventListener('click', function (e) { if (moved) { e.stopPropagation(); e.preventDefault(); moved = 0 } }, true);
    bk._lw = bk.clientWidth || 800; build();
    if (window.ResizeObserver) { bk._ro = new ResizeObserver(function () { var m = mode(); if (m.single !== single || (m.w < 600) !== (bk._lw < 600)) { cur = bk._cur || 0; build() } bk._lw = m.w }); bk._ro.observe(bk) }
  }
  function catSync(el, qty, selPkg) {
    [].forEach.call(el.querySelectorAll('.cat-s'), function (s) {
      if (s.dataset.t === 'p') { var q = (qty && qty[s.dataset.id]) || 0, b = s.querySelector('.cat-q'); if (b) { b.textContent = q; b.hidden = !q } }
      else { var on = selPkg != null && String(selPkg) === s.dataset.id; s.classList.toggle('on', on); var h = s.querySelector('.pks-h'); if (h) h.setAttribute('aria-pressed', String(on)) }
    });
  }
  function catWire(el, onPick) {
    el.onclick = function (e) {
      if (e.target.closest('[data-bk]')) return;
      var g = e.target.closest('[data-go]'); if (g) { go(el, g.dataset.go); return }
      var b = e.target.closest('.pks-h'), s = b && b.closest('.cat-s'); if (!s || b.disabled) return; onPick(s.dataset.t, s.dataset.id, b)
    };
    if (el.querySelector('.bk')) { bookWire(el); return }
    var inp = el.querySelector('.cat-n'), pages = [].slice.call(el.querySelectorAll('.cat-pg'));
    if (inp) {
      inp.onchange = function () { var n = Math.max(1, Math.min(pages.length, parseInt(inp.value, 10) || 1)); inp.value = n; show(el, n) };
      inp.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); inp.onchange() } };
      var tick = false, upd = function () { tick = false; if (document.activeElement === inp || Date.now() < (el._lock || 0)) return; for (var k = 0; k < pages.length; k++) { if (pages[k].getBoundingClientRect().bottom > 90) { inp.value = pages[k].dataset.n; break } } };
      if (window.__catSc) window.removeEventListener('scroll', window.__catSc);
      window.__catSc = function () { if (!tick) { tick = true; requestAnimationFrame(upd) } }; window.addEventListener('scroll', window.__catSc, { passive: true });
    }
  }
  function cur(el) { var inp = el.querySelector('.cat-n'); return inp ? (parseInt(inp.value, 10) || 1) : 1 }
  function show(el, n) { el._lock = Date.now() + 1000; var p = el.querySelector('.cat-pg[data-n="' + n + '"]'); if (p) p.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth', block: 'start' }) }
  function go(el, d) { var inp = el.querySelector('.cat-n'), N = el.querySelectorAll('.cat-pg').length, n = Math.max(1, Math.min(N, cur(el) + (d === 'next' ? 1 : -1))); if (inp) inp.value = n; show(el, n) }
  /* תמונת חבילה בודדת לכרטיס (תצוגת קולנוע): לפי סדר המחיר, רק לתמונת ברירת המחדל */
  function cardImg(pkgs, id, o) {
    o = o || {}; if (/^(https:\/\/|\/assets\/)/.test(o.bg || '')) return '';
    var P = (pkgs || []).slice().sort(function (a, b) { return a.price - b.price || a.id - b.id }), i = -1;
    P.forEach(function (k, j) { if (String(k.id) === String(id)) i = j });
    if (i < 0 || i >= CROPS2.length) return '';
    var c = CROPS2[i];
    return '<span class="pkc-img" style="background-image:url(&quot;' + CARD_BG + '&quot;);' + cropStyle([c[0] / W * 100, c[1] / H * 100, c[2] / W * 100, c[3] / H * 100], W / H) + '" role="presentation"></span>';
  }
  window.MLScene = { html: html, cardImg: cardImg, wire: wire, catalog: catalog, catSync: catSync, catWire: catWire };
})();
