/* קופסת ההגרלה: כרטיסים עם מספרים אמיתיים מתערבבים שלוש פעמים בתוך קופסה, ואז יד נכנסת ושולפת כרטיס.
   הזוכה נקבע בשרת לפני האנימציה והוא לא נשלח לדפדפן עד סוף השליפה: הכרטיס שנשלף מגיע הפוך, ורק אז מתהפך ומראה את המספר.
   משמש גם את מסך המנהל וגם את דף הצפייה החיה.
   MLDrawBox.play(host, {product, logo, color, pool:[מספרי כרטיסים], n, ms, elapsed}) -> {el, flip(serial, done), stop()}
   MLDrawBox.supported() -> false כשהמשתמש ביקש פחות תנועה, ואז משתמשים ב-MLDrawFX.shuffle */
(function () {
  'use strict';
  var W = 900, H = 520, BX = 450, BW = 430, RIM = 392, TOPR = 372;
  function reduce() { return window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function supported() { return !reduce() && !!document.createElement('canvas').getContext; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function sample(arr, k) { var a = arr.slice(), n = a.length; for (var i = 0; i < Math.min(k, n); i++) { var j = i + Math.floor(Math.random() * (n - i)), t = a[i]; a[i] = a[j]; a[j] = t; } return a.slice(0, Math.min(k, n)); }
  function rr(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
  function ease(t) { t = Math.max(0, Math.min(1, t)); return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function fit(x, s, w) { if (x.measureText(s).width <= w) return s; while (s.length > 1 && x.measureText(s + '…').width > w) s = s.slice(0, -1); return s + '…'; }

  function play(host, o) {
    if (window.MLDrawFX) MLDrawFX.css();
    o = o || {}; var ms = Math.max(4000, o.ms || 14000), t0 = Date.now() - Math.max(0, o.elapsed || 0);
    var small = window.innerWidth < 640, cap = small ? 64 : 120, cw = 64, ch = 90;
    var el = document.createElement('div'); el.className = 'dfx' + (host !== document.body ? ' in' : ''); el.setAttribute('role', 'status');
    el.innerHTML = '<div class="dp">' + esc(o.product || '') + '</div><div class="dn" id="dbph">ערבוב ראשון…</div><canvas aria-hidden="true" style="display:block;width:min(100%,' + (host === document.body ? 'calc(58vh * 900 / 520)' : '900px') + ');height:auto;aspect-ratio:900/520;max-width:100%"></canvas>';
    host.appendChild(el);
    var cv = el.querySelector('canvas'), ph = el.querySelector('#dbph'), dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = W * dpr; cv.height = H * dpr; var x = cv.getContext('2d'); x.scale(dpr, dpr);
    var logo = null; if (o.logo && /^(https:\/\/|\/assets\/)/.test(o.logo)) { logo = new Image(); logo.src = o.logo; }
    var navy = /^#[0-9a-f]{6}$/i.test(o.color || '') ? o.color : '#1b2a52', gold = '#E6C36F', label = String(o.product || '').replace(/^\d+\s*·\s*/, '');
    /* הכרטיסים: מספרים אמיתיים מהמוצר. אם יש מעט כרטיסים מוסיפים כרטיסי מילוי הפוכים בלי מספר, כדי שהקופסה תיראה מלאה */
    var pool = (o.pool || []).slice(), real = pool.length > cap ? sample(pool, cap) : pool, total = Math.max(real.length, Math.min(cap, 70)), C = [];
    for (var i = 0; i < total; i++) {
      var isReal = i < real.length;
      C.push({ n: isReal ? String(real[i]) : '', real: isReal, x: rnd(BX - BW / 2 + 40, BX + BW / 2 - 40), y: rnd(150, 300), vx: 0, vy: 0, a: rnd(-.5, .5), w: 0, f: isReal ? 0 : Math.PI, hx: BX, off: rnd(0, 56), tilt: rnd(-.55, .55), held: false });
    }
    var held = null, flipT = 0, flipN = '', flipDone = null, finished = false, raf = 0, last = Date.now(), burstT = -1, curBurst = -1;
    var tip = { x: BX, y: -120 }, order = C.map(function (_, k) { return k; });
    var BR = [[0, .22], [.255, .475], [.51, .73]];
    function floorY(c) { var u = (c.x - BX) / (BW / 2); return 330 + 38 * u * u + c.off * .55 - 18; }
    function burst(all) {
      C.forEach(function (c) {
        if (c.held) return; if (!all && Math.random() > .06) return;
        c.vy -= all ? rnd(9, 21) : rnd(4, 10); c.vx += rnd(-5, 5); c.w = rnd(-.35, .35); if (all) { c.hx = rnd(BX - BW / 2 + 36, BX + BW / 2 - 36); c.off = rnd(0, 56); c.tilt = rnd(-.55, .55); }
        if (c.real) c.fs = rnd(.12, .3) * (Math.random() < .5 ? -1 : 1);
      });
    }
    function step(g, p) {
      var inShuffle = p < .73, settle = p >= .73;
      C.forEach(function (c) {
        if (c.held) return;
        c.vy += .55 * g; c.x += c.vx * g; c.y += c.vy * g; c.vx *= Math.pow(.985, g); c.a += c.w * g; c.w *= Math.pow(.97, g);
        c.x += (c.hx - c.x) * .004 * g;
        var fl = floorY(c); if (c.y > fl) { c.y = fl; c.vy *= -.3; c.vx *= .7; if (Math.abs(c.vy) < 1.2) c.vy = 0; }
        if (c.y < 55) { c.y = 55; c.vy = Math.abs(c.vy) * .3; }
        var lo = BX - BW / 2 + cw * .5, hi = BX + BW / 2 - cw * .5; if (c.x < lo) { c.x = lo; c.vx = Math.abs(c.vx) * .5; } if (c.x > hi) { c.x = hi; c.vx = -Math.abs(c.vx) * .5; }
        var air = c.y < fl - 6; if (!air) c.a += (c.tilt - c.a) * .1 * g;
        if (c.real) {
          if (air && inShuffle) c.f += (c.fs || .18) * g;
          else { var tg = settle ? Math.round((c.f - Math.PI) / (2 * Math.PI)) * 2 * Math.PI + Math.PI : Math.round(c.f / (2 * Math.PI)) * 2 * Math.PI; c.f += (tg - c.f) * .12 * g; }
        }
      });
    }
    /* כרטיס: panel 1 = חזית עם לוגו, שם ההגרלה ומספר, אחרת גב */
    function card(c, sc, serial) {
      var cs = Math.cos(c.f), face = cs > 0, s = Math.max(.02, Math.abs(cs));
      x.save(); x.translate(c.x, c.y); x.rotate(c.a); x.scale(sc * s, sc);
      x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 6 * (sc > 1 ? 2 : 1); x.shadowOffsetY = 2;
      rr(x, -cw / 2, -ch / 2, cw, ch, 6); x.fillStyle = face ? '#fffaf0' : navy; x.fill(); x.shadowColor = 'transparent';
      x.lineWidth = 2; x.strokeStyle = gold; x.stroke();
      if (face) {
        var num = serial != null ? String(serial) : c.n;
        if (logo && logo.complete && logo.naturalWidth) { var lh = 20, lw = Math.min(cw - 14, lh * logo.naturalWidth / logo.naturalHeight); try { x.drawImage(logo, -lw / 2, -ch / 2 + 6, lw, lh); } catch (e) { } }
        x.fillStyle = '#5b4a1f'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'rtl'; x.font = '700 8px Heebo,Arial,sans-serif'; x.fillText(fit(x, label, cw - 10), 0, -ch / 2 + 34);
        x.strokeStyle = 'rgb(201 162 75 / .6)'; x.lineWidth = 1; x.beginPath(); x.moveTo(-cw / 2 + 8, -ch / 2 + 42); x.lineTo(cw / 2 - 8, -ch / 2 + 42); x.stroke();
        x.fillStyle = '#1b2a52'; x.direction = 'ltr'; var fs = num.length > 5 ? 17 : num.length > 3 ? 22 : 28; x.font = '900 ' + fs + 'px "Frank Ruhl Libre",Georgia,serif'; x.fillText(num, 0, 14);
      } else {
        x.strokeStyle = 'rgb(230 195 111 / .55)'; x.lineWidth = 1.2; rr(x, -cw / 2 + 6, -ch / 2 + 6, cw - 12, ch - 12, 4); x.stroke();
        if (logo && logo.complete && logo.naturalWidth) { var lh2 = 26, lw2 = Math.min(cw - 22, lh2 * logo.naturalWidth / logo.naturalHeight); try { x.globalAlpha = .9; x.drawImage(logo, -lw2 / 2, -lh2 / 2, lw2, lh2); x.globalAlpha = 1; } catch (e) { } }
        else { x.fillStyle = gold; x.font = '700 22px "Frank Ruhl Libre",serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('?', 0, 0); }
      }
      x.restore();
    }
    function hand(tx, ty, grip) {
      /* יד שפונה מטה: השרוול מלמעלה, כף היד, ארבע אצבעות ואגודל. (tx,ty) הוא קצה האצבעות */
      var fl = 48 - 18 * grip, skin = '#f1c9a1', ol = '#b98a60';
      var sg = x.createLinearGradient(0, 0, 0, 90); sg.addColorStop(0, 'rgba(38,53,106,0)'); sg.addColorStop(1, '#26356a');
      x.fillStyle = sg; x.fillRect(tx - 38, 0, 76, Math.max(0, ty - 150));
      x.save(); x.translate(tx, ty);
      x.fillStyle = '#fff'; x.fillRect(-40, -154, 80, 14);
      x.fillStyle = skin; x.strokeStyle = ol; x.lineWidth = 2;
      rr(x, -32, -142, 64, 86, 16); x.fill(); x.stroke();
      for (var i = 0; i < 4; i++) {
        var fx = -27 + i * 18, len = fl + (i === 1 || i === 2 ? 8 : 0) - (i === 3 ? 4 : 0);
        rr(x, fx - 8, -64, 16, len + 14, 8); x.fill(); x.stroke();
      }
      x.save(); x.translate(-34, -86); x.rotate(.5 - grip * .35); rr(x, -12, -6, 17, 52 - grip * 10, 8); x.fill(); x.stroke(); x.restore();
      x.restore();
    }
    function frame() {
      if (finished) return; raf = requestAnimationFrame(frame);
      var now = Date.now(), g = Math.min(2.2, (now - last) / 16.7); last = now;
      var t = Math.min(now - t0, ms), p = t / ms;
      var bi = -1; for (var b = 0; b < BR.length; b++) if (p >= BR[b][0] && p < BR[b][1]) bi = b;
      if (bi !== curBurst) { curBurst = bi; if (bi >= 0) burst(true); }
      if (bi >= 0 && Math.random() < .5) burst(false);
      ph.textContent = p < .255 ? 'ערבוב ראשון…' : p < .51 ? 'ערבוב שני…' : p < .79 ? 'ערבוב שלישי…' : p < .985 ? 'שולפים כרטיס…' : 'הכרטיס נשלף!';
      /* היד: נכנסת, מגששת בין הכרטיסים, תופסת כרטיס אחד ומרימה */
      var grip = 0, showHand = p >= .78;
      if (showHand) {
        if (p < .86) { var u = ease((p - .78) / .08); tip.x = BX; tip.y = -120 + u * 380; }
        else if (p < .93) { var v = (p - .86) / .07; tip.x = BX + Math.sin(v * Math.PI * 3) * 105; tip.y = 330 + Math.sin(v * Math.PI * 2) * 12; grip = .2; }
        else {
          if (!held) { var k = -1, bd = 1e9; C.forEach(function (c, ix) { var d = Math.abs(c.x - BX) + Math.abs(c.y - 330) * .4 + (c.real ? 0 : 30) * 0; if (d < bd) { bd = d; k = ix; } }); held = C[k]; held.held = true; held.sx = held.x; held.sy = held.y; held.sa = held.a; held.sf = held.f; }
          var w = ease((p - .93) / .07); tip.x = held.sx + (BX - held.sx) * w; tip.y = (held.sy - 40) + (215 - (held.sy - 40)) * w; grip = 1;
        }
        C.forEach(function (c) { if (c.held) return; var dx = c.x - tip.x, dy = c.y - (tip.y + 20); var d2 = dx * dx + dy * dy; if (d2 < 3600 && p < .93) { var d = Math.sqrt(d2) + .1; c.vx += dx / d * 1.2 * g; c.vy += (dy / d * 1.2 - .3) * g; c.w += dx / d * .01; } });
      }
      step(g, p);
      if (held) { var w2 = ease((p - .93) / .07); held.x = tip.x; held.y = tip.y + 40 + 14 * w2; held.a = held.sa * (1 - w2); held.f += (Math.PI * (Math.round((held.f - Math.PI) / (2 * Math.PI)) * 2 + 1) - held.f) * .2; }
      /* ציור */
      x.clearRect(0, 0, W, H);
      /* קיר אחורי של הקופסה */
      x.fillStyle = '#10182f'; rr(x, BX - BW / 2 + 6, TOPR - 6, BW - 12, 80, 6); x.fill();
      /* כרטיסים, לפי גובה: מהרחוק לקרוב */
      var Lr = C.filter(function (c) { return !c.held; }).sort(function (a, b) { return a.y - b.y; });
      Lr.forEach(function (c) { card(c, 1); });
      var heroT = flipT ? Math.min(1, (now - flipT) / 1000) : 0;
      if (held) {
        if (flipT) { var e = ease(heroT); held.x = BX + (0) * e; held.y = tip.y + 54 + (210 - (tip.y + 54)) * e; held.f = Math.PI + Math.PI * e; card(held, 1.3 + 1.5 * e, e > .5 ? flipN : null); }
        else card(held, 1.3);
      }
      if (showHand && !flipT) hand(tip.x, tip.y, grip);
      else if (showHand && flipT && heroT < .4) hand(tip.x, tip.y - heroT * 380, 1);
      /* חזית הקופסה */
      var g1 = x.createLinearGradient(0, RIM, 0, 500); g1.addColorStop(0, '#3b4f8f'); g1.addColorStop(1, navy);
      x.fillStyle = g1; x.beginPath(); x.moveTo(BX - BW / 2, RIM); x.lineTo(BX + BW / 2, RIM); x.lineTo(BX + BW / 2 - 14, 506); x.lineTo(BX - BW / 2 + 14, 506); x.closePath(); x.fill();
      x.strokeStyle = gold; x.lineWidth = 4; x.stroke();
      x.fillStyle = gold; x.fillRect(BX - BW / 2 - 4, RIM - 8, BW + 8, 12);
      x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'rtl'; x.font = '700 22px "Frank Ruhl Libre",serif'; x.fillText(fit(x, label, BW - 60), BX, 446);
      x.font = '500 13px Heebo,Arial,sans-serif'; x.fillStyle = 'rgb(255 255 255 / .75)'; x.fillText(o.n ? o.n + ' כרטיסים משתתפים' : (pool.length ? pool.length + ' כרטיסים משתתפים' : ''), BX, 474);
      if (flipT && heroT >= 1 && !finished) { finished = true; cancelAnimationFrame(raf); var cb = flipDone; flipDone = null; setTimeout(function () { if (cb) cb(); }, 900); }
    }
    raf = requestAnimationFrame(frame);
    return {
      el: el,
      /* מסיימים את השליפה: מתיישרים לסוף, ואז הכרטיס מתהפך ומראה את המספר. done נקרא אחרי שהמספר הוצג */
      flip: function (serial, done) { flipN = String(serial); flipDone = done; if (!flipT) { t0 = Math.min(t0, Date.now() - ms); flipT = Date.now() + 700; } },
      stop: function () { finished = true; cancelAnimationFrame(raf); el.remove(); }
    };
  }
  window.MLDrawBox = { play: play, supported: supported };
})();
