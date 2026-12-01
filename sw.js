// Service worker: guarda a "casca" do app para abrir rápido e sem internet.
// Os dados vêm do Firebase (que tem cache próprio). Mude a versão a cada publicação.
const V = 'agenda-v1';
const CASCA = ['./', './index.html', './css/app.css', './js/app.js', './js/util.js', './js/config.js', './js/reader.js', './js/importar.js', './js/data-firebase.js', './js/data-demo.js', './manifest.webmanifest', './icons/icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(CASCA)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // rede primeiro (pega atualizações), cache como reserva
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(V).then(k => k.put(e.request, c)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('./index.html'))));
});
