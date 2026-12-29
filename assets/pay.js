/* חלון תשלום משותף (לעמודים שאינם בונה הלוח, למשל ברכות והזמנות).
   אותם אמצעי תשלום כמו בבונה הלוח: נדרים פלוס (טופס מוטמע), SUMIT וכרטיס דרך PayPal. הבחירה ביניהם בדף הניהול.
   MLPay.open({ title, sub, body: {plan, ...}, email, onPaid(orderId) })
   body נשלח ל-/api/checkout כמו שהוא (למשל plan:'greet', tpl, v, state). */
(function(){
'use strict';
/* תוקף הכרטיס בשדות שלנו (חודש ושנה) במקום השדה של נדרים (iframe עם Tokef=Hide). נשלח כ-Tokef (MMYY) ב-FinishTransaction2 */
window.NExp=window.NExp||{h:function(p,c){var y=new Date().getFullYear(),Y='',M='';for(var i=0;i<16;i++)Y+='<option value="'+String(y+i).slice(2)+'">'+(y+i)+'</option>';for(var k=1;k<=12;k++){var s=('0'+k).slice(-2);M+='<option value="'+s+'">'+s+'</option>'}return '<div class="'+(c||'')+'" id="'+p+'w" role="group" aria-label="תוקף הכרטיס"><span style="display:block">תוקף הכרטיס <small style="font-weight:400;opacity:.8">כפי שכתוב על הכרטיס, למשל 05/31</small></span><span style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:5px"><select id="'+p+'m" aria-label="חודש התוקף" style="width:100%;min-width:0"><option value="">חודש</option>'+M+'</select><select id="'+p+'y" aria-label="שנת התוקף" style="width:100%;min-width:0"><option value="">שנה</option>'+Y+'</select></span></div>'},
  v:function(p){var m=document.getElementById(p+'m'),y=document.getElementById(p+'y');if(!m||!y||m.offsetParent===null)return {v:''};if(!m.value)return {err:'צריך לבחור את חודש התוקף של הכרטיס.',el:m};if(!y.value)return {err:'צריך לבחור את שנת התוקף של הכרטיס.',el:y};var d=new Date();if(2000+ +y.value===d.getFullYear()&&+m.value<d.getMonth()+1)return {err:'תוקף הכרטיס שבחרתם כבר עבר. בדקו את החודש והשנה.',el:m};return {v:m.value+y.value}}};

var CSS = '.mlp-back{position:fixed;inset:0;background:rgb(0 0 0 / .45);z-index:9999;display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:20px 12px}' +
  '.mlp{background:var(--sheet,#fff);color:var(--ink,#172126);border-radius:20px;max-width:540px;width:100%;padding:24px;display:flex;flex-direction:column;gap:14px;box-shadow:0 20px 50px -10px rgb(0 0 0 / .4);font-family:inherit}' +
  '.mlp.fix{--ink:#172126;--mute:#5c686c;--line:#dde2df;--paper:#f6f7f4;--sheet:#fff;color:#172126}.mlp h3{margin:0;font-size:24px}.mlp .hint{margin:0;color:var(--mute,#5c686c);font-size:16px}.mlp .bad{color:#b3261e;font-weight:700}.mlp .ok{color:#1d7a3e;font-weight:700}' +
  '.mlp label{display:flex;flex-direction:column;gap:5px;font-size:15px;font-weight:700}.mlp label[hidden],.mlp .nexp[hidden]{display:none}.mlp .nexp{font-size:15px;font-weight:700}' +
  '.mlp input,.mlp select{font:inherit;font-size:18px;font-weight:400;padding:10px 12px;border:1.5px solid var(--line,#dde2df);border-radius:12px;background:var(--paper,#f6f7f4);color:inherit}' +
  '.mlp .who{display:grid;grid-template-columns:1fr 1fr;gap:10px}.mlp .who label:first-child{grid-column:1/-1}@media (max-width:520px){.mlp .who{grid-template-columns:1fr}}' +
  '.mlp iframe{width:100%;height:320px;border:0;border-radius:12px;background:#fff}.mlp .box{min-height:60px}' +
  '.mlp .row{display:flex;gap:10px;flex-wrap:wrap}.mlp .btn{font:inherit;font-size:18px;font-weight:800;min-height:52px;padding:10px 22px;border-radius:14px;border:2px solid var(--teal,#1f5c63);background:transparent;color:var(--teal,#1f5c63);cursor:pointer}' +
  '.mlp .btn.primary{background:var(--teal,#1f5c63);color:var(--teal-ink,#fff)}.mlp .btn:disabled{opacity:.5;cursor:default}' +
  '.mlp .choose{display:flex;gap:6px;flex-wrap:wrap}.mlp .choose button{flex:1 1 140px;font:inherit;font-weight:700;padding:10px;border-radius:12px;border:1.5px solid var(--line,#dde2df);background:var(--paper,#f6f7f4);color:inherit;cursor:pointer}.mlp .choose [aria-checked="true"]{border-color:var(--teal,#1f5c63);box-shadow:0 0 0 1px var(--teal,#1f5c63)}' +
  '.mlp label.agree{flex-direction:row;align-items:flex-start;gap:8px;font-weight:600;font-size:15px;line-height:1.5}.mlp label.agree input{width:20px;height:20px;padding:0;margin-top:3px;flex:none;accent-color:var(--teal,#1f5c63)}' +
  '.mlp.noagree #mlpChoose,.mlp.noagree #mlpFrame,.mlp.noagree #mlpBox,.mlp.noagree #mlpGo{pointer-events:none;opacity:.35;filter:grayscale(1)}' +
  '.mlp>*{flex-shrink:0}.mlp .box iframe{display:block}' +
  '.mlp .cf2{display:grid;grid-template-columns:1fr 1fr;gap:10px}.mlp [id^=mlpPp]{min-height:44px}';
/* הסבר לטופס של UPAY: השדות שם נקבעים אצלם */
var UPN = '<br><b>🔒 פרטי הכרטיס ותעודת הזהות נשלחים ישירות לחברת הסליקה בחיבור מאובטח, ולא נשמרים באתר.</b><br><b>הטלפון לא חובה.</b> מי שאין לו תעודת זהות ישראלית מסמן <b>"כרטיס תייר"</b>.<br>';
function esc(s){ return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function tzOk(t){ t = String(t).padStart(9, '0'); if (!/^\d{9}$/.test(t)) return false; var s = 0; for (var i = 0; i < 9; i++) { var d = +t[i] * (i % 2 + 1); s += d > 9 ? d - 9 : d; } return s % 10 === 0; }
function load(src){ return new Promise(function(ok, bad){ var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = bad; document.head.appendChild(s); }); }
var cfgP = null;
function cfg(){ if (!cfgP) cfgP = fetch('/api/pricing').then(function(r){ return r.ok ? r.json() : {} }).catch(function(){ return {} }); return cfgP; }

/* החשבון המחובר באתר (אותו מפתח בכל העמודים): נשלח לקופה כדי לשייך את הרכישה לחשבון גם אם משלמים עם מייל אחר */
function authH(){ try { var o = JSON.parse(localStorage.getItem('myluach-auth') || 'null'); if (o && o.access_token && (o.expires_at || 0) * 1000 > Date.now() + 30000) return { Authorization: 'Bearer ' + o.access_token }; } catch (e) {} return {}; }
function open(opt){
  if (!document.getElementById('mlp-css')) { var st = document.createElement('style'); st.id = 'mlp-css'; st.textContent = CSS; document.head.appendChild(st); }
  var saved = {}; try { saved = JSON.parse(localStorage.getItem('myluach-buyer') || '{}') || {} } catch (e) {}
  var back = document.createElement('div'); back.className = 'mlp-back';
  back.innerHTML = '<div class="mlp" role="dialog" aria-modal="true" aria-label="תשלום"><h3></h3><p class="hint" id="mlpSub"></p>' +
    '<div class="who"><label>מייל <small style="font-weight:400">(' + esc(opt.mailNote || 'לשם יישלח הקישור לעיצוב') + ')</small><input type="email" id="mlpMail" dir="ltr" autocomplete="email"></label>' + (opt.coupon ? '<label>קוד קופון <small style="font-weight:400">(אם יש)</small><input type="text" id="mlpCp" dir="ltr" autocomplete="off" maxlength="30"></label>' : '') +
    '<label data-ned>שם מלא<input type="text" id="mlpName" autocomplete="name"></label><label data-ned>טלפון<input type="tel" id="mlpPhone" dir="ltr" autocomplete="tel"></label>' +
    '<label data-ned>תעודת זהות של בעל הכרטיס <small style="font-weight:400">(לכרטיס ישראלי)</small><input type="text" id="mlpZeout" inputmode="numeric" dir="ltr" maxlength="9" autocomplete="off"></label></div>' +
    '<label class="agree"><input type="checkbox" id="mlpAgree"> <span>קראתי ואני מסכים/ה ל<a href="/terms.html" target="_blank">תקנון האתר</a> ול<a href="/privacy.html" target="_blank">מדיניות הפרטיות</a></span></label>' +
    '<div class="choose" id="mlpChoose" role="radiogroup" aria-label="דרך תשלום" hidden></div><p class="hint" id="mlpMsg"></p>' +
    NExp.h('mlpX', 'nexp').replace('<div ', '<div data-ned ') + '<iframe id="mlpFrame" title="טופס תשלום מאובטח" data-src="https://www.matara.pro/nedarimplus/iframe?language=he&Tokef=Hide" hidden></iframe><div class="box" id="mlpBox" hidden></div>' +
    '<div class="row"><button class="btn primary" type="button" id="mlpGo">המשך לתשלום</button><button class="btn" type="button" id="mlpCancel">ביטול</button></div></div>';
  document.body.appendChild(back);
  /* בדפים שלא מגדירים צבעי דף לבן (--sheet), למשל דף הזמנה בערכת צבעים כהה, החלון נשאר עם צבעים קבועים וקריאים */
  try { if (!getComputedStyle(document.documentElement).getPropertyValue('--sheet').trim()) back.querySelector('.mlp').classList.add('fix'); } catch (e) {}
  var $ = function(id){ return back.querySelector('#' + id) }, frame = $('mlpFrame'), go = $('mlpGo');
  /* אישור התקנון (דרישה של חברות האשראי): עד שמסמנים, אי אפשר ללחוץ על אמצעי התשלום */
  var box0 = back.querySelector('.mlp'); box0.classList.add('noagree'); $('mlpAgree').onchange = function(){ box0.classList.toggle('noagree', !this.checked); };
  back.querySelector('h3').textContent = opt.title || 'תשלום';
  $('mlpSub').textContent = opt.sub || '';
  $('mlpMail').value = opt.email || saved.mail || ''; $('mlpName').value = saved.name || ''; $('mlpPhone').value = saved.phone || '';
  var ned = function(on){ back.querySelectorAll('[data-ned]').forEach(function(x){ x.hidden = !on }); };
  ned(false);
  var msg = function(h, bad){ var x = $('mlpMsg'); x.innerHTML = h || ''; x.className = 'hint' + (bad ? ' bad' : ''); };
  var order = null, orderP = null, stop = false, ready = false, PROV = '', PROVS = [], AVOID = '', WANT = '', NED_GO = null;
  var priceTxt = function(){ return order ? order.amount + ' ₪' : '' };
  var close = function(){ stop = true; window.removeEventListener('message', onMsg); back.remove(); };
  $('mlpCancel').onclick = close;
  var done = function(){ close(); if (opt.onPaid) opt.onPaid(order.id); };
  var post = function(d){ if (frame.contentWindow) frame.contentWindow.postMessage(d, '*'); };
  var UNSUP = /לא נתמך|אינו נתמך|not supported|unsupported|foreign|חו["״]?ל|כרטיס זר|אמריקן|american express|amex|diners|דיינרס/i;
  function onMsg(e){
    if (!/^https:\/\/(www\.)?matara\.pro$/.test(e.origin)) return; var d = e.data; if (!d || !d.Name) return;
    if (d.Name === 'Height') { ready = true; frame.style.height = Math.max(430, parseInt(d.Value, 10) + 30) + 'px'; go.disabled = false; msg('ממלאים את פרטי הכרטיס ולוחצים על כפתור התשלום.'); }
    else if (d.Name === 'TransactionResponse') {
      var v = d.Value || {};
      if (v.Status === 'Error' && UNSUP.test(String(v.Message || '')) && PROVS.indexOf('paypal') >= 0) { switchTo('paypal', 'הכרטיס הזה לא נתמך כאן. עוברים לתשלום בכרטיס דרך PayPal…'); return; }
      if (v.Status === 'Error') { go.disabled = false; go.textContent = 'לתשלום ' + priceTxt(); msg(esc(v.Message || 'התשלום לא עבר. בדקו את הפרטים ונסו שוב.'), 1); }
      else { go.hidden = true; frame.style.display = 'none'; msg('התשלום התקבל. מאשרים…'); waitPaid(); }
    }
  }
  window.addEventListener('message', onMsg);
  frame.addEventListener('load', function(){ post({ Name: 'GetHeight' }); });

  function mkOrder(){
    var mail = $('mlpMail').value.trim();
    var body = Object.assign({}, opt.body || {}, { email: mail, avoid: AVOID, prov: WANT, bitUI: 1, name: $('mlpName').value.trim(), phone: $('mlpPhone').value.trim() }); var cp = $('mlpCp') ? $('mlpCp').value.trim() : ''; if (cp) body.coupon = cp;
    return fetch('/api/checkout', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, authH()), body: JSON.stringify(body) })
      .then(function(r){ return r.json().catch(function(){ return {} }).then(function(j){ if (r.ok && j.free) return j; if (!r.ok || !(j.tx || j.ppid || j.sumit || j.ppsub || j.bit || j.yesh || j.upay)) throw Object.assign(new Error(j.error || r.status), { msg: j.message, fb: !!j.fallback }); return j; }); })
      .then(function(j){ order = j; if (j.free) { msg('הקופון הופעל, ההזמנה פעילה ✓'); go.hidden = true; setTimeout(done, 700); return j; } if (j.off > 0) $('mlpSub').textContent = (opt.sub || '') + ' · הנחה של ' + j.off + '%, לתשלום ' + j.amount + ' ₪'; PROVS = j.provs || [j.provider]; setup(j.provider); return j; });
  }
  function resetPay(){ var box = $('mlpBox'); box.innerHTML = ''; box.hidden = true; frame.hidden = true; if (NED_GO) go.onclick = NED_GO; go.hidden = false; go.disabled = true; ned(false); PROV = ''; ready = false; }
  function switchTo(pv, why, avoid){ if (stop) return; if (avoid) AVOID = avoid; WANT = pv || ''; resetPay(); msg(why || 'טוען…'); orderP = mkOrder(); orderP.catch(function(e){ if (e.fb && AVOID !== (WANT || 'yesh')) { switchTo('', e.msg, WANT || 'yesh'); return; } msg(e.msg ? esc(e.msg) : 'התשלום באתר לא זמין כרגע. נסו שוב בעוד כמה דקות.', 1); }); }
  function drawChoose(){
    var c = $('mlpChoose'), L = PROVS.slice(); if (L.length < 2) { c.hidden = true; return; }
    var N = { nedarim: '💳 כרטיס אשראי', sumit: '💳 כרטיס אשראי', yesh: '💳 כרטיס אשראי', upay: '💳 כרטיס אשראי / ביט', paypal: 'PayPal / כרטיס מחו״ל', bit: 'ביט' };
    c.hidden = false; c.innerHTML = L.map(function(k){ return '<button type="button" role="radio" aria-checked="' + (k === PROV) + '" data-pv="' + k + '">' + (L.filter(function(x){ return x !== 'paypal' && x !== 'bit' }).length > 1 && k !== 'paypal' && k !== 'bit' ? (k === 'sumit' ? '💳 כרטיס (SUMIT)' : k === 'yesh' ? '💳 כרטיס (יש חשבונית)' : k === 'upay' ? '💳 כרטיס / ביט (UPAY)' : '💳 כרטיס (נדרים פלוס)') : N[k]) + '</button>'; }).join('');
    c.querySelectorAll('[data-pv]').forEach(function(b){ b.onclick = function(){ if (b.dataset.pv !== PROV) switchTo(b.dataset.pv); }; });
  }
  function setup(pv){
    PROV = pv || 'nedarim'; drawChoose(); go.textContent = 'לתשלום ' + priceTxt();
    if (PROV === 'nedarim') {
      frame.hidden = false; frame.src = frame.dataset.src; ned(true); go.disabled = true; msg('טוען טופס תשלום מאובטח…');
      if (!NED_GO) NED_GO = nedGo; go.onclick = nedGo;
      setTimeout(function(){ if (!ready && !stop && PROV === 'nedarim') msg('טופס התשלום לא נטען. נסו לרענן את הדף.', 1); }, 12000);
      return;
    }
    if (PROV === 'sumit') {
      ready = true; ned(false); back.querySelector('#mlpName').closest('label').hidden = false;
      var box = $('mlpBox'); box.hidden = false;
      box.innerHTML = '<form id="mlpSm" onsubmit="return false" dir="rtl" style="display:flex;flex-direction:column;gap:10px"><label>מספר כרטיס<input type="text" data-og="cardnumber" inputmode="numeric" autocomplete="cc-number" dir="ltr" maxlength="19"></label>' +
        '<div class="cf2"><label>חודש<select data-og="expirationmonth">' + Array.from({ length: 12 }, function(_, i){ return '<option>' + String(i + 1).padStart(2, '0') + '</option>' }).join('') + '</select></label><label>שנה<select data-og="expirationyear">' + Array.from({ length: 12 }, function(_, i){ var y = new Date().getFullYear() + i; return '<option value="' + y + '">' + y + '</option>' }).join('') + '</select></label></div>' +
        '<div class="cf2"><label>3 ספרות בגב הכרטיס<input type="text" data-og="cvv" inputmode="numeric" autocomplete="cc-csc" dir="ltr" maxlength="4"></label><label>תעודת זהות<input type="text" data-og="citizenid" inputmode="numeric" dir="ltr" maxlength="9"></label></div></form>';
      msg('ממלאים את פרטי הכרטיס ולוחצים על כפתור התשלום.' + (order && order.rcpt === false ? '' : ' הקבלה תישלח למייל.'));
      var fallback = function(why){ if (PROV === 'sumit') switchTo('', why || 'עוברים לדרך תשלום אחרת…', 'sumit'); };
      var libs = (window.jQuery ? Promise.resolve() : load('https://code.jquery.com/jquery-3.7.1.min.js')).then(function(){ return window.OfficeGuy ? null : load('https://app.sumit.co.il/scripts/payments.js'); });
      libs.catch(function(){ fallback('טופס התשלום לא נטען. עוברים לדרך תשלום אחרת…'); });
      go.hidden = false; go.disabled = false;
      go.onclick = function(){
        var name = $('mlpName').value.trim(), mail = $('mlpMail').value.trim();
        if (name.split(/\s+/).length < 2) { msg('נא למלא שם פרטי ושם משפחה.', 1); $('mlpName').focus(); return; }
        go.disabled = true; go.textContent = 'מעבד תשלום…'; msg('מעבד תשלום…');
        var fail = function(t){ go.disabled = false; go.textContent = 'לתשלום ' + priceTxt(); msg(esc(t), 1); };
        Promise.all([orderP, libs]).then(function(r){ var o = r[0]; return new Promise(function(res, rej){ var S = o.sumit || {};
          window.OfficeGuy.Payments.CreateToken({ CompanyID: S.cid, APIPublicKey: S.pk, FormSelector: '#mlpSm',
            ResponseCallback: function(x){ if (x && x.Status === 0 && x.Data && x.Data.SingleUseToken) res({ o: o, t: x.Data.SingleUseToken }); else rej(Object.assign(new Error((x && x.UserErrorMessage) || 'פרטי הכרטיס לא תקינים'), { sys: !x || (x.Status !== 1 && !x.UserErrorMessage) })); } }); }); })
          .then(function(r){ return fetch('/api/checkout', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, authH()), body: JSON.stringify({ action: 'sumitcharge', id: r.o.id, token: r.t, name: name, email: mail }) }).then(function(x){ return x.json() }); })
          .then(function(x){ if (x.fallback) { fallback(x.message); return; } if (x.status === 'paid') { done(); return; } fail(x.message || 'התשלום לא אושר.'); })
          .catch(function(e){ if (e && e.sys) { fallback(); return; } fail(e.message || 'התשלום נכשל. נסו שוב.'); });
      };
      return;
    }
    /* יש חשבונית: דף התשלום המאובטח שלהם בתוך החלון. כשהתשלום עובר, יש חשבונית מעדכנים את השרת, והחלון מחכה לאישור */
    if (PROV === 'yesh' || PROV === 'upay') {
      ready = true; ned(false); go.hidden = true;
      var yb = $('mlpBox'); yb.hidden = false;
      yb.innerHTML = '<iframe id="mlpYesh" title="טופס תשלום מאובטח" allow="payment" style="height:560px"></iframe>';
      var yf = yb.querySelector('iframe'); yf.src = order.yesh || order.upay;
      msg('ממלאים את פרטי הכרטיס בטופס המאובטח.' + (PROV === 'upay' ? UPN : '') + (order.rcpt ? ' הקבלה תישלח למייל.' : '') + ' החלון יתעדכן לבד כשהתשלום יעבור.');
      waitPaid();
      return;
    }
    /* ביט (דרך נדרים פלוס): שם וטלפון, ואז מעבר לביט. האישור מגיע כשהלקוח מאשר באפליקציה */
    if (PROV === 'bit') {
      ready = true; ned(true); var zl = $('mlpZeout'); if (zl && zl.closest('label')) zl.closest('label').hidden = true;
      go.hidden = false; go.disabled = false; go.textContent = 'לתשלום בביט ' + priceTxt();
      msg('ממלאים שם ומספר הנייד שמחובר לביט, ולוחצים. נפתח דף של ביט לאישור התשלום.');
      go.onclick = function(){
        var name = $('mlpName').value.trim(), phone = $('mlpPhone').value.replace(/\D/g, '');
        if (name.split(/\s+/).length < 2) { msg('נא למלא שם פרטי ושם משפחה.', 1); $('mlpName').focus(); return; }
        if (!/^05\d{8}$/.test(phone)) { msg('נא למלא מספר נייד (05…).', 1); $('mlpPhone').focus(); return; }
        try { localStorage.setItem('myluach-buyer', JSON.stringify({ mail: $('mlpMail').value.trim(), name: name, phone: phone })) } catch (e) {}
        var w = window.open('', '_blank'); go.disabled = true; msg('פותחים את ביט…');
        orderP.then(function(o){ return fetch('/api/checkout', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, authH()), body: JSON.stringify({ action: 'bitgo', id: o.id, name: name, phone: phone, back: location.href }) }).then(function(x){ return x.json(); }); })
          .then(function(x){ if (!x.link) { if (w) w.close(); go.disabled = false; msg(esc(x.message || 'ביט לא זמין כרגע. אפשר לבחור כרטיס אשראי.'), 1); return; }
            if (w) w.location = x.link; else location.href = x.link;
            go.hidden = true; msg('מאשרים את התשלום באפליקציית ביט. הדף יתעדכן לבד כשהתשלום יעבור. <a href="' + esc(x.link) + '" target="_blank" rel="noopener">לא נפתח? לחצו כאן</a>'); waitPaid(); })
          .catch(function(){ if (w) w.close(); go.disabled = false; msg('ביט לא זמין כרגע. אפשר לבחור כרטיס אשראי.', 1); });
      };
      return;
    }
    /* PayPal, מנוי עם חידוש אוטומטי: כפתורי מנוי (SDK נפרד, בשם paypalSub) */
    if (order && order.ppsub) {
      ready = true; ned(false); go.hidden = true; var sbox = $('mlpBox'); sbox.hidden = false; msg('טוען…');
      cfg().then(function(d){
        if (!d || !d.ppc) { msg('התשלום בפייפל עדיין לא מוגדר.', 1); return; }
        var runS = function(){ if (stop) return; var P = window.paypalSub;
          P.Buttons({ style: { layout: 'vertical', shape: 'rect', label: 'subscribe' },
            createSubscription: function(_, a){ return a.subscription.create({ plan_id: order.ppsub, custom_id: order.id }); },
            onApprove: function(dd){ msg('מאשרים את המנוי…'); return fetch('/api/checkout', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, authH()), body: JSON.stringify({ action: 'ppsubok', id: order.id, sid: dd.subscriptionID }) }).then(function(x){ return x.json(); })
              .then(function(x){ if (x.status === 'paid') { done(); return; } msg(esc(x.message || 'המנוי לא אושר. אפשר לנסות שוב.'), 1); }).catch(function(){ msg('לא הצלחנו לאשר את המנוי.', 1); }); },
            onError: function(){ msg('תקלה בטופס המנוי. נסו שוב.', 1); } }).render(sbox);
          msg('המנוי מתחדש אוטומטית, ואפשר לבטל אותו בכל עת באזור האישי או בחשבון הפייפל.'); };
        if (window.paypalSub) runS(); else { var sc = document.createElement('script'); sc.src = 'https://www.paypal.com/sdk/js?client-id=' + encodeURIComponent(d.ppc) + '&vault=true&intent=subscription&currency=ILS&locale=he_IL&components=buttons&disable-funding=paylater,venmo'; sc.setAttribute('data-namespace', 'paypalSub'); sc.onload = runS; sc.onerror = function(){ msg('לא הצלחנו לטעון את טופס פייפל.', 1); }; document.head.appendChild(sc); }
      });
      return;
    }
    /* PayPal: כרטיס אשראי דרך פייפל */
    ready = true; ned(false); go.hidden = true; var pbox = $('mlpBox'); pbox.hidden = false; msg('טוען טופס תשלום מאובטח…');
    var createOrder = function(){ return orderP.then(function(o){ return o.ppid }) };
    var onApprove = function(){ msg('מאשרים את התשלום…'); return orderP.then(function(o){ return fetch('/api/checkout', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, authH()), body: JSON.stringify({ action: 'ppcapture', id: o.id }) }).then(function(r){ return r.json() }); })
      .then(function(x){ if (x.status === 'paid') { done(); return; } msg(esc(x.message || 'התשלום לא הושלם. אפשר לנסות שוב.'), 1); })
      .catch(function(){ msg('לא הצלחנו לאשר את התשלום. אם חויבתם, פנו אלינו עם מספר ההזמנה ' + (order ? order.id.slice(0, 8) : ''), 1); }); };
    cfg().then(function(d){
      if (!d || !d.ppc) { msg('התשלום בפייפל עדיין לא מוגדר.', 1); return; }
      var run = function(){ if (stop) return; var P = window.paypal, cf = null;
        try { cf = P.CardFields && P.CardFields({ createOrder: createOrder, onApprove: onApprove, onError: function(){ msg('התשלום נכשל. בדקו את פרטי הכרטיס ונסו שוב.', 1); }, style: { input: { 'font-size': '16px', 'font-family': 'Arial,sans-serif', direction: 'ltr' } } }); } catch (e) { cf = null; }
        if (cf && cf.isEligible()) {
          pbox.innerHTML = '<label>מספר כרטיס<div id="mlpPpNum"></div></label><div class="cf2"><label>תוקף<div id="mlpPpExp"></div></label><label>3 ספרות בגב הכרטיס<div id="mlpPpCvv"></div></label></div>';
          cf.NumberField({ placeholder: '0000 0000 0000 0000' }).render('#mlpPpNum'); cf.ExpiryField({ placeholder: 'MM/YY' }).render('#mlpPpExp'); cf.CVVField({ placeholder: '123' }).render('#mlpPpCvv');
          go.hidden = false; go.disabled = false; msg('ממלאים את פרטי הכרטיס ולוחצים על כפתור התשלום.');
          go.onclick = function(){ go.disabled = true; go.textContent = 'מעבד תשלום…'; cf.submit().catch(function(){ go.disabled = false; go.textContent = 'לתשלום ' + priceTxt(); msg('פרטי הכרטיס חסרים או לא תקינים.', 1); }); };
          return;
        }
        var b = P.Buttons({ fundingSource: P.FUNDING.CARD, style: { layout: 'vertical', shape: 'rect' }, createOrder: createOrder, onApprove: onApprove, onError: function(){ msg('תקלה בטופס התשלום. נסו שוב.', 1); } });
        if (b.isEligible && !b.isEligible()) { msg('התשלום בכרטיס אשראי לא זמין כרגע.', 1); return; }
        b.render(pbox); msg('לוחצים על "כרטיס אשראי" וממלאים את הפרטים.');
      };
      if (window.paypal) run(); else load('https://www.paypal.com/sdk/js?client-id=' + encodeURIComponent(d.ppc) + '&currency=ILS&intent=capture&locale=he_IL&components=buttons,card-fields&disable-funding=paylater,venmo').then(run).catch(function(){ msg('לא הצלחנו לטעון את טופס התשלום. נסו לרענן את הדף.', 1); });
    });
  }
  function nedGo(){
    var name = $('mlpName').value.trim(), mail = $('mlpMail').value.trim(), phone = $('mlpPhone').value.trim(), zeout = $('mlpZeout').value.replace(/\D/g, '');
    if (name.split(/\s+/).length < 2) { msg('נא למלא שם פרטי ושם משפחה.', 1); $('mlpName').focus(); return; }
    if (zeout && !tzOk(zeout)) { msg('מספר תעודת הזהות לא תקין. בדקו את הספרות, או השאירו ריק אם הכרטיס אינו ישראלי.', 1); $('mlpZeout').focus(); return; }
    try { localStorage.setItem('myluach-buyer', JSON.stringify({ name: name, mail: mail, phone: phone })) } catch (e) {}
    if (!ready) { msg('טופס התשלום עדיין נטען, נסו שוב בעוד רגע.', 1); return; }
    var XP = NExp.v('mlpX'); if (XP.err) { msg(XP.err, 1); XP.el.focus(); return; }
    go.disabled = true; go.textContent = 'מעבד תשלום…'; msg('מעבד תשלום…');
    post({ Name: 'FinishTransaction2', Value: Object.assign({}, order.tx, { Zeout: zeout, FirstName: name, LastName: '', Phone: phone, Mail: mail }, XP.v ? { Tokef: XP.v } : {}) });
  }
  function waitPaid(){
    var t0 = Date.now();
    (function poll(){ if (stop || !order) return;
      fetch('/api/order?id=' + order.id).then(function(r){ return r.json() }).then(function(o){
        if (o.status === 'paid') { done(); return; }
        if (PROV !== 'yesh' && PROV !== 'upay' && Date.now() - t0 > 90000) { msg('התשלום התקבל, אבל האישור מתעכב. הקישור לעיצוב יישלח למייל שלכם.'); setTimeout(poll, 15000); return; }
        setTimeout(poll, 2500);
      }).catch(function(){ setTimeout(poll, 5000); });
    })();
  }
  /* שלב ראשון: מייל. רק אחריו נוצרת ההזמנה (הקישור לעיצוב נשלח לשם) */
  go.onclick = function(){
    var mail = $('mlpMail').value.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) { msg('נא למלא כתובת מייל תקינה. לשם יישלח הקישור לעיצוב.', 1); $('mlpMail').focus(); return; }
    try { var sv = JSON.parse(localStorage.getItem('myluach-buyer') || '{}') || {}; sv.mail = mail; localStorage.setItem('myluach-buyer', JSON.stringify(sv)); } catch (e) {}
    $('mlpMail').readOnly = true; go.disabled = true; msg('טוען טופס תשלום מאובטח…');
    orderP = mkOrder(); orderP.catch(function(e){ if (e.fb) { switchTo('', e.msg, 'yesh'); return; } go.disabled = false; $('mlpMail').readOnly = false; msg(e.msg ? esc(e.msg) : 'התשלום באתר עדיין לא פעיל. נסו שוב בקרוב.', 1); });
  };
  setTimeout(function(){ $('mlpMail').focus() }, 50);
}
window.MLPay = { open: open };
})();
