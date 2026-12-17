// ===================================================
// DASHBOARD.JS - Home 2 (Quartier Generale)
// ===================================================
import { createButton, createCard, createTitle, createAlert } from '../components.js?v=3';
import { getImageUrlFromRecord } from '../image.js?v=5';
import * as Store from '../store.js';
import { stickStatus, markStickChanged } from '../sticks.js';

export async function renderDashboard(container) {
    console.log('[VIEW] Rendering Dashboard...');
    if (Store.getMode() === 'diffuser') return renderDiffuserDashboard(container);

    function escapeHtml(unsafe) {
        return String(unsafe)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    const wrapper = document.createElement('div');
    wrapper.className = 'dashboard-wrapper';

    const title = createTitle('CandleApp', 2);
    title.classList.add('dashboard-title');
    wrapper.appendChild(title);

    // PONTE 1: Alerts (Scorte basse)
    async function getAlerts() {
        try {
            const threshold = 150;
            const res = await fetch(`/api/inventory?low_stock=true&threshold=${threshold}`);
            if (!res.ok) throw new Error('Alert error');
            const lowItems = await res.json();

            if (lowItems && lowItems.length > 0) {
                const itemsText = lowItems.map(i => {
                    // Se quantity_g è null o 0, usa 0 matematico
                    const qtyVal = i.quantity_g || 0; 
                    return `${i.name} (${qtyVal}g)`;
                }).join(', ');
                return { text: `Attenzione: scorte basse per ${itemsText}`, variant: 'warning' };
            }
            return null;
        } catch (e) {
            console.warn('[DASHBOARD] Could not compute alerts', e);
            return null;
        }
    }

    const dbAlert = await getAlerts();
    if (dbAlert) {
        wrapper.appendChild(createAlert(dbAlert.text, dbAlert.variant));
    }

    const btnCreate = createButton('Crea una nuova candela', 'add_circle', 'btn-primary btn-compact');
    btnCreate.classList.add('dashboard-create-btn');
    btnCreate.onclick = () => window.dispatchEvent(new CustomEvent('navigate', { detail: 'lab' }));
    wrapper.appendChild(btnCreate);

    const subtitle = document.createElement('h3');
    subtitle.className = 'dashboard-subtitle';
    subtitle.textContent = 'Candele recenti';
    wrapper.appendChild(subtitle);

    // 1. Creiamo il contenitore base
    const gridContainer = document.createElement('div');
    gridContainer.className = 'items-container items-grid';
    gridContainer.style.marginTop = '0';

    // 2. Importiamo lo stesso algoritmo di layout perfetto di inventory.js
    let isLayoutPending = false;
    const cardMinWidth = 320;
    
    const requestCardLayout = () => {
        if (isLayoutPending) return;
        isLayoutPending = true;
        window.requestAnimationFrame(() => {
            isLayoutPending = false;
            // Sicurezza: eseguiamo i calcoli solo se il contenitore è ancora nella pagina
            if (!gridContainer.isConnected) return; 
            
            const containerWidth = gridContainer.getBoundingClientRect().width || window.innerWidth;
            const maxCards = Math.max(1, Math.floor(containerWidth / cardMinWidth));
            const usedWidth = maxCards * cardMinWidth;
            const remaining = Math.max(0, containerWidth - usedWidth);
            let dynamicGap = remaining / (maxCards + 1);
            dynamicGap = Math.max(12, Math.min(dynamicGap, 60));

            gridContainer.style.display = 'grid';
            gridContainer.style.gridTemplateColumns = `repeat(auto-fill, minmax(${cardMinWidth}px, 1fr))`;
            gridContainer.style.gap = `${dynamicGap}px`;

            // Una sola colonna: allineata al resto della pagina (nessun rientro in più)
            const sidePad = maxCards > 1 ? dynamicGap : 0;
            gridContainer.style.paddingLeft = `${sidePad}px`;
            gridContainer.style.paddingRight = `${sidePad}px`;
            gridContainer.style.boxSizing = 'border-box';
            gridContainer.style.width = '100%';
        });
    };

    // Auth su vercel
    const user = JSON.parse(localStorage.getItem('candle_user') || 'null');
    const userId = user?.id;
            
    if (!userId) {
        wrapper.appendChild(createCard('Accesso richiesto', '<p>Effettua il login per visualizzare le tue candele.</p>', [createButton('Vai al login', '', 'btn-primary btn-compact')]));
        container.appendChild(wrapper);
        return;
    }

    // PONTE 2: Fetch recent candle logs
    let logs = [];
    try {
        const res = await fetch(`/api/candles?user_id=${userId}&limit=10`);
        if (!res.ok) throw new Error('Impossibile caricare le candele');
        logs = await res.json();
    } catch (e) {
        console.error('[DASHBOARD] Error fetching candle logs', e);
        wrapper.appendChild(createCard('Errore', `<p>Impossibile caricare le ultime candele: ${e.message || e}</p>`));
        container.appendChild(wrapper);
        return;
    }
    
    if (logs.length === 0) {
        wrapper.appendChild(createCard('Nessuna candela ancora', '<p>Prova a creare la prima candela!</p>', [createButton('Crea', 'add_circle', 'btn-primary btn-compact')]));
        container.appendChild(wrapper);
        return;
    }

    // PONTE 3: Pre-fetch related entities in batch
    const blendIds = Array.from(new Set(logs.map(l => l.blend_id).filter(Boolean)));
    const moldIds = Array.from(new Set(logs.map(l => l.mold_id).filter(Boolean)));

    const fetchBatch = async (endpoint, ids) => {
        if (!ids || ids.length === 0) return [];
        try {
            const r = await fetch(`/api/${endpoint}?ids=${ids.join(',')}`);
            return r.ok ? await r.json() : [];
        } catch(e) { return []; }
    };

    const [blendData, moldData] = await Promise.all([
        fetchBatch('blends', blendIds),
        fetchBatch('inventory', moldIds)
    ]);

    const blendMap = {};
    blendData.forEach(b => { blendMap[b.id] = b; });
    const moldMap = {};
    moldData.forEach(m => { moldMap[m.id] = m; });

    // PONTE 4: Fetch families based on blends
    const familyIds = Array.from(new Set(blendData.map(b => b.resulting_family_id).filter(Boolean)));
    const familyData = await fetchBatch('families', familyIds);
    const familyMap = {};
    familyData.forEach(f => { familyMap[f.id] = f; });

    function buildCandleCard(log, mold, blend, family) {
        const candleName = blend?.name || `Candela del ${new Date(log.created_at).toLocaleDateString('it-IT')}`;
        const moldName = mold?.name || '—';
        const moldCapacity = mold?.quantity_g ? `${mold.quantity_g} g` : '—';
        const composition = blend?.name || '—';
        const familyName = family?.name_it || '—';

        const card = document.createElement('div');
        card.className = 'essence-card fluid-essence-card';
        card.style.height = 'max-content';

        const topSection = document.createElement('div');
        topSection.className = 'candle-top-section';

        const infoCol = document.createElement('div');
        infoCol.className = 'candle-info-col';

        const nameEl = document.createElement('div');
        nameEl.className = 'essence-name';
        nameEl.textContent = candleName;
        infoCol.appendChild(nameEl);

        const details = [
            { label: 'Stampo', value: moldName },
            { label: 'Capacità stampo', value: moldCapacity },
            { label: 'Composizione', value: composition },
            { label: 'Famiglia', value: familyName }
        ];

        details.forEach(d => {
            const detailEl = document.createElement('div');
            detailEl.className = 'essence-meta';
            detailEl.textContent = `${d.label}: ${d.value}`;
            infoCol.appendChild(detailEl);
        });

        topSection.appendChild(infoCol);

        const imageCol = document.createElement('div');
        imageCol.className = 'candle-image-col';

        const imageUrl = getImageUrlFromRecord(mold);
        if (imageUrl) {
            const img = document.createElement('img');
            img.className = 'card-media';
            img.src = imageUrl;
            img.alt = moldName;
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
                // Dopo l'eliminazione ricarichiamo la dashboard
                window.dispatchEvent(new CustomEvent('navigate', { detail: 'dashboard' }));
            } catch(err) {
                alert('Errore: ' + err.message);
            }
        };

        bottomActions.appendChild(btnInfo);
        bottomActions.appendChild(btnEdit);
        bottomActions.appendChild(btnDelete);
        card.appendChild(bottomActions);

        card.onclick = () => window.dispatchEvent(new CustomEvent('navigate', { detail: 'candle-detail:' + log.id }));

        return card;
    }

    const cardPromises = logs.map(async (log) => {
        const blend = blendMap[log.blend_id] || null;
        const mold = moldMap[log.mold_id] || null;
        const family = blend?.resulting_family_id ? familyMap[blend.resulting_family_id] : null;

        return buildCandleCard(log, mold, blend, family);
    });

    const cards = await Promise.all(cardPromises);
    cards.forEach(c => gridContainer.appendChild(c));
    
    // Stesso contenitore del Magazzino (.inventory-wrapper): a parità di larghezza
    // disponibile il numero di colonne coincide tra le due pagine
    const gridWrapper = document.createElement('div');
    gridWrapper.className = 'inventory-wrapper';
    gridWrapper.style.paddingTop = '0';
    wrapper.style.paddingBottom = '0';
    gridWrapper.appendChild(gridContainer);

    container.appendChild(wrapper);
    container.appendChild(gridWrapper);

    const resizeObserver = new ResizeObserver(() => requestCardLayout());
    resizeObserver.observe(gridContainer);
    window.addEventListener('resize', requestCardLayout);
    requestCardLayout();
}

// ===================================================
// HOME DEL MONDO DIFFUSORE
// ===================================================
async function renderDiffuserDashboard(container) {
    const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const wrapper = document.createElement('div');
    wrapper.className = 'dashboard-wrapper';

    const title = createTitle('Diffusore', 2);
    title.classList.add('dashboard-title');
    wrapper.appendChild(title);

    const user = JSON.parse(localStorage.getItem('candle_user') || 'null');
    const userId = user?.id;
    const getJson = async (url) => { try { const r = await fetch(url); return r.ok ? await r.json() : []; } catch (e) { return []; } };

    const [sticks, recipes] = await Promise.all([
        getJson(`/api/inventory?category=diffuser_stick&user_id=${userId}`),
        getJson(`/api/recipes?user_id=${userId}`)
    ]);

    // Promemoria bastoncini
    const sticksBox = document.createElement('div');
    sticksBox.className = 'diffuser-dash-sticks';
    if (!sticks.length) {
        sticksBox.appendChild(createAlert('Aggiungi i bastoncini di cotone in Magazzino → Bastoncini per avere il promemoria del cambio.', 'info'));
    }
    sticks.forEach(item => {
        const st = stickStatus(item);
        if (!st.due && !st.lowStock && st.since != null) return;
        const box = document.createElement('div');
        box.className = 'stick-alert' + (st.due ? ' due' : '');
        const lines = [`<strong>${esc(item.name)}</strong>`, esc(st.text)];
        if (st.lowStock) lines.push(st.qty === 0 ? 'Ricambi finiti: da ricomprare!' : `Resta solo ${st.qty} ricambio`);
        box.innerHTML = `<div>${lines.join('<br>')}</div>`;
        if (st.qty > 0) {
            const btn = document.createElement('button');
            btn.className = 'outline';
            btn.innerHTML = '<span class="material-symbols-outlined btn-icon" style="font-size:16px;">autorenew</span>Cambiato';
            btn.onclick = async () => {
                try { await markStickChanged(item); window.dispatchEvent(new CustomEvent('navigate', { detail: 'dashboard' })); }
                catch (e) { alert('Errore: ' + e.message); }
            };
            box.appendChild(btn);
        }
        sticksBox.appendChild(box);
    });
    wrapper.appendChild(sticksBox);

    const btnCreate = createButton('Crea una miscela', 'water_drop', 'btn-primary btn-compact');
    btnCreate.classList.add('dashboard-create-btn');
    btnCreate.onclick = () => window.dispatchEvent(new CustomEvent('navigate', { detail: 'diffuser' }));
    wrapper.appendChild(btnCreate);

    const subtitle = document.createElement('h3');
    subtitle.className = 'dashboard-subtitle';
    subtitle.textContent = 'Le tue ricette preferite';
    wrapper.appendChild(subtitle);

    const list = document.createElement('div');
    list.className = 'diffuser-recipes';
    if (!recipes.length) {
        list.innerHTML = '<p class="empty-text">Ancora nessuna ricetta: creane una e salvala!</p>';
    }
    recipes.slice(0, 5).forEach(rc => {
        const card = document.createElement('div');
        card.className = 'essence-card fluid-essence-card';
        card.style.cursor = 'pointer';
        const scents = Array.isArray(rc.scents) ? rc.scents : [];
        card.innerHTML = `
            <div class="essence-name">${rc.kind === 'reed' ? '🎋' : '💧'} ${esc(rc.name)}</div>
            <div class="essence-meta">${scents.map(x => esc(x.name)).join(' · ')}</div>
            <div class="essence-stars">${[1,2,3,4,5].map(i => `<span class="essence-star${i <= (rc.rating || 0) ? ' filled' : ''}">★</span>`).join('')}</div>`;
        card.onclick = () => window.dispatchEvent(new CustomEvent('navigate', { detail: `diffuser:recipe=${rc.id}` }));
        list.appendChild(card);
    });
    wrapper.appendChild(list);

    container.appendChild(wrapper);
}
