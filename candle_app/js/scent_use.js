// ===================================================
// SCENT_USE.JS - Uso delle essenze: candele o solo ambiente
// Il valore è salvato in inventory.tech_data.use_type
// ===================================================

export const SCENT_USES = {
    candle_fragrance: { label: 'Fragranza per candele (liposolubile)', short: 'Per candele', candle: true },
    essential_oil:    { label: 'Olio essenziale puro 100%',            short: 'Olio essenziale', candle: true },
    room:             { label: 'Essenza per ambiente / idrosolubile',  short: 'Idrosolubile', candle: false }
};

export const USE_UNKNOWN_LABEL = 'Da verificare';

export function getScentUse(item) {
    const u = item?.tech_data?.use_type;
    return SCENT_USES[u] ? u : '';
}

// true = va bene in cera, false = solo ambiente/umidificatore, null = da verificare
export function isCandleSafe(item) {
    const u = getScentUse(item);
    return u ? SCENT_USES[u].candle : null;
}

// true = idrosolubile, l'unico tipo adatto all'umidificatore con bastoncino di cotone
// (oli essenziali e fragranze per candele non si sciolgono in acqua e lo intasano)
export const isHumidifierSafe = (item) => isCandleSafe(item) === false;

export function useBadgeHtml(item) {
    const u = getScentUse(item);
    if (!u) return `<span class="use-badge use-unknown">${USE_UNKNOWN_LABEL}</span>`;
    return `<span class="use-badge use-${u}">${SCENT_USES[u].short}</span>`;
}

// Stato di un mix dato l'elenco delle sue essenze:
// 'unsafe'  -> contiene almeno un'essenza solo ambiente
//              (mix vecchio se già usato in candele, altrimenti mix per umidificatore)
// 'unknown' -> qualche essenza non ancora classificata
// 'ok'      -> tutte adatte alle candele
export function blendSafety(scents) {
    const list = (scents || []).filter(Boolean);
    const unsafe = list.filter(s => isCandleSafe(s) === false);
    if (unsafe.length) return { status: 'unsafe', names: unsafe.map(s => s.name) };
    const unknown = list.filter(s => isCandleSafe(s) === null);
    if (unknown.length || list.length === 0) return { status: 'unknown', names: unknown.map(s => s.name) };
    return { status: 'ok', names: [] };
}

export function blendSafetyBadgeHtml(safety) {
    if (!safety) return '';
    if (safety.status === 'unsafe') {
        // Già usato per delle candele: è un mix "storico" da non rifare in cera
        if (safety.usedInCandles) {
            return `<span class="mix-badge mix-unsafe" title="Contiene: ${safety.names.join(', ')}">Mix vecchio · non adatto alle candele</span>`;
        }
        return `<span class="mix-badge mix-humidifier" title="Contiene: ${safety.names.join(', ')}">💧 Mix per umidificatore</span>`;
    }
    if (safety.status === 'unknown') return `<span class="mix-badge mix-unknown">Essenze da verificare</span>`;
    return `<span class="mix-badge mix-ok">Adatto alle candele</span>`;
}

// Carica, per tutti i mix dell'utente, lo stato di sicurezza.
// Ritorna { [blendId]: { status, names, usedInCandles, humidifierSafe } }
export async function loadBlendSafetyMap(userId, blends) {
    const map = {};
    if (!userId) return map;
    try {
        const [scentsRes, rowsRes, candlesRes] = await Promise.all([
            fetch(`/api/inventory?category=scent&user_id=${userId}`),
            fetch(`/api/blend_scents?user_id=${userId}`),
            fetch(`/api/candles?user_id=${userId}&limit=5000`)
        ]);
        const scents = scentsRes.ok ? await scentsRes.json() : [];
        const rows = rowsRes.ok ? await rowsRes.json() : [];
        const candles = candlesRes.ok ? await candlesRes.json() : [];
        const blendsWithCandles = new Set((candles || []).map(c => c.blend_id).filter(Boolean));
        const byId = {};
        (scents || []).forEach(s => { byId[s.id] = s; });
        const idsByBlend = {};
        (rows || []).forEach(r => { (idsByBlend[r.blend_id] = idsByBlend[r.blend_id] || new Set()).add(r.scent_id); });
        (blends || []).forEach(b => {
            const ids = idsByBlend[b.id] || new Set();
            if (ids.size === 0) [b.head_scent_id, b.heart_scent_id, b.base_scent_id].forEach(id => id && ids.add(id));
            const mixScents = Array.from(ids).map(id => byId[id]).filter(Boolean);
            map[b.id] = blendSafety(mixScents);
            map[b.id].humidifierSafe = mixScents.length > 0 && mixScents.every(isHumidifierSafe);
            map[b.id].usedInCandles = blendsWithCandles.has(b.id);
        });
    } catch (e) {
        console.warn('[SCENT_USE] impossibile calcolare lo stato dei mix', e);
    }
    return map;
}
