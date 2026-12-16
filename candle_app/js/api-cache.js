// ===================================================
// API-CACHE.JS - Cache in memoria per le GET /api/*
// Rende istantanea la navigazione avanti/indietro:
// - le GET a /api/* vengono ricordate per un breve periodo
// - qualsiasi scrittura (POST/PUT/PATCH/DELETE) svuota la cache
// - richieste identiche in volo vengono condivise
// ===================================================

const TTL_MS = 2 * 60 * 1000;          // dati utente: 2 minuti
const LONG_TTL_MS = 60 * 60 * 1000;    // dati statici (famiglie, abbinamenti): 1 ora
const LONG_TTL_PATHS = ['/api/families', '/api/pairings'];

const cache = new Map();    // key -> { time, ttl, status, headers, body }
const inflight = new Map(); // key -> Promise<entry|null>
const nativeFetch = window.fetch.bind(window);

function toResponse(entry) {
    return new Response(entry.body, { status: entry.status, headers: entry.headers });
}

export function clearApiCache() {
    cache.clear();
    inflight.clear();
}

window.fetch = async function (input, init = {}) {
    let url;
    try {
        url = new URL(typeof input === 'string' ? input : input.url, window.location.href);
    } catch (e) {
        return nativeFetch(input, init);
    }
    const method = String(init.method || (typeof input !== 'string' && input.method) || 'GET').toUpperCase();
    const isApi = url.origin === window.location.origin && url.pathname.startsWith('/api/');

    if (!isApi) return nativeFetch(input, init);

    // Scrittura: invalida tutto e prosegui
    if (method !== 'GET') {
        clearApiCache();
        return nativeFetch(input, init);
    }

    const key = url.pathname + url.search;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.time < hit.ttl) return toResponse(hit);

    if (!inflight.has(key)) {
        const p = nativeFetch(input, init).then(async (res) => {
            if (!res.ok) { inflight.delete(key); return { passthrough: res }; }
            const body = await res.text();
            const entry = {
                time: Date.now(),
                ttl: LONG_TTL_PATHS.includes(url.pathname) ? LONG_TTL_MS : TTL_MS,
                status: res.status,
                headers: { 'Content-Type': res.headers.get('Content-Type') || 'application/json' },
                body
            };
            if (inflight.get(key) === p) cache.set(key, entry);
            inflight.delete(key);
            return entry;
        }).catch((err) => { inflight.delete(key); throw err; });
        inflight.set(key, p);
    }

    const result = await inflight.get(key);
    if (result.passthrough) return result.passthrough.clone();
    return toResponse(result);
};
