// Service worker: guarda a "casca" do app para abrir rápido e sem internet.
// Os dados vêm do Firebase (que tem cache próprio). Mude a versão a cada publicação.
const V = 'agenda-v3';
const CASCA = ['./', './index.html', './css/app.css', './js/app.js', './js/util.js', './js/config.js', './js/reader.js', './js/importar.js', './js/data-firebase.js', './js/data-demo.js', './manifest.webmanifest', './icons/icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(CASCA)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // rede primeiro (pega atualizações), cache como reserva
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const c = r.clone(); caches.open(V).then(k => k.put(e.request, c)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('./index.html'))));
});

// ----- notificações push (Firebase Cloud Messaging) -----
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { notification: { body: e.data && e.data.text() } }; }
  const n = d.notification || {}, x = d.data || {};
  const titulo = n.title || x.titulo || 'Agenda da Equipe';
  const opc = { body: n.body || x.texto || '', icon: n.icon || 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: n.tag || x.tag || undefined, data: { link: (d.fcmOptions && d.fcmOptions.link) || x.link || './' } };
  // com o app aberto e em primeiro plano, mostra o aviso dentro do app em vez da notificação do sistema
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    const aberto = ws.find(w => w.visibilityState === 'visible');
    if (aberto) { aberto.postMessage({ tipo: 'push', titulo, texto: opc.body }); return; }
    return self.registration.showNotification(titulo, opc);
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const alvo = new URL((e.notification.data && e.notification.data.link) || './', self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    for (const w of ws) if (w.url.startsWith(self.registration.scope)) { w.focus(); return w.navigate ? w.navigate(alvo) : null; }
    return clients.openWindow(alvo);
  }));
});
