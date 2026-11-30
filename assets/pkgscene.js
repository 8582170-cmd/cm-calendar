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
  function htmlCustom(P, slots, selId, open, o, bg) {
    var used = {}, by = {}; P.forEach(function (k) { by[String(k.id)] = k });
    slots.forEach(function (t) { if (t && t.pid != null && by[String(t.pid)]) used[String(t.pid)] = 1 });
    var rest = P.filter(function (k) { return !used[String(k.id)] }), shown = {};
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
    h += '<div class="pks-more">' + [{ id: null, name: o.noPkg || 'ללא חבילה', descr: 'תשלום לפי מחיר הכרטיס של כל מוצר', price: 0 }].concat(P.filter(function (k) { return !shown[String(k.id)] })).map(function (k) {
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
    h += '<div class="pks-more">' + [{ id: null, name: o.noPkg || 'ללא חבילה', descr: 'תשלום לפי מחיר הכרטיס של כל מוצר', price: 0 }].concat(extra).map(function (k) {
      var on = (selId == null ? null : selId) === k.id;
      return '<button type="button" class="pkg pks-x" aria-pressed="' + on + '" data-k="' + (k.id == null ? '' : k.id) + '"' + (open ? '' : ' disabled') + '><b>' + esc(k.name) + '</b><span>' + esc(k.descr || auto(k)) + '</span>' + (k.price ? '<span class="pr">' + nis(k.price) + '</span>' : '') + '</button>';
    }).join('') + '</div>';
    return h;
  }
  function wire(el, onPick) {
    el.onclick = function (e) {
      var x = e.target.closest('.pks-x'), s = e.target.closest('.pks-s');
      if (x) { onPick(x.dataset.k || null); return }
      if (s) { var b = s.querySelector('.pks-h'); if (b && b.disabled) return; onPick(s.dataset.k) }
    };
    /* במסך צר, מציגים את הוויטרינה הנבחרת במרכז */
    var sel = el.querySelector('.pks-s.on .pks-h'), w = el.querySelector('.pks-wrap');
    if (sel && w && w.scrollWidth > w.clientWidth + 4) { try { sel.scrollIntoView({ inline: 'center', block: 'nearest' }) } catch (e) { } }
  }
  /* קטלוג מוצרים מתמונה (cfg.catalog): אזורים שכל אחד מהם מוביל למוצר (חלון פרטים עם בחירת כמות) או לחבילה (בחירת החבילה) */
  function catalog(C, products, pkgs, qty, selPkg, open) {
    var PG = C && (C.pages || (C.bg ? [{ bg: C.bg, ar: C.ar, areas: C.areas }] : [])); if (!PG || !PG.length) return '';
    var okU = function (u) { return /^(https:\/\/|\/assets\/[\w.-]+$)/.test(u || '') }, N = PG.length, h = '';
    if (N > 1) h += '<div class="cat-nav" role="group" aria-label="ניווט בין עמודי הקטלוג"><button type="button" class="cat-b" data-go="prev" aria-label="העמוד הקודם">›</button><label>עמוד <input type="number" class="cat-n" min="1" max="' + N + '" value="1" inputmode="numeric" aria-label="מעבר לעמוד מספר"></label><span>מתוך ' + N + '</span><button type="button" class="cat-b" data-go="next" aria-label="העמוד הבא">‹</button></div>';
    var spOpen = false;
    PG.forEach(function (g, pi) {
      if (!okU(g.bg)) return;
      if (!spOpen && g.join && PG[pi + 1] && okU(PG[pi + 1].bg)) { h += '<div class="cat-sp">'; spOpen = 1 } else if (spOpen === 1) spOpen = 2;
      h += '<div class="pks-wrap cat-pg" data-n="' + (pi + 1) + '" dir="rtl" role="group" aria-label="עמוד ' + (pi + 1) + ' מתוך ' + N + '"><div class="pks pks-c cat" style="aspect-ratio:' + num(g.ar || 1.4, .3, 6) + '"><img class="pks-bg" src="' + esc(g.bg) + '" alt="עמוד ' + (pi + 1) + ' בקטלוג"' + (pi ? ' loading="lazy"' : '') + ' decoding="async">';
      (g.areas || []).forEach(function (t) {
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
  function catSync(el, qty, selPkg) {
    [].forEach.call(el.querySelectorAll('.cat-s'), function (s) {
      if (s.dataset.t === 'p') { var q = (qty && qty[s.dataset.id]) || 0, b = s.querySelector('.cat-q'); if (b) { b.textContent = q; b.hidden = !q } }
      else { var on = selPkg != null && String(selPkg) === s.dataset.id; s.classList.toggle('on', on); var h = s.querySelector('.pks-h'); if (h) h.setAttribute('aria-pressed', String(on)) }
    });
  }
  function catWire(el, onPick) {
    el.onclick = function (e) {
      var g = e.target.closest('[data-go]'); if (g) { go(el, g.dataset.go); return }
      var b = e.target.closest('.pks-h'), s = b && b.closest('.cat-s'); if (!s || b.disabled) return; onPick(s.dataset.t, s.dataset.id, b)
    };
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
  window.MLScene = { html: html, wire: wire, catalog: catalog, catSync: catSync, catWire: catWire };
})();
