/* השלמה אוטומטית של עיר וכתובת (ערים ורחובות בישראל), עם טקסט חופשי תמיד מותר.
   הנתונים: /assets/il-addr.json (נטען רק כשנכנסים לשדה). API: MLAddr.attach(cityInput, addrInput) - כל אחד מהם אופציונלי. */
(function () {
  'use strict';
  var DATA = null, loading = null, CN = [], FLAT = null, byCity = {};
  var norm = function (s) { return String(s || '').toLowerCase().replace(/["'`´׳״]/g, '').replace(/[\-–־()]/g, ' ').replace(/\s+/g, ' ').trim() };
  function load() {
    if (DATA) return Promise.resolve(DATA);
    if (loading) return loading;
    loading = fetch('/assets/il-addr.json?v=1').then(function (r) { if (!r.ok) throw 0; return r.json() }).then(function (j) {
      DATA = j; CN = j.c.map(function (c) { return { n: c, k: norm(c) } }); return j;
    }).catch(function () { loading = null; return null });
    return loading;
  }
  function streetsOf(i) {
    if (!byCity[i]) { var t = DATA.s[String(i)]; byCity[i] = t ? t.split('|').map(function (x) { return { n: x, k: norm(x) } }) : [] }
    return byCity[i];
  }
  function flat() {
    if (FLAT) return FLAT; FLAT = [];
    CN.forEach(function (c, i) { streetsOf(i).forEach(function (s) { FLAT.push({ n: s.n, k: s.k, c: i }) }) });
    return FLAT;
  }
  /* התאמה: קודם מילה שמתחילה את הטקסט, אחר כך כל מילה שמתחילה בטקסט */
  function find(list, q, max) {
    var a = [], b = [];
    for (var i = 0; i < list.length && a.length < max; i++) {
      var k = list[i].k; if (k.indexOf(q) === 0) a.push(list[i]); else if (b.length < max && k.indexOf(' ' + q) > -1) b.push(list[i]);
    }
    return a.concat(b).slice(0, max);
  }
  function cityIdx(name) { var q = norm(name); if (!q) return -1; for (var i = 0; i < CN.length; i++) if (CN[i].k === q) return i; return -1 }

  var uid = 0;
  function combo(inp, getItems, onPick) {
    var id = 'adr' + (++uid), ul = document.createElement('ul'), act = -1, items = [], host = inp.closest('label') || inp.parentNode;
    ul.className = 'adr-ul'; ul.id = id; ul.setAttribute('role', 'listbox'); ul.hidden = true; ul.dir = 'rtl';
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    host.appendChild(ul);
    inp.setAttribute('role', 'combobox'); inp.setAttribute('aria-autocomplete', 'list'); inp.setAttribute('aria-expanded', 'false'); inp.setAttribute('aria-controls', id); inp.setAttribute('autocomplete', 'off');
    function close() { ul.hidden = true; act = -1; inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant') }
    function mark(n) {
      act = n; [].forEach.call(ul.children, function (li, i) { li.classList.toggle('on', i === n); li.setAttribute('aria-selected', String(i === n)) });
      if (n >= 0) { inp.setAttribute('aria-activedescendant', id + '-' + n); var li = ul.children[n]; if (li && li.scrollIntoView) li.scrollIntoView({ block: 'nearest' }) } else inp.removeAttribute('aria-activedescendant');
    }
    function show() {
      load().then(function (d) {
        if (!d || document.activeElement !== inp) return;
        items = getItems(inp.value) || [];
        if (!items.length) { close(); return }
        ul.innerHTML = items.map(function (it, i) { return '<li role="option" id="' + id + '-' + i + '" data-i="' + i + '"><b>' + it.t.replace(/[&<>]/g, '') + '</b>' + (it.s ? '<small>' + it.s.replace(/[&<>]/g, '') + '</small>' : '') + '</li>' }).join('');
        ul.hidden = false; inp.setAttribute('aria-expanded', 'true'); mark(-1);
      });
    }
    function pick(i) { var it = items[i]; if (!it) return; onPick(it); close(); inp.focus() }
    inp.addEventListener('input', show); inp.addEventListener('focus', function () { load(); if (inp.value) show() });
    inp.addEventListener('blur', function () { setTimeout(close, 160); inp.value = inp.value.replace(/\s+,/g, ',').replace(/\s{2,}/g, ' ').trim() });
    inp.addEventListener('keydown', function (e) {
      if (ul.hidden) { if (e.key === 'ArrowDown' && inp.value) show(); return }
      if (e.key === 'ArrowDown') { mark(Math.min(items.length - 1, act + 1)); e.preventDefault() }
      else if (e.key === 'ArrowUp') { mark(Math.max(-1, act - 1)); e.preventDefault() }
      else if (e.key === 'Enter' && act >= 0) { pick(act); e.preventDefault() }
      else if (e.key === 'Escape') { close(); e.stopPropagation() }
      else if (e.key === 'Tab') close();
    });
    ul.addEventListener('mousedown', function (e) { e.preventDefault() });
    ul.addEventListener('click', function (e) { var li = e.target.closest('li'); if (li) pick(+li.dataset.i) });
  }

  function attach(cityEl, addrEl) {
    if (cityEl && !cityEl._adr) {
      cityEl._adr = 1;
      combo(cityEl, function (v) {
        var q = norm(v); if (!q) return [];
        return find(CN, q, 8).map(function (c) { return { t: c.n, v: c.n } });
      }, function (it) { cityEl.value = it.v; cityEl.dispatchEvent(new Event('change', { bubbles: true })) });
    }
    if (addrEl && !addrEl._adr) {
      addrEl._adr = 1;
      var ctxCity = function (right) { var i = right ? cityIdx(right) : -1; if (i < 0 && cityEl) i = cityIdx(cityEl.value); return i };
      combo(addrEl, function (v) {
        var m = v.match(/^([^,]*),\s*(.*)$/), left = (m ? m[1] : v), right = m ? m[2] : '', street = norm(left.replace(/[\d\/\-]+\s*$/, '').replace(/\s+\d.*$/, '')), ci = ctxCity(right);
        if (m && ci < 0) { var qc = norm(right); if (!qc) return []; return find(CN, qc, 8).map(function (c) { return { t: c.n, mode: 'city', v: c.n } }) }
        if (!street) return [];
        if (ci >= 0) return find(streetsOf(ci), street, 8).map(function (s) { return { t: s.n, mode: 'street', v: s.n, ci: ci } });
        var cs = find(CN, street, 4).map(function (c) { return { t: c.n, mode: 'cityfirst', v: c.n } }), ss = find(flat(), street, 8 - cs.length).map(function (s) { return { t: s.n, s: CN[s.c].n, mode: 'streetcity', v: s.n, ci: s.c } });
        return cs.concat(ss);
      }, function (it) {
        var cur = addrEl.value, m = cur.match(/^([^,]*),\s*(.*)$/), left = m ? m[1] : cur, right = m ? m[2] : '', num = (left.match(/\s(\d[\d\/\-א-ת]*)\s*$/) || [])[1] || '';
        if (it.mode === 'city') { addrEl.value = left.replace(/\s+$/, '') + ', ' + it.v }
        else if (it.mode === 'cityfirst') { addrEl.value = it.v + ', ' }
        else if (it.mode === 'street') { addrEl.value = it.v + ' ' + num + (m ? ', ' + right : '') }
        else { addrEl.value = it.v + ' ' + num + ', ' + CN[it.ci].n; try { var p = (it.v + ' ' + num).length; addrEl.setSelectionRange(p, p) } catch (e) { } }
        addrEl.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }
  }
  /* חיבור אוטומטי כשנכנסים לשדה (גם אם הטופס נבנה מחדש) */
  document.addEventListener('focusin', function (e) {
    var t = e.target; if (!t || (t.id !== 'ba' && t.id !== 'bc')) return;
    attach(document.getElementById('bc'), document.getElementById('ba'));
    if (t.value) t.dispatchEvent(new Event('input'));
  });
  window.MLAddr = { attach: attach, load: load };
})();
