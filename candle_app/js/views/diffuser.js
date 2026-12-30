// ===================================================
// DIFFUSER.JS - Miscele per umidificatore e diffusore a bastoncini
// Stessa piramide olfattiva delle candele (30/50/20), cambia la base:
//   umidificatore -> gocce in acqua (3/4/5 ogni 250 ml)
//   bastoncini    -> fragranza % del flacone + base (DPG, Augeo, alcol...)
// ===================================================
import { createButton, createTitle } from '../components.js?v=3';
import { NOTE_RATIOS, NOTE_ORDER, NOTE_LABELS, formatDrops, formatNum, dropsPerMlOf } from '../fragranza.js';
import { isCandleSafe, isHumidifierSafe, loadBlendSafetyMap, useBadgeHtml } from '../scent_use.js';
import { loadBlendScents, mapScentRows } from '../blends.js';

const KINDS = {
    diffuser: {
        label: '💧 Umidificatore',
        levels: [{ v: 3, t: 'Leggera' }, { v: 4, t: 'Media' }, { v: 5, t: 'Intensa' }],
        defaultLevel: 4, defaultMl: 250, mlLabel: 'Acqua nel serbatoio (ml)'
    },
    reed: {
        label: '🎋 Bastoncini',
        levels: [{ v: 15, t: 'Leggera 15%' }, { v: 20, t: 'Media 20%' }, { v: 25, t: 'Intensa 25%' }],
        defaultLevel: 20, defaultMl: 100, mlLabel: 'Capienza del flacone (ml)'
    }
};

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

// Ripartisce dei ml di fragranza per nota (per i bastoncini)
export function splitMl(totalMl, essences, scentsById = {}) {
    const list = (essences || []).filter(e => NOTE_ORDER.includes(e.note_type));
    const present = NOTE_ORDER.filter(nt => list.some(e => e.note_type === nt));
    const totRatio = present.reduce((s, nt) => s + NOTE_RATIOS[nt], 0);
    return NOTE_ORDER.flatMap(nt => list.filter(e => e.note_type === nt).map(e => {
        const inNote = list.filter(x => x.note_type === nt).length;
        const ml = totalMl * (NOTE_RATIOS[nt] / totRatio) / inNote;
        return { ...e, ml, drops: Math.max(1, Math.round(ml * dropsPerMlOf(scentsById[e.id]))) };
    }));
}

// Bastoncini consigliati: circa 6 ogni 100 ml (min 3, max 12)
export const reedsFor = (ml) => Math.max(3, Math.min(12, Math.round(ml / 100 * 6)));
const totalDropsFor = (ml, lvl) => Math.max(1, Math.round(lvl * ml / 250));

// Umidificatore (mondo Umidificatore) e bastoncini (mondo Candele) sono due pagine
export const renderReed = (container, param) => renderDiffuser(container, param, 'reed');

export async function renderDiffuser(container, param, fixedKind = 'diffuser') {
    const params = {};
    String(param || '').split(/[&;]/).forEach(p => { const [k, v] = p.split('='); if (k) params[k] = v || ''; });
    const wantedRecipe = params.recipe || null;

    container.innerHTML = '';
    const wrapper = document.createElement('div');
    wrapper.className = 'lab-wrapper diffuser-wrapper';

    const title = createTitle(fixedKind === 'reed' ? 'Diffusore a bastoncini' : 'Crea una miscela', 2);
    title.classList.add('page-title');
    wrapper.appendChild(title);

    const user = JSON.parse(localStorage.getItem('candle_user') || 'null');
    const userId = user?.id;

    const getJson = async (url) => { try { const r = await fetch(url); return r.ok ? await r.json() : []; } catch (e) { return []; } };
    const [essences, allBlends, familiesData, bases] = await Promise.all([
        getJson(`/api/inventory?category=scent&user_id=${userId}`),
        getJson(`/api/blends?user_id=${userId}`),
        getJson('/api/families'),
        getJson(`/api/inventory?category=diffuser_base&user_id=${userId}`)
    ]);
    const familiesMap = {};
    (familiesData || []).forEach(f => { familiesMap[f.id] = f.name_it || ''; });
    const scentsById = {};
    (essences || []).forEach(e => { scentsById[e.id] = e; });

    // Umidificatore: solo i mix fatti interamente di essenze idrosolubili
    let blends = allBlends || [];
    if (fixedKind === 'diffuser') {
        const safetyMap = await loadBlendSafetyMap(userId, blends);
        blends = blends.filter(b => safetyMap[b.id]?.humidifierSafe);
    }

    let kind = fixedKind;
    let selected = [];          // [{ id, name, note_type }]
    let selectedBlendId = null;
    let baseMl = KINDS[kind].defaultMl;
    let level = KINDS[kind].defaultLevel;
    let baseId = bases[0]?.id || '';

    // Nel mondo Candele: interruttore Candela / Bastoncini (stesse essenze liposolubili)
    function renderKindSwitch() {}

    const content = document.createElement('div');
    content.className = 'lab-content';
    wrapper.appendChild(content);

    const intro = document.createElement('p');
    intro.className = 'form-note';
    intro.style.textAlign = 'center';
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
    essH.textContent = '2 · Fragranza';
    content.appendChild(essH);

    const essGrid = document.createElement('div');
    essGrid.className = 'diffuser-chips';
    content.appendChild(essGrid);

    // Umidificatore: solo le idrosolubili, le altre non si mostrano.
    // Bastoncini: tutte, con in cima le liposolubili (le stesse delle candele).
    const suits = (e) => kind === 'reed' ? isCandleSafe(e) === true : isHumidifierSafe(e);
    const sortedEssences = () => (essences || []).filter(e => kind === 'reed' || suits(e)).sort((a, b) =>
        (suits(b) - suits(a)) || (a.name || '').localeCompare(b.name || ''));

    function renderChips() {
        essGrid.innerHTML = '';
        const list = sortedEssences();
        if (!list.length) essGrid.innerHTML = `<p class="empty-text">${kind === 'reed' ? 'Nessuna essenza in magazzino.' : 'Nessuna essenza idrosolubile in magazzino.'}</p>`;
        list.forEach(e => {
            const nt = e.tech_data?.note_type || '';
            const isSel = selected.some(s => s.id === e.id);
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'diffuser-chip' + (isSel ? ' selected' : '') + (!nt ? ' disabled' : '');
            chip.innerHTML = `<span class="chip-name">${escapeHtml(e.name)}</span>
                <span class="chip-meta">${nt ? NOTE_LABELS[nt] : 'senza nota'}${e.family_id && familiesMap[e.family_id] ? ' · ' + escapeHtml(familiesMap[e.family_id]) : ''}</span>
                ${suits(e) ? '' : useBadgeHtml(e)}`;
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
        const rows = await loadBlendScents(bId);
        let list = rows && rows.length ? mapScentRows(rows, essences, familiesMap) : [];
        if (list.length === 0 && blend) {
            list = [['head', blend.head_scent_id], ['heart', blend.heart_scent_id], ['base', blend.base_scent_id]]
                .filter(([, id]) => id)
                .map(([nt, id]) => { const e = scentsById[id]; return e ? { id, name: e.name, note_type: nt } : null; })
                .filter(Boolean);
        }
        selected = list.map(e => ({ id: e.id, name: e.name, note_type: e.note_type }));
        selectedBlendId = bId;
        update();
    };

    // --- Quantità, intensità, base ---
    const settings = document.createElement('div');
    settings.className = 'diffuser-settings';
    content.appendChild(settings);

    // Ordine come per la candela: prima il contenitore (acqua o flacone), poi la fragranza
    const settingsH = document.createElement('h3');
    settingsH.className = 'lab-section-title';
    settingsH.textContent = fixedKind === 'reed' ? '1 · Flacone e base' : '1 · Acqua';
    content.insertBefore(settingsH, mixGroup);
    content.insertBefore(settings, mixGroup);
    content.insertBefore(essH, mixGroup); // "2 · Fragranza" sopra la scelta del mix

    function renderSettings() {
        const d = KINDS[kind];
        settings.innerHTML = `
            <div class="input-group">
                <label class="input-label">${d.mlLabel}</label>
                <input type="number" class="input-field" data-f="ml" min="10" step="10" value="${baseMl}">
            </div>
            <div class="input-group">
                <label class="input-label">Intensità</label>
                <div class="intensity-row">${d.levels.map(i => `<button type="button" class="mode-btn${i.v === level ? ' active' : ''}" data-v="${i.v}">${i.t}</button>`).join('')}</div>
            </div>
            ${kind === 'reed' ? `
            <div class="input-group" style="grid-column: 1 / -1">
                <label class="input-label">Base</label>
                ${bases.length ? `<select class="input-field" data-f="base">${bases.map(b => `<option value="${b.id}"${b.id === baseId ? ' selected' : ''}>${escapeHtml(b.name)} (${formatNum(b.quantity_g || 0)} ml)</option>`).join('')}</select>`
                : `<p class="form-note">Nessuna base in magazzino: aggiungila in Magazzino → Basi (es. DPG, Augeo o alcol).</p>`}
            </div>` : ''}`;
        const mlInput = settings.querySelector('[data-f="ml"]');
        mlInput.oninput = () => { baseMl = Math.max(0, parseFloat(mlInput.value) || 0); update(); };
        const baseSel = settings.querySelector('[data-f="base"]');
        if (baseSel) baseSel.onchange = () => { baseId = baseSel.value; update(); };
        settings.querySelectorAll('[data-v]').forEach(b => {
            b.onclick = () => {
                level = parseFloat(b.dataset.v);
                settings.querySelectorAll('[data-v]').forEach(x => x.classList.toggle('active', x === b));
                update();
            };
        });
    }

    function setKind(k, keepValues = false) {
        kind = k;
        if (!keepValues) { baseMl = KINDS[k].defaultMl; level = KINDS[k].defaultLevel; }
        intro.textContent = k === 'reed'
            ? 'Per i bastoncini servono essenze liposolubili (le stesse delle candele) sciolte in una base. Girali ogni 3–4 giorni per ravvivare il profumo.'
            : 'Scegli un mix o le singole essenze: ti dico quante gocce mettere nell\'acqua. Versale sempre nell\'acqua, mai sul filtro di cotone.';
        renderKindSwitch();
        renderSettings();
        update();
        loadRecipes();
    }

    // --- Risultato ---
    const result = document.createElement('div');
    result.className = 'lab-recipe diffuser-result';
    const resultH = document.createElement('h3');
    resultH.className = 'lab-section-title';
    resultH.textContent = '3 · Dosi';
    content.appendChild(resultH);
    content.appendChild(result);

    function resultHtml() {
        if (kind === 'diffuser') {
            const lines = splitDrops(totalDropsFor(baseMl, level), selected);
            const tot = lines.reduce((a, l) => a + l.drops, 0);
            return `
                <h3>💧 ${formatDrops(tot)} in ${formatNum(baseMl)} ml d'acqua</h3>
                <ul class="dose-list">${lines.map(l => `<li><span class="dose-note">${NOTE_LABELS[l.note_type]}</span> ${escapeHtml(l.name)}: <strong>${formatDrops(l.drops)}</strong></li>`).join('')}</ul>`;
        }
        // Bastoncini: fragranza = level% del flacone, il resto è base
        const fragMl = baseMl * level / 100;
        const baseNeed = baseMl - fragMl;
        const lines = splitMl(fragMl, selected, scentsById);
        const base = bases.find(b => b.id === baseId);
        const baseShort = base && (parseFloat(base.quantity_g) || 0) < baseNeed;
        const anyRoom = selected.some(s => isCandleSafe(scentsById[s.id]) === false);
        return `
            <h3>🎋 Flacone da ${formatNum(baseMl)} ml · ${level}% di fragranza</h3>
            <ul class="dose-list">
                ${lines.map(l => `<li><span class="dose-note">${NOTE_LABELS[l.note_type]}</span> ${escapeHtml(l.name)}: <strong>${formatNum(l.ml)} ml</strong>${l.ml < 2 ? ` <span class="dose-ml">(≈ ${formatDrops(l.drops)})</span>` : ''}</li>`).join('')}
                <li><span class="dose-note">Base</span> ${escapeHtml(base?.name || 'base')}: <strong>${formatNum(baseNeed)} ml</strong></li>
                <li><span class="dose-note">Bastoncini</span> <strong>${reedsFor(baseMl)}</strong> (più bastoncini = profumo più forte, ma finisce prima)</li>
            </ul>
            ${baseShort ? `<p class="form-note" style="color:var(--md-sys-color-error)">⚠️ Di ${escapeHtml(base.name)} ne restano ${formatNum(base.quantity_g || 0)} ml.</p>` : ''}
            ${anyRoom ? '<p class="form-note">Per i bastoncini vanno le essenze liposolubili, le stesse delle candele. Quelle idrosolubili sono già diluite e spesso non si legano con DPG o Augeo: se vuoi provarle, fai prima una prova in un bicchierino (1:1). Se resta limpido va bene, se si separa o intorbida no.</p>' : ''}`;
    }

    function update() {
        renderChips();
        if (selected.length === 0 || baseMl <= 0) {
            result.innerHTML = '<p class="empty-text">Seleziona almeno un\'essenza.</p>';
            return;
        }
        result.innerHTML = resultHtml();

        const saveRow = document.createElement('div');
        saveRow.className = 'diffuser-save';
        saveRow.innerHTML = `<input type="text" class="input-field" placeholder="Nome ricetta (es. Focus mattina)">`;
        const saveBtn = createButton('Salva ricetta', 'bookmark_add', 'btn-primary');
        saveBtn.onclick = async () => {
            const name = saveRow.querySelector('input').value.trim() || selected.map(s => s.name).join(' + ');
            try {
                const res = await fetch('/api/recipes', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        user_id: userId, kind, name, blend_id: selectedBlendId, scents: selected,
                        base_ml: baseMl, level, base_id: kind === 'reed' ? (baseId || null) : null
                    })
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

    function applyRecipe(rc) {
        const scents = Array.isArray(rc.scents) ? rc.scents : [];
        // Ricette vecchie con oli o essenze non classificate: non vanno nell'umidificatore
        const unsuitable = kind === 'diffuser' ? scents.filter(x => scentsById[x.id] && !isHumidifierSafe(scentsById[x.id])) : [];
        if (unsuitable.length) {
            alert(`Questa ricetta non va bene per l'umidificatore, perché queste essenze non risultano idrosolubili: ${unsuitable.map(x => x.name).join(', ')}.`);
            return;
        }
        selected = scents.map(x => ({ ...x }));
        selectedBlendId = rc.blend_id || null;
        mixSelect.value = rc.blend_id || '';
        baseMl = parseFloat(rc.base_ml) || KINDS[kind].defaultMl;
        level = parseFloat(rc.level) || KINDS[kind].defaultLevel;
        if (rc.base_id) baseId = rc.base_id;
        setKind(kind, true);
        if (result.isConnected) result.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    let loadedRecipes = [];
    let loadSeq = 0;
    async function loadRecipes() {
        const seq = ++loadSeq;
        let recipes = [];
        let failed = false;
        try {
            const r = await fetch(`/api/recipes?user_id=${userId}&kind=${kind}`);
            if (r.ok) recipes = await r.json(); else failed = true;
        } catch (e) { failed = true; }
        if (seq !== loadSeq) return;
        loadedRecipes = recipes;
        savedList.innerHTML = '';
        if (failed) { savedList.innerHTML = '<p class="empty-text">Ricette non disponibili (manca la tabella nel database?).</p>'; return; }
        if (!recipes.length) { savedList.innerHTML = '<p class="empty-text">Nessuna ricetta salvata.</p>'; return; }
        recipes.forEach(rc => {
            const scents = Array.isArray(rc.scents) ? rc.scents : [];
            const ml = parseFloat(rc.base_ml) || KINDS[rc.kind]?.defaultMl || 250;
            const lvl = parseFloat(rc.level) || KINDS[rc.kind]?.defaultLevel || 4;
            const lvlText = (KINDS[rc.kind]?.levels.find(i => i.v === lvl) || {}).t || `${lvl}`;
            const doses = rc.kind === 'reed'
                ? splitMl(ml * lvl / 100, scents, scentsById).map(l => `${escapeHtml(l.name)} ${formatNum(l.ml)} ml`).join(' · ')
                : splitDrops(totalDropsFor(ml, lvl), scents).map(l => `${escapeHtml(l.name)} ${l.drops}`).join(' · ');
            const card = document.createElement('div');
            card.className = 'essence-card fluid-essence-card diffuser-recipe-card';
            card.dataset.recipeId = rc.id;
            card.innerHTML = `
                <div class="essence-name">${escapeHtml(rc.name)}</div>
                <div class="essence-meta">${formatNum(ml)} ml · ${lvlText}</div>
                <div class="essence-meta">${doses}</div>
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
            useBtn.className = 'outline use-recipe-btn';
            useBtn.innerHTML = '<span class="material-symbols-outlined btn-icon" style="font-size:16px;">water_drop</span>Usa';
            useBtn.onclick = () => applyRecipe(rc);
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

    // Ricetta richiesta dalla home
    setKind(kind);
    if (wantedRecipe) {
        const all = await getJson(`/api/recipes?user_id=${userId}&kind=${kind}`);
        const wanted = all.find(r => String(r.id) === wantedRecipe);
        if (wanted) applyRecipe(wanted);
    }
    await loadRecipes();
    container.appendChild(wrapper);
}
