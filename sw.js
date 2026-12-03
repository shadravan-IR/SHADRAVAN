// شادروان - Service Worker (PWA)
// فقط فایل‌های همین سایت کش می‌شوند. درخواست‌های Supabase و CDN هرگز کش نمی‌شوند،
// تا داده‌های یادبود همیشه تازه بمانند.
// استراتژی: network-first برای سرعت‌بخشی آفلاین و دریافت همیشگی نسخه جدید.

const CACHE = 'shadvan-static-v3';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase, فونت‌ها و CDN: مستقیم از شبکه

  event.respondWith(
    fetch(req)
      .then(res => {
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then(r => r || caches.match('./index.html')))
  );
});
