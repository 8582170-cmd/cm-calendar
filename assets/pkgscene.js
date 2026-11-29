/* חבילות כסצנת קטלוג (cfg.scene): תמונת רקע (אולם עם חמש ויטרינות) ושכבה חיה מעליה: מחיר, תיאור וכותרת מהנתונים האמיתיים,
   וכפתור לחיצה אמיתי על כל ויטרינה. המיקומים הם בפיקסלים של תמונת הרקע המצורפת (1700x660) ומתורגמים לאחוזים.
   API: MLScene.html(pkgs, selId, open, o) -> מחרוזת HTML; MLScene.wire(el, onPick) */
(function () {
  'use strict';
  var W = 1700, H = 660;
  /* משבצות מימין לשמאל, כמו בקטלוג: [hot x0,y0,x1,y1], [price], [desc] */
  var SLOTS = [
    { hot: [1350, 335, 1575, 630], price: [1297, 468, 1428, 500], desc: [1290, 340, 1380, 465] },
    { hot: [1065, 310, 1290, 630], price: [1010, 372, 1146, 410], desc: [1010, 280, 1135, 365] },
    { hot: [660, 250, 885, 640], price: [608, 366, 744, 400], desc: [608, 255, 742, 370] },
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
  function html(pkgs, selId, open, o) {
    o = o || {};
    var P = (pkgs || []).slice().sort(function (a, b) { return a.price - b.price || a.id - b.id }), main = P.slice(0, SLOTS.length), extra = P.slice(SLOTS.length);
    var bg = /^(https:\/\/|\/assets\/[\w.-]+$)/.test(o.bg || '') ? o.bg : '/assets/otz-packages.jpg';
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
  window.MLScene = { html: html, wire: wire };
})();
