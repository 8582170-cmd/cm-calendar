/* סגנון קולנועי למכירה (cfg.cine).
   MLCine.intro(el,k,o)   כניסה: המצלמה נכנסת אל המנעול בגלילה, המפתח מסתובב וחור המנעול נפתח אל האתר
   MLCine.top(k,o)        סרגל עליון קבוע עם תפריט וכפתור "הסל שלי"
   MLCine.halls(P,arts,k,o) מחלק את המוצרים לאולמות לפי מחיר כרטיס ומחזיר HTML של גריד מייסונרי
   MLCine.after(grid,k)   חיפוש, תפריט אולמות דביק, פריסה לפי יחס התמונה וחשיפה בגלילה
   MLCine.sync(qty) / MLCine.count(n) / MLCine.stop() */
(function () {
  'use strict';
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v };
  var ease = function (t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2 };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] }) };
  var root = document.documentElement;
  var KEYSVG = '<svg class="cn-key" viewBox="0 0 100 100" aria-hidden="true"><rect x="45" y="44" width="10" height="50" fill="#8c652e"/><rect x="55" y="74" width="12" height="7" fill="#8c652e"/><rect x="55" y="85" width="9" height="7" fill="#8c652e"/><circle cx="50" cy="26" r="24" fill="#8c652e"/><circle cx="50" cy="26" r="18" fill="none" stroke="#c9a25e" stroke-width="2.5"/><path d="M50 14a6 6 0 0 1 3.4 10.9L56 36H44l2.6-11.1A6 6 0 0 1 50 14z" fill="#3b2a10"/><circle cx="50" cy="3.5" r="3" fill="#8c652e"/><circle cx="27.5" cy="26" r="3" fill="#8c652e"/><circle cx="72.5" cy="26" r="3" fill="#8c652e"/></svg>';
  var SPARKS = [[35, 73.5, 16, 0], [38, 74, 11, .8], [42, 73, 14, 1.6], [47, 74.5, 12, .4], [51, 73.2, 18, 2], [55, 74, 10, 1.1], [58, 73.4, 14, .2], [61.5, 74, 12, 1.7], [78, 82, 22, .6], [82.5, 80.6, 16, 1.4], [73.5, 85, 12, 2.3], [44, 72.6, 9, 2.6]];
  var ST = { introEl: null, topEl: null, onScroll: null, onResize: null, once: false, grids: [], io: null };
  var ok = function (u) { return /^(https:\/\/|\/assets\/[\w\/.-]+$)/.test(u || '') ? u : '' };
  var br = function (s) { return esc(s).replace(/\n/g, '<br>') };
  var num = function (v, d) { v = parseFloat(v); return isFinite(v) ? v : d };

  function frameAll() { if (ST.intro) ST.intro(); if (ST.topUp) ST.topUp(); if (ST.navUp) ST.navUp() }
  function bind() {
    if (ST.bound) return; ST.bound = true;
    var tick = false;
    ST.onScroll = function () { if (!tick) { tick = true; requestAnimationFrame(function () { tick = false; frameAll() }) } };
    ST.onResize = function () { if (ST.lay) ST.lay(); if (ST.layout) ST.layout(); frameAll() };
    window.addEventListener('scroll', ST.onScroll, { passive: true });
    window.addEventListener('resize', ST.onResize);
  }

  /* ===== כניסה ===== */
  function intro(el, k, o) {
    ST.intro = null; ST.introEl = el; o = o || {};
    var acc = /^#[0-9a-f]{6}$/i.test(k.color || '') ? k.color : '';
    if (acc) { root.style.setProperty('--cn-rose', acc); root.style.setProperty('--cn-band', 'color-mix(in srgb,' + acc + ' 82%,#fff)') }
    var cam = ok(k.cam) || '/assets/cine/cam.webp', rev = ok(k.rev) || ok(k.cam) || '/assets/cine/reveal.webp';
    var KX = clamp(num(k.kx, 46), 5, 95) / 100, KY = clamp(num(k.ky, 67.9), 5, 95) / 100;
    var logo = ok(k.logo) || ok(o.logo), seal = ok(k.seal);
    var b1 = k.b1 == null || k.b1 === '' ? 'המכירה\nהסינית\nהגדולה' : k.b1, b2 = k.b2 || '';
    /* באנר במקום הפתיחה המונפשת (k.bv: סרטון או GIF): מוצג בראש הדף, ולחיצה עליו או על הכפתור יורדת למכירה */
    if (ok(k.bv)) {
      var bv = ok(k.bv), gif = /\.gif(\?|$)/i.test(bv), pst = ok(k.bvp);
      /* גרסה חדה (k.bvh) רק במסך רחב ובחיבור רגיל; בטלפון, בחיבור איטי או בחיסכון בנתונים - הסרטון הרגיל */
      if (!gif && ok(k.bvh)) { var cn = navigator.connection || {}, slow = cn.saveData || /(^|-)(2g|3g)$/.test(cn.effectiveType || ''); if (!slow && Math.max(window.innerWidth || 0, (screen && screen.width) || 0) * (window.devicePixelRatio > 1 ? 1.2 : 1) >= 1100 && (window.innerWidth || 0) >= 900) bv = ok(k.bvh); }
      el.className = 'cn-bnr'; el.setAttribute('aria-label', o.title || 'כניסה');
      el.innerHTML = '<div class="cn-bnr-m">' + (gif ? '<img src="' + esc(bv) + '" alt="' + esc(k.alt || '') + '">' : '<video autoplay muted' + (k.bvo ? '' : ' loop') + ' playsinline preload="auto"' + (pst ? ' poster="' + esc(pst) + '"' : '') + ' aria-label="' + esc(k.alt || '') + '"><source src="' + esc(bv) + '" type="video/' + (/\.webm(\?|$)/i.test(bv) ? 'webm' : 'mp4') + '"></video>') + '</div>'
        + '<div class="cn-bnr-b">' + (k.b1 ? '<p class="h">' + br(k.b1) + '</p>' : '') /* בבאנר הכותרת כבר בתוך הסרטון: מוצגת רק אם הוגדרה */ + (b2 ? '<p class="s">' + br(b2) + '</p>' : '') + '<button type="button" class="cn-bnr-go">' + esc(k.rt || 'כניסה למכירה') + '</button></div>';
      var go = function () { var y = el.getBoundingClientRect().top + window.scrollY + el.offsetHeight; try { window.scrollTo({ top: y, behavior: 'smooth' }) } catch (e) { window.scrollTo(0, y) } };
      el.querySelector('.cn-bnr-go').onclick = go; el.querySelector('.cn-bnr-m').onclick = go;
      /* צורת הבאנר לפי הסרטון עצמו (לא חותכים את התמונה). במסך נמוך - הבאנר צר יותר ובמרכז, כדי שכל התמונה תיראה */
      var bm = el.querySelector('.cn-bnr-m'), fit = function (w, h) { if (!w || !h) return; var ar = w / h; bm.style.aspectRatio = w + '/' + h; var b0 = el.querySelector('.cn-bnr-bg'); if (b0) b0.style.height = 'min(78vh, ' + (100 / ar).toFixed(3) + 'vw)'; bm.style.maxWidth = 'calc(78vh * ' + ar.toFixed(4) + ')'; bm.style.marginInline = 'auto'; };
      if (pst) { var bg = document.createElement('div'); bg.className = 'cn-bnr-bg'; bg.setAttribute('aria-hidden', 'true'); bg.style.backgroundImage = 'url("' + pst.replace(/"/g, '') + '")'; el.insertBefore(bg, el.firstChild); /* רקע מטושטש בצדדים כשהבאנר צר מהמסך */
        bm.style.backgroundImage = 'url("' + pst.replace(/"/g, '') + '")'; bm.style.backgroundSize = 'cover'; bm.style.backgroundPosition = 'center'; var pi = new Image(); pi.onload = function () { fit(pi.naturalWidth, pi.naturalHeight); }; pi.src = pst; }
      var vd = el.querySelector('video'); if (vd) { vd.addEventListener('loadedmetadata', function () { fit(vd.videoWidth, vd.videoHeight); }); vd.muted = true;
        var vplay = function () { try { vd.currentTime = 0 } catch (e) {} var pl = vd.play(); if (pl && pl.catch) pl.catch(function () {}); };
        /* כשהלוגו המסתובב עוד מוצג (תצוגת הטעינה): הסרטון רק נטען, הלוגו מחכה שיהיה מוכן (__bnrReady, עד 6 שניות),
           והסרטון מתחיל מההתחלה ברגע שהלוגו נעלם (__bnrPlay נקרא מ-__lglGo). כך לא מפספסים את תחילת הסרטון */
        var lgl = document.getElementById('lgl');
        if (lgl && !lgl.classList.contains('op') && window.__lglGo) { vd.removeAttribute('autoplay'); vd.autoplay = false; try { vd.pause() } catch (e) {}
          window.__bnrReady = new Promise(function (r) { if (vd.readyState >= 4) return r(); vd.addEventListener('canplaythrough', function () { r() }, { once: true }); vd.addEventListener('error', function () { r() }, { once: true }); });
          window.__bnrPlay = function () { window.__bnrPlay = null; vplay() };
        } else vplay(); }
      ST.introEl = el; bind(); frameAll(); return;
    }
    el.className = 'cn-intro'; el.setAttribute('aria-label', o.title || 'כניסה');
    el.innerHTML = '<div class="cn-stage">'
      + '<div class="cn-cam"><img class="cn-cam-img" alt="' + esc(k.alt || '') + '" src="' + esc(cam) + '">'
      + (seal ? '<img class="cn-seal" alt="" src="' + esc(seal) + '">' : '')
      + (k.sparks ? '<div class="cn-sparks" aria-hidden="true">' + SPARKS.map(function (a) { return '<i style="left:' + a[0] + '%;top:' + a[1] + '%;--s:' + a[2] + 'px;--d:' + a[3] + 's"></i>' }).join('') + '</div>' : '')
      + KEYSVG + '<div class="cn-burst" aria-hidden="true"></div><button type="button" class="cn-lock" aria-label="פתיחת המנעול"></button></div>'
      + '<div class="cn-band"><p class="h">' + br(b1) + '</p>' + (b2 ? '<p class="s">' + br(b2) + '</p>' : '') + '</div>'
      + '<div class="cn-title">' + (logo ? '<h1><img alt="' + esc(o.title || '') + '" src="' + esc(logo) + '"></h1>' : '<h1 class="tx">' + esc(o.title || '') + '</h1>') + (k.sub ? '<p>' + br(k.sub) + '</p>' : '') + '</div>'
      + '<div class="cn-bar t"></div><div class="cn-bar b"></div>'
      + '<div class="cn-hint"><svg viewBox="0 0 100 100" aria-hidden="true"><g transform="rotate(-40 50 50)" fill="currentColor"><circle cx="24" cy="50" r="13" fill="none" stroke="currentColor" stroke-width="11"/><rect x="34" y="45" width="60" height="10" rx="2"/><rect x="68" y="53" width="9" height="17" rx="1.5"/><rect x="82" y="53" width="9" height="12" rx="1.5"/></g></svg><span>' + esc(k.hint || 'לחצו על המנעול או גללו למטה') + '</span></div>'
      + '<div class="cn-reveal"><img class="cn-reveal-img" alt="" src="' + esc(rev) + '"><div class="cn-reveal-in"><p class="cn-reveal-t">' + esc(k.rt || 'השערים פתוחים') + '</p>' + ((k.rs == null ? 'האוצרות מחכים רק לכם!' : k.rs) ? '<p class="cn-reveal-s">' + esc(k.rs == null ? 'האוצרות מחכים רק לכם!' : k.rs) + '</p>' : '') + '</div></div>'
      + '<button type="button" class="cn-skip">דילוג על הפתיחה</button></div>';
    root.classList.add('cn', 'cni');
    var $ = function (s) { return el.querySelector(s) };
    var stage = $('.cn-stage'), camEl = $('.cn-cam'), img = $('.cn-cam-img'), key = $('.cn-key'), burst = $('.cn-burst'), reveal = $('.cn-reveal'), revealIn = $('.cn-reveal-in');
    /* גוזר שוליים שקופים מהלוגו (אם השרת מאפשר קריאת התמונה), כדי שהלוגו יישב מיד מתחת לתפריט. אחרת: הזזה ידנית cfg.cine.lt */
    (function () {
      var im = $('.cn-title h1 img'), tt = $('.cn-title'); if (!im || !tt) return;
      if (num(k.lt, 0)) tt.style.marginTop = num(k.lt, 0) + 'px';
      /* חיתוך שנמדד בכניסה קודמת נשמר בדפדפן ומוחל מיד, בלי לחכות לטעינת התמונה */
      var KEY = 'cn-trim:' + im.src, ap = function (a) { im.style.marginTop = a[0]; im.style.marginBottom = a[1]; tt.style.marginTop = '0px'; tt.dataset.trim = '1' };
      try { var sv = JSON.parse(localStorage.getItem(KEY) || 'null'); if (sv && sv.length === 2) ap(sv) } catch (e) {}
      var t = new Image(); t.crossOrigin = 'anonymous';
      t.onload = function () { try {
        var W = 300, H = Math.max(1, Math.round(W * t.naturalHeight / t.naturalWidth)), c = document.createElement('canvas'); c.width = W; c.height = H;
        var g = c.getContext('2d'); g.drawImage(t, 0, 0, W, H); var d = g.getImageData(0, 0, W, H).data, top = H, bot = -1, lf = W, rt = -1;
        for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 24) { if (y < top) top = y; if (y > bot) bot = y; if (x < lf) lf = x; if (x > rt) rt = x }
        if (bot < 0 || top > H * .9) return; var a = [(-top / W * 100) + '%', (-(H - 1 - bot) / W * 100) + '%'];
        ap(a); try { localStorage.setItem(KEY, JSON.stringify(a)) } catch (e) {}
      } catch (e) {} };
      t.src = im.src;
    })();
    var bT = $('.cn-bar.t'), bB = $('.cn-bar.b'), title = $('.cn-title'), band = $('.cn-band'), hint = $('.cn-hint'), sparks = $('.cn-sparks'), sealEl = $('.cn-seal');
    var AR = 2000 / 1396, geo = {}, introP = -1;
    $('.cn-skip').onclick = function () { window.scrollTo(0, el.offsetHeight) };
    /* לחיצה על המנעול (או על ההנחיה): כל הפתיחה מתנגנת לבד, בערך 3 שניות - המפתח נכנס ומסתובב, הכספת נפתחת, "השערים פתוחים", ומעבר למכירה */
    var lockBtn = $('.cn-lock'), auto = 0;
    function autoPlay() {
      if (auto) return; var top0 = el.getBoundingClientRect().top + window.scrollY, total = el.offsetHeight - innerHeight; if (total <= 0) return;
      var p0 = clamp((window.scrollY - top0) / total, 0, 1), id = ++auto, t0 = 0, stop = function () { auto = 0; ['wheel', 'touchstart', 'keydown'].forEach(function (n) { removeEventListener(n, stop) }) };
      /* ציר זמן לפי שלבים, כדי שהמפתח ייראה נכנס ומסתובב: [עד מיקום בפתיחה, משך במילישניות] */
      var SEG = [[.30, 800], [.50, 750], [.52, 120], [.64, 650], [.93, 750], [.93, 650]], segs = [], at = 0, from = p0;
      SEG.forEach(function (sg, k) { var a = k ? SEG[k - 1][0] : 0; if (sg[0] < from || (sg[0] === from && sg[0] > a)) return; var d = sg[0] > a ? sg[1] * (sg[0] - Math.max(from, a)) / (sg[0] - a) : sg[1]; segs.push({ a: from, b: sg[0], t0: at, t1: at + d }); at += d; from = sg[0] });
      ['wheel', 'touchstart', 'keydown'].forEach(function (n) { addEventListener(n, stop, { passive: true }) });
      var to = function (y) { try { window.scrollTo({ top: y, behavior: 'instant' }) } catch (e) { window.scrollTo(0, y) } };
      (function step(now) { if (auto !== id) return; if (!t0) t0 = now; var d = now - t0, s = null;
        for (var i = 0; i < segs.length; i++) if (d < segs[i].t1) { s = segs[i]; break }
        if (!s) { to(top0 + el.offsetHeight); stop(); return }
        var u = (d - s.t0) / (s.t1 - s.t0), e2 = u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; to(top0 + (s.a + (s.b - s.a) * e2) * total);
        requestAnimationFrame(step) })(performance.now());
    }
    lockBtn.onclick = autoPlay; hint.style.cursor = 'pointer'; hint.onclick = autoPlay;
    function layoutCam() {
      var vw = stage.clientWidth, vh = stage.clientHeight, w, h;
      if (vw / vh > AR) { w = vw; h = vw / AR } else { h = vh; w = vh * AR }
      var left = (vw - w) / 2, lockScreen = left + w * KX;
      if (vw < 760) left += vw * .5 - lockScreen;
      left = clamp(left, vw - w, 0);
      geo = { vw: vw, vh: vh, w: w, h: h, left: left, top: (vh - h) / 2 };
      camEl.style.width = w + 'px'; camEl.style.height = h + 'px';
      var ks = w * .036; key.style.left = (w * KX - ks / 2) + 'px'; key.style.top = (h * KY - ks * .26) + 'px'; key.style.height = ks + 'px';
      burst.style.left = (w * KX - w * .07) + 'px'; burst.style.top = (h * KY - w * .07) + 'px';
      var lb = w * .09; lockBtn.style.width = lockBtn.style.height = lb + 'px'; lockBtn.style.left = (w * KX - lb / 2) + 'px'; lockBtn.style.top = (h * KY - lb / 2) + 'px';
    }
    function update() {
      var total = el.offsetHeight - innerHeight; if (total <= 0) return;
      var p = clamp(-el.getBoundingClientRect().top / total, 0, 1);
      if (p === introP) return; introP = p; var g = geo, loaded = el.classList.contains('cn-loaded');
      var bars = 1 - ease(clamp(p / .1, 0, 1));
      bT.style.transform = 'translateY(' + (-100 * (1 - bars)) + '%)'; bB.style.transform = 'translateY(' + (100 * (1 - bars)) + '%)';
      var fade = 1 - clamp((p - .02) / .12, 0, 1);
      title.style.opacity = loaded ? fade : ''; title.style.transform = 'translateY(' + (-60 * (1 - fade)) + 'px)';
      band.style.transform = loaded ? 'translateY(' + (110 * (1 - fade)) + '%)' : '';
      hint.style.opacity = 1 - clamp(p / .04, 0, 1);
      var e = ease(clamp((p - .05) / .5, 0, 1)), S = g.vw < 760 ? 4.2 : 5.2, s = 1 + e * (S - 1);
      var Lx = g.w * KX, Ly = g.h * KY, sx = g.left + Lx, sy = g.top + Ly, tx = (g.vw / 2 - sx) * e, ty = (g.vh * .47 - sy) * e;
      camEl.style.transformOrigin = Lx + 'px ' + Ly + 'px';
      camEl.style.transform = 'translate3d(' + (g.left + tx) + 'px,' + (g.top + ty) + 'px,0) scale(' + s + ')';
      if (sparks) sparks.style.opacity = 1 - clamp((e - .25) / .3, 0, 1);
      if (sealEl) sealEl.style.transform = 'rotate(' + (p * 540) + 'deg)';
      var kin = clamp((p - .30) / .2, 0, 1), kturn = ease(clamp((p - .52) / .1, 0, 1));
      key.style.opacity = kin > 0 ? Math.min(1, kin * 1.6) : 0;
      key.style.transform = 'translateY(' + ((1 - ease(kin)) * -40) + '%) scale(' + (1 + (1 - ease(kin)) * 2.4) + ') rotate(' + (kturn * 90) + 'deg)';
      var bb = clamp((p - .6) / .08, 0, 1);
      burst.style.opacity = bb > 0 && bb < 1 ? Math.sin(bb * Math.PI) : 0; burst.style.transform = 'scale(' + (.4 + bb * 1.8) + ')';
      var r = clamp((p - .64) / .26, 0, 1), re = r * r;
      if (r <= 0) { reveal.style.visibility = 'hidden' }
      else {
        reveal.style.visibility = 'visible';
        if (r >= 1) { reveal.classList.add('full') }
        else {
          reveal.classList.remove('full');
          var base = Math.max(g.vw, g.vh), mw = 8 + re * base * 9, mh = mw * 1.4, cx = g.vw / 2, cy = g.vh * .47;
          var pos = (cx - mw / 2) + 'px ' + (cy - mh * (55 / 140)) + 'px', size = mw + 'px ' + mh + 'px';
          reveal.style.webkitMaskSize = size; reveal.style.maskSize = size; reveal.style.webkitMaskPosition = pos; reveal.style.maskPosition = pos;
        }
        revealIn.style.opacity = clamp((r - .45) / .35, 0, 1);
        revealIn.style.transform = 'scale(' + (1.08 - .08 * clamp((r - .3) / .7, 0, 1)) + ')';
      }
    }
    ST.intro = update;
    ST.lay = function () { layoutCam(); introP = -1; update() };
    var go = function () {
      if (img.naturalWidth && img.naturalHeight) AR = img.naturalWidth / img.naturalHeight;
      el.classList.add('cn-loaded'); layoutCam(); introP = -1; update(); setTimeout(function () { introP = -1; update() }, 60)
    };
    layoutCam(); update();
    if (img.complete && img.naturalWidth) go(); else { img.addEventListener('load', go); img.addEventListener('error', function () { el.classList.add('cn-loaded') }) }
    bind();
  }

  /* ===== סרגל עליון ===== */
  /* m.more: פריט משני (חצי קופה, מוקדים, תקנון) שמופיע רק בתפריט הנוסף (סמל שלושת הקווים), לא בשורת התפריט */
  function mItems(L, inDrop) { return (L || []).filter(function (m) { return inDrop || !m.more }).map(function (m) { var c = inDrop && !m.more ? ' class="cn-mm"' : ''; return m.pop ? '<button type="button" class="cn-mi' + (c ? ' cn-mm' : '') + '" data-ogpop>' + esc(m.t) + '</button>' : '<a' + c + ' href="' + (m.href ? esc(m.href) + (m.same ? '' : '" target="_blank" rel="noopener') : '#' + esc(m.id)) + '">' + esc(m.t) + '</a>' }).join('') }
  function top(k, o) {
    var old = document.getElementById('cntop'); if (old) old.remove();
    o = o || {};
    var t = document.createElement('header'); t.id = 'cntop'; t.className = 'cn-top' + (ST.introEl ? '' : ' nointro solid');
    t.innerHTML = '<a class="cn-brand" href="#" aria-label="' + esc(o.title || '') + '">' + (ok(o.logo) ? '<img class="cn-blogo" alt="' + esc(o.title || '') + '" src="' + esc(ok(o.logo)) + '">' : esc(o.title || '')) + '</a><nav class="cn-menu" id="cnmenu1" aria-label="ניווט ראשי">' + mItems(o.menu) + '</nav>' + ((o.menu || []).length ? '<button type="button" class="cn-burger" aria-expanded="false" aria-controls="cnmenu2" aria-label="תפריט"><span></span><span></span><span></span></button><nav class="cn-drop" id="cnmenu2" aria-label="תפריט" hidden>' + mItems(o.menu, 1) + '</nav>' : '')
      + (o.qv ? '<button type="button" class="cn-qvb" aria-label="מעבר לתצוגה מהירה של כל המוצרים" title="תצוגה מהירה של כל המוצרים"><svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2" y="2" width="7" height="7"/><rect x="11" y="2" width="7" height="7"/><rect x="2" y="11" width="7" height="7"/><rect x="11" y="11" width="7" height="7"/></svg><span>תצוגה מהירה</span></button>' : '')
      + (o.box ? '<button type="button" class="cn-box" aria-label="פתיחת האוצר שלי, הסל שלי"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 14v-2a6 6 0 0 1 6-6h10a6 6 0 0 1 6 6v2"/><rect x="4" y="14" width="24" height="13"/><path d="M4 18h24"/><rect x="14" y="16" width="4" height="5"/></svg><span class="lb">' + esc(o.boxT || 'האוצר שלי') + '</span><span class="cnt">0</span></button>' : '');
    if ((o.menu || []).some(function (m) { return m.more })) t.classList.add('cn-hasmore');
    document.body.appendChild(t); ST.topEl = t; root.classList.add('cn');
    var bg = t.querySelector('.cn-burger'), dr = t.querySelector('.cn-drop'), drOpen = function (v) { if (!bg) return; bg.setAttribute('aria-expanded', String(v)); dr.hidden = !v; };
    /* כשהתפריט לא נכנס בשורה אחת - עוברים לכפתור תפריט גם במחשב */
    var mn = t.querySelector('.cn-menu'), fitM = function () { if (!mn || !bg) return; t.classList.remove('cn-ov'); if (getComputedStyle(mn).display !== 'none' && mn.scrollWidth > mn.clientWidth + 2) t.classList.add('cn-ov'); };
    setTimeout(fitM, 0); window.addEventListener('resize', fitM); if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitM);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && dr && !dr.hidden) { drOpen(false); bg.focus() } });
    document.addEventListener('click', function (e) { if (dr && !dr.hidden && !t.contains(e.target)) drOpen(false) });
    t.addEventListener('click', function (e) {
      if (e.target.closest('.cn-burger')) { drOpen(dr.hidden); if (!dr.hidden) { var f = dr.querySelector('a,button'); if (f) f.focus() } return }
      if (e.target.closest('.cn-drop a, .cn-drop button')) drOpen(false);
      var a = e.target.closest('a[href^="#"]'); if (a) {
        e.preventDefault(); var id = a.getAttribute('href').slice(1), x = id && document.getElementById(id);
        var y = x ? x.getBoundingClientRect().top + window.scrollY - 70 : 0; window.scrollTo({ top: y, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); return
      }
      if (e.target.closest('.cn-qvb')) { var vb = document.querySelector('#cntools [data-vw="1"]'), gr = document.querySelector('.cn-hall'); if (vb) vb.click(); if (gr) window.scrollTo({ top: gr.getBoundingClientRect().top + window.scrollY - 150 }); return }
      if (e.target.closest('.cn-box') && o.onBox) o.onBox()
    });
    ST.topUp = function () {
      var y = window.scrollY, iel = ST.introEl, ih = iel ? iel.offsetHeight : 0;
      if (!iel) return;
      /* מצב באנר: הסרגל תמיד מלא, והבאנר מתחיל מתחתיו (לא מוסתר מאחוריו) */
      if (iel.classList.contains('cn-bnr')) { t.classList.add('solid'); t.classList.remove('hide'); var th = t.offsetHeight; if (th && iel.style.paddingTop !== th + 'px') { iel.style.paddingTop = th + 'px'; var bb = iel.querySelector('.cn-bnr-bg'); if (bb) bb.style.top = th + 'px'; } return; }
      t.classList.toggle('solid', y > ih - 90); t.classList.toggle('hide', y > 200 && y < ih - 120);
    };
    ST.topUp(); bind();
  }

  /* ===== אולמות וגריד ===== */
  function spanBase(r, n) { if (n === 1) return 4; if (n === 2) return r ? 3 : 6; return [6, 6, 6, 4, 3][Math.min(r, 4)] }
  /* שורת אולם: "60=היכל המלכות" (מחיר אחד) או "50-60=היכל המלכות" (טווח מחירים באותו אולם) */
  function parseHalls(s) { var m = []; String(s || '').split('\n').forEach(function (l) { var i = l.indexOf('='); if (i < 1) return; var key = l.slice(0, i).trim(), nm = l.slice(i + 1).trim().slice(0, 40), q = key.split('-'), lo = parseFloat(q[0]), hi = q.length > 1 ? parseFloat(q[1]) : lo; if (nm && isFinite(lo) && isFinite(hi)) m.push({ lo: Math.min(lo, hi), hi: Math.max(lo, hi), nm: nm }) }); return m }
  function halls(P, arts, k, o) {
    o = o || {}; var defs = parseHalls(k.halls), unit = esc(k.unit || 'מוצרים'), G = {}, order = [], pt = o.priceT || 'כרטיס ב־', nf = function (v) { return o.nis ? o.nis(v) : v };
    P.forEach(function (p, i) {
      var pr = +p.price || 0, d = null; defs.forEach(function (x) { if (!d && pr >= x.lo && pr <= x.hi) d = x });
      var key = d ? 'd' + d.lo + '-' + d.hi : 'p' + pr;
      if (!G[key]) { G[key] = { nm: d ? d.nm : '', min: pr, max: pr, items: [] }; order.push(key) }
      var g = G[key]; g.min = Math.min(g.min, pr); g.max = Math.max(g.max, pr); g.items.push({ p: p, h: arts[i] });
    });
    order.sort(function (a, b) { return G[b].max - G[a].max });
    var n = order.length, h = ''; ST._pi = 0;
    order.forEach(function (key, r) {
      var g = G[key], list = g.items, base = spanBase(r, n), plab = g.min === g.max ? pt + nf(g.min) : pt + nf(g.min) + ' עד ' + nf(g.max), nm = g.nm || plab;
      h += '<section class="cn-hall' + (base <= 4 && list.length >= 8 ? ' cn-even' : '') + '" id="cnh-' + r + '" data-nm="' + esc(nm) + '" data-ct="' + list.length + '" aria-label="' + esc(nm) + '"><div class="cn-hh"><h3>' + esc(nm) + '</h3><p>' + (nm === plab ? '' : esc(plab) + ' ') + '<span>' + (list.length === 1 && unit === 'מוצרים' ? 'מוצר אחד' : list.length + ' ' + unit) + '</span></p></div><div class="cn-grid">';
      list.forEach(function (it, i) {
        var s = base, z = it.p.size;
        if (z === 'screen' || z === 'full') s = 12; else if (z === 'wide') s = Math.min(12, base * 2); else if (r === 0 && i === 0 && list.length > 1 && n > 1) s = 12;
        var mb = s >= 8 ? 6 : s >= 3 ? 3 : 2, noimg = !/<img /.test(it.h);
        var q = (it.p.num + ' ' + it.p.name).toLowerCase().replace(/["'״׳]/g, '');
        h += it.h.replace(/^<article /, '<article data-span="' + s + ',' + mb + '" data-sz="' + (z ? 1 : '') + '" data-s="' + esc(q) + '" ').replace('class="prod', 'class="prod' + (noimg ? ' noimg' : '')).replace(/ loading="lazy"/g, ' decoding="async"').replace(/<img src="([^"]*\/assets\/auction\/[\w-]+\/\d+)\.webp"/, function (m, u) { return '<img src="' + u + '.s.webp" onerror="this.onerror=null;this.src=this.src.replace(\'.s.webp\',\'.webp\')"' + (ST._pi++ >= 12 ? ' fetchpriority="low"' : '') });
      });
      h += '</div></section>';
    });
    return h;
  }

  /* שורת "הכי מבוקשים": עותקים של כרטיסי המוצרים (מהאולמות) באולם ראשון. נבנית מחדש בכל ציור של הקטלוג */
  function topHall(grid) {
    var ids = ST.topIds || [], old = grid.querySelector('.cn-tophall'); if (old) old.remove(); if (ids.length < 3) return;
    var s = document.createElement('section'); s.className = 'cn-hall cn-tophall'; s.id = 'cnh-top'; s.dataset.nm = ST.topT || 'הכי מבוקשים'; s.setAttribute('aria-label', s.dataset.nm);
    /* שורה אחת שנעה לאט (נעצרת במעבר עכבר או בפוקוס). הכרטיסים מוכפלים פעמיים כדי שהתנועה תהיה רציפה; העותק השני מוסתר מקוראי מסך */
    s.innerHTML = '<div class="cn-hh"><h3>' + esc(s.dataset.nm) + '</h3></div><div class="cn-tmq"><div class="cn-grid cn-ttrack"></div></div>'; var g = s.querySelector('.cn-ttrack');
    ids.forEach(function (id) {
      var c = grid.querySelector('.cn-hall:not(.cn-tophall) .prod[data-pid="' + id + '"]'); if (!c) return; var x = c.cloneNode(true);
      x.dataset.span = '3,3'; x.dataset.sz = '1'; x.dataset.top = '1'; x.removeAttribute('id'); x.classList.remove('in'); x.style.gridColumn = ''; x.style.gridRowEnd = '';
      [].forEach.call(x.querySelectorAll('[id]'), function (e) { e.removeAttribute('id') }); [].forEach.call(x.querySelectorAll('label[for]'), function (e) { e.removeAttribute('for') });
      g.appendChild(x);
    });
    var n = g.children.length; s.dataset.ct = n; if (n < 3) return;
    [].slice.call(g.children).forEach(function (c) { var d = c.cloneNode(true); d.setAttribute('aria-hidden', 'true'); d.dataset.dup = '1'; [].forEach.call(d.querySelectorAll('button,a,input'), function (e) { e.tabIndex = -1 }); g.appendChild(d) });
    g.style.setProperty('--mqd', Math.max(30, n * 7) + 's'); grid.insertBefore(s, grid.firstChild);
  }
  function setTop(ids, t) { ST.topIds = (ids || []).map(String); ST.topT = t; if (ST.grid && ST.k) after(ST.grid, ST.k, ST.o) }
  function after(grid, k, o) {
    o = o || {}; ST.grid = grid; ST.k = k; ST.o = o; topHall(grid); var sec = grid.parentNode, tools = document.getElementById('cntools');
    if (!tools) { tools = document.createElement('div'); tools.id = 'cntools'; tools.className = 'cn-tools'; sec.insertBefore(tools, grid) }
    var hs = [].slice.call(grid.querySelectorAll('.cn-hall'));
    var old = tools.querySelector('input'), q = old ? old.value : '';
    /* תצוגה מהירה: רשת אחידה וצפופה של כרטיסים קטנים במקום פריסת הגלריה. הבחירה נשמרת אצל הגולש. אפשר לעבור אליה גם מהכפתור בכותרת העליונה */
    var qv = false; try { qv = sessionStorage.getItem('cn-qv') === '1' } catch (e) {} /* כל כניסה חדשה מתחילה בגלריה; הבחירה בתצוגה מהירה נשמרת רק עד סגירת הדפדפן */ root.classList.toggle('cnq', qv);
    tools.innerHTML = '<div class="cn-vw" role="group" aria-label="סוג תצוגה"><button type="button" data-vw="0" aria-pressed="' + !qv + '">גלריה</button><button type="button" data-vw="1" aria-pressed="' + qv + '">תצוגה מהירה</button></div>'
      + '<label class="cn-search"><span class="sr" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">חיפוש</span><input type="search" placeholder="' + esc(k.ph || 'חפשו לפי שם או לפי המספר') + '" autocomplete="off" value="' + esc(q) + '"></label>'
      + '<nav class="cn-nav" aria-label="אולמות">' + hs.map(function (x) { return '<a href="#' + x.id + '">' + '<bdi>' + esc(x.dataset.nm) + '</bdi></a>' }).join('') + '</nav>';
    var emp = document.getElementById('cnempty');
    if (!emp) { emp = document.createElement('p'); emp.id = 'cnempty'; emp.className = 'cn-empty'; emp.hidden = true; emp.textContent = 'לא מצאנו מוצר כזה. נסו מילה אחרת או את המספר.'; sec.appendChild(emp) }
    var cards = [].slice.call(grid.querySelectorAll('.prod'));
    function layout() {
      var mobile = innerWidth <= 760, cols = mobile ? 6 : 12;
      if (root.classList.contains('cnq')) { cards.forEach(function (c) { c.style.gridColumn = ''; c.style.gridRowEnd = '' }); return }
      [].forEach.call(grid.querySelectorAll('.cn-grid:not(.cn-ttrack)'), function (g) {
        var gw = g.clientWidth; if (!gw) return; var even = !!g.closest('.cn-even'); var gap = parseFloat(getComputedStyle(g).columnGap) || 0, colW = (gw - gap * (cols - 1)) / cols;
        /* סידור בשורות: שני מוצרים רחבים ברצף חולקים שורה, ושורה חלקית עם כמה מוצרים מתרחבת למלוא הרוחב (בלי חורים שמושכים מוצרים ממקומם) */
        var vis = [].filter.call(g.children, function (c) { return !c.hidden }), SP = vis.map(function (c) { var sp = (c.dataset.span || '3,3').split(','); return Math.min(cols, +sp[mobile ? 1 : 0] || 3) });
        var ST0 = {}, row = [], fill = 0, flush = function () { if (row.length > 1 && fill < cols) { var add = cols - fill, k = 0; while (add > 0) { SP[row[k % row.length]]++; add--; k++ } } else if (row.length === 1 && fill < cols) ST0[row[0]] = Math.floor((cols - fill) / 2) + 1; row = []; fill = 0 };
        g.style.gridAutoFlow = 'row';
        SP.forEach(function (sp, i) {
          if (row.length === 1 && fill + sp > cols && sp === SP[row[0]] && sp * 2 > cols && sp < cols) { SP[row[0]] = SP[i] = cols / 2; row.push(i); fill = cols; flush(); return }
          if (fill + sp > cols) flush();
          row.push(i); fill += sp; if (fill >= cols) flush();
        });
        flush();
        vis.forEach(function (c, i) {
          var span = SP[i];
          c.style.gridColumn = (ST0[i] ? ST0[i] + ' / ' : '') + 'span ' + span; if (even) { c.style.gridRowEnd = 'auto'; return }
          var w = colW * span + gap * (span - 1), ar = parseFloat(c.style.getPropertyValue('--ar')) || 4 / 3, bd = c.querySelector('.bd');
          c.style.gridRowEnd = 'span ' + Math.ceil((w / ar + (bd ? bd.offsetHeight : 90) + (mobile ? 14 : 22)) / 8);
        });
      });
    }
    var lt = 0, relay = function () { cancelAnimationFrame(lt); lt = requestAnimationFrame(layout) };
    ST.layout = layout;
    cards.forEach(function (c) {
      var im = c.querySelector('.im img'); if (!im) return;
      var set = function () {
        if (im.naturalWidth && im.naturalHeight) {
          var ar = im.naturalWidth / im.naturalHeight; c.style.setProperty('--ar', ar.toFixed(4));
          /* תמונה רחבה (כמו כפולת עמודים) מקבלת יותר רוחב, אלא אם נקבע לה גודל בניהול */
          if (!c.dataset.sz && ar >= 1.9 && !c.dataset.wd) { var sp = (c.dataset.span || '3,3').split(','), b = +sp[0] || 3; c.dataset.wd = 1; c.dataset.span = (ar >= 2.6 ? 12 : Math.min(12, Math.max(8, b * 2))) + ',6' }
          relay();
        }
      };
      if (im.complete) set(); else im.addEventListener('load', set);
    });
    if (ST.io) ST.io.disconnect();
    if ('IntersectionObserver' in window) {
      ST.io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); ST.io.unobserve(e.target) } }) }, { rootMargin: '0px 0px 160px 0px' });
      cards.forEach(function (c) { ST.io.observe(c) }); setTimeout(function () { cards.forEach(function (c) { c.classList.add('in') }) }, 2500);
    } else cards.forEach(function (c) { c.classList.add('in') });
    var inp = tools.querySelector('input');
    var filt = function () {
      var v = inp.value.trim().toLowerCase().replace(/["'״׳]/g, ''), any = false;
      cards.forEach(function (c) { var hit = !v || (c.dataset.s || '').indexOf(v) >= 0; c.hidden = !hit; if (hit) { any = true; c.classList.add('in') } });
      hs.forEach(function (h) { h.hidden = (v && h.classList.contains('cn-tophall')) || !h.querySelector('.prod:not([hidden])') }); emp.hidden = any; layout();
    };
    inp.addEventListener('input', filt); if (q) filt();
    tools.querySelector('.cn-vw').addEventListener('click', function (e) {
      var b = e.target.closest('[data-vw]'); if (!b) return; var on = b.dataset.vw === '1'; if (on === root.classList.contains('cnq')) return;
      root.classList.toggle('cnq', on); try { sessionStorage.setItem('cn-qv', on ? '1' : '0') } catch (e2) {}
      [].forEach.call(tools.querySelectorAll('[data-vw]'), function (x) { x.setAttribute('aria-pressed', String(x.dataset.vw === (on ? '1' : '0'))) });
      cards.forEach(function (c) { c.classList.add('in') }); layout();
      var y = grid.getBoundingClientRect().top + window.scrollY - 170; if (window.scrollY > y) window.scrollTo({ top: y });
    });
    tools.querySelector('.cn-nav').addEventListener('click', function (e) {
      var a = e.target.closest('a'); if (!a) return; e.preventDefault(); var x = document.getElementById(a.getAttribute('href').slice(1)); if (!x) return;
      window.scrollTo({ top: x.getBoundingClientRect().top + window.scrollY - 130, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' })
    });
    ST.navUp = function () {
      var cur = null; hs.forEach(function (h) { if (!h.hidden && h.getBoundingClientRect().top < innerHeight * .4) cur = h.id });
      [].forEach.call(tools.querySelectorAll('.cn-nav a'), function (a) { a.classList.toggle('cur', a.getAttribute('href') === '#' + cur) });
    };
    root.classList.add('cnp'); layout(); relay(); bind(); if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
    setTimeout(layout, 400); ST.navUp();
  }

  function sync(qty) { [].forEach.call(document.querySelectorAll('.cn-grid .prod'), function (c) { var n = qty[c.dataset.pid] || 0; c.classList.toggle('inbox', n > 0); if (c.dataset.top) { var i = c.querySelector('.qty input'); if (i) i.value = n } }) }
  function count(n) { var b = document.querySelector('.cn-box'); if (!b) return; var c = b.querySelector('.cnt'); if (c.textContent !== String(n)) { c.textContent = n; b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump') } }
  function stop() {
    if (ST.onScroll) { window.removeEventListener('scroll', ST.onScroll); window.removeEventListener('resize', ST.onResize) }
    ST.bound = false; ST.intro = ST.topUp = ST.navUp = ST.lay = ST.layout = ST.grid = ST.k = null; ST.introEl = null;
    if (ST.io) { ST.io.disconnect(); ST.io = null }
    ['cntop', 'cntools', 'cnempty'].forEach(function (i) { var e = document.getElementById(i); if (e) e.remove() });
    root.classList.remove('cn', 'cni', 'cnp', 'cnq'); root.style.removeProperty('--cn-rose'); root.style.removeProperty('--cn-band');
  }
  window.MLCine = { intro: intro, top: top, halls: halls, after: after, sync: sync, count: count, stop: stop, setTop: setTop };
})();
