/* מטמון קצר של תשובת "sale" הציבורית ב-Cloudflare עצמו (משותף לכל הפונקציות באותו מרכז נתונים).
   כך מבקר שנכנס לא פוגש פונקציה "קרה" ושאילתות למסד הרחוק: התשובה השמורה חוזרת מיד, ואם היא בת יותר מ-20 שניות היא מתרעננת ברקע.
   נשמרות רק תשובות 200 של מכירה ציבורית, בלי נציג ובלי תצוגה מקדימה (שם התשובה אישית). */
const FRESH = 20e3;
export function saleCacheable(request) {
  if (request.method !== 'GET') return null;
  const q = new URL(request.url).searchParams;
  if (q.get('c') !== '_auction' || q.get('a') !== 'sale' || q.get('m') || q.get('preview') || q.get('pv')) return null;
  const s = String(q.get('s') || '').toLowerCase();
  return /^[a-z0-9-]{1,60}$/.test(s) ? s : null;
}
export async function cachedSale(context, slug, produce) {
  const { request, waitUntil } = context, cache = typeof caches !== 'undefined' ? caches.default : null;
  if (!cache) return produce();
  const key = new Request(new URL(request.url).origin + '/__edge/auction-sale/' + slug);
  const refresh = async () => {
    const r = await produce();
    if (r.status === 200) { try { const b = await r.clone().text(); await cache.put(key, new Response(b, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'x-cat': String(Date.now()) } })); } catch (e) {} }
    return r;
  };
  let hit = null; try { hit = await cache.match(key); } catch (e) {}
  if (hit) {
    const age = Date.now() - (+hit.headers.get('x-cat') || 0);
    if (age > FRESH && waitUntil) waitUntil(refresh().catch(() => {}));
    return new Response(await hit.text(), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store', 'Server-Timing': 'edge;dur=0, age;dur=' + age } });
  }
  return refresh();
}
