// Long Do POS — Service Worker
// ⚠️ เปลี่ยนเลขเวอร์ชันนี้ทุกครั้งที่แก้ไข app.js / index.html เพื่อบังคับอัปเดตแอป
const CACHE = 'longdo-pos-v55';
const ASSETS = [
  './',
  './index.html',
  './app.js?v=54',
  './supabase-sync.js?v=54',
  './web-import.js?v=1',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0/dist/umd/supabase.min.js',
];

// ใช้ allSettled: ไฟล์ใดไฟล์หนึ่งโหลดไม่ได้ (เช่น ไอคอนยังไม่ถูกอัปโหลด) ก็ไม่ทำให้ติดตั้ง SW ล้มเหลว
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => Promise.allSettled(ASSETS.map(a => c.add(a)))).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// ไฟล์หลัก (HTML / app.js / sync / web-import): "แสดงจากแคชทันที แล้วอัปเดตเบื้องหลัง"
//   เดิมเป็น network-first ทำให้ทุกครั้งที่เปิดแอปต้องรอเครือข่ายก่อน (ช้ามากบนมือถือสัญญาณอ่อน)
//   ไฟล์สคริปต์มี ?v=เลขเวอร์ชัน อยู่แล้ว จึงปลอดภัยที่จะใช้แคชก่อน เมื่อมีเวอร์ชันใหม่จะแจ้งเตือนในแอป
// ไฟล์อื่น (ฟอนต์ ไอคอน ฯลฯ): cache-first
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;                       // POST/PATCH ไป Supabase ปล่อยผ่าน
  if (req.url.includes('.supabase.co')) return;           // REST + Realtime ไม่ต้องแตะ

  const url = new URL(req.url);
  const isNav = req.mode === 'navigate' || req.destination === 'document';
  const isCore = isNav || (url.origin === location.origin && /\/(app|supabase-sync|web-import)\.js$/.test(url.pathname));

  if (isCore) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      let cached = await cache.match(req);
      if (!cached && isNav) cached = (await cache.match('./index.html')) || (await cache.match('./'));
      const refresh = fetch(req).then(async res => {
        if (res && res.status === 200) {
          if (isNav && cached) {
            const a = cached.headers.get('etag') || cached.headers.get('last-modified');
            const b = res.headers.get('etag') || res.headers.get('last-modified');
            if (a && b && a !== b) {
              const all = await self.clients.matchAll();
              all.forEach(c => c.postMessage({type: 'update-ready'}));
            }
          }
          await cache.put(isNav ? './index.html' : req, res.clone());
        }
        return res;
      }).catch(() => null);
      if (cached) { e.waitUntil(refresh); return cached; }
      return (await refresh) || new Response('ออฟไลน์ — เปิดแอปครั้งแรกต้องต่ออินเทอร์เน็ต', {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}});
    })());
    return;
  }

  e.respondWith(
    caches.match(req).then(cached => {
      if (cached) return cached;
      return fetch(req).then(res => {
        if (!res || res.status !== 200 || res.type === 'opaque') return res;
        const resClone = res.clone();
        caches.open(CACHE).then(c => c.put(req, resClone));
        return res;
      }).catch(() => cached);
    })
  );
});
