const CACHE = 'cartera-v15';
const SHELL = ['./', './index.html', './app.js', './manifest.webmanifest', './xlsx.full.min.js', './icon-192.png', './icon-512.png', './icon-maskable.png', './apple-touch-icon.png', './pdf.min.js', './pdf.worker.min.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    // Red primero para tener la versión nueva; si no hay internet, la copia guardada.
    // no-cache: siempre pregunta si hay versión nueva en vez de usar la copia del navegador.
    e.respondWith(fetch(req.url, { cache: 'no-cache' }).then(r => {
      if (r.ok) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(req, cp)); }
      return r;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
  } else if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
      const cp = r.clone(); caches.open(CACHE).then(c => c.put(req, cp)); return r;
    })));
  }
});

/* Aviso diario en segundo plano (Chrome con la app instalada; el sistema decide cuándo corre) */
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('cartera', 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('polizas', { keyPath: 'id' }); d.createObjectStore('archivos', { keyPath: 'id' }); d.createObjectStore('config'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
const rq = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

async function revisar() {
  const db = await idb();
  const polizas = await rq(db.transaction('polizas').objectStore('polizas').getAll());
  const cfgStore = db.transaction('config').objectStore('config');
  const cfg = (await rq(cfgStore.get('app'))) || {};
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  if (cfg.ultimoAviso === iso(hoy)) return;
  const dias = cfg.alerta || 10;
  const due = polizas.filter(p => {
    if (!p.renovacion || p.estatus === 'Cancelada') return false;
    const [y, m, d] = p.renovacion.split('-').map(Number);
    const n = Math.round((new Date(y, m - 1, d) - hoy) / 864e5);
    return n >= 0 && n <= dias;
  });
  const coms = (cfg.comAvisos || []).filter(x => x.f <= iso(hoy));
  if (!due.length && !coms.length) return;
  await self.registration.showNotification([due.length ? `${due.length} póliza${due.length > 1 ? 's' : ''} por renovar` : '', coms.length ? `${coms.length} comisi${coms.length > 1 ? 'ones' : 'ón'} por cobrar` : ''].filter(Boolean).join(' y '), {
    body: [...due.slice(0, 4).map(p => `${p.nombre}${p.datos ? ' – ' + p.datos : ''}`), ...coms.slice(0, 3).map(x => `Comisión: ${x.n}`)].join('\n'),
    icon: 'icon-192.png', badge: 'icon-192.png', tag: 'renovaciones'
  });
  const w = db.transaction('config', 'readwrite').objectStore('config');
  await rq(w.put({ ...cfg, ultimoAviso: iso(hoy) }, 'app'));
}

self.addEventListener('periodicsync', e => { if (e.tag === 'revisar-renovaciones') e.waitUntil(revisar()); });
self.addEventListener('message', e => { if (e.data === 'revisar') e.waitUntil ? e.waitUntil(revisar()) : revisar(); });
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(cs => {
    for (const c of cs) { if ('focus' in c) return c.focus(); }
    return self.clients.openWindow('./index.html#avisos');
  }));
});
