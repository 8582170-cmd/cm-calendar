/* מסע האוצרות: פרקים ("חדרים") עם סיפור קצר, שביל זהב שמצויר בגלילה בין המוצרים, פס "אספת X אוצרות" ודלתות שנפתחות.
   כבוי כברירת מחדל (cfg.journey.on). בלי טשטוש או הסתרה של מוצרים. API: MLJourney.plan / chapHtml / after / prog / stop */
(function () {
  'use strict';
  var clamp = function (x, a, b) { return Math.max(a, Math.min(b, x)) };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] }) };
  var HEB = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט', 'י', 'יא', 'יב', 'יג', 'יד', 'טו', 'טז', 'יז', 'יח', 'יט', 'כ'];
  var rm = function () { return window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches };
  var S = { off: [] };

  function plan(J, P) {
    var m = {}, ch = (J.chapters || []).slice().sort(function (a, b) { return a.from - b.from });
    if (ch.length) ch.forEach(function (c, k) { var i = -1; for (var j = 0; j < P.length; j++) { if (P[j].num >= c.from) { i = j; break } } if (i >= 0 && !m[i]) m[i] = { t: c.title, s: c.story, n: k + 1 } });
    else if (+J.auto > 0) for (var i = 0, k = 0; i < P.length; i += +J.auto, k++)m[i] = { t: 'חדר ' + (HEB[k] || (k + 1)), s: '', n: k + 1 };
    return m;
  }
  function chapHtml(c, J) {
    if (!c) return '';
    return '<div class="jchap' + (J.doors ? ' jd' : '') + '">' +
      (J.doors ? '<div class="jdoor" aria-hidden="true"><b></b><i class="l"></i><i class="r"></i></div>' : '') +
      '<div class="jct"><div class="jk">פרק ' + (HEB[c.n - 1] || c.n) + '</div>' + (c.t ? '<h3>' + esc(c.t) + '</h3>' : '') + (c.s ? '<p>' + esc(c.s) + '</p>' : '') + '</div></div>';
  }
  /* יהלום קטן שעף מכפתור ה"+" אל הסל (cfg.journey.fly). בלי תנועה כשהמבקר ביקש הפחתת תנועה */
  function fly(J) {
    if (!J || !J.fly || S.fl) return;
    var h = function (e) {
      var b = e.target.closest && e.target.closest('button[data-d="1"]'), t = document.getElementById('sum');
      if (!b || !t || b.disabled || rm()) return;
      var a = b.getBoundingClientRect(), z = t.getBoundingClientRect(), g = document.createElement('span');
      g.setAttribute('aria-hidden', 'true'); g.textContent = '\u25C6';
      g.style.cssText = 'position:fixed;z-index:9999;pointer-events:none;color:var(--gold,#B66D78);font-size:24px;transition:transform .65s ease-in,opacity .65s;left:' + (a.left + a.width / 2 - 12) + 'px;top:' + a.top + 'px';
      document.body.appendChild(g);
      requestAnimationFrame(function () { g.style.transform = 'translate(' + (z.left + z.width / 2 - a.left - a.width / 2) + 'px,' + (clamp(z.top, 20, innerHeight - 30) - a.top) + 'px) scale(.3)'; g.style.opacity = '0' });
      setTimeout(function () { g.remove() }, 750);
    };
    document.addEventListener('click', h, true); S.fl = 1;
    S.off.push(function () { document.removeEventListener('click', h, true); S.fl = 0 });
  }
  function stop() { S.off.forEach(function (f) { try { f() } catch (e) { } }); S.off = [] }

  function after(grid, J, P) {
    stop(); if (!grid || !J) return;
    /* דלתות: נפתחות כשהפרק נכנס למסך */
    var chs = [].slice.call(grid.querySelectorAll('.jchap'));
    if (chs.length) {
      if ('IntersectionObserver' in window && !rm()) {
        var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } }) }, { threshold: .35 });
        chs.forEach(function (c) { io.observe(c) }); S.off.push(function () { io.disconnect() });
      } else chs.forEach(function (c) { c.classList.add('in') });
    }
    if (!J.path) return;
    var NS = 'http://www.w3.org/2000/svg', svg = null, base = null, pr = null, dot = null, len = 0, raf = 0;
    grid.style.position = 'relative';
    function build() {
      var cards = [].slice.call(grid.querySelectorAll('.prod .im')); if (cards.length < 2) { if (svg) svg.style.display = 'none'; return }
      var g = grid.getBoundingClientRect(), pts = cards.map(function (c) { var r = c.getBoundingClientRect(); return [r.left - g.left + r.width / 2, r.top - g.top + r.height / 2] });
      var d = 'M' + pts[0][0].toFixed(1) + ' ' + pts[0][1].toFixed(1);
      for (var i = 1; i < pts.length; i++) {
        var a = pts[i - 1], b = pts[i], same = Math.abs(a[1] - b[1]) < 40;
        if (same) d += ' Q' + ((a[0] + b[0]) / 2).toFixed(1) + ' ' + (a[1] + 90).toFixed(1) + ' ' + b[0].toFixed(1) + ' ' + b[1].toFixed(1);
        else { var dy = (b[1] - a[1]) / 2; d += ' C' + a[0].toFixed(1) + ' ' + (a[1] + dy).toFixed(1) + ' ' + b[0].toFixed(1) + ' ' + (b[1] - dy).toFixed(1) + ' ' + b[0].toFixed(1) + ' ' + b[1].toFixed(1) }
      }
      if (!svg) {
        svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'jpath'); svg.setAttribute('aria-hidden', 'true');
        base = document.createElementNS(NS, 'path'); base.setAttribute('class', 'jb'); pr = document.createElementNS(NS, 'path'); pr.setAttribute('class', 'jp');
        dot = document.createElementNS(NS, 'circle'); dot.setAttribute('class', 'jdot'); dot.setAttribute('r', '8');
        svg.appendChild(base); svg.appendChild(pr); svg.appendChild(dot); grid.insertBefore(svg, grid.firstChild);
      }
      svg.style.display = ''; svg.setAttribute('width', g.width); svg.setAttribute('height', g.height); svg.setAttribute('viewBox', '0 0 ' + g.width + ' ' + g.height);
      base.setAttribute('d', d); pr.setAttribute('d', d); len = pr.getTotalLength(); pr.style.strokeDasharray = len + ' ' + len; tick();
    }
    function tick() {
      raf = 0; if (!svg || !len) return;
      var g = grid.getBoundingClientRect(), f = rm() ? 1 : clamp((window.innerHeight * .62 - g.top) / g.height, 0, 1);
      pr.style.strokeDashoffset = (len * (1 - f)).toFixed(1);
      if (rm() || f <= 0 || f >= 1) dot.style.display = 'none'; else { var q = pr.getPointAtLength(len * f); dot.style.display = ''; dot.setAttribute('cx', q.x.toFixed(1)); dot.setAttribute('cy', q.y.toFixed(1)) }
    }
    var onS = function () { if (!raf) raf = requestAnimationFrame(tick) }, onR = function () { build() };
    window.addEventListener('scroll', onS, { passive: true }); window.addEventListener('resize', onR);
    grid.addEventListener('load', onR, true);
    S.off.push(function () { window.removeEventListener('scroll', onS); window.removeEventListener('resize', onR); grid.removeEventListener('load', onR, true); if (raf) cancelAnimationFrame(raf); if (svg && svg.parentNode) svg.parentNode.removeChild(svg) });
    requestAnimationFrame(build); setTimeout(build, 600);
  }

  function prog(el, J, P, qty, open) {
    if (!el) return;
    if (!J || !J.prog || !open || !P.length) { el.innerHTML = ''; el.style.display = 'none'; return }
    var n = P.length, k = P.filter(function (p) { return (qty[p.id] || 0) > 0 }).length;
    el.style.display = '';
    el.innerHTML = '<div class="jpr" role="status" aria-live="polite"><span class="jt">אספת <b>' + k + '</b> מתוך ' + n + ' אוצרות</span>' +
      (n <= 16 ? '<span class="jg" aria-hidden="true">' + P.map(function (p) { return '<i class="' + ((qty[p.id] || 0) > 0 ? 'on' : '') + '"></i>' }).join('') + '</span>'
        : '<span class="jbar" aria-hidden="true"><i style="width:' + Math.round(k / n * 100) + '%"></i></span>') + '</div>';
  }
  window.MLJourney = { plan: plan, chapHtml: chapHtml, after: after, prog: prog, fly: fly, stop: stop };
})();
