/* מכירה סינית: שלוחת API בימות המשיח.
   כתובת השלוחה (בהגדרות המכירה): /api/pricing?c=_auctionivr&s=<כתובת המכירה>&k=<מפתח>
   בשלוחה בימות: type=api, api_link=<הכתובת>.
   ימות שולחים בכל בקשה את כל ההקשות הקודמות של השיחה (X1, X2, ...). השרת "משחזר" את השיחה מההתחלה לפי ההקשות,
   כך שלא צריך לשמור מצב בין הבקשות, וכל תשובה מגיעה מהר (רק קריאה אחת למסד הנתונים, ששמורה במטמון). */
'use strict';
const crypto = require('node:crypto');
const { db, shared } = require('./_lib');
const A = () => require('./_auction'), C = require('./_auction_core');

const tts = s => String(s || '').replace(/[.=&"<>,]/g, ' ').replace(/[״׳'`]/g, '').replace(/\s+/g, ' ').trim();
/* פסיק (וגם נקודה בסוף משפט) מפרידים בין קטעי הקראה (ימות משתמשים בפסיק כמפריד, ולכן אי אפשר להעביר אותו בתוך הטקסט): כל קטע מושמע בנפרד עם הפסקה קצרה ביניהם */
const T = s => { const ps = String(s || '').split(/[,،]|\.(?=\s|$)/).map(x => tts(x)).filter(x => /[\u0590-\u05FFA-Za-z0-9]/.test(x)); /* קטע בלי אותיות או ספרות (למשל רק "!") לא מוקרא */ return (ps.length ? ps : ['']).map(x => 't-' + x).join('.'); };
const nis = n => { n = Math.round(+n * 100) / 100; return (Number.isInteger(n) ? n : n.toFixed(2)) + ' שקלים'; };

/* מטמון קצר של המגייסים, לבדיקת קוד נציג בלי לחכות */
const REPS = new Map();
async function reps(s) { const L = await shared('reps:' + s.id, 60000, () => db('auction_rep?sale_id=eq.' + s.id + '&active=is.true&select=id,code,name,phone,phone2&limit=5000')); const c = REPS.get(s.id); if (c && c.L === L) return c.v; const v = new Map((L || []).map(r => [r.code, r])); /* גם לפי מספר הטלפון של הנציג (ראשי או נוסף) */ (L || []).forEach(r => { [r.phone, r.phone2].forEach(p => { if (p && !v.has(p)) v.set(p, r); }); }); REPS.set(s.id, { L, v }); return v; }

/* הנציגים שהמנהל אישר לפרסם ללקוחות בטלפון (שם, עיר או אזור, כתובת, טלפון) */
const PUBC = new Map();
async function pubReps(s) {
  const L = await shared('pub:' + s.id, 60000, () => db('auction_rep?sale_id=eq.' + s.id + '&active=is.true&pub=is.true&select=name,phone,city,addr&order=city.asc,name.asc&limit=300')).catch(() => []);
  return (L || []).filter(r => r.name || r.phone);
}
function prodSay(s, p, full, nameSaid, inc) {
  const iv = (s.cfg || {}).ivr || {}, y = (p.cfg || {}).y, out = [];
  if (y && fy(s, y)) out.push(fy(s, y));
  else if (!nameSaid) out.push(T('מוצר ' + p.num + ' ' + p.name));
  /* inc: בחבילת בחירה חופשית שנשארו בה כרטיסים – גם "כלול בחבילה" וגם המחיר של כרטיס נוסף מעבר לחבילה */
  if (full !== false && inc > 0) out.push(M(s, 'inPkg', { 'טקסט': inc === 1 ? 'כרטיס אחד' : inc + ' כרטיסים' }));
  if (full !== false) { out.push(M(s, inc > 0 ? 'priceExtra' : 'priceOne', { 'סכום': nis(p.price) })); if ((+p.draws || 1) > 1) out.push(T(p.draws + ' הגרלות')); }
  return out;
}
/* הנוסחים שמושמעים בשיחה. מנהל המכירה יכול לשנות כל אחד בלשונית "שלוחה טלפונית" (cfg.ivrtxt). {מכירה} {סכום} {כרטיסים} {חבילה} מתמלאים */
/* משפטים בשיחה: כל מה שמושמע ניתן לעריכה, להקלטה ולכיבוי בניהול. ph_xxxxxx = משפט קבוע (המפתח נגזר מהנוסח המקורי: שינוי הנוסח כאן יוצר מפתח חדש, ונוסח שנערך בניהול למפתח הישן לא יחול) */
const MSG = {
  welcome: ['פתיחה', 'שלום, וברוכים הבאים למכירה הסינית של {מכירה}'],
  closed: ['כשהמכירה סגורה', 'המכירה הסינית של {מכירה} סגורה כרגע'],
  shabbat: ['בשבת ובחג', 'המכירה סגורה בשבת ובחג'],
  repAsk: ['בקשת קוד נציג', 'אם יש בידכם קוד נציג, או מספר הטלפון של הנציג, הקישו אותו וסולמית'],
  repSkip: ['דילוג על קוד נציג', 'לדילוג הקישו אפס וסולמית'],
  savedHead: ['למי שיש סל שמור', 'יש לכם סל שמור מההתקשרות הקודמת'],
  savedMenu: ['תפריט הסל השמור', 'להמשך עם הסל, להוספה ולתשלום הקישו 1, לשמיעת הסל הקישו 2, לריקון הסל ולהתחלה מחדש הקישו 3'],
  cartPkg: ['פירוט הסל: החבילה שנבחרה', 'בחרתם חבילת {חבילה}'],
  cartPkgUsed: ['פירוט הסל: כרטיסים שנבחרו מהחבילה', 'בחרתם {כרטיסים} כרטיסים מהחבילה'],
  cartPkgNone: ['פירוט הסל: עוד לא נבחרו כרטיסים מהחבילה', 'עדיין לא בחרתם כרטיסים מהחבילה'],
  cartPkgLeft: ['פירוט הסל: כמה נותרו לבחירה בחבילה', 'נותרו {כרטיסים} כרטיסים לבחירה'],
  menuPkg: ['תפריט ראשי: חבילה', 'לרכישת חבילה הקישו {מקש}'],
  menuProd: ['תפריט ראשי: בחירת מוצרים', 'לבחירת כרטיסים לפי מספר מוצר הקישו {מקש}'],
  menuAll: ['תפריט ראשי: כל המוצרים', 'לשמיעת כל המוצרים ברצף הקישו {מקש}'],
  menuDon: ['תפריט ראשי: תרומה', 'לתרומה ללא השתתפות בהגרלה הקישו {מקש}'],
  menuInfo: ['תפריט ראשי: פירוט החבילות', 'לשמיעת פירוט החבילות וההטבות הקישו {מקש}'],
  menuGo: ['תפריט ראשי: מעבר לנציג או לשלוחה אחרת', 'למעבר לנציג מוקד המכירות הקישו {מקש}'],
  toGo: ['לפני מעבר לשלוחה אחרת', 'אנא המתינו, מעבירים אתכם'],
  keyGo: ['הסבר על מקש מעבר בכל שלב (אחרי ההסבר על סולמית וכוכבית)', 'ל{טקסט} הקישו {מקש}'],
  donAsk: ['תרומה: בקשת סכום', 'הקישו את סכום התרומה בשקלים וסולמית'],
  donSaid: ['תרומה: אחרי הקשת הסכום', 'סכום התרומה'],
  donConfirm: ['תרומה: אישור הסכום', 'לאישור הקישו 1, להקשת סכום אחר הקישו 2'],
  noPkg: ['כשאין חבילות במכירה', 'אין כרגע חבילות במכירה'],
  pkgWon: ['אחרי בחירת חבילה', 'זכיתם ב{חבילה}!'],
  added1: ['אחרי הוספת כרטיס אחד', 'נוסף כרטיס אחד למוצר {מוצר}'],
  addedN: ['אחרי הוספת כמה כרטיסים', 'נוספו {כרטיסים} כרטיסים למוצר {מוצר}'],
  pkgUsed: ['בחבילה, אחרי הוספה: כמה נבחרו', 'בחרתם {מספר} מתוך {כרטיסים} כרטיסים בחבילה'],
  pkgUsedLeft: ['בחבילה, אחרי הוספה מהדפדוף: כמה נותרו', 'נותרו {מספר}'],
  pkgDone: ['בחבילה: כל הכרטיסים נוצלו', 'ניצלתם את כל הכרטיסים בחבילה'],
  pkgLeft: ['בחבילה: כמה כרטיסים נותרו לבחירה', 'נותרו לכם {טקסט} לבחירה בחבילה'],
  pkgPer: ['בחבילה: מגבלה לכל מוצר', 'עד {כרטיסים} כרטיסים לכל מוצר'],
  paidSep: ['בחבילה: כרטיסים במוצר שמעבר לחבילה', 'למוצר הזה {טקסט} בתשלום נפרד, {סכום}'],
  creditLeft: ['חבילת סכום: כמה נותר לניצול', 'נותרו לכם {סכום} לניצול'],
  creditDone: ['חבילת סכום: הכל נוצל', 'ניצלתם את כל החבילה'],
  infoName: ['אחרי התשלום: הקלטת השם', 'נא הקליטו את השם שלכם בקול ברור ואיטי, ובסיום המתינו'],
  infoAddr: ['אחרי התשלום: הקלטת הכתובת', 'נא הקליטו את כתובת המגורים שלכם בקול ברור ואיטי, ובסיום המתינו'],
  infoCity: ['אחרי התשלום: הקלטת העיר', 'נא הקליטו את שם העיר בקול ברור ואיטי, ובסיום המתינו'],
  infoEcho: ['אחרי התשלום: השמעת מה שנקלט', 'נקלט, {טקסט}. אם נקלט נכון הקישו 1, להקלטה מחדש הקישו 2'],
  infoEchoRec: ['אחרי התשלום: אחרי השמעת ההקלטה', 'אם ההקלטה תקינה הקישו 1, להקלטה מחדש הקישו 2'],
  infoEchoKb: ['אחרי התשלום: השמעת מה שהוקלד', 'הוקלד, {טקסט}. אם נכון הקישו 1, להקלדה מחדש הקישו 2'],
  infoHow: ['אחרי התשלום: בחירה בין הקלטה להקלדה', 'להקלטה הקישו 1, להקלדה במקשי הטלפון הקישו 2'],
  infoKbName: ['אחרי התשלום: הקלדת השם', 'נא הקלידו את השם שלכם באותיות במקשי הטלפון'],
  infoKbAddr: ['אחרי התשלום: הקלדת הכתובת', 'נא הקלידו את כתובת המגורים באותיות במקשי הטלפון'],
  infoKbCity: ['אחרי התשלום: הקלדת העיר', 'נא הקלידו את שם העיר באותיות במקשי הטלפון'],
  infoRecName: ['אחרי התשלום: הקלטת השם (בלי זיהוי דיבור)', 'נא הקליטו את השם שלכם בקול ברור ואיטי, ולסיום הקישו סולמית'],
  infoRecAddr: ['אחרי התשלום: הקלטת הכתובת (בלי זיהוי דיבור)', 'נא הקליטו את כתובת המגורים בקול ברור ואיטי, ולסיום הקישו סולמית'],
  infoRecCity: ['אחרי התשלום: הקלטת העיר (בלי זיהוי דיבור)', 'נא הקליטו את שם העיר בקול ברור ואיטי, ולסיום הקישו סולמית'],
  repHas: ['אחרי התשלום: האם יש קוד נציג', 'האם יש לכם קוד של נציג? אם כן הקישו 1, אם לא הקישו 2'],
  infoBad: ['אחרי התשלום: לא נקלט דיבור', 'לא נקלט, נסו שוב'],
  nextProd: ['בלי תפריט אחרי הוספה: בקשת המוצר הבא', 'הקישו את מספר המוצר הבא וסולמית, לסיום ולתשלום הקישו סולמית'],
  pkgItem: ['תפריט החבילות: כל חבילה', 'ל{חבילה} במחיר {סכום} הקישו {מקש}'],
  priceOne: ['מחיר כרטיס של מוצר', 'מחיר כרטיס {סכום}'],
  priceExtra: ['בחבילה: מחיר כרטיס נוסף מעבר לחבילה', 'מחיר כל כרטיס נוסף מעבר לחבילה {סכום}'],
  inPkg: ['בחבילה: כמה כרטיסים במוצר ייכללו בחבילה', 'הכרטיסים שתבחרו במוצר זה ייכללו בחבילה, עד {טקסט}'],
  donItem: ['תרומה: כל סכום קבוע', 'בסך {סכום} הקישו {מקש}'],
  donOther: ['תרומה: סכום אחר', 'לסכום אחר הקישו {מקש}'],
  repOk: ['קונה הקיש קוד נציג נכון', 'תודה, הרכישה תירשם על שם {שם}'],
  repHello: ['נציג נכנס לשלוחת הנציגים', 'שלום {שם}'],
  orderNo: ['מספר הרכישה (אחרי התשלום)', 'מספר הרכישה שלכם {מספר}'],
  bonusAsk: ['חבילה עם מתנת בונוס: מתי לבחור', 'אתם זכאים למתנה מיוחדת בונוס, לבחירת המתנה עכשיו הקישו 1, לבחירה לפני התשלום הקישו 2'],
  menuCart: ['תפריט ראשי: מעבר לסל (כשיש בו כרטיסים)', 'למעבר לסל ולתשלום הקישו 9'],
  navHint: ['הסבר על סולמית וכוכבית (בתחילת השיחה)', 'בכל שלב לחזרה שלב אחורה הקישו אפס, ובמקום שמקישים מספר הקישו אפס וסולמית, וליציאה לתפריט הראשי של הקו הקישו כוכבית'],
  brwIntroA: ['דפדוף אוטומטי: הסבר לפני המוצר הראשון', 'נשמיע לכם את המוצרים אחד אחרי השני, בכל רגע, וגם תוך כדי ההקראה, לבחירת המוצר הקישו 1, למוצר הקודם 2, למעבר מיידי למוצר הבא 3, ולחזרה לתפריט אפס'],
  brwIntroM: ['דפדוף עם תפריט: הסבר לפני המוצר הראשון', 'נשמיע לכם את המוצרים אחד אחרי השני, ואחרי כל מוצר, תוכלו לבחור אותו, או לעבור למוצר אחר'],
  brwMenu: ['דפדוף עם תפריט: אחרי כל מוצר', 'לבחירת המוצר הקישו 1, למוצר הקודם 2, למוצר הבא 3'],
  brwFirst: ['דפדוף: כשמבקשים מוצר קודם במוצר הראשון', 'זה המוצר הראשון'],
  brwEnd: ['דפדוף: סוף הרשימה', 'זה סוף רשימת המוצרים'],
  afterBrw: ['אחרי בחירת מוצר מהדפדוף והכמות', 'להמשך שמיעת המוצרים מהמוצר שבחרת הקישו 1, לשמיעת המוצרים מההתחלה הקישו 2, למעבר לתשלום הקישו 3'],
  listMore: ['אחרי כל קבוצת מוצרים ברשימה', 'להמשך הרשימה הקישו 1, לחזרה לתפריט הקישו 2, לבחירת מוצר הקישו 3'],
  prodAsk: ['בקשת מספר מוצר', 'הקישו את מספר המוצר וסולמית'],
  prodChosen: ['אחרי הקשת מספר מוצר', 'בחרתם מוצר {מוצר}'],
  prodConfirm: ['אישור המוצר שנבחר', 'לאישור הקישו 1, לבחירת מוצר אחר הקישו 2'],
  qtyChosen: ['אחרי הקשת כמות: פתיחה (אחריה מושמעת הכמות כמספר)', 'בחרתם'],
  qtyUnit: ['אחרי הקשת כמות: המשך', 'כרטיסים למוצר {מוצר}'],
  qtyConfirm: ['אישור הכמות שנבחרה', 'לאישור הקישו 1, לתיקון הכמות הקישו 2'],
  qtyAsk: ['בקשת כמות', 'כמה כרטיסים? הקישו את המספר וסולמית'],
  moreMenu: ['אחרי הוספת כרטיסים', 'למוצר נוסף הקישו 1, לסיום ולתשלום הקישו 2, לשמיעת הסל הקישו 3'],
  moreSave: ['אפשרות שמירת הסל', 'לשמירת הסל להתקשרות הבאה הקישו 4'],
  moreEdit: ['אפשרות עריכת הסל', 'לשינוי כמות או הסרה של מוצר הקישו 5'],
  editAsk: ['עריכה: בקשת מוצר', 'הקישו את מספר המוצר שתרצו לשנות וסולמית'],
  editQty: ['עריכה: כמות חדשה', 'הקישו את הכמות החדשה וסולמית, להסרת המוצר מהסל הקישו אפס וסולמית'],
  sum: ['סיכום ההזמנה', 'בחרתם {כרטיסים} כרטיסים{חבילה}, הסכום לתשלום, {סכום}'],
  sumMenu: ['תפריט הסיכום', 'לאישור ולתשלום הקישו 1, לחזרה לסל הקישו 2, לביטול הבחירה ולהתחלה מחדש הקישו 3'],
  payhow: ['תשלום עכשיו או מאוחר', 'לתשלום עכשיו בכרטיס אשראי הקישו 1, להזמנה ותשלום מאוחר יותר הקישו 2'],
  toPay: ['מעבר לתשלום', 'הסכום לתשלום, {סכום}, מעבירים אתכם לתשלום מאובטח'],
  paidOk: ['התשלום התקבל', 'התשלום התקבל, תודה רבה'],
  payFail: ['התשלום נכשל', 'התשלום לא עבר, הכרטיסים שבחרתם נשמרו בסל, ואפשר להתקשר שוב ולנסות שוב'],
  payCancel: ['התשלום בוטל', 'התשלום בוטל, הכרטיסים שבחרתם נשמרו בסל להתקשרות הבאה'],
  later: ['הזמנה לתשלום מאוחר', 'ההזמנה נרשמה, הסכום, {סכום}, הכרטיסים יקבלו מספרים אחרי התשלום לנציגי המכירה, תודה רבה, ובהצלחה'],
  pending: ['הזמנה שממתינה לנציג', 'ההזמנה נרשמה, הסכום, {סכום}, נציג המכירה יחזור אליכם להשלמת התשלום, תודה רבה, ובהצלחה'],
  menuHear: ['תפריט ראשי: שמיעת סך הסל', 'לשמיעת סך הסל לתשלום הקישו 8'],
  afterHear: ['אחרי הוספת מוצר בדפדוף: שמיעת סך הסל', 'לשמיעת סך הסל לתשלום הקישו 4'],
  payhowRep: ['תפריט התשלום: אפשרות תשלום אצל נציג', 'לתשלום במזומן אצל נציג הקישו 3'],
  repinfo: ['תשלום אצל נציג: תפריט', 'לשמיעת הנציגים באזור שלכם הקישו 1, להזמנה ותשלום במזומן לנציג הקישו 2'],
  cashOrder: ['הזמנה לתשלום אצל נציג', 'ההזמנה נרשמה במצב המתנה, הסכום, {סכום}, שלמו במזומן לנציג, והנציג יאשר את ההזמנה על ידי הקשת מספר הטלפון שלכם, הכרטיסים יקבלו מספרים לאחר האישור, תודה רבה'],
  stored: ['הסל נשמר', 'הסל נשמר, בהתקשרות הבאה מהטלפון הזה, תוכלו לשמוע אותו, לערוך ולהוסיף עליו, ולהשלים את הרכישה, להתראות'],
  end: ['סיום אחרי תשלום', 'בהצלחה'],
  ph_4b77ff: ['משפט בשיחה: אין מוצרים במכירה', 'אין מוצרים במכירה'],
  ph_6cb8f9: ['משפט בשיחה: המוצרים במכירה', 'המוצרים במכירה'],
  ph_5a3e76: ['משפט בשיחה: אין לכם סל שמור לתשלום. אפשר לבחור עכשיו', 'אין לכם סל שמור לתשלום. אפשר לבחור עכשיו'],
  ph_885133: ['משפט בשיחה: אין לכם סל שמור. אפשר לבחור עכשיו', 'אין לכם סל שמור. אפשר לבחור עכשיו'],
  ph_85ab35: ['משפט בשיחה: הסל ריק', 'הסל ריק'],
  ph_b880c2: ['משפט בשיחה: עדיין לא נבחרו כרטיסים', 'עדיין לא נבחרו כרטיסים'],
  ph_d9d955: ['משפט בשיחה: אפשר להוסיף כרטיסים נוספים בתשלום רגיל', 'אפשר להוסיף כרטיסים נוספים בתשלום רגיל'],
  ph_cff8e6: ['משפט בשיחה: לפני התשלום בחרו את מתנת הבונוס', 'לפני התשלום בחרו את מתנת הבונוס'],
  ph_b08b43: ['משפט בשיחה: זה סוף רשימת המוצרים', 'זה סוף רשימת המוצרים'],
  ph_5f527e: ['משפט בשיחה: צריך להקיש קוד נציג', 'צריך להקיש קוד נציג'],
  ph_9a8a13: ['משפט בשיחה: קוד הנציג לא נמצא', 'קוד הנציג לא נמצא'],
  ph_dee136: ['משפט בשיחה: ממשיכים בלי קוד נציג', 'ממשיכים בלי קוד נציג'],
  ph_347802: ['משפט בשיחה: הסל רוקן', 'הסל רוקן'],
  ph_fbcd01: ['משפט בשיחה: בחירה לא תקינה', 'בחירה לא תקינה'],
  ph_1c52ef: ['משפט בשיחה: שקלים', 'שקלים'],
  ph_c2a69e: ['משפט בשיחה: סכום לא תקין', 'סכום לא תקין'],
  ph_3ce2e4: ['משפט בשיחה: תוכלו לבחור את המתנה לפני התשלום', 'תוכלו לבחור את המתנה לפני התשלום'],
  ph_be3fed: ['משפט בשיחה: כמות לא תקינה', 'כמות לא תקינה'],
  ph_e98240: ['משפט בשיחה: מספר הטלפון לא תקין', 'מספר הטלפון לא תקין'],
  ph_9a3eea: ['משפט בשיחה: הבחירה נמחקה', 'הבחירה נמחקה'],
  ph_44a29f: ['משפט בשיחה: לא זוהה מספר המתקשר', 'לא זוהה מספר המתקשר'],
  ph_d2ad42: ['משפט בשיחה: אין לכם הרשאה לרשום הזמנות במכירה הזאת', 'אין לכם הרשאה לרשום הזמנות במכירה הזאת'],
  ph_846d30: ['משפט בשיחה: לא הוגדר לכם קוד כניסה אישי. פנו למנהל המכירה', 'לא הוגדר לכם קוד כניסה אישי. פנו למנהל המכירה'],
  ph_82c2ff: ['משפט בשיחה: קוד הכניסה שגוי', 'קוד הכניסה שגוי'],
  ph_470516: ['משפט בשיחה: לא נמצאה הזמנה שממתינה לתשלום במזומן עבור המספר הזה', 'לא נמצאה הזמנה שממתינה לתשלום במזומן עבור המספר הזה'],
  ph_9a8004: ['משפט בשיחה: ההזמנה בוטלה', 'ההזמנה בוטלה'],
  ph_7e3d98: ['משפט בשיחה: לא התקבלה הקלטה', 'לא התקבלה הקלטה'],
  ph_ddb371: ['משפט בשיחה: לא הובן. נסו שוב', 'לא הובן. נסו שוב'],
  ph_9e7fd5: ['משפט בשיחה: לא התקבל. נסו שוב', 'לא התקבל. נסו שוב'],
  ph_079b42: ['משפט בשיחה: נסיונות רבים מדי. נסו שוב מאוחר יותר', 'נסיונות רבים מדי. נסו שוב מאוחר יותר'],
  ph_3175b9: ['משפט בשיחה: להתראות', 'להתראות'],
  ph_f022bd: ['משפט בשיחה: נא להקיש את קוד הנציג או את מספר הטלפון הרשום שלכם וסולמית', 'נא להקיש את קוד הנציג או את מספר הטלפון הרשום שלכם וסולמית'],
  ph_95ee4e: ['משפט בשיחה: נא להקיש את קוד הכניסה האישי שלכם וסולמית', 'נא להקיש את קוד הכניסה האישי שלכם וסולמית'],
  ph_b2cf40: ['משפט בשיחה: נא להקיש את מספר הטלפון של הלקוח וסולמית. לחזרה הקישו אפס', 'נא להקיש את מספר הטלפון של הלקוח וסולמית. לחזרה הקישו אפס'],
  ph_ee54bb: ['משפט בשיחה: לא נמצאה הזמנה', 'לא נמצאה הזמנה'],
  ph_533194: ['משפט בשיחה: מספר הכרטיס', 'מספר הכרטיס'],
  ph_422f5e: ['משפט בשיחה: מספרי הכרטיסים מ', 'מספרי הכרטיסים מ'],
  ph_344c1d: ['משפט בשיחה: עד', 'עד'],
  ph_5c6d89: ['משפט בשיחה: לאישור לקוח נוסף הקישו 1. לחזרה לתפריט הקישו 2', 'לאישור לקוח נוסף הקישו 1. לחזרה לתפריט הקישו 2'],
  ph_b91c1c: ['משפט בשיחה: הקישו כמות כרטיסים וסולמית', 'הקישו כמות כרטיסים וסולמית'],
  ph_af93dd: ['משפט בשיחה: להוספת מוצר הקישו 1. לסיום והמשך הקישו 2. לביטול כל ההזמנה ה', 'להוספת מוצר הקישו 1. לסיום והמשך הקישו 2. לביטול כל ההזמנה הקישו 3'],
  ph_aef1f4: ['משפט בשיחה: נא להקיש את מספר הטלפון של הרוכש וסולמית. לחזרה הקישו אפס', 'נא להקיש את מספר הטלפון של הרוכש וסולמית. לחזרה הקישו אפס'],
  ph_b9e878: ['משפט בשיחה: להזנת רוכש נוסף הקישו 1. לסיום הקישו 2', 'להזנת רוכש נוסף הקישו 1. לסיום הקישו 2'],
  ph_dd58ac: ['משפט בשיחה: השלוחה לא מוגדרת', 'השלוחה לא מוגדרת'],
  ph_8b5ba8: ['משפט בשיחה: המספר שלכם לא רשום כנציג במכירה', 'המספר שלכם לא רשום כנציג במכירה'],
  ph_7695fb: ['משפט בשיחה: להרשמה כנציג הקישו 1', 'להרשמה כנציג הקישו 1'],
  ph_fb8770: ['משפט בשיחה: אם יש לכם קוד נציג, או שאתם רשומים ממספר טלפון אחר, הקישו 2', 'אם יש לכם קוד נציג, או שאתם רשומים ממספר טלפון אחר, הקישו 2'],
  ph_68cd37: ['משפט בשיחה: למעבר מיידי לתשלום הקישו 4', 'למעבר מיידי לתשלום הקישו 4'],
  ph_dee2e4: ['משפט בשיחה: נא להקיש את מספר הטלפון שלכם וסולמית, כדי שהנציג יוכל למצוא ', 'נא להקיש את מספר הטלפון שלכם וסולמית, כדי שהנציג יוכל למצוא את ההזמנה'],
  ph_69a599: ['משפט בשיחה: ההזמנה כבר שולמה, תודה רבה', 'ההזמנה כבר שולמה, תודה רבה'],
  ph_9d9867: ['משפט בשיחה: לתרומה ללא השתתפות בהגרלה', 'לתרומה ללא השתתפות בהגרלה'],
  ph_09b2e6: ['משפט בשיחה: לבחירת מוצר', 'לבחירת מוצר'],
  ph_27c4a7: ['משפט בשיחה: להמשך הפירוט הקישו 1, לחזרה הקישו 2', 'להמשך הפירוט הקישו 1, לחזרה הקישו 2'],
  ph_57bd9f: ['משפט בשיחה: בחבילת', 'בחבילת'],
  ph_3bfe97: ['משפט בשיחה: ההזמנה לא נמצאה', 'ההזמנה לא נמצאה'],
  ph_bde230: ['משפט בשיחה: מספר הכרטיס שלכם', 'מספר הכרטיס שלכם'],
  ph_577fcc: ['משפט בשיחה: מספרי הכרטיסים שלכם מ', 'מספרי הכרטיסים שלכם מ'],
  ph_96cc9f: ['משפט בשיחה: אם יש בידכם קוד נציג או מגייס, או מספר הטלפון שלו, הקישו אות', 'אם יש בידכם קוד נציג או מגייס, או מספר הטלפון שלו, הקישו אותו וסולמית, לדילוג הקישו אפס וסולמית'],
  ph_7ee54f: ['משפט בשיחה: נסו שוב, או הקישו אפס וסולמית לדילוג', 'נסו שוב, או הקישו אפס וסולמית לדילוג'],
  ph_fa4160: ['משפט בשיחה: ההזמנה שולמה, תודה רבה', 'ההזמנה שולמה, תודה רבה'],
  ph_4855de: ['משפט בשיחה: התשלום בוטל, ההזמנה נשמרה, ונציג המכירה יחזור אליכם', 'התשלום בוטל, ההזמנה נשמרה, ונציג המכירה יחזור אליכם'],
  ph_1a99c5: ['משפט בשיחה: התשלום לא עבר, ההזמנה נשמרה, ונציג המכירה יחזור אליכם', 'התשלום לא עבר, ההזמנה נשמרה, ונציג המכירה יחזור אליכם'],
  ph_e4cb65: ['משפט בשיחה: שגיאה', 'שגיאה'],
  ph_1b0073: ['משפט בשיחה: אירעה תקלה, נסו שוב מאוחר יותר', 'אירעה תקלה, נסו שוב מאוחר יותר'],
  ph_069ab1: ['משפט בשיחה: לא זוהה מספר הטלפון שלכם. נסו להתקשר ממספר מזוהה', 'לא זוהה מספר הטלפון שלכם. נסו להתקשר ממספר מזוהה'],
  ph_688859: ['משפט בשיחה: לא נמצאו הזמנות על מספר הטלפון הזה במכירה. אם הזמנתם ממספר א', 'לא נמצאו הזמנות על מספר הטלפון הזה במכירה. אם הזמנתם ממספר אחר, התקשרו ממנו'],
  ph_4a1b0b: ['משפט בשיחה: כרטיסים בכל המוצרים בקטלוג לפי החבילה', 'כרטיסים בכל המוצרים בקטלוג לפי החבילה'],
  ph_838e6d: ['משפט בשיחה: זה סוף ההזמנות. להתראות', 'זה סוף ההזמנות. להתראות'],
  ph_e38ea0: ['משפט בשיחה: ההרשמה בטלפון סגורה. לפרטים פנו למנהלי המכירה', 'ההרשמה בטלפון סגורה. לפרטים פנו למנהלי המכירה'],
  ph_6c642a: ['משפט בשיחה: המספר שלכם רשום כנציג אבל החשבון לא פעיל. פנו למנהלי המכירה', 'המספר שלכם רשום כנציג אבל החשבון לא פעיל. פנו למנהלי המכירה'],
  ph_cb5b70: ['משפט בשיחה: אתם כבר רשומים כנציגים במכירה. קוד הנציג שלכם', 'אתם כבר רשומים כנציגים במכירה. קוד הנציג שלכם'],
  ph_e24226: ['משפט בשיחה: קוד הכניסה שלכם', 'קוד הכניסה שלכם'],
  ph_fdc36f: ['משפט בשיחה: כתובת המייל לא תקינה. נסו שוב', 'כתובת המייל לא תקינה. נסו שוב'],
  ph_2d15e7: ['משפט בשיחה: קוד הכניסה צריך להיות בן 4 ספרות', 'קוד הכניסה צריך להיות בן 4 ספרות'],
  ph_c3d869: ['משפט בשיחה: להרשמה כנציג או מגייס במכירה הקישו 1. ליציאה הקישו 9', 'להרשמה כנציג או מגייס במכירה הקישו 1. ליציאה הקישו 9'],
  ph_4e1335: ['משפט בשיחה: לדילוג הקישו אפס', 'לדילוג הקישו אפס'],
  ph_b5ff0e: ['משפט בשיחה: בחרו את הקבוצה שלכם', 'בחרו את הקבוצה שלכם'],
  ph_4b6839: ['משפט בשיחה: בלי קבוצה הקישו אפס', 'בלי קבוצה הקישו אפס'],
  ph_28faa7: ['משפט בשיחה: אם יש לכם מספר טלפון נוסף שממנו תתקשרו, הקישו אותו וסולמית, ', 'אם יש לכם מספר טלפון נוסף שממנו תתקשרו, הקישו אותו וסולמית, לדילוג הקישו אפס וסולמית'],
  ph_70a752: ['משפט בשיחה: בחרו קוד כניסה אישי בן 4 ספרות והקישו אותו, בהתקשרות הבאה תת', 'בחרו קוד כניסה אישי בן 4 ספרות והקישו אותו, בהתקשרות הבאה תתבקשו להקיש אותו'],
  ph_6b1597: ['משפט בשיחה: אם יש לכם יעד גיוס, הקישו אותו בשקלים וסולמית. בלי יעד הקישו', 'אם יש לכם יעד גיוס, הקישו אותו בשקלים וסולמית. בלי יעד הקישו אפס וסולמית'],
  ph_5b85b9: ['משפט בשיחה: לא הצלחנו לרשום אתכם. נסו שוב מאוחר יותר', 'לא הצלחנו לרשום אתכם. נסו שוב מאוחר יותר'],
  ph_901cb0: ['משפט בשיחה: חזרה, קוד הנציג שלכם', 'חזרה, קוד הנציג שלכם'],
  ph_b48827: ['משפט בשיחה: רכישות שייעשו עם קוד הנציג שלכם יירשמו על שמכם. בהצלחה', 'רכישות שייעשו עם קוד הנציג שלכם יירשמו על שמכם. בהצלחה'],
  ph_f2fd5e: ['משפט בשיחה: כניסת נציגים, נא להקיש את קוד הנציג או את מספר הטלפון הרשום ', 'כניסת נציגים, נא להקיש את קוד הנציג או את מספר הטלפון הרשום שלכם וסולמית'],
  ph_3d798f: ['משפט בשיחה: קוד הנציג או קוד הכניסה שגויים. התקשרו שוב', 'קוד הנציג או קוד הכניסה שגויים. התקשרו שוב'],
  ph_e62023: ['משפט בשיחה: עדיין לא קבעתם יעד', 'עדיין לא קבעתם יעד'],
  ph_f3cec8: ['משפט בשיחה: עדיין אין רכישות על שם מגייסים', 'עדיין אין רכישות על שם מגייסים'],
  ph_896eac: ['משפט בשיחה: המספר לא תקין', 'המספר לא תקין'],
  ph_c9ab95: ['משפט בשיחה: הקישו את היעד שלכם בשקלים וסולמית. לביטול היעד הקישו אפס וסו', 'הקישו את היעד שלכם בשקלים וסולמית. לביטול היעד הקישו אפס וסולמית'],
  ph_7c0ed9: ['משפט בשיחה: כמה קטלוגים חילקתם עכשיו? הקישו את המספר וסולמית', 'כמה קטלוגים חילקתם עכשיו? הקישו את המספר וסולמית'],
};
/* פירוק הודעה לחלקים: טקסט קבוע, ומשתנה שמושמע אוטומטית באמצע (סכום, כמות, שם מוצר...). לכל חלק קבוע אפשר להעלות הקלטה */
const PH_RE = /(\{(?:מכירה|סכום|כרטיסים|חבילה|מקש|מוצר|שם|מספר|טקסט)\})/;
function partsOf(text) { return String(text).split(PH_RE).map(x => { const m = /^\{(.+)\}$/.exec(x); return m ? { v: m[1] } : { s: x.trim() }; }); }
/* הודעה עם החלקים הנוספים שהמנהל הוסיף לה (cfg.ivrAdd): טקסט או הקלטה, לפני ההודעה או אחריה */
function M(s, key, V) {
  const AD = (((s || {}).cfg || {}).ivrAdd || {})[key], base = M0(s, key, V);
  if (!Array.isArray(AD) || !AD.length) return base;
  const seg = x => x.t ? T(x.t) : x.y ? fy(s, x.y) : '';
  return AD.filter(x => x.b).map(seg).concat(base, AD.filter(x => !x.b).map(seg)).filter(Boolean).join('.');
}
function M0(s, key, V) {
  s = s || {}; /* גם לפני שהמכירה נטענה (למשל שלוחה לא מוגדרת) */
  const cfg = s.cfg || {}, ia = cfg.ivrAudio || {}, ivp = (cfg.ivr || {}).recDir || (cfg.ivr || {}).path, P = partsOf(MSG[key][1]);
  const au = i => { const a = ia[key + '#' + i] || (i === 0 ? ia[key] : null); return a && (a.y || a.mute) ? a : null; };
  /* הקלטה אחת לכל ההודעה: מחליפה את כל הטקסט (גם את הסכום והכמות). או סימון "בלי טקסט": ההודעה לא מושמעת */
  const all = ia[key + '#all'];
  if (all && all.mute) return '';
  if (all && all.y && ivp) return fy(s, all.y);
  const val = k => V && V[k] != null ? V[k] : k === 'מכירה' ? A().cfgOf(s).title : '';
  /* אם הועלתה הקלטה לחלק כלשהו: החלקים הקבועים בלי הקלטה מושמעים כטקסט, והמשתנים (סכום, כמות...) מושמעים אוטומטית */
  if (P.some((x, i) => x.s && au(i) && (au(i).mute || ivp))) {
    const out = [];
    P.forEach((x, i) => {
      if (x.v) { const v = val(x.v); if (v !== '' && v != null) out.push((x.v === 'כרטיסים' || x.v === 'מקש' || x.v === 'מספר') && /^\d+$/.test(String(v)) ? 'n-' + v : T(v)); }
      else if (x.s) { const a = au(i); if (a && a.mute) return; if (a && a.y && ivp) out.push(fy(s, a.y)); else out.push(T(x.s)); }
    });
    return out.join('.');
  }
  const own = ((cfg.ivrtxt) || {})[key], txt = String(own || '').trim() || MSG[key][1];
  /* משתנה שהוא הקלטה (למשל שם חבילה מוקלט): מקריאים חלק אחרי חלק, וההקלטה במקום המשתנה */
  if (V && Object.values(V).some(x => x && typeof x === 'object' && x.raw)) return partsOf(txt.replace(/(^|\s)([בלמ])\{חבילה\}/g, (m0, sp, p) => sp + { 'ב': 'בחבילה', 'ל': 'לחבילה', 'מ': 'מחבילה' }[p] + ' {חבילה}')).map(x => { if (x.v) { const v = val(x.v); return v && typeof v === 'object' ? v.raw : v !== '' && v != null ? ((x.v === 'כרטיסים' || x.v === 'מקש' || x.v === 'מספר') && /^\d+$/.test(String(v)) ? 'n-' + v : T(v)) : ''; } return x.s && /[\u0590-\u05FFA-Za-z0-9]/.test(x.s) ? T(x.s) : ''; }).filter(Boolean).join('.');
  /* מספרים מושמעים כמספר מוקלט של ימות (n-) והטקסט שסביבם בנפרד: כך החלקים הקבועים נשמרים במטמון ההקראה של ימות, ולא נוצרת הקראה חדשה (איטית) לכל מספר */
  const segs = [], buf = []; const flush = () => { const x = buf.join('').trim(); buf.length = 0; if (x) segs.push(T(x)); };
  String(txt).split(PH_RE).map(x => { const m = /^\{(.+)\}$/.exec(x); return m ? { v: m[1] } : { s: x }; }).forEach(x => {
    if (!x.v) { buf.push(x.s || ''); return; }
    const v = String(val(x.v) == null ? '' : val(x.v)), m = v.match(/^(\d{1,7}) (שקלים|כרטיסים|כרטיס)$/);
    if (/^\d{1,7}$/.test(v) && ['כרטיסים', 'מספר', 'מקש', 'סכום'].includes(x.v)) { flush(); segs.push('n-' + v); }
    else if (m && ['סכום', 'טקסט'].includes(x.v)) { flush(); segs.push('n-' + m[1]); buf.push(m[2] + ' '); }
    else buf.push(v);
  });
  flush();
  return segs.filter(Boolean).join('.');
}
/* שם החבילה בטלפון: הקלטה של השם (לשונית החבילות) אם הועלתה, אחרת הקראה */
const pkgNameRaw = (s, k) => { const yn = ((k && k.cfg) || {}).yn; return yn ? fy(s, yn) : ''; };
/* קובץ הקלטה בנתיב מלא (תיעוד ימות: f-/8/error משמיע את error מתיקייה 8), כך שכל שלוחה של המכירה משמיעה מתיקיית ההקלטות בלי הגדרה נוספת. בקו נוסף ההקלטות מועתקות לתיקייה עם אותו מספר */
const fy = (s, y) => { const iv = ((s && s.cfg) || {}).ivr || {}, d = (iv.recDir || iv.path || '').replace(/^\/+|\/+$/g, ''); return y && d ? 'f-/' + d + '/' + y : ''; };
const pkgKey = (k, i) => String(+((k.cfg || {}).key) || i + 1);
/* מקשים מיוחדים שפועלים בכל שלב (הגדרה בניהול): חזרה שלב אחורה, יציאה לשלוחה הראשית של הקו, או מעבר לשלוחה. ברירת מחדל: אפס חזרה, כוכבית יציאה */
const keysOf = c => { const K = ((c || {}).ivr || {}).keys; return K && typeof K === 'object' ? K : { '0': { a: 'back' }, '*': { a: 'exit' } }; };
const keyWord = k => k === '*' ? 'כוכבית' : k;

/* השחזור: מצב השיחה אחרי כל ההקשות.
   saved = הסל השמור של המתקשר כפי שהיה בתחילת השיחה ({pkg_id, items}), אם יש */
function replay(s, R, ans, saved, mode, PUB, callerPh, pk) {
  /* pk (מהכתובת של השלוחה, &pk=): שלוחה לחבילה אחת (pk=3) או תפריט רק לחלק מהחבילות (pk=2,3) */
  const pkOnly = String(pk || '').split(/[^0-9]+/).map(Number).filter(Boolean);
  const c = A().cfgOf(s), prods = s.products.filter(p => p.active !== false), pkgs = s.pkgs.filter(A().pkgLive).filter(k => !pkOnly.length || pkOnly.includes(+k.id));
  const forced = pkOnly.length === 1 && pkgs.length === 1 ? pkgs[0] : null;
  const repAsk = w => c.repPhone === w || c.repPhone === 'both', cartOn = (s.cfg || {}).phoneCart !== false;
  const st = { phase: 'menu', cart: [], pkg: null, rep: null, tries: 0, msg: [] };
  if (cartOn && saved) {
    st.cart = (Array.isArray(saved.items) ? saved.items : []).map(x => ({ p: +x.p, n: Math.floor(+x.n) })).filter(x => x.n > 0 && prods.some(p => p.id === x.p));
    st.pkg = saved.pkg_id ? pkgs.find(k => k.id === +saved.pkg_id) || null : null;
  }
  if (forced && st.pkg && st.pkg.id !== forced.id) st.pkg = forced;
  st.hadSaved = !!(st.cart.length || st.pkg);
  /* מה עושה "שמיעת כל המוצרים" בתפריט: list = בקבוצות (כמו קודם), auto = דפדוף אוטומטי, menu = דפדוף עם תפריט אחרי כל מוצר, none = לא מוצג.
     mode (מהכתובת של השלוחה, &mode=) = כניסה ישירה לסוג מסוים: num / list / auto / menu */
  const ivc = (s.cfg || {}).ivr || {}, browse = ['auto', 'menu', 'none'].includes(ivc.browse) ? ivc.browse : 'list';
  if (mode === 'donate') mode = 'don';
  mode = ['num', 'list', 'auto', 'menu', 'don', 'cart', 'pay', 'pkg'].includes(mode) ? mode : '';
  st.mode = mode;
  /* מספרי המקשים בתפריט הראשי: בלי חבילות התפריט מתחיל ב-1 */
  const menuKeys = () => { const k = pkgs.length ? { pkg: '1', prod: '2', all: '3' } : { pkg: null, prod: '1', all: '2' }; if (browse === 'none') k.all = null; return k; };
  st.menuKeys = menuKeys;
  const startBrowse = (m, i) => {
    if (!prods.length) { st.msg.push(M(s, 'ph_4b77ff')); st.phase = 'menu'; return; }
    if (!st.brSeen) { st.brSeen = true; st.msg.push(M(s, m === 'auto' ? 'brwIntroA' : 'brwIntroM')); }
    st.bm = m; st.bi = Math.max(0, Math.min(prods.length - 1, i || 0)); st.phase = 'brw';
  };
  const entry = m => {
    if (m === 'num') { st.prodFrom = 'menu'; st.phase = 'prod'; }
    else if (m === 'don') donStart();
    else if (m === 'auto' || m === 'menu') startBrowse(m, 0);
    else { st.msg.push(M(s, 'ph_6cb8f9')); st.allAt = 0; st.phase = 'allp'; listChunk(); }
  };
  const goHome = () => {
    if (mode === 'pay') { if (st.hadSaved) { const H = hear(); st.msg.push(...(H.length > 6 ? [H[0], H[H.length - 1]] : H)); const q = quote(); if (q.error) { st.msg.push(T(q.message || 'הסל ריק')); st.phase = 'menu'; } else goSum(); } else { st.msg.push(M(s, 'ph_5a3e76')); st.phase = 'menu'; } return; }
    if (mode === 'cart' && !st.hadSaved) { st.msg.push(M(s, 'ph_885133')); st.phase = 'menu'; return; }
    if (st.hadSaved) { if (forced && !st.pkg) st.pkg = forced; st.phase = 'saved'; } else if (forced) { selPkg(forced); st.pkgStart = true; } else if ((pkOnly.length > 1 || mode === 'pkg') && pkgs.length) { st.phase = 'pkg'; st.pkgMenu = true; } else if (mode && mode !== 'cart') entry(mode); else st.phase = 'menu'; };
  const iv0 = (s.cfg || {}).ivr || {}, MENU = Array.isArray(iv0.menu) && iv0.menu.length ? iv0.menu : null, donOn = mode === 'don' || !!(MENU && MENU.some(r => r.a === 'don'));
  /* סכומי תרומה קבועים מראש (כמו באתר), ואחריהם "סכום אחר" */
  const DAM = String((((s.cfg || {}).cine) || {}).donAmts || '180,360,500,1000').split(/[,\s]+/).map(x => Math.floor(+x)).filter(x => x > 0).slice(0, 6);
  const donStart = () => { st.don = 0; st.phase = DAM.length ? 'donpick' : 'don'; };
  st.DAM = DAM;
  st.MENU = MENU; st.don = 0;
  /* תרומה ללא כרטיסים: נוספת לסכום ונרשמת בנפרד (באותו אופן כמו באתר) */
  const quote = () => { let q = C.price(s.products, st.pkg, st.cart); if (donOn && st.don > 0) { if (q.error === 'empty') q = { amount: 0, count: 0, lines: [], left: null, pkgPrice: 0, extra: 0, bonus: 0 }; if (!q.error) q = { ...q, amount: Math.round((q.amount + st.don) * 100) / 100, don: st.don }; } return q; };
  /* פירוט החבילות וההטבות: שם, מחיר ומה כלול */
  const pkgInfo = () => { if (!pkgs.length) return [M(s, 'noPkg')]; const out = [], tk = n => +n === 1 ? 'כרטיס אחד' : n + ' כרטיסים';
    pkgs.forEach((k, i) => { let t = 'חבילה ' + k.name + ' במחיר ' + nis(k.price);
      if (k.kind === 'free') t += ' כוללת ' + tk(+k.qty || 0) + ' לבחירתכם';
      else if (k.kind === 'credit') t += ' כוללת ' + nis(+k.credit || 0) + ' לניצול על כרטיסים';
      else if (Array.isArray(k.comp) && k.comp.length) t += ' כוללת ' + k.comp.filter(c => +c.n > 0).map(c => { const p = s.products.find(y => String(y.id) === String(c.p)); return p ? tk(c.n) + ' למוצר ' + p.num + ' ' + p.name : ''; }).filter(Boolean).join(' ');
      const b = (k.cfg || {}).bonus; if (+b > 0) t += ' ועוד ' + tk(+b) + ' במתנה';
      out.push(T(t)); });
    return out; };
  const ccOn = !!(((s.cfg || {}).ivr || {}).cc || {}).on, laterOn = c.allowUnpaid && ccOn;
  /* לפני התשלום: אם אפשר גם לשלם בכרטיס בטלפון וגם להזמין בלי תשלום, שואלים */
  const cashOn = !!c.cashRep; PUB = PUB || [];
  const areas = [...new Set(PUB.map(r => r.city || ''))], areaName = a => a || 'כללי';
  /* אפשרויות התשלום: pay = אשראי בטלפון (1), later = הזמנה ותשלום מאוחר (2), rep = מזומן אצל נציג (3) */
  const payOpts = () => { const o = laterOn ? ['pay', 'later'] : ['pay']; if (cashOn) { if (!ccOn) return ['rep']; o.push('rep'); } return o; };
  st.payOpts = payOpts;
  const toPay = () => { const o = payOpts(); return o.length > 1 ? 'payhow' : o[0] === 'rep' ? 'repinfo' : 'pay'; };
  st.areas = areas; st.areaName = areaName; st.PUB = PUB;
  const afterRep = ph => { if (ph === 'repA') goHome(); else st.phase = toPay(); };
  const qtyOf = id => st.cart.filter(x => x.p === id).reduce((t, x) => t + x.n, 0);
  const setQty = (id, n) => { st.cart = st.cart.filter(x => x.p !== id); if (n > 0) st.cart.push({ p: id, n }); };
  /* שמיעת הסל: מצב החבילה (כמה נבחרו, כמה נותרו), פירוט המוצרים (כמה מהחבילה וכמה בתשלום) והסך לתשלום */
  const hear = () => { const tk = n => +n === 1 ? 'כרטיס אחד' : n + ' כרטיסים', out = [], k = st.pkg, q = quote(), ok = !q.error, byId = id => s.products.find(y => String(y.id) === String(id));
    if (k) {
      const kn = pkgNameRaw(s, k) ? { raw: pkgNameRaw(s, k) } : String(k.name || '').replace(/^\s*חביל[הת]\s+/, ''); out.push(M(s, 'cartPkg', { 'חבילה': kn }));
      if (k.kind === 'free') { const left = ok && q.left && q.left.tickets != null ? q.left.tickets : +k.qty || 0, tot = +k.qty || 0; out.push(tot - left > 0 ? M(s, 'cartPkgUsed', { 'כרטיסים': tot - left }) : M(s, 'cartPkgNone')); out.push(left ? M(s, 'cartPkgLeft', { 'כרטיסים': left }) : M(s, 'pkgDone')); }
      else if (k.kind === 'credit') { const left = ok && q.left && q.left.credit != null ? q.left.credit : +k.credit || 0, tot = +k.credit || 0; out.push(T('ניצלתם ' + nis(Math.round((tot - left) * 100) / 100) + ' מתוך ' + nis(tot) + (left ? ' נותרו ' + nis(left) + ' לניצול' : ' ניצלתם את כל החבילה'))); }
      else { const pc = pkgCnt(k); if (pc && !(Array.isArray(k.comp) && k.comp.length)) out.push(T(tk(pc.per) + ' בכל אחד מ ' + pc.prods + ' המוצרים, סך הכל ' + tk(pc.tickets))); }
    }
    if (ok) q.lines.forEach(L => { const p = byId(L.p); if (!p) return; const paid = L.n - L.pkg - (L.bonus || 0), amt = Math.round(paid * +p.price * 100) / 100;
      out.push(T('מוצר ' + p.num + ' ' + p.name + ' ' + tk(L.n) + (k && L.pkg && paid ? ' מהם ' + L.pkg + ' מהחבילה' : (k && L.pkg ? ' מהחבילה' : '')) + (paid && +p.price ? (k ? ' ו ' + paid + ' בתשלום נפרד ' : ' ') + 'בסכום ' + nis(amt) : ''))); });
    else st.cart.forEach(x => { const p = byId(x.p); if (p) out.push(T(tk(x.n) + ' למוצר ' + p.num + ' ' + p.name)); });
    if (st.don > 0) out.push(T('תרומה בסך ' + nis(st.don)));
    if (!out.length) out.push(M(s, 'ph_85ab35'));
    else if (ok) out.push(T('סך הכל ' + tk(q.count) + (k && +q.pkgPrice ? ' מחיר החבילה ' + nis(q.pkgPrice) + (q.extra ? ' ועוד ' + nis(q.extra) + ' כרטיסים נוספים' : '') : '') + ' בסכום ' + nis(q.amount)));
    else if (k && !st.cart.length) out.push(M(s, 'ph_b880c2'));
    return out; };
  st.hear = hear;
  st.hearPkg = () => hear().slice(0, st.pkg ? (st.pkg.kind === 'free' ? 3 : st.pkg.kind === 'credit' ? 2 : 1) : 0);
  /* כמה כרטיסים חבילה קבועה נותנת ("כל הקטלוג"): לכל מוצר, כמה מוצרים, סך הכל */
  const pkgCnt = k => { const q = C.price(s.products, k, []); if (q.error) return null; const L = (q.lines || []).filter(x => x.pkg); return L.length ? { per: L[0].pkg, prods: L.length, tickets: L.reduce((a, x) => a + x.pkg, 0) } : null; };
  const pmOf = k => k && k.kind !== 'fixed' ? (+k.maxPer || +((k.cfg || {}).maxPer) || 0) : 0;
  const bonusOfPkg = k => { const B = k && (k.cfg || {}).bonus; return B && typeof B === 'object' && Array.isArray(B.items) && B.items.length ? B : null; };
  st.bonusOfPkg = bonusOfPkg;
  /* בחירת חבילה: "זכיתם ב...", פירוט, ומתנת בונוס */
  function selPkg(k0) {
    st.pkg = k0; st.cart = []; st.bonus = '';
    const k = st.pkg, nm = String(k.name || '').replace(/^חבילה\s+/, ''), pm = pmOf(k), B = bonusOfPkg(k);
    /* הקלטה של החבילה עצמה (לשונית החבילות) במקום "זכיתם ב..." */
    const ky = (k.cfg || {}).y; st.msg.push(ky && fy(s, ky) ? fy(s, ky) : M(s, 'pkgWon', { 'חבילה': pkgNameRaw(s, k) ? { raw: pkgNameRaw(s, k) } : nm }));
    if (k.kind === 'fixed') { const pc = pkgCnt(k); if (pc && !(Array.isArray(k.comp) && k.comp.length)) st.msg.push(T('בחבילה ' + (pc.per === 1 ? 'כרטיס אחד' : pc.per + ' כרטיסים') + ' בכל אחד מ ' + pc.prods + ' המוצרים בקטלוג, סך הכל ' + pc.tickets + ' כרטיסים')); st.msg.push(M(s, 'ph_d9d955')); st.phase = 'more'; }
    else { const br = browse === 'auto' || browse === 'menu'; if (br || k.kind !== 'free') st.msg.push(T(k.kind === 'free' ? 'יש לכם ' + k.qty + ' כרטיסים לבחירה' + (pm ? ' עד ' + pm + ' כרטיסים לכל מוצר' : '') : 'יש לכם ' + nis(k.credit) + ' לניצול')); if (br) startBrowse(browse, 0); else st.phase = 'prod'; }
    if (B && B.mode === 'auto') st.msg.push(T('וקיבלתם בונוס מתנה ' + B.items.join(' ו')));
    else if (B) { st.bonusNext = st.phase; st.phase = 'bonusAsk'; }
  }
  /* בחבילה לבחירה חופשית: כמה כרטיסים נותרו לבחירה (מושמע בכל כניסה לבחירת מוצר ולתפריט) */
  st.incOf = p => { const k = st.pkg; if (!k || k.kind !== 'free' || !p || (Array.isArray(k.products) && k.products.length && !k.products.map(String).includes(String(p.id)))) return 0; /* מוצר שהחבילה לא חלה עליו: לא "ייכלל בחבילה" */ const q = quote(), left = !q.error && q.left && q.left.tickets != null ? q.left.tickets : (q.error === 'empty' ? +k.qty || 0 : 0); if (!(left > 0)) return 0; const pm = pmOf(k), had = (st.cart.find(x => x.p === p.id) || {}).n || 0; return Math.max(0, pm ? Math.min(left, pm - had) : left); }; /* כמה כרטיסים במוצר הזה עוד ייכללו בחבילה */
  st.leftSay = () => { const k = st.pkg; if (!k || k.kind !== 'free') return ''; const q = quote(), left = !q.error && q.left && q.left.tickets != null ? q.left.tickets : (q.error === 'empty' ? +k.qty || 0 : null); if (left == null) return ''; return left ? [M(s, 'pkgLeft', { 'טקסט': left === 1 ? 'כרטיס אחד' : left + ' כרטיסים' }), pmOf(k) ? M(s, 'pkgPer', { 'כרטיסים': pmOf(k) }) : ''].filter(Boolean).join('.') : M(s, 'pkgDone'); };
  const goSum = () => { const B = bonusOfPkg(st.pkg); if (B && B.mode === 'choose' && !st.bonus) { st.msg.push(M(s, 'ph_cff8e6')); st.bonusNext = 'sum'; st.phase = 'bonus'; } else st.phase = 'sum'; };
  /* שמיעת הסל בחלקים: עד 10 שורות בכל פעם, "להמשך הקישו 1" */
  const hearStart = () => { const L = hear(); if (L.length <= 12) { st.msg.push(...L); return; } st.hq = L; st.hi = 0; st.hb = st.phase; st.phase = 'hearp'; hearChunk(); };
  const hearChunk = () => { const L = st.hq || [], n = st.hi === 0 ? 11 : 10; st.msg.push(...L.slice(st.hi, st.hi + n)); st.hi += n; if (st.hi >= L.length) { st.phase = st.hb || 'more'; st.hq = null; } };
  const listChunk = () => {
    const n = Math.max(3, Math.min(30, +(((s.cfg || {}).ivr || {}).listChunk) || 10)), from = st.allAt || 0;
    prods.slice(from, from + n).forEach(p => st.msg.push(...prodSay(s, p, true, false, st.incOf(p))));
    st.allAt = from + n;
    if (st.allAt >= prods.length) { st.msg.push(M(s, 'ph_b08b43')); st.phase = 'menu'; }
  };
  if (repAsk('start')) st.phase = 'repA'; else goHome();
  st.entry = st.phase; st.entryFrom = st.prodFrom; /* השלב הראשון בשלוחה: חזרה ממנו = יציאה לשלוחה שמעל בימות */
  st.first = st.msg; /* הודעות של הכניסה הישירה (למשל ההסבר לפני הדפדוף), מושמעות אחרי הפתיחה */
  /* אפס = שלב אחורה (סולמית לבד ושקט נשלחים מימות כאותו ערך, ולכן לא משמשים לחזרה). כוכבית = יציאה לשלוחה הראשית של הקו */
  const BACK = { donpick: 'menu', bonusAsk: 'pkg', hearp: () => st.hb || 'more', bonus: 'pkg', pkg: 'menu', prod: () => st.prodFrom || 'menu', prodok: 'prod', brw: 'menu', qty: () => st.fromBrw ? 'brw' : 'prod', qtyok: () => st.fromBrw ? 'brw' : 'prod', after: 'brw', more: 'menu', edit: 'more', editq: 'edit', editok: 'editq', sum: 'more', payhow: 'sum', allp: 'menu', don: () => st.DAM.length ? 'donpick' : 'menu', donok: 'don', repinfo: 'sum', repArea: 'repinfo', repList: 'repinfo', cashph: 'repinfo' };
  const NOMORE = !!(((s.cfg || {}).ivr || {}).noMore), IVC = (s.cfg || {}).ivr || {}, WAIT = +IVC.prodWait > 0 && +IVC.silY === +IVC.prodWait ? fy(s, 'sil' + IVC.prodWait) : '';
  const KEYS = keysOf(s.cfg), NUMPH = new Set(['repArea', 'cashph', 'edit', 'editq', 'don', 'prod', 'qty']);
  const optKey = (ph, k) => {
    const hc = st.cart.length || st.pkg || st.don, extra = (hc ? ['9'] : []).concat(hc && c.hearCart ? ['8'] : []);
    if (ph === 'menu') return (MENU ? MENU.map(r => r.k) : Object.values(menuKeys()).filter(Boolean)).concat(extra).includes(k);
    if (ph === 'pkg') return (st.pkgList || pkgs).some((x, j) => pkgKey(x, j) === k);
    if (ph === 'donpick') return +k >= 1 && +k <= st.DAM.length + 1;
    if (ph === 'bonus') { const B = bonusOfPkg(st.pkg); return !!B && +k >= 1 && +k <= B.items.length; }
    if (ph === 'repList' || ph === 'repArea') return true;
    return +k >= 1 && +k <= 5;
  };
  st.pkgList = pkgs; st.ai = 0;
  for (const v0 of ans) {
    st.ai++;
    const raw = String(v0 == null ? '' : v0).trim(), v = raw.replace(/\D/g, ''), empty = !v && !raw.includes('*'); st.msg = [];
    if (st.phase !== 'repA' && st.phase !== 'repB' && st.phase !== 'bye') {
      /* מקש מיוחד: כוכבית בכל מקום; אפס גם במסכי הקשת מספר (אפס וסולמית); 6 עד 9 רק בתפריטים של מקש אחד, ורק אם המקש אינו אפשרות של התפריט הזה */
      const KK = raw.includes('*') ? '*' : v.length === 1 && raw.replace(/#/g, '') === v ? v : '';
      let ka = KK ? KEYS[KK] : null;
      if (ka && KK === '0' && st.phase === 'editq') ka = null;
      if (ka && KK !== '0' && KK !== '*' && (NUMPH.has(st.phase) || optKey(st.phase, KK))) ka = null;
      if (ka && ka.a === 'exit') { st.phase = 'exit'; break; }
      if (ka && ka.a === 'goto' && ka.to) { st.goto = ka.to; st.phase = 'goto'; break; }
      if (ka && ka.a === 'back' && ((st.phase === st.entry && st.prodFrom === st.entryFrom) || (!BACK[st.phase] && KK === '*'))) { st.phase = 'up'; break; } /* אין שלב קודם במכירה: חזרה לשלוחה שמעל */
      if (ka && ka.a === 'back' && BACK[st.phase]) { const b = BACK[st.phase]; st.phase = typeof b === 'function' ? b() : b; continue; }
      if (KK === '*') { st.phase = 'exit'; break; } /* כוכבית בלי הגדרה: כמו עד היום, יציאה */
    }
    if (st.phase === 'repA' || st.phase === 'repB') {
      if (v === '0' || v === '') { if (c.repSkip) { afterRep(st.phase); st.tries = 0; } else st.msg.push(M(s, 'ph_5f527e')); continue; }
      const r = R.get(v) || (v.length >= 9 ? R.get(A().phoneN(v)) : null);
      if (r) { st.rep = r; st.msg.push(r.name ? M(s, 'repOk', { 'שם': r.name }) : T('תודה')); afterRep(st.phase); st.tries = 0; continue; }
      st.tries++; st.msg.push(M(s, 'ph_9a8a13'));
      if (st.tries >= 2 && c.repSkip) { st.msg.push(M(s, 'ph_dee136')); afterRep(st.phase); st.tries = 0; }
      else if (st.tries >= 3) { st.phase = 'bye'; }
      continue;
    }
    if (st.phase === 'saved') {
      st.savedSeen = true;
      if (v === '1') { st.prodFrom = 'more'; st.fromBrw = false; st.phase = 'prod'; st.noLeft = true; } /* ישר להקשת מוצר נוסף (מצב החבילה כבר נאמר) */
      else if (v === '2') hearStart();
      else if (v === '3') { st.cart = []; st.pkg = null; st.hadSaved = false; st.phase = 'menu'; st.msg.push(M(s, 'ph_347802')); }
      else if (v === '4') { const q = quote(); if (q.error) st.msg.push(T(q.message || 'הסל ריק')); else goSum(); }
      else st.msg.push(M(s, 'ph_fbcd01'));
      continue;
    }
    /* רשימת כל המוצרים בקבוצות, כדי שהתשובה לימות לא תהיה ארוכה מדי כשיש הרבה מוצרים */
    if (st.phase === 'allp') {
      if (v === '1') listChunk(); else if (v === '2') st.phase = 'menu'; else if (v === '3') { st.prodFrom = 'allp'; st.phase = 'prod'; } else st.msg.push(M(s, 'ph_fbcd01'));
      continue;
    }
    /* דפדוף במוצרים, מוצר אחרי מוצר */
    if (st.phase === 'brw') {
      if (v === '1') { const p = prods[st.bi]; st.cur = p; st.fromBrw = true; if (qtyOf(p.id)) st.msg.push(T('יש כבר בסל ' + qtyOf(p.id) + ' כרטיסים למוצר הזה')); st.phase = 'qty'; }
      else if (v === '2') { if (st.bi > 0) st.bi--; else st.msg.push(M(s, 'brwFirst')); }
      else if (v === '3' || (empty && st.bm === 'auto')) { st.bi++; if (st.bi >= prods.length) { st.msg.push(M(s, 'brwEnd')); st.phase = 'menu'; } }
      else if (v === '0') st.phase = 'menu';
      else st.msg.push(M(s, 'ph_fbcd01'));
      continue;
    }
    if (st.phase === 'after') {
      if (v === '1') { st.bi++; if (st.bi >= prods.length) { st.msg.push(M(s, 'brwEnd')); st.phase = 'menu'; } else st.phase = 'brw'; }
      else if (v === '2') { st.bi = 0; st.phase = 'brw'; }
      else if (v === '3') { const q = quote(); if (q.error) st.msg.push(T(q.message || 'לא נבחרו כרטיסים')); else goSum(); }
      else if (v === '4' && c.hearCart && (st.cart.length || st.pkg)) hearStart();
      else st.msg.push(M(s, 'ph_fbcd01'));
      continue;
    }
    if (st.phase === 'donpick') {
      const i = +v - 1;
      if (i >= 0 && i < DAM.length) { st.donPend = DAM[i]; st.msg.push(M(s, 'donSaid'), 'n-' + DAM[i], M(s, 'ph_1c52ef')); st.phase = 'donok'; }
      else if (+v === DAM.length + 1) st.phase = 'don';
      else st.msg.push(M(s, 'ph_fbcd01'));
      continue;
    }
    if (st.phase === 'don') {
      const n = Math.floor(+v);
      if (!(n >= 1 && n <= 50000)) { st.msg.push(M(s, 'ph_c2a69e')); continue; }
      st.donPend = n; st.msg.push(M(s, 'donSaid'), 'n-' + n, M(s, 'ph_1c52ef')); st.phase = 'donok'; continue;
    }
    if (st.phase === 'donok') {
      if (v === '1') { st.don = st.donPend; const q = quote(); if (q.error) { st.msg.push(T(q.message || 'שגיאה')); st.phase = 'menu'; } else goSum(); }
      else if (v === '2') st.phase = 'don';
      else st.msg.push(M(s, 'ph_fbcd01'));
      continue;
    }
    if (st.phase === 'menu' && MENU) {
      const r = MENU.find(x => x.k === v);
      if (r) {
        if (r.a === 'pkg') { if (pkgs.length) st.phase = 'pkg'; else st.msg.push(M(s, 'noPkg')); }
        else if (r.a === 'prod') { st.prodFrom = 'menu'; st.fromBrw = false; st.phase = 'prod'; }
        else if (r.a === 'all') entry(browse);
        else if (r.a === 'don') donStart();
        else if (r.a === 'info') st.msg.push(...pkgInfo());
        else if (r.a === 'goto') { st.goto = r.to; st.phase = 'goto'; }
      }
      else if (v === '9' && (st.cart.length || st.pkg || st.don)) st.phase = 'more';
      else if (v === '8' && c.hearCart && (st.cart.length || st.pkg)) hearStart();
      else st.msg.push(M(s, 'ph_fbcd01'));
      continue;
    }
    if (st.phase === 'menu') {
      const mk = menuKeys();
      if (v === mk.pkg) st.phase = 'pkg';
      else if (v === mk.prod) { st.prodFrom = 'menu'; st.fromBrw = false; st.phase = 'prod'; }
      else if (mk.all && v === mk.all) entry(browse);
      else if (v === '9' && (st.cart.length || st.pkg)) st.phase = 'more';
      else if (v === '8' && c.hearCart && (st.cart.length || st.pkg)) hearStart();
      else st.msg.push(M(s, 'ph_fbcd01'));
      continue;
    }
    if (st.phase === 'hearp') { if (v === '1') hearChunk(); else { st.phase = st.hb || 'more'; st.hq = null; } continue; }
    if (st.phase === 'bonusAsk') { if (v === '1') st.phase = 'bonus'; else if (v === '2') { st.msg.push(M(s, 'ph_3ce2e4')); st.phase = st.bonusNext || 'more'; } else st.msg.push(M(s, 'ph_fbcd01')); continue; }
    if (st.phase === 'bonus') {
      const B = bonusOfPkg(st.pkg), i = +v - 1;
      if (!B || !(i >= 0 && i < B.items.length)) { st.msg.push(M(s, 'ph_fbcd01')); continue; }
      st.bonus = B.items[i]; st.msg.push(T('בחרתם במתנה ' + st.bonus)); st.phase = st.bonusNext || 'more'; continue;
    }
    if (st.phase === 'pkg') {
      const i = pkgs.findIndex((k, j) => pkgKey(k, j) === v);
      if (i < 0) { st.msg.push(M(s, 'ph_fbcd01')); continue; }
      selPkg(pkgs[i]); if (st.pkgMenu && !st.pkgHinted) { st.pkgStart = true; st.pkgHinted = true; st.pkgAt = st.ai; }
      continue;
    }
    if (st.phase === 'prod') {
      st.noLeft = false;
      if (WAIT && v) st.msg.push(WAIT); /* שקט קצר אחרי הקשת המוצר: לסולמית ולהחזרת הטלפון לאוזן */
      if (NOMORE && empty && st.prodFrom === 'more') { const q = quote(); if (q.error) st.msg.push(T(q.message || 'לא נבחרו כרטיסים')); else goSum(); continue; }
      const p = prods.find(x => String(x.num) === v);
      if (!p) { st.msg.push(T('מוצר ' + v + ' לא נמצא')); continue; }
      st.cur = p; st.msg.push(M(s, 'prodChosen', { 'מוצר': p.num + ' ' + p.name })); st.msg.push(...prodSay(s, p, true, true, st.incOf(p))); st.phase = 'prodok'; continue;
    }
    if (st.phase === 'prodok') {
      if (v === '1') { const p = st.cur; if (qtyOf(p.id)) st.msg.push(T('יש כבר בסל ' + qtyOf(p.id) + ' כרטיסים למוצר הזה')); st.phase = 'qty'; }
      else if (v === '2') st.phase = 'prod';
      else st.msg.push(M(s, 'ph_fbcd01'));
      continue;
    }
    if (st.phase === 'qty') {
      const n = +v, p = st.cur, have = qtyOf(p.id), mx = +((p.cfg || {}).maxPer) || 0;
      if (!(n > 0 && n <= 999)) { st.msg.push(M(s, 'ph_be3fed')); continue; }
      if (mx && have + n > mx) { st.msg.push(T('אפשר לקנות עד ' + mx + ' כרטיסים למוצר הזה')); continue; }
      { const pm = pmOf(st.pkg); if (pm && have + n > pm) { const ex = have + n - Math.max(pm, have); st.msg.push(T('בחבילה אפשר עד ' + pm + ' כרטיסים לכל מוצר. ' + (ex === 1 ? 'כרטיס אחד יחויב בנפרד ולא ייכלל' : ex + ' כרטיסים יחויבו בנפרד ולא ייכללו') + ' בחבילה, ' + nis(ex * +p.price))); } }
      st.pend = n; st.msg.push(M(s, 'qtyChosen'), 'n-' + n, M(s, 'qtyUnit', { 'מוצר': p.num + ' ' + p.name })); st.phase = 'qtyok'; continue;
    }
    if (st.phase === 'qtyok') {
      const n = st.pend, p = st.cur, have = qtyOf(p.id);
      if (v === '2') { st.phase = 'qty'; continue; }
      if (v !== '1') { st.msg.push(M(s, 'ph_fbcd01')); continue; }
      setQty(p.id, have + n); st.phase = st.fromBrw ? 'after' : NOMORE ? 'prod' : 'more'; if (NOMORE && !st.fromBrw) st.prodFrom = 'more';
      const q = quote(); st.msg.push(M(s, n === 1 ? 'added1' : 'addedN', { 'כרטיסים': n, 'מוצר': p.num }));
      if (NOMORE && !st.fromBrw && st.pkg && q.left && (q.left.tickets === 0 || q.left.credit === 0)) { if (!q.error) { st.pkgDoneGo = true; } }
      if (q.left && q.left.tickets != null && st.pkg) { const tot = +st.pkg.qty || 0, used = tot - q.left.tickets, L = (q.lines || []).find(x => String(x.p) === String(p.id)), paid = L ? L.n - L.pkg - (L.bonus || 0) : 0;
        st.msg.push(M(s, 'pkgUsed', { 'מספר': used, 'כרטיסים': tot })); st.usedSaid = true;
        if (st.fromBrw && q.left.tickets) st.msg.push(M(s, 'pkgUsedLeft', { 'מספר': q.left.tickets })); else if (!q.left.tickets) st.msg.push(M(s, 'pkgDone'));
        if (paid > 0) st.msg.push(M(s, 'paidSep', { 'טקסט': paid === 1 ? 'כרטיס אחד' : paid + ' כרטיסים', 'סכום': nis(paid * +p.price) })); }
      if (q.left && q.left.credit != null && st.pkg) st.msg.push(q.left.credit ? M(s, 'creditLeft', { 'סכום': nis(q.left.credit) }) : M(s, 'creditDone'));
      /* בלי תפריט אחרי הוספה: כשכל החבילה נוצלה עוברים ישר לסיכום */
      if (st.pkgDoneGo) { st.pkgDoneGo = false; goSum(); }
      continue;
    }
    if (st.phase === 'more') {
      st.usedSaid = false;
      if (v === '1') { st.prodFrom = 'more'; st.fromBrw = false; st.phase = 'prod'; st.noLeft = true; }
      else if (v === '2') { const q = quote(); if (q.error) st.msg.push(T(q.message || 'לא נבחרו כרטיסים')); else goSum(); }
      else if (v === '3') hearStart();
      else if (v === '4' && cartOn) st.phase = 'store';
      else if (v === '5' && st.cart.length) st.phase = 'edit';
      else st.msg.push(M(s, 'ph_fbcd01'));
      continue;
    }
    if (st.phase === 'edit') {
      const p = s.products.find(x => String(x.num) === v);
      if (!p || !qtyOf(p.id)) { st.msg.push(T('מוצר ' + v + ' לא נמצא בסל')); st.phase = 'more'; continue; }
      st.cur = p; st.msg.push(T('בסל ' + qtyOf(p.id) + ' כרטיסים למוצר ' + p.num + ' ' + p.name)); st.phase = 'editq'; continue;
    }
    if (st.phase === 'editq') {
      const n = +v, p = st.cur, mx = +((p.cfg || {}).maxPer) || 0;
      if (!(n >= 0 && n <= 999) || v === '') { st.msg.push(M(s, 'ph_be3fed')); continue; }
      if (mx && n > mx) { st.msg.push(T('אפשר לקנות עד ' + mx + ' כרטיסים למוצר הזה')); continue; }
      st.pend = n; st.phase = 'editok';
      if (n) st.msg.push(M(s, 'qtyChosen'), 'n-' + n, M(s, 'qtyUnit', { 'מוצר': p.num + ' ' + p.name })); else st.msg.push(T('הסרת מוצר ' + p.num + ' מהסל'));
      continue;
    }
    if (st.phase === 'editok') {
      const n = st.pend, p = st.cur;
      if (v === '2') { st.phase = 'editq'; continue; }
      if (v !== '1') { st.msg.push(M(s, 'ph_fbcd01')); continue; }
      setQty(p.id, n); st.phase = 'more'; st.msg.push(T(n ? 'עודכן ל ' + n + ' כרטיסים למוצר ' + p.num : 'מוצר ' + p.num + ' הוסר מהסל'));
      continue;
    }
    if (st.phase === 'repinfo') {
      if (v === '1' && PUB.length) { if (areas.length > 1) st.phase = 'repArea'; else { st.area = areas[0]; st.phase = 'repList'; } }
      else if (v === '2') st.phase = callerPh ? 'cash' : 'cashph';
      else st.msg.push(M(s, 'ph_fbcd01'));
      continue;
    }
    if (st.phase === 'repArea') { const i = +v - 1; if (i >= 0 && i < areas.length) { st.area = areas[i]; st.phase = 'repList'; } else st.msg.push(M(s, 'ph_fbcd01')); continue; }
    if (st.phase === 'repList') {
      if (v === '1') { /* שמיעה חוזרת */ }
      else if (v === '2' && areas.length > 1) st.phase = 'repArea';
      else if (v === '3') st.phase = callerPh ? 'cash' : 'cashph';
      else st.msg.push(M(s, 'ph_fbcd01'));
      continue;
    }
    if (st.phase === 'cashph') { const p2 = A().phoneN(v); if (p2) { st.cashPhone = p2; st.phase = 'cash'; } else st.msg.push(M(s, 'ph_e98240')); continue; }
    if (st.phase === 'payhow') {
      const o = payOpts();
      if (v === '1' && o.includes('pay')) st.phase = 'pay'; else if (v === '2' && o.includes('later')) st.phase = 'later'; else if (v === '3' && o.includes('rep')) st.phase = 'repinfo'; else st.msg.push(M(s, 'ph_fbcd01'));
      continue;
    }
    if (st.phase === 'sum') {
      if (v === '1') st.phase = repAsk('pay') && !st.rep ? 'repB' : toPay();
      else if (v === '2') st.phase = 'more';
      else if (v === '3') { st.cart = []; st.pkg = null; st.phase = 'menu'; st.msg.push(M(s, 'ph_9a3eea')); }
      else st.msg.push(M(s, 'ph_fbcd01'));
      continue;
    }
  }
  st.quote = quote();
  return st;
}

/* הסל השמור בטלפון. base = מצב הסל בתחילת השיחה הנוכחית, כדי שהשחזור יתחיל תמיד מאותה נקודה */
/* הסל השמור לא משתנה באמצע השיחה (נכתב רק בניתוק, ביציאה או בשמירה), ולכן נשמר בזיכרון לכל השיחה: חוסך פנייה למסד בכל הקשה */
const CROW = new Map();
async function cartRow(s, ph, call) { if (!ph) return null; const k = s.id + ':' + ph, c = CROW.get(k); if (c && call && c.call === call && Date.now() - c.at < 30 * 60e3) return c.v;
  const L = await db('auction_cart?sale_id=eq.' + s.id + '&phone=eq.' + ph + '&select=*&limit=1').catch(() => null); const v = (L && L[0]) || null; if (L && call) { CROW.set(k, { call, at: Date.now(), v }); if (CROW.size > 3000) CROW.delete(CROW.keys().next().value); } return v; }
const startOf = (row, call) => !row ? null : row.call_id === call ? row.base : { pkg_id: row.pkg_id, items: row.items };
async function saveCart(s, ph, call, row, st) {
  if (!ph) return; CROW.delete(s.id + ':' + ph);
  if (!st.cart.length && !st.pkg) return dropCart(s, ph);
  const base = row ? (row.call_id === call ? row.base : { pkg_id: row.pkg_id, items: row.items }) : null;
  await db('auction_cart', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ sale_id: s.id, phone: ph, pkg_id: st.pkg ? st.pkg.id : null, items: st.cart, base, call_id: call, updated_at: new Date().toISOString() }) });
}
async function dropCart(s, ph) { if (ph) CROW.delete(s.id + ':' + ph); if (ph) await db('auction_cart?sale_id=eq.' + s.id + '&phone=eq.' + ph, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }).catch(() => {}); }


/* ===== שלוחת נציגים (mode=rep): הנציג מקיש את הרכישה של רוכש ששילם לו במזומן =====
   מקשים: קוד נציג, קוד כניסה אישי, ואז רשימה אחת: מספר מוצר * כמות * מספר מוצר * כמות ... וסולמית. כמות לא חובה (כרטיס אחד).
   אחר כך מקריאים את הרשימה לאישור, מקישים את הטלפון של הרוכש, וההזמנה נרשמת על שם הנציג (לפי הרשאתו: שולם / ממתין לאישור).
   גם כאן השחזור הוא מתוך כל ההקשות, וכל הזמנה נוצרת פעם אחת (מזהה קבוע לפי השיחה והמספר הסידורי). */
const BAD = new Map(); /* ניסיונות כושלים לפי מכירה ומתקשר, נגד ניחוש קודים */
const badKey = (s, ph) => s.id + ':' + (ph || '?');
/* ניתוח הרשימה. אם יש מוצר עם מספר קצר (עד 99) אין דרך להבדיל בינו לבין כמות, ולכן נדרשים זוגות מלאים של מוצר וכמות */
function parseItems(raw, prods) {
  const toks = String(raw || '').split('*').map(x => x.replace(/\D/g, '')).filter(Boolean), by = new Map(prods.map(p => [String(p.num), p]));
  if (!toks.length) return { error: 'לא הוקשה רשימה' };
  const L = [], add = (p, n) => { const e = L.find(x => x.p === p.id); if (e) e.n += n; else L.push({ p: p.id, n, prod: p }); };
  if (prods.some(p => +p.num < 100)) {
    if (toks.length % 2) return { error: 'במכירה הזאת מקישים מספר מוצר, כוכבית וכמות, לכל מוצר' };
    for (let i = 0; i < toks.length; i += 2) { const p = by.get(String(+toks[i])), n = +toks[i + 1]; if (!p) return { error: 'מוצר מספר ' + toks[i] + ' לא נמצא' }; if (!(n >= 1 && n <= 99)) return { error: 'כמות לא תקינה' }; add(p, n); }
  } else {
    let cur = null;
    for (const t of toks) {
      const p = by.get(String(+t));
      if (p) { add(p, 1); cur = L.find(x => x.p === p.id); cur.fresh = true; }
      else if (cur && cur.fresh && +t >= 1 && +t <= 99) { cur.n += +t - 1; cur.fresh = false; }
      else return { error: 'מוצר מספר ' + t + ' לא נמצא' };
    }
  }
  return { items: L.map(x => ({ p: x.p, n: x.n })), lines: L };
}
function repReplay(s, R, ans, ph, known) {
  const c = A().cfgOf(s), prods = s.products.filter(p => p.active !== false);
  const st = { phase: 'code', tries: 0, jobs: [], cur: null, rep: null, msg: [], fail: '', phones: [], approves: [] }, F = c.fields || {}, FP = F.ph || {};
  const perm = r => ['off', 'pending', 'paid'].includes(r.perm) ? r.perm : c.repOrders;
  /* השאלות על הרוכש (שם, עיר, כתובת ושדות נוספים) שהמנהל בחר לשאול גם בטלפון. מי שכבר ידוע לפי הטלפון לא נשאל שוב */
  const stepsFor = (phone, how) => {
    const K = (known && known[phone]) || {}, KA = K.answers || {}, out = [];
    if (FP.name && FP.name.m && !K.name && !(how === 'self' && st.rep.name) && !KA.rec_name) out.push({ key: 'name', label: 'שם הרוכש', ph: FP.name, req: true, type: 'text' });
    if (F.city && FP.city && FP.city.m && !K.city && !KA.rec_city) out.push({ key: 'city', label: 'עיר', ph: FP.city, req: F.city === 'req', type: 'text' });
    if (F.addr && FP.addr && FP.addr.m && !K.addr && !KA.rec_addr) out.push({ key: 'addr', label: 'כתובת', ph: FP.addr, req: F.addr === 'req', type: 'text' });
    (F.extra || []).forEach(x => { if (x.ph && x.ph.m && KA[x.id] == null && !KA['rec_' + x.id]) out.push({ key: x.id, label: x.label, ph: x.ph, req: !!x.req, type: x.type, opts: x.opts }); });
    return out;
  };
  const jobOf = () => {
    const D = st.D || {}, o = { items: st.cur.items, phone: st.buyer.phone, name: D.name || (st.how === 'self' ? st.rep.name || '' : ''), quote: st.cur.quote, lines: st.cur.lines, city: D.city || '', addr: D.addr || '', fx: D.fx || {} };
    st.jobs.push(o); st.cur = null; st.D = null; st.steps = null; st.phase = 'done';
  };
  const nextStep = () => { st.si++; st.pend = null; if (st.si >= st.steps.length) jobOf(); else st.sub = st.steps[st.si].req ? 'in' : 'gate'; };
  const startData = (phone) => {
    st.buyer = { phone }; if (st.phones.indexOf(phone) < 0) st.phones.push(phone);
    st.steps = stepsFor(phone, st.how); st.D = { fx: {} }; st.si = -1;
    if (st.how === 'self' && st.rep.name) st.D.name = st.rep.name;
    nextStep(); if (st.phase !== 'done') st.phase = 'data';
  };
  const selfOrPhone = () => {
    if (st.how !== 'self') { st.phase = 'phone'; return; }
    const ph1 = A().phoneN(String(ph || '').replace(/\D/g, ''));
    if (!ph1) { st.msg.push(M(s, 'ph_44a29f')); st.phase = 'phone'; return; }
    startData(ph1);
  };
  const clean = (x, n) => String(x || '').replace(/^Digits-/, '').replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
  const store = (S, key, val, rec) => {
    if (rec) { st.D.fx['rec_' + key] = val; if (key === 'name' && !st.D.name) st.D.name = ''; return; }
    if (key === 'name' || key === 'city' || key === 'addr') st.D[key] = val; else st.D.fx[key] = val;
  };
  for (const v0 of ans) {
    const raw = String(v0 == null ? '' : v0).trim(), v = raw.replace(/\D/g, ''); st.msg = []; st.fail = '';
    if (st.phase === 'code') {
      const pv = v.length >= 9 ? A().phoneN(v) : '', r = v ? R.find(x => String(x.code) === String(+v) || String(x.code) === v || (pv && (x.phone === pv || x.phone2 === pv))) : null;
      if (!r) { st.msg.push(M(s, 'ph_9a8a13')); st.fail = 'code'; if (++st.tries >= 3) st.phase = 'bye'; continue; }
      st.rep = r; st.tries = 0;
      if (perm(r) === 'off') { st.msg.push(M(s, 'ph_d2ad42')); st.phase = 'bye'; continue; }
      if (!r.pin) { st.msg.push(M(s, 'ph_846d30')); st.phase = 'bye'; continue; }
      st.phase = 'pin'; continue;
    }
    if (st.phase === 'pin') {
      if (v && v === String(st.rep.pin)) { st.phase = 'menu'; st.tries = 0; st.msg.push(M(s, 'repHello', { 'שם': st.rep.name || '' })); continue; }
      st.msg.push(M(s, 'ph_82c2ff')); st.fail = 'pin'; if (++st.tries >= 3) st.phase = 'bye'; continue;
    }
    if (st.phase === 'menu') {
      if (v === '1') { st.how = 'list'; st.phase = 'items'; } else if (v === '2') { st.how = 'guided'; st.g = []; st.phase = 'gprod'; }
      else if (v === '3') { st.how = 'self'; st.g = []; st.phase = 'gprod'; } else if (v === '4' && c.cashRep) st.phase = 'cph'; else if (raw === '0') st.phase = 'bye'; else st.msg.push(M(s, 'ph_fbcd01'));
      continue;
    }
    /* אישור תשלום במזומן של הזמנה שהלקוח הזמין בטלפון (במצב המתנה): הנציג מקיש את הטלפון של הלקוח, שומע את הסכום ומאשר */
    if (st.phase === 'cph') {
      if (raw === '0') { st.phase = 'menu'; continue; }
      const p2 = A().phoneN(v); if (!p2) { st.msg.push(M(s, 'ph_e98240')); continue; }
      if (st.phones.indexOf(p2) < 0) st.phones.push(p2);
      if (!known) { st.ap = null; st.phase = 'cok'; continue; }
      const list = ((known[p2] || {}).cash) || [];
      if (!list.length) { st.msg.push(M(s, 'ph_470516')); continue; }
      st.ap = { order: list[0], phone: p2, more: list.length - 1 }; st.phase = 'cok'; continue;
    }
    if (st.phase === 'cok') {
      if (v === '1') { st.approves.push({ order: st.ap && st.ap.order }); st.phase = 'adone'; }
      else if (v === '2') st.phase = 'cph'; else st.msg.push(M(s, 'ph_fbcd01'));
      continue;
    }
    if (st.phase === 'adone') { if (v === '1') st.phase = 'cph'; else if (v === '2') st.phase = 'menu'; else st.msg.push(M(s, 'ph_fbcd01')); continue; }
    if (st.phase === 'items') {
      if (raw === '0') { st.phase = 'menu'; continue; }
      const P = parseItems(raw, prods);
      if (P.error) { st.msg.push(T(P.error)); continue; }
      const Q = C.price(s.products, null, P.items);
      if (Q.error) { st.msg.push(T(Q.message || 'הרשימה לא תקינה')); continue; }
      st.cur = { items: P.items, lines: P.lines, quote: Q }; st.phase = 'confirm'; continue;
    }
    /* הזנה מודרכת, כמו רוכש רגיל: מספר מוצר, שמיעת שם המוצר, כמות, ועוד מוצר או סיום */
    if (st.phase === 'gprod') {
      if (raw === '0') { st.phase = st.g.length ? 'gmore' : 'menu'; continue; }
      const p = prods.find(x => String(x.num) === String(+v));
      if (!v || !p) { st.msg.push(T('מוצר מספר ' + (v || '') + ' לא נמצא')); continue; }
      st.gp = p; st.phase = 'gqty'; continue;
    }
    if (st.phase === 'gqty') {
      if (raw === '0') { st.phase = 'gprod'; continue; }
      const n = +v; if (!(n >= 1 && n <= 99)) { st.msg.push(M(s, 'ph_be3fed')); continue; }
      const e = st.g.find(x => x.p === st.gp.id); if (e) e.n += n; else st.g.push({ p: st.gp.id, n, prod: st.gp });
      st.gp = null; st.phase = 'gmore'; continue;
    }
    if (st.phase === 'gmore') {
      if (v === '1') st.phase = 'gprod';
      else if (v === '2') {
        const items = st.g.map(x => ({ p: x.p, n: x.n })), Q = C.price(s.products, null, items);
        if (Q.error) { st.msg.push(T(Q.message || 'ההזמנה לא תקינה')); continue; }
        st.cur = { items, lines: st.g.slice(), quote: Q }; st.phase = 'confirm';
      } else if (v === '3') { st.g = []; st.phase = 'menu'; st.msg.push(M(s, 'ph_9a8004')); }
      else st.msg.push(M(s, 'ph_fbcd01'));
      continue;
    }
    if (st.phase === 'confirm') {
      if (v === '1') selfOrPhone(); else if (v === '2') { st.cur = null; st.g = []; st.phase = st.how === 'list' ? 'items' : 'menu'; } else st.msg.push(M(s, 'ph_fbcd01'));
      continue;
    }
    if (st.phase === 'phone') {
      if (raw === '0') { st.phase = 'confirm'; continue; }
      const ph2 = A().phoneN(v); if (!ph2) { st.msg.push(M(s, 'ph_e98240')); continue; }
      startData(ph2); continue;
    }
    if (st.phase === 'data') {
      const S = st.steps[st.si], m = S.ph.m, e = S.ph.e;
      if (st.sub === 'gate') { if (v === '1') st.sub = 'in'; else if (v === '2') nextStep(); else st.msg.push(M(s, 'ph_fbcd01')); continue; }
      if (st.sub === 'echo') { if (v === '1') { store(S, S.key, st.pend); nextStep(); } else if (v === '2') { st.sub = 'in'; st.pend = null; } else st.msg.push(M(s, 'ph_fbcd01')); continue; }
      if (m === 'keys') {
        if (S.type === 'checkbox') { if (v === '1') { store(S, S.key, true); nextStep(); } else if (v === '2') nextStep(); else st.msg.push(M(s, 'ph_fbcd01')); }
        else { const n = +v; if (n >= 1 && n <= S.opts.length) { store(S, S.key, S.opts[n - 1]); nextStep(); } else st.msg.push(M(s, 'ph_fbcd01')); }
        continue;
      }
      if (m === 'rec') { if (!raw || raw === 'None') { st.msg.push(M(s, 'ph_7e3d98')); continue; } store(S, S.key, 'rec', true); nextStep(); continue; }
      /* הקשה או זיהוי דיבור: מגיע טקסט. הקשת ספרות בזמן זיהוי דיבור (Digits-...) לא מתקבלת כטקסט */
      if (m === 'stt' && /^Digits-/.test(raw)) { st.msg.push(M(s, 'ph_ddb371')); continue; }
      const txt = clean(raw, S.type === 'textarea' ? 300 : 80);
      if (txt.length < 2 || (S.key === 'name' && !/[\u05d0-\u05eaA-Za-z]/.test(txt))) { st.msg.push(M(s, 'ph_9e7fd5')); continue; }
      if (e === 'say') { st.pend = txt; st.sub = 'echo'; continue; }
      store(S, S.key, txt); nextStep(); continue;
    }
    if (st.phase === 'done') { if (v === '1') { st.phase = 'menu'; st.g = []; } else if (v === '2') st.phase = 'bye'; else st.msg.push(M(s, 'ph_fbcd01')); continue; }
  }
  st.perm = st.rep ? perm(st.rep) : 'off';
  return st;
}
const cleanName = x => String(x || '').replace(/[^\u05d0-\u05eaA-Za-z\s'"\-.]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
async function knownOf(s, phone) {
  const K = { answers: {} };
  try {
    const cu = (await db('auction_customer?sale_id=eq.' + s.id + '&phone=eq.' + phone + '&select=name,city,addr&limit=1').catch(() => []))[0] || {};
    K.name = cu.name || ''; K.city = cu.city || ''; K.addr = cu.addr || '';
    const O = (await db('auction_order?sale_id=eq.' + s.id + '&phone=eq.' + phone + '&answers=not.is.null&select=answers&order=created_at.desc&limit=5').catch(() => [])) || [];
    O.slice().reverse().forEach(o => Object.assign(K.answers, o.answers || {}));
    K.cash = ((await db('auction_order?sale_id=eq.' + s.id + '&phone=eq.' + phone + '&status=eq.pending&select=id,amount,lines,callback,rep_id&order=created_at.desc&limit=10').catch(() => [])) || []).filter(o => o.callback && o.callback.cash);
  } catch (e) { /* בלי מידע קודם שואלים הכול */ }
  return K;
}
const recBase = (call, i, key) => 'rec' + crypto.createHash('sha256').update(call + ':' + i + ':' + key).digest('hex').slice(0, 14);
function recFx(j, call, i, s) {
  const fx = { ...(j.fx || {}) }, pth = (((s.cfg || {}).ivr || {}).path || '').replace(/^\/+|\/+$/g, '');
  Object.keys(fx).forEach(k => { if (/^rec_/.test(k)) fx[k] = (pth ? '/' + pth : '') + '|' + recBase(call, i, k.slice(4)); });
  return fx;
}
const lineSay = l => T('מוצר ' + l.prod.num + ' ' + l.prod.name + ' ' + (l.n === 1 ? 'כרטיס אחד' : l.n + ' כרטיסים'));
async function repFlow(s, q, ans, call, ph, out, bye, off = 0) {
  const R = (await db('auction_rep?sale_id=eq.' + s.id + '&active=is.true&select=id,code,name,pin,perm,phone,phone2&limit=5000').catch(() => [])) || [];
  const bk = badKey(s, ph), bd = BAD.get(bk);
  if (bd && bd.n >= 8 && Date.now() - bd.at < 30 * 60e3) return bye(M(s, 'ph_079b42'));
  let st = repReplay(s, R, ans, ph);
  if (st.phones.length) { /* מי שכבר רשום בטלפון הזה במכירה לא נשאל שוב על שם, עיר ושאר הפרטים */
    const known = {};
    for (const p of st.phones) known[p] = await knownOf(s, p);
    st = repReplay(s, R, ans, ph, known);
  }
  if (st.fail) BAD.set(bk, { n: ((bd && Date.now() - bd.at < 30 * 60e3) ? bd.n : 0) + 1, at: Date.now() });
  else if (st.phase !== 'code' && st.phase !== 'pin' && st.rep) BAD.delete(bk);
  const next = 'X' + (off + ans.length + 1), pre = st.msg.filter(Boolean); /* off: תשובות שכבר נענו לפני הזרימה הזאת (תפריט ההרשמה) */
  const rd = (parts, max, min, ok, kb) => out('read=' + pre.concat(parts).filter(Boolean).join('.') + '=' + [next, 'no', max, min, kb ? 30 : 12, kb || 'NO', 'no', 'no', '', kb ? '' : ok ? ok + '.0' : '', '', '', '', '', 'no'].join(','));
  /* רישום ההזמנות שהושלמו (פעם אחת לכל הזמנה) */
  let last = null;
  for (let i = 0; i < st.jobs.length; i++) {
    const j = st.jobs[i], id = 'au' + crypto.createHash('sha256').update(call + ':' + s.slug + ':rp' + i).digest('hex').slice(0, 22);
    let o = (await db('auction_order?id=eq.' + id + '&select=id,amount,status&limit=1').catch(() => []))[0];
    if (!o) {
      const r = await A().makeOrder(s, { items: j.items, repId: st.rep.id, repSrc: 'rep', phone: j.phone, name: j.name || '', city: j.city || '', addr: j.addr || '', fx: recFx(j, call, i, s) }, 'rep', null, id);
      if (r.error) return bye(pre.concat(T(r.message || 'לא הצלחנו לרשום את ההזמנה')));
      o = r.order; const cb = { byRep: st.rep.id, method: 'מזומן', note: 'נרשם בטלפון' };
      await db('auction_order?id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ callback: cb }) }).catch(() => {});
      if (st.perm === 'paid') await A().markPaid(id, { txn: 'rep:' + st.rep.code + ':מזומן', callback: cb }).catch(e => console.error('rep phone paid', e.message));
    }
    last = { o, j, id };
  }
  let lastAp = null;
  for (const a of st.approves) {
    const o = a.order; if (!o) continue; lastAp = o.id;
    const cb = { ...(o.callback || {}), byRep: st.rep.id, method: 'מזומן', note: 'אושר בטלפון על ידי נציג' };
    if (st.perm === 'paid') await A().markPaid(o.id, { txn: 'rep:' + st.rep.code + ':מזומן', callback: cb, ...(o.rep_id ? {} : { rep_id: st.rep.id, rep_src: 'rep' }) }).catch(e => console.error('rep cash approve', e.message));
    else await db('auction_order?id=eq.' + o.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ callback: { ...cb, repConfirmed: st.rep.id } }) }).catch(() => {});
  }
  switch (st.phase) {
    case 'bye': return bye(pre.concat(M(s, 'ph_3175b9')));
    case 'code': return rd([M(s, 'ph_f022bd')], 10, 1);
    case 'pin': return rd([M(s, 'ph_95ee4e')], 6, 1);
    case 'menu': { const cr = !!A().cfgOf(s).cashRep; return rd([T('לרישום רשימה מהירה של מספרי מוצרים הקישו 1. להזנה מודרכת מוצר אחרי מוצר הקישו 2. לרכישה לעצמכם הקישו 3.' + (cr ? ' לאישור תשלום במזומן של לקוח שהזמין בטלפון הקישו 4.' : '') + ' לסיום הקישו אפס')], 1, 1, '1.2.3' + (cr ? '.4' : '')); }
    case 'cph': return rd([M(s, 'ph_b2cf40')], 10, 1);
    case 'cok': {
      const o = st.ap && st.ap.order; if (!o) return rd([M(s, 'ph_ee54bb')], 1, 1, '2');
      const n = (o.lines || []).reduce((t, L) => t + (+L.n || 0), 0);
      return rd([T('הזמנה על סך ' + nis(o.amount) + ' ' + n + ' כרטיסים' + (st.ap.more ? '. יש עוד ' + st.ap.more + ' הזמנות שממתינות ללקוח הזה' : '') + '. אם התשלום התקבל במזומן הקישו 1. לביטול הקישו 2')], 1, 1, '1.2');
    }
    case 'adone': {
      const said = [T(st.perm === 'paid' ? 'ההזמנה אושרה ושולמה' : 'האישור נרשם וממתין לאישור מנהל המכירה')];
      if (st.perm === 'paid' && lastAp) { const L = ((await db('auction_ticket?order_id=eq.' + lastAp + '&select=serial&order=serial.asc&limit=5000').catch(() => [])) || []).map(x => x.serial); if (L.length === 1) said.push(M(s, 'ph_533194'), 'n-' + L[0]); else if (L.length) said.push(M(s, 'ph_422f5e'), 'n-' + L[0], M(s, 'ph_344c1d'), 'n-' + L[L.length - 1]); }
      said.push(M(s, 'ph_5c6d89')); return rd(said, 1, 1, '1.2');
    }
    case 'gprod': return rd([T(st.g.length ? 'הקישו מספר מוצר נוסף וסולמית' : 'הקישו מספר מוצר וסולמית. לחזרה הקישו אפס')], 5, 1);
    case 'gqty': return rd([T('מוצר ' + st.gp.num + ' ' + st.gp.name), M(s, 'ph_b91c1c')], 3, 1);
    case 'gmore': return rd(st.g.map(lineSay).concat(M(s, 'ph_af93dd')), 1, 1, '1.2.3');
    case 'data': {
      const S = st.steps[st.si], m = S.ph.m, e = S.ph.e, lab = S.label, raw = parts => out('read=' + pre.concat(parts).filter(Boolean).join('.') + '=' + parts.__p.join(','));
      const mk = (parts, p) => { parts = parts.slice(); parts.__p = p; return raw(parts); };
      if (st.sub === 'gate') return rd([T(lab + '. להזנה הקישו 1. לדילוג הקישו 2')], 1, 1, '1.2');
      if (st.sub === 'echo') return rd([T('התקבל ' + st.pend + '. לאישור הקישו 1. להקשה מחדש הקישו 2')], 1, 1, '1.2');
      if (m === 'keys') {
        if (S.type === 'checkbox') return rd([T(lab + '. לכן הקישו 1. ללא הקישו 2')], 1, 1, '1.2');
        return rd([T(lab)].concat(S.opts.map((o, i) => T('ל' + o + ' הקישו ' + (i + 1)))), 2, 1, S.opts.map((o, i) => i + 1).join('.'));
      }
      if (m === 'stt') return mk([T('נא לומר ' + lab + ' בקול ברור. לסיום הקישו סולמית')], [next, 'no', 'voice']);
      if (m === 'rec') { const pth = (((s.cfg || {}).ivr || {}).path || '').replace(/^\/+|\/+$/g, '');
        return mk([T('נא להקליט ' + lab + '. לסיום הקישו סולמית')], [next, 'no', 'record', pth ? '/' + pth : '', recBase(call, st.jobs.length, S.key), e === 'sys' ? '' : 'no', 'yes', '', '1', '40']); }
      /* הקשה באותיות: ימות מקריאה בעצמה כל אות ואחר כך מבקשת אישור (sys), או שהשרת מקריא ושואל (say) או בלי הקראה (none) */
      return mk([T('נא להקיש ' + lab + ' באותיות במקשי הטלפון. בסיום בחרו באפשרות סיום ההקלדה')], [next, 'no', 40, 1, 30, 'HebrewKeyboard', 'no', 'no', '', '', '', '', '', '', e === 'sys' ? '' : 'no']);
    }
    case 'items': { const strict = s.products.some(p => p.active !== false && +p.num < 100); return rd([T(st.jobs.length ? 'הקישו את הרשימה של הרוכש הבא' : strict ? 'הקישו מספר מוצר כוכבית כמות, ואחריהם כוכבית ומוצר הבא עם הכמות שלו. בסיום סולמית. לסיום השיחה הקישו אפס וסולמית' : 'הקישו מספר מוצר כוכבית כמות. לכרטיס אחד אפשר לדלג על הכמות. בין מוצר למוצר מקישים כוכבית. בסיום סולמית. לסיום השיחה הקישו אפס וסולמית')], 60, 1); }
    case 'confirm': { const Q = st.cur.quote; return rd(st.cur.lines.map(lineSay).concat(T('סך הכל ' + Q.count + ' כרטיסים ' + nis(Q.amount) + '. לאישור הקישו 1. להקשה מחדש הקישו 2')), 1, 1, '1.2'); }
    case 'phone': return rd([M(s, 'ph_aef1f4')], 10, 1);
    case 'done': {
      const said = [T(st.perm === 'paid' ? 'ההזמנה נרשמה ושולמה' : 'ההזמנה נרשמה וממתינה לאישור מנהל המכירה')];
      if (st.perm === 'paid' && last) { const L = ((await db('auction_ticket?order_id=eq.' + last.id + '&select=serial&order=serial.asc&limit=5000').catch(() => [])) || []).map(x => x.serial); if (L.length === 1) said.push(M(s, 'ph_533194'), 'n-' + L[0]); else if (L.length) said.push(M(s, 'ph_422f5e'), 'n-' + L[0], M(s, 'ph_344c1d'), 'n-' + L[L.length - 1]); }
      said.push(M(s, 'ph_b9e878')); return rd(said, 1, 1, '1.2');
    }
  }
  return bye(M(s, 'ph_3175b9'));
}

module.exports = async (req, res) => {
  const q = { ...(req.query || {}), ...(req.body && typeof req.body === 'object' ? req.body : {}) };
  const out = t => { res.statusCode = 200; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end(t); };
  const bye = parts => out('id_list_message=' + [].concat(parts).filter(Boolean).join('.') + '&go_to_folder=hangup');
  try {
    const cfgP = require('./_lib').loadConfigCached().catch(() => ({})); /* במקביל לטעינת המכירה */
    const slug = String(q.s || '').toLowerCase(), s = /^[a-z0-9-]{1,60}$/.test(slug) ? await shared('auc:' + slug, 60000, () => A().load(slug, true)) : null; /* בטלפון: נתוני המכירה מזיכרון משותף, מתעדכנים עד דקה אחרי שינוי בניהול */
    if (s && s.products && s.products.tb === undefined) s.products.tb = A().tbOf(s.cfg); /* (לא נשמר ב-JSON) */
    const iv = s && (s.cfg || {}).ivr || {}; /* בטלפון: נתוני המכירה מתעדכנים עד דקה אחרי שינוי בניהול */
    if (!s || !iv.key || String(q.k || '') !== iv.key || iv.on === false) return q.hangup === 'yes' ? out('') : bye(M(s, 'ph_dd58ac'));
    const call = String(q.ApiCallId || ''), ph = String(q.ApiPhone || '').replace(/\D/g, ''), cartOn = (s.cfg || {}).phoneCart !== false;
    const repsP = q.hangup === 'yes' || ['orders', 'join', 'repme'].includes(q.mode) ? null : reps(s).catch(() => new Map()); /* במקביל לסל */
    const row = cartOn ? await cartRow(s, ph, call) : null, saved = startOf(row, call);
    const orderId = 'au' + crypto.createHash('sha256').update((call || crypto.randomBytes(8).toString('hex')) + ':' + s.slug).digest('hex').slice(0, 22);
    /* ניתוק באמצע: הסל נשמר אוטומטית להתקשרות הבאה (אם לא נוצרה הזמנה בשיחה הזאת) */
    if (q.hangup === 'yes' && ['rep', 'orders', 'join', 'repme'].includes(q.mode)) return out('');
    if (q.hangup === 'yes') {
      const ans0 = []; for (let i = 1; i <= 1500 && q['X' + i] != null; i++) ans0.push(q['X' + i]);
      if (cartOn && ph && ans0.length) { const o0 = (await db('auction_order?id=eq.' + orderId + '&select=id&limit=1').catch(() => []))[0];
        if (!o0) { const st0 = replay(s, await reps(s), ans0, saved, q.mode, [], '', q.pk); await saveCart(s, ph, call, row, st0).catch(e => console.error('cart save', e.message)); } }
      return out('');
    }
    if (await require('./_shabbat').closedNow(req, await cfgP)) return bye(M(s, 'shabbat'));
    const c = A().cfgOf(s);
    const noteParts = () => c.notes.filter(n => n.phone && A().noteLive(n, Date.now())).map(n => T(n.phoneText || n.text.replace(/[.=&"<>-]/g, ' ')));
    if (!A().isOpen(s)) return bye([M(s, 'closed')].concat(noteParts()).join('.'));
    const ans = []; for (let i = 1; i <= 1500 && q['X' + i] != null; i++) ans.push(q['X' + i]);
    /* שלוחת נציגים (rep / repme): מתקשר שהמספר שלו לא רשום כנציג, כשההרשמה העצמאית בטלפון פעילה, יכול להירשם מיד או להמשיך עם קוד נציג */
    if (q.mode === 'reps') q.mode = 'repme'; /* שלוחה אחת לנציגים: התקדמות, יעד, דירוג, רישום מזומן והרשמה */
    if (q.mode === 'rep' || q.mode === 'repme') {
      const me = await repByPhone(s, A().phoneN(ph));
      /* נציג שמזוהה לפי מספר הטלפון: לא מקיש קוד נציג, רק את קוד הכניסה שבחר. הקוד נוסף כאילו הוקש (off = -1 שומר על מספור ההקשות) */
      if (me && me.active !== false && me.pin) { const a2 = [String(me.code)].concat(ans); return q.mode === 'rep' ? await repFlow(s, q, a2, call, ph, out, bye, -1) : await repMeFlow(s, a2, ph, out, bye, -1, q, call); }
      if (!me && ((s.cfg || {}).ivr || {}).repJoin && A().phoneN(ph)) {
        if (!ans.length) return rdOf(out, ans)([M(s, 'ph_8b5ba8'), M(s, 'ph_7695fb'), M(s, 'ph_fb8770')], 1, 1, '1.2');
        if (ans[0] === '1') return await joinFlow(s, ans, ph, out, bye, call); /* ה-1 שהוקש כאן משמש גם כ"להרשמה הקישו 1" של זרימת ההרשמה, כך שלא שואלים פעמיים */
        if (q.mode === 'rep') return await repFlow(s, q, ans.slice(1), call, ph, out, bye, 1);
        return await repMeFlow(s, ans.slice(1), ph, out, bye, 1, q, call);
      }
    }
    if (q.mode === 'rep') return await repFlow(s, q, ans, call, ph, out, bye);
    if (q.mode === 'orders') return await ordersFlow(s, ans, ph, out, bye);
    if (q.mode === 'join') return await joinFlow(s, ans, ph, out, bye, call);
    if (q.mode === 'repme') return await repMeFlow(s, ans, ph, out, bye, 0, q, call);
    const [RR, PB] = await Promise.all([repsP || reps(s), (s.cfg || {}).cashRep ? pubReps(s) : []]);
    const st = replay(s, RR, ans, saved, q.mode, PB, ph, q.pk), next = 'X' + (ans.length + 1);
    /* שלוחה של חבילה אחת (&pk=): מיד "זכיתם ב...", אחריו בקשת המוצר, ורק בסוף ההסבר על אפס וכוכבית (וההודעות) */
    const pkgFirst = (!ans.length && !!st.pkgStart) || (!!st.pkgStart && st.pkgMenu && st.phase !== 'pkg' && ans.length === st.pkgAt);
    const pkgMenuFirst = !ans.length && st.pkgMenu && st.phase === 'pkg'; /* שלוחת תפריט חבילות: מיד התפריט, בלי פתיחה */
    /* כלל: בכל שלוחה מיוחדת (mode= או pk=) אין הודעת פתיחה – המתקשר כבר שמע אותה בכניסה לקו. מתחילים ישר בעניין, וההסבר על אפס וכוכבית (וההודעות) בסוף */
    const special = !!(String(q.mode || '').trim() || String(q.pk || '').trim());
    const KEYS = keysOf(s.cfg), keyGo = Object.keys(KEYS).filter(k => KEYS[k] && KEYS[k].a === 'goto' && KEYS[k].to && String(KEYS[k].n || '').trim()).map(k => M(s, 'keyGo', { 'טקסט': KEYS[k].n, 'מקש': keyWord(k) })); /* מושמע רק כשהוזן שם להשמעה */
    const kx = Object.keys(KEYS).filter(k => /^[6-9]$/.test(k) && KEYS[k] && KEYS[k].a).map(k => '.' + k).join('');
    const pre = ans.length ? st.msg : special ? (st.first || []) : [M(s, 'welcome')].concat(noteParts(), [M(s, 'navHint')], keyGo, st.first || []);
    const post = pkgFirst || (!ans.length && special && !pkgMenuFirst) ? [M(s, 'navHint')].concat(keyGo, noteParts()) : [];
    /* הפרמטרים של read בימות: שם, שימוש בערך קיים, מקסימום ספרות, מינימום, שניות המתנה, השמעת ההקשה, חסימת כוכבית (no = כוכבית מגיעה אלינו),
       חסימת אפס, החלפת תו, מקשים מותרים, מספר ניסיונות, קבלת הקשה ריקה (Ok = סולמית לבד או שקט מגיעים כערך ריק), הערך בריק, ... הערך ה-15: no = בלי בקשת אישור אחרי ההקשה */
    /* wait = דפדוף אוטומטי: רק שם מותרת הקשה ריקה (שקט עד סוף ההמתנה = המוצר הבא). בשאר המסכים שקט = "לא הוקשה בחירה" והשאלה חוזרת */
    const rd = (parts, max, min, ok, wait, tmo) => out('read=' + pre.concat(parts, post).filter(Boolean).join('.') + '=' + [next, 'no', max, min, wait || tmo || 10, 'NO', 'no', 'no', '', ok ? ok + '.0.*' + kx : '', '', wait ? 'Ok' : '', wait ? 'E' : '', '', 'no'].join(','));
    /* הקשת מספר שמאפשרת גם סולמית לבד (ערך ריק E) */
    /* הקשת מספר מוצר: עד 5 ספרות, וזמן המתנה קצר (PW שניות), כך שמי שלא הקיש סולמית לא מחכה 10 שניות, ומי שהקיש סולמית לא נפגע. לא נקלט כשמגיעים למספר הספרות, כדי שהסולמית לא תיפול על השאלה הבאה */
    const PL = 5, PW = Math.max(3, Math.min(15, +((s.cfg || {}).ivr || {}).prodTmo || 7)); /* זמן ההמתנה בהקשת מספר מוצר (ניהול: prodTmo, ברירת מחדל 7 כמו בימות) */
    const rdE = (parts, max, min) => out('read=' + pre.concat(parts, post).filter(Boolean).join('.') + '=' + [next, 'no', max, min, 10, 'NO', 'no', 'no', '', '', '', 'Ok', 'E', '', 'no'].join(','));
    const pkgs = s.pkgs.filter(A().pkgLive);
    /* חזרה מסליקת האשראי: ההזמנה של השיחה כבר קיימת (והסל כבר עבר אליה), אז הולכים ישר לטיפול בתשלום */
    switch (q.CreditCard_CODE != null ? 'pay' : st.phase) {
      case 'bye': return bye(pre.concat(M(s, 'ph_3175b9')));
      case 'exit': { if (cartOn && ph && (st.cart.length || st.pkg)) await saveCart(s, ph, call, row, st).catch(e => console.error('cart save', e.message)); return out('go_to_folder=/'); }
      case 'repA': case 'repB': return rd([M(s, 'repAsk')].concat(c.repSkip ? [M(s, 'repSkip')] : []), 10, 1);
      case 'saved': { /* הסל השמור לא מוקרא מיד: רק החבילה (אם יש), והתפריט (2 לשמיעת הסל) */ const H = st.pkg && !st.savedSeen ? st.hearPkg() : []; return rd([st.savedSeen ? '' : M(s, 'savedHead')].concat(H, M(s, 'savedMenu'), M(s, 'ph_68cd37')), 1, 1, '1.2.3.4'); }
      case 'store': await saveCart(s, ph, call, row, st); return bye(pre.concat(M(s, 'stored')));
      case 'payhow': { const o = st.payOpts(), k = [o.includes('pay') ? '1' : null, o.includes('later') ? '2' : null, o.includes('rep') ? '3' : null].filter(Boolean); return rd([M(s, 'payhow')].concat(o.includes('rep') ? [M(s, 'payhowRep')] : []), 1, 1, k.join('.')); }
      case 'repinfo': return st.PUB.length ? rd([M(s, 'repinfo')], 1, 1, '1.2') : rd([M(s, 'repinfo')], 1, 1, '2');
      case 'repArea': return rd(st.areas.map((a, i) => T('ל' + st.areaName(a) + ' הקישו ' + (i + 1))), String(st.areas.length).length, 1);
      case 'repList': { const L = st.PUB.filter(r => (r.city || '') === (st.area || '')).slice(0, 8); return rd([T('הנציגים ב' + st.areaName(st.area))].concat(L.flatMap(r => [T((r.name || '') + (r.addr ? ' ' + r.addr : '')), r.phone ? T('טלפון ' + String(r.phone).split('').join(' ')) : '']), T('לשמיעה חוזרת הקישו 1' + (st.areas.length > 1 ? ' לאזור אחר הקישו 2' : '') + ' להזמנה ותשלום במזומן לנציג הקישו 3')), 1, 1, '1.3' + (st.areas.length > 1 ? '.2' : '')); }
      case 'cashph': return rd([M(s, 'ph_dee2e4')], 10, 1);
      case 'cash': {
        const id = orderId, phn = st.cashPhone || ph;
        let o = (await db('auction_order?id=eq.' + id + '&select=id,amount,status&limit=1').catch(() => []))[0];
        if (!o) {
          const r = await A().makeOrder(s, { pkg: st.pkg ? st.pkg.id : null, items: st.cart, don: st.don || 0, bonus: st.bonus || '', repId: st.rep ? st.rep.id : null, repSrc: 'code', phone: phn, name: '' }, 'phone', null, id);
          if (r.error) return bye(pre.concat(T(r.message || 'לא הצלחנו לרשום את ההזמנה')));
          o = r.order; await dropCart(s, ph);
          await db('auction_order?id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ callback: { cash: true, area: st.areaName(st.area || ''), note: 'ממתין לתשלום במזומן אצל נציג' } }) }).catch(() => {});
          A().notify(s, 'הזמנה לתשלום אצל נציג', '<p>מתקשר ' + phn + ' הזמין בטלפון בסך ' + (+o.amount) + ' ₪ ומשלם במזומן אצל נציג. ההזמנה ממתינה לאישור.</p>').catch(() => {});
        }
        if (o.status === 'paid') return bye(pre.concat(M(s, 'ph_69a599')));
        return bye(pre.concat(M(s, 'cashOrder', { 'סכום': nis(o.amount) })));
      }
      case 'edit': return rd([M(s, 'editAsk')], PL, 1);
      case 'editq': return rd([M(s, 'editQty')], 3, 1);
      case 'donpick': return rd([M(s, 'ph_9d9867')].concat(st.DAM.map((a, i) => M(s, 'donItem', { 'סכום': a + ' שקלים', 'מקש': i + 1 })), [M(s, 'donOther', { 'מקש': st.DAM.length + 1 })]), 1, 1, st.DAM.map((a, i) => i + 1).concat(st.DAM.length + 1).join('.'));
      case 'don': return rd([M(s, 'donAsk')], 5, 1);
      case 'donok': return rd([M(s, 'donConfirm')], 1, 1, '1.2');
      case 'up': { if (cartOn && ph && (st.cart.length || st.pkg)) await saveCart(s, ph, call, row, st).catch(e => console.error('cart save', e.message));
        const cur = String(q.ApiExtension || '').replace(/^ivr2:/, '').replace(/^\/+|\/+$/g, ''), up = cur.split('/').slice(0, -1).join('/'); return out('go_to_folder=/' + up); }
      case 'goto': if (cartOn && ph && (st.cart.length || st.pkg)) await saveCart(s, ph, call, row, st).catch(e => console.error('cart save', e.message)); return out('id_list_message=' + pre.concat(M(s, 'toGo')).filter(Boolean).join('.') + '&go_to_folder=/' + st.goto);
      case 'menu': if (st.pkg && st.pkg.kind === 'free') pre.push(st.leftSay()); if (st.MENU) { const hc = st.cart.length > 0 || !!st.pkg || st.don > 0, DM = { pkg: 'menuPkg', prod: 'menuProd', all: 'menuAll', don: 'menuDon', info: 'menuInfo', goto: 'menuGo' };
        return rd(st.MENU.map(r => r.say ? T(r.say) : M(s, DM[r.a], { 'מקש': r.k })).concat(hc ? [M(s, 'menuCart')] : [], hc && c.hearCart ? [M(s, 'menuHear')] : []), 1, 1, st.MENU.map(r => r.k).concat(hc ? ['9'] : [], hc && c.hearCart ? ['8'] : []).join('.')); }
        else { const mk = st.menuKeys(), hc = st.cart.length > 0 || !!st.pkg; return rd((mk.pkg ? [M(s, 'menuPkg', { 'מקש': mk.pkg })] : []).concat(M(s, 'menuProd', { 'מקש': mk.prod }), mk.all ? [M(s, 'menuAll', { 'מקש': mk.all })] : [], hc ? [M(s, 'menuCart')].concat(c.hearCart ? [M(s, 'menuHear')] : []) : []), 1, 1, [mk.pkg, mk.prod, mk.all, hc ? '9' : null, hc && c.hearCart ? '8' : null].filter(Boolean).join('.')); }
      case 'brw': { const prods = s.products.filter(p => p.active !== false), p = prods[st.bi], say = p ? prodSay(s, p, true, false, st.incOf && st.incOf(p)) : [];
        if (st.bm === 'auto') return rd(say, 1, 1, '1.2.3', Math.max(1, Math.min(8, +iv.browseWait || 2)));
        return rd(say.concat(M(s, 'brwMenu')), 1, 1, '1.2.3'); }
      case 'after': { const hc = c.hearCart && (st.cart.length > 0 || !!st.pkg); return rd([M(s, 'afterBrw')].concat(hc ? [M(s, 'afterHear')] : []), 1, 1, '1.2.3' + (hc ? '.4' : '')); }
      case 'pkg': return rd((st.pkgList || pkgs).map((k, i) => M(s, 'pkgItem', { 'חבילה': pkgNameRaw(s, k) ? { raw: pkgNameRaw(s, k) } : k.name, 'סכום': nis(k.price), 'מקש': pkgKey(k, i) })), 1, 1);
      case 'allp': return rd([M(s, 'listMore')], 1, 1, '1.2.3');
      case 'prod': if (((s.cfg || {}).ivr || {}).noMore && st.prodFrom === 'more' && st.cart.length) return rdE([st.noLeft ? '' : st.leftSay(), M(s, 'nextProd')], PL, 1);
        return rd([st.noLeft ? '' : st.leftSay()].concat(pkgFirst ? [M(s, 'ph_09b2e6')] : [], M(s, 'prodAsk')), PL, 1, undefined, undefined, PW);
      case 'prodok': return rd([M(s, 'prodConfirm')], 1, 1, '1.2');
      case 'qty': return rd([M(s, 'qtyAsk')], 3, 1);
      case 'hearp': return rd([M(s, 'ph_27c4a7')], 1, 1, '1.2');
      case 'bonusAsk': return rd([M(s, 'bonusAsk')], 1, 1, '1.2');
      case 'bonus': { const B = st.bonusOfPkg(st.pkg); return rd([T(B ? 'בחרו את מתנת הבונוס שלכם' : '')].concat(B ? B.items.map((x, i) => T('ל' + x + ' הקישו ' + (i + 1))) : []), 1, 1); }
      case 'qtyok': case 'editok': return rd([M(s, 'qtyConfirm')], 1, 1, '1.2');
      case 'more': { const ed = st.cart.length > 0; return rd([st.usedSaid ? '' : st.leftSay(), M(s, 'moreMenu')].concat(cartOn ? [M(s, 'moreSave')] : [], ed ? [M(s, 'moreEdit')] : []), 1, 1, '1.2.3' + (cartOn ? '.4' : '') + (ed ? '.5' : '')); }
      case 'sum': { const Q = st.quote, dn = st.don > 0 ? T('כולל תרומה בסך ' + nis(st.don)) : ''; return rd([Q.count > 0 || st.pkg ? M(s, 'sum', { 'כרטיסים': Q.count, 'חבילה': st.pkg ? (pkgNameRaw(s, st.pkg) ? { raw: M(s, 'ph_57bd9f') + '.' + pkgNameRaw(s, st.pkg) } : ' בחבילת ' + st.pkg.name) : '', 'סכום': nis(Q.amount) }) : T('תרומה בסך ' + nis(st.don) + ' ללא כרטיסים'), dn && (Q.count > 0 || st.pkg) ? dn : '', M(s, 'sumMenu')], 1, 1, '1.2.3'); }
      case 'later': case 'pay': {
        const payLater = st.phase === 'later' && q.CreditCard_CODE == null;
        /* ההזמנה נוצרת פעם אחת לכל שיחה (המזהה נגזר ממזהה השיחה, כך שבקשה חוזרת לא יוצרת כפילות) */
        const id = orderId;
        let o = (await db('auction_order?id=eq.' + id + '&select=id,amount,status,callback,items,pkg_id,no,rep_id&limit=1').catch(() => []))[0];
        if (!o && q.CreditCard_CODE != null) return bye(M(s, 'ph_3bfe97'));
        if (!o) {
          const r = await A().makeOrder(s, { pkg: st.pkg ? st.pkg.id : null, items: st.cart, don: st.don || 0, bonus: st.bonus || '', repId: st.rep ? st.rep.id : null, repSrc: 'code', phone: ph, name: '' }, 'phone', null, id);
          if (r.error) return bye(pre.concat(T(r.message || 'לא הצלחנו לרשום את ההזמנה')));
          o = r.order;
          await dropCart(s, ph); /* הסל עבר להזמנה */
          A().notify(s, 'הזמנה חדשה בטלפון', '<p>מתקשר ' + ph + ' הזמין ' + (st.quote.count || '') + ' כרטיסים בסך ' + (+o.amount) + ' ₪.' + (iv.cc && iv.cc.on && !payLater ? ' מועבר לתשלום בטלפון.' : ' ההזמנה ממתינה לתשלום: צריך לחזור אליו ולסמן "שולם" אחרי הגבייה.') + '</p>').catch(() => {});
        }
        const noSay = n => +n > 0 ? [M(s, 'orderNo', { 'מספר': +n })] : [];
        const said = o2 => { const L = o2.serials || []; return !L.length ? [] : L.length === 1 ? [M(s, 'ph_bde230'), 'n-' + L[0]] : [M(s, 'ph_577fcc'), 'n-' + L[0], M(s, 'ph_344c1d'), 'n-' + L[L.length - 1]]; };
        const serials = async () => ((await db('auction_ticket?order_id=eq.' + o.id + '&select=serial&order=serial.asc&limit=5000').catch(() => [])) || []).map(x => x.serial);
        /* קוד נציג אחרי התשלום (cfg.repAfterPhone): למי שלא הקיש קוד לפני. נשאל במשתנה RA (ניסיון שני RA2), כדי לא להזיז את מספור ההקשות */
        /* פרטי הרוכש אחרי התשלום (cfg.ivr.after: [{k: name/addr/city, m, ok}]).
           m: stt = הקלטה עם זיהוי דיבור (מנוע ההקלטות של ימות), rec = הקלטה בלי זיהוי, kb = הקלדה באותיות, crec / cstt = תפריט: הקלטה (רגילה / עם זיהוי) או הקלדה. ok = להשמיע ולבקש אישור.
           משתנים לכל שדה fi וניסיון n (עד 3): C<fi>_<n> בחירת דרך, I<fi>_<n> התשובה, K<fi>_<n> אישור (1) או מחדש (2) */
        const INFO = (Array.isArray(iv.after) ? iv.after : []).map(x => typeof x === 'string' ? { k: x, m: 'stt', ok: true } : x).filter(x => x && ['name', 'addr', 'city'].includes(x.k) && x.m);
        const RD = (((s.cfg || {}).ivr || {}).recDir || iv.path || '').replace(/^\/+|\/+$/g, '');
        const fin = async parts => {
          if (!INFO.length) return bye(parts.concat(M(s, 'end')));
          const got = {}, recs = {}, clean = x => String(x || '').replace(/^Digits-.*$/, '').replace(/[=&,.<>"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
          const R = (P, v, prm) => out('read=' + parts.concat(P).filter(Boolean).join('.') + '=' + [v].concat(prm).join(','));
          const cap = { name: 'Name', addr: 'Addr', city: 'City' };
          for (let fi = 0; fi < INFO.length; fi++) {
            const F = INFO[fi], C = cap[F.k]; let n = 1, val = null, rv = null;
            for (; n <= 3; n++) {
              const iK = 'I' + fi + '_' + n, cK = 'C' + fi + '_' + n, kK = 'K' + fi + '_' + n;
              let m = F.m; if (m === 'crec' || m === 'cstt') { if (q[cK] == null) return R([M(s, 'infoHow')], cK, ['no', 1, 1, 10, 'NO', 'no', 'no', '', '1.2', '', '', '', '', 'no']); m = String(q[cK]) === '2' ? 'kb' : m === 'crec' ? 'rec' : 'stt'; }
              const recNm = 'rp' + crypto.createHash('sha256').update(call + ':' + fi + ':' + n).digest('hex').slice(0, 14);
              if (q[iK] == null) {
                if (m === 'rec') return R([M(s, 'infoRec' + C)], iK, ['no', 'record', RD ? '/' + RD : '', recNm, 'no', 'yes', '', '1', '40']);
                if (m === 'kb') return R([M(s, 'infoKb' + C)], iK, ['no', 60, 1, 40, 'HebrewKeyboard', 'no', 'no', '', '', '', '', '', '', 'no']);
                return R([n > 1 && !clean(q['I' + fi + '_' + (n - 1)]) && F.m !== 'rec' ? M(s, 'infoBad') : '', M(s, 'info' + C)], iK, ['no', 'voice', '', 'no', '', 'record', '3', '25']);
              }
              const txt = m === 'rec' ? '' : clean(q[iK]);
              if (m !== 'rec' && !txt) continue;
              if (!F.ok) { if (m === 'rec') rv = recNm; else val = txt; break; }
              if (q[kK] == null) return R(m === 'rec' ? [RD ? 'f-/' + RD + '/' + recNm : '', M(s, 'infoEchoRec')] : [M(s, m === 'kb' ? 'infoEchoKb' : 'infoEcho', { 'טקסט': txt })], kK, ['no', 1, 1, 10, 'NO', 'no', 'no', '', '1.2', '', '', '', '', 'no']);
              if (String(q[kK]) === '1') { if (m === 'rec') rv = recNm; else val = txt; break; }
            }
            if (val) got[F.k] = val; if (rv) recs['rec_' + F.k] = (RD ? '/' + RD : '') + '|' + rv;
          }
          /* שמירה בהזמנה ובכרטיס הלקוח (בקשה חוזרת כותבת אותו דבר). הקלטות: answers.rec_<שדה> = נתיב|שם, להאזנה בניהול */
          try { const o3 = (await db('auction_order?id=eq.' + o.id + '&select=answers&limit=1'))[0] || {}, an = { ...(o3.answers || {}), ...recs }; if (got.city) an.city = got.city; if (got.addr) an.addr = got.addr;
            await db('auction_order?id=eq.' + o.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ ...(got.name ? { name: got.name } : {}), answers: an }) });
            if (ph && (got.name || got.city || got.addr)) await A().customer(s, { phone: ph, name: got.name || '', city: got.city || '', addr: got.addr || '' }); } catch (e) { console.error('phone info', e.message); }
          return bye(parts.concat(M(s, 'end')));
        };
        const wantRep = o.status === 'paid' && c.repAfterPhone && !o.rep_id;
        const askRep = (parts, v) => out('read=' + parts.filter(Boolean).join('.') + '=' + [v, 'no', 10, 1, 15, 'NO', 'no', 'no', '', '', '', '', '', '', 'no'].join(','));
        const repQ = M(s, 'ph_96cc9f'), askRQ = parts => out('read=' + parts.concat(M(s, 'repHas')).filter(Boolean).join('.') + '=' + ['RQ', 'no', 1, 1, 10, 'NO', 'no', 'no', '', '1.2', '', '', '', '', 'no'].join(','));
        if (o.status === 'paid' && INFO.length && Object.keys(q).some(k => /^[ICK]\d_\d$/.test(k))) return fin([]); /* כבר בשלב פרטי הרוכש */
        /* קוד נציג אחרי התשלום: קודם תפריט "האם יש לכם קוד" (RQ: 1 כן, 2 לא), ורק אחר כך הקשת הקוד (RA) */
        if (wantRep && q.RQ != null && q.RA == null && q.RA2 == null) { if (String(q.RQ) === '1') return askRep([repQ], 'RA'); return fin([]); }
        if (wantRep && (q.RA != null || q.RA2 != null)) {
          const code = String(q.RA2 != null ? q.RA2 : q.RA).replace(/\D/g, '');
          if (!code || /^0+$/.test(code)) return fin([]);
          const pc = code.length >= 9 ? A().phoneN(code) : '', r = (await db('auction_rep?sale_id=eq.' + s.id + '&' + (pc ? 'or=(phone.eq.' + pc + ',phone2.eq.' + pc + ')' : 'code=eq.' + code) + '&active=is.true&select=id,name&limit=1').catch(() => []))[0];
          if (r) { await db('auction_order?id=eq.' + o.id + '&rep_id=is.null', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ rep_id: r.id, rep_src: 'after' }) }).catch(() => {});
            return fin([T('תודה, הרכישה נרשמה על שם ' + (r.name && !/^נציג טלפוני/.test(r.name) ? r.name : 'הנציג'))]); }
          if (q.RA2 == null) return askRep([M(s, 'ph_9a8a13'), M(s, 'ph_7ee54f')], 'RA2');
          return fin([M(s, 'ph_9a8a13')]);
        }
        if (o.status === 'paid') { const P0 = pre.concat(M(s, 'ph_fa4160')).concat(noSay(o.no), said({ serials: await serials() })); return wantRep ? askRQ(P0) : fin(P0); }
        /* חזרה מסליקת האשראי של ימות: CreditCard_CODE */
        const cc = iv.cc || {};
        if (q.CreditCard_CODE != null && cc.on) {
          const code = String(q.CreditCard_CODE).trim(), okL = String(cc.okCodes || '000,OK').toLowerCase().split(',').filter(Boolean);
          const rec = { ...(o.callback || {}), phonecc: { code, all: String(q.CreditCard_All || '').slice(0, 500), at: new Date().toISOString() } };
          if (code === 'GoBack') { await db('auction_order?id=eq.' + o.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'failed', callback: rec }) }).catch(() => {});
            if (cartOn) { await saveCart(s, ph, call + ':f', null, { cart: o.items || [], pkg: o.pkg_id ? { id: o.pkg_id } : null }).catch(() => {}); return bye(M(s, 'payCancel')); }
            return bye(M(s, 'ph_4855de')); }
          if (okL.includes(code.toLowerCase())) {
            const r = await A().markPaid(o.id, { txn: 'YM-' + (code + '-' + call).slice(0, 60), callback: rec }), no = (r && r.order && r.order.no) || o.no;
            const P1 = [M(s, 'paidOk')].concat(noSay(no), said({ serials: await serials() }));
            return c.repAfterPhone && !o.rep_id ? askRQ(P1) : fin(P1);
          }
          await db('auction_order?id=eq.' + o.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'failed', callback: rec }) }).catch(() => {});
          if (cartOn) { await saveCart(s, ph, call + ':f', null, { cart: o.items || [], pkg: o.pkg_id ? { id: o.pkg_id } : null }).catch(() => {}); return bye(M(s, 'payFail')); }
          return bye(M(s, 'ph_1a99c5'));
        }
        /* סליקת אשראי בטלפון דרך מודול הסליקה של ימות (credit_card) עם הסכום הקבוע של ההזמנה */
        if (payLater) { await db('auction_order?id=eq.' + o.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ callback: { ...(o.callback || {}), later: true } }) }).catch(() => {}); }
        if (payLater) return bye(pre.concat(M(s, 'later', { 'סכום': nis(o.amount) })));
        if (cc.on && cc.type) {
          const sum = Number.isInteger(+o.amount) ? String(+o.amount) : (+o.amount).toFixed(2);
          const P = (s.cfg || {}).pay || {}, K = P.kesher || {};
          /* נדרים פלוס: מספר המוסד בשדה המסוף. קשר: שם המשתמש בשדה המסוף, הסיסמה, ומספר הפרויקט בשדה החנות (לפי התיעוד של ימות) */
          const f = cc.type === 'nedarim_plus' ? { term: cc.terminal || P.mosad || '', pass: cc.password || '', reg: cc.register || '', user: cc.user || '' }
            : cc.type === 'kesherhk' ? { term: cc.terminal || K.userName || '', pass: cc.password || K.password || '', reg: cc.register || '', user: cc.user || '' }
            : { term: cc.terminal || '', pass: cc.password || '', reg: cc.register || '', user: cc.user || '' };
          /* ערך 4: מקסימום תשלומים (12, המתקשר בוחר), ערך 6: עסקת תשלומים רגילה (לפי התיעוד של ימות, חובה כשמאפשרים תשלומים) */
          const v = [cc.type, sum, f.reg, '12', '1', 'DebitPaymntsType', f.user, f.term, f.pass, 'all', '', '', '', '', 'GoBack'].map(x => String(x).replace(/[,&=]/g, ''));
          return out('id_list_message=' + pre.concat(M(s, 'toPay', { 'סכום': nis(o.amount) })).filter(Boolean).join('.') + '&credit_card=' + v.join(','));
        }
        /* מעבר לשלוחת סליקה של הארגון (אם הוגדרה). אחרת ההזמנה נשארת ממתינה, ומנהל המכירה משלים אותה */
        if (iv.payPath) return out('id_list_message=' + pre.concat(T('ההזמנה נרשמה, הסכום לתשלום, ' + nis(o.amount) + ' מעבירים אתכם לתשלום מאובטח')).join('.') + '&go_to_folder=/' + iv.payPath);
        return bye(pre.concat(M(s, 'pending', { 'סכום': nis(o.amount) })));
      }
    }
    return bye(M(s, 'ph_e4cb65'));
  } catch (e) { console.error('auction ivr', e.message); return bye(M(s, 'ph_1b0073')); }
};
/* ===== שלוחות נוספות ===== */
const rdOf = (out, ans, off = 0) => (parts, max, min, ok) => out('read=' + [].concat(parts).filter(Boolean).join('.') + '=' + ['X' + (off + ans.length + 1), 'no', max, min, 12, 'NO', 'no', 'no', '', ok ? ok + '.0' : '', '', '', '', '', 'no'].join(','));
const tkS = n => +n === 1 ? 'כרטיס אחד' : n + ' כרטיסים';
const dateSay = d => { const x = new Date(d); if (isNaN(x)) return ''; const z = new Date(x.toLocaleString('en-US', { timeZone: 'Asia/Jerusalem' })); return z.getDate() + ' ב' + ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'][z.getMonth()]; };

/* mode=orders: שמיעת ההזמנות של המתקשר (לפי מספר הטלפון): ששולמו, וגם שממתינות לתשלום */
async function ordersFlow(s, ans, ph, out, bye) {
  const rd = rdOf(out, ans), pn = A().phoneN(ph);
  if (!pn) return bye(M(s, 'ph_069ab1'));
  const O = (await db('auction_order?sale_id=eq.' + s.id + '&phone=eq.' + encodeURIComponent(pn) + '&status=in.(paid,pending)&select=id,amount,status,lines,pkg_id,don,created_at,paid_at,callback,channel&order=created_at.desc&limit=30').catch(() => [])) || [];
  const paid = O.filter(o => o.status === 'paid'), wait = O.filter(o => o.status !== 'paid' && (o.channel === 'rep' || o.channel === 'phone' || o.channel === 'later' || (o.callback || {}).later));
  const L = paid.concat(wait);
  if (!L.length) return bye(M(s, 'ph_688859'));
  const byId = id => s.products.find(p => String(p.id) === String(id)), pk = id => s.pkgs.find(k => String(k.id) === String(id));
  const say = (o, i) => { const k = o.pkg_id ? pk(o.pkg_id) : null, n = (o.lines || []).reduce((t, x) => t + (+x.n || 0), 0), b = (o.callback || {}).bonus || '';
    const head = T('הזמנה ' + (i + 1) + ' מתוך ' + L.length + (o.status === 'paid' ? ', שולמה' + (o.paid_at ? ' ב ' + dateSay(o.paid_at) : '') : ', ממתינה לתשלום') + ', בסך ' + nis(o.amount) + ', ' + tkS(n) + (k ? ', חבילה ' + k.name : ''));
    const lines = (o.lines || []).length > 12 && k ? [M(s, 'ph_4a1b0b')] : (o.lines || []).map(x => { const p = byId(x.p); return p ? T('מוצר ' + p.num + ' ' + p.name + ' ' + tkS(x.n)) : ''; });
    return [head].concat(lines, +o.don ? [T('תרומה ' + nis(o.don))] : []); };
  let i = 0, pre = [T('נמצאו ' + (paid.length === 1 ? 'הזמנה אחת ששולמה' : paid.length + ' הזמנות ששולמו') + (wait.length ? ' ו ' + (wait.length === 1 ? 'הזמנה אחת שממתינה' : wait.length + ' הזמנות שממתינות') + ' לתשלום' : ''))];
  for (const a of ans) { const v = String(a || '').replace(/\D/g, ''); pre = []; if (v === '1') i++; else if (v === '2') {} else if (v === '3') i = 0; else if (v === '9') return bye(M(s, 'ph_3175b9')); if (i >= L.length) return bye(M(s, 'ph_838e6d')); }
  return rd(pre.concat(say(L[i], i), [T((i + 1 < L.length ? 'להזמנה הבאה הקישו 1. ' : 'לסיום הקישו 1. ') + 'לשמיעה חוזרת הקישו 2. מההתחלה הקישו 3. ליציאה הקישו 9')]), 1, 1, '1.2.3.9');
}

const recName = (s, call, f) => 'rep_' + crypto.createHash('sha256').update(String(call) + ':' + s.slug + ':' + f.label).digest('hex').slice(0, 14);
const recPath = (s, call, f) => { const p = ((((s.cfg || {}).ivr || {}).path) || '').replace(/^\/+|\/+$/g, ''); return (p ? '/' + p + '/' : '/') + recName(s, call, f) + '.wav'; };
/* נציג לפי מספר הטלפון שממנו מתקשרים (הטלפון הראשי או הנוסף) */
const repByPhone = async (s, pn) => pn ? ((await db('auction_rep?sale_id=eq.' + s.id + '&or=(phone.eq.' + encodeURIComponent(pn) + ',phone2.eq.' + encodeURIComponent(pn) + ')&select=id,code,pin,active&order=active.desc&limit=1').catch(() => [])) || [])[0] || null : null;
/* mode=join: הרשמת נציג או מגייס בטלפון (רק אם המנהל איפשר בניהול).
   ההגדרות (cfg.ivr.join): name = ask (אפשר לדלג) / req (חובה) / off · how = both / stt (בקול) / kb (הקלדה) · city, addr = שאלות טקסט נוספות · grp = בחירת קבוצה מהרשימה */
async function joinFlow(s, ans, ph, out, bye, call, off = 0) {
  const iv = (s.cfg || {}).ivr || {}, J = iv.join || {}, pn = A().phoneN(ph), next = 'X' + (off + ans.length + 1);
  if (!iv.repJoin) return bye(M(s, 'ph_e38ea0'));
  if (!pn) return bye(M(s, 'ph_069ab1'));
  const ex = await repByPhone(s, pn);
  if (ex) return bye(ex.active === false ? [M(s, 'ph_6c642a')] : [M(s, 'ph_cb5b70'), 'd-' + ex.code].concat(ex.pin ? [M(s, 'ph_e24226'), 'd-' + ex.pin] : []));
  const how = ['stt', 'kb'].includes(J.how) ? J.how : 'both';
  const G = J.grp ? [...new Set(((await db('auction_rep?sale_id=eq.' + s.id + '&grp=not.is.null&select=grp&limit=10000').catch(() => [])) || []).map(r => String(r.grp || '').trim()).filter(Boolean))].sort().slice(0, 9) : [];
  /* השלבים לפי ההגדרות */
  const steps = [];
  if (J.name !== 'off') steps.push({ k: 'name', lab: 'את שמכם המלא', short: 'השם', req: J.name === 'req', type: 'txt' });
  if (J.city) steps.push({ k: 'city', lab: 'את שם העיר שלכם', short: 'העיר', req: J.city === 'req', type: 'txt' });
  if (J.addr) steps.push({ k: 'addr', lab: 'את הכתובת שלכם', short: 'הכתובת', req: J.addr === 'req', type: 'txt' });
  if (J.grp && G.length) steps.push({ k: 'grp', type: 'grp', req: J.grp === 'req' });
  /* שדות נוספים שהמנהל הגדיר: כותרת, סוג נתון (לפי סוגי ההקלדה של ימות), חובה */
  (Array.isArray(J.fields) ? J.fields : []).forEach(f => { if (f && f.label) steps.push({ k: 'x', f, lab: f.label, short: f.label, req: !!f.req, type: f.type === 'text' ? 'txt' : 'cf', ft: f.type }); });
  if (J.phone2 !== '') steps.push({ k: 'phone2', type: 'tel2' }); /* טלפון נוסף, למי שמתקשר משני מספרים (אפשר לדלג) */
  steps.push({ k: 'pin', type: 'pin' }); if (iv.repGoal !== false) steps.push({ k: 'goal', type: 'goal' }); /* שאלת היעד בהרשמה רק כשקביעת יעד מופעלת */
  const st = { at: -1, sub: '', mth: '', pend: '', d: {}, msg: [], bye: false };
  const go = () => { st.at++; const S = steps[st.at]; st.sub = S && S.type === 'txt' ? (how === 'both' ? 'how' : 'in') : 'in'; st.mth = how === 'both' ? '' : how; };
  for (const a0 of ans) {
    const raw = String(a0 == null ? '' : a0).trim(), v = raw.replace(/\D/g, ''); st.msg = [];
    if (st.at < 0) { if (v === '1') go(); else { st.bye = true; break; } continue; }
    const S = steps[st.at]; if (!S) break;
    if (S.type === 'txt') {
      if (st.sub === 'how') { if (v === '1') { st.mth = 'stt'; st.sub = 'in'; } else if (v === '2') { st.mth = 'kb'; st.sub = 'in'; } else if (v === '3' && !S.req) go(); else st.msg.push(M(s, 'ph_fbcd01')); continue; }
      if (st.sub === 'in') {
        if (!raw && !S.req && how !== 'both') { go(); continue; }
        if (st.mth === 'stt' && /^Digits-/.test(raw)) { st.msg.push(M(s, 'ph_ddb371')); if (how === 'both') st.sub = 'how'; continue; }
        if (S.ft === 'voice' && !raw && !S.req) { go(); continue; }
        const t = S.k === 'name' ? cleanName(raw) : String(raw).replace(/[<>"=&]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
        if (t.length < 2 || !/[א-תA-Za-z]/.test(t)) { st.msg.push(T(S.short + ' לא התקבל. נסו שוב')); if (how === 'both') st.sub = 'how'; continue; }
        st.pend = t; st.sub = 'ok'; continue;
      }
      if (st.sub === 'ok') { if (v === '1') { if (S.f) (st.d.extra = st.d.extra || {})[S.f.label] = st.pend; else st.d[S.k] = st.pend; go(); } else if (v === '2') st.sub = how === 'both' ? 'how' : 'in'; else st.msg.push(M(s, 'ph_fbcd01')); continue; }
    }
    if (S.type === 'cf') {
      const f = S.f, ft = S.ft, put = x => { (st.d.extra = st.d.extra || {})[f.label] = x; go(); };
      if (st.sub === 'cok') { if (v === '1') put(st.pend); else if (v === '2') st.sub = 'in'; else st.msg.push(M(s, 'ph_fbcd01')); continue; }
      if (ft === 'choice') { const O = (f.opts || []), n = +v; if (n >= 1 && n <= O.length) put(O[n - 1]); else if (v === '0' && !S.req) go(); else st.msg.push(M(s, 'ph_fbcd01')); continue; }
      if (ft === 'rec') { if (!raw || raw === 'None') { if (S.req) st.msg.push(M(s, 'ph_7e3d98')); else go(); continue; } put('הקלטה: ' + recPath(s, call, f)); continue; }
      if (ft === 'voice') { if (/^Digits-/.test(raw)) { st.msg.push(M(s, 'ph_ddb371')); continue; } const t = String(raw).replace(/[<>"=&]/g, ' ').trim().slice(0, 200); if (!t) { if (S.req) st.msg.push(M(s, 'ph_9e7fd5')); else go(); continue; } st.pend = t; st.sub = 'cok'; continue; }
      const t = ['digits', 'num', 'phone', 'tz', 'price', 'digitskb'].includes(ft) ? raw.replace(/[^\d.]/g, '') : String(raw).replace(/[<>"=&]/g, ' ').trim().slice(0, 200);
      if (!t) { if (S.req) st.msg.push(M(s, 'ph_9e7fd5')); else go(); continue; }
      if (ft === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t)) { st.msg.push(M(s, 'ph_fdc36f')); continue; }
      put(t); continue;
    }
    if (S.type === 'grp') { const n = +v; if (n >= 1 && n <= G.length) { st.d.grp = G[n - 1]; go(); } else if (v === '0' && !S.req) go(); else st.msg.push(M(s, 'ph_fbcd01')); continue; }
    if (S.type === 'tel2') { if (!v || /^0+$/.test(v)) { go(); continue; } const p2 = A().phoneN(v); if (!p2 || p2 === pn) { st.msg.push(T(p2 === pn ? 'זה המספר שממנו אתם מתקשרים, הקישו מספר אחר או אפס לדילוג' : 'מספר הטלפון לא תקין')); continue; } st.d.phone2 = p2; go(); continue; }
    if (S.type === 'pin') { if (/^\d{4}$/.test(v)) { st.d.pin = v; go(); } else st.msg.push(M(s, 'ph_2d15e7')); continue; }
    if (S.type === 'goal') { st.d.goal = Math.max(0, Math.min(1e7, Math.floor(+v || 0))); go(); continue; }
  }
  if (st.bye) return bye(M(s, 'ph_3175b9'));
  const pre = st.msg, rd = (parts, max, min, ok) => out('read=' + pre.concat(parts).filter(Boolean).join('.') + '=' + [next, 'no', max, min, 12, 'NO', 'no', 'no', '', ok ? ok + '.0' : '', '', '', '', '', 'no'].join(','));
  const mk = (parts, p) => out('read=' + pre.concat(parts).filter(Boolean).join('.') + '=' + p.join(','));
  if (st.at < 0) return rd([M(s, 'ph_c3d869')], 1, 1, '1.9');
  const S = steps[st.at];
  if (S) {
    if (S.type === 'txt') {
      if (st.sub === 'how') return rd([T('נרשום ' + S.lab + '. לאמירה בקול הקישו 1. להקלדה באותיות במקשי הטלפון הקישו 2' + (S.req ? '' : '. לדילוג הקישו 3'))], 1, 1, S.req ? '1.2' : '1.2.3');
      if (st.sub === 'ok') return rd([T(S.short + ' שהתקבל ' + st.pend + '. לאישור הקישו 1. לרישום מחדש הקישו 2')], 1, 1, '1.2');
      const skip = !S.req && how !== 'both' ? T('לדילוג הקישו סולמית בלי ' + (st.mth === 'stt' ? 'לומר דבר' : 'להקליד')) : '';
      return st.mth === 'stt' ? mk([T('נא לומר ' + S.lab + ' בקול ברור. לסיום הקישו סולמית'), skip], [next, 'no', 'voice'])
        : mk([T('נא להקיש ' + S.lab + ' באותיות במקשי הטלפון. בסיום בחרו באפשרות סיום ההקלדה'), skip], [next, 'no', 60, 1, 30, 'HebrewKeyboard', 'no', 'no', '', '', '', '', '', '', 'no']);
    }
    if (S.type === 'cf') {
      const f = S.f, ft = S.ft, opt = S.req ? '' : '. לדילוג הקישו סולמית', KB = { heb: 'HebrewKeyboard', eng: 'EnglishKeyboard', email: 'EmailKeyboard', digitskb: 'DigitsKeyboard' }, PL = { digits: 'Digits', num: 'Number', phone: 'Phone', tz: 'TeudatZehut', price: 'Price' };
      if (ft === 'choice') return rd([T(f.label)].concat((f.opts || []).map((o, i) => T('ל' + o + ' הקישו ' + (i + 1))), S.req ? [] : [M(s, 'ph_4e1335')]), 1, 1, (f.opts || []).map((o, i) => i + 1).join('.'));
      if (ft === 'rec') { const pth = (iv.path || '').replace(/^\/+|\/+$/g, ''); return mk([T('נא להקליט ' + f.label + '. לסיום הקישו סולמית')], [next, 'no', 'record', pth ? '/' + pth : '', recName(s, call, f), 'no', 'yes', '', '1', '60']); }
      if (ft === 'voice') { if (st.sub === 'cok') return rd([T('התקבל ' + st.pend + '. לאישור הקישו 1. לאמירה מחדש הקישו 2')], 1, 1, '1.2'); return mk([T('נא לומר ' + f.label + ' בקול ברור. לסיום הקישו סולמית' + (S.req ? '' : '. לדילוג הקישו סולמית בלי לומר דבר'))], [next, 'no', 'voice']); }
      if (KB[ft]) return mk([T('נא להקיש ' + f.label + (ft === 'email' ? ' במקלדת המייל' : ft === 'digitskb' ? '' : ' באותיות') + ' במקשי הטלפון. בסיום בחרו באפשרות סיום ההקלדה' + opt)], [next, 'no', 80, S.req ? 1 : 0, 40, KB[ft], 'no', 'no', '', '', '', '', '', '', '']);
      const mx = ft === 'phone' ? 10 : ft === 'tz' ? 9 : ft === 'price' ? 7 : 12;
      return mk([T('נא להקיש ' + f.label + ' וסולמית' + opt)], [next, 'no', mx, S.req ? 1 : 0, 15, PL[ft] || 'Digits', 'no', 'no', '', '', '', S.req ? '' : 'Ok', '', '', '']);
    }
    if (S.type === 'grp') return rd([M(s, 'ph_b5ff0e')].concat(G.map((g, i) => T('ל' + g + ' הקישו ' + (i + 1))), S.req ? [] : [M(s, 'ph_4b6839')]), 1, 1, G.map((g, i) => i + 1).join('.'));
    if (S.type === 'tel2') return rd([M(s, 'ph_28faa7')], 10, 1);
    if (S.type === 'pin') return rd([M(s, 'ph_70a752')], 4, 4);
    if (S.type === 'goal') return rd([M(s, 'ph_6b1597')], 7, 1);
  }
  const R = (await db('auction_rep?sale_id=eq.' + s.id + '&select=code&limit=10000').catch(() => [])) || [];
  let code = String(Math.max(100, ...R.map(r => +r.code).filter(n => n > 0 && n < 1e7)) + 1); const d = st.d;
  const row = { sale_id: s.id, code, name: d.name || 'נציג טלפוני ' + pn.slice(-4), phone: pn, ...(d.phone2 ? { phone2: d.phone2 } : {}), goal: d.goal || 0, pin: d.pin, token: crypto.randomBytes(12).toString('hex'), active: true, ...(d.city ? { city: d.city } : {}), ...(d.addr ? { addr: d.addr } : {}), ...(d.grp ? { grp: d.grp } : {}), ...(d.extra ? { extra: d.extra } : {}) };
  /* כמה נרשמים באותו רגע יכולים לקבל אותו קוד: הקוד ייחודי במסד, ולכן במקרה כזה מנסים את הקוד הבא */
  let ok = false;
  for (let t = 0; t < 6 && !ok; t++) {
    if (t) { code = String(+code + 1 + Math.floor(Math.random() * 3)); row.code = code; }
    ok = await db('auction_rep', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(row) }).then(() => true).catch(e => { console.error('rep join', e.message); return false; });
  }
  if (!ok) return bye(M(s, 'ph_5b85b9'));
  REPS.delete(s.id);
  return bye([T('נרשמתם בהצלחה כנציגים במכירה' + (d.name ? ' על שם ' + d.name : '') + '. קוד הנציג שלכם'), 'd-' + code, M(s, 'ph_901cb0'), 'd-' + code, M(s, 'ph_e24226'), 'd-' + d.pin, T('בהתקשרות הבאה מהמספר הזה' + (st.d.phone2 ? ' או מהמספר הנוסף' : '') + ', תתבקשו להקיש רק את קוד הכניסה'), M(s, 'ph_b48827')]);
}

/* mode=repme: כניסת נציג: ההתקדמות שלי, קביעת יעד, מצב המכירה כולה */
async function repMeFlow(s, ans, ph, out, bye, off = 0, q = {}, call = '') {
  const rd = rdOf(out, ans, off), v = ans.map(a => String(a || '').replace(/\D/g, ''));
  const bk = badKey(s, ph), bd = BAD.get(bk);
  if (bd && bd.n >= 8 && Date.now() - bd.at < 30 * 60e3) return bye(M(s, 'ph_079b42'));
  if (!v.length) return rd([M(s, 'ph_f2fd5e')], 10, 1);
  if (v.length === 1) return rd([M(s, 'ph_95ee4e')], 6, 1);
  const p0 = v[0].length >= 9 ? A().phoneN(v[0]) : '', r = (await db('auction_rep?sale_id=eq.' + s.id + '&' + (p0 ? 'or=(phone.eq.' + p0 + ',phone2.eq.' + p0 + ')' : 'code=eq.' + encodeURIComponent(v[0])) + '&active=is.true&select=id,code,name,pin,goal,perm,catalogs,extra&limit=1').catch(() => []))[0];
  if (!r || !r.pin || r.pin !== v[1]) { BAD.set(bk, { n: ((bd && Date.now() - bd.at < 30 * 60e3) ? bd.n : 0) + 1, at: Date.now() }); return bye(M(s, 'ph_3d798f')); }
  BAD.delete(bk);
  const c = A().cfgOf(s);
  const mine = async () => { const O = (await db('auction_order?rep_id=eq.' + r.id + '&status=eq.paid&select=amount,lines&limit=10000').catch(() => [])) || [], amt = Math.round(O.reduce((t, o) => t + +o.amount, 0)), tk = O.reduce((t, o) => t + (o.lines || []).reduce((x, L) => x + +L.n, 0), 0);
    return [T('גייסתם ' + nis(amt) + ' ב ' + (O.length === 1 ? 'הזמנה אחת' : O.length + ' הזמנות') + ', ' + tkS(tk))].concat(+r.goal > 0 ? [T('היעד שלכם ' + nis(r.goal) + ', השגתם ' + Math.floor(amt / r.goal * 100) + ' אחוז' + (amt < r.goal ? ', נותרו ' + nis(r.goal - amt) : ', כל הכבוד'))] : goalOn ? [M(s, 'ph_e62023')] : []); };
  const sale = async () => { const O = (await db('auction_order?sale_id=eq.' + s.id + '&status=eq.paid&select=amount&limit=50000').catch(() => [])) || [], amt = Math.round(O.reduce((t, o) => t + +o.amount, 0)), g = +c.goal || 0;
    return [T('במכירה כולה נאספו עד עכשיו ' + nis(amt) + ' מ ' + O.length + ' רכישות' + (g > 0 ? ', מתוך יעד של ' + nis(g) + ', ' + Math.floor(amt / g * 100) + ' אחוז' : ''))]; };
  /* דירוג המגייסים: כמה גייסו המקומות הראשונים (בלי שמות), ובאיזה מקום הנציג עצמו */
  const board = async () => {
    const O = (await db('auction_order?sale_id=eq.' + s.id + '&status=eq.paid&rep_id=not.is.null&select=rep_id,amount&limit=50000').catch(() => [])) || [], Mx = new Map();
    O.forEach(o => Mx.set(o.rep_id, (Mx.get(o.rep_id) || 0) + +o.amount));
    const L = [...Mx.entries()].sort((a, b) => b[1] - a[1]); if (!L.length) return [M(s, 'ph_f3cec8')];
    const ord = ['הראשון', 'השני', 'השלישי', 'הרביעי', 'החמישי'], me = L.findIndex(x => x[0] === r.id);
    return L.slice(0, 3).map(([, a], i) => T('במקום ' + ord[i] + ', ' + nis(Math.round(a)))).concat(T(me < 0 ? 'לכם עדיין אין רכישות במכירה' : 'אתם במקום ' + (me + 1) + ' מתוך ' + L.length + ' מגייסים'));
  };
  /* רישום רכישה במזומן מאותה שלוחה: רק לנציג שיש לו הרשאה (לפי הנציג, או לפי ברירת המחדל של המכירה) */
  const cashOk = (['off', 'pending', 'paid'].includes(r.perm) ? r.perm : c.repOrders) !== 'off';
  const goalOn = ((s.cfg || {}).ivr || {}).repGoal !== false, catOn = !!((s.cfg || {}).ivr || {}).repCat; /* קביעת יעד ודיווח קטלוגים בטלפון (הגדרות בניהול) */
  /* מקשי תפריט הנציגים: 1 דיווח קטלוגים, 2 רישום רכישה, 3 ההתקדמות שלי, 4 מצב המכירה, 5 דירוג, 6 קביעת יעד, 9 יציאה. אפשרות כבויה לא מושמעת והמקש שלה לא פעיל */
  const KY = { cat: '1', cash: '2', mine: '3', sale: '4', board: '5', goal: '6' };
  const MI = [[catOn, 'cat', 'לדיווח על חלוקת קטלוגים'], [cashOk, 'cash', 'לרישום רכישה של לקוח'], [true, 'mine', 'לשמיעת ההתקדמות שלכם'], [true, 'sale', 'למצב המכירה כולה'], [true, 'board', 'לדירוג המגייסים'], [goalOn, 'goal', 'לקביעת יעד']].filter(x => x[0]);
  const MENU = T(MI.map(x => x[2] + ' הקישו ' + KY[x[1]]).concat('ליציאה הקישו 9').join(', '));
  const catSay = n => n === 1 ? 'קטלוג אחד' : n + ' קטלוגים';
  let pre = [M(s, 'repHello', { 'שם': r.name && !/^נציג טלפוני/.test(r.name) ? r.name : '' })], mode = 'menu';
  for (let i = 2; i < v.length; i++) {
    const x = v[i]; pre = [];
    if (mode === 'goal') { const g = Math.max(0, Math.min(1e7, Math.floor(+x || 0))); if (i === v.length - 1) { await db('auction_rep?id=eq.' + r.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ goal: g }) }).catch(() => {}); } r.goal = g; pre = [T(g ? 'היעד שלכם נקבע ל ' + nis(g) : 'היעד בוטל')]; mode = 'menu'; continue; }
    /* דיווח חלוקת קטלוגים: הכמות מתווספת לסך של הנציג. כל דיווח נשמר פעם אחת (לפי מזהה השיחה והמקום בשיחה), גם אם הבקשה נשלחת שוב */
    if (mode === 'cat') { mode = 'menu'; const n = Math.floor(+x || 0);
      if (!(n > 0) || n > 100000) { pre = [M(s, 'ph_896eac')]; continue; }
      const key = call + ':' + i, E = r.extra && typeof r.extra === 'object' ? r.extra : {}, log = Array.isArray(E.catLog) ? E.catLog : [];
      if (!log.some(e => e.k === key)) { r.catalogs = (+r.catalogs || 0) + n; log.push({ k: key, n, at: new Date().toISOString() }); E.catLog = log.slice(-200); r.extra = E;
        if (i === v.length - 1) await db('auction_rep?id=eq.' + r.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ catalogs: r.catalogs, extra: E }) }).catch(() => {}); }
      pre = [T('נרשמו ' + catSay(n) + ', סך הכל חילקתם ' + catSay(+r.catalogs || 0) + ', תודה')]; continue; }
    if (x === KY.cat && catOn) { mode = 'cat'; continue; }
    if (x === KY.cash && cashOk) return await repFlow(s, q, [ans[0], ans[1]].concat(ans.slice(i + 1)), call, ph, out, bye, off + i - 1); /* מעבר לרישום רכישות: הקוד וקוד הכניסה כבר הוקשו, ממשיכים מהתפריט שלו */
    if (x === KY.mine) pre = (await mine()).concat(catOn && +r.catalogs > 0 ? [T('וחילקתם ' + catSay(+r.catalogs))] : []); else if (x === KY.goal && goalOn) mode = 'goal'; else if (x === KY.sale) pre = await sale(); else if (x === KY.board) pre = await board(); else if (x === '9') return bye(M(s, 'ph_3175b9')); else pre = [M(s, 'ph_fbcd01')];
  }
  if (mode === 'goal') return rd([M(s, 'ph_c9ab95')], 7, 1);
  if (mode === 'cat') return rd([T('עד עכשיו דיווחתם על ' + catSay(+r.catalogs || 0)), M(s, 'ph_7c0ed9')], 6, 1);
  return rd(pre.concat(MENU), 1, 1, MI.map(x => KY[x[1]]).concat('9').join('.'));
}
module.exports.replay = replay; module.exports.MSG = MSG; module.exports.partsOf = partsOf;
