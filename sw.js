// Có mạng thì luôn lấy bản mới nhất; mạng chậm quá 5 giây hoặc mất mạng thì dùng bản đã lưu.
const CACHE = 'quan-tro-2';
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icon.svg'].map((u) => new Request(u, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const old = (await caches.keys()).filter((k) => k !== CACHE);
  await Promise.all(old.map((k) => caches.delete(k)));
  await self.clients.claim();
  // Trang đang mở là bản cũ do bộ lưu đời trước trả về: tải lại một lần để thấy bản mới. Ván đang chơi đã được lưu.
  if (old.length) for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url).catch(() => {});
})()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || /^\/(api|admin)/.test(url.pathname)) return;
  const key = e.request.mode === 'navigate' ? '/' : url.pathname;
  const net = fetch(e.request.mode === 'navigate' ? new Request('/', { cache: 'no-cache' }) : e.request).then(async (r) => {
    if (r.ok) { const copy = r.clone(); const c = await caches.open(CACHE); await c.put(key, copy); }
    return r;
  });
  e.waitUntil(net.catch(() => {}));
  e.respondWith((async () => {
    const hit = await (await caches.open(CACHE)).match(key);
    if (!hit) return net;
    return Promise.race([net.catch(() => hit), new Promise((done) => setTimeout(done, 5000, hit))]);
  })());
});
