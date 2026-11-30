/* כניסה מונפשת "אוצרות": אוצר יורד מהעננים בגלילה, גדל ונוחת, מסתובב ונוצץ, המנעול נפתח והיהלומים מתפזרים.
   MLIntro.start({el, cfg:{kind(treasure|image|both),title,org,l1..l4,cta,c1,c2,pic,pic2,hot,once}, title, slug}) / MLIntro.stop()
   כבוי כברירת מחדל (cfg.intro.on). בלי תנועה למי שהגדיר "הפחת תנועה": סצנה סטטית עם אותם טקסטים. */
(function () {
  'use strict';
  var S = null;
  var clamp = function (x, a, b) { return Math.max(a, Math.min(b, x)) };
  var lerp = function (a, b, t) { return a + (b - a) * t };
  var ease = function (t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2 };
  var easeOut = function (t) { return 1 - Math.pow(1 - t, 3) };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] }) };

  /* יחידות: W רוחב הוויטרינה, H גובה, D עומק (ביחידות U) */
  var W = 100, H = 56, D = 52, BW = 118, BH = 15, BD = 64;
  var GEMS = [['#ffffff', '#e4f4ff', '#a9d3ee'], ['#ffffff', '#f1e9ff', '#c9b8ee'], ['#ffffff', '#ffeef5', '#efb6cc'], ['#ffffff', '#e6fbff', '#9ddbea'], ['#ffffff', '#fff7e6', '#ecd29a'], ['#ffffff', '#eafff1', '#a6e0bb']];

  var CSS = '' +
    '.trs{position:relative;display:block;direction:rtl}' +
    '.trs-wrap{position:relative;height:var(--trh,360vh)}' +
    '.trs-st{position:sticky;top:0;height:100vh;height:100svh;overflow:hidden;isolation:isolate;--U:6px;--c1:#B4636F;--c2:#E8D3B6;--ink:#4C5A63;background:linear-gradient(180deg,#BFDDF3 0%,#D9ECF8 14%,#F1F3F0 33%,#F8F3EA 43%,var(--c2) 72%,color-mix(in srgb,var(--c2) 70%,#8a6a45) 100%);font-family:inherit}' +
    '.trs-bg{position:absolute;inset:0;z-index:0;overflow:hidden}' +
    '.trs-arch{position:absolute;bottom:0;border-radius:50% 50% 0 0/38% 38% 0 0;background:linear-gradient(180deg,rgba(255,255,255,.26),rgba(120,84,48,.12));box-shadow:inset 0 0 40px rgba(120,84,48,.14)}' +
    '.trs-arch.a1{left:-14%;width:46%;height:84%}.trs-arch.a2{right:-14%;width:46%;height:84%}.trs-arch.a3{left:50%;width:44%;height:100%;transform:translateX(-50%);opacity:.8}' +
    '.trs-beam{position:absolute;left:50%;top:-4%;width:70%;height:96%;transform:translateX(-50%);background:linear-gradient(180deg,rgba(255,246,222,.9),rgba(255,246,222,0));clip-path:polygon(38% 0,62% 0,92% 100%,8% 100%);opacity:.28;transition:opacity .9s}' +
    '.trs-st.land .trs-beam,.trs-st.open .trs-beam{opacity:.62}' +
    '.trs-floor{position:absolute;left:0;right:0;bottom:0;height:34%;background:linear-gradient(180deg,rgba(255,255,255,0),rgba(255,248,235,.55) 55%,rgba(255,248,235,.8));z-index:0}' +
    '.trs-clouds{position:absolute;inset:0;z-index:8;pointer-events:none}' +
    '.trs-cl{position:absolute;will-change:transform,opacity}' +
    '.trs-cl i{display:block;width:100%;height:100%;background:radial-gradient(closest-side,rgba(255,255,255,.98),rgba(255,255,255,.88) 45%,rgba(255,255,255,0) 100%) center/100% 100% no-repeat;animation:trs-drift var(--dur,14s) ease-in-out infinite alternate}.trs-cl i.tx{background-size:contain;background-position:center}' +
    '@keyframes trs-drift{from{transform:translateX(-4%)}to{transform:translateX(4%)}}' +
    '.trs-cv{position:absolute;inset:0;width:100%;height:100%;z-index:6;pointer-events:none}' +
    '.trs-title{position:absolute;left:0;right:0;top:5.5%;z-index:9;text-align:center;padding:0 16px;pointer-events:none}' +
    '.trs-org{display:inline-block;color:#fff;background:var(--c1);padding:3px 16px;border-radius:99px;font-size:clamp(12px,2.2vw,17px);font-weight:700;letter-spacing:.04em;box-shadow:0 4px 14px rgba(0,0,0,.14);margin-bottom:8px}' +
    '.trs-logo{display:block;margin:0 auto;width:auto;height:auto;max-width:calc(min(94vw,780px)*var(--lsz,1));max-height:calc(30vh*var(--lsz,1));object-fit:contain;transform:translateX(calc(var(--lx,0)*1vw));filter:drop-shadow(0 0 12px rgba(255,255,255,.95)) drop-shadow(0 4px 16px rgba(255,255,255,.7))}' +
    '.trs-h{margin:0;font-family:"Frank Ruhl Libre","David Libre","Noto Serif Hebrew",serif;font-weight:900;line-height:1.05;font-size:clamp(50px,13vw,112px);color:var(--ink);text-shadow:0 2px 0 rgba(255,255,255,.95),0 0 18px rgba(255,255,255,.85),0 10px 30px rgba(255,255,255,.55);letter-spacing:.01em}' +
    '.trs-obj{position:absolute;left:50%;top:53%;width:0;height:0;z-index:7;will-change:transform;cursor:pointer;-webkit-tap-highlight-color:transparent}' +
    '.trs-glow{position:absolute;left:0;top:0;width:calc(var(--U)*190);height:calc(var(--U)*120);margin:calc(var(--U)*-60) 0 0 calc(var(--U)*-95);border-radius:50%;background:radial-gradient(closest-side,rgba(255,236,170,.95),rgba(255,214,140,.35) 55%,rgba(255,214,140,0));opacity:.35;transition:opacity .8s;pointer-events:none}' +
    '.trs-st.land .trs-glow{opacity:.75}.trs-st.open .trs-glow{opacity:1}' +
    '.trs-shadow{position:absolute;left:0;top:calc(var(--U)*36);width:calc(var(--U)*130);height:calc(var(--U)*16);margin-left:calc(var(--U)*-65);border-radius:50%;background:radial-gradient(closest-side,rgba(80,52,28,.5),rgba(80,52,28,0));filter:blur(3px)}' +
    '.trs-persp{position:absolute;left:0;top:0;perspective:calc(var(--U)*430);perspective-origin:50% 40%}' +
    '.trs-tilt{position:absolute;left:0;top:0;transform-style:preserve-3d;transform:rotateX(-13deg)}' +
    '.trs-spin{position:absolute;left:0;top:0;transform-style:preserve-3d}' +
    '.trs-f{position:absolute;left:0;top:0;box-sizing:border-box}' +
    /* ויטרינה */
    '.gl{width:calc(var(--U)*' + W + ');height:calc(var(--U)*' + H + ');margin:calc(var(--U)*-' + (H / 2) + ') 0 0 calc(var(--U)*-' + (W / 2) + ');border:calc(var(--U)*1.6) solid var(--c1);background:linear-gradient(135deg,rgba(255,255,255,.34),rgba(255,255,255,.06) 40%,rgba(255,255,255,.2));box-shadow:inset 0 0 calc(var(--U)*8) rgba(255,255,255,.35)}' +
    '.gl.fr{transform:translateZ(calc(var(--U)*' + (D / 2) + '))}' +
    '.gl.bk{transform:rotateY(180deg) translateZ(calc(var(--U)*' + (D / 2) + '))}' +
    '.gl.sd{width:calc(var(--U)*' + D + ');margin-left:calc(var(--U)*-' + (D / 2) + ')}' +
    '.gl.rt{transform:rotateY(90deg) translateZ(calc(var(--U)*' + (W / 2) + '))}' +
    '.gl.lf{transform:rotateY(-90deg) translateZ(calc(var(--U)*' + (W / 2) + '))}' +
    '.gl.tp{height:calc(var(--U)*' + D + ');margin-top:calc(var(--U)*-' + (D / 2) + ');transform:rotateX(90deg) translateZ(calc(var(--U)*' + (H / 2) + '));background:linear-gradient(135deg,rgba(255,255,255,.55),rgba(255,255,255,.14))}' +
    '.gl.fr{transform-origin:50% 0;transform:translateZ(calc(var(--U)*' + (D / 2) + ')) rotateX(var(--door,0deg));transition:transform 1.1s cubic-bezier(.3,1.2,.4,1) .55s}' +
    '.trs-obj.open .gl.fr{--door:-96deg}' +
    '.gl.fr:after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,rgba(255,255,255,0) 30%,rgba(255,255,255,.55) 46%,rgba(255,255,255,0) 60%);background-size:260% 100%;animation:trs-shine 3.4s linear infinite}' +
    '@keyframes trs-shine{from{background-position:140% 0}to{background-position:-60% 0}}' +
    /* בסיס אבן */
    '.bs{margin:calc(var(--U)*-' + (BH / 2) + ') 0 0 calc(var(--U)*-' + (BW / 2) + ');background:linear-gradient(180deg,#f6ecdc,#dcc7a6 60%,#c7ac86);width:calc(var(--U)*' + BW + ');height:calc(var(--U)*' + BH + ');box-shadow:inset 0 calc(var(--U)*1) 0 rgba(255,255,255,.7),inset 0 calc(var(--U)*-2) calc(var(--U)*3) rgba(110,76,40,.25)}' +
    '.bs.fr{transform:translateY(calc(var(--U)*' + (H / 2 + BH / 2) + ')) translateZ(calc(var(--U)*' + (BD / 2) + '))}' +
    '.bs.bk{transform:translateY(calc(var(--U)*' + (H / 2 + BH / 2) + ')) rotateY(180deg) translateZ(calc(var(--U)*' + (BD / 2) + '))}' +
    '.bs.sd{width:calc(var(--U)*' + BD + ');margin-left:calc(var(--U)*-' + (BD / 2) + ');filter:brightness(.92)}' +
    '.bs.rt{transform:translateY(calc(var(--U)*' + (H / 2 + BH / 2) + ')) rotateY(90deg) translateZ(calc(var(--U)*' + (BW / 2) + '))}' +
    '.bs.lf{transform:translateY(calc(var(--U)*' + (H / 2 + BH / 2) + ')) rotateY(-90deg) translateZ(calc(var(--U)*' + (BW / 2) + '))}' +
    '.bs.tp{height:calc(var(--U)*' + BD + ');margin-top:calc(var(--U)*-' + (BD / 2) + ');transform:translateY(calc(var(--U)*' + (H / 2) + ')) rotateX(90deg);background:linear-gradient(135deg,#fbf3e6,#e3d0b0)}' +
    '.fl{margin:calc(var(--U)*-' + (D / 2) + ') 0 0 calc(var(--U)*-' + (W / 2) + ');width:calc(var(--U)*' + W + ');height:calc(var(--U)*' + D + ');transform:translateY(calc(var(--U)*' + (H / 2 - 1.5) + ')) rotateX(90deg);background:radial-gradient(closest-side,rgba(255,238,190,.9),rgba(255,214,150,.25))}' +
    /* יהלומים: תמיד פונים למצלמה */
    '.trs-gem{position:absolute;left:0;top:0;transform-style:flat;will-change:transform}' +
    '.trs-gem svg{display:block;width:100%;height:100%;overflow:visible;filter:drop-shadow(0 0 calc(var(--U)*1.2) rgba(255,255,255,.9))}' +
    '.trs-gem b{position:absolute;left:50%;top:30%;width:34%;aspect-ratio:1;margin:-17% 0 0 -17%;background:#fff;clip-path:polygon(50% 0,60% 40%,100% 50%,60% 60%,50% 100%,40% 60%,0 50%,40% 40%);animation:trs-tw var(--tw,2s) ease-in-out infinite;animation-delay:var(--td,0s)}' +
    '@keyframes trs-tw{0%,100%{opacity:0;transform:scale(.2) rotate(0)}50%{opacity:1;transform:scale(1.6) rotate(45deg)}}' +
    /* מנעול */
    '.trs-lock{position:absolute;left:50%;top:50%;width:calc(var(--U)*18);height:calc(var(--U)*24);margin:calc(var(--U)*-12) 0 0 calc(var(--U)*-9);transform:translateZ(calc(var(--U)*1))}' +
    '.trs-lock svg{width:100%;height:100%;overflow:visible;filter:drop-shadow(0 calc(var(--U)*.8) calc(var(--U)*.8) rgba(60,36,10,.4))}' +
    '.trs-lock .sh{transform-origin:70% 100%;transform-box:fill-box;transition:transform .7s cubic-bezier(.3,1.4,.5,1) .15s}' +
    '.trs-lock,.trs-seal{transition:opacity .5s .55s,transform .8s .45s}.trs-obj.open .trs-lock,.trs-obj.open .trs-seal{opacity:0}.trs-obj.open .trs-lock{transform:translateZ(calc(var(--U)*1)) translateY(calc(var(--U)*10)) rotate(14deg)}.trs-obj.open .trs-lock .sh{transform:translateY(-14px) rotate(-26deg)}' +
    '.trs-seal{position:absolute;left:50%;top:50%;width:calc(var(--U)*17);height:calc(var(--U)*17);margin:calc(var(--U)*-8.5) 0 0 calc(var(--U)*11);transform:translateZ(calc(var(--U)*1))}' +
    '.trs-seal svg{width:100%;height:100%;filter:drop-shadow(0 calc(var(--U)*.6) calc(var(--U)*.8) rgba(60,36,10,.28))}' +
    /* טקסטים */
    '.trs-lines{position:absolute;left:0;right:0;bottom:4.5%;z-index:9;text-align:center;pointer-events:none;padding:0 20px}' +
    '.trs-ln{position:absolute;left:0;right:0;bottom:0;opacity:0;transform:translateY(16px);transition:opacity .55s,transform .55s;color:var(--ink);font-weight:800;font-size:clamp(20px,4.2vw,40px);line-height:1.2;text-shadow:0 1px 0 rgba(255,255,255,.7),0 4px 18px rgba(255,255,255,.8)}' +
    '.trs-ln.on{opacity:1;transform:none}.trs-ln:not(.on) .trs-cta{pointer-events:none}' +
    '.trs-ln.top{bottom:auto;top:-58vh}' +
    '.trs-cta{display:inline-block;margin-top:14px;pointer-events:auto;background:var(--c1);color:#fff;border:0;border-radius:99px;padding:13px 34px;font:inherit;font-weight:800;font-size:clamp(16px,2.6vw,22px);text-decoration:none;cursor:pointer;box-shadow:0 8px 26px rgba(120,60,70,.4);animation:trs-pulse 2s ease-in-out infinite}' +
    '@keyframes trs-pulse{0%,100%{box-shadow:0 8px 26px rgba(120,60,70,.4),0 0 0 0 rgba(180,99,111,.5)}50%{box-shadow:0 8px 26px rgba(120,60,70,.4),0 0 0 14px rgba(180,99,111,0)}}' +
    '.trs-skip{position:absolute;top:12px;left:12px;z-index:12;background:rgba(255,255,255,.82);color:var(--ink);border:1px solid rgba(76,90,99,.25);border-radius:99px;padding:7px 16px;font:inherit;font-size:14px;font-weight:700;cursor:pointer;backdrop-filter:blur(4px)}' +
    '.trs-hint{position:absolute;left:0;right:0;bottom:2.2%;z-index:9;text-align:center;color:var(--ink);font-size:14px;font-weight:700;opacity:.8;transition:opacity .4s;pointer-events:none}' +
    '.trs-hint:after{content:"";display:block;width:2px;height:26px;margin:6px auto 0;background:var(--ink);border-radius:2px;animation:trs-ar 1.4s ease-in-out infinite}' +
    '@keyframes trs-ar{0%{transform:scaleY(0);transform-origin:top}50%{transform:scaleY(1);transform-origin:top}51%{transform-origin:bottom}100%{transform:scaleY(0);transform-origin:bottom}}' +
    '.trs-st.scr .trs-hint{opacity:0}' +
    '.trs-dust{position:absolute;left:0;top:calc(var(--U)*36);width:calc(var(--U)*40);height:calc(var(--U)*8);margin:calc(var(--U)*-4) 0 0 calc(var(--U)*-20);border-radius:50%;border:2px solid rgba(255,255,255,.9);opacity:0;pointer-events:none}' +
    '.trs-obj.hit .trs-dust{animation:trs-dust .9s ease-out}' +
    '@keyframes trs-dust{0%{opacity:.95;transform:scale(.4)}100%{opacity:0;transform:scale(4.2)}}' +
    '.trs-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}' +
    /* מצב סטטי (הפחת תנועה / ללא JS) */
    '.trs.stat .trs-wrap{height:auto}' +
    '.trs.stat .trs-st{position:relative;height:auto;min-height:0;padding:34px 0 28px}' +
    '.trs.stat .trs-title{position:relative;top:auto}' +
    '.trs.stat .trs-obj{position:relative;left:auto;top:auto;margin:calc(var(--U)*48) auto calc(var(--U)*72);height:0}' +
    '.trs.stat .trs-lines{position:relative;bottom:auto;display:flex;flex-direction:column;gap:6px;margin-top:8px}' +
    '.trs.stat .trs-ln{position:relative;opacity:1;transform:none;bottom:auto;top:auto}' +
    '.trs.stat .trs-ln.top{top:auto}.trs.stat .trs-hint,.trs.stat .trs-skip,.trs.stat .trs-clouds,.trs.stat .trs-cv{display:none}' +
    '.trs.stat .trs-pic{display:block;width:min(92%,900px);margin:18px auto 0;border-radius:14px;box-shadow:0 10px 30px rgba(80,52,28,.25)}' +
    '.trs-pic{display:none}' +
    '@media print{.trs{display:none}}';


  /* מצב תמונה: סצנה מוכנה במסך מלא + התקרבות, ניצוצות ופריצת יהלומים */
  var CSS2 = '' +
    '.tri .trs-bg,.tri .trs-clouds,.tri .trs-title,.tri .trs-obj,.tri .trs-lines{display:none}' +
    '.tri{background:#f3e9d9}' +
    '.tri-bl{position:absolute;inset:-6%;width:112%;height:112%;object-fit:cover;filter:blur(24px) saturate(1.1);opacity:.95;z-index:0}' +
    '.tri-fig{position:absolute;left:50%;top:50%;z-index:2;width:var(--fw,100vw);aspect-ratio:var(--ar,1.777);transform:translate(-50%,-50%) scale(var(--z,1));transform-origin:var(--ox,48.5%) var(--oy,60%);will-change:transform;-webkit-mask-image:linear-gradient(180deg,transparent,#000 5%,#000 95%,transparent);mask-image:linear-gradient(180deg,transparent,#000 5%,#000 95%,transparent);cursor:pointer}' +
    '.tri-fig img{display:block;width:100%;height:100%;object-fit:cover;filter:brightness(var(--br,1))}' +
    '.tri-glow{position:absolute;left:var(--ox,48.5%);top:var(--oy,60%);width:46%;height:46%;margin:-23% 0 0 -23%;border-radius:50%;background:radial-gradient(closest-side,rgba(255,244,200,.95),rgba(255,226,160,.4) 55%,rgba(255,226,160,0));opacity:0;transition:opacity .7s;pointer-events:none;mix-blend-mode:screen}' +
    '.tri.scr .tri-glow{opacity:.18}.tri.open .tri-glow{opacity:.85}' +
    '.tri-hot{position:absolute;z-index:3;border-radius:999px;outline-offset:3px;transition:box-shadow .25s,background .25s}' +
    '.tri-hot:hover,.tri-hot:focus-visible{box-shadow:0 0 0 3px rgba(255,255,255,.85),0 0 34px rgba(255,226,160,.95);background:rgba(255,255,255,.12)}' +
    '.trs-cut{position:absolute;left:0;top:0;width:calc(var(--U)*128);height:auto;margin:calc(var(--U)*-30) 0 0 calc(var(--U)*-64);display:block;backface-visibility:visible;filter:drop-shadow(0 calc(var(--U)*2.4) calc(var(--U)*3) rgba(80,52,28,.38));pointer-events:none;-webkit-user-drag:none}' +
    '.trs-ph{position:absolute;inset:0;z-index:8;opacity:0;pointer-events:none;overflow:hidden;background:#f3e9d9}.trs-ph.on{pointer-events:auto}' +
    '.trs-ph .tri-cta2{position:absolute;left:50%;bottom:7%;transform:translateX(-50%);z-index:9;margin:0}' +
    '.trs-st.both .trs-cv{z-index:10}.trs-st.both .trs-skip{z-index:12}' +
    '.trs.stat .trs-ph{display:none}' +
    '.trs-st.phx .trs-title,.trs-st.phx .trs-skip+*{opacity:0!important;transition:opacity .3s}' +
    '.tri-cta{position:absolute;left:50%;bottom:7%;transform:translate(-50%,16px);z-index:9;opacity:0;pointer-events:none;transition:opacity .6s,transform .6s}' +
    '.tri.open .tri-cta{opacity:1;pointer-events:auto;transform:translate(-50%,0)}' +
    '.tri.stat .tri-cta{position:relative;left:auto;bottom:auto;transform:none;opacity:1;pointer-events:auto;display:block;margin:14px auto;width:max-content}' +
    '.trs.stat .tri-st,.trs.stat .tri{position:relative;height:auto;overflow:visible}' +
    '.trs.stat .tri-bl{display:none}.trs.stat .tri-fig{position:relative;left:auto;top:auto;transform:none;width:min(100%,1200px);margin:0 auto;-webkit-mask-image:none;mask-image:none}';


  /* עננים מציאותיים: צפיפות מרעש פרקטלי בתוך מעטפת של ענן (תחתית שטוחה, כיפה מלמעלה), הצללה לפי הצפיפות מול כיוון האור (מלמעלה), ושוליים רכים. נוצרים פעם אחת ואז זזים כתמונה בלבד */
  var CLOUDS = null;
  function makeClouds(lite) {
    if (CLOUDS) return CLOUDS;
    CLOUDS = [];
    var W = lite ? 440 : 780, H = Math.round(W * .5), sm = function (a, b, x) { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x) };
    for (var t = 0; t < 4; t++) {
      var seed = Math.random() * 1000, G = 128, tab = new Float32Array(G * G);
      for (var q = 0; q < tab.length; q++)tab[q] = Math.random();
      var vn = function (x, y) { var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf); function h(a, b) { return tab[((b & 127) * G + (a & 127))] } return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v };
      var fbm = function (x, y) { var a = .5, f = 1, r = 0; for (var o = 0; o < 6; o++) { r += a * vn(x * f + seed, y * f + seed * .7); f *= 2.05; a *= .5 } return r };
      var D = new Float32Array(W * H), yb = .8, wide = .85 + Math.random() * .12, hh = .5 + Math.random() * .18;
      for (var y = 0; y < H; y++)for (var x = 0; x < W; x++) {
        var nx = (x / W - .5) * 2 / wide, ny = y / H, top = yb - hh * Math.pow(Math.max(0, 1 - nx * nx), .6);
        var n = fbm(x / W * 5.2, y / H * 3.2), by = yb - .02 - .2 * Math.pow(Math.abs(nx), 2.2) + .16 * (fbm(x / W * 3 + 9, 1.7) - .5);
        var env = sm(top - .1, top + .12, ny) * (1 - sm(by - .08, by + .16, ny)) * sm(-1, -.55, nx) * sm(1, .55, nx);
        var mk = sm(0, .12, x / W) * sm(0, .12, 1 - x / W) * sm(0, .16, y / H) * sm(0, .1, 1 - y / H);
        D[y * W + x] = env * .62 + n * .95 - .5 - (1 - mk) * 1.2;
      }
      var cv = document.createElement('canvas'); cv.width = W; cv.height = H; var cx = cv.getContext('2d'), im = cx.createImageData(W, H), dx = -Math.round(W * .008), dy = -Math.round(H * .045);
      for (y = 0; y < H; y++)for (x = 0; x < W; x++) {
        var d = D[y * W + x], al = sm(0, .24, d); if (al <= 0) continue;
        var xl = Math.max(0, Math.min(W - 1, x + dx)), yl = Math.max(0, Math.min(H - 1, y + dy)), dl = D[yl * W + xl];
        var lit = sm(-.12, .1, d - dl) * .55 + .45, low = sm(.55, .95, y / H), dense = sm(.15, .7, d);
        var sh = Math.max(0, Math.min(1, lit - low * .42 - dense * .1 + .1)), wm = low * .55;
        var o = (y * W + x) * 4; im.data[o] = 204 + 51 * sh + wm * 22; im.data[o + 1] = 206 + 47 * sh + wm * 8; im.data[o + 2] = 226 + 27 * sh - wm * 26; im.data[o + 3] = Math.round(255 * al * (.82 + .18 * sm(.1, .5, d)));
      }
      cx.putImageData(im, 0, 0);
      var out = cv; try { if ('filter' in cx) { var c2 = document.createElement('canvas'); c2.width = W; c2.height = H; var y2 = c2.getContext('2d'); y2.filter = 'blur(.7px)'; y2.drawImage(cv, 0, 0); out = c2 } } catch (e) { }
      CLOUDS.push(out.toDataURL('image/png'));
    }
    return CLOUDS;
  }

  /* יהלום שקוף: גוף חצי-שקוף עם פאות בהירות, קווי חיתוך לבנים וזוהר קר */
  function drawDiamond(ctx, x, y, s, rot, a, c) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.globalAlpha = a;
    var T1 = [-.52 * s, -.8 * s], T2 = [.52 * s, -.8 * s], M = [0, -.8 * s], R = [s, -.2 * s], L = [-s, -.2 * s], B = [0, s], G1 = [-.34 * s, -.2 * s], G2 = [.34 * s, -.2 * s];
    function poly(pts, fill) { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (var k = 1; k < pts.length; k++)ctx.lineTo(pts[k][0], pts[k][1]); ctx.closePath(); ctx.fillStyle = fill; ctx.fill() }
    var tint = c ? c[2] : '#a9d3ee';
    ctx.shadowColor = 'rgba(190,228,255,.9)'; ctx.shadowBlur = s * .55;
    var g = ctx.createLinearGradient(-s, -s, s, s); g.addColorStop(0, 'rgba(255,255,255,.6)'); g.addColorStop(.5, 'rgba(225,240,252,.34)'); g.addColorStop(1, 'rgba(210,228,250,.5)');
    poly([T1, T2, R, B, L], g); ctx.shadowBlur = 0;
    poly([L, T1, G1], 'rgba(255,255,255,.62)'); poly([T1, M, G1], 'rgba(255,255,255,.2)'); poly([M, G2, G1], 'rgba(255,255,255,.5)'); poly([M, T2, G2], 'rgba(255,255,255,.24)'); poly([T2, R, G2], 'rgba(255,255,255,.55)');
    poly([L, G1, B], 'rgba(200,225,250,.38)'); poly([G1, G2, B], 'rgba(255,255,255,.3)'); poly([G2, R, B], 'rgba(170,205,240,.34)');
    ctx.globalAlpha = a * .5; poly([G1, M, G2], tint);
    ctx.globalAlpha = a; ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.lineWidth = Math.max(1, s * .07); ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(T1[0], T1[1]); ctx.lineTo(T2[0], T2[1]); ctx.lineTo(R[0], R[1]); ctx.lineTo(B[0], B[1]); ctx.lineTo(L[0], L[1]); ctx.closePath(); ctx.stroke();
    ctx.lineWidth = Math.max(.8, s * .045); ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.beginPath();
    ctx.moveTo(L[0], L[1]); ctx.lineTo(R[0], R[1]); ctx.moveTo(T1[0], T1[1]); ctx.lineTo(G1[0], G1[1]); ctx.moveTo(M[0], M[1]); ctx.lineTo(G1[0], G1[1]); ctx.moveTo(M[0], M[1]); ctx.lineTo(G2[0], G2[1]); ctx.moveTo(T2[0], T2[1]); ctx.lineTo(G2[0], G2[1]); ctx.moveTo(G1[0], G1[1]); ctx.lineTo(B[0], B[1]); ctx.moveTo(G2[0], G2[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
    ctx.restore();
  }

  function gemSvg(c, id) {
    return '<svg viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="g' + id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".55" stop-color="' + c[1] + '" stop-opacity=".42"/><stop offset="1" stop-color="' + c[2] + '" stop-opacity=".55"/></linearGradient></defs>' +
      '<polygon points="26,10 74,10 98,40 50,98 2,40" fill="url(#g' + id + ')" stroke="#fff" stroke-opacity=".9" stroke-width="2.4" stroke-linejoin="round"/>' +
      '<polygon points="2,40 26,10 33,40" fill="#fff" fill-opacity=".55"/><polygon points="50,10 66,40 34,40" fill="#fff" fill-opacity=".45"/><polygon points="74,10 98,40 66,40" fill="#fff" fill-opacity=".5"/><polygon points="2,40 33,40 50,98" fill="#cfe4f8" fill-opacity=".35"/><polygon points="66,40 98,40 50,98" fill="#a9c8ec" fill-opacity=".3"/>' +
      '<polyline points="2,40 98,40" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="1.8"/><polyline points="26,10 33,40 50,10 66,40 74,10" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="1.8"/><polyline points="33,40 50,98 66,40" fill="none" stroke="#fff" stroke-opacity=".65" stroke-width="1.6"/></svg>';
  }
  var lockSvg = '<svg viewBox="0 0 60 80" aria-hidden="true"><defs><linearGradient id="trsbz" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e2b877"/><stop offset=".5" stop-color="#a87a3d"/><stop offset="1" stop-color="#6d4a1f"/></linearGradient></defs>' +
    '<g class="sh"><path d="M14 38 V24 a16 16 0 0 1 32 0 V38" fill="none" stroke="#9aa3a8" stroke-width="7" stroke-linecap="round"/></g>' +
    '<rect x="4" y="36" width="52" height="40" rx="9" fill="url(#trsbz)" stroke="#5a3b16" stroke-width="2"/><rect x="9" y="41" width="42" height="30" rx="6" fill="none" stroke="rgba(255,235,190,.5)" stroke-width="1.6"/>' +
    '<circle cx="30" cy="52" r="5.5" fill="#2c1b08"/><path d="M27.5 54 h5 l2 12 h-9 z" fill="#2c1b08"/></svg>';
  var sealSvg = '<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48" fill="#fff" stroke="#e9dfd0" stroke-width="2"/><circle cx="50" cy="50" r="40" fill="none" stroke="#4C5A63" stroke-width="1.4" stroke-dasharray="2 3"/>' +
    '<circle cx="50" cy="40" r="7" fill="#4C5A63"/><path d="M46.5 44 h7 l2.4 18 h-11.8 z" fill="#4C5A63"/>' +
    '<text x="50" y="76" text-anchor="middle" font-size="13" font-weight="800" fill="#4C5A63" font-family="inherit">מכירה סינית</text></svg>';

  function build(o) {
    var c = o.cfg || {}, title = c.title || o.title || '', org = c.org || '';
    var L = [c.l1 || 'האוצרות מחכים לך', c.l2 || 'כל כרטיס הוא חלק מהאוצרות', c.l3 || 'מי יזכה באוצרות?', c.l4 || 'המפתח לאוצרות אצלך'];
    var cta = c.cta || 'בחרו חבילה';
    var both = c.kind === 'both' && /^https:\/\//.test(c.pic || ''), hot = /^\d{1,3}(\.\d)?(,\d{1,3}(\.\d)?){3}$/.test(c.hot || '') ? c.hot.split(',').map(Number) : null;
    var main = (window.innerWidth < window.innerHeight * .9 && c.pic2) ? c.pic2 : c.pic;
    var cutOk = /^(https:\/\/|\/assets\/[\w.-]+$)/.test(c.cut || '');
    var cloud = '';
    var CL = [[-3.4, 1.7, 52.7, 28.9, 0], [35.2, -1.7, 59.5, 34.0, 1], [68.3, 2.5, 49.3, 27.2, 0], [-9.8, 18.7, 47.6, 23.8, 1], [57.0, 17.0, 56.1, 25.5, 0], [24.5, 10.2, 51.0, 28.9, 1], [81.6, 11.9, 40.8, 22.1, 1]];
    CL.forEach(function (q, i) { cloud += '<div class="trs-cl" data-i="' + i + '" style="left:' + q[0] + '%;top:' + q[1] + '%;width:' + q[2] + '%;height:' + q[3] + '%"><i style="--dur:' + (11 + i * 1.7) + 's;animation-delay:-' + i * 2 + 's"></i></div>' });
    var gems = '', n = S.lite ? 9 : 16;
    for (var i = 0; i < n; i++) {
      var gx = (Math.random() * 2 - 1) * (W / 2 - 9), gz = (Math.random() * 2 - 1) * (D / 2 - 9), st = Math.random() < .4 ? Math.random() * 13 : 0, sz = 8 + Math.random() * 7;
      gems += '<div class="trs-gem" data-x="' + gx.toFixed(1) + '" data-y="' + (H / 2 - sz * .5 - 2 - st).toFixed(1) + '" data-z="' + gz.toFixed(1) + '" style="width:calc(var(--U)*' + sz.toFixed(1) + ');height:calc(var(--U)*' + sz.toFixed(1) + ');margin:calc(var(--U)*-' + (sz / 2).toFixed(2) + ') 0 0 calc(var(--U)*-' + (sz / 2).toFixed(2) + ');--tw:' + (1.4 + Math.random() * 2).toFixed(2) + 's;--td:-' + (Math.random() * 3).toFixed(2) + 's">' + gemSvg(GEMS[i % GEMS.length], i) + '<b></b></div>';
    }
    var h = '<div class="trs-wrap"><div class="trs-st' + (both ? ' both' : '') + '" aria-hidden="false">' +
      '<div class="trs-bg" aria-hidden="true"><div class="trs-arch a1"></div><div class="trs-arch a2"></div><div class="trs-arch a3"></div><div class="trs-beam"></div><div class="trs-floor"></div></div>' +
      '<button class="trs-skip" type="button">לרכישה ↓</button>' +
      '<div class="trs-title">' + (/^(https:\/\/|\/assets\/[\w.-]+$)/.test(c.logo || '') ? '<img class="trs-logo" style="--lsz:' + (Math.max(40, Math.min(180, +c.lsz || 100)) / 100) + ';--lx:' + Math.max(-50, Math.min(50, +c.lx || 0)) + '" alt="' + esc([title, org].filter(Boolean).join(' - ')) + '" src="' + esc(c.logo) + '" decoding="async">' : (org ? '<span class="trs-org">' + esc(org) + '</span><br>' : '') + '<h2 class="trs-h">' + esc(title) + '</h2>') + '</div>' +
      '<div class="trs-clouds" aria-hidden="true">' + cloud + '</div>' +
      '<canvas class="trs-cv" aria-hidden="true"></canvas>' +
      '<div class="trs-obj" aria-hidden="true"><div class="trs-glow"></div><div class="trs-shadow"></div><div class="trs-dust"></div>' +
      '<div class="trs-persp"><div class="trs-tilt"><div class="trs-spin">' +
      (cutOk ? '<img class="trs-cut" alt="" src="' + esc(c.cut) + '" decoding="async">' :
        '<div class="trs-f fl"></div>' +
        '<div class="trs-f gl bk"></div><div class="trs-f gl lf sd"></div><div class="trs-f gl rt sd"></div>' + gems + '<div class="trs-f gl tp"></div>' +
        '<div class="trs-f gl fr"><div class="trs-lock">' + lockSvg + '</div><div class="trs-seal">' + sealSvg + '</div></div>') +
      '</div></div></div></div>' +
      '<div class="trs-lines"><div class="trs-ln top" data-k="0">' + esc(L[0]) + '</div><div class="trs-ln" data-k="1">' + esc(L[1]) + '</div><div class="trs-ln" data-k="2">' + esc(L[2]) + '</div><div class="trs-ln" data-k="3">' + esc(L[3]) + '<br><a class="trs-cta" href="#pkgs">' + esc(cta) + '</a></div></div>' +
      (c.pic ? '<img class="trs-pic" src="' + esc(c.pic) + '" alt="' + esc(title) + '" loading="lazy">' : '') +
      (both ? '<div class="trs-ph"><img class="tri-bl" alt="" aria-hidden="true" src="' + esc(main) + '"><div class="tri-fig"><img alt="' + esc(title) + '" src="' + esc(main) + '" decoding="async">' +
        (hot ? '<a class="tri-hot" href="#pkgs" aria-label="' + esc(cta) + '" style="left:' + hot[0] + '%;top:' + hot[1] + '%;width:' + hot[2] + '%;height:' + hot[3] + '%"></a>' : '') + '</div>' +
        (hot ? '' : '<a class="trs-cta tri-cta2" href="#pkgs">' + esc(cta) + '</a>') + '</div>' : '') +
      '<div class="trs-hint">גללו למטה</div>' +
      '</div></div><p class="trs-sr">' + esc([title, org].concat(L).filter(Boolean).join('. ')) + '</p>';
    return h;
  }

  function setup(el, o) {
    var c = o.cfg || {};
    el.innerHTML = build(o);
    var st = el.querySelector('.trs-st'), wrap = el.querySelector('.trs-wrap'), obj = el.querySelector('.trs-obj'), spin = el.querySelector('.trs-spin'), cv = el.querySelector('.trs-cv'), ctx = cv.getContext('2d');
    var both = !!el.querySelector('.trs-ph'), ph = el.querySelector('.trs-ph'), pfig = ph && ph.querySelector('.tri-fig'), pim = pfig && pfig.querySelector('img');
    var cutMode = !!el.querySelector('.trs-cut');
    var gemsEl = [].slice.call(el.querySelectorAll('.trs-gem')), clouds = [].slice.call(el.querySelectorAll('.trs-cl')), lines = [].slice.call(el.querySelectorAll('.trs-ln'));
    if (c.c1) st.style.setProperty('--c1', c.c1);
    if (c.c2) st.style.setProperty('--c2', c.c2);
    try { var CT = makeClouds(S.lite); [].forEach.call(el.querySelectorAll('.trs-cl i'), function (n, k) { n.classList.add('tx'); n.style.backgroundImage = 'url(' + CT[k % CT.length] + ')' }) } catch (e) { }
    function target() { return document.querySelector('.pkgsec') || document.getElementById('main') || el.nextElementSibling }
    function go() { var t = target(); if (t) { var y = t.getBoundingClientRect().top + window.pageYOffset - 10; window.scrollTo({ top: y, behavior: 'smooth' }) } }
    el.querySelector('.trs-skip').onclick = go;
    [].forEach.call(el.querySelectorAll('.trs-cta,.tri-hot'), function (a) { a.onclick = function (e) { e.preventDefault(); go() } });
    var U = 6, VW = 0, VH = 0, dpr = 1;
    function size() {
      VW = window.innerWidth; VH = window.innerHeight; U = Math.max(2.2, Math.min(VW * .88 / BW, VH * .5 / 72));
      st.style.setProperty('--U', U.toFixed(3) + 'px');
      wrap.style.setProperty('--trh', (both ? (VW < 700 ? 430 : 460) : (VW < 700 ? 330 : 380)) + 'vh');
      if (pfig) { var pt = VW < VH * .9, par = (pim.naturalWidth && pim.naturalHeight) ? pim.naturalWidth / pim.naturalHeight : 1.777, hasP2 = pt && c.pic2; pfig.style.setProperty('--fw', (pt ? (hasP2 ? Math.min(VW, VH * par) : VW * 1.65) : Math.min(VW, VH * par)) + 'px'); pfig.style.setProperty('--ar', par) }
      dpr = Math.min(window.devicePixelRatio || 1, VW < 700 ? 1.5 : 2); cv.width = Math.round(VW * dpr); cv.height = Math.round(VH * dpr);
      gemsEl.forEach(function (g) { g._p = null });
    }
    size(); if (pim) pim.addEventListener('load', size);
    var onResize = function () { size(); frame(performance.now(), true) };
    window.addEventListener('resize', onResize);
    /* חלקיקים */
    var flash = null, P = [], burstDone = false, opened = false, landed = false, amb = [];
    function burst() {
      var r = obj.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2 - U * 6, n = S.lite ? 28 : (VW < 700 ? 56 : 96); flash = { t: 0, x: cx, y: cy };
      for (var i = 0; i < n; i++) {
        var a = Math.random() * Math.PI * 2, sp = (VW * (.35 + Math.random() * .75)) * (.6 + Math.random() * .8);
        P.push({ x: cx + (Math.random() - .5) * U * 40, y: cy + (Math.random() - .5) * U * 14, vx: Math.cos(a) * sp * .85, vy: Math.sin(a) * sp * .8 - VH * .55, s: (9 + Math.random() * 15) * (VW < 700 ? .75 : 1.3), rot: Math.random() * 6.28, vr: (Math.random() - .5) * 8, c: GEMS[i % GEMS.length], t: 0, tw: Math.random() * 6.28, hold: 1.8 + Math.random() * 1.6, tx: VW * (.04 + Math.random() * .92), ty: VH * (.1 + Math.random() * .8) });
      }
    }
    function drawGem(x, y, s, rot, c, a) { drawDiamond(ctx, x, y, s, rot, a, c) }
    function star(x, y, s, a) {
      ctx.save(); ctx.translate(x, y); ctx.globalAlpha = a; ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(255,230,160,.95)'; ctx.shadowBlur = s * 1.2;
      ctx.beginPath(); ctx.moveTo(0, -s); ctx.quadraticCurveTo(s * .12, -s * .12, s, 0); ctx.quadraticCurveTo(s * .12, s * .12, 0, s); ctx.quadraticCurveTo(-s * .12, s * .12, -s, 0); ctx.quadraticCurveTo(-s * .12, -s * .12, 0, -s); ctx.fill(); ctx.restore();
    }
    function ambient() { amb = []; var n = S.lite ? 10 : 26; for (var i = 0; i < n; i++)amb.push({ x: Math.random(), y: .1 + Math.random() * .8, s: 5 + Math.random() * 9, ph: Math.random() * 6.28, sp: .8 + Math.random() * 1.6 }) }
    ambient();
    /* מצב */
    var p = 0, cur = 0, spinAcc = 0, last = 0, time = 0, hitAt = -1, inView = true, seen = false, fadeOut = 0;
    function scrollP() { var r = wrap.getBoundingClientRect(), tot = r.height - VH; return tot > 0 ? clamp(-r.top / tot, 0, 1) : 1 }
    function frame(now, force) {
      var dt = clamp(last ? (now - last) / 1000 : .016, 0, .05); last = now; time += dt;
      var raw = scrollP(), np = both ? clamp(raw / .8, 0, 1) : raw; p = np;
      /* שלבים */
      var t = clamp((p - .1) / .52, 0, 1), te = ease(t), tl = clamp((p - .62) / .1, 0, 1);
      var ob = obj, y, sc;
      y = lerp(-VH * .5, 0, te); sc = lerp(.06, 1, Math.pow(t, 1.5));
      var sq = 0;
      if (p >= .62) { var b = clamp((p - .62) / .09, 0, 1); sq = Math.sin(b * Math.PI * 3.2) * Math.exp(-b * 3.4) * .08 }
      var bob = p >= .66 ? Math.sin(time * 1.6) * U * .9 : 0;
      ob.style.opacity = String(p < .1 ? clamp(p / .06, 0, 1) : 1);
      var emerge = 1 - clamp((t - .06) / .6, 0, 1), eb = emerge * emerge * (3 - 2 * emerge);
      ob.style.filter = eb > .01 ? 'brightness(' + (1 + 1.9 * eb).toFixed(3) + ') saturate(' + (1 - .75 * eb).toFixed(3) + ') blur(' + (1.6 * eb).toFixed(2) + 'px)' : 'none';
      ob.style.transform = 'translate3d(0,' + (y + bob).toFixed(1) + 'px,0) scale(' + (sc * (1 + sq * .6)).toFixed(4) + ',' + (sc * (1 - sq)).toFixed(4) + ')';
      /* סיבוב */
      var des;
      if (p < .62) { des = 720 * ease(t); spinAcc = 0; cur = des }
      else if (p < .76) { spinAcc += dt * 34; des = 720 + spinAcc; cur = des }
      else { var tg = Math.ceil((720 + spinAcc) / 360) * 360; cur += (tg - cur) * (1 - Math.exp(-dt * 5)); if (Math.abs(tg - cur) < .6) cur = tg }
      if (cutMode) { var sw = p < .62 ? Math.sin(t * 9.4) * 26 * (1 - .75 * t) : Math.sin(time * 1.2) * 2.4 * clamp((.8 - p) / .18, 0, 1); cur = sw }
      spin.style.transform = cutMode ? 'rotateY(' + cur.toFixed(2) + 'deg) rotateZ(' + (cur * .1).toFixed(2) + 'deg)' : 'rotateY(' + cur.toFixed(2) + 'deg)';
      spin.style.setProperty('--ry', (-cur).toFixed(2) + 'deg');
      for (var i = 0; i < gemsEl.length; i++) {
        var g = gemsEl[i]; if (!g._p) g._p = [+g.dataset.x, +g.dataset.y, +g.dataset.z];
        var fl = Math.sin(time * 1.4 + i) * .9;
        g.style.transform = 'translate3d(' + (g._p[0] * U).toFixed(1) + 'px,' + ((g._p[1] + fl) * U).toFixed(1) + 'px,' + (g._p[2] * U).toFixed(1) + 'px) rotateY(' + (-cur).toFixed(2) + 'deg) rotateX(13deg)';
      }
      /* ענני */
      var cl = clamp((p - .22) / .4, 0, 1);
      for (i = 0; i < clouds.length; i++) {
        var dir = i % 2 ? 1 : -1, ca = clouds[i];
        ca.style.opacity = String(p < .005 ? 1 : (1 - ease(cl)).toFixed(3));
        ca.style.transform = 'translate3d(' + (dir * cl * (14 + i * 5)).toFixed(1) + 'vw,' + (-cl * (6 + i * 2)).toFixed(1) + 'vh,0) scale(' + (1 + cl * .25).toFixed(3) + ')';
      }
      /* טקסטים */
      var on = [p < .14, p >= .16 && p < .44, p >= .46 && p < .78, p >= .8];
      var pa = 0; if (both) { pa = ease(clamp((raw - .8) / .12, 0, 1)); ph.style.opacity = pa.toFixed(3); ph.classList.toggle('on', pa > .9); st.classList.toggle('phx', pa > .02); pfig.style.setProperty('--z', (1.1 - .1 * pa).toFixed(4)) }
      for (i = 0; i < 4; i++)lines[i].classList.toggle('on', on[i] && pa < .02);
      /* מצבי מחלקה */
      var isLand = p >= .62, isOpen = p >= .8;
      st.classList.toggle('land', isLand); st.classList.toggle('scr', p > .02); st.classList.toggle('open', isOpen);
      if (isLand && !landed) { landed = true; obj.classList.add('hit'); hitAt = time }
      if (!isLand && landed) { landed = false; obj.classList.remove('hit') }
      if (isOpen && !opened && (cutMode || Math.abs(cur - Math.round(cur / 360) * 360) < 25)) { opened = true; obj.classList.add('open'); setTimeout(function () { if (opened && !burstDone && S) { burstDone = true; burst() } }, 380) }
      if (!isOpen && p < .76 && opened) { opened = false; burstDone = false; obj.classList.remove('open'); fadeOut = Math.max(fadeOut, 1) }
      if (p > .9 && !seen) { seen = true; try { if (c.once) sessionStorage.setItem('trs-' + (o.slug || ''), '1') } catch (e) { } }
      /* קנבס */
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, VW, VH);
      if (flash) { flash.t += dt; var fa = 1 - flash.t / .7; if (fa <= 0) flash = null; else { var fr = (1 - fa) * Math.max(VW, VH) * .55 + 20, fg = ctx.createRadialGradient(flash.x, flash.y, 0, flash.x, flash.y, fr); fg.addColorStop(0, 'rgba(255,248,214,' + (fa * .9).toFixed(3) + ')'); fg.addColorStop(1, 'rgba(255,248,214,0)'); ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(flash.x, flash.y, fr, 0, 6.2832); ctx.fill() } }
      var gAcc = VH * 1.3;
      for (i = P.length - 1; i >= 0; i--) {
        var q = P[i]; q.t += dt;
        if (q.t < q.hold) { q.vy += gAcc * dt; q.vx *= (1 - dt * .9); q.vy *= (1 - dt * .5) }
        else { q.vx += (q.tx - q.x) * 1.6 * dt; q.vy += (q.ty - q.y) * 1.6 * dt; q.vx *= (1 - dt * 3.2); q.vy *= (1 - dt * 3.2); q.vy += Math.sin(time * 1.3 + q.tw) * 16 * dt; q.vx += Math.cos(time * 1.1 + q.tw) * 12 * dt }
        q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt * (q.t < q.hold ? 1 : .25);
        if (q.x < 10) { q.x = 10; q.vx = Math.abs(q.vx) * .5 } else if (q.x > VW - 10) { q.x = VW - 10; q.vx = -Math.abs(q.vx) * .5 }
        if (q.y > VH - 14) { q.y = VH - 14; q.vy = -Math.abs(q.vy) * .35; q.vx *= .7 }
        if (q.y < 8) { q.y = 8; q.vy = Math.abs(q.vy) * .4 }
        var al = (1 - fadeOut) * (q.t < q.hold ? 1 : .78 + Math.sin(time * 2 + q.tw) * .2);
        drawGem(q.x, q.y, q.s, q.rot, q.c, clamp(al, 0, 1));
        if (q.t > q.hold) star(q.x + q.s * .4, q.y - q.s * .5, q.s * (.35 + .35 * Math.max(0, Math.sin(time * 3 + q.tw * 2))), clamp(al, 0, 1) * Math.max(0, Math.sin(time * 3 + q.tw * 2)));
      }
      if (fadeOut > 0) { fadeOut += dt * .9; if (fadeOut >= 2) { P.length = 0; fadeOut = 0 } }
      { var a0 = isLand ? clamp(.4 + (p - .62) / .12, .4, 1) : .4; for (i = 0; i < amb.length; i++) { var m = amb[i], sa = Math.max(0, Math.sin(time * m.sp + m.ph)); star(m.x * VW, m.y * VH, m.s * (.4 + sa), a0 * sa * .9) } }
    }
    var raf = 0, io = null, vis = function () { };
    function loop(now) { raf = 0; if (!S || S.el !== el) return; frame(now / 1000 * 1000); if (inView && !document.hidden) raf = requestAnimationFrame(loop) }
    function kick() { if (!raf && inView && !document.hidden) { last = 0; raf = requestAnimationFrame(loop) } }
    if ('IntersectionObserver' in window) { io = new IntersectionObserver(function (e) { inView = e[0].isIntersecting; if (inView) kick() }, { threshold: 0 }); io.observe(el) }
    vis = function () { if (!document.hidden) kick() }; document.addEventListener('visibilitychange', vis);
    var onScroll = function () { kick() }; window.addEventListener('scroll', onScroll, { passive: true });
    /* הקשה על האוצר = פתיחה */
    obj.onclick = function () { if (p < .8) { var tot = wrap.getBoundingClientRect().height - VH, top = wrap.getBoundingClientRect().top + window.pageYOffset; window.scrollTo({ top: top + tot * (both ? .66 : .86), behavior: 'smooth' }) } };
    frame(performance.now(), true); kick();
    return function () { if (raf) cancelAnimationFrame(raf); if (io) io.disconnect(); window.removeEventListener('resize', onResize); window.removeEventListener('scroll', onScroll); document.removeEventListener('visibilitychange', vis); el.innerHTML = '' };
  }

  /* סצנה סטטית: אותם טקסטים והאוצר פתוח, בלי תנועה */
  function setupStatic(el, o) {
    var c = o.cfg || {};
    el.classList.add('stat'); el.innerHTML = build(o);
    var st = el.querySelector('.trs-st'); if (c.c1) st.style.setProperty('--c1', c.c1); if (c.c2) st.style.setProperty('--c2', c.c2);
    var U = Math.max(2.2, Math.min(window.innerWidth * .88 / BW, 4.6)); st.style.setProperty('--U', U + 'px');
    var obj = el.querySelector('.trs-obj'); obj.classList.add('open'); obj.style.transform = 'none';
    el.querySelector('.trs-spin').style.transform = 'rotateY(0deg)';
    [].forEach.call(el.querySelectorAll('.trs-gem'), function (g) { g.style.transform = 'translate3d(' + (+g.dataset.x * U) + 'px,' + (+g.dataset.y * U) + 'px,' + (+g.dataset.z * U) + 'px)' });
    var go = function () { var t = document.querySelector('.pkgsec') || document.getElementById('main'); if (t) t.scrollIntoView({ behavior: 'auto', block: 'start' }) };
    var cta = el.querySelector('.trs-cta'); if (cta) cta.onclick = function (e) { e.preventDefault(); go() };
    return function () { el.classList.remove('stat'); el.innerHTML = '' };
  }


  /* ===== מצב תמונה ===== */
  function setupImage(el, o, isStatic) {
    var c = o.cfg || {}, title = c.title || o.title || '', cta = c.cta || 'בחרו חבילה';
    var hot = /^\d{1,3}(\.\d)?(,\d{1,3}(\.\d)?){3}$/.test(c.hot || '') ? c.hot.split(',').map(Number) : null;
    var port = window.innerWidth < window.innerHeight * 0.9, src2 = port && c.pic2 ? c.pic2 : '';
    var main = src2 || c.pic;
    if (isStatic) el.classList.add('stat');
    el.innerHTML = '<div class="trs-wrap"><div class="trs-st tri' + (isStatic ? ' stat' : '') + '">' +
      (isStatic ? '' : '<img class="tri-bl" alt="" aria-hidden="true" src="' + esc(main) + '">') +
      '<div class="tri-fig"><img alt="' + esc(title) + '" src="' + esc(main) + '" decoding="async"><div class="tri-glow"></div>' +
      (hot ? '<a class="tri-hot" href="#pkgs" aria-label="' + esc(cta) + '" style="left:' + hot[0] + '%;top:' + hot[1] + '%;width:' + hot[2] + '%;height:' + hot[3] + '%"></a>' : '') + '</div>' +
      '<canvas class="trs-cv" aria-hidden="true"></canvas>' +
      '<button class="trs-skip" type="button">לרכישה ↓</button>' +
      (hot ? '' : '<a class="trs-cta tri-cta" href="#pkgs">' + esc(cta) + '</a>') +
      (isStatic ? '' : '<div class="trs-hint">גללו למטה</div>') +
      '</div></div><p class="trs-sr">' + esc([title, c.org].concat([c.l1, c.l2, c.l3, c.l4]).filter(Boolean).join('. ')) + '</p>';
    var st = el.querySelector('.trs-st'), wrap = el.querySelector('.trs-wrap'), fig = el.querySelector('.tri-fig'), im = fig.querySelector('img'), cv = el.querySelector('.trs-cv'), ctx = cv.getContext('2d');
    if (c.c1) st.style.setProperty('--c1', c.c1);
    function target() { return document.querySelector('.pkgsec') || document.getElementById('main') || el.nextElementSibling }
    function go() { var t = target(); if (t) window.scrollTo({ top: t.getBoundingClientRect().top + window.pageYOffset - 10, behavior: isStatic ? 'auto' : 'smooth' }) }
    el.querySelector('.trs-skip').onclick = go;
    [].forEach.call(el.querySelectorAll('.trs-cta,.tri-hot'), function (a) { a.onclick = function (e) { e.preventDefault(); go() } });
    if (isStatic) { return function () { el.classList.remove('stat'); el.innerHTML = '' } }
    var VW = 0, VH = 0, dpr = 1, ar = 1.777, P = [], flash = null, opened = false, fadeOut = 0, last = 0, time = 0, p = 0, amb = [], seen = false, inView = true, raf = 0, io = null;
    function size() {
      VW = window.innerWidth; VH = window.innerHeight; var pt = VW < VH * .9;
      ar = (im.naturalWidth && im.naturalHeight) ? im.naturalWidth / im.naturalHeight : 1.777;
      var fw = pt ? (src2 ? Math.min(VW, VH * ar) : VW * 1.65) : Math.min(VW, VH * ar);
      fig.style.setProperty('--fw', fw + 'px'); fig.style.setProperty('--ar', ar);
      wrap.style.setProperty('--trh', (pt ? 300 : 280) + 'vh');
      dpr = Math.min(window.devicePixelRatio || 1, pt ? 1.5 : 2); cv.width = Math.round(VW * dpr); cv.height = Math.round(VH * dpr);
    }
    size(); im.addEventListener('load', size);
    var onResize = function () { size(); frame(performance.now()) }; window.addEventListener('resize', onResize);
    var n = S.lite ? 12 : 30; for (var i = 0; i < n; i++)amb.push({ x: Math.random(), y: .35 + Math.random() * .6, s: 5 + Math.random() * 9, ph: Math.random() * 6.28, sp: .8 + Math.random() * 1.6 });
    function lockXY() { var r = fig.getBoundingClientRect(), ox = parseFloat(getComputedStyle(fig).getPropertyValue('--ox')) || 48.5, oy = parseFloat(getComputedStyle(fig).getPropertyValue('--oy')) || 60; return [r.left + r.width * ox / 100, r.top + r.height * oy / 100, r.width] }
    function burst() {
      var L = lockXY(), cx = L[0], cy = L[1], k = S.lite ? 26 : (VW < 700 ? 50 : 90); flash = { t: 0, x: cx, y: cy };
      for (var i = 0; i < k; i++) {
        var a = Math.random() * Math.PI * 2, sp = (VW * (.35 + Math.random() * .75)) * (.6 + Math.random() * .8);
        P.push({ x: cx + (Math.random() - .5) * L[2] * .3, y: cy + (Math.random() - .5) * L[2] * .06, vx: Math.cos(a) * sp * .85, vy: Math.sin(a) * sp * .8 - VH * .55, s: (9 + Math.random() * 15) * (VW < 700 ? .75 : 1.3), rot: Math.random() * 6.28, vr: (Math.random() - .5) * 8, c: GEMS[i % GEMS.length], t: 0, tw: Math.random() * 6.28, hold: 1.8 + Math.random() * 1.6, tx: VW * (.04 + Math.random() * .92), ty: VH * (.1 + Math.random() * .8) });
      }
    }
    function drawGem(x, y, s, rot, c, a) { drawDiamond(ctx, x, y, s, rot, a, c) }
    function star(x, y, s, a) {
      ctx.save(); ctx.translate(x, y); ctx.globalAlpha = a; ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(255,230,160,.95)'; ctx.shadowBlur = s * 1.2;
      ctx.beginPath(); ctx.moveTo(0, -s); ctx.quadraticCurveTo(s * .12, -s * .12, s, 0); ctx.quadraticCurveTo(s * .12, s * .12, 0, s); ctx.quadraticCurveTo(-s * .12, s * .12, -s, 0); ctx.quadraticCurveTo(-s * .12, -s * .12, 0, -s); ctx.fill(); ctx.restore();
    }
    function scrollP() { var r = wrap.getBoundingClientRect(), tot = r.height - VH; return tot > 0 ? clamp(-r.top / tot, 0, 1) : 1 }
    function frame(now) {
      var dt = clamp(last ? (now - last) / 1000 : .016, 0, .05); last = now; time += dt; p = scrollP();
      var z = 1 + (VW < VH * .9 ? .07 : .16) * ease(clamp(p / .55, 0, 1)); fig.style.setProperty('--z', z.toFixed(4));
      fig.style.setProperty('--br', (1 + .07 * clamp((p - .5) / .15, 0, 1)).toFixed(3));
      st.classList.toggle('scr', p > .02);
      var isOpen = p >= .58;
      if (isOpen && !opened) { opened = true; st.classList.add('open'); setTimeout(function () { if (opened && S && !P.length) burst() }, 250) }
      if (!isOpen && p < .45 && opened) { opened = false; st.classList.remove('open'); fadeOut = Math.max(fadeOut, 1) }
      if (p > .9 && !seen) { seen = true; try { if (c.once) sessionStorage.setItem('trs-' + (o.slug || ''), '1') } catch (e) { } }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, VW, VH);
      if (flash) { flash.t += dt; var fa = 1 - flash.t / .7; if (fa <= 0) flash = null; else { var fr = (1 - fa) * Math.max(VW, VH) * .55 + 20, fg = ctx.createRadialGradient(flash.x, flash.y, 0, flash.x, flash.y, fr); fg.addColorStop(0, 'rgba(255,248,214,' + (fa * .9).toFixed(3) + ')'); fg.addColorStop(1, 'rgba(255,248,214,0)'); ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(flash.x, flash.y, fr, 0, 6.2832); ctx.fill() } }
      var gAcc = VH * 1.3;
      for (var i = P.length - 1; i >= 0; i--) {
        var q = P[i]; q.t += dt;
        if (q.t < q.hold) { q.vy += gAcc * dt; q.vx *= (1 - dt * .9); q.vy *= (1 - dt * .5) }
        else { q.vx += (q.tx - q.x) * 1.6 * dt; q.vy += (q.ty - q.y) * 1.6 * dt; q.vx *= (1 - dt * 3.2); q.vy *= (1 - dt * 3.2); q.vy += Math.sin(time * 1.3 + q.tw) * 16 * dt; q.vx += Math.cos(time * 1.1 + q.tw) * 12 * dt }
        q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt * (q.t < q.hold ? 1 : .25);
        if (q.x < 10) { q.x = 10; q.vx = Math.abs(q.vx) * .5 } else if (q.x > VW - 10) { q.x = VW - 10; q.vx = -Math.abs(q.vx) * .5 }
        if (q.y > VH - 14) { q.y = VH - 14; q.vy = -Math.abs(q.vy) * .35; q.vx *= .7 }
        if (q.y < 8) { q.y = 8; q.vy = Math.abs(q.vy) * .4 }
        var al = (1 - fadeOut) * (q.t < q.hold ? 1 : .78 + Math.sin(time * 2 + q.tw) * .2);
        drawGem(q.x, q.y, q.s, q.rot, q.c, clamp(al, 0, 1));
        if (q.t > q.hold) star(q.x + q.s * .4, q.y - q.s * .5, q.s * (.35 + .35 * Math.max(0, Math.sin(time * 3 + q.tw * 2))), clamp(al, 0, 1) * Math.max(0, Math.sin(time * 3 + q.tw * 2)));
      }
      if (fadeOut > 0) { fadeOut += dt * .9; if (fadeOut >= 2) { P.length = 0; fadeOut = 0 } }
      for (i = 0; i < amb.length; i++) { var m = amb[i], sa = Math.max(0, Math.sin(time * m.sp + m.ph)); star(m.x * VW, m.y * VH, m.s * (.4 + sa), .9 * sa) }
    }
    function loop(now) { raf = 0; if (!S || S.el !== el) return; frame(now); if (inView && !document.hidden) raf = requestAnimationFrame(loop) }
    function kick() { if (!raf && inView && !document.hidden) { last = 0; raf = requestAnimationFrame(loop) } }
    if ('IntersectionObserver' in window) { io = new IntersectionObserver(function (e) { inView = e[0].isIntersecting; if (inView) kick() }, { threshold: 0 }); io.observe(el) }
    var vis = function () { if (!document.hidden) kick() }; document.addEventListener('visibilitychange', vis);
    var onScroll = function () { kick() }; window.addEventListener('scroll', onScroll, { passive: true });
    fig.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('.tri-hot')) return; if (p < .6) { var r = wrap.getBoundingClientRect(), tot = r.height - VH; window.scrollTo({ top: r.top + window.pageYOffset + tot * .7, behavior: 'smooth' }) } });
    frame(performance.now()); kick();
    return function () { if (raf) cancelAnimationFrame(raf); if (io) io.disconnect(); window.removeEventListener('resize', onResize); window.removeEventListener('scroll', onScroll); document.removeEventListener('visibilitychange', vis); el.innerHTML = '' };
  }

  function start(o) {
    stop();
    if (!o || !o.el) return;
    if (!document.getElementById('trs-css')) { var s = document.createElement('style'); s.id = 'trs-css'; s.textContent = CSS + CSS2; document.head.appendChild(s) }
    var cfg = o.cfg || {};
    try { if (cfg.once && sessionStorage.getItem('trs-' + (o.slug || '')) && !o.force) { o.el.style.display = 'none'; return } } catch (e) { }
    o.el.style.display = '';
    var rm = window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches;
    var lite = (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) || (navigator.deviceMemory && navigator.deviceMemory <= 1);
    S = { el: o.el, lite: !!lite };
    var hasPic = /^https:\/\//.test(cfg.pic || '');
    S.off = (hasPic && (cfg.kind === 'image' || (rm && cfg.kind === 'both'))) ? setupImage(o.el, o, rm) : (rm ? setupStatic(o.el, o) : setup(o.el, o));
  }
  function stop() { if (S && S.off) { try { S.off() } catch (e) { } } S = null }
  window.MLIntro = { start: start, stop: stop };
})();
