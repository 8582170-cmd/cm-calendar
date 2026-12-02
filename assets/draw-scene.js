/* הגרלה בתוך ויטרינת האוצר מהתמונה של המכירה (assets/cine/cam.webp): הכרטיסים מתערבבים שלוש פעמים בתוך הזכוכית,
   מפתח נכנס למנעול ופותח אותו, המנעול נופל, הזכוכית נפתחת, יד נכנסת ושולפת כרטיס שמתהפך ומראה את המספר.
   הגיאומטריה (מיקום הוויטרינה והמנעול) נמדדה לפי התמונה הרגילה, לכן הסצנה פעילה רק כשהתמונה היא ברירת המחדל.
   MLDrawScene.play(host, {product, logo, scene, pool, n, ms, elapsed}) -> {el, flip(serial, done), stop()}   (אותו ממשק כמו MLDrawBox) */
(function () {
  'use strict';
  var W = 900, H = 628;
  /* מדידות בתמונה (בקואורדינטות 900x628): חזית הוויטרינה, פסי המסגרת והמנעול */
  var IX0 = 262, IX1 = 566, CEIL = 338, LK = { x: 392, y: 364, w: 50, h: 98 }, KH = { x: 411, y: 436 };
  function supported() { return !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) && !!document.createElement('canvas').getContext; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function sample(arr, k) { var a = arr.slice(), n = a.length; for (var i = 0; i < Math.min(k, n); i++) { var j = i + Math.floor(Math.random() * (n - i)), t = a[i]; a[i] = a[j]; a[j] = t; } return a.slice(0, Math.min(k, n)); }
  function rr(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
  function cl(t) { return Math.max(0, Math.min(1, t)); }
  function ease(t) { t = cl(t); return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function fit(x, s, w) { if (x.measureText(s).width <= w) return s; while (s.length > 1 && x.measureText(s + '…').width > w) s = s.slice(0, -1); return s + '…'; }
  function rail(x) { return 467 + (x - 250) * (23 / 322); }
  function topRail(x) { return 307 - (x - 250) * (22 / 322); }

  function play(host, o) {
    if (window.MLDrawFX) MLDrawFX.css();
    o = o || {}; var ms = Math.max(8000, o.ms || 26000), t0 = Date.now() - Math.max(0, o.elapsed || 0), cw = 40, ch = 56, cap = window.innerWidth < 640 ? 56 : 90;
    var el = document.createElement('div'); el.className = 'dfx' + (host !== document.body ? ' in' : ''); el.setAttribute('role', 'status'); el.style.background = '#2b2118'; el.style.gap = '8px';
    el.innerHTML = '<div class="dp" style="color:#fff3d6;text-shadow:0 1px 8px rgb(0 0 0 / .6)">' + esc(o.product || '') + '</div><div class="dn" id="dsph" style="color:#f5e6c8;text-shadow:0 1px 8px rgb(0 0 0 / .6)">ערבוב ראשון…</div><canvas aria-hidden="true" style="display:block;width:min(100%,' + (host === document.body ? 'calc(66vh * 900 / 628)' : '900px') + ');height:auto;aspect-ratio:900/628;max-width:100%;border-radius:14px"></canvas>';
    host.appendChild(el);
    var cv = el.querySelector('canvas'), ph = el.querySelector('#dsph'), dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = W * dpr; cv.height = H * dpr; var x = cv.getContext('2d'); x.scale(dpr, dpr);
    var photo = new Image(); photo.src = o.scene || '/assets/cine/cam.webp';
    var logo = null; if (o.logo && /^(https:\/\/|\/assets\/|data:image\/)/.test(o.logo)) { logo = new Image(); logo.src = o.logo; }
    var label = String(o.product || '').replace(/^\d+\s*·\s*/, ''), ROSE = '#b06b71', INK = '#311f09';
    var pool = (o.pool || []).slice(), real = pool.length > cap ? sample(pool, cap) : pool, total = Math.max(real.length, Math.min(cap, 64)), C = [];
    for (var i = 0; i < total; i++) {
      var isReal = i < real.length;
      C.push({ n: isReal ? String(real[i]) : '', real: isReal, x: rnd(IX0 + 30, IX1 - 30), y: rnd(350, 400), vx: 0, vy: 0, a: rnd(-.5, .5), w: 0, f: isReal ? 0 : Math.PI, hx: 414, off: rnd(0, 40), tilt: rnd(-.55, .55), held: false });
    }
    var held = null, flipT = 0, flipN = '', flipDone = null, finished = false, raf = 0, last = Date.now(), curBurst = -1, tip = { x: 450, y: -100 }, lockDrop = 0, sparkle = 0;
    /* ציר הזמן, כשבר מההגרלה כולה (26 שניות): שלושה ערבובים, מפתח, פתיחה, ערבוב ממושך ביד, שליפה */
    var PH = { s: [[0, .115], [.131, .246], [.262, .377]], settle: .377, kIn: .385, kTurn: .47, kOff: .535, kFade: .56, lid: .605, lidEnd: .65, hIn: .637, hRum: .685, hGrab: .86 };
    var BR = PH.s;
    function floorY(c) { var u = (c.x - 414) / 152; return rail(c.x) - 38 - c.off * .6 - 26 * (1 - u * u); }
    function burst(all) {
      C.forEach(function (c) {
        if (c.held) return; if (!all && Math.random() > .08) return;
        c.vy -= all ? rnd(6, 12) : rnd(3, 7); c.vx += rnd(-4, 4); c.w = rnd(-.35, .35);
        if (all) { c.hx = rnd(IX0 + 26, IX1 - 26); c.off = rnd(0, 40); c.tilt = rnd(-.55, .55); }
        if (c.real) c.fs = rnd(.12, .3) * (Math.random() < .5 ? -1 : 1);
      });
    }
    function step(g, p) {
      var inShuffle = p < PH.settle, settle = p >= PH.settle;
      C.forEach(function (c) {
        if (c.held) return;
        c.vy += .5 * g; c.x += c.vx * g; c.y += c.vy * g; c.vx *= Math.pow(.985, g); c.a += c.w * g; c.w *= Math.pow(.97, g); c.x += (c.hx - c.x) * .004 * g;
        var fl = floorY(c); if (c.y > fl) { c.y = fl; c.vy *= -.3; c.vx *= .7; if (Math.abs(c.vy) < 1.1) c.vy = 0; }
        var cei = p < PH.lid ? CEIL : 275; if (c.y < cei) { c.y = cei; c.vy = Math.abs(c.vy) * .3; }
        var lo = IX0 + cw * .5, hi = IX1 - cw * .5; if (c.x < lo) { c.x = lo; c.vx = Math.abs(c.vx) * .5; } if (c.x > hi) { c.x = hi; c.vx = -Math.abs(c.vx) * .5; }
        var air = c.y < fl - 5; if (!air) c.a += (c.tilt - c.a) * .1 * g;
        if (c.real) {
          if (air && inShuffle) c.f += (c.fs || .18) * g;
          else { var tg = settle ? Math.round((c.f - Math.PI) / (2 * Math.PI)) * 2 * Math.PI + Math.PI : Math.round(c.f / (2 * Math.PI)) * 2 * Math.PI; c.f += (tg - c.f) * .12 * g; }
        }
      });
    }
    function card(c, sc, serial) {
      var cs = Math.cos(c.f), face = cs > 0, s = Math.max(.02, Math.abs(cs));
      x.save(); x.translate(c.x, c.y); x.rotate(c.a); x.scale(sc * s, sc);
      x.shadowColor = 'rgba(0,0,0,.4)'; x.shadowBlur = 4; x.shadowOffsetY = 1.5;
      rr(x, -cw / 2, -ch / 2, cw, ch, 4); x.fillStyle = face ? '#fffef5' : ROSE; x.fill(); x.shadowColor = 'transparent';
      x.lineWidth = 1.6; x.strokeStyle = face ? ROSE : '#f2dad0'; x.stroke();
      if (face) {
        var num = serial != null ? String(serial) : c.n;
        if (logo && logo.complete && logo.naturalWidth) { var lh = 13, lw = Math.min(cw - 10, lh * logo.naturalWidth / logo.naturalHeight); try { x.drawImage(logo, -lw / 2, -ch / 2 + 4, lw, lh); } catch (e) { } }
        x.fillStyle = '#6b4b3a'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'rtl'; x.font = '700 5.5px Heebo,Arial,sans-serif'; x.fillText(fit(x, label, cw - 6), 0, -ch / 2 + 22);
        x.strokeStyle = 'rgb(176 107 113 / .55)'; x.lineWidth = .7; x.beginPath(); x.moveTo(-cw / 2 + 6, -ch / 2 + 27); x.lineTo(cw / 2 - 6, -ch / 2 + 27); x.stroke();
        x.fillStyle = INK; x.direction = 'ltr'; var fs = num.length > 5 ? 11 : num.length > 3 ? 14 : 18; x.font = '900 ' + fs + 'px "Frank Ruhl Libre",Georgia,serif'; x.fillText(num, 0, 10);
      } else if (logo && logo.complete && logo.naturalWidth) {
        var lh2 = 18, lw2 = Math.min(cw - 14, lh2 * logo.naturalWidth / logo.naturalHeight); try { x.globalAlpha = .92; x.drawImage(logo, -lw2 / 2, -lh2 / 2, lw2, lh2); x.globalAlpha = 1; } catch (e) { }
      }
      x.restore();
    }
    function hand(tx, ty, grip) {
      var fl = 48 - 18 * grip, skin = '#f1c9a1', ol = '#b98a60', sg = x.createLinearGradient(0, ty - 520, 0, ty - 150); sg.addColorStop(0, 'rgba(60,40,36,0)'); sg.addColorStop(1, '#4a3430');
      x.fillStyle = sg; x.fillRect(tx - 38, ty - 520, 76, 370);
      x.save(); x.translate(tx, ty); x.lineJoin = 'round';
      x.fillStyle = '#fff'; x.fillRect(-40, -154, 80, 14);
      x.fillStyle = skin; x.strokeStyle = ol; x.lineWidth = 2; rr(x, -32, -142, 64, 86, 16); x.fill(); x.stroke();
      for (var i = 0; i < 4; i++) { var fx = -27 + i * 18, len = fl + (i === 1 || i === 2 ? 8 : 0) - (i === 3 ? 4 : 0); rr(x, fx - 8, -64, 16, len + 14, 8); x.fill(); x.stroke(); }
      x.save(); x.translate(-34, -86); x.rotate(.5 - grip * .35); rr(x, -12, -6, 17, 52 - grip * 10, 8); x.fill(); x.stroke(); x.restore();
      x.restore();
    }
    function key(u, ang, al) {
      /* מפתח כפי שרואים אותו מהצופה: הגזע נכנס לחור המנעול (מתקצר בפרספקטיבה) והידית (T) נשארת בחזית ומסתובבת סביב החור */
      var sc = 1 + .95 * (1 - u), hx = KH.x + 124 * (1 - u), hy = KH.y + 98 * (1 - u);
      x.save(); x.globalAlpha = al; x.lineJoin = 'round'; x.lineCap = 'round';
      if (u < .985) { x.strokeStyle = '#6e4f10'; x.lineWidth = 8 * sc; x.beginPath(); x.moveTo(hx, hy); x.lineTo(KH.x, KH.y); x.stroke(); x.strokeStyle = '#e0b44a'; x.lineWidth = 5.4 * sc; x.beginPath(); x.moveTo(hx, hy); x.lineTo(KH.x, KH.y); x.stroke(); x.strokeStyle = '#fff0b0'; x.lineWidth = 1.6 * sc; x.beginPath(); x.moveTo(hx - 1, hy - 1); x.lineTo(KH.x - 1, KH.y - 1); x.stroke(); }
      x.translate(hx, hy); x.scale(sc, sc); x.rotate(ang);
      var g = x.createLinearGradient(0, -9, 0, 9); g.addColorStop(0, '#fff0b0'); g.addColorStop(.5, '#e0b44a'); g.addColorStop(1, '#8f6a1c');
      x.fillStyle = g; x.strokeStyle = '#6e4f10'; x.lineWidth = 1.5;
      rr(x, -30, -5.5, 60, 11, 5.5); x.fill(); x.stroke();
      x.beginPath(); x.arc(0, 0, 10, 0, 7); x.fill(); x.stroke();
      x.beginPath(); x.arc(0, 0, 4, 0, 7); x.fillStyle = '#6e4f10'; x.fill();
      x.restore();
    }
    function handSide(ax, ay, ox, oy, front) {
      /* יד שאוחזת בכרטיס מהצד: שרוול וזרוע מלמטה, אגרוף מאחורי הכרטיס, ואגודל מקדימה על פני הכרטיס */
      var skin = '#f1c9a1', ol = '#b98a60';
      x.save(); x.translate(ax + ox, ay + oy); x.rotate(-.32); x.lineJoin = 'round'; x.fillStyle = skin; x.strokeStyle = ol; x.lineWidth = 2;
      if (!front) {
        var sg = x.createLinearGradient(0, 40, 0, 400); sg.addColorStop(0, '#4a3430'); sg.addColorStop(1, 'rgba(60,40,36,.9)');
        x.fillStyle = sg; x.fillRect(-38, 96, 76, 420); x.fillStyle = '#fff'; x.fillRect(-42, 84, 84, 14);
        x.fillStyle = skin; rr(x, -26, 20, 52, 70, 12); x.fill(); x.stroke();
        rr(x, -32, -38, 64, 70, 16); x.fill(); x.stroke();
        for (var i = 0; i < 4; i++) { rr(x, 8, -34 + i * 17, 34, 16, 8); x.fill(); x.stroke(); }
      } else {
        x.translate(-10, 6); x.rotate(-.1); rr(x, -9, -30, 18, 40, 9); x.fill(); x.stroke();
      }
      x.restore();
    }
    function blit(sx, sy, w, h) { try { x.drawImage(photo, sx / W * photo.naturalWidth, sy / H * photo.naturalHeight, w / W * photo.naturalWidth, h / H * photo.naturalHeight, sx, sy, w, h); } catch (e) { } }
    function frame() {
      if (finished) return; raf = requestAnimationFrame(frame);
      var now = Date.now(), g = Math.min(2.2, (now - last) / 16.7); last = now;
      var t = Math.min(now - t0, ms), p = t / ms;
      var bi = -1; for (var b = 0; b < BR.length; b++) if (p >= BR[b][0] && p < BR[b][1]) bi = b;
      if (bi !== curBurst) { curBurst = bi; if (bi >= 0) burst(true); } if (bi >= 0 && Math.random() < .5) burst(false);
      ph.textContent = p < .13 ? 'ערבוב ראשון…' : p < .26 ? 'ערבוב שני…' : p < PH.kIn ? 'ערבוב שלישי…' : p < PH.lid ? 'המפתח פותח את המנעול…' : p < PH.hIn ? 'הקופסה נפתחת…' : p < PH.hGrab ? 'מערבבים בקופסה…' : p < .985 ? 'שולפים כרטיס…' : 'הכרטיס נשלף!';
      /* מצלמה: מתקרבת לוויטרינה, ובשלב היד מתרחקת כדי שייראו הזרוע והכרטיס */
      var Z1 = 1.78, Z2 = 1.22, zk = ease((p - PH.lid - .012) / .06), zi = ease(p / .07), Z = lerp(lerp(1.0, Z1, zi), Z2, zk), cx = lerp(415, 415, zk), cy = lerp(lerp(340, 392, zi), 300, zk);
      var zl = ease((p - .365) / .03) * (1 - ease((p - .585) / .035)); if (zl > 0) { Z = lerp(Z, 2.7, zl); cx = lerp(cx, 418, zl); cy = lerp(cy, 412, zl); }
      if (flipT) { var fe = ease((now - flipT) / 1100); Z = lerp(Z, 1.15, fe); cy = lerp(cy, 235, fe); }
      /* מפתח */
      var kAl = 0, kx = 0, ky = 0, ka = 0;
      var ku = 0;
      if (p >= PH.kIn) {
        if (p < PH.kTurn) { ku = ease((p - PH.kIn) / (PH.kTurn - PH.kIn)); ka = 0; kAl = Math.min(1, ku * 4); }
        else if (p < PH.kOff) { ku = 1; var v = ease((p - PH.kTurn) / (PH.kOff - PH.kTurn)); ka = -1.57 * v; kAl = 1; }
        else { ku = 1; ka = -1.57; kAl = 1; }
      }
      if (p >= PH.kOff && !lockDrop) lockDrop = now;
      sparkle = p >= PH.kOff - .01 && p < PH.kOff + .03 ? 1 - (p - PH.kOff + .01) / .04 : 0;
      /* יד */
      var grip = 0, showHand = p >= PH.hIn;
      if (showHand) {
        if (p < PH.hRum) { var u2 = ease((p - PH.hIn) / (PH.hRum - PH.hIn)); tip.x = 415; tip.y = -100 + u2 * 360; }
        else if (p < PH.hGrab) {
          /* ערבוב רציני: היד צוללת עמוק, מסתובבת בעיגולים רחבים בין הכרטיסים ומטלטלת אותם */
          var v2 = (p - PH.hRum) / (PH.hGrab - PH.hRum), dip = Math.min(1, v2 * 6);
          tip.x = 415 + Math.sin(v2 * Math.PI * 9) * 100 * dip; tip.y = 372 + 22 * dip + Math.cos(v2 * Math.PI * 9) * 16 * dip; grip = .25 + .2 * Math.sin(v2 * Math.PI * 12);
        } else {
          if (!held) { var k = -1, bd = 1e9; C.forEach(function (c, ix) { var d = Math.abs(c.x - 415) + Math.abs(c.y - 370) * .4; if (d < bd) { bd = d; k = ix; } }); held = C[k]; held.held = true; held.sx = held.x; held.sy = held.y; held.sa = held.a; }
          var w = ease((p - PH.hGrab) / (.99 - PH.hGrab)); tip.x = held.sx + (415 - held.sx) * w; tip.y = (held.sy - 30) + (170 - (held.sy - 30)) * w; grip = 1;
        }
        C.forEach(function (c) {
          if (c.held) return; var dx = c.x - tip.x, dy = c.y - (tip.y + 18), d2 = dx * dx + dy * dy;
          if (d2 < 3600 && p < PH.hGrab) { var d = Math.sqrt(d2) + .1, st = p >= PH.hRum ? 1.3 : .8; c.vx += (dx / d * st - dy / d * st * .6) * g; c.vy += (dy / d * st * .35 + dx / d * st * .3 - .2) * g; c.w += dx / d * .012; if (c.real) c.f += .05 * g; }
        });
      }
      step(g, p);
      if (held) { var w2 = ease((p - PH.hGrab) / (.99 - PH.hGrab)); held.x = tip.x; held.y = tip.y - 28 + ch * 1.15 / 2; held.a = held.sa * (1 - w2); held.f += (Math.PI * (Math.round((held.f - Math.PI) / (2 * Math.PI)) * 2 + 1) - held.f) * .2; }
      /* ציור */
      x.clearRect(0, 0, W, H); x.save(); x.translate(W / 2, H / 2); x.scale(Z, Z); x.translate(-cx, -cy);
      if (photo.complete && photo.naturalWidth) x.drawImage(photo, 0, 0, W, H); else { x.fillStyle = '#d8bf9c'; x.fillRect(0, 0, W, H); }
      /* אם המנעול נפל: טלאי של הקיר במקומו, והעמוד האמצעי */
      if (lockDrop) {
        x.save(); x.beginPath(); x.rect(LK.x, LK.y, LK.w, LK.h); x.clip(); try { x.drawImage(photo, (LK.x + 64) / W * photo.naturalWidth, LK.y / H * photo.naturalHeight, LK.w / W * photo.naturalWidth, LK.h / H * photo.naturalHeight, LK.x, LK.y, LK.w, LK.h); } catch (e) { } x.restore();
        x.fillStyle = '#7d5258'; x.fillRect(417, LK.y - 2, 4, LK.h + 8);
      }
      /* כרטיסים, מהרחוק לקרוב */
      C.filter(function (c) { return !c.held; }).sort(function (a, b) { return a.y - b.y; }).forEach(function (c) { card(c, 1); });
      /* היד והכרטיס שנשלף */
      var heroT = flipT ? (now - flipT) / 1300 : 0, he = ease(cl(heroT));
      if (held && !flipT) card(held, 1.15);
      if (flipT && held) {
        /* הצגה: היד מלמעלה משחררת, ויד שניה עולה מלמטה ואוחזת את הכרטיס בצדו התחתון ומרימה אותו להצגה */
        var e2 = ease(cl(heroT / .55)), e3 = ease(cl((heroT - .1) / .55)), csc = lerp(1.15, 2.7, he);
        var sx0 = tip.x, sy0 = tip.y - 28 + ch * 1.15 / 2, tx = 415, ty = 212 - 12 * Math.sin(he * Math.PI);
        held.x = lerp(sx0, tx, e2); held.y = lerp(sy0, ty, e2); held.a = 0; held.f = Math.PI + Math.PI * he;
        var cwid = cw * csc, chei = ch * csc, ax = held.x + cwid / 2 - 4, ay = held.y + chei * .22;
        handSide(ax, ay, (1 - e3) * 150, (1 - e3) * 330, 0);
        card(held, csc, he > .5 ? flipN : null);
        handSide(ax, ay, (1 - e3) * 150, (1 - e3) * 330, 1);
        if (e2 < 1) { x.save(); x.globalAlpha = 1 - e2; hand(tip.x, tip.y - 420 * e2, 1); x.restore(); }
      } else if (showHand) hand(tip.x, tip.y, grip);
      /* מסגרת הוויטרינה מעל הכרטיסים: מעתיקים את פסי המסגרת מהתמונה */
      for (var bx = 250; bx < 574; bx += 5) { var tr = topRail(bx), br = rail(bx); blit(bx, tr - 4, 6, 9); blit(bx, br - 3, 6, 13); }
      blit(246, 300, 9, 178); blit(570, 282, 9, 214); blit(412, 300, 9, 66); if (!lockDrop) blit(LK.x, LK.y, LK.w, LK.h); else blit(412, LK.y + LK.h, 9, 22);
      x.restore();
      /* מנעול נופל ומפתח, במרחב המסך של הסצנה: מציירים שוב עם אותה מצלמה */
      x.save(); x.translate(W / 2, H / 2); x.scale(Z, Z); x.translate(-cx, -cy);
      var pvx = LK.x + LK.w / 2, pvy = LK.y + 8, lt = lockDrop ? cl((now - lockDrop) / 1900) : 0;
      if (lockDrop && p < .68 && lt < 1) {
        var sw = ease(cl(lt / .3)) * .6, dr = Math.pow(ease(cl((lt - .3) / .7)), 2) * 270, al2 = 1 - ease(cl((lt - .7) / .3));
        x.save(); x.translate(pvx + (lt > .3 ? ease(cl((lt - .3) / .7)) * 18 : 0), pvy + dr); x.rotate(sw + (lt > .3 ? ease(cl((lt - .3) / .7)) * .5 : 0)); x.globalAlpha = al2;
        try { x.drawImage(photo, LK.x / W * photo.naturalWidth, LK.y / H * photo.naturalHeight, LK.w / W * photo.naturalWidth, LK.h / H * photo.naturalHeight, -LK.w / 2, -8, LK.w, LK.h); } catch (e) { }
        x.translate(-pvx, -pvy); key(1, ka, 1);
        x.restore();
      } else if (kAl > 0 && !lockDrop) key(ku, ka, kAl);
      if (sparkle > 0) { x.save(); x.globalAlpha = sparkle; x.fillStyle = '#fff6c8'; for (var si = 0; si < 8; si++) { var sa = si * Math.PI / 4 + p * 20, sr = 10 + 22 * (1 - sparkle); x.beginPath(); x.arc(KH.x + Math.cos(sa) * sr, KH.y + Math.sin(sa) * sr, 2.4, 0, 7); x.fill(); } x.restore(); }
      /* זכוכית הוויטרינה: סגורה עד הפתיחה, ואז מתרוממת ונעלמת */
      var gl = 1 - ease((p - PH.lid) / (PH.lidEnd - PH.lid)), lift = ease((p - PH.lid) / (PH.lidEnd - PH.lid)) * 150;
      if (gl > 0.01) {
        x.save(); x.translate(0, -lift); x.globalAlpha = gl;
        x.beginPath(); x.moveTo(250, topRail(250)); x.lineTo(572, topRail(572)); x.lineTo(572, rail(572) + 6); x.lineTo(250, rail(250) + 6); x.closePath();
        var gg = x.createLinearGradient(250, 290, 572, 480); gg.addColorStop(0, 'rgb(255 255 255 / .16)'); gg.addColorStop(.5, 'rgb(255 255 255 / .03)'); gg.addColorStop(1, 'rgb(255 255 255 / .12)'); x.fillStyle = gg; x.fill();
        x.strokeStyle = 'rgb(255 255 255 / .35)'; x.lineWidth = 1.5; x.stroke();
        x.strokeStyle = 'rgb(255 255 255 / .22)'; x.lineWidth = 7; x.beginPath(); x.moveTo(300, 470); x.lineTo(360, 305); x.stroke(); x.lineWidth = 3; x.beginPath(); x.moveTo(330, 470); x.lineTo(380, 330); x.stroke();
        x.restore();
      }
      x.restore();
      if (o.n || pool.length) { x.save(); x.fillStyle = 'rgb(255 255 255 / .85)'; x.font = '500 13px Heebo,Arial,sans-serif'; x.textAlign = 'right'; x.direction = 'rtl'; x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 6; x.fillText((o.n || pool.length) + ' כרטיסים משתתפים', W - 14, H - 14); x.restore(); }
      if (flipT && heroT >= 1 && !finished) { finished = true; cancelAnimationFrame(raf); var cb = flipDone; flipDone = null; setTimeout(function () { if (cb) cb(); }, 900); }
    }
    raf = requestAnimationFrame(frame);
    return {
      el: el,
      flip: function (serial, done) { flipN = String(serial); flipDone = done; if (!flipT) { t0 = Math.min(t0, Date.now() - ms); flipT = Date.now() + 700; } },
      stop: function () { finished = true; cancelAnimationFrame(raf); el.remove(); }
    };
  }
  window.MLDrawScene = { play: play, supported: supported };
})();
