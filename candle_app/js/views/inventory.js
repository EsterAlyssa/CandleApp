// ===================================================
// INVENTORY.JS - Gestione Magazzino (Custom Vercel Auth)
// ===================================================

import { createButton, createTitle, showInfoModal } from '../components.js?v=3';
import { getImageUrlFromRecord, deleteImageFromCloudinary, deleteImageByPublicId } from '../image.js?v=5';
import * as Store from '../store.js';
import { stickStatus, markStickChanged } from '../sticks.js';

const escapeHtmlInv = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
import { SCENT_USES, USE_UNKNOWN_LABEL, getScentUse, isCandleSafe, useBadgeHtml, loadBlendSafetyMap, blendSafetyBadgeHtml } from '../scent_use.js';

export async function renderInventory(container) {
    console.log('[VIEW] Rendering Inventory...');
    try {
        container.innerHTML = '';
        const wrapper = document.createElement('div');
        wrapper.className = 'inventory-wrapper';

        const title = createTitle('Magazzino', 2);
        title.classList.add('page-title');
        wrapper.appendChild(title);

        // Tabs: Cere, Stampi, Essenze, Mix usati, Candele
        const tabsContainer = document.createElement('div');
        tabsContainer.className = 'tabs-container';

        // Ogni mondo ha il suo magazzino
        const mode = Store.getMode();
        const tabs = mode === 'diffuser' ? [
            { id: 'Essenze', label: 'Essenze' },
            { id: 'Fragranze', label: 'Miscele' },
            { id: 'Bastoncini', label: 'Filtri di cotone' }
        ] : [
            { id: 'Cere', label: 'Cere' },
            { id: 'Stampi', label: 'Stampi' },
            { id: 'Basi', label: 'Basi' },
            { id: 'Essenze', label: 'Essenze' },
            { id: 'Fragranze', label: 'Mix usati' },
            { id: 'Candele', label: 'Candele' }
        ];
        tabsContainer.classList.add(`tabs-${tabs.length}`);

        // Map UI categories to DB categories
        const categoryMap = {
            'Cere': 'wax',
            'Stampi': 'mold',
            'Essenze': 'scent',
            'Bastoncini': 'diffuser_stick',
            'Basi': 'diffuser_base'
        };

        // Essenze del mondo: candele -> tutto tranne "solo ambiente"; diffusore -> solo ambiente + da verificare
        const inWorld = (scent) => {
            const safe = isCandleSafe(scent);
            return mode === 'diffuser' ? safe !== true : safe !== false;
        };

        let activeTab = Store.getInventoryTab() || tabs[0].id;
        if (!tabs.some(t => t.id === activeTab)) activeTab = tabs[0].id;

        tabs.forEach(tab => {
            const btn = document.createElement('button');
            btn.className = 'tab-btn' + (tab.id === activeTab ? ' active' : '');
            btn.textContent = tab.label;
            btn.onclick = async () => {
                activeTab = tab.id; 
                Store.setInventoryTab(tab.id);
                tabsContainer.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                searchInput.value = '';
                await loadList(tab.id);
            };
            tabsContainer.appendChild(btn);
        });
        wrapper.appendChild(tabsContainer);

        // Add button
        const addBtn = createButton('Aggiungi un elemento', 'add', 'btn-primary');
        addBtn.onclick = () => {
            if (activeTab === 'Candele') {
                window.dispatchEvent(new CustomEvent('navigate', { detail: 'lab' }));
            } else if (activeTab === 'Fragranze') {
                window.dispatchEvent(new CustomEvent('navigate', { detail: 'edit-blend' }));
            } else {
                window.dispatchEvent(new CustomEvent('navigate', { detail: `add-essence:${activeTab}` }));
            }
        };
        wrapper.appendChild(addBtn);

        // Ricerca dinamica per nome
        const searchWrap = document.createElement('div');
        searchWrap.className = 'inv-search';
        searchWrap.innerHTML = `
            <span class="material-symbols-outlined inv-search-icon">search</span>
            <input type="search" class="inv-search-input" placeholder="Cerca per nome…" autocomplete="off" autocapitalize="off" spellcheck="false">
            <button type="button" class="inv-search-clear hidden" aria-label="Cancella"><span class="material-symbols-outlined">close</span></button>`;
        const searchInput = searchWrap.querySelector('input');
        const searchClear = searchWrap.querySelector('.inv-search-clear');
        wrapper.appendChild(searchWrap);

        const normalize = (str) => String(str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        // Corrisponde se una parola del nome inizia con il testo digitato
        // es. "l" -> Lavanda, Limone; "li" -> Limone
        const matchesSearch = (name) => {
            const q = normalize(searchInput.value).trim();
            if (!q) return true;
            const n = normalize(name);
            if (n.startsWith(q)) return true;
            return n.split(/[^a-z0-9]+/).some(w => w.startsWith(q));
        };

        const applySearch = () => {
            const cards = listContainer.querySelectorAll('[data-search-name]');
            let visible = 0;
            cards.forEach(c => {
                const ok = matchesSearch(c.dataset.searchName);
                c.style.display = ok ? '' : 'none';
                if (ok) visible++;
            });
            let empty = listContainer.querySelector('.search-empty');
            if (cards.length > 0 && visible === 0) {
                if (!empty) {
                    empty = document.createElement('p');
                    empty.className = 'empty-text search-empty';
                    empty.style.gridColumn = '1 / -1';
                    listContainer.appendChild(empty);
                }
                empty.textContent = `Nessun risultato per "${searchInput.value.trim()}"`;
            } else if (empty) {
                empty.remove();
            }
            searchClear.classList.toggle('hidden', !searchInput.value);
        };
        searchInput.addEventListener('input', applySearch);
        searchClear.onclick = () => { searchInput.value = ''; applySearch(); searchInput.focus(); };

        // Content
        const listContainer = document.createElement('div');
        listContainer.className = 'items-container';
        wrapper.appendChild(listContainer);

        let cardMinWidth = 320;
        let isLayoutPending = false;
        
        const requestCardLayout = () => {
            if (isLayoutPending) return;
            isLayoutPending = true;
            window.requestAnimationFrame(() => {
                isLayoutPending = false;
                const containerWidth = listContainer.getBoundingClientRect().width || window.innerWidth;
                const minWidth = cardMinWidth;
                const maxCards = Math.max(1, Math.floor(containerWidth / minWidth));
                const usedWidth = maxCards * minWidth;
                const remaining = Math.max(0, containerWidth - usedWidth);
                let dynamicGap = remaining / (maxCards + 1);
                dynamicGap = Math.max(12, Math.min(dynamicGap, 60));

                if (listContainer.classList.contains('items-grid')) {
                    listContainer.style.display = 'grid';
                    listContainer.style.gridTemplateColumns = `repeat(auto-fill, minmax(${minWidth}px, 1fr))`;
                    listContainer.style.gap = `${dynamicGap}px`;
                    // Una sola colonna: allineata a bottone e ricerca (nessun rientro in più)
                    const sidePad = maxCards > 1 ? dynamicGap : 0;
                    listContainer.style.paddingLeft = `${sidePad}px`;
                    listContainer.style.paddingRight = `${sidePad}px`;
                } else {
                    listContainer.style.display = 'flex';
                    listContainer.style.flexDirection = 'column';
                    listContainer.style.alignItems = 'center';
                    listContainer.style.gap = `${Math.max(14, dynamicGap)}px`;
                    listContainer.style.paddingLeft = '0';
                    listContainer.style.paddingRight = '0';
                }
            });
        };

        const resizeObserver = new ResizeObserver(() => requestCardLayout());
        resizeObserver.observe(listContainer);
        window.addEventListener('resize', requestCardLayout);

        // AUTH: Lettura dal LocalStorage
        const user = JSON.parse(localStorage.getItem('candle_user') || 'null');
        const userId = user?.id;

        // Families cache for essences
        let familiesMap = {};
        try {
            const famRes = await fetch('/api/families');
            if (famRes.ok) {
                const famData = await famRes.json();
                (famData || []).forEach(f => { familiesMap[f.id] = f.name_it || ''; });
            }
        } catch(e) { console.error("Errore caricamento famiglie", e); }

        async function loadList(category) {
            listContainer.innerHTML = '';
            
            if (category === 'Stampi' || category === 'Essenze'|| category === 'Fragranze' || category === 'Candele') {
                listContainer.className = 'items-container items-grid';
                cardMinWidth = category === 'Stampi' ? 280 : 320;
            } else {
                listContainer.className = 'items-container items-list';
                cardMinWidth = 320;
            }
            requestCardLayout();

            let data, error;
            try {
                if (category === 'Fragranze') {
                    // Migrato: Fetch API Vercel
                    const res = await fetch(`/api/blends?user_id=${userId}`);
                    if (!res.ok) throw new Error('Errore caricamento mix');
                    data = await res.json();
                } else if (category === 'Candele') {
                    // Migrato: Fetch API Vercel
                    const res = await fetch(`/api/candles?user_id=${userId}&limit=1000`);
                    if (!res.ok) throw new Error('Errore caricamento candele');
                    data = await res.json();
                } else {
                    const dbCategory = categoryMap[category] || category;
                    let url = `/api/inventory?category=${dbCategory}`;
                    if (userId) url += `&user_id=${userId}`;
                    
                    const res = await fetch(url);
                    if (!res.ok) {
                        const errData = await res.json();
                        throw new Error(errData.error || 'Errore database');
                    }
                    data = await res.json();
                }
            } catch (err) {
                error = err;
            }

            if (error) {
                listContainer.innerHTML = `<p class="error-text">Errore: ${error.message}</p>`;
                return;
            }
            if (category === 'Essenze' && Array.isArray(data)) data = data.filter(inWorld);
            if (!data || data.length === 0) {
                listContainer.innerHTML = '<p class="empty-text">Nessun elemento in questa categoria.</p>';
                return;
            }

            if (category === 'Cere') renderWaxList(data);
            else if (category === 'Bastoncini') renderSticksList(data);
            else if (category === 'Basi') renderBasesList(data);
            else if (category === 'Stampi') renderMoldGrid(data);
            else if (category === 'Essenze') renderEssenceList(data);
            else if (category === 'Fragranze') await renderFragranzeList(data);
            else if (category === 'Candele') await renderCandeleList(data);
            applySearch();
        }

        // ===== BASTONCINI (filtri di cotone del diffusore) =====
        function renderSticksList(items) {
            listContainer.style.marginTop = '20px';
            items.forEach(item => {
                const st = stickStatus(item);
                const row = document.createElement('div');
                row.className = 'wax-row stick-row';
                row.dataset.searchName = item.name || '';
                row.innerHTML = `
                    <div class="stick-info">
                        <span class="wax-name">${escapeHtmlInv(item.name)}</span>
                        <span class="stick-meta">${st.text}</span>
                    </div>
                    <span class="wax-qty ${st.lowStock ? 'stick-low' : ''}">${item.quantity_g ?? 0} pz</span>`;
                const changeBtn = document.createElement('button');
                changeBtn.className = 'outline stick-change-btn' + (st.due ? ' due' : '');
                changeBtn.innerHTML = '<span class="material-symbols-outlined btn-icon" style="font-size:16px;">autorenew</span>Cambiato';
                changeBtn.onclick = async (e) => {
                    e.stopPropagation();
                    if (!confirm('Hai messo un bastoncino nuovo? Scalo 1 dal magazzino e segno la data di oggi.')) return;
                    try { await markStickChanged(item); loadList(activeTab); }
                    catch (err) { alert('Errore: ' + err.message); }
                };
                row.appendChild(changeBtn);
                row.onclick = () => window.dispatchEvent(new CustomEvent('navigate', { detail: `add-essence:Bastoncini&id=${item.id}` }));
                listContainer.appendChild(row);
            });
        }

        // ===== BASI (DPG, Augeo, alcol... per i bastoncini) =====
        function renderBasesList(items) {
            listContainer.style.marginTop = '20px';
            items.forEach(item => {
                const row = document.createElement('div');
                row.className = 'wax-row';
                row.dataset.searchName = item.name || '';
                row.innerHTML = `<span class="wax-name">${escapeHtmlInv(item.name)}</span><span class="wax-qty">${item.quantity_g ?? 0} ml</span>`;
                row.onclick = () => window.dispatchEvent(new CustomEvent('navigate', { detail: `add-essence:Basi&id=${item.id}` }));
                listContainer.appendChild(row);
            });
        }

        // ===== CERE =====
        function renderWaxList(items) {
            listContainer.style.marginTop = '20px';
            items.forEach(item => {
                const row = document.createElement('div');
                row.className = 'wax-row';
                row.dataset.searchName = item.name || '';
                
                const name = document.createElement('span');
                name.className = 'wax-name';
                name.textContent = item.name;
                
                const qty = document.createElement('span');
                qty.className = 'wax-qty';
                qty.textContent = formatQty(item.quantity_g);
                
                row.appendChild(name);
                row.appendChild(qty);
                
                row.onclick = () => window.dispatchEvent(new CustomEvent('navigate', { detail: `inventory-detail:${item.id}` }));
                listContainer.appendChild(row);
            });
        }

        // ===== STAMPI =====
        function renderMoldGrid(items) {
            items.forEach(item => {
                const card = document.createElement('div');
                card.className = 'item-card mold-card';
                card.dataset.searchName = item.name || '';
                
                const imageUrl = getImageUrlFromRecord(item);
                if (imageUrl) {
                    const img = document.createElement('img');
                    img.className = 'mold-image';
                    img.src = imageUrl;
                    img.alt = item.name;
                    card.appendChild(img);
                } else {
                    const placeholder = document.createElement('div');
                    placeholder.className = 'lab-card-img placeholder';
                    placeholder.style.margin = '0 auto';
                    placeholder.innerHTML = '<span class="material-symbols-outlined">view_in_ar</span>';
                    card.appendChild(placeholder);
                }

                const nameEl = document.createElement('h3');
                nameEl.textContent = item.name;
                card.appendChild(nameEl);

                const meta = document.createElement('p');
                meta.textContent = `Capacità: ${item.quantity_g || '—'}g`;
                card.appendChild(meta);

                const actions = document.createElement('div');
                actions.className = 'card-actions';
                actions.style.display = 'flex';
                actions.style.gap = '8px';
                actions.style.marginTop = '8px';

                const editBtn = createButton('Modifica', 'edit', 'btn-card-edit');
                editBtn.onclick = (e) => {
                    e.stopPropagation();
                    window.dispatchEvent(new CustomEvent('navigate', { detail: `add-essence:Stampi&id=${item.id}` }));
                };
                actions.appendChild(editBtn);

                const deleteBtn = createButton('Elimina', 'delete', 'btn-card-delete');
                deleteBtn.onclick = async (e) => {
                    e.stopPropagation();
                    if (!confirm(`Eliminare "${item.name}"?`)) return;

                    const deleteToken = item?.tech_data?.cloudinary_delete_token;
                    const publicId = item?.tech_data?.cloudinary_public_id;
                    const fallbackPublicId = item?.image_ref || item?.image_url || null;
                    let cloudError = null;

                    if (deleteToken) {
                        try { await deleteImageFromCloudinary(deleteToken); } 
                        catch (err) { cloudError = err; }
                    } else if (publicId || fallbackPublicId) {
                        try { await deleteImageByPublicId(publicId || fallbackPublicId); } 
                        catch (err) { cloudError = err; }
                    }

                    try {
                        const res = await fetch(`/api/inventory?id=${item.id}`, { method: 'DELETE' });
                        if (!res.ok) throw new Error('Errore durante l\'eliminazione');
                        
                        if (cloudError) alert('Elemento eliminato, ma errore su Cloudinary: ' + cloudError.message);
                        loadList(activeTab);
                    } catch (err) {
                        alert('Errore: ' + err.message);
                    }
                };
                actions.appendChild(deleteBtn);
                card.appendChild(actions);

                card.onclick = () => window.dispatchEvent(new CustomEvent('navigate', { detail: `inventory-detail:${item.id}` }));
                listContainer.appendChild(card);
            });
        }

        // ===== ESSENZE =====
        function renderEssenceList(items) {
            listContainer.style.marginTop = '20px';

            const filterBar = document.createElement('div');
            filterBar.className = 'inv-filter-bar';
       
            // 1. FILTRO FAMIGLIA
            const familyFilter = document.createElement('select');
            familyFilter.className = 'inv-filter-select';
            const famOpt0 = document.createElement('option');
            famOpt0.value = '';
            famOpt0.textContent = 'Famiglia (Tutte)';
            familyFilter.appendChild(famOpt0);
            const familyIds = Array.from(new Set(items.map(i => i.family_id).filter(Boolean)));
            familyIds.forEach(fid => {
                const opt = document.createElement('option');
                opt.value = fid;
                opt.textContent = familiesMap[fid] || fid;
                familyFilter.appendChild(opt);
            });

            // 2. FILTRO NOTA
            const noteFilter = document.createElement('select');
            noteFilter.className = 'inv-filter-select';
            const noteOpt0 = document.createElement('option');
            noteOpt0.value = '';
            noteOpt0.textContent = 'Nota (Tutte)';
            noteFilter.appendChild(noteOpt0);
            const noteTypes = Array.from(new Set(items.map(i => i.tech_data?.note_type).filter(Boolean)));
            noteTypes.forEach(nt => {
                const opt = document.createElement('option');
                opt.value = nt;
                let displayNt = nt;
                if(nt === 'base') displayNt = 'di fondo';
                if(nt === 'heart') displayNt = 'di cuore';
                if(nt === 'head') displayNt = 'di testa';
                opt.textContent = displayNt;
                noteFilter.appendChild(opt);
            });

            // 3. FILTRO STATO
            const statusFilter = document.createElement('select');
            statusFilter.className = 'inv-filter-select';
            [
                { v: '', t: 'Stato (Tutti)' },
                { v: 'nuovo', t: 'Nuovo' },
                { v: 'aperto', t: 'Aperto' },
                { v: 'quasi_finito', t: 'Quasi finito' },
                { v: 'finito', t: 'Finita' }
            ].forEach(o => {
                const opt = document.createElement('option');
                opt.value = o.v;
                opt.textContent = o.t;
                statusFilter.appendChild(opt);
            });

            // 5. FILTRO USO (candele / solo ambiente)
            const useFilter = document.createElement('select');
            useFilter.className = 'inv-filter-select';
            [{ v: '', t: 'Uso (Tutti)' },
             ...Object.entries(SCENT_USES).map(([v, u]) => ({ v, t: u.short })),
             { v: '__none', t: USE_UNKNOWN_LABEL }
            ].forEach(o => {
                const opt = document.createElement('option');
                opt.value = o.v;
                opt.textContent = o.t;
                useFilter.appendChild(opt);
            });

            // 4. ORDINAMENTO
            const sortFilter = document.createElement('select');
            sortFilter.className = 'inv-filter-select';
            [
                { v: 'name_asc', t: 'Nome (A-Z)' },
                { v: 'name_desc', t: 'Nome (Z-A)' },
                { v: 'qty_asc', t: 'Quantità (min-Max)' },
                { v: 'qty_desc', t: 'Quantità (Max-min)' }
            ].forEach(o => {
                const opt = document.createElement('option');
                opt.value = o.v;
                opt.textContent = o.t;
                sortFilter.appendChild(opt);
            });

            filterBar.appendChild(familyFilter);
            filterBar.appendChild(noteFilter);
            filterBar.appendChild(statusFilter);
            filterBar.appendChild(useFilter);
            filterBar.appendChild(sortFilter);
            listContainer.appendChild(filterBar);

            // Algoritmo di calcolo dello stato (uguale a stock.js)
            const getStatus = (item) => {
                const qty = item.quantity_g || 0;
                const initialQty = item.tech_data?.initial_quantity || qty;
                if (qty <= 0) return 'finito';
                let percentage = 0;
                if (initialQty > 0) percentage = (qty / initialQty) * 100;
                if (percentage < 30) return 'quasi_finito';
                if (percentage < 100) return 'aperto';
                return 'nuovo';
            };

            const renderFiltered = () => {
                listContainer.querySelectorAll('.essence-card, .search-empty').forEach(c => c.remove());
                const familyVal = familyFilter.value;
                const noteVal = noteFilter.value;
                const statusVal = statusFilter.value;
                const sortVal = sortFilter.value;

                // FASE 1: Filtro
                let filteredItems = items.filter(item => {
                    const noteType = item.tech_data?.note_type || '';
                    if (familyVal && item.family_id !== familyVal) return false;
                    if (noteVal && noteType !== noteVal) return false;
                    if (statusVal && getStatus(item) !== statusVal) return false;
                    const useVal = useFilter.value;
                    if (useVal === '__none' && getScentUse(item)) return false;
                    if (useVal && useVal !== '__none' && getScentUse(item) !== useVal) return false;
                    return true;
                });

                // FASE 2: Ordinamento
                filteredItems.sort((a, b) => {
                    if (sortVal === 'name_asc') return (a.name || '').localeCompare(b.name || '');
                    if (sortVal === 'name_desc') return (b.name || '').localeCompare(a.name || '');
                    if (sortVal === 'qty_asc') return (a.quantity_g || 0) - (b.quantity_g || 0);
                    if (sortVal === 'qty_desc') return (b.quantity_g || 0) - (a.quantity_g || 0);
                    return 0;
                });

                // FASE 3: Rendering
                filteredItems.forEach(item => {
                    const noteType = item.tech_data?.note_type || '';
                    let displayNoteType = noteType;
                    if(noteType === 'base') displayNoteType = 'di fondo';
                    if(noteType === 'heart') displayNoteType = 'di cuore';
                    if(noteType === 'head') displayNoteType = 'di testa';

                    const card = document.createElement('div');
                    card.className = 'essence-card fluid-essence-card';
                    card.dataset.searchName = item.name || '';
                    // Blocca l'altezza della card al suo contenuto reale!
                    card.style.height = 'max-content';

                    const topSection = document.createElement('div');
                    topSection.className = 'essence-top-section';

                    const infoCol = document.createElement('div');
                    infoCol.className = 'essence-info-col';

                    const nameEl = document.createElement('div');
                    nameEl.className = 'essence-name';
                    nameEl.textContent = item.name;
                    
                    // Mostriamo un badge testuale solo se è esaurita (utile a colpo d'occhio)
                    const status = getStatus(item);
                    if (status === 'quasi_finito' || status === 'finito') {
                        const badge = document.createElement('span');
                        badge.className = 'essence-new-badge'; // Riusiamo la classe ma cambiamo il colore
                        badge.style.backgroundColor = status === 'finito' ? '#b3261e' : '#e65100';
                        badge.textContent = status === 'finito' ? 'Esaurita' : 'In esaurimento';
                        nameEl.appendChild(badge);
                    } else if (item.quantity_g >= 10 && status === 'nuovo') {
                        // Badge originale "Nuovo"
                        const badge = document.createElement('span');
                        badge.className = 'essence-new-badge';
                        badge.textContent = 'Nuovo';
                        nameEl.appendChild(badge);
                    }
                    infoCol.appendChild(nameEl);

                    const famName = item.family_id ? (familiesMap[item.family_id] || '') : '';
                    if (famName) {
                        const famEl = document.createElement('div');
                        famEl.className = 'essence-meta';
                        famEl.textContent = `Famiglia: ${famName}`;
                        infoCol.appendChild(famEl);
                    }

                    if (noteType) {
                        const noteEl = document.createElement('div');
                        noteEl.className = 'essence-meta';
                        noteEl.textContent = `Nota: ${displayNoteType}`;
                        infoCol.appendChild(noteEl);
                    }

                    [['Marca', item.tech_data?.brand], ['Venditore', item.supplier]].forEach(([label, value]) => {
                        if (!value) return;
                        const el = document.createElement('div');
                        el.className = 'essence-meta';
                        el.textContent = `${label}: ${value}`;
                        infoCol.appendChild(el);
                    });

                    const useEl = document.createElement('div');
                    useEl.className = 'essence-meta';
                    useEl.innerHTML = useBadgeHtml(item);
                    infoCol.appendChild(useEl);

                    const rating = item.tech_data?.rating || 0;
                    const starsEl = document.createElement('div');
                    starsEl.className = 'essence-stars';

                    const renderStars = (value) => {
                        starsEl.innerHTML = '';
                        for (let i = 1; i <= 5; i += 1) {
                            const star = document.createElement('span');
                            star.className = 'essence-star' + (i <= value ? ' filled' : '');
                            star.textContent = '★';
                            star.style.cursor = 'pointer';
                            star.title = `${i} / 5`;
                            star.onclick = async (e) => {
                                e.stopPropagation();
                                const newRating = i;
                                const newTechData = { ...item.tech_data, rating: newRating };
                                
                                const updatedItem = { ...item, tech_data: newTechData };
                                try {
                                    const res = await fetch('/api/inventory', {
                                        method: 'PUT',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify(updatedItem)
                                    });
                                    if (!res.ok) throw new Error('Salvataggio fallito');
                                    item.tech_data = newTechData;
                                    renderStars(newRating);
                                } catch (err) {
                                    alert('Errore nel salvataggio del rating: ' + err.message);
                                }
                            };
                            starsEl.appendChild(star);
                        }
                    };

                    renderStars(rating);
                    infoCol.appendChild(starsEl);
                    topSection.appendChild(infoCol);

                    const sideActions = document.createElement('div');
                    sideActions.className = 'essence-side-actions';
                    // FORZATURA: Layout a colonna rigido, allineato a destra
                    sideActions.style.display = 'flex';
                    sideActions.style.flexDirection = 'column';
                    sideActions.style.alignItems = 'flex-end';
                    sideActions.style.gap = '8px';

                    const btnEdit = document.createElement('button');
                    btnEdit.className = 'outline';
                    btnEdit.innerHTML = '<span class="material-symbols-outlined btn-icon" style="font-size: 16px;">edit</span>Modifica';
                    btnEdit.onclick = (e) => { e.stopPropagation(); window.dispatchEvent(new CustomEvent('navigate', { detail: `add-essence:Essenze&id=${item.id}` })); };
                    
                    const btnDelete = document.createElement('button');
                    btnDelete.className = 'outline-red';
                    btnDelete.innerHTML = '<span class="material-symbols-outlined btn-icon" style="font-size: 16px;">delete</span>Elimina';
                    btnDelete.onclick = async (e) => {
                        e.stopPropagation();
                        if (!confirm(`Eliminare "${item.name}"?`)) return;

                        const deleteToken = item?.tech_data?.cloudinary_delete_token;
                        const publicId = item?.tech_data?.cloudinary_public_id;
                        let cloudError = null;

                        if (deleteToken) {
                            try { await deleteImageFromCloudinary(deleteToken); } 
                            catch (err) { cloudError = err; }
                        } else if (publicId || item?.image_ref || item?.image_url) {
                            try { await deleteImageByPublicId(publicId || item?.image_ref || item?.image_url); } 
                            catch (err) { cloudError = err; }
                        }

                        try {
                            const res = await fetch(`/api/inventory?id=${item.id}`, { method: 'DELETE' });
                            if (!res.ok) {
                                const errData = await res.json();
                                throw new Error(errData.error || 'Errore database');
                            }
                            if (cloudError) console.warn('Errore Cloudinary ignorato:', cloudError);
                            loadList(activeTab);
                        } catch (err) {
                            alert('Errore: ' + err.message);
                        }
                    };

                    sideActions.appendChild(btnEdit);
                    sideActions.appendChild(btnDelete);

                    // --- IMMAGINE rigorosamente sotto i bottoni ---
                    const imageUrl = getImageUrlFromRecord(item);
                    if (imageUrl) {
                        const imgWrapper = document.createElement('div');
                        imgWrapper.style.marginTop = '4px'; // Leggero distacco dal bottone elimina
                        
                        const img = document.createElement('img');
                        img.src = imageUrl;
                        img.alt = item.name;
                        img.style.width = '70px';
                        img.style.height = '70px';
                        img.style.objectFit = 'cover';
                        img.style.borderRadius = '8px';
                        
                        imgWrapper.appendChild(img);
                        sideActions.appendChild(imgWrapper);
                    }

                    topSection.appendChild(sideActions);
                    card.appendChild(topSection);

                    const bottomActions = document.createElement('div');
                    bottomActions.className = 'essence-bottom-actions';

                    const btnStock = document.createElement('button');
                    btnStock.className = 'outline';
                    btnStock.innerHTML = '<span class="material-symbols-outlined btn-icon" style="font-size: 16px;">inventory</span>Stock';
                    btnStock.onclick = (e) => { e.stopPropagation(); window.dispatchEvent(new CustomEvent('navigate', { detail: `stock:${item.id}` })); };

                    const btnAbb = document.createElement('button');
                    btnAbb.className = 'outline';
                    btnAbb.innerHTML = '<span class="material-symbols-outlined btn-icon" style="font-size: 16px;">link</span>Abbinamenti';
                    btnAbb.onclick = (e) => { e.stopPropagation(); window.dispatchEvent(new CustomEvent('navigate', { detail: `pairings:${item.family_id || item.id}` })); };
                    
                    const btnCandles = document.createElement('button');
                    btnCandles.className = 'outline';
                    btnCandles.innerHTML = '<span class="material-symbols-outlined btn-icon" style="font-size: 16px;">local_fire_department</span>In candele';
                    btnCandles.onclick = (e) => { e.stopPropagation(); window.dispatchEvent(new CustomEvent('navigate', { detail: `candles-by-essence:${item.id}` })); };

                    bottomActions.appendChild(btnStock);
                    bottomActions.appendChild(btnAbb);
                    if (mode !== 'diffuser') bottomActions.appendChild(btnCandles);
                    
                    card.appendChild(bottomActions);
                    card.onclick = () => window.dispatchEvent(new CustomEvent('navigate', { detail: `add-essence:Essenze&id=${item.id}` }));
                    listContainer.appendChild(card);
                });
            };

            // Agganciamo i listener a tutti e 4 i filtri
            const refilter = () => { renderFiltered(); applySearch(); };
            familyFilter.onchange = refilter;
            noteFilter.onchange = refilter;
            statusFilter.onchange = refilter;
            sortFilter.onchange = refilter;
            useFilter.onchange = refilter;

            renderFiltered();
        }

        // ===== MIX =====
        async function renderFragranzeList(items) {
            listContainer.style.marginTop = '20px';
            const safetyMap = await loadBlendSafetyMap(userId, items);
            // Miscele per umidificatore nel mondo diffusore, tutte le altre (anche i mix vecchi) nelle candele
            const isHumidifierMix = (b) => safetyMap[b.id]?.status === 'unsafe' && !safetyMap[b.id]?.usedInCandles;
            items = items.filter(b => mode === 'diffuser' ? isHumidifierMix(b) : !isHumidifierMix(b));
            if (items.length === 0) {
                listContainer.innerHTML = `<p class="empty-text">${mode === 'diffuser' ? 'Nessuna miscela per diffusore. Creane una con "Aggiungi un elemento".' : 'Nessun mix in questa categoria.'}</p>`;
                return;
            }
            
            items.forEach(item => {
                const card = document.createElement('div');
                card.className = 'essence-card fluid-essence-card';
                card.dataset.searchName = item.name || '';

                const createdDate = item.created_at ? new Date(item.created_at).toLocaleDateString('it-IT') : '—';
                const familyName = item.resulting_family_id ? (familiesMap[item.resulting_family_id] || '—') : '—';

                const topSection = document.createElement('div');
                topSection.style.marginBottom = '16px';

                const titleEl = document.createElement('div');
                titleEl.className = 'essence-name';
                titleEl.textContent = item.name;
                topSection.appendChild(titleEl);

                const dateEl = document.createElement('div');
                dateEl.className = 'essence-meta';
                dateEl.textContent = `Creato il ${createdDate}`;
                topSection.appendChild(dateEl);

                const familyEl = document.createElement('div');
                familyEl.className = 'essence-meta';
                familyEl.textContent = `Famiglia: ${familyName}`;
                topSection.appendChild(familyEl);

                const safetyEl = document.createElement('div');
                safetyEl.className = 'essence-meta';
                safetyEl.innerHTML = blendSafetyBadgeHtml(safetyMap[item.id]);
                topSection.appendChild(safetyEl);
                if (safetyMap[item.id]?.status === 'unsafe' && safetyMap[item.id]?.usedInCandles) card.classList.add('mix-old-card');

                card.appendChild(topSection);

                const bottomActions = document.createElement('div');
                bottomActions.className = 'essence-side-actions';
                bottomActions.style.flexDirection = 'row';
                bottomActions.style.justifyContent = 'center';

                const btnInfo = document.createElement('button');
                btnInfo.className = 'outline';
                btnInfo.innerHTML = '<span class="material-symbols-outlined btn-icon" style="font-size: 16px;">info</span>Info';
                btnInfo.onclick = async (e) => {
                    e.stopPropagation();
                    const notes = [];
                    // Essenze del mix: prima la tabella ponte (più essenze per nota), poi le colonne singole
                    let rows = [];
                    try {
                        const bsRes = await fetch(`/api/blend_scents?blend_id=${item.id}`);
                        if (bsRes.ok) rows = await bsRes.json();
                    } catch (err) { console.warn('Errore fetch blend_scents', err); }
                    if (!rows || rows.length === 0) {
                        rows = [
                            item.head_scent_id ? { scent_id: item.head_scent_id, note_type: 'head' } : null,
                            item.heart_scent_id ? { scent_id: item.heart_scent_id, note_type: 'heart' } : null,
                            item.base_scent_id ? { scent_id: item.base_scent_id, note_type: 'base' } : null
                        ].filter(Boolean);
                    }
                    const idsToFetch = Array.from(new Set(rows.map(r => r.scent_id)));

                    if(idsToFetch.length > 0) {
                        try {
                            const res = await fetch(`/api/inventory?ids=${idsToFetch.join(',')}`);
                            if(res.ok) {
                                const scents = await res.json();
                                const scentMap = {};
                                (scents || []).forEach(s => scentMap[s.id] = s.name);
                                const labels = { head: 'Testa', heart: 'Cuore', base: 'Fondo' };
                                ['head', 'heart', 'base'].forEach(nt => {
                                    rows.filter(r => r.note_type === nt).forEach(r => notes.push(`${labels[nt]}: ${scentMap[r.scent_id] || 'Sconosciuta'}`));
                                });
                            }
                        } catch(err) { console.warn('Errore fetch nomi essenze', err); }
                    }

                    let html = notes.length > 0
                        ? `<ul class="dose-list">${notes.map(n => { const [k, ...v] = n.split(': '); return `<li><span class="dose-note">${escapeHtmlInv(k)}</span> ${escapeHtmlInv(v.join(': '))}</li>`; }).join('')}</ul>`
                        : '<p>Nessuna essenza specificata.</p>';

                    if (mode === 'diffuser') {
                        html += '<p class="form-note">Per le dosi apri "Crea una miscela" e scegli questo mix.</p>';
                    } else {
                        try {
                            const cRes = await fetch(`/api/candles?blend_ids=${item.id}&user_id=${userId}&limit=1000`);
                            if (cRes.ok) {
                                const candles = await cRes.json();
                                html += candles && candles.length > 0
                                    ? `<p><strong>Candele fatte con questo mix:</strong></p><ul>${candles.map(c => `<li>Candela del ${new Date(c.created_at).toLocaleDateString('it-IT')}</li>`).join('')}</ul>`
                                    : '<p><strong>Candele fatte con questo mix:</strong> nessuna</p>';
                            }
                        } catch(err) { html += '<p>Errore nel recupero delle candele associate.</p>'; }
                    }

                    showInfoModal(item.name, html);
                };

                const btnModifica = document.createElement('button');
                btnModifica.className = 'outline';
                btnModifica.innerHTML = '<span class="material-symbols-outlined btn-icon" style="font-size: 16px;">edit</span>Modifica';
                btnModifica.onclick = (e) => { e.stopPropagation(); window.dispatchEvent(new CustomEvent('navigate', { detail: `edit-blend:${item.id}` })); };

                const btnElimina = document.createElement('button');
                btnElimina.className = 'outline-red';
                btnElimina.innerHTML = '<span class="material-symbols-outlined btn-icon" style="font-size: 16px;">delete</span>Elimina';
                btnElimina.onclick = async (e) => {
                    e.stopPropagation();
                    if (!confirm(`Eliminare "${item.name}"?`)) return;
                    try {
                        const res = await fetch(`/api/blends?id=${item.id}`, { method: 'DELETE' });
                        
                        // Controllo errori esteso
                        if (!res.ok) {
                            const errData = await res.json();
                            throw new Error(errData.error || 'Errore interno del database');
                        }
                        
                        loadList(activeTab);
                    } catch(err) { 
                        alert('Impossibile eliminare:\n' + err.message); 
                    }
                };

                bottomActions.appendChild(btnInfo);
                bottomActions.appendChild(btnModifica);
                bottomActions.appendChild(btnElimina);
                card.appendChild(bottomActions);

                listContainer.appendChild(card);
            });
        }

        // ===== CANDELE =====
        async function renderCandeleList(items) {
            listContainer.style.marginTop = '20px';
            
            const moldIds = Array.from(new Set(items.map(i => i.mold_id).filter(Boolean)));
            const blendIds = Array.from(new Set(items.map(i => i.blend_id).filter(Boolean)));
            
            let moldMap = {};
            let blendMap = {};

            try {
                if (moldIds.length > 0) {
                    const mRes = await fetch(`/api/inventory?ids=${moldIds.join(',')}`);
                    if(mRes.ok) {
                        const mData = await mRes.json();
                        mData.forEach(m => moldMap[m.id] = m);
                    }
                }
                if (blendIds.length > 0) {
                    const bRes = await fetch(`/api/blends?ids=${blendIds.join(',')}`);
                    if(bRes.ok) {
                        const bData = await bRes.json();
                        bData.forEach(b => blendMap[b.id] = b);
                    }
                }
            } catch(e) { console.warn("Errore caricamento dettagli candele", e); }
            const safetyMap = await loadBlendSafetyMap(userId, Object.values(blendMap));
            Object.values(safetyMap).forEach(sf => { sf.usedInCandles = true; });

            items.forEach(log => {
                const card = document.createElement('div');
                card.className = 'essence-card fluid-essence-card';

                const mold = moldMap[log.mold_id];
                const blend = blendMap[log.blend_id];
                const candleName = blend?.name || `Candela del ${new Date(log.created_at).toLocaleDateString('it-IT')}`;
                card.dataset.searchName = `${candleName} ${mold?.name || ''}`;
                const familyName = blend?.resulting_family_id ? (familiesMap[blend.resulting_family_id] || '—') : '—';

                const topSection = document.createElement('div');
                topSection.className = 'candle-top-section';

                const infoCol = document.createElement('div');
                infoCol.className = 'candle-info-col';
                const nameEl = document.createElement('div');
                nameEl.className = 'essence-name';
                nameEl.textContent = candleName;
                infoCol.appendChild(nameEl);

                const details = [
                    { label: 'Stampo', value: mold?.name || '—' },
                    { label: 'Capacità stampo', value: mold?.quantity_g ? `${mold.quantity_g} g` : '—' },
                    { label: 'Composizione', value: blend?.name || '—' },
                    { label: 'Famiglia', value: familyName }
                ];

                details.forEach(item => {
                    const d = document.createElement('div');
                    d.className = 'essence-meta';
                    d.textContent = `${item.label}: ${item.value}`;
                    infoCol.appendChild(d);
                });

                if (blend && safetyMap[blend.id]?.status === 'unsafe') {
                    const d = document.createElement('div');
                    d.className = 'essence-meta';
                    d.innerHTML = blendSafetyBadgeHtml(safetyMap[blend.id]);
                    infoCol.appendChild(d);
                    card.classList.add('mix-old-card');
                }

                topSection.appendChild(infoCol);

                const imageCol = document.createElement('div');
                imageCol.className = 'candle-image-col';

                const imageUrl = getImageUrlFromRecord(mold);
                if (imageUrl) {
                    const img = document.createElement('img');
                    img.src = imageUrl;
                    img.alt = mold?.name || 'Stampo';
                    img.className = 'card-media';
                    imageCol.appendChild(img);
                } else {
                    const placeholder = document.createElement('div');
                    placeholder.className = 'card-media placeholder';
                    placeholder.innerHTML = '<span class="material-symbols-outlined" style="font-size: 2rem;">image_not_supported</span>';
                    imageCol.appendChild(placeholder);
                }

                const stars = document.createElement('div');
                stars.className = 'essence-stars';
                for (let i = 1; i <= 5; i++) {
                    const star = document.createElement('span');
                    star.textContent = i <= (log.rating || 0) ? '★' : '☆';
                    star.className = i <= (log.rating || 0) ? 'essence-star filled' : 'essence-star';
                    stars.appendChild(star);
                }
                imageCol.appendChild(stars);
                topSection.appendChild(imageCol);

                card.appendChild(topSection);

                const bottomActions = document.createElement('div');
                bottomActions.className = 'essence-side-actions';
                bottomActions.style.flexDirection = 'row';
                bottomActions.style.justifyContent = 'center';

                const btnInfo = document.createElement('button');
                btnInfo.className = 'outline';
                btnInfo.innerHTML = '<span class="material-symbols-outlined btn-icon" style="font-size: 16px;">info</span>Info';
                btnInfo.onclick = (e) => { e.stopPropagation(); window.dispatchEvent(new CustomEvent('navigate', { detail: 'candle-detail:' + log.id })); };

                const btnEdit = document.createElement('button');
                btnEdit.className = 'outline';
                btnEdit.innerHTML = '<span class="material-symbols-outlined btn-icon" style="font-size: 16px;">edit</span>Modifica';
                btnEdit.onclick = (e) => { e.stopPropagation(); window.dispatchEvent(new CustomEvent('navigate', { detail: 'lab:logId=' + log.id })); };

                const btnDelete = document.createElement('button');
                btnDelete.className = 'outline-red';
                btnDelete.innerHTML = '<span class="material-symbols-outlined btn-icon" style="font-size: 16px;">delete</span>Elimina';
                btnDelete.onclick = async (e) => {
                    e.stopPropagation();
                    if (!confirm(`Eliminare la candela "${candleName}"?`)) return;
                    try {
                        const res = await fetch(`/api/candles?id=${log.id}`, { method: 'DELETE' });
                        if (!res.ok) throw new Error('Errore durante l\'eliminazione');
                        loadList(activeTab);
                    } catch(err) { alert('Errore: ' + err.message); }
                };

                bottomActions.appendChild(btnInfo);
                bottomActions.appendChild(btnEdit);
                bottomActions.appendChild(btnDelete);
                card.appendChild(bottomActions);

                card.onclick = () => window.dispatchEvent(new CustomEvent('navigate', { detail: 'candle-detail:' + log.id }));
                listContainer.appendChild(card);
            });
        }

        function formatQty(g) {
            if (!g && g !== 0) return '—';
            if (g >= 1000) return `${(g / 1000).toFixed(g % 1000 === 0 ? 0 : 1)} kg`;
            return `${g} g`;
        }

        await loadList(activeTab);

        container.appendChild(wrapper);
    } catch (e) {
        console.error('[VIEW] renderInventory error', e);
        container.innerHTML = `<h1>Errore nel caricamento</h1><pre>${e.message || e}</pre>`;
    }
}