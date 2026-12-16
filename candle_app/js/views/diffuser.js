// ===================================================
// DIFFUSER.JS - Ricette per diffusore / umidificatore
// Calcola le gocce di ogni essenza in base all'acqua del
// serbatoio e all'intensità, divise per nota (30/50/20).
// ===================================================
import { createButton, createTitle } from '../components.js?v=3';
import { NOTE_RATIOS, NOTE_ORDER, NOTE_LABELS, formatDrops } from '../fragranza.js';
import { isCandleSafe, useBadgeHtml } from '../scent_use.js';
import { loadBlendScents, mapScentRows } from '../blends.js';

const INTENSITIES = [
    { v: 3, t: 'Leggera' },
    { v: 4, t: 'Media' },
    { v: 5, t: 'Intensa' }
];

function escapeHtml(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Ripartisce un numero intero di gocce fra le essenze (metodo dei resti più grandi).
// Ogni essenza riceve almeno 1 goccia.
export function splitDrops(totalDrops, essences) {
    const list = (essences || []).filter(e => NOTE_ORDER.includes(e.note_type));
    if (list.length === 0) return [];
    const total = Math.max(totalDrops, list.length);
    const present = NOTE_ORDER.filter(nt => list.some(e => e.note_type === nt));
    const totRatio = present.reduce((s, nt) => s + NOTE_RATIOS[nt], 0);
    const shares = list.map(e => {
        const inNote = list.filter(x => x.note_type === e.note_type).length;
        return { ...e, exact: total * (NOTE_RATIOS[e.note_type] / totRatio) / inNote };
    });
    shares.forEach(s => { s.drops = Math.max(1, Math.floor(s.exact)); });
    let left = total - shares.reduce((a, s) => a + s.drops, 0);
    const byRemainder = [...shares].sort((a, b) => (b.exact - Math.floor(b.exact)) - (a.exact - Math.floor(a.exact)));
    for (let i = 0; left > 0; i = (i + 1) % byRemainder.length, left--) byRemainder[i].drops++;
    return NOTE_ORDER.flatMap(nt => shares.filter(s => s.note_type === nt));
}

export async function renderDiffuser(container) {
    container.innerHTML = '';
    const wrapper = document.createElement('div');
    wrapper.className = 'lab-wrapper diffuser-wrapper';

    const title = createTitle('Diffusore', 2);
    title.classList.add('page-title');
    wrapper.appendChild(title);

    const switcher = document.createElement('div');
    switcher.className = 'lab-mode-switch';
    switcher.innerHTML = `<button type="button" class="mode-btn" data-go="lab">🕯️ Candela</button><button type="button" class="mode-btn active">💧 Diffusore</button>`;
    switcher.querySelector('[data-go]').onclick = () => window.dispatchEvent(new CustomEvent('navigate', { detail: 'lab' }));
    wrapper.appendChild(switcher);

    const user = JSON.parse(localStorage.getItem('candle_user') || 'null');
    const userId = user?.id;

    const getJson = async (url) => { try { const r = await fetch(url); return r.ok ? await r.json() : []; } catch (e) { return []; } };
    const [essences, blends, familiesData] = await Promise.all([
        getJson(`/api/inventory?category=scent&user_id=${userId}`),
        getJson(`/api/blends?user_id=${userId}`),
        getJson('/api/families')
    ]);
    const familiesMap = {};
    (familiesData || []).forEach(f => { familiesMap[f.id] = f.name_it || ''; });

    let selected = [];          // [{ id, name, note_type }]
    let selectedBlendId = null;
    let waterMl = 250;
    let intensity = 4;

    const content = document.createElement('div');
    content.className = 'lab-content';
    wrapper.appendChild(content);

    const intro = document.createElement('p');
    intro.className = 'form-note';
    intro.style.textAlign = 'center';
    intro.textContent = 'Scegli un mix o le singole essenze: ti dico quante gocce mettere nell\'acqua. Versale sempre nell\'acqua, mai sul filtro di cotone.';
    content.appendChild(intro);

    // --- Mix esistente ---
    const mixGroup = document.createElement('div');
    mixGroup.className = 'input-group';
    mixGroup.innerHTML = '<label class="input-label">Parti da un mix</label>';
    const mixSelect = document.createElement('select');
    mixSelect.className = 'input-field';
    mixSelect.innerHTML = '<option value="">-- Nessun mix, scelgo io --</option>' +
        (blends || []).map(b => `<option value="${b.id}">${escapeHtml(b.name)}</option>`).join('');
    mixGroup.appendChild(mixSelect);
    content.appendChild(mixGroup);

    // --- Essenze ---
    const essH = document.createElement('h3');
    essH.className = 'lab-section-title';
    essH.textContent = 'Essenze';
    content.appendChild(essH);

    const essGrid = document.createElement('div');
    essGrid.className = 'diffuser-chips';
    content.appendChild(essGrid);

    // Prima le essenze per ambiente, poi le altre
    const sortedEssences = [...(essences || [])].sort((a, b) => {
        const ra = isCandleSafe(a) === false ? 0 : 1, rb = isCandleSafe(b) === false ? 0 : 1;
        return ra - rb || (a.name || '').localeCompare(b.name || '');
    });

    function renderChips() {
        essGrid.innerHTML = '';
        sortedEssences.forEach(e => {
            const nt = e.tech_data?.note_type || '';
            const isSel = selected.some(s => s.id === e.id);
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'diffuser-chip' + (isSel ? ' selected' : '') + (!nt ? ' disabled' : '');
            chip.innerHTML = `<span class="chip-name">${escapeHtml(e.name)}</span>
                <span class="chip-meta">${nt ? NOTE_LABELS[nt] : 'senza nota'}${e.family_id && familiesMap[e.family_id] ? ' · ' + escapeHtml(familiesMap[e.family_id]) : ''}</span>
                ${isCandleSafe(e) === false ? '' : useBadgeHtml(e)}`;
            chip.onclick = () => {
                if (!nt) { alert('Assegna prima la nota olfattiva a questa essenza dal magazzino.'); return; }
                if (isSel) selected = selected.filter(s => s.id !== e.id);
                else selected.push({ id: e.id, name: e.name, note_type: nt });
                selectedBlendId = null;
                mixSelect.value = '';
                update();
            };
            essGrid.appendChild(chip);
        });
    }

    mixSelect.onchange = async () => {
        const bId = mixSelect.value;
        if (!bId) { selectedBlendId = null; selected = []; update(); return; }
        const blend = (blends || []).find(b => b.id === bId);
        let rows = await loadBlendScents(bId);
        let list = rows && rows.length ? mapScentRows(rows, essences, familiesMap) : [];
        if (list.length === 0 && blend) {
            list = [['head', blend.head_scent_id], ['heart', blend.heart_scent_id], ['base', blend.base_scent_id]]
                .filter(([, id]) => id)
                .map(([nt, id]) => { const e = essences.find(x => x.id === id); return e ? { id, name: e.name, note_type: nt } : null; })
                .filter(Boolean);
        }
        selected = list.map(e => ({ id: e.id, name: e.name, note_type: e.note_type }));
        selectedBlendId = bId;
        update();
    };

    // --- Acqua e intensità ---
    const settings = document.createElement('div');
    settings.className = 'diffuser-settings';
    settings.innerHTML = `
        <div class="input-group">
            <label class="input-label">Acqua nel serbatoio (ml)</label>
            <input type="number" class="input-field" min="50" step="10" value="${waterMl}">
        </div>
        <div class="input-group">
            <label class="input-label">Intensità</label>
            <div class="intensity-row">${INTENSITIES.map(i => `<button type="button" class="mode-btn${i.v === intensity ? ' active' : ''}" data-v="${i.v}">${i.t}</button>`).join('')}</div>
        </div>`;
    content.appendChild(settings);
    const waterInput = settings.querySelector('input');
    waterInput.oninput = () => { waterMl = Math.max(0, parseInt(waterInput.value) || 0); update(); };
    settings.querySelectorAll('[data-v]').forEach(b => {
        b.onclick = () => {
            intensity = parseInt(b.dataset.v);
            settings.querySelectorAll('[data-v]').forEach(x => x.classList.toggle('active', x === b));
            update();
        };
    });

    // --- Risultato ---
    const result = document.createElement('div');
    result.className = 'lab-recipe diffuser-result';
    content.appendChild(result);

    const totalDropsFor = (ml, lvl) => Math.max(1, Math.round(lvl * ml / 250));

    function update() {
        renderChips();
        if (selected.length === 0 || waterMl <= 0) {
            result.innerHTML = '<p class="empty-text">Seleziona almeno un\'essenza.</p>';
            return;
        }
        const lines = splitDrops(totalDropsFor(waterMl, intensity), selected);
        const tot = lines.reduce((a, l) => a + l.drops, 0);
        const roomOnly = selected.every(s => isCandleSafe(essences.find(e => e.id === s.id)) === false);
        result.innerHTML = `
            <h3>💧 ${formatDrops(tot)} in ${waterMl} ml d'acqua</h3>
            <ul class="dose-list">${lines.map(l => `<li><span class="dose-note">${NOTE_LABELS[l.note_type]}</span> ${escapeHtml(l.name)}: <strong>${formatDrops(l.drops)}</strong></li>`).join('')}</ul>
            ${roomOnly ? '' : '<p class="form-note">Gli oli puri (non idrosolubili) galleggiano e intasano il filtro di cotone: usali solo in diffusori senza filtro.</p>'}`;

        const saveRow = document.createElement('div');
        saveRow.className = 'diffuser-save';
        saveRow.innerHTML = `<input type="text" class="input-field" placeholder="Nome ricetta (es. Focus mattina)">`;
        const saveBtn = createButton('Salva ricetta', 'bookmark_add', 'btn-primary');
        saveBtn.onclick = async () => {
            const name = saveRow.querySelector('input').value.trim() || selected.map(s => s.name).join(' + ');
            try {
                const res = await fetch('/api/recipes', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ user_id: userId, kind: 'diffuser', name, blend_id: selectedBlendId, scents: selected, base_ml: waterMl, level: intensity })
                });
                if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Errore di salvataggio');
                await loadRecipes();
            } catch (err) { alert('Impossibile salvare: ' + err.message); }
        };
        saveRow.appendChild(saveBtn);
        result.appendChild(saveRow);
    }

    // --- Ricette salvate ---
    const savedH = document.createElement('h3');
    savedH.className = 'lab-section-title';
    savedH.textContent = 'Le mie ricette';
    content.appendChild(savedH);
    const savedList = document.createElement('div');
    savedList.className = 'diffuser-recipes';
    content.appendChild(savedList);

    async function loadRecipes() {
        let recipes = [];
        let failed = false;
        try {
            const r = await fetch(`/api/recipes?user_id=${userId}&kind=diffuser`);
            if (r.ok) recipes = await r.json(); else failed = true;
        } catch (e) { failed = true; }
        savedList.innerHTML = '';
        if (failed) { savedList.innerHTML = '<p class="empty-text">Ricette non disponibili (manca la tabella nel database?).</p>'; return; }
        if (!recipes.length) { savedList.innerHTML = '<p class="empty-text">Nessuna ricetta salvata.</p>'; return; }
        recipes.forEach(rc => {
            const scents = Array.isArray(rc.scents) ? rc.scents : [];
            rc.water_ml = parseFloat(rc.base_ml) || 250;
            rc.intensity = parseFloat(rc.level) || 4;
            const lines = splitDrops(totalDropsFor(rc.water_ml, rc.intensity), scents);
            const card = document.createElement('div');
            card.className = 'essence-card fluid-essence-card diffuser-recipe-card';
            card.innerHTML = `
                <div class="essence-name">${escapeHtml(rc.name)}</div>
                <div class="essence-meta">${rc.water_ml} ml · ${(INTENSITIES.find(i => i.v === rc.intensity) || {}).t || ''}</div>
                <div class="essence-meta">${lines.map(l => `${escapeHtml(l.name)} ${l.drops}`).join(' · ')}</div>
                <div class="essence-stars">${[1,2,3,4,5].map(i => `<span class="essence-star${i <= (rc.rating || 0) ? ' filled' : ''}" data-r="${i}" style="cursor:pointer">★</span>`).join('')}</div>`;
            card.querySelectorAll('[data-r]').forEach(st => {
                st.onclick = async (ev) => {
                    ev.stopPropagation();
                    await fetch('/api/recipes', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: rc.id, rating: parseInt(st.dataset.r) }) });
                    loadRecipes();
                };
            });
            const actions = document.createElement('div');
            actions.className = 'essence-side-actions';
            actions.style.flexDirection = 'row';
            actions.style.justifyContent = 'center';
            const useBtn = document.createElement('button');
            useBtn.className = 'outline';
            useBtn.innerHTML = '<span class="material-symbols-outlined btn-icon" style="font-size:16px;">water_drop</span>Usa';
            useBtn.onclick = () => {
                selected = scents.map(s => ({ ...s }));
                selectedBlendId = rc.blend_id || null;
                mixSelect.value = rc.blend_id || '';
                waterMl = rc.water_ml; waterInput.value = waterMl;
                intensity = rc.intensity;
                settings.querySelectorAll('[data-v]').forEach(x => x.classList.toggle('active', parseInt(x.dataset.v) === intensity));
                update();
                result.scrollIntoView({ behavior: 'smooth', block: 'center' });
            };
            const delBtn = document.createElement('button');
            delBtn.className = 'outline-red';
            delBtn.innerHTML = '<span class="material-symbols-outlined btn-icon" style="font-size:16px;">delete</span>Elimina';
            delBtn.onclick = async () => {
                if (!confirm(`Eliminare la ricetta "${rc.name}"?`)) return;
                await fetch(`/api/recipes?id=${rc.id}`, { method: 'DELETE' });
                loadRecipes();
            };
            actions.appendChild(useBtn);
            actions.appendChild(delBtn);
            card.appendChild(actions);
            savedList.appendChild(card);
        });
    }

    update();
    await loadRecipes();
    container.appendChild(wrapper);
}
