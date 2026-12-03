/**
 * @file proStudio.js
 * @description ShieldGuard v7.0 Pro Studio UX Engine :
 * - Barre de progression de scroll lumineuse
 * - Spotlight radial GPU sur les cartes (effet Linear/Vercel)
 * - Raccourcis clavier Power-User (Ctrl+S sauvegarde instantanée, Alt+1..5 navigation, Shift+T thème, ? HUD raccourcis)
 * - Copie en 1 clic sur les commandes slash et blocs de code
 * - Télémétrie de latence en direct sur la pastille Statut
 */
(function initShieldGuardProStudio() {
    if (window.__sgProStudioInit) return;
    window.__sgProStudioInit = true;

    // 1. Barre de progression de scroll en haut de l'écran
    const progressBar = document.createElement('div');
    progressBar.className = 'sg-scroll-progress';
    progressBar.setAttribute('aria-hidden', 'true');
    document.body.appendChild(progressBar);

    const updateProgress = () => {
        const scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
        const docHeight = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        const pct = Math.min(100, Math.max(0, (scrollTop / docHeight) * 100));
        progressBar.style.transform = `scaleX(${pct / 100})`;
    };
    window.addEventListener('scroll', updateProgress, { passive: true });
    window.addEventListener('hashchange', () => setTimeout(updateProgress, 120));

    // 2. Effet Spotlight radial GPU au survol des cartes
    document.addEventListener('pointermove', (e) => {
        const card = e.target?.closest?.('.card, .pricing-card, .feature-card, .stat-card, .guild-card');
        if (!card) return;
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
        card.style.setProperty('--my', `${e.clientY - rect.top}px`);
    }, { passive: true });

    // 3. Toast léger autonome (fallback si toast global indisponible)
    function showMiniToast(msg) {
        const container = document.getElementById('toast-container');
        if (!container) return;
        const el = document.createElement('div');
        el.className = 'toast toast-success';
        el.textContent = msg;
        container.appendChild(el);
        setTimeout(() => {
            el.style.opacity = '0';
            el.style.transform = 'translateY(8px)';
            setTimeout(() => el.remove(), 220);
        }, 2200);
    }

    // 4. Copie en 1 clic sur les commandes slash (.cmd-name) et éléments marqués
    document.addEventListener('click', (e) => {
        const cmdEl = e.target?.closest?.('.cmd-name');
        if (!cmdEl) return;
        const txt = (cmdEl.textContent || '').trim();
        if (!txt || !txt.startsWith('/')) return;
        navigator.clipboard?.writeText(txt).then(() => {
            showMiniToast(`📋 Commande ${txt} copiée !`);
        }).catch(() => {});
    });

    // 5. Modal HUD des Raccourcis Clavier (?)
    const hudBackdrop = document.createElement('div');
    hudBackdrop.className = 'modal-backdrop hidden';
    hudBackdrop.id = 'sg-shortcuts-modal';
    hudBackdrop.setAttribute('role', 'dialog');
    hudBackdrop.setAttribute('aria-modal', 'true');
    hudBackdrop.innerHTML = `
        <div class="modal-card sg-shortcuts-card">
            <div class="modal-header">
                <h3 style="margin:0;display:flex;align-items:center;gap:8px">⌨️ Raccourcis Clavier Pro</h3>
                <button type="button" class="modal-close" id="sg-close-shortcuts">&times;</button>
            </div>
            <div class="modal-body sg-shortcuts-grid">
                <div class="sg-sc-row"><span>Recherche rapide (Command Palette)</span><kbd>Ctrl + K</kbd></div>
                <div class="sg-sc-row"><span>Sauvegarder la configuration active</span><kbd>Ctrl + S</kbd></div>
                <div class="sg-sc-row"><span>Accueil / Commandes / Statut</span><kbd>Alt + 1 / 2 / 3</kbd></div>
                <div class="sg-sc-row"><span>Offres Premium & VIP / Dashboard</span><kbd>Alt + 4 / 5</kbd></div>
                <div class="sg-sc-row"><span>Changer le thème visuel du site</span><kbd>Shift + T</kbd></div>
                <div class="sg-sc-row"><span>Afficher ou masquer cette aide</span><kbd>?</kbd></div>
            </div>
        </div>
    `;
    document.body.appendChild(hudBackdrop);

    const toggleHud = (force) => {
        const shouldOpen = typeof force === 'boolean' ? force : hudBackdrop.classList.contains('hidden');
        hudBackdrop.classList.toggle('hidden', !shouldOpen);
    };
    document.getElementById('sg-close-shortcuts')?.addEventListener('click', () => toggleHud(false));
    hudBackdrop.addEventListener('click', (e) => { if (e.target === hudBackdrop) toggleHud(false); });

    // Ajoute un lien discret "⌨️ Raccourcis" dans le footer global
    const footerLinks = document.querySelector('.sg-footer-links');
    if (footerLinks && !document.getElementById('sg-open-shortcuts-btn')) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'sg-open-shortcuts-btn';
        btn.className = 'sg-footer-shortcut-btn';
        btn.textContent = '⌨️ Raccourcis (?)';
        btn.addEventListener('click', () => toggleHud(true));
        footerLinks.appendChild(btn);
    }

    // 6. Gestionnaire global des raccourcis clavier Power-User
    document.addEventListener('keydown', (e) => {
        const tag = (e.target?.tagName || '').toLowerCase();
        const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable;

        // Ctrl+S : sauvegarde instantanée dans le Dashboard (empêche "Enregistrer la page")
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
            const saveBtn = document.getElementById('btn-save-changes') || document.getElementById('btn-save-premium');
            const saveBar = document.getElementById('save-bar');
            if (saveBtn && (!saveBar || !saveBar.classList.contains('hidden') || saveBtn.id === 'btn-save-premium')) {
                e.preventDefault();
                saveBtn.click();
                showMiniToast('💾 Sauvegarde rapide déclenchée...');
            }
            return;
        }

        if (e.key === 'Escape' && !hudBackdrop.classList.contains('hidden')) {
            toggleHud(false);
            return;
        }

        if (isTyping) return;

        // Alt + 1..5 navigation ultra-rapide
        if (e.altKey && !e.ctrlKey && !e.metaKey) {
            const routes = { '1': '#home', '2': '#commands', '3': '#status', '4': '#premium', '5': '#profile' };
            if (routes[e.key]) {
                e.preventDefault();
                window.location.hash = routes[e.key];
            }
            return;
        }

        // Shift + T : cycle thème visuel
        if (e.shiftKey && e.key.toLowerCase() === 't') {
            e.preventDefault();
            document.getElementById('btn-theme-cycle')?.click();
            return;
        }

        // ? : HUD Raccourcis
        if (e.key === '?') {
            e.preventDefault();
            toggleHud();
        }
    });

    // 7. Mesure live de latence API sur la pastille Statut (uniquement quand le flux SSE est actif)
    async function probeLiveLatency() {
        const pill = document.getElementById('live-status-pill');
        if (!pill || !window.SHIELDGUARD_CONFIG?.API_URL) return;
        const stats = window.ShieldGuardAPI?.getStats?.();
        if (stats && stats.source === 'snapshot') {
            pill.title = 'ShieldGuard • Mode Statique GitHub Pages actif';
            return;
        }
        const t0 = performance.now();
        try {
            const res = await fetch(`${window.SHIELDGUARD_CONFIG.API_URL}/api/health`, { cache: 'no-store' });
            const ms = Math.round(performance.now() - t0);
            if (res.ok) {
                pill.title = `ShieldGuard API opérationnelle • Latence : ${ms} ms`;
            }
        } catch {}
    }
    setTimeout(probeLiveLatency, 2500);
    setInterval(probeLiveLatency, 60000);
})();
