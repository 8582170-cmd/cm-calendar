/* גופנים מסחריים בבדיקת רישיון (שחרית ואיינשטיין של מכירת "אוצרותינו").
   הם רשומים בקטלוג הגופנים (assets/greetings/fonts/catalog.json) עם סימון "x" בשדה השמיני,
   ומוצגים ללקוחות רק אחרי שמדליקים אותם בניהול (סטודיו רקעים ← גופנים), אותה הגדרה greetfonts.
   השם שמוצג ללקוחות נקבע שם (label). כשיגיעו הקבצים המלאים מחליפים את קבצי ה-woff באותו שם ומעלים את ?v. */
'use strict';
const XF = [
  { id: 'ml-otz-head', file: 'ml-otz-head.woff', label: 'אוצרות - כותרת', serif: true },
  { id: 'ml-otz-text', file: 'ml-otz-text.woff', label: 'אוצרות - טקסט', serif: false }
];
const V = 1;
async function list() {
  const g = (await require('./_lib').loadSetting('greetfonts').catch(() => ({}))) || {}, F = g.fonts || {};
  return XF.filter(x => F[x.id] && F[x.id].on === true).map(x => ({ id: x.id, label: (F[x.id].label || x.label), url: '/assets/greetings/fonts/' + x.file + '?v=' + V, serif: x.serif }));
}
module.exports = { XF, list };
