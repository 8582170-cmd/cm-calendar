/* חלון "שינוי הזמנה" במכירה סינית: משותף למסך הניהול ולדף האישי של מנהל.
   בפעולה אחת: ביטול כרטיסים מסומנים, הוספת כרטיסים (כמה מוצרים), הוספת מתנות בונוס (מהרשימה או בכתיבה חופשית),
   ושינוי בסכום (בלי שינוי / החזר / תוספת). הכול נשלח יחד, עם הערה ומייל עדכון אחד לקונה.
   AuctionChange.open({ info, products, pkgs, send(payload) -> Promise, onDone() }) */
(function () {
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var nis = function (n) { n = Math.round((+n || 0) * 100) / 100; return n.toLocaleString('he-IL') + ' ₪'; };
  var dt = function (s) { try { return new Date(s).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' }); } catch (e) { return ''; } };
  var IN = 'height:40px;border:1px solid #ccc;border-radius:8px;padding:0 8px;font:inherit;box-sizing:border-box';
  var BTN = 'height:38px;border:1px solid #bbb;border-radius:8px;background:#fff;padding:0 12px;font:inherit;cursor:pointer';
  function giftList(pkgs) {
    var out = [];
    (pkgs || []).forEach(function (k) { var B = k.bonus || (k.cfg || {}).bonus || {}; (B.items || []).forEach(function (x) { x = String(x || '').trim(); if (x && out.indexOf(x) < 0) out.push(x); }); });
    return out;
  }
  function hist(edits) {
    return (edits || []).slice().reverse().map(function (e) {
      var p = [];
      if (e.t === 'add' && !e.add) p.push('נוספו ' + e.n + ' כרטיסים במוצר ' + e.p);
      (e.add || []).forEach(function (a) { p.push('נוספו ' + a.n + ' כרטיסים במוצר ' + a.p); });
      if ((e.serials || []).length && e.t !== 'add') p.push('בוטלו כרטיסים ' + e.serials.join(', '));
      (e.gifts || []).forEach(function (g) { p.push('נוספה מתנה: ' + g.t + (g.n > 1 ? ' ×' + g.n : '')); });
      if (e.refund) p.push('החזר ' + nis(e.refund)); if (e.extra) p.push('תוספת ' + nis(e.extra) + (e.how ? ' (' + e.how + ')' : ''));
      return '<li>' + esc(dt(e.at)) + ' · ' + esc(e.by || '') + ': ' + esc(p.join(', ') || 'שינוי') + (e.note ? ' (' + esc(e.note) + ')' : '') + '</li>';
    }).join('');
  }
  function open(o) {
    var r = o.info, P = {}, prods = (o.products || []).filter(function (p) { return p.active !== false; }).slice().sort(function (a, b) { return a.num - b.num; });
    (o.products || []).forEach(function (p) { P[p.id] = p; });
    var GL = giftList(o.pkgs), uid = 'acg' + Math.random().toString(36).slice(2, 8);
    var po = '<option value="">בוחרים מוצר</option>' + prods.map(function (p) { return '<option value="' + p.id + '" data-pr="' + (+p.price || 0) + '">' + esc(p.num + ' ' + p.name) + ' (' + nis(p.price) + ')</option>'; }).join('');
    var rows = r.tickets.map(function (t) { var p = P[t.p] || {};
      return '<label style="display:flex;gap:8px;align-items:center;padding:5px 0;border-bottom:1px solid #eee"><input type="checkbox" data-sv="' + t.serial + '" data-pr="' + (t.pkg ? 0 : (+p.price || 0)) + '"' + (t.won ? ' disabled' : '') + '> <b>' + t.serial + '</b> · ' + esc((p.num || '') + ' ' + (p.name || ''))
        + (t.pkg ? ' <small style="background:#eee;border-radius:6px;padding:1px 6px">מחבילה</small>' : '') + (t.won ? ' <small style="background:#e3f3e6;border-radius:6px;padding:1px 6px">זכה</small>' : t.drawn ? ' <small style="background:#eee;border-radius:6px;padding:1px 6px">ההגרלה במוצר בוצעה</small>' : '') + '</label>'; }).join('');
    var addRow = function () { return '<div data-ar style="display:flex;gap:6px;margin-top:6px"><select data-ap style="' + IN + ';flex:1;min-width:0">' + po + '</select><input data-aq type="number" min="1" max="500" placeholder="כמות" inputmode="numeric" style="' + IN + ';width:80px"></div>'; };
    var giftRow = function () { return '<div data-gr style="display:flex;gap:6px;margin-top:6px"><input data-gt list="' + uid + '" maxlength="60" placeholder="בוחרים מהרשימה או כותבים מתנה" style="' + IN + ';flex:1;min-width:0"><input data-gq type="number" min="1" max="100" value="1" inputmode="numeric" aria-label="כמות" style="' + IN + ';width:70px"></div>'; };
    var d = document.createElement('dialog'); d.setAttribute('dir', 'rtl');
    d.style.cssText = 'max-width:660px;width:94vw;border:0;border-radius:14px;padding:0;box-shadow:0 10px 40px rgba(0,0,0,.25)';
    var H4 = 'margin:16px 0 4px;font-size:16px', HINT = 'margin:0 0 6px;color:#666;font-size:13px';
    d.innerHTML = '<form method="dialog" style="max-height:86vh;overflow:auto;padding:16px 18px">'
      + '<h3 style="margin:0 0 4px">שינוי הזמנה' + (r.no ? ' #' + esc(r.no) : '') + '</h3><p style="' + HINT + '">' + esc(r.name || '') + (r.phone ? ' · <span dir="ltr">' + esc(r.phone) + '</span>' : '') + ' · סכום ההזמנה כרגע: <b>' + nis(r.amount) + '</b>' + (r.gifts ? '<br>מתנות: ' + esc(r.gifts) : '') + '</p>'
      + '<p style="' + HINT + '">אפשר לבחור רק ביטול, רק הוספה, או ביטול והוספה יחד. הכול נשמר בלחיצה אחת.</p>'
      + '<h4 style="' + H4 + '">ביטול כרטיסים</h4><p style="' + HINT + '">מסמנים את הכרטיסים לביטול. כרטיס שכבר זכה אי אפשר לבטל.</p>'
      + '<div style="max-height:200px;overflow:auto;border:1px solid #ddd;border-radius:8px;padding:2px 10px">' + (rows || '<p style="' + HINT + '">אין כרטיסים</p>') + '</div>'
      + '<h4 style="' + H4 + '">הוספת כרטיסים</h4><div data-adds>' + addRow() + '</div><button type="button" data-more style="' + BTN + ';margin-top:6px">+ מוצר נוסף</button>'
      + '<h4 style="' + H4 + '">מתנות בונוס</h4><p style="' + HINT + '">בוחרים מתנה מהרשימה או כותבים כל מתנה אחרת.</p><datalist id="' + uid + '">' + GL.map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist><div data-gifts>' + giftRow() + '</div><button type="button" data-gmore style="' + BTN + ';margin-top:6px">+ מתנה נוספת</button>'
      + '<h4 style="' + H4 + '">הסכום בהזמנה</h4><div style="display:flex;gap:8px;flex-wrap:wrap"><select data-mm style="' + IN + ';flex:1;min-width:200px"><option value="0">בלי שינוי בסכום</option><option value="r">להוריד מהסכום (נרשם החזר)</option><option value="x">להוסיף לסכום (תוספת תשלום)</option></select><input data-mv type="number" min="0" step="0.01" aria-label="סכום" hidden style="' + IN + ';width:120px"></div>'
      + '<input data-mh maxlength="60" placeholder="איך שולמה התוספת (מזומן, העברה…)" hidden style="' + IN + ';width:100%;margin-top:6px">'
      + '<p data-mhint style="' + HINT + ';margin-top:4px" hidden>את החזר הכסף עצמו עושים במערכת הסליקה.</p>'
      + '<input data-note maxlength="300" placeholder="הערה (לא חובה)" style="' + IN + ';width:100%;margin-top:12px">'
      + (r.email ? '<label style="display:flex;gap:8px;align-items:center;margin-top:8px"><input type="checkbox" data-mail> לשלוח לקונה מייל עם רשימת הכרטיסים המעודכנת</label>' : '')
      + '<p data-sum style="margin:12px 0 0;font-weight:600"></p><p data-msg role="status" style="margin:6px 0 0;min-height:1em"></p>'
      + '<div style="display:flex;gap:8px;margin-top:10px"><button type="button" data-go style="' + BTN + ';background:#1f5c3a;color:#fff;border-color:#1f5c3a">שמירת השינויים</button><button type="submit" value="x" style="' + BTN + '">סגירה</button></div>'
      + (r.edits && r.edits.length ? '<h4 style="' + H4 + '">שינויים קודמים</h4><ul style="margin:0;padding-inline-start:18px;color:#555;font-size:13px">' + hist(r.edits) + '</ul>' : '')
      + '</form>';
    document.body.appendChild(d);
    var $$ = function (s) { return [].slice.call(d.querySelectorAll(s)); }, Q = function (s) { return d.querySelector(s); };
    var msg = function (t, bad) { var m = Q('[data-msg]'); m.textContent = t; m.style.color = bad ? '#b00020' : '#333'; };
    var voids = function () { return $$('[data-sv]').filter(function (x) { return x.checked; }); };
    var adds = function () { return $$('[data-ar]').map(function (w) { var s = w.querySelector('[data-ap]'), n = parseInt(w.querySelector('[data-aq]').value, 10) || 0; return { p: s.value, n: n, pr: +((s.selectedOptions[0] || {}).dataset || {}).pr || 0, txt: (s.selectedOptions[0] || {}).textContent || '' }; }).filter(function (a) { return a.p && a.n > 0; }); };
    var gifts = function () { return $$('[data-gr]').map(function (w) { return { t: w.querySelector('[data-gt]').value.trim(), n: Math.max(1, parseInt(w.querySelector('[data-gq]').value, 10) || 1) }; }).filter(function (g) { return g.t; }); };
    var manual = false;
    var defAmt = function () { var m = Q('[data-mm]').value; if (manual) return; Q('[data-mv]').value = m === 'r' ? voids().reduce(function (a, x) { return a + (+x.dataset.pr || 0); }, 0) : m === 'x' ? Math.round(adds().reduce(function (a, x) { return a + x.pr * x.n; }, 0) * 100) / 100 : ''; };
    var sum = function () { var v = voids().length, A = adds(), G = gifts(), m = Q('[data-mm]').value, mv = +Q('[data-mv]').value || 0, s = [];
      if (v) s.push('ביטול ' + v + ' כרטיסים'); A.forEach(function (a) { s.push('הוספת ' + a.n + ' כרטיסים: ' + a.txt.replace(/\s*\(.*\)\s*$/, '')); }); G.forEach(function (g) { s.push('מתנה: ' + g.t + (g.n > 1 ? ' ×' + g.n : '')); });
      if (m === 'r' && mv) s.push('החזר ' + nis(mv)); if (m === 'x' && mv) s.push('תוספת ' + nis(mv));
      Q('[data-sum]').textContent = s.length ? 'יישמר: ' + s.join(' · ') + (m !== '0' && mv ? ' · סכום חדש: ' + nis(r.amount + (m === 'x' ? mv : -Math.min(mv, r.amount))) : '') : ''; return s; };
    var mmUpd = function () { var m = Q('[data-mm]').value; Q('[data-mv]').hidden = m === '0'; Q('[data-mh]').hidden = m !== 'x'; Q('[data-mhint]').hidden = m !== 'r'; manual = false; defAmt(); sum(); };
    Q('[data-mm]').onchange = mmUpd;
    Q('[data-mv]').oninput = function () { manual = true; sum(); };
    d.addEventListener('input', function (e) { if (!e.target.hasAttribute('data-mv')) { defAmt(); sum(); } });
    d.addEventListener('change', function (e) { if (!e.target.hasAttribute('data-mm') && !e.target.hasAttribute('data-mv')) { defAmt(); sum(); } });
    Q('[data-more]').onclick = function () { if ($$('[data-ar]').length >= 10) { msg('אפשר עד 10 מוצרים בשינוי אחד', 1); return; } Q('[data-adds]').insertAdjacentHTML('beforeend', addRow()); };
    Q('[data-gmore]').onclick = function () { if ($$('[data-gr]').length >= 30) return; Q('[data-gifts]').insertAdjacentHTML('beforeend', giftRow()); };
    var busy = false;
    Q('[data-go]').onclick = function () {
      if (busy) return; var s = sum(), V = voids().map(function (x) { return +x.dataset.sv; }), A = adds(), G = gifts(), m = Q('[data-mm]').value, mv = Math.max(0, +Q('[data-mv]').value || 0);
      if ($$('[data-ar]').some(function (w) { var p = w.querySelector('[data-ap]').value, n = w.querySelector('[data-aq]').value.trim(); return (p && !n) || (!p && n); })) { msg('בשורת הוספה חסר מוצר או כמות', 1); return; }
      if (A.some(function (a) { return a.n > 500; })) { msg('אפשר להוסיף עד 500 כרטיסים למוצר', 1); return; }
      if (!V.length && !A.length && !G.length) { msg('לא נבחר שום שינוי', 1); return; }
      if (!confirm(s.join('\n') + '\n\nלשמור את השינויים?' + (V.length ? '\nהכרטיסים שבוטלו יוצאו מההגרלה.' : ''))) return;
      busy = true; var b = this; b.disabled = true; msg('שומרים…');
      o.send({ serials: V, add: A.map(function (a) { return { p: a.p, n: a.n }; }), gifts: G, refund: m === 'r' ? mv : 0, extra: m === 'x' ? mv : 0, how: m === 'x' ? Q('[data-mh]').value.trim() : '', note: Q('[data-note]').value.trim(), mail: !!(Q('[data-mail]') && Q('[data-mail]').checked) })
        .then(function (x) { busy = false; b.disabled = false; if (!x || !x.ok) { msg((x && x.message) || 'לא נשמר', 1); return; }
          var ed = x.ed || {}, ns = (ed.add || []).reduce(function (a, z) { return a.concat(z.serials || []); }, ed.t === 'add' && !ed.add ? ed.serials || [] : []);
          alert('השינויים נשמרו' + (ns.length ? '\nמספרי הכרטיסים החדשים: ' + ns.join(', ') : '') + '\nסכום ההזמנה: ' + nis(x.amount) + (x.mailed ? '\nנשלח מייל לקונה' : ''));
          d.close(); if (o.onDone) o.onDone(); })
        .catch(function () { busy = false; b.disabled = false; msg('אין חיבור לשרת', 1); });
    };
    /* Enter בשדה לא סוגר את החלון (שליחה אוטומטית של הטופס) */
    d.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault(); });
    d.addEventListener('close', function () { d.remove(); });
    try { d.showModal(); } catch (e) { d.setAttribute('open', ''); }
  }
  window.AuctionChange = { open: open, giftList: giftList };
})();
