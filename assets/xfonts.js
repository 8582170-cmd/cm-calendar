/* גופנים מסחריים שהודלקו בניהול (api/_xfonts.js). MLXF.list() מחזיר [{id, label, url, serif}],
   MLXF.face(f) מוסיף את ה-@font-face. שם המשפחה הוא המזהה (כמו בקטלוג הברכות), כך שעיצוב שמור לא תלוי בשם המוצג. */
(function(){
  if (window.MLXF) return; var P = null, done = {};
  window.MLXF = {
    list: function(){ return P || (P = fetch('/api/pricing?c=_xfonts').then(function(r){ return r.ok ? r.json() : {} }).then(function(j){ return (j && j.fonts) || [] }).catch(function(){ return [] })) },
    face: function(f){ if (!f || done[f.id] || !/^ml-[\w-]+$/.test(f.id)) return; done[f.id] = 1; var s = document.createElement('style'); s.textContent = '@font-face{font-family:"' + f.id + '";src:url(' + f.url + ') format("woff");font-display:swap}'; document.head.appendChild(s) }
  };
})();
