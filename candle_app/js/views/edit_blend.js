// ===================================================
// EDIT_BLEND.JS - Vista per modificare un mix/blend esistente
// ===================================================
import { createButton, createTitle } from '../components.js?v=3';
import { saveBlendScents, loadBlendScents, mapScentRows, selectionSummaryHtml, missingNotesWarning, notePickerHtml, assignScentNote, essencesWithoutNote, findDuplicateBlend } from '../blends.js';
import { isHumidifierSafe, useBadgeHtml } from '../scent_use.js';
import * as Store from '../store.js';

export async function renderEditBlend(container, blendId) {
    console.log('[VIEW] Rendering EditBlend...', blendId);
    container.innerHTML = '';

    const isCreating = !blendId;

    const wrapper = document.createElement('div');
    wrapper.className = 'lab-wrapper';

    const title = createTitle(isCreating ? 'Crea nuovo Mix' : 'Modifica Mix', 2);
    title.classList.add('page-title');
    wrapper.appendChild(title);

    const humidifierNote = document.createElement('p');
    humidifierNote.className = 'form-note';
    humidifierNote.style.textAlign = 'center';
    humidifierNote.textContent = '💧 Un mix con essenze per ambiente va nell\'umidificatore, non nella cera: 3–5 gocce totali per 250–300 ml d\'acqua, versate nell\'acqua e non sul filtro.';
    wrapper.appendChild(humidifierNote);

    // --- Current user ---
    const user = JSON.parse(localStorage.getItem('candle_user') || 'null');
    const userId = user?.id;
    
    if (!userId) {
        wrapper.innerHTML = '<p class="error-text">Devi essere loggato per creare/modificare un mix.</p>';
        container.appendChild(wrapper);
        return;
    }

    // --- Fetch blend data (if editing) ---
    let blend = null;
    if (!isCreating) {
        try {
            const res = await fetch(`/api/blends?id=${blendId}`);
            if (!res.ok) throw new Error('Mix non trovato');
            const data = await res.json();
            if (data && data.length > 0) blend = data[0];
            else throw new Error('Mix vuoto');
        } catch (error) {
            wrapper.innerHTML = '<p class="error-text">Mix non trovato.</p>';
            container.appendChild(wrapper);
            return;
        }
    }

    // --- Fetch essences, families, and pairings via API ---
    const fetchApi = async (url) => {
        try { const r = await fetch(url); return r.ok ? await r.json() : []; } 
        catch (e) { return []; }
    };

    const [essences, familiesData, pairings] = await Promise.all([
        fetchApi(`/api/inventory?category=scent&user_id=${userId}`),
        fetchApi('/api/families'),
        fetchApi('/api/pairings')
    ]);

    const familiesMap = {};
    (familiesData || []).forEach(f => { familiesMap[f.id] = f.name_it || f.name || ''; });

    // --- State ---
    let selectedEssences = [];
    let fragranceName = blend?.name || '';

    // Pre-populate selected essences from blend (only if editing)
    if (blend) {
        const loadEssenceById = (id, noteType) => {
            if (!id) return;
            const ess = essences.find(e => e.id === id);
            if (ess) {
                const famName = ess.family_id ? (familiesMap[ess.family_id] || '') : '';
                selectedEssences.push({
                    id: ess.id,
                    name: ess.name,
                    family_name: famName,
                    family_id: ess.family_id,
                    note_type: noteType
                });
            }
        };

        loadEssenceById(blend.head_scent_id, 'head');
        loadEssenceById(blend.heart_scent_id, 'heart');
        loadEssenceById(blend.base_scent_id, 'base');

        // Preferisci la tabella ponte (supporta più essenze per nota)
        const rows = await loadBlendScents(blend.id);
        if (rows.length > 0) {
            selectedEssences = mapScentRows(rows, essences, familiesMap);
        }
    }

    // Nel mondo Umidificatore si scelgono solo essenze idrosolubili. Se un mix da
    // modificare ne contiene altre, restano visibili con l'etichetta per poterle togliere.
    const humidifierOnly = Store.getMode() === 'diffuser';
    const initialIds = new Set(selectedEssences.map(e => e.id));
    const visibleEssences = essences.filter(e => !humidifierOnly || isHumidifierSafe(e) || initialIds.has(e.id));

    // --- Helpers ---
    const formatNoteType = (nt) => {
        if (nt === 'head') return 'Testa';
        if (nt === 'heart') return 'Cuore';
        if (nt === 'base') return 'Fondo';
        return nt;
    };

    const getCompatibleFamilies = () => {
        if (selectedEssences.length === 0) {
            return { all: true, harmony: new Set(), contrast: new Set() };
        }
        const selectedFamIds = selectedEssences.map(e => e.family_id).filter(Boolean);
        const harmony = new Set();
        const contrast = new Set();

        pairings.forEach(p => {
            if (selectedFamIds.includes(p.source_family_id)) {
                if (p.type === 'harmony') harmony.add(p.target_family_id);
                else if (p.type === 'contrast') contrast.add(p.target_family_id);
            }
            if (selectedFamIds.includes(p.target_family_id)) {
                if (p.type === 'harmony') harmony.add(p.source_family_id);
                else if (p.type === 'contrast') contrast.add(p.source_family_id);
            }
        });

        selectedFamIds.forEach(fid => {
            harmony.add(fid);
            contrast.add(fid);
        });

        return { all: false, harmony, contrast };
    };

    const computeFragranceFamily = () => {
        const famCounts = {};
        selectedEssences.forEach(e => {
            if (e.family_name) {
                famCounts[e.family_name] = (famCounts[e.family_name] || 0) + 1;
            }
        });
        let maxFam = '';
        let maxCount = 0;
        Object.entries(famCounts).forEach(([fam, cnt]) => {
            if (cnt > maxCount) { maxCount = cnt; maxFam = fam; }
        });
        return maxFam;
    };

    // --- Selection Summary ---
    const selectionSummary = document.createElement('div');
    selectionSummary.className = 'lab-selection-summary';
    wrapper.appendChild(selectionSummary);

    const updateSelectionSummary = () => {
        selectionSummary.innerHTML = selectionSummaryHtml(selectedEssences);
    };
    updateSelectionSummary();

    // --- Filter Bar ---
    const filterBar = document.createElement('div');
    filterBar.className = 'lab-filter-bar';

    const familyFilter = document.createElement('select');
    familyFilter.className = 'lab-filter-select';
    const famOpt0 = document.createElement('option');
    famOpt0.value = '';
    famOpt0.textContent = 'Tutte le famiglie';
    familyFilter.appendChild(famOpt0);
    const familyIds = Array.from(new Set(visibleEssences.map(e => e.family_id).filter(Boolean)));
    familyIds.forEach(fid => {
        const opt = document.createElement('option');
        opt.value = fid;
        opt.textContent = familiesMap[fid] || fid;
        familyFilter.appendChild(opt);
    });

    const noteFilter = document.createElement('select');
    noteFilter.className = 'lab-filter-select';
    const noteOpt0 = document.createElement('option');
    noteOpt0.value = '';
    noteOpt0.textContent = 'Tutte le note';
    noteFilter.appendChild(noteOpt0);
    ['head', 'heart', 'base'].forEach(nt => {
        const opt = document.createElement('option');
        opt.value = nt;
        opt.textContent = formatNoteType(nt);
        noteFilter.appendChild(opt);
    });

    filterBar.appendChild(familyFilter);
    filterBar.appendChild(noteFilter);
    wrapper.appendChild(filterBar);

    // --- Essence Grid ---
    const essGrid = document.createElement('div');
    essGrid.className = 'lab-grid';

    function updateUI() {
        updateSelectionSummary();
        buildEssenceCards();
        updateWarning();
    }

    function buildEssenceCards() {
        essGrid.innerHTML = '';
        const familyVal = familyFilter.value;
        const noteVal = noteFilter.value;
        const compatibility = getCompatibleFamilies();

        visibleEssences.forEach(e => {
            const noteType = e.tech_data?.note_type || '';
            const famId = e.family_id || '';
            const famName = famId ? (familiesMap[famId] || '') : '';

            if (familyVal && famId !== familyVal) return;
            if (noteVal && noteType !== noteVal) return;

            const isSel = selectedEssences.some(se => se.id === e.id);

            let familyStatus = 'compatible';
            if (!compatibility.all && famId) {
                if (compatibility.harmony.has(famId)) {
                    familyStatus = 'harmony';
                } else if (compatibility.contrast.has(famId)) {
                    familyStatus = 'contrast';
                } else if (selectedEssences.length > 0) {
                    familyStatus = 'incompatible';
                }
            }

            const isDisabled = familyStatus === 'incompatible';

            const card = document.createElement('div');
            let cardClass = 'lab-select-card';
            if (isSel) cardClass += ' selected';
            if (isDisabled) cardClass += ' disabled';
            if (!isDisabled && familyStatus === 'harmony') cardClass += ' harmony';
            if (!isDisabled && familyStatus === 'contrast') cardClass += ' contrast';
            card.className = cardClass;

            const noteBadge = noteType ? `<span class="note-badge note-${noteType}">${formatNoteType(noteType)}</span>` : '';
            const familyBadge = familyStatus !== 'compatible' && !isSel ?
                `<span class="family-badge family-${familyStatus}">${familyStatus === 'harmony' ? '♥ armonia' : familyStatus === 'contrast' ? '⚡ contrasto' : ''}</span>` : '';

            card.innerHTML = `
                <div class="lab-card-name">${e.name}</div>
                <div class="lab-card-meta">${famName ? 'Famiglia: ' + famName : ''}</div>
                <div class="lab-card-badges">${noteBadge}${familyBadge}${humidifierOnly && !isHumidifierSafe(e) ? useBadgeHtml(e) : ''}</div>
                ${!noteType && !isDisabled ? notePickerHtml(e) : ''}
            `;

            // Essenza senza nota: la si assegna dalla carta, poi viene selezionata
            card.querySelectorAll('.note-pick-btn').forEach(b => {
                b.onclick = async (ev) => {
                    ev.stopPropagation();
                    try {
                        await assignScentNote(e, b.dataset.note);
                    } catch (err) {
                        alert(err.message);
                        return;
                    }
                    selectedEssences = selectedEssences.filter(se => se.id !== e.id);
                    selectedEssences.push({ id: e.id, name: e.name, family_name: famName, family_id: famId, note_type: b.dataset.note });
                    updateUI();
                };
            });

            card.onclick = () => {
                if (isDisabled || !noteType) return;
                if (isSel) {
                    selectedEssences = selectedEssences.filter(se => se.id !== e.id);
                } else {
                    selectedEssences.push({
                        id: e.id,
                        name: e.name,
                        family_name: famName,
                        family_id: famId,
                        note_type: noteType
                    });
                }
                updateUI();
            };
            essGrid.appendChild(card);
        });
    }

    familyFilter.onchange = () => buildEssenceCards();
    noteFilter.onchange = () => buildEssenceCards();

    wrapper.appendChild(essGrid);
    buildEssenceCards();

    // --- Warning ---
    const warningDiv = document.createElement('div');
    warningDiv.className = 'lab-warning';
    wrapper.appendChild(warningDiv);

    const updateWarning = () => {
        const msg = missingNotesWarning(selectedEssences);
        warningDiv.innerHTML = msg ? `<p>${msg}</p>` : '';
        warningDiv.style.display = msg ? 'block' : 'none';
    };
    updateWarning();

    // --- Name Input ---
    const nameGrp = document.createElement('div');
    nameGrp.className = 'input-group';
    nameGrp.innerHTML = `<label class="input-label">Nome del mix</label><input class="input-field" type="text" placeholder="Nome del mix">`;
    const nameInput = nameGrp.querySelector('input');
    nameInput.value = fragranceName;
    nameInput.oninput = (e) => { fragranceName = e.target.value; };
    wrapper.appendChild(nameGrp);

    // --- Buttons ---
    const btns = document.createElement('div');
    btns.className = 'btn-container';

    const backBtn = createButton('Annulla', 'arrow_back', 'outline');
    backBtn.onclick = () => {
        window.dispatchEvent(new CustomEvent('navigate', { detail: 'inventory' }));
    };
    btns.appendChild(backBtn);

    const saveBtn = createButton(isCreating ? 'Crea Mix' : 'Salva modifiche', 'save', 'primary lg');
    saveBtn.onclick = async () => {
        if (selectedEssences.length === 0) {
            alert('Seleziona almeno un\'essenza.');
            return;
        }
        const noNote = essencesWithoutNote(selectedEssences);
        if (noNote.length > 0) {
            alert(`Assegna la nota olfattiva a: ${noNote.map(e => e.name).join(', ')}. Senza nota l'essenza non può entrare nel mix.`);
            return;
        }

        const duplicate = await findDuplicateBlend(userId, selectedEssences, isCreating ? null : blendId);
        if (duplicate) {
            alert(`Questo mix esiste già (${duplicate.name}). Creane un altro.`);
            return;
        }

        const headEssences = selectedEssences.filter(e => e.note_type === 'head');
        const heartEss = selectedEssences.find(e => e.note_type === 'heart');
        const baseEss = selectedEssences.find(e => e.note_type === 'base');

        const resultingFamily = computeFragranceFamily();
        const resultingFamilyId = Object.entries(familiesMap).find(([id, name]) => name === resultingFamily)?.[0] || null;

        const blendData = {
            name: fragranceName || 'Mix senza nome',
            head_scent_id: headEssences[0]?.id || null,
            heart_scent_id: heartEss?.id || null,
            base_scent_id: baseEss?.id || null,
            resulting_family_id: resultingFamilyId,
            user_id: userId
        };

        let savedBlendId = blendId;
        try {
            const method = isCreating ? 'POST' : 'PUT';
            const payload = isCreating ? blendData : { id: blendId, ...blendData };
            
            const res = await fetch('/api/blends', {
                method: method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (!res.ok) throw new Error('Errore durante il salvataggio del database');
            
            const resultData = await res.json();
            if (isCreating) savedBlendId = resultData.id;

            // Salva la tabella ponte
            await saveBlendScents(savedBlendId, selectedEssences);
            
            alert(isCreating ? 'Mix creato con successo!' : 'Mix aggiornato con successo!');
            Store.setInventoryTab('Fragranze');
            window.dispatchEvent(new CustomEvent('navigate', { detail: 'inventory' }));

        } catch (error) {
            alert('Errore nel salvataggio: ' + error.message);
        }
    };
    btns.appendChild(saveBtn);

    wrapper.appendChild(btns);
    container.appendChild(wrapper);
}