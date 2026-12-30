// ===================================================
// ADD_ESSENCE.JS - Aggiungi elemento al magazzino
// ===================================================

import { createButton, createInput, createTitle } from '../components.js?v=3';
import { buildImageRef, buildImageUrl, getImageUrlFromRecord, uploadImageToCloudinary, deleteImageFromCloudinary, deleteImageByPublicId } from '../image.js?v=5';
import { WAX_PRESETS, SCENT_PRESETS, findWaxPreset, findScentPreset } from '../presets.js';
import { DEFAULT_DENSITY, DEFAULT_DROPS_PER_ML, gramsToMl, mlToGrams } from '../fragranza.js';
import * as Store from '../store.js';
import { SCENT_USES, USE_UNKNOWN_LABEL } from '../scent_use.js';

export async function renderAddEssence(container, categoryParam) {
    console.log('[VIEW] Rendering Add Essence, categoryParam:', categoryParam);
    try {
        container.innerHTML = '';
        const wrapper = document.createElement('div');
        wrapper.className = 'register-wrapper';

        let rawCategory = categoryParam || 'Essenze';
        let editId = null;
        if (rawCategory.includes('&')) {
            const parts = rawCategory.split('&');
            rawCategory = parts[0] || 'Essenze';
            parts.slice(1).forEach(p => {
                const [k, v] = p.split('=');
                if (k === 'id' && v) editId = v;
            });
        }

        const category = rawCategory.trim();
        const catLower = category.toLowerCase();
        const isEssence = catLower === 'essenze';
        const isStick = catLower === 'bastoncini';
        const isBase = catLower === 'basi';
        const dbCategory = catLower === 'cere' ? 'wax' : catLower === 'stampi' ? 'mold' : isStick ? 'diffuser_stick' : isBase ? 'diffuser_base' : 'scent';

        const isEdit = Boolean(editId);
        const itemWord = isEssence ? "essenza" : isStick ? 'bastoncini' : isBase ? 'base' : (category === 'Stampi' ? 'stampo' : 'cera');
        const titleText = isEdit
            ? `Modifica ${itemWord}`
            : isEssence
                ? "Aggiungi un'essenza"
                : isStick ? 'Aggiungi bastoncini di cotone'
                : isBase ? 'Aggiungi una base per diffusori'
                : `Aggiungi ${category === 'Stampi' ? 'uno stampo' : 'una cera'}`;
        const title = createTitle(titleText, 2);
        title.classList.add('register-title');
        wrapper.appendChild(title);

        const nameInput = createInput('Nome', 'text', 'add-name', 'Inserisci il nome');
        wrapper.appendChild(nameInput);
        const nameField = nameInput.querySelector('.input-field');

        const presetList = dbCategory === 'wax' ? WAX_PRESETS : dbCategory === 'scent' ? SCENT_PRESETS : [];
        if (presetList.length > 0 && nameField) {
            const datalistId = 'preset-suggestions';
            const datalist = document.createElement('datalist');
            datalist.id = datalistId;
            presetList.forEach(p => {
                const opt = document.createElement('option');
                opt.value = p.name;
                datalist.appendChild(opt);
            });
            wrapper.appendChild(datalist);
            nameField.setAttribute('list', datalistId);
            const presetHint = document.createElement('p');
            presetHint.className = 'form-note';
            presetHint.textContent = dbCategory === 'wax'
                ? 'Scegli un tipo di cera dai suggerimenti per compilare in automatico i dati tecnici (modificabili).'
                : 'Scegli un\'essenza dai suggerimenti per compilare in automatico famiglia e nota (modificabili).';
            nameInput.appendChild(presetHint);
        }

        let noteTypeSelect = null;
        if (rawCategory.trim().toLowerCase() === 'essenze') {
            const noteGroup = document.createElement('div');
            noteGroup.className = 'input-group';
            const noteLabel = document.createElement('label');
            noteLabel.className = 'input-label';
            noteLabel.textContent = 'Nota olfattiva';
            noteGroup.appendChild(noteLabel);

            noteTypeSelect = document.createElement('select');
            noteTypeSelect.className = 'input-field';
            noteTypeSelect.id = 'add-note-type';
            [
                { v: '', t: 'Seleziona nota' },
                { v: 'head', t: 'Di testa' },
                { v: 'heart', t: 'Di cuore' },
                { v: 'base', t: 'Di fondo' }
            ].forEach(o => {
                const opt = document.createElement('option');
                opt.value = o.v;
                opt.textContent = o.t;
                noteTypeSelect.appendChild(opt);
            });
            noteGroup.appendChild(noteTypeSelect);
            wrapper.appendChild(noteGroup);
        }

        // --- USO: candele o solo ambiente/umidificatore (Solo Essenze) ---
        let useSelect = null;
        if (isEssence) {
            const useGroup = document.createElement('div');
            useGroup.className = 'input-group';
            const useLabel = document.createElement('label');
            useLabel.className = 'input-label';
            useLabel.textContent = 'Tipo di essenza';
            useGroup.appendChild(useLabel);

            useSelect = document.createElement('select');
            useSelect.className = 'input-field';
            useSelect.id = 'add-use-type';
            const opt0 = document.createElement('option');
            opt0.value = '';
            opt0.textContent = `${USE_UNKNOWN_LABEL}`;
            useSelect.appendChild(opt0);
            Object.entries(SCENT_USES).forEach(([v, u]) => {
                const opt = document.createElement('option');
                opt.value = v;
                opt.textContent = `${u.candle ? '🕯️' : '💧'} ${u.label}`;
                useSelect.appendChild(opt);
            });
            useGroup.appendChild(useSelect);
            // Nuova essenza dal mondo diffusore: di solito è per ambiente
            if (!isEdit && Store.getMode() === 'diffuser') useSelect.value = 'room';

            const useNote = document.createElement('p');
            useNote.className = 'form-note';
            useNote.textContent = 'Le essenze "idrosolubili", "per ambiente", "per vaschette dei termosifoni" o "per umidificatori" non si legano alla cera: vanno solo in diffusori e umidificatori. Se l\'etichetta non è chiara: 2-3 gocce in un cucchiaino d\'olio di semi; se si mescola limpida è liposolubile (ok per candele), se si separa o intorbida è idrosolubile.';
            useGroup.appendChild(useNote);
            wrapper.appendChild(useGroup);
        }

        let familySelect = null;
        if (isEssence) {
            const famRes = await fetch('/api/families');
            const families = await famRes.json();

            const famGroup = document.createElement('div');
            famGroup.className = 'input-group';
            const famLabel = document.createElement('label');
            famLabel.className = 'input-label';
            famLabel.textContent = 'Famiglia olfattiva';
            famGroup.appendChild(famLabel);

            familySelect = document.createElement('select');
            familySelect.className = 'input-field';
            familySelect.id = 'add-family';
            const opt0 = document.createElement('option');
            opt0.value = '';
            opt0.textContent = 'Seleziona famiglia';
            familySelect.appendChild(opt0);
            (families || []).forEach(f => {
                const opt = document.createElement('option');
                opt.value = f.id;
                opt.textContent = f.name_it || f.id;
                familySelect.appendChild(opt);
            });
            famGroup.appendChild(familySelect);
            wrapper.appendChild(famGroup);

            const infoNote = document.createElement('p');
            infoNote.className = 'form-note';
            infoNote.textContent = 'La famiglia della essenza è determinata dalla nota olfattiva che dona al prodotto.';
            wrapper.appendChild(infoNote);
        }

        // --- NUOVO CAMPO CAPACITÀ ORIGINALE (Solo Essenze) ---
        let initialQtyInput = null;
        if (isEssence) {
            initialQtyInput = createInput('Capacità boccetta originale (ml)', 'number', 'add-initial-qty', 'es. 10');
            wrapper.appendChild(initialQtyInput);
        }

        // Campo quantità attuale (Etichetta dinamica)
        // Le essenze si inseriscono in ml (come sulle boccette); il sistema le salva in grammi tramite la densità
        const qtyLabel = isEssence ? 'Quantità attuale (ml)' : isStick ? 'Bastoncini di ricambio (pezzi)' : isBase ? 'Quantità (ml)' : 'Quantità (g)';
        const qtyPlaceholder = isEssence ? 'Quantità in ml' : isStick ? 'es. 5' : isBase ? 'es. 500' : category === 'Stampi' ? 'Capacità in grammi' : 'Quantità in grammi';
        const qtyInput = createInput(qtyLabel, 'number', 'add-qty', qtyPlaceholder);
        wrapper.appendChild(qtyInput);

        // --- BASTONCINI: ogni quanto cambiarli e ultimo cambio ---
        let stickEveryField = null;
        let stickLastField = null;
        if (isStick) {
            const everyGrp = createInput('Cambiarlo ogni (giorni)', 'number', 'add-stick-every', 'es. 14');
            stickEveryField = everyGrp.querySelector('.input-field');
            stickEveryField.value = '14';
            wrapper.appendChild(everyGrp);
            const lastGrp = createInput('Ultimo cambio', 'date', 'add-stick-last', '');
            stickLastField = lastGrp.querySelector('.input-field');
            wrapper.appendChild(lastGrp);
            const stickNote = document.createElement('p');
            stickNote.className = 'form-note';
            stickNote.textContent = 'Quando il vapore cala o il cotone ingiallisce è ora di cambiarlo. Dal magazzino, con "Cambiato", scali un pezzo e segni la data in un tocco.';
            wrapper.appendChild(stickNote);
        }
        if (isBase) {
            const baseNote = document.createElement('p');
            baseNote.className = 'form-note';
            baseNote.textContent = 'Basi tipiche per diffusori a bastoncini: DPG (dipropilenglicole), Augeo, oppure alcol con un po\' d\'acqua. Gli oli vegetali non vanno bene: non salgono nei bastoncini.';
            wrapper.appendChild(baseNote);
        }

        // --- DENSITÀ E CONTAGOCCE (Solo Essenze) ---
        // Servono a convertire ml in grammi e a dire all'utente quante gocce usare.
        let densityField = null;
        let dropsField = null;
        if (isEssence) {
            const densityGrp = createInput('Densità (g/ml, opzionale)', 'number', 'add-density', `se vuoto: ${String(DEFAULT_DENSITY).replace('.', ',')}`);
            densityField = densityGrp.querySelector('.input-field');
            densityField.setAttribute('step', '0.01');
            wrapper.appendChild(densityGrp);

            const dropsGrp = createInput('Gocce per ml del contagocce (opzionale)', 'number', 'add-drops', `se vuoto: ${DEFAULT_DROPS_PER_ML}`);
            dropsField = dropsGrp.querySelector('.input-field');
            dropsField.setAttribute('step', '1');
            wrapper.appendChild(dropsGrp);

            const dropsNote = document.createElement('p');
            dropsNote.className = 'form-note';
            dropsNote.textContent = `Se non indicati si usano ${String(DEFAULT_DENSITY).replace('.', ',')} g/ml e ${DEFAULT_DROPS_PER_ML} gocce per ml, valori tipici di oli essenziali e fragranze. Per tarare il contagocce: contare le gocce che riempiono 1 ml.`;
            wrapper.appendChild(dropsNote);
        }

        // --- LOGICA DI AUTOCOMPILAZIONE ---
        if (isEssence && !isEdit) {
            const initField = initialQtyInput.querySelector('.input-field');
            const qtyField = qtyInput.querySelector('.input-field');
            
            let userModifiedQty = false;
            // Se l'utente tocca la quantità attuale a mano, fermiamo l'autocompilazione
            qtyField.addEventListener('input', () => { userModifiedQty = true; });
            
            initField.addEventListener('input', () => {
                if (!userModifiedQty) {
                    qtyField.value = initField.value;
                }
            });
        }

        let waxFields = null;
        if (dbCategory === 'wax') {
            const makeNum = (label, id, placeholder, step) => {
                const grp = createInput(label, 'number', id, placeholder);
                const f = grp.querySelector('.input-field');
                if (step) f.setAttribute('step', step);
                wrapper.appendChild(grp);
                return f;
            };
            const cf = makeNum('Coefficiente di conversione', 'add-cf', 'es. 0.90 (densità rispetto all\'acqua)', '0.01');
            const mt = makeNum('Temperatura di fusione (°C)', 'add-melt', 'es. 52', '1');
            const pt = makeNum('Temperatura di versata (°C)', 'add-pour', 'es. 62', '1');
            const mf = makeNum('Carico max fragranza (%)', 'add-maxfrag', 'es. 10', '0.5');
            waxFields = { conversion_factor: cf, melt_temp: mt, pour_temp: pt, max_fragrance: mf };
        }

        let selectedImageFile = null;
        let existingImageRef = null;
        let existingTechData = null;
        let imgPreview = null;

        const imgGroup = document.createElement('div');
        imgGroup.className = 'input-group';
        const imgLabel = document.createElement('label');
        imgLabel.className = 'input-label';
        imgLabel.textContent = `Foto ${itemWord} (opzionale)`;
        imgGroup.appendChild(imgLabel);

        const imgInput = document.createElement('input');
        imgInput.type = 'file';
        imgInput.accept = 'image/*';
        imgInput.capture = 'environment';
        imgInput.className = 'input-field';
        imgGroup.appendChild(imgInput);

        imgPreview = document.createElement('img');
        imgPreview.style = 'max-width: 160px; max-height: 160px; margin-top: 10px; border-radius: 12px; display: none;';
        imgGroup.appendChild(imgPreview);

        imgInput.onchange = (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            selectedImageFile = file;
            imgPreview.src = URL.createObjectURL(file);
            imgPreview.style.display = 'block';
        };

        wrapper.appendChild(imgGroup);

        // --- MARCA (Solo Essenze): chi produce l'olio, distinta da chi lo vende ---
        let brandField = null;
        if (isEssence) {
            const brandGrp = createInput('Marca', 'text', 'add-brand', 'Chi lo produce');
            brandField = brandGrp.querySelector('.input-field');
            wrapper.appendChild(brandGrp);
        }

        const supplierInput = createInput('Venditore / Fornitore', 'text', 'add-supplier', isEssence ? 'es. Amazon' : 'Nome fornitore');
        wrapper.appendChild(supplierInput);

        if (nameField && (dbCategory === 'wax' || dbCategory === 'scent')) {
            const applyPreset = () => {
                const val = nameField.value;
                if (dbCategory === 'wax' && waxFields) {
                    const preset = findWaxPreset(val);
                    if (!preset) return;
                    const td = preset.tech_data || {};
                    if (td.conversion_factor != null) waxFields.conversion_factor.value = td.conversion_factor;
                    if (td.melt_temp != null) waxFields.melt_temp.value = td.melt_temp;
                    if (td.pour_temp != null) waxFields.pour_temp.value = td.pour_temp;
                    if (td.max_fragrance != null) waxFields.max_fragrance.value = td.max_fragrance;
                } else if (dbCategory === 'scent') {
                    const preset = findScentPreset(val);
                    if (!preset) return;
                    if (noteTypeSelect && preset.note) noteTypeSelect.value = preset.note;
                    if (densityField && preset.density) densityField.value = preset.density;
                    if (familySelect && preset.family_id) {
                        const hasOption = Array.from(familySelect.options).some(o => o.value === preset.family_id);
                        if (hasOption) familySelect.value = preset.family_id;
                    }
                }
            };
            nameField.addEventListener('change', applyPreset);
            nameField.addEventListener('input', applyPreset);
        }

        if (isEdit) {
            let existing = null;
            let existingError = null;

            try {
                const exRes = await fetch(`/api/inventory?id=${editId}`);
                if (!exRes.ok) throw new Error('Errore durante il recupero dei dati');
                const exData = await exRes.json();
                existing = exData.length > 0 ? exData[0] : null;
            } catch (e) {
                existingError = e;
            }

            if (!existingError && existing) {
                if (existing.category === dbCategory) {
                    nameInput.querySelector('.input-field').value = existing.name || '';
                    // Per le essenze il dato salvato è in grammi: si mostra in ml
                    const toShown = (g) => isEssence ? Math.round(gramsToMl(g, existing) * 10) / 10 : g;
                    qtyInput.querySelector('.input-field').value = existing.quantity_g != null ? toShown(existing.quantity_g) : '';
                    if (densityField && existing.tech_data?.density) densityField.value = existing.tech_data.density;
                    if (dropsField && existing.tech_data?.drops_per_ml) dropsField.value = existing.tech_data.drops_per_ml;
                    supplierInput.querySelector('.input-field').value = existing.supplier || '';
                    if (brandField) brandField.value = existing.tech_data?.brand || '';
                    
                    if (familySelect && existing.family_id) {
                        familySelect.value = existing.family_id;
                    }
                    if (noteTypeSelect && existing.tech_data?.note_type) {
                        noteTypeSelect.value = existing.tech_data.note_type;
                    }
                    
                    // --- CARICAMENTO CAPACITÀ ORIGINALE (Edit Mode) ---
                    if (useSelect && existing.tech_data?.use_type) useSelect.value = existing.tech_data.use_type;
                    if (stickEveryField && existing.tech_data?.change_every_days) stickEveryField.value = existing.tech_data.change_every_days;
                    if (stickLastField && existing.tech_data?.last_changed) stickLastField.value = existing.tech_data.last_changed;
                    if (isEssence && initialQtyInput && existing.tech_data?.initial_quantity) {
                        initialQtyInput.querySelector('.input-field').value = toShown(existing.tech_data.initial_quantity);
                    }

                    if (waxFields && existing.tech_data) {
                        const td = existing.tech_data;
                        if (td.conversion_factor != null) waxFields.conversion_factor.value = td.conversion_factor;
                        if (td.melt_temp != null) waxFields.melt_temp.value = td.melt_temp;
                        if (td.pour_temp != null) waxFields.pour_temp.value = td.pour_temp;
                        if (td.max_fragrance != null) waxFields.max_fragrance.value = td.max_fragrance;
                    }

                    existingImageRef = existing.image_ref || existing.image_url || null;
                    existingTechData = existing.tech_data || null;
                    const existingUrl = getImageUrlFromRecord(existing);
                    if (existingUrl && imgPreview) {
                        imgPreview.src = existingUrl;
                        imgPreview.style.display = 'block';
                    }
                } else {
                    console.warn('[ADD_ESSENCE] editId category mismatch', { expected: dbCategory, actual: existing.category });
                }
            }
        }

        const btn = createButton('Salva', 'save', 'btn-primary');
        btn.style.flex = '1';
        btn.onclick = async () => {
            const user = JSON.parse(localStorage.getItem('candle_user') || 'null');
            const userId = user?.id;
            if (!userId) { alert('Devi essere loggato!'); return; }

            const name = nameInput.querySelector('.input-field')?.value?.trim();
            if (!name) { alert('Inserisci un nome!'); return; }
            // Senza nota l'essenza non si può dosare nella piramide olfattiva
            if (noteTypeSelect && !noteTypeSelect.value) { alert('Scegli la nota olfattiva (testa, cuore o fondo)!'); return; }
            const quantity_g = parseFloat(qtyInput.querySelector('.input-field')?.value) || null;
            const supplier = supplierInput.querySelector('.input-field')?.value?.trim() || null;
            const family_id = familySelect?.value || null;

            const record = { user_id: userId, name, category: dbCategory, quantity_g, supplier };
            if (family_id) record.family_id = family_id;

            if (selectedImageFile) {
                const existingDeleteToken = existingTechData?.cloudinary_delete_token;
                const existingPublicId = existingTechData?.cloudinary_public_id;

                if (existingDeleteToken) {
                    try { await deleteImageFromCloudinary(existingDeleteToken); } 
                    catch (deleteErr) { console.warn('Failed to delete previous image', deleteErr); }
                } else {
                    const previousPublicId = existingPublicId || existingImageRef;
                    if (previousPublicId) {
                        try { await deleteImageByPublicId(previousPublicId); } 
                        catch (deleteErr) { console.warn('Failed to delete previous image via public_id', deleteErr); }
                    }
                }

                try {
                    const { imageRef, cloudinaryPublicId, deleteToken, version } = await uploadImageToCloudinary(selectedImageFile, dbCategory, name);
                    existingImageRef = imageRef;
                    existingTechData = existingTechData || {};
                    if (cloudinaryPublicId) existingTechData.cloudinary_public_id = cloudinaryPublicId;
                    if (deleteToken) existingTechData.cloudinary_delete_token = deleteToken;
                    if (version) existingTechData.cloudinary_version = version;
                } catch (uploadError) {
                    alert(`Upload immagine fallito: ${uploadError?.message || uploadError}`);
                    return;
                }
            }
            
            if (noteTypeSelect) {
                const nt = noteTypeSelect.value || '';
                existingTechData = existingTechData || {};
                if (nt) existingTechData.note_type = nt;
                else delete existingTechData.note_type;
            }

            // --- DENSITÀ, CONTAGOCCE E CONVERSIONE ml → g (Solo Essenze) ---
            if (isEssence) {
                existingTechData = existingTechData || {};
                const setOptional = (key, field) => {
                    const num = parseFloat(field?.value);
                    if (num > 0) existingTechData[key] = num;
                    else delete existingTechData[key];
                };
                if (useSelect && useSelect.value) existingTechData.use_type = useSelect.value;
                else delete existingTechData.use_type;
                const brand = brandField.value.trim();
                if (brand) existingTechData.brand = brand;
                else delete existingTechData.brand;
                setOptional('density', densityField);
                setOptional('drops_per_ml', dropsField);

                const toGrams = (ml) => Math.round(mlToGrams(ml, { tech_data: existingTechData }) * 100) / 100;
                const qtyMl = parseFloat(qtyInput.querySelector('.input-field')?.value);
                record.quantity_g = !isNaN(qtyMl) ? toGrams(qtyMl) : null;

                // --- SALVATAGGIO CAPACITÀ ORIGINALE ---
                const initVal = parseFloat(initialQtyInput?.querySelector('.input-field')?.value);
                if (!isNaN(initVal) && initVal > 0) {
                    existingTechData.initial_quantity = toGrams(initVal);
                } else {
                    delete existingTechData.initial_quantity;
                }
            }

            if (isStick) {
                existingTechData = existingTechData || {};
                const every = parseInt(stickEveryField.value);
                if (every > 0) existingTechData.change_every_days = every; else delete existingTechData.change_every_days;
                if (stickLastField.value) existingTechData.last_changed = stickLastField.value; else delete existingTechData.last_changed;
                record.quantity_g = parseInt(qtyInput.querySelector('.input-field')?.value) || 0;
            }

            if (waxFields) {
                existingTechData = existingTechData || {};
                const setNum = (key, field) => {
                    const raw = field.value;
                    if (raw === '' || raw == null) { delete existingTechData[key]; return; }
                    const num = parseFloat(raw);
                    if (Number.isNaN(num)) delete existingTechData[key];
                    else existingTechData[key] = num;
                };
                setNum('conversion_factor', waxFields.conversion_factor);
                setNum('melt_temp', waxFields.melt_temp);
                setNum('pour_temp', waxFields.pour_temp);
                setNum('max_fragrance', waxFields.max_fragrance);
            }

            if (existingImageRef) record.image_ref = existingImageRef;
            if (existingTechData && Object.keys(existingTechData).length > 0) record.tech_data = existingTechData;

            let error = null;

            try {
                const method = (isEdit && editId) ? 'PUT' : 'POST';
                const payload = (isEdit && editId) ? { id: editId, ...record } : record;
                
                const res = await fetch('/api/inventory', {
                    method: method,
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                
                if (!res.ok) {
                    const errData = await res.json();
                    throw new Error(errData.error || 'Errore di salvataggio nel database');
                }
            } catch (e) {
                error = { message: e.message };
            }

            if (error) {
                alert('Errore: ' + error.message);
            } else {
                const tabByCategory = { wax: 'Cere', mold: 'Stampi', scent: 'Essenze', diffuser_stick: 'Bastoncini', diffuser_base: 'Basi' };
                Store.setInventoryTab(tabByCategory[dbCategory] || 'Cere');
                window.dispatchEvent(new CustomEvent('navigate', { detail: 'inventory' }));
            }
        };

        const cancelBtn = createButton('Annulla', 'close', 'btn-secondary');
        cancelBtn.style.flex = '1';
        cancelBtn.onclick = () => {
            window.dispatchEvent(new CustomEvent('navigate', { detail: 'inventory' }));
        };

        const btnContainer = document.createElement('div');
        btnContainer.style.display = 'flex';
        btnContainer.style.gap = '8px';
        btnContainer.style.marginTop = '16px';
        btnContainer.appendChild(btn);
        btnContainer.appendChild(cancelBtn);

        wrapper.appendChild(btnContainer);
        container.appendChild(wrapper);
    } catch (e) {
        console.error('[VIEW] renderAddEssence error', e);
        container.innerHTML = `<h1>Errore nel caricamento</h1><pre>${e.message || e}</pre>`;
    }
}