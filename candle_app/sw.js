// ===================================================
// SERVICE WORKER - CandleApp PWA
// ===================================================
const CACHE_NAME = 'candle-app-v13';
const ASSETS = [
    './',
    './index.html',
    './css/style.css',
    './css/light.css',
    './css/dark.css',
    './assets/logo.png',
    './assets/fiore.png',
    './assets/lab.png',
    './assets/stock.png',
    './assets/user.png'
];

self.addEventListener('install', (e) => {
    e.waitUntil(
        caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS))
    );
    self.skipWaiting();
});

self.addEventListener('activate', (e) => {
    e.waitUntil((async () => {
        const old = (await caches.keys()).filter(k => k !== CACHE_NAME);
        await Promise.all(old.map(k => caches.delete(k)));
        await self.clients.claim();
        // Aggiornamento: ricarica le pagine aperte, che stanno usando i file vecchi
        if (old.length) {
            const pages = await self.clients.matchAll({ type: 'window' });
            // Senza await: la navigazione aspetta la fine di questa attivazione
            pages.forEach(p => p.navigate(p.url).catch(() => {}));
        }
    })());
});

self.addEventListener('fetch', (e) => {
    if (e.request.method !== 'GET') return;
    const url = new URL(e.request.url);
    const isSameOrigin = url.origin === self.location.origin;

    // API e Supabase: sempre rete (la cache dati è gestita in memoria dall'app)
    if (url.hostname.includes('supabase.co') || (isSameOrigin && url.pathname.startsWith('/api/'))) {
        return;
    }

    const isCoreFile = isSameOrigin && (/\.(html|js|css|json)$/.test(url.pathname) || url.pathname === '/');

    if (isCoreFile) {
        // Stale-while-revalidate: apertura istantanea dalla cache,
        // aggiornamento in background per il prossimo avvio.
        e.respondWith(
            caches.open(CACHE_NAME).then(cache =>
                cache.match(e.request).then(cached => {
                    const network = fetch(e.request).then(res => {
                        if (res.ok) cache.put(e.request, res.clone());
                        return res;
                    }).catch(() => cached);
                    if (cached) {
                        e.waitUntil(network);
                        return cached;
                    }
                    return network;
                })
            )
        );
    } else {
        e.respondWith(
            caches.match(e.request).then(cached => cached || fetch(e.request).then(res => {
                if (res.ok && (isSameOrigin || res.type === 'cors')) {
                    const copy = res.clone();
                    caches.open(CACHE_NAME).then(cache => cache.put(e.request, copy));
                }
                return res;
            }))
        );
    }
});
