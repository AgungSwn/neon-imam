// Service worker Dasbor Imam Desa Candi Badut: hanya untuk ikon, layar "tidak ada sinyal", dan syarat pasang aplikasi.
// Data TIDAK disimpan di HP; semua tetap diambil dari server.
const CACHE = 'dasbor-imam-v1';
const SIMPAN = ['/offline.html', '/ikon/ikon-192.png', '/favicon.png', '/manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SIMPAN)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET') return;
  if (r.mode === 'navigate') { e.respondWith(fetch(r).catch(() => caches.match('/offline.html'))); return; }
  const u = new URL(r.url);
  if (u.origin === location.origin && SIMPAN.includes(u.pathname)) e.respondWith(caches.match(r).then((x) => x || fetch(r)));
});
