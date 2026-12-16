// ===================================================
// STICKS.JS - Bastoncini di cotone del diffusore
// inventory.category = 'diffuser_stick'
// quantity_g = pezzi di ricambio
// tech_data.last_changed = data ISO dell'ultimo cambio
// tech_data.change_every_days = ogni quanti giorni cambiarlo (default 14)
// ===================================================

export const DEFAULT_CHANGE_DAYS = 14;
export const LOW_STICKS = 1; // avviso quando ne resta 1 o meno

export function daysSince(iso) {
    if (!iso) return null;
    const d = new Date(iso);
    if (isNaN(d)) return null;
    const ms = new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0);
    return Math.round(ms / 86400000);
}

export function stickStatus(item) {
    const every = parseInt(item?.tech_data?.change_every_days) || DEFAULT_CHANGE_DAYS;
    const since = daysSince(item?.tech_data?.last_changed);
    const qty = parseInt(item?.quantity_g) || 0;
    const lowStock = qty <= LOW_STICKS;
    let text, due = false;
    if (since == null) {
        text = 'Ultimo cambio: non segnato';
    } else {
        const left = every - since;
        due = left <= 0;
        const when = since === 0 ? 'oggi' : since === 1 ? 'ieri' : `${since} giorni fa`;
        text = due ? `Cambiato ${when} · è ora di cambiarlo!` : `Cambiato ${when} · prossimo tra ${left} ${left === 1 ? 'giorno' : 'giorni'}`;
    }
    return { every, since, qty, lowStock, due, text };
}

// Scala 1 pezzo e segna la data di oggi
export async function markStickChanged(item) {
    const tech_data = { ...(item.tech_data || {}), last_changed: new Date().toISOString().slice(0, 10) };
    const quantity_g = Math.max(0, (parseInt(item.quantity_g) || 0) - 1);
    const res = await fetch('/api/inventory', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...item, quantity_g, tech_data })
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Salvataggio non riuscito');
    item.quantity_g = quantity_g;
    item.tech_data = tech_data;
}
