// ===================================================
// CREATE.JS - Nuova creazione (mondo Candele): cosa vuoi creare?
// Candela e diffusore a bastoncini usano le stesse essenze liposolubili.
// ===================================================
import { createTitle } from '../components.js?v=3';
import * as Store from '../store.js';

export async function renderCreate(container) {
    container.innerHTML = '';
    const wrapper = document.createElement('div');
    wrapper.className = 'lab-wrapper';

    const title = createTitle('Nuova creazione', 2);
    title.classList.add('page-title');
    wrapper.appendChild(title);

    const q = document.createElement('p');
    q.className = 'create-question';
    q.textContent = 'Cosa vuoi creare?';
    wrapper.appendChild(q);

    const wizard = Store.getWizardState();
    const hasDraft = wizard.currentStep > 0 || wizard.selectedMold || (wizard.selectedEssences || []).length > 0;

    const options = [
        { icon: '🕯️', title: 'Candela', desc: 'Scegli stampo e cera, poi la fragranza.', go: () => { Store.resetWizard(); nav('lab'); } },
        { icon: '🎋', title: 'Diffusore a bastoncini', desc: 'Scegli flacone e base, poi la fragranza.', go: () => nav('reed') }
    ];

    const grid = document.createElement('div');
    grid.className = 'create-options';
    options.forEach(o => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'create-option';
        card.innerHTML = `<span class="create-icon">${o.icon}</span><span class="create-title">${o.title}</span><span class="create-desc">${o.desc}</span>`;
        card.onclick = o.go;
        grid.appendChild(card);
    });
    wrapper.appendChild(grid);

    // Candela lasciata a metà: si può riprendere
    if (hasDraft && !wizard.editingLogId) {
        const resume = document.createElement('button');
        resume.type = 'button';
        resume.className = 'create-resume';
        resume.textContent = 'Riprendi la candela lasciata a metà →';
        resume.onclick = () => nav('lab');
        wrapper.appendChild(resume);
    }

    container.appendChild(wrapper);
}

function nav(detail) {
    window.dispatchEvent(new CustomEvent('navigate', { detail }));
}
