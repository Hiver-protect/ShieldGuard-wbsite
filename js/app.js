/**
 * @file app.js
 * @description Application SPA complète ShieldGuard v6.0 : Accueil Temps Réel, Explorateur 33 Commandes, Profil Utilisateur & Dashboard Multi-Serveurs.
 */

(() => {
    const API = window.ShieldGuardAPI;
    const CFG = window.SHIELDGUARD_CONFIG;

    let lang = localStorage.getItem('sg_lang') || 'fr';
    let session = null; // { user, profile, guilds, mode }
    let activeGuildId = null;
    let activeGuildData = null;
    let activeTab = 'overview';
    let draftSection = null;
    let draftPayload = null;
    let cmdFilter = 'all';
    let cmdQuery = '';
    let guildFilter = 'all';
    let guildQuery = '';

    const $ = (id) => document.getElementById(id);

    function esc(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatUptime(ms) {
        const s = Math.max(0, Math.floor((ms || 0) / 1000));
        const d = Math.floor(s / 86400);
        const h = Math.floor((s % 86400) / 3600);
        const m = Math.floor((s % 3600) / 60);
        if (d > 0) return `${d}j ${h}h ${m}m`;
        if (h > 0) return `${h}h ${m}m`;
        return `${m}m ${s % 60}s`;
    }

    function hexToRgb(hex) {
        const clean = (hex || '#ED4245').replace('#', '');
        if (!/^[0-9a-fA-F]{6}$/.test(clean)) return '237, 66, 69';
        const n = parseInt(clean, 16);
        return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
    }

    function applyUserTheme(profile) {
        const accent = profile?.accent || '#ED4245';
        document.documentElement.style.setProperty('--accent', accent);
        document.documentElement.style.setProperty('--accent-rgb', hexToRgb(accent));
        document.body.classList.toggle('compact', Boolean(profile?.compact));
    }

    function toast(msg, type = 'success') {
        const box = $('toast-container');
        const el = document.createElement('div');
        el.className = `toast ${type === 'error' ? 'error' : ''}`;
        el.textContent = msg;
        box.appendChild(el);
        setTimeout(() => {
            el.style.opacity = '0';
            setTimeout(() => el.remove(), 220);
        }, 3200);
    }

    function showSaveBar(section, payload) {
        draftSection = section;
        draftPayload = payload;
        $('save-bar').classList.remove('hidden');
        $('save-bar-text').textContent = lang === 'en'
            ? '⚠️ You have unsaved changes'
            : '⚠️ Modifications non enregistrées';
    }

    function hideSaveBar() {
        draftSection = null;
        draftPayload = null;
        $('save-bar').classList.add('hidden');
    }

    // ==========================================
    // 🧭 NAVBAR & LIVE TELEMETRY
    // ==========================================
    function renderNavbarAuth() {
        const area = $('auth-area');
        $('lang-toggle').textContent = lang.toUpperCase();
        document.querySelectorAll('[data-i18n]').forEach(el => {
            const k = el.getAttribute('data-i18n');
            const dict = {
                'nav.home': lang === 'en' ? 'Home' : 'Accueil',
                'nav.commands': lang === 'en' ? 'Commands' : 'Commandes',
                'nav.dashboard': 'Dashboard',
                'nav.support': 'Support'
            };
            if (dict[k]) el.textContent = dict[k];
        });

        if (session?.user) {
            area.innerHTML = `
                <a href="#profile" class="user-chip" title="${esc(session.user.globalName)}">
                    <img src="${esc(session.user.avatar)}" alt="">
                    <span>${esc(session.user.globalName)}</span>
                </a>
            `;
        } else {
            area.innerHTML = `
                <button class="btn btn-discord btn-sm" id="btn-login-nav">
                    ${lang === 'en' ? 'Sign In' : 'Se connecter'}
                </button>
            `;
            $('btn-login-nav')?.addEventListener('click', openConnectModal);
        }
    }

    function formatRelativeAgo(ts) {
        if (!ts) return '—';
        const diff = Math.max(0, Math.floor((Date.now() - new Date(ts).getTime()) / 1000));
        if (diff < 5) return lang === 'en' ? 'just now' : 'à l\'instant';
        if (diff < 60) return lang === 'en' ? `${diff}s ago` : `il y a ${diff}s`;
        const m = Math.floor(diff / 60);
        if (m < 60) return lang === 'en' ? `${m}m ago` : `il y a ${m} min`;
        const h = Math.floor(m / 60);
        if (h < 24) return lang === 'en' ? `${h}h ago` : `il y a ${h}h`;
        return lang === 'en' ? `${Math.floor(h / 24)}d ago` : `il y a ${Math.floor(h / 24)}j`;
    }

    function buildPingSparkline(history) {
        if (!Array.isArray(history) || history.length < 2) {
            return `<svg class="sparkline-svg" viewBox="0 0 240 44"><line x1="0" y1="22" x2="240" y2="22" stroke="rgba(255,255,255,0.12)" stroke-dasharray="4 4" stroke-width="1.5"/></svg>`;
        }
        const max = Math.max(80, ...history);
        const min = Math.min(0, ...history);
        const span = Math.max(1, max - min);
        const pts = history.map((v, i) => {
            const x = (i / (history.length - 1)) * 240;
            const y = 38 - ((v - min) / span) * 32;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
        });
        const areaPts = `0,44 ${pts.join(' ')} 240,44`;
        return `
            <svg class="sparkline-svg" viewBox="0 0 240 44" preserveAspectRatio="none">
                <defs>
                    <linearGradient id="pingGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="#2ECC71" stop-opacity="0.38"/>
                        <stop offset="100%" stop-color="#2ECC71" stop-opacity="0"/>
                    </linearGradient>
                </defs>
                <polygon points="${areaPts}" fill="url(#pingGrad)"/>
                <polyline points="${pts.join(' ')}" fill="none" stroke="#2ECC71" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
        `;
    }

    function updateLiveTelemetryUI(stats) {
        const isEn = lang === 'en';
        const pill = $('live-status-pill');
        const txt = $('live-pill-text');
        const dot = $('live-dot');
        if (pill && txt) {
            if (stats.connected && stats.ping !== null) {
                pill.classList.remove('demo');
                txt.textContent = `LIVE • ${stats.ping}ms`;
                if (dot) dot.style.background = 'var(--success)';
            } else {
                pill.classList.add('demo');
                txt.textContent = isEn ? 'Syncing...' : 'Synchro live...';
                if (dot) dot.style.background = '#F1C40F';
            }
        }

        const setEl = (id, val) => { const e = $(id); if (e) e.textContent = val; };
        const hasLive = Boolean(stats.connected);

        setEl('stat-servers', hasLive && stats.servers !== null ? stats.servers.toLocaleString() : '—');
        setEl('stat-members', hasLive && stats.members !== null ? stats.members.toLocaleString() : '—');

        const pingEl = $('stat-ping');
        if (pingEl) {
            if (hasLive && stats.ping !== null) {
                pingEl.textContent = `${stats.ping} ms`;
                pingEl.style.color = stats.ping < 150 ? 'var(--success)' : (stats.ping < 280 ? 'var(--warning)' : 'var(--danger)');
            } else {
                pingEl.textContent = '—';
                pingEl.style.color = 'var(--text-muted)';
            }
        }

        setEl('stat-uptime', hasLive && stats.uptimeMs !== null ? formatUptime(stats.uptimeMs) : '—');
        setEl('stat-commands', String(stats.commands || 33));
        setEl('stat-events', String(stats.events || 25));
        setEl('stat-ram', hasLive && stats.ramBotMB !== null
            ? `${stats.ramBotMB} MB RAM${stats.cpuLoad !== null ? ` • CPU ${stats.cpuLoad}` : ''}`
            : (isEn ? 'Waiting for live bot' : 'En attente du bot'));
        setEl('stat-sync-age', hasLive && stats.lastSyncAt
            ? `${stats.source === 'sse' ? 'SSE' : 'LIVE'} • ${formatRelativeAgo(stats.lastSyncAt)}`
            : (isEn ? 'Connecting to bot...' : 'Connexion au bot...'));

        const badge = $('stat-live-badge');
        if (badge) {
            badge.className = `badge ${hasLive ? 'badge-success' : 'badge-warning'}`;
            badge.textContent = hasLive
                ? (stats.source === 'sse' ? '🟢 LIVE SSE' : '🟢 LIVE SYNC')
                : (isEn ? '⏳ WAITING' : '⏳ SYNCHRO');
        }

        const bar = $('stat-ram-bar');
        if (bar) bar.style.width = `${hasLive && stats.ramHostPercent !== null ? Math.min(100, stats.ramHostPercent) : 0}%`;

        const spark = $('stat-sparkline');
        if (spark) spark.innerHTML = buildPingSparkline(stats.pingHistory);

        const inviteBtn = $('hero-invite-btn');
        if (inviteBtn && stats.inviteUrl) inviteBtn.href = stats.inviteUrl;

        const botAvatar = $('telemetry-bot-avatar');
        if (botAvatar && stats.avatar) {
            botAvatar.src = stats.avatar;
            botAvatar.classList.remove('hidden');
        }
    }

    // ==========================================
    // 🔐 DISCORD OAUTH2 MODAL
    // ==========================================
    function openConnectModal() {
        const isEn = lang === 'en';
        $('modal-connect-title').textContent = isEn ? 'Sign in to ShieldGuard' : 'Connexion à ShieldGuard';
        $('modal-connect-sub').textContent = isEn
            ? 'Sign in with your Discord account to access your profile and manage your servers in real time.'
            : 'Connectez votre compte Discord pour accéder à votre profil et gérer vos serveurs en temps réel.';
        $('btn-oauth-label').textContent = isEn ? 'Sign in with Discord' : 'Se connecter avec Discord';
        $('connect-modal').classList.remove('hidden');
    }

    function closeConnectModal() {
        $('connect-modal').classList.add('hidden');
    }

    // ==========================================
    // 🏠 VIEW: HOME / LANDING PAGE
    // ==========================================
    function renderHome() {
        const s = API.getStats();
        const isEn = lang === 'en';
        const inviteUrl = s.inviteUrl || CFG.DEFAULT_INVITE_URL;

        const features = [
            { icon: '🛡️', title: isEn ? 'Anti-Raid, Anti-Nuke & Quarantine' : 'Anti-Raid, Anti-Nuke & Quarantaine', desc: isEn ? '24/7 real-time defense, automatic role-saving quarantine, ServerGuard channel/role rollback and Honeypot trap.' : 'Défense 24/7 en direct, quarantaine avec sauvegarde des rôles, rollback ServerGuard salons/rôles et piège Honeypot.' },
            { icon: '🎫', title: isEn ? 'Tickets Pro Studio & Auto-Setup' : 'Tickets Pro Studio & Auto-Setup', desc: isEn ? '1-click setup, live visual studio, up to 10 custom categories, Dropdown or Buttons mode, Claim/Lock/Rename & transcripts.' : 'Setup en 1 clic, studio visuel en direct, jusqu\'à 10 catégories custom, mode Menu ou Boutons, Claim/Lock/Rename et archives.' },
            { icon: '💾', title: isEn ? 'Full Backups & Instant Restore' : 'Backups Complets & Restauration', desc: isEn ? 'Full snapshots of roles, categories, channels and permissions with native autocomplete and DM reports.' : 'Sauvegardes complètes des rôles, catégories, salons et permissions avec autocomplétion et rapport MP.' },
            { icon: '🔊', title: isEn ? 'Private TempVoice & 6-Flow Logs' : 'Vocaux Privés & Logs 6 Flux', desc: isEn ? 'Join-to-Create private voice rooms with 10 interactive controls + 6 dedicated audit log streams and Invite Tracker.' : 'Salons vocaux privés auto avec panneau 10 boutons + 6 flux de logs dédiés et suivi d\'invitations anti-alts.' },
            { icon: '🏆', title: isEn ? 'Levels, Starboard & Auto-Responder' : 'Niveaux XP, Starboard & Auto-Réponses', desc: isEn ? 'Styled XP rank cards, role rewards, Hall of Fame, giveaways, live polls, birthdays, suggestions and custom triggers.' : 'Cartes de rang XP, rôles récompenses, Starboard, giveaways, sondages, anniversaires, suggestions et auto-réponses.' },
            { icon: '⚡', title: isEn ? 'Personal Profiles & Real-Time Web Panel' : 'Profils Utilisateurs & Panel Web Live', desc: isEn ? 'Each Discord admin gets their own profile to manage all their servers in real time with instant Discord synchronization.' : 'Chaque utilisateur possède son propre profil pour gérer tous ses serveurs en temps réel avec synchro Discord instantanée.' }
        ];

        $('app-root').innerHTML = `
            <div class="container">
                <section class="hero">
                    <div>
                        <div class="hero-eyebrow">⚡ ShieldGuard v6.0 MAX • ${isEn ? 'Real-Time Web Dashboard' : 'Dashboard Web Temps Réel'}</div>
                        <h1>${isEn ? 'Protect & Manage your Discord Server ' : 'Protégez & Gérez votre Serveur Discord '}<span class="gradient-text">${isEn ? 'in Real Time.' : 'en Temps Réel.'}</span></h1>
                        <p class="hero-desc">
                            ${isEn
                                ? 'All-in-one proactive security, Tickets Pro Studio, Backups, Private Voice, 6-category Logs and Community suite — with a personal web profile to manage all your servers from anywhere.'
                                : 'Sécurité proactive 24/7, Studio Tickets Pro, Backups, Vocaux Privés, Logs 6 catégories et suite communautaire — avec un profil personnel pour gérer tous vos serveurs en direct.'}
                        </p>
                        <div class="hero-cta">
                            <button class="btn btn-primary btn-lg" id="hero-open-dash">
                                🚀 ${session ? (isEn ? 'Open My Dashboard' : 'Ouvrir mon Dashboard') : (isEn ? 'Login & Manage Servers' : 'Gérer mes Serveurs')}
                            </button>
                            <a href="${esc(inviteUrl)}" target="_blank" rel="noopener" class="btn btn-secondary btn-lg" id="hero-invite-btn">
                                ➕ ${isEn ? 'Invite ShieldGuard' : 'Inviter ShieldGuard'}
                            </a>
                            <a href="#commands" class="btn btn-ghost btn-lg">
                                📦 ${isEn ? '33 Commands' : '33 Commandes'}
                            </a>
                        </div>
                    </div>

                    <div class="live-telemetry-card">
                        <div class="card-header" style="margin-bottom:8px">
                            <div class="telemetry-bot-head">
                                <img id="telemetry-bot-avatar" class="telemetry-bot-avatar ${s.avatar ? '' : 'hidden'}" src="${esc(s.avatar || '')}" alt="">
                                <span class="pulse-dot"></span>
                                <div>
                                    <strong style="display:block;line-height:1.1">${isEn ? 'REAL-TIME TELEMETRY' : 'TÉLÉMÉTRIE TEMPS RÉEL'}</strong>
                                    <span class="muted mono" style="font-size:0.72rem" id="stat-sync-age">${s.connected ? formatRelativeAgo(s.lastSyncAt) : (isEn ? 'Connecting to bot...' : 'Connexion au bot...')}</span>
                                </div>
                            </div>
                            <span class="badge ${s.connected ? 'badge-success' : 'badge-warning'}" id="stat-live-badge">${s.connected ? '🟢 LIVE' : '⏳ SYNCHRO'}</span>
                        </div>

                        <div class="telemetry-grid">
                            <div class="metric-box">
                                <div class="metric-label">🏰 ${isEn ? 'Protected Servers' : 'Serveurs Protégés'}</div>
                                <div class="metric-value" id="stat-servers">${s.connected && s.servers !== null ? s.servers.toLocaleString() : '—'}</div>
                            </div>
                            <div class="metric-box">
                                <div class="metric-label">👥 ${isEn ? 'Protected Members' : 'Membres Protégés'}</div>
                                <div class="metric-value" id="stat-members">${s.connected && s.members !== null ? s.members.toLocaleString() : '—'}</div>
                            </div>
                            <div class="metric-box">
                                <div class="metric-label">📡 ${isEn ? 'Discord Latency' : 'Latence Discord'}</div>
                                <div class="metric-value" id="stat-ping">${s.connected && s.ping !== null ? `${s.ping} ms` : '—'}</div>
                            </div>
                            <div class="metric-box">
                                <div class="metric-label">⏱️ ${isEn ? 'Live Uptime' : 'Uptime Live'}</div>
                                <div class="metric-value" id="stat-uptime">${s.connected && s.uptimeMs !== null ? formatUptime(s.uptimeMs) : '—'}</div>
                            </div>
                        </div>

                        <div class="sparkline-box">
                            <div class="sparkline-head">
                                <span>📈 ${isEn ? 'Live WebSocket Latency' : 'Courbe de Latence WebSocket'}</span>
                                <span class="mono">Node • v${esc(s.version || '6.0.0')}</span>
                            </div>
                            <div id="stat-sparkline">${buildPingSparkline(s.pingHistory)}</div>
                        </div>

                        <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border)">
                            <div style="display:flex;justify-content:space-between;font-size:0.8rem">
                                <span class="muted">📦 <strong id="stat-commands">${s.commands || 33}</strong> ${isEn ? 'Commands' : 'Commandes'} • <strong id="stat-events">${s.events || 25}</strong> Events</span>
                                <span class="mono" id="stat-ram">${s.connected && s.ramBotMB !== null ? `${s.ramBotMB} MB RAM` : (isEn ? 'Waiting for live bot' : 'En attente du bot')}</span>
                            </div>
                            <div class="progress-track">
                                <div class="progress-fill" id="stat-ram-bar" style="width:${s.connected && s.ramHostPercent !== null ? Math.min(100, s.ramHostPercent) : 0}%"></div>
                            </div>
                        </div>

                        <div style="margin-top:16px;padding-top:12px;border-top:1px solid var(--border)">
                            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
                                <span class="small" style="font-weight:700">⚡ ${isEn ? 'Live Bot Updates' : 'Dernières Mises à Jour en Direct'}</span>
                                <span class="badge badge-info">v6.0</span>
                            </div>
                            <div class="updates-feed" id="live-updates-feed">
                                <div class="muted small">${isEn ? 'Loading live updates...' : 'Chargement des mises à jour...'}</div>
                            </div>
                        </div>
                    </div>
                </section>

                <div class="section-head">
                    <h2>${isEn ? 'Everything your server needs, in one panel' : 'Tout ce dont votre serveur a besoin, en un seul panel'}</h2>
                    <p class="muted">${isEn ? 'Every user gets their own profile to configure their servers live without touching a single config file.' : 'Chaque utilisateur dispose de son profil personnel pour configurer ses serveurs en temps réel.'}</p>
                </div>

                <section class="bento-grid">
                    ${features.map(f => `
                        <div class="feature-card">
                            <div class="feature-icon">${f.icon}</div>
                            <h3>${esc(f.title)}</h3>
                            <p>${esc(f.desc)}</p>
                        </div>
                    `).join('')}
                </section>
            </div>
            <footer class="site-footer">
                🛡️ ShieldGuard v6.0 • ${isEn ? 'Real-Time Discord Protection & Server Dashboard' : 'Protection Discord 24/7 & Dashboard Web Temps Réel'}
            </footer>
        `;

        $('hero-open-dash')?.addEventListener('click', () => {
            if (session) window.location.hash = '#profile';
            else openConnectModal();
        });

        updateLiveTelemetryUI(API.getStats());

        API.getRecentBotUpdates().then(updates => {
            const feed = $('live-updates-feed');
            if (!feed) return;
            if (!updates.length) {
                feed.innerHTML = `<div class="muted small">${isEn ? 'All systems up to date.' : 'Tous les systèmes sont à jour.'}</div>`;
                return;
            }
            feed.innerHTML = updates.slice(0, 3).map(u => `
                <div class="update-row">
                    <span class="update-sha">${esc(u.sha)}</span>
                    <span class="update-msg" title="${esc(u.message)}">${esc(u.message)}</span>
                    <span class="muted mono" style="font-size:0.72rem;flex-shrink:0">${formatRelativeAgo(u.date)}</span>
                </div>
            `).join('');
        });
    }

    // ==========================================
    // 📦 VIEW: COMMANDS EXPLORER
    // ==========================================
    async function renderCommands() {
        const isEn = lang === 'en';
        const commands = await API.getCommands();
        const cats = [
            { id: 'all', label: isEn ? `All (${commands.length})` : `Tout (${commands.length})` },
            { id: 'security', label: isEn ? '🛡️ Security' : '🛡️ Sécurité' },
            { id: 'tickets', label: '🎫 Tickets Pro' },
            { id: 'voice', label: isEn ? '🔊 Voice & Logs' : '🔊 Vocaux & Logs' },
            { id: 'community', label: isEn ? '🏆 Community' : '🏆 Communauté' },
            { id: 'mod', label: isEn ? '⚖️ Moderation' : '⚖️ Modération' },
            { id: 'config', label: '⚙️ Config' }
        ];

        const filtered = commands.filter(c => {
            if (cmdFilter !== 'all' && c.cat !== cmdFilter) return false;
            if (cmdQuery) {
                const q = cmdQuery.toLowerCase();
                return c.name.includes(q)
                    || (c.fr || '').toLowerCase().includes(q)
                    || (c.en || '').toLowerCase().includes(q)
                    || (c.subs || []).some(s => s.includes(q));
            }
            return true;
        });

        $('app-root').innerHTML = `
            <div class="container">
                <div style="margin-bottom:24px">
                    <h1 style="margin:0 0 8px;font-size:2rem">📦 ${isEn ? 'Slash Commands Explorer' : 'Explorateur des Commandes Slash'}</h1>
                    <p class="muted" style="margin:0">${isEn ? 'All 33 bilingual ShieldGuard v6.0 commands with native Discord autocompletion.' : 'Les 33 commandes bilingues de ShieldGuard v6.0 avec autocomplétion Discord native.'}</p>
                </div>

                <div class="filter-bar">
                    <div class="pill-group">
                        ${cats.map(c => `<button class="pill ${cmdFilter === c.id ? 'active' : ''}" data-cmd-cat="${c.id}">${c.label}</button>`).join('')}
                    </div>
                    <input type="search" id="cmd-search" class="input" style="max-width:290px" value="${esc(cmdQuery)}" placeholder="${isEn ? 'Search a command...' : 'Rechercher une commande...'}">
                </div>

                <div class="cmd-grid">
                    ${filtered.map(c => `
                        <div class="cmd-card">
                            <div style="display:flex;justify-content:space-between;align-items:center">
                                <span class="cmd-name">/${esc(c.name)}</span>
                                ${c.subs?.length ? `<span class="badge badge-info">${c.subs.length} sub</span>` : ''}
                            </div>
                            <p class="muted small" style="margin:8px 0 0;line-height:1.5">${esc(isEn ? c.en : c.fr)}</p>
                            ${c.subs?.length ? `<div class="sub-tags">${c.subs.map(s => `<span class="sub-tag">${esc(s)}</span>`).join('')}</div>` : ''}
                        </div>
                    `).join('')}
                </div>
            </div>
        `;

        document.querySelectorAll('[data-cmd-cat]').forEach(btn => {
            btn.addEventListener('click', () => {
                cmdFilter = btn.getAttribute('data-cmd-cat');
                renderCommands();
            });
        });
        $('cmd-search')?.addEventListener('input', (e) => {
            cmdQuery = e.target.value;
            renderCommands();
            const inp = $('cmd-search');
            if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
        });
    }

    // ==========================================
    // 👤 VIEW: USER PROFILE & MY SERVERS
    // ==========================================
    async function renderProfile() {
        const isEn = lang === 'en';
        if (!session) {
            $('app-root').innerHTML = `
                <div class="container" style="max-width:680px;text-align:center;padding-top:70px">
                    <div class="card" style="padding:40px 28px">
                        <div style="font-size:3rem;margin-bottom:12px">🛡️</div>
                        <h1 style="margin:0 0 10px">${isEn ? 'Sign in to access your Profile & Servers' : 'Connectez-vous pour accéder à votre Profil & vos Serveurs'}</h1>
                        <p class="muted" style="margin:0 0 24px">
                            ${isEn
                                ? 'Each Discord user gets their own profile to manage all servers where they have Administrator or Manage Server permission.'
                                : 'Chaque utilisateur Discord dispose de son propre profil pour gérer en temps réel tous les serveurs où il est Administrateur.'}
                        </p>
                        <button class="btn btn-discord btn-lg" id="btn-open-auth-center">🔐 ${isEn ? 'Sign in with Discord' : 'Se connecter avec Discord'}</button>
                    </div>
                </div>
            `;
            $('btn-open-auth-center')?.addEventListener('click', openConnectModal);
            return;
        }

        const { user, profile, guilds } = session;
        const pinned = new Set(profile?.pinnedGuilds || []);
        const filteredGuilds = (guilds || [])
            .filter(g => {
                if (guildFilter === 'active' && !g.botPresent) return false;
                if (guildFilter === 'invite' && g.botPresent) return false;
                if (guildQuery && !g.name.toLowerCase().includes(guildQuery.toLowerCase())) return false;
                return true;
            })
            .sort((a, b) => Number(pinned.has(b.id)) - Number(pinned.has(a.id)) || Number(b.botPresent) - Number(a.botPresent));

        $('app-root').innerHTML = `
            <div class="container">
                <div class="card profile-banner-card">
                    <div class="profile-cover" style="background:linear-gradient(135deg, ${esc(profile?.accent || '#ED4245')}, #5865F2)"></div>
                    <div class="profile-body">
                        <div class="profile-identity">
                            <img class="profile-avatar" src="${esc(user.avatar)}" alt="">
                            <div>
                                <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                                    <h2 style="margin:0;font-size:1.5rem">${esc(user.globalName)}</h2>
                                    <span class="badge badge-success">🟢 DISCORD</span>
                                </div>
                                <div class="muted small mono">@${esc(user.username)} • ID ${esc(user.id)}</div>
                            </div>
                        </div>
                        <div style="display:flex;gap:10px;flex-wrap:wrap">
                            <button class="btn btn-danger btn-sm" id="btn-logout">🚪 ${isEn ? 'Sign Out' : 'Déconnexion'}</button>
                        </div>
                    </div>
                </div>

                <div class="profile-grid">
                    <!-- Personal Profile Settings -->
                    <div class="card">
                        <div class="card-header">
                            <h3 class="card-title">👤 ${isEn ? 'My Personal Profile' : 'Mon Profil Personnel'}</h3>
                        </div>
                        <div class="form-group">
                            <label class="form-label">${isEn ? 'Staff Bio / Personal Notes' : 'Bio / Notes Personnelles'}</label>
                            <textarea id="prof-bio" class="textarea" placeholder="${isEn ? 'Your role, notes...' : 'Votre rôle, notes d\'administration...'}">${esc(profile?.bio || '')}</textarea>
                        </div>
                        <div class="form-group">
                            <label class="form-label">${isEn ? 'Dashboard Accent Color' : 'Couleur d\'Accent du Panel'}</label>
                            <div class="color-swatches">
                                ${CFG.ACCENT_PRESETS.map(c => `
                                    <button class="swatch ${(profile?.accent || '#ED4245').toUpperCase() === c.hex ? 'active' : ''}"
                                        style="background:${c.hex}" title="${c.name}" data-accent="${c.hex}"></button>
                                `).join('')}
                            </div>
                        </div>
                        <div class="form-group">
                            <label class="form-label">${isEn ? 'Interface Language' : 'Langue de l\'Interface'}</label>
                            <select id="prof-lang" class="select">
                                <option value="fr" ${lang === 'fr' ? 'selected' : ''}>🇫🇷 Français</option>
                                <option value="en" ${lang === 'en' ? 'selected' : ''}>🇬🇧 English</option>
                            </select>
                        </div>
                        <div class="toggle-row">
                            <div>
                                <div class="toggle-title">${isEn ? 'Compact Mode' : 'Mode Compact'}</div>
                                <div class="toggle-desc">${isEn ? 'Denser cards and tables' : 'Cartes et grilles plus compactes'}</div>
                            </div>
                            <label class="switch">
                                <input type="checkbox" id="prof-compact" ${profile?.compact ? 'checked' : ''}>
                                <span class="slider"></span>
                            </label>
                        </div>
                        <button class="btn btn-primary btn-full" style="margin-top:14px" id="btn-save-profile">
                            💾 ${isEn ? 'Save My Profile' : 'Sauvegarder mon Profil'}
                        </button>
                    </div>

                    <!-- My Manageable Servers -->
                    <div>
                        <div class="filter-bar">
                            <div>
                                <h2 style="margin:0 0 4px;font-size:1.35rem">🏰 ${isEn ? 'My Manageable Servers' : 'Mes Serveurs Administrables'}</h2>
                                <span class="muted small">${guilds.length} ${isEn ? 'server(s) linked to your profile' : 'serveur(s) liés à votre profil'}</span>
                            </div>
                            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
                                <button class="pill ${guildFilter === 'all' ? 'active' : ''}" data-gfilter="all">${isEn ? 'All' : 'Tous'}</button>
                                <button class="pill ${guildFilter === 'active' ? 'active' : ''}" data-gfilter="active">${isEn ? 'Active' : 'Actifs'}</button>
                                <button class="pill ${guildFilter === 'invite' ? 'active' : ''}" data-gfilter="invite">${isEn ? 'To Invite' : 'À inviter'}</button>
                                <input type="search" id="guild-search" class="input" style="width:190px;padding:7px 11px" value="${esc(guildQuery)}" placeholder="${isEn ? 'Filter servers...' : 'Filtrer...'}">
                            </div>
                        </div>

                        <div class="guild-grid">
                            ${filteredGuilds.map(g => {
                                const initials = g.name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
                                const isPinned = pinned.has(g.id);
                                return `
                                    <div class="guild-card">
                                        <div class="guild-head">
                                            <div class="guild-icon">
                                                ${g.icon ? `<img src="${esc(g.icon)}" alt="">` : esc(initials)}
                                            </div>
                                            <div style="flex:1;min-width:0">
                                                <div style="font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(g.name)}</div>
                                                <div class="muted small">
                                                    ${g.botPresent ? `👥 ${(g.memberCount || 0).toLocaleString()} • 🛡️ ${g.securityScore ?? 0}/100` : (isEn ? 'ShieldGuard not added yet' : 'ShieldGuard non présent')}
                                                </div>
                                            </div>
                                            <button class="btn-icon" data-pin-guild="${esc(g.id)}" title="${isEn ? 'Pin server' : 'Épingler'}">${isPinned ? '⭐' : '☆'}</button>
                                        </div>
                                        <div style="display:flex;gap:8px;align-items:center;justify-content:space-between">
                                            <span class="badge ${g.botPresent ? 'badge-success' : 'badge-warning'}">${g.botPresent ? (isEn ? '🟢 ACTIVE' : '🟢 ACTIF') : (isEn ? '➕ SETUP' : '➕ INVITER')}</span>
                                            ${g.botPresent
                                                ? `<a href="#dashboard/${esc(g.id)}" class="btn btn-primary btn-sm">⚙️ ${isEn ? 'Manage Server' : 'Gérer le serveur'}</a>`
                                                : `<a href="${esc(g.inviteUrl || CFG.DEFAULT_INVITE_URL)}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">➕ ${isEn ? 'Invite Bot' : 'Inviter le Bot'}</a>`
                                            }
                                        </div>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>
                </div>
            </div>
        `;

        $('btn-logout')?.addEventListener('click', () => {
            API.logout();
            session = null;
            applyUserTheme({});
            renderNavbarAuth();
            toast(isEn ? 'Signed out cleanly.' : 'Déconnexion effectuée.');
            window.location.hash = '#home';
        });

        let selectedAccent = profile?.accent || '#ED4245';
        document.querySelectorAll('[data-accent]').forEach(sw => {
            sw.addEventListener('click', () => {
                selectedAccent = sw.getAttribute('data-accent');
                document.querySelectorAll('[data-accent]').forEach(x => x.classList.remove('active'));
                sw.classList.add('active');
                applyUserTheme({ ...profile, accent: selectedAccent });
            });
        });

        $('btn-save-profile')?.addEventListener('click', async () => {
            try {
                const newLang = $('prof-lang').value;
                const updated = await API.updateProfile({
                    bio: $('prof-bio').value,
                    accent: selectedAccent,
                    lang: newLang,
                    compact: $('prof-compact').checked
                });
                session.profile = updated;
                lang = updated.lang;
                localStorage.setItem('sg_lang', lang);
                applyUserTheme(updated);
                renderNavbarAuth();
                toast(lang === 'en' ? '✅ Profile saved!' : '✅ Profil sauvegardé en temps réel !');
                renderProfile();
            } catch (err) {
                toast(err.message, 'error');
            }
        });

        document.querySelectorAll('[data-pin-guild]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const gid = btn.getAttribute('data-pin-guild');
                const set = new Set(session.profile?.pinnedGuilds || []);
                if (set.has(gid)) set.delete(gid); else set.add(gid);
                session.profile = await API.updateProfile({ pinnedGuilds: Array.from(set) });
                renderProfile();
            });
        });

        document.querySelectorAll('[data-gfilter]').forEach(btn => {
            btn.addEventListener('click', () => {
                guildFilter = btn.getAttribute('data-gfilter');
                renderProfile();
            });
        });
        $('guild-search')?.addEventListener('input', (e) => {
            guildQuery = e.target.value;
            renderProfile();
            const inp = $('guild-search');
            if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
        });
    }

    // ==========================================
    // 🎛️ VIEW: FULL SERVER MANAGEMENT DASHBOARD
    // ==========================================
    async function renderDashboard(guildId) {
        if (!session) {
            window.location.hash = '#profile';
            return;
        }
        hideSaveBar();
        if (activeGuildId !== guildId || !activeGuildData) {
            activeGuildId = guildId;
            $('app-root').innerHTML = `<div class="container" style="text-align:center;padding-top:90px"><p class="muted">⏳ Chargement du serveur en temps réel...</p></div>`;
            try {
                activeGuildData = await API.getGuildOverview(guildId);
            } catch (err) {
                toast(err.message, 'error');
                window.location.hash = '#profile';
                return;
            }
        }
        renderDashboardFrame();
    }

    function channelOptions(list, selectedId, prefix = '#') {
        const noneLabel = lang === 'en' ? '— Not configured —' : '— Non configuré —';
        return `<option value="">${noneLabel}</option>` +
            (list || []).map(c => `<option value="${esc(c.id)}" ${c.id === selectedId ? 'selected' : ''}>${prefix}${esc(c.name)}</option>`).join('');
    }

    function roleOptions(list, selectedId) {
        const noneLabel = lang === 'en' ? '— None —' : '— Aucun —';
        return `<option value="">${noneLabel}</option>` +
            (list || []).map(r => `<option value="${esc(r.id)}" ${r.id === selectedId ? 'selected' : ''}>@${esc(r.name)}</option>`).join('');
    }

    function renderDashboardFrame() {
        const isEn = lang === 'en';
        const d = activeGuildData;
        const g = d.guild;
        const initials = g.name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
        const tabs = [
            { id: 'overview', icon: '📊', label: isEn ? 'Overview & Audit' : 'Vue d\'Ensemble' },
            { id: 'security', icon: '🛡️', label: isEn ? 'Security & Guard' : 'Sécurité & Guard' },
            { id: 'automod', icon: '🤖', label: isEn ? 'Auto-Moderation' : 'Auto-Modération' },
            { id: 'tickets', icon: '🎫', label: 'Tickets Pro Studio' },
            { id: 'voicelogs', icon: '🔊', label: isEn ? 'TempVoice & Logs' : 'Vocaux & 6 Logs' },
            { id: 'welcome', icon: '👋', label: isEn ? 'Welcome & Roles' : 'Bienvenue & Rôles' },
            { id: 'community', icon: '🏆', label: isEn ? 'Community & Tools' : 'Communauté & Outils' }
        ];

        $('app-root').innerHTML = `
            <div class="dash-layout">
                <aside class="dash-sidebar">
                    <div class="sidebar-guild">
                        <div class="guild-icon">
                            ${g.icon ? `<img src="${esc(g.icon)}" alt="">` : esc(initials)}
                        </div>
                        <div style="min-width:0">
                            <div style="font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(g.name)}</div>
                            <div class="muted small">🛡️ ${d.audit?.score ?? 0}/100 • 👥 ${(g.memberCount || 0).toLocaleString()}</div>
                        </div>
                    </div>
                    ${tabs.map(t => `
                        <button class="sidebar-btn ${activeTab === t.id ? 'active' : ''}" data-dash-tab="${t.id}">
                            <span>${t.icon}</span><span>${esc(t.label)}</span>
                        </button>
                    `).join('')}
                    <div style="border-top:1px solid var(--border);margin-top:8px;padding-top:10px">
                        <a href="#profile" class="sidebar-btn" style="text-decoration:none">↩️ ${isEn ? 'Switch Server' : 'Changer de Serveur'}</a>
                    </div>
                </aside>

                <section class="dash-content" id="dash-tab-body"></section>
            </div>
        `;

        document.querySelectorAll('[data-dash-tab]').forEach(btn => {
            btn.addEventListener('click', () => {
                hideSaveBar();
                activeTab = btn.getAttribute('data-dash-tab');
                renderDashboardFrame();
            });
        });

        renderDashTabBody();
    }

    function renderDashTabBody() {
        const body = $('dash-tab-body');
        const isEn = lang === 'en';
        const d = activeGuildData;
        const c = d.config;
        const r = d.resources;

        // ------------------------------------------
        // TAB 1: OVERVIEW & SECURITY AUDIT
        // ------------------------------------------
        if (activeTab === 'overview') {
            const score = d.audit?.score ?? 0;
            const circ = 2 * Math.PI * 52;
            const offset = circ - (circ * score) / 100;
            const gaugeColor = score >= 80 ? '#2ECC71' : (score >= 50 ? '#F1C40F' : '#ED4245');

            body.innerHTML = `
                <div class="kpi-row">
                    <div class="card">
                        <div class="metric-label">👥 ${isEn ? 'Members' : 'Membres'}</div>
                        <div class="metric-value">${(d.guild.memberCount || 0).toLocaleString()}</div>
                    </div>
                    <div class="card">
                        <div class="metric-label">💎 Boosts</div>
                        <div class="metric-value">${d.guild.boostCount || 0} <span class="muted small">Lv.${d.guild.boostTier || 0}</span></div>
                    </div>
                    <div class="card">
                        <div class="metric-label">🎫 ${isEn ? 'Tickets Created' : 'Tickets Créés'}</div>
                        <div class="metric-value">${d.tickets?.ticketCounter || 0}</div>
                    </div>
                    <div class="card">
                        <div class="metric-label">🔒 Lockdown</div>
                        <div class="metric-value" style="color:${d.lockdownActive ? 'var(--danger)' : 'var(--success)'}">${d.lockdownActive ? 'ON' : 'OFF'}</div>
                    </div>
                </div>

                <div class="card">
                    <div class="card-header">
                        <h3 class="card-title">🛡️ ${isEn ? '8-Pillar Security Audit Score' : 'Score d\'Audit de Sécurité (8 Piliers)'}</h3>
                        <div style="display:flex;gap:8px;flex-wrap:wrap">
                            <button class="btn btn-primary btn-sm" id="act-full-shield">⚡ ${isEn ? 'Activate Full Shield 100%' : 'Activer Full Shield 100%'}</button>
                            <button class="btn btn-secondary btn-sm" id="act-create-backup">💾 ${isEn ? 'Create Backup' : 'Créer une Backup'}</button>
                            <button class="btn btn-danger btn-sm" id="act-toggle-lockdown">🔒 ${d.lockdownActive ? 'Unlock Server' : 'Lockdown'}</button>
                        </div>
                    </div>
                    <div class="audit-wrap">
                        <div class="gauge">
                            <svg viewBox="0 0 120 120">
                                <circle cx="60" cy="60" r="52" stroke="rgba(255,255,255,0.08)" stroke-width="10" fill="none"/>
                                <circle cx="60" cy="60" r="52" stroke="${gaugeColor}" stroke-width="10" fill="none"
                                    stroke-dasharray="${circ}" stroke-dashoffset="${offset}" stroke-linecap="round"/>
                            </svg>
                            <div class="gauge-center">
                                <span class="gauge-score" style="color:${gaugeColor}">${score}</span>
                                <span class="gauge-sub">/ 100</span>
                            </div>
                        </div>
                        <div style="flex:1;display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px">
                            ${(d.audit?.checks || []).map(ch => `
                                <div class="item-row" style="padding:9px 12px">
                                    <span class="small">${ch.ok ? '🟢' : '🔴'} <strong>${esc(ch.key)}</strong></span>
                                    <span class="mono small muted">+${ch.pts}</span>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                </div>

                <div class="two-col">
                    <div class="card">
                        <div class="card-header"><h3 class="card-title">💾 ${isEn ? 'Recent Backups' : 'Sauvegardes Récentes'}</h3></div>
                        ${d.backups?.length
                            ? `<div class="item-list">${d.backups.slice(0, 5).map(b => `
                                <div class="item-row">
                                    <div><strong>${esc(b.name || b.id)}</strong><div class="muted small mono">${esc(b.id)}</div></div>
                                    <span class="badge badge-info">${b.channels || '?'} ch • ${b.roles || '?'} r</span>
                                </div>`).join('')}</div>`
                            : `<p class="muted small">${isEn ? 'No snapshots yet. Click "Create Backup" above.' : 'Aucune sauvegarde. Cliquez sur "Créer une Backup".'}</p>`
                        }
                    </div>
                    <div class="card">
                        <div class="card-header"><h3 class="card-title">📨 ${isEn ? 'Top Inviters' : 'Top Invitations'}</h3></div>
                        ${d.topInvites?.length
                            ? `<div class="item-list">${d.topInvites.slice(0, 5).map((u, i) => `
                                <div class="item-row">
                                    <span><strong>#${i + 1}</strong> ${esc(u.tag || u.userId)}</span>
                                    <span class="badge badge-success">${u.total} valid</span>
                                </div>`).join('')}</div>`
                            : `<p class="muted small">${isEn ? 'Invite tracking updates live as members join.' : 'Le classement se remplit en direct à chaque arrivée.'}</p>`
                        }
                    </div>
                </div>
            `;

            $('act-full-shield')?.addEventListener('click', () => triggerAction('full_shield', isEn ? '⚡ Full Shield 100% activated!' : '⚡ Bouclier Full Shield 100% activé !'));
            $('act-create-backup')?.addEventListener('click', () => triggerAction('create_backup', isEn ? '💾 Server backup created!' : '💾 Sauvegarde du serveur créée !'));
            $('act-toggle-lockdown')?.addEventListener('click', () => triggerAction('toggle_lockdown', isEn ? '🔒 Lockdown toggled!' : '🔒 État Lockdown mis à jour !'));
            return;
        }

        // ------------------------------------------
        // TAB 2: SECURITY & SERVERGUARD
        // ------------------------------------------
        if (activeTab === 'security') {
            const state = { ...c };
            const toggles = [
                ['antiRaid', '🚨 Anti-Raid 24/7', isEn ? 'Detects mass joins and automatically protects the server' : 'Détecte les vagues d\'arrivées massives et bloque les raids'],
                ['antiNuke', '💣 Anti-Nuke', isEn ? 'Stops mass channel/role deletions via audit logs' : 'Bloque les destructions massives via les logs d\'audit'],
                ['protectServer', '🏰 ServerGuard Rollback (/protect)', isEn ? 'Auto-recreates deleted channels/roles & reverts edits' : 'Recrée automatiquement salons/rôles supprimés et annule les abus'],
                ['antiBot', '🤖 Anti-Bot Rogue', isEn ? 'Blocks unauthorized bot additions' : 'Bloque l\'ajout de bots non autorisés'],
                ['antiLink', '🔗 Anti-Pub & Liens', isEn ? 'Removes Discord invites & phishing URLs' : 'Supprime les invitations Discord et liens malveillants'],
                ['antiSpam', '📢 Anti-Spam & Flood', isEn ? 'Auto-mutes spammers in real time' : 'Neutralise automatiquement le flood et spam'],
                ['antiMention', '📣 Anti-Mass Mention', isEn ? 'Blocks messages abusing mass pings' : 'Bloque les messages abusant des mentions massives']
            ];

            body.innerHTML = `
                <div class="two-col">
                    <div class="card">
                        <div class="card-header"><h3 class="card-title">🛡️ ${isEn ? 'Active Defense Shields' : 'Boucliers de Défense Actifs'}</h3></div>
                        ${toggles.map(([k, title, desc]) => `
                            <div class="toggle-row">
                                <div><div class="toggle-title">${title}</div><div class="toggle-desc">${desc}</div></div>
                                <label class="switch"><input type="checkbox" data-sec-bool="${k}" ${state[k] ? 'checked' : ''}><span class="slider"></span></label>
                            </div>
                        `).join('')}
                    </div>

                    <div class="card">
                        <div class="card-header"><h3 class="card-title">⚙️ ${isEn ? 'Security Parameters' : 'Paramètres Avancés'}</h3></div>
                        <div class="form-group">
                            <label class="form-label">🚨 ${isEn ? 'Anti-Raid Threshold (joins / 10s)' : 'Seuil Anti-Raid (arrivées / 10s)'}: <strong id="raid-val">${state.raidThreshold}</strong></label>
                            <input type="range" id="sec-raid-th" min="2" max="15" value="${state.raidThreshold}" style="width:100%">
                        </div>
                        <div class="form-group">
                            <label class="form-label">🍯 ${isEn ? 'Honeypot Trap Channel' : 'Salon Piège Honeypot'}</label>
                            <select id="sec-honeypot" class="select">${channelOptions(r.textChannels, state.honeypotChannel)}</select>
                        </div>
                        <div class="form-group">
                            <label class="form-label">🌙 ${isEn ? 'Night Mode' : 'Mode Nuit'}</label>
                            <select id="sec-night" class="select">
                                <option value="false" ${state.nightMode === false ? 'selected' : ''}>🔴 ${isEn ? 'Disabled' : 'Désactivé'}</option>
                                <option value="auto" ${state.nightMode === 'auto' ? 'selected' : ''}>🌙 ${isEn ? 'Automatic (11 PM - 7 AM)' : 'Automatique (23h - 07h)'}</option>
                                <option value="true" ${state.nightMode === true ? 'selected' : ''}>🛡️ ${isEn ? 'Always Active (24/7)' : 'Toujours actif (24/7)'}</option>
                            </select>
                        </div>
                        <div class="form-group">
                            <label class="form-label">⚠️ ${isEn ? 'Warn Escalation Mode' : 'Paliers d\'Avertissements'}</label>
                            <select id="sec-warns" class="select">
                                <option value="soft" ${state.warnTiers === 'soft' ? 'selected' : ''}>🟢 Soft</option>
                                <option value="normal" ${state.warnTiers === 'normal' ? 'selected' : ''}>🟡 Normal</option>
                                <option value="strict" ${state.warnTiers === 'strict' ? 'selected' : ''}>🔴 Strict</option>
                            </select>
                        </div>
                        <div class="form-group">
                            <label class="form-label">🌐 ${isEn ? 'Server Bot Language' : 'Langue du Bot sur ce Serveur'}</label>
                            <select id="sec-lang" class="select">
                                <option value="fr" ${state.lang === 'fr' ? 'selected' : ''}>🇫🇷 Français</option>
                                <option value="en" ${state.lang === 'en' ? 'selected' : ''}>🇬🇧 English</option>
                            </select>
                        </div>
                    </div>
                </div>
            `;

            const emitSecDraft = () => {
                const nm = $('sec-night').value;
                showSaveBar('security', {
                    antiRaid: document.querySelector('[data-sec-bool="antiRaid"]').checked,
                    antiNuke: document.querySelector('[data-sec-bool="antiNuke"]').checked,
                    protectServer: document.querySelector('[data-sec-bool="protectServer"]').checked,
                    antiBot: document.querySelector('[data-sec-bool="antiBot"]').checked,
                    antiLink: document.querySelector('[data-sec-bool="antiLink"]').checked,
                    antiSpam: document.querySelector('[data-sec-bool="antiSpam"]').checked,
                    antiMention: document.querySelector('[data-sec-bool="antiMention"]').checked,
                    raidThreshold: parseInt($('sec-raid-th').value, 10),
                    honeypotChannel: $('sec-honeypot').value || null,
                    nightMode: nm === 'auto' ? 'auto' : (nm === 'true'),
                    warnTiers: $('sec-warns').value,
                    lang: $('sec-lang').value
                });
            };
            body.querySelectorAll('input, select').forEach(el => {
                el.addEventListener('change', emitSecDraft);
                el.addEventListener('input', () => {
                    $('raid-val').textContent = $('sec-raid-th').value;
                    emitSecDraft();
                });
            });
            return;
        }

        // ------------------------------------------
        // TAB 3: AUTO-MODERATION
        // ------------------------------------------
        if (activeTab === 'automod') {
            let words = [...(c.badWords || [])];
            let minAge = c.minAccountAgeDays || 0;

            const paintAutoMod = () => {
                body.innerHTML = `
                    <div class="two-col">
                        <div class="card">
                            <div class="card-header"><h3 class="card-title">🤬 ${isEn ? 'Blocked Words Filter' : 'Filtre Mots Interdits'} (${words.length})</h3></div>
                            <div class="input-row">
                                <input type="text" id="am-word-input" class="input" placeholder="${isEn ? 'Add a blocked word...' : 'Ajouter un mot interdit...'}">
                                <button class="btn btn-primary btn-sm" id="am-word-add">➕</button>
                            </div>
                            <div class="tag-list">
                                ${words.length
                                    ? words.map(w => `<span class="tag-chip">${esc(w)} <button data-rm-word="${esc(w)}">&times;</button></span>`).join('')
                                    : `<span class="muted small">${isEn ? 'No blocked words configured.' : 'Aucun mot interdit configuré.'}</span>`}
                            </div>
                        </div>

                        <div class="card">
                            <div class="card-header"><h3 class="card-title">📅 ${isEn ? 'Minimum Account Age (Anti-Alt)' : 'Âge Minimum de Compte (Anti-Alts)'}</h3></div>
                            <div class="form-group">
                                <label class="form-label">${isEn ? 'Minimum days since account creation' : 'Jours minimum requis'} : <strong id="am-age-val">${minAge} ${isEn ? 'day(s)' : 'jour(s)'}</strong></label>
                                <input type="range" id="am-age-slider" min="0" max="90" value="${minAge}" style="width:100%">
                                <p class="muted small" style="margin:4px 0 0">${isEn ? 'Set to 0 to disable. Accounts younger than this threshold are rejected.' : '0 = désactivé. Les comptes plus récents que ce seuil sont automatiquement bloqués.'}</p>
                            </div>
                        </div>
                    </div>
                `;

                const pushDraft = () => showSaveBar('automod', { badWords: words, minAccountAgeDays: minAge });
                $('am-word-add')?.addEventListener('click', () => {
                    const val = $('am-word-input').value.trim().toLowerCase();
                    if (!val || words.includes(val)) return;
                    words.push(val);
                    pushDraft();
                    paintAutoMod();
                });
                body.querySelectorAll('[data-rm-word]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const w = btn.getAttribute('data-rm-word');
                        words = words.filter(x => x !== w);
                        pushDraft();
                        paintAutoMod();
                    });
                });
                $('am-age-slider')?.addEventListener('input', (e) => {
                    minAge = parseInt(e.target.value, 10);
                    $('am-age-val').textContent = `${minAge} ${isEn ? 'day(s)' : 'jour(s)'}`;
                    pushDraft();
                });
            };
            paintAutoMod();
            return;
        }

        // ------------------------------------------
        // TAB 4: TICKETS PRO STUDIO (LIVE PREVIEW!)
        // ------------------------------------------
        if (activeTab === 'tickets') {
            const t = JSON.parse(JSON.stringify(d.tickets || {}));
            if (!Array.isArray(t.categories)) t.categories = [];

            const renderDiscordTicketPreview = () => {
                const holder = $('ticket-live-preview');
                if (!holder) return;
                const desc = (t.panelDescription || 'Sélectionnez une catégorie ci-dessous.')
                    .replace(/\\n/g, '\n')
                    .replace(/{server}/g, d.guild.name)
                    .replace(/{support}/g, '@Support');
                const catsHtml = t.categories.map(cat =>
                    `<div>${esc(cat.emoji || '🎫')} <strong>${esc(cat.label)}</strong> — <span style="color:#B5BAC1">${esc(cat.description || '')}</span></div>`
                ).join('');

                const compHtml = t.panelStyle === 'buttons'
                    ? t.categories.slice(0, 5).map(cat => `<span class="discord-btn ${esc(cat.buttonStyle || 'Primary')}">${esc(cat.emoji || '🎫')} ${esc(cat.label)}</span>`).join('')
                    : `<div class="discord-select"><span>🎫 ${isEn ? 'Choose a ticket category to open...' : 'Choisissez une catégorie pour ouvrir un ticket...'}</span><span>▾</span></div>`;

                holder.innerHTML = `
                    <div class="discord-preview">
                        <div class="discord-msg-head">
                            <div class="discord-bot-avatar">SG</div>
                            <div><strong>ShieldGuard</strong><span class="discord-bot-tag">APP</span> <span class="muted small">Aujourd'hui à 22:00</span></div>
                        </div>
                        <div class="discord-embed" style="border-left-color:${esc(t.panelColor || '#ED4245')}">
                            <div class="discord-embed-author">${esc(d.guild.name.toUpperCase())} • ESPACE SUPPORT</div>
                            <div class="discord-embed-title">${esc(t.panelTitle || '🎫 Centre de Support & Assistance')}</div>
                            <div class="discord-embed-desc">${esc(desc)}</div>
                            <div class="discord-embed-field">
                                <div class="discord-embed-field-name">📂 ${isEn ? 'Available Categories' : 'Catégories Disponibles'}</div>
                                <div class="discord-embed-field-val">${catsHtml}</div>
                            </div>
                            ${t.panelBanner ? `<img class="discord-embed-banner" src="${esc(t.panelBanner)}" alt="">` : ''}
                            <div class="discord-embed-footer">${esc(t.panelFooter || 'ShieldGuard Tickets • Billetterie Sécurisée 24/7')}</div>
                        </div>
                        <div class="discord-components">${compHtml}</div>
                    </div>
                `;
            };

            const paintTicketsTab = () => {
                body.innerHTML = `
                    <div class="two-col">
                        <div class="card">
                            <div class="card-header">
                                <h3 class="card-title">🎨 ${isEn ? 'Ticket Panel Studio' : 'Studio Panneau Tickets'}</h3>
                                <button class="btn btn-success btn-sm" id="btn-sync-ticket">🚀 ${isEn ? 'Sync Live Panel' : 'Synchro Discord'}</button>
                            </div>
                            <div class="two-col" style="gap:10px">
                                <div class="form-group">
                                    <label class="form-label">📁 ${isEn ? 'Ticket Category' : 'Catégorie Tickets'}</label>
                                    <select id="tk-cat" class="select">${channelOptions(r.categories, t.categoryId, '')}</select>
                                </div>
                                <div class="form-group">
                                    <label class="form-label">🛡️ ${isEn ? 'Support Role' : 'Rôle Support'}</label>
                                    <select id="tk-role" class="select">${roleOptions(r.roles, t.supportRoleId)}</select>
                                </div>
                            </div>
                            <div class="two-col" style="gap:10px">
                                <div class="form-group">
                                    <label class="form-label">📜 ${isEn ? 'Logs Channel' : 'Salon Logs'}</label>
                                    <select id="tk-logs" class="select">${channelOptions(r.textChannels, t.logChannelId)}</select>
                                </div>
                                <div class="form-group">
                                    <label class="form-label">⚙️ ${isEn ? 'Opening Mode' : 'Mode d\'Ouverture'}</label>
                                    <select id="tk-style" class="select">
                                        <option value="menu" ${t.panelStyle !== 'buttons' ? 'selected' : ''}>📋 Menu Déroulant (max 10)</option>
                                        <option value="buttons" ${t.panelStyle === 'buttons' ? 'selected' : ''}>🔘 Boutons colorés (max 5)</option>
                                    </select>
                                </div>
                            </div>
                            <div class="form-group">
                                <label class="form-label">✏️ ${isEn ? 'Panel Title' : 'Titre du Panneau'}</label>
                                <input type="text" id="tk-title" class="input" value="${esc(t.panelTitle || '')}">
                            </div>
                            <div class="form-group">
                                <label class="form-label">📝 ${isEn ? 'Panel Description' : 'Description'} ({server}, {support})</label>
                                <textarea id="tk-desc" class="textarea">${esc(t.panelDescription || '')}</textarea>
                            </div>
                            <div class="two-col" style="gap:10px">
                                <div class="form-group">
                                    <label class="form-label">🌈 ${isEn ? 'Accent Color' : 'Couleur Hex'}</label>
                                    <div class="input-row">
                                        <input type="color" id="tk-color-pick" value="${esc(t.panelColor || '#ED4245')}" style="width:44px;height:40px;border:none;background:none;cursor:pointer">
                                        <input type="text" id="tk-color" class="input mono" value="${esc(t.panelColor || '#ED4245')}">
                                    </div>
                                </div>
                                <div class="form-group">
                                    <label class="form-label">🔢 Max Tickets / Membre</label>
                                    <input type="number" id="tk-max" class="input" min="1" max="5" value="${t.maxTicketsPerUser || 1}">
                                </div>
                            </div>
                            <div class="form-group">
                                <label class="form-label">🖼️ ${isEn ? 'Banner URL (optional)' : 'URL Bannière (optionnel)'}</label>
                                <input type="url" id="tk-banner" class="input" value="${esc(t.panelBanner || '')}" placeholder="https://...">
                            </div>
                            <div class="form-group">
                                <label class="form-label">🔖 Footer</label>
                                <input type="text" id="tk-footer" class="input" value="${esc(t.panelFooter || '')}">
                            </div>
                            <div class="form-group">
                                <label class="form-label">👋 ${isEn ? 'Ticket Welcome Message' : 'Message d\'Accueil Ticket'} ({user}, {category}, {number})</label>
                                <textarea id="tk-welcome" class="textarea">${esc(t.welcomeMessage || '')}</textarea>
                            </div>
                        </div>

                        <div style="display:flex;flex-direction:column;gap:18px">
                            <div class="card">
                                <div class="card-header"><h3 class="card-title">👁️ ${isEn ? 'Live Discord Preview' : 'Aperçu Discord en Temps Réel'}</h3></div>
                                <div id="ticket-live-preview"></div>
                            </div>

                            <div class="card">
                                <div class="card-header"><h3 class="card-title">📂 ${isEn ? 'Ticket Categories' : 'Catégories de Tickets'} (${t.categories.length}/10)</h3></div>
                                <div class="item-list" style="margin-bottom:14px">
                                    ${t.categories.map((cat, idx) => `
                                        <div class="item-row">
                                            <div>
                                                <strong>${esc(cat.emoji || '🎫')} ${esc(cat.label)}</strong> <span class="mono small muted">(${esc(cat.prefix)}-)</span>
                                                <div class="muted small">${esc(cat.description || '')}</div>
                                            </div>
                                            ${t.categories.length > 1 ? `<button class="btn btn-danger btn-sm" data-rm-tkcat="${idx}">🗑️</button>` : ''}
                                        </div>
                                    `).join('')}
                                </div>
                                <div style="padding-top:12px;border-top:1px solid var(--border)">
                                    <div class="two-col" style="gap:8px;margin-bottom:8px">
                                        <input type="text" id="new-cat-emoji" class="input" placeholder="Emoji (ex: 💎)" value="💎">
                                        <input type="text" id="new-cat-label" class="input" placeholder="${isEn ? 'Category name' : 'Nom (ex: Boutique)'}">
                                    </div>
                                    <div class="input-row">
                                        <input type="text" id="new-cat-desc" class="input" placeholder="${isEn ? 'Short description' : 'Courte description'}">
                                        <button class="btn btn-primary btn-sm" id="btn-add-tkcat">➕ ${isEn ? 'Add' : 'Ajouter'}</button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                `;

                renderDiscordTicketPreview();

                const syncDraft = () => {
                    t.categoryId = $('tk-cat').value || null;
                    t.supportRoleId = $('tk-role').value || null;
                    t.logChannelId = $('tk-logs').value || null;
                    t.panelStyle = $('tk-style').value;
                    t.panelTitle = $('tk-title').value;
                    t.panelDescription = $('tk-desc').value;
                    t.panelColor = $('tk-color').value || '#ED4245';
                    t.maxTicketsPerUser = parseInt($('tk-max').value, 10) || 1;
                    t.panelBanner = $('tk-banner').value.trim();
                    t.panelFooter = $('tk-footer').value;
                    t.welcomeMessage = $('tk-welcome').value;
                    renderDiscordTicketPreview();
                    showSaveBar('tickets', t);
                };

                ['tk-cat', 'tk-role', 'tk-logs', 'tk-style', 'tk-title', 'tk-desc', 'tk-color', 'tk-max', 'tk-banner', 'tk-footer', 'tk-welcome'].forEach(id => {
                    $(id)?.addEventListener('input', syncDraft);
                    $(id)?.addEventListener('change', syncDraft);
                });
                $('tk-color-pick')?.addEventListener('input', (e) => {
                    $('tk-color').value = e.target.value.toUpperCase();
                    syncDraft();
                });

                $('btn-add-tkcat')?.addEventListener('click', () => {
                    if (t.categories.length >= 10) return toast('Max 10 catégories.', 'error');
                    const label = $('new-cat-label').value.trim();
                    const desc = $('new-cat-desc').value.trim();
                    const emoji = $('new-cat-emoji').value.trim() || '🎫';
                    if (!label) return toast(isEn ? 'Enter a category name.' : 'Entrez un nom de catégorie.', 'error');
                    const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 14) || 'ticket';
                    t.categories.push({ id: `${slug}-${Date.now().toString(36).slice(-3)}`, label, description: desc, emoji, prefix: slug, color: t.panelColor || '#ED4245', buttonStyle: 'Primary', roleId: null });
                    showSaveBar('tickets', t);
                    paintTicketsTab();
                });

                body.querySelectorAll('[data-rm-tkcat]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const idx = parseInt(btn.getAttribute('data-rm-tkcat'), 10);
                        t.categories.splice(idx, 1);
                        showSaveBar('tickets', t);
                        paintTicketsTab();
                    });
                });

                $('btn-sync-ticket')?.addEventListener('click', async () => {
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'tickets', { ...t, syncLive: true });
                        hideSaveBar();
                        toast(isEn ? '🚀 Ticket Panel synced live on Discord!' : '🚀 Panneau Tickets synchronisé en direct sur Discord !');
                    } catch (err) {
                        toast(err.message, 'error');
                    }
                });
            };

            paintTicketsTab();
            return;
        }

        // ------------------------------------------
        // TAB 5: TEMPVOICE & 6-CATEGORY LOGS
        // ------------------------------------------
        if (activeTab === 'voicelogs') {
            const adv = c.advancedLogs || {};
            const logCats = [
                ['messages', '💬 Logs Messages'],
                ['members', '👥 Logs Membres & Invitations'],
                ['voice', '🔊 Logs Vocaux'],
                ['moderation', '⚖️ Logs Modération'],
                ['server', '🏰 Logs Serveur'],
                ['security', '🛡️ Logs Sécurité']
            ];

            body.innerHTML = `
                <div class="two-col">
                    <div class="card">
                        <div class="card-header"><h3 class="card-title">🔊 ${isEn ? 'Private TempVoice (Join-to-Create)' : 'Vocaux Privés Automatiques'}</h3></div>
                        <div class="form-group">
                            <label class="form-label">➕ ${isEn ? 'Hub Voice Channel' : 'Salon Vocal Hub ("Créer un Vocal")'}</label>
                            <select id="vl-hub" class="select">${channelOptions(r.voiceChannels, c.tempVoiceHub, '🔊 ')}</select>
                        </div>
                        <div class="form-group">
                            <label class="form-label">📁 ${isEn ? 'TempVoice Category' : 'Catégorie des Vocaux Privés'}</label>
                            <select id="vl-cat" class="select">${channelOptions(r.categories, c.tempVoiceCategory, '')}</select>
                        </div>
                        <div class="form-group">
                            <label class="form-label">🎛️ ${isEn ? 'Permanent Control Interface Channel' : 'Salon Panneau Permanent (10 boutons)'}</label>
                            <select id="vl-panel" class="select">${channelOptions(r.textChannels, c.tempVoicePanelChannel)}</select>
                        </div>
                        <div class="form-group">
                            <label class="form-label">📜 ${isEn ? 'Main Security Log Channel' : 'Salon Logs Principal (Fallback)'}</label>
                            <select id="vl-mainlog" class="select">${channelOptions(r.textChannels, c.logChannel)}</select>
                        </div>
                    </div>

                    <div class="card">
                        <div class="card-header"><h3 class="card-title">📜 ${isEn ? '6-Category Advanced Logs' : 'Logs Avancés (6 Catégories)'}</h3></div>
                        ${logCats.map(([key, label]) => `
                            <div class="form-group">
                                <label class="form-label">${label}</label>
                                <select data-advlog="${key}" class="select">${channelOptions(r.textChannels, adv[key])}</select>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;

            const emitVL = () => {
                const advancedLogs = {};
                body.querySelectorAll('[data-advlog]').forEach(sel => {
                    advancedLogs[sel.getAttribute('data-advlog')] = sel.value || null;
                });
                showSaveBar('voice-logs', {
                    tempVoiceHub: $('vl-hub').value || null,
                    tempVoiceCategory: $('vl-cat').value || null,
                    tempVoicePanelChannel: $('vl-panel').value || null,
                    logChannel: $('vl-mainlog').value || null,
                    advancedLogs
                });
            };
            body.querySelectorAll('select').forEach(s => s.addEventListener('change', emitVL));
            return;
        }

        // ------------------------------------------
        // TAB 6: WELCOME, LEAVE & AUTO-ROLES
        // ------------------------------------------
        if (activeTab === 'welcome') {
            const w = { ...(d.welcome || {}) };
            const arMem = new Set(c.autoroles?.members || []);
            const arBot = new Set(c.autoroles?.bots || []);

            body.innerHTML = `
                <div class="two-col">
                    <div class="card">
                        <div class="card-header"><h3 class="card-title">👋 ${isEn ? 'Welcome & Departures' : 'Bienvenue & Départs'}</h3></div>
                        <div class="toggle-row">
                            <div><div class="toggle-title">${isEn ? 'Enable Welcome Messages' : 'Activer les Messages de Bienvenue'}</div></div>
                            <label class="switch"><input type="checkbox" id="w-enabled" ${w.enabled !== false ? 'checked' : ''}><span class="slider"></span></label>
                        </div>
                        <div class="form-group" style="margin-top:12px">
                            <label class="form-label">📥 ${isEn ? 'Welcome Channel' : 'Salon de Bienvenue'}</label>
                            <select id="w-chan" class="select">${channelOptions(r.textChannels, w.channelId)}</select>
                        </div>
                        <div class="form-group">
                            <label class="form-label">💬 ${isEn ? 'Welcome Message' : 'Message de Bienvenue'} ({user}, {server}, {count})</label>
                            <textarea id="w-msg" class="textarea">${esc(w.message || '')}</textarea>
                        </div>
                        <div class="form-group">
                            <label class="form-label">🚪 ${isEn ? 'Leave Channel' : 'Salon des Départs'}</label>
                            <select id="w-lchan" class="select">${channelOptions(r.textChannels, w.leaveChannelId)}</select>
                        </div>
                        <div class="form-group">
                            <label class="form-label">👋 ${isEn ? 'Leave Message' : 'Message de Départ'}</label>
                            <textarea id="w-lmsg" class="textarea">${esc(w.leaveMessage || '')}</textarea>
                        </div>
                    </div>

                    <div style="display:flex;flex-direction:column;gap:18px">
                        <div class="card">
                            <div class="card-header"><h3 class="card-title">👁️ ${isEn ? 'Welcome Live Preview' : 'Aperçu Bienvenue en Direct'}</h3></div>
                            <div class="discord-preview">
                                <div class="discord-embed" style="border-left-color:${esc(w.color || '#ED4245')}">
                                    <div class="discord-embed-title">✨ Nouveau Membre • ${esc(d.guild.name)}</div>
                                    <div class="discord-embed-desc" id="w-preview-text"></div>
                                </div>
                            </div>
                        </div>

                        <div class="card">
                            <div class="card-header"><h3 class="card-title">🏷️ ${isEn ? 'Auto-Roles on Join' : 'Auto-Rôles à l\'Arrivée'}</h3></div>
                            <p class="muted small" style="margin-top:0">${isEn ? 'Click roles to toggle automatic assignment for new members:' : 'Cliquez sur les rôles à attribuer automatiquement aux nouveaux membres :'}</p>
                            <div class="tag-list">
                                ${(r.roles || []).map(role => `
                                    <button class="pill ${arMem.has(role.id) ? 'active' : ''}" data-ar-mem="${esc(role.id)}">@${esc(role.name)}</button>
                                `).join('')}
                            </div>
                        </div>
                    </div>
                </div>
            `;

            const updateWelcomePreview = () => {
                const raw = ($('w-msg').value || '👋 Bienvenue {user} sur {server} !')
                    .replace(/{user}/g, `@${session.user.globalName}`)
                    .replace(/{server}/g, d.guild.name)
                    .replace(/{count}/g, String(d.guild.memberCount));
                $('w-preview-text').textContent = raw;
            };
            updateWelcomePreview();

            const emitWelcome = () => {
                updateWelcomePreview();
                showSaveBar('welcome', {
                    enabled: $('w-enabled').checked,
                    channelId: $('w-chan').value || null,
                    message: $('w-msg').value,
                    leaveEnabled: Boolean($('w-lchan').value),
                    leaveChannelId: $('w-lchan').value || null,
                    leaveMessage: $('w-lmsg').value,
                    autoroles: { members: Array.from(arMem), bots: Array.from(arBot) }
                });
            };
            body.querySelectorAll('input, select, textarea').forEach(el => {
                el.addEventListener('input', emitWelcome);
                el.addEventListener('change', emitWelcome);
            });
            body.querySelectorAll('[data-ar-mem]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const rid = btn.getAttribute('data-ar-mem');
                    if (arMem.has(rid)) { arMem.delete(rid); btn.classList.remove('active'); }
                    else { arMem.add(rid); btn.classList.add('active'); }
                    emitWelcome();
                });
            });
            return;
        }

        // ------------------------------------------
        // TAB 7: COMMUNITY, AUTO-RESPONDER & QUARANTINE
        // ------------------------------------------
        if (activeTab === 'community') {
            body.innerHTML = `
                <div class="two-col">
                    <div class="card">
                        <div class="card-header"><h3 class="card-title">🏆 ${isEn ? 'Levels, Starboard, Birthdays & Suggestions' : 'Niveaux XP, Starboard, Anniversaires & Suggestions'}</h3></div>
                        <div class="toggle-row">
                            <div><div class="toggle-title">🏆 ${isEn ? 'XP & Levels System' : 'Système de Niveaux XP'}</div></div>
                            <label class="switch"><input type="checkbox" id="cm-lvl" ${c.levelsEnabled ? 'checked' : ''}><span class="slider"></span></label>
                        </div>
                        <div class="form-group" style="margin-top:12px">
                            <label class="form-label">📈 ${isEn ? 'Level-Up Channel' : 'Salon Annonces Niveaux'}</label>
                            <select id="cm-lvl-ch" class="select">${channelOptions(r.textChannels, c.levelChannel)}</select>
                        </div>
                        <div class="form-group">
                            <label class="form-label">⭐ ${isEn ? 'Starboard Channel' : 'Salon Starboard'}</label>
                            <select id="cm-star-ch" class="select">${channelOptions(r.textChannels, c.starboardChannel)}</select>
                        </div>
                        <div class="form-group">
                            <label class="form-label">🎂 ${isEn ? 'Birthday Channel' : 'Salon Anniversaires'}</label>
                            <select id="cm-bday-ch" class="select">${channelOptions(r.textChannels, c.birthdayChannel)}</select>
                        </div>
                        <div class="form-group">
                            <label class="form-label">💡 ${isEn ? 'Suggestions Channel' : 'Salon Suggestions'}</label>
                            <select id="cm-sug-ch" class="select">${channelOptions(r.textChannels, c.suggestChannel)}</select>
                        </div>
                    </div>

                    <div class="card">
                        <div class="card-header"><h3 class="card-title">🤖 Auto-Responder (${(d.autoResponder || []).length}/50)</h3></div>
                        <div class="item-list" style="margin-bottom:14px">
                            ${(d.autoResponder || []).length
                                ? d.autoResponder.map(tr => `
                                    <div class="item-row">
                                        <div>
                                            <span class="mono" style="color:var(--accent)">${esc(tr.trigger)}</span>
                                            <span class="badge badge-info">${esc(tr.mode)}</span>
                                            <div class="muted small" style="margin-top:3px">${esc(tr.response)}</div>
                                        </div>
                                        <button class="btn btn-danger btn-sm" data-rm-trig="${esc(tr.trigger)}">🗑️</button>
                                    </div>`).join('')
                                : `<p class="muted small">${isEn ? 'No auto-responder triggers yet.' : 'Aucun déclencheur configuré.'}</p>`}
                        </div>
                        <div style="padding-top:12px;border-top:1px solid var(--border)">
                            <div class="two-col" style="gap:8px;margin-bottom:8px">
                                <input type="text" id="ar-trig" class="input" placeholder="${isEn ? 'Keyword (e.g. ip)' : 'Mot-clé (ex: ip)'}">
                                <select id="ar-mode" class="select">
                                    <option value="exact">Exact</option>
                                    <option value="contains">${isEn ? 'Contains' : 'Contient'}</option>
                                </select>
                            </div>
                            <div class="input-row">
                                <input type="text" id="ar-resp" class="input" placeholder="${isEn ? 'Auto reply ({user}, {server})' : 'Réponse auto ({user}, {server})'}">
                                <button class="btn btn-primary btn-sm" id="btn-add-trig">➕</button>
                            </div>
                        </div>
                    </div>
                </div>
            `;

            const emitComm = () => showSaveBar('community', {
                levelsEnabled: $('cm-lvl').checked,
                levelChannel: $('cm-lvl-ch').value || null,
                starboardChannel: $('cm-star-ch').value || null,
                birthdayChannel: $('cm-bday-ch').value || null,
                suggestChannel: $('cm-sug-ch').value || null
            });
            ['cm-lvl', 'cm-lvl-ch', 'cm-star-ch', 'cm-bday-ch', 'cm-sug-ch'].forEach(id => {
                $(id)?.addEventListener('change', emitComm);
            });

            $('btn-add-trig')?.addEventListener('click', async () => {
                const trigger = $('ar-trig').value.trim();
                const response = $('ar-resp').value.trim();
                const mode = $('ar-mode').value;
                if (!trigger || !response) return toast(isEn ? 'Fill keyword and response.' : 'Remplissez mot-clé et réponse.', 'error');
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'community', { addTrigger: { trigger, response, mode } });
                    toast('✅ Auto-Responder ajouté !');
                    renderDashTabBody();
                } catch (err) { toast(err.message, 'error'); }
            });

            body.querySelectorAll('[data-rm-trig]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'community', { removeTrigger: btn.getAttribute('data-rm-trig') });
                        toast('🗑️ Déclencheur supprimé.');
                        renderDashTabBody();
                    } catch (err) { toast(err.message, 'error'); }
                });
            });
        }
    }

    async function triggerAction(action, successMsg) {
        try {
            activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action });
            toast(successMsg);
            renderDashboardFrame();
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    // ==========================================
    // 🚦 SPA ROUTER & INIT
    // ==========================================
    async function router() {
        hideSaveBar();
        const hash = (window.location.hash || '#home').replace(/^#/, '');
        const [route, param] = hash.split('/');

        document.querySelectorAll('.nav-link[data-route]').forEach(a => {
            const r = a.getAttribute('data-route');
            a.classList.toggle('active', r === route || (route === 'dashboard' && r === 'profile'));
        });

        if (route === 'commands') return await renderCommands();
        if (route === 'profile') return await renderProfile();
        if (route === 'dashboard' && param) return await renderDashboard(param);
        return renderHome();
    }

    async function bootstrap() {
        API.captureOAuthHash();
        API.onStats(updateLiveTelemetryUI);
        API.connectRealtime();

        session = await API.getMe();
        if (session?.profile) {
            if (session.profile.lang) {
                lang = session.profile.lang;
                localStorage.setItem('sg_lang', lang);
            }
            applyUserTheme(session.profile);
        }
        renderNavbarAuth();

        // Global Event Listeners
        $('close-connect-modal')?.addEventListener('click', closeConnectModal);
        $('connect-modal')?.addEventListener('click', (e) => {
            if (e.target.id === 'connect-modal') closeConnectModal();
        });

        $('lang-toggle')?.addEventListener('click', () => {
            lang = lang === 'fr' ? 'en' : 'fr';
            localStorage.setItem('sg_lang', lang);
            renderNavbarAuth();
            router();
        });

        $('btn-oauth-login')?.addEventListener('click', () => {
            try {
                API.startOAuthLogin();
            } catch (err) {
                toast(err.message, 'error');
            }
        });

        $('btn-discard-changes')?.addEventListener('click', () => {
            hideSaveBar();
            renderDashboardFrame();
        });

        $('btn-save-changes')?.addEventListener('click', async () => {
            if (!draftSection || !draftPayload || !activeGuildId) return;
            try {
                activeGuildData = await API.saveGuildSection(activeGuildId, draftSection, draftPayload);
                hideSaveBar();
                toast(lang === 'en' ? '✅ Saved & synced in real time!' : '✅ Enregistré et synchronisé en temps réel !');
                renderDashboardFrame();
            } catch (err) {
                toast(err.message, 'error');
            }
        });

        window.addEventListener('hashchange', router);
        router();
    }

    document.addEventListener('DOMContentLoaded', bootstrap);
})();
