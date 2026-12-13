/**
 * @file app.js
 * @description Application SPA complète ShieldGuard v7.0 : Accueil Temps Réel, Explorateur 35 Commandes, Profil Utilisateur & Dashboard Multi-Serveurs.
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
        const count = payload && typeof payload === 'object' ? Object.keys(payload).length : 1;
        $('save-bar').classList.remove('hidden');
        $('save-bar-text').textContent = lang === 'en'
            ? `⚠️ Unsaved changes (${count} field${count > 1 ? 's' : ''}) — Ready to sync to Discord`
            : `⚠️ Modifications non enregistrées (${count} champ${count > 1 ? 's' : ''}) — Prêt à synchroniser sur Discord`;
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
        document.body.classList.toggle('is-logged-in', Boolean(session));
        const serverMenu = $('mee6-server-menu');
        const pillName = $('mee6-server-pill-name');
        const pillIcon = $('mee6-server-pill-icon');
        if (serverMenu && session?.guilds) {
            const activeServers = session.guilds.filter(g => g.botPresent || g.botInGuild);
            const cur = activeServers.find(g => g.id === (activeGuildId || localStorage.getItem('sg_last_guild_id'))) || activeServers[0];
            if (cur && pillName) pillName.textContent = cur.name;
            else if (pillName) pillName.textContent = lang === 'en' ? 'My Servers' : 'Mes Serveurs';
            if (cur && pillIcon && cur.icon) pillIcon.src = cur.icon;
            const accSub = session.accountSubscription || {};
            const isOwnerAcc = Boolean(accSub.isFounder || session.user?.isOwner || String(session.user?.id) === '741434579570655332');
            const assignedSlots = new Set(Array.isArray(accSub.assignedGuilds) ? accSub.assignedGuilds : []);
            const inviteHref = API.getStats()?.inviteUrl || CFG.DEFAULT_INVITE_URL;
            const inviteableServers = activeServers.length === 0 ? session.guilds.slice(0, 6) : [];
            const footHtml = `
                <div class="srv-dd-foot">
                    ${activeServers.length === 0 ? `
                        <button type="button" id="btn-srv-dd-refresh" class="srv-dd-item" style="color:#4ADE80;width:100%;text-align:left;background:rgba(16,185,129,0.08);border:1px solid rgba(16,185,129,0.28)">
                            <span>🔄</span><span>${lang === 'en' ? 'Refresh My Servers' : 'Actualiser mes serveurs'}</span>
                        </button>
                    ` : ''}
                    <a href="#profile" class="srv-dd-item" style="color:#94A3B8" onclick="document.getElementById('mee6-server-menu')?.classList.add('hidden')">
                        <span>🗂️</span><span>${lang === 'en' ? 'All My Servers' : 'Tous mes serveurs'} (${activeServers.length || session.guilds.length})</span>
                    </a>
                    <a href="${esc(inviteHref)}" target="_blank" rel="noopener" class="srv-dd-item" style="color:#38BDF8">
                        <span>➕</span><span>${lang === 'en' ? 'Add Bot to a Server' : 'Ajouter sur un serveur'}</span>
                    </a>
                </div>`;
            serverMenu.innerHTML = `
                <div style="font-size:0.64rem;font-weight:800;color:#64748B;letter-spacing:0.06em;text-transform:uppercase;padding:2px 4px 5px">
                    ${lang === 'en' ? 'MY SERVERS' : 'MES SERVEURS'} (${activeServers.length})
                </div>
                ${activeServers.length > 4 ? `<input type="search" id="srv-dd-filter" class="srv-dd-search" placeholder="🔍 ${lang === 'en' ? 'Search server...' : 'Filtrer un serveur...'}">` : ''}
                <div id="srv-dd-list" style="display:flex;flex-direction:column;gap:2px">
                    ${activeServers.length > 0 ? activeServers.map(g => {
                        const isCur = cur && g.id === cur.id;
                        const hasVip = isOwnerAcc || assignedSlots.has(g.id);
                        return `
                        <a href="#dashboard/${esc(g.id)}" class="srv-dd-item ${isCur ? 'is-cur' : ''}" data-srv-name="${esc((g.name || '').toLowerCase())}" onclick="document.getElementById('mee6-server-menu')?.classList.add('hidden')">
                            <img src="${esc(g.icon || 'assets/logo.png')}" alt="" class="srv-dd-av">
                            <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1">${esc(g.name)}</span>
                            ${hasVip ? '<span title="VIP / Premium" style="font-size:0.7rem">👑</span>' : ''}
                            ${isCur ? '<span style="color:#38BDF8;font-size:0.72rem;font-weight:900">✓</span>' : ''}
                        </a>`;
                    }).join('') : `
                        <div class="muted" style="font-size:0.74rem;padding:6px 8px;line-height:1.4">
                            ${session.guilds.length === 0
                                ? (lang === 'en' ? 'Syncing your Discord servers...' : 'Synchronisation de vos serveurs Discord...')
                                : (lang === 'en' ? 'Click Refresh below or open All My Servers.' : 'Cliquez sur Actualiser ci-dessous ou ouvrez Tous mes serveurs.')}
                        </div>
                        ${inviteableServers.map(g => `
                            <a href="${esc(g.inviteUrl || inviteHref)}" target="_blank" rel="noopener" class="srv-dd-item" style="opacity:0.85">
                                <img src="${esc(g.icon || 'assets/logo.png')}" alt="" class="srv-dd-av">
                                <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1">${esc(g.name)}</span>
                                <span style="font-size:0.68rem;color:#38BDF8">+</span>
                            </a>
                        `).join('')}
                    `}
                </div>
                ${footHtml}
            `;
            $('btn-srv-dd-refresh')?.addEventListener('click', async (e) => {
                e.stopPropagation();
                const rBtn = $('btn-srv-dd-refresh');
                if (rBtn) rBtn.style.opacity = '0.6';
                try {
                    const fresh = await API.getMe(true);
                    if (fresh?.user) {
                        session = fresh;
                        renderNavbarAuth();
                        router();
                        toast(lang === 'en' ? '✅ Server list updated!' : '✅ Liste des serveurs actualisée !');
                    }
                } catch {}
            });
            const srvFilter = $('srv-dd-filter');
            if (srvFilter) {
                srvFilter.addEventListener('click', (e) => e.stopPropagation());
                srvFilter.addEventListener('input', (e) => {
                    const q = e.target.value.trim().toLowerCase();
                    serverMenu.querySelectorAll('[data-srv-name]').forEach(el => {
                        el.style.display = !q || el.getAttribute('data-srv-name').includes(q) ? '' : 'none';
                    });
                });
            }
        }
        const area = $('auth-area');
        $('lang-toggle').textContent = lang.toUpperCase();
        if (typeof window._sgApplyI18n === 'function') window._sgApplyI18n();

        if (session?.user) {
            const acc = session.accountSubscription || { tier: 'starter', maxServers: 1, assignedGuilds: [], expiresAt: null };
            const isFounder = Boolean(acc.isFounder || session.user?.isOwner || String(session.user?.id) === '741434579570655332');
            const uTier = isFounder ? 'vip' : (acc.tier || 'starter');
            const tierPillHtml = isFounder
                ? '<span style="background:linear-gradient(135deg,#F59E0B,#FDE047,#38BDF8);color:#090D16;font-size:0.62rem;font-weight:900;padding:1px 7px;border-radius:999px">💎 OWNER</span>'
                : (uTier === 'vip'
                    ? '<span style="background:linear-gradient(135deg,#F59E0B,#FDE047);color:#090D16;font-size:0.62rem;font-weight:900;padding:1px 6px;border-radius:999px">👑 VIP</span>'
                : (uTier === 'premium'
                    ? '<span style="background:rgba(56,189,248,0.22);color:#7DD3FC;border:1px solid rgba(56,189,248,0.45);font-size:0.62rem;font-weight:900;padding:1px 6px;border-radius:999px">⚡ PREM</span>'
                    : '<span style="background:rgba(148,163,184,0.16);color:#94A3B8;font-size:0.6rem;font-weight:800;padding:1px 6px;border-radius:999px">FREE</span>'));
            const expTxt = uTier === 'starter'
                ? (lang === 'en' ? 'Free Plan' : 'Plan Gratuit')
                : (acc.expiresAt ? (lang === 'en' ? `Until ${new Date(acc.expiresAt).toLocaleDateString('en-US')}` : `Expire le ${new Date(acc.expiresAt).toLocaleDateString('fr-FR')}`) : (lang === 'en' ? '♾️ Lifetime' : '♾️ À Vie'));
            const slotTxt = isFounder ? (lang === 'en' ? ' • ♾️ Unlimited' : ' • ♾️ Illimité') : (uTier === 'starter' ? '' : ` • ${(acc.assignedGuilds || []).length}/${acc.maxServers || (uTier === 'vip' ? 10 : 3)} srv`);

            area.innerHTML = `
                <div style="position:relative">
                    <button type="button" class="user-chip" id="btn-user-menu" style="cursor:pointer;border:1px solid ${uTier === 'vip' ? 'rgba(245,196,67,0.45)' : (uTier === 'premium' ? 'rgba(56,189,248,0.4)' : 'rgba(255,255,255,0.08)')}" title="${esc(session.user.globalName)}">
                        <img src="${esc(session.user.avatar)}" alt="">
                        <span>${esc(session.user.globalName)}</span>
                        ${tierPillHtml}
                        <span style="font-size:0.7rem;color:#9CA3AF">⌄</span>
                    </button>
                    <div id="user-dropdown-menu" class="sg-user-dd hidden">
                        <div class="sg-user-dd-head">
                            <img src="${esc(session.user.avatar)}" alt="" style="width:38px;height:38px;border-radius:50%;object-fit:cover;border:2px solid ${isFounder || uTier === 'vip' ? '#FDE047' : (uTier === 'premium' ? '#38BDF8' : 'rgba(255,255,255,0.2)')};flex-shrink:0">
                            <div style="min-width:0;flex:1">
                                <div style="font-weight:800;font-size:0.86rem;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(session.user.globalName)}</div>
                                <div style="display:flex;align-items:center;gap:6px">
                                    <span class="muted mono" style="font-size:0.68rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">@${esc(session.user.username)}</span>
                                    <button type="button" id="btn-dd-copy-id" style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);color:#94A3B8;font-size:0.6rem;padding:1px 5px;border-radius:4px;cursor:pointer" title="Copier ID">📋 ID</button>
                                </div>
                            </div>
                        </div>

                        <div class="sg-user-dd-plan ${isFounder ? 'is-founder' : (uTier === 'vip' ? 'is-vip' : (uTier === 'premium' ? 'is-prem' : ''))}">
                            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:3px">
                                <strong style="font-size:0.8rem;color:${isFounder || uTier === 'vip' ? '#FDE047' : (uTier === 'premium' ? '#38BDF8' : '#E2E8F0')}">${isFounder ? (lang === 'en' ? '💎 Founder Owner' : '💎 Fondateur Owner') : (uTier === 'vip' ? '👑 VIP Elite' : (uTier === 'premium' ? '⚡ Premium' : '🛡️ Starter'))}</strong>
                                <span style="font-size:0.64rem;color:#4ADE80;font-weight:800">${uTier === 'starter' ? (lang === 'en' ? 'FREE' : 'GRATUIT') : (lang === 'en' ? '● ACTIVE' : '● ACTIF')}</span>
                            </div>
                            <div class="muted" style="font-size:0.71rem">${expTxt}${slotTxt}</div>
                            <div class="muted" style="font-size:0.68rem;margin-top:2px">🏰 ${(session.guilds || []).filter(g => g.botInGuild || g.botPresent).length} ${lang === 'en' ? 'active servers' : 'serveurs actifs'}</div>
                        </div>

                        <a href="#profile" class="sg-user-dd-item" onclick="document.getElementById('user-dropdown-menu')?.classList.add('hidden')">
                            <span>👤 ${lang === 'en' ? 'My Profile & Servers' : 'Mon Profil & Serveurs'}</span>
                            <span class="muted" style="font-size:0.72rem">→</span>
                        </a>
                        <a href="#premium" class="sg-user-dd-item" style="color:#FDE047" onclick="document.getElementById('user-dropdown-menu')?.classList.add('hidden');setTimeout(()=>document.getElementById('sg-sub-manager-card')?.scrollIntoView({behavior:'smooth',block:'start'}),220)">
                            <span>👑 ${uTier === 'starter' ? (lang === 'en' ? 'Upgrade to VIP' : 'Passer Premium / VIP') : (lang === 'en' ? 'Manage Subscription' : 'Gérer mon Abonnement')}</span>
                            <span style="font-size:0.68rem;opacity:0.8">${isFounder ? '♾️' : '→'}</span>
                        </a>

                        <div class="sg-user-dd-sep"></div>

                        <a href="#commands" class="sg-user-dd-item" onclick="document.getElementById('user-dropdown-menu')?.classList.add('hidden')">
                            <span>📦 ${lang === 'en' ? 'Slash Commands (54)' : 'Commandes Slash (54)'}</span>
                        </a>
                        <a href="#status" class="sg-user-dd-item" onclick="document.getElementById('user-dropdown-menu')?.classList.add('hidden')">
                            <span>📡 ${lang === 'en' ? 'Live Bot Status' : 'Statut & Latence Live'}</span>
                        </a>
                        <a href="https://discord.gg/xzFhXQU9WR" target="_blank" rel="noopener" class="sg-user-dd-item" onclick="document.getElementById('user-dropdown-menu')?.classList.add('hidden')">
                            <span>💬 ${lang === 'en' ? 'Discord Support' : 'Support Discord'}</span>
                            <span class="muted" style="font-size:0.7rem">↗</span>
                        </a>

                        <div class="sg-user-dd-sep"></div>

                        <button type="button" id="btn-nav-logout" class="sg-user-dd-item danger">
                            <span>🚪 ${lang === 'en' ? 'Sign Out' : 'Déconnexion'}</span>
                        </button>
                    </div>
                </div>
            `;
            const uBtn = $('btn-user-menu');
            const uMenu = $('user-dropdown-menu');
            uBtn?.addEventListener('click', (e) => {
                e.stopPropagation();
                uMenu?.classList.toggle('hidden');
            });
            if (!window._sgUserMenuCloseBound) {
                window._sgUserMenuCloseBound = true;
                document.addEventListener('click', () => $('user-dropdown-menu')?.classList.add('hidden'));
            }
            const sidebarOwnerLink = $('sidebar-owner-link');
            if (sidebarOwnerLink) {
                sidebarOwnerLink.classList.toggle('hidden', !isFounder);
            }
            $('btn-dd-copy-id')?.addEventListener('click', (e) => {
                e.stopPropagation();
                navigator.clipboard?.writeText(String(session.user.id)).catch(() => {});
                toast('📋 ID Discord copié : ' + session.user.id);
            });
            $('btn-nav-logout')?.addEventListener('click', () => {
                API.logout();
                localStorage.removeItem('sg_last_guild_id');
                localStorage.removeItem('sg_pending_dash_tab');
                session = null;
                activeGuildId = null;
                activeGuildData = null;
                applyUserTheme({});
                renderNavbarAuth();
                toast(lang === 'en' ? 'Signed out cleanly.' : 'Déconnexion effectuée.');
                window.location.hash = '#home';
                router();
            });
        } else {
            $('sidebar-owner-link')?.classList.add('hidden');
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
        if (Array.isArray(stats?.activeGuilds) && stats.activeGuilds.length > 0 && Array.isArray(session?.guilds) && session.guilds.length > 0) {
            const activeMap = new Map(stats.activeGuilds.map(ag => [ag.id, ag]));
            let promoted = false;
            session.guilds = session.guilds.map(g => {
                const live = activeMap.get(g.id);
                if (live && !g.botPresent) {
                    promoted = true;
                    return {
                        ...g,
                        botPresent: true,
                        botInGuild: true,
                        memberCount: g.memberCount ?? live.memberCount ?? null,
                        securityScore: g.securityScore ?? live.securityScore ?? null
                    };
                }
                return g;
            });
            if (promoted) renderNavbarAuth();
        }
        const isEn = lang === 'en';
        const pill = $('live-status-pill');
        const txt = $('live-pill-text');
        const dot = $('live-dot');
        if (pill && txt) {
            pill.classList.remove('demo');
            if (dot) dot.style.background = 'var(--success)';
            if (stats.connected && stats.ping !== null) {
                txt.textContent = `LIVE • ${stats.ping}ms`;
            } else {
                txt.textContent = isEn ? 'Online 24/7' : 'En ligne 24/7';
            }
        }

        const setEl = (id, val) => { const e = $(id); if (e) e.textContent = val; };
        const hasLive = Boolean(stats.connected);
        const hasBotNumbers = Boolean(hasLive && stats.servers !== null);

        setEl('stat-servers', hasBotNumbers ? stats.servers.toLocaleString() : (stats.supportGuild ? '1+' : '—'));
        setEl('stat-members', hasBotNumbers && stats.members !== null
            ? stats.members.toLocaleString()
            : (stats.supportGuild ? stats.supportGuild.members.toLocaleString() : '—'));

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
            : (isEn ? 'Connecting...' : 'Connexion...'));
        setEl('stat-sync-age', hasLive && stats.lastSyncAt
            ? `${stats.botSynced ? 'BOT LIVE' : 'LIVE API'} • ${formatRelativeAgo(stats.lastSyncAt)}`
            : (isEn ? 'Connecting...' : 'Connexion...'));

        const badge = $('stat-live-badge');
        if (badge) {
            badge.className = `badge ${hasLive ? 'badge-success' : 'badge-warning'}`;
            badge.textContent = stats.botSynced
                ? '🟢 BOT LIVE'
                : (hasLive ? '🟢 LIVE API' : (isEn ? '⏳ SYNC' : '⏳ SYNCHRO'));
        }

        // Mise à jour en direct de la vraie carte Communauté Support Discord
        const supBox = $('live-support-card');
        if (supBox && stats.supportGuild) {
            const sg = stats.supportGuild;
            supBox.innerHTML = `
                <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
                    <div style="display:flex;align-items:center;gap:10px;min-width:0">
                        ${sg.icon ? `<img src="${esc(sg.icon)}" alt="" style="width:34px;height:34px;border-radius:10px;object-fit:cover">` : `<div class="guild-icon" style="width:34px;height:34px;font-size:0.85rem">SG</div>`}
                        <div style="min-width:0">
                            <div style="font-weight:700;font-size:0.88rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(sg.name)}</div>
                            <div class="muted mono" style="font-size:0.74rem">🟢 ${sg.online} ${isEn ? 'online' : 'en ligne'} • 👥 ${sg.members} ${isEn ? 'members' : 'membres'}</div>
                        </div>
                    </div>
                    <a href="${esc(sg.inviteUrl || CFG.SUPPORT_URL)}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">💬 ${isEn ? 'Join' : 'Rejoindre'}</a>
                </div>
            `;
            supBox.classList.remove('hidden');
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

        renderFooterStaff(stats);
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
    function buildStaffCardsHtml(stats, isEn) {
        const rawTeam = Array.isArray(stats?.staffTeam) && stats.staffTeam.length ? stats.staffTeam : [
            {
                id: '741434579570655332',
                name: 'LeVraisJay',
                username: 'darkgamers_tv',
                avatar: 'assets/logo.png',
                role: '💎 Fondateur & Lead Dev',
                roleEn: '💎 Founder & Lead Dev',
                color: '#F5C443',
                isFounder: true
            },
            {
                id: 'support',
                name: 'Équipe ShieldGuard',
                username: 'support-24-7',
                avatar: 'assets/logo.png',
                role: '🛡️ Support & Sécurité 24/7',
                roleEn: '🛡️ 24/7 Support & Security',
                color: '#38BDF8',
                isFounder: false
            }
        ];
        return rawTeam.map(stf => {
            const col = esc(stf.color || '#38BDF8');
            return `
                <div class="sg-staff-card ${stf.isFounder ? 'is-founder' : ''}" style="--stf-col:${col}">
                    <div class="sg-staff-av-wrap">
                        <img src="${esc(stf.avatar || 'assets/logo.png')}" alt="${esc(stf.name)}" class="sg-staff-av" loading="lazy">
                        <span class="sg-staff-dot" title="${isEn ? 'Active Staff' : 'Staff Officiel'}"></span>
                    </div>
                    <div class="sg-staff-info">
                        <div class="sg-staff-name">${esc(stf.name)}</div>
                        <div class="sg-staff-user mono">@${esc(stf.username || 'staff')}</div>
                        <span class="sg-staff-role" style="background:${col}1f;color:${col};border:1px solid ${col}4a">${esc(isEn ? (stf.roleEn || stf.role) : stf.role)}</span>
                    </div>
                </div>
            `;
        }).join('');
    }

    function renderFooterStaff(stats) {
        const s = stats || API.getStats();
        const isEn = lang === 'en';
        const html = buildStaffCardsHtml(s, isEn);
        const globalGrid = $('sg-footer-staff-grid');
        if (globalGrid) globalGrid.innerHTML = html;
        const authGrid = $('sg-auth-staff-grid');
        if (authGrid) authGrid.innerHTML = html;
    }

    function buildAuthFooterHtml(stats, isEn) {
        return `
            <footer class="sg-auth-footer">
                <div class="sg-auth-footer-inner">
                    <div class="sg-footer-staff-head">
                        <div class="sg-footer-staff-title-wrap">
                            <span class="sg-footer-staff-kicker">👑 ${isEn ? 'OFFICIAL TEAM' : 'ÉQUIPE OFFICIELLE'}</span>
                            <h3 class="sg-footer-staff-title">${isEn ? 'Our ShieldGuard Staff' : 'Notre Staff ShieldGuard'}</h3>
                            <p class="sg-footer-staff-sub">${isEn ? 'Synced live from the official ShieldGuard Discord server.' : 'Synchronisé en direct depuis le serveur Discord officiel ShieldGuard.'}</p>
                        </div>
                        <a href="https://discord.gg/xzFhXQU9WR" target="_blank" rel="noopener" class="sg-footer-support-btn">
                            <span>💬</span>
                            <span>${isEn ? 'Join Support' : 'Rejoindre le Support'}</span>
                        </a>
                    </div>
                    <div id="sg-auth-staff-grid" class="sg-footer-staff-grid">
                        ${buildStaffCardsHtml(stats, isEn)}
                    </div>
                    <div class="sg-auth-footer-bar">
                        <div style="display:flex;align-items:center;gap:10px">
                            <img src="assets/logo.png" alt="ShieldGuard" style="width:24px;height:24px;border-radius:7px;border:1px solid rgba(56,189,248,0.3)">
                            <span><strong>ShieldGuard v10.0</strong> • ${isEn ? '24/7 Discord Security & HD Music Suite' : 'Suite Sécurité & Musique Discord 24/7'}</span>
                        </div>
                        <div class="sg-footer-links">
                            <a href="#home">${isEn ? 'Home' : 'Accueil'}</a>
                            <a href="#commands">${isEn ? 'Commands' : 'Commandes'}</a>
                            <a href="#status">${isEn ? 'Live Status' : 'Statut Live'}</a>
                            <a href="#premium">Premium &amp; VIP</a>
                            <a href="https://discord.gg/xzFhXQU9WR" target="_blank" rel="noopener">Support</a>
                        </div>
                    </div>
                </div>
            </footer>
        `;
    }

    function renderHome() {
        const s = API.getStats();
        const isEn = lang === 'en';
        const inviteUrl = s.inviteUrl || CFG.DEFAULT_INVITE_URL;

        const svgIco = {
            shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
            cpu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="1" x2="9" y2="4"/><line x1="15" y1="1" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="23"/><line x1="15" y1="20" x2="15" y2="23"/><line x1="20" y1="9" x2="23" y2="9"/><line x1="20" y1="14" x2="23" y2="14"/><line x1="1" y1="9" x2="4" y2="9"/><line x1="1" y1="14" x2="4" y2="14"/></svg>',
            check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M9 12l2 2 4-4"/><circle cx="12" cy="12" r="9"/></svg>',
            users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
            ticket: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2"/><path d="M13 17v2"/><path d="M13 11v2"/></svg>',
            music: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
            coins: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/></svg>',
            megaphone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>',
            mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/></svg>',
            layers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
            harddrive: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="12" x2="2" y2="12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/><line x1="6" y1="16" x2="6.01" y2="16"/><line x1="10" y1="16" x2="10.01" y2="16"/></svg>',
            activity: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>'
        };

        const features = [
            { group: 'security', tab: 'security', tag: '01 · Sécurité', icon: svgIco.shield, title: isEn ? 'Anti-Raid, Anti-Nuke & DLP' : 'Anti-Raid, Anti-Nuke & DLP', desc: isEn ? 'Raid wave lock, Anti-Nuke rollback, secret & malware DLP shield, Anti-Alt scoring.' : 'Verrouillage anti-raid, rollback Anti-Nuke, filtre DLP secrets/malwares et score Anti-Alt.' },
            { group: 'security', tab: 'automod', tag: '02 · Modération', icon: svgIco.cpu, title: isEn ? 'Auto-Moderation & Filters' : 'Auto-Modération & Filtres', desc: isEn ? 'Bad words, anti-spam, anti-links, anti-mention and granular role/channel exceptions.' : 'Filtre mots interdits, anti-spam, anti-liens, anti-mentions et exceptions par rôles ou salons.' },
            { group: 'security', tab: 'captcha', tag: '03 · Accès', icon: svgIco.check, title: isEn ? 'Captcha & Verify V2' : 'Captcha & Vérification V2', desc: isEn ? 'HD Dark-Cyber PNG Captcha, quick math mode, refresh button and auto read-only lock.' : 'Captcha PNG HD, mode calcul rapide, régénération directe et verrouillage lecture seule.' },
            { group: 'security', tab: 'members', tag: '04 · Membres', icon: svgIco.users, title: isEn ? 'Members, Purge & /nuke' : 'Membres, Purge & /nuke', desc: isEn ? 'Multi-select raid purge, suspect alt filter, custom timeouts and live member inspector.' : 'Purge multi-sélection anti-raid, filtre comptes suspects, mutes précis et inspecteur live.' },
            { group: 'studios', tab: 'tickets', tag: '05 · Support', icon: svgIco.ticket, title: isEn ? 'Tickets Pro Studio V2' : 'Tickets Pro Studio V2', desc: isEn ? '6 Discord Components V2 templates, 10 themes, live simulator, anti-spam & transcripts.' : '6 modèles Discord Components V2, 10 thèmes, simulateur interactif et archives complètes.' },
            { group: 'studios', tab: 'music', tag: '06 · Audio', icon: svgIco.music, title: isEn ? '48kHz Music & 10 Radios' : 'Musique 48kHz & 10 Radios', desc: isEn ? '15 Master Playlists (300 tracks), Spotify/YT import, live radios and 48kHz 24/7 audio.' : '15 Playlists Master (300 titres), import Spotify/YT, radios en direct et audio pur 48kHz.' },
            { group: 'studios', tab: 'economy', tag: '07 · Économie', icon: svgIco.coins, title: isEn ? 'Economy, Shop & Rank PNG' : 'Économie, Boutique & Rang', desc: isEn ? 'Custom currency, Role Shop, Voice XP, Booster bonus and 10 HD 1024×340 Rank Cards.' : 'Devise custom, Boutique Rôles, XP vocal, bonus Boosters et 10 Cartes de Rang PNG HD.' },
            { group: 'studios', tab: 'announce', tag: '08 · Annonces', icon: svgIco.megaphone, title: isEn ? 'Announcements V2 & Giveaways' : 'Annonces V2 & Giveaways', desc: isEn ? '6 ready-made templates, link buttons, 6-choice polls and Booster ×2 giveaways.' : '6 modèles prêts à l\'emploi, boutons liens, sondages 6 choix et giveaways pondérés.' },
            { group: 'tools', tab: 'voicelogs', tag: '09 · Vocaux', icon: svgIco.mic, title: isEn ? 'Private Voice & 6-Flow Logs' : 'Vocaux Privés & Logs 6 Flux', desc: isEn ? 'Join-to-Create private voice rooms (10 controls) and 6 dedicated real-time log channels.' : 'Salons vocaux privés automatiques (10 contrôles) et 6 salons de logs dédiés en direct.' },
            { group: 'tools', tab: 'roles_invites', tag: '10 · Rôles', icon: svgIco.layers, title: isEn ? 'Role Panels & Invites' : 'Rôles, Invites & Compteurs', desc: isEn ? 'Button role panels, hierarchy audit, Top 10 real inviters and dynamic voice counters.' : 'Panneaux de rôles à boutons, audit de hiérarchie, Top 10 inviteurs et compteurs vocaux.' },
            { group: 'tools', tab: 'backups', tag: '11 · Backups', icon: svgIco.harddrive, title: isEn ? 'Backups & Vulnerability Scan' : 'Backups & Scanner Sécurité', desc: isEn ? 'Full server snapshots, automatic anti-nuke rollback and 24/7 permission scanner.' : 'Sauvegardes complètes du serveur, rollback ServerGuard et scanner de vulnérabilités.' },
            { group: 'tools', tab: 'analytics', tag: '12 · Cloud', icon: svgIco.activity, title: isEn ? 'Health Audit & MySQL Sync' : 'Analytique & Sync MySQL', desc: isEn ? 'Live 0–100% server health gauge, virtual Discord preview and 1.2s hybrid cloud sync.' : 'Score de santé 0–100 %, aperçu Discord en direct et synchronisation hybride MySQL 1.2s.' }
        ];

        const srvCount = (s.connected && typeof s.servers === 'number') ? s.servers.toLocaleString() : '—';
        const memCount = (s.connected && typeof s.members === 'number') ? s.members.toLocaleString() : '—';
        const cmdCount = Number(s.commands || 54);
        const pingVal = (s.connected && typeof s.ping === 'number') ? `${s.ping} ms` : '—';

        const compareRows = [
            [isEn ? 'Anti-Raid & Clone Detection' : 'Anti-Raid & Détection de Clones', isEn ? 'Multi-vector + 3min Active Shield' : 'Multi-vecteurs + Bouclier 3 min', isEn ? 'Basic join threshold only' : 'Seuil de join basique uniquement'],
            [isEn ? 'DLP Secret & Malware Scanner' : 'Scanner DLP Secrets & Malwares', isEn ? 'Tokens, Keys, .exe/.ps1, IP-Loggers' : 'Tokens, Clés API, .exe/.ps1, IP-Loggers', isEn ? 'Not included' : 'Non inclus'],
            [isEn ? 'Discord Components V2 Studios' : 'Studios Discord Components V2', isEn ? 'Tickets (6), Captcha V2, Announce V2' : 'Tickets (6), Captcha V2, Annonces V2', isEn ? 'Legacy embeds only' : 'Anciens embeds limités'],
            [isEn ? '48kHz Audio & 10 Live Radios' : 'Audio 48kHz & 10 Radios Live', isEn ? 'Included Free (15 playlists)' : 'Inclus Gratuit (15 playlists)', isEn ? 'Paid / Paywalled' : 'Payant / Limité'],
            [isEn ? 'Bot ↔ Web Bidirectional Sync' : 'Synchro Bidirectionnelle Bot ↔ Web', isEn ? '1.2s Live + Hybrid MySQL Cloud' : '1.2s Live + MySQL Hybride', isEn ? 'Manual refresh / 30s delay' : 'Actualisation manuelle / lente'],
            [isEn ? 'Multi-Server Account VIP' : 'Abonnement Multi-Serveurs', isEn ? '1 Account → 3 to 10 Servers' : '1 Compte → 3 à 10 Serveurs', isEn ? 'Per-server billing only' : 'Facturé par serveur séparé']
        ];

        $('app-root').innerHTML = `
            <div class="fade-up sg-ed-page">
                <!-- EDITORIAL SPLIT HERO -->
                <section class="sg-ed-hero">
                    <div>
                        <div class="sg-ed-status-chip">
                            <span class="sg-ed-dot ${s.connected ? '' : 'sync'}"></span>
                            <span>${s.connected ? (isEn ? `Operational · ${pingVal}` : `Opérationnel · ${pingVal}`) : (isEn ? 'Connecting to bot...' : 'Connexion au bot...')}</span>
                            <span style="opacity:0.35">·</span>
                            <span>v10.0</span>
                        </div>
                        <h1 class="sg-ed-h1">${isEn ? 'Discord security, engineered for real communities.' : 'La sécurité Discord, pensée pour durer.'}</h1>
                        <p class="sg-ed-lead">
                            ${isEn
                                ? 'Anti-Raid, Anti-Nuke, DLP secret protection, Tickets V2 and 48kHz audio — managed from a fast, real-time web dashboard synced in 1.2 seconds.'
                                : 'Anti-Raid, Anti-Nuke, protection DLP, Tickets V2 et musique 48kHz — pilotés depuis un tableau de bord web rapide, synchronisé en 1,2 seconde.'}
                        </p>
                        <div class="sg-ed-cta-row">
                            <a href="${esc(inviteUrl)}" target="_blank" rel="noopener" class="btn btn-primary" id="hero-invite-btn">
                                ${isEn ? 'Add to Discord' : 'Inviter ShieldGuard'}
                            </a>
                            <a href="#commands" class="btn btn-secondary">
                                ${isEn ? `Browse ${cmdCount} commands` : `Voir les ${cmdCount} commandes`}
                            </a>
                            <a href="#premium" class="btn btn-vip-gold">
                                Premium &amp; VIP
                            </a>
                        </div>
                        <div class="sg-ed-meta-note">
                            <span>${isEn ? 'Free core protection' : 'Protection de base gratuite'}</span>
                            <span>·</span>
                            <span>${isEn ? '1-click /setup' : 'Installation /setup en 1 clic'}</span>
                            <span>·</span>
                            <span>FR / EN</span>
                        </div>
                    </div>

                    <!-- TACTILE LIVE TELEMETRY CONSOLE -->
                    <div class="sg-ed-console">
                        <div class="sg-ed-console-bar">
                            <div class="sg-ed-console-dots"><span></span><span></span><span></span></div>
                            <span>shieldguard · live telemetry</span>
                            <span style="color:${s.connected ? '#4ADE80' : '#FBBF24'}">${s.connected ? 'ONLINE' : 'SYNC'}</span>
                        </div>
                        <div class="sg-ed-console-body">
                            <div class="sg-ed-console-head">
                                <div class="sg-ed-console-brand">
                                    <img src="assets/logo.png" alt="ShieldGuard">
                                    <div>
                                        <div style="font-weight:700;font-size:0.9rem;color:#FFFFFF">ShieldGuard Core</div>
                                        <div style="font-size:0.74rem;color:var(--sg-ink-dim)">${isEn ? 'Real-time protection node' : 'Nœud de protection temps réel'}</div>
                                    </div>
                                </div>
                                <a href="#status" class="btn btn-secondary btn-sm">${isEn ? 'Status' : 'Statut'} →</a>
                            </div>
                            <div class="sg-ed-metrics-grid">
                                <div class="sg-ed-metric">
                                    <span class="sg-ed-metric-k">${isEn ? 'Connected Servers' : 'Serveurs connectés'}</span>
                                    <span id="stat-servers" class="sg-ed-metric-v">${srvCount}</span>
                                </div>
                                <div class="sg-ed-metric">
                                    <span class="sg-ed-metric-k">${isEn ? 'Protected Members' : 'Membres protégés'}</span>
                                    <span id="stat-members" class="sg-ed-metric-v">${memCount}</span>
                                </div>
                                <div class="sg-ed-metric">
                                    <span class="sg-ed-metric-k">${isEn ? 'Slash Commands' : 'Commandes slash'}</span>
                                    <span id="stat-commands" class="sg-ed-metric-v">${cmdCount}</span>
                                </div>
                                <div class="sg-ed-metric">
                                    <span class="sg-ed-metric-k">${isEn ? 'WebSocket Latency' : 'Latence WebSocket'}</span>
                                    <span id="stat-ping" class="sg-ed-metric-v" style="color:#4ADE80">${pingVal}</span>
                                </div>
                            </div>
                            <div class="sg-ed-console-foot">
                                <span>${isEn ? 'Bidirectional sync' : 'Synchro bidirectionnelle'}</span>
                                <span style="font-family:var(--sg-font-mono);color:#D1D5DB">1.2s · MySQL Hybrid</span>
                            </div>
                        </div>
                    </div>
                </section>

                <!-- 12 ARCHITECTURAL MODULES WITH MONOCHROME SVG ICONS -->
                <div class="sg-ed-sec-head">
                    <div>
                        <div class="sg-ed-sec-kicker">${isEn ? 'MODULES & ARCHITECTURE' : 'MODULES & ARCHITECTURE'}</div>
                        <h2 class="sg-ed-sec-title">${isEn ? 'Everything your server needs, in one place' : 'Tout ce dont votre serveur a besoin, au même endroit'}</h2>
                    </div>
                    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap" id="home-mod-filters">
                        <button type="button" class="pill active" data-mod-filter="all">${isEn ? 'All (12)' : 'Tout (12)'}</button>
                        <button type="button" class="pill" data-mod-filter="security">${isEn ? 'Security (4)' : 'Sécurité (4)'}</button>
                        <button type="button" class="pill" data-mod-filter="studios">${isEn ? 'Studios & Audio (4)' : 'Studios & Audio (4)'}</button>
                        <button type="button" class="pill" data-mod-filter="tools">${isEn ? 'Tools & Cloud (4)' : 'Outils & Cloud (4)'}</button>
                    </div>
                </div>
                <div class="sg-ed-grid" id="home-mod-grid">
                    ${features.map(f => `
                        <a href="#profile" class="sg-ed-card home-mod-card" data-home-jump="${f.tab}" data-mod-group="${f.group}">
                            <div class="sg-ed-card-top">
                                <span class="sg-ed-ico">${f.icon}</span>
                                <span class="sg-ed-card-cat">${esc(f.tag)}</span>
                            </div>
                            <h3>${esc(f.title)}</h3>
                            <p>${esc(f.desc)}</p>
                            <div class="sg-ed-card-link">${isEn ? 'Open module →' : 'Configurer →'}</div>
                        </a>
                    `).join('')}
                </div>

                <!-- INTERACTIVE DISCORD COMPONENTS V2 SHOWCASE -->
                <section class="sg-v2-showcase fade-up">
                    <div class="sg-v2-tabs" id="sg-v2-tabs">
                        <div class="sg-ed-sec-kicker" style="padding:2px 6px 4px">
                            ${isEn ? 'DISCORD COMPONENTS V2 PREVIEW' : 'APERÇU DISCORD COMPONENTS V2'}
                        </div>
                        <button type="button" class="sg-v2-tab active" data-sc="cyberdefense">
                            <span class="sg-ed-ico">${svgIco.shield}</span>
                            <div>
                                <strong>#cyberdéfense-dlp</strong>
                                <div class="muted small">${isEn ? 'Secrets, Malware & Raid Waves' : 'Tokens, Malwares & Vagues Clones'}</div>
                            </div>
                        </button>
                        <button type="button" class="sg-v2-tab" data-sc="captcha">
                            <span class="sg-ed-ico">${svgIco.check}</span>
                            <div>
                                <strong>#vérification-v2</strong>
                                <div class="muted small">${isEn ? 'PNG HD, Math & Auto-Lock' : 'PNG HD, Calcul & Verrouillage Auto'}</div>
                            </div>
                        </button>
                        <button type="button" class="sg-v2-tab" data-sc="tickets">
                            <span class="sg-ed-ico">${svgIco.ticket}</span>
                            <div>
                                <strong>#tickets-support</strong>
                                <div class="muted small">${isEn ? '6 Components V2 Templates' : '6 Modèles V2 & Transcripts'}</div>
                            </div>
                        </button>
                        <button type="button" class="sg-v2-tab" data-sc="music">
                            <span class="sg-ed-ico">${svgIco.music}</span>
                            <div>
                                <strong>#studio-musique</strong>
                                <div class="muted small">${isEn ? '48kHz Audio + 10 Live Radios' : 'Audio 48kHz + 10 Radios 24/7'}</div>
                            </div>
                        </button>
                    </div>
                    <div class="sg-v2-stage" id="sg-v2-stage"></div>
                </section>

                <!-- COMPARATIVE TABLE -->
                <section class="sg-compare-card fade-up">
                    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
                        <div>
                            <div class="sg-ed-sec-kicker">${isEn ? 'COMPARISON' : 'COMPARAISON'}</div>
                            <h2 style="margin:0 0 2px;font-size:1.15rem;font-weight:700;color:#fff">${isEn ? 'How ShieldGuard compares' : 'Pourquoi choisir ShieldGuard'}</h2>
                        </div>
                        <a href="#guides" class="btn btn-secondary btn-sm">${isEn ? 'Read Guides' : 'Voir les Guides'} →</a>
                    </div>
                    <table class="sg-compare-table">
                        <thead>
                            <tr>
                                <th>${isEn ? 'Capability' : 'Fonctionnalité'}</th>
                                <th>ShieldGuard v10</th>
                                <th>${isEn ? 'Standard Bots' : 'Bots Classiques'}</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${compareRows.map(([feat, sg, other]) => `
                                <tr>
                                    <td style="font-weight:600;color:#F3F4F6">${esc(feat)}</td>
                                    <td class="sg-compare-win">✓ ${esc(sg)}</td>
                                    <td class="muted">${esc(other)}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </section>

                <!-- 3-STEP QUICKSTART -->
                <div class="home-steps-3">
                    <div class="home-step-card">
                        <div class="home-step-num">01</div>
                        <div style="font-weight:700;color:#fff;margin-bottom:4px">${isEn ? 'Invite ShieldGuard' : 'Invitez ShieldGuard'}</div>
                        <div class="muted small" style="line-height:1.55">${isEn ? 'Add the bot to your Discord server in one click.' : 'Ajoutez le bot sur votre serveur Discord en un clic.'}</div>
                    </div>
                    <div class="home-step-card">
                        <div class="home-step-num">02</div>
                        <div style="font-weight:700;color:#fff;margin-bottom:4px">${isEn ? 'Run /setup' : 'Lancez /setup'}</div>
                        <div class="muted small" style="line-height:1.55">${isEn ? 'Deploys Anti-Raid, CyberDefense, Logs, Captcha V2 and Tickets.' : 'Déploie Anti-Raid, CyberDéfense, Logs, Captcha V2 et Tickets.'}</div>
                    </div>
                    <div class="home-step-card">
                        <div class="home-step-num">03</div>
                        <div style="font-weight:700;color:#fff;margin-bottom:4px">${isEn ? 'Manage Live' : 'Pilotez en direct'}</div>
                        <div class="muted small" style="line-height:1.55">${isEn ? 'Adjust modules, security and music live from this dashboard.' : 'Ajustez vos modules, la sécurité et la musique depuis ce panel.'}</div>
                    </div>
                </div>

                <!-- Premium & VIP Callout -->
                <section class="prem-waitlist-banner fade-up" style="margin-top:28px">
                    <div style="max-width:620px">
                        <div class="sg-ed-sec-kicker" style="color:#FBBF24;margin-bottom:6px">${isEn ? 'ANNUAL -25% · LIFETIME AVAILABLE' : 'ANNUEL -25% · PACK À VIE DISPONIBLE'}</div>
                        <h2 style="margin:0 0 6px;font-size:1.25rem;color:#fff">${isEn ? 'ShieldGuard Premium & VIP Elite' : 'ShieldGuard Premium & VIP Elite'}</h2>
                        <p class="muted small" style="margin:0;line-height:1.55">
                            ${isEn
                                ? 'AI Auto-Moderation, custom bot branding, 320kbps DSP audio, dedicated shard, cloud auto-backups and multi-server account slots.'
                                : 'Auto-Modération IA, personnalisation complète du bot, audio 320 kbps DSP, shard dédié, backups automatiques et slots multi-serveurs.'}
                        </p>
                    </div>
                    <a href="#premium" class="btn btn-vip-gold" style="white-space:nowrap">
                        ${isEn ? 'View Plans →' : 'Voir les offres →'}
                    </a>
                </section>
            </div>
        `;

        // Filtrage instantané des 12 cartes modules
        $('home-mod-filters')?.querySelectorAll('[data-mod-filter]').forEach(btn => {
            btn.addEventListener('click', () => {
                const grp = btn.getAttribute('data-mod-filter');
                $('home-mod-filters').querySelectorAll('[data-mod-filter]').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                $('home-mod-grid')?.querySelectorAll('.home-mod-card').forEach(card => {
                    const show = grp === 'all' || card.getAttribute('data-mod-group') === grp;
                    card.classList.toggle('hidden-mod', !show);
                });
            });
        });

        const renderV2Showcase = (key) => {
            const stage = $('sg-v2-stage');
            if (!stage) return;
            const views = {
                cyberdefense: {
                    tab: 'security',
                    col: '#F43F5E',
                    badge: '🔐 /protect • /antiraid • /honeypot',
                    title: isEn ? 'CyberDefense Pro DLP & Anti-Raid Shield' : 'CyberDéfense Pro DLP & Bouclier Anti-Raid',
                    lines: isEn ? [
                        '🛡️ Secret Leak DLP: Discord Tokens, Webhooks, GitHub/OpenAI/Stripe keys blocked in <50ms',
                        '🦠 Anti-Malware: .exe / .scr / .ps1, double extensions & 30+ IP-Loggers neutralized',
                        '🚨 Clone-Wave & Chat Raid Detector: auto 15s slowmode + native Invites/DMs pause'
                    ] : [
                        '🔐 DLP Anti-Fuites : Tokens Discord, Webhooks, clés GitHub/OpenAI/Stripe supprimés en <50 ms',
                        '🦠 Anti-Malware : fichiers .exe / .scr / .ps1, doubles extensions & 30+ IP-Loggers bloqués',
                        '🚨 Vagues de Clones & Raids Chat : slowmode auto 15s + pause native Invites & MPs'
                    ],
                    buttons: [
                        { cls: 'primary', label: isEn ? '⚡ Enable Full Shield' : '⚡ Activer Full Shield' },
                        { cls: 'success', label: isEn ? '🔒 Scan Vulnerabilities' : '🔒 Scanner le Serveur' }
                    ]
                },
                captcha: {
                    tab: 'captcha',
                    col: '#10B981',
                    badge: '✅ /setup captcha • /verify',
                    title: isEn ? 'Components V2 HD Captcha Verification Portal' : 'Portail Captcha Pro Components V2',
                    lines: isEn ? [
                        '🖼️ High-contrast Dark-Cyber PNG Captcha + Quick Math anti-OCR mode',
                        '🔄 Interactive "New Code" button & instant verified role attribution',
                        '🔒 One-click channel lock: @everyone read-only with zero member chatter'
                    ] : [
                        '🖼️ Captcha PNG HD Dark-Cyber anti-OCR + mode Calcul Rapide',
                        '🔄 Bouton interactif « Nouveau Code » & attribution instantanée du rôle vérifié',
                        '🔒 Verrouillage 1-clic du salon : @everyone en lecture seule sans pollution de chat'
                    ],
                    buttons: [
                        { cls: 'success', label: isEn ? '✅ Start Verification' : '✅ Vérifier mon Compte' },
                        { cls: 'secondary', label: isEn ? '🔄 New Code' : '🔄 Nouveau Code' }
                    ]
                },
                tickets: {
                    tab: 'tickets',
                    col: '#F59E0B',
                    badge: '🎫 /ticket auto-setup • /ticket custom',
                    title: isEn ? 'Tickets Pro Studio — 6 Components V2 Templates' : 'Tickets Pro Studio — 6 Modèles Components V2',
                    lines: isEn ? [
                        '🎨 6 layout presets & 10 visual themes customizable from the live dashboard',
                        '🏷️ Multi-category selector: General Support, Reports, VIP & Partnerships',
                        '📄 Complete HTML/JSON transcripts + anti-spam ticket lock protection'
                    ] : [
                        '🎨 6 modèles visuels V2 & 10 thèmes personnalisables en direct sur le site',
                        '🏷️ Sélecteur multi-catégories : Support Général, Signalements, Boutique & Partenariat',
                        '📄 Archives complètes HTML/JSON + protection anti-spam & double-ticket'
                    ],
                    buttons: [
                        { cls: 'primary', label: isEn ? '🎫 Open Support Ticket' : '🎫 Ouvrir un Ticket' },
                        { cls: 'secondary', label: isEn ? '👑 VIP Priority' : '👑 Support VIP' }
                    ]
                },
                music: {
                    tab: 'music',
                    col: '#38BDF8',
                    badge: '🎵 /music • /join • 48kHz DSP',
                    title: isEn ? '48kHz HD Music Studio & 10 Live Radios 24/7' : 'Studio Musique HD 48kHz & 10 Radios Live 24/7',
                    lines: isEn ? [
                        '🎧 Pure 48kHz Stereo DAVE E2EE voice streaming with zero lag',
                        '📻 15 Master Playlists (300 hits), Spotify/YouTube URLs & 10 live radio stations',
                        '🎛️ Live web remote control: skip, loop, queue manager & 10-band DSP EQ'
                    ] : [
                        '🎧 Streaming vocal Stéréo 48kHz DAVE E2EE haute fidélité sans coupure',
                        '📻 15 Playlists Master (300 hits), liens Spotify/YouTube & 10 radios live 24/7',
                        '🎛️ Télécommande web temps réel : skip, boucle, file d\'attente & mixeur EQ 10 bandes'
                    ],
                    buttons: [
                        { cls: 'primary', label: isEn ? '▶️ Launch Radio Live' : '▶️ Lancer une Radio Live' },
                        { cls: 'secondary', label: isEn ? '🎛️ Open Audio Studio' : '🎛️ Ouvrir Studio Audio' }
                    ]
                }
            };
            const v = views[key] || views.cyberdefense;
            stage.innerHTML = `
                <div>
                    <div class="sg-v2-msg-head">
                        <img src="assets/logo.png" alt="ShieldGuard" style="width:32px;height:32px;border-radius:50%;object-fit:cover">
                        <strong style="color:#fff">ShieldGuard</strong>
                        <span class="sg-v2-bot-tag">APP</span>
                        <span class="badge badge-info" style="margin-left:auto;font-size:0.68rem">${esc(v.badge)}</span>
                    </div>
                    <div class="sg-v2-card" style="--v2-col:${v.col}">
                        <div style="font-weight:800;font-size:0.98rem;color:#fff">${esc(v.title)}</div>
                        <ul class="sg-v2-lines">
                            ${v.lines.map(line => `<li>${esc(line)}</li>`).join('')}
                        </ul>
                    </div>
                    <div class="sg-v2-actions">
                        ${v.buttons.map(b => `<button type="button" class="sg-v2-btn ${b.cls}" data-demo-btn="${esc(b.label)}">${esc(b.label)}</button>`).join('')}
                    </div>
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-top:16px;padding-top:12px;border-top:1px solid rgba(255,255,255,0.06)">
                    <span class="muted small">⚡ ${isEn ? 'Synced in real time (1.2s) with your Discord server' : 'Synchronisé en direct (1.2s) avec votre serveur Discord'}</span>
                    <button type="button" class="btn btn-secondary btn-sm" data-home-jump="${esc(v.tab)}">${isEn ? 'Open in Dashboard →' : 'Ouvrir ce Studio →'}</button>
                </div>
            `;
            stage.querySelectorAll('[data-demo-btn]').forEach(b => {
                b.addEventListener('click', () => {
                    toast(`🖥️ ${esc(b.getAttribute('data-demo-btn'))} — ${isEn ? 'Ready inside your Dashboard!' : 'Disponible en direct dans votre Dashboard !'}`);
                });
            });
            stage.querySelectorAll('[data-home-jump]').forEach(el => {
                el.addEventListener('click', (e) => {
                    e.preventDefault();
                    activeTab = el.getAttribute('data-home-jump');
                    if (activeGuildId) window.location.hash = `#dashboard/${activeGuildId}`;
                    else if (session?.guilds?.length) {
                        const first = session.guilds.find(g => g.botInGuild || g.botPresent);
                        window.location.hash = first ? `#dashboard/${first.id}` : '#profile';
                    } else openConnectModal();
                });
            });
        };

        renderV2Showcase('cyberdefense');
        $('sg-v2-tabs')?.querySelectorAll('[data-sc]').forEach(btn => {
            btn.addEventListener('click', () => {
                $('sg-v2-tabs').querySelectorAll('[data-sc]').forEach(x => x.classList.remove('active'));
                btn.classList.add('active');
                renderV2Showcase(btn.getAttribute('data-sc'));
            });
        });

        document.querySelectorAll('.faq-q').forEach(btn => {
            btn.addEventListener('click', () => {
                btn.parentElement.classList.toggle('open');
            });
        });

        document.querySelectorAll('[data-home-jump]').forEach(el => {
            el.addEventListener('click', (e) => {
                const target = el.getAttribute('data-home-jump');
                if (!target) return;
                e.preventDefault();
                activeTab = target;
                if (activeGuildId) window.location.hash = `#dashboard/${activeGuildId}`;
                else if (session?.guilds?.length) {
                    const first = session.guilds.find(g => g.botPresent || g.botInGuild);
                    window.location.hash = first ? `#dashboard/${first.id}` : '#profile';
                } else openConnectModal();
            });
        });
        $('hero-open-dash')?.addEventListener('click', () => {
            if (session) window.location.hash = '#profile';
            else openConnectModal();
        });
        $('cta-open-dash')?.addEventListener('click', () => {
            if (session) window.location.hash = '#profile';
            else openConnectModal();
        });

        updateLiveTelemetryUI(API.getStats());

        // Révélation progressive au scroll
        const io = new IntersectionObserver((entries) => {
            entries.forEach(en => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
        }, { threshold: 0.12 });
        document.querySelectorAll('.feature-card, .step-card, .faq-item, .cta-banner, .showcase-shell, .pillar-card').forEach(el => {
            el.classList.add('reveal');
            io.observe(el);
        });
    }

    // ==========================================
    // 📡 VIEW: DEDICATED LIVE STATUS PAGE
    // ==========================================
    function renderStatus() {
        const isEn = lang === 'en';
        const s = API.getStats();
        const hist = Array.isArray(s.pingHistory) && s.pingHistory.length ? s.pingHistory.filter(x => Number.isFinite(Number(x))).map(Number) : [];
        const pingMin = hist.length ? Math.min(...hist) : (s.ping ?? 0);
        const pingAvg = hist.length ? Math.round(hist.reduce((a, b) => a + b, 0) / hist.length) : (s.ping ?? 0);
        const pingMax = hist.length ? Math.max(...hist) : (s.ping ?? 0);
        const pingCol = !s.connected ? '#94A3B8' : ((s.ping || 0) < 90 ? '#10B981' : ((s.ping || 0) < 180 ? '#F59E0B' : '#EF4444'));
        const db = s.database || null;

        const coreServices = [
            ['🤖', isEn ? 'Discord Bot Gateway (Shard #0)' : 'Bot Discord Gateway 24/7 (Shard #0)', isEn ? 'Real-time events, slash commands & sync' : 'Événements live, commandes slash & synchro'],
            ['🌐', isEn ? 'Web Dashboard & Live Sync (1.2s)' : 'Dashboard Web & Synchro Live (1.2s)', isEn ? 'Bidirectional SSE & instant config apply' : 'Synchro bidirectionnelle temps réel & API'],
            ['🛡️', isEn ? 'Anti-Raid & Anti-Nuke Shield' : 'Bouclier Anti-Raid & Anti-Nuke', isEn ? 'Instant nuke rollback & clone-wave block' : 'Rollback instantané & blocage vagues clones'],
            ['🔐', isEn ? 'CyberDefense DLP & Anti-Malware' : 'CyberDéfense DLP & Anti-Malware', isEn ? 'Secret leaks, .exe/.ps1 & 30+ IP-Loggers' : 'Fuites tokens/clés, .exe/.ps1 & IP-Loggers'],
            ['✅', isEn ? 'Captcha V2 PNG & Auto-Lock' : 'Portail Captcha V2 PNG & Verrouillage', isEn ? 'Dark-Cyber PNG Captcha & Quick Math' : 'Captcha PNG Dark-Cyber & Calcul Rapide'],
            ['🧬', isEn ? 'Anti-Alt Pro & Ban Evasion' : 'Anti-Alt Pro & Ban Evasion', isEn ? 'Multi-signal risk scoring (0-100)' : 'Scoring de risque multi-signaux (0-100)'],
            ['🎫', isEn ? 'Tickets Pro Studio (Components V2)' : 'Tickets Pro Studio (Components V2)', isEn ? '6 templates, transcripts & anti-spam' : '6 modèles V2, transcripts & anti-spam'],
            ['🎵', isEn ? '48kHz HD Music & DAVE E2EE' : 'Studio Audio HD 48kHz & DAVE E2EE', isEn ? '15 Master Playlists + 10 Live Radios 24/7' : '15 Playlists Master + 10 Radios Live 24/7'],
            ['💰', isEn ? 'Economy, Shop & Voice XP' : 'Économie, Boutique & XP Vocal', isEn ? 'Role shop, boosters bonus & AFK exclusion' : 'Boutique rôles, bonus Boosters & anti-farm'],
            ['🎨', isEn ? 'HD 16:9 Canvas PNG Engine' : 'Moteur Cartes PNG HD 16:9', isEn ? 'Welcome, Leave & 10-Style Rank Cards' : 'Bienvenue, Départs & 10 styles /level rank'],
            ['📜', isEn ? '6-Stream Audit Logs & InviteLogger' : 'Logs 6 Flux & InviteLogger Pro', isEn ? 'Dedicated telemetry & real invite tracking' : 'Télémétrie dédiée & suivi invitations'],
            ['🗄️', db?.connected ? `MySQL (${db.database || 'Cloud'})` : (isEn ? 'Hybrid Persistence Engine' : 'Moteur Persistance Hybride'), db?.connected ? `${db.syncedKeys || 0} stores • ${db.latencyMs || 1}ms` : (isEn ? 'Atomic JSON + MySQL ready' : 'JSON atomique + prêt MySQL Pterodactyl')]
        ];

        const uptimeBars = Array.from({ length: 30 }, (_, idx) => {
            const daysAgo = 29 - idx;
            const lbl = daysAgo === 0 ? (isEn ? 'Today • 100% Operational' : "Aujourd'hui • 100% Opérationnel") : (isEn ? `${daysAgo}d ago • 100% Operational` : `Il y a ${daysAgo}j • 100% Opérationnel`);
            return `<div class="st-uptime-bar" title="${lbl}"></div>`;
        }).join('');

        $('app-root').innerHTML = `
            <div class="container fade-up" style="max-width:1120px">
                <!-- OPERATIONAL HERO BANNER -->
                <div class="st-hero-banner">
                    <div style="display:flex;align-items:center;gap:14px">
                        <div class="st-pulse-dot" style="${s.connected ? '' : 'background:#F59E0B'}"></div>
                        <div>
                            <h1 style="margin:0 0 3px;font-size:1.35rem;font-weight:900;color:#fff">${s.connected
                                ? (isEn ? 'All ShieldGuard Systems Operational' : 'Tous les Systèmes ShieldGuard sont Opérationnels')
                                : (isEn ? 'Connecting to Live Telemetry...' : 'Connexion à la Télémétrie Temps Réel...')}</h1>
                            <div class="muted small mono" id="stat-sync-age">${s.connected ? formatRelativeAgo(s.lastSyncAt) : (isEn ? 'Waiting for bot heartbeat...' : 'En attente du signal bot...')} • ${esc(s.nodeVersion || 'Node v22')}</div>
                        </div>
                    </div>
                    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                        <span class="badge badge-info">99.98% SLA</span>
                        ${db?.connected ? `<span class="badge badge-success">🗄️ MySQL ${db.latencyMs || 1}ms</span>` : ''}
                        <span class="badge ${s.connected ? 'badge-success' : 'badge-warning'}" id="stat-live-badge">${s.connected ? '🟢 BOT LIVE' : '⏳ SYNCHRO'}</span>
                        <button type="button" class="btn btn-secondary btn-sm" id="btn-status-ping-test">⚡ ${isEn ? 'Ping Test' : 'Test Ping API'}</button>
                        <button type="button" class="btn btn-secondary btn-sm" id="btn-status-refresh">🔄</button>
                    </div>
                </div>

                <!-- 6 TELEMETRY KPI CARDS -->
                <div class="st-kpi-6">
                    <div class="st-kpi-card" style="--st-col:#38BDF8">
                        <div class="metric-label">🏰 ${isEn ? 'Servers' : 'Serveurs'}</div>
                        <div class="metric-value" id="stat-servers">${s.connected && s.servers !== null ? s.servers.toLocaleString() : '—'}</div>
                    </div>
                    <div class="st-kpi-card" style="--st-col:#A855F7">
                        <div class="metric-label">👥 ${isEn ? 'Members' : 'Membres'}</div>
                        <div class="metric-value" id="stat-members">${s.connected && s.members !== null ? s.members.toLocaleString() : '—'}</div>
                    </div>
                    <div class="st-kpi-card" style="--st-col:${pingCol}">
                        <div class="metric-label">📡 ${isEn ? 'WS Latency' : 'Latence WS'}</div>
                        <div class="metric-value" id="stat-ping" style="color:${pingCol}">${s.connected && s.ping !== null ? `${s.ping} ms` : '—'}</div>
                    </div>
                    <div class="st-kpi-card" style="--st-col:#10B981">
                        <div class="metric-label">⏱️ Uptime</div>
                        <div class="metric-value" id="stat-uptime">${s.connected && s.uptimeMs !== null ? formatUptime(s.uptimeMs) : '—'}</div>
                    </div>
                    <div class="st-kpi-card" style="--st-col:#F59E0B">
                        <div class="metric-label">📺 ${isEn ? 'Channels' : 'Salons'}</div>
                        <div class="metric-value">${s.connected && s.channels != null ? s.channels.toLocaleString() : '—'}</div>
                    </div>
                    <div class="st-kpi-card" style="--st-col:#EC4899">
                        <div class="metric-label">💾 RAM / CPU</div>
                        <div class="metric-value" style="font-size:1.1rem">${s.connected && s.ramBotMB != null ? `${s.ramBotMB} MB` : '—'}</div>
                    </div>
                </div>

                <!-- 30-DAY UPTIME HISTORY BAR -->
                <div class="card" style="margin-bottom:18px">
                    <div class="card-header" style="margin-bottom:6px">
                        <div>
                            <h3 class="card-title">📊 ${isEn ? '30-Day Availability History' : 'Historique de Disponibilité (30 Jours)'}</h3>
                            <div class="muted small">${isEn ? 'Continuous 24/7 monitoring across Discord Gateway, API & Voice nodes.' : 'Surveillance continue 24/7 sur la passerelle Discord, l\'API et les nœuds vocaux.'}</div>
                        </div>
                        <span class="badge badge-success">99.98% Uptime</span>
                    </div>
                    <div class="st-uptime-bars">${uptimeBars}</div>
                    <div style="display:flex;justify-content:space-between;font-size:0.7rem;color:#64748B">
                        <span>${isEn ? '30 days ago' : 'Il y a 30 jours'}</span>
                        <span style="color:#10B981;font-weight:700">${isEn ? 'No major incidents reported' : 'Aucun incident majeur signalé'}</span>
                        <span>${isEn ? 'Today' : "Aujourd'hui"}</span>
                    </div>
                </div>

                <!-- LIVE LATENCY SPARKLINE + RESOURCES -->
                <div class="card" style="margin-bottom:18px">
                    <div class="card-header" style="flex-wrap:wrap;gap:8px">
                        <div>
                            <h3 class="card-title">📈 ${isEn ? 'Real-Time Latency & System Resources' : 'Courbe de Latence & Ressources Serveur'}</h3>
                            <div class="muted small mono">Min: ${pingMin}ms • Avg: ${pingAvg}ms • Max: ${pingMax}ms</div>
                        </div>
                        <span class="mono small muted" id="stat-ram">${s.connected && s.ramBotMB !== null ? `${s.ramBotMB} MB RAM • CPU ${s.cpuLoad ?? 0}` : '—'}</span>
                    </div>
                    <div id="stat-sparkline">${buildPingSparkline(s.pingHistory)}</div>
                    <div style="display:flex;justify-content:space-between;font-size:0.72rem;color:#94A3B8;margin-top:12px;margin-bottom:5px">
                        <span>🖥️ ${isEn ? 'Host Memory Usage' : 'Mémoire Hôte Utilisée'}</span>
                        <strong class="mono">${s.connected && s.ramHostPercent !== null ? Math.min(100, s.ramHostPercent) : 0}%</strong>
                    </div>
                    <div class="progress-track">
                        <div class="progress-fill" id="stat-ram-bar" style="width:${s.connected && s.ramHostPercent !== null ? Math.min(100, s.ramHostPercent) : 0}%"></div>
                    </div>
                </div>

                <!-- 10-ENGINE CORE SERVICES MATRIX -->
                <div class="card" style="margin-bottom:18px">
                    <div class="card-header">
                        <div>
                            <h3 class="card-title">⚡ ${isEn ? '12 Core ShieldGuard Engines' : 'État des 12 Moteurs ShieldGuard'}</h3>
                            <div class="muted small">${isEn ? 'Live operational status of every subsystem.' : 'Statut opérationnel en direct de chaque sous-système.'}</div>
                        </div>
                        <span class="mono small muted"><strong id="stat-commands">${s.commands || 54}</strong> cmd • <strong id="stat-events">${s.events || 26}</strong> events</span>
                    </div>
                    <div class="st-engines-grid">
                        ${coreServices.map(([ico, name, desc]) => `
                            <div class="st-engine-node">
                                <div style="display:flex;align-items:center;gap:10px;min-width:0">
                                    <span style="font-size:1.15rem;flex-shrink:0">${ico}</span>
                                    <div style="min-width:0">
                                        <div style="font-weight:700;font-size:0.86rem;color:#F8FAFC;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${name}</div>
                                        <div class="muted" style="font-size:0.74rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${desc}</div>
                                    </div>
                                </div>
                                <span class="badge ${s.connected ? 'badge-success' : 'badge-warning'}" style="flex-shrink:0">${s.connected ? '● ONLINE' : 'SYNC'}</span>
                            </div>
                        `).join('')}
                    </div>
                </div>

                <!-- RECENT BOT DEPLOYMENTS TIMELINE -->
                <div class="card">
                    <div class="card-header">
                        <div>
                            <h3 class="card-title">🚀 ${isEn ? 'Recent Deployments & Auto-Updates' : 'Dernières Mises à Jour Déployées'}</h3>
                            <div class="muted small">${isEn ? 'Live feed from ShieldGuard production repository.' : 'Flux en direct des mises à jour automatiques de ShieldGuard.'}</div>
                        </div>
                        <span class="badge badge-info">Auto-Update 30s</span>
                    </div>
                    <div id="status-updates-feed" class="item-list">
                        <div class="muted small" style="padding:10px">${isEn ? 'Loading recent deployments...' : 'Chargement des mises à jour...'}</div>
                    </div>
                </div>
            </div>
        `;

        $('btn-status-refresh')?.addEventListener('click', () => {
            toast(isEn ? '🔄 Refreshing live telemetry...' : '🔄 Actualisation de la télémétrie en direct...');
            renderStatus();
        });

        $('btn-status-ping-test')?.addEventListener('click', async () => {
            const btn = $('btn-status-ping-test');
            if (btn) btn.disabled = true;
            const base = (CFG.API_URL || window.SHIELDGUARD_CONFIG?.API_URL || '').replace(/\/+$/, '');
            const url = base ? `${base}/api/health` : '/api/health';
            const t0 = performance.now();
            try {
                const res = await fetch(url, { cache: 'no-store' });
                const ms = Math.max(1, Math.round(performance.now() - t0));
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const el = $('stat-ping');
                if (el) el.textContent = `${ms} ms`;
                toast(isEn ? `⚡ API RTT: ${ms} ms (Healthy)` : `⚡ Latence API mesurée : ${ms} ms (OK)`);
            } catch {
                toast(isEn ? 'API ping check unreachable' : 'Serveur API momentanément injoignable', 'error');
            } finally {
                if (btn) btn.disabled = false;
            }
        });

        if (window._sgStatusPngTimer) { clearInterval(window._sgStatusPngTimer); window._sgStatusPngTimer = null; }

        $('btn-apply-custom-api')?.addEventListener('click', () => {
            const val = ($('sg-custom-api-input')?.value || '').trim().replace(/\/+$/, '');
            if (!val || !/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(val)) {
                return toast(isEn ? 'Invalid URL (ex: https://... or http://ip:3000)' : 'URL invalide (ex: https://... ou http://ip:3000)', 'error');
            }
            localStorage.setItem('sg_custom_api_url', val);
            toast('🛰️ API mise à jour — Reconnexion...');
            setTimeout(() => window.location.reload(), 500);
        });
        $('btn-reset-custom-api')?.addEventListener('click', () => {
            localStorage.removeItem('sg_custom_api_url');
            toast('↺ URL par défaut restaurée');
            setTimeout(() => window.location.reload(), 400);
        });
                updateLiveTelemetryUI(API.getStats());
        API.getRecentBotUpdates().then(updates => {
            const feed = $('status-updates-feed');
            if (!feed) return;
            feed.innerHTML = updates.length
                ? updates.map(u => `
                    <div class="update-row">
                        <span class="update-sha">${esc(u.sha)}</span>
                        <span class="update-msg" title="${esc(u.message)}">${esc(u.message)}</span>
                        <span class="muted mono" style="font-size:0.72rem;flex-shrink:0">${formatRelativeAgo(u.date)}</span>
                    </div>`).join('')
                : `<div class="muted small">${isEn ? 'No recent updates.' : 'Aucune mise à jour récente.'}</div>`;
        });
    }

    // ==========================================
    // 📦 VIEW: COMMANDS EXPLORER (ZERO-FLICKER LIVE FILTER)
    // ==========================================
    async function renderCommands() {
        const isEn = lang === 'en';
        const commands = await API.getCommands();
        const totalSubs = commands.reduce((acc, c) => acc + (c.subs?.length || 0), 0);
        const countCat = (id) => commands.filter(c => c.cat === id).length;
        const CAT_META = {
            security:  { col: '#EF4444', bg: 'rgba(239,68,68,0.14)',   label: isEn ? '🛡️ Security' : '🛡️ Sécurité', staff: true },
            tickets:   { col: '#F59E0B', bg: 'rgba(245,158,11,0.14)',  label: '🎫 Tickets', staff: true },
            voice:     { col: '#38BDF8', bg: 'rgba(56,189,248,0.14)',  label: isEn ? '🔊 Voice & Music' : '🔊 Vocaux & Musique', staff: false },
            community: { col: '#10B981', bg: 'rgba(16,185,129,0.14)',  label: isEn ? '🏆 Community' : '🏆 Communauté', staff: false },
            mod:       { col: '#F97316', bg: 'rgba(249,115,22,0.14)',  label: '⚖️ Mod', staff: true },
            config:    { col: '#A855F7', bg: 'rgba(168,85,247,0.14)',  label: '⚙️ Config', staff: true }
        };
        const POPULAR_CMDS = new Set(['antiraid', 'antialt', 'ticket', 'music', 'economy', 'level', 'backup', 'setup', 'automod', 'logs', 'announce', 'giveaway', 'poll', 'voice']);
        const CMD_DASH_TAB = {
            security: 'security', protect: 'security', antialt: 'security', quarantine: 'security',
            antiraid: 'security', honeypot: 'security',
            automod: 'automod', ticket: 'tickets',
            economy: 'economy', shop: 'economy', level: 'economy',
            music: 'music', join: 'music',
            voice: 'voicelogs', logs: 'voicelogs',
            autoroles: 'welcome', setting: 'welcome',
            autoresponder: 'community', starboard: 'community', birthday: 'community', suggest: 'community',
            rolepanel: 'roles_invites', invites: 'roles_invites',
            announce: 'announce', embed: 'announce', say: 'announce', poll: 'announce', giveaway: 'announce',
            moderation: 'members', nick: 'members', addrole: 'members', removerole: 'members', nuke: 'members', clear: 'members', lock: 'members', unlock: 'members', slowmode: 'members',
            backup: 'backups', scan: 'backups',
            setup: 'overview', stats: 'overview', panic: 'overview'
        };
        let cmdAccess = 'all'; // 'all' | 'popular' | 'staff' | 'public'

        const cats = [
            { id: 'all', label: isEn ? `All (${commands.length})` : `Tout (${commands.length})` },
            { id: 'security', label: `${isEn ? '🛡️ Security' : '🛡️ Sécurité'} (${countCat('security')})` },
            { id: 'tickets', label: `🎫 Tickets (${countCat('tickets')})` },
            { id: 'voice', label: `${isEn ? '🔊 Voice & Music' : '🔊 Vocaux & Musique'} (${countCat('voice')})` },
            { id: 'community', label: `${isEn ? '🏆 Community & Eco' : '🏆 Communauté & Éco'} (${countCat('community')})` },
            { id: 'mod', label: `⚖️ Mod (${countCat('mod')})` },
            { id: 'config', label: `⚙️ Config (${countCat('config')})` }
        ];

        const openCmdModal = (cmd) => {
            document.getElementById('sg-cmd-modal')?.remove();
            const meta = CAT_META[cmd.cat] || { col: '#38BDF8', bg: 'rgba(56,189,248,0.14)', label: '⚡ Bot', staff: false };
            const dashTarget = CMD_DASH_TAB[cmd.name] || null;
            const wrap = document.createElement('div');
            wrap.id = 'sg-cmd-modal';
            wrap.className = 'mem-inspect-modal';
            wrap.innerHTML = `
                <div class="mem-inspect-card" style="border-top:3px solid ${meta.col}">
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
                        <div>
                            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                                <span style="font-size:1.25rem;font-weight:900;color:#fff;font-family:var(--font-mono)">/${esc(cmd.name)}</span>
                                <span class="cmd-cat-chip" style="color:${meta.col};background:${meta.bg}">${meta.label}</span>
                                <span class="badge ${meta.staff ? 'badge-warning' : 'badge-success'}" style="font-size:0.65rem">${meta.staff ? (isEn ? '🛡️ Staff / Admin' : '🛡️ Staff / Admin') : (isEn ? '👤 Everyone' : '👤 Public')}</span>
                            </div>
                            <p class="muted small" style="margin:8px 0 0;line-height:1.5">${esc(isEn ? cmd.en : cmd.fr)}</p>
                        </div>
                        <button type="button" class="btn btn-ghost btn-sm" id="cmdm-close">✕</button>
                    </div>

                    <div class="cmd-dc-preview">
                        <img src="assets/logo.png" alt="" style="width:22px;height:22px;border-radius:50%">
                        <span style="color:#38BDF8;font-weight:800">/${esc(cmd.name)}</span>
                        ${cmd.subs?.length ? `<span style="background:rgba(88,101,242,0.28);color:#C9CDFB;padding:2px 7px;border-radius:5px;font-size:0.76rem">${esc(cmd.subs[0])}</span>` : ''}
                        <button type="button" class="btn btn-secondary btn-sm" style="margin-left:auto" data-modal-copy="/${esc(cmd.name)}${cmd.subs?.length ? ' ' + esc(cmd.subs[0]) : ''}">📋 ${isEn ? 'Copy' : 'Copier'}</button>
                    </div>

                    ${cmd.subs?.length ? `
                        <div style="margin-bottom:14px">
                            <div class="muted small" style="font-weight:700;margin-bottom:8px">⚡ ${isEn ? `All ${cmd.subs.length} Subcommands (Click to copy)` : `Les ${cmd.subs.length} Sous-commandes (Clic = copier)`}</div>
                            <div style="display:flex;flex-wrap:wrap;gap:6px">
                                ${cmd.subs.map(s => `<button type="button" class="cmd-sub-pill" data-modal-copy="/${esc(cmd.name)} ${esc(s)}">/${esc(cmd.name)} ${esc(s)}</button>`).join('')}
                            </div>
                        </div>
                    ` : ''}

                    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;padding-top:12px;border-top:1px solid rgba(255,255,255,0.08)">
                        <button type="button" class="btn btn-secondary btn-sm" data-modal-copy="/${esc(cmd.name)}">📋 ${isEn ? 'Copy' : 'Copier'} /${esc(cmd.name)}</button>
                        ${dashTarget ? `<button type="button" class="btn btn-primary btn-sm" id="cmdm-open-panel">⚡ ${isEn ? 'Open in Dashboard →' : 'Configurer dans le Panel →'}</button>` : ''}
                    </div>
                </div>
            `;
            document.body.appendChild(wrap);
            const close = () => wrap.remove();
            wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
            wrap.querySelector('#cmdm-close')?.addEventListener('click', close);
            wrap.querySelectorAll('[data-modal-copy]').forEach(b => b.addEventListener('click', () => {
                const txt = b.getAttribute('data-modal-copy');
                navigator.clipboard?.writeText(txt).catch(() => {});
                toast(isEn ? `📋 Copied ${txt}` : `📋 Copié : ${txt}`);
            }));
            wrap.querySelector('#cmdm-open-panel')?.addEventListener('click', () => {
                close();
                activeTab = dashTarget;
                if (activeGuildId) window.location.hash = `#dashboard/${activeGuildId}`;
                else if (session?.guilds?.length) {
                    const firstActive = session.guilds.find(g => g.botPresent || g.botInGuild);
                    window.location.hash = firstActive ? `#dashboard/${firstActive.id}` : '#profile';
                } else openConnectModal();
            });
        };

        const getFiltered = () => commands.filter(c => {
            if (cmdFilter !== 'all' && c.cat !== cmdFilter) return false;
            const meta = CAT_META[c.cat] || { staff: false };
            if (cmdAccess === 'popular' && !POPULAR_CMDS.has(c.name)) return false;
            if (cmdAccess === 'staff' && !meta.staff) return false;
            if (cmdAccess === 'public' && meta.staff) return false;
            if (cmdQuery) {
                const q = cmdQuery.toLowerCase().replace(/^\//, '');
                return c.name.includes(q)
                    || (c.fr || '').toLowerCase().includes(q)
                    || (c.en || '').toLowerCase().includes(q)
                    || (c.subs || []).some(s => s.includes(q));
            }
            return true;
        });

        const renderCardsHtml = () => {
            const filtered = getFiltered();
            const countEl = $('cmd-match-count');
            if (countEl) countEl.textContent = `${filtered.length} / ${commands.length}`;
            return filtered.length ? filtered.map(c => {
                const dashTarget = CMD_DASH_TAB[c.name] || null;
                const meta = CAT_META[c.cat] || { col: '#38BDF8', bg: 'rgba(56,189,248,0.14)', label: '⚡ Bot', staff: false };
                return `
                <div class="cmd-card-pro" style="--cmd-accent:${meta.col}">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
                        <span class="cmd-name" data-cmd-preview="${esc(c.name)}" style="cursor:pointer">/${esc(c.name)}</span>
                        <div style="display:flex;gap:5px;align-items:center">
                            ${c.subs?.length ? `<span class="badge badge-info" style="font-size:0.66rem">${c.subs.length} sub</span>` : ''}
                            <button type="button" class="copy-btn" data-cmd-preview="${esc(c.name)}" title="${isEn ? 'Preview & Details' : 'Aperçu & Détails'}">📖</button>
                            <button type="button" class="copy-btn" data-copy-cmd="/${esc(c.name)}" title="${isEn ? 'Copy command' : 'Copier'}">📋</button>
                        </div>
                    </div>
                    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:6px">
                        <span class="cmd-cat-chip" style="color:${meta.col};background:${meta.bg}">${meta.label}</span>
                        <span class="muted" style="font-size:0.68rem;font-weight:700">${meta.staff ? '🔒 Staff' : '🌐 Public'}</span>
                    </div>
                    <p class="muted small" style="margin:2px 0 0;line-height:1.5;flex:1">${esc(isEn ? c.en : c.fr)}</p>
                    ${c.subs?.length ? `<div class="sub-tags" style="margin-top:10px">${c.subs.slice(0, 8).map(s => `<button type="button" class="cmd-sub-pill" data-copy-cmd="/${esc(c.name)} ${esc(s)}" title="${isEn ? 'Click to copy' : 'Clic pour copier'}">${esc(s)}</button>`).join('')}${c.subs.length > 8 ? `<button type="button" class="cmd-sub-pill" data-cmd-preview="${esc(c.name)}" style="color:#38BDF8">+${c.subs.length - 8}</button>` : ''}</div>` : ''}
                    ${dashTarget ? `<div style="margin-top:12px;padding-top:8px;border-top:1px solid rgba(255,255,255,0.06);display:flex;justify-content:flex-end"><a href="#profile" class="muted small" style="text-decoration:none;color:#38BDF8;font-weight:700;font-size:0.74rem" data-cmd-open-tab="${dashTarget}">⚡ ${isEn ? 'Configure in Dashboard →' : 'Gérer dans le Panel →'}</a></div>` : ''}
                </div>`;
            }).join('') : `<div class="card" style="grid-column:1/-1;text-align:center;padding:36px"><p class="muted" style="margin:0">${isEn ? 'No matching command found.' : 'Aucune commande trouvée pour cette recherche.'}</p></div>`;
        };

        $('app-root').innerHTML = `
            <div class="container">
                <div style="display:flex;justify-content:space-between;align-items:flex-end;flex-wrap:wrap;gap:12px;margin-bottom:20px">
                    <div>
                        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px">
                            <h1 style="margin:0;font-size:2rem">📦 ${isEn ? 'Slash Commands Explorer' : 'Explorateur des Commandes Slash'}</h1>
                            <span class="badge badge-success">🟢 ${isEn ? 'LIVE BOT SYNC' : 'SYNCHRO BOT EN DIRECT'}</span>
                            <span class="badge badge-info">${commands.length} cmd • ${totalSubs} sub</span>
                        </div>
                        <p class="muted" style="margin:0">${isEn ? `All ${commands.length} live bilingual ShieldGuard v10.0 commands synced directly from Discord. Click any command or subcommand to copy or preview.` : `Les ${commands.length} commandes bilingues ShieldGuard v10.0 synchronisées en direct depuis votre bot. Cliquez pour copier ou prévisualiser.`}</p>
                    </div>
                    <div style="display:flex;gap:8px;align-items:center">
                        <span class="badge badge-info" id="cmd-match-count">${commands.length} / ${commands.length}</span>
                        <button class="btn btn-secondary btn-sm" id="btn-cmd-refresh">🔄 ${isEn ? 'Refresh Live' : 'Actualiser en direct'}</button>
                    </div>
                </div>

                <div class="filter-bar" style="margin-bottom:10px">
                    <div class="pill-group">
                        ${cats.map(c => `<button class="pill ${cmdFilter === c.id ? 'active' : ''}" data-cmd-cat="${c.id}">${c.label}</button>`).join('')}
                    </div>
                    <input type="search" id="cmd-search" class="input" style="max-width:290px" value="${esc(cmdQuery)}" placeholder="🔎 ${isEn ? 'Search a command (/antialt, music...)' : 'Rechercher (/antialt, music, ticket...)'}">
                </div>

                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:18px">
                    <button type="button" class="pill active" data-cmd-access="all">✨ ${isEn ? 'All Access' : 'Tous les accès'}</button>
                    <button type="button" class="pill" data-cmd-access="popular">⭐ ${isEn ? 'Popular' : 'Populaires'}</button>
                    <button type="button" class="pill" data-cmd-access="staff">🔒 ${isEn ? 'Staff / Admin' : 'Staff / Admin'}</button>
                    <button type="button" class="pill" data-cmd-access="public">🌐 ${isEn ? 'Public' : 'Public'}</button>
                </div>

                <div class="cmd-grid fade-up" id="cmd-grid-live">
                    ${renderCardsHtml()}
                </div>
            </div>
        `;

        const bindCopyButtons = () => {
            document.querySelectorAll('#cmd-grid-live [data-copy-cmd]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const text = btn.getAttribute('data-copy-cmd');
                    navigator.clipboard?.writeText(text).catch(() => {});
                    toast(isEn ? `📋 Copied ${text}` : `📋 Copié : ${text}`);
                });
            });
            document.querySelectorAll('#cmd-grid-live [data-cmd-preview]').forEach(el => {
                el.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const nm = el.getAttribute('data-cmd-preview');
                    const found = commands.find(x => x.name === nm);
                    if (found) openCmdModal(found);
                });
            });
            document.querySelectorAll('#cmd-grid-live [data-cmd-open-tab]').forEach(link => {
                link.addEventListener('click', (e) => {
                    const targetTab = link.getAttribute('data-cmd-open-tab');
                    if (!targetTab) return;
                    e.preventDefault();
                    activeTab = targetTab;
                    if (activeGuildId) {
                        window.location.hash = `#dashboard/${activeGuildId}`;
                    } else if (session?.guilds?.length) {
                        const firstActive = session.guilds.find(g => g.botPresent || g.botInGuild);
                        window.location.hash = firstActive ? `#dashboard/${firstActive.id}` : '#profile';
                    } else {
                        openConnectModal();
                    }
                });
            });
        };
        const repaintCmdGrid = () => {
            const g = $('cmd-grid-live');
            if (!g) return;
            g.innerHTML = renderCardsHtml();
            bindCopyButtons();
        };
        bindCopyButtons();

        $('btn-cmd-refresh')?.addEventListener('click', () => {
            toast(isEn ? '🔄 Syncing live commands from bot...' : '🔄 Actualisation des commandes en direct depuis le bot...');
            renderCommands();
        });
        document.querySelectorAll('[data-cmd-cat]').forEach(btn => {
            btn.addEventListener('click', () => {
                cmdFilter = btn.getAttribute('data-cmd-cat');
                document.querySelectorAll('[data-cmd-cat]').forEach(b => b.classList.toggle('active', b === btn));
                repaintCmdGrid();
            });
        });
        document.querySelectorAll('[data-cmd-access]').forEach(btn => {
            btn.addEventListener('click', () => {
                cmdAccess = btn.getAttribute('data-cmd-access');
                document.querySelectorAll('[data-cmd-access]').forEach(b => b.classList.toggle('active', b === btn));
                repaintCmdGrid();
            });
        });
        $('cmd-search')?.addEventListener('input', (e) => {
            cmdQuery = e.target.value;
            repaintCmdGrid();
        });
    }

    // ==========================================
    // 👤 VIEW: USER PROFILE & MY SERVERS
    // ==========================================
    async function renderProfile() {
        const isEn = lang === 'en';
        if (!session) {
            document.body.classList.add('auth-fullscreen');
            const liveStats = API.getStats();
            const isOnline = Boolean(liveStats?.connected);
            $('app-root').innerHTML = `
                <div class="sg-auth-screen fade-up">
                    <div class="sg-auth-banner-bg" style="background-image:url('${esc(liveStats?.banner || 'assets/bg-shieldguard.jpg')}')" aria-hidden="true"></div>
                    <div class="sg-auth-banner-vignette" aria-hidden="true"></div>

                    <header class="sg-auth-topbar">
                        <a href="#home" class="sg-auth-topbrand">
                            <img src="assets/logo.png" alt="ShieldGuard">
                            <span>ShieldGuard</span>
                        </a>
                        <nav class="sg-auth-topnav">
                            <a href="#home" class="active">${isEn ? 'Home' : 'Accueil'}</a>
                            <a href="#commands">${isEn ? 'Commands' : 'Commandes'}</a>
                            <a href="#status">${isEn ? 'Status' : 'Statut'}</a>
                            <a href="#changelog">${isEn ? 'Changelog' : 'Nouveautés'}</a>
                            <a href="#guides">Guides</a>
                            <a href="#premium">👑 Premium</a>
                            <button type="button" id="btn-auth-lang" class="btn btn-secondary btn-sm" style="padding:4px 10px;font-size:0.75rem">${isEn ? '🇬🇧 EN' : '🇫🇷 FR'}</button>
                        </nav>
                    </header>

                    <div class="sg-auth-split">
                        <div class="sg-auth-showcase">
                            <div class="sg-auth-badge-row" style="justify-content:flex-start;margin-bottom:18px">
                                <span class="sg-auth-version">SHIELDGUARD v10.0</span>
                                <span class="sg-auth-status ${isOnline ? 'online' : ''}">
                                    <span class="sg-auth-dot"></span>
                                    ${isOnline ? (isEn ? 'Online 24/7' : 'En ligne 24/7') : (isEn ? 'Live Sync' : 'Synchro Live')}
                                </span>
                            </div>
                            <h1 class="sg-auth-hero-title">
                                ${isEn ? 'Protect & Control your <span>Discord Server</span> in Real Time' : 'Sécurisez & Pilotez votre <span>Discord</span> en Temps Réel'}
                            </h1>
                            <p class="sg-auth-hero-sub">
                                ${isEn
                                    ? 'All-in-one Anti-Raid, Anti-Alt Pro, Tickets Studio V2, 48kHz Music HD & 6-Stream Audit Logs — synced live from one command deck.'
                                    : 'Anti-Raid 24/7, Détection Double Compte, Tickets Components V2, Studio Musique 48kHz & Logs 6 Flux — pilotés en direct depuis un seul tableau de bord.'}
                            </p>

                            <div class="sg-auth-bento">
                                <div class="sg-auth-bento-item" style="--ab-col:#EF4444">
                                    <div class="sg-auth-bento-ico">🛡️</div>
                                    <div>
                                        <strong>Anti-Raid & Anti-Alt Pro</strong>
                                        <span>${isEn ? 'Blocks raids, scams, crypto bots & ban evasion 24/7' : 'Bloque raids, scams crypto/nitro & doubles comptes'}</span>
                                    </div>
                                </div>
                                <div class="sg-auth-bento-item" style="--ab-col:#F59E0B">
                                    <div class="sg-auth-bento-ico">🎫</div>
                                    <div>
                                        <strong>Tickets Studio V2</strong>
                                        <span>${isEn ? '6 distinct Discord templates & live simulator' : '6 modèles visuels Discord & simulateur live'}</span>
                                    </div>
                                </div>
                                <div class="sg-auth-bento-item" style="--ab-col:#38BDF8">
                                    <div class="sg-auth-bento-ico">🎵</div>
                                    <div>
                                        <strong>Musique HD 48kHz</strong>
                                        <span>${isEn ? '15 curated playlists, 10 live radios & custom EQ' : '15 playlists, 10 radios live 24/7 & mixeur EQ'}</span>
                                    </div>
                                </div>
                                <div class="sg-auth-bento-item" style="--ab-col:#10B981">
                                    <div class="sg-auth-bento-ico">⚡</div>
                                    <div>
                                <div><span>⚡</span><span>${isEn ? '1.2s bidirectional sync across 19 live modules' : 'Synchro bidirectionnelle 1.2s sur 19 modules'}</span></div>
                                    </div>
                                </div>
                            </div>

                            <div class="sg-auth-stats-strip">
                                <div>
                                    <strong class="mono">${liveStats?.servers || 11}+</strong>
                                    <span>${isEn ? 'Protected Servers' : 'Serveurs Protégés'}</span>
                                </div>
                                <div>
                                    <strong class="mono">${(liveStats?.members || 166).toLocaleString()}+</strong>
                                    <span>${isEn ? 'Active Members' : 'Membres Protégés'}</span>
                                </div>
                                <div>
                                    <strong class="mono" style="color:#4ADE80">${liveStats?.ping ? liveStats.ping + ' ms' : '99.98%'}</strong>
                                    <span>${liveStats?.ping ? (isEn ? 'Live Latency' : 'Latence Live') : 'Uptime 24/7'}</span>
                                </div>
                                <div>
                                    <strong class="mono" style="color:#38BDF8">${liveStats?.commands || 54}</strong>
                                    <span>${isEn ? 'Slash Commands' : 'Commandes FR/EN'}</span>
                                </div>
                            </div>
                        </div>

                        <div class="sg-auth-card sg-auth-card-bannered">
                            <div class="sg-auth-card-cover" style="background-image:url('${esc(liveStats?.banner || 'assets/bg-shieldguard.jpg')}')"></div>
                            <div class="sg-auth-card-body">
                                <div class="sg-auth-brand">
                                    <div class="sg-auth-logo-wrap">
                                        <img src="${esc(liveStats?.avatar || 'assets/logo.png')}" alt="ShieldGuard">
                                    </div>
                                </div>

                            <h2 class="sg-auth-title">${isEn ? 'Sign in to Dashboard' : 'Connexion à votre espace'}</h2>
                            <p class="sg-auth-sub">
                                ${isEn
                                    ? 'Connect with your Discord account to manage all servers where ShieldGuard is active.'
                                    : 'Connectez votre compte Discord pour accéder instantanément à tous vos serveurs.'}
                            </p>

                            <div class="sg-auth-trust-list">
                                <div><span>✅</span><span>${isEn ? 'Official Discord OAuth2 (zero password stored)' : 'Connexion officielle Discord OAuth2 (zéro mot de passe)'}</span></div>
                                <div><span>⚡</span><span>${isEn ? 'Instant control of all 19 live studios & MySQL sync' : 'Pilotage instantané des 19 studios & synchro MySQL'}</span></div>
                                <div><span>👑</span><span>${isEn ? 'Auto-detects your Premium, VIP or Founder status' : 'Détection auto de votre statut Premium, VIP ou Fondateur'}</span></div>
                            </div>

                            <button type="button" class="sg-auth-discord-btn" id="btn-open-auth-center">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028z"/>
                                </svg>
                                <span>${isEn ? 'Continue with Discord' : 'Continuer avec Discord'}</span>
                            </button>

                            <a href="${liveStats?.inviteUrl || CFG.DEFAULT_INVITE_URL || '#'}" target="_blank" rel="noopener" class="sg-auth-invite-btn">
                                <span>➕ ${isEn ? 'Add ShieldGuard to Discord' : 'Ajouter ShieldGuard sur un serveur'}</span>
                            </a>

                            <div class="sg-auth-card-links">
                                <a href="#commands">📦 ${isEn ? 'Commands' : 'Commandes'}</a>
                                <a href="#status">📡 ${isEn ? 'Live Status' : 'Statut Live'}</a>
                                <a href="#premium" style="color:#FDE047">👑 Premium</a>
                                <a href="https://discord.gg/xzFhXQU9WR" target="_blank" rel="noopener">💬 Support</a>
                            </div>
                            </div>
                        </div>
                    </div>

                    ${buildAuthFooterHtml(liveStats, isEn)}
                </div>
            `;
            $('btn-open-auth-center')?.addEventListener('click', openConnectModal);
            $('btn-auth-lang')?.addEventListener('click', () => {
                lang = lang === 'fr' ? 'en' : 'fr';
                localStorage.setItem('sg_lang', lang);
                if (window._sgApplyI18n) window._sgApplyI18n();
                renderNavbarAuth();
                router();
            });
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

        const BANNER_PRESETS = {
            crimson: 'linear-gradient(135deg, #ED4245 0%, #7C1925 50%, #1B1F3A 100%)',
            indigo: 'linear-gradient(135deg, #5865F2 0%, #30398A 55%, #0D111A 100%)',
            emerald: 'linear-gradient(135deg, #2ECC71 0%, #146338 55%, #0B1519 100%)',
            gold: 'linear-gradient(135deg, #F39C12 0%, #8E44AD 60%, #121524 100%)',
            violet: 'linear-gradient(135deg, #9B59B6 0%, #4A235A 55%, #0D111A 100%)',
            obsidian: 'linear-gradient(135deg, #1E263B 0%, #0D111A 60%, #05070C 100%)'
        };
        const getBannerBg = (style, imgUrl) => {
            if (imgUrl && /^https?:\/\//i.test(imgUrl)) {
                return `linear-gradient(180deg, rgba(5,7,12,0.18), rgba(5,7,12,0.72)), url('${esc(imgUrl)}') center/cover no-repeat`;
            }
            return BANNER_PRESETS[style] || BANNER_PRESETS.crimson;
        };

        $('app-root').innerHTML = `
            <div class="container fade-up">
                <div class="card profile-banner-card">
                    <div class="profile-cover" id="prof-cover-preview" style="background:${getBannerBg(profile?.bannerStyle, profile?.bannerImage)}"></div>
                    <div class="profile-body">
                        <div class="profile-identity">
                            <img class="profile-avatar" src="${esc(user.avatar)}" alt="">
                            <div>
                                <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                                    <h2 style="margin:0;font-size:1.5rem">${esc(user.globalName)}</h2>
                                    <span class="badge badge-success">🟢 DISCORD</span>
                                    <span class="badge badge-info ${profile?.customTitle ? '' : 'hidden'}" id="prof-title-preview">${esc(profile?.customTitle || '')}</span>
                                </div>
                                <div class="muted small mono">@${esc(user.username)} • ID ${esc(user.id)}</div>
                                <div class="muted small" id="prof-bio-preview" style="margin-top:4px">${esc(profile?.bio || '')}</div>
                            </div>
                        </div>
                        <div class="profile-kpis">
                            <span class="profile-kpi-chip">🟢 <strong>${guilds.filter(g => g.botPresent).length}</strong> ${isEn ? 'Active' : 'Actifs'}</span>
                            <span class="profile-kpi-chip">🏰 <strong>${guilds.length}</strong> ${isEn ? 'Servers' : 'Serveurs'}</span>
                            <button class="btn btn-secondary btn-sm" id="btn-toggle-studio">🎨 ${isEn ? 'Customize Profile' : 'Personnaliser'}</button>
                            <button class="btn btn-danger btn-sm" id="btn-logout">🚪 ${isEn ? 'Sign Out' : 'Déconnexion'}</button>
                        </div>
                    </div>
                </div>

                <div class="profile-grid full-servers" id="profile-grid-wrap">
                    <!-- Personal Profile Customizer Studio (toggleable for ultra-clean full-width servers!) -->
                    <div class="card profile-studio-card hidden" id="profile-studio-panel">
                        <div class="card-header">
                            <h3 class="card-title">🎨 ${isEn ? 'Customize My Profile' : 'Personnaliser mon Profil'}</h3>
                            <span class="badge badge-info">LIVE</span>
                        </div>
                        <div class="form-group">
                            <label class="form-label">🏷️ ${isEn ? 'Custom Badge / Title' : 'Badge / Titre Personnalisé'}</label>
                            <input type="text" id="prof-title" class="input" maxlength="28" value="${esc(profile?.customTitle || '')}" placeholder="${isEn ? 'e.g. 👑 Founder, 🛡️ Security Admin' : 'ex: 👑 Fondateur, 🛡️ Admin Sécurité'}">
                        </div>
                        <div class="form-group">
                            <label class="form-label">📝 ${isEn ? 'Staff Bio / Personal Notes' : 'Bio / Notes Personnelles'}</label>
                            <textarea id="prof-bio" class="textarea" placeholder="${isEn ? 'Your role, notes...' : 'Votre rôle, notes d\'administration...'}">${esc(profile?.bio || '')}</textarea>
                        </div>
                        <div class="form-group">
                            <label class="form-label">🖼️ ${isEn ? 'Banner Style' : 'Style de Bannière'}</label>
                            <div class="banner-presets">
                                ${Object.entries(BANNER_PRESETS).map(([k, bg]) => `
                                    <button class="banner-chip ${(profile?.bannerStyle || 'crimson') === k ? 'active' : ''}" style="background:${bg}" data-banner-style="${k}" title="${k}"></button>
                                `).join('')}
                            </div>
                        </div>
                        <div class="form-group">
                            <label class="form-label">🔗 ${isEn ? 'Custom Banner Image URL (optional)' : 'URL Image Bannière Custom (optionnel)'}</label>
                            <input type="url" id="prof-banner-img" class="input" value="${esc(profile?.bannerImage || '')}" placeholder="https://...">
                        </div>
                        <div class="form-group">
                            <label class="form-label">🌈 ${isEn ? 'Dashboard Accent Color' : 'Couleur d\'Accent du Site'}</label>
                            <div class="input-row" style="flex-wrap:wrap">
                                <div class="color-swatches">
                                    ${CFG.ACCENT_PRESETS.map(c => `
                                        <button class="swatch ${(profile?.accent || '#ED4245').toUpperCase() === c.hex ? 'active' : ''}"
                                            style="background:${c.hex}" title="${c.name}" data-accent="${c.hex}"></button>
                                    `).join('')}
                                </div>
                                <input type="color" id="prof-accent-picker" value="${esc(profile?.accent || '#ED4245')}" style="width:36px;height:32px;border:none;background:none;cursor:pointer" title="Couleur libre">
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

                        <!-- ABONNEMENT COMPTE & SLOTS MULTI-SERVEURS -->
                        ${(() => {
                            const accSub = session.accountSubscription || { tier: 'starter', maxServers: 1, assignedGuilds: [], expiresAt: null };
                            const isAccPrem = accSub.tier === 'premium' || accSub.tier === 'vip';
                            const isAccVip = accSub.tier === 'vip';
                            const used = (accSub.assignedGuilds || []).length;
                            const max = accSub.maxServers || (isAccVip ? 10 : (isAccPrem ? 3 : 1));
                            const expLbl = accSub.expiresAt ? new Date(accSub.expiresAt).toLocaleDateString(isEn ? 'en-US' : 'fr-FR') : (isAccPrem ? '♾️ À vie' : (isEn ? 'Free' : 'Gratuit'));
                            return `
                                <div class="card" style="margin-bottom:16px;padding:14px 16px;border-color:${isAccVip ? 'rgba(245,196,67,0.45)' : (isAccPrem ? 'rgba(237,66,69,0.42)' : 'rgba(255,255,255,0.08)')}">
                                    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
                                        <div>
                                            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                                                <strong style="font-size:1rem;color:${isAccVip ? '#FDE047' : '#fff'}">${isAccVip ? '👑 Compte VIP Elite' : (isAccPrem ? '⚡ Compte Premium' : '🛡️ Compte Starter')}</strong>
                                                ${isAccPrem
                                                    ? `<span class="badge badge-success">${used} / ${max} ${isEn ? 'servers active' : 'serveur(s) activé(s)'}</span><span class="muted small">• ${isEn ? 'Expires' : 'Expire'} : ${esc(expLbl)}</span>`
                                                    : `<span class="badge badge-info">${isEn ? 'Pay once for your account, pick up to 3 or 10 servers' : 'Payez pour votre compte, activez jusqu\'à 3 ou 10 serveurs'}</span>`
                                                }
                                            </div>
                                            <div class="muted small" style="margin-top:4px">
                                                ${isAccPrem
                                                    ? (isEn ? 'Click "Activate on this server" on any server below to assign or transfer your slots anytime.' : 'Cliquez sur « Activer sur ce serveur » ci-dessous pour choisir ou transférer vos serveurs à tout moment.')
                                                    : (isEn ? 'Upgrade your Discord account and choose which servers get Premium/VIP features in 1 click.' : 'Améliorez votre compte Discord puis choisissez librement quels serveurs profitent de Premium / VIP en 1 clic.')
                                                }
                                            </div>
                                        </div>
                                        <div style="display:flex;gap:8px;flex-wrap:wrap">
                                            <button type="button" class="btn btn-secondary btn-sm" id="btn-prof-buy-7d" style="border-color:rgba(74,222,128,0.5);color:#4ADE80">🔑 ${isEn ? '7-Day Key ($3)' : 'Clé 7 Jours (3$)'}</button>
                                            <button type="button" class="btn btn-primary btn-sm" id="btn-prof-buy-prem">⚡ ${isAccPrem ? (isEn ? 'Extend Account' : 'Prolonger') : 'Premium (3 serv.)'}</button>
                                            ${!isAccVip ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-prof-buy-vip" style="border-color:rgba(245,196,67,0.5);color:#FDE047">👑 VIP (10 serv.)</button>` : ''}
                                        </div>
                                    </div>
                                </div>
                            `;
                        })()}

                        <div class="guild-grid">
                            ${filteredGuilds.map(g => {
                                const initials = g.name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
                                const isPinned = pinned.has(g.id);
                                const accSub = session.accountSubscription || { tier: 'starter', maxServers: 1, assignedGuilds: [] };
                                const isAccPrem = accSub.tier === 'premium' || accSub.tier === 'vip';
                                const isAssigned = (accSub.assignedGuilds || []).includes(g.id);
                                const slotsFull = (accSub.assignedGuilds || []).length >= (accSub.maxServers || 1);
                                return `
                                    <div class="guild-card" style="${isAssigned ? 'border-color:rgba(245,196,67,0.45)' : ''}">
                                        <div class="guild-head">
                                            <div class="guild-icon-wrap">
                                                <div class="guild-icon">
                                                    ${g.icon ? `<img src="${esc(g.icon)}" alt="">` : esc(initials)}
                                                </div>
                                                <span class="guild-status-dot ${g.botPresent ? 'online' : 'offline'}"></span>
                                            </div>
                                            <div style="flex:1;min-width:0">
                                                <div style="font-weight:700;font-size:0.96rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(g.name)} ${isAssigned ? `<span class="badge badge-warn" style="font-size:0.62rem;margin-left:4px">${accSub.tier === 'vip' ? '👑 VIP' : '⚡ PREM'}</span>` : ''}</div>
                                                <div class="muted small">
                                                    ${g.botPresent ? `👥 ${(g.memberCount || 0).toLocaleString()} ${isEn ? 'members' : 'membres'}` : (isEn ? 'ShieldGuard not added yet' : 'ShieldGuard non présent')}
                                                </div>
                                            </div>
                                            <button class="btn-icon" data-pin-guild="${esc(g.id)}" title="${isEn ? 'Pin server' : 'Épingler'}">${isPinned ? '⭐' : '☆'}</button>
                                        </div>
                                        ${g.botPresent ? `
                                            <div class="guild-score-wrap">
                                                <span class="muted small" style="white-space:nowrap">🛡️ ${isEn ? 'Protection' : 'Sécurité'}</span>
                                                <div class="guild-score-bar"><div class="guild-score-fill" style="width:${Math.min(100, Math.max(0, g.securityScore ?? 0))}%"></div></div>
                                                <span class="mono small" style="font-weight:700;color:#fff">${g.securityScore ?? 0}%</span>
                                            </div>
                                        ` : ''}
                                        <div class="guild-card-foot" style="flex-wrap:wrap;gap:6px">
                                            <span class="badge ${g.botPresent ? 'badge-success' : 'badge-warning'}">${g.botPresent ? (isEn ? '🟢 ACTIVE' : '🟢 ACTIF') : (isEn ? '➕ SETUP' : '➕ INVITER')}</span>
                                            <div style="display:flex;gap:6px;margin-left:auto">
                                                ${g.botPresent && isAccPrem ? `
                                                    <button type="button" class="btn ${isAssigned ? 'btn-secondary' : 'btn-success'} btn-sm" data-slot-guild="${esc(g.id)}" data-slot-active="${isAssigned ? 'false' : 'true'}" ${!isAssigned && slotsFull ? 'disabled' : ''}>
                                                        ${isAssigned ? '✕ Retirer' : (slotsFull ? '🔒 Plein' : (accSub.tier === 'vip' ? '👑 Activer VIP' : '⚡ Activer Prem'))}
                                                    </button>
                                                ` : ''}
                                                ${g.botPresent
                                                    ? `<a href="#dashboard/${esc(g.id)}" class="btn btn-primary btn-sm">⚙️ ${isEn ? 'Manage' : 'Gérer'}</a>`
                                                    : `<a href="${esc(g.inviteUrl || CFG.DEFAULT_INVITE_URL)}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">➕ ${isEn ? 'Invite Bot' : 'Inviter'}</a>`
                                                }
                                            </div>
                                        </div>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>
                </div>
            </div>
        `;

        if (guilds.length > 0 && guilds.every(g => !g.botPresent) && !renderProfile._retried) {
            renderProfile._retried = true;
            setTimeout(async () => {
                try {
                    const freshMe = await API.getMe();
                    if (freshMe?.guilds?.some(g => g.botPresent)) {
                        session = freshMe;
                        if (window.location.hash === '#profile') renderProfile();
                    }
                } catch {}
            }, 3500);
        }

        $('btn-prof-buy-7d')?.addEventListener('click', () => openPayPalCheckoutModal('premium', 'weekly', null));
        $('btn-prof-buy-prem')?.addEventListener('click', () => openPayPalCheckoutModal('premium', 'monthly', null));
        $('btn-prof-buy-vip')?.addEventListener('click', () => openPayPalCheckoutModal('vip', 'monthly', null));

        document.querySelectorAll('[data-slot-guild]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const guildId = btn.getAttribute('data-slot-guild');
                const active = btn.getAttribute('data-slot-active') === 'true';
                try {
                    const tok = localStorage.getItem('sg_auth_token') || '';
                    const dTok = localStorage.getItem('sg_discord_access_token') || '';
                    const res = await fetch(`${CFG.API_URL}/api/account/assign-guild`, {
                        method: 'POST',
                        credentials: 'include',
                        headers: {
                            'Content-Type': 'application/json',
                            ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
                            ...(dTok ? { 'X-Discord-Token': dTok } : {})
                        },
                        body: JSON.stringify({ guildId, active })
                    });
                    const data = await res.json();
                    if (!res.ok) throw new Error(data.error || 'Erreur slot serveur');
                    session.accountSubscription = data.accountSubscription;
                    toast(active ? '⚡ Abonnement activé sur ce serveur !' : '🔄 Slot libéré ! Vous pouvez l\'attribuer à un autre serveur.');
                    renderProfile();
                } catch (err) { toast(err.message, 'error'); }
            });
        });

        $('btn-toggle-studio')?.addEventListener('click', () => {
            const panel = $('profile-studio-panel');
            const grid = $('profile-grid-wrap');
            const isHidden = panel?.classList.toggle('hidden');
            grid?.classList.toggle('full-servers', Boolean(isHidden));
        });

        $('btn-logout')?.addEventListener('click', () => {
            API.logout();
            localStorage.removeItem('sg_last_guild_id');
            localStorage.removeItem('sg_pending_dash_tab');
            session = null;
            activeGuildId = null;
            activeGuildData = null;
            applyUserTheme({});
            renderNavbarAuth();
            toast(isEn ? 'Signed out cleanly.' : 'Déconnexion effectuée.');
            window.location.hash = '#home';
            renderRoute();
        });

        let selectedAccent = profile?.accent || '#ED4245';
        let selectedBanner = profile?.bannerStyle || 'crimson';

        const refreshProfilePreview = () => {
            const cover = $('prof-cover-preview');
            if (cover) cover.style.background = getBannerBg(selectedBanner, $('prof-banner-img')?.value?.trim());
            const tEl = $('prof-title-preview');
            const tVal = $('prof-title')?.value?.trim() || '';
            if (tEl) {
                tEl.textContent = tVal;
                tEl.classList.toggle('hidden', !tVal);
            }
            const bEl = $('prof-bio-preview');
            if (bEl) bEl.textContent = $('prof-bio')?.value?.trim() || '';
        };

        document.querySelectorAll('[data-accent]').forEach(sw => {
            sw.addEventListener('click', () => {
                selectedAccent = sw.getAttribute('data-accent');
                if ($('prof-accent-picker')) $('prof-accent-picker').value = selectedAccent;
                document.querySelectorAll('[data-accent]').forEach(x => x.classList.remove('active'));
                sw.classList.add('active');
                applyUserTheme({ ...profile, accent: selectedAccent });
            });
        });
        $('prof-accent-picker')?.addEventListener('input', (e) => {
            selectedAccent = e.target.value.toUpperCase();
            document.querySelectorAll('[data-accent]').forEach(x => x.classList.remove('active'));
            applyUserTheme({ ...profile, accent: selectedAccent });
        });
        document.querySelectorAll('[data-banner-style]').forEach(ch => {
            ch.addEventListener('click', () => {
                selectedBanner = ch.getAttribute('data-banner-style');
                document.querySelectorAll('[data-banner-style]').forEach(x => x.classList.remove('active'));
                ch.classList.add('active');
                refreshProfilePreview();
            });
        });
        ['prof-title', 'prof-bio', 'prof-banner-img'].forEach(id => {
            $(id)?.addEventListener('input', refreshProfilePreview);
        });

        $('btn-save-profile')?.addEventListener('click', async () => {
            try {
                const newLang = $('prof-lang').value;
                const updated = await API.updateProfile({
                    bio: $('prof-bio').value,
                    customTitle: $('prof-title').value,
                    bannerStyle: selectedBanner,
                    bannerImage: $('prof-banner-img').value.trim(),
                    accent: selectedAccent,
                    lang: newLang,
                    compact: $('prof-compact').checked
                }, user.id);
                session.profile = updated;
                lang = updated.lang;
                localStorage.setItem('sg_lang', lang);
                applyUserTheme(updated);
                renderNavbarAuth();
                toast(lang === 'en' ? '✅ Profile saved!' : '✅ Profil personnalisé sauvegardé en temps réel !');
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
                session.profile = await API.updateProfile({ pinnedGuilds: Array.from(set) }, user.id);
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
    let guildLiveTimer = null;

    function stopGuildLiveSync() {
        if (guildLiveTimer) {
            clearInterval(guildLiveTimer);
            guildLiveTimer = null;
        }
    }

    function startGuildLiveSync(guildId) {
        stopGuildLiveSync();
        guildLiveTimer = setInterval(async () => {
            if (document.hidden) return;
            if (!window.location.hash.startsWith(`#dashboard/${guildId}`)) {
                stopGuildLiveSync();
                return;
            }
            if (draftSection) return; // ne pas écraser une édition en cours
            try {
                const prev = activeGuildData;
                const fresh = await API.getGuildOverview(guildId);
                if (!fresh || activeGuildId !== guildId) return;
                activeGuildData = fresh;
                const syncEl = $('guild-sync-text');
                if (syncEl) {
                    const tTxt = fresh.lastBotSyncAt ? formatRelativeAgo(fresh.lastBotSyncAt) : (lang === 'en' ? 'live' : 'en direct');
                    syncEl.textContent = fresh.syncStatus === 'syncing'
                        ? (lang === 'en' ? 'Syncing with Discord...' : 'Synchro vers Discord...')
                        : (lang === 'en' ? `Live (${tTxt})` : `En direct (${tTxt})`);
                }
                const liveTabs = new Set(['overview', 'virtual', 'members', 'activity', 'music', 'cyberdefense', 'captcha', 'backups', 'roles_invites']);
                const activeEl = document.activeElement;
                const isTyping = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT');
                const changed = !prev
                    || JSON.stringify(prev.music) !== JSON.stringify(fresh.music)
                    || JSON.stringify(prev.activity?.slice(0, 3)) !== JSON.stringify(fresh.activity?.slice(0, 3))
                    || prev.audit?.score !== fresh.audit?.score
                    || prev.lockdownActive !== fresh.lockdownActive
                    || prev.cyberDefense?.totalBlocked !== fresh.cyberDefense?.totalBlocked
                    || (prev.backups?.length || 0) !== (fresh.backups?.length || 0);
                if (liveTabs.has(activeTab) && !isTyping && changed) {
                    const sy = window.scrollY;
                    renderDashTabBody();
                    window.scrollTo(0, sy);
                }
            } catch { /* silent background sync */ }
        }, 15000);
    }

    async function renderDashboard(guildId) {
        if (!session) {
            stopGuildLiveSync();
            window.location.hash = '#profile';
            return;
        }
        hideSaveBar();
        if (activeGuildId !== guildId || !activeGuildData) {
            activeGuildId = guildId;
            $('app-root').innerHTML = `<div class="container" style="text-align:center;padding-top:90px"><p class="muted">⏳ ${lang === 'en' ? 'Loading server in real time...' : 'Chargement du serveur en temps réel...'}</p></div>`;
            try {
                activeGuildData = await API.getGuildOverview(guildId);
            } catch (err) {
                toast(err.message, 'error');
                window.location.hash = '#profile';
                return;
            }
        }
        renderDashboardFrame();
        startGuildLiveSync(guildId);
    }

    function channelOptions(list, selectedId, prefix = '#') {
        const noneLabel = lang === 'en' ? '— Not configured —' : '— Non configuré —';
        return `<option value="">${noneLabel}</option>` +
            (list || []).map(c => `<option value="${esc(c.id)}" ${c.id === selectedId ? 'selected' : ''}>${prefix}${esc(c.name)}</option>`).join('');
    }

    function chOptions(list, selectedId, customNone = null) {
        const noneLabel = customNone || (lang === 'en' ? '— Not configured —' : '— Non configuré —');
        return `<option value="">${esc(noneLabel)}</option>` +
            (list || []).map(c => `<option value="${esc(c.id)}" ${c.id === selectedId ? 'selected' : ''}>#${esc(c.name)}</option>`).join('');
    }

    function roleOptions(list, selectedId, customNone = null) {
        const noneLabel = customNone || (lang === 'en' ? '— None —' : '— Aucun —');
        return `<option value="">${esc(noneLabel)}</option>` +
            (list || []).map(r => `<option value="${esc(r.id)}" ${r.id === selectedId ? 'selected' : ''}>@${esc(r.name)}</option>`).join('');
    }

    let virtualSelectedChannelId = null;
    let sidebarCollapsed = localStorage.getItem('sg_sidebar_collapsed') === '1';
    const collapsedSidebarSections = new Set();

    function renderDashboardFrame() {
        const gid = activeGuildData?.guild?.id || activeGuildId;
        if (gid) localStorage.setItem('sg_last_guild_id', gid);
        renderNavbarAuth();
        const pendingTab = localStorage.getItem('sg_pending_dash_tab');
        if (pendingTab) {
            activeTab = pendingTab;
            localStorage.removeItem('sg_pending_dash_tab');
        }
        startGuildLiveSync(gid);
        const isEn = lang === 'en';
        const d = activeGuildData;
        const g = d.guild;
        const initials = g.name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
        const tabGroups = [
            {
                title: isEn ? 'GENERAL' : 'GÉNÉRAL',
                items: [
                    { id: 'overview', icon: '📊', label: isEn ? 'Overview' : 'Vue d\'Ensemble', desc: isEn ? 'Server audit, quick shields & backups' : 'Audit global, boucliers rapides et sauvegardes', badge: `${d.audit?.score ?? 0}/100` },
                    { id: 'analytics', icon: '📈', label: isEn ? 'Analytics & Health' : 'Analytique & Santé', desc: isEn ? 'Server ratios, 10-module matrix & top activity' : 'Ratios serveur, matrice 10 modules et activité live', badge: 'NEW' },
                    { id: 'virtual', icon: '🖥️', label: isEn ? 'Virtual Discord' : 'Aperçu Virtuel', desc: isEn ? 'Live interactive Discord client & messages' : 'Client Discord interactif et messages en direct', badge: 'LIVE' }
                ]
            },
            {
                title: isEn ? 'PROTECTION' : 'PROTECTION',
                items: [
                    { id: 'security', icon: '🛡️', label: isEn ? 'Security & Guard' : 'Sécurité & Guard', desc: isEn ? 'Anti-Raid, Anti-Nuke, DLP Secrets/Malware, Honeypot & Emergency Hub' : 'Anti-Raid, Anti-Nuke, DLP Secrets/Malwares, Honeypot & Centre d\'Urgence' },
                    { id: 'captcha', icon: '✅', label: isEn ? 'Captcha & Verify Pro' : 'Captcha & Vérif Pro', desc: isEn ? 'Components V2 Gateway, HD PNG Captcha, Math & Channel Lock' : 'Portail Components V2, Captcha PNG HD, Calcul & Verrouillage', badge: 'V2' },
                    { id: 'members', icon: '👥', label: isEn ? 'Members & Mod' : 'Membres & Mod', desc: isEn ? 'Roles, nicknames, mute, quarantine & sanctions' : 'Rôles, pseudos, mute, quarantaine et sanctions', badge: `${(d.members || []).length}` },
                    { id: 'automod', icon: '🤖', label: isEn ? 'Auto-Mod' : 'Auto-Modération', desc: isEn ? 'Bad words filter, anti-spam & bypass rules' : 'Filtre mots interdits, anti-spam et exceptions', badge: d.config?.badWords?.length ? `${d.config.badWords.length}` : '' }
                ]
            },
            {
                title: isEn ? 'MODULES' : 'MODULES',
                items: [
                    { id: 'tickets', icon: '🎫', label: 'Tickets Pro', desc: isEn ? 'Custom ticket panels, themes & categories' : 'Panels tickets custom, thèmes pro et catégories', badge: `${d.tickets?.categories?.length || 0}` },
                    { id: 'economy', icon: '💰', label: isEn ? 'Economy & XP' : 'Économie & XP', desc: isEn ? 'Currency, custom role shop, voice XP & AFK channel' : 'Devise, boutique de rôles, XP vocal et salon AFK', badge: `${d.economy?.shop?.length || 0}` },
                    { id: 'music', icon: '🎵', label: isEn ? 'Music Studio HD' : 'Studio Musique HD', desc: isEn ? '15 Master playlists (300 hits), Spotify/YT & DSP EQ' : '15 playlists (300 hits), Spotify/YT, radios & EQ DSP', badge: d.music?.connected ? 'LIVE' : '' },
                    { id: 'voicelogs', icon: '🔊', label: isEn ? 'Voice & Logs' : 'Vocaux & Logs', desc: isEn ? 'TempVoice hub & 6-stream audit logging' : 'Salons vocaux temporaires et logs 6 flux' },
                    { id: 'welcome', icon: '👋', label: isEn ? 'Welcome & Roles' : 'Bienvenue & Rôles', desc: isEn ? 'HD welcome/leave cards & auto-roles' : 'Cartes HD bienvenue/départ et auto-rôles' },
                    { id: 'community', icon: '🏆', label: isEn ? 'Community' : 'Communauté', desc: isEn ? 'Starboard, birthdays, suggestions & auto-responder' : 'Starboard, anniversaires, suggestions et auto-réponses' },
                    { id: 'notifications', icon: '🔔', label: isEn ? 'Notifications' : 'Notifications', desc: isEn ? 'Advanced real-time Discord alerts & pings' : 'Alertes avancées, mentions & notifications temps réel', badge: d.notifications?.enabled ? 'ON' : '' },
                    { id: 'roles_invites', icon: '🎭', label: isEn ? 'Roles & Invites' : 'Rôles & Invites', desc: isEn ? 'Button role panels, role audit, Top 10 inviters & voice counters' : 'Panneaux de rôles, audit hiérarchie, Top 10 inviteurs & compteurs', badge: 'NEW' }
                ]
            },
            {
                title: isEn ? 'TOOLS & VIP' : 'OUTILS & VIP',
                items: [
                    { id: 'announce', icon: '📢', label: isEn ? 'Announcements' : 'Annonces', desc: isEn ? 'Rich embeds, live polls & giveaways' : 'Embeds stylés, sondages live et giveaways' },
                    { id: 'backups', icon: '💾', label: isEn ? 'Backups & Guard' : 'Backups & Guard', desc: isEn ? 'Full server snapshots, ServerGuard rollback & vulnerability scan' : 'Sauvegardes serveur, rollback ServerGuard & scan vulnérabilités', badge: 'PRO' },
                    { id: 'activity', icon: '🧾', label: isEn ? 'Journal & Export' : 'Journal & Export', desc: isEn ? 'Web audit log & JSON config export/import' : 'Historique web et export/import JSON' }
                ]
            }
        ];

        const allTabsFlat = tabGroups.flatMap(grp => grp.items.map(it => ({ ...it, group: grp.title })));
        const getActiveTabMeta = () => allTabsFlat.find(x => x.id === activeTab) || allTabsFlat[0];
        const activeMeta = getActiveTabMeta();
        const auditScore = d.audit?.score ?? 0;
        const scoreColor = auditScore >= 80 ? '#2ECC71' : (auditScore >= 50 ? '#F59E0B' : '#ED4245');
        const activeShieldsCount = ['antiRaid','antiNuke','protectServer','antiBot','antiLink','antiSpam','antiMention'].filter(k => d.config?.[k]).length;
        const totalChannelsCount = (d.resources?.textChannels?.length || 0) + (d.resources?.voiceChannels?.length || 0);
        const ecoSym = d.economy?.currencySymbol || '🪙';
        const shopCount = d.economy?.shop?.length || 0;
        const musicLive = Boolean(d.music?.connected);

        $('app-root').innerHTML = `
            <div class="dash-layout fade-up ${sidebarCollapsed ? 'sidebar-collapsed' : ''}" id="dash-layout-root">
                <aside class="dash-sidebar">
                    <div class="sidebar-brand-row">
                        <div class="sidebar-brand-left">
                            <img src="assets/logo.png" alt="ShieldGuard" class="sidebar-brand-logo">
                            <span class="sidebar-brand-title">ShieldGuard</span>
                        </div>
                        <button class="sidebar-collapse-btn" id="btn-sidebar-collapse" title="${isEn ? 'Toggle sidebar' : 'Réduire / Agrandir le menu'}">${sidebarCollapsed ? '☰' : '|<'}</button>
                    </div>
                    <div class="sidebar-guild">
                        <div class="guild-icon">
                            ${g.icon ? `<img src="${esc(g.icon)}" alt="">` : esc(initials)}
                        </div>
                        <div class="sidebar-guild-meta" style="min-width:0;flex:1">
                            <div style="font-weight:800;font-size:0.9rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#fff">${esc(g.name)}</div>
                            <div class="muted small" style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:2px">
                                <span>🛡️ ${auditScore}/100</span>
                                <span>👥 ${(g.memberCount || 0).toLocaleString()}</span>
                            </div>
                            <div class="sidebar-score-bar"><div class="sidebar-score-fill" style="width:${auditScore}%;background:${scoreColor}"></div></div>
                        </div>
                    </div>
                    <div class="sync-chip ${d.syncStatus === 'syncing' ? 'syncing' : ''}" id="guild-sync-chip">
                        <span style="display:flex;align-items:center;gap:7px;min-width:0">
                            <span class="pulse-dot"></span>
                            <span id="guild-sync-text" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${d.syncStatus === 'syncing'
                                ? (isEn ? 'Syncing...' : 'Synchro...')
                                : (isEn ? 'Live Sync' : 'Synchro Direct')}</span>
                        </span>
                        <button class="btn-icon" id="btn-guild-refresh" title="${isEn ? 'Refresh now' : 'Actualiser maintenant'}" style="width:22px;height:22px;font-size:0.74rem;border:none;background:transparent">🔄</button>
                    </div>
                    ${(session?.guilds || []).filter(sg => sg.botPresent).length > 1 ? `
                        <div class="sidebar-server-select-wrap" style="margin-bottom:8px">
                            <select id="dash-server-switch" class="select" style="font-size:0.76rem;padding:6px 26px 6px 9px" title="${isEn ? 'Switch server instantly' : 'Changer de serveur en 1 clic'}">
                                ${(session.guilds || []).filter(sg => sg.botPresent).map(sg => `<option value="${esc(sg.id)}" ${sg.id === g.id ? 'selected' : ''}>🏰 ${esc(sg.name)}</option>`).join('')}
                            </select>
                        </div>
                    ` : ''}
                    <div id="sidebar-nav-list">
                        ${tabGroups.map(grp => `
                            <div class="sidebar-section-group ${collapsedSidebarSections.has(grp.title) ? 'is-collapsed' : ''}" data-section="${esc(grp.title)}">
                                <button type="button" class="sidebar-section-header" data-toggle-section="${esc(grp.title)}">
                                    <span>${esc(grp.title)}</span>
                                    <span class="sidebar-section-chevron">⌄</span>
                                </button>
                                <div class="sidebar-section-items">
                                    ${grp.items.map(t => `
                                        <button class="sidebar-btn ${activeTab === t.id ? 'active' : ''}" data-dash-tab="${t.id}" title="${esc(t.label)}" data-search-text="${esc((t.label + ' ' + t.desc + ' ' + grp.title).toLowerCase())}">
                                            <span><span>${t.icon}</span><span class="sidebar-btn-label" style="overflow:hidden;text-overflow:ellipsis">${esc(t.label)}</span></span>
                                            ${t.badge ? `<span class="badge ${t.badge === 'LIVE' ? 'badge-success' : 'badge-info'}" style="font-size:0.64rem;padding:2px 6px;flex-shrink:0">${esc(t.badge)}</span>` : ''}
                                        </button>
                                    `).join('')}
                                </div>
                            </div>
                        `).join('')}
                    </div>
                    <div style="border-top:1px solid rgba(255,255,255,0.07);margin-top:10px;padding-top:10px">
                        <a href="#profile" class="sidebar-btn" title="${isEn ? 'Switch Server' : 'Changer de Serveur'}" style="text-decoration:none"><span><span>↩️</span><span class="sidebar-btn-label">${isEn ? 'Switch Server' : 'Changer de Serveur'}</span></span></a>
                    </div>
                </aside>

                <section class="dash-content">
                    <div class="dash-topbar">
                        <div style="min-width:0;position:relative;z-index:1">
                            <div class="dash-breadcrumb">
                                <span>${esc(g.name)}</span>
                                <span>›</span>
                                <span id="dash-bc-group">${esc(activeMeta.group)}</span>
                            </div>
                            <h2 class="dash-topbar-title" id="dash-active-title">
                                <span>${activeMeta.icon}</span>
                                <span>${esc(activeMeta.label)}</span>
                            </h2>
                            <div class="muted small" id="dash-active-desc" style="margin-top:2px">${esc(activeMeta.desc)}</div>
                        </div>
                        <div class="dash-topbar-actions" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;position:relative;z-index:1">
                            <div class="dash-quick-search">
                                <span class="q-ico">🔎</span>
                                <input type="text" id="dash-module-filter" placeholder="${isEn ? 'Jump to module...' : 'Filtrer un module...'}" autocomplete="off">
                            </div>
                            <button class="btn btn-secondary btn-sm" id="btn-dash-virtual-jump">🖥️ ${isEn ? 'Virtual' : 'Virtuel'}</button>
                            <button class="btn btn-secondary btn-sm" id="btn-dash-refresh">🔄 ${isEn ? 'Sync' : 'Sync'}</button>
                        </div>
                    </div>

                    <div class="dash-bento-strip">
                        <button class="dash-bento-tile" data-bento-jump="security">
                            <div class="dash-bento-ico accent">🛡️</div>
                            <div style="min-width:0;flex:1">
                                <div class="dash-bento-label">${isEn ? 'Security Score' : 'Bouclier Actif'}</div>
                                <div class="dash-bento-val">${auditScore}/100 <span style="font-size:0.74rem;font-weight:600;color:${scoreColor}">• ${activeShieldsCount}/7</span></div>
                                <div class="dash-bento-sub">${d.lockdownActive ? '🔒 Lockdown ON' : (isEn ? '24/7 Watchdog OK' : 'Veille 24/7 active')}</div>
                            </div>
                        </button>
                        <button class="dash-bento-tile" data-bento-jump="members">
                            <div class="dash-bento-ico blue">👥</div>
                            <div style="min-width:0;flex:1">
                                <div class="dash-bento-label">${isEn ? 'Server Scope' : 'Serveur Live'}</div>
                                <div class="dash-bento-val">${(g.memberCount || 0).toLocaleString()} ${isEn ? 'members' : 'membres'}</div>
                                <div class="dash-bento-sub">${totalChannelsCount} ${isEn ? 'channels' : 'salons'} • ${d.resources?.roles?.length || 0} ${isEn ? 'roles' : 'rôles'} • 💎 ${g.boostCount || 0}</div>
                            </div>
                        </button>
                        <button class="dash-bento-tile" data-bento-jump="economy">
                            <div class="dash-bento-ico gold">${esc(ecoSym)}</div>
                            <div style="min-width:0;flex:1">
                                <div class="dash-bento-label">${isEn ? 'Economy & XP' : 'Économie & XP'}</div>
                                <div class="dash-bento-val">${shopCount} ${isEn ? 'shop items' : 'articles shop'}</div>
                                <div class="dash-bento-sub">${d.config?.voiceXpEnabled !== false ? (isEn ? '🎙️ Voice XP ON' : '🎙️ XP Vocal ON') : (isEn ? '🔇 Voice XP OFF' : '🔇 XP Vocal OFF')} • ${d.config?.afkVoiceChannelId ? (isEn ? '💤 AFK set' : '💤 AFK configuré') : (isEn ? 'No AFK limit' : 'AFK libre')}</div>
                            </div>
                        </button>
                        <button class="dash-bento-tile" data-bento-jump="music">
                            <div class="dash-bento-ico green">🎵</div>
                            <div style="min-width:0;flex:1">
                                <div class="dash-bento-label">${isEn ? 'Audio & Tickets' : 'Audio & Tickets'}</div>
                                <div class="dash-bento-val">${musicLive ? 'Radio LIVE' : (isEn ? '10 Radios & 15 Playlists' : '10 Radios & 15 Playlists')}</div>
                                <div class="dash-bento-sub">🎫 ${d.tickets?.categories?.length || 0} ${isEn ? 'ticket cat.' : 'cat. tickets'} • 🤖 ${(d.autoResponder || []).length} auto</div>
                            </div>
                        </button>
                    </div>

                    ${(() => {
                        const shieldScorePct = Math.round((activeShieldsCount / 7) * 100);
                        const cyberPct = (d.config?.antiTokenLeak !== false ? 50 : 0) + (d.config?.antiMalware !== false ? 50 : 0);
                        const captchaPct = d.verification?.enabled ? 100 : (d.verification?.channelId ? 60 : 25);
                        const automodPct = (d.config?.antiSpam ? 40 : 0) + (d.config?.antiLink ? 30 : 0) + ((d.config?.badWords?.length || 0) > 0 ? 30 : 15);
                        const ticketsPct = (d.tickets?.categories?.length || 0) > 0 ? 100 : 30;
                        const mediaPct = (musicLive ? 50 : 30) + ((d.economy?.shop?.length || 0) > 0 ? 50 : 20);
                        const barColor = (pct) => pct >= 75 ? '#22C55E' : (pct >= 40 ? '#5865F2' : '#F59E0B');
                        const pillars = [
                            [isEn ? 'Anti-Raid & Anti-Nuke Shields' : 'Boucliers Anti-Raid & Anti-Nuke', `${activeShieldsCount}/7`, shieldScorePct, barColor(shieldScorePct)],
                            [isEn ? 'CyberDefense DLP & Malware' : 'CyberDéfense DLP & Anti-Malware', `${cyberPct}%`, cyberPct, barColor(cyberPct)],
                            [isEn ? 'Captcha V2 & Verification' : 'Portail Captcha V2 & Vérif', `${captchaPct}%`, captchaPct, barColor(captchaPct)],
                            [isEn ? 'Auto-Moderation & Filters' : 'Auto-Modération & Filtres', `${Math.min(100, automodPct)}%`, Math.min(100, automodPct), barColor(automodPct)],
                            [isEn ? 'Tickets Pro V2 Studio' : 'Studio Tickets Pro V2', `${d.tickets?.categories?.length || 0} cat.`, ticketsPct, barColor(ticketsPct)],
                            [isEn ? '48kHz Audio & Economy' : 'Studio Musique 48kHz & Économie', `${Math.min(100, mediaPct)}%`, Math.min(100, mediaPct), barColor(mediaPct)]
                        ];
                        const logsFeed = (Array.isArray(d.recentLogs) && d.recentLogs.length ? d.recentLogs : (Array.isArray(d.activity) && d.activity.length ? d.activity : [
                            { title: isEn ? 'ShieldGuard Live Telemetry Active' : 'Télémétrie ShieldGuard Active', actor: 'Watchdog', at: Date.now() },
                            { title: isEn ? 'Hybrid MySQL Sync Verified' : 'Synchro Hybride MySQL Vérifiée', actor: 'Cloud', at: Date.now() - 45000 },
                            { title: isEn ? 'CyberDefense DLP Ready' : 'Moteur CyberDéfense DLP Opérationnel', actor: 'Guard', at: Date.now() - 120000 }
                        ])).slice(0, 4);
                        return `
                    <div class="dash-live-grid dash-charts-grid">
                        <div class="dash-live-panel">
                            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                                <span style="font-size:0.78rem;font-weight:800;letter-spacing:.06em;color:#F8FAFC;text-transform:uppercase">🛡️ ${isEn ? 'Live Security & Module Coverage' : 'Couverture Sécurité & Modules Live'}</span>
                                <span class="badge badge-info">${auditScore}/100</span>
                            </div>
                            <div class="dash-pillar-list">
                                ${pillars.map(([lbl, val, pct, col]) => `
                                    <div class="dash-pillar-row">
                                        <div class="dash-pillar-head"><span>${esc(lbl)}</span><span class="mono" style="color:${col}">${esc(val)}</span></div>
                                        <div class="dash-pillar-track"><div class="dash-pillar-bar" style="width:${pct}%;background:${col}"></div></div>
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                        <div class="dash-live-panel">
                            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px">
                                <span style="font-size:0.78rem;font-weight:800;letter-spacing:.06em;color:#F8FAFC;text-transform:uppercase">🧾 ${isEn ? 'Real-Time Activity Journal' : 'Journal d\'Activité Temps Réel'}</span>
                                <button type="button" class="btn btn-secondary btn-sm" data-dash-tab-quick="activity" style="padding:3px 9px;font-size:0.72rem">${isEn ? 'Full Log →' : 'Tout voir →'}</button>
                            </div>
                            <div style="display:flex;flex-direction:column;gap:8px">
                                ${logsFeed.map((l, idx) => `
                                    <div class="item-row" style="padding:9px 12px">
                                        <div style="min-width:0">
                                            <div style="font-size:0.82rem;font-weight:700;color:#F8FAFC;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(l.title || l.action || 'Event')}</div>
                                            <div class="muted" style="font-size:0.72rem">${esc(l.actor || l.author || 'ShieldGuard')}</div>
                                        </div>
                                        <span class="muted mono" style="font-size:0.72rem;flex-shrink:0">${new Date(l.at || l.ts || (Date.now() - idx * 30000)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                    </div>`;
                    })()}

                    <div id="dash-tab-body" style="display:flex;flex-direction:column;gap:20px"></div>
                </section>
            </div>
        `;

        const btnCollapseSidebar = $('btn-sidebar-collapse');
        if (btnCollapseSidebar) {
            btnCollapseSidebar.addEventListener('click', () => {
                sidebarCollapsed = !sidebarCollapsed;
                localStorage.setItem('sg_sidebar_collapsed', sidebarCollapsed ? '1' : '0');
                const rootLayout = $('dash-layout-root');
                if (rootLayout) rootLayout.classList.toggle('sidebar-collapsed', sidebarCollapsed);
                btnCollapseSidebar.textContent = sidebarCollapsed ? '☰' : '|<';
            });
        }

        document.querySelectorAll('.sidebar-section-header[data-toggle-section]').forEach(hdr => {
            hdr.addEventListener('click', () => {
                const sec = hdr.getAttribute('data-toggle-section');
                const grp = hdr.closest('.sidebar-section-group');
                if (!sec || !grp) return;
                if (collapsedSidebarSections.has(sec)) {
                    collapsedSidebarSections.delete(sec);
                    grp.classList.remove('is-collapsed');
                } else {
                    collapsedSidebarSections.add(sec);
                    grp.classList.add('is-collapsed');
                }
            });
        });

        const syncMee6DashTabUI = () => {
            document.body.classList.toggle('dash-tab-non-overview', activeTab !== 'overview');
            document.querySelectorAll('.mee6-nav-item').forEach(n => n.classList.remove('active'));
            const sideEl = document.querySelector(`.mee6-nav-item[data-dash-jump="${activeTab}"]`);
            if (sideEl) sideEl.classList.add('active');
        };
        syncMee6DashTabUI();

        const switchDashTab = (tabId) => {
            if (!tabId) return;
            hideSaveBar();
            activeTab = tabId;
            syncMee6DashTabUI();
            document.querySelectorAll('.dash-sidebar [data-dash-tab]').forEach(b => {
                b.classList.toggle('active', b.getAttribute('data-dash-tab') === activeTab);
            });
            const meta = getActiveTabMeta();
            const bc = $('dash-bc-group');
            const titleEl = $('dash-active-title');
            const descEl = $('dash-active-desc');
            if (bc) bc.textContent = meta.group;
            if (titleEl) titleEl.innerHTML = `<span>${meta.icon}</span><span>${esc(meta.label)}</span>`;
            if (descEl) descEl.textContent = meta.desc;
            renderDashTabBody();
            const tabBody = $('dash-tab-body');
            if (tabBody) {
                tabBody.classList.remove('dash-tab-anim');
                void tabBody.offsetWidth;
                tabBody.classList.add('dash-tab-anim');
            }
        };
        window._sgSwitchDashTab = switchDashTab;

        document.querySelectorAll('[data-dash-tab-quick]').forEach(btn => {
            btn.addEventListener('click', () => {
                const target = btn.getAttribute('data-dash-tab-quick');
                if (target) switchDashTab(target);
            });
        });

        document.querySelectorAll('[data-dash-tab]').forEach(btn => {
            btn.addEventListener('click', () => switchDashTab(btn.getAttribute('data-dash-tab')));
        });
        document.querySelectorAll('[data-bento-jump]').forEach(btn => {
            btn.addEventListener('click', () => switchDashTab(btn.getAttribute('data-bento-jump')));
        });

        const filterInput = $('dash-module-filter');
        filterInput?.addEventListener('input', () => {
            const q = filterInput.value.trim().toLowerCase();
            document.querySelectorAll('#sidebar-nav-list [data-dash-tab]').forEach(btn => {
                const hay = btn.getAttribute('data-search-text') || '';
                btn.style.display = !q || hay.includes(q) ? '' : 'none';
            });
        });
        filterInput?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                const firstVisible = [...document.querySelectorAll('#sidebar-nav-list [data-dash-tab]')].find(b => b.style.display !== 'none');
                if (firstVisible) {
                    switchDashTab(firstVisible.getAttribute('data-dash-tab'));
                    filterInput.value = '';
                    document.querySelectorAll('#sidebar-nav-list [data-dash-tab]').forEach(b => { b.style.display = ''; });
                }
            }
        });

        $('btn-dash-virtual-jump')?.addEventListener('click', () => switchDashTab('virtual'));
        $('btn-dash-lang')?.addEventListener('click', async () => {
            const nextLang = (activeGuildData?.config?.language || lang) === 'en' ? 'fr' : 'en';
            lang = nextLang;
            localStorage.setItem('sg_lang', nextLang);
            const btnNav = $('btn-lang-toggle');
            if (btnNav) btnNav.textContent = nextLang.toUpperCase();
            try {
                await API.saveGuildSection(activeGuildId, 'actions', { action: 'set_language', language: nextLang });
                if (activeGuildData?.config) activeGuildData.config.language = nextLang;
                toast(nextLang === 'en' ? '🇬🇧 Bot & Website switched to English!' : '🇫🇷 Bot & Site passés en Français !');
                renderDashboardFrame();
            } catch (err) { toast(err.message, 'error'); }
        });

        const doManualRefresh = async () => {
            try {
                activeGuildData = await API.getGuildOverview(activeGuildId);
                hideSaveBar();
                toast(isEn ? '🔄 Refreshed live state from Discord!' : '🔄 État réel actualisé depuis Discord !');
                renderDashboardFrame();
            } catch (err) { toast(err.message, 'error'); }
        };
        $('btn-dash-refresh')?.addEventListener('click', doManualRefresh);
        $('btn-guild-refresh')?.addEventListener('click', doManualRefresh);
        $('dash-server-switch')?.addEventListener('change', (e) => {
            const nextId = e.target.value;
            if (nextId && nextId !== activeGuildId) {
                window.location.hash = `#dashboard/${nextId}`;
            }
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
        // TAB: CYBERDEFENSE & ANTI-RAID PRO v10.0
        // ------------------------------------------
        if (activeTab === 'cyberdefense') {
            activeTab = 'security';
        }

        // ------------------------------------------
        // TAB: CAPTCHA & VERIFICATION PRO STUDIO
        // ------------------------------------------
        if (activeTab === 'captcha') {
            const vConf = d.verification || {};
            const vst = d.verifyStats || { verified: 0, failed: 0 };
            const textChOpts = (r.textChannels || []).map(ch => `<option value="${ch.id}" ${vConf.channelId === ch.id ? 'selected' : ''}>#${esc(ch.name)}</option>`).join('');
            const roleOpts = (r.roles || []).map(rl => `<option value="${rl.id}" ${vConf.roleId === rl.id ? 'selected' : ''}>@${esc(rl.name)}</option>`).join('');

            body.innerHTML = `
                <div class="kpi-row" style="margin-bottom:18px">
                    <div class="st-kpi-card" style="--st-col:${vConf.enabled ? '#10B981' : '#F59E0B'}">
                        <div class="metric-label">🛡️ ${isEn ? 'Captcha Gateway' : 'Portail Captcha'}</div>
                        <div class="metric-value" style="font-size:1.15rem;color:${vConf.enabled ? '#4ADE80' : '#FBBF24'}">${vConf.enabled ? (isEn ? 'ACTIVE' : 'ACTIF') : (isEn ? 'INACTIVE' : 'INACTIF')}</div>
                    </div>
                    <div class="st-kpi-card" style="--st-col:#38BDF8">
                        <div class="metric-label">✅ ${isEn ? 'Verified (Session)' : 'Vérifiés (Session)'}</div>
                        <div class="metric-value">${vst.verified || 0}</div>
                    </div>
                    <div class="st-kpi-card" style="--st-col:#EF4444">
                        <div class="metric-label">⚠️ ${isEn ? 'Failed 3/3 (Blocked)' : 'Échecs 3/3 (Bloqués)'}</div>
                        <div class="metric-value">${vst.failed || 0}</div>
                    </div>
                    <div class="st-kpi-card" style="--st-col:#A855F7">
                        <div class="metric-label">📩 ${isEn ? 'Delivery Mode' : 'Mode d\'envoi'}</div>
                        <div class="metric-value" style="font-size:1.05rem">${vConf.mode === 'DM' ? (isEn ? 'Private DM' : 'MP Privé') : (isEn ? 'Channel V2' : 'Salon V2')}</div>
                    </div>
                </div>

                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(330px,1fr));gap:16px;align-items:start">
                    <div class="card">
                        <h3 style="margin:0 0 12px">⚙️ ${isEn ? 'Deploy & Lock Captcha Pro Panel' : 'Déployer & Verrouiller le Salon Captcha Pro'}</h3>
                        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin-bottom:12px">
                            <div>
                                <label class="label">📢 ${isEn ? 'Captcha Channel' : 'Salon de Vérification'}</label>
                                <select id="cap-channel" class="select"><option value="">— ${isEn ? 'Select channel' : 'Choisir un salon'} —</option>${textChOpts}</select>
                            </div>
                            <div>
                                <label class="label">🏷️ ${isEn ? 'Verified Member Role' : 'Rôle Membre Vérifié'}</label>
                                <select id="cap-role" class="select"><option value="">— ${isEn ? 'Select role' : 'Choisir un rôle'} —</option>${roleOpts}</select>
                            </div>
                        </div>
                        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin-bottom:12px">
                            <div>
                                <label class="label">📩 ${isEn ? 'Delivery Mode' : 'Mode d\'envoi'}</label>
                                <select id="cap-mode" class="select">
                                    <option value="CHANNEL" ${(vConf.mode || 'CHANNEL') === 'CHANNEL' ? 'selected' : ''}>${isEn ? 'Ephemeral in Channel (Recommended)' : 'Éphémère dans le Salon (Recommandé)'}</option>
                                    <option value="DM" ${vConf.mode === 'DM' ? 'selected' : ''}>${isEn ? 'Direct Message (DM)' : 'Message Privé (MP)'}</option>
                                </select>
                            </div>
                            <div>
                                <label class="label">✏️ ${isEn ? 'Custom Panel Title' : 'Titre du Panneau (optionnel)'}</label>
                                <input type="text" id="cap-title" class="input" placeholder="${isEn ? '🛡️ Verification Gateway' : '🛡️ Portail de Vérification'}">
                            </div>
                        </div>
                        <div style="margin-bottom:14px">
                            <label class="label">📝 ${isEn ? 'Custom Description (optional)' : 'Description personnalisée (optionnel)'}</label>
                            <textarea id="cap-desc" class="input" rows="3" placeholder="${isEn ? 'Leave empty for the default Components V2 3-step guide...' : 'Laisse vide pour utiliser le guide Components V2 en 3 étapes...'}"></textarea>
                        </div>
                        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px">
                            <button class="btn btn-success" id="cap-btn-deploy">🚀 ${isEn ? 'Deploy V2 Panel & Auto-Lock' : 'Déployer Panneau V2 & Verrouiller'}</button>
                            <button class="btn btn-secondary" id="cap-btn-lock">🔒 ${isEn ? 'Lock Channel Permissions Only' : 'Verrouiller Permissions Salon'}</button>
                        </div>
                        <div style="padding:10px 12px;border-radius:10px;background:rgba(56,189,248,0.06);border:1px solid rgba(56,189,248,0.2);font-size:0.78rem;color:#CBD5E1;line-height:1.5">
                            <div>✅ <strong>${isEn ? 'Auto Channel Hardening:' : 'Sécurisation auto du salon :'}</strong> ${isEn ? '@everyone read-only, anti-spam & custom topic.' : '@everyone en lecture seule, anti-messages & topic officiel.'}</div>
                            <div>✅ <strong>${isEn ? 'Anti-Bot Protection:' : 'Défi HD Anti-Bot :'}</strong> ${isEn ? '540×190 dark-cyber PNG + 🔄 New Code button + Quick Math + 3/3 attempt log.' : 'Image PNG Dark-Cyber 540×190 + 🔄 Nouveau code + Calcul Rapide + logs 3/3 essais.'}</div>
                        </div>
                    </div>

                    <div class="card" style="background:linear-gradient(160deg,#111827,#0B1120);border-left:4px solid #38BDF8">
                        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
                            <span style="font-size:0.7rem;font-weight:800;color:#38BDF8;letter-spacing:0.08em">APERÇU DISCORD COMPONENTS V2</span>
                            <span class="badge badge-info" id="cap-prev-ch">${esc((r.textChannels || []).find(x => x.id === vConf.channelId)?.name ? `#${(r.textChannels || []).find(x => x.id === vConf.channelId).name}` : '#vérification')}</span>
                        </div>
                        <div id="cap-prev-title" style="font-size:1.05rem;font-weight:900;color:#fff;margin-bottom:4px">🛡️ ${isEn ? 'Verification Gateway' : 'Portail de Vérification'} • ${esc(d.guild?.name || 'Serveur')}</div>
                        <div class="muted small" style="margin-bottom:10px">🔒 ShieldGuard v10.0 • Anti-Bot • Anti-Raid • Captcha HD</div>
                        <div id="cap-prev-desc" style="font-size:0.82rem;color:#CBD5E1;line-height:1.55;margin-bottom:12px">
                            👋 <strong>${isEn ? 'Welcome!' : 'Bienvenue !'}</strong><br>
                            1. ${isEn ? 'Click Verify (HD Captcha) or Quick Math' : 'Clique sur Se Vérifier (Captcha HD) ou Calcul Rapide'}<br>
                            2. ${isEn ? 'Solve the 6-char HD dark-cyber image (Regenerate button included)' : 'Lis le code HD Dark-Cyber (bouton Nouveau code inclus)'}<br>
                            3. ${isEn ? 'Unlock all server channels immediately!' : 'Débloque tous les salons du serveur instantanément !'}
                        </div>
                        <div style="margin-bottom:12px;padding:12px;border-radius:10px;background:radial-gradient(circle at 20% 20%,rgba(56,189,248,0.18),#070B14);border:1px solid rgba(56,189,248,0.35);text-align:center">
                            <div style="font-size:0.62rem;letter-spacing:0.14em;color:#94A3B8;margin-bottom:4px">SHIELDGUARD HD VISUAL CAPTCHA</div>
                            <div style="font-family:var(--font-mono);font-size:1.45rem;font-weight:900;letter-spacing:0.28em;color:#38BDF8;text-shadow:0 0 12px rgba(56,189,248,0.65)">S H 7 K 9 P</div>
                        </div>
                        <div style="font-size:0.75rem;color:#94A3B8;margin-bottom:10px">🏷️ ${isEn ? 'Role granted:' : 'Rôle débloqué :'} <strong id="cap-prev-role" style="color:#38BDF8">${esc((r.roles || []).find(x => x.id === vConf.roleId)?.name ? `@${(r.roles || []).find(x => x.id === vConf.roleId).name}` : '@Membre Vérifié')}</strong></div>
                        <div style="display:flex;gap:6px;flex-wrap:wrap">
                            <span style="padding:6px 10px;border-radius:8px;background:#10B981;color:#fff;font-weight:800;font-size:0.74rem">🛡️ ${isEn ? 'Verify (HD)' : 'Se Vérifier (HD)'}</span>
                            <span style="padding:6px 10px;border-radius:8px;background:#5865F2;color:#fff;font-weight:800;font-size:0.74rem">🧮 ${isEn ? 'Quick Math' : 'Calcul Rapide'}</span>
                            <span style="padding:6px 10px;border-radius:8px;background:rgba(148,163,184,0.2);color:#E2E8F0;font-weight:700;font-size:0.74rem">❓ ${isEn ? 'Help' : 'Aide & Statut'}</span>
                        </div>
                    </div>
                </div>
            `;

            const updateCapPreview = () => {
                const tEl = $('cap-prev-title');
                const dEl = $('cap-prev-desc');
                const rEl = $('cap-prev-role');
                const cEl = $('cap-prev-ch');
                const titleV = $('cap-title')?.value?.trim();
                const descV = $('cap-desc')?.value?.trim();
                const roleId = $('cap-role')?.value;
                const chId = $('cap-channel')?.value;
                if (tEl) tEl.textContent = titleV || `🛡️ ${isEn ? 'Verification Gateway' : 'Portail de Vérification'} • ${d.guild?.name || 'Serveur'}`;
                if (dEl && descV) dEl.textContent = descV;
                if (rEl) {
                    const foundR = (r.roles || []).find(x => x.id === roleId);
                    rEl.textContent = foundR ? `@${foundR.name}` : '@Membre Vérifié';
                }
                if (cEl) {
                    const foundC = (r.textChannels || []).find(x => x.id === chId);
                    cEl.textContent = foundC ? `#${foundC.name}` : '#vérification';
                }
            };
            ['cap-title', 'cap-desc', 'cap-role', 'cap-channel'].forEach(fid => {
                $(fid)?.addEventListener('input', updateCapPreview);
                $(fid)?.addEventListener('change', updateCapPreview);
            });

            $('cap-btn-deploy')?.addEventListener('click', async () => {
                const chId = $('cap-channel')?.value;
                if (!chId) return toast(isEn ? 'Select a Captcha channel first!' : 'Sélectionne d\'abord un salon Captcha !', 'error');
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', {
                        action: 'deploy_captcha_panel',
                        channelId: chId,
                        roleId: $('cap-role')?.value || null,
                        mode: $('cap-mode')?.value || 'CHANNEL',
                        title: $('cap-title')?.value?.trim() || null,
                        description: $('cap-desc')?.value?.trim() || null
                    });
                    toast(isEn ? '🚀 Components V2 Captcha panel deployed & channel locked!' : '🚀 Panneau Captcha V2 déployé et salon sécurisé !');
                    renderDashTabBody();
                } catch (e) { toast(e.message || 'Erreur', 'error'); }
            });
            $('cap-btn-lock')?.addEventListener('click', async () => {
                const chId = $('cap-channel')?.value;
                if (!chId) return toast(isEn ? 'Select a channel first!' : 'Sélectionne d\'abord un salon !', 'error');
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', {
                        action: 'lock_captcha_channel',
                        channelId: chId,
                        roleId: $('cap-role')?.value || null
                    });
                    toast(isEn ? '🔒 Captcha channel locked (@everyone read-only)!' : '🔒 Salon Captcha verrouillé (@everyone en lecture seule) !');
                } catch (e) { toast(e.message || 'Erreur', 'error'); }
            });
            return;
        }

        // ------------------------------------------
        // TAB: MEMBERS & LIVE MODERATION
        // ------------------------------------------
        if (activeTab === 'members') {
            const members = d.members || [];
            let memQuery = '';
            let memFilter = 'all';
            let memSort = 'default';
            const selectedIds = new Set();

            const isSuspectAlt = (m) => {
                if (m.bot) return false;
                const ageDays = m.createdAt ? (Date.now() - m.createdAt) / 86400000 : 999;
                const defaultAv = String(m.avatar || '').includes('/embed/avatars/');
                const randomDigits = /_\d{4,6}$/.test(String(m.username || ''));
                return ageDays < 14 || (defaultAv && randomDigits);
            };
            const fmtAge = (ts) => {
                if (!ts) return '—';
                const days = Math.max(0, Math.floor((Date.now() - ts) / 86400000));
                if (days < 1) return isEn ? '<1d' : '<1j';
                if (days < 30) return days + (isEn ? 'd' : 'j');
                if (days < 365) return Math.floor(days / 30) + 'm';
                return (days / 365).toFixed(1) + (isEn ? 'y' : 'a');
            };

            const safeRolesList = (r.roles || []).filter(ro => !ro.dangerous);
            const totalHumans = members.filter(m => !m.bot).length;
            const totalBots = members.filter(m => m.bot).length;
            const totalSuspects = members.filter(isSuspectAlt).length;
            const totalQuar = members.filter(m => m.isQuarantined).length;
            const totalMuted = members.filter(m => m.timedOutUntil).length;
            const totalWarned = members.filter(m => (m.warnsCount || 0) > 0).length;

            const openMemberInspector = (m) => {
                document.getElementById('sg-mem-inspector')?.remove();
                const wrap = document.createElement('div');
                wrap.id = 'sg-mem-inspector';
                wrap.className = 'mem-inspect-modal';
                const suspect = isSuspectAlt(m);
                wrap.innerHTML = `
                    <div class="mem-inspect-card">
                        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:14px">
                            <div style="display:flex;gap:12px;align-items:center">
                                <img src="${esc(m.avatar)}" style="width:58px;height:58px;border-radius:50%;object-fit:cover;border:2.5px solid ${suspect ? '#F59E0B' : '#38BDF8'}" alt="">
                                <div>
                                    <div style="font-weight:900;font-size:1.05rem;color:#fff">${esc(m.globalName)}</div>
                                    <div class="muted small mono">@${esc(m.username)} • ID: ${esc(m.id)}</div>
                                    <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:5px">
                                        ${m.bot ? '<span class="badge badge-info">BOT</span>' : ''}
                                        ${suspect ? '<span class="badge badge-warning">⚠️ ALT / SUSPECT</span>' : ''}
                                        ${m.isQuarantined ? '<span class="badge badge-danger">🔒 QUARANTAINE</span>' : ''}
                                        ${m.timedOutUntil ? '<span class="badge badge-warning">🔇 MUTE</span>' : ''}
                                        ${m.warnsCount > 0 ? `<span class="badge badge-warning">⚠️ ${m.warnsCount} warn(s)</span>` : ''}
                                    </div>
                                </div>
                            </div>
                            <button type="button" class="btn btn-ghost btn-sm" id="insp-close">✕</button>
                        </div>

                        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:14px">
                            <div class="rk-stat-tile"><div class="muted" style="font-size:0.62rem">${isEn ? 'ACCOUNT' : 'COMPTE'}</div><strong>🗓️ ${fmtAge(m.createdAt)}</strong></div>
                            <div class="rk-stat-tile"><div class="muted" style="font-size:0.62rem">${isEn ? 'JOINED' : 'ARRIVÉE'}</div><strong>📥 ${fmtAge(m.joinedAt)}</strong></div>
                            <div class="rk-stat-tile"><div class="muted" style="font-size:0.62rem">NIVEAU</div><strong>🏆 Lv.${m.level || 0}</strong></div>
                            <div class="rk-stat-tile"><div class="muted" style="font-size:0.62rem">${isEn ? 'BALANCE' : 'SOLDE'}</div><strong>${esc(d.economy?.currencySymbol || '🪙')} ${Number(m.balance || 0).toLocaleString()}</strong></div>
                        </div>

                        <!-- Staff Direct DM -->
                        <div class="rk-section-box" style="margin-bottom:10px">
                            <div class="rk-section-head"><span>✉️ ${isEn ? 'Send Official Staff DM' : 'Envoyer un MP Officiel du Staff'}</span></div>
                            <div style="display:flex;gap:8px">
                                <input type="text" id="insp-dm-txt" class="input" placeholder="${isEn ? 'Message to send via ShieldGuard DM...' : 'Message à envoyer en MP via ShieldGuard...'}">
                                <button type="button" class="btn btn-primary btn-sm" id="insp-dm-send">📨 ${isEn ? 'Send' : 'Envoyer'}</button>
                            </div>
                        </div>

                        <!-- Custom Nickname & Role -->
                        <div class="rk-section-box" style="margin-bottom:10px">
                            <div class="rk-section-head"><span>🏷️ ${isEn ? 'Nickname & Role Management' : 'Pseudo & Gestion des Rôles'}</span></div>
                            <div style="display:flex;gap:8px;margin-bottom:8px">
                                <input type="text" id="insp-nick-txt" class="input" placeholder="${isEn ? 'New nickname (empty = reset)' : 'Nouveau pseudo (vide = reset)'}" value="${esc(m.nickname || '')}">
                                <button type="button" class="btn btn-secondary btn-sm" id="insp-nick-save">✏️ ${isEn ? 'Save' : 'Appliquer'}</button>
                            </div>
                            <div style="display:flex;gap:8px">
                                <select id="insp-role-sel" class="select" style="flex:1">
                                    <option value="">${isEn ? '— Select role —' : '— Choisir un rôle —'}</option>
                                    ${safeRolesList.map(ro => `<option value="${esc(ro.id)}">@${esc(ro.name)}</option>`).join('')}
                                </select>
                                <button type="button" class="btn btn-success btn-sm" id="insp-role-add">➕ ${isEn ? 'Add' : 'Ajouter'}</button>
                                <button type="button" class="btn btn-danger btn-sm" id="insp-role-rem">➖ ${isEn ? 'Remove' : 'Retirer'}</button>
                            </div>
                        </div>

                        <!-- Precision Sanctions -->
                        <div class="rk-section-box" style="margin-bottom:0">
                            <div class="rk-section-head"><span>🛡️ ${isEn ? 'Precision Moderation' : 'Sanctions de Précision'}</span></div>
                            <input type="text" id="insp-reason" class="input" style="margin-bottom:8px" placeholder="${isEn ? 'Reason (optional)...' : 'Raison de la sanction (optionnel)...'}">
                            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
                                <select id="insp-mute-min" class="select" style="width:auto">
                                    <option value="5">🔇 Mute 5m</option>
                                    <option value="10" selected>🔇 Mute 10m</option>
                                    <option value="60">🔇 Mute 1h</option>
                                    <option value="1440">🔇 Mute 24h</option>
                                    <option value="10080">🔇 Mute 7j</option>
                                </select>
                                <button type="button" class="btn btn-secondary btn-sm" id="insp-mute-go">🔇 ${isEn ? 'Apply Mute' : 'Muter'}</button>
                                ${m.timedOutUntil ? `<button type="button" class="btn btn-success btn-sm" id="insp-unmute-go">🔊 ${isEn ? 'Unmute' : 'Démuter'}</button>` : ''}
                                <button type="button" class="btn btn-secondary btn-sm" id="insp-warn-go">⚠️ Warn</button>
                                ${m.warnsCount > 0 ? `<button type="button" class="btn btn-ghost btn-sm" id="insp-clear-warns">🧹 Clear Warns</button>` : ''}
                            </div>
                            <div style="display:flex;gap:6px;flex-wrap:wrap">
                                ${m.isQuarantined
                                    ? `<button type="button" class="btn btn-success btn-sm" id="insp-rel-q">🔓 ${isEn ? 'Release Quarantine' : 'Libérer Quarantaine'}</button>`
                                    : `<button type="button" class="btn btn-secondary btn-sm" id="insp-add-q">🔒 ${isEn ? 'Quarantine' : 'Quarantaine'}</button>`}
                                <button type="button" class="btn btn-danger btn-sm" id="insp-kick-go">👢 Kick</button>
                                <button type="button" class="btn btn-danger btn-sm" id="insp-ban-go">🔨 Ban</button>
                            </div>
                        </div>
                    </div>
                `;
                document.body.appendChild(wrap);
                const close = () => wrap.remove();
                wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
                wrap.querySelector('#insp-close')?.addEventListener('click', close);

                const runInsp = async (payload, msg) => {
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', payload);
                        toast(msg);
                        close();
                        renderDashTabBody();
                    } catch (err) { toast(err.message, 'error'); }
                };
                wrap.querySelector('#insp-dm-send')?.addEventListener('click', () => {
                    const txt = wrap.querySelector('#insp-dm-txt')?.value.trim();
                    if (!txt) return toast(isEn ? 'Enter a message.' : 'Écrivez un message.', 'error');
                    runInsp({ action: 'member_dm', userId: m.id, message: txt }, isEn ? '📨 Staff DM sent!' : '📨 MP Staff envoyé sur Discord !');
                });
                wrap.querySelector('#insp-nick-save')?.addEventListener('click', () => {
                    runInsp({ action: 'member_nick', userId: m.id, nickname: wrap.querySelector('#insp-nick-txt')?.value || '' }, '✏️ Pseudo mis à jour !');
                });
                wrap.querySelector('#insp-role-add')?.addEventListener('click', () => {
                    const roleId = wrap.querySelector('#insp-role-sel')?.value;
                    if (!roleId) return;
                    runInsp({ action: 'member_add_role', userId: m.id, roleId }, '🏷️ Rôle ajouté !');
                });
                wrap.querySelector('#insp-role-rem')?.addEventListener('click', () => {
                    const roleId = wrap.querySelector('#insp-role-sel')?.value;
                    if (!roleId) return;
                    runInsp({ action: 'member_remove_role', userId: m.id, roleId }, '🏷️ Rôle retiré !');
                });
                wrap.querySelector('#insp-mute-go')?.addEventListener('click', () => {
                    runInsp({ action: 'member_timeout', userId: m.id, minutes: Number(wrap.querySelector('#insp-mute-min')?.value || 10), reason: wrap.querySelector('#insp-reason')?.value.trim() }, '🔇 Membre muté sur Discord !');
                });
                wrap.querySelector('#insp-unmute-go')?.addEventListener('click', () => runInsp({ action: 'member_untimeout', userId: m.id }, '🔊 Membre démuté !'));
                wrap.querySelector('#insp-warn-go')?.addEventListener('click', () => runInsp({ action: 'member_warn', userId: m.id, reason: wrap.querySelector('#insp-reason')?.value.trim() || 'Avertissement Staff' }, '⚠️ Avertissement envoyé !'));
                wrap.querySelector('#insp-clear-warns')?.addEventListener('click', () => runInsp({ action: 'member_clear_warns', userId: m.id }, '🧹 Warns effacés !'));
                wrap.querySelector('#insp-add-q')?.addEventListener('click', () => runInsp({ action: 'member_quarantine', userId: m.id, reason: wrap.querySelector('#insp-reason')?.value.trim() }, '🔒 Mis en quarantaine !'));
                wrap.querySelector('#insp-rel-q')?.addEventListener('click', () => runInsp({ action: 'release_quarantine', userId: m.id }, '🔓 Libéré de quarantaine !'));
                wrap.querySelector('#insp-kick-go')?.addEventListener('click', () => {
                    if (!confirm(`Confirmer le Kick de ${m.globalName} ?`)) return;
                    runInsp({ action: 'member_kick', userId: m.id, reason: wrap.querySelector('#insp-reason')?.value.trim() }, '👢 Membre expulsé !');
                });
                wrap.querySelector('#insp-ban-go')?.addEventListener('click', () => {
                    if (!confirm(`Confirmer le Ban de ${m.globalName} ?`)) return;
                    runInsp({ action: 'member_ban', userId: m.id, reason: wrap.querySelector('#insp-reason')?.value.trim() }, '🔨 Membre banni !');
                });
            };

            const paintMembers = () => {
                let filtered = members.filter(m => {
                    if (memFilter === 'humans' && m.bot) return false;
                    if (memFilter === 'bots' && !m.bot) return false;
                    if (memFilter === 'suspects' && !isSuspectAlt(m)) return false;
                    if (memFilter === 'quarantine' && !m.isQuarantined) return false;
                    if (memFilter === 'muted' && !m.timedOutUntil) return false;
                    if (memFilter === 'warned' && !(m.warnsCount > 0)) return false;
                    if (memQuery) {
                        const q = memQuery.toLowerCase();
                        return (m.globalName || '').toLowerCase().includes(q)
                            || (m.username || '').toLowerCase().includes(q)
                            || m.id.includes(q);
                    }
                    return true;
                });

                if (memSort === 'level') filtered = [...filtered].sort((a, b) => (b.level || 0) - (a.level || 0));
                else if (memSort === 'coins') filtered = [...filtered].sort((a, b) => (b.balance || 0) - (a.balance || 0));
                else if (memSort === 'warns') filtered = [...filtered].sort((a, b) => (b.warnsCount || 0) - (a.warnsCount || 0));
                else if (memSort === 'joined') filtered = [...filtered].sort((a, b) => (b.joinedAt || 0) - (a.joinedAt || 0));
                else if (memSort === 'newest') filtered = [...filtered].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
                else if (memSort === 'az') filtered = [...filtered].sort((a, b) => (a.globalName || '').localeCompare(b.globalName || ''));

                const selCount = selectedIds.size;

                body.innerHTML = `
                    <!-- KPI TELEMETRY STRIP -->
                    <div class="mem-kpi-grid">
                        <div class="mem-kpi-tile ${memFilter === 'all' ? 'active' : ''}" data-mfilter="all"><div class="mem-kpi-lbl">👥 ${isEn ? 'Total' : 'Total'}</div><div class="mem-kpi-val">${members.length}</div></div>
                        <div class="mem-kpi-tile ${memFilter === 'humans' ? 'active' : ''}" data-mfilter="humans"><div class="mem-kpi-lbl">👤 ${isEn ? 'Humans' : 'Humains'}</div><div class="mem-kpi-val" style="color:#38BDF8">${totalHumans}</div></div>
                        <div class="mem-kpi-tile ${memFilter === 'bots' ? 'active' : ''}" data-mfilter="bots"><div class="mem-kpi-lbl">🤖 Bots</div><div class="mem-kpi-val" style="color:#A855F7">${totalBots}</div></div>
                        <div class="mem-kpi-tile ${memFilter === 'suspects' ? 'active' : ''}" data-mfilter="suspects"><div class="mem-kpi-lbl">⚠️ ${isEn ? 'Suspects / Alts' : 'Suspects / Alts'}</div><div class="mem-kpi-val" style="color:#F59E0B">${totalSuspects}</div></div>
                        <div class="mem-kpi-tile ${memFilter === 'quarantine' ? 'active' : ''}" data-mfilter="quarantine"><div class="mem-kpi-lbl">🔒 ${isEn ? 'Quarantine' : 'Quarantaine'}</div><div class="mem-kpi-val" style="color:#EF4444">${totalQuar}</div></div>
                        <div class="mem-kpi-tile ${memFilter === 'muted' ? 'active' : ''}" data-mfilter="muted"><div class="mem-kpi-lbl">🔇 ${isEn ? 'Muted' : 'Mutés'}</div><div class="mem-kpi-val" style="color:#F97316">${totalMuted}</div></div>
                    </div>

                    <div class="card">
                        <div class="card-header" style="flex-wrap:wrap;gap:10px">
                            <div>
                                <h3 class="card-title">👥 ${isEn ? 'Members & Live Moderation Center' : 'Centre de Modération Live & Membres'} (${filtered.length}/${members.length})</h3>
                                <div class="muted small">${isEn ? 'Multi-select purge, Alt detection, Staff DMs, custom mutes, roles & live inspector.' : 'Sélection multiple anti-raid, détection Alts, MP Staff, mutes précis, rôles & inspecteur live.'}</div>
                            </div>
                            <div style="display:flex;gap:8px;flex-wrap:wrap">
                                <button type="button" class="btn btn-secondary btn-sm" id="btn-mem-sel-all">☑️ ${isEn ? 'Select filtered' : 'Tout sélectionner'} (${filtered.length})</button>
                                <button type="button" class="btn btn-secondary btn-sm" id="btn-mem-unban">🔓 ${isEn ? 'Unban ID' : 'Débannir ID'}</button>
                            </div>
                        </div>

                        <div class="filter-bar" style="margin-bottom:14px;gap:8px">
                            <div class="pill-group">
                                <button class="pill ${memFilter === 'all' ? 'active' : ''}" data-mfilter="all">${isEn ? 'All' : 'Tous'}</button>
                                <button class="pill ${memFilter === 'suspects' ? 'active' : ''}" data-mfilter="suspects">⚠️ Suspects (${totalSuspects})</button>
                                <button class="pill ${memFilter === 'warned' ? 'active' : ''}" data-mfilter="warned">🚨 Warns (${totalWarned})</button>
                                <button class="pill ${memFilter === 'quarantine' ? 'active' : ''}" data-mfilter="quarantine">🔒 Quarantaine</button>
                                <button class="pill ${memFilter === 'muted' ? 'active' : ''}" data-mfilter="muted">🔇 Mute</button>
                            </div>
                            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                                <select id="mem-sort" class="select" style="width:auto;padding:7px 28px 7px 10px;font-size:0.78rem">
                                    <option value="default" ${memSort === 'default' ? 'selected' : ''}>↕️ ${isEn ? 'Default order' : 'Tri par défaut'}</option>
                                    <option value="level" ${memSort === 'level' ? 'selected' : ''}>🏆 ${isEn ? 'Highest Level' : 'Niveau (Haut → Bas)'}</option>
                                    <option value="coins" ${memSort === 'coins' ? 'selected' : ''}>🪙 ${isEn ? 'Richest' : 'Richesse (Haut → Bas)'}</option>
                                    <option value="warns" ${memSort === 'warns' ? 'selected' : ''}>⚠️ ${isEn ? 'Most Warns' : 'Plus de Warns'}</option>
                                    <option value="joined" ${memSort === 'joined' ? 'selected' : ''}>📥 ${isEn ? 'Recently Joined' : 'Arrivée récente'}</option>
                                    <option value="newest" ${memSort === 'newest' ? 'selected' : ''}>🆕 ${isEn ? 'Newest Account' : 'Compte le plus récent'}</option>
                                    <option value="az" ${memSort === 'az' ? 'selected' : ''}>🔤 A → Z</option>
                                </select>
                                <input type="search" id="mem-search" class="input" style="max-width:210px;padding:7px 12px" value="${esc(memQuery)}" placeholder="${isEn ? 'Search name or ID...' : 'Rechercher nom ou ID...'}">
                            </div>
                        </div>

                        ${selCount > 0 ? `
                            <div class="mem-bulk-bar">
                                <strong style="font-size:0.84rem">⚡ ${selCount} ${isEn ? 'member(s) selected' : 'membre(s) sélectionné(s)'}</strong>
                                <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                                    <select id="bulk-role-sel" class="select" style="width:auto;max-width:140px;padding:4px 8px;font-size:0.74rem">
                                        <option value="">+ ${isEn ? 'Bulk Role' : 'Rôle groupé'}</option>
                                        ${safeRolesList.slice(0, 20).map(ro => `<option value="${esc(ro.id)}">@${esc(ro.name)}</option>`).join('')}
                                    </select>
                                    <button type="button" class="btn btn-secondary btn-sm" data-bulk-op="timeout">🔇 Mute 10m</button>
                                    <button type="button" class="btn btn-secondary btn-sm" data-bulk-op="quarantine">🔒 Quarantaine</button>
                                    <button type="button" class="btn btn-danger btn-sm" data-bulk-op="kick">👢 Kick (${selCount})</button>
                                    <button type="button" class="btn btn-danger btn-sm" data-bulk-op="ban">🔨 Ban + Purge (${selCount})</button>
                                    <button type="button" class="btn btn-ghost btn-sm" id="btn-bulk-clear">✕</button>
                                </div>
                            </div>
                        ` : ''}

                        <div class="item-list">
                            ${filtered.length ? filtered.map(m => {
                                const suspect = isSuspectAlt(m);
                                const isSel = selectedIds.has(m.id);
                                return `
                                <div class="mem-row-pro ${isSel ? 'selected' : ''} ${suspect ? 'suspect' : ''}">
                                    <div class="member-info" style="flex:1;min-width:240px">
                                        <input type="checkbox" class="mem-chk" data-mchk="${esc(m.id)}" ${isSel ? 'checked' : ''}>
                                        <img class="member-avatar" src="${esc(m.avatar)}" alt="" style="${suspect ? 'border:2px solid #F59E0B' : ''}">
                                        <div style="min-width:0">
                                            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                                                <strong style="cursor:pointer" data-minspect="${esc(m.id)}">${esc(m.globalName)}</strong>
                                                ${m.bot ? '<span class="badge badge-info">BOT</span>' : ''}
                                                ${suspect ? '<span class="badge badge-warning" title="Compte récent ou avatar par défaut + chiffres">⚠️ ALT ?</span>' : ''}
                                                ${m.isQuarantined ? '<span class="badge badge-danger">🔒 QUARANTAINE</span>' : ''}
                                                ${m.timedOutUntil ? '<span class="badge badge-warning">🔇 MUTE</span>' : ''}
                                                ${m.warnsCount > 0 ? `<span class="badge badge-warning">⚠️ ${m.warnsCount}</span>` : ''}
                                                <button type="button" class="mem-id-copy" data-copy-id="${esc(m.id)}" title="Copier ID">${esc(m.id)}</button>
                                            </div>
                                            <div class="muted small mono">@${esc(m.username)} • 🗓️ ${fmtAge(m.createdAt)} • Lv.${m.level || 0} • 🎙️ ${m.voiceMinutes || 0}m • ${esc(d.economy?.currencySymbol || '🪙')} ${Number(m.balance || 0).toLocaleString()} • 📨 ${m.invites || 0}</div>
                                        </div>
                                    </div>
                                    <div class="member-actions">
                                        <button type="button" class="btn btn-primary btn-sm" data-minspect="${esc(m.id)}" title="${isEn ? 'Inspect / DM / Roles / Sanctions' : 'Inspecter / MP / Rôles / Sanctions'}">🔍 ${isEn ? 'Inspect' : 'Gérer'}</button>
                                        ${m.timedOutUntil
                                            ? `<button class="btn btn-success btn-sm" data-mact="member_untimeout" data-uid="${esc(m.id)}">🔊 ${isEn ? 'Unmute' : 'Démute'}</button>`
                                            : `<select class="select" data-mmute-uid="${esc(m.id)}" style="width:auto;padding:4px 22px 4px 8px;font-size:0.74rem">
                                                <option value="">🔇 Mute...</option>
                                                <option value="5">🔇 5 min</option>
                                                <option value="10">🔇 10 min</option>
                                                <option value="60">🔇 1 heure</option>
                                                <option value="1440">🔇 24 heures</option>
                                                <option value="10080">🔇 7 jours</option>
                                            </select>`}
                                        ${m.isQuarantined
                                            ? `<button class="btn btn-success btn-sm" data-mact="release_quarantine" data-uid="${esc(m.id)}">🔓</button>`
                                            : `<button class="btn btn-secondary btn-sm" data-mact="member_quarantine" data-uid="${esc(m.id)}" title="${isEn ? 'Quarantine' : 'Quarantaine'}">🔒</button>`}
                                        <button class="btn btn-danger btn-sm" data-mact="member_kick" data-uid="${esc(m.id)}" title="Kick">👢</button>
                                        <button class="btn btn-danger btn-sm" data-mact="member_ban" data-uid="${esc(m.id)}" title="Ban">🔨</button>
                                    </div>
                                </div>`;
                            }).join('') : `<p class="muted small" style="text-align:center;padding:24px">${isEn ? 'No matching members.' : 'Aucun membre trouvé.'}</p>`}
                        </div>
                    </div>

                    <!-- CHANNEL QUICK MODERATION CONSOLE -->
                    <div class="card" style="margin-top:18px">
                        <div class="card-header">
                            <div>
                                <h3 class="card-title">⚡ ${isEn ? 'Channel Quick Moderation Console (/lock, /slowmode, /clear, /nuke)' : 'Console d\'Actions Rapides Salon (/lock, /slowmode, /clear, /nuke)'}</h3>
                                <div class="muted small">${isEn ? 'Lock, unlock, set slowmode, bulk-clear or nuke any text channel directly from the dashboard.' : 'Verrouillez, déverrouillez, appliquez un slowmode, purgez ou réinitialisez (/nuke) n\'importe quel salon en 1 clic.'}</div>
                            </div>
                        </div>
                        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
                            <select id="mod-ch-target" class="select" style="flex:1;min-width:210px">${channelOptions(r.textChannels, null)}</select>
                            <button type="button" class="btn btn-secondary btn-sm" data-ch-op="lock">🔒 Lock</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-ch-op="unlock">🔓 Unlock</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-ch-op="slowmode" data-ch-sec="5">🐢 5s</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-ch-op="slowmode" data-ch-sec="15">🐢 15s</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-ch-op="slowmode" data-ch-sec="0">⚡ Slow OFF</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-ch-op="clear" data-ch-amt="25">🧹 Clear 25</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-ch-op="clear" data-ch-amt="100">🧹 Clear 100</button>
                            <button type="button" class="btn btn-danger btn-sm" data-ch-op="nuke">☢️ Nuke</button>
                        </div>
                    </div>
                `;

                body.querySelectorAll('[data-mfilter]').forEach(btn => {
                    btn.addEventListener('click', () => { memFilter = btn.getAttribute('data-mfilter'); paintMembers(); });
                });
                $('mem-sort')?.addEventListener('change', (e) => { memSort = e.target.value; paintMembers(); });
                $('mem-search')?.addEventListener('input', (e) => {
                    memQuery = e.target.value;
                    paintMembers();
                    const inp = $('mem-search');
                    if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
                });
                body.querySelectorAll('[data-mchk]').forEach(chk => {
                    chk.addEventListener('change', () => {
                        const id = chk.getAttribute('data-mchk');
                        if (chk.checked) selectedIds.add(id); else selectedIds.delete(id);
                        paintMembers();
                    });
                });
                $('btn-mem-sel-all')?.addEventListener('click', () => {
                    const allChecked = filtered.length > 0 && filtered.every(m => selectedIds.has(m.id));
                    if (allChecked) filtered.forEach(m => selectedIds.delete(m.id));
                    else filtered.forEach(m => selectedIds.add(m.id));
                    paintMembers();
                });
                $('btn-bulk-clear')?.addEventListener('click', () => { selectedIds.clear(); paintMembers(); });
                body.querySelectorAll('[data-bulk-op]').forEach(btn => {
                    btn.addEventListener('click', async () => {
                        const op = btn.getAttribute('data-bulk-op');
                        const ids = [...selectedIds];
                        if (!ids.length) return;
                        if ((op === 'ban' || op === 'kick') && !confirm(`Confirmer ${op.toUpperCase()} sur ${ids.length} membre(s) ?`)) return;
                        try {
                            activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', {
                                action: 'members_bulk_action',
                                userIds: ids,
                                op,
                                minutes: 10,
                                purgeMessages: op === 'ban'
                            });
                            selectedIds.clear();
                            toast(`⚡ Action groupée "${op.toUpperCase()}" appliquée à ${ids.length} membre(s) !`);
                            renderDashTabBody();
                        } catch (err) { toast(err.message, 'error'); }
                    });
                });
                $('bulk-role-sel')?.addEventListener('change', async (e) => {
                    const roleId = e.target.value;
                    const ids = [...selectedIds];
                    if (!roleId || !ids.length) return;
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'members_bulk_action', userIds: ids, op: 'add_role', roleId });
                        selectedIds.clear();
                        toast(`🏷️ Rôle attribué à ${ids.length} membre(s) !`);
                        renderDashTabBody();
                    } catch (err) { toast(err.message, 'error'); }
                });
                body.querySelectorAll('[data-copy-id]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        navigator.clipboard?.writeText(btn.getAttribute('data-copy-id')).catch(() => {});
                        toast('📋 ID Discord copié !');
                    });
                });
                body.querySelectorAll('[data-minspect]').forEach(el => {
                    el.addEventListener('click', () => {
                        const m = members.find(x => x.id === el.getAttribute('data-minspect'));
                        if (m) openMemberInspector(m);
                    });
                });
                body.querySelectorAll('[data-mmute-uid]').forEach(sel => {
                    sel.addEventListener('change', async () => {
                        const mins = Number(sel.value);
                        const userId = sel.getAttribute('data-mmute-uid');
                        if (!mins) return;
                        try {
                            activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'member_timeout', userId, minutes: mins });
                            toast(`🔇 Membre muté (${mins}m) sur Discord !`);
                            renderDashTabBody();
                        } catch (err) { toast(err.message, 'error'); sel.value = ''; }
                    });
                });
                body.querySelectorAll('[data-mact]').forEach(btn => {
                    btn.addEventListener('click', async () => {
                        const action = btn.getAttribute('data-mact');
                        const userId = btn.getAttribute('data-uid');
                        if ((action === 'member_kick' || action === 'member_ban') && !confirm(isEn ? `Confirm ${action} on user ${userId}?` : `Confirmer l'action ${action} sur ce membre ?`)) return;
                        try {
                            activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action, userId, minutes: 10 });
                            toast(isEn ? '✅ Action synced to Discord!' : '✅ Action synchronisée vers Discord !');
                            renderDashTabBody();
                        } catch (err) { toast(err.message, 'error'); }
                    });
                });
                $('btn-mem-unban')?.addEventListener('click', async () => {
                    const userId = prompt(isEn ? 'Discord User ID to unban:' : 'ID Discord de l\'utilisateur à débannir :');
                    if (!userId || !userId.trim()) return;
                    try {
                        await API.saveGuildSection(activeGuildId, 'actions', { action: 'member_unban', userId: userId.trim() });
                        toast(`🔓 Débannissement envoyé pour ${userId.trim()} !`);
                    } catch (err) { toast(err.message, 'error'); }
                });
                body.querySelectorAll('[data-ch-op]').forEach(btn => {
                    btn.addEventListener('click', async () => {
                        const channelId = $('mod-ch-target')?.value;
                        if (!channelId) return toast(isEn ? 'Choose a text channel first!' : 'Choisissez un salon textuel d\'abord !', 'error');
                        const op = btn.getAttribute('data-ch-op');
                        if (op === 'nuke' && !confirm('☢️ Cloner et réinitialiser entièrement ce salon (/nuke) ? Tous les messages actuels seront effacés !')) return;
                        try {
                            await API.saveGuildSection(activeGuildId, 'actions', {
                                action: 'channel_quick_action',
                                channelId,
                                op,
                                seconds: btn.getAttribute('data-ch-sec'),
                                amount: btn.getAttribute('data-ch-amt')
                            });
                            toast(`⚡ Action "${op.toUpperCase()}" exécutée sur Discord !`);
                        } catch (err) { toast(err.message, 'error'); }
                    });
                });
            };

            paintMembers();
            return;
        }

        // ------------------------------------------
        // TAB: VIRTUAL DISCORD SERVER VIEW (Voir ce qui est déjà sur Discord + aperçu live!)
        // ------------------------------------------
        if (activeTab === 'virtual') {
            const t = d.tickets || {};
            const w = d.welcome || {};
            const adv = c.advancedLogs || {};
            const allText = r.textChannels || [];
            const allVoice = r.voiceChannels || [];
            const allCats = r.categories || [];
            const allRoles = r.roles || [];

            // Carte des badges déjà configurés sur Discord par ID de salon
            const getChannelTags = (chId) => {
                const tags = [];
                if (t.panelChannelId === chId) tags.push({ label: '🎫 Panel', tab: 'tickets', kind: 'tickets' });
                if (t.logChannelId === chId) tags.push({ label: '📜 Logs Tickets', tab: 'tickets', kind: 'logs' });
                if (w.channelId === chId) tags.push({ label: '👋 Bienvenue', tab: 'welcome', kind: 'welcome' });
                if (w.leaveChannelId === chId) tags.push({ label: '🚪 Départs', tab: 'welcome', kind: 'leave' });
                if (c.honeypotChannel === chId) tags.push({ label: '🍯 Honeypot', tab: 'security', kind: 'honeypot' });
                if (c.tempVoiceHub === chId) tags.push({ label: '➕ Hub Vocal', tab: 'voicelogs', kind: 'voicehub' });
                if (c.tempVoicePanelChannel === chId) tags.push({ label: '🎛️ Panel Vocal', tab: 'voicelogs', kind: 'voicepanel' });
                if (c.afkVoiceChannelId === chId) tags.push({ label: '💤 Vocal AFK', tab: 'economy', kind: 'afk' });
                if (c.logChannel === chId) tags.push({ label: '🛡️ Logs Principal', tab: 'voicelogs', kind: 'logs' });
                for (const [k, v] of Object.entries(adv)) {
                    if (v === chId) tags.push({ label: `📜 Log ${k}`, tab: 'voicelogs', kind: 'logs' });
                }
                if (c.levelChannel === chId) tags.push({ label: '🏆 Niveaux', tab: 'community', kind: 'community' });
                if (c.starboardChannel === chId) tags.push({ label: '⭐ Starboard', tab: 'community', kind: 'community' });
                if (c.birthdayChannel === chId) tags.push({ label: '🎂 Anniv', tab: 'community', kind: 'community' });
                if (c.suggestChannel === chId) tags.push({ label: '💡 Suggest', tab: 'community', kind: 'community' });
                return tags;
            };

            const allChannels = [
                ...allText.map(ch => ({ ...ch, isVoice: false })),
                ...allVoice.map(ch => ({ ...ch, isVoice: true }))
            ];

            // Sélectionne par défaut un salon déjà configuré (ex: panel tickets ou bienvenue) sinon le premier salon
            if (!virtualSelectedChannelId || !allChannels.some(ch => ch.id === virtualSelectedChannelId)) {
                const prioritized = allChannels.find(ch => getChannelTags(ch.id).length > 0) || allChannels[0];
                virtualSelectedChannelId = prioritized?.id || null;
            }

            const selectedCh = allChannels.find(ch => ch.id === virtualSelectedChannelId) || null;
            const selectedTags = selectedCh ? getChannelTags(selectedCh.id) : [];

            const renderChannelBtn = (ch) => {
                const tags = getChannelTags(ch.id);
                const icon = ch.isVoice ? '🔊' : '#';
                return `
                    <button class="vdiscord-ch ${ch.id === virtualSelectedChannelId ? 'active' : ''}" data-vch="${esc(ch.id)}">
                        <span style="opacity:0.65">${icon}</span>
                        <span class="vdiscord-ch-name">${esc(ch.name)}</span>
                        ${tags[0] ? `<span class="vdiscord-ch-tag">${esc(tags[0].label)}</span>` : ''}
                    </button>
                `;
            };

            // Construction de l'arborescence EXACTE Discord (rawPosition : texte d'abord, puis vocal, catégories pliables)
            if (!window._sgCollapsedCats) window._sgCollapsedCats = new Set();
            const sortDiscordChs = (arr) => [...arr].sort((a, b) =>
                (Number(Boolean(a.isVoice)) - Number(Boolean(b.isVoice))) ||
                ((a.rawPosition ?? 0) - (b.rawPosition ?? 0)) ||
                String(a.id).localeCompare(String(b.id))
            );
            const sortedCats = [...allCats].sort((a, b) => ((a.rawPosition ?? 0) - (b.rawPosition ?? 0)) || String(a.id).localeCompare(String(b.id)));
            const orphanChs = sortDiscordChs(allChannels.filter(ch => !ch.parentId));
            const treeHtml = [
                orphanChs.map(renderChannelBtn).join(''),
                ...sortedCats.map(cat => {
                    const kids = sortDiscordChs(allChannels.filter(ch => ch.parentId === cat.id));
                    const isFolded = window._sgCollapsedCats.has(cat.id);
                    return `
                        <button type="button" class="vdiscord-cat" data-vcat-toggle="${esc(cat.id)}">
                            <span>${isFolded ? '▸' : '▾'}</span>
                            <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(cat.name)}</span>
                        </button>
                        <div class="${isFolded ? 'hidden' : ''}">${kids.map(renderChannelBtn).join('')}</div>
                    `;
                })
            ].join('');

            // Construction de l'aperçu en direct du salon sélectionné
            let chatPreviewHtml = '';
            if (!selectedCh) {
                chatPreviewHtml = `<p class="muted small">${isEn ? 'No channels synced yet from Discord.' : 'Aucun salon synchronisé pour le moment.'}</p>`;
            } else if (selectedTags.some(x => x.kind === 'tickets')) {
                const desc = (t.panelDescription || 'Sélectionnez une catégorie ci-dessous.')
                    .replace(/\\n/g, '\n')
                    .replace(/{server}/g, d.guild.name)
                    .replace(/{support}/g, '@Support');
                const catsHtml = (t.categories || []).map(cat =>
                    `<div>${esc(cat.emoji || '🎫')} <strong>${esc(cat.label)}</strong> — <span style="color:#B5BAC1">${esc(cat.description || '')}</span></div>`
                ).join('');
                const compHtml = t.panelStyle === 'buttons'
                    ? (t.categories || []).slice(0, 5).map(cat => `<span class="discord-btn ${esc(cat.buttonStyle || 'Primary')}">${esc(cat.emoji || '🎫')} ${esc(cat.label)}</span>`).join('')
                    : `<div class="discord-select"><span>🎫 ${isEn ? 'Choose a ticket category...' : 'Choisissez une catégorie pour ouvrir un ticket...'}</span><span>▾</span></div>`;
                chatPreviewHtml = `
                    <div class="discord-msg-head">
                        <div class="discord-bot-avatar">SG</div>
                        <div><strong>ShieldGuard</strong><span class="discord-bot-tag">APP</span> <span class="muted small">• ${isEn ? 'Live Ticket Panel' : 'Panneau Tickets Déployé'}</span></div>
                    </div>
                    <div class="discord-embed" style="border-left-color:${esc(t.panelColor || '#ED4245')}">
                        <div class="discord-embed-author">${esc(d.guild.name.toUpperCase())} • ESPACE SUPPORT</div>
                        <div class="discord-embed-title">${esc(t.panelTitle || '🎫 Centre de Support & Assistance')}</div>
                        <div class="discord-embed-desc">${esc(desc)}</div>
                        <div class="discord-embed-field">
                            <div class="discord-embed-field-name">📂 ${isEn ? 'Categories' : 'Catégories'}</div>
                            <div class="discord-embed-field-val">${catsHtml}</div>
                        </div>
                        ${t.panelBanner ? `<img class="discord-embed-banner" src="${esc(t.panelBanner)}" alt="">` : ''}
                        <div class="discord-embed-footer">${esc(t.panelFooter || 'ShieldGuard Tickets • 24/7')}</div>
                    </div>
                    <div class="discord-components">${compHtml}</div>
                `;
            } else if (selectedTags.some(x => x.kind === 'welcome')) {
                const rawW = (w.message || '👋 Bienvenue {user} sur {server} !')
                    .replace(/{user}/g, `@${session?.user?.globalName || 'Membre'}`)
                    .replace(/{server}/g, d.guild.name)
                    .replace(/{count}/g, String(d.guild.memberCount || 0));
                chatPreviewHtml = `
                    <div class="discord-msg-head">
                        <div class="discord-bot-avatar">SG</div>
                        <div><strong>ShieldGuard</strong><span class="discord-bot-tag">APP</span> <span class="muted small">• ${isEn ? 'Welcome Channel' : 'Salon de Bienvenue'}</span></div>
                    </div>
                    <div class="discord-embed" style="border-left-color:${esc(w.color || '#ED4245')}">
                        <div class="discord-embed-title">✨ Nouveau Membre • ${esc(d.guild.name)}</div>
                        <div class="discord-embed-desc">${esc(rawW)}</div>
                    </div>
                `;
            } else if (selectedTags.some(x => x.kind === 'honeypot')) {
                chatPreviewHtml = `
                    <div class="discord-msg-head">
                        <div class="discord-bot-avatar">SG</div>
                        <div><strong>ShieldGuard</strong><span class="discord-bot-tag">APP</span> <span class="muted small">• Honeypot</span></div>
                    </div>
                    <div class="discord-embed" style="border-left-color:#ED4245">
                        <div class="discord-embed-title">🍯 Salon Piège Anti-Selfbot Actif</div>
                        <div class="discord-embed-desc">${isEn ? 'Any raider or compromised account posting here is neutralized immediately.' : 'Tout raider ou selfbot qui envoie un message dans ce salon est banni instantanément.'}</div>
                    </div>
                `;
            } else if (selectedTags.some(x => x.kind === 'voicepanel' || x.kind === 'voicehub')) {
                chatPreviewHtml = `
                    <div class="discord-msg-head">
                        <div class="discord-bot-avatar">SG</div>
                        <div><strong>ShieldGuard</strong><span class="discord-bot-tag">APP</span> <span class="muted small">• TempVoice</span></div>
                    </div>
                    <div class="discord-embed" style="border-left-color:#5865F2">
                        <div class="discord-embed-title">🎛️ Interface des Salons Vocaux Privés</div>
                        <div class="discord-embed-desc">${isEn ? 'Members joining the Hub automatically receive a private voice room controllable via 10 buttons.' : 'Les membres rejoignant le Hub reçoivent automatiquement un vocal privé contrôlable via 10 boutons.'}</div>
                    </div>
                    <div class="discord-components">
                        <span class="discord-btn Danger">🔒 Lock</span>
                        <span class="discord-btn Secondary">👁️ Hide</span>
                        <span class="discord-btn Primary">✏️ Rename</span>
                        <span class="discord-btn Success">✅ Permit</span>
                        <span class="discord-btn Secondary">👑 Transfer</span>
                    </div>
                `;
            } else if (selectedTags.some(x => x.kind === 'logs')) {
                chatPreviewHtml = `
                    <div class="discord-msg-head">
                        <img src="assets/logo.png" alt="ShieldGuard" style="width:34px;height:34px;border-radius:50%;object-fit:cover;flex-shrink:0">
                        <div><strong>ShieldGuard</strong><span class="discord-bot-tag">APP</span> <span class="muted small">• Audit Logs</span></div>
                    </div>
                    <div class="discord-embed" style="border-left-color:#2ECC71">
                        <div class="discord-embed-title">📜 Flux de Logs Actif sur #${esc(selectedCh.name)}</div>
                        <div class="discord-embed-desc">${selectedTags.map(x => `• <strong>${esc(x.label)}</strong>`).join('<br>')}</div>
                    </div>
                `;
            } else {
                chatPreviewHtml = `
                    <div style="text-align:center;padding:42px 16px;color:#949BA4">
                        <div style="font-size:2.1rem;margin-bottom:8px">${selectedCh.isVoice ? '🔊' : '💬'}</div>
                        <strong style="color:#fff">${selectedCh.isVoice ? '🔊 ' : '#'}${esc(selectedCh.name)}</strong>
                        <p class="small" style="margin:8px auto 18px;max-width:420px">${isEn
                            ? 'No ShieldGuard module is assigned to this channel yet. You can customize and assign any module in 1 click:'
                            : 'Aucun module ShieldGuard n\'est encore assigné à ce salon. Vous pouvez y affecter un module en 1 clic :'}</p>
                        <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
                            <button class="btn btn-secondary btn-sm" data-jump-tab="tickets">🎫 Tickets</button>
                            <button class="btn btn-secondary btn-sm" data-jump-tab="welcome">👋 Bienvenue</button>
                            <button class="btn btn-secondary btn-sm" data-jump-tab="voicelogs">📜 Logs / Vocal</button>
                            <button class="btn btn-secondary btn-sm" data-jump-tab="security">🍯 Honeypot</button>
                        </div>
                    </div>
                `;
            }

            // Résumé "Déjà configuré sur Discord"
            const chNameById = (id) => {
                if (!id) return null;
                const found = allChannels.find(x => x.id === id) || allCats.find(x => x.id === id);
                return found ? found.name : id;
            };
            const roleNameById = (id) => {
                if (!id) return null;
                const found = allRoles.find(x => x.id === id);
                return found ? `@${found.name}` : id;
            };

            const memberById = new Map((d.members || []).map(m => [String(m.id), m]));
            const channelById = new Map(allChannels.map(ch => [String(ch.id), ch]));
            const renderVirtMd = (txt) => esc(String(txt || ''))
                .replace(/^### (.+)$/gm, '<div style="font-size:0.94rem;font-weight:800;color:#FFFFFF;margin:2px 0 4px">$1</div>')
                .replace(/^## (.+)$/gm, '<div style="font-size:1.02rem;font-weight:800;color:#FFFFFF;margin:3px 0 5px">$1</div>')
                .replace(/^-# (.+)$/gm, '<div style="font-size:0.72rem;color:#949BA4;margin-top:4px">$1</div>')
                .replace(/&lt;@!?(\d{17,20})&gt;/g, (_, uid) => {
                    const mm = memberById.get(uid);
                    return `<span class="vdiscord-mention">@${esc(mm ? (mm.globalName || mm.username) : uid)}</span>`;
                })
                .replace(/&lt;#(\d{17,20})&gt;/g, (_, cid) => {
                    const cc = channelById.get(cid);
                    return `<span class="vdiscord-mention">#${esc(cc ? cc.name : cid)}</span>`;
                })
                .replace(/&lt;t:(\d+)(?::([a-zA-Z]))?&gt;/g, (_, sec) => {
                    const ms = Number(sec) * 1000;
                    const diffSec = Math.round((Date.now() - ms) / 1000);
                    let lbl = new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                    if (Math.abs(diffSec) < 60) lbl = isEn ? 'just now' : 'à l\'instant';
                    else if (diffSec > 0 && diffSec < 3600) lbl = isEn ? `${Math.floor(diffSec / 60)}m ago` : `il y a ${Math.floor(diffSec / 60)} min`;
                    else if (diffSec >= 3600 && diffSec < 86400) lbl = isEn ? `${Math.floor(diffSec / 3600)}h ago` : `il y a ${Math.floor(diffSec / 3600)} h`;
                    return `<span class="vdiscord-ts">${esc(lbl)}</span>`;
                })
                .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
                .replace(/__(.+?)__/g, '<u>$1</u>')
                .replace(/\*(.+?)\*/g, '<em>$1</em>')
                .replace(/`([^`]+)`/g, '<code style="background:#1E1F22;padding:1px 5px;border-radius:4px;font-size:0.76rem">$1</code>');

            const afkName = chNameById(c.afkVoiceChannelId);
            const afkDisplay = afkName && !/^\d{17,20}$/.test(afkName) ? `💤 ${afkName}` : (c.afkVoiceChannelId ? '💤 Vocal AFK' : 'AFK libre');

            const savedCards = [
                { icon: '🛡️', title: isEn ? 'Active Shields' : 'Boucliers Actifs', val: `${['antiRaid','antiNuke','protectServer','antiBot','antiLink','antiSpam','antiMention'].filter(k => c[k]).length}/7 ${isEn ? 'active' : 'actifs'}`, tab: 'security' },
                { icon: '🧬', title: 'Anti-Alt Pro', val: c.antiAlt?.enabled ? `🟢 ON (seuil ${c.antiAlt.quarantineScore || 65}/100)` : (isEn ? 'Disabled' : 'Désactivé'), tab: 'security' },
                { icon: '🎫', title: 'Tickets Pro', val: t.panelChannelId ? `#${chNameById(t.panelChannelId)} (${t.categories?.length || 0} cat.)` : (isEn ? 'Not deployed' : 'Non déployé'), tab: 'tickets' },
                { icon: '👋', title: isEn ? 'Welcome' : 'Bienvenue', val: w.channelId ? `#${chNameById(w.channelId)}` : (isEn ? 'Disabled' : 'Désactivé'), tab: 'welcome' },
                { icon: '🔊', title: 'TempVoice Hub', val: c.tempVoiceHub ? `🔊 ${chNameById(c.tempVoiceHub)}` : (isEn ? 'Not set' : 'Non défini'), tab: 'voicelogs' },
                { icon: '📜', title: isEn ? '6-Flow Logs' : 'Logs 6 Flux', val: `${Object.values(adv).filter(Boolean).length}/6 ${isEn ? 'channels' : 'salons'}`, tab: 'voicelogs' },
                { icon: '💰', title: isEn ? 'Economy & AFK' : 'Économie & AFK', val: `${d.economy?.currencySymbol || '🪙'} ${(d.economy?.shop || []).length} items • ${afkDisplay}`, tab: 'economy' },
                { icon: '🤖', title: 'Auto-Responder', val: `${(d.autoResponder || []).length} trigger(s)`, tab: 'community' }
            ];

            body.innerHTML = `
                <div class="card">
                    <div class="card-header">
                        <div>
                            <h3 class="card-title">✅ ${isEn ? 'Already Saved on Your Discord Server' : 'Déjà Configuré & Sauvegardé sur votre Discord'}</h3>
                            <div class="muted small">${isEn ? 'Click any card to customize it immediately in real time.' : 'Cliquez sur n\'importe quelle carte pour personnaliser en temps réel.'}</div>
                        </div>
                        <span class="badge badge-success">LIVE DISCORD</span>
                    </div>
                    <div class="saved-summary-grid">
                        ${savedCards.map(sc => `
                            <div class="saved-chip-card">
                                <div style="display:flex;justify-content:space-between;align-items:center">
                                    <span style="font-weight:700;font-size:0.88rem">${sc.icon} ${esc(sc.title)}</span>
                                    <button class="copy-btn" data-jump-tab="${sc.tab}">✏️ ${isEn ? 'Edit' : 'Custom'}</button>
                                </div>
                                <div class="muted small mono" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(sc.val)}</div>
                            </div>
                        `).join('')}
                    </div>
                </div>

                <div class="card" style="padding:18px 20px;margin-bottom:16px">
                    <div class="card-header" style="margin-bottom:12px;padding-bottom:10px">
                        <div>
                            <div class="sg-ed-sec-kicker" style="margin-bottom:2px">${isEn ? 'REAL-TIME DISCORD SYNC' : 'SYNCHRO DISCORD EN DIRECT'}</div>
                            <h3 class="card-title" style="margin:0">${isEn ? 'Create a Channel on Discord' : 'Créer un Salon sur Discord'}</h3>
                        </div>
                        <span class="badge badge-success">LIVE · 1.2s</span>
                    </div>
                    <div class="input-row" style="flex-wrap:wrap;gap:8px">
                        <input type="text" id="vch-new-name" class="input" style="flex:1;min-width:180px" placeholder="${isEn ? 'Channel name (e.g. announcements, vip-voice)' : 'Nom du salon (ex: annonces, vocal-vip)'}" maxlength="40">
                        <select id="vch-new-type" class="select" style="max-width:150px">
                            <option value="text"># Texte</option>
                            <option value="voice">Vocal</option>
                        </select>
                        <select id="vch-new-parent" class="select" style="max-width:210px">${channelOptions(allCats, '', '')}</select>
                        <button class="btn btn-primary btn-sm" id="btn-vch-create">+ ${isEn ? 'Create' : 'Créer'}</button>
                    </div>
                </div>

                <div class="vdiscord-shell vdiscord-pro">
                    <div class="vdiscord-channels">
                        <div class="vdiscord-srv-head">
                            <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(d.guild.name)}</span>
                            <span style="opacity:0.55;font-size:0.74rem;font-family:var(--sg-font-mono)">${allChannels.length}</span>
                        </div>
                        <input type="search" id="vch-filter" class="vdiscord-ch-search" placeholder="${isEn ? 'Filter channels...' : 'Filtrer un salon...'}">
                        ${d.music?.connected ? `
                            <div style="margin:8px;padding:8px 10px;border-radius:8px;background:rgba(34,197,94,0.1);border:1px solid rgba(34,197,94,0.28);font-size:0.74rem;cursor:pointer" data-jump-tab="music">
                                <div style="display:flex;align-items:center;gap:6px;color:#86EFAC;font-weight:700"><span class="eq-bars"><span></span><span></span><span></span></span><span>${esc(d.music.channelName || 'Vocal')}</span></div>
                                ${d.music.current ? `<div style="color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px">${esc(d.music.current.nowPlaying || d.music.current.title)}</div>` : ''}
                            </div>
                        ` : ''}
                        ${treeHtml || `<div class="muted small" style="padding:14px">${isEn ? 'No channels' : 'Aucun salon'}</div>`}
                    </div>

                    <div class="vdiscord-chat">
                        <div class="vdiscord-chat-head">
                            <div style="display:flex;align-items:center;gap:8px;min-width:0">
                                <span style="color:#80848E;font-weight:700;font-size:1.05rem">${selectedCh?.isVoice ? '🔊' : '#'}</span>
                                <span style="font-weight:700;color:#F2F3F5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${selectedCh ? esc(selectedCh.name) : 'Discord'}</span>
                            </div>
                            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                                ${selectedCh && !selectedCh.isVoice ? `
                                    <button type="button" class="vdiscord-tool-btn" id="btn-vch-live-toggle" title="${isEn ? 'Toggle 4s live auto-sync' : 'Activer/Désactiver synchro auto 4s'}">
                                        <span class="sg-ed-dot" style="width:6px;height:6px;display:inline-block;margin-right:4px;background:${window._sgVirtualLiveSync !== false ? '#22C55E' : '#64748B'}"></span>${window._sgVirtualLiveSync !== false ? 'LIVE 4s' : 'PAUSE'}
                                    </button>
                                    <button type="button" class="vdiscord-tool-btn" id="btn-vch-fetch">${isEn ? 'Refresh' : 'Actualiser'}</button>
                                    <button type="button" class="vdiscord-tool-btn" id="btn-vch-lock" title="Verrouiller">Lock</button>
                                    <button type="button" class="vdiscord-tool-btn" id="btn-vch-unlock" title="Déverrouiller">Unlock</button>
                                    <button type="button" class="vdiscord-tool-btn" id="btn-vch-purge" title="Purger 10 messages">Purge 10</button>
                                    <select id="vch-slowmode" class="select" style="width:auto;padding:3px 22px 3px 8px;font-size:0.72rem;height:28px">
                                        <option value="">Slowmode</option>
                                        <option value="0">0s</option>
                                        <option value="5">5s</option>
                                        <option value="15">15s</option>
                                        <option value="60">60s</option>
                                    </select>
                                ` : ''}
                            </div>
                        </div>

                        ${selectedTags.length ? `
                            <div class="vdiscord-binding-strip">
                                <span style="font-size:0.72rem;color:#949BA4;font-weight:600">${isEn ? 'Active modules:' : 'Modules actifs sur ce salon :'}</span>
                                ${selectedTags.map(tg => `<button type="button" class="vdiscord-bind-pill" data-jump-tab="${tg.tab}">${esc(tg.label)} →</button>`).join('')}
                            </div>
                        ` : ''}

                        <div class="vdiscord-chat-body" id="vdiscord-chat-body">
                            ${(() => {
                                const realMsgs = (selectedCh && !selectedCh.isVoice && d.channelMessages?.[selectedCh.id]) || [];
                                if (!realMsgs.length) {
                                    return `<div class="muted small" style="text-align:center;padding:42px 20px">${selectedCh?.isVoice ? (isEn ? 'Voice channel selected.' : 'Salon vocal sélectionné.') : (isEn ? 'No cached messages yet — syncing live from Discord...' : 'Aucun message récent en cache — synchronisation en direct depuis Discord...')}</div>`;
                                }
                                return `
                                    <div style="display:flex;flex-direction:column;gap:4px">
                                        ${realMsgs.map(m => `
                                            <div class="vdiscord-msg-row">
                                                <img src="${esc(m.avatar || 'https://cdn.discordapp.com/embed/avatars/0.png')}" alt="" class="vdiscord-msg-av">
                                                <div style="flex:1;min-width:0">
                                                    <div style="display:flex;align-items:center;gap:6px;margin-bottom:2px">
                                                        <strong style="font-size:0.88rem;color:#F2F3F5">${esc(m.author)}</strong>
                                                        ${m.bot ? '<span class="vdiscord-app-tag">APP</span>' : ''}
                                                        <span style="font-size:0.7rem;color:#949BA4">${new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                                    </div>
                                                    ${m.content ? `<div class="vdiscord-msg-text">${renderVirtMd(m.content)}</div>` : ''}
                                                    ${m.v2Text ? `
                                                        <div class="discord-embed vdiscord-v2-card">
                                                            <div class="vdiscord-v2-badge">COMPONENTS V2</div>
                                                            <div style="font-size:0.81rem;color:#DBDEE1;white-space:pre-wrap;line-height:1.48">${renderVirtMd(m.v2Text)}</div>
                                                        </div>
                                                    ` : ''}
                                                    ${(m.embeds || []).map(e => `
                                                        <div class="discord-embed" style="border-left-color:${esc(e.color || '#5865F2')};margin-top:6px;padding:9px 12px">
                                                            ${e.title ? `<div style="font-weight:700;font-size:0.85rem;color:#fff">${renderVirtMd(e.title)}</div>` : ''}
                                                            ${e.description ? `<div style="font-size:0.81rem;color:#DBDEE1;margin-top:3px;white-space:pre-wrap;line-height:1.45">${renderVirtMd(e.description)}</div>` : ''}
                                                        </div>
                                                    `).join('')}
                                                    ${m.image ? `<img src="${esc(m.image)}" alt="" style="max-width:100%;max-height:240px;border-radius:8px;margin-top:6px;display:block">` : ''}
                                                    ${!m.content && !m.v2Text && !(m.embeds || []).length && !m.image ? `<div class="muted small" style="font-style:italic">${isEn ? '[Interactive Discord Component]' : '[Composant Discord interactif]'}</div>` : ''}
                                                </div>
                                                <div class="vdiscord-msg-actions">
                                                    <button type="button" class="vdiscord-msg-act" data-vmsg-del="${esc(m.id)}" title="${isEn ? 'Delete message on Discord' : 'Supprimer ce message sur Discord'}">✕</button>
                                                </div>
                                            </div>
                                        `).join('')}
                                    </div>
                                `;
                            })()}
                        </div>
                        ${selectedCh && !selectedCh.isVoice ? `
                            <div class="vdiscord-input-bar">
                                <input type="text" id="vch-quick-msg" class="vdiscord-input" maxlength="1500" placeholder="${isEn ? `Message #${selectedCh.name}` : `Envoyer un message dans #${selectedCh.name}`}">
                                <button class="btn btn-primary btn-sm" id="btn-vch-send">${isEn ? 'Send' : 'Envoyer'}</button>
                            </div>
                        ` : ''}
                    </div>

                    <div class="vdiscord-roles">
                        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
                            <span class="vdiscord-rail-lbl">${isEn ? 'Members' : 'Membres'} — ${(d.members || []).length}</span>
                            <button class="btn btn-ghost btn-sm" style="padding:2px 6px;font-size:0.7rem" data-jump-tab="members">${isEn ? 'Manage' : 'Gérer'}</button>
                        </div>
                        <input type="search" id="vmem-filter" class="vdiscord-ch-search" style="margin:0 0 8px;width:100%" placeholder="${isEn ? 'Filter members...' : 'Filtrer un membre...'}">
                        <div style="display:flex;flex-direction:column;gap:4px;margin-bottom:16px" id="vdiscord-members-list">
                            ${(() => {
                                const allM = Array.isArray(d.members) ? d.members : [];
                                if (!allM.length) return `<div class="muted small">${isEn ? 'Syncing members...' : 'Synchro des membres...'}</div>`;
                                const groups = new Map();
                                for (const m of allM) {
                                    const isOff = m.status === 'offline' && !m.bot;
                                    let gKey, gLabel, gPos;
                                    if (!isOff && m.hoistRoleName) {
                                        gKey = `role_${m.hoistRoleId || m.hoistRoleName}`;
                                        gLabel = m.hoistRoleName;
                                        gPos = Number(m.hoistRolePos ?? 0) + 1000;
                                    } else if (m.bot && !m.hoistRoleName) {
                                        gKey = 'bots';
                                        gLabel = 'Bots';
                                        gPos = 50;
                                    } else if (!isOff) {
                                        gKey = 'online';
                                        gLabel = isEn ? 'Online' : 'En ligne';
                                        gPos = 100;
                                    } else {
                                        gKey = 'offline';
                                        gLabel = isEn ? 'Offline' : 'Hors ligne';
                                        gPos = -100;
                                    }
                                    if (!groups.has(gKey)) groups.set(gKey, { label: gLabel, pos: gPos, isOffline: gKey === 'offline', list: [] });
                                    groups.get(gKey).list.push(m);
                                }
                                const sortedGroups = [...groups.values()].sort((a, b) => b.pos - a.pos);
                                return sortedGroups.map(grp => `
                                    <div class="vdiscord-mgroup-head">${esc(grp.label)} — ${grp.list.length}</div>
                                    ${grp.list.map(m => {
                                        const st = m.status || (m.bot ? 'online' : 'offline');
                                        const nameStyle = m.displayColor ? `color:${esc(m.displayColor)}` : '';
                                        return `
                                            <div class="vdiscord-member-row ${grp.isOffline ? 'is-offline' : ''}" data-jump-tab="members" title="@${esc(m.username || '')}">
                                                <div class="vdiscord-av-wrap">
                                                    <img class="vdiscord-member-av" src="${esc(m.avatar)}" alt="">
                                                    <span class="vdiscord-presence st-${esc(st)}"></span>
                                                </div>
                                                <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;font-size:0.8rem;font-weight:500;${nameStyle}">${esc(m.globalName || m.displayName || m.username)}</span>
                                                ${m.isQuarantined ? '<span class="badge badge-danger" style="font-size:0.56rem;padding:1px 4px">QUAR</span>' : (m.timedOutUntil ? '<span class="badge badge-warning" style="font-size:0.56rem;padding:1px 4px">MUTE</span>' : (m.bot ? '<span class="vdiscord-app-tag">APP</span>' : ''))}
                                            </div>
                                        `;
                                    }).join('')}
                                `).join('');
                            })()}
                        </div>
                        <div class="vdiscord-rail-lbl" style="margin-bottom:8px">${isEn ? 'Roles' : 'Rôles'} — ${allRoles.length}</div>
                        <div style="display:flex;gap:5px;margin-bottom:10px;align-items:center">
                            <input type="text" id="vrole-new-name" class="input" maxlength="40" style="padding:5px 8px;font-size:0.76rem;flex:1;min-width:0" placeholder="${isEn ? 'New role...' : 'Nouveau rôle...'}">
                            <input type="color" id="vrole-new-color" value="#5865F2" style="width:26px;height:26px;border:none;background:none;cursor:pointer;padding:0;border-radius:6px">
                            <button class="btn btn-primary btn-sm" id="btn-vrole-create" style="padding:4px 9px;font-size:0.76rem">+</button>
                        </div>
                        ${allRoles.slice(0, 16).map(role => {
                            const isSup = t.supportRoleId === role.id;
                            const isAr = (c.autoroles?.members || []).includes(role.id);
                            return `
                                <div class="vdiscord-role-pill">
                                    <span style="display:flex;align-items:center;gap:7px;min-width:0">
                                        <span class="vdiscord-role-dot" style="background:${esc(role.color && role.color !== '#000000' ? role.color : '#99AAB5')}"></span>
                                        <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(role.name)}</span>
                                    </span>
                                    ${isSup ? '<span class="badge badge-info" style="font-size:0.6rem;padding:1px 5px">Support</span>' : (isAr ? '<span class="badge badge-success" style="font-size:0.6rem;padding:1px 5px">Auto</span>' : '')}
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            `;

            const chatBodyEl = $('vdiscord-chat-body');
            if (chatBodyEl) chatBodyEl.scrollTop = chatBodyEl.scrollHeight;

            if (window._sgVirtualLiveTimer) {
                clearInterval(window._sgVirtualLiveTimer);
                window._sgVirtualLiveTimer = null;
            }
            if (window._sgVirtualLiveSync === undefined) window._sgVirtualLiveSync = true;

            const syncSelectedChannelLive = async (silent = true) => {
                if (!selectedCh || selectedCh.isVoice || activeTab !== 'virtual') return;
                const targetId = selectedCh.id;
                try {
                    const fresh = await API.saveGuildSection(activeGuildId, 'actions', { action: 'fetch_channel_messages', channelId: targetId });
                    if (fresh && fresh.channelMessages) {
                        const prevLen = (activeGuildData?.channelMessages?.[targetId] || []).length;
                        const prevLast = (activeGuildData?.channelMessages?.[targetId] || []).slice(-1)[0]?.id;
                        const nextList = fresh.channelMessages[targetId] || [];
                        const nextLast = nextList.slice(-1)[0]?.id;
                        activeGuildData = fresh;
                        if (!silent || nextList.length !== prevLen || nextLast !== prevLast) {
                            if (activeTab === 'virtual' && virtualSelectedChannelId === targetId) {
                                const typing = document.activeElement?.id === 'vch-quick-msg' && document.activeElement.value;
                                if (!typing) renderDashTabBody();
                            }
                        }
                    }
                } catch {}
            };

            if (selectedCh && !selectedCh.isVoice && window._sgVirtualLiveSync) {
                window._sgVirtualLiveTimer = setInterval(() => {
                    if (activeTab !== 'virtual') {
                        clearInterval(window._sgVirtualLiveTimer);
                        window._sgVirtualLiveTimer = null;
                        return;
                    }
                    syncSelectedChannelLive(true);
                }, 4000);
            }

            $('btn-vch-live-toggle')?.addEventListener('click', () => {
                window._sgVirtualLiveSync = !window._sgVirtualLiveSync;
                toast(window._sgVirtualLiveSync ? 'Synchro temps réel (4s) activée.' : 'Synchro auto mise en pause.');
                renderDashTabBody();
            });

            $('vch-filter')?.addEventListener('input', (e) => {
                const q = e.target.value.trim().toLowerCase();
                body.querySelectorAll('.vdiscord-ch').forEach(el => {
                    el.style.display = !q || el.textContent.toLowerCase().includes(q) ? '' : 'none';
                });
            });
            $('vmem-filter')?.addEventListener('input', (e) => {
                const q = e.target.value.trim().toLowerCase();
                $('vdiscord-members-list')?.querySelectorAll('.vdiscord-member-row').forEach(el => {
                    el.style.display = !q || el.textContent.toLowerCase().includes(q) ? '' : 'none';
                });
            });
            const sendQuickMsg = async () => {
                const input = $('vch-quick-msg');
                const message = input?.value.trim();
                if (!message || !selectedCh) return;
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', {
                        action: 'announce',
                        channelId: selectedCh.id,
                        title: '',
                        message,
                        color: '#5865F2'
                    });
                    input.value = '';
                    toast(isEn ? `Sent to #${selectedCh.name}` : `Envoyé dans #${selectedCh.name}`);
                    setTimeout(() => syncSelectedChannelLive(false), 600);
                } catch (err) { toast(err.message, 'error'); }
            };
            $('btn-vch-send')?.addEventListener('click', sendQuickMsg);
            $('vch-quick-msg')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') sendQuickMsg(); });
            $('btn-vch-fetch')?.addEventListener('click', async () => {
                if (!selectedCh) return;
                await syncSelectedChannelLive(false);
                toast(isEn ? `Synced #${selectedCh.name}` : `#${selectedCh.name} actualisé en direct.`);
            });
            body.querySelectorAll('[data-vmsg-del]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    if (!selectedCh) return;
                    const msgId = btn.getAttribute('data-vmsg-del');
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', {
                            action: 'delete_channel_message',
                            channelId: selectedCh.id,
                            messageId: msgId
                        });
                        toast(isEn ? 'Message deleted on Discord.' : 'Message supprimé sur Discord.');
                        renderDashTabBody();
                    } catch (err) { toast(err.message, 'error'); }
                });
            });
            $('btn-vch-lock')?.addEventListener('click', async () => {
                if (!selectedCh) return;
                try {
                    await API.saveGuildSection(activeGuildId, 'actions', { action: 'channel_lock', channelId: selectedCh.id, locked: true });
                    toast(isEn ? `#${selectedCh.name} locked on Discord` : `#${selectedCh.name} verrouillé sur Discord`);
                } catch (err) { toast(err.message, 'error'); }
            });
            $('btn-vch-unlock')?.addEventListener('click', async () => {
                if (!selectedCh) return;
                try {
                    await API.saveGuildSection(activeGuildId, 'actions', { action: 'channel_lock', channelId: selectedCh.id, locked: false });
                    toast(isEn ? `#${selectedCh.name} unlocked on Discord` : `#${selectedCh.name} déverrouillé sur Discord`);
                } catch (err) { toast(err.message, 'error'); }
            });
            $('btn-vch-purge')?.addEventListener('click', async () => {
                if (!selectedCh) return;
                if (!confirm(isEn ? `Delete the last 10 messages in #${selectedCh.name}?` : `Supprimer les 10 derniers messages dans #${selectedCh.name} ?`)) return;
                try {
                    await API.saveGuildSection(activeGuildId, 'actions', { action: 'channel_purge', channelId: selectedCh.id, amount: 10 });
                    toast(isEn ? `Purging 10 messages in #${selectedCh.name}...` : `Purge de 10 messages dans #${selectedCh.name}...`);
                    setTimeout(() => syncSelectedChannelLive(false), 1200);
                } catch (err) { toast(err.message, 'error'); }
            });
            $('vch-slowmode')?.addEventListener('change', async (e) => {
                if (!selectedCh || e.target.value === '') return;
                const seconds = Number(e.target.value);
                try {
                    await API.saveGuildSection(activeGuildId, 'actions', { action: 'channel_slowmode', channelId: selectedCh.id, seconds });
                    toast(isEn ? `Slowmode set to ${seconds}s on #${selectedCh.name}` : `Slowmode réglé à ${seconds}s sur #${selectedCh.name}`);
                } catch (err) { toast(err.message, 'error'); }
            });

            $('btn-vch-create')?.addEventListener('click', async () => {
                const name = $('vch-new-name').value.trim();
                const type = $('vch-new-type').value;
                const parentId = $('vch-new-parent').value || null;
                if (!name) return toast(isEn ? 'Enter a channel name.' : 'Entrez un nom de salon.', 'error');
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'channel_create', name, type, parentId });
                    toast(isEn ? `Channel "${name}" created on Discord!` : `Salon "${name}" créé sur Discord !`);
                    $('vch-new-name').value = '';
                    renderDashTabBody();
                } catch (err) { toast(err.message, 'error'); }
            });
            $('btn-vrole-create')?.addEventListener('click', async () => {
                const name = $('vrole-new-name')?.value.trim();
                const color = $('vrole-new-color')?.value || '#5865F2';
                if (!name) return toast(isEn ? 'Enter a role name.' : 'Entrez un nom de rôle.', 'error');
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'role_create', name, color });
                    toast(isEn ? `Role "${name}" created on Discord!` : `Rôle "${name}" créé sur Discord !`);
                    $('vrole-new-name').value = '';
                    renderDashTabBody();
                } catch (err) { toast(err.message, 'error'); }
            });
            const realMsgsNow = (selectedCh && !selectedCh.isVoice && d.channelMessages?.[selectedCh.id]) || [];
            if (selectedCh && !selectedCh.isVoice && !realMsgsNow.length) {
                if (!window._sgAutoFetchedChs) window._sgAutoFetchedChs = new Set();
                const fetchKey = `${activeGuildId}:${selectedCh.id}`;
                if (!window._sgAutoFetchedChs.has(fetchKey)) {
                    window._sgAutoFetchedChs.add(fetchKey);
                    syncSelectedChannelLive(false);
                }
            }

            body.querySelectorAll('[data-vcat-toggle]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const cid = btn.getAttribute('data-vcat-toggle');
                    if (window._sgCollapsedCats.has(cid)) window._sgCollapsedCats.delete(cid);
                    else window._sgCollapsedCats.add(cid);
                    renderDashTabBody();
                });
            });
            body.querySelectorAll('[data-vch]').forEach(btn => {
                btn.addEventListener('click', () => {
                    virtualSelectedChannelId = btn.getAttribute('data-vch');
                    renderDashTabBody();
                });
            });
            body.querySelectorAll('[data-jump-tab]').forEach(btn => {
                btn.addEventListener('click', () => {
                    switchDashTab(btn.getAttribute('data-jump-tab'));
                });
            });
            return;
        }

        // ------------------------------------------
        // TAB: ÉCONOMIE, BOUTIQUE, CARTE RANG & XP VOCAL STUDIO V4
        // ------------------------------------------
        if (activeTab === 'economy') {
            const eco = d.economy || {
                enabled: true, currencyName: 'ShieldCoins', currencySymbol: '🪙',
                dailyAmount: 250, dailyStreakBonus: 50, workMin: 60, workMax: 180,
                workCooldownMin: 30, msgCoinsMin: 3, msgCoinsMax: 10, voiceCoinsPerMin: 5, shop: []
            };
            const sym = eco.currencySymbol || '🪙';
            const shop = Array.isArray(eco.shop) ? eco.shop : [];
            const levelRewards = c.levelRewards && typeof c.levelRewards === 'object' ? c.levelRewards : {};
            const rewardEntries = Object.entries(levelRewards).sort((a, b) => Number(a[0]) - Number(b[0]));
            const safeRoles = (r.roles || []).filter(ro => !ro.dangerous);
            const roleName = (id) => {
                const found = (r.roles || []).find(x => x.id === id);
                return found ? `@${found.name}` : id;
            };
            const topEco = d.topEconomy || [];
            const topLvl = d.topLevels || [];
            let ecoSub = window._sgEcoSub || 'rank'; // 'rank' | 'currency' | 'shop' | 'admin'
            let rankStyle = c.rankCardStyle || 'sapphire';
            let xpMult = Number(c.xpMultiplier || 1);
            let xpIgnoredChannels = Array.isArray(c.xpIgnoredChannels) ? [...c.xpIgnoredChannels] : [];
            let xpIgnoredRoles = Array.isArray(c.xpIgnoredRoles) ? [...c.xpIgnoredRoles] : [];
            const allChannels = [...(r.textChannels || []), ...(r.voiceChannels || [])];
            const chLabel = (id) => {
                const f = allChannels.find(x => x.id === id);
                return f ? (f.type === 2 ? '🔊 ' : '#') + f.name : id;
            };

            const RANK_STYLES = {
                sapphire: { name: '🌌 Sapphire', bg: 'linear-gradient(135deg,#050914,#0D1730,#140B1C)', a1: '#3B82F6', a2: '#ED4245' },
                crimson:  { name: '🔴 Crimson',  bg: 'linear-gradient(135deg,#140509,#2B0A14,#0E0714)', a1: '#ED4245', a2: '#FF7B7E' },
                gold:     { name: '👑 Gold VIP', bg: 'linear-gradient(135deg,#120E05,#261C08,#0D0B07)', a1: '#F5C443', a2: '#FEF08A' },
                emerald:  { name: '🟢 Emerald',  bg: 'linear-gradient(135deg,#04120C,#0A291C,#061418)', a1: '#10B981', a2: '#34D399' },
                cyber:    { name: '⚡ Cyber',    bg: 'linear-gradient(135deg,#040B16,#0A1E36,#190A2E)', a1: '#06B6D4', a2: '#A855F7' },
                minimal:  { name: '🖤 Minimal',  bg: 'linear-gradient(135deg,#08090C,#12141B,#0A0B0F)', a1: '#CBD5E1', a2: '#64748B' },
                obsidian: { name: '🌑 Obsidian', bg: 'linear-gradient(135deg,#070709,#141418,#0B0B0E)', a1: '#F4F4F5', a2: '#A1A1AA' },
                aurora:   { name: '🌌 Aurora',   bg: 'linear-gradient(135deg,#04101C,#0C283B,#131636)', a1: '#2DD4BF', a2: '#818CF8' },
                sunset:   { name: '🌅 Sunset',   bg: 'linear-gradient(135deg,#1A0810,#361322,#1D120A)', a1: '#FB7185', a2: '#F59E0B' },
                royal:    { name: '💜 Royal',    bg: 'linear-gradient(135deg,#0D061A,#21103F,#150B24)', a1: '#A855F7', a2: '#F5C443' }
            };

            body.innerHTML = `
                <!-- TOP STUDIO TOOLBAR -->
                <div class="tk-toolbar">
                    <div class="tk-seg-tabs" style="margin:0;grid-template-columns:repeat(4,1fr);min-width:460px">
                        <button type="button" class="tk-seg-btn ${ecoSub === 'rank' ? 'active' : ''}" data-eco-sub="rank">🎨 ${isEn ? 'Rank Card & XP' : 'Carte Rang & XP'}</button>
                        <button type="button" class="tk-seg-btn ${ecoSub === 'currency' ? 'active' : ''}" data-eco-sub="currency">💰 ${isEn ? 'Economy' : 'Économie'}</button>
                        <button type="button" class="tk-seg-btn ${ecoSub === 'shop' ? 'active' : ''}" data-eco-sub="shop">🛒 ${isEn ? 'Shop' : 'Boutique'} (${shop.length})</button>
                        <button type="button" class="tk-seg-btn ${ecoSub === 'admin' ? 'active' : ''}" data-eco-sub="admin">🏆 ${isEn ? 'Roles & Top' : 'Rôles & Top'}</button>
                    </div>
                    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                        <span class="badge ${xpMult > 1 ? 'badge-warning' : 'badge-info'}">⚡ XP ×${xpMult}</span>
                        <span class="badge badge-success">${esc(sym)} ${esc(eco.currencyName || 'ShieldCoins')}</span>
                    </div>
                </div>

                <!-- PANE 1: RANK CARD STUDIO + VOICE XP + AFK CHANNEL -->
                <div data-eco-pane="rank" style="${ecoSub === 'rank' ? '' : 'display:none'}">
                    <div class="tk-studio-grid">
                        <div class="card">
                            <div class="card-header">
                                <div>
                                    <h3 class="card-title">🎨 ${isEn ? 'Rank Card Studio, XP Engine & Channels' : 'Studio Carte de Rang, Moteur XP & Salons'}</h3>
                                    <div class="muted small">${isEn ? '1:1 synced with Discord /level rank 1024×340 PNG & real-time level-ups.' : 'Synchronisé 1:1 avec la carte PNG /level rank 1024×340 et les annonces Discord.'}</div>
                                </div>
                                <span class="badge ${c.levelsEnabled !== false ? 'badge-success' : 'badge-danger'}" id="rk-status-pill">${c.levelsEnabled !== false ? 'ON' : 'OFF'}</span>
                            </div>

                            <!-- BLOCK A: VISUAL DESIGN -->
                            <div class="rk-section-box">
                                <div class="rk-section-head">
                                    <span>✨ ${isEn ? '10 HD Rank Card Themes (1-Click)' : '10 Styles de Carte de Rang HD (1 Clic)'}</span>
                                    <span class="badge badge-info">1024×340 PNG</span>
                                </div>
                                <div class="tk-theme-grid" style="margin-bottom:12px">
                                    ${Object.entries(RANK_STYLES).map(([k, st]) => `
                                        <button type="button" class="tk-theme-card ${rankStyle === k ? 'active' : ''}" data-rk-style="${k}" style="${rankStyle === k ? `border-color:${st.a1};box-shadow:0 0 18px ${st.a1}33` : ''}">
                                            <div class="tk-theme-swatch" style="background:linear-gradient(90deg,${st.a1},${st.a2})"></div>
                                            <span class="tk-theme-name">${st.name}</span>
                                        </button>
                                    `).join('')}
                                </div>

                                <div class="two-col" style="gap:10px;margin-bottom:10px">
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">🌈 ${isEn ? 'Custom Accent Color' : 'Couleur d\'Accent Custom'}</label>
                                        <div class="rk-color-pill">
                                            <input type="color" id="rk-accent" value="${esc(c.rankCardAccent || RANK_STYLES[rankStyle]?.a1 || '#3B82F6')}">
                                            <input type="text" id="rk-accent-hex" class="rk-color-hex" maxlength="7" value="${esc(c.rankCardAccent || RANK_STYLES[rankStyle]?.a1 || '#3B82F6')}">
                                            <button type="button" class="btn btn-ghost btn-sm" id="rk-accent-reset" style="margin-left:auto;padding:2px 7px;font-size:0.7rem" title="Reset">↺</button>
                                        </div>
                                    </div>
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">⚡ ${isEn ? 'XP Event Multiplier' : 'Multiplicateur XP (Event)'}</label>
                                        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:5px;height:40px">
                                            ${[1, 1.5, 2, 3].map(mv => `<button type="button" class="pill ${xpMult === mv ? 'active' : ''}" data-xp-mult="${mv}" style="padding:6px 4px;justify-content:center;font-size:0.76rem;font-weight:800">×${mv}</button>`).join('')}
                                        </div>
                                    </div>
                                </div>

                                <div class="form-group" style="margin:0">
                                    <label class="form-label">🖼️ ${isEn ? 'Custom HD Background Image (URL)' : 'Image de Fond HD Personnalisée (URL)'}</label>
                                    <div style="display:flex;gap:6px">
                                        <input type="url" id="rk-bg" class="input" value="${esc(c.rankCardBg || '')}" placeholder="${isEn ? 'https://... (leave empty for theme gradient)' : 'https://... (vide = dégradé du thème)'}">
                                        <button type="button" class="btn btn-secondary btn-sm" id="rk-bg-clear" title="${isEn ? 'Clear background' : 'Retirer le fond'}">✕</button>
                                    </div>
                                </div>
                            </div>

                            <!-- BLOCK B: XP ENGINE (TEXT, VOICE, COOLDOWN, BOOSTERS) -->
                            <div class="rk-section-box">
                                <div class="rk-section-head">
                                    <span>⚙️ ${isEn ? 'Text & Voice XP Engine' : 'Moteur XP Texte, Vocal & Boosters'}</span>
                                    <span class="muted small">${isEn ? 'Anti-spam & Anti-farm' : 'Anti-spam & Anti-farm'}</span>
                                </div>
                                <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px">
                                    <label class="toggle-row" style="margin:0"><span style="font-weight:700;font-size:0.8rem">🏆 ${isEn ? 'XP System Active' : 'XP Actif'}</span><input type="checkbox" id="lvl-enabled" ${c.levelsEnabled !== false ? 'checked' : ''}></label>
                                    <label class="toggle-row" style="margin:0"><span style="font-weight:700;font-size:0.8rem">🎙️ ${isEn ? 'Voice XP' : 'XP Vocal'}</span><input type="checkbox" id="lvl-voice-enabled" ${c.voiceXpEnabled !== false ? 'checked' : ''}></label>
                                    <label class="toggle-row" style="margin:0"><span style="font-weight:700;font-size:0.8rem">👤 ${isEn ? 'Solo Voice XP' : 'XP Vocal Solo'}</span><input type="checkbox" id="lvl-voice-solo" ${c.voiceSoloXp === true ? 'checked' : ''}></label>
                                    <label class="toggle-row" style="margin:0"><span style="font-weight:700;font-size:0.8rem">✉️ ${isEn ? 'DM on Level-Up' : 'MP au Level-Up'}</span><input type="checkbox" id="lvl-dm" ${c.levelUpDm === true ? 'checked' : ''}></label>
                                </div>
                                <div class="form-grid" style="grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:8px">
                                    <div class="form-group" style="margin:0"><label>🎙️ XP/min</label><input type="number" class="input" id="lvl-voice-rate" min="1" max="200" value="${c.voiceXpPerMin || 12}"></div>
                                    <div class="form-group" style="margin:0"><label>💬 Msg Min</label><input type="number" class="input" id="lvl-msg-min" min="1" max="200" value="${c.msgXpMin || 15}"></div>
                                    <div class="form-group" style="margin:0"><label>💬 Msg Max</label><input type="number" class="input" id="lvl-msg-max" min="1" max="500" value="${c.msgXpMax || 25}"></div>
                                </div>
                                <div class="form-grid" style="grid-template-columns:1fr 1fr;gap:8px">
                                    <div class="form-group" style="margin:0">
                                        <label>⏱️ ${isEn ? 'XP Cooldown (sec)' : 'Cooldown XP (sec)'}</label>
                                        <select class="select" id="lvl-cooldown">
                                            <option value="15" ${Number(c.xpCooldownSec) === 15 ? 'selected' : ''}>15s (${isEn ? 'Fast' : 'Rapide'})</option>
                                            <option value="30" ${Number(c.xpCooldownSec) === 30 ? 'selected' : ''}>30s (${isEn ? 'Active' : 'Actif'})</option>
                                            <option value="60" ${!c.xpCooldownSec || Number(c.xpCooldownSec) === 60 ? 'selected' : ''}>60s (${isEn ? 'Balanced' : 'Équilibré'})</option>
                                            <option value="120" ${Number(c.xpCooldownSec) === 120 ? 'selected' : ''}>120s (${isEn ? 'Strict' : 'Strict'})</option>
                                        </select>
                                    </div>
                                    <div class="form-group" style="margin:0">
                                        <label>💎 ${isEn ? 'Server Booster Bonus' : 'Bonus Server Boosters'}</label>
                                        <select class="select" id="lvl-booster-bonus">
                                            <option value="0" ${Number(c.boosterXpBonus) === 0 ? 'selected' : ''}>0% (${isEn ? 'Disabled' : 'Désactivé'})</option>
                                            <option value="25" ${c.boosterXpBonus === undefined || Number(c.boosterXpBonus) === 25 ? 'selected' : ''}>+25% XP</option>
                                            <option value="50" ${Number(c.boosterXpBonus) === 50 ? 'selected' : ''}>+50% XP</option>
                                            <option value="100" ${Number(c.boosterXpBonus) === 100 ? 'selected' : ''}>+100% XP (×2)</option>
                                        </select>
                                    </div>
                                </div>
                            </div>

                            <!-- BLOCK C: CHANNELS (LEVEL-UP & AFK VOICE) -->
                            <div class="rk-section-box">
                                <div class="rk-section-head">
                                    <span>📢 ${isEn ? 'Level-Up Announcements & AFK Channel' : 'Salons d\'Annonces Level-Up & Vocal AFK'}</span>
                                </div>
                                <div class="form-group" style="margin-bottom:8px">
                                    <label>🎉 ${isEn ? 'Level-Up Announcement Channel' : 'Salon d\'Annonce Level-Up'}</label>
                                    <select class="select" id="lvl-ch">${chOptions(r.textChannels, c.levelChannel, isEn ? '— Current message channel (auto-delete 15s) —' : '— Salon du message (auto-suppression 15s) —')}</select>
                                </div>
                                <div class="form-group" style="margin-bottom:10px">
                                    <label>💬 ${isEn ? 'Custom Level-Up Message' : 'Message Personnalisé Level-Up'}</label>
                                    <input class="input" id="lvl-msg" maxlength="250" placeholder="Bravo {user} ! Tu viens d'atteindre le Niveau {level} 🏆" value="${esc(c.levelUpMessage || '')}">
                                    <div class="rk-var-chips">
                                        <button type="button" class="rk-var-chip" data-lvl-var="{user}">+ {user}</button>
                                        <button type="button" class="rk-var-chip" data-lvl-var="{level}">+ {level}</button>
                                        <button type="button" class="rk-var-chip" data-lvl-var="{xp}">+ {xp}</button>
                                        <button type="button" class="rk-var-chip" data-lvl-var="{server}">+ {server}</button>
                                    </div>
                                </div>
                                <div class="form-group" style="margin-bottom:8px">
                                    <label>💤 ${isEn ? 'AFK Voice Channel (Excluded from XP & Coins)' : 'Salon Vocal AFK (Exclu de l\'XP & Coins)'}</label>
                                    <select class="select" id="lvl-afk-ch">${chOptions(r.voiceChannels, c.afkVoiceChannelId, isEn ? '— No AFK channel —' : '— Aucun salon AFK —')}</select>
                                </div>
                                <div class="form-grid" style="grid-template-columns:1.5fr 1fr;gap:8px;align-items:center">
                                    <label style="display:flex;align-items:center;gap:7px;font-size:0.78rem;cursor:pointer">
                                        <input type="checkbox" id="lvl-sync-discord-afk" checked>
                                        <span>${isEn ? 'Sync Discord official AFK' : 'Synchro salon AFK Discord'}</span>
                                    </label>
                                    <select class="select" id="lvl-afk-timeout">
                                        <option value="60" ${c.discordAfkTimeout === 60 ? 'selected' : ''}>⏱️ 1 min</option>
                                        <option value="300" ${!c.discordAfkTimeout || c.discordAfkTimeout === 300 ? 'selected' : ''}>⏱️ 5 min</option>
                                        <option value="900" ${c.discordAfkTimeout === 900 ? 'selected' : ''}>⏱️ 15 min</option>
                                        <option value="1800" ${c.discordAfkTimeout === 1800 ? 'selected' : ''}>⏱️ 30 min</option>
                                        <option value="3600" ${c.discordAfkTimeout === 3600 ? 'selected' : ''}>⏱️ 1 ${isEn ? 'hour' : 'heure'}</option>
                                    </select>
                                </div>
                            </div>

                            <!-- BLOCK D: ANTI-FARM EXCLUSIONS (NO-XP CHANNELS & ROLES) -->
                            <div class="rk-section-box">
                                <div class="rk-section-head">
                                    <span>🚫 ${isEn ? 'No-XP Channels & Roles (Anti-Farm)' : 'Salons & Rôles sans XP (Anti-Farm)'}</span>
                                </div>
                                <div class="two-col" style="gap:8px">
                                    <div>
                                        <div style="display:flex;gap:5px">
                                            <select class="select" id="rk-excl-ch-sel" style="font-size:0.78rem">${chOptions(allChannels, null, isEn ? '+ Exclude channel...' : '+ Exclure un salon...')}</select>
                                            <button type="button" class="btn btn-secondary btn-sm" id="btn-rk-add-excl-ch">➕</button>
                                        </div>
                                        <div class="rk-excl-tags" id="rk-excl-ch-list"></div>
                                    </div>
                                    <div>
                                        <div style="display:flex;gap:5px">
                                            <select class="select" id="rk-excl-role-sel" style="font-size:0.78rem">${roleOptions(r.roles || [], null, isEn ? '+ Exclude role...' : '+ Exclure un rôle...')}</select>
                                            <button type="button" class="btn btn-secondary btn-sm" id="btn-rk-add-excl-role">➕</button>
                                        </div>
                                        <div class="rk-excl-tags" id="rk-excl-role-list"></div>
                                    </div>
                                </div>
                            </div>

                            <button class="btn btn-primary btn-full" id="btn-save-levels">💾 ${isEn ? 'Save Rank Card, XP & Channels' : 'Enregistrer Carte Rang, XP & Salons'}</button>
                        </div>

                        <!-- IMMERSIVE LIVE DISCORD + PNG RANK CARD SIMULATOR -->
                        <div class="card tk-preview-sticky">
                            <div class="card-header" style="flex-wrap:wrap;gap:8px">
                                <div>
                                    <h3 class="card-title">👁️ ${isEn ? 'Live Discord & /level rank Simulator' : 'Simulateur Discord & /level rank HD'}</h3>
                                    <div class="muted small">${isEn ? 'Real-time 1:1 preview of announcements + 1024×340 PNG card.' : 'Aperçu réaliste en direct de l\'annonce + carte PNG 1024×340.'}</div>
                                </div>
                                <button type="button" class="btn btn-secondary btn-sm" id="btn-rk-test-discord">🧪 ${isEn ? 'Test on Discord' : 'Tester sur Discord'}</button>
                            </div>

                            <div class="rk-discord-stage">
                                <div class="rk-discord-bar">
                                    <span id="rk-sim-channel-name" style="font-weight:700;color:#F2F3F5"># ${esc((r.textChannels || []).find(x => x.id === c.levelChannel)?.name || 'niveaux-general')}</span>
                                    <span style="font-size:0.7rem;color:#23A55A;font-weight:700">● ${isEn ? 'LIVE SYNC' : 'SYNCHRO LIVE'}</span>
                                </div>
                                <div class="rk-discord-body">
                                    <img src="assets/logo.png" class="rk-discord-bot-av" alt="ShieldGuard">
                                    <div style="flex:1;min-width:0">
                                        <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px">
                                            <strong style="color:#fff;font-size:0.86rem">ShieldGuard</strong>
                                            <span style="background:#5865F2;color:#fff;font-size:0.62rem;font-weight:800;padding:1px 5px;border-radius:4px">APP</span>
                                            <span style="color:#949BA4;font-size:0.68rem">${isEn ? 'Today at 14:20' : 'Aujourd\'hui à 14:20'}</span>
                                        </div>

                                        <!-- Realistic Level-Up Embed Preview -->
                                        <div class="rk-discord-embed" id="rk-sim-embed">
                                            <div style="font-weight:800;color:#fff;margin-bottom:4px;font-size:0.8rem">🎉 ${isEn ? 'LEVEL UP! • 💬 Chat XP' : 'NIVEAU SUPÉRIEUR ! • 💬 Chat XP'}</div>
                                            <div id="rk-sim-msg" style="line-height:1.45;color:#DBDEE1"></div>
                                        </div>

                                        <!-- Realistic 1024x340 HD PNG Card Preview -->
                                        <div id="rk-live-preview" class="rk-png-canvas">
                                            <div class="rk-png-glow" id="rk-prev-glow"></div>
                                            <div class="rk-png-glass">
                                                <div style="position:relative;flex-shrink:0">
                                                    <img src="${esc(session.user.avatar)}" id="rk-prev-av" style="width:72px;height:72px;border-radius:50%;object-fit:cover;border:3px solid #3B82F6;box-shadow:0 0 20px rgba(59,130,246,0.45)">
                                                    <span style="position:absolute;right:2px;bottom:2px;width:14px;height:14px;border-radius:50%;background:#23A55A;border:2.5px solid #090E1C"></span>
                                                </div>
                                                <div style="flex:1;min-width:0">
                                                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
                                                        <div style="min-width:0">
                                                            <div style="font-weight:900;font-size:1.05rem;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(session.user.globalName || session.user.username)}</div>
                                                            <div style="font-size:0.66rem;color:#94A3B8;text-transform:uppercase;letter-spacing:0.06em">${esc(d.guild.name)}</div>
                                                        </div>
                                                        <div style="display:flex;gap:6px;flex-shrink:0">
                                                            <span style="padding:4px 9px;border-radius:8px;background:rgba(253,224,71,0.1);border:1px solid #FDE047;color:#FDE047;font-weight:800;font-size:0.74rem">#1</span>
                                                            <span id="rk-prev-lvl" style="padding:4px 10px;border-radius:8px;background:#3B82F6;color:#fff;font-weight:800;font-size:0.74rem">LVL 12</span>
                                                        </div>
                                                    </div>
                                                    <div style="display:flex;justify-content:space-between;font-size:0.72rem;color:#CBD5E1;margin-bottom:4px">
                                                        <span id="rk-prev-pct"><strong>68%</strong></span>
                                                        <span id="rk-prev-xp" class="mono">960 / 1,420 XP</span>
                                                    </div>
                                                    <div style="height:11px;border-radius:999px;background:rgba(255,255,255,0.1);overflow:hidden;margin-bottom:10px;box-shadow:inset 0 1px 3px rgba(0,0,0,0.6)">
                                                        <div id="rk-prev-bar" class="rk-png-bar-fill" style="width:68%;background:linear-gradient(90deg,#3B82F6,#ED4245)"></div>
                                                    </div>
                                                    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;font-size:0.68rem">
                                                        <div class="rk-stat-tile"><div style="color:#7E90B2;font-size:0.56rem;font-weight:700">MESSAGES</div><strong style="color:#93C5FD">342</strong></div>
                                                        <div class="rk-stat-tile"><div style="color:#7E90B2;font-size:0.56rem;font-weight:700">${isEn ? 'VOICE' : 'VOCAL'}</div><strong style="color:#6EE7B7">185m</strong></div>
                                                        <div class="rk-stat-tile"><div style="color:#7E90B2;font-size:0.56rem;font-weight:700">TOTAL XP</div><strong style="color:#C4B5FD">8,920</strong></div>
                                                        <div class="rk-stat-tile"><div style="color:#7E90B2;font-size:0.56rem;font-weight:700">${isEn ? 'BANK' : 'BANQUE'}</div><strong style="color:#FDE047">2,450</strong></div>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <!-- Interactive Simulator Sliders -->
                            <div class="rk-sim-controls">
                                <div>
                                    <div style="display:flex;justify-content:space-between;font-size:0.72rem;margin-bottom:4px">
                                        <span class="muted">🎚️ ${isEn ? 'Simulated Level' : 'Niveau Simulé'}</span>
                                        <strong id="rk-sim-lvl-val">LVL 12</strong>
                                    </div>
                                    <input type="range" id="rk-sim-lvl" min="1" max="100" value="12" style="width:100%;accent-color:#38BDF8">
                                </div>
                                <div>
                                    <div style="display:flex;justify-content:space-between;font-size:0.72rem;margin-bottom:4px">
                                        <span class="muted">📊 ${isEn ? 'Progress Bar %' : 'Barre XP %'}</span>
                                        <strong id="rk-sim-pct-val">68%</strong>
                                    </div>
                                    <input type="range" id="rk-sim-pct" min="5" max="99" value="68" style="width:100%;accent-color:#38BDF8">
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- PANE 2: ECONOMY & CURRENCY -->
                <div data-eco-pane="currency" style="${ecoSub === 'currency' ? '' : 'display:none'}">
                    <div class="card">
                        <div class="card-header">
                            <div>
                                <h3 class="card-title">💰 ${isEn ? 'Economy & Custom Currency' : 'Économie & Devise Personnalisée'}</h3>
                                <div class="muted small">${isEn ? 'Pick a 1-click currency theme or set your own rewards.' : 'Choisissez un preset en 1 clic ou réglez chaque récompense.'}</div>
                            </div>
                            <span class="badge ${eco.enabled ? 'badge-success' : 'badge-danger'}">${eco.enabled ? 'ON' : 'OFF'}</span>
                        </div>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px">
                            <button type="button" class="pill" data-cur-preset="ShieldCoins|🪙">🪙 ShieldCoins</button>
                            <button type="button" class="pill" data-cur-preset="Gems|💎">💎 Gems</button>
                            <button type="button" class="pill" data-cur-preset="Dollars|💵">💵 Dollars</button>
                            <button type="button" class="pill" data-cur-preset="Sparks|⚡">⚡ Sparks</button>
                        </div>
                        <label class="toggle-row" style="margin-bottom:14px">
                            <span><strong>${isEn ? 'Enable Economy System' : 'Activer le système d\'Économie'}</strong></span>
                            <input type="checkbox" id="eco-enabled" ${eco.enabled ? 'checked' : ''}>
                        </label>
                        <div class="form-grid" style="grid-template-columns:2fr 1fr;gap:10px;margin-bottom:10px">
                            <div class="form-group"><label>${isEn ? 'Currency Name' : 'Nom de la monnaie'}</label><input class="input" id="eco-cur-name" maxlength="24" value="${esc(eco.currencyName || 'ShieldCoins')}"></div>
                            <div class="form-group"><label>${isEn ? 'Symbol' : 'Symbole'}</label><input class="input" id="eco-cur-sym" maxlength="6" value="${esc(sym)}"></div>
                        </div>
                        <div class="form-grid" style="grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:12px">
                            <div class="form-group"><label>🎁 Daily</label><input type="number" class="input" id="eco-daily" min="10" max="100000" value="${eco.dailyAmount || 250}"></div>
                            <div class="form-group"><label>🔥 Bonus Série</label><input type="number" class="input" id="eco-streak" min="0" max="25000" value="${eco.dailyStreakBonus ?? 50}"></div>
                            <div class="form-group"><label>💼 Work Min</label><input type="number" class="input" id="eco-work-min" min="1" max="50000" value="${eco.workMin || 60}"></div>
                            <div class="form-group"><label>💼 Work Max</label><input type="number" class="input" id="eco-work-max" min="1" max="100000" value="${eco.workMax || 180}"></div>
                            <div class="form-group"><label>⏱️ CD Work (m)</label><input type="number" class="input" id="eco-work-cd" min="1" max="1440" value="${eco.workCooldownMin || 30}"></div>
                            <div class="form-group"><label>🎙️ Vocal / min</label><input type="number" class="input" id="eco-voice-coins" min="0" max="500" value="${eco.voiceCoinsPerMin ?? 5}"></div>
                            <div class="form-group"><label>💬 Msg Min</label><input type="number" class="input" id="eco-msg-min" min="0" max="500" value="${eco.msgCoinsMin ?? 3}"></div>
                            <div class="form-group"><label>💬 Msg Max</label><input type="number" class="input" id="eco-msg-max" min="0" max="1000" value="${eco.msgCoinsMax ?? 10}"></div>
                        </div>
                        <button class="btn btn-primary btn-full" id="btn-save-eco">💾 ${isEn ? 'Save Economy Settings' : 'Enregistrer l\'Économie'}</button>
                    </div>
                </div>

                <!-- PANE 3: CUSTOM ROLE SHOP -->
                <div data-eco-pane="shop" style="${ecoSub === 'shop' ? '' : 'display:none'}">
                    <div class="card">
                        <div class="card-header" style="flex-wrap:wrap;gap:10px">
                            <div>
                                <h3 class="card-title">🛒 ${isEn ? 'Custom Role & Item Shop' : 'Boutique Custom de Rôles & Articles'}</h3>
                                <div class="muted small">${isEn ? 'Members buy items via /shop buy. Dangerous roles are auto-blocked.' : 'Les membres achètent via /shop buy. Les rôles dangereux sont bloqués.'}</div>
                            </div>
                            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
                                <button type="button" class="btn btn-secondary btn-sm" id="btn-shop-starter">✨ + Pack Starter (4)</button>
                                <select class="select" id="shop-pub-ch" style="width:170px;padding:5px 28px 5px 9px;font-size:0.78rem">${chOptions(r.textChannels, null, '📢 Salon Discord...')}</select>
                                <button type="button" class="btn btn-primary btn-sm" id="btn-shop-publish">🚀 Publier</button>
                            </div>
                        </div>
                        <div class="form-grid" style="grid-template-columns:68px 1.5fr 1fr 1.4fr 100px;gap:8px;margin-bottom:8px">
                            <input class="input" id="shop-emoji" maxlength="6" placeholder="👑" value="👑">
                            <input class="input" id="shop-name" maxlength="48" placeholder="${isEn ? 'Item name (e.g. VIP Role)' : 'Nom (ex: Rôle VIP)'}">
                            <input type="number" class="input" id="shop-price" min="1" placeholder="Prix" value="500">
                            <select class="select" id="shop-role">${roleOptions(safeRoles, null, isEn ? '— Role (optional) —' : '— Rôle (optionnel) —')}</select>
                            <input type="number" class="input" id="shop-stock" min="-1" placeholder="Stock ∞">
                        </div>
                        <div style="display:flex;gap:8px;margin-bottom:14px">
                            <input class="input" id="shop-desc" maxlength="140" placeholder="${isEn ? 'Short description...' : 'Description courte...'}">
                            <button class="btn btn-primary btn-sm" id="btn-shop-add" style="white-space:nowrap">➕ ${isEn ? 'Add Item' : 'Ajouter'}</button>
                        </div>
                        ${shop.length ? `<div class="item-list">${shop.map(it => `
                            <div class="item-row">
                                <div>
                                    <strong>${esc(it.emoji || '🎁')} ${esc(it.name)}</strong>
                                    <span class="badge badge-warning" style="margin-left:6px">${Number(it.price || 0).toLocaleString()} ${esc(sym)}</span>
                                    ${it.roleId ? `<span class="badge badge-info" style="margin-left:4px">🎭 ${esc(roleName(it.roleId))}</span>` : ''}
                                    ${it.stock >= 0 ? `<span class="muted small" style="margin-left:6px">📦 ${it.stock}</span>` : ''}
                                    ${it.description ? `<div class="muted small">${esc(it.description)}</div>` : ''}
                                </div>
                                <button class="btn btn-danger btn-sm" data-shop-del="${esc(it.id)}">🗑️</button>
                            </div>
                        `).join('')}</div>` : `<p class="muted small">${isEn ? 'No items in the shop yet. Click "+ Pack Starter (4)" or add your own!' : 'Boutique vide. Cliquez "+ Pack Starter (4)" ou ajoutez vos propres rôles !'}</p>`}
                    </div>
                </div>

                <!-- PANE 4: LEVEL ROLES, QUICK ADMIN & LEADERBOARDS -->
                <div data-eco-pane="admin" style="${ecoSub === 'admin' ? '' : 'display:none'}">
                    <div class="two-col">
                        <div class="card">
                            <div class="card-header"><h3 class="card-title">🎁 ${isEn ? 'Level Role Rewards' : 'Rôles Récompenses par Niveau'}</h3><span class="badge badge-success">${rewardEntries.length}</span></div>
                            <div style="display:flex;gap:8px;margin-bottom:12px">
                                <input type="number" class="input" id="lvl-rew-num" min="1" max="200" style="width:92px" placeholder="Niv." value="5">
                                <select class="select" id="lvl-rew-role">${roleOptions(safeRoles, null, isEn ? 'Choose a safe role...' : 'Choisir un rôle...')}</select>
                                <button class="btn btn-primary btn-sm" id="btn-lvl-rew-add">➕</button>
                            </div>
                            ${rewardEntries.length ? `<div class="item-list" style="margin-bottom:16px">${rewardEntries.map(([lvl, rId]) => `
                                <div class="item-row">
                                    <span>🏆 <strong>${isEn ? 'Level' : 'Niveau'} ${esc(lvl)}</strong> → <span class="badge badge-info">${esc(roleName(rId))}</span></span>
                                    <button class="btn btn-danger btn-sm" data-lvl-rew-del="${esc(lvl)}">🗑️</button>
                                </div>
                            `).join('')}</div>` : `<p class="muted small" style="margin-bottom:16px">${isEn ? 'No level role rewards yet.' : 'Aucun rôle de niveau configuré.'}</p>`}

                            <div style="border-top:1px solid rgba(255,255,255,0.08);padding-top:14px">
                                <strong style="font-size:0.86rem">⚡ ${isEn ? 'Quick Member Adjustment' : 'Ajuster un Membre en Direct'}</strong>
                                <div class="form-grid" style="grid-template-columns:1.5fr 1fr;gap:8px;margin:10px 0 8px">
                                    <select class="select" id="eco-adm-member">
                                        <option value="">${isEn ? '— Select Member —' : '— Choisir un membre —'}</option>
                                        ${(d.members || []).filter(m => !m.bot).map(m => `<option value="${esc(m.id)}">${esc(m.globalName)} (Niv.${m.level || 0} • ${(m.balance || 0).toLocaleString()} ${esc(sym)})</option>`).join('')}
                                    </select>
                                    <input type="number" class="input" id="eco-adm-val" placeholder="Montant / Niv." value="500">
                                </div>
                                <div style="display:flex;gap:6px;flex-wrap:wrap">
                                    <button class="btn btn-secondary btn-sm" id="btn-eco-give">➕ ${esc(sym)} Give</button>
                                    <button class="btn btn-secondary btn-sm" id="btn-eco-set">🎯 Set ${esc(sym)}</button>
                                    <button class="btn btn-secondary btn-sm" id="btn-lvl-set">🏆 Set Niveau</button>
                                    <button class="btn btn-danger btn-sm" id="btn-lvl-reset">🧹 Reset XP</button>
                                </div>
                            </div>
                        </div>

                        <div style="display:flex;flex-direction:column;gap:16px">
                            <div class="card">
                                <div class="card-header"><h3 class="card-title">${esc(sym)} ${isEn ? 'Top Richest Members' : 'Classement Richesse Live'}</h3></div>
                                ${topEco.length ? `<div class="item-list">${topEco.map((e, i) => `
                                    <div class="item-row">
                                        <span><strong>#${i + 1}</strong> ${esc(e.username || e.userId)}</span>
                                        <span class="mono"><strong>${Number(e.netWorth || 0).toLocaleString()}</strong> ${esc(sym)}</span>
                                    </div>
                                `).join('')}</div>` : `<p class="muted small">${isEn ? 'No balances yet.' : 'Aucun solde encore.'}</p>`}
                            </div>
                            <div class="card">
                                <div class="card-header"><h3 class="card-title">🏆 ${isEn ? 'Top XP & Voice Levels' : 'Classement Niveaux & Temps Vocal'}</h3></div>
                                ${topLvl.length ? `<div class="item-list">${topLvl.map((e, i) => `
                                    <div class="item-row">
                                        <span><strong>#${i + 1}</strong> ${esc(e.username || e.userId)}</span>
                                        <span class="mono"><strong>Niv. ${e.level || 0}</strong> • ${(e.totalXp || 0).toLocaleString()} XP • 🎙️ ${e.voiceMinutes || 0}m</span>
                                    </div>
                                `).join('')}</div>` : `<p class="muted small">${isEn ? 'No XP activity yet.' : 'Aucune activité XP encore.'}</p>`}
                            </div>
                        </div>
                    </div>
                </div>
            `;

            const paintRankPreview = () => {
                const st = RANK_STYLES[rankStyle] || RANK_STYLES.sapphire;
                const acc = $('rk-accent')?.value || st.a1;
                const bgUrl = ($('rk-bg')?.value || '').trim();
                const simLvl = Number($('rk-sim-lvl')?.value || 12);
                const simPct = Number($('rk-sim-pct')?.value || 68);
                const needed = 5 * (simLvl * simLvl) + 50 * simLvl + 100;
                const curXp = Math.round((needed * simPct) / 100);

                if ($('rk-accent-hex') && document.activeElement !== $('rk-accent-hex')) $('rk-accent-hex').value = acc.toUpperCase();
                if ($('rk-sim-lvl-val')) $('rk-sim-lvl-val').textContent = 'LVL ' + simLvl;
                if ($('rk-sim-pct-val')) $('rk-sim-pct-val').textContent = simPct + '%';

                const holder = $('rk-live-preview');
                if (holder) {
                    holder.style.background = bgUrl && /^https?:\/\//i.test(bgUrl) ? `url("${bgUrl.replace(/"/g, '')}") center/cover` : st.bg;
                    holder.style.borderColor = acc;
                }
                if ($('rk-prev-glow')) $('rk-prev-glow').style.background = `radial-gradient(circle at 20% 25%, ${acc}, transparent 55%), radial-gradient(circle at 85% 80%, ${st.a2}, transparent 55%)`;
                if ($('rk-prev-av')) {
                    $('rk-prev-av').style.borderColor = acc;
                    $('rk-prev-av').style.boxShadow = `0 0 22px ${acc}66`;
                }
                if ($('rk-prev-lvl')) {
                    $('rk-prev-lvl').textContent = 'LVL ' + simLvl;
                    $('rk-prev-lvl').style.background = `linear-gradient(90deg,${acc},${st.a2})`;
                    $('rk-prev-lvl').style.color = (rankStyle === 'gold' || rankStyle === 'minimal' || rankStyle === 'obsidian') ? '#090C14' : '#fff';
                }
                if ($('rk-prev-bar')) {
                    $('rk-prev-bar').style.width = simPct + '%';
                    $('rk-prev-bar').style.background = `linear-gradient(90deg,${acc},${st.a2})`;
                }
                if ($('rk-prev-pct')) $('rk-prev-pct').innerHTML = `<strong>${simPct}%</strong>`;
                if ($('rk-prev-xp')) $('rk-prev-xp').textContent = `${curXp.toLocaleString()} / ${needed.toLocaleString()} XP`;

                const rawMsg = ($('lvl-msg')?.value || '').trim() || (isEn
                    ? 'Congratulations {user}! You just reached **Level {level}**! 🏆'
                    : 'Félicitations {user} ! Tu viens d\'atteindre le **Niveau {level}** ! 🏆');
                const renderedMsg = esc(rawMsg)
                    .replace(/\{user\}/gi, `<span style="background:rgba(88,101,242,0.28);color:#C9CDFB;padding:0 4px;border-radius:4px;font-weight:600">@${esc(session.user.globalName || session.user.username)}</span>`)
                    .replace(/\{level\}/gi, `<strong>${simLvl}</strong>`)
                    .replace(/\{xp\}/gi, '8,920')
                    .replace(/\{server\}/gi, esc(d.guild.name))
                    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
                if ($('rk-sim-msg')) $('rk-sim-msg').innerHTML = renderedMsg;
                if ($('rk-sim-embed')) $('rk-sim-embed').style.borderLeftColor = acc;

                const selChId = $('lvl-ch')?.value;
                const selChObj = (r.textChannels || []).find(x => x.id === selChId);
                if ($('rk-sim-channel-name')) $('rk-sim-channel-name').textContent = '# ' + (selChObj ? selChObj.name : (isEn ? 'current-channel' : 'salon-du-message'));
                if ($('rk-status-pill')) {
                    const on = $('lvl-enabled')?.checked;
                    $('rk-status-pill').textContent = on ? 'ON' : 'OFF';
                    $('rk-status-pill').className = 'badge ' + (on ? 'badge-success' : 'badge-danger');
                }
            };

            const renderExclTags = () => {
                const chBox = $('rk-excl-ch-list');
                if (chBox) {
                    chBox.innerHTML = xpIgnoredChannels.length
                        ? xpIgnoredChannels.map(id => `<span class="rk-excl-tag">${esc(chLabel(id))} <button type="button" data-rm-excl-ch="${esc(id)}">×</button></span>`).join('')
                        : `<span class="muted small">${isEn ? 'No excluded channel' : 'Aucun salon exclu'}</span>`;
                    chBox.querySelectorAll('[data-rm-excl-ch]').forEach(b => b.addEventListener('click', () => {
                        xpIgnoredChannels = xpIgnoredChannels.filter(x => x !== b.getAttribute('data-rm-excl-ch'));
                        renderExclTags();
                    }));
                }
                const roleBox = $('rk-excl-role-list');
                if (roleBox) {
                    roleBox.innerHTML = xpIgnoredRoles.length
                        ? xpIgnoredRoles.map(id => `<span class="rk-excl-tag">${esc(roleName(id))} <button type="button" data-rm-excl-role="${esc(id)}">×</button></span>`).join('')
                        : `<span class="muted small">${isEn ? 'No excluded role' : 'Aucun rôle exclu'}</span>`;
                    roleBox.querySelectorAll('[data-rm-excl-role]').forEach(b => b.addEventListener('click', () => {
                        xpIgnoredRoles = xpIgnoredRoles.filter(x => x !== b.getAttribute('data-rm-excl-role'));
                        renderExclTags();
                    }));
                }
            };

            paintRankPreview();
            renderExclTags();

            body.querySelectorAll('[data-eco-sub]').forEach(btn => {
                btn.addEventListener('click', () => {
                    ecoSub = btn.getAttribute('data-eco-sub');
                    window._sgEcoSub = ecoSub;
                    body.querySelectorAll('[data-eco-sub]').forEach(b => b.classList.toggle('active', b === btn));
                    body.querySelectorAll('[data-eco-pane]').forEach(p => { p.style.display = p.getAttribute('data-eco-pane') === ecoSub ? '' : 'none'; });
                });
            });
            body.querySelectorAll('[data-rk-style]').forEach(btn => {
                btn.addEventListener('click', () => {
                    rankStyle = btn.getAttribute('data-rk-style');
                    const st = RANK_STYLES[rankStyle];
                    if (st && $('rk-accent')) $('rk-accent').value = st.a1;
                    body.querySelectorAll('[data-rk-style]').forEach(b => {
                        const on = b === btn;
                        b.classList.toggle('active', on);
                        b.style.borderColor = on ? st.a1 : '';
                        b.style.boxShadow = on ? `0 0 18px ${st.a1}33` : '';
                    });
                    paintRankPreview();
                });
            });
            $('rk-accent')?.addEventListener('input', paintRankPreview);
            $('rk-accent-hex')?.addEventListener('input', (e) => {
                const v = e.target.value.trim();
                if (/^#[0-9A-Fa-f]{6}$/.test(v) && $('rk-accent')) {
                    $('rk-accent').value = v;
                    paintRankPreview();
                }
            });
            $('rk-accent-reset')?.addEventListener('click', () => {
                const st = RANK_STYLES[rankStyle] || RANK_STYLES.sapphire;
                if ($('rk-accent')) $('rk-accent').value = st.a1;
                paintRankPreview();
            });
            $('rk-bg')?.addEventListener('input', paintRankPreview);
            $('rk-bg-clear')?.addEventListener('click', () => { if ($('rk-bg')) $('rk-bg').value = ''; paintRankPreview(); });
            $('rk-sim-lvl')?.addEventListener('input', paintRankPreview);
            $('rk-sim-pct')?.addEventListener('input', paintRankPreview);
            $('lvl-msg')?.addEventListener('input', paintRankPreview);
            $('lvl-ch')?.addEventListener('change', paintRankPreview);
            $('lvl-enabled')?.addEventListener('change', paintRankPreview);

            body.querySelectorAll('[data-lvl-var]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const inp = $('lvl-msg');
                    if (!inp) return;
                    const v = btn.getAttribute('data-lvl-var');
                    inp.value = (inp.value ? inp.value + ' ' : '') + v;
                    inp.focus();
                    paintRankPreview();
                });
            });
            $('btn-rk-add-excl-ch')?.addEventListener('click', () => {
                const id = $('rk-excl-ch-sel')?.value;
                if (id && !xpIgnoredChannels.includes(id)) { xpIgnoredChannels.push(id); renderExclTags(); }
            });
            $('btn-rk-add-excl-role')?.addEventListener('click', () => {
                const id = $('rk-excl-role-sel')?.value;
                if (id && !xpIgnoredRoles.includes(id)) { xpIgnoredRoles.push(id); renderExclTags(); }
            });
            $('btn-rk-test-discord')?.addEventListener('click', async () => {
                const btn = $('btn-rk-test-discord');
                if (btn) btn.disabled = true;
                try {
                    await API.saveGuildSection(activeGuildId, 'actions', {
                        action: 'test_rank_card',
                        channelId: $('lvl-ch')?.value || null,
                        userId: session?.user?.id || null,
                        cardStyle: rankStyle,
                        accentColor: $('rk-accent')?.value || null,
                        backgroundUrl: ($('rk-bg')?.value || '').trim(),
                        levelUpMessage: ($('lvl-msg')?.value || '').trim()
                    });
                    toast(isEn ? '🧪 Live HD Rank Card sent to Discord!' : '🧪 Aperçu Carte de Rang HD envoyé sur Discord !');
                } catch (err) { toast(err.message, 'error'); }
                finally { if (btn) btn.disabled = false; }
            });

            body.querySelectorAll('[data-xp-mult]').forEach(btn => {
                btn.addEventListener('click', () => {
                    xpMult = Number(btn.getAttribute('data-xp-mult')) || 1;
                    body.querySelectorAll('[data-xp-mult]').forEach(b => b.classList.toggle('active', b === btn));
                });
            });
            body.querySelectorAll('[data-cur-preset]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const [nm, sm] = btn.getAttribute('data-cur-preset').split('|');
                    if ($('eco-cur-name')) $('eco-cur-name').value = nm;
                    if ($('eco-cur-sym')) $('eco-cur-sym').value = sm;
                    toast(`${sm} ${isEn ? `Currency "${nm}" selected! Click Save.` : `Devise "${nm}" sélectionnée ! Cliquez Enregistrer.`}`);
                });
            });

            $('btn-save-eco')?.addEventListener('click', async () => {
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'economy', {
                        enabled: $('eco-enabled').checked,
                        currencyName: $('eco-cur-name').value.trim() || 'ShieldCoins',
                        currencySymbol: $('eco-cur-sym').value.trim() || '🪙',
                        dailyAmount: Number($('eco-daily').value) || 250,
                        dailyStreakBonus: Number($('eco-streak').value) || 0,
                        workMin: Number($('eco-work-min').value) || 60,
                        workMax: Number($('eco-work-max').value) || 180,
                        workCooldownMin: Number($('eco-work-cd').value) || 30,
                        voiceCoinsPerMin: Number($('eco-voice-coins').value) || 0,
                        msgCoinsMin: Number($('eco-msg-min').value) || 0,
                        msgCoinsMax: Number($('eco-msg-max').value) || 0
                    });
                    toast(isEn ? '✅ Economy saved in real time!' : '✅ Économie enregistrée en temps réel !');
                    renderDashTabBody();
                } catch (err) { toast(err.message, 'error'); }
            });

            $('btn-save-levels')?.addEventListener('click', async () => {
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'levels', {
                        levelsEnabled: $('lvl-enabled').checked,
                        voiceXpEnabled: $('lvl-voice-enabled').checked,
                        voiceSoloXp: $('lvl-voice-solo').checked,
                        levelUpDm: $('lvl-dm').checked,
                        voiceXpPerMin: Number($('lvl-voice-rate').value) || 12,
                        msgXpMin: Number($('lvl-msg-min').value) || 15,
                        msgXpMax: Number($('lvl-msg-max').value) || 25,
                        xpCooldownSec: Number($('lvl-cooldown').value) || 60,
                        boosterXpBonus: Number($('lvl-booster-bonus').value) || 0,
                        xpMultiplier: xpMult,
                        xpIgnoredChannels,
                        xpIgnoredRoles,
                        rankCardStyle: rankStyle,
                        rankCardAccent: $('rk-accent')?.value || '',
                        rankCardBg: ($('rk-bg')?.value || '').trim(),
                        afkVoiceChannelId: $('lvl-afk-ch').value || null,
                        syncDiscordAfk: $('lvl-sync-discord-afk').checked,
                        discordAfkTimeout: Number($('lvl-afk-timeout').value) || 300,
                        levelChannel: $('lvl-ch').value || null,
                        levelUpMessage: $('lvl-msg').value.trim()
                    });
                    toast(isEn ? '✅ Rank Card, XP & Channels synced live on Discord!' : '✅ Carte de Rang, XP & Salons synchronisés sur Discord !');
                    renderDashTabBody();
                } catch (err) { toast(err.message, 'error'); }
            });

            $('btn-shop-starter')?.addEventListener('click', async () => {
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'shop_seed_starter' });
                    toast('✨ Pack Starter (4 articles) ajouté à la boutique !');
                    setTimeout(async () => {
                        try { activeGuildData = await API.getGuildOverview(activeGuildId); if (activeTab === 'economy') renderDashTabBody(); } catch {}
                    }, 2200);
                } catch (err) { toast(err.message, 'error'); }
            });
            $('btn-shop-publish')?.addEventListener('click', async () => {
                const channelId = $('shop-pub-ch')?.value;
                if (!channelId) return toast(isEn ? 'Pick a channel first.' : 'Choisissez un salon Discord d\'abord.', 'error');
                try {
                    await API.saveGuildSection(activeGuildId, 'actions', { action: 'shop_publish_panel', channelId });
                    toast('🚀 Boutique publiée en direct sur Discord !');
                } catch (err) { toast(err.message, 'error'); }
            });

            $('btn-shop-add')?.addEventListener('click', async () => {
                const name = $('shop-name').value.trim();
                const price = Number($('shop-price').value);
                if (!name || !price || price < 1) return toast(isEn ? 'Enter item name & valid price.' : 'Entrez un nom et un prix valide.', 'error');
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', {
                        action: 'shop_add_item',
                        emoji: $('shop-emoji').value.trim() || '🎁',
                        name,
                        price,
                        roleId: $('shop-role').value || null,
                        stock: $('shop-stock').value === '' ? -1 : Number($('shop-stock').value),
                        description: $('shop-desc').value.trim()
                    });
                    toast(isEn ? `✅ Added "${name}" to the shop!` : `✅ "${name}" ajouté à la boutique !`);
                    renderDashTabBody();
                } catch (err) { toast(err.message, 'error'); }
            });

            body.querySelectorAll('[data-shop-del]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', {
                            action: 'shop_remove_item',
                            itemId: btn.getAttribute('data-shop-del')
                        });
                        toast(isEn ? '🗑️ Item removed from shop.' : '🗑️ Article supprimé de la boutique.');
                        renderDashTabBody();
                    } catch (err) { toast(err.message, 'error'); }
                });
            });

            $('btn-lvl-rew-add')?.addEventListener('click', async () => {
                const level = Number($('lvl-rew-num').value);
                const roleId = $('lvl-rew-role').value;
                if (!level || level < 1 || !roleId) return toast(isEn ? 'Select a level and role.' : 'Choisissez un niveau et un rôle.', 'error');
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'level_reward_add', level, roleId });
                    toast(isEn ? `✅ Level ${level} role reward saved!` : `✅ Rôle récompense Niveau ${level} enregistré !`);
                    renderDashTabBody();
                } catch (err) { toast(err.message, 'error'); }
            });

            body.querySelectorAll('[data-lvl-rew-del]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', {
                            action: 'level_reward_remove',
                            level: btn.getAttribute('data-lvl-rew-del')
                        });
                        toast(isEn ? '🗑️ Level reward removed.' : '🗑️ Récompense supprimée.');
                        renderDashTabBody();
                    } catch (err) { toast(err.message, 'error'); }
                });
            });

            const runMemberEcoAction = async (action, payloadKey) => {
                const userId = $('eco-adm-member').value;
                const val = Number($('eco-adm-val').value);
                if (!userId) return toast(isEn ? 'Select a member first.' : 'Choisissez un membre.', 'error');
                try {
                    const bodyObj = { action, userId };
                    if (payloadKey) bodyObj[payloadKey] = val;
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', bodyObj);
                    toast(isEn ? '✅ Member updated on Discord!' : '✅ Membre mis à jour en temps réel !');
                } catch (err) { toast(err.message, 'error'); }
            };
            $('btn-eco-give')?.addEventListener('click', () => runMemberEcoAction('eco_give_user', 'amount'));
            $('btn-eco-set')?.addEventListener('click', () => runMemberEcoAction('eco_set_user', 'amount'));
            $('btn-lvl-set')?.addEventListener('click', () => runMemberEcoAction('level_set_user', 'level'));
            $('btn-lvl-reset')?.addEventListener('click', () => runMemberEcoAction('level_reset_user', null));
            return;
        }

        // ------------------------------------------
        // TAB: MUSIC & 24/7 RADIO STUDIO PRO
        // ------------------------------------------
        if (activeTab === 'music') {
            const m = d.music || { connected: false, mode247: true, paused: false, current: null, queue: [], playlists: [] };
            const allPlaylists = m.playlists?.length ? m.playlists : [
                { id: 'lofi', name: '🎧 Lo-Fi Chill 24/7', genre: 'Chill / Study', cat: 'chill', lang: 'en', kind: 'radio' }
            ];
            const musicPlaylists = allPlaylists.filter(p => p.kind === 'music');
            const radioPlaylists = allPlaylists.filter(p => p.kind !== 'music');
            const customPlaylists = Array.isArray(m.customPlaylists) ? m.customPlaylists : [];
            let muLibTab = window._sgMuLibTab || (musicPlaylists.length ? 'music' : 'radio'); // 'music' | 'custom' | 'radio'
            let plCatFilter = window._sgPlCat || 'all';
            let plSearch = '';
            const filterPlaylists = (sourceList) => sourceList.filter(pl => {
                if (plCatFilter !== 'all' && (pl.cat || 'pop') !== plCatFilter) return false;
                if (plSearch) {
                    const q = plSearch.toLowerCase();
                    return (pl.name || '').toLowerCase().includes(q) || (pl.genre || '').toLowerCase().includes(q);
                }
                return true;
            });
            const playlists = filterPlaylists(muLibTab === 'radio' ? radioPlaylists : musicPlaylists);
            const isActivelyPlaying = Boolean(m.current && !m.paused);
            const curVol = m.volume ?? 80;

            const SVG_PLAY = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>`;
            const SVG_PAUSE = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>`;
            const SVG_SKIP = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M5 5l9 7-9 7V5zm11 0h3v14h-3V5z"/></svg>`;
            const SVG_STOP = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>`;

            const catEmoji = (cat) => ({ qc: '🍁', fr: '🇫🇷', country: '🤠', rap: '🔥', electro: '⚡', rock: '🎸', pop: '🎉', chill: '🎧', latino: '💃', retro: '📼' }[cat] || '🎵');
            const renderStationCard = (pl) => {
                const isPlaying = Boolean((m.activePlaylistId && m.activePlaylistId === pl.id) || (m.current && m.current.title === pl.name));
                const cat = pl.cat || 'pop';
                const tracks = Array.isArray(pl.tracks) ? pl.tracks : [];
                if (pl.kind === 'music' && tracks.length > 0) {
                    const isOpen = window._sgOpenPl === pl.id;
                    return `
                        <div class="station-card ${isPlaying ? 'is-playing' : ''}" style="flex-direction:column;align-items:stretch;gap:10px;padding:13px 14px;cursor:default">
                            <div style="display:flex;align-items:center;gap:11px;width:100%">
                                <div class="station-art ${esc(cat)}">${catEmoji(cat)}</div>
                                <div class="station-meta" style="min-width:0;flex:1">
                                    <div class="station-name">${esc(pl.name)}</div>
                                    <div class="station-genre">${esc(pl.genre)} • ${tracks.length} vrais titres</div>
                                </div>
                                <div style="display:flex;gap:6px;flex-shrink:0">
                                    <button type="button" class="btn btn-secondary btn-sm" data-mu-pl-toggle="${esc(pl.id)}" style="padding:5px 9px;font-size:0.74rem">${isOpen ? '▲' : '📜'} ${isOpen ? (isEn ? 'Hide' : 'Fermer') : (isEn ? 'Songs' : 'Titres')}</button>
                                    <button type="button" class="station-play-btn" data-mu-pl="${esc(pl.id)}" title="${isPlaying ? 'En lecture' : 'Lancer la playlist'}" style="border:none;cursor:pointer">
                                        ${isPlaying ? '<span class="eq-bars" style="margin:0"><span></span><span></span><span></span></span>' : SVG_PLAY}
                                    </button>
                                </div>
                            </div>
                            <div data-mu-pl-list="${esc(pl.id)}" style="${isOpen ? '' : 'display:none'};border-top:1px solid rgba(148,185,255,0.12);padding-top:8px;max-height:190px;overflow-y:auto;display:${isOpen ? 'flex' : 'none'};flex-direction:column;gap:4px">
                                ${tracks.map((tr, idx) => `
                                    <button type="button" data-mu-track="${esc(tr)}" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 8px;border-radius:7px;border:none;background:rgba(255,255,255,0.03);color:#e2e8f0;font-size:0.75rem;text-align:left;cursor:pointer;width:100%">
                                        <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><span style="color:#7e90b2;margin-right:5px">${idx + 1}.</span>${esc(tr)}</span>
                                        <span style="color:#60a5fa;font-size:0.72rem;flex-shrink:0">▶</span>
                                    </button>
                                `).join('')}
                            </div>
                        </div>`;
                }
                return `
                    <button class="station-card ${isPlaying ? 'is-playing' : ''}" data-mu-pl="${esc(pl.id)}">
                        <div class="station-art ${esc(cat)}">${catEmoji(cat)}</div>
                        <div class="station-meta">
                            <div class="station-name">${esc(pl.name)}</div>
                            <div class="station-genre">${esc(pl.genre)}</div>
                        </div>
                        <div class="station-play-btn" title="${isPlaying ? 'En lecture' : 'Lancer'}">
                            ${isPlaying ? '<span class="eq-bars" style="margin:0"><span></span><span></span><span></span></span>' : SVG_PLAY}
                        </div>
                    </button>`;
            };

            const cleanTrackTitle = (rawT) => String(rawT || '')
                .replace(/\.(mp3|wav|flac|m4a|ogg)\b/gi, '')
                .replace(/\s+[—–-]\s+(User\s*\d+|Musiclover|Gen\d+|Arnaldo\s*F|Felix\s*Deblois|Skatches\s*Bao|Rebbecca\s*Leonard|A\.B\s*Music|Sylvanito|toupti|Rubi|Jean-Sébastien\s*Labelle)$/i, '')
                .replace(/\s{2,}/g, ' ')
                .trim();

            body.innerHTML = `
                <!-- HERO NOW PLAYING STAGE -->
                <div class="music-stage">
                    <div class="vinyl-wrap">
                        <div class="vinyl-disc ${isActivelyPlaying ? 'playing' : ''}">
                            <div class="vinyl-center" style="${m.current?.artwork ? `background-image:url('${esc(m.current.artwork)}');background-size:cover;background-position:center;` : ''}">${m.current?.artwork ? '' : (isActivelyPlaying ? '🎵' : '💿')}</div>
                        </div>
                    </div>

                    <div class="music-stage-info">
                        <div class="music-stage-eyebrow">
                            <span class="badge ${isActivelyPlaying ? 'badge-success' : (m.paused ? 'badge-warning' : 'badge-info')}">
                                ${isActivelyPlaying ? '● ON AIR • LIVE' : (m.paused ? '⏸ PAUSE' : '○ PRÊT')}
                            </span>
                            <span class="badge ${m.connected ? 'badge-success' : 'badge-warning'}">
                                ${m.connected ? `🔊 ${esc(m.channelName || 'Connecté')}` : (isEn ? '🔇 Disconnected' : '🔇 Déconnecté')}
                            </span>
                            ${m.current?.source ? `<span class="badge badge-info">${esc(m.current.source)}</span>` : ''}
                        </div>
                        <h3 class="music-stage-title">${m.current ? esc(cleanTrackTitle(m.current.title)) : (isEn ? 'Ready to Stream 24/7' : 'Prêt à Diffuser en 24/7')}</h3>
                        ${m.current?.nowPlaying ? `<div class="music-stage-icy">🎶 ${esc(m.current.nowPlaying)}</div>` : ''}
                        <div class="music-stage-sub">
                            <span>${m.current ? `${isEn ? 'Requested by' : 'Lancé par'} <strong>${esc(m.current.requestedBy || 'Dashboard')}</strong>` : (isEn ? 'Select a voice channel and pick a YouTube/Spotify playlist or live radio below.' : 'Choisissez un salon vocal et lancez une playlist YouTube/Spotify ou une radio live ci-dessous.')}</span>
                        </div>
                        ${m.current ? (() => {
                            const isRadio = /Radio/i.test(m.current.source || '');
                            const dur = Number(m.current.durationSec || 0);
                            const elapsed = m.startedAt ? Math.max(0, Math.floor((Date.now() - m.startedAt - (m.pausedTotalMs || 0)) / 1000)) : 0;
                            const fmtT = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
                            const pct = dur > 0 ? Math.min(100, Math.round((elapsed / dur) * 100)) : (isRadio ? 100 : 35);
                            return `
                                <div style="margin:8px 0 6px;max-width:420px">
                                    <div style="display:flex;justify-content:space-between;font-size:0.68rem;color:#A1A1AA;margin-bottom:4px" class="mono">
                                        <span id="mu-prog-elapsed">${isRadio ? '● LIVE' : fmtT(dur > 0 ? Math.min(elapsed, dur) : elapsed)}</span>
                                        <span>${isRadio ? '24/7' : (dur > 0 ? fmtT(dur) : 'HD')}</span>
                                    </div>
                                    <div style="height:5px;border-radius:999px;background:rgba(255,255,255,0.1);overflow:hidden">
                                        <div id="mu-prog-bar" style="width:${pct}%;height:100%;border-radius:999px;background:linear-gradient(90deg,var(--accent),#60A5FA);transition:width 0.8s linear"></div>
                                    </div>
                                </div>`;
                        })() : ''}
                        <div class="audio-spectrum ${isActivelyPlaying ? 'active' : ''}" aria-hidden="true">
                            <span></span><span></span><span></span><span></span><span></span><span></span>
                            <span></span><span></span><span></span><span></span><span></span><span></span>
                        </div>
                    </div>

                    <div class="music-deck-controls">
                        <div class="transport-row">
                            <button class="transport-btn" id="btn-mu-stop" title="Stop">${SVG_STOP}</button>
                            <button class="transport-play" id="btn-mu-pause" title="${m.paused ? 'Reprendre' : 'Pause'}">
                                ${m.paused || !m.current ? SVG_PLAY : SVG_PAUSE}
                            </button>
                            <button class="transport-btn" id="btn-mu-skip" title="Skip">${SVG_SKIP}</button>
                            <button class="transport-btn" id="btn-mu-shuffle" title="${isEn ? 'Shuffle queue' : 'Mélanger la file'}">🔀</button>
                            <button class="transport-btn ${m.loopMode && m.loopMode !== 'off' ? 'active' : ''}" id="btn-mu-loop" title="Boucle (${m.loopMode || 'off'})" style="font-size:0.74rem;padding:0 8px;width:auto">
                                ${m.loopMode === 'track' ? '🔂 1' : (m.loopMode === 'queue' ? '🔁 File' : '🔁 Off')}
                            </button>
                            <button class="transport-247 ${m.mode247 ? 'active' : ''}" id="btn-mu-247" title="Mode 24/7">
                                ♾️ 24/7 ${m.mode247 ? 'ON' : 'OFF'}
                            </button>
                        </div>

                        <div class="mixer-vol-box">
                            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:8px">
                                <button class="btn-icon" id="btn-mu-mute" title="Muet / Son" style="width:24px;height:24px;font-size:0.78rem;border:none;background:transparent">${curVol === 0 ? '🔇' : '🔊'}</button>
                                <span class="mono" style="font-size:0.76rem;font-weight:700;color:#fff"><span id="mu-vol-val">${curVol}</span>%</span>
                                <div style="display:flex;gap:3px;margin-left:auto">
                                    ${[15, 40, 75, 100, 130].map(v => `<button class="pill ${curVol === v ? 'active' : ''}" data-mu-vol-preset="${v}" style="padding:1px 6px;font-size:0.66rem">${v}%</button>`).join('')}
                                </div>
                            </div>
                            <input type="range" id="mu-vol" min="0" max="150" value="${curVol}" style="width:100%">
                            <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:8px">
                                ${[
                                    ['normal', '🎛️ Normal (1.0x)'],
                                    ['studio', '🎚️ Studio EQ'],
                                    ['bassboost', '🔊 BassBoost'],
                                    ['warm', '🔥 Warm'],
                                    ['8d', '🌌 8D'],
                                    ['nightcore', '⚡ Nightcore'],
                                    ['vaporwave', '🌙 Chill']
                                ].map(([fk, flbl]) => `<button type="button" class="pill ${(m.audioFilter || 'normal') === fk ? 'active' : ''}" data-mu-filter="${fk}" style="padding:2px 7px;font-size:0.66rem">${flbl}</button>`).join('')}
                            </div>
                        </div>
                    </div>
                </div>

                <!-- STUDIO SPLIT: VOICE + SEARCH DECK & LIVE QUEUE -->
                <div class="music-studio-grid">
                    <div class="card">
                        <div class="card-header">
                            <div>
                                <h3 class="card-title">🎛️ ${isEn ? 'Voice Bridge & Track Search' : 'Connexion Vocale & Recherche'}</h3>
                                <div class="muted small">${isEn ? 'Connect 24/7 or play any Spotify, YouTube or direct audio URL.' : 'Connectez le bot en 24/7 ou jouez un lien Spotify, YouTube ou titre.'}</div>
                            </div>
                        </div>

                        <div class="form-group">
                            <label class="form-label">🎙️ ${isEn ? 'Target Voice Channel' : 'Salon Vocal Cible'}</label>
                            <div style="display:flex;gap:8px;flex-wrap:wrap">
                                <select id="mu-vchan" class="select" style="flex:1;min-width:170px">${channelOptions(r.voiceChannels, m.channelId, '🔊 ')}</select>
                                <button class="btn btn-primary btn-sm" id="btn-mu-join">🎙️ ${isEn ? 'Join 24/7' : 'Rejoindre 24/7'}</button>
                                <button class="btn btn-danger btn-sm" id="btn-mu-leave">🚪 ${isEn ? 'Leave' : 'Quitter'}</button>
                            </div>
                        </div>

                        <div class="form-group" style="margin-bottom:10px">
                            <label class="form-label">🔎 ${isEn ? 'Play Spotify / YouTube / Search' : 'Jouer Spotify / YouTube / Recherche'}</label>
                            <div style="display:flex;gap:8px">
                                <input type="text" id="mu-query" class="input" placeholder="${isEn ? 'Paste Spotify/YouTube URL or type a song...' : 'Collez un lien Spotify/YouTube ou tapez un titre...'}">
                                <button class="btn btn-primary btn-sm" id="btn-mu-play" style="white-space:nowrap">▶ ${isEn ? 'Play' : 'Jouer'}</button>
                            </div>
                        </div>

                        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                            <span class="muted small" style="margin-right:2px">⚡ ${isEn ? 'Quick:' : 'Rapide :'}</span>
                            ${[
                                { q: 'Les Cowboys Fringants - Les étoiles filantes', lbl: '🍁 Cowboys Fringants' },
                                { q: 'Morgan Wallen - Last Night', lbl: '🤠 Morgan Wallen' },
                                { q: 'Ninho - Jefe', lbl: '🔥 Ninho - Jefe' },
                                { q: 'The Weeknd - Blinding Lights', lbl: '🎉 Blinding Lights' }
                            ].map(ch => `<button class="pill" data-mu-quick="${esc(ch.q)}" style="padding:3px 9px;font-size:0.72rem">${ch.lbl}</button>`).join('')}
                        </div>
                    </div>

<div class="card">
                        <div class="card-header">
                            <div>
                                <h3 class="card-title">📜 ${isEn ? 'Up Next Queue' : 'File d\'Attente Live'}</h3>
                                <div class="muted small">${isEn ? 'Auto-advances seamlessly in 24/7 mode.' : 'Enchaînement automatique sans coupure en 24/7.'}</div>
                            </div>
                            <div style="display:flex;align-items:center;gap:6px">
                                <span class="badge badge-info">${m.queue?.length || 0} ${isEn ? 'tracks' : 'titres'}</span>
                                ${(m.queue || []).length > 1 ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-mu-q-shuffle" style="padding:2px 7px;font-size:0.7rem" title="${isEn ? 'Shuffle' : 'Mélanger'}">🔀</button>` : ''}
                                ${(m.queue || []).length ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-mu-q-clear" style="padding:2px 7px;font-size:0.7rem">🗑️ ${isEn ? 'Clear' : 'Vider'}</button>` : ''}
                            </div>
                        </div>
                        ${(m.queue || []).length ? `<div class="item-list" style="max-height:220px;overflow-y:auto;padding-right:4px">${m.queue.map((t, i) => `
                            <div class="item-row mu-q-row" style="padding:8px 10px">
                                <button type="button" data-mu-q-jump="${i}" title="${isEn ? 'Click to play now' : 'Cliquer pour lire immédiatement'}" style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;background:none;border:none;color:inherit;text-align:left;cursor:pointer;padding:0">
                                    <span class="badge badge-info" style="font-size:0.68rem;min-width:28px;justify-content:center">#${i + 1}</span>
                                    <span style="font-weight:600;font-size:0.84rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(cleanTrackTitle(t.title))}</span>
                                </button>
                                <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
                                    <span class="badge badge-info" style="font-size:0.66rem">${esc(t.source)}</span>
                                    <button type="button" data-mu-q-rm="${i}" title="${isEn ? 'Remove' : 'Retirer'}" style="border:none;background:rgba(239,68,68,0.14);color:#fca5a5;border-radius:6px;width:22px;height:22px;cursor:pointer;font-size:0.78rem;line-height:1">&times;</button>
                                </div>
                            </div>`).join('')}</div>`
                        : `<div style="text-align:center;padding:30px 12px;color:#8793ae">
                            <div style="font-size:1.6rem;margin-bottom:6px">🎧</div>
                            <div class="small">${isEn ? 'Queue is empty. Launch a playlist below or search a song!' : 'La file est vide. Lancez une playlist ci-dessous ou recherchez un titre !'}</div>
                        </div>`}
                    </div>
                </div>

                <!-- 3-TAB MUSIC LIBRARY STUDIO: YOUTUBE/SPOTIFY PLAYLISTS + CUSTOM PLAYLISTS + TOP 20 RADIOS -->
                <div class="card">
                    <div class="card-header" style="flex-wrap:wrap;gap:12px">
                        <div class="tk-seg-tabs" style="margin:0;min-width:380px">
                            <button type="button" class="tk-seg-btn ${muLibTab === 'music' ? 'active' : ''}" data-mu-lib="music">🎵 ${isEn ? 'YT & Spotify Playlists' : 'Playlists YT & Spotify'} (${musicPlaylists.length})</button>
                            <button type="button" class="tk-seg-btn ${muLibTab === 'custom' ? 'active' : ''}" data-mu-lib="custom">⭐ ${isEn ? 'Custom Playlists' : 'Mes Playlists'} (${customPlaylists.length})</button>
                            <button type="button" class="tk-seg-btn ${muLibTab === 'radio' ? 'active' : ''}" data-mu-lib="radio">📻 ${isEn ? 'Top Radios' : 'Top Radios'} (${radioPlaylists.length})</button>
                        </div>
                        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;${muLibTab === 'custom' ? 'display:none' : ''}" id="mu-search-wrap">
                            <input type="search" id="mu-pl-search" class="input" style="width:230px;padding:7px 12px;font-size:0.82rem" placeholder="🔎 ${isEn ? 'Search genre or playlist...' : 'Chercher un style ou playlist...'}">
                        </div>
                    </div>

                    <!-- LIBRARY PANE: CURATED YOUTUBE & SPOTIFY PLAYLISTS OR TOP 20 RADIOS -->
                    <div id="mu-pane-catalog" style="${muLibTab === 'custom' ? 'display:none' : ''}">
                        <div class="pill-group" style="margin-bottom:14px">
                            <button class="pill ${plCatFilter === 'all' ? 'active' : ''}" data-pl-cat="all">🌍 ${isEn ? 'All' : 'Tout'}</button>
                            <button class="pill ${plCatFilter === 'qc' ? 'active' : ''}" data-pl-cat="qc">🍁 Québec</button>
                            <button class="pill ${plCatFilter === 'rap' ? 'active' : ''}" data-pl-cat="rap">🔥 Rap / Trap</button>
                            <button class="pill ${plCatFilter === 'country' ? 'active' : ''}" data-pl-cat="country">🤠 Country</button>
                            <button class="pill ${plCatFilter === 'electro' ? 'active' : ''}" data-pl-cat="electro">⚡ Électro / Phonk</button>
                            <button class="pill ${plCatFilter === 'rock' ? 'active' : ''}" data-pl-cat="rock">🎸 Rock / Métal</button>
                            <button class="pill ${plCatFilter === 'pop' ? 'active' : ''}" data-pl-cat="pop">🎉 Pop / Hits</button>
                            <button class="pill ${plCatFilter === 'fr' ? 'active' : ''}" data-pl-cat="fr">🇫🇷 Français</button>
                            <button class="pill ${plCatFilter === 'chill' ? 'active' : ''}" data-pl-cat="chill">🎧 Chill / Lo-Fi</button>
                            <button class="pill ${plCatFilter === 'latino' ? 'active' : ''}" data-pl-cat="latino">💃 Latino / Afro</button>
                            <button class="pill ${plCatFilter === 'retro' ? 'active' : ''}" data-pl-cat="retro">📼 Rétro</button>
                        </div>
                        <div id="mu-pl-grid" class="station-grid">
                            ${playlists.map(renderStationCard).join('')}
                        </div>
                    </div>

                    <!-- LIBRARY PANE: CUSTOM SERVER PLAYLISTS BUILDER -->
                    <div id="mu-pane-custom" style="${muLibTab === 'custom' ? '' : 'display:none'}">
                        <div class="two-col" style="gap:16px">
                            <div style="padding:16px;border-radius:14px;background:rgba(8,12,24,0.7);border:1px solid var(--surface-border)">
                                <div style="font-weight:800;font-size:0.94rem;margin-bottom:4px">✨ ${isEn ? 'Create a Custom Playlist' : 'Créer une Playlist Custom'}</div>
                                <div class="muted small" style="margin-bottom:12px">${isEn ? 'Paste YouTube links, Spotify links or song names (1 per line, max 30).' : 'Collez des liens YouTube, Spotify ou noms de musiques (1 par ligne, max 30).'}</div>
                                <div style="display:grid;grid-template-columns:64px 1.4fr 1fr;gap:8px;margin-bottom:8px">
                                    <input type="text" id="cpl-emoji" class="input" maxlength="6" value="🔥" placeholder="🔥">
                                    <input type="text" id="cpl-name" class="input" maxlength="48" placeholder="${isEn ? 'Playlist Name (e.g. Soirée Gaming)' : 'Nom (ex: Ma Soirée Gaming)'}">
                                    <input type="text" id="cpl-genre" class="input" maxlength="32" placeholder="${isEn ? 'Genre (e.g. Rap)' : 'Style (ex: Rap/Pop)'}">
                                </div>
                                <textarea id="cpl-tracks" class="textarea" rows="5" placeholder="Travis Scott FE!N&#10;https://open.spotify.com/track/...&#10;https://youtube.com/watch?v=...&#10;Les Cowboys Fringants Les étoiles filantes"></textarea>
                                <button class="btn btn-primary btn-full" id="btn-cpl-create" style="margin-top:10px">➕ ${isEn ? 'Save Custom Playlist' : 'Créer la Playlist Custom'}</button>
                            </div>

                            <div style="display:flex;flex-direction:column;gap:10px;max-height:380px;overflow-y:auto;padding-right:4px">
                                ${customPlaylists.length ? customPlaylists.map(cpl => `
                                    <div style="padding:13px 14px;border-radius:14px;background:rgba(12,18,34,0.78);border:1px solid var(--surface-border)">
                                        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">
                                            <div style="min-width:0">
                                                <strong style="font-size:0.92rem">${esc(cpl.emoji || '🎵')} ${esc(cpl.name)}</strong>
                                                <div class="muted small">${esc(cpl.genre || 'Custom')} • ${(cpl.tracks || []).length} titre(s)</div>
                                            </div>
                                            <div style="display:flex;gap:6px;flex-shrink:0">
                                                <button class="btn btn-primary btn-sm" data-cpl-play="${esc(cpl.id)}">▶ Lancer</button>
                                                <button class="btn btn-danger btn-sm" data-cpl-del="${esc(cpl.id)}">🗑️</button>
                                            </div>
                                        </div>
                                        <div style="display:flex;flex-direction:column;gap:4px;margin-bottom:8px;max-height:110px;overflow-y:auto">
                                            ${(cpl.tracks || []).map((tr, idx) => `
                                                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:0.76rem;padding:4px 8px;border-radius:7px;background:rgba(255,255,255,0.03)">
                                                    <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${idx + 1}. ${esc(tr)}</span>
                                                    <button type="button" data-cpl-rm="${esc(cpl.id)}" data-cpl-idx="${idx}" style="border:none;background:none;color:#f87171;cursor:pointer;font-size:0.78rem">&times;</button>
                                                </div>
                                            `).join('')}
                                        </div>
                                        <div style="display:flex;gap:6px">
                                            <input type="text" class="input" data-cpl-add-inp="${esc(cpl.id)}" style="padding:5px 9px;font-size:0.78rem" placeholder="${isEn ? 'Add a song or YT/Spotify link...' : 'Ajouter un titre ou lien YT/Spotify...'}">
                                            <button class="btn btn-secondary btn-sm" data-cpl-add-btn="${esc(cpl.id)}">➕</button>
                                        </div>
                                    </div>
                                `).join('') : `<div style="text-align:center;padding:44px 16px;color:#8793ae;border:1px dashed var(--surface-border);border-radius:14px">
                                    <div style="font-size:1.9rem;margin-bottom:8px">⭐</div>
                                    <div class="small">${isEn ? 'No custom playlist yet. Create your first YouTube/Spotify playlist on the left!' : 'Aucune playlist custom encore. Créez votre première playlist YouTube/Spotify à gauche !'}</div>
                                </div>`}
                            </div>
                        </div>
                    </div>
                </div>
            `;

            const musicSig = (mu) => JSON.stringify({
                t: mu?.current?.title || null,
                np: mu?.current?.nowPlaying || null,
                ap: mu?.activePlaylistId || null,
                p: Boolean(mu?.paused),
                v: mu?.volume ?? 80,
                c: Boolean(mu?.connected),
                ch: mu?.channelId || null,
                m247: Boolean(mu?.mode247),
                q: (mu?.queue || []).map(x => x.title).slice(0, 8),
                cp: (mu?.customPlaylists || []).length
            });
            window._sgLastMusicSig = musicSig(m);

            if (window._sgMusicPollTimer) clearInterval(window._sgMusicPollTimer);
            window._sgMusicPollTimer = setInterval(async () => {
                if (document.hidden) return;
                if (activeTab !== 'music' || !activeGuildId) {
                    clearInterval(window._sgMusicPollTimer);
                    window._sgMusicPollTimer = null;
                    return;
                }
                const activeEl = document.activeElement;
                if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT')) return;
                try {
                    const fresh = await API.getGuildOverview(activeGuildId);
                    const nextSig = musicSig(fresh?.music);
                    if (nextSig !== window._sgLastMusicSig) {
                        activeGuildData = fresh;
                        window._sgLastMusicSig = nextSig;
                        const sy = window.scrollY;
                        renderDashTabBody();
                        window.scrollTo(0, sy);
                    }
                } catch {}
            }, 8000);

            let musicRefreshTimer = null;
            const sendMusic = async (payload, msg) => {
                try {
                    const sy0 = window.scrollY;
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', payload);
                    window._sgLastMusicSig = musicSig(activeGuildData?.music);
                    toast(msg);
                    if (activeTab === 'music') {
                        renderDashTabBody();
                        window.scrollTo(0, sy0);
                    }
                    if (musicRefreshTimer) clearTimeout(musicRefreshTimer);
                    musicRefreshTimer = setTimeout(async () => {
                        try {
                            const activeEl = document.activeElement;
                            if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT')) return;
                            const fresh = await API.getGuildOverview(activeGuildId);
                            activeGuildData = fresh;
                            window._sgLastMusicSig = musicSig(fresh?.music);
                            if (activeTab === 'music') {
                                const sy = window.scrollY;
                                renderDashTabBody();
                                window.scrollTo(0, sy);
                            }
                        } catch {}
                    }, 2500);
                } catch (err) { toast(err.message, 'error'); }
            };

            const triggerSearchPlay = (customQuery = null) => {
                const query = customQuery || $('mu-query')?.value.trim();
                const channelId = $('mu-vchan')?.value || m.channelId;
                if (!query) return toast(isEn ? 'Enter a song or URL.' : 'Entrez un titre ou un lien.', 'error');
                if (!customQuery && $('mu-query')) $('mu-query').value = '';
                sendMusic({ action: 'music_play', query, channelId }, `🎵 "${query}" envoyé au lecteur Discord !`);
            };

            $('btn-mu-join')?.addEventListener('click', () => {
                const channelId = $('mu-vchan')?.value;
                if (!channelId) return toast(isEn ? 'Select a voice channel.' : 'Sélectionnez un salon vocal.', 'error');
                sendMusic({ action: 'music_join', channelId }, isEn ? '🎙️ Joining voice in 24/7 mode...' : '🎙️ Connexion vocale 24/7 en cours...');
            });
            $('btn-mu-leave')?.addEventListener('click', () => sendMusic({ action: 'music_leave' }, isEn ? '🚪 Leaving voice...' : '🚪 Déconnexion du salon vocal...'));
            $('btn-mu-play')?.addEventListener('click', () => triggerSearchPlay());
            $('mu-query')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') triggerSearchPlay(); });
            body.querySelectorAll('[data-mu-quick]').forEach(btn => {
                btn.addEventListener('click', () => triggerSearchPlay(btn.getAttribute('data-mu-quick')));
            });
            $('btn-mu-pause')?.addEventListener('click', () => sendMusic({ action: m.paused ? 'music_resume' : 'music_pause' }, m.paused ? '▶️ Reprise !' : '⏸️ Pause !'));
            $('btn-mu-skip')?.addEventListener('click', () => sendMusic({ action: 'music_skip' }, '⏭️ Titre suivant !'));
            if (window._sgMuProgTimer) { clearInterval(window._sgMuProgTimer); window._sgMuProgTimer = null; }
            if (isActivelyPlaying && m.current && !/Radio/i.test(m.current.source || '') && m.startedAt) {
                const durSec = Number(m.current.durationSec || 0);
                window._sgMuProgTimer = setInterval(() => {
                    if (activeTab !== 'music') { clearInterval(window._sgMuProgTimer); return; }
                    const elT = $('mu-prog-elapsed');
                    const elB = $('mu-prog-bar');
                    if (!elT || !elB) return;
                    const sec = Math.max(0, Math.floor((Date.now() - m.startedAt - (m.pausedTotalMs || 0)) / 1000));
                    const shown = durSec > 0 ? Math.min(sec, durSec) : sec;
                    elT.textContent = `${String(Math.floor(shown / 60)).padStart(2, '0')}:${String(shown % 60).padStart(2, '0')}`;
                    if (durSec > 0) elB.style.width = Math.min(100, Math.round((shown / durSec) * 100)) + '%';
                }, 1000);
            }
            $('btn-mu-q-shuffle')?.addEventListener('click', () => $('btn-mu-shuffle')?.click());
            $('btn-mu-shuffle')?.addEventListener('click', () => sendMusic({ action: 'music_shuffle' }, '🔀 File mélangée !'));
            $('btn-mu-loop')?.addEventListener('click', () => sendMusic({ action: 'music_cycle_loop' }, '🔁 Mode boucle mis à jour !'));
            $('btn-mu-q-clear')?.addEventListener('click', () => sendMusic({ action: 'music_clear_queue' }, '🗑️ File d\'attente vidée !'));
            body.querySelectorAll('[data-mu-q-jump]').forEach(btn => {
                btn.addEventListener('click', () => sendMusic({ action: 'music_jump_queue', index: Number(btn.getAttribute('data-mu-q-jump')) }, '▶️ Lecture directe du titre !'));
            });
            body.querySelectorAll('[data-mu-filter]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const filter = btn.getAttribute('data-mu-filter');
                    sendMusic({ action: 'music_filter', filter }, `🎛️ Filtre audio : ${filter}`);
                });
            });
            $('btn-mu-stop')?.addEventListener('click', () => sendMusic({ action: 'music_stop' }, '⏹️ Lecture arrêtée !'));
            $('btn-mu-247')?.addEventListener('click', () => sendMusic({ action: 'music_toggle_247' }, '♾️ Mode 24/7 basculé !'));
            body.querySelectorAll('[data-mu-q-rm]').forEach(btn => {
                btn.addEventListener('click', () => sendMusic({ action: 'music_remove_queue', index: Number(btn.getAttribute('data-mu-q-rm')) }, '🗑️ Titre retiré de la file.'));
            });
            $('btn-mu-toggle-cookies')?.addEventListener('click', () => {
                $('mu-cookies-box')?.classList.toggle('hidden');
            });
            $('mu-yt-cookies-file')?.addEventListener('change', (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                    const txt = String(reader.result || '').trim();
                    if (txt.length < 40) return toast(isEn ? 'Invalid cookies.txt file.' : 'Fichier cookies.txt invalide.', 'error');
                    if ($('mu-yt-cookies')) $('mu-yt-cookies').value = txt;
                    sendMusic({ action: 'music_set_yt_cookies', cookies: txt }, '🔑 Fichier cookies.txt importé et enregistré sur le bot !');
                    $('mu-cookies-box')?.classList.add('hidden');
                };
                reader.readAsText(file);
            });
            $('btn-mu-save-cookies')?.addEventListener('click', () => {
                const cookies = $('mu-yt-cookies')?.value.trim();
                if (!cookies || cookies.length < 40) return toast(isEn ? 'Paste valid Netscape cookies.txt content.' : 'Collez un contenu cookies.txt valide.', 'error');
                sendMusic({ action: 'music_set_yt_cookies', cookies }, '🔑 Cookies YouTube enregistrés sur le bot !');
                if ($('mu-yt-cookies')) $('mu-yt-cookies').value = '';
                $('mu-cookies-box')?.classList.add('hidden');
            });
            $('btn-mu-clear-cookies')?.addEventListener('click', () => {
                sendMusic({ action: 'music_clear_yt_cookies' }, '🗑️ Cookies YouTube effacés du bot.');
            });
            $('btn-mu-mute')?.addEventListener('click', () => {
                const nextV = Number($('mu-vol')?.value || 0) > 0 ? 0 : 75;
                if ($('mu-vol')) $('mu-vol').value = String(nextV);
                if ($('mu-vol-val')) $('mu-vol-val').textContent = String(nextV);
                sendMusic({ action: 'music_volume', volume: nextV }, nextV === 0 ? '🔇 Audio mis en sourdine' : '🔊 Audio rétabli (75%)');
            });
            $('mu-vol')?.addEventListener('input', (e) => { if ($('mu-vol-val')) $('mu-vol-val').textContent = e.target.value; });
            $('mu-vol')?.addEventListener('change', (e) => sendMusic({ action: 'music_volume', volume: Number(e.target.value) }, `🔊 Volume réglé à ${e.target.value}% !`));
            body.querySelectorAll('[data-mu-vol-preset]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const v = Number(btn.getAttribute('data-mu-vol-preset'));
                    if ($('mu-vol')) $('mu-vol').value = String(v);
                    if ($('mu-vol-val')) $('mu-vol-val').textContent = String(v);
                    sendMusic({ action: 'music_volume', volume: v }, `🔊 Volume réglé à ${v}% !`);
                });
            });
            const bindPlButtons = () => {
                body.querySelectorAll('[data-mu-pl]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const playlistId = btn.getAttribute('data-mu-pl');
                        const channelId = $('mu-vchan')?.value || m.channelId;
                        if (!channelId) return toast(isEn ? 'Select a voice channel first!' : 'Sélectionnez d\'abord un salon vocal !', 'error');
                        const plObj = allPlaylists.find(p => p.id === playlistId);
                        const label = plObj ? plObj.name : 'Playlist';
                        sendMusic({ action: 'music_playlist', playlistId, channelId }, `🎵 ${label} lancée sur Discord !`);
                    });
                });
                body.querySelectorAll('[data-mu-pl-toggle]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const pid = btn.getAttribute('data-mu-pl-toggle');
                        window._sgOpenPl = window._sgOpenPl === pid ? null : pid;
                        repaintPlGrid();
                    });
                });
                body.querySelectorAll('[data-mu-track]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const q = btn.getAttribute('data-mu-track');
                        triggerSearchPlay(q);
                    });
                });
            };
            const repaintPlGrid = () => {
                const grid = $('mu-pl-grid');
                if (!grid) return;
                const src = muLibTab === 'radio' ? radioPlaylists : musicPlaylists;
                grid.innerHTML = filterPlaylists(src).map(renderStationCard).join('') || `<p class="muted small">${isEn ? 'No playlist found.' : 'Aucune playlist trouvée.'}</p>`;
                bindPlButtons();
            };
            body.querySelectorAll('[data-mu-lib]').forEach(btn => {
                btn.addEventListener('click', () => {
                    muLibTab = btn.getAttribute('data-mu-lib');
                    window._sgMuLibTab = muLibTab;
                    body.querySelectorAll('[data-mu-lib]').forEach(b => b.classList.toggle('active', b === btn));
                    if ($('mu-pane-catalog')) $('mu-pane-catalog').style.display = muLibTab === 'custom' ? 'none' : '';
                    if ($('mu-pane-custom')) $('mu-pane-custom').style.display = muLibTab === 'custom' ? '' : 'none';
                    if ($('mu-search-wrap')) $('mu-search-wrap').style.display = muLibTab === 'custom' ? 'none' : 'flex';
                    if (muLibTab !== 'custom') repaintPlGrid();
                });
            });
            $('btn-cpl-create')?.addEventListener('click', async () => {
                const name = $('cpl-name')?.value.trim();
                const emoji = $('cpl-emoji')?.value.trim() || '🎵';
                const genre = $('cpl-genre')?.value.trim() || 'Custom';
                const tracks = ($('cpl-tracks')?.value || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
                if (!name) return toast(isEn ? 'Enter a playlist name.' : 'Entrez un nom de playlist.', 'error');
                if (!tracks.length) return toast(isEn ? 'Add at least 1 song or link.' : 'Ajoutez au moins 1 titre ou lien YouTube/Spotify.', 'error');
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'music_custom_create', name, emoji, genre, tracks });
                    toast(`⭐ Playlist "${name}" créée (${tracks.length} titres) !`);
                    renderDashTabBody();
                } catch (err) { toast(err.message, 'error'); }
            });
            body.querySelectorAll('[data-cpl-play]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const playlistId = btn.getAttribute('data-cpl-play');
                    const channelId = $('mu-vchan')?.value || m.channelId;
                    if (!channelId) return toast(isEn ? 'Select a voice channel first!' : 'Sélectionnez d\'abord un salon vocal !', 'error');
                    sendMusic({ action: 'music_custom_play', playlistId, channelId }, '⭐ Playlist Custom lancée sur Discord !');
                });
            });
            body.querySelectorAll('[data-cpl-del]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const playlistId = btn.getAttribute('data-cpl-del');
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'music_custom_delete', playlistId });
                        toast('🗑️ Playlist supprimée.');
                        renderDashTabBody();
                    } catch (err) { toast(err.message, 'error'); }
                });
            });
            body.querySelectorAll('[data-cpl-add-btn]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const playlistId = btn.getAttribute('data-cpl-add-btn');
                    const inp = body.querySelector(`[data-cpl-add-inp="${playlistId}"]`);
                    const track = inp?.value.trim();
                    if (!track) return;
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'music_custom_add_track', playlistId, track });
                        toast(`➕ "${track}" ajouté à la playlist !`);
                        renderDashTabBody();
                    } catch (err) { toast(err.message, 'error'); }
                });
            });
            body.querySelectorAll('[data-cpl-rm]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const playlistId = btn.getAttribute('data-cpl-rm');
                    const index = Number(btn.getAttribute('data-cpl-idx'));
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'music_custom_remove_track', playlistId, index });
                        renderDashTabBody();
                    } catch (err) { toast(err.message, 'error'); }
                });
            });
            body.querySelectorAll('[data-pl-cat]').forEach(btn => {
                btn.addEventListener('click', () => {
                    plCatFilter = btn.getAttribute('data-pl-cat');
                    window._sgPlCat = plCatFilter;
                    body.querySelectorAll('[data-pl-cat]').forEach(b => b.classList.toggle('active', b === btn));
                    repaintPlGrid();
                });
            });
            $('mu-pl-search')?.addEventListener('input', (e) => {
                plSearch = e.target.value;
                repaintPlGrid();
            });
            bindPlButtons();
            return;
        }

        // ------------------------------------------
        // TAB: ANNOUNCEMENTS, POLLS & GIVEAWAYS STUDIO V4
        // ------------------------------------------
        if (activeTab === 'announce') {
            const ann = {
                channelId: '', mentionRoleId: '', authorName: '', title: '', titleUrl: '',
                message: '', color: '#38BDF8', thumbnail: '', image: '',
                footerText: '', showTimestamp: true, useComponentsV2: true, fields: [], buttons: []
            };
            let annSub = window._sgAnnSub || 'embed';
            const safeMentionRoles = (r.roles || []).filter(ro => !ro.managed);

            const ANN_TEMPLATES = {
                update: {
                    label: isEn ? '🚀 Update' : '🚀 Mise à jour',
                    color: '#38BDF8',
                    authorName: 'ShieldGuard • Changelog',
                    title: isEn ? '🚀 New Server Update Live!' : '🚀 Nouvelle Mise à Jour Déployée !',
                    message: isEn
                        ? 'We just deployed several improvements to the server:\n• **New features** unlocked for all members\n• **Performance & security** upgraded 24/7\n\n> Share your feedback in the community channel!'
                        : 'Nous venons de déployer plusieurs nouveautés sur le serveur :\n• **Nouvelles fonctionnalités** disponibles pour tous\n• **Sécurité & performances** renforcées 24/7\n\n> Donnez-nous votre avis dans le salon communauté !',
                    fields: [
                        { name: isEn ? '✨ Highlights' : '✨ Nouveautés', value: isEn ? 'Studio HD, Tickets Pro & Anti-Raid' : 'Studio HD, Tickets Pro & Anti-Raid', inline: true },
                        { name: isEn ? '📅 Status' : '📅 Statut', value: isEn ? '🟢 Operational' : '🟢 Opérationnel', inline: true }
                    ],
                    buttons: [{ label: isEn ? '🌐 Dashboard' : '🌐 Site Web', url: 'https://shield-guard-wbsite.vercel.app' }]
                },
                event: {
                    label: isEn ? '🎉 Event' : '🎉 Événement',
                    color: '#A855F7',
                    authorName: isEn ? 'Community Event' : 'Événement Communautaire',
                    title: isEn ? '🎉 Special Weekend Event!' : '🎉 Événement Spécial ce Week-End !',
                    message: isEn
                        ? 'Join us live for our community event with **exclusive prizes & XP ×2**!'
                        : 'Rejoignez-nous en direct pour un événement exclusif avec **récompenses & XP ×2** !',
                    fields: [
                        { name: '🕒 Date', value: isEn ? 'Saturday 8:00 PM' : 'Samedi à 20h00', inline: true },
                        { name: '🎁 Prix', value: isEn ? 'Nitro + VIP Role' : 'Nitro + Rôle VIP', inline: true }
                    ],
                    buttons: []
                },
                rules: {
                    label: isEn ? '📜 Rules' : '📜 Règlement',
                    color: '#10B981',
                    authorName: d.guild.name,
                    title: isEn ? '📜 Official Server Rules' : '📜 Règlement Officiel du Serveur',
                    message: isEn
                        ? 'Welcome! Please respect these rules to keep a clean and safe community:\n• **Respect** every member and staff\n• **No spam, scams, or unauthorized links**\n• **Use the right channels** for each topic'
                        : 'Bienvenue ! Merci de respecter ces règles pour garder une communauté saine :\n• **Respect** obligatoire envers tous les membres et le staff\n• **Zéro spam, arnaque ou pub non autorisée**\n• **Utilisez les bons salons** pour chaque sujet',
                    fields: [
                        { name: '🛡️ Protection', value: isEn ? '24/7 Anti-Raid & Auto-Mod' : 'Anti-Raid & Auto-Mod 24/7', inline: true },
                        { name: '🎫 Support', value: isEn ? 'Open a ticket for help' : 'Ouvrez un ticket en cas de besoin', inline: true }
                    ],
                    buttons: []
                },
                alert: {
                    label: isEn ? '🚨 Alert' : '🚨 Alerte Staff',
                    color: '#ED4245',
                    authorName: isEn ? 'Important Notice' : 'Information Importante',
                    title: isEn ? '🚨 Important Security Notice' : '🚨 Annonce Importante du Staff',
                    message: isEn
                        ? 'Please read this notice carefully. Never share your Discord token or click suspicious links.'
                        : 'Merci de lire attentivement ce message. Ne partagez jamais vos identifiants et méfiez-vous des liens suspects.',
                    fields: [],
                    buttons: []
                },
                shop: {
                    label: isEn ? '🛒 Promo' : '🛒 Promo Boutique',
                    color: '#F59E0B',
                    authorName: isEn ? 'Limited Offer' : 'Offre Limitée',
                    title: isEn ? '🛒 Flash Sale in the Shop!' : '🛒 Promotion Flash dans la Boutique !',
                    message: isEn
                        ? 'Enjoy **-25% off** on VIP roles and exclusive perks this week only!'
                        : 'Profitez de **-25%** sur les rôles VIP et avantages exclusifs cette semaine uniquement !',
                    fields: [{ name: '⚡ Code', value: '`SHIELD25`', inline: true }],
                    buttons: []
                },
                partner: {
                    label: isEn ? '🤝 Partner' : '🤝 Partenariat',
                    color: '#06B6D4',
                    authorName: isEn ? 'Official Partnership' : 'Partenariat Officiel',
                    title: isEn ? '🤝 New Official Partner!' : '🤝 Nouveau Partenaire Officiel !',
                    message: isEn
                        ? 'We are proud to announce our new partnership! Discover their community using the button below.'
                        : 'Nous sommes fiers de vous présenter notre nouveau partenaire ! Découvrez leur communauté via le bouton ci-dessous.',
                    fields: [],
                    buttons: [{ label: isEn ? '🔗 Join Partner' : '🔗 Rejoindre', url: 'https://discord.gg/xzFhXQU9WR' }]
                }
            };

            const renderMdPreview = (text) => {
                return esc(String(text || '').replace(/\\n/g, '\n'))
                    .replace(/^&gt; (.*)$/gm, '<div style="border-left:3px solid #4E5058;padding-left:8px;color:#B5BAC1;margin:3px 0">$1</div>')
                    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
                    .replace(/__(.+?)__/g, '<u>$1</u>')
                    .replace(/\*(.+?)\*/g, '<em>$1</em>')
                    .replace(/`([^`]+)`/g, '<code style="background:#1E1F22;padding:1px 5px;border-radius:4px;font-size:0.75rem">$1</code>');
            };

            body.innerHTML = `
                <div class="tk-toolbar">
                    <div class="tk-seg-tabs" style="margin:0;min-width:340px">
                        <button type="button" class="tk-seg-btn ${annSub === 'embed' ? 'active' : ''}" data-ann-sub="embed">📢 ${isEn ? 'Embed Studio' : 'Studio Annonce'}</button>
                        <button type="button" class="tk-seg-btn ${annSub === 'poll' ? 'active' : ''}" data-ann-sub="poll">📊 ${isEn ? 'Live Poll' : 'Sondage Live'}</button>
                        <button type="button" class="tk-seg-btn ${annSub === 'giveaway' ? 'active' : ''}" data-ann-sub="giveaway">🎉 Giveaway</button>
                    </div>
                    <span class="badge badge-success">🟢 ${isEn ? 'DIRECT DISCORD SEND' : 'ENVOI DIRECT DISCORD'}</span>
                </div>

                <!-- SUB-TAB 1: PRO EMBED ANNOUNCEMENT STUDIO -->
                <div data-ann-pane="embed" style="${annSub === 'embed' ? '' : 'display:none'}">
                    <div class="tk-studio-grid">
                        <div class="card">
                            <div class="card-header">
                                <div>
                                    <h3 class="card-title">📢 ${isEn ? 'Pro Embed & Announcement Studio' : 'Studio d\'Annonce & Embed Pro'}</h3>
                                    <div class="muted small">${isEn ? '1-click templates, Markdown, fields, role mentions & link buttons.' : 'Modèles 1-clic, Markdown, champs personnalisés, mentions & boutons liens.'}</div>
                                </div>
                                <div style="display:flex;gap:6px;flex-wrap:wrap">
                                    <button type="button" class="btn btn-secondary btn-sm" id="an-save-draft" title="${isEn ? 'Save as reusable template' : 'Sauvegarder comme modèle'}">💾 ${isEn ? 'Save Draft' : 'Sauver Modèle'}</button>
                                    <button type="button" class="btn btn-ghost btn-sm" id="an-clear-all" title="${isEn ? 'Reset form' : 'Tout vider'}">🧹 ${isEn ? 'Clear' : 'Vider'}</button>
                                </div>
                            </div>

                            <!-- 6 TEMPLATES 1-CLIC -->
                            <div class="rk-section-box">
                                <div class="rk-section-head"><span>✨ ${isEn ? '6 Ready-to-Use Templates (1-Click)' : '6 Modèles Prêts à l\'Emploi (1 Clic)'}</span></div>
                                <div class="an-tpl-grid" style="margin-bottom:0">
                                    ${Object.entries(ANN_TEMPLATES).map(([k, t]) => `
                                        <button type="button" class="an-tpl-btn" data-an-tpl="${k}">
                                            <span style="width:8px;height:8px;border-radius:50%;background:${t.color};flex-shrink:0"></span>
                                            <span>${t.label}</span>
                                        </button>
                                    `).join('')}
                                </div>
                            </div>

                            <!-- SAVED CUSTOM DRAFTS + DISCORD STYLE MODE -->
                            <div class="rk-section-box">
                                <div class="rk-section-head"><span>⚡ ${isEn ? 'Discord Render Style' : 'Style de Rendu Discord'}</span></div>
                                <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px">
                                    <button type="button" class="pill active" id="an-mode-v2" style="justify-content:center;padding:8px">✨ Components V2 Pro</button>
                                    <button type="button" class="pill" id="an-mode-embed" style="justify-content:center;padding:8px">📋 ${isEn ? 'Classic Embed' : 'Embed Classique'}</button>
                                </div>
                                <div id="an-drafts-wrap" style="display:flex;flex-wrap:wrap;gap:6px"></div>
                            </div>

                            <!-- TARGET CHANNEL & MENTION -->
                            <div class="rk-section-box">
                                <div class="rk-section-head"><span>📍 ${isEn ? 'Target Channel & Notification' : 'Salon Cible & Mention'}</span></div>
                                <div class="two-col" style="gap:10px">
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">${isEn ? 'Target channel' : 'Salon cible'}</label>
                                        <select id="an-chan" class="select">${channelOptions(r.textChannels, '')}</select>
                                    </div>
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">🔔 ${isEn ? 'Mention Role (optional)' : 'Mentionner un Rôle (optionnel)'}</label>
                                        <select id="an-mention" class="select">
                                            <option value="">${isEn ? '— No mention (silent) —' : '— Aucune mention (silencieux) —'}</option>
                                            <option value="here">@here (${isEn ? 'Online members' : 'Membres en ligne'})</option>
                                            ${safeMentionRoles.map(ro => `<option value="${esc(ro.id)}">@${esc(ro.name)}</option>`).join('')}
                                        </select>
                                    </div>
                                </div>
                            </div>

                            <!-- CONTENT & MARKDOWN -->
                            <div class="rk-section-box">
                                <div class="rk-section-head"><span>✍️ ${isEn ? 'Embed Content & Markdown' : 'Contenu de l\'Annonce & Markdown'}</span></div>
                                <div class="two-col" style="gap:10px;margin-bottom:8px">
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">🏷️ ${isEn ? 'Author Header (optional)' : 'En-tête Auteur (optionnel)'}</label>
                                        <input type="text" id="an-author" class="input" maxlength="128" placeholder="${isEn ? 'e.g. ShieldGuard Team' : 'ex: Équipe ShieldGuard'}">
                                    </div>
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">🔗 ${isEn ? 'Clickable Title URL (optional)' : 'Lien du Titre (optionnel)'}</label>
                                        <input type="url" id="an-title-url" class="input" placeholder="https://...">
                                    </div>
                                </div>
                                <div class="form-group" style="margin-bottom:8px">
                                    <label class="form-label">✏️ ${isEn ? 'Title' : 'Titre'}</label>
                                    <input type="text" id="an-title" class="input" maxlength="256" placeholder="${isEn ? 'Big news!' : 'Grande nouvelle !'}">
                                </div>
                                <div class="form-group" style="margin-bottom:0">
                                    <label class="form-label">📝 ${isEn ? 'Message (Discord Markdown supported)' : 'Message (Markdown Discord supporté)'}</label>
                                    <div class="an-md-toolbar">
                                        <button type="button" class="an-md-btn" data-md-wrap="**|**"><strong>B</strong></button>
                                        <button type="button" class="an-md-btn" data-md-wrap="*|*"><em>I</em></button>
                                        <button type="button" class="an-md-btn" data-md-wrap="__|__"><u>U</u></button>
                                        <button type="button" class="an-md-btn" data-md-wrap="CODE">&lt;/&gt;</button>
                                        <button type="button" class="an-md-btn" data-md-wrap="> |">❝ ${isEn ? 'Quote' : 'Citation'}</button>
                                        <button type="button" class="an-md-btn" data-md-wrap="• |">• ${isEn ? 'Bullet' : 'Puce'}</button>
                                    </div>
                                    <textarea id="an-msg" class="textarea" rows="4" maxlength="3500" placeholder="${isEn ? 'Write your announcement here...' : 'Rédigez votre annonce ici...'}"></textarea>
                                </div>
                            </div>

                            <!-- COLOR, IMAGES & FOOTER -->
                            <div class="rk-section-box">
                                <div class="rk-section-head"><span>🎨 ${isEn ? 'Style, Images & Footer' : 'Couleur, Images & Pied de Page'}</span></div>
                                <div class="two-col" style="gap:10px;margin-bottom:10px">
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">🌈 ${isEn ? 'Accent Color' : 'Couleur de Bordure'}</label>
                                        <div class="rk-color-pill">
                                            <input type="color" id="an-color" value="#38BDF8">
                                            <input type="text" id="an-color-txt" class="rk-color-hex" maxlength="7" value="#38BDF8">
                                        </div>
                                        <div style="display:flex;gap:5px;margin-top:6px;flex-wrap:wrap">
                                            ${['#38BDF8', '#ED4245', '#5865F2', '#10B981', '#F59E0B', '#A855F7', '#EC4899', '#F4F4F5'].map(col => `<button type="button" data-an-swatch="${col}" style="width:22px;height:22px;border-radius:6px;border:1px solid rgba(255,255,255,0.25);background:${col};cursor:pointer"></button>`).join('')}
                                        </div>
                                    </div>
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">🖼️ ${isEn ? 'Thumbnail URL (top-right)' : 'Miniature URL (en haut à droite)'}</label>
                                        <input type="url" id="an-thumb" class="input" placeholder="https://...">
                                    </div>
                                </div>
                                <div class="two-col" style="gap:10px;margin-bottom:10px">
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">🏞️ ${isEn ? 'Large Banner Image URL' : 'Grande Bannière Image URL'}</label>
                                        <input type="url" id="an-img" class="input" placeholder="https://...">
                                    </div>
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">🔖 ${isEn ? 'Custom Footer (optional)' : 'Footer Personnalisé (optionnel)'}</label>
                                        <input type="text" id="an-footer" class="input" maxlength="120" placeholder="ShieldGuard • ${esc(d.guild.name)}">
                                    </div>
                                </div>
                                <label class="toggle-row" style="margin:0">
                                    <span style="font-size:0.8rem;font-weight:700">🕒 ${isEn ? 'Show Timestamp in Footer' : 'Afficher l\'horodatage en bas'}</span>
                                    <input type="checkbox" id="an-ts" checked>
                                </label>
                            </div>

                            <!-- DYNAMIC FIELDS & LINK BUTTONS -->
                            <div class="rk-section-box">
                                <div class="rk-section-head">
                                    <span>🧩 ${isEn ? 'Custom Fields (0-6)' : 'Champs Personnalisés (0-6)'}</span>
                                    <button type="button" class="btn btn-secondary btn-sm" id="btn-an-add-field">➕ ${isEn ? 'Add Field' : 'Ajouter Champ'}</button>
                                </div>
                                <div id="an-fields-list"></div>
                            </div>

                            <div class="rk-section-box">
                                <div class="rk-section-head">
                                    <span>🔗 ${isEn ? 'Clickable Link Buttons (0-3)' : 'Boutons Liens Cliquables (0-3)'}</span>
                                    <button type="button" class="btn btn-secondary btn-sm" id="btn-an-add-btn">➕ ${isEn ? 'Add Button' : 'Ajouter Bouton'}</button>
                                </div>
                                <div id="an-buttons-list"></div>
                            </div>

                            <button class="btn btn-primary btn-full" id="an-send">🚀 ${isEn ? 'Publish Announcement to Discord' : 'Publier l\'Annonce sur Discord'}</button>
                        </div>

                        <!-- IMMERSIVE STICKY DISCORD PREVIEW -->
                        <div class="card tk-preview-sticky">
                            <div class="card-header">
                                <div>
                                    <h3 class="card-title">👁️ ${isEn ? 'Live Discord Preview' : 'Aperçu Discord Réaliste'}</h3>
                                    <div class="muted small">${isEn ? 'Exact 1:1 Discord layout with Markdown, fields & buttons.' : 'Rendu 1:1 fidèle avec Markdown, champs et boutons.'}</div>
                                </div>
                                <span class="badge badge-success">● LIVE</span>
                            </div>
                            <div class="rk-discord-stage">
                                <div class="rk-discord-bar">
                                    <span id="an-prev-ch" style="font-weight:700;color:#F2F3F5"># annonces</span>
                                    <span style="font-size:0.7rem;color:#23A55A;font-weight:700">● DISCORD RENDER</span>
                                </div>
                                <div class="rk-discord-body">
                                    <img class="rk-discord-bot-av" src="assets/logo.png" alt="ShieldGuard">
                                    <div style="flex:1;min-width:0">
                                        <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px">
                                            <strong style="color:#fff;font-size:0.88rem">ShieldGuard</strong>
                                            <span style="background:#5865F2;color:#fff;font-size:0.62rem;font-weight:800;padding:1px 5px;border-radius:4px">APP</span>
                                            <span style="color:#949BA4;font-size:0.68rem">${isEn ? 'Today at 14:20' : 'Aujourd\'hui à 14:20'}</span>
                                        </div>
                                        <div id="an-prev-mention" class="hidden"></div>
                                        <div class="an-dc-embed" id="an-prev-embed">
                                            <div class="an-dc-embed-grid">
                                                <div style="flex:1;min-width:0">
                                                    <div id="an-prev-author" class="hidden" style="font-size:0.74rem;font-weight:700;color:#F2F3F5;margin-bottom:4px"></div>
                                                    <div id="an-prev-title" style="font-size:0.95rem;font-weight:800;color:#fff;margin-bottom:6px;word-break:break-word"></div>
                                                    <div id="an-prev-desc" style="font-size:0.82rem;color:#DBDEE1;line-height:1.45;white-space:pre-wrap;word-break:break-word"></div>
                                                </div>
                                                <img id="an-prev-thumb" class="an-dc-thumb hidden" alt="">
                                            </div>
                                            <div id="an-prev-fields" class="an-dc-fields hidden"></div>
                                            <img class="discord-embed-banner hidden" id="an-prev-img" alt="" style="margin-top:10px;border-radius:8px;max-height:220px;width:100%;object-fit:cover">
                                            <div id="an-prev-footer" style="margin-top:10px;font-size:0.7rem;color:#949BA4;display:flex;align-items:center;gap:6px"></div>
                                        </div>
                                        <div id="an-prev-buttons" class="an-dc-buttons hidden"></div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- SUB-TAB 2: LIVE POLL STUDIO PRO -->
                <div data-ann-pane="poll" style="${annSub === 'poll' ? '' : 'display:none'}">
                    <div class="tk-studio-grid">
                        <div class="card">
                            <div class="card-header">
                                <div>
                                    <h3 class="card-title">📊 ${isEn ? 'Pro Interactive Poll Studio' : 'Studio Sondage Interactif Pro'}</h3>
                                    <div class="muted small">${isEn ? '2 to 6 interactive voting buttons with live progress bars & auto-close.' : '2 à 6 boutons de vote interactifs avec barres de progression & clôture auto.'}</div>
                                </div>
                                <span class="badge badge-success">LIVE</span>
                            </div>

                            <div class="rk-section-box">
                                <div class="rk-section-head"><span>📍 ${isEn ? 'Channel, Duration & Mention' : 'Salon, Durée & Mention'}</span></div>
                                <div class="two-col" style="gap:10px;margin-bottom:8px">
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">${isEn ? 'Channel' : 'Salon cible'}</label>
                                        <select id="poll-chan" class="select">${channelOptions(r.textChannels, '')}</select>
                                    </div>
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">⏱️ ${isEn ? 'Auto-Close Duration' : 'Durée Automatique'}</label>
                                        <select id="poll-mins" class="select">
                                            <option value="0">${isEn ? '♾️ Unlimited' : '♾️ Illimité'}</option>
                                            <option value="15">⏱️ 15 min</option>
                                            <option value="60" selected>⏱️ 1 ${isEn ? 'hour' : 'heure'}</option>
                                            <option value="360">⏱️ 6 ${isEn ? 'hours' : 'heures'}</option>
                                            <option value="1440">⏱️ 24 ${isEn ? 'hours' : 'heures'}</option>
                                            <option value="10080">⏱️ 7 ${isEn ? 'days' : 'jours'}</option>
                                        </select>
                                    </div>
                                </div>
                                <div class="two-col" style="gap:10px">
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">🔔 ${isEn ? 'Mention Role (optional)' : 'Mentionner un Rôle (optionnel)'}</label>
                                        <select id="poll-mention" class="select">
                                            <option value="">${isEn ? '— No mention —' : '— Aucune mention —'}</option>
                                            <option value="here">@here</option>
                                            ${safeMentionRoles.map(ro => `<option value="${esc(ro.id)}">@${esc(ro.name)}</option>`).join('')}
                                        </select>
                                    </div>
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">🌈 ${isEn ? 'Accent Color' : 'Couleur d\'Accent'}</label>
                                        <div class="rk-color-pill">
                                            <input type="color" id="poll-color" value="#38BDF8">
                                            <input type="text" id="poll-color-hex" class="rk-color-hex" maxlength="7" value="#38BDF8">
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div class="rk-section-box">
                                <div class="rk-section-head"><span>❓ ${isEn ? 'Question & Choices (2 to 6)' : 'Question & Choix (2 à 6)'}</span></div>
                                <div class="form-group" style="margin-bottom:8px">
                                    <label class="form-label">${isEn ? 'Poll Question' : 'Question du sondage'}</label>
                                    <input type="text" id="poll-q" class="input" maxlength="250" placeholder="${isEn ? 'Which event should we host this weekend?' : 'Quel événement voulez-vous ce week-end ?'}">
                                </div>
                                <div class="form-group" style="margin-bottom:10px">
                                    <label class="form-label">📝 ${isEn ? 'Description (optional)' : 'Description (optionnel)'}</label>
                                    <input type="text" id="poll-desc" class="input" maxlength="400" placeholder="${isEn ? 'Vote using the buttons below!' : 'Votez en cliquant sur les boutons ci-dessous !'}">
                                </div>
                                <div class="two-col" style="gap:8px">
                                    <input type="text" id="poll-o1" class="input" maxlength="100" placeholder="1️⃣ ${isEn ? 'Choice 1 (required)' : 'Choix 1 (requis)'}">
                                    <input type="text" id="poll-o2" class="input" maxlength="100" placeholder="2️⃣ ${isEn ? 'Choice 2 (required)' : 'Choix 2 (requis)'}">
                                    <input type="text" id="poll-o3" class="input" maxlength="100" placeholder="3️⃣ ${isEn ? 'Choice 3 (optional)' : 'Choix 3 (optionnel)'}">
                                    <input type="text" id="poll-o4" class="input" maxlength="100" placeholder="4️⃣ ${isEn ? 'Choice 4 (optional)' : 'Choix 4 (optionnel)'}">
                                    <input type="text" id="poll-o5" class="input" maxlength="100" placeholder="5️⃣ ${isEn ? 'Choice 5 (optional)' : 'Choix 5 (optionnel)'}">
                                    <input type="text" id="poll-o6" class="input" maxlength="100" placeholder="6️⃣ ${isEn ? 'Choice 6 (optional)' : 'Choix 6 (optionnel)'}">
                                </div>
                            </div>

                            <button class="btn btn-primary btn-full" id="btn-poll-send">📊 ${isEn ? 'Publish Interactive Poll to Discord' : 'Publier le Sondage Interactif sur Discord'}</button>

                            ${(d.polls || []).length ? `
                                <div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--border)">
                                    <div style="font-weight:700;font-size:0.86rem;margin-bottom:10px">📊 ${isEn ? 'Active & Recent Polls' : 'Sondages Actifs & Récents'} (${d.polls.length})</div>
                                    <div class="item-list">
                                        ${d.polls.map(pl => `
                                            <div class="item-row">
                                                <div>
                                                    <strong>📊 ${esc(pl.question)}</strong>
                                                    <span class="badge ${pl.ended ? 'badge-info' : 'badge-success'}" style="margin-left:6px;font-size:0.64rem">${pl.ended ? (isEn ? 'CLOSED' : 'CLÔTURÉ') : (isEn ? 'OPEN' : 'OUVERT')}</span>
                                                    <div class="muted small mono">${esc(pl.id)} • 🗳️ ${Object.keys(pl.votes || {}).length} ${isEn ? 'votes' : 'votes'} • ${(pl.options || []).length} ${isEn ? 'choices' : 'choix'}</div>
                                                </div>
                                                ${!pl.ended ? `<button type="button" class="btn btn-danger btn-sm" data-poll-end="${esc(pl.id)}">🔒 ${isEn ? 'Close' : 'Clôturer'}</button>` : ''}
                                            </div>
                                        `).join('')}
                                    </div>
                                </div>
                            ` : ''}
                        </div>

                        <div class="card tk-preview-sticky">
                            <div class="card-header"><h3 class="card-title">👁️ ${isEn ? 'Live Discord Poll Preview' : 'Aperçu Discord du Sondage'}</h3><span class="badge badge-info">1:1 LIVE</span></div>
                            <div class="rk-discord-stage">
                                <div class="rk-discord-bar"><span id="poll-prev-ch" style="font-weight:700;color:#F2F3F5"># sondages</span><span style="font-size:0.7rem;color:#23A55A;font-weight:700">● INTERACTIF</span></div>
                                <div class="rk-discord-body">
                                    <img class="rk-discord-bot-av" src="assets/logo.png" alt="ShieldGuard">
                                    <div style="flex:1;min-width:0">
                                        <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px"><strong style="color:#fff;font-size:0.86rem">ShieldGuard</strong><span style="background:#5865F2;color:#fff;font-size:0.62rem;font-weight:800;padding:1px 5px;border-radius:4px">APP</span></div>
                                        <div id="poll-prev-mention" class="hidden"></div>
                                        <div class="an-dc-embed" id="poll-prev-embed" style="border-left-color:#38BDF8">
                                            <div id="poll-prev-q" style="font-weight:800;color:#fff;font-size:0.94rem;margin-bottom:6px"></div>
                                            <div id="poll-prev-desc" class="hidden" style="font-size:0.8rem;color:#B5BAC1;margin-bottom:8px"></div>
                                            <div id="poll-prev-opts" style="display:flex;flex-direction:column;gap:8px;font-size:0.8rem;color:#DBDEE1"></div>
                                            <div id="poll-prev-foot" style="margin-top:10px;padding-top:8px;border-top:1px solid rgba(255,255,255,0.08);font-size:0.7rem;color:#949BA4"></div>
                                        </div>
                                        <div id="poll-prev-btns" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px"></div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- SUB-TAB 3: LIVE GIVEAWAY STUDIO PRO -->
                <div data-ann-pane="giveaway" style="${annSub === 'giveaway' ? '' : 'display:none'}">
                    <div class="tk-studio-grid">
                        <div class="card">
                            <div class="card-header">
                                <div>
                                    <h3 class="card-title">🎉 ${isEn ? 'Pro Giveaway Launcher' : 'Studio Giveaway Pro en Direct'}</h3>
                                    <div class="muted small">${isEn ? 'Interactive join button, Booster ×2 luck bonus, banner & auto-draw.' : 'Bouton Participer interactif, bonus Boosters ×2, bannière & tirage auto.'}</div>
                                </div>
                                <span class="badge badge-success">LIVE</span>
                            </div>

                            <div class="rk-section-box">
                                <div class="rk-section-head"><span>🎁 ${isEn ? 'Prize & Channel' : 'Récompense & Salon'}</span></div>
                                <div class="two-col" style="gap:10px;margin-bottom:8px">
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">📍 ${isEn ? 'Channel' : 'Salon cible'}</label>
                                        <select id="gw-chan" class="select">${channelOptions(r.textChannels, '')}</select>
                                    </div>
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">🎁 ${isEn ? 'Prize' : 'Récompense'}</label>
                                        <input type="text" id="gw-prize" class="input" maxlength="180" placeholder="${isEn ? 'Discord Nitro 1 Month' : 'Discord Nitro 1 Mois'}">
                                    </div>
                                </div>
                                <div class="form-group" style="margin:0">
                                    <label class="form-label">📝 ${isEn ? 'Description / Conditions (optional)' : 'Description / Conditions (optionnel)'}</label>
                                    <input type="text" id="gw-desc" class="input" maxlength="400" placeholder="${isEn ? 'Good luck everyone! Winner announced automatically.' : 'Bonne chance à tous ! Gagnant tiré automatiquement.'}">
                                </div>
                            </div>

                            <div class="rk-section-box">
                                <div class="rk-section-head"><span>⏰ ${isEn ? 'Duration, Winners & Rules' : 'Durée, Gagnants & Conditions'}</span></div>
                                <div class="two-col" style="gap:10px;margin-bottom:10px">
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">⏰ ${isEn ? 'Duration (minutes)' : 'Durée (minutes)'}</label>
                                        <input type="number" id="gw-mins" class="input" min="1" max="10080" value="60">
                                        <div style="display:flex;gap:5px;margin-top:6px;flex-wrap:wrap">
                                            ${[[15,'15m'],[60,'1h'],[720,'12h'],[1440,'24h'],[10080,'7j']].map(([m,lbl]) => `<button type="button" class="pill" data-gw-preset="${m}" style="padding:3px 8px;font-size:0.72rem">${lbl}</button>`).join('')}
                                        </div>
                                    </div>
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">🏆 ${isEn ? 'Winners' : 'Nombre de gagnants'}</label>
                                        <input type="number" id="gw-win" class="input" min="1" max="10" value="1">
                                    </div>
                                </div>
                                <div class="two-col" style="gap:10px;margin-bottom:10px">
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">🎭 ${isEn ? 'Required Role (optional)' : 'Rôle Requis (optionnel)'}</label>
                                        <select id="gw-role" class="select">
                                            <option value="">${isEn ? '— Open to everyone —' : '— Ouvert à tous —'}</option>
                                            ${safeMentionRoles.map(ro => `<option value="${esc(ro.id)}">@${esc(ro.name)}</option>`).join('')}
                                        </select>
                                    </div>
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">🔔 ${isEn ? 'Mention Role (optional)' : 'Mentionner un Rôle (optionnel)'}</label>
                                        <select id="gw-mention" class="select">
                                            <option value="">${isEn ? '— No mention —' : '— Aucune mention —'}</option>
                                            <option value="here">@here</option>
                                            ${safeMentionRoles.map(ro => `<option value="${esc(ro.id)}">@${esc(ro.name)}</option>`).join('')}
                                        </select>
                                    </div>
                                </div>
                                <div class="two-col" style="gap:10px;margin-bottom:10px">
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">🌈 ${isEn ? 'Accent Color' : 'Couleur d\'Accent'}</label>
                                        <div class="rk-color-pill">
                                            <input type="color" id="gw-color" value="#F59E0B">
                                            <input type="text" id="gw-color-hex" class="rk-color-hex" maxlength="7" value="#F59E0B">
                                        </div>
                                    </div>
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">🖼️ ${isEn ? 'Banner Image URL (optional)' : 'Bannière Image URL (optionnel)'}</label>
                                        <input type="url" id="gw-img" class="input" placeholder="https://...">
                                    </div>
                                </div>
                                <label class="toggle-row" style="margin:0">
                                    <span style="font-size:0.8rem;font-weight:700">💎 ${isEn ? 'Server Boosters ×2 Luck Bonus' : 'Bonus ×2 Chances pour les Server Boosters'}</span>
                                    <input type="checkbox" id="gw-booster" checked>
                                </label>
                            </div>

                            <button class="btn btn-primary btn-full" id="btn-gw-send">🎉 ${isEn ? 'Start Giveaway on Discord' : 'Lancer le Giveaway sur Discord'}</button>

                            ${(d.giveaways || []).length ? `
                                <div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--border)">
                                    <div style="font-weight:700;font-size:0.86rem;margin-bottom:10px">🎁 ${isEn ? 'Active & Recent Giveaways' : 'Giveaways Actifs & Récents'} (${d.giveaways.length})</div>
                                    <div class="item-list">
                                        ${d.giveaways.map(gw => `
                                            <div class="item-row">
                                                <div>
                                                    <strong>🎁 ${esc(gw.prize)}</strong>
                                                    <span class="badge ${gw.ended ? 'badge-info' : 'badge-success'}" style="margin-left:6px;font-size:0.64rem">${gw.ended ? (isEn ? 'ENDED' : 'TERMINÉ') : (isEn ? 'LIVE' : 'EN COURS')}</span>
                                                    <div class="muted small mono">${esc(gw.id)} • 👥 ${(gw.participants || []).length} ${isEn ? 'entries' : 'participants'} • 🏆 ${gw.winnerCount || 1}</div>
                                                </div>
                                                <div style="display:flex;gap:6px">
                                                    ${!gw.ended
                                                        ? `<button type="button" class="btn btn-danger btn-sm" data-gw-end="${esc(gw.id)}">⏹️ ${isEn ? 'End' : 'Terminer'}</button>`
                                                        : `<button type="button" class="btn btn-secondary btn-sm" data-gw-reroll="${esc(gw.id)}">🎲 Reroll</button>`}
                                                </div>
                                            </div>
                                        `).join('')}
                                    </div>
                                </div>
                            ` : ''}
                        </div>

                        <div class="card tk-preview-sticky">
                            <div class="card-header"><h3 class="card-title">👁️ ${isEn ? 'Live Giveaway Preview' : 'Aperçu Discord du Giveaway'}</h3><span class="badge badge-warning">🎉 1:1 LIVE</span></div>
                            <div class="rk-discord-stage">
                                <div class="rk-discord-bar"><span id="gw-prev-ch" style="font-weight:700;color:#F2F3F5"># giveaways</span><span style="font-size:0.7rem;color:#F59E0B;font-weight:700">● TIRAGE AUTO</span></div>
                                <div class="rk-discord-body">
                                    <img class="rk-discord-bot-av" src="assets/logo.png" alt="ShieldGuard">
                                    <div style="flex:1;min-width:0">
                                        <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px"><strong style="color:#fff;font-size:0.86rem">ShieldGuard</strong><span style="background:#5865F2;color:#fff;font-size:0.62rem;font-weight:800;padding:1px 5px;border-radius:4px">APP</span></div>
                                        <div id="gw-prev-mention" class="hidden"></div>
                                        <div class="an-dc-embed" id="gw-prev-embed" style="border-left-color:#F59E0B">
                                            <div style="font-weight:800;color:#FDE047;font-size:0.96rem;margin-bottom:6px" id="gw-prev-prize">🎉 Discord Nitro 1 Mois</div>
                                            <div id="gw-prev-desc" class="hidden" style="font-size:0.8rem;color:#DBDEE1;margin-bottom:8px"></div>
                                            <div id="gw-prev-meta" style="font-size:0.8rem;color:#DBDEE1;line-height:1.55"></div>
                                            <img id="gw-prev-img" class="discord-embed-banner hidden" alt="" style="margin-top:10px;border-radius:8px;max-height:180px;width:100%;object-fit:cover">
                                            <div style="margin-top:10px;font-size:0.7rem;color:#949BA4">ShieldGuard Giveaways • ${esc(d.guild.name)}</div>
                                        </div>
                                        <div style="margin-top:8px"><span class="an-dc-primary-btn">🎉 ${isEn ? 'Join Giveaway (1)' : 'Participer (1)'}</span></div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            `;

            // Sub-tab switcher
            body.querySelectorAll('[data-ann-sub]').forEach(btn => {
                btn.addEventListener('click', () => {
                    annSub = btn.getAttribute('data-ann-sub');
                    window._sgAnnSub = annSub;
                    body.querySelectorAll('[data-ann-sub]').forEach(b => b.classList.toggle('active', b === btn));
                    body.querySelectorAll('[data-ann-pane]').forEach(p => { p.style.display = p.getAttribute('data-ann-pane') === annSub ? '' : 'none'; });
                });
            });

            // Dynamic fields & buttons editors
            const renderFieldsEditor = () => {
                const box = $('an-fields-list');
                if (!box) return;
                if (!ann.fields.length) {
                    box.innerHTML = `<div class="muted small">${isEn ? 'No custom fields yet.' : 'Aucun champ ajouté.'}</div>`;
                    return;
                }
                box.innerHTML = ann.fields.map((f, idx) => `
                    <div class="an-dynamic-item">
                        <div style="display:flex;gap:6px;align-items:center">
                            <input type="text" class="input" data-f-name="${idx}" maxlength="256" placeholder="${isEn ? 'Field title' : 'Titre du champ'}" value="${esc(f.name)}">
                            <label style="display:flex;align-items:center;gap:4px;font-size:0.72rem;white-space:nowrap;cursor:pointer"><input type="checkbox" data-f-inline="${idx}" ${f.inline ? 'checked' : ''}> ${isEn ? 'Inline' : 'Ligne'}</label>
                            <button type="button" class="btn btn-danger btn-sm" data-f-del="${idx}">✕</button>
                        </div>
                        <input type="text" class="input" data-f-val="${idx}" maxlength="1024" placeholder="${isEn ? 'Field value...' : 'Contenu du champ...'}" value="${esc(f.value)}">
                    </div>
                `).join('');
                box.querySelectorAll('[data-f-name]').forEach(el => el.addEventListener('input', () => { ann.fields[Number(el.dataset.fName)].name = el.value; paintAnn(); }));
                box.querySelectorAll('[data-f-val]').forEach(el => el.addEventListener('input', () => { ann.fields[Number(el.dataset.fVal)].value = el.value; paintAnn(); }));
                box.querySelectorAll('[data-f-inline]').forEach(el => el.addEventListener('change', () => { ann.fields[Number(el.dataset.fInline)].inline = el.checked; paintAnn(); }));
                box.querySelectorAll('[data-f-del]').forEach(el => el.addEventListener('click', () => { ann.fields.splice(Number(el.dataset.fDel), 1); renderFieldsEditor(); paintAnn(); }));
            };

            const renderButtonsEditor = () => {
                const box = $('an-buttons-list');
                if (!box) return;
                if (!ann.buttons.length) {
                    box.innerHTML = `<div class="muted small">${isEn ? 'No link buttons yet.' : 'Aucun bouton lien ajouté.'}</div>`;
                    return;
                }
                box.innerHTML = ann.buttons.map((b, idx) => `
                    <div class="an-dynamic-item" style="grid-template-columns:1fr 1.4fr auto;align-items:center">
                        <input type="text" class="input" data-b-lbl="${idx}" maxlength="60" placeholder="${isEn ? '🌐 Label' : '🌐 Texte du bouton'}" value="${esc(b.label)}">
                        <input type="url" class="input" data-b-url="${idx}" placeholder="https://..." value="${esc(b.url)}">
                        <button type="button" class="btn btn-danger btn-sm" data-b-del="${idx}">✕</button>
                    </div>
                `).join('');
                box.querySelectorAll('[data-b-lbl]').forEach(el => el.addEventListener('input', () => { ann.buttons[Number(el.dataset.bLbl)].label = el.value; paintAnn(); }));
                box.querySelectorAll('[data-b-url]').forEach(el => el.addEventListener('input', () => { ann.buttons[Number(el.dataset.bUrl)].url = el.value; paintAnn(); }));
                box.querySelectorAll('[data-b-del]').forEach(el => el.addEventListener('click', () => { ann.buttons.splice(Number(el.dataset.bDel), 1); renderButtonsEditor(); paintAnn(); }));
            };

            const paintAnn = () => {
                ann.channelId = $('an-chan')?.value || '';
                ann.mentionRoleId = $('an-mention')?.value || '';
                ann.authorName = ($('an-author')?.value || '').trim();
                ann.title = $('an-title')?.value || '';
                ann.titleUrl = ($('an-title-url')?.value || '').trim();
                ann.message = $('an-msg')?.value || '';
                ann.color = $('an-color-txt')?.value || '#38BDF8';
                ann.thumbnail = ($('an-thumb')?.value || '').trim();
                ann.image = ($('an-img')?.value || '').trim();
                ann.footerText = ($('an-footer')?.value || '').trim();
                ann.showTimestamp = $('an-ts')?.checked !== false;

                const chFound = (r.textChannels || []).find(x => x.id === ann.channelId);
                if ($('an-prev-ch')) $('an-prev-ch').textContent = `# ${chFound ? chFound.name : 'annonces'}`;

                const mentionEl = $('an-prev-mention');
                if (mentionEl) {
                    if (ann.mentionRoleId === 'here') {
                        mentionEl.innerHTML = '<span class="an-dc-mention">@here</span>';
                        mentionEl.classList.remove('hidden');
                    } else if (ann.mentionRoleId) {
                        const rObj = safeMentionRoles.find(x => x.id === ann.mentionRoleId);
                        mentionEl.innerHTML = `<span class="an-dc-mention">@${esc(rObj ? rObj.name : 'Role')}</span>`;
                        mentionEl.classList.remove('hidden');
                    } else {
                        mentionEl.classList.add('hidden');
                    }
                }

                $('an-prev-embed').style.borderLeftColor = ann.color;
                const authEl = $('an-prev-author');
                if (authEl) {
                    if (ann.authorName) { authEl.textContent = ann.authorName; authEl.classList.remove('hidden'); }
                    else authEl.classList.add('hidden');
                }
                const titleEl = $('an-prev-title');
                if (titleEl) {
                    const tText = ann.title || (isEn ? 'Your announcement title' : 'Titre de votre annonce');
                    if (ann.titleUrl && /^https?:\/\//i.test(ann.titleUrl)) {
                        titleEl.innerHTML = `<a href="${esc(ann.titleUrl)}" target="_blank" rel="noopener" style="color:#00A8FC;text-decoration:none">${esc(tText)}</a>`;
                    } else {
                        titleEl.textContent = tText;
                    }
                }
                $('an-prev-desc').innerHTML = renderMdPreview(ann.message || (isEn ? 'Your message with **Markdown** appears here in real time.' : 'Votre message avec **Markdown** apparaît ici en temps réel.'));

                const thumbEl = $('an-prev-thumb');
                if (thumbEl) {
                    if (ann.thumbnail && /^https?:\/\//i.test(ann.thumbnail)) { thumbEl.src = ann.thumbnail; thumbEl.classList.remove('hidden'); }
                    else thumbEl.classList.add('hidden');
                }
                const imgEl = $('an-prev-img');
                if (imgEl) {
                    if (ann.image && /^https?:\/\//i.test(ann.image)) { imgEl.src = ann.image; imgEl.classList.remove('hidden'); }
                    else imgEl.classList.add('hidden');
                }

                const fieldsEl = $('an-prev-fields');
                if (fieldsEl) {
                    const validF = ann.fields.filter(f => f.name.trim() || f.value.trim());
                    if (validF.length) {
                        fieldsEl.innerHTML = validF.map(f => `
                            <div class="${f.inline ? '' : 'an-dc-field-full'}">
                                <div class="an-dc-field-name">${esc(f.name || 'Champ')}</div>
                                <div class="an-dc-field-val">${renderMdPreview(f.value || '—')}</div>
                            </div>
                        `).join('');
                        fieldsEl.classList.remove('hidden');
                    } else fieldsEl.classList.add('hidden');
                }

                const footEl = $('an-prev-footer');
                if (footEl) {
                    const baseFoot = ann.footerText || `ShieldGuard • ${session?.user?.globalName || 'Web Dashboard'}`;
                    footEl.textContent = ann.showTimestamp ? `${baseFoot} • ${isEn ? 'Today at 14:20' : 'Aujourd\'hui à 14:20'}` : baseFoot;
                }

                const btnsEl = $('an-prev-buttons');
                if (btnsEl) {
                    const validB = ann.buttons.filter(b => b.label.trim() && /^https?:\/\//i.test(b.url.trim()));
                    if (validB.length) {
                        btnsEl.innerHTML = validB.map(b => `<a href="${esc(b.url)}" target="_blank" rel="noopener" class="an-dc-link-btn">${esc(b.label)} <span style="opacity:0.75">↗</span></a>`).join('');
                        btnsEl.classList.remove('hidden');
                    } else btnsEl.classList.add('hidden');
                }
            };

            // Templates 1-click
            body.querySelectorAll('[data-an-tpl]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const tpl = ANN_TEMPLATES[btn.getAttribute('data-an-tpl')];
                    if (!tpl) return;
                    if ($('an-author')) $('an-author').value = tpl.authorName || '';
                    if ($('an-title')) $('an-title').value = tpl.title || '';
                    if ($('an-msg')) $('an-msg').value = tpl.message || '';
                    if ($('an-color')) $('an-color').value = tpl.color || '#38BDF8';
                    if ($('an-color-txt')) $('an-color-txt').value = tpl.color || '#38BDF8';
                    ann.fields = (tpl.fields || []).map(f => ({ ...f }));
                    ann.buttons = (tpl.buttons || []).map(b => ({ ...b }));
                    renderFieldsEditor();
                    renderButtonsEditor();
                    paintAnn();
                    toast(`✨ ${isEn ? 'Template loaded!' : 'Modèle chargé !'}`);
                });
            });

            // Markdown toolbar
            body.querySelectorAll('[data-md-wrap]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const ta = $('an-msg');
                    if (!ta) return;
                    const rawWrap = btn.getAttribute('data-md-wrap');
                    const [pre, post] = rawWrap === 'CODE' ? ['`', '`'] : rawWrap.split('|');
                    const start = ta.selectionStart || 0;
                    const end = ta.selectionEnd || 0;
                    const sel = ta.value.slice(start, end) || (isEn ? 'text' : 'texte');
                    ta.value = ta.value.slice(0, start) + pre + sel + post + ta.value.slice(end);
                    ta.focus();
                    paintAnn();
                });
            });

            $('btn-an-add-field')?.addEventListener('click', () => {
                if (ann.fields.length >= 6) return toast(isEn ? 'Maximum 6 fields.' : 'Maximum 6 champs.', 'error');
                ann.fields.push({ name: '', value: '', inline: true });
                renderFieldsEditor();
                paintAnn();
            });
            $('btn-an-add-btn')?.addEventListener('click', () => {
                if (ann.buttons.length >= 3) return toast(isEn ? 'Maximum 3 buttons.' : 'Maximum 3 boutons.', 'error');
                ann.buttons.push({ label: '', url: '' });
                renderButtonsEditor();
                paintAnn();
            });
            $('an-clear-all')?.addEventListener('click', () => {
                ['an-author', 'an-title', 'an-title-url', 'an-msg', 'an-thumb', 'an-img', 'an-footer'].forEach(id => { if ($(id)) $(id).value = ''; });
                if ($('an-mention')) $('an-mention').value = '';
                ann.fields = []; ann.buttons = [];
                renderFieldsEditor(); renderButtonsEditor(); paintAnn();
            });

            body.querySelectorAll('[data-an-swatch]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const col = btn.getAttribute('data-an-swatch');
                    if ($('an-color')) $('an-color').value = col;
                    if ($('an-color-txt')) $('an-color-txt').value = col;
                    paintAnn();
                });
            });
            ['an-chan', 'an-mention', 'an-author', 'an-title', 'an-title-url', 'an-msg', 'an-color-txt', 'an-thumb', 'an-img', 'an-footer', 'an-ts'].forEach(id => {
                $(id)?.addEventListener('input', paintAnn);
                $(id)?.addEventListener('change', paintAnn);
            });
            $('an-color')?.addEventListener('input', (e) => { $('an-color-txt').value = e.target.value.toUpperCase(); paintAnn(); });

            renderFieldsEditor();
            renderButtonsEditor();
            paintAnn();

            $('an-send')?.addEventListener('click', async () => {
                if (!ann.channelId) return toast(isEn ? 'Choose a channel.' : 'Choisissez un salon.', 'error');
                if (!ann.title.trim() && !ann.message.trim() && !ann.fields.length) return toast(isEn ? 'Write something first.' : 'Écrivez un message.', 'error');
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'send_announcement', ...ann });
                    toast(isEn ? '📢 Announcement published to Discord!' : '📢 Annonce publiée en direct sur Discord !');
                } catch (err) { toast(err.message, 'error'); }
            });

            // Mode V2 Pro vs Classic Embed + Custom Drafts
            const DRAFTS_KEY = 'sg_ann_drafts_' + activeGuildId;
            const loadDrafts = () => { try { return JSON.parse(localStorage.getItem(DRAFTS_KEY) || '[]'); } catch { return []; } };
            const saveDrafts = (arr) => { try { localStorage.setItem(DRAFTS_KEY, JSON.stringify(arr.slice(0, 6))); } catch {} };
            const renderDrafts = () => {
                const wrap = $('an-drafts-wrap');
                if (!wrap) return;
                const list = loadDrafts();
                if (!list.length) { wrap.innerHTML = ''; return; }
                wrap.innerHTML = list.map((dr, i) => `<span class="an-draft-chip" data-load-draft="${i}">📄 ${esc(dr.name)} <button type="button" data-del-draft="${i}">×</button></span>`).join('');
                wrap.querySelectorAll('[data-load-draft]').forEach(el => el.addEventListener('click', (e) => {
                    if (e.target.hasAttribute('data-del-draft')) return;
                    const dr = loadDrafts()[Number(el.dataset.loadDraft)];
                    if (!dr) return;
                    if ($('an-author')) $('an-author').value = dr.authorName || '';
                    if ($('an-title')) $('an-title').value = dr.title || '';
                    if ($('an-title-url')) $('an-title-url').value = dr.titleUrl || '';
                    if ($('an-msg')) $('an-msg').value = dr.message || '';
                    if ($('an-color')) $('an-color').value = dr.color || '#38BDF8';
                    if ($('an-color-txt')) $('an-color-txt').value = dr.color || '#38BDF8';
                    if ($('an-thumb')) $('an-thumb').value = dr.thumbnail || '';
                    if ($('an-img')) $('an-img').value = dr.image || '';
                    if ($('an-footer')) $('an-footer').value = dr.footerText || '';
                    ann.fields = (dr.fields || []).map(f => ({ ...f }));
                    ann.buttons = (dr.buttons || []).map(b => ({ ...b }));
                    renderFieldsEditor(); renderButtonsEditor(); paintAnn();
                    toast(`📄 ${isEn ? 'Draft loaded!' : 'Modèle chargé !'}`);
                }));
                wrap.querySelectorAll('[data-del-draft]').forEach(btn => btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const list2 = loadDrafts();
                    list2.splice(Number(btn.dataset.delDraft), 1);
                    saveDrafts(list2);
                    renderDrafts();
                }));
            };
            renderDrafts();

            $('an-save-draft')?.addEventListener('click', () => {
                const name = (ann.title || ann.authorName || 'Modèle').slice(0, 26);
                const list = loadDrafts();
                list.unshift({ name, ...ann });
                saveDrafts(list);
                renderDrafts();
                toast(`💾 ${isEn ? 'Saved to your templates!' : 'Sauvegardé dans vos modèles !'}`);
            });
            const syncRenderStyle = () => {
                $('an-mode-v2')?.classList.toggle('active', ann.useComponentsV2);
                $('an-mode-embed')?.classList.toggle('active', !ann.useComponentsV2);
                const emb = $('an-prev-embed');
                if (emb) {
                    emb.className = ann.useComponentsV2 ? 'an-dc-v2' : 'an-dc-embed';
                    emb.style.borderLeftColor = ann.color;
                }
            };
            $('an-mode-v2')?.addEventListener('click', () => { ann.useComponentsV2 = true; syncRenderStyle(); });
            $('an-mode-embed')?.addEventListener('click', () => { ann.useComponentsV2 = false; syncRenderStyle(); });
            syncRenderStyle();

            // Poll Live Preview & Send (up to 6 options, progress bars & interactive buttons)
            const paintPoll = () => {
                const ch = (r.textChannels || []).find(x => x.id === $('poll-chan')?.value);
                if ($('poll-prev-ch')) $('poll-prev-ch').textContent = `# ${ch ? ch.name : 'sondages'}`;
                const pCol = $('poll-color')?.value || '#38BDF8';
                if ($('poll-color-hex') && document.activeElement !== $('poll-color-hex')) $('poll-color-hex').value = pCol.toUpperCase();
                if ($('poll-prev-embed')) $('poll-prev-embed').style.borderLeftColor = pCol;

                const mVal = $('poll-mention')?.value || '';
                const mEl = $('poll-prev-mention');
                if (mEl) {
                    if (mVal === 'here') { mEl.innerHTML = '<span class="an-dc-mention">@here</span>'; mEl.classList.remove('hidden'); }
                    else if (mVal) {
                        const rObj = safeMentionRoles.find(x => x.id === mVal);
                        mEl.innerHTML = `<span class="an-dc-mention">@${esc(rObj ? rObj.name : 'Role')}</span>`;
                        mEl.classList.remove('hidden');
                    } else mEl.classList.add('hidden');
                }

                const q = ($('poll-q')?.value || '').trim() || (isEn ? 'Which event should we host this weekend?' : 'Quel événement voulez-vous ce week-end ?');
                const desc = ($('poll-desc')?.value || '').trim();
                const opts = ['poll-o1', 'poll-o2', 'poll-o3', 'poll-o4', 'poll-o5', 'poll-o6'].map(id => ($(id)?.value || '').trim()).filter(Boolean);
                const dispOpts = opts.length ? opts : [isEn ? 'Gaming Tournament' : 'Tournoi Gaming', isEn ? 'Movie Night' : 'Soirée Cinéma'];
                const nums = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣'];
                const samplePcts = [55, 30, 15, 0, 0, 0];

                if ($('poll-prev-q')) $('poll-prev-q').textContent = '📊 ' + q;
                const dEl = $('poll-prev-desc');
                if (dEl) { if (desc) { dEl.textContent = desc; dEl.classList.remove('hidden'); } else dEl.classList.add('hidden'); }
                if ($('poll-prev-opts')) $('poll-prev-opts').innerHTML = dispOpts.map((o, i) => {
                    const pct = i < 2 ? samplePcts[i] : 0;
                    const filled = Math.round(pct / 10);
                    const bar = '▰'.repeat(filled) + '▱'.repeat(10 - filled);
                    return `<div><div>${nums[i]} <strong>${esc(o)}</strong></div><div style="margin-top:2px"><span class="an-poll-bar">${bar}</span><strong>${pct}%</strong></div></div>`;
                }).join('');
                if ($('poll-prev-btns')) $('poll-prev-btns').innerHTML = dispOpts.map((o, i) => `<span class="an-dc-primary-btn">${nums[i]} ${esc(o.slice(0, 22))}</span>`).join('');
                const mins = Number($('poll-mins')?.value || 0);
                if ($('poll-prev-foot')) $('poll-prev-foot').textContent = mins > 0
                    ? (isEn ? `⏳ Auto-closes in ${mins} min • ShieldGuard Polls` : `⏳ Clôture auto dans ${mins} min • ShieldGuard Polls`)
                    : (isEn ? '🟢 Open Poll • ShieldGuard Polls' : '🟢 Sondage Ouvert • ShieldGuard Polls');
            };
            ['poll-chan', 'poll-mins', 'poll-mention', 'poll-color', 'poll-q', 'poll-desc', 'poll-o1', 'poll-o2', 'poll-o3', 'poll-o4', 'poll-o5', 'poll-o6'].forEach(id => {
                $(id)?.addEventListener('input', paintPoll);
                $(id)?.addEventListener('change', paintPoll);
            });
            $('poll-color-hex')?.addEventListener('input', (e) => { if (/^#[0-9A-Fa-f]{6}$/.test(e.target.value.trim()) && $('poll-color')) { $('poll-color').value = e.target.value.trim(); paintPoll(); } });
            paintPoll();

            $('btn-poll-send')?.addEventListener('click', async () => {
                const channelId = $('poll-chan')?.value;
                const question = $('poll-q')?.value.trim();
                const description = $('poll-desc')?.value.trim() || '';
                const color = $('poll-color')?.value || '#38BDF8';
                const mentionRoleId = $('poll-mention')?.value || null;
                const options = ['poll-o1', 'poll-o2', 'poll-o3', 'poll-o4', 'poll-o5', 'poll-o6'].map(id => $(id)?.value.trim()).filter(Boolean);
                const minutes = Number($('poll-mins')?.value || 0);
                if (!channelId) return toast(isEn ? 'Choose a channel.' : 'Choisissez un salon.', 'error');
                if (!question || options.length < 2) return toast(isEn ? 'Enter a question and at least 2 choices.' : 'Entrez une question et au moins 2 choix.', 'error');
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'create_poll', channelId, question, description, color, mentionRoleId, options, minutes });
                    toast(isEn ? '📊 Interactive poll published to Discord!' : '📊 Sondage interactif publié sur Discord !');
                    $('poll-q').value = '';
                    if ($('poll-desc')) $('poll-desc').value = '';
                    ['poll-o1', 'poll-o2', 'poll-o3', 'poll-o4', 'poll-o5', 'poll-o6'].forEach(id => { if ($(id)) $(id).value = ''; });
                    paintPoll();
                } catch (err) { toast(err.message, 'error'); }
            });
            body.querySelectorAll('[data-poll-end]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const pollId = btn.getAttribute('data-poll-end');
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'poll_end', pollId });
                        toast(`🔒 ${isEn ? 'Poll closed on Discord!' : 'Sondage clôturé sur Discord !'}`);
                        renderDashTabBody();
                    } catch (err) { toast(err.message, 'error'); }
                });
            });

            // Giveaway Live Preview & Send
            const paintGw = () => {
                const ch = (r.textChannels || []).find(x => x.id === $('gw-chan')?.value);
                if ($('gw-prev-ch')) $('gw-prev-ch').textContent = `# ${ch ? ch.name : 'giveaways'}`;
                const gCol = $('gw-color')?.value || '#F59E0B';
                if ($('gw-color-hex') && document.activeElement !== $('gw-color-hex')) $('gw-color-hex').value = gCol.toUpperCase();
                if ($('gw-prev-embed')) $('gw-prev-embed').style.borderLeftColor = gCol;

                const mVal = $('gw-mention')?.value || '';
                const mEl = $('gw-prev-mention');
                if (mEl) {
                    if (mVal === 'here') { mEl.innerHTML = '<span class="an-dc-mention">@here</span>'; mEl.classList.remove('hidden'); }
                    else if (mVal) {
                        const rObj = safeMentionRoles.find(x => x.id === mVal);
                        mEl.innerHTML = `<span class="an-dc-mention">@${esc(rObj ? rObj.name : 'Role')}</span>`;
                        mEl.classList.remove('hidden');
                    } else mEl.classList.add('hidden');
                }

                const prize = ($('gw-prize')?.value || '').trim() || (isEn ? 'Discord Nitro 1 Month' : 'Discord Nitro 1 Mois');
                const desc = ($('gw-desc')?.value || '').trim();
                const mins = Math.max(1, Number($('gw-mins')?.value || 60));
                const wins = Math.max(1, Number($('gw-win')?.value || 1));
                const roleId = $('gw-role')?.value || '';
                const booster = $('gw-booster')?.checked;
                const imgUrl = ($('gw-img')?.value || '').trim();
                const rObj = safeMentionRoles.find(x => x.id === roleId);

                if ($('gw-prev-prize')) $('gw-prev-prize').textContent = '🎉 ' + prize;
                const dEl = $('gw-prev-desc');
                if (dEl) { if (desc) { dEl.textContent = desc; dEl.classList.remove('hidden'); } else dEl.classList.add('hidden'); }
                const iEl = $('gw-prev-img');
                if (iEl) { if (imgUrl && /^https?:\/\//i.test(imgUrl)) { iEl.src = imgUrl; iEl.classList.remove('hidden'); } else iEl.classList.add('hidden'); }
                if ($('gw-prev-meta')) $('gw-prev-meta').innerHTML =
                    `<div>🏆 ${isEn ? 'Winners' : 'Gagnants'} : <strong>${wins}</strong></div>` +
                    `<div>⏰ ${isEn ? 'Duration' : 'Durée'} : <strong>${mins} min</strong></div>` +
                    (rObj ? `<div>🔒 ${isEn ? 'Required Role' : 'Rôle requis'} : <span class="an-dc-mention" style="margin:0">@${esc(rObj.name)}</span></div>` : '') +
                    (booster ? `<div>💎 ${isEn ? 'Server Boosters' : 'Boosters Serveur'} : <strong style="color:#F472B6">×2 ${isEn ? 'Luck Bonus' : 'Chances Bonus'}</strong></div>` : '');
            };
            ['gw-chan', 'gw-prize', 'gw-desc', 'gw-mins', 'gw-win', 'gw-role', 'gw-mention', 'gw-color', 'gw-img', 'gw-booster'].forEach(id => {
                $(id)?.addEventListener('input', paintGw);
                $(id)?.addEventListener('change', paintGw);
            });
            $('gw-color-hex')?.addEventListener('input', (e) => { if (/^#[0-9A-Fa-f]{6}$/.test(e.target.value.trim()) && $('gw-color')) { $('gw-color').value = e.target.value.trim(); paintGw(); } });
            body.querySelectorAll('[data-gw-preset]').forEach(btn => {
                btn.addEventListener('click', () => {
                    if ($('gw-mins')) $('gw-mins').value = btn.getAttribute('data-gw-preset');
                    paintGw();
                });
            });
            paintGw();

            $('btn-gw-send')?.addEventListener('click', async () => {
                const channelId = $('gw-chan')?.value;
                const prize = $('gw-prize')?.value.trim();
                const description = $('gw-desc')?.value.trim() || '';
                const minutes = Number($('gw-mins')?.value || 60);
                const winners = Number($('gw-win')?.value || 1);
                const requiredRoleId = $('gw-role')?.value || null;
                const mentionRoleId = $('gw-mention')?.value || null;
                const color = $('gw-color')?.value || '#F59E0B';
                const image = ($('gw-img')?.value || '').trim();
                const boosterBonus = Boolean($('gw-booster')?.checked);
                if (!channelId) return toast(isEn ? 'Choose a channel.' : 'Choisissez un salon.', 'error');
                if (!prize) return toast(isEn ? 'Enter a prize.' : 'Entrez une récompense.', 'error');
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'create_giveaway', channelId, prize, description, minutes, winners, requiredRoleId, mentionRoleId, color, image, boosterBonus });
                    toast(isEn ? `🎉 Giveaway "${prize}" launched on Discord!` : `🎉 Giveaway "${prize}" lancé en direct sur Discord !`);
                    $('gw-prize').value = '';
                    paintGw();
                } catch (err) { toast(err.message, 'error'); }
            });
            body.querySelectorAll('[data-gw-end]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const giveawayId = btn.getAttribute('data-gw-end');
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'giveaway_end', giveawayId });
                        toast(`⏹️ Giveaway ${giveawayId} terminé sur Discord !`);
                        renderDashTabBody();
                    } catch (err) { toast(err.message, 'error'); }
                });
            });
            body.querySelectorAll('[data-gw-reroll]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const giveawayId = btn.getAttribute('data-gw-reroll');
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'giveaway_reroll', giveawayId });
                        toast(`🎲 Nouveau gagnant tiré pour ${giveawayId} !`);
                        renderDashTabBody();
                    } catch (err) { toast(err.message, 'error'); }
                });
            });
            return;
        }

        // ------------------------------------------
        // TAB: PREMIUM & VIP ELITE CONTROL CENTER
        // ------------------------------------------
        if (activeTab === 'premium_config') {
            const sub = d.subscription || { tier: 'starter', plan: { name: 'Starter', badge: '🛡️ Starter', features: [] }, expiresAt: null };
            const pc = d.premiumConfig || {};
            const isPrem = sub.tier === 'premium' || sub.tier === 'vip';
            const isVip = sub.tier === 'vip';
            const expStr = sub.tier === 'starter'
                ? (isEn ? 'Free Forever' : 'Gratuit à vie')
                : (sub.expiresAt ? new Date(sub.expiresAt).toLocaleDateString(isEn ? 'en-US' : 'fr-FR') : (isEn ? '♾️ Lifetime' : '♾️ À vie'));
            const apiEndpoint = `${CFG.API_URL}/api/v1/guilds/${activeGuildId}/webhook`;

            body.innerHTML = `
                <!-- PLAN STATUS & LICENSE ACTIVATION -->
                <div class="card" style="border-color:${isVip ? 'rgba(245,196,67,0.45)' : (isPrem ? 'rgba(237,66,69,0.45)' : 'var(--border)')}">
                    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:14px">
                        <div>
                            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                                <h2 style="margin:0;font-size:1.3rem">${esc(sub.plan?.badge || '🛡️ Starter')}</h2>
                                <span class="badge ${isVip ? 'badge-warn' : (isPrem ? 'badge-success' : 'badge-info')}">${sub.tier.toUpperCase()} • ${esc(expStr)}</span>
                            </div>
                            <p class="muted small" style="margin:6px 0 0">${isEn ? 'Activate a Premium or VIP Elite license key to unlock AI Moderation, Auto Cloud Backups, HTML Transcripts, Custom Branding, Global Banlist & Private API.' : 'Activez une clé de licence Premium ou VIP Elite pour débloquer l\'Auto-Mod IA, Backups Cloud Auto, Transcripts HTML, Bot Personnalisé, Global Banlist et l\'API Privée FiveM/Roblox.'}</p>
                        </div>
                        <a href="#premium" class="btn btn-secondary btn-sm">👑 ${isEn ? 'View Plans' : 'Voir les Offres'}</a>
                    </div>
                    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:16px;padding-top:14px;border-top:1px solid rgba(255,255,255,0.08);align-items:center">
                        <input type="text" id="prem-license-key" class="input mono" style="max-width:260px" placeholder="SG-PREM-XXXX-XXXX-XXXX">
                        <button type="button" class="btn btn-primary btn-sm" id="btn-redeem-key">🔑 ${isEn ? 'Activate Key' : 'Activer la Clé'}</button>
                        <button type="button" class="btn btn-secondary btn-sm" id="btn-dash-paypal-7d" style="border-color:rgba(74,222,128,0.5);color:#4ADE80">🔑 ${isEn ? '7-Day Key ($3)' : 'Clé 7 Jours (3$)'}</button>
                        <button type="button" class="btn btn-secondary btn-sm" id="btn-dash-paypal-prem" style="border-color:rgba(237,66,69,0.5)">💳 ${isEn ? 'Premium ($3.74 -25%)' : 'Premium (3.74$ -25%)'}</button>
                        <button type="button" class="btn btn-secondary btn-sm" id="btn-dash-paypal-vip" style="border-color:rgba(245,196,67,0.55);color:#FDE047">👑 ${isEn ? 'VIP ($7.49 -25%)' : 'VIP Elite (7.49$ -25%)'}</button>
                    </div>
                </div>

                <!-- PREMIUM FEATURES: AI MOD, AUTO BACKUPS & HTML TRANSCRIPTS -->
                <div class="grid-2" style="gap:16px">
                    <div class="card">
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
                            <h3 style="margin:0;font-size:1.05rem">🧠 ${isEn ? 'Real-Time AI Moderation' : 'Auto-Modération IA Temps Réel'}</h3>
                            <span class="badge ${isPrem ? 'badge-success' : 'badge-warn'}">${isPrem ? 'UNLOCKED' : 'PREMIUM'}</span>
                        </div>
                        <p class="muted small" style="margin:0 0 12px">${isEn ? 'Detects toxicity, harassment, crypto/Nitro scams & social engineering in FR/EN.' : 'Détecte toxicité, harcèlement, arnaques Nitro/crypto et ingénierie sociale en FR/EN.'}</p>
                        <label style="display:flex;align-items:center;gap:8px;margin-bottom:12px;cursor:pointer">
                            <input type="checkbox" id="pc-aimod-on" ${pc.aiModEnabled ? 'checked' : ''} ${!isPrem ? 'disabled' : ''}>
                            <span>${isEn ? 'Enable AI Moderation Engine' : 'Activer le moteur Auto-Modération IA'}</span>
                        </label>
                        <div class="grid-2" style="gap:10px">
                            <div>
                                <label class="label">${isEn ? 'Sensitivity' : 'Sensibilité'}</label>
                                <select id="pc-aimod-sens" class="select" ${!isPrem ? 'disabled' : ''}>
                                    <option value="low" ${pc.aiModSensitivity === 'low' ? 'selected' : ''}>🟢 Basse (Menaces graves)</option>
                                    <option value="medium" ${(pc.aiModSensitivity || 'medium') === 'medium' ? 'selected' : ''}>🟡 Équilibrée (Recommandé)</option>
                                    <option value="strict" ${pc.aiModSensitivity === 'strict' ? 'selected' : ''}>🔴 Stricte (Tolérance zéro)</option>
                                </select>
                            </div>
                            <div>
                                <label class="label">${isEn ? 'Sanction' : 'Action'}</label>
                                <select id="pc-aimod-act" class="select" ${!isPrem ? 'disabled' : ''}>
                                    <option value="delete" ${pc.aiModAction === 'delete' ? 'selected' : ''}>🗑️ Supprimer + Warn</option>
                                    <option value="timeout" ${(pc.aiModAction || 'timeout') === 'timeout' ? 'selected' : ''}>🔇 Timeout 15 min</option>
                                    <option value="quarantine" ${pc.aiModAction === 'quarantine' ? 'selected' : ''}>🔒 Quarantaine Auto</option>
                                </select>
                            </div>
                        </div>
                    
                        <div class="sg-ai-telemetry" style="margin-top:12px;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.07);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
                            <span class="small">🛡️ <strong>${Number(pc.aiStats?.blocked || 0)}</strong> ${isEn ? 'threats blocked live' : 'menaces bloquées en direct'}</span>
                            <div class="sg-chip-list" style="margin:0">
                                ${Object.entries(pc.aiStats?.categories || {}).slice(0, 4).map(([cat, cnt]) => `<span class="sg-chip mono">${esc(cat)}: ${cnt}</span>`).join('') || `<span class="muted small">${isEn ? 'Anti-evasion & phishing active' : 'Anti-évasion & phishing actifs'}</span>`}
                            </div>
                        </div></div>

                    <div class="card">
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
                            <h3 style="margin:0;font-size:1.05rem">💾 ${isEn ? 'Auto Cloud Backups & HTML Transcripts' : 'Backups Auto Cloud & Transcripts HTML'}</h3>
                            <span class="badge ${isPrem ? 'badge-success' : 'badge-warn'}">${isPrem ? 'UNLOCKED' : 'PREMIUM'}</span>
                        </div>
                        <label style="display:flex;align-items:center;gap:8px;margin-bottom:10px;cursor:pointer">
                            <input type="checkbox" id="pc-backup-on" ${pc.autoBackupEnabled ? 'checked' : ''} ${!isPrem ? 'disabled' : ''}>
                            <span>${isEn ? 'Enable Scheduled Auto-Backups' : 'Activer les Backups Cloud Automatiques'}</span>
                        </label>
                        <div style="margin-bottom:14px">
                            <label class="label">${isEn ? 'Backup Frequency' : 'Fréquence des sauvegardes'}</label>
                            <select id="pc-backup-hrs" class="select" ${!isPrem ? 'disabled' : ''}>
                                ${isVip ? `<option value="1" ${Number(pc.autoBackupHours) === 1 ? 'selected' : ''}>⚡ Toutes les 1 heure (VIP Elite)</option>` : ''}
                                <option value="6" ${Number(pc.autoBackupHours || 6) === 6 ? 'selected' : ''}>💾 Toutes les 6 heures (Premium)</option>
                                <option value="12" ${Number(pc.autoBackupHours) === 12 ? 'selected' : ''}>💾 Toutes les 12 heures</option>
                                <option value="24" ${Number(pc.autoBackupHours) === 24 ? 'selected' : ''}>💾 Toutes les 24 heures</option>
                            </select>
                        </div>
                        <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
                            <input type="checkbox" id="pc-html-tk" ${pc.htmlTranscripts !== false ? 'checked' : ''} ${!isPrem ? 'disabled' : ''}>
                            <span>📄 ${isEn ? 'Generate Styled HTML Ticket Archives' : 'Générer les Transcripts Tickets en HTML Pro'} (${(pc.savedTranscripts || []).length} archivé(s))</span>
                        </label>
                        ${(pc.savedTranscripts || []).length ? `
                            <div class="sg-chip-list" style="margin-top:10px">
                                ${pc.savedTranscripts.slice(0, 6).map(fn => `
                                    <a href="${esc(CFG.API_URL)}/api/guilds/${esc(activeGuildId)}/transcripts/${encodeURIComponent(fn)}" target="_blank" rel="noopener" class="sg-chip" style="text-decoration:none;color:#93c5fd">📄 ${esc(fn.replace(/-\d+\.html$/, ''))} ↗</a>
                                `).join('')}
                            </div>
                        ` : ''}
                    </div>
                </div>

                <!-- VIP ELITE FEATURES: BRANDING & GLOBAL BANLIST -->
                <div class="grid-2" style="gap:16px">
                    <div class="card">
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
                            <h3 style="margin:0;font-size:1.05rem">🤖 ${isEn ? 'Custom Bot Branding' : 'Bot 100% Personnalisé (Branding)'}</h3>
                            <span class="badge ${isVip ? 'badge-success' : 'badge-warn'}">${isVip ? 'VIP ACTIVE' : 'VIP ELITE'}</span>
                        </div>
                        <div style="display:grid;gap:10px">
                            <div>
                                <label class="label">${isEn ? 'Custom Bot Nickname on Server' : 'Nom personnalisé du Bot sur ce serveur'}</label>
                                <input type="text" id="pc-bot-name" class="input" maxlength="32" value="${esc(pc.customBotName || '')}" placeholder="Ex: MonServeur Protect" ${!isVip ? 'disabled' : ''}>
                            </div>
                            <div class="grid-2" style="gap:10px">
                                <div>
                                    <label class="label">${isEn ? 'Embed Accent Color' : 'Couleur des Embeds'}</label>
                                    <input type="color" id="pc-bot-color" class="input" style="height:40px;padding:4px" value="${esc(pc.customBotColor || '#ED4245')}" ${!isVip ? 'disabled' : ''}>
                                </div>
                                <div>
                                    <label class="label">${isEn ? 'Custom Embed Footer' : 'Texte Footer Personnalisé'}</label>
                                    <input type="text" id="pc-bot-footer" class="input" maxlength="80" value="${esc(pc.customBotFooter || '')}" placeholder="MonServeur • Sécurité" ${!isVip ? 'disabled' : ''}>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div class="card">
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
                            <h3 style="margin:0;font-size:1.05rem">🛡️ ${isEn ? 'Predictive AI Anti-Raid & Global Banlist' : 'Anti-Raid IA Prédictif & Global Banlist'}</h3>
                            <span class="badge ${isVip ? 'badge-success' : 'badge-warn'}">${isVip ? 'VIP ACTIVE' : 'VIP ELITE'}</span>
                        </div>
                        <label style="display:flex;align-items:center;gap:8px;margin-bottom:8px;cursor:pointer">
                            <input type="checkbox" id="pc-pred-raid" ${pc.predictiveAntiRaid ? 'checked' : ''} ${!isVip ? 'disabled' : ''}>
                            <span>🧠 ${isEn ? 'Predictive AI Alt/Raid Risk Scoring (0-100)' : 'Anti-Raid IA Prédictif (Score de risque 0-100 sur nouveaux comptes)'}</span>
                        </label>
                        <label style="display:flex;align-items:center;gap:8px;margin-bottom:12px;cursor:pointer">
                            <input type="checkbox" id="pc-gban-on" ${pc.globalBanlistEnabled ? 'checked' : ''} ${!isVip ? 'disabled' : ''}>
                            <span>${isEn ? 'Auto-ban known raiders on join' : 'Bannir automatiquement les raiders connus dès leur arrivée'}</span>
                        </label>
                        <div style="display:flex;gap:8px;margin-bottom:10px">
                            <input type="text" id="pc-gban-id" class="input" placeholder="ID Discord Raider" ${!isVip ? 'disabled' : ''}>
                            <input type="text" id="pc-gban-reason" class="input" placeholder="Motif" ${!isVip ? 'disabled' : ''}>
                            <button type="button" class="btn btn-danger btn-sm" id="btn-gban-add" ${!isVip ? 'disabled' : ''}>➕</button>
                        </div>
                        <div class="sg-chip-list">
                            ${(pc.globalBanlist || []).length ? pc.globalBanlist.slice(0, 10).map(b => `
                                <span class="sg-chip mono" title="${esc(b.reason)}">${esc(b.userId)} ${isVip ? `<button type="button" data-rm-gban="${esc(b.userId)}">✕</button>` : ''}</span>
                            `).join('') : `<span class="muted small">${isEn ? 'Global Banlist is clean.' : 'Aucun raider dans la liste globale.'}</span>`}
                        </div>
                        <div style="margin-top:12px;padding-top:10px;border-top:1px solid rgba(255,255,255,0.07);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
                            <span class="muted small">🌍 <strong>${Number(pc.globalBanStats?.totalEntries || 0)}</strong> entrées • <strong>${Number(pc.globalBanStats?.totalBlocked || 0)}</strong> raiders interceptés</span>
                            <button type="button" class="btn btn-secondary btn-sm" id="btn-gban-scan" ${!isVip ? 'disabled' : ''}>🔍 ${isEn ? 'Scan Server Now' : 'Scanner le Serveur'}</button>
                        </div>
                        ${pc.lastVipScan ? `<div style="margin-top:10px;padding:10px 12px;border-radius:10px;background:${(pc.lastVipScan.bannedMatches || []).length ? 'rgba(237,66,69,0.12)' : 'rgba(46,204,113,0.09)'};border:1px solid ${(pc.lastVipScan.bannedMatches || []).length ? 'rgba(237,66,69,0.4)' : 'rgba(46,204,113,0.3)'}"><div class="small"><strong>📊 Dernier Audit :</strong> ${pc.lastVipScan.scannedCount || 0} membres scannés • <strong style="color:${(pc.lastVipScan.bannedMatches || []).length ? '#f87171' : '#4ade80'}">${(pc.lastVipScan.bannedMatches || []).length} menace(s) Global Banlist</strong> • <strong>${(pc.lastVipScan.suspiciousAccounts || []).length}</strong> compte(s) &lt; 3j</div></div>` : ''}
                    </div>
                </div>

                <!-- AUDIO AUTO-DJ, CARTES GIF ANIMÉES & RÉSUMÉ RÉUNION STAFF -->
                <div class="grid-2" style="gap:16px">
                    <div class="card">
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
                            <h3 style="margin:0;font-size:1.05rem">🎨 ${isEn ? 'Animated GIF Cards & Auto-DJ IA' : 'Cartes GIF Animées & Auto-DJ IA'}</h3>
                            <span class="badge ${isPrem ? 'badge-success' : 'badge-warn'}">${isPrem ? 'UNLOCKED' : 'PREMIUM'}</span>
                        </div>
                        <label style="display:flex;align-items:center;gap:8px;margin-bottom:12px;cursor:pointer">
                            <input type="checkbox" id="pc-autodj-on" ${pc.autoDjEnabled ? 'checked' : ''} ${!isPrem ? 'disabled' : ''}>
                            <span>🎧 ${isEn ? 'Auto-DJ IA (auto-queue real hits when queue ends)' : 'Auto-DJ IA (enchaîne des vrais hits automatiquement en fin de file)'}</span>
                        </label>
                        <div>
                            <label class="label">🖼️ ${isEn ? 'Custom Welcome GIF URL (https://...)' : 'URL Bannière GIF Bienvenue (https://...)'}</label>
                            <input type="url" id="pc-welcome-gif" class="input" value="${esc(pc.welcomeGifUrl || '')}" placeholder="https://media.giphy.com/media/.../giphy.gif" ${!isPrem ? 'disabled' : ''}>
                        </div>
                    </div>

                    <div class="card">
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
                            <h3 style="margin:0;font-size:1.05rem">🎙️ ${isEn ? 'Staff Meeting Recap Channel' : 'Salon Résumé Réunion Staff (/premium recap)'}</h3>
                            <span class="badge ${isVip ? 'badge-success' : 'badge-warn'}">${isVip ? 'VIP ACTIVE' : 'VIP ELITE'}</span>
                        </div>
                        <p class="muted small" style="margin:0 0 10px">${isEn ? 'Target channel where /premium recap automatically posts structured staff voice meeting summaries.' : 'Salon où /premium recap publie automatiquement les résumés structurés et participants des réunions vocales.'}</p>
                        <select id="pc-recap-ch" class="select" ${!isVip ? 'disabled' : ''}>
                            <option value="">${isEn ? '-- Current channel --' : '-- Salon actuel par défaut --'}</option>
                            ${(r.textChannels || []).map(ch => `<option value="${esc(ch.id)}" ${pc.voiceRecapChannel === ch.id ? 'selected' : ''}>#${esc(ch.name)}</option>`).join('')}
                        </select>
                    </div>
                </div>

                <!-- VIP ELITE: PRIVATE REST API & WEBHOOKS (FIVEM / ROBLOX / TEBEX) -->
                <div class="card">
                    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px">
                        <div>
                            <h3 style="margin:0;font-size:1.05rem">🔗 ${isEn ? 'Private REST API & Webhooks (FiveM / Roblox / Tebex)' : 'API REST Privée & Webhooks (FiveM / Roblox / Tebex)'}</h3>
                            <p class="muted small" style="margin:4px 0 0">${isEn ? 'Trigger give_coins, add_role, remove_role or send_embed directly from your game server or store.' : 'Déclenchez give_coins, add_role, remove_role ou send_embed en temps réel depuis FiveM, Roblox ou Tebex.'}</p>
                        </div>
                        <button type="button" class="btn btn-primary btn-sm" id="btn-gen-apikey" ${!isVip ? 'disabled' : ''}>🔄 ${pc.privateApiKey ? (isEn ? 'Regenerate API Key' : 'Régénérer Clé API') : (isEn ? 'Generate API Key' : 'Générer Clé API')}</button>
                    </div>
                    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:12px">
                        <label style="display:inline-flex;align-items:center;gap:8px;cursor:pointer">
                            <input type="checkbox" id="pc-api-on" ${pc.privateApiEnabled ? 'checked' : ''} ${!isVip ? 'disabled' : ''}>
                            <span>${isEn ? 'Enable Private Webhook API' : 'Activer l\'API Privée'}</span>
                        </label>
                        <input type="text" id="pc-api-key-display" class="input mono" readonly style="flex:1;min-width:240px" value="${esc(pc.privateApiKey || (isVip ? 'Cliquez sur Générer Clé API' : 'Réservé au plan VIP Elite'))}">
                        ${pc.privateApiKey ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-copy-apikey">📋 Copier</button>` : ''}
                    </div>
                    <pre class="mono small" style="background:rgba(0,0,0,0.35);padding:12px;border-radius:10px;overflow:auto;margin:0;border:1px solid rgba(255,255,255,0.08)">POST ${esc(apiEndpoint)}
Headers: { "Content-Type": "application/json", "X-API-Key": "${esc(pc.privateApiKey || 'sg_live_VOTRE_CLE')}" }
Body:    { "action": "give_coins", "userId": "123456789012345678", "amount": 500 }</pre>
                </div>

                <!-- BILLING HISTORY & RECEIPTS -->
                <div class="card">
                    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px">
                        <div>
                            <h3 style="margin:0;font-size:1.05rem">🧾 ${isEn ? 'Billing History & Receipts' : 'Historique des Paiements & Reçus'}</h3>
                            <p class="muted small" style="margin:4px 0 0">${isEn ? 'All verified PayPal orders & activations for this server.' : 'Toutes les commandes PayPal vérifiées et activations enregistrées sur ce serveur.'}</p>
                        </div>
                        <span class="badge badge-info">${(pc.billingHistory || []).length} ${isEn ? 'order(s)' : 'commande(s)'}</span>
                    </div>
                    ${(pc.billingHistory || []).length ? `
                        <div style="display:grid;gap:8px">
                            ${pc.billingHistory.map(o => `
                                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.07)">
                                    <div>
                                        <div style="font-weight:700">${o.tier === 'vip' ? '👑 VIP Elite' : '⚡ Premium'} <span class="muted small">(${o.billingCycle === 'yearly' ? (isEn ? 'Yearly' : 'Annuel') : (isEn ? 'Monthly' : 'Mensuel')})</span></div>
                                        <div class="muted small mono">Ref: ${esc(o.orderId)} • ${new Date(o.at).toLocaleDateString(isEn ? 'en-US' : 'fr-FR')}</div>
                                    </div>
                                    <div style="display:flex;align-items:center;gap:8px">
                                        <span class="mono" style="font-weight:800;color:#4ADE80">$${esc(o.amount)} ${esc(o.currency || 'USD')}</span>
                                        <span class="badge badge-success">✅ ${isEn ? 'Active' : 'Payé'}</span>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    ` : `<p class="muted small" style="margin:0">${isEn ? 'No PayPal receipts recorded yet for this server.' : 'Aucun reçu PayPal enregistré pour le moment sur ce serveur.'}</p>`}
                </div>

                <div style="display:flex;justify-content:flex-end">
                    <button type="button" class="btn btn-success" id="btn-save-prem-cfg" ${!isPrem ? 'disabled' : ''}>💾 ${isEn ? 'Save Premium & VIP Settings' : 'Enregistrer la Configuration Premium & VIP'}</button>
                </div>

                ${String(session?.user?.id || '') === '741434579570655332' ? `
                    <div class="card" style="border-color:rgba(245,196,67,0.5);background:linear-gradient(135deg,rgba(245,196,67,0.09),rgba(237,66,69,0.05))">
                        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px">
                            <div>
                                <div style="display:flex;align-items:center;gap:8px">
                                    <h3 style="margin:0;font-size:1.08rem;color:#FDE047">👑 Studio Fondateur — Clés & Attribution Directe</h3>
                                    <span class="badge" style="background:rgba(245,196,67,0.2);color:#FDE047;border:1px solid rgba(245,196,67,0.45)">🔒 PRIVÉ FONDATEUR</span>
                                </div>
                                <p class="muted small" style="margin:4px 0 0">Invisible pour tous les autres utilisateurs. Générez des clés synchronisées ou attribuez un plan en 1 clic.</p>
                            </div>
                            <button type="button" class="btn btn-secondary btn-sm" id="btn-owner-refresh-keys">🔄 Actualiser</button>
                        </div>

                        <div class="grid-2" style="gap:12px;margin-bottom:14px">
                            <div style="padding:12px;border-radius:12px;background:rgba(0,0,0,0.28);border:1px solid rgba(255,255,255,0.08)">
                                <div class="label" style="margin-bottom:8px">🔑 Générer une Clé de Licence</div>
                                <div style="display:grid;gap:8px">
                                    <div style="display:flex;gap:8px">
                                        <select id="owner-key-tier" class="select">
                                            <option value="premium">⚡ Premium</option>
                                            <option value="vip" selected>👑 VIP Elite</option>
                                        </select>
                                        <select id="owner-key-days" class="select">
                                            <option value="30">30 jours</option>
                                            <option value="90">90 jours</option>
                                            <option value="365">1 an (365j)</option>
                                            <option value="0">♾️ À vie</option>
                                        </select>
                                    </div>
                                    <input type="text" id="owner-key-note" class="input" maxlength="60" placeholder="Note optionnelle (ex: Client Discord / Giveaway)">
                                    <button type="button" class="btn btn-primary btn-sm" id="btn-owner-gen-key">🔑 Générer & Synchroniser la Clé</button>
                                </div>
                            </div>

                            <div style="padding:12px;border-radius:12px;background:rgba(0,0,0,0.28);border:1px solid rgba(255,255,255,0.08)">
                                <div class="label" style="margin-bottom:8px">⚡ Attribution Directe sur ce Serveur</div>
                                <div style="display:grid;gap:8px">
                                    <div style="display:flex;gap:8px">
                                        <select id="owner-grant-tier" class="select">
                                            <option value="vip">👑 VIP Elite</option>
                                            <option value="premium">⚡ Premium</option>
                                            <option value="starter">🛡️ Starter (Retirer)</option>
                                        </select>
                                        <select id="owner-grant-days" class="select">
                                            <option value="0">♾️ À vie</option>
                                            <option value="365">1 an</option>
                                            <option value="30">30 jours</option>
                                        </select>
                                    </div>
                                    <div class="muted small">Serveur cible : <strong style="color:#fff">${esc(d.guild?.name || activeGuildId)}</strong></div>
                                    <button type="button" class="btn btn-success btn-sm" id="btn-owner-grant-guild">⚡ Appliquer sur ce Serveur (1-Clic)</button>
                                </div>
                            </div>
                        </div>

                        <div id="owner-key-output" class="mono small" style="margin-bottom:10px"></div>
                        <div id="owner-keys-history" style="display:grid;gap:6px;max-height:220px;overflow:auto"></div>
                    </div>
                ` : ''}
            `;

            $('btn-redeem-key')?.addEventListener('click', async () => {
                const key = $('prem-license-key')?.value.trim();
                if (!key) return toast(isEn ? 'Enter a license key.' : 'Entrez une clé de licence.', 'error');
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'redeem_license_key', key });
                    toast(isEn ? '🎉 License activated!' : '🎉 Abonnement activé avec succès !');
                    renderDashboardFrame();
                } catch (err) { toast(err.message, 'error'); }
            });
            $('btn-dash-paypal-7d')?.addEventListener('click', () => openPayPalCheckoutModal('premium', 'weekly', activeGuildId));
            $('btn-dash-paypal-prem')?.addEventListener('click', () => openPayPalCheckoutModal('premium', 'monthly', activeGuildId));
            $('btn-dash-paypal-vip')?.addEventListener('click', () => openPayPalCheckoutModal('vip', 'monthly', activeGuildId));
            $('btn-save-prem-cfg')?.addEventListener('click', async () => {
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'premium', {
                        aiModEnabled: Boolean($('pc-aimod-on')?.checked),
                        aiModSensitivity: $('pc-aimod-sens')?.value || 'medium',
                        aiModAction: $('pc-aimod-act')?.value || 'timeout',
                        autoDjEnabled: Boolean($('pc-autodj-on')?.checked),
                        predictiveAntiRaid: Boolean($('pc-pred-raid')?.checked),
                        welcomeGifUrl: $('pc-welcome-gif')?.value.trim() || '',
                        voiceRecapChannel: $('pc-recap-ch')?.value || null,
                        autoBackupEnabled: Boolean($('pc-backup-on')?.checked),
                        autoBackupHours: Number($('pc-backup-hrs')?.value || 6),
                        htmlTranscripts: Boolean($('pc-html-tk')?.checked),
                        globalBanlistEnabled: Boolean($('pc-gban-on')?.checked),
                        customBotName: $('pc-bot-name')?.value || '',
                        customBotColor: $('pc-bot-color')?.value || '#ED4245',
                        customBotFooter: $('pc-bot-footer')?.value || '',
                        privateApiEnabled: Boolean($('pc-api-on')?.checked)
                    });
                    toast(isEn ? '✅ Premium & VIP settings synced!' : '✅ Configuration Premium & VIP enregistrée !');
                    renderDashTabBody();
                } catch (err) { toast(err.message, 'error'); }
            });
            $('btn-gen-apikey')?.addEventListener('click', async () => {
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'generate_api_key' });
                    toast('🔑 Nouvelle clé API générée !');
                    renderDashTabBody();
                } catch (err) { toast(err.message, 'error'); }
            });
            $('btn-copy-apikey')?.addEventListener('click', () => {
                navigator.clipboard?.writeText(pc.privateApiKey || '').catch(() => {});
                toast('📋 Clé API copiée !');
            });
            $('btn-gban-add')?.addEventListener('click', async () => {
                const userId = $('pc-gban-id')?.value.trim();
                const reason = $('pc-gban-reason')?.value.trim() || 'Raider signalé';
                if (!/^\d{17,20}$/.test(userId || '')) return toast('ID Discord invalide.', 'error');
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'global_ban_add', userId, reason });
                    toast('🛡️ Ajouté à la Global Banlist !');
                    renderDashTabBody();
                } catch (err) { toast(err.message, 'error'); }
            });
            $('btn-gban-scan')?.addEventListener('click', async () => {
                const btn = $('btn-gban-scan');
                if (btn) { btn.disabled = true; btn.textContent = '⏳ Scan en cours...'; }
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'global_ban_scan' });
                    toast('🔍 Audit Sécurité VIP terminé !');
                    renderDashTabBody();
                } catch (err) {
                    toast(err.message, 'error');
                    if (btn) { btn.disabled = false; btn.textContent = '🔍 Scanner le Serveur'; }
                }
            });
            body.querySelectorAll('[data-rm-gban]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'global_ban_remove', userId: btn.getAttribute('data-rm-gban') });
                        toast('🗑️ Retiré de la Global Banlist.');
                        renderDashTabBody();
                    } catch (err) { toast(err.message, 'error'); }
                });
            });
            if (String(session?.user?.id || '') === '741434579570655332') {
                const ownerHeaders = () => {
                    const tok = localStorage.getItem('sg_auth_token') || '';
                    const dTok = localStorage.getItem('sg_discord_access_token') || '';
                    return {
                        'Content-Type': 'application/json',
                        ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
                        ...(dTok ? { 'X-Discord-Token': dTok } : {})
                    };
                };
                const paintOwnerKeys = (keys) => {
                    const box = $('owner-keys-history');
                    if (!box) return;
                    if (!Array.isArray(keys) || !keys.length) {
                        box.innerHTML = `<div class="muted small">Aucune clé générée pour le moment.</div>`;
                        return;
                    }
                    box.innerHTML = keys.slice(0, 12).map(k => `
                        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;padding:8px 10px;border-radius:8px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.07)">
                            <div>
                                <span class="mono" style="font-weight:700;color:#fff">${esc(k.key)}</span>
                                <span class="badge ${k.tier === 'vip' ? 'badge-warn' : 'badge-info'}" style="margin-left:6px">${esc((k.tier || 'premium').toUpperCase())}</span>
                                <span class="muted small" style="margin-left:6px">${k.durationDays === 0 ? '♾️ À vie' : `${k.durationDays}j`}${k.note ? ` • ${esc(k.note)}` : ''}</span>
                            </div>
                            <button type="button" class="btn btn-secondary btn-sm" data-copy-ownk="${esc(k.key)}">📋 Copier</button>
                        </div>
                    `).join('');
                    box.querySelectorAll('[data-copy-ownk]').forEach(b => {
                        b.addEventListener('click', () => {
                            navigator.clipboard?.writeText(b.getAttribute('data-copy-ownk')).catch(() => {});
                            toast('📋 Clé copiée !');
                        });
                    });
                };
                const loadKeysList = async () => {
                    try {
                        const res = await fetch(`${CFG.API_URL}/api/owner/keys`, { credentials: 'include', headers: ownerHeaders() });
                        const txt = await res.text();
                        const data = JSON.parse(txt);
                        if (res.ok) paintOwnerKeys(data.keys || []);
                    } catch {}
                };
                loadKeysList();

                $('btn-owner-refresh-keys')?.addEventListener('click', loadKeysList);
                $('btn-owner-gen-key')?.addEventListener('click', async () => {
                    const tier = $('owner-key-tier')?.value || 'vip';
                    const days = Number($('owner-key-days')?.value ?? 30);
                    const note = $('owner-key-note')?.value.trim() || '';
                    try {
                        const res = await fetch(`${CFG.API_URL}/api/owner/generate-key`, {
                            method: 'POST',
                            credentials: 'include',
                            headers: ownerHeaders(),
                            body: JSON.stringify({ tier, days, note, guildId: activeGuildId })
                        });
                        const rawText = await res.text();
                        let data = {};
                        try { data = JSON.parse(rawText); } catch { throw new Error('Serveur en cours de déploiement (Render), réessayez dans 30s.'); }
                        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
                        const k = data.key?.key || '';
                        const out = $('owner-key-output');
                        if (out) out.innerHTML = `<div style="padding:10px 12px;border-radius:10px;background:rgba(0,0,0,0.42);border:1px solid rgba(245,196,67,0.5);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px"><span>🔑 <strong style="color:#FDE047">${esc(k)}</strong> (${esc(tier.toUpperCase())} • ${days === 0 ? 'À vie' : `${days}j`})</span><button type="button" class="btn btn-secondary btn-sm" id="btn-copy-own-key">📋 Copier</button></div>`;
                        $('btn-copy-own-key')?.addEventListener('click', () => {
                            navigator.clipboard?.writeText(k).catch(() => {});
                            toast('📋 Clé copiée !');
                        });
                        if (Array.isArray(data.keys)) paintOwnerKeys(data.keys);
                        toast(`🔑 Clé ${tier.toUpperCase()} générée & synchronisée !`);
                    } catch (err) { toast(err.message, 'error'); }
                });
                $('btn-owner-grant-guild')?.addEventListener('click', async () => {
                    const tier = $('owner-grant-tier')?.value || 'vip';
                    const days = Number($('owner-grant-days')?.value ?? 0);
                    try {
                        const res = await fetch(`${CFG.API_URL}/api/owner/grant-guild`, {
                            method: 'POST',
                            credentials: 'include',
                            headers: ownerHeaders(),
                            body: JSON.stringify({ guildId: activeGuildId, tier, days })
                        });
                        const rawText = await res.text();
                        let data = {};
                        try { data = JSON.parse(rawText); } catch { throw new Error('Serveur en cours de déploiement (Render), réessayez dans 30s.'); }
                        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
                        toast(`⚡ Plan ${tier.toUpperCase()} attribué à ce serveur !`);
                        setTimeout(async () => {
                            try { activeGuildData = await API.getGuildOverview(activeGuildId); renderDashboardFrame(); } catch {}
                        }, 1800);
                    } catch (err) { toast(err.message, 'error'); }
                });
            }
            return;
        }

        // ------------------------------------------
        // TAB: BACKUPS, SERVERGUARD & DEEP SCAN (/backup + /protect + /scan)
        // ------------------------------------------
        if (activeTab === 'backups') {
            const backups = Array.isArray(d.backups) ? d.backups : [];
            const sg = d.serverGuard || { enabled: false, whitelist: [], protectedChannels: [], protectedCategories: [] };
            const ds = d.deepScan || { everyoneDangerous: [], adminRolesCount: 0, botsCount: 0, verificationLevel: 0, hasHoneypot: false, hasLogs: false };
            const protChSet = new Set(sg.protectedChannels || []);
            const protCatSet = new Set(sg.protectedCategories || []);
            const scanChecks = [
                { ok: !(ds.everyoneDangerous?.length), label: isEn ? '@everyone Safe Permissions' : 'Permissions @everyone Sûres', detail: ds.everyoneDangerous?.length ? ds.everyoneDangerous.join(', ') : 'OK' },
                { ok: ds.hasHoneypot, label: isEn ? 'Honeypot Anti-Selfbot Trap' : 'Piège Honeypot Anti-Selfbot', detail: ds.hasHoneypot ? 'ON' : 'OFF', fixAction: !ds.hasHoneypot ? 'honeypot_auto_setup' : null, fixLabel: '🍯 Auto-Setup' },
                { ok: ds.hasLogs, label: isEn ? '6-Flow Security Audit Logs' : 'Logs Audit Sécurité (6 Flux)', detail: ds.hasLogs ? 'ON' : 'OFF', fixAction: !ds.hasLogs ? 'logs_auto_setup' : null, fixLabel: '📜 Auto-Setup' },
                { ok: (ds.verificationLevel || 0) >= 1, label: isEn ? 'Discord Verification Level' : 'Niveau Vérification Discord', detail: `Lvl ${ds.verificationLevel || 0}` },
                { ok: Boolean(sg.enabled), label: isEn ? 'ServerGuard Anti-Nuke Rollback' : 'Rollback ServerGuard Anti-Nuke', detail: sg.enabled ? 'ON' : 'OFF' },
                { ok: (ds.adminRolesCount || 0) <= 5, label: isEn ? 'Administrator Roles Hygiene' : 'Hygiène Rôles Administrateur', detail: `${ds.adminRolesCount || 0} admin` }
            ];
            const alertsCount = scanChecks.filter(x => !x.ok).length;
            const humanMembers = (d.members || []).filter(m => !m.bot);

            body.innerHTML = `
                <div class="kpi-row" style="margin-bottom:18px">
                    <div class="st-kpi-card" style="--st-col:#38BDF8">
                        <div class="metric-label">💾 ${isEn ? 'Saved Snapshots' : 'Sauvegardes Actives'}</div>
                        <div class="metric-value">${backups.length} / 15</div>
                    </div>
                    <div class="st-kpi-card" style="--st-col:${sg.enabled ? '#10B981' : '#F59E0B'}">
                        <div class="metric-label">🛡️ ServerGuard Rollback</div>
                        <div class="metric-value" style="font-size:1.15rem;color:${sg.enabled ? '#4ADE80' : '#FBBF24'}">${sg.enabled ? (isEn ? 'ACTIVE' : 'ACTIF') : (isEn ? 'INACTIVE' : 'INACTIF')}</div>
                    </div>
                    <div class="st-kpi-card" style="--st-col:#A855F7">
                        <div class="metric-label">🔒 ${isEn ? 'Protected Targets' : 'Cibles Protégées'}</div>
                        <div class="metric-value">${protChSet.size + protCatSet.size}</div>
                    </div>
                    <div class="st-kpi-card" style="--st-col:${alertsCount ? '#EF4444' : '#10B981'}">
                        <div class="metric-label">🔎 ${isEn ? 'DeepScan Alerts' : 'Alertes Scan Sécu'}</div>
                        <div class="metric-value" style="color:${alertsCount ? '#F87171' : '#4ADE80'}">${alertsCount}</div>
                    </div>
                </div>

                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(330px,1fr));gap:16px;align-items:start;margin-bottom:16px">
                    <div class="card">
                        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:14px">
                            <div>
                                <h3 style="margin:0 0 2px">💾 ${isEn ? 'Server Snapshots (/backup)' : 'Sauvegardes Serveur (/backup)'}</h3>
                                <div class="muted small">${isEn ? 'Roles, categories, channels & overwrites.' : 'Rôles, catégories, salons & permissions.'}</div>
                            </div>
                            <button class="btn btn-primary btn-sm" id="bk-btn-create">➕ ${isEn ? 'Create Snapshot' : 'Créer une Sauvegarde'}</button>
                        </div>
                        <div style="display:flex;flex-direction:column;gap:8px;max-height:360px;overflow-y:auto">
                            ${backups.length ? backups.map(b => `
                                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid var(--surface-border)">
                                    <div style="min-width:0">
                                        <div style="font-weight:800;font-size:0.86rem;color:#fff">${esc(b.name || b.id)} <span class="muted mono" style="font-size:0.72rem">(${esc(b.id)})</span></div>
                                        <div class="muted small">🎭 ${(b.roles || []).length} rôles • 📁 ${(b.categories || []).length} cat • 💬 ${(b.channels || []).length} salons • ${b.createdAt ? new Date(b.createdAt).toLocaleString() : ''}</div>
                                    </div>
                                    <div style="display:flex;gap:6px;flex-shrink:0">
                                        <button class="btn btn-success btn-sm" data-bk-restore="${esc(b.id)}" title="${isEn ? 'Restore' : 'Restaurer'}">♻️</button>
                                        <button class="btn btn-danger btn-sm" data-bk-del="${esc(b.id)}" title="${isEn ? 'Delete' : 'Supprimer'}">🗑️</button>
                                    </div>
                                </div>
                            `).join('') : `<div class="muted small">${isEn ? 'No snapshots saved yet. Click "Create Snapshot" to protect your structure.' : 'Aucune sauvegarde enregistrée. Clique sur "Créer une Sauvegarde" pour protéger ton serveur.'}</div>`}
                        </div>
                    </div>

                    <div class="card">
                        <h3 style="margin:0 0 12px">🔎 ${isEn ? 'Live 6-Point Vulnerability Scan (/scan)' : 'Scanner de Vulnérabilités Live (/scan)'}</h3>
                        <div style="display:flex;flex-direction:column;gap:8px">
                            ${scanChecks.map(sc => `
                                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 11px;border-radius:10px;background:${sc.ok ? 'rgba(16,185,129,0.07)' : 'rgba(239,68,68,0.08)'};border:1px solid ${sc.ok ? 'rgba(16,185,129,0.25)' : 'rgba(239,68,68,0.28)'}">
                                    <div style="min-width:0">
                                        <div style="font-weight:700;font-size:0.83rem;color:#fff">${sc.ok ? '✅' : '⚠️'} ${esc(sc.label)}</div>
                                        <div class="muted small mono">${esc(sc.detail)}</div>
                                    </div>
                                    ${sc.fixAction ? `<button class="btn btn-primary btn-sm" data-scan-fix="${sc.fixAction}">${sc.fixLabel}</button>` : ''}
                                </div>
                            `).join('')}
                        </div>
                    </div>
                </div>

                <div class="card">
                    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:14px">
                        <div>
                            <h3 style="margin:0 0 2px">🛡️ ${isEn ? 'ServerGuard Anti-Nuke & Rollback (/protect)' : 'ServerGuard Anti-Nuke & Rollback (/protect)'}</h3>
                            <div class="muted small">${isEn ? 'Automatically restores deleted channels, categories, roles & server settings.' : 'Restaure automatiquement salons, catégories, nom, icône et bannière en cas de raid/nuke.'}</div>
                        </div>
                        <label style="display:flex;align-items:center;gap:10px;padding:8px 12px;border-radius:10px;background:rgba(16,185,129,0.08);border:1px solid rgba(16,185,129,0.28);font-weight:700;font-size:0.84rem">
                            <span>${isEn ? 'Protect Server Global' : 'Activer ServerGuard Global'}</span>
                            <label class="switch"><input type="checkbox" id="sg-guard-enabled" ${sg.enabled ? 'checked' : ''}><span class="slider"></span></label>
                        </label>
                    </div>
                    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px;margin-bottom:14px">
                        <div>
                            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
                                <label class="label" style="margin:0">💬 ${isEn ? 'Protected Channels' : 'Salons Protégés'}</label>
                                <div style="display:flex;gap:6px">
                                    <button type="button" class="btn btn-secondary btn-sm" id="sg-ch-all" style="padding:2px 8px;font-size:0.7rem">${isEn ? 'All' : 'Tout'}</button>
                                    <button type="button" class="btn btn-secondary btn-sm" id="sg-ch-none" style="padding:2px 8px;font-size:0.7rem">${isEn ? 'None' : 'Aucun'}</button>
                                </div>
                            </div>
                            <div style="max-height:175px;overflow-y:auto;padding:8px;border-radius:10px;background:rgba(0,0,0,0.22);border:1px solid var(--surface-border);display:flex;flex-direction:column;gap:5px">
                                ${(r.textChannels || []).map(ch => `
                                    <label style="display:flex;align-items:center;gap:8px;font-size:0.82rem;cursor:pointer">
                                        <input type="checkbox" class="sg-prot-ch" value="${ch.id}" ${protChSet.has(ch.id) ? 'checked' : ''}>
                                        <span>#${esc(ch.name)}</span>
                                    </label>
                                `).join('') || `<span class="muted small">—</span>`}
                            </div>
                        </div>
                        <div>
                            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
                                <label class="label" style="margin:0">📁 ${isEn ? 'Protected Categories' : 'Catégories Protégées'}</label>
                                <div style="display:flex;gap:6px">
                                    <button type="button" class="btn btn-secondary btn-sm" id="sg-cat-all" style="padding:2px 8px;font-size:0.7rem">${isEn ? 'All' : 'Tout'}</button>
                                    <button type="button" class="btn btn-secondary btn-sm" id="sg-cat-none" style="padding:2px 8px;font-size:0.7rem">${isEn ? 'None' : 'Aucun'}</button>
                                </div>
                            </div>
                            <div style="max-height:175px;overflow-y:auto;padding:8px;border-radius:10px;background:rgba(0,0,0,0.22);border:1px solid var(--surface-border);display:flex;flex-direction:column;gap:5px">
                                ${(r.categories || []).map(cat => `
                                    <label style="display:flex;align-items:center;gap:8px;font-size:0.82rem;cursor:pointer">
                                        <input type="checkbox" class="sg-prot-cat" value="${cat.id}" ${protCatSet.has(cat.id) ? 'checked' : ''}>
                                        <span>📁 ${esc(cat.name)}</span>
                                    </label>
                                `).join('') || `<span class="muted small">—</span>`}
                            </div>
                        </div>
                    </div>
                    <div style="margin-bottom:14px">
                        <label class="label">🛡️ ${isEn ? 'Anti-Nuke Whitelist (Pick member or paste IDs)' : 'Whitelist Anti-Nuke (Sélectionne un membre ou colle les IDs)'}</label>
                        <div style="display:flex;gap:8px;margin-bottom:8px;flex-wrap:wrap">
                            <select id="sg-wl-pick" class="select" style="flex:1;min-width:200px">
                                <option value="">— ${isEn ? 'Add a trusted staff member...' : 'Ajouter un membre de confiance...'} —</option>
                                ${humanMembers.map(m => `<option value="${m.id}">${esc(m.globalName || m.username)} (${m.id})</option>`).join('')}
                            </select>
                            <button type="button" class="btn btn-secondary btn-sm" id="sg-wl-add">➕ ${isEn ? 'Add' : 'Ajouter'}</button>
                        </div>
                        <input type="text" id="sg-guard-wl" class="input mono" placeholder="741434579570655332, ..." value="${esc((sg.whitelist || []).join(', '))}">
                    </div>
                    <button class="btn btn-primary" id="sg-guard-save">💾 ${isEn ? 'Save ServerGuard Settings' : 'Enregistrer ServerGuard'}</button>
                </div>
            `;

            $('sg-ch-all')?.addEventListener('click', () => body.querySelectorAll('.sg-prot-ch').forEach(c2 => { c2.checked = true; }));
            $('sg-ch-none')?.addEventListener('click', () => body.querySelectorAll('.sg-prot-ch').forEach(c2 => { c2.checked = false; }));
            $('sg-cat-all')?.addEventListener('click', () => body.querySelectorAll('.sg-prot-cat').forEach(c2 => { c2.checked = true; }));
            $('sg-cat-none')?.addEventListener('click', () => body.querySelectorAll('.sg-prot-cat').forEach(c2 => { c2.checked = false; }));
            $('sg-wl-add')?.addEventListener('click', () => {
                const uid = $('sg-wl-pick')?.value;
                if (!uid) return;
                const cur = ($('sg-guard-wl')?.value || '').split(/[\s,;]+/).map(s => s.trim()).filter(Boolean);
                if (!cur.includes(uid)) cur.push(uid);
                if ($('sg-guard-wl')) $('sg-guard-wl').value = cur.join(', ');
            });

            body.querySelectorAll('[data-scan-fix]').forEach(btn => btn.addEventListener('click', async () => {
                const act = btn.getAttribute('data-scan-fix');
                if (!act) return;
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: act });
                    toast(isEn ? '✅ Auto-Setup applied to Discord!' : '✅ Auto-Setup appliqué sur Discord !');
                    renderDashTabBody();
                } catch (e) { toast(e.message || 'Erreur', 'error'); }
            }));

            $('bk-btn-create')?.addEventListener('click', async () => {
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'create_backup' });
                    toast(isEn ? '💾 Server snapshot created!' : '💾 Sauvegarde complète créée !');
                    renderDashTabBody();
                } catch (e) { toast(e.message || 'Erreur', 'error'); }
            });
            body.querySelectorAll('[data-bk-restore]').forEach(btn => btn.addEventListener('click', async () => {
                const bid = btn.getAttribute('data-bk-restore');
                if (!bid || !confirm(isEn ? `Restore snapshot ${bid}? This will recreate roles and channels.` : `Restaurer la sauvegarde ${bid} ? Cela recréera les rôles et salons manquants.`)) return;
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'restore_backup', backupId: bid });
                    toast(isEn ? `♻️ Backup ${bid} restored!` : `♻️ Sauvegarde ${bid} restaurée !`);
                    renderDashTabBody();
                } catch (e) { toast(e.message || 'Erreur', 'error'); }
            }));
            body.querySelectorAll('[data-bk-del]').forEach(btn => btn.addEventListener('click', async () => {
                const bid = btn.getAttribute('data-bk-del');
                if (!bid) return;
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'delete_backup', backupId: bid });
                    toast(isEn ? '🗑️ Backup deleted.' : '🗑️ Sauvegarde supprimée.');
                    renderDashTabBody();
                } catch (e) { toast(e.message || 'Erreur', 'error'); }
            }));
            $('sg-guard-save')?.addEventListener('click', async () => {
                const protectedChannels = [...body.querySelectorAll('.sg-prot-ch:checked')].map(x => x.value);
                const protectedCategories = [...body.querySelectorAll('.sg-prot-cat:checked')].map(x => x.value);
                const whitelist = ($('sg-guard-wl')?.value || '').split(/[\s,;]+/).map(s => s.trim()).filter(s => /^\d{17,20}$/.test(s));
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', {
                        action: 'save_serverguard',
                        enabled: Boolean($('sg-guard-enabled')?.checked),
                        protectedChannels,
                        protectedCategories,
                        whitelist
                    });
                    toast(isEn ? '🛡️ ServerGuard settings synced live!' : '🛡️ ServerGuard enregistré et synchronisé !');
                    renderDashTabBody();
                } catch (e) { toast(e.message || 'Erreur', 'error'); }
            });
            return;
        }

        // ------------------------------------------
        // TAB: ROLES, BUTTON PANELS, INVITES & VOICE COUNTERS
        // ------------------------------------------
        if (activeTab === 'roles_invites') {
            const textChOpts = (r.textChannels || []).map(ch => `<option value="${ch.id}">#${esc(ch.name)}</option>`).join('');
            const allRoles = r.roles || [];
            const assignableRoles = allRoles.filter(rl => !rl.dangerous);
            const dangerRolesCount = allRoles.filter(rl => rl.dangerous).length;
            const topInv = Array.isArray(d.topInvites) ? d.topInvites : [];
            const memMap = new Map((d.members || []).map(m => [m.id, m]));

            body.innerHTML = `
                <div class="kpi-row" style="margin-bottom:18px">
                    <div class="st-kpi-card" style="--st-col:#38BDF8">
                        <div class="metric-label">🎭 ${isEn ? 'Total Roles' : 'Total Rôles'}</div>
                        <div class="metric-value">${allRoles.length}</div>
                    </div>
                    <div class="st-kpi-card" style="--st-col:${dangerRolesCount > 5 ? '#EF4444' : '#F59E0B'}">
                        <div class="metric-label">⚠️ ${isEn ? 'Admin / Risk Roles' : 'Rôles Admin / Risque'}</div>
                        <div class="metric-value">${dangerRolesCount}</div>
                    </div>
                    <div class="st-kpi-card" style="--st-col:#10B981">
                        <div class="metric-label">✅ ${isEn ? 'Safe Self-Roles' : 'Rôles Attribuables'}</div>
                        <div class="metric-value">${assignableRoles.length}</div>
                    </div>
                    <div class="st-kpi-card" style="--st-col:#A855F7">
                        <div class="metric-label">📨 ${isEn ? 'Top Inviters' : 'Top Inviteurs'}</div>
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(330px,1fr));gap:16px;align-items:start;margin-bottom:16px">
                    <div class="card">
                        <h3 style="margin:0 0 12px">🎛️ ${isEn ? 'Interactive Role Panel Builder (/rolepanel)' : 'Studio Panneaux de Rôles par Boutons (/rolepanel)'}</h3>
                        <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:10px;margin-bottom:12px;align-items:end">
                            <div>
                                <label class="label">📢 ${isEn ? 'Target Channel' : 'Salon cible'}</label>
                                <select id="rp-channel" class="select">${textChOpts}</select>
                            </div>
                            <div>
                                <label class="label">✏️ ${isEn ? 'Panel Title' : 'Titre du Panneau'}</label>
                                <input type="text" id="rp-title" class="input" value="${isEn ? 'Choose your Roles' : 'Choisissez vos Rôles'}">
                            </div>
                            <div>
                                <label class="label">🎨 ${isEn ? 'Color' : 'Couleur'}</label>
                                <input type="color" id="rp-color" value="#38BDF8" style="width:44px;height:38px;border:none;border-radius:8px;background:transparent;cursor:pointer">
                            </div>
                        </div>
                        <div style="margin-bottom:12px">
                            <label class="label">📝 ${isEn ? 'Description' : 'Description'}</label>
                            <textarea id="rp-desc" class="input" rows="2">${isEn ? 'Click a button below to toggle your roles instantly!' : 'Cliquez sur un bouton ci-dessous pour obtenir ou retirer votre rôle instantanément !'}</textarea>
                        </div>
                        <div style="margin-bottom:12px">
                            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
                                <label class="label" style="margin:0">🏷️ ${isEn ? 'Select up to 5 safe roles' : 'Sélectionner jusqu\'à 5 rôles (rôles admin exclus)'}</label>
                                <span class="badge badge-info" id="rp-count-badge">0 / 5</span>
                            </div>
                            <div style="max-height:175px;overflow-y:auto;padding:8px;border-radius:10px;background:rgba(0,0,0,0.22);border:1px solid var(--surface-border);display:grid;grid-template-columns:repeat(auto-fill,minmax(155px,1fr));gap:6px">
                                ${assignableRoles.map(rl => `
                                    <label style="display:flex;align-items:center;gap:7px;font-size:0.8rem;cursor:pointer;padding:4px 6px;border-radius:6px;background:rgba(255,255,255,0.03)">
                                        <input type="checkbox" class="rp-role-chk" value="${rl.id}" data-rname="${esc(rl.name)}">
                                        <span style="width:9px;height:9px;border-radius:50%;background:${esc(rl.color && rl.color !== '#000000' ? rl.color : '#38BDF8')};flex-shrink:0"></span>
                                        <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">@${esc(rl.name)}</span>
                                    </label>
                                `).join('') || `<span class="muted small">${isEn ? 'No assignable roles found.' : 'Aucun rôle attribuable trouvé.'}</span>`}
                            </div>
                        </div>
                        <button class="btn btn-primary" id="rp-btn-deploy">🚀 ${isEn ? 'Deploy Role Panel to Discord' : 'Déployer le Panneau sur Discord'}</button>
                    </div>

                    <div class="card" id="rp-preview-card" style="background:linear-gradient(160deg,#111827,#0B1120);border-left:4px solid #38BDF8">
                        <div style="font-size:0.68rem;font-weight:800;color:#38BDF8;letter-spacing:0.08em;margin-bottom:6px">APERÇU EMBED DISCORD EN DIRECT</div>
                        <div id="rp-prev-title" style="font-size:1.02rem;font-weight:900;color:#fff;margin-bottom:6px">🎭 ${isEn ? 'Choose your Roles' : 'Choisissez vos Rôles'}</div>
                        <div id="rp-prev-desc" style="font-size:0.82rem;color:#CBD5E1;line-height:1.5;margin-bottom:10px">${isEn ? 'Click a button below to toggle your roles instantly!' : 'Cliquez sur un bouton ci-dessous pour obtenir ou retirer votre rôle instantanément !'}</div>
                        <div style="border-top:1px solid rgba(255,255,255,0.08);padding-top:10px;margin-bottom:12px">
                            <div style="font-size:0.75rem;font-weight:800;color:#E2E8F0;margin-bottom:6px">${isEn ? 'Available Roles:' : 'Rôles Disponibles :'}</div>
                            <div id="rp-prev-list" class="muted small">${isEn ? 'Check up to 5 roles on the left...' : 'Coche jusqu\'à 5 rôles à gauche pour prévisualiser...'}</div>
                        </div>
                        <div id="rp-prev-btns" style="display:flex;gap:6px;flex-wrap:wrap"></div>
                    </div>
                </div>

                <div class="card" style="margin-bottom:16px">
                    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:12px">
                        <h3 style="margin:0">🎭 ${isEn ? 'Server Role Hierarchy Audit' : 'Audit Hiérarchie des Rôles'} (${allRoles.length})</h3>
                        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
                            <input type="text" id="rp-audit-q" class="input" style="width:185px;padding:6px 10px;font-size:0.78rem" placeholder="${isEn ? 'Search role...' : 'Rechercher un rôle...'}">
                            <button type="button" class="btn btn-primary btn-sm" data-ra-filter="all">${isEn ? 'All' : 'Tous'}</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-ra-filter="danger">⚠️ Admin</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-ra-filter="safe">✅ ${isEn ? 'Safe' : 'Sûrs'}</button>
                        </div>
                    </div>
                    <div id="rp-audit-list" style="max-height:260px;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:6px"></div>
                </div>

                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px;align-items:start">
                    <div class="card">
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;flex-wrap:wrap">
                            <h3 style="margin:0">📨 ${isEn ? 'Top 10 Inviters Live (/invites)' : 'Top 10 Inviteurs Live (/invites)'}</h3>
                            <button class="btn btn-danger btn-sm" id="inv-btn-reset">🔄 ${isEn ? 'Reset Invites' : 'Réinitialiser'}</button>
                        </div>
                        <div style="display:flex;flex-direction:column;gap:6px">
                            ${topInv.length ? topInv.map((iv, idx) => {
                                const mem = memMap.get(iv.userId);
                                const label = mem ? (mem.globalName || mem.username) : `ID ${iv.userId.slice(-6)}`;
                                const av = mem?.avatar || 'assets/logo.png';
                                return `
                                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:8px;background:rgba(255,255,255,0.03);font-size:0.82rem">
                                        <span style="display:flex;align-items:center;gap:8px;min-width:0">
                                            <strong style="min-width:22px">#${idx + 1}</strong>
                                            <img src="${esc(av)}" alt="" style="width:24px;height:24px;border-radius:50%;object-fit:cover">
                                            <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(label)}</span>
                                        </span>
                                        <span class="mono" style="color:#38BDF8;flex-shrink:0"><strong>${iv.total}</strong> <span class="muted" style="font-size:0.72rem">(+${iv.regular} / -${iv.left}${iv.fake ? ` / ${iv.fake} fake` : ''})</span></span>
                                    </div>
                                `;
                            }).join('') : `<div class="muted small">${isEn ? 'No tracked invites yet.' : 'Aucune invitation enregistrée pour le moment.'}</div>`}
                        </div>
                    </div>

                    <div class="card">
                        <h3 style="margin:0 0 6px">📈 ${isEn ? 'Live Voice Stats Counters (/stats)' : 'Compteurs Vocaux Live (/stats)'}</h3>
                        <p class="muted small" style="margin:0 0 12px">${isEn ? 'Create automatic voice channels displaying Members, Humans, Bots & Boosts.' : 'Crée automatiquement les salons vocaux affichant Membres, Humains, Bots & Boosts.'}</p>
                        <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:14px;padding:10px;border-radius:10px;background:rgba(0,0,0,0.22);border:1px solid var(--surface-border);font-size:0.8rem;color:#CBD5E1">
                            <div>🔊 👥 Membres : <strong>${(d.guild?.memberCount || 0).toLocaleString()}</strong></div>
                            <div>🔊 👤 Humains : <strong>${(d.members || []).filter(m => !m.bot).length || (d.guild?.memberCount || 0)}</strong></div>
                            <div>🔊 💎 Boosts : <strong>${d.guild?.boostCount || 0}</strong></div>
                        </div>
                        <div style="display:flex;gap:8px;flex-wrap:wrap">
                            <button class="btn btn-success btn-sm" id="st-btn-setup">📈 ${isEn ? 'Create Counters' : 'Créer les Compteurs'}</button>
                            <button class="btn btn-secondary btn-sm" id="st-btn-refresh">🔄 ${isEn ? 'Refresh Now' : 'Actualiser'}</button>
                            <button class="btn btn-danger btn-sm" id="st-btn-disable">🗑️ ${isEn ? 'Disable Counters' : 'Supprimer Compteurs'}</button>
                        </div>
                    </div>
                </div>
            `;

            const updateRpPreview = () => {
                const title = $('rp-title')?.value?.trim() || (isEn ? 'Choose your Roles' : 'Choisissez vos Rôles');
                const desc = $('rp-desc')?.value?.trim() || '';
                const col = $('rp-color')?.value || '#38BDF8';
                const checked = [...body.querySelectorAll('.rp-role-chk:checked')];
                if ($('rp-count-badge')) $('rp-count-badge').textContent = `${checked.length} / 5`;
                if ($('rp-preview-card')) $('rp-preview-card').style.borderLeftColor = col;
                if ($('rp-prev-title')) $('rp-prev-title').textContent = `🎭 ${title}`;
                if ($('rp-prev-desc')) $('rp-prev-desc').textContent = desc;
                if ($('rp-prev-list')) {
                    $('rp-prev-list').innerHTML = checked.length
                        ? checked.map(c2 => `<span style="display:inline-block;margin:2px 4px 2px 0;padding:2px 8px;border-radius:6px;background:rgba(88,101,242,0.22);color:#C7D2FE;font-size:0.75rem">@${esc(c2.getAttribute('data-rname') || 'Role')}</span>`).join('')
                        : `<span class="muted small">${isEn ? 'Check up to 5 roles on the left...' : 'Coche jusqu\'à 5 rôles à gauche pour prévisualiser...'}</span>`;
                }
                if ($('rp-prev-btns')) {
                    $('rp-prev-btns').innerHTML = checked.slice(0, 5).map(c2 => `<span style="padding:5px 10px;border-radius:7px;background:#5865F2;color:#fff;font-weight:700;font-size:0.74rem">🏷️ ${esc(c2.getAttribute('data-rname') || 'Role')}</span>`).join('');
                }
            };
            body.querySelectorAll('.rp-role-chk').forEach(chk => chk.addEventListener('change', () => {
                const checked = [...body.querySelectorAll('.rp-role-chk:checked')];
                if (checked.length > 5) {
                    chk.checked = false;
                    toast(isEn ? 'Max 5 roles per panel!' : 'Maximum 5 rôles par panneau !', 'warning');
                }
                updateRpPreview();
            }));
            ['rp-title', 'rp-desc', 'rp-color'].forEach(fid => $(fid)?.addEventListener('input', updateRpPreview));

            let raFilter = 'all';
            const renderRoleAudit = () => {
                const listEl = $('rp-audit-list');
                if (!listEl) return;
                const q = ($('rp-audit-q')?.value || '').trim().toLowerCase();
                const rows = allRoles.filter(rl => {
                    if (raFilter === 'danger' && !rl.dangerous) return false;
                    if (raFilter === 'safe' && rl.dangerous) return false;
                    if (q && !String(rl.name || '').toLowerCase().includes(q)) return false;
                    return true;
                });
                listEl.innerHTML = rows.map(rl => `
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:8px;background:rgba(255,255,255,0.025);font-size:0.82rem">
                        <span style="display:flex;align-items:center;gap:8px;min-width:0">
                            <span style="width:10px;height:10px;border-radius:50%;background:${esc(rl.color && rl.color !== '#000000' ? rl.color : '#94A3B8')};flex-shrink:0"></span>
                            <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">@${esc(rl.name)}</span>
                        </span>
                        ${rl.dangerous ? `<span class="badge badge-danger" style="font-size:0.62rem">⚠️ ADMIN</span>` : `<span class="muted mono" style="font-size:0.7rem">#${rl.position}</span>`}
                    </div>
                `).join('') || `<div class="muted small">${isEn ? 'No matching roles.' : 'Aucun rôle trouvé.'}</div>`;
            };
            renderRoleAudit();
            $('rp-audit-q')?.addEventListener('input', renderRoleAudit);
            body.querySelectorAll('[data-ra-filter]').forEach(btn => btn.addEventListener('click', () => {
                raFilter = btn.getAttribute('data-ra-filter') || 'all';
                body.querySelectorAll('[data-ra-filter]').forEach(b => { b.className = b === btn ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'; });
                renderRoleAudit();
            }));

            $('rp-btn-deploy')?.addEventListener('click', async () => {
                const chId = $('rp-channel')?.value;
                const roleIds = [...body.querySelectorAll('.rp-role-chk:checked')].map(c2 => c2.value).slice(0, 5);
                if (!chId || !roleIds.length) {
                    return toast(isEn ? 'Select a channel and at least 1 role!' : 'Choisis un salon et au moins 1 rôle !', 'error');
                }
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', {
                        action: 'deploy_role_panel',
                        channelId: chId,
                        title: $('rp-title')?.value?.trim(),
                        description: $('rp-desc')?.value?.trim(),
                        color: $('rp-color')?.value || '#38BDF8',
                        roleIds
                    });
                    toast(isEn ? '🚀 Interactive Role Panel deployed!' : '🚀 Panneau de Rôles déployé sur Discord !');
                } catch (e) { toast(e.message || 'Erreur', 'error'); }
            });
            $('inv-btn-reset')?.addEventListener('click', async () => {
                if (!confirm(isEn ? 'Reset all invite counters for this server?' : 'Réinitialiser tous les compteurs d\'invitations du serveur ?')) return;
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'invites_reset' });
                    toast(isEn ? '🔄 Invites reset!' : '🔄 Invitations réinitialisées !');
                    renderDashTabBody();
                } catch (e) { toast(e.message || 'Erreur', 'error'); }
            });
            $('st-btn-setup')?.addEventListener('click', async () => {
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'stats_setup' });
                    toast(isEn ? '📈 Live voice counters created!' : '📈 Compteurs vocaux créés sur Discord !');
                } catch (e) { toast(e.message || 'Erreur', 'error'); }
            });
            $('st-btn-refresh')?.addEventListener('click', async () => {
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'stats_refresh' });
                    toast(isEn ? '🔄 Voice counters refreshed!' : '🔄 Compteurs vocaux actualisés !');
                } catch (e) { toast(e.message || 'Erreur', 'error'); }
            });
            $('st-btn-disable')?.addEventListener('click', async () => {
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'stats_disable' });
                    toast(isEn ? '🗑️ Voice counters removed!' : '🗑️ Compteurs vocaux supprimés !');
                } catch (e) { toast(e.message || 'Erreur', 'error'); }
            });
            return;
        }

        // ------------------------------------------
        // TAB: ACTIVITY JOURNAL + EXPORT / IMPORT
        // ------------------------------------------
        if (activeTab === 'activity') {
            const acts = (d.activity || []).map(a => ({ ...a, _src: 'WEB' }));
            const discordLogs = (d.recentLogs || []).map(l => ({
                label: l.title || l.action || 'Event Discord',
                action: l.category || 'DISCORD',
                actor: l.actor || l.user || 'ShieldGuard',
                at: l.at || Date.now(),
                _src: 'LIVE'
            }));
            const mergedFeed = [...acts, ...discordLogs].sort((a, b) => (b.at || 0) - (a.at || 0));
            const renderFeedRows = (q = '') => {
                const low = q.trim().toLowerCase();
                const list = low
                    ? mergedFeed.filter(x => `${x.label} ${x.action || ''} ${x.actor || ''} ${x._src}`.toLowerCase().includes(low))
                    : mergedFeed;
                return list.length
                    ? list.slice(0, 60).map(a => `
                        <div class="item-row">
                            <div style="min-width:0">
                                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                                    <span class="badge ${a._src === 'LIVE' ? 'badge-success' : 'badge-info'}" style="font-size:0.62rem;padding:2px 6px">${a._src}</span>
                                    <strong>${esc(a.label || a.section)}</strong>
                                    ${a.action ? `<span class="mono small muted">(${esc(a.action)})</span>` : ''}
                                </div>
                                <div class="muted small" style="margin-top:2px">👤 ${esc(a.actor || 'Système')}</div>
                            </div>
                            <span class="muted mono" style="font-size:0.74rem;flex-shrink:0">${formatRelativeAgo(a.at)}</span>
                        </div>`).join('')
                    : `<p class="muted small">${isEn ? 'No matching events yet.' : 'Aucun événement correspondant pour le moment.'}</p>`;
            };
            body.innerHTML = `
                <div class="two-col">
                    <div class="card">
                        <div class="card-header">
                            <h3 class="card-title">🧾 ${isEn ? 'Live Audit Feed (Web & Discord)' : 'Flux d\'Audit en Direct (Web & Discord)'}</h3>
                            <span class="badge badge-success">● ${mergedFeed.length} LIVE</span>
                        </div>
                        <div style="display:flex;gap:8px;margin-bottom:12px">
                            <input type="text" id="audit-feed-search" class="input" placeholder="${isEn ? 'Filter by action, user, or source...' : 'Filtrer par action, membre ou source...'}" style="flex:1">
                        </div>
                        <div class="item-list" id="audit-feed-list" style="max-height:420px;overflow-y:auto">${renderFeedRows()}</div>
                    </div>
                    <div class="card">
                        <div class="card-header"><h3 class="card-title">📦 ${isEn ? 'Export / Import configuration' : 'Export / Import de configuration'}</h3></div>
                        <p class="muted small" style="margin-top:0;line-height:1.6">${isEn
                            ? 'Download your whole setup (security, auto-mod, tickets, logs, welcome, auto-responder) as JSON, or import it into another server in one click.'
                            : 'Téléchargez toute votre configuration (sécurité, auto-mod, tickets, logs, bienvenue, auto-réponses) en JSON, ou importez-la sur un autre serveur en un clic.'}</p>
                        <div style="display:flex;gap:10px;flex-wrap:wrap">
                            <button class="btn btn-secondary" id="cfg-export">⬇️ ${isEn ? 'Export JSON' : 'Exporter en JSON'}</button>
                            <button class="btn btn-primary" id="cfg-import-btn">⬆️ ${isEn ? 'Import JSON' : 'Importer un JSON'}</button>
                            <input type="file" id="cfg-import-file" accept="application/json" class="hidden">
                        </div>
                        <p class="muted small" style="margin:12px 0 0">⚠️ ${isEn ? 'Channel and role IDs are server-specific: re-select them after importing on another server.' : 'Les salons et rôles sont propres à chaque serveur : re-sélectionnez-les après un import sur un autre serveur.'}</p>
                    </div>
                </div>
            `;
            $('audit-feed-search')?.addEventListener('input', (e) => { const listEl = $('audit-feed-list'); if (listEl) listEl.innerHTML = renderFeedRows(e.target.value); });
            $('cfg-export')?.addEventListener('click', () => {
                const payload = {
                    app: 'ShieldGuard', version: '7.0', exportedAt: new Date().toISOString(),
                    guildName: d.guild.name, config: d.config, welcome: d.welcome, tickets: d.tickets, autoResponder: d.autoResponder
                };
                const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `shieldguard-${d.guild.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.json`;
                a.click();
                URL.revokeObjectURL(a.href);
                toast(isEn ? '⬇️ Configuration exported' : '⬇️ Configuration exportée');
            });
            $('cfg-import-btn')?.addEventListener('click', () => $('cfg-import-file').click());
            $('cfg-import-file')?.addEventListener('change', async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                    const data = JSON.parse(await file.text());
                    if (data.app !== 'ShieldGuard' || !data.config) throw new Error(isEn ? 'Invalid ShieldGuard file.' : 'Fichier ShieldGuard invalide.');
                    const { advancedLogs, ...cfg } = data.config;
                    await API.saveGuildSection(activeGuildId, 'security', cfg);
                    await API.saveGuildSection(activeGuildId, 'automod', cfg);
                    await API.saveGuildSection(activeGuildId, 'community', cfg);
                    if (data.welcome) await API.saveGuildSection(activeGuildId, 'welcome', { ...data.welcome, autoroles: cfg.autoroles });
                    if (data.tickets) await API.saveGuildSection(activeGuildId, 'tickets', { ...data.tickets, syncLive: false });
                    activeGuildData = await API.getGuildOverview(activeGuildId);
                    toast(isEn ? '⬆️ Configuration imported & synced!' : '⬆️ Configuration importée et synchronisée !');
                    renderDashboardFrame();
                } catch (err) {
                    toast(err.message, 'error');
                }
                e.target.value = '';
            });
            if (['premium', 'vip'].includes(session?.userSubscription?.tier) || ['premium', 'vip'].includes(session?.subscription?.tier) || ['premium', 'vip'].includes(d.subscription?.tier)) {
            const brandCard = document.createElement('div');
            brandCard.className = 'card';
            brandCard.style.marginTop = '18px';
            brandCard.innerHTML = `
                <div class="card-header">
                    <div>
                        <h3 class="card-title">🎨 ${isEn ? 'Bot Customization & Advanced Systems' : 'Personnalisation du Bot & Systèmes Avancés'}</h3>
                        <div class="muted small">${isEn ? 'Customize bot nickname, embed color, HTML ticket transcripts, voice recap & server API.' : 'Surnom du bot, couleur des embeds, transcripts HTML, récapitulatif vocal et API serveur.'}</div>
                    </div>
                    ${(d.subscription?.tier === 'premium' || d.subscription?.tier === 'vip') ? `<span class="badge badge-success">👑 ${d.subscription.tier.toUpperCase()}</span><button type="button" class="btn btn-primary btn-sm" id="btn-tools-adv-save">💾 ${isEn ? 'Save' : 'Enregistrer'}</button>` : `<span class="badge badge-warning">👑 PREMIUM / VIP</span><a href="#premium" class="btn btn-primary btn-sm" style="text-decoration:none">👑 Débloquer VIP</a>`}
                </div>
                <div class="grid-2" style="gap:10px;margin-bottom:12px">
                    <div class="form-group" style="margin:0">
                        <label class="form-label">🤖 Surnom du Bot sur ce serveur</label>
                        <input type="text" id="adv-bot-name" class="input" maxlength="32" value="${esc(c.customBotName || '')}" placeholder="ShieldGuard">
                    </div>
                    <div class="form-group" style="margin:0">
                        <label class="form-label">🔖 Footer personnalisé</label>
                        <input type="text" id="adv-bot-footer" class="input" maxlength="80" value="${esc(c.customBotFooter || '')}" placeholder="ShieldGuard v10.0 • Votre Serveur">
                    </div>
                    <div class="form-group" style="margin:0">
                        <label class="form-label">🌈 Couleur principale des Embeds</label>
                        <input type="color" id="adv-bot-color" value="${esc(c.customBotColor || '#38BDF8')}" style="width:100%">
                    </div>
                    <div class="form-group" style="margin:0">
                        <label class="form-label">📊 Salon Récapitulatif Vocal Auto</label>
                        <select id="adv-voice-recap" class="select">${channelOptions(r.textChannels, c.voiceRecapChannel)}</select>
                    </div>
                </div>
                <div class="grid-2" style="gap:10px">
                    <div class="toggle-row">
                        <div><strong>📄 Transcripts HTML Tickets</strong><div class="muted small">Génère une archive HTML complète à la fermeture</div></div>
                        <label class="switch"><input type="checkbox" id="adv-html-tk" ${d.tickets?.htmlTranscripts !== false ? 'checked' : ''}><span class="slider"></span></label>
                    </div>
                    <div class="toggle-row">
                        <div><strong>🤖 Auto-DJ IA 24/7 (Musique)</strong><div class="muted small">Enchaîne automatiquement des hits quand la file se vide</div></div>
                        <label class="switch"><input type="checkbox" id="adv-autodj" ${c.autoDjEnabled ? 'checked' : ''}><span class="slider"></span></label>
                    </div>
                    <div class="toggle-row">
                        <div><strong>🔌 API Privée Serveur</strong><div class="muted small">Active l'intégration FiveM / Roblox / Site externe</div></div>
                        <label class="switch"><input type="checkbox" id="adv-priv-api" ${c.privateApiEnabled ? 'checked' : ''}><span class="slider"></span></label>
                    </div>
                </div>
            `;
            body.appendChild(brandCard);
            $('btn-tools-adv-save')?.addEventListener('click', async () => {
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'premium', {
                        customBotName: $('adv-bot-name')?.value || '',
                        customBotFooter: $('adv-bot-footer')?.value || '',
                        customBotColor: $('adv-bot-color')?.value || '#38BDF8',
                        voiceRecapChannel: $('adv-voice-recap')?.value || null,
                        htmlTranscripts: Boolean($('adv-html-tk')?.checked),
                        autoDjEnabled: Boolean($('adv-autodj')?.checked),
                        privateApiEnabled: Boolean($('adv-priv-api')?.checked)
                    });
                    toast('🎨 Personnalisation & Systèmes Avancés enregistrés !');
                } catch (err) { toast(err.message, 'error'); }
            });
            }
            return;
        }

        // ------------------------------------------
        // TAB: ANALYTIQUE & SANTÉ SERVEUR (NEW V6.2)
        // ------------------------------------------
        if (activeTab === 'analytics') {
            const members = d.members || [];
            const botCount = members.filter(m => m.bot).length;
            const humanMembers = members.filter(m => !m.bot);
            const humanCount = Math.max(0, (d.guild.memberCount || members.length) - botCount);
            const totalM = Math.max(1, humanCount + botCount);
            const humanPct = Math.round((humanCount / totalM) * 100);
            const suspectCount = humanMembers.filter(m => {
                const ageDays = m.createdAt ? (Date.now() - m.createdAt) / 86400000 : 999;
                const defAv = String(m.avatar || '').includes('/embed/avatars/');
                return ageDays < 14 || (defAv && /_\d{4,6}$/.test(String(m.username || '')));
            }).length;
            const healthyHumans = Math.max(0, humanMembers.length - suspectCount);
            const healthyPct = humanMembers.length ? Math.round((healthyHumans / humanMembers.length) * 100) : 100;

            const txtCh = (r.textChannels || []).length;
            const vocCh = (r.voiceChannels || []).length;
            const catCh = (r.categories || []).length;
            const totalCh = Math.max(1, txtCh + vocCh + catCh);
            const staffRoles = (r.roles || []).filter(ro => ro.dangerous).length;
            const safeRolesCnt = (r.roles || []).filter(ro => !ro.dangerous).length;
            const totalRoles = Math.max(1, staffRoles + safeRolesCnt);

            const modulesMatrix = [
                ['🛡️ Anti-Raid 24/7', Boolean(c.antiRaid), 'security'],
                ['💣 Anti-Nuke & Guard', Boolean(c.antiNuke || c.protectServer), 'security'],
                ['🧬 Anti-Alt Pro', Boolean(c.antiAlt?.enabled), 'security'],
                ['👻 Anti-GhostPing', Boolean(c.antiGhostPing), 'security'],
                ['🍯 Honeypot Anti-Bot', Boolean(c.honeypotChannel), 'security'],
                ['📜 Logs 6 Flux', Boolean(c.logChannel || (c.advancedLogs && Object.values(c.advancedLogs).some(Boolean))), 'voicelogs'],
                ['🎫 Tickets Pro Studio', Boolean(d.tickets?.categoryId || d.tickets?.panelChannelId), 'tickets'],
                ['🔔 Notifications Live', Boolean(d.notifications?.enabled), 'notifications'],
                ['💰 Économie & Shop', Boolean(d.economy?.enabled), 'economy'],
                ['🎙️ XP Vocal & Niveaux', Boolean(c.levelsEnabled !== false && c.voiceXpEnabled !== false), 'economy'],
                ['👋 Bienvenue HD', Boolean(d.welcome?.channelId), 'welcome'],
                ['🔊 Vocaux Privés', Boolean(c.tempVoiceHub), 'voicelogs']
            ];
            const enabledModules = modulesMatrix.filter(x => x[1]).length;
            const readinessPct = Math.round((enabledModules / modulesMatrix.length) * 100);
            const scoreColor = readinessPct >= 75 ? '#10B981' : (readinessPct >= 45 ? '#F59E0B' : '#EF4444');
            const dashOffset = Math.round(283 - (283 * readinessPct) / 100);

            const recs = modulesMatrix
                .filter(x => !x[1])
                .slice(0, 3)
                .map(([lbl, , tab]) => ({
                    lbl,
                    tab,
                    tip: isEn ? `Enable ${lbl} to strengthen your server score.` : `Activez ${lbl} pour renforcer la sécurité & l'expérience serveur.`
                }));

            const topLvl = d.topLevels || [];
            const topEco = d.topEconomy || [];
            const sym = d.economy?.currencySymbol || '🪙';
            const avatarFor = (uid) => members.find(m => m.id === uid)?.avatar || 'https://cdn.discordapp.com/embed/avatars/0.png';
            const medals = ['🥇', '🥈', '🥉', '#4', '#5'];
            const dbInfo = liveStats?.database || null;

            body.innerHTML = `
                <!-- HERO HEALTH GAUGE + SMART RECOMMENDATIONS -->
                <div class="card">
                    <div class="anl-hero-grid" style="margin-bottom:0">
                        <div class="anl-gauge-box">
                            <svg width="118" height="118" viewBox="0 0 100 100">
                                <circle cx="50" cy="50" r="45" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="8"/>
                                <circle cx="50" cy="50" r="45" fill="none" stroke="${scoreColor}" stroke-width="8" stroke-linecap="round"
                                    stroke-dasharray="283" stroke-dashoffset="${dashOffset}" transform="rotate(-90 50 50)"/>
                                <text x="50" y="48" text-anchor="middle" fill="#fff" font-size="22" font-weight="900">${readinessPct}%</text>
                                <text x="50" y="65" text-anchor="middle" fill="#94A3B8" font-size="8.5" font-weight="700">${isEn ? 'HEALTH SCORE' : 'SANTÉ SERVEUR'}</text>
                            </svg>
                            <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;justify-content:center">
                                <span class="badge ${readinessPct >= 75 ? 'badge-success' : 'badge-warning'}">${enabledModules}/${modulesMatrix.length} ${isEn ? 'Active' : 'Actifs'}</span>
                                ${dbInfo?.connected ? `<span class="badge badge-info">🗄️ MySQL ${dbInfo.latencyMs || 1}ms</span>` : ''}
                            </div>
                        </div>

                        <div>
                            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">
                                <div>
                                    <h3 class="card-title" style="margin:0">🛡️ ${isEn ? 'Smart Security & Optimization Audit' : 'Audit Intelligent & Recommandations'}</h3>
                                    <div class="muted small">${isEn ? 'Real-time diagnosis of your Discord server configuration & member safety.' : 'Diagnostic en temps réel de la sécurité et de la santé de votre serveur Discord.'}</div>
                                </div>
                                ${suspectCount > 0 ? `<button type="button" class="btn btn-secondary btn-sm" data-an-jump="members">⚠️ ${suspectCount} ${isEn ? 'Suspect Alt(s)' : 'Compte(s) Suspect(s)'}</button>` : `<span class="badge badge-success">✅ ${isEn ? 'Clean Community' : 'Communauté Saine'}</span>`}
                            </div>
                            ${recs.length ? `
                                <div style="display:flex;flex-direction:column;gap:8px">
                                    ${recs.map(rc => `
                                        <div class="anl-rec-row">
                                            <span>💡 <strong>${rc.lbl}</strong> — <span class="muted">${rc.tip}</span></span>
                                            <button type="button" class="btn btn-primary btn-sm" data-an-jump="${rc.tab}" style="white-space:nowrap">${isEn ? 'Configure' : 'Configurer'} →</button>
                                        </div>
                                    `).join('')}
                                </div>
                            ` : `<div class="anl-rec-row" style="border-color:rgba(16,185,129,0.4)"><span>🎉 <strong>${isEn ? '100% Optimal!' : 'Configuration Optimale 100% !'}</strong> ${isEn ? 'All 12 ShieldGuard systems are active on your server.' : 'Tous les 12 systèmes ShieldGuard sont actifs sur votre serveur.'}</span></div>`}
                        </div>
                    </div>
                </div>

                <!-- 4 KPI TELEMETRY CARDS -->
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px">
                    <div class="kpi-card" style="padding:18px">
                        <div class="muted small">👥 ${isEn ? 'Humans vs Bots' : 'Humains vs Bots'}</div>
                        <div class="mono" style="font-size:1.45rem;font-weight:800;color:#fff;margin:6px 0">${humanCount.toLocaleString()} <span class="muted small" style="font-size:0.8rem">/ ${botCount} bots</span></div>
                        <div style="height:6px;border-radius:999px;background:rgba(255,255,255,0.08);overflow:hidden"><div style="width:${humanPct}%;height:100%;background:linear-gradient(90deg,#10B981,#38BDF8)"></div></div>
                    </div>
                    <div class="kpi-card" style="padding:18px">
                        <div class="muted small">💎 ${isEn ? 'Server Boosts' : 'Boosts Nitro'}</div>
                        <div class="mono" style="font-size:1.45rem;font-weight:800;color:#C084FC;margin:6px 0">${d.guild.boostCount || 0} <span class="muted small" style="font-size:0.8rem">Tier ${d.guild.boostTier || 0}</span></div>
                        <div class="muted small">${isEn ? 'Active Nitro server level' : 'Niveau Nitro actuel du serveur'}</div>
                    </div>
                    <div class="kpi-card" style="padding:18px">
                        <div class="muted small">🧩 ${isEn ? 'Active ShieldGuard Modules' : 'Modules ShieldGuard Actifs'}</div>
                        <div class="mono" style="font-size:1.45rem;font-weight:800;color:#4ADE80;margin:6px 0">${enabledModules} <span class="muted small" style="font-size:0.8rem">/ ${modulesMatrix.length}</span></div>
                        <div style="height:6px;border-radius:999px;background:rgba(255,255,255,0.08);overflow:hidden"><div style="width:${readinessPct}%;height:100%;background:${scoreColor}"></div></div>
                    </div>
                    <div class="kpi-card" style="padding:18px">
                        <div class="muted small">🏗️ ${isEn ? 'Structure & Backups' : 'Structure & Backups'}</div>
                        <div class="mono" style="font-size:1.45rem;font-weight:800;color:#fff;margin:6px 0">${txtCh + vocCh} <span class="muted small" style="font-size:0.8rem">salons • ${staffRoles + safeRolesCnt} rôles</span></div>
                        <div class="muted small">${catCh} ${isEn ? 'categories' : 'catégories'} • ${(d.backups || []).length} backup(s)</div>
                    </div>
                </div>

                <!-- 12-SYSTEM ACTIVATION MATRIX (FIXED LEGIBILITY + 4x3 BALANCED GRID) -->
                <div class="card">
                    <div class="card-header">
                        <div>
                            <h3 class="card-title">🧩 ${isEn ? '12-System Server Readiness Matrix' : 'Matrice d\'Activation des 12 Systèmes'}</h3>
                            <div class="muted small">${isEn ? 'Click any module to jump directly to its studio.' : 'Cliquez sur n\'importe quel module pour le configurer instantanément.'}</div>
                        </div>
                        <span class="badge ${readinessPct >= 75 ? 'badge-success' : 'badge-warning'}">${readinessPct}% ${isEn ? 'Ready' : 'Configuré'}</span>
                    </div>
                    <div class="anl-matrix-grid">
                        ${modulesMatrix.map(([lbl, ok, tab]) => `
                            <button type="button" class="anl-mod-btn ${ok ? 'is-on' : ''}" data-an-jump="${tab}">
                                <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${lbl}</span>
                                <span class="badge ${ok ? 'badge-success' : 'badge-info'}" style="font-size:0.65rem;flex-shrink:0">${ok ? 'ON' : 'OFF'}</span>
                            </button>
                        `).join('')}
                    </div>
                </div>

                <!-- BREAKDOWN & COMMUNITY PODIUM -->
                <div class="two-col">
                    <div class="card">
                        <div class="card-header"><h3 class="card-title">🏗️ ${isEn ? 'Server Structure & Member Health' : 'Structure Serveur & Santé Membres'}</h3></div>
                        <div style="display:flex;flex-direction:column;gap:12px">
                            ${[
                                ['💬 Salons Texte', txtCh, Math.round((txtCh / totalCh) * 100), '#38BDF8'],
                                ['🔊 Salons Vocaux', vocCh, Math.round((vocCh / totalCh) * 100), '#10B981'],
                                ['📁 Catégories', catCh, Math.round((catCh / totalCh) * 100), '#A855F7'],
                                ['🛡️ Rôles Staff / Admin', staffRoles, Math.round((staffRoles / totalRoles) * 100), '#F43F5E'],
                                ['🏷️ Rôles Membres', safeRolesCnt, Math.round((safeRolesCnt / totalRoles) * 100), '#F59E0B'],
                                ['✅ Comptes Sains (>14j)', healthyHumans, healthyPct, '#22C55E']
                            ].map(([label, val, pct, col]) => `
                                <div>
                                    <div style="display:flex;justify-content:space-between;font-size:0.8rem;margin-bottom:5px">
                                        <span>${label}</span>
                                        <strong class="mono">${val} (${pct}%)</strong>
                                    </div>
                                    <div style="height:7px;border-radius:999px;background:rgba(255,255,255,0.07);overflow:hidden">
                                        <div style="width:${pct}%;height:100%;background:${col};border-radius:999px"></div>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>

                    <div class="card">
                        <div class="card-header"><h3 class="card-title">🏆 ${isEn ? 'Top Active Community Members' : 'Podium Activité Communauté'}</h3></div>
                        ${topLvl.length ? `<div class="item-list">${topLvl.slice(0, 5).map((u, i) => `
                            <div class="item-row">
                                <span style="display:flex;align-items:center;gap:8px">
                                    <strong style="min-width:22px">${medals[i] || ('#' + (i + 1))}</strong>
                                    <img src="${esc(avatarFor(u.userId))}" alt="" style="width:26px;height:26px;border-radius:50%;object-fit:cover">
                                    <strong>${esc(u.username || u.userId)}</strong>
                                </span>
                                <span class="mono small"><strong>Niv.${u.level || 0}</strong> • 🎙️ ${u.voiceMinutes || 0}m • ${(u.totalXp || 0).toLocaleString()} XP</span>
                            </div>
                        `).join('')}</div>` : `<p class="muted small">${isEn ? 'Activity leaderboard populates live as members chat & talk in voice.' : 'Le podium se remplit automatiquement dès que les membres discutent en texte ou vocal.'}</p>`}
                        ${topEco.length ? `
                            <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border)">
                                <div class="muted small" style="margin-bottom:8px;font-weight:800">${esc(sym)} Top Richesse</div>
                                <div class="item-list">${topEco.slice(0, 3).map((e, i) => `
                                    <div class="item-row" style="padding:8px 10px">
                                        <span style="display:flex;align-items:center;gap:8px">
                                            <strong style="min-width:22px">${medals[i]}</strong>
                                            <img src="${esc(avatarFor(e.userId))}" alt="" style="width:24px;height:24px;border-radius:50%;object-fit:cover">
                                            <span>${esc(e.username || e.userId)}</span>
                                        </span>
                                        <span class="mono small"><strong>${Number(e.netWorth || 0).toLocaleString()}</strong> ${esc(sym)}</span>
                                    </div>
                                `).join('')}</div>
                            </div>
                        ` : ''}
                    </div>
                </div>
            `;

            body.querySelectorAll('[data-an-jump]').forEach(btn => {
                btn.addEventListener('click', () => switchDashTab(btn.getAttribute('data-an-jump')));
            });
            return;
        }

        // ------------------------------------------
        // TAB 1: OVERVIEW & SECURITY AUDIT
        // ------------------------------------------
        if (activeTab === 'notifications') {
            const n = d.notifications || { enabled: false, channelId: null, mentionRoleId: null, raidAlerts: true, nukeAlerts: true, banKickAlerts: true, boostAlerts: true, ticketAlerts: true, levelUpAlerts: false };
            const trigItems = [
                { id: 'notif-raid', checked: n.raidAlerts !== false, title: isEn ? 'Anti-Raid Alerts' : 'Alertes Anti-Raid', desc: isEn ? 'Join waves, clone bursts & automatic locks' : 'Vagues de joins, clones et verrouillages auto' },
                { id: 'notif-nuke', checked: n.nukeAlerts !== false, title: isEn ? 'Anti-Nuke Alerts' : 'Alertes Anti-Nuke', desc: isEn ? 'Mass channel, role or ban actions blocked' : 'Suppressions massives de salons, rôles et bans' },
                { id: 'notif-dlp', checked: n.dlpAlerts !== false, title: isEn ? 'CyberDefense DLP' : 'CyberDéfense DLP', desc: isEn ? 'Token leaks, API keys & malicious files' : 'Fuites de tokens, clés API et fichiers malveillants' },
                { id: 'notif-bankick', checked: n.banKickAlerts !== false, title: isEn ? 'Bans & Kicks' : 'Bans & Expulsions', desc: isEn ? 'Moderation sanctions & audit triggers' : 'Sanctions de modération et expulsions staff' },
                { id: 'notif-boost', checked: n.boostAlerts !== false, title: isEn ? 'Server Boosts' : 'Boosts Serveur', desc: isEn ? 'New Nitro boosts & tier upgrades' : 'Nouveaux Nitro Boosts et paliers atteints' },
                { id: 'notif-ticket', checked: n.ticketAlerts !== false, title: isEn ? 'Ticket Openings' : 'Ouverture Tickets', desc: isEn ? 'New support tickets awaiting staff' : 'Nouveaux tickets en attente de prise en charge' },
                { id: 'notif-joinleave', checked: Boolean(n.memberJoinLeaveAlerts), title: isEn ? 'Suspect Joins & Leaves' : 'Arrivées & Départs suspects', desc: isEn ? 'New accounts (<7d) or flagged profiles' : 'Comptes récents (<7j) ou profils à risque' },
                { id: 'notif-level', checked: Boolean(n.levelUpAlerts), title: isEn ? 'Level-Up Promotions' : 'Passages de Niveau', desc: isEn ? 'XP milestones & rank role rewards' : 'Paliers d\'XP et attribution des rôles de rang' }
            ];
            const activeTrigCount = trigItems.filter(x => x.checked).length;
            const feeds = Array.isArray(n.socialFeeds) ? n.socialFeeds : [];

            body.innerHTML = `
                <div class="card sg-notif-card" style="margin-bottom:18px">
                    <div class="card-header" style="align-items:flex-start;gap:12px">
                        <div>
                            <div class="sg-ed-sec-kicker" style="margin-bottom:2px">${isEn ? 'EVENT ALERTS ENGINE' : 'MOTEUR D\'ALERTES TEMPS RÉEL'}</div>
                            <h3 class="card-title" style="margin:0">${isEn ? 'Server Notifications' : 'Notifications du Serveur'}</h3>
                            <div class="muted small" style="margin-top:3px">${isEn ? 'Route security, moderation and community events to Discord in real time.' : 'Routez vos alertes sécurité, modération et communauté en direct sur Discord.'}</div>
                        </div>
                        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                            <span class="badge badge-info">${activeTrigCount} / ${trigItems.length} ${isEn ? 'triggers' : 'actifs'}</span>
                            <span class="badge ${n.enabled ? 'badge-success' : 'badge-info'}">${n.enabled ? (isEn ? 'Active' : 'Actif') : (isEn ? 'Inactive' : 'Inactif')}</span>
                        </div>
                    </div>

                    <label class="toggle-row sg-notif-master">
                        <div>
                            <div style="font-weight:700;color:#F3F4F6">${isEn ? 'Enable Real-Time Notifications' : 'Activer le système de Notifications'}</div>
                            <div class="muted small">${isEn ? 'Master switch for all Discord alerts on this server' : 'Interrupteur principal pour toutes les alertes Discord de ce serveur'}</div>
                        </div>
                        <input type="checkbox" id="notif-enabled" ${n.enabled ? 'checked' : ''}>
                    </label>

                    <div class="sg-notif-routing-grid">
                        <div class="form-group" style="margin:0">
                            <label class="form-label">${isEn ? 'Notification Channel' : 'Salon principal'}</label>
                            <select id="notif-channel" class="select">
                                <option value="">-- ${isEn ? 'Select a channel' : 'Choisir un salon'} --</option>
                                ${(r.textChannels || []).map(ch => `<option value="${esc(ch.id)}" ${n.channelId === ch.id ? 'selected' : ''}>#${esc(ch.name)}</option>`).join('')}
                            </select>
                        </div>
                        <div class="form-group" style="margin:0">
                            <label class="form-label">${isEn ? 'Role to Mention (optional)' : 'Rôle à mentionner (optionnel)'}</label>
                            <select id="notif-role" class="select">
                                <option value="">-- ${isEn ? 'No mention' : 'Aucune mention'} --</option>
                                ${(r.roles || []).map(rl => `<option value="${esc(rl.id)}" ${n.mentionRoleId === rl.id ? 'selected' : ''}>@${esc(rl.name)}</option>`).join('')}
                            </select>
                        </div>
                        <div class="form-group" style="margin:0">
                            <label class="form-label">${isEn ? 'Anti-Spam Cooldown' : 'Délai anti-spam'}</label>
                            <select id="notif-cooldown" class="select">
                                <option value="0" ${Number(n.cooldownSeconds || 0) === 0 ? 'selected' : ''}>${isEn ? 'Instant (0s)' : 'Instantané (0s)'}</option>
                                <option value="15" ${Number(n.cooldownSeconds || 0) === 15 ? 'selected' : ''}>15 ${isEn ? 'seconds' : 'secondes'}</option>
                                <option value="30" ${Number(n.cooldownSeconds || 0) === 30 ? 'selected' : ''}>30 ${isEn ? 'seconds' : 'secondes'}</option>
                                <option value="60" ${Number(n.cooldownSeconds || 0) === 60 ? 'selected' : ''}>60 ${isEn ? 'seconds' : 'secondes'}</option>
                            </select>
                        </div>
                    </div>

                    <div class="sg-notif-presets">
                        <span class="muted small">${isEn ? 'Quick presets:' : 'Préréglages :'}</span>
                        <button type="button" class="pill" id="notif-preset-sec">${isEn ? 'Security Only' : 'Sécurité uniquement'}</button>
                        <button type="button" class="pill" id="notif-preset-all">${isEn ? 'Enable All' : 'Tout activer'}</button>
                        <button type="button" class="pill" id="notif-preset-off">${isEn ? 'Disable All' : 'Tout désactiver'}</button>
                    </div>

                    <div class="sg-notif-triggers-grid">
                        ${trigItems.map(item => `
                            <label class="sg-notif-trig-tile">
                                <div style="min-width:0">
                                    <div class="sg-notif-trig-title">${esc(item.title)}</div>
                                    <div class="muted small" style="line-height:1.4">${esc(item.desc)}</div>
                                </div>
                                <input type="checkbox" id="${item.id}" ${item.checked ? 'checked' : ''}>
                            </label>
                        `).join('')}
                    </div>

                    <div style="display:flex;gap:10px;flex-wrap:wrap;padding-top:14px;border-top:1px solid var(--sg-hairline)">
                        <button type="button" class="btn btn-primary" id="btn-save-notif">${isEn ? 'Save Changes' : 'Enregistrer'}</button>
                        <button type="button" class="btn btn-secondary" id="btn-test-notif">${isEn ? 'Send Test to Discord' : 'Tester sur Discord'}</button>
                    </div>
                </div>

                <div class="card sg-notif-card">
                    <div class="card-header" style="align-items:flex-start;gap:12px">
                        <div>
                            <div class="sg-ed-sec-kicker" style="margin-bottom:2px">${isEn ? 'SOCIAL & RSS FEEDS' : 'FLUX SOCIAUX & RSS'}</div>
                            <h3 class="card-title" style="margin:0">${isEn ? 'Streamers, Socials & Websites' : 'Notifications Sociales, Streamers & Sites Web'}</h3>
                            <div class="muted small" style="margin-top:3px">${isEn ? 'Automatic announcements for Twitch, YouTube, TikTok, Kick, Steam and RSS feeds.' : 'Annonces automatiques pour Twitch, YouTube, TikTok, Kick, Steam et flux RSS.'}</div>
                        </div>
                        <span class="badge badge-info">${feeds.length} / 25</span>
                    </div>

                    <div class="sg-soc-form">
                        <div class="two-col" style="gap:10px">
                            <div class="form-group" style="margin:0">
                                <label class="form-label">${isEn ? 'Platform' : 'Plateforme'}</label>
                                <select id="soc-platform" class="select">
                                    <option value="twitch">Twitch — Live Stream</option>
                                    <option value="youtube">YouTube — Vidéo / Live</option>
                                    <option value="tiktok">TikTok — Vidéo / Live</option>
                                    <option value="kick">Kick — Live Stream</option>
                                    <option value="steam">Steam — Jeu / News</option>
                                    <option value="website">Site Web — Flux RSS / Atom</option>
                                </select>
                            </div>
                            <div class="form-group" style="margin:0">
                                <label class="form-label">${isEn ? 'Creator / Channel / URL' : 'Pseudo, @chaîne, AppID ou URL'}</label>
                                <input type="text" id="soc-target" class="input" placeholder="ex: @shieldguard.officiel ou https://...">
                            </div>
                        </div>

                        <div class="two-col" style="gap:10px">
                            <div class="form-group" style="margin:0">
                                <label class="form-label">${isEn ? 'Target Channel' : 'Salon d\'annonce'}</label>
                                <select id="soc-channel" class="select">
                                    <option value="">-- ${isEn ? 'Default channel above' : 'Salon principal ci-dessus'} --</option>
                                    ${(r.textChannels || []).map(ch => `<option value="${esc(ch.id)}">#${esc(ch.name)}</option>`).join('')}
                                </select>
                            </div>
                            <div class="form-group" style="margin:0">
                                <label class="form-label">${isEn ? 'Role to Ping (optional)' : 'Rôle à mentionner (optionnel)'}</label>
                                <select id="soc-role" class="select">
                                    <option value="">-- ${isEn ? 'Default role / None' : 'Rôle par défaut / Aucun'} --</option>
                                    ${(r.roles || []).map(rl => `<option value="${esc(rl.id)}">@${esc(rl.name)}</option>`).join('')}
                                </select>
                            </div>
                        </div>

                        <div class="form-group" style="margin:0">
                            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px">
                                <label class="form-label" style="margin:0">${isEn ? 'Custom Announcement Message' : 'Message personnalisé'}</label>
                                <div class="sg-soc-vars">
                                    ${['{creator}', '{title}', '{platform}', '{url}'].map(v => `<button type="button" class="sg-var-chip" data-soc-var="${v}">${v}</button>`).join('')}
                                </div>
                            </div>
                            <input type="text" id="soc-msg" class="input" placeholder="${isEn ? 'Ex: {creator} just went live on {platform}!' : 'Ex : {creator} vient de publier sur {platform} !'}">
                        </div>

                        <div>
                            <button type="button" class="btn btn-primary btn-sm" id="btn-soc-add">${isEn ? '+ Add Social Feed' : '+ Ajouter cette notification'}</button>
                        </div>
                    </div>

                    <div class="sg-soc-list">
                        ${feeds.length ? feeds.map(f => {
                            const labels = { twitch: 'Twitch', youtube: 'YouTube', tiktok: 'TikTok', kick: 'Kick', steam: 'Steam', website: 'RSS / Web' };
                            const chName = (r.textChannels || []).find(c2 => c2.id === f.channelId)?.name;
                            const roleName = (r.roles || []).find(rl => rl.id === f.mentionRoleId)?.name;
                            const isPaused = Boolean(f.paused);
                            return `
                                <div class="sg-soc-row ${isPaused ? 'is-paused' : ''}">
                                    <div style="min-width:0;flex:1">
                                        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                                            <span class="sg-soc-plat plat-${esc(f.platform)}">${labels[f.platform] || esc(f.platform)}</span>
                                            <strong class="mono" style="color:#F3F4F6;font-size:0.86rem">${esc(f.target)}</strong>
                                            <span class="badge ${isPaused ? 'badge-warning' : 'badge-success'}" style="font-size:0.64rem">${isPaused ? (isEn ? 'Paused' : 'En pause') : (isEn ? 'Active' : 'Actif')}</span>
                                        </div>
                                        <div class="muted small" style="display:flex;gap:10px;flex-wrap:wrap;margin-top:4px">
                                            ${chName ? `<span>#${esc(chName)}</span>` : `<span>${isEn ? 'Default channel' : 'Salon principal'}</span>`}
                                            ${roleName ? `<span>@${esc(roleName)}</span>` : ''}
                                            ${f.message ? `<span style="opacity:0.8">« ${esc(f.message)} »</span>` : ''}
                                        </div>
                                    </div>
                                    <div style="display:flex;gap:6px;flex-shrink:0;flex-wrap:wrap">
                                        <button type="button" class="btn btn-secondary btn-sm" data-test-soc="${esc(f.id)}">${isEn ? 'Test' : 'Tester'}</button>
                                        <button type="button" class="btn btn-secondary btn-sm" data-toggle-soc="${esc(f.id)}">${isPaused ? (isEn ? 'Resume' : 'Reprendre') : (isEn ? 'Pause' : 'Pause')}</button>
                                        <button type="button" class="btn btn-danger btn-sm" data-rm-soc="${esc(f.id)}" title="${isEn ? 'Remove' : 'Supprimer'}">✕</button>
                                    </div>
                                </div>
                            `;
                        }).join('') : `<div class="muted small" style="text-align:center;padding:24px;border:1px dashed var(--sg-hairline);border-radius:10px">${isEn ? 'No social feeds configured yet.' : 'Aucune notification Twitch, YouTube, TikTok, Kick, Steam ou RSS configurée.'}</div>`}
                    </div>
                </div>
            `;

            const setTriggers = (ids) => {
                trigItems.forEach(item => {
                    const el = $(item.id);
                    if (el) el.checked = ids.includes(item.id);
                });
            };
            $('notif-preset-sec')?.addEventListener('click', () => setTriggers(['notif-raid', 'notif-nuke', 'notif-dlp', 'notif-bankick']));
            $('notif-preset-all')?.addEventListener('click', () => setTriggers(trigItems.map(x => x.id)));
            $('notif-preset-off')?.addEventListener('click', () => setTriggers([]));

            body.querySelectorAll('[data-soc-var]').forEach(chip => {
                chip.addEventListener('click', () => {
                    const inp = $('soc-msg');
                    if (!inp) return;
                    const v = chip.getAttribute('data-soc-var');
                    inp.value = (inp.value ? inp.value.trimEnd() + ' ' : '') + v;
                    inp.focus();
                });
            });

            $('btn-save-notif')?.addEventListener('click', async () => {
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'notifications', {
                        enabled: Boolean($('notif-enabled')?.checked),
                        channelId: $('notif-channel')?.value || null,
                        mentionRoleId: $('notif-role')?.value || null,
                        cooldownSeconds: Number($('notif-cooldown')?.value || 0),
                        raidAlerts: Boolean($('notif-raid')?.checked),
                        nukeAlerts: Boolean($('notif-nuke')?.checked),
                        dlpAlerts: Boolean($('notif-dlp')?.checked),
                        banKickAlerts: Boolean($('notif-bankick')?.checked),
                        boostAlerts: Boolean($('notif-boost')?.checked),
                        ticketAlerts: Boolean($('notif-ticket')?.checked),
                        memberJoinLeaveAlerts: Boolean($('notif-joinleave')?.checked),
                        levelUpAlerts: Boolean($('notif-level')?.checked)
                    });
                    toast(isEn ? 'Notifications saved!' : 'Notifications enregistrées !');
                    renderDashTabBody();
                } catch (err) { toast(err.message, 'error'); }
            });
            $('btn-soc-add')?.addEventListener('click', async () => {
                const platform = $('soc-platform')?.value || 'twitch';
                const target = $('soc-target')?.value.trim();
                const channelId = $('soc-channel')?.value || $('notif-channel')?.value || null;
                const mentionRoleId = $('soc-role')?.value || null;
                const message = $('soc-msg')?.value.trim() || '';
                if (!target) return toast(isEn ? 'Enter a creator handle, AppID or URL.' : 'Entrez un pseudo, @chaîne ou URL.', 'error');
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'social_notif_add', platform, target, channelId, mentionRoleId, message });
                    toast(isEn ? 'Social feed added!' : 'Notification sociale ajoutée !');
                    renderDashTabBody();
                } catch (err) { toast(err.message, 'error'); }
            });
            body.querySelectorAll('[data-test-soc]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    try {
                        await API.saveGuildSection(activeGuildId, 'actions', { action: 'social_notif_test', id: btn.getAttribute('data-test-soc') });
                        toast(isEn ? 'Test social alert sent to Discord!' : 'Alerte sociale de test envoyée sur Discord !');
                    } catch (err) { toast(err.message, 'error'); }
                });
            });
            body.querySelectorAll('[data-toggle-soc]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'social_notif_toggle', id: btn.getAttribute('data-toggle-soc') });
                        toast(isEn ? 'Feed status updated.' : 'Statut du flux mis à jour.');
                        renderDashTabBody();
                    } catch (err) { toast(err.message, 'error'); }
                });
            });
            body.querySelectorAll('[data-rm-soc]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'social_notif_remove', id: btn.getAttribute('data-rm-soc') });
                        toast(isEn ? 'Social feed removed.' : 'Notification sociale supprimée.');
                        renderDashTabBody();
                    } catch (err) { toast(err.message, 'error'); }
                });
            });
            $('btn-test-notif')?.addEventListener('click', async () => {
                try {
                    await API.saveGuildSection(activeGuildId, 'actions', {
                        action: 'test_notification',
                        channelId: $('notif-channel')?.value || null,
                        mentionRoleId: $('notif-role')?.value || null
                    });
                    toast(isEn ? 'Test notification sent to Discord!' : 'Notification test envoyée sur Discord !');
                } catch (err) { toast(err.message, 'error'); }
            });
            return;
        }
        if (activeTab === 'overview') {
            const score = d.audit?.score ?? 0;
            const circ = 2 * Math.PI * 52;
            const offset = circ - (circ * score) / 100;
            const gaugeColor = score >= 80 ? '#2ECC71' : (score >= 50 ? '#F1C40F' : '#ED4245');

            body.innerHTML = `
                <div class="quick-launch-grid">
                    ${[
                        ['virtual',  '🖥️', isEn ? 'Virtual Discord Client' : 'Client Discord Virtuel', isEn ? 'Live messages, roles & channels' : 'Messages réels, rôles & salons'],
                        ['tickets',  '🎫', 'Tickets Pro Studio V3', isEn ? '6 themes & live simulator' : '6 thèmes & simulateur live'],
                        ['economy',  '💰', isEn ? 'Economy, Shop & AFK' : 'Économie, Shop & AFK', isEn ? 'Currency, roles & Voice XP' : 'Devise, boutique & XP Vocal'],
                        ['music',    '🎵', isEn ? 'Music & Playlists Studio' : 'Studio Musique & Playlists', isEn ? '12 playlists, custom & radios' : '12 playlists, custom & radios'],
                        ['welcome',  '👋', isEn ? 'Welcome HD Cards' : 'Cartes Bienvenue HD', isEn ? '26 wallpapers, 6 styles & roles' : '26 fonds HD, 6 styles & rôles'],
                        ['announce', '📢', isEn ? 'Embeds & Giveaways' : 'Annonces & Giveaways', isEn ? 'Rich embeds & live polls' : 'Embeds, sondages & giveaways']
                    ].map(([tabId, ico, title, sub]) => `
                        <button type="button" class="quick-launch-btn" data-ov-jump="${tabId}">
                            <div class="dash-bento-ico accent">${ico}</div>
                            <div style="min-width:0">
                                <div style="font-weight:800;font-size:0.88rem;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(title)}</div>
                                <div class="muted small" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(sub)}</div>
                            </div>
                        </button>
                    `).join('')}
                </div>

                <div class="card">
                    <div class="card-header">
                        <h3 class="card-title">🛡️ ${isEn ? '8-Pillar Security Audit Score' : 'Score d\'Audit de Sécurité (8 Piliers)'}</h3>
                        <div style="display:flex;gap:8px;flex-wrap:wrap">
                            <button class="btn btn-primary btn-sm" id="act-wizard-all">🚀 ${isEn ? '1-Click Full Setup' : 'Setup Complet 1-Clic'}</button>
                            <button class="btn btn-secondary btn-sm" id="act-full-shield">⚡ ${isEn ? 'Full Shield 100%' : 'Full Shield 100%'}</button>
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
                            ${(() => {
                                const CHECK_LABELS = {
                                    antiRaid: 'Anti-Raid 24/7',
                                    antiNuke: 'Anti-Nuke',
                                    antiBot: 'Anti-Bot',
                                    antiLink: isEn ? 'Anti-Links' : 'Anti-Liens',
                                    antiSpam: 'Anti-Spam',
                                    protectServer: 'ServerGuard',
                                    honeypot: 'Honeypot',
                                    logs: isEn ? 'Audit Logs' : 'Logs 6 Flux'
                                };
                                return (d.audit?.checks || []).map(ch => `
                                    <div class="item-row" style="padding:9px 12px;cursor:pointer" data-dash-tab="${ch.key === 'logs' ? 'voicelogs' : 'security'}">
                                        <span class="small">${ch.ok ? '🟢' : '🔴'} <strong>${esc(CHECK_LABELS[ch.key] || ch.key)}</strong></span>
                                        <span class="mono small muted">+${ch.pts}</span>
                                    </div>
                                `).join('');
                            })()}
                        </div>
                    </div>
                </div>

                <div class="two-col">
                    <div class="card">
                        <div class="card-header"><h3 class="card-title">💾 ${isEn ? 'Recent Backups' : 'Sauvegardes Récentes'}</h3></div>
                        ${d.backups?.length
                            ? `<div class="item-list">${d.backups.slice(0, 5).map(b => {
                                const chCount = Array.isArray(b.channels) ? b.channels.length : (typeof b.channels === 'number' ? b.channels : 0);
                                const rCount = Array.isArray(b.roles) ? b.roles.length : (typeof b.roles === 'number' ? b.roles : 0);
                                return `
                                <div class="item-row">
                                    <div><strong>${esc(b.name || b.id)}</strong><div class="muted small mono">${esc(b.id)}</div></div>
                                    <div style="display:flex;align-items:center;gap:6px">
                                        <span class="badge badge-info">${chCount} ${isEn ? 'ch' : 'salons'} • ${rCount} ${isEn ? 'roles' : 'rôles'}</span>
                                        <button class="btn btn-secondary btn-sm" data-restore-backup="${esc(b.id)}" style="padding:3px 7px;font-size:0.74rem" title="${isEn ? 'Restore backup' : 'Restaurer'}">♻️</button>
                                        <button class="btn btn-ghost btn-sm" data-del-backup="${esc(b.id)}" style="padding:3px 7px;font-size:0.74rem" title="${isEn ? 'Delete backup' : 'Supprimer'}">🗑️</button>
                                    </div>
                                </div>`;
                            }).join('')}</div>`
                            : `<p class="muted small">${isEn ? 'No snapshots yet. Click "Create Backup" above.' : 'Aucune sauvegarde. Cliquez sur "Créer une Backup".'}</p>`
                        }
                    </div>
                    <div class="card">
                        <div class="card-header">
                            <h3 class="card-title">📨 ${isEn ? 'Top Inviters' : 'Top Invitations'}</h3>
                            ${d.topInvites?.length ? `<button type="button" class="btn btn-ghost btn-sm" id="act-reset-invites" style="font-size:0.72rem">🔄 ${isEn ? 'Reset' : 'Réinitialiser'}</button>` : ''}
                        </div>
                        ${d.topInvites?.length
                            ? `<div class="item-list">${d.topInvites.slice(0, 5).map((u, i) => {
                                const foundM = (d.members || []).find(m => m.id === u.userId);
                                const label = u.tag || foundM?.displayName || foundM?.username || u.userId;
                                return `
                                <div class="item-row">
                                    <span><strong>#${i + 1}</strong> ${esc(label)}</span>
                                    <span class="badge badge-success">${u.total} ${isEn ? 'valid' : 'valide(s)'}</span>
                                </div>`;
                            }).join('')}</div>`
                            : `<p class="muted small">${isEn ? 'Invite tracking updates live as members join.' : 'Le classement se remplit en direct à chaque arrivée.'}</p>`
                        }
                    </div>
                </div>
                <div class="two-col">
                    <div class="card">
                        <div class="card-header">
                            <div>
                                <h3 class="card-title">📊 ${isEn ? 'Live Server Stats Counters (/stats)' : 'Compteurs Statistiques Live (/stats)'}</h3>
                                <div class="muted small">${isEn ? 'Auto-updating locked voice channels: Members, Humans & Boosts.' : 'Salons vocaux compteurs auto-actualisés : Membres, Humains & Boosts.'}</div>
                            </div>
                        </div>
                        <div style="display:flex;gap:8px;flex-wrap:wrap">
                            <button class="btn btn-primary btn-sm" id="act-stats-setup">📊 ${isEn ? 'Deploy 3 Live Counters' : 'Déployer les 3 Compteurs'}</button>
                            <button class="btn btn-secondary btn-sm" id="act-stats-refresh">🔄 ${isEn ? 'Refresh Now' : 'Actualiser'}</button>
                            <button class="btn btn-danger btn-sm" id="act-stats-disable">🗑️ ${isEn ? 'Remove' : 'Supprimer'}</button>
                        </div>
                    </div>

                    <div class="card">
                        <div class="card-header">
                            <div>
                                <h3 class="card-title">🧹 ${isEn ? 'Quick Channel Moderation (/clear, /slowmode, /lock)' : 'Modération Rapide Salon (/clear, /slowmode, /lock)'}</h3>
                                <div class="muted small">${isEn ? 'Purge messages, set slowmode or lock any text channel directly.' : 'Nettoyez un salon, réglez le slowmode ou verrouillez-le en 1 clic.'}</div>
                            </div>
                        </div>
                        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">
                            <select id="ov-mod-ch" class="select" style="flex:1;min-width:160px;font-size:0.8rem">${channelOptions(r.textChannels, null, '#')}</select>
                            <select id="ov-slow-sec" class="select" style="width:110px;font-size:0.8rem">
                                <option value="0">Slow: OFF</option>
                                <option value="5">5s</option>
                                <option value="15">15s</option>
                                <option value="30">30s</option>
                                <option value="60">1 min</option>
                            </select>
                            <button class="btn btn-secondary btn-sm" id="act-ch-slow">⏱️ Slowmode</button>
                        </div>
                        <div style="display:flex;gap:6px;flex-wrap:wrap">
                            <button class="btn btn-secondary btn-sm" data-ov-purge="10">🧹 Purge 10</button>
                            <button class="btn btn-secondary btn-sm" data-ov-purge="50">🧹 Purge 50</button>
                            <button class="btn btn-secondary btn-sm" id="act-ch-renew">♻️ Renew</button>
                            <button class="btn btn-danger btn-sm" id="act-ch-lock">🔒 Lock</button>
                            <button class="btn btn-primary btn-sm" id="act-ch-unlock">🔓 Unlock</button>
                        </div>
                    </div>
                </div>

                <div class="card">
                    <div class="card-header">
                        <div>
                            <h3 class="card-title">🧪 ${isEn ? 'Live Test Center & Emergency Defense' : 'Centre de Tests en Direct & Urgence'}</h3>
                            <div class="muted small">${isEn ? 'Send real test notifications to Discord or trigger 1-click emergency lockdown.' : 'Envoyez de vrais tests sur votre Discord ou déclenchez le Mode Panique en 1 clic.'}</div>
                        </div>
                        <span class="badge badge-success">LIVE</span>
                    </div>
                    <div style="display:flex;gap:10px;flex-wrap:wrap">
                        <button class="btn btn-secondary btn-sm" id="act-test-sec">🛡️ ${isEn ? 'Test Security Alert' : 'Tester Alerte Sécurité'}</button>
                        <button class="btn btn-secondary btn-sm" id="act-test-log">📜 ${isEn ? 'Test Server Logs' : 'Tester Logs Serveur'}</button>
                        <button class="btn btn-secondary btn-sm" id="act-test-wel">🖼️ ${isEn ? 'Test Welcome Card' : 'Tester Carte Bienvenue'}</button>
                        <button class="btn btn-danger btn-sm" id="act-panic-mode">🚨 ${isEn ? 'PANIC MODE (Lock All + Shield 100%)' : 'MODE PANIQUE (Lock + Shield 100%)'}</button>
                    </div>
                </div>
            `;

            $('act-wizard-all')?.addEventListener('click', () => {
                if (!confirm(isEn ? 'Run 1-Click Full Setup (Full Shield 100% + 6 Log Channels + Economy/XP + Backup)?' : 'Lancer le Setup Complet 1-Clic (Full Shield 100% + 6 Salons Logs + Économie/XP + Backup) ?')) return;
                triggerAction('wizard_setup_all', isEn ? '🚀 Full Server Setup deployed on Discord!' : '🚀 Setup Complet 1-Clic déployé sur Discord !');
            });
            $('act-stats-setup')?.addEventListener('click', () => triggerAction('stats_setup', isEn ? '📊 3 Live Server Stats counters deployed!' : '📊 3 Compteurs Statistiques Live déployés !'));
            $('act-stats-refresh')?.addEventListener('click', () => triggerAction('stats_refresh', isEn ? '🔄 Stats counters refreshed!' : '🔄 Compteurs actualisés !'));
            $('act-stats-disable')?.addEventListener('click', () => triggerAction('stats_disable', isEn ? '🗑️ Stats counters removed.' : '🗑️ Compteurs supprimés.'));
            $('act-ch-slow')?.addEventListener('click', async () => {
                const channelId = $('ov-mod-ch')?.value;
                const seconds = Number($('ov-slow-sec')?.value || 0);
                if (!channelId) return toast(isEn ? 'Select a channel.' : 'Sélectionnez un salon.', 'error');
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'channel_slowmode', channelId, seconds });
                    toast(seconds ? `⏱️ Slowmode réglé à ${seconds}s !` : '⏱️ Slowmode désactivé !');
                } catch (err) { toast(err.message, 'error'); }
            });
            body.querySelectorAll('[data-ov-purge]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const channelId = $('ov-mod-ch')?.value;
                    const amount = Number(btn.getAttribute('data-ov-purge'));
                    if (!channelId) return toast(isEn ? 'Select a channel.' : 'Sélectionnez un salon.', 'error');
                    if (!confirm(isEn ? `Delete ${amount} recent messages in this channel?` : `Supprimer les ${amount} derniers messages de ce salon ?`)) return;
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'channel_purge', channelId, amount });
                        toast(`🧹 ${amount} messages supprimés sur Discord !`);
                    } catch (err) { toast(err.message, 'error'); }
                });
            });
            $('act-ch-renew')?.addEventListener('click', async () => {
                const channelId = $('ov-mod-ch')?.value;
                if (!channelId) return toast(isEn ? 'Select a channel.' : 'Sélectionnez un salon.', 'error');
                if (!confirm(isEn ? 'Clone & wipe this text channel cleanly (/renew)?' : 'Cloner et réinitialiser entièrement ce salon (/renew) ?')) return;
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'channel_renew', channelId });
                    toast('♻️ Salon réinitialisé proprement sur Discord !');
                } catch (err) { toast(err.message, 'error'); }
            });
            $('act-ch-lock')?.addEventListener('click', async () => {
                const channelId = $('ov-mod-ch')?.value;
                if (!channelId) return toast(isEn ? 'Select a channel.' : 'Sélectionnez un salon.', 'error');
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'channel_lock', channelId, locked: true });
                    toast('🔒 Salon verrouillé !');
                } catch (err) { toast(err.message, 'error'); }
            });
            $('act-ch-unlock')?.addEventListener('click', async () => {
                const channelId = $('ov-mod-ch')?.value;
                if (!channelId) return toast(isEn ? 'Select a channel.' : 'Sélectionnez un salon.', 'error');
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'channel_lock', channelId, locked: false });
                    toast('🔓 Salon déverrouillé !');
                } catch (err) { toast(err.message, 'error'); }
            });
            body.querySelectorAll('[data-restore-backup]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const backupId = btn.getAttribute('data-restore-backup');
                    if (!confirm(isEn ? `Restore backup ${backupId} on Discord?` : `Restaurer la sauvegarde ${backupId} sur votre serveur Discord ?`)) return;
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'restore_backup', backupId });
                        toast(`♻️ Restauration de ${backupId} lancée sur Discord !`);
                    } catch (err) { toast(err.message, 'error'); }
                });
            });

            $('act-full-shield')?.addEventListener('click', () => triggerAction('full_shield', isEn ? '⚡ Full Shield 100% activated!' : '⚡ Bouclier Full Shield 100% activé !'));
            $('act-reset-invites')?.addEventListener('click', () => {
                if (!confirm(isEn ? 'Reset all invite counts for this server?' : 'Réinitialiser le classement des invitations de ce serveur ?')) return;
                triggerAction('invites_reset', isEn ? '🔄 Invite leaderboard reset!' : '🔄 Classement invitations réinitialisé !');
            });
            $('act-create-backup')?.addEventListener('click', () => triggerAction('create_backup', isEn ? '💾 Server backup created!' : '💾 Sauvegarde du serveur créée !'));
            body.querySelectorAll('[data-del-backup]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const backupId = btn.getAttribute('data-del-backup');
                    if (!confirm(isEn ? `Delete backup ${backupId}?` : `Supprimer la sauvegarde ${backupId} ?`)) return;
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'delete_backup', backupId });
                        toast(isEn ? `🗑️ Backup ${backupId} deleted!` : `🗑️ Sauvegarde ${backupId} supprimée !`);
                        renderDashboardFrame();
                    } catch (err) { toast(err.message, 'error'); }
                });
            });
            $('act-toggle-lockdown')?.addEventListener('click', () => triggerAction('toggle_lockdown', isEn ? '🔒 Lockdown toggled!' : '🔒 État Lockdown mis à jour !'));
            $('act-test-sec')?.addEventListener('click', () => triggerAction('test_security_alert', isEn ? '🧪 Test Security Alert sent to Discord!' : '🧪 Alerte Sécurité de test envoyée sur Discord !'));
            $('act-test-log')?.addEventListener('click', () => triggerAction('test_log', isEn ? '🧪 Test Log sent to Discord!' : '🧪 Log de test envoyé sur Discord !'));
            $('act-test-wel')?.addEventListener('click', async () => {
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', {
                        action: 'test_welcome',
                        username: session.user.globalName || session.user.username,
                        avatarUrl: session.user.avatar
                    });
                    toast(isEn ? '🖼️ Test Welcome Card sent to Discord!' : '🖼️ Carte Bienvenue de test envoyée sur Discord !');
                } catch (err) { toast(err.message, 'error'); }
            });
            body.querySelectorAll('[data-ov-jump]').forEach(btn => {
                btn.addEventListener('click', () => switchDashTab(btn.getAttribute('data-ov-jump')));
            });
            $('act-panic-mode')?.addEventListener('click', () => {
                if (!confirm(isEn ? 'Activate PANIC MODE (locks all text channels + 100% shields)?' : 'Activer le MODE PANIQUE (verrouille tous les salons + Shield 100%) ?')) return;
                triggerAction('panic_mode', isEn ? '🚨 PANIC MODE activated on Discord!' : '🚨 MODE PANIQUE activé sur Discord !');
            });
            return;
        }

        // ------------------------------------------
        // TAB 2: SECURITY & SERVERGUARD
        // ------------------------------------------
        if (activeTab === 'cyberdefense') {
            activeTab = 'security';
        }
        if (activeTab === 'security') {
            const state = { ...c };
            const cy = d.cyberDefense || { totalBlocked: 0, byType: {}, recent: [] };
            const rt = d.antiRaidTelemetry || { raidActive: false, remainingSeconds: 0, wavesBlocked: 0, raidersNeutralized: 0, chatRaidsBlocked: 0, cloneWavesBlocked: 0, recent: [] };
            const toggles = [
                ['antiRaid', '🚨 Anti-Raid 24/7', isEn ? 'Detects mass joins and automatically protects the server' : 'Détecte les vagues d\'arrivées massives et bloque les raids'],
                ['antiNuke', '💣 Anti-Nuke', isEn ? 'Stops mass channel/role deletions via audit logs' : 'Bloque les destructions massives via les logs d\'audit'],
                ['protectServer', '🏰 ServerGuard Rollback (/protect)', isEn ? 'Auto-recreates deleted channels/roles & reverts edits' : 'Recrée automatiquement salons/rôles supprimés et annule les abus'],
                ['antiBot', '🤖 Anti-Bot Rogue', isEn ? 'Blocks unauthorized bot additions' : 'Bloque l\'ajout de bots non autorisés'],
                ['antiLink', '🔗 Anti-Pub & Liens', isEn ? 'Removes Discord invites & phishing URLs' : 'Supprime les invitations Discord et liens malveillants'],
                ['antiSpam', '📢 Anti-Spam & Flood', isEn ? 'Auto-mutes spammers in real time' : 'Neutralise automatiquement le flood et spam'],
                ['antiMention', '📣 Anti-Mass Mention', isEn ? 'Blocks messages abusing mass pings' : 'Bloque les messages abusant des mentions massives'],
                ['antiGhostPing', '👻 Anti-GhostPing', isEn ? 'Reveals members who ping and immediately delete their message' : 'Démasque instantanément ceux qui mentionnent puis suppriment leur message']
            ];

            const activeCount = toggles.filter(([k]) => Boolean(state[k])).length;
            const secTier = activeCount >= 6 ? { cls: 'badge-success', txt: isEn ? '🛡️ Fortress MAX' : '🛡️ Forteresse MAX' }
                : (activeCount >= 3 ? { cls: 'badge-warning', txt: isEn ? '⚡ Balanced Guard' : '⚡ Protection Standard' }
                : { cls: 'badge-danger', txt: isEn ? '⚠️ Low Protection' : '⚠️ Protection Faible' });

            body.innerHTML = `
                <div class="kpi-row" style="margin-bottom:16px">
                    <div class="st-kpi-card" style="--st-col:${rt.raidActive ? '#EF4444' : '#10B981'}">
                        <div class="metric-label">${rt.raidActive ? '🚨' : '🛡️'} ${isEn ? 'Shield Status' : 'Statut Bouclier'}</div>
                        <div class="metric-value" style="font-size:1.15rem;color:${rt.raidActive ? '#F87171' : '#4ADE80'}">${rt.raidActive ? `RAID (${rt.remainingSeconds}s)` : (isEn ? '24/7 ARMED' : 'ARMÉ 24/7')}</div>
                    </div>
                    <div class="st-kpi-card" style="--st-col:#38BDF8">
                        <div class="metric-label">🔐 ${isEn ? 'DLP & Malware Blocked' : 'Menaces DLP Bloquées'}</div>
                        <div class="metric-value">${cy.totalBlocked || 0}</div>
                    </div>
                    <div class="st-kpi-card" style="--st-col:#F59E0B">
                        <div class="metric-label">🚨 ${isEn ? 'Raid Waves & Clones' : 'Vagues Raid & Clones'}</div>
                        <div class="metric-value">${(rt.wavesBlocked || 0) + (rt.chatRaidsBlocked || 0)}</div>
                    </div>
                    <div class="st-kpi-card" style="--st-col:#A855F7">
                        <div class="metric-label">⚔️ ${isEn ? 'Raiders Neutralized' : 'Raiders Neutralisés'}</div>
                        <div class="metric-value">${rt.raidersNeutralized || 0}</div>
                    </div>
                </div>

                <div class="card" style="margin-bottom:16px;padding:14px 16px">
                    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">
                        <div style="font-weight:800;font-size:0.88rem;color:#F8FAFC">⚡ ${isEn ? 'Emergency Response & DLP Hub' : 'Centre d\'Urgence & Actions Rapides'}</div>
                        <div style="display:flex;gap:7px;flex-wrap:wrap">
                            <button type="button" class="btn btn-success btn-sm" id="sec-btn-fullshield">⚡ ${isEn ? 'Full Shield 100%' : 'Bouclier 100%'}</button>
                            <button type="button" class="btn btn-danger btn-sm" id="sec-btn-pause">🔒 ${isEn ? 'Pause Invites/DMs (15m)' : 'Pause Invites & MPs (15m)'}</button>
                            <button type="button" class="btn btn-secondary btn-sm" id="sec-btn-resume">🔓 ${isEn ? 'Resume' : 'Reprendre'}</button>
                            <button type="button" class="btn btn-secondary btn-sm" id="sec-btn-staffbadge">🛡️ ${isEn ? 'Sync Staff Role' : 'Sync Rôle Staff'}</button>
                            <button type="button" class="btn btn-danger btn-sm" id="sec-btn-panic">🆘 ${isEn ? 'PANIC MODE' : 'MODE PANIQUE'}</button>
                        </div>
                    </div>
                </div>

                <div class="tk-toolbar">
                    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                        <span class="badge ${secTier.cls}">${secTier.txt}</span>
                        <span class="badge badge-info">🛡️ ${activeCount}/7 ${isEn ? 'active shields' : 'boucliers actifs'}</span>
                        <span class="badge badge-info">🚨 Seuil: ${state.raidThreshold || 5}/10s</span>
                    </div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                        <button type="button" class="pill" data-sec-preset="chill">🟢 Chill</button>
                        <button type="button" class="pill" data-sec-preset="pro">🟡 Standard Pro</button>
                        <button type="button" class="pill active" data-sec-preset="max">🛡️ Forteresse MAX</button>
                        <button type="button" class="btn btn-secondary btn-sm" id="btn-sec-test-alert">🧪 ${isEn ? 'Test Alert' : 'Tester Alerte'}</button>
                    </div>
                </div>

                <div class="two-col">
                    <div class="card">
                        <div class="card-header">
                            <div>
                                <h3 class="card-title">🛡️ ${isEn ? 'Active Defense Shields' : 'Boucliers de Défense Actifs'}</h3>
                                <div class="muted small">${isEn ? 'Toggle real-time protection modules instantly.' : 'Activez ou désactivez chaque module de défense en temps réel.'}</div>
                            </div>
                            <span class="badge badge-info">${activeCount}/7</span>
                        </div>
                        <div style="display:flex;flex-direction:column;gap:8px">
                            ${toggles.map(([k, title, desc]) => `
                                <label class="toggle-row" style="margin:0">
                                    <div style="min-width:0">
                                        <div class="toggle-title" style="display:flex;align-items:center;gap:7px">
                                            <span class="dot-live ${state[k] ? 'on' : ''}"></span>
                                            <span>${title}</span>
                                        </div>
                                        <div class="toggle-desc">${desc}</div>
                                    </div>
                                    <input type="checkbox" data-sec-bool="${k}" ${state[k] ? 'checked' : ''}>
                                </label>
                            `).join('')}
                        </div>
                    </div>

                    <div class="card">
                        <div class="card-header">
                            <div>
                                <h3 class="card-title">⚙️ ${isEn ? 'Thresholds & Escalation' : 'Seuils & Escalade Avancée'}</h3>
                                <div class="muted small">${isEn ? 'Fine-tune raid sensitivity, honeypot trap & night mode.' : 'Réglez la sensibilité anti-raid, le piège honeypot et le mode nuit.'}</div>
                            </div>
                        </div>

                        <div class="form-group">
                            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                                <label class="form-label" style="margin:0">🚨 ${isEn ? 'Anti-Raid Threshold (joins / 10s)' : 'Seuil Anti-Raid (arrivées / 10s)'}</label>
                                <span class="badge badge-danger"><strong id="raid-val">${state.raidThreshold || 5}</strong> / 10s</span>
                            </div>
                            <input type="range" id="sec-raid-th" min="2" max="15" value="${state.raidThreshold || 5}" style="width:100%">
                        </div>

                        <div class="form-group">
                            <label class="form-label">🍯 ${isEn ? 'Honeypot Anti-Bot Trap Channel' : 'Salon Piège Honeypot (Ban Auto Bots)'}</label>
                            <select id="sec-honeypot" class="select">${channelOptions(r.textChannels, state.honeypotChannel)}</select>
                        </div>

                        <div class="form-group">
                            <label class="form-label">🌙 ${isEn ? 'Night Mode Schedule' : 'Mode Nuit Automatique'}</label>
                            <div class="seg-3">
                                <button type="button" class="seg-3-btn ${state.nightMode === false ? 'active' : ''}" data-sec-night="false">🔴 OFF</button>
                                <button type="button" class="seg-3-btn ${state.nightMode === 'auto' ? 'active' : ''}" data-sec-night="auto">🌙 Auto (23h-7h)</button>
                                <button type="button" class="seg-3-btn ${state.nightMode === true ? 'active' : ''}" data-sec-night="true">🛡️ 24/7 ON</button>
                            </div>
                            <input type="hidden" id="sec-night" value="${state.nightMode === 'auto' ? 'auto' : (state.nightMode === true ? 'true' : 'false')}">
                        </div>

                        <div class="form-group">
                            <label class="form-label">⚠️ ${isEn ? 'Warn Escalation Policy' : 'Paliers d\'Avertissements'}</label>
                            <div class="seg-3">
                                <button type="button" class="seg-3-btn ${state.warnTiers === 'soft' ? 'active' : ''}" data-sec-warn="soft">🟢 Soft</button>
                                <button type="button" class="seg-3-btn ${!state.warnTiers || state.warnTiers === 'normal' ? 'active' : ''}" data-sec-warn="normal">🟡 Normal</button>
                                <button type="button" class="seg-3-btn ${state.warnTiers === 'strict' ? 'active' : ''}" data-sec-warn="strict">🔴 Strict</button>
                            </div>
                            <input type="hidden" id="sec-warns" value="${state.warnTiers || 'normal'}">
                        </div>

                        <div class="form-group" style="margin-bottom:0">
                            <label class="form-label">🌐 ${isEn ? 'Server Bot Language' : 'Langue du Bot sur ce Serveur'}</label>
                            <select id="sec-lang" class="select">
                                <option value="fr" ${state.lang === 'fr' ? 'selected' : ''}>🇫🇷 Français</option>
                                <option value="en" ${state.lang === 'en' ? 'selected' : ''}>🇬🇧 English</option>
                            </select>
                        </div>
                    </div>
                </div>

                <!-- DEEP SECURITY SCAN (/scan) + 1-CLICK HONEYPOT (/honeypot) -->
                <div class="card">
                    <div class="card-header">
                        <div>
                            <h3 class="card-title">🔍 ${isEn ? 'Deep Security Scan (/scan) & Honeypot Anti-Bot' : 'Scan Sécurité Profond (/scan) & Piège Honeypot'}</h3>
                            <div class="muted small">${isEn ? 'Live audit of dangerous @everyone perms, admin roles & 1-click anti-bot trap.' : 'Audit en direct des permissions @everyone dangereuses, rôles Admin & déploiement Honeypot 1-Clic.'}</div>
                        </div>
                        <button type="button" class="btn btn-primary btn-sm" id="btn-sec-honeypot-auto">🍯 ${isEn ? 'Deploy Honeypot 1-Click' : 'Déployer Honeypot 1-Clic'}</button>
                    </div>
                    ${(() => {
                        const ds = d.deepScan || { everyoneDangerous: [], adminRolesCount: 0, botsCount: 0, hasHoneypot: Boolean(state.honeypotChannel), hasLogs: Boolean(state.logChannel) };
                        return `
                            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px">
                                <div class="item-row" style="flex-direction:column;align-items:flex-start;gap:4px">
                                    <span class="muted small">@everyone</span>
                                    <strong style="color:${ds.everyoneDangerous.length ? '#F87171' : '#4ADE80'}">${ds.everyoneDangerous.length ? `⚠️ ${ds.everyoneDangerous.join(', ')}` : '✅ Sécurisé (0 danger)'}</strong>
                                </div>
                                <div class="item-row" style="flex-direction:column;align-items:flex-start;gap:4px">
                                    <span class="muted small">${isEn ? 'Admin Roles' : 'Rôles Administrateur'}</span>
                                    <strong style="color:${ds.adminRolesCount > 5 ? '#FBBF24' : '#4ADE80'}">${ds.adminRolesCount} ${isEn ? 'role(s)' : 'rôle(s)'}</strong>
                                </div>
                                <div class="item-row" style="flex-direction:column;align-items:flex-start;gap:4px">
                                    <span class="muted small">🍯 Honeypot Anti-Bot</span>
                                    <strong style="color:${ds.hasHoneypot ? '#4ADE80' : '#FBBF24'}">${ds.hasHoneypot ? '🟢 Actif' : '⚪ Non déployé'}</strong>
                                </div>
                                <div class="item-row" style="flex-direction:column;align-items:flex-start;gap:4px">
                                    <span class="muted small">📜 Logs 6 Flux</span>
                                    <strong style="color:${ds.hasLogs ? '#4ADE80' : '#F87171'}">${ds.hasLogs ? '🟢 Configurés' : '🔴 À configurer'}</strong>
                                </div>
                            </div>`;
                    })()}
                    ${(d.quarantine || []).length ? `
                        <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border)">
                            <div style="font-weight:700;font-size:0.84rem;margin-bottom:8px">🔒 ${isEn ? 'Active Quarantine' : 'Membres en Quarantaine'} (${d.quarantine.length})</div>
                            <div class="item-list">
                                ${d.quarantine.map(q => `
                                    <div class="item-row">
                                        <div>
                                            <strong class="mono">${esc(q.tag || q.userId)}</strong>
                                            <div class="muted small">${esc(q.reason || 'Quarantaine active')}</div>
                                        </div>
                                        <button type="button" class="btn btn-success btn-sm" data-sec-unq="${esc(q.userId)}">🔓 ${isEn ? 'Release' : 'Libérer'}</button>
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                    ` : ''}
                </div>

                <!-- ANTI-ALT PRO (DETECTION DOUBLE COMPTE & BAN EVASION) -->
                ${(() => {
                    const alt = state.antiAlt || { enabled: true, minAccountAgeDays: 7, alertThreshold: 55, action: 'log', quarantineRoleId: null, checkAvatar: true, checkSimilarName: true, checkBannedMatch: true, checkJoinCluster: true };
                    const altStats = state.antiAltStats || { bannedFingerprints: 0, recentDetections: [] };
                    return `
                        <div class="card">
                            <div class="card-header">
                                <div>
                                    <h3 class="card-title">🕵️ ${isEn ? 'Alt Account & Ban Evasion Detection (Anti-Alt Pro)' : 'Détection Double Compte & Ban Evasion (Anti-Alt Pro)'}</h3>
                                    <div class="muted small">${isEn ? 'Multi-signal risk scoring: account age, avatar hash, similar username, banned match & join clusters.' : 'Analyse multi-signaux /100 : âge du compte, avatar identique, pseudo proche, Ban Evasion & rafales d\'alts.'}</div>
                                </div>
                                <div style="display:flex;align-items:center;gap:10px">
                                    <span class="badge ${alt.enabled ? 'badge-success' : ''}">${alt.enabled ? '🟢 ACTIF' : '⚪ OFF'}</span>
                                    <button type="button" class="btn btn-primary btn-sm" id="btn-sec-alt-save">💾 ${isEn ? 'Save Anti-Alt' : 'Enregistrer'}</button>
                                </div>
                            </div>

                            <div class="toggle-row" style="margin-bottom:14px">
                                <div>
                                    <strong>🕵️ ${isEn ? 'Enable Anti-Alt Pro Protection' : 'Activer la détection Double Compte (Anti-Alt Pro)'}</strong>
                                    <div class="muted small">${isEn ? 'Automatically scores every new member and alerts staff with 1-click Ban/Kick/Quarantine buttons.' : 'Analyse chaque arrivée en temps réel et envoie une alerte staff avec boutons rapides (Ban / Kick / Quarantaine / Légitime).'}</div>
                                </div>
                                <label class="switch"><input type="checkbox" id="sec-alt-enabled" ${alt.enabled ? 'checked' : ''}><span class="slider"></span></label>
                            </div>

                            <div class="grid-2" style="gap:12px;margin-bottom:14px">
                                <div class="form-group" style="margin:0">
                                    <label class="form-label">⚡ ${isEn ? 'Automatic Action' : 'Action Automatique'}</label>
                                    <select id="sec-alt-action" class="select">
                                        <option value="log" ${alt.action === 'log' ? 'selected' : ''}>📋 ${isEn ? 'Staff Alert Only (Log + Buttons)' : 'Alerte Staff uniquement (Log + Boutons)'}</option>
                                        <option value="quarantine" ${alt.action === 'quarantine' ? 'selected' : ''}>🔒 ${isEn ? 'Auto Quarantine (Role / 24h Timeout)' : 'Quarantaine Auto (Rôle / Timeout 24h)'}</option>
                                        <option value="kick" ${alt.action === 'kick' ? 'selected' : ''}>👢 ${isEn ? 'Auto Kick' : 'Expulsion Auto (Kick)'}</option>
                                        <option value="ban" ${alt.action === 'ban' ? 'selected' : ''}>🔨 ${isEn ? 'Auto Ban' : 'Bannissement Auto (Ban)'}</option>
                                    </select>
                                </div>
                                <div class="form-group" style="margin:0">
                                    <label class="form-label">🔒 ${isEn ? 'Quarantine Role (optional)' : 'Rôle Quarantaine (optionnel)'}</label>
                                    <select id="sec-alt-role" class="select">${roleOptions(r.roles, alt.quarantineRoleId)}</select>
                                </div>
                                <div class="form-group" style="margin:0">
                                    <div style="display:flex;justify-content:space-between;margin-bottom:6px">
                                        <label class="form-label" style="margin:0">🕒 ${isEn ? 'Min Account Age (days)' : 'Âge Minimum du Compte (jours)'}</label>
                                        <span class="badge"><strong id="alt-age-val">${alt.minAccountAgeDays ?? 7}</strong> j</span>
                                    </div>
                                    <input type="range" id="sec-alt-age" min="0" max="90" value="${alt.minAccountAgeDays ?? 7}" style="width:100%">
                                </div>
                                <div class="form-group" style="margin:0">
                                    <div style="display:flex;justify-content:space-between;margin-bottom:6px">
                                        <label class="form-label" style="margin:0">🎯 ${isEn ? 'Risk Score Threshold' : 'Seuil de Risque Déclencheur'}</label>
                                        <span class="badge badge-danger"><strong id="alt-th-val">${alt.alertThreshold ?? 55}</strong> / 100</span>
                                    </div>
                                    <input type="range" id="sec-alt-th" min="25" max="95" step="5" value="${alt.alertThreshold ?? 55}" style="width:100%">
                                </div>
                            </div>

                            <div class="grid-2" style="gap:10px;margin-bottom:12px">
                                <div class="toggle-row">
                                    <div><strong>🚨 Ban Evasion</strong><div class="muted small">${isEn ? 'Match banned usernames & avatars' : 'Compare pseudos & avatars des bannis'} (${altStats.bannedFingerprints || 0})</div></div>
                                    <label class="switch"><input type="checkbox" id="sec-alt-banmatch" ${alt.checkBannedMatch !== false ? 'checked' : ''}><span class="slider"></span></label>
                                </div>
                                <div class="toggle-row">
                                    <div><strong>🪞 ${isEn ? 'Similar Member Match' : 'Double Compte Serveur'}</strong><div class="muted small">${isEn ? 'Detect lookalike names & identical avatars' : 'Détecte pseudos proches & avatars identiques'}</div></div>
                                    <label class="switch"><input type="checkbox" id="sec-alt-simname" ${alt.checkSimilarName !== false ? 'checked' : ''}><span class="slider"></span></label>
                                </div>
                                <div class="toggle-row">
                                    <div><strong>👤 ${isEn ? 'Default Avatar Check' : 'Avatar par Défaut'}</strong><div class="muted small">${isEn ? 'Flag accounts without profile picture' : 'Signale les comptes sans photo de profil'}</div></div>
                                    <label class="switch"><input type="checkbox" id="sec-alt-avatar" ${alt.checkAvatar !== false ? 'checked' : ''}><span class="slider"></span></label>
                                </div>
                                <div class="toggle-row">
                                    <div><strong>🧬 ${isEn ? 'Creation & Invite Clusters' : 'Clusters & Rafales d\'Alts'}</strong><div class="muted small">${isEn ? 'Detect batch-created alts joining together' : 'Repère les comptes créés en même temps'}</div></div>
                                    <label class="switch"><input type="checkbox" id="sec-alt-cluster" ${alt.checkJoinCluster !== false ? 'checked' : ''}><span class="slider"></span></label>
                                </div>
                            </div>

                            ${(altStats.recentDetections || []).length ? `
                                <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border)">
                                    <div style="font-weight:700;font-size:0.84rem;margin-bottom:8px">🚨 ${isEn ? 'Recent Alt Detections' : 'Dernières Détections Double Compte'} (${altStats.recentDetections.length})</div>
                                    <div class="item-list">
                                        ${altStats.recentDetections.slice(0, 5).map(det => `
                                            <div class="item-row">
                                                <div>
                                                    <strong class="mono">${esc(det.username || det.userId)}</strong>
                                                    <div class="muted small">${esc((det.reasons && det.reasons[0]) || 'Compte suspect détecté')}</div>
                                                </div>
                                                <span class="badge ${det.score >= 80 ? 'badge-danger' : 'badge-warning'}">${det.score}/100</span>
                                            </div>
                                        `).join('')}
                                    </div>
                                </div>
                            ` : ''}
                        </div>
                    `;
                })()}
            `;

            $('btn-sec-honeypot-auto')?.addEventListener('click', () => triggerAction('honeypot_auto_setup', isEn ? '🍯 Honeypot anti-bot trap deployed on Discord!' : '🍯 Salon piège Honeypot déployé sur Discord !'));
            body.querySelectorAll('[data-sec-unq]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const userId = btn.getAttribute('data-sec-unq');
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'release_quarantine', userId });
                        toast('🔓 Membre libéré de la quarantaine !');
                        renderDashTabBody();
                    } catch (err) { toast(err.message, 'error'); }
                });
            });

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
                    antiGhostPing: document.querySelector('[data-sec-bool="antiGhostPing"]').checked,
                    raidThreshold: parseInt($('sec-raid-th').value, 10),
                    honeypotChannel: $('sec-honeypot').value || null,
                    nightMode: nm === 'auto' ? 'auto' : (nm === 'true'),
                    warnTiers: $('sec-warns').value,
                    lang: $('sec-lang').value,
                    antiAlt: {
                        enabled: Boolean($('sec-alt-enabled')?.checked),
                        action: $('sec-alt-action')?.value || 'log',
                        quarantineRoleId: $('sec-alt-role')?.value || null,
                        minAccountAgeDays: parseInt($('sec-alt-age')?.value || '7', 10),
                        alertThreshold: parseInt($('sec-alt-th')?.value || '55', 10),
                        checkBannedMatch: Boolean($('sec-alt-banmatch')?.checked),
                        checkSimilarName: Boolean($('sec-alt-simname')?.checked),
                        checkAvatar: Boolean($('sec-alt-avatar')?.checked),
                        checkJoinCluster: Boolean($('sec-alt-cluster')?.checked)
                    }
                });
            };

            $('sec-alt-age')?.addEventListener('input', e => { if ($('alt-age-val')) $('alt-age-val').textContent = e.target.value; emitSecDraft(); });
            $('sec-alt-th')?.addEventListener('input', e => { if ($('alt-th-val')) $('alt-th-val').textContent = e.target.value; emitSecDraft(); });
            ['sec-alt-enabled', 'sec-alt-action', 'sec-alt-role', 'sec-alt-banmatch', 'sec-alt-simname', 'sec-alt-avatar', 'sec-alt-cluster'].forEach(id => {
                $(id)?.addEventListener('change', emitSecDraft);
            });
            if (['premium', 'vip'].includes(session?.userSubscription?.tier) || ['premium', 'vip'].includes(session?.subscription?.tier) || ['premium', 'vip'].includes(d.subscription?.tier)) {
            const aiSecCard = document.createElement('div');
            aiSecCard.className = 'card';
            aiSecCard.style.marginTop = '18px';
            aiSecCard.innerHTML = `
                <div class="card-header">
                    <div>
                        <h3 class="card-title">🧠 ${isEn ? 'AI Protection & Cloud Backups' : 'Protection IA & Backups Cloud Automatiques'}</h3>
                        <div class="muted small">${isEn ? 'Predictive AI Anti-Raid, Inter-Server Global Banlist & scheduled server snapshots.' : 'Anti-Raid IA prédictif, Global Banlist inter-serveurs et sauvegardes automatiques du serveur.'}</div>
                    </div>
                    ${(d.subscription?.tier === 'premium' || d.subscription?.tier === 'vip') ? `<span class="badge badge-success">👑 ${d.subscription.tier.toUpperCase()}</span><button type="button" class="btn btn-primary btn-sm" id="btn-sec-ai-save">💾 ${isEn ? 'Save' : 'Enregistrer'}</button>` : `<span class="badge badge-warning">👑 PREMIUM / VIP</span><a href="#premium" class="btn btn-primary btn-sm" style="text-decoration:none">👑 Débloquer VIP</a>`}
                </div>
                <div class="grid-2" style="gap:10px;margin-bottom:12px">
                    <div class="toggle-row">
                        <div><strong>🧠 Anti-Raid IA Prédictif</strong><div class="muted small">Anticipe les vagues de raids avant même le seuil</div></div>
                        <label class="switch"><input type="checkbox" id="sec-ai-pred" ${state.predictiveAntiRaid ? 'checked' : ''}><span class="slider"></span></label>
                    </div>
                    <div class="toggle-row">
                        <div><strong>🌐 Global Banlist Inter-Serveurs</strong><div class="muted small">Bloque automatiquement les raiders connus sur le réseau</div></div>
                        <label class="switch"><input type="checkbox" id="sec-ai-gban" ${state.globalBanlistEnabled ? 'checked' : ''}><span class="slider"></span></label>
                    </div>
                </div>
                <div class="grid-2" style="gap:10px;align-items:center">
                    <div class="toggle-row" style="margin:0">
                        <div><strong>💾 Backups Cloud Automatiques</strong><div class="muted small">Sauvegarde automatique des salons, rôles & permissions</div></div>
                        <label class="switch"><input type="checkbox" id="sec-ai-bkp" ${state.autoBackupEnabled ? 'checked' : ''}><span class="slider"></span></label>
                    </div>
                    <div class="form-group" style="margin:0">
                        <label class="form-label">⏱️ Fréquence des Backups</label>
                        <select id="sec-ai-bkp-h" class="select">
                            <option value="1" ${Number(state.autoBackupHours) === 1 ? 'selected' : ''}>Toutes les 1 heure</option>
                            <option value="6" ${!state.autoBackupHours || Number(state.autoBackupHours) === 6 ? 'selected' : ''}>Toutes les 6 heures</option>
                            <option value="12" ${Number(state.autoBackupHours) === 12 ? 'selected' : ''}>Toutes les 12 heures</option>
                            <option value="24" ${Number(state.autoBackupHours) === 24 ? 'selected' : ''}>Toutes les 24 heures</option>
                        </select>
                    </div>
                </div>
            `;
            body.appendChild(aiSecCard);
            $('btn-sec-ai-save')?.addEventListener('click', async () => {
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'premium', {
                        predictiveAntiRaid: Boolean($('sec-ai-pred')?.checked),
                        globalBanlistEnabled: Boolean($('sec-ai-gban')?.checked),
                        autoBackupEnabled: Boolean($('sec-ai-bkp')?.checked),
                        autoBackupHours: parseInt($('sec-ai-bkp-h')?.value || '6', 10)
                    });
                    toast('🧠 Protection IA & Backups Cloud enregistrés !');
                } catch (err) { toast(err.message, 'error'); }
            });
            }

            $('btn-sec-alt-save')?.addEventListener('click', async () => {
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'security', {
                        antiAlt: {
                            enabled: Boolean($('sec-alt-enabled')?.checked),
                            action: $('sec-alt-action')?.value || 'log',
                            quarantineRoleId: $('sec-alt-role')?.value || null,
                            minAccountAgeDays: parseInt($('sec-alt-age')?.value || '7', 10),
                            alertThreshold: parseInt($('sec-alt-th')?.value || '55', 10),
                            checkBannedMatch: Boolean($('sec-alt-banmatch')?.checked),
                            checkSimilarName: Boolean($('sec-alt-simname')?.checked),
                            checkAvatar: Boolean($('sec-alt-avatar')?.checked),
                            checkJoinCluster: Boolean($('sec-alt-cluster')?.checked)
                        }
                    });
                    toast('🕵️ Configuration Anti-Alt Pro enregistrée !');
                    renderDashTabBody();
                } catch (err) { toast(err.message, 'error'); }
            });

            body.querySelectorAll('[data-sec-night]').forEach(btn => {
                btn.addEventListener('click', () => {
                    $('sec-night').value = btn.getAttribute('data-sec-night');
                    body.querySelectorAll('[data-sec-night]').forEach(b => b.classList.toggle('active', b === btn));
                    emitSecDraft();
                });
            });
            body.querySelectorAll('[data-sec-warn]').forEach(btn => {
                btn.addEventListener('click', () => {
                    $('sec-warns').value = btn.getAttribute('data-sec-warn');
                    body.querySelectorAll('[data-sec-warn]').forEach(b => b.classList.toggle('active', b === btn));
                    emitSecDraft();
                });
            });
            body.querySelectorAll('[data-sec-preset]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const p = btn.getAttribute('data-sec-preset');
                    const cfg = p === 'max'
                        ? { antiRaid: true, antiNuke: true, protectServer: true, antiBot: true, antiLink: true, antiSpam: true, antiMention: true, raidThreshold: 3, nightMode: 'auto', warnTiers: 'strict' }
                        : (p === 'pro'
                            ? { antiRaid: true, antiNuke: true, protectServer: true, antiBot: true, antiLink: true, antiSpam: true, antiMention: false, raidThreshold: 5, nightMode: 'auto', warnTiers: 'normal' }
                            : { antiRaid: false, antiNuke: false, protectServer: false, antiBot: true, antiLink: true, antiSpam: true, antiMention: false, raidThreshold: 8, nightMode: 'false', warnTiers: 'soft' });
                    toggles.forEach(([k]) => {
                        const cb = document.querySelector(`[data-sec-bool="${k}"]`);
                        if (cb) cb.checked = Boolean(cfg[k]);
                    });
                    $('sec-raid-th').value = String(cfg.raidThreshold);
                    $('raid-val').textContent = String(cfg.raidThreshold);
                    $('sec-night').value = String(cfg.nightMode);
                    $('sec-warns').value = cfg.warnTiers;
                    body.querySelectorAll('[data-sec-night]').forEach(b => b.classList.toggle('active', b.getAttribute('data-sec-night') === String(cfg.nightMode)));
                    body.querySelectorAll('[data-sec-warn]').forEach(b => b.classList.toggle('active', b.getAttribute('data-sec-warn') === cfg.warnTiers));
                    emitSecDraft();
                    toast(`🛡️ Preset "${p.toUpperCase()}" chargé ! Cliquez Enregistrer.`);
                });
            });
            $('btn-sec-test-alert')?.addEventListener('click', async () => {
                try {
                    await API.saveGuildSection(activeGuildId, 'actions', { action: 'test_security_alert' });
                    toast('🧪 Alerte sécurité test envoyée sur Discord !');
                } catch (err) { toast(err.message, 'error'); }
            });
            body.querySelectorAll('input, select').forEach(el => {
                el.addEventListener('change', emitSecDraft);
                el.addEventListener('input', () => {
                    if ($('raid-val') && $('sec-raid-th')) $('raid-val').textContent = $('sec-raid-th').value;
                    emitSecDraft();
                });
            });

            // Module Avancé : Vérification Captcha, Quarantaine 1-Clic & Whitelist ServerGuard
            const verif = data.verification || { enabled: false, roleId: null, mode: 'CHANNEL' };
            const sg = data.serverGuard || { whitelist: [] };
            const verifCard = document.createElement('div');
            verifCard.className = 'card';
            verifCard.style.marginTop = '18px';
            verifCard.innerHTML = `
                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px">
                    <div>
                        <h3 style="margin:0;font-size:1.05rem">🛡️ ${isEn ? 'Visual Captcha Verification, Quarantine & ServerGuard Whitelist' : 'Vérification Captcha Visuel, Quarantaine & Whitelist ServerGuard'}</h3>
                        <p class="muted small" style="margin:4px 0 0">${isEn ? 'Configure Captcha verification, 1-click Quarantine setup, and trusted ServerGuard admin IDs.' : 'Configurez le Captcha visuel, la Quarantaine en 1 clic et la Whitelist anti-rollback ServerGuard.'}</p>
                    </div>
                    <button class="btn btn-secondary btn-sm" id="btn-quarantine-setup">🔒 ${isEn ? '1-Click Quarantine Setup' : 'Auto-Setup Quarantaine'}</button>
                </div>
                <div class="grid-2" style="gap:14px;margin-bottom:16px">
                    <div>
                        <label class="label">${isEn ? 'Verified Role' : 'Rôle Vérifié'}</label>
                        <select id="verif-role" class="select">
                            <option value="">${isEn ? '-- Select a role --' : '-- Sélectionner un rôle --'}</option>
                            ${(res.roles || []).map(r => `<option value="${esc(r.id)}" ${verif.roleId === r.id ? 'selected' : ''}>@${esc(r.name)}</option>`).join('')}
                        </select>
                    </div>
                    <div>
                        <label class="label">${isEn ? 'Verification Mode' : 'Mode de Vérification'}</label>
                        <select id="verif-mode" class="select">
                            <option value="CHANNEL" ${verif.mode === 'CHANNEL' ? 'selected' : ''}>💬 ${isEn ? 'Channel (Ephemeral)' : 'Salon (Éphémère)'}</option>
                            <option value="DM" ${verif.mode === 'DM' ? 'selected' : ''}>📩 ${isEn ? 'Direct Message (DM)' : 'Message Privé (MP)'}</option>
                        </select>
                    </div>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:18px">
                    <label style="display:inline-flex;align-items:center;gap:8px;cursor:pointer">
                        <input type="checkbox" id="verif-enabled" ${verif.enabled ? 'checked' : ''}>
                        <span>${isEn ? 'Enable Captcha Verification' : 'Activer la Vérification Captcha'}</span>
                    </label>
                    <button class="btn btn-success btn-sm" id="btn-save-verif">💾 ${isEn ? 'Save Verification' : 'Enregistrer Vérification'}</button>
                    <select id="verif-deploy-ch" class="select" style="max-width:210px">
                        <option value="">${isEn ? '-- Panel channel --' : '-- Salon du panneau --'}</option>
                        ${(res.textChannels || []).map(ch => `<option value="${esc(ch.id)}">#${esc(ch.name)}</option>`).join('')}
                    </select>
                    <button class="btn btn-primary btn-sm" id="btn-deploy-verif">🚀 ${isEn ? 'Deploy Captcha Panel' : 'Déployer Panneau Captcha'}</button>
                </div>
                <div style="padding-top:14px;border-top:1px solid rgba(255,255,255,0.08)">
                    <label class="label">👑 ${isEn ? 'ServerGuard Whitelist (Trusted User IDs)' : 'Whitelist ServerGuard (IDs Membres de Confiance)'}</label>
                    <div style="display:flex;gap:8px;max-width:440px">
                        <input type="text" id="sg-wl-input" class="input" placeholder="ID Discord (ex: 123456789012345678)">
                        <button class="btn btn-secondary btn-sm" id="btn-sg-wl-add">➕ ${isEn ? 'Add' : 'Ajouter'}</button>
                    </div>
                    <div class="sg-chip-list">
                        ${(sg.whitelist || []).length ? sg.whitelist.map(uid => `
                            <span class="sg-chip mono">${esc(uid)} <button type="button" data-rm-sg-wl="${esc(uid)}" title="Retirer">✕</button></span>
                        `).join('') : `<span class="muted small">${isEn ? 'Only server owner & bot are whitelisted.' : 'Seuls le propriétaire et le bot sont exemptés.'}</span>`}
                    </div>
                </div>
            `;
            body.appendChild(verifCard);

            $('btn-save-verif')?.addEventListener('click', async () => {
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'verification', {
                        enabled: Boolean($('verif-enabled')?.checked),
                        roleId: $('verif-role')?.value || null,
                        mode: $('verif-mode')?.value || 'CHANNEL'
                    });
                    toast(isEn ? '✅ Captcha verification saved!' : '✅ Vérification Captcha enregistrée !');
                    renderDashTabBody();
                } catch (err) { toast(err.message, 'error'); }
            });
            $('btn-deploy-verif')?.addEventListener('click', async () => {
                const chId = $('verif-deploy-ch')?.value;
                if (!chId) return toast(isEn ? 'Select a channel first.' : 'Choisissez un salon.', 'error');
                try {
                    await API.saveGuildSection(activeGuildId, 'actions', { action: 'deploy_verification_panel', channelId: chId });
                    toast(isEn ? '🚀 Verification panel deployed!' : '🚀 Panneau de vérification déployé !');
                } catch (err) { toast(err.message, 'error'); }
            });
            $('btn-quarantine-setup')?.addEventListener('click', async () => {
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'quarantine_setup' });
                    toast(isEn ? '🔒 Quarantine role & channel configured!' : '🔒 Rôle & salon Quarantaine configurés !');
                    renderDashTabBody();
                } catch (err) { toast(err.message, 'error'); }
            });
            $('btn-sg-wl-add')?.addEventListener('click', async () => {
                const uid = $('sg-wl-input')?.value.trim();
                if (!/^\d{17,20}$/.test(uid || '')) return toast(isEn ? 'Invalid Discord ID.' : 'ID Discord invalide (17-20 chiffres).', 'error');
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'serverguard_whitelist_add', userId: uid });
                    toast('✅ Ajouté à la Whitelist ServerGuard !');
                    renderDashTabBody();
                } catch (err) { toast(err.message, 'error'); }
            });
            const runSecQuick = async (payload, okMsg) => {
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', payload);
                    toast(okMsg);
                    renderDashTabBody();
                } catch (e) { toast(e.message || 'Erreur', 'error'); }
            };
            $('sec-btn-fullshield')?.addEventListener('click', () => runSecQuick({ action: 'cyber_full_shield' }, isEn ? '⚡ Full Shield 100% activated!' : '⚡ Bouclier Global 100% activé !'));
            $('sec-btn-pause')?.addEventListener('click', () => runSecQuick({ action: 'pause_incidents', minutes: 15 }, isEn ? '🔒 Invites & DMs paused for 15m!' : '🔒 Invitations & MPs mis en pause 15 min !'));
            $('sec-btn-resume')?.addEventListener('click', () => runSecQuick({ action: 'resume_incidents' }, isEn ? '🔓 Invites & DMs resumed!' : '🔓 Invitations & MPs réactivés !'));
            $('sec-btn-staffbadge')?.addEventListener('click', () => runSecQuick({ action: 'sync_staff_badge' }, isEn ? '🛡️ Official Staff ShieldGuard badge synced!' : '🛡️ Rôle officiel Staff ShieldGuard synchronisé !'));
            $('sec-btn-panic')?.addEventListener('click', () => {
                if (!confirm(isEn ? 'Activate PANIC MODE (locks all channels + 100% shields)?' : 'Activer le MODE PANIQUE (verrouille tout le serveur + boucliers 100%) ?')) return;
                runSecQuick({ action: 'panic_mode' }, isEn ? '🆘 PANIC MODE ACTIVATED!' : '🆘 MODE PANIQUE ACTIVÉ !');
            });

            verifCard.querySelectorAll('[data-rm-sg-wl]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'serverguard_whitelist_remove', userId: btn.getAttribute('data-rm-sg-wl') });
                        toast('🗑️ Retiré de la Whitelist.');
                        renderDashTabBody();
                    } catch (err) { toast(err.message, 'error'); }
                });
            });
            return;
        }

        // ------------------------------------------
        // TAB 3: AUTO-MODERATION PRO STUDIO
        // ------------------------------------------
        if (activeTab === 'automod') {
            let words = [...(c.badWords || [])];
            let minAge = c.minAccountAgeDays || 0;

            const paintAutoMod = () => {
                body.innerHTML = `
                    <div class="tk-toolbar">
                        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                            <span class="badge ${words.length ? 'badge-success' : 'badge-info'}">🤬 ${words.length}/100 ${isEn ? 'blocked words' : 'mots bloqués'}</span>
                            <span class="badge ${minAge > 0 ? 'badge-warning' : 'badge-info'}">📅 Anti-Alt: ${minAge > 0 ? `${minAge}j min` : 'OFF'}</span>
                        </div>
                        <div style="display:flex;gap:6px;flex-wrap:wrap">
                            <button type="button" class="pill" id="am-pack-scam">🚫 + Pack Scams & Crypto</button>
                            <button type="button" class="pill" id="am-pack-toxic">🛡️ + Pack Toxicité</button>
                            ${words.length ? `<button type="button" class="btn btn-danger btn-sm" id="am-clear-all">🗑️ Vider</button>` : ''}
                        </div>
                    </div>

                    <div class="two-col">
                        <div class="card">
                            <div class="card-header">
                                <div>
                                    <h3 class="card-title">🤬 ${isEn ? 'Blocked Words Filter' : 'Filtre Mots Interdits'}</h3>
                                    <div class="muted small">${isEn ? 'Press Enter to add words immediately.' : 'Appuyez sur Entrée pour ajouter un mot instantanément.'}</div>
                                </div>
                                <span class="badge badge-info">${words.length}/100</span>
                            </div>
                            <div class="input-row" style="margin-bottom:14px">
                                <input type="text" id="am-word-input" class="input" placeholder="${isEn ? 'Add a blocked word...' : 'Ajouter un mot interdit...'}">
                                <button class="btn btn-primary btn-sm" id="am-word-add">➕ ${isEn ? 'Add' : 'Ajouter'}</button>
                            </div>
                            <div class="tag-list">
                                ${words.length
                                    ? words.map(w => `<span class="tag-chip">${esc(w)} <button data-rm-word="${esc(w)}">&times;</button></span>`).join('')
                                    : `<span class="muted small">${isEn ? 'No blocked words configured. Try a 1-click starter pack above!' : 'Aucun mot interdit. Essayez un pack rapide ci-dessus !'}</span>`}
                            </div>
                        </div>

                        <div class="card">
                            <div class="card-header">
                                <div>
                                    <h3 class="card-title">📅 ${isEn ? 'Minimum Account Age (Anti-Alt)' : 'Âge Minimum de Compte (Anti-Alts)'}</h3>
                                    <div class="muted small">${isEn ? 'Block freshly created raid/alt accounts automatically.' : 'Bloque automatiquement les comptes fraîchement créés (double comptes/raids).'}</div>
                                </div>
                                <span class="badge ${minAge > 0 ? 'badge-success' : 'badge-info'}" id="am-age-val">${minAge} ${isEn ? 'day(s)' : 'jour(s)'}</span>
                            </div>
                            <div class="form-group">
                                <input type="range" id="am-age-slider" min="0" max="90" value="${minAge}" style="width:100%">
                                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:12px">
                                    ${[0, 3, 7, 14, 30, 60].map(dVal => `<button type="button" class="pill ${minAge === dVal ? 'active' : ''}" data-am-age="${dVal}">${dVal === 0 ? 'OFF' : `${dVal}j`}</button>`).join('')}
                                </div>
                                <p class="muted small" style="margin:12px 0 0">${isEn ? 'Set to 0 to disable. Accounts younger than this threshold are automatically rejected on join.' : '0 = désactivé. Tout compte Discord créé depuis moins de ce nombre de jours sera bloqué à l\'entrée.'}</p>
                            </div>
                        </div>
                    </div>
                `;

                const pushDraft = () => showSaveBar('automod', { badWords: words, minAccountAgeDays: minAge });
                const addWord = () => {
                    const val = $('am-word-input').value.trim().toLowerCase();
                    if (!val || words.includes(val) || words.length >= 100) return;
                    words.push(val);
                    pushDraft();
                    paintAutoMod();
                };
                $('am-word-add')?.addEventListener('click', addWord);
                $('am-word-input')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') addWord(); });
                $('am-pack-scam')?.addEventListener('click', () => {
                    ['free nitro', 'steam gift', 'airdrop crypto', 'claim nitro', 'discord-nitro'].forEach(w => { if (!words.includes(w) && words.length < 100) words.push(w); });
                    pushDraft(); paintAutoMod(); toast('🚫 Pack Scams & Crypto ajouté !');
                });
                $('am-pack-toxic')?.addEventListener('click', () => {
                    ['fdp', 'ntm', 'tg', 'connard', 'salope'].forEach(w => { if (!words.includes(w) && words.length < 100) words.push(w); });
                    pushDraft(); paintAutoMod(); toast('🛡️ Pack Toxicité ajouté !');
                });
                $('am-clear-all')?.addEventListener('click', () => {
                    words = []; pushDraft(); paintAutoMod(); toast('🗑️ Liste vidée.');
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
                body.querySelectorAll('[data-am-age]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        minAge = parseInt(btn.getAttribute('data-am-age'), 10);
                        pushDraft(); paintAutoMod();
                    });
                });
            };
            paintAutoMod();
            if (['premium', 'vip'].includes(session?.userSubscription?.tier) || ['premium', 'vip'].includes(session?.subscription?.tier) || ['premium', 'vip'].includes(d.subscription?.tier)) {
            const aiAmCard = document.createElement('div');
            aiAmCard.className = 'card';
            aiAmCard.style.marginTop = '18px';
            aiAmCard.innerHTML = `
                <div class="card-header">
                    <div>
                        <h3 class="card-title">🤖 ${isEn ? 'AI Auto-Moderation (FR/EN)' : 'Auto-Modération IA Avancée (FR/EN)'}</h3>
                        <div class="muted small">${isEn ? 'Smart toxicity, harassment & scam analysis with automatic escalation.' : 'Analyse contextuelle de la toxicité, des insultes et des arnaques en temps réel.'}</div>
                    </div>
                    ${(d.subscription?.tier === 'premium' || d.subscription?.tier === 'vip') ? `<span class="badge badge-success">👑 ${d.subscription.tier.toUpperCase()}</span><button type="button" class="btn btn-primary btn-sm" id="btn-am-ai-save">💾 ${isEn ? 'Save AI Mod' : 'Enregistrer'}</button>` : `<span class="badge badge-warning">👑 PREMIUM / VIP</span><a href="#premium" class="btn btn-primary btn-sm" style="text-decoration:none">👑 Débloquer VIP</a>`}
                </div>
                <div class="toggle-row" style="margin-bottom:12px">
                    <div><strong>⚡ Activer l'Auto-Modération IA</strong><div class="muted small">Analyse intelligente des messages sur tout le serveur</div></div>
                    <label class="switch"><input type="checkbox" id="am-ai-on" ${c.aiModEnabled ? 'checked' : ''}><span class="slider"></span></label>
                </div>
                <div class="grid-2" style="gap:10px">
                    <div class="form-group" style="margin:0">
                        <label class="form-label">🎯 Sensibilité IA</label>
                        <select id="am-ai-sens" class="select">
                            <option value="low" ${c.aiModSensitivity === 'low' ? 'selected' : ''}>🟢 Douce (Low)</option>
                            <option value="medium" ${!c.aiModSensitivity || c.aiModSensitivity === 'medium' ? 'selected' : ''}>🟡 Normale (Medium)</option>
                            <option value="strict" ${c.aiModSensitivity === 'strict' ? 'selected' : ''}>🔴 Stricte (Strict)</option>
                        </select>
                    </div>
                    <div class="form-group" style="margin:0">
                        <label class="form-label">⚡ Action Automatique</label>
                        <select id="am-ai-act" class="select">
                            <option value="delete" ${!c.aiModAction || c.aiModAction === 'delete' ? 'selected' : ''}>🗑️ Supprimer le message</option>
                            <option value="timeout" ${c.aiModAction === 'timeout' ? 'selected' : ''}>⏳ Supprimer + Timeout</option>
                            <option value="quarantine" ${c.aiModAction === 'quarantine' ? 'selected' : ''}>🔒 Supprimer + Quarantaine</option>
                        </select>
                    </div>
                </div>
            `;
            body.appendChild(aiAmCard);
            $('btn-am-ai-save')?.addEventListener('click', async () => {
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'premium', {
                        aiModEnabled: Boolean($('am-ai-on')?.checked),
                        aiModSensitivity: $('am-ai-sens')?.value || 'medium',
                        aiModAction: $('am-ai-act')?.value || 'delete'
                    });
                    toast('🤖 Auto-Modération IA enregistrée !');
                } catch (err) { toast(err.message, 'error'); }
            });
            }
            return;
        }

        // ------------------------------------------
        // TAB 4: TICKETS PRO STUDIO (LIVE PREVIEW!)
        // ------------------------------------------
        // TAB: TICKETS PRO STUDIO V3 (INTERACTIVE)
        // ------------------------------------------
        if (activeTab === 'tickets') {
            const t = JSON.parse(JSON.stringify(d.tickets || {}));
            if (!Array.isArray(t.categories)) t.categories = [];
            let tkSubTab = window._sgTkSubTab || 'design';
            let tkPreviewMode = window._sgTkPrevMode || 'panel'; // 'panel' | 'room'
            let tkDropdownOpen = false;
            let tkSimCat = t.categories[0] || { emoji: '🎫', label: 'Support Général', prefix: 'support' };

            const supportRoleName = (() => {
                const found = (r.roles || []).find(ro => ro.id === t.supportRoleId);
                return found ? `@${found.name}` : '@Support';
            })();
            const panelChName = (() => {
                const found = (r.textChannels || []).find(ch => ch.id === t.panelChannelId);
                return found ? found.name : 'support';
            })();

            const renderDiscordTicketPreview = () => {
                const holder = $('ticket-live-preview');
                if (!holder) return;
                const desc = (t.panelDescription || 'Sélectionnez une catégorie ci-dessous pour contacter le staff.')
                    .replace(/\\n/g, '\n')
                    .replace(/{server}/g, d.guild.name)
                    .replace(/{support}/g, supportRoleName);
                const titleRendered = (t.panelTitle || '🎫 Centre de Support & Assistance')
                    .replace(/{server}/g, d.guild.name);
                const catsHtml = t.categories.map(cat =>
                    `<div style="margin-bottom:3px">${esc(cat.emoji || '🎫')} <strong>${esc(cat.label)}</strong> — <span style="color:#B5BAC1">${esc(cat.description || '')}</span></div>`
                ).join('');

                if (tkPreviewMode === 'room') {
                    const simCat = tkSimCat || t.categories[0] || { emoji: '🎫', label: 'Support', prefix: 'ticket' };
                    const welMsg = (t.welcomeMessage || 'Bonjour {user} ! Un membre de {support} va prendre en charge votre demande ({category}).')
                        .replace(/\\n/g, '\n')
                        .replace(/{user}/g, '@Membre')
                        .replace(/{category}/g, `${simCat.emoji || '🎫'} ${simCat.label}`)
                        .replace(/{support}/g, supportRoleName)
                        .replace(/{number}/g, '0042')
                        .replace(/{server}/g, d.guild.name);

                    holder.innerHTML = `
                        <div class="dc-window">
                            <div class="dc-window-bar">
                                <span># ${esc(simCat.prefix || 'ticket')}-membre</span>
                                <span style="font-size:0.7rem;color:#949ba4">🔒 Salon privé • Ticket #0042</span>
                            </div>
                            <div class="dc-window-body">
                                <div style="display:flex;gap:12px;align-items:flex-start">
                                    <img class="dc-bot-av-img" src="assets/logo.png" alt="ShieldGuard">
                                    <div style="flex:1;min-width:0">
                                        <div style="margin-bottom:6px">
                                            <strong style="color:#fff;font-size:0.9rem">ShieldGuard</strong>
                                            <span class="discord-bot-tag">APP</span>
                                            <span style="color:#949ba4;font-size:0.72rem;margin-left:6px">${isEn ? 'Just now' : 'À l\'instant'}</span>
                                        </div>
                                        <div style="font-size:0.84rem;color:#dbdee1;margin-bottom:8px">
                                            <span class="dc-mention">@Membre</span> <span class="dc-mention">${esc(supportRoleName)}</span>
                                        </div>
                                        <div class="discord-embed" style="border-left-color:${esc(t.panelColor || '#ED4245')};margin-top:0">
                                            <div class="discord-embed-author">${esc(simCat.emoji || '🎫')} ${esc(simCat.label.toUpperCase())} • TICKET #0042</div>
                                            <div class="discord-embed-desc" style="white-space:pre-wrap">${esc(welMsg)}</div>
                                            <div class="discord-embed-footer">${esc(t.panelFooter || 'ShieldGuard Tickets • Billetterie Sécurisée 24/7')}</div>
                                        </div>
                                        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
                                            <button type="button" class="dc-action-btn Primary" data-tk-sim-back>✋ ${isEn ? 'Claim' : 'Prendre en charge'}</button>
                                            <button type="button" class="dc-action-btn Secondary" data-tk-sim-back>📜 Transcript</button>
                                            <button type="button" class="dc-action-btn Danger" data-tk-sim-back>🔒 ${isEn ? 'Close' : 'Fermer'}</button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    `;
                    holder.querySelectorAll('[data-tk-sim-back]').forEach(b => {
                        b.addEventListener('click', () => {
                            tkPreviewMode = 'panel';
                            window._sgTkPrevMode = 'panel';
                            paintPreviewToggle();
                            renderDiscordTicketPreview();
                        });
                    });
                    return;
                }

                const compHtml = t.panelStyle === 'buttons'
                    ? `<div style="display:flex;gap:8px;flex-wrap:wrap">${t.categories.slice(0, 5).map((cat, idx) => `
                        <button type="button" class="dc-action-btn ${esc(cat.buttonStyle || 'Primary')}" data-tk-sim-open="${idx}">
                            ${esc(cat.emoji || '🎫')} ${esc(cat.label)}
                        </button>`).join('')}</div>`
                    : `
                        <div class="dc-interactive-select" id="dc-sim-select-toggle">
                            <span>🎫 ${isEn ? 'Choose a category to open a ticket...' : 'Choisissez une catégorie pour ouvrir un ticket...'}</span>
                            <span>${tkDropdownOpen ? '▴' : '▾'}</span>
                        </div>
                        ${tkDropdownOpen ? `<div class="dc-select-dropdown">${t.categories.map((cat, idx) => `
                            <button type="button" class="dc-select-opt" data-tk-sim-open="${idx}">
                                <span style="font-size:1.05rem">${esc(cat.emoji || '🎫')}</span>
                                <div style="min-width:0">
                                    <div style="font-weight:700;font-size:0.82rem;color:#fff">${esc(cat.label)}</div>
                                    ${cat.description ? `<div style="font-size:0.72rem;color:#949ba4">${esc(cat.description)}</div>` : ''}
                                </div>
                            </button>`).join('')}</div>` : ''}
                    `;

                holder.innerHTML = `
                    <div class="dc-window">
                        <div class="dc-window-bar">
                            <span># ${esc(panelChName)}</span>
                            <span style="font-size:0.7rem;color:#7bf2ac">● ${isEn ? 'Interactive Preview' : 'Aperçu Interactif'}</span>
                        </div>
                        <div class="dc-window-body">
                            <div style="display:flex;gap:12px;align-items:flex-start">
                                <img class="dc-bot-av-img" src="assets/logo.png" alt="ShieldGuard">
                                <div style="flex:1;min-width:0">
                                    <div style="margin-bottom:6px">
                                        <strong style="color:#fff;font-size:0.9rem">ShieldGuard</strong>
                                        <span class="discord-bot-tag">APP</span>
                                        <span style="color:#949ba4;font-size:0.72rem;margin-left:6px">${isEn ? 'Today at 22:00' : 'Aujourd\'hui à 22:00'}</span>
                                    </div>
                                    ${(() => {
                                        const tpl = t.panelTemplate || (t.panelLayout === 'v2' || t.useComponentsV2 ? 'v2_dashboard' : 'classic_embed');
                                        const col = esc(t.panelColor || '#38BDF8');
                                        const footerTxt = esc(t.panelFooter || 'ShieldGuard Tickets v10.0 • Billetterie Sécurisée 24/7');
                                        const bannerImg = t.panelBanner ? `<img class="discord-embed-banner" src="${esc(t.panelBanner)}" alt="" style="margin-top:10px;border-radius:10px">` : '';
                                        if (tpl === 'classic_embed') {
                                            return `
                                                <div class="discord-embed" style="border-left-color:${col};margin-top:0">
                                                    <div class="discord-embed-author">${esc(d.guild.name.toUpperCase())} • ESPACE SUPPORT</div>
                                                    <div class="discord-embed-title">${esc(titleRendered)}</div>
                                                    <div class="discord-embed-desc" style="white-space:pre-wrap">${esc(desc)}</div>
                                                    ${t.categories.length ? `<div class="discord-embed-field">
                                                        <div class="discord-embed-field-name">📂 ${isEn ? 'Available Categories' : 'Catégories Disponibles'}</div>
                                                        <div class="discord-embed-field-val">${catsHtml}</div>
                                                    </div>` : ''}
                                                    ${bannerImg}
                                                    <div class="discord-embed-footer">${footerTxt}</div>
                                                </div>
                                                <div style="margin-top:10px">${compHtml}</div>
                                            `;
                                        }
                                        // 5 Modèles Discord Components V2 (Container unifié avec contrôles intégrés !)
                                        let topBar = `<span style="color:#4ADE80">● Support en ligne</span> &nbsp;•&nbsp; 📂 ${t.categories.length} catégories &nbsp;•&nbsp; 🔒 Privé & Archivé`;
                                        let bodyBlock = `<div style="margin:10px 0;font-size:0.84rem;color:#DBDEE1;white-space:pre-wrap">${esc(desc)}</div><div style="padding-top:10px;border-top:1px solid rgba(255,255,255,0.08)"><div style="font-weight:800;font-size:0.84rem;color:#fff;margin-bottom:6px">📂 Catégories Disponibles</div><div style="font-size:0.8rem;color:#B5BAC1;line-height:1.55">${catsHtml}</div></div>`;
                                        if (tpl === 'rp_dispatch') {
                                            topBar = `<span style="color:#4ADE80">● DISPATCH RP ACTIF</span> &nbsp;•&nbsp; ⏱️ Réponse &lt; 5 min &nbsp;•&nbsp; 🚔 ${t.categories.length} Services`;
                                            const rpRows = t.categories.map((c, i) => `<div><code style="background:#1E1F22;padding:1px 5px;border-radius:4px;color:#38BDF8">[0${i+1}]</code> ${esc(c.emoji || '🎫')} <strong style="color:#fff">${esc(c.label)}</strong> — <span style="color:#949BA4">${esc(c.description || 'Service RP')}</span></div>`).join('');
                                            bodyBlock = `<div style="margin:8px 0;font-size:0.82rem;color:#DBDEE1;white-space:pre-wrap">${esc(desc)}</div><div style="padding-top:8px;border-top:1px solid rgba(255,255,255,0.08)"><div style="font-weight:800;font-size:0.82rem;color:#fff;margin-bottom:6px">📋 Services & Départements</div><div style="display:flex;flex-direction:column;gap:5px;font-size:0.79rem">${rpRows}</div><div style="margin-top:8px;padding:7px 10px;border-radius:6px;background:rgba(245,158,11,0.1);border-left:3px solid #F59E0B;font-size:0.75rem;color:#FDE68A">⚠️ Protocole RP : Préparez votre ID, vos clips/preuves et respectez le règlement.</div></div>`;
                                        } else if (tpl === 'shop_store') {
                                            topBar = `<span style="color:#4ADE80">✅ Livraison Rapide</span> &nbsp;•&nbsp; 🔒 Paiement Vérifié &nbsp;•&nbsp; 🛡️ Garantie Staff`;
                                            const shopRows = t.categories.map(c => `<div style="padding:6px 9px;border-radius:7px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06)">✦ ${esc(c.emoji || '💎')} <strong style="color:#fff">${esc(c.label)}</strong><div style="font-size:0.74rem;color:#949BA4">${esc(c.description || 'Service Boutique VIP')}</div></div>`).join('');
                                            bodyBlock = `<div style="margin:8px 0;font-size:0.82rem;color:#DBDEE1;white-space:pre-wrap">${esc(desc)}</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px">${shopRows}</div>`;
                                        } else if (tpl === 'esport_arena') {
                                            topBar = `⚔️ <strong style="color:#C084FC">ARENA HUB</strong> &nbsp;•&nbsp; 🎯 Staff Gaming En Ligne &nbsp;•&nbsp; ⚡ Express`;
                                            const espRows = t.categories.map(c => `<div>▸ ${esc(c.emoji || '🎮')} <strong style="color:#fff">${esc(c.label.toUpperCase())}</strong> <span style="color:#949BA4">— ${esc(c.description || '')}</span></div>`).join('');
                                            bodyBlock = `<div style="margin:8px 0;font-size:0.82rem;color:#DBDEE1;white-space:pre-wrap">${esc(desc)}</div><div style="padding-top:8px;border-top:1px solid rgba(255,255,255,0.08);font-size:0.79rem;line-height:1.6">${espRows}</div>`;
                                        } else if (tpl === 'minimal_pro') {
                                            topBar = '';
                                            const pills = t.categories.map(c => `<span style="display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:999px;background:rgba(255,255,255,0.06);font-size:0.75rem;color:#E2E8F0">${esc(c.emoji || '🎫')} ${esc(c.label)}</span>`).join(' ');
                                            bodyBlock = `<div style="margin:6px 0 10px;font-size:0.83rem;color:#CBD5E1;white-space:pre-wrap">${esc(desc)}</div><div style="display:flex;flex-wrap:wrap;gap:6px">${pills}</div>`;
                                        }
                                        return `
                                            <div style="background:#23252A;border:1px solid rgba(255,255,255,0.08);border-left:4px solid ${col};border-radius:10px;padding:14px 16px;box-shadow:0 8px 24px rgba(0,0,0,0.32)">
                                                <div style="font-size:1.05rem;font-weight:800;color:#fff;margin-bottom:4px">${esc(titleRendered)}</div>
                                                ${topBar ? `<div style="font-size:0.74rem;color:#949BA4;padding-bottom:8px;border-bottom:1px solid rgba(255,255,255,0.07)">${topBar}</div>` : ''}
                                                ${bodyBlock}
                                                ${bannerImg}
                                                <div style="margin-top:12px;padding-top:10px;border-top:1px solid rgba(255,255,255,0.07)">${compHtml}</div>
                                                <div style="margin-top:8px;font-size:0.68rem;color:#80848E">🛡️ ${footerTxt} • Components V2</div>
                                            </div>
                                        `;
                                    })()}
                                </div>
                            </div>
                        </div>
                    </div>
                `;

                $('dc-sim-select-toggle')?.addEventListener('click', () => {
                    tkDropdownOpen = !tkDropdownOpen;
                    renderDiscordTicketPreview();
                });
                holder.querySelectorAll('[data-tk-sim-open]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const idx = parseInt(btn.getAttribute('data-tk-sim-open'), 10);
                        tkSimCat = t.categories[idx] || tkSimCat;
                        tkDropdownOpen = false;
                        tkPreviewMode = 'room';
                        window._sgTkPrevMode = 'room';
                        paintPreviewToggle();
                        renderDiscordTicketPreview();
                    });
                });
            };

            const paintPreviewToggle = () => {
                body.querySelectorAll('[data-tk-prev-mode]').forEach(b => {
                    b.classList.toggle('active', b.getAttribute('data-tk-prev-mode') === tkPreviewMode);
                });
            };

            const TK_THEMES = {
                cyber:    { name: 'Dashboard V2 Pro', sub: 'Container V2 • Cyan',      grad: 'linear-gradient(90deg,#38BDF8,#2563EB)', color: '#38BDF8', title: '🛰️ Centre de Support • {server}', desc: 'Ouvrez un salon privé sécurisé avec {support}. Temps de réponse optimisé 24/7.', style: 'menu', template: 'v2_dashboard' },
                rp:       { name: 'FiveM / RP Dispatch', sub: 'Dispatch V2 • Indigo',  grad: 'linear-gradient(90deg,#4F46E5,#06B6D4)', color: '#4F46E5', title: 'Central RP & Douanes • {server}', desc: 'Remboursement, dossier RP, staff ou plainte ? Choisissez votre département ci-dessous.', style: 'menu', template: 'rp_dispatch' },
                shop:     { name: 'Boutique & VIP',   sub: 'Storefront V2 • Émeraude', grad: 'linear-gradient(90deg,#10B981,#38BDF8)', color: '#10B981', title: 'Espace Boutique & VIP • {server}', desc: 'Commande, livraison, grade VIP ou paiement ? Notre équipe {support} vous assiste.', style: 'buttons', template: 'shop_store' },
                gaming:   { name: 'Esport Arena',     sub: 'Arena V2 • Violet',        grad: 'linear-gradient(90deg,#8B5CF6,#EC4899)', color: '#8B5CF6', title: 'Arena Support Hub • {server}', desc: 'Tournoi, recrutement roster ou partenariat ? Sélectionnez votre catégorie.', style: 'buttons', template: 'esport_arena' },
                obsidian: { name: 'Minimaliste Pro',  sub: 'Épuré V2 • Slate',         grad: 'linear-gradient(90deg,#64748B,#E2E8F0)', color: '#94A3B8', title: '🛡️ Assistance • {server}', desc: 'Sélectionnez simplement votre besoin pour contacter {support} en privé.', style: 'buttons', template: 'minimal_pro' },
                clean:    { name: 'Emerald Status',   sub: 'Container V2 • Vert',      grad: 'linear-gradient(90deg,#22C55E,#6EE7B7)', color: '#22C55E', title: '💬 Support en Direct • {server}', desc: 'Notre équipe {support} est disponible. Choisissez votre catégorie ci-dessous.', style: 'menu', template: 'v2_dashboard' },
                vip:      { name: 'Gold Prestige',    sub: 'Storefront V2 • Or',       grad: 'linear-gradient(90deg,#F59E0B,#FDE047)', color: '#F59E0B', title: 'Conciergerie VIP • {server}', desc: 'Assistance prioritaire et partenariats avec {support}.', style: 'buttons', template: 'shop_store' },
                neon:     { name: 'Discord Neon',     sub: 'Arena V2 • Blurple',       grad: 'linear-gradient(90deg,#5865F2,#8EA1FF)', color: '#5865F2', title: 'Support Communauté • {server}', desc: 'Besoin d\'aide rapide ? Contactez {support} en 1 clic ci-dessous !', style: 'buttons', template: 'esport_arena' },
                crimson:  { name: 'Crimson Classic',  sub: 'Embed Classique • Rouge',  grad: 'linear-gradient(90deg,#ED4245,#FF7B7E)', color: '#ED4245', title: '🎫 Centre de Support • {server}', desc: 'Sélectionnez une catégorie ci-dessous pour ouvrir un ticket privé avec {support}.', style: 'menu', template: 'classic_embed' },
                anime:    { name: 'Sakura Minimal',   sub: 'Épuré V2 • Rose',          grad: 'linear-gradient(90deg,#F43F5E,#FB7185)', color: '#F43F5E', title: '🌸 Espace Communauté • {server}', desc: 'Besoin d\'aide ou partenariat ? Choisissez une catégorie avec {support}.', style: 'menu', template: 'minimal_pro' }
            };

            const paintTicketsTab = () => {
                body.innerHTML = `
                    <!-- TOP STUDIO STATUS TOOLBAR -->
                    <div class="tk-toolbar">
                        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
                            <span class="badge ${t.panelChannelId ? 'badge-success' : 'badge-warning'}">
                                ${t.panelChannelId ? `🟢 Panel Actif (#${esc(panelChName)})` : (isEn ? '⚪ Ready to Deploy' : '⚪ Prêt à synchroniser')}
                            </span>
                            <span class="badge badge-info">📂 ${t.categories.length}/10 ${isEn ? 'categories' : 'catégories'}</span>
                            <span class="badge badge-info">${t.panelStyle === 'buttons' ? '🔘 Boutons' : '📋 Menu Déroulant'}</span>
                            <span class="badge badge-info">🔢 Max ${t.maxTicketsPerUser || 1}/membre</span>
                        </div>
                        <button class="btn btn-success btn-sm" id="btn-sync-ticket">🚀 ${isEn ? 'Sync Live Panel on Discord' : 'Synchroniser sur Discord'}</button>
                    </div>

                    <div class="tk-studio-grid">
                        <!-- LEFT: CLEAN 3-TAB STUDIO EDITOR -->
                        <div class="card">
                            <div class="tk-seg-tabs">
                                <button type="button" class="tk-seg-btn ${tkSubTab === 'design' ? 'active' : ''}" data-tk-sub="design">🎨 ${isEn ? 'Design & Themes' : 'Design & Thèmes'}</button>
                                <button type="button" class="tk-seg-btn ${tkSubTab === 'config' ? 'active' : ''}" data-tk-sub="config">⚙️ ${isEn ? 'Settings' : 'Paramètres'}</button>
                                <button type="button" class="tk-seg-btn ${tkSubTab === 'categories' ? 'active' : ''}" data-tk-sub="categories">📂 ${isEn ? 'Categories' : 'Catégories'} (${t.categories.length})</button>
                            </div>

                            <!-- SUB-TAB: DESIGN & THEMES -->
                            <div style="${tkSubTab === 'design' ? '' : 'display:none'}">
                                <div class="form-group">
                                    <label class="form-label">🧩 ${isEn ? '6 Distinct Panel Templates' : '6 Modèles Visuels Distincts (Structure Discord)'}</label>
                                    <div class="wstyle-grid">
                                        ${[
                                            ['v2_dashboard', '✨', 'Dashboard V2'],
                                            ['rp_dispatch',  '🚔', 'FiveM / RP'],
                                            ['shop_store',   '💎', 'Boutique VIP'],
                                            ['esport_arena', '🎮', 'Esport Arena'],
                                            ['minimal_pro',  '🧊', 'Minimaliste'],
                                            ['classic_embed','📄', 'Embed Classic']
                                        ].map(([id, ico, lbl]) => {
                                            const curTpl = t.panelTemplate || (t.panelLayout === 'v2' || t.useComponentsV2 ? 'v2_dashboard' : 'classic_embed');
                                            return `<button type="button" class="wstyle-btn ${curTpl === id ? 'active' : ''}" data-tk-template="${id}">${ico} ${lbl}</button>`;
                                        }).join('')}
                                    </div>
                                </div>

                                <div class="form-group">
                                    <label class="form-label">✨ ${isEn ? '10 Visual Pro Themes (1-Click)' : '10 Thèmes Visuels Pro (1 Clic)'}</label>
                                    <div class="tk-theme-grid">
                                        ${Object.entries(TK_THEMES).map(([k, th]) => `
                                            <button type="button" class="tk-theme-card" data-tk-preset="${k}">
                                                <div class="tk-theme-swatch" style="background:${th.grad}"></div>
                                                <span class="tk-theme-name">${esc(th.name)}</span>
                                                <span class="tk-theme-sub">${esc(th.sub)}</span>
                                            </button>
                                        `).join('')}
                                    </div>
                                </div>

                                <div class="form-group">
                                    <label class="form-label">✏️ ${isEn ? 'Panel Title' : 'Titre du Panneau'}</label>
                                    <input type="text" id="tk-title" class="input" placeholder="🎫 Centre de Support • {server}" value="${esc(t.panelTitle || '')}">
                                </div>
                                <div class="form-group">
                                    <label class="form-label">📝 ${isEn ? 'Panel Description' : 'Description'} <span class="muted small">({server}, {support})</span></label>
                                    <textarea id="tk-desc" class="textarea" rows="3">${esc(t.panelDescription || '')}</textarea>
                                </div>
                                <div class="two-col" style="gap:10px">
                                    <div class="form-group">
                                        <label class="form-label">🌈 ${isEn ? 'Accent Color' : 'Couleur Embed'}</label>
                                        <div class="input-row">
                                            <input type="color" id="tk-color-pick" value="${esc(t.panelColor || '#ED4245')}" style="width:44px;height:40px;border:none;background:none;cursor:pointer">
                                            <input type="text" id="tk-color" class="input mono" value="${esc(t.panelColor || '#ED4245')}">
                                        </div>
                                    </div>
                                    <div class="form-group">
                                        <label class="form-label">🔖 Footer</label>
                                        <input type="text" id="tk-footer" class="input" placeholder="ShieldGuard Tickets • 24/7" value="${esc(t.panelFooter || '')}">
                                    </div>
                                </div>
                                <div class="form-group" style="margin-bottom:0">
                                    <label class="form-label">🖼️ ${isEn ? 'Banner Image URL (optional)' : 'URL Bannière HD (optionnel)'}</label>
                                    <input type="url" id="tk-banner" class="input" value="${esc(t.panelBanner || '')}" placeholder="https://...">
                                </div>
                            </div>

                            <!-- SUB-TAB: SETTINGS -->
                            <div style="${tkSubTab === 'config' ? '' : 'display:none'}">
                                <div class="form-group">
                                    <label class="form-label">⚙️ ${isEn ? 'Opening Interface Mode' : 'Mode d\'Ouverture sur Discord'}</label>
                                    <div class="tk-mode-cards">
                                        <button type="button" class="tk-mode-card ${t.panelStyle !== 'buttons' ? 'active' : ''}" data-tk-mode="menu">
                                            <div style="font-weight:800;font-size:0.86rem">📋 Menu Déroulant</div>
                                            <div class="muted small" style="margin-top:2px">Jusqu'à 10 catégories propres</div>
                                        </button>
                                        <button type="button" class="tk-mode-card ${t.panelStyle === 'buttons' ? 'active' : ''}" data-tk-mode="buttons">
                                            <div style="font-weight:800;font-size:0.86rem">🔘 Boutons Colorés</div>
                                            <div class="muted small" style="margin-top:2px">Accès direct en 1 clic (max 5)</div>
                                        </button>
                                    </div>
                                    <input type="hidden" id="tk-style" value="${t.panelStyle === 'buttons' ? 'buttons' : 'menu'}">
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
                                        <label class="form-label">📜 ${isEn ? 'Logs & Transcripts Channel' : 'Salon Logs & Transcripts'}</label>
                                        <select id="tk-logs" class="select">${channelOptions(r.textChannels, t.logChannelId)}</select>
                                    </div>
                                    <div class="form-group">
                                        <label class="form-label">🔢 Max Tickets / Membre</label>
                                        <input type="number" id="tk-max" class="input" min="1" max="5" value="${t.maxTicketsPerUser || 1}">
                                    </div>
                                </div>
                                <div class="form-group" style="margin-bottom:0">
                                    <label class="form-label">👋 ${isEn ? 'Welcome Message Inside Ticket' : 'Message d\'Accueil dans le Ticket'} <span class="muted small">({user}, {category}, {support}, {number})</span></label>
                                    <textarea id="tk-welcome" class="textarea" rows="3">${esc(t.welcomeMessage || '')}</textarea>
                                </div>
                            </div>

                            <!-- SUB-TAB: CATEGORIES -->
                            <div style="${tkSubTab === 'categories' ? '' : 'display:none'}">
                                <div class="item-list" style="margin-bottom:14px;max-height:310px;overflow-y:auto;padding-right:4px">
                                    ${t.categories.map((cat, idx) => `
                                        <div class="item-row">
                                            <div style="min-width:0">
                                                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                                                    <strong>${esc(cat.emoji || '🎫')} ${esc(cat.label)}</strong>
                                                    <span class="mono small muted">(${esc(cat.prefix)}-)</span>
                                                    <span class="badge badge-info" style="font-size:0.62rem">${esc(cat.buttonStyle || 'Primary')}</span>
                                                </div>
                                                <div class="muted small" style="margin-top:2px">${esc(cat.description || '')}</div>
                                            </div>
                                            ${t.categories.length > 1 ? `<button class="btn btn-danger btn-sm" data-rm-tkcat="${idx}">🗑️</button>` : ''}
                                        </div>
                                    `).join('')}
                                </div>
                                <div style="padding-top:14px;border-top:1px solid rgba(255,255,255,0.07)">
                                    <div style="font-weight:700;font-size:0.84rem;margin-bottom:8px">➕ ${isEn ? 'Add New Category' : 'Ajouter une Catégorie'}</div>
                                    <div style="display:grid;grid-template-columns:68px 1.4fr 1fr;gap:8px;margin-bottom:8px">
                                        <input type="text" id="new-cat-emoji" class="input" placeholder="💎" value="💎">
                                        <input type="text" id="new-cat-label" class="input" placeholder="${isEn ? 'Name (e.g. Shop)' : 'Nom (ex: Boutique)'}">
                                        <select id="new-cat-btnstyle" class="select">
                                            <option value="Primary">🔵 Bleu</option>
                                            <option value="Success">🟢 Vert</option>
                                            <option value="Danger">🔴 Rouge</option>
                                            <option value="Secondary">⚫ Gris</option>
                                        </select>
                                    </div>
                                    <div class="input-row">
                                        <input type="text" id="new-cat-desc" class="input" placeholder="${isEn ? 'Short description...' : 'Courte description...'}">
                                        <button class="btn btn-primary btn-sm" id="btn-add-tkcat" style="white-space:nowrap">➕ ${isEn ? 'Add' : 'Ajouter'}</button>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- RIGHT: STICKY INTERACTIVE 2-MODE DISCORD PREVIEW -->
                        <div class="card tk-preview-sticky">
                            <div class="card-header" style="flex-wrap:wrap;gap:10px">
                                <div>
                                    <h3 class="card-title">👁️ ${isEn ? 'Live Discord Simulator' : 'Simulateur Discord Temps Réel'}</h3>
                                    <div class="muted small">${isEn ? 'Click any menu item or button to test the ticket room!' : 'Cliquez sur le menu ou un bouton pour simuler l\'ouverture !'}</div>
                                </div>
                                <div class="pill-group">
                                    <button type="button" class="pill ${tkPreviewMode === 'panel' ? 'active' : ''}" data-tk-prev-mode="panel" style="padding:4px 10px;font-size:0.74rem">📋 Panneau</button>
                                    <button type="button" class="pill ${tkPreviewMode === 'room' ? 'active' : ''}" data-tk-prev-mode="room" style="padding:4px 10px;font-size:0.74rem">💬 Ticket Ouvert</button>
                                </div>
                            </div>
                            <div id="ticket-live-preview"></div>
                        </div>
                    </div>
                `;

                renderDiscordTicketPreview();

                const syncDraft = () => {
                    t.categoryId = $('tk-cat')?.value || null;
                    t.supportRoleId = $('tk-role')?.value || null;
                    t.logChannelId = $('tk-logs')?.value || null;
                    t.panelStyle = $('tk-style')?.value || 'menu';
                    t.panelTitle = $('tk-title')?.value || '';
                    t.panelDescription = $('tk-desc')?.value || '';
                    t.panelColor = $('tk-color')?.value || '#ED4245';
                    t.maxTicketsPerUser = parseInt($('tk-max')?.value, 10) || 1;
                    t.panelBanner = ($('tk-banner')?.value || '').trim();
                    t.panelFooter = $('tk-footer')?.value || '';
                    t.welcomeMessage = $('tk-welcome')?.value || '';
                    renderDiscordTicketPreview();
                    showSaveBar('tickets', t);
                };

                body.querySelectorAll('[data-tk-sub]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        tkSubTab = btn.getAttribute('data-tk-sub');
                        window._sgTkSubTab = tkSubTab;
                        paintTicketsTab();
                    });
                });

                body.querySelectorAll('[data-tk-prev-mode]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        tkPreviewMode = btn.getAttribute('data-tk-prev-mode');
                        window._sgTkPrevMode = tkPreviewMode;
                        paintPreviewToggle();
                        renderDiscordTicketPreview();
                    });
                });

                body.querySelectorAll('[data-tk-template]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const tpl = btn.getAttribute('data-tk-template');
                        t.panelTemplate = tpl;
                        t.panelLayout = tpl === 'classic_embed' ? 'classic' : 'v2';
                        t.useComponentsV2 = tpl !== 'classic_embed';
                        body.querySelectorAll('[data-tk-template]').forEach(b => b.classList.toggle('active', b === btn));
                        syncDraft();
                    });
                });

                body.querySelectorAll('[data-tk-mode]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const mode = btn.getAttribute('data-tk-mode');
                        if ($('tk-style')) $('tk-style').value = mode;
                        t.panelStyle = mode;
                        body.querySelectorAll('[data-tk-mode]').forEach(b => b.classList.toggle('active', b === btn));
                        syncDraft();
                    });
                });

                ['tk-cat', 'tk-role', 'tk-logs', 'tk-title', 'tk-desc', 'tk-color', 'tk-max', 'tk-banner', 'tk-footer', 'tk-welcome'].forEach(id => {
                    $(id)?.addEventListener('input', syncDraft);
                    $(id)?.addEventListener('change', syncDraft);
                });
                $('tk-color-pick')?.addEventListener('input', (e) => {
                    $('tk-color').value = e.target.value.toUpperCase();
                    syncDraft();
                });

                body.querySelectorAll('[data-tk-preset]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const p = TK_THEMES[btn.getAttribute('data-tk-preset')];
                        if (!p) return;
                        body.querySelectorAll('[data-tk-preset]').forEach(b => b.classList.toggle('active', b === btn));
                        if ($('tk-color')) $('tk-color').value = p.color;
                        if ($('tk-color-pick')) $('tk-color-pick').value = p.color;
                        if ($('tk-title')) $('tk-title').value = p.title;
                        if ($('tk-desc')) $('tk-desc').value = p.desc;
                        if ($('tk-style')) $('tk-style').value = p.style;
                        t.panelStyle = p.style;
                        if (p.template) {
                            t.panelTemplate = p.template;
                            t.panelLayout = p.template === 'classic_embed' ? 'classic' : 'v2';
                            t.useComponentsV2 = p.template !== 'classic_embed';
                            body.querySelectorAll('[data-tk-template]').forEach(b => b.classList.toggle('active', b.getAttribute('data-tk-template') === p.template));
                        }
                        syncDraft();
                        toast(`✨ Modèle "${p.name}" appliqué !`);
                    });
                });

                $('btn-add-tkcat')?.addEventListener('click', () => {
                    if (t.categories.length >= 10) return toast('Max 10 catégories.', 'error');
                    const label = $('new-cat-label').value.trim();
                    const desc = $('new-cat-desc').value.trim();
                    const emoji = $('new-cat-emoji').value.trim() || '🎫';
                    const buttonStyle = $('new-cat-btnstyle')?.value || 'Primary';
                    if (!label) return toast(isEn ? 'Enter a category name.' : 'Entrez un nom de catégorie.', 'error');
                    const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 14) || 'ticket';
                    t.categories.push({ id: `${slug}-${Date.now().toString(36).slice(-3)}`, label, description: desc, emoji, prefix: slug, color: t.panelColor || '#ED4245', buttonStyle, roleId: null });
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
                        syncDraft();
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'tickets', { ...t, syncLive: true });
                        hideSaveBar();
                        toast(isEn ? '🚀 Ticket Panel synced live on Discord!' : '🚀 Panneau Tickets synchronisé en direct sur Discord !');
                    } catch (err) {
                        toast(err.message, 'error');
                    }
                });

                // Panneau Live : Tickets actuellement ouverts sur le serveur
                const openTks = data.openTickets || [];
                const liveCard = document.createElement('div');
                liveCard.className = 'card';
                liveCard.style.marginTop = '18px';
                liveCard.innerHTML = `
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
                        <h3 style="margin:0;font-size:1.05rem">🎫 ${isEn ? 'Live Open Tickets' : 'Tickets Ouverts en Direct'}</h3>
                        <span class="badge badge-info">${openTks.length} ${isEn ? 'open' : 'ouvert(s)'}</span>
                    </div>
                    ${openTks.length ? `
                        <div style="display:grid;gap:8px">
                            ${openTks.map(tk => `
                                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.07)">
                                    <div>
                                        <div style="font-weight:600">#${esc(tk.name)} ${tk.locked ? '<span class="badge badge-warn">🔒 Lock</span>' : ''} ${tk.claimedBy ? '<span class="badge badge-success">🙋‍♂️ Claimed</span>' : '<span class="badge badge-info">🟡 En attente</span>'}</div>
                                        <div class="muted small mono">${tk.ownerId ? `Owner: ${esc(tk.ownerId)}` : ''} • ${formatRelativeAgo(tk.createdAt)}</div>
                                    </div>
                                    <button class="btn btn-danger btn-sm" data-close-web-tk="${esc(tk.id)}">🗑️ ${isEn ? 'Close' : 'Fermer'}</button>
                                </div>
                            `).join('')}
                        </div>
                    ` : `<p class="muted small" style="margin:0">${isEn ? 'No open tickets right now.' : 'Aucun ticket ouvert actuellement sur le serveur.'}</p>`}
                `;
                body.appendChild(liveCard);
                liveCard.querySelectorAll('[data-close-web-tk]').forEach(btn => {
                    btn.addEventListener('click', async () => {
                        const chId = btn.getAttribute('data-close-web-tk');
                        if (!confirm(isEn ? 'Close and delete this ticket channel?' : 'Fermer et supprimer ce salon ticket ?')) return;
                        try {
                            activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'ticket_close_web', channelId: chId });
                            toast(isEn ? '🔒 Ticket closed!' : '🔒 Ticket fermé à distance !');
                            renderDashTabBody();
                        } catch (err) { toast(err.message, 'error'); }
                    });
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
            const disabledMap = { ...(c.logsDisabled || {}) };
            const recentLogs = Array.isArray(d.recentLogs) ? d.recentLogs : [];
            let logFeedFilter = 'all';
            const logCats = [
                ['messages', '💬 Messages', isEn ? 'Edits & deletions' : 'Éditions & suppressions'],
                ['members', '👥 Membres', isEn ? 'Joins, leaves & invites' : 'Arrivées, départs & invites'],
                ['voice', '🔊 Vocaux', isEn ? 'Voice joins & moves' : 'Connexions & déplacements'],
                ['moderation', '⚖️ Modération', isEn ? 'Bans, kicks & mutes' : 'Bans, kicks & mutes'],
                ['server', '🏰 Serveur', isEn ? 'Channels & roles' : 'Salons & rôles'],
                ['security', '🛡️ Sécurité', isEn ? 'Anti-Raid & Anti-Nuke' : 'Anti-Raid & Anti-Nuke']
            ];
            const configuredLogs = logCats.filter(([k]) => Boolean(adv[k]) && !disabledMap[k]).length;

            const renderLogFeedRows = () => {
                const list = logFeedFilter === 'all' ? recentLogs : recentLogs.filter(x => x.category === logFeedFilter);
                return list.length ? list.map(entry => `
                    <div class="item-row" style="padding:8px 12px;border-left:3px solid ${esc(entry.color || '#ED4245')}">
                        <div style="min-width:0">
                            <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
                                <span class="badge badge-info" style="font-size:0.62rem;text-transform:uppercase">${esc(entry.category)}</span>
                                <strong style="font-size:0.84rem">${esc(entry.title)}</strong>
                            </div>
                            ${entry.detail ? `<div class="muted small" style="margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(entry.detail)}</div>` : ''}
                        </div>
                        <span class="mono muted" style="font-size:0.7rem;flex-shrink:0">${formatRelativeAgo(entry.at)}</span>
                    </div>
                `).join('') : `<p class="muted small" style="margin:0;padding:14px 0;text-align:center">${isEn ? 'No live Discord events captured yet. Events will appear here automatically!' : 'Aucun événement Discord capturé encore. Les logs apparaîtront ici en temps réel !'}</p>`;
            };

            body.innerHTML = `
                <div class="tk-toolbar">
                    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                        <span class="badge ${c.tempVoiceHub ? 'badge-success' : 'badge-warning'}">🔊 TempVoice: ${c.tempVoiceHub ? 'ACTIF' : 'OFF'}</span>
                        <span class="badge ${configuredLogs >= 4 ? 'badge-success' : 'badge-info'}">📜 ${configuredLogs}/6 ${isEn ? 'log streams active' : 'flux actifs'}</span>
                        <span class="badge badge-info">📡 ${recentLogs.length} live logs</span>
                    </div>
                    <div style="display:flex;gap:8px;flex-wrap:wrap">
                        <button type="button" class="btn btn-primary btn-sm" id="btn-vl-autosetup">🚀 ${isEn ? 'Auto-Create 6 Log Channels' : 'Auto-Setup 6 Salons Logs'}</button>
                        <button type="button" class="btn btn-secondary btn-sm" id="btn-vl-apply-all">⚡ ${isEn ? 'Route All 6 to Main' : 'Tout vers Principal'}</button>
                        <button type="button" class="btn btn-secondary btn-sm" id="btn-vl-test-log">🧪 ${isEn ? 'Test Logs' : 'Tester'}</button>
                    </div>
                </div>

                <div class="two-col">
                    <div class="card">
                        <div class="card-header">
                            <div>
                                <h3 class="card-title">🔊 ${isEn ? 'Private TempVoice (Join-to-Create)' : 'Vocaux Privés Automatiques'}</h3>
                                <div class="muted small">${isEn ? 'Members join the Hub to spawn their own private voice room.' : 'Les membres rejoignent le Hub pour créer leur salon vocal privé.'}</div>
                            </div>
                        </div>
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
                            <div style="display:flex;gap:8px">
                                <select id="vl-panel" class="select" style="flex:1">${channelOptions(r.textChannels, c.tempVoicePanelChannel)}</select>
                                <button type="button" class="btn btn-primary btn-sm" id="btn-vl-deploy-panel" style="white-space:nowrap">🎛️ Publier</button>
                            </div>
                        </div>
                        <div class="form-group" style="margin-bottom:0">
                            <label class="form-label">📜 ${isEn ? 'Main Security Log Channel (Fallback)' : 'Salon Logs Principal (Secours)'}</label>
                            <select id="vl-mainlog" class="select">${channelOptions(r.textChannels, c.logChannel)}</select>
                        </div>
                    </div>

                    <div class="card">
                        <div class="card-header">
                            <div>
                                <h3 class="card-title">📜 ${isEn ? '6-Stream Telemetry Logs' : 'Télémétrie & Logs 6 Flux'}</h3>
                                <div class="muted small">${isEn ? 'Route & toggle each event category independently.' : 'Configurez et activez/coupez chaque flux individuellement.'}</div>
                            </div>
                            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                                <span class="badge badge-info">${configuredLogs}/6</span>
                                <button type="button" class="btn btn-secondary btn-sm" id="btn-vl-autosetup-card">🚀 ${isEn ? 'Auto-Create 6 Channels' : 'Auto-Créer 6 Salons'}</button>
                                <button type="button" class="btn btn-primary btn-sm" id="btn-vl-save-now">💾 ${isEn ? 'Save Logs' : 'Enregistrer'}</button>
                            </div>
                        </div>
                        <div class="log-grid-6">
                            ${logCats.map(([key, label, sub]) => {
                                const isEnabled = !disabledMap[key];
                                return `
                                <div class="log-tile ${adv[key] && isEnabled ? 'configured' : ''}">
                                    <div class="log-tile-head">
                                        <span>${label}</span>
                                        <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;font-size:0.68rem">
                                            <input type="checkbox" data-advlog-en="${key}" ${isEnabled ? 'checked' : ''}>
                                            <span class="dot-live ${adv[key] && isEnabled ? 'on' : ''}"></span>
                                        </label>
                                    </div>
                                    <div class="muted small" style="margin-bottom:7px;font-size:0.7rem">${sub}</div>
                                    <select data-advlog="${key}" class="select" style="font-size:0.78rem;padding:6px 28px 6px 9px">${channelOptions(r.textChannels, adv[key])}</select>
                                </div>`;
                            }).join('')}
                        </div>
                    </div>
                </div>

                <!-- LIVE AUDIT LOGS STREAM CONSOLE -->
                <div class="card">
                    <div class="card-header" style="flex-wrap:wrap;gap:10px">
                        <div>
                            <h3 class="card-title">📡 ${isEn ? 'Live Discord Audit Stream' : 'Flux de Logs Discord en Direct'}</h3>
                            <div class="muted small">${isEn ? 'Real-time stream of deletions, joins, voice moves & security events.' : 'Flux temps réel des suppressions, arrivées, vocaux, modération et sécurité.'}</div>
                        </div>
                        <div class="pill-group">
                            <button type="button" class="pill active" data-lf-cat="all" style="padding:3px 9px;font-size:0.72rem">Tous (${recentLogs.length})</button>
                            ${logCats.map(([k, l]) => `<button type="button" class="pill" data-lf-cat="${k}" style="padding:3px 9px;font-size:0.72rem">${l}</button>`).join('')}
                        </div>
                    </div>
                    <div class="item-list" id="vl-live-feed" style="max-height:280px;overflow-y:auto;padding-right:4px">
                        ${renderLogFeedRows()}
                    </div>
                </div>
            `;

            const emitVL = () => {
                const advancedLogs = {};
                const logsDisabled = {};
                body.querySelectorAll('[data-advlog]').forEach(sel => {
                    advancedLogs[sel.getAttribute('data-advlog')] = sel.value || null;
                });
                body.querySelectorAll('[data-advlog-en]').forEach(cb => {
                    logsDisabled[cb.getAttribute('data-advlog-en')] = !cb.checked;
                });
                showSaveBar('voice-logs', {
                    tempVoiceHub: $('vl-hub').value || null,
                    tempVoiceCategory: $('vl-cat').value || null,
                    tempVoicePanelChannel: $('vl-panel').value || null,
                    logChannel: $('vl-mainlog').value || null,
                    advancedLogs,
                    logsDisabled
                });
            };
            $('btn-vl-autosetup-card')?.addEventListener('click', () => $('btn-vl-autosetup')?.click());
            $('btn-vl-save-now')?.addEventListener('click', async () => {
                const advancedLogs = {};
                const logsDisabled = {};
                body.querySelectorAll('[data-advlog]').forEach(sel => {
                    advancedLogs[sel.getAttribute('data-advlog')] = sel.value || null;
                });
                body.querySelectorAll('[data-advlog-en]').forEach(cb => {
                    logsDisabled[cb.getAttribute('data-advlog-en')] = !cb.checked;
                });
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'voice-logs', {
                        tempVoiceHub: $('vl-hub')?.value || null,
                        tempVoiceCategory: $('vl-cat')?.value || null,
                        tempVoicePanelChannel: $('vl-panel')?.value || null,
                        logChannel: $('vl-mainlog')?.value || null,
                        advancedLogs,
                        logsDisabled
                    });
                    hideSaveBar();
                    toast(isEn ? '✅ All 6 log channels saved & synced!' : '✅ Les 6 flux de logs sont enregistrés et synchronisés !');
                    renderDashTabBody();
                } catch (err) { toast(err.message, 'error'); }
            });
            $('btn-vl-autosetup')?.addEventListener('click', async () => {
                if (!confirm(isEn ? 'Create a private "📜 LOGS SHIELDGUARD" category with all 6 log channels on Discord?' : 'Créer automatiquement une catégorie privée "📜 LOGS SHIELDGUARD" avec les 6 salons de logs sur Discord ?')) return;
                try {
                    await API.saveGuildSection(activeGuildId, 'actions', { action: 'logs_auto_setup' });
                    toast('🚀 Création automatique des 6 salons de logs en cours sur Discord !');
                } catch (err) { toast(err.message, 'error'); }
            });
            $('btn-vl-deploy-panel')?.addEventListener('click', async () => {
                const channelId = $('vl-panel')?.value;
                if (!channelId) return toast(isEn ? 'Pick a panel channel first!' : 'Choisissez un salon pour le panneau vocal !', 'error');
                try {
                    await API.saveGuildSection(activeGuildId, 'actions', { action: 'deploy_voice_panel', channelId });
                    toast('🎛️ Panneau Vocal 10 boutons publié en direct sur Discord !');
                } catch (err) { toast(err.message, 'error'); }
            });
            $('btn-vl-apply-all')?.addEventListener('click', () => {
                const mainId = $('vl-mainlog')?.value;
                if (!mainId) return toast(isEn ? 'Pick a Main Log Channel first!' : 'Sélectionnez d\'abord un Salon Logs Principal !', 'error');
                body.querySelectorAll('[data-advlog]').forEach(sel => { sel.value = mainId; });
                emitVL();
                toast('⚡ Les 6 flux ont été routés vers le salon principal ! Cliquez Enregistrer.');
            });
            const statsCard = document.createElement('div');
            statsCard.className = 'card';
            statsCard.style.marginTop = '18px';
            statsCard.innerHTML = `
                <div class="card-header" style="flex-wrap:wrap;gap:10px">
                    <div>
                        <h3 class="card-title">📊 ${isEn ? 'Auto-Updating Server Voice Stats (/stats)' : 'Compteurs Vocaux Automatiques (/stats)'}</h3>
                        <div class="muted small">${isEn ? 'Displays live Member, Human & Boost counters pinned at the top of your Discord server.' : 'Affiche en haut de votre serveur Discord les compteurs vocaux en direct (Membres, Humains, Boosts).'}</div>
                    </div>
                    <div style="display:flex;gap:8px;flex-wrap:wrap">
                        <button type="button" class="btn btn-primary btn-sm" id="btn-vl-stats-setup">📊 ${isEn ? 'Deploy Voice Counters' : 'Déployer les Compteurs'}</button>
                        <button type="button" class="btn btn-danger btn-sm" id="btn-vl-stats-off">🗑️ ${isEn ? 'Disable' : 'Désactiver'}</button>
                    </div>
                </div>
            `;
            body.appendChild(statsCard);
            $('btn-vl-stats-setup')?.addEventListener('click', async () => {
                try {
                    await API.saveGuildSection(activeGuildId, 'actions', { action: 'server_stats_setup' });
                    toast('📊 Déploiement des compteurs vocaux lancé sur Discord !');
                } catch (err) { toast(err.message, 'error'); }
            });
            $('btn-vl-stats-off')?.addEventListener('click', async () => {
                try {
                    await API.saveGuildSection(activeGuildId, 'actions', { action: 'server_stats_disable' });
                    toast('🗑️ Compteurs vocaux désactivés sur Discord.');
                } catch (err) { toast(err.message, 'error'); }
            });

            $('btn-vl-test-log')?.addEventListener('click', async () => {
                try {
                    await API.saveGuildSection(activeGuildId, 'actions', { action: 'test_log' });
                    toast('🧪 Message test envoyé dans votre salon de logs !');
                } catch (err) { toast(err.message, 'error'); }
            });
            body.querySelectorAll('[data-lf-cat]').forEach(btn => {
                btn.addEventListener('click', () => {
                    logFeedFilter = btn.getAttribute('data-lf-cat');
                    body.querySelectorAll('[data-lf-cat]').forEach(b => b.classList.toggle('active', b === btn));
                    if ($('vl-live-feed')) $('vl-live-feed').innerHTML = renderLogFeedRows();
                });
            });
            body.querySelectorAll('select, [data-advlog-en]').forEach(s => s.addEventListener('change', emitVL));
            return;
        }

        // ------------------------------------------
        // TAB 6: WELCOME, LEAVE & AUTO-ROLES STUDIO V3 (COMPACT)
        // ------------------------------------------
        if (activeTab === 'welcome') {
            const w = { ...(d.welcome || {}) };
            const arMem = new Set(c.autoroles?.members || []);
            const arBot = new Set(c.autoroles?.bots || []);
            let previewMode = window._sgWelMode || 'welcome'; // 'welcome' | 'leave'
            let welSubTab = window._sgWelSubTab || 'design'; // 'general' | 'design' | 'roles'
            let bgCatFilter = window._sgBgCat || 'all';
            let simIsBot = false;
            let selTheme = w.cardTheme || 'aurora';
            let selLeaveTheme = w.leaveCardTheme || 'crimson';
            let selCardStyle = w.cardStyle || 'classic';

            const CARD_GRADIENTS = {
                aurora: 'linear-gradient(135deg,#0F2027,#203A43,#2C5364)',
                crimson: 'linear-gradient(135deg,#2A0812,#7B1E2B,#181028)',
                cyber: 'linear-gradient(135deg,#0F172A,#312E81,#1E3A8A)',
                sunset: 'linear-gradient(135deg,#2D142C,#801336,#C72C41)',
                emerald: 'linear-gradient(135deg,#06281E,#0F5132,#134E4A)',
                midnight: 'linear-gradient(135deg,#0B0D14,#161B2E,#0F172A)',
                obsidian: 'linear-gradient(135deg,#070709,#141418,#0A0A0D)',
                royal: 'linear-gradient(135deg,#0E061B,#27114A,#170B2A)',
                gold: 'linear-gradient(135deg,#140F05,#332409,#110D06)',
                ocean: 'linear-gradient(135deg,#041320,#0A314F,#0B4B6B)'
            };

            const BG_GALLERY = [
                { cat: 'cyber',  name: 'Cyber Tokyo',     url: 'https://images.unsplash.com/photo-1519608487953-e999c86e7455?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'cyber',  name: 'Tokyo Pluie',     url: 'https://images.unsplash.com/photo-1540959733332-eab4deabeeaf?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'cyber',  name: 'Néon Rouge',      url: 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'cyber',  name: 'Ville de Nuit',   url: 'https://images.unsplash.com/photo-1477959858617-67f85cf4f1df?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'cyber',  name: 'Néon Bleu',       url: 'https://images.unsplash.com/photo-1557682250-33bd709cbe85?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'cyber',  name: 'Cyber Rue',       url: 'https://images.unsplash.com/photo-1508057198894-247b23fe5ade?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'gaming', name: 'Sport Car',       url: 'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'gaming', name: 'Supercar Noir',   url: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'gaming', name: 'Setup RGB',       url: 'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'gaming', name: 'Esports Arena',   url: 'https://images.unsplash.com/photo-1511512578047-dfb367046420?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'gaming', name: 'JDM Drift',       url: 'https://images.unsplash.com/photo-1552519507-da3b142c6e3d?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'gaming', name: 'Moto Nuit',       url: 'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'space',  name: 'Nébuleuse',       url: 'https://images.unsplash.com/photo-1462331940025-496dfbfc7564?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'space',  name: 'Aurore Boréale',  url: 'https://images.unsplash.com/photo-1483347756197-71ef80e95f73?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'space',  name: 'Galaxie Violet',  url: 'https://images.unsplash.com/photo-1534796636912-3b95b3ab5986?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'space',  name: 'Voie Lactée',     url: 'https://images.unsplash.com/photo-1419242902214-272b3f66ee7a?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'space',  name: 'Éclipse Lunaire', url: 'https://images.unsplash.com/photo-1509773896068-7fd415d91e2e?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'nature', name: 'Montagnes',       url: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'nature', name: 'Sunset Or',       url: 'https://images.unsplash.com/photo-1495616811223-4d98c6e9c869?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'nature', name: 'Forêt Brume',     url: 'https://images.unsplash.com/photo-1511497584788-876760111969?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'nature', name: 'Neige & Sommet',  url: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'nature', name: 'Océan Sombre',    url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'nature', name: 'Château Brume',   url: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'art',    name: 'Abstrait 3D',     url: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'art',    name: 'Vagues Fluides',  url: 'https://images.unsplash.com/photo-1579546929518-9e396f3cc809?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'art',    name: 'Cristal Sombre',  url: 'https://images.unsplash.com/photo-1550684848-fac1c5b4e853?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'art',    name: 'Or Liquide',      url: 'https://images.unsplash.com/photo-1579783902614-a3fb3927b6a5?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'art',    name: 'Obsidian Luxe',   url: 'https://images.unsplash.com/photo-1557672172-298e090bd0f1?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'space',  name: 'Cosmos Royal',    url: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=1024&q=80' },
                { cat: 'nature', name: 'Océan Abyssal',   url: 'https://images.unsplash.com/photo-1518837695005-2083093ee35b?auto=format&fit=crop&w=1024&q=80' }
            ];

            const CARD_STYLES = [
                { id: 'classic', ico: '🎯', lbl: 'Classique' },
                { id: 'glass',   ico: '💎', lbl: 'Glass Split' },
                { id: 'neon',    ico: '⚡', lbl: 'Cyber Néon' },
                { id: 'gold',    ico: '👑', lbl: 'Gold Luxury' },
                { id: 'minimal', ico: '🌌', lbl: 'Minimal' },
                { id: 'esports', ico: '🔥', lbl: 'Esports' }
            ];

            const welChName = (r.textChannels || []).find(ch => ch.id === w.channelId)?.name;
            const lveChName = (r.textChannels || []).find(ch => ch.id === w.leaveChannelId)?.name;
            const safeRoles = (r.roles || []).filter(role => !role.dangerous);

            const renderBgGallery = () => {
                const curBg = previewMode === 'leave' ? ($('w-lcard-bg')?.value ?? w.leaveCardBackgroundUrl ?? '') : ($('w-card-bg')?.value ?? w.cardBackgroundUrl ?? '');
                const filtered = bgCatFilter === 'all' ? BG_GALLERY : BG_GALLERY.filter(b => b.cat === bgCatFilter);
                return filtered.map(bg => `
                    <button type="button" class="wbg-thumb ${curBg === bg.url ? 'active' : ''}" style="background-image:url('${bg.url}')" data-bg-pick="${bg.url}" title="${bg.name}">
                        <span>${bg.name}</span>
                    </button>
                `).join('');
            };

            body.innerHTML = `
                <!-- COMPACT TOP STUDIO TOOLBAR -->
                <div class="tk-toolbar">
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                        <div class="pill-group">
                            <button type="button" class="pill ${previewMode === 'welcome' ? 'active' : ''}" id="w-mode-welcome">📥 ${isEn ? 'Welcome' : 'Bienvenue'}</button>
                            <button type="button" class="pill ${previewMode === 'leave' ? 'active' : ''}" id="w-mode-leave">🚪 ${isEn ? 'Goodbye' : 'Départ'}</button>
                        </div>
                        <span class="badge ${w.channelId ? 'badge-success' : 'badge-warning'}">📥 ${welChName ? '#' + esc(welChName) : 'Non défini'}</span>
                        <span class="badge ${w.leaveChannelId ? 'badge-info' : 'badge-warning'}">🚪 ${lveChName ? '#' + esc(lveChName) : 'OFF'}</span>
                        <span class="badge badge-info">🏷️ ${arMem.size}H / ${arBot.size}B</span>
                    </div>
                    <button class="btn btn-primary btn-sm" id="btn-test-welcome">🚀 ${isEn ? 'Send Live Test on Discord' : 'Tester sur Discord'}</button>
                </div>

                <div class="tk-studio-grid">
                    <!-- LEFT: COMPACT 3-TAB STUDIO EDITOR -->
                    <div class="card">
                        <div class="tk-seg-tabs">
                            <button type="button" class="tk-seg-btn ${welSubTab === 'design' ? 'active' : ''}" data-wel-sub="design">🎨 ${isEn ? 'Styles & Backgrounds' : 'Styles & Fonds'}</button>
                            <button type="button" class="tk-seg-btn ${welSubTab === 'general' ? 'active' : ''}" data-wel-sub="general">⚙️ ${isEn ? 'Message & Channel' : 'Message & Salon'}</button>
                            <button type="button" class="tk-seg-btn ${welSubTab === 'roles' ? 'active' : ''}" data-wel-sub="roles">🏷️ ${isEn ? 'Auto-Roles & Menu' : 'Auto-Rôles & Menu'}</button>
                        </div>

                        <!-- SUB-TAB: STYLES & HD BACKGROUNDS -->
                        <div data-wel-pane="design" style="${welSubTab === 'design' ? '' : 'display:none'}">
                            <div class="form-group">
                                <label class="form-label">✨ ${isEn ? '6 Card Visual Styles' : '6 Styles de Carte Visuels'}</label>
                                <div class="wstyle-grid">
                                    ${CARD_STYLES.map(st => `
                                        <button type="button" class="wstyle-btn ${selCardStyle === st.id ? 'active' : ''}" data-card-style="${st.id}">
                                            ${st.ico} ${st.lbl}
                                        </button>
                                    `).join('')}
                                </div>
                            </div>

                            <div class="form-group">
                                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:7px">
                                    <label class="form-label" style="margin:0">🖼️ ${isEn ? 'HD Wallpapers (26+)' : 'Galerie Fonds HD (26+)'}</label>
                                    <div style="display:flex;gap:4px;flex-wrap:wrap">
                                        ${[
                                            ['all', '🌐 Tous'],
                                            ['cyber', '🌃 Cyber'],
                                            ['gaming', '🏎️ Auto/Game'],
                                            ['space', '🌌 Espace'],
                                            ['nature', '🏔️ Nature'],
                                            ['art', '🎨 3D']
                                        ].map(([k, l]) => `<button type="button" class="pill ${bgCatFilter === k ? 'active' : ''}" data-bg-cat="${k}" style="padding:2px 7px;font-size:0.66rem">${l}</button>`).join('')}
                                    </div>
                                </div>
                                <div class="wbg-gallery-compact" id="w-bg-gallery">${renderBgGallery()}</div>
                                <input type="url" id="w-card-bg" class="input ${previewMode === 'leave' ? 'hidden' : ''}" value="${esc(w.cardBackgroundUrl || '')}" placeholder="https://... (URL image custom Bienvenue)">
                                <input type="url" id="w-lcard-bg" class="input ${previewMode === 'leave' ? '' : 'hidden'}" value="${esc(w.leaveCardBackgroundUrl || '')}" placeholder="https://... (URL image custom Départ)">
                            </div>

                            <div style="display:grid;grid-template-columns:1fr 1fr 1.2fr;gap:10px;align-items:end;margin-bottom:12px">
                                <div class="form-group" style="margin:0">
                                    <label class="form-label">⭕ Anneau</label>
                                    <input type="color" id="w-card-accent" class="${previewMode === 'leave' ? 'hidden' : ''}" value="${esc(w.cardAccent || '#FFFFFF')}" style="width:100%;height:36px;border:none;background:none;cursor:pointer">
                                    <input type="color" id="w-lcard-accent" class="${previewMode === 'leave' ? '' : 'hidden'}" value="${esc(w.leaveCardAccent || '#ED4245')}" style="width:100%;height:36px;border:none;background:none;cursor:pointer">
                                </div>
                                <div class="form-group" style="margin:0">
                                    <label class="form-label">🔤 Titre</label>
                                    <input type="color" id="w-card-title-color" value="${esc(w.cardTitleColor || '#FFFFFF')}" style="width:100%;height:36px;border:none;background:none;cursor:pointer">
                                </div>
                                <div class="form-group" style="margin:0">
                                    <label class="form-label">🌑 Opacité (<span id="w-ov-val">${w.cardOverlay ?? 42}</span>%)</label>
                                    <input type="range" id="w-card-ov" min="0" max="80" value="${w.cardOverlay ?? 42}" style="width:100%">
                                </div>
                            </div>

                            <div class="form-group" style="margin-bottom:0">
                                <label class="form-label">🎨 ${isEn ? 'Fallback Gradient (if no image)' : 'Dégradé de secours (sans image)'}</label>
                                <div style="display:grid;grid-template-columns:repeat(6,1fr);gap:6px">
                                    ${Object.entries(CARD_GRADIENTS).map(([k, bg]) => `
                                        <button type="button" class="banner-chip ${(previewMode === 'leave' ? selLeaveTheme : selTheme) === k ? 'active' : ''}" style="background:${bg};height:24px;border-radius:7px" data-w-theme="${k}" title="${k}"></button>
                                    `).join('')}
                                </div>
                            </div>
                        </div>

                        <!-- SUB-TAB: MESSAGE & CHANNEL -->
                        <div data-wel-pane="general" style="${welSubTab === 'general' ? '' : 'display:none'}">
                            <div id="w-panel-welcome" class="${previewMode === 'leave' ? 'hidden' : ''}">
                                <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px">
                                    <label class="toggle-row" style="margin:0">
                                        <span style="font-weight:700;font-size:0.82rem">✅ Bienvenue</span>
                                        <input type="checkbox" id="w-enabled" ${w.enabled !== false ? 'checked' : ''}>
                                    </label>
                                    <label class="toggle-row" style="margin:0">
                                        <span style="font-weight:700;font-size:0.82rem">🖼️ Carte PNG</span>
                                        <input type="checkbox" id="w-card-enabled" ${w.cardEnabled !== false ? 'checked' : ''}>
                                    </label>
                                </div>
                                <div class="form-group">
                                    <label class="form-label">📥 ${isEn ? 'Welcome Channel' : 'Salon de Bienvenue'}</label>
                                    <select id="w-chan" class="select">${channelOptions(r.textChannels, w.channelId)}</select>
                                </div>
                                <div class="form-group">
                                    <label class="form-label">💬 ${isEn ? 'Message above card' : 'Message au-dessus'} <span class="muted small">({user}, {server}, {count}, {type})</span></label>
                                    <input type="text" id="w-msg" class="input" value="${esc(w.message || 'Bienvenue {user} sur **{server}** !')}">
                                    <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:6px">
                                        <button type="button" class="pill" style="padding:2px 8px;font-size:0.7rem" data-w-tpl="Bienvenue {user} sur **{server}** ! Tu es notre membre **#{count}** 🎉">✨ Classique</button>
                                        <button type="button" class="pill" style="padding:2px 8px;font-size:0.7rem" data-w-tpl="🎮 {user} vient de rejoindre l'arène **{server}** ! (#{count})">🎮 Gaming</button>
                                        <button type="button" class="pill" style="padding:2px 8px;font-size:0.7rem" data-w-tpl="🛡️ Bienvenue {user} ({type}) sur **{server}** — bon séjour parmi nos **{count}** membres !">🛡️ Pro</button>
                                    </div>
                                </div>
                                <div class="two-col" style="gap:10px;margin-bottom:0">
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">🏷️ Titre Carte</label>
                                        <input type="text" id="w-card-title" class="input" maxlength="28" value="${esc(w.cardTitle || 'BIENVENUE')}">
                                    </div>
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">✨ Sous-titre</label>
                                        <input type="text" id="w-card-sub" class="input" maxlength="50" value="${esc(w.cardSubtitle ?? 'Membre #{count}')}">
                                    </div>
                                </div>
                            </div>

                            <div id="w-panel-leave" class="${previewMode === 'leave' ? '' : 'hidden'}">
                                <label class="toggle-row" style="margin-bottom:12px">
                                    <span style="font-weight:700;font-size:0.84rem">🖼️ ${isEn ? 'Goodbye Banner Card (PNG)' : 'Carte Graphique de Départ (PNG)'}</span>
                                    <input type="checkbox" id="w-lcard-enabled" ${w.leaveCardEnabled !== false ? 'checked' : ''}>
                                </label>
                                <div class="form-group">
                                    <label class="form-label">🚪 ${isEn ? 'Leave Channel' : 'Salon des Départs'}</label>
                                    <select id="w-lchan" class="select">${channelOptions(r.textChannels, w.leaveChannelId)}</select>
                                </div>
                                <div class="form-group">
                                    <label class="form-label">👋 ${isEn ? 'Leave Message' : 'Message de Départ'}</label>
                                    <input type="text" id="w-lmsg" class="input" value="${esc(w.leaveMessage || 'Au revoir **{username}**, bonne continuation !')}">
                                    <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:6px">
                                        <button type="button" class="pill" style="padding:2px 8px;font-size:0.7rem" data-wl-tpl="Au revoir **{username}**, bonne continuation ! 👋">✨ Classique</button>
                                        <button type="button" class="pill" style="padding:2px 8px;font-size:0.7rem" data-wl-tpl="🚪 **{username}** ({type}) a quitté **{server}**. Nous sommes maintenant **{count}** membres.">📊 Stats</button>
                                    </div>
                                </div>
                                <div class="two-col" style="gap:10px;margin-bottom:0">
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">🏷️ Titre Carte</label>
                                        <input type="text" id="w-lcard-title" class="input" maxlength="28" value="${esc(w.leaveCardTitle || 'AU REVOIR')}">
                                    </div>
                                    <div class="form-group" style="margin:0">
                                        <label class="form-label">✨ Sous-titre</label>
                                        <input type="text" id="w-lcard-sub" class="input" maxlength="50" value="${esc(w.leaveCardSubtitle ?? '{server}')}">
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- SUB-TAB: AUTO-ROLES & ROLE MENU -->
                        <div data-wel-pane="roles" style="${welSubTab === 'roles' ? '' : 'display:none'}">
                            <div class="form-group">
                                <label class="form-label">👤 ${isEn ? 'Auto-Roles for Humans' : 'Auto-Rôles attribués aux Humains'}</label>
                                <div class="tag-list" style="max-height:110px;overflow-y:auto">
                                    ${safeRoles.map(role => {
                                        const dot = role.color && role.color !== '#000000' ? role.color : '#99AAB5';
                                        return `<button type="button" class="pill ${arMem.has(role.id) ? 'active' : ''}" data-ar-mem="${esc(role.id)}" style="display:inline-flex;align-items:center;gap:5px;padding:3px 9px;font-size:0.74rem"><span class="vdiscord-role-dot" style="background:${esc(dot)}"></span>@${esc(role.name)}</button>`;
                                    }).join('')}
                                </div>
                            </div>
                            <div class="form-group">
                                <label class="form-label">🤖 ${isEn ? 'Auto-Roles for Bots' : 'Auto-Rôles attribués aux Bots'}</label>
                                <div class="tag-list" style="max-height:90px;overflow-y:auto">
                                    ${safeRoles.map(role => {
                                        const dot = role.color && role.color !== '#000000' ? role.color : '#99AAB5';
                                        return `<button type="button" class="pill ${arBot.has(role.id) ? 'active' : ''}" data-ar-bot="${esc(role.id)}" style="display:inline-flex;align-items:center;gap:5px;padding:3px 9px;font-size:0.74rem"><span class="vdiscord-role-dot" style="background:${esc(dot)}"></span>@${esc(role.name)}</button>`;
                                    }).join('')}
                                </div>
                            </div>
                            <div style="border-top:1px solid rgba(255,255,255,0.07);padding-top:12px">
                                <div style="font-weight:800;font-size:0.84rem;margin-bottom:8px">🎭 ${isEn ? 'Role Menu Builder (Max 5 Buttons)' : 'Menu de Rôles Interactif (Max 5 Boutons)'}</div>
                                <div class="two-col" style="gap:8px;margin-bottom:8px">
                                    <select id="rm-chan" class="select">${channelOptions(r.textChannels, '')}</select>
                                    <input type="text" id="rm-title" class="input" maxlength="100" value="🎭 ${isEn ? 'Choose your Roles' : 'Choisissez vos Rôles'}">
                                </div>
                                <div class="tag-list" style="max-height:86px;overflow-y:auto;margin-bottom:10px">
                                    ${safeRoles.slice(0, 24).map(role => {
                                        const dot = role.color && role.color !== '#000000' ? role.color : '#99AAB5';
                                        return `<button type="button" class="pill" data-rm-role="${esc(role.id)}" style="display:inline-flex;align-items:center;gap:5px;padding:3px 9px;font-size:0.74rem"><span class="vdiscord-role-dot" style="background:${esc(dot)}"></span>@${esc(role.name)}</button>`;
                                    }).join('')}
                                </div>
                                <button class="btn btn-primary btn-sm" id="btn-rm-deploy" style="width:100%">🚀 ${isEn ? 'Publish Role Menu to Discord' : 'Publier le Menu de Rôles sur Discord'}</button>
                            </div>
                        </div>
                    </div>

                    <!-- RIGHT: STICKY REALISTIC DISCORD PREVIEW -->
                    <div class="card tk-preview-sticky">
                        <div class="card-header" style="flex-wrap:wrap;gap:8px">
                            <div>
                                <h3 class="card-title">👁️ ${isEn ? 'Live Discord Card Preview' : 'Aperçu Discord en Direct'}</h3>
                                <div class="muted small">${isEn ? 'Updates live with your selected style & wallpaper.' : 'Se met à jour en direct selon votre style et fond HD.'}</div>
                            </div>
                            <div class="pill-group">
                                <button type="button" class="pill active" id="w-sim-human" style="padding:3px 9px;font-size:0.72rem">👤 Humain</button>
                                <button type="button" class="pill" id="w-sim-bot" style="padding:3px 9px;font-size:0.72rem">🤖 Bot</button>
                            </div>
                        </div>
                        <div class="dc-window">
                            <div class="dc-window-bar">
                                <span># ${esc(welChName || 'joins-leaves')}</span>
                                <span style="font-size:0.7rem;color:#7bf2ac">🖼️ PNG 16:9 LIVE</span>
                            </div>
                            <div class="dc-window-body">
                                <div style="display:flex;gap:12px;align-items:flex-start">
                                    <img class="dc-bot-av-img" src="assets/logo.png" alt="ShieldGuard">
                                    <div style="flex:1;min-width:0">
                                        <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px">
                                            <span style="font-weight:700;color:#F2F3F5;font-size:0.9rem">ShieldGuard</span>
                                            <span class="discord-bot-tag">APP</span>
                                            <span style="color:#949BA4;font-size:0.7rem">${isEn ? 'Today at' : 'Aujourd\'hui à'} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                        </div>
                                        <div id="w-preview-msg" style="margin-bottom:8px;font-size:0.88rem;color:#DBDEE1;line-height:1.4"></div>
                                        <div class="wcard-preview style-${esc(selCardStyle)}" id="w-card-preview">
                                            <div class="wcard-overlay" id="w-card-ov-layer"></div>
                                            <div class="wcard-inner">
                                                <div class="wcard-av-wrap">
                                                    <img class="wcard-av" id="w-card-av" src="${esc(session.user.avatar)}" alt="">
                                                    <span class="wcard-online-dot"></span>
                                                </div>
                                                <div>
                                                    <div class="wcard-title" id="w-card-title-prev">BIENVENUE</div>
                                                    <div class="wcard-user" id="w-card-user-prev">${esc((session.user.globalName || session.user.username).toUpperCase())}</div>
                                                    <div class="wcard-sub" id="w-card-sub-prev"></div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            `;

            const repVars = (str) => String(str || '')
                .replace(/{user}/g, simIsBot ? '@ShieldBot' : `@${session.user.globalName}`)
                .replace(/{username}/g, simIsBot ? 'ShieldBot' : session.user.username)
                .replace(/{server}/g, d.guild.name)
                .replace(/{count}/g, String(d.guild.memberCount))
                .replace(/{type}/g, simIsBot ? '🤖 Bot' : '👤 Membre');

            const formatDiscordMd = (str) => esc(str)
                .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
                .replace(/(@[\w.-]+)/g, '<span class="dc-mention">$1</span>');

            const updateWelcomePreview = () => {
                const isLeave = previewMode === 'leave';
                const rawMsg = isLeave ? $('w-lmsg').value : $('w-msg').value;
                const title = isLeave ? $('w-lcard-title').value : $('w-card-title').value;
                const sub = isLeave ? $('w-lcard-sub').value : $('w-card-sub').value;
                const bgUrl = (isLeave ? $('w-lcard-bg').value : $('w-card-bg').value).trim();
                const theme = isLeave ? selLeaveTheme : selTheme;
                const accent = isLeave ? $('w-lcard-accent').value : $('w-card-accent').value;
                const titleColor = $('w-card-title-color')?.value || '#FFFFFF';
                const ov = Number($('w-card-ov').value || 42);
                $('w-ov-val').textContent = String(ov);

                $('w-preview-msg').innerHTML = formatDiscordMd(repVars(rawMsg || 'Bienvenue {user} sur **{server}** !'));
                const cardEl = $('w-card-preview');
                cardEl.className = `wcard-preview style-${selCardStyle}`;
                cardEl.style.backgroundImage = bgUrl && /^https?:\/\//i.test(bgUrl)
                    ? `url("${bgUrl.replace(/"/g, '')}")`
                    : (CARD_GRADIENTS[theme] || CARD_GRADIENTS.aurora);
                cardEl.style.boxShadow = selCardStyle === 'neon'
                    ? `inset 0 0 0 3px ${accent}, 0 0 26px ${accent}66`
                    : (selCardStyle === 'glass' ? 'inset 0 0 0 1px rgba(255,255,255,0.22), 0 14px 36px rgba(0,0,0,0.55)' : '0 14px 36px rgba(0,0,0,0.55)');
                $('w-card-ov-layer').style.background = `linear-gradient(180deg, rgba(8,10,16,${(ov * 0.0055).toFixed(2)}), rgba(8,10,16,${Math.min(0.88, ov * 0.01 + 0.2).toFixed(2)}))`;
                $('w-card-av').src = simIsBot ? 'assets/logo.png' : session.user.avatar;
                $('w-card-av').style.borderColor = selCardStyle === 'gold' ? '#F5C443' : accent;
                $('w-card-title-prev').style.color = selCardStyle === 'gold' ? '#FDE047' : titleColor;
                $('w-card-title-prev').textContent = repVars(title || (isLeave ? 'AU REVOIR' : (simIsBot ? 'NOUVEAU BOT' : 'BIENVENUE'))).toUpperCase();
                $('w-card-user-prev').textContent = (simIsBot ? 'SHIELDBOT' : (session.user.globalName || session.user.username)).toUpperCase();
                $('w-card-sub-prev').textContent = repVars(sub);
            };
            updateWelcomePreview();

            const buildWelcomePayload = () => ({
                enabled: $('w-enabled').checked,
                cardEnabled: $('w-card-enabled').checked,
                channelId: $('w-chan').value || null,
                message: $('w-msg').value,
                cardTitle: $('w-card-title').value,
                cardSubtitle: $('w-card-sub').value,
                cardBackgroundUrl: $('w-card-bg').value.trim(),
                cardTheme: selTheme,
                cardAccent: $('w-card-accent').value,
                cardTitleColor: $('w-card-title-color')?.value || '#FFFFFF',
                cardStyle: selCardStyle,
                cardOverlay: Number($('w-card-ov').value || 42),
                leaveEnabled: Boolean($('w-lchan').value),
                leaveCardEnabled: $('w-lcard-enabled').checked,
                leaveChannelId: $('w-lchan').value || null,
                leaveMessage: $('w-lmsg').value,
                leaveCardTitle: $('w-lcard-title').value,
                leaveCardSubtitle: $('w-lcard-sub').value,
                leaveCardBackgroundUrl: $('w-lcard-bg').value.trim(),
                leaveCardTheme: selLeaveTheme,
                leaveCardAccent: $('w-lcard-accent').value,
                autoroles: { members: Array.from(arMem), bots: Array.from(arBot) }
            });

            const emitWelcome = () => {
                updateWelcomePreview();
                showSaveBar('welcome', buildWelcomePayload());
            };

            const bindBgPickers = () => {
                body.querySelectorAll('[data-bg-pick]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const url = btn.getAttribute('data-bg-pick');
                        if (previewMode === 'leave') $('w-lcard-bg').value = url;
                        else $('w-card-bg').value = url;
                        body.querySelectorAll('[data-bg-pick]').forEach(b => b.classList.toggle('active', b === btn));
                        emitWelcome();
                    });
                });
            };
            bindBgPickers();

            body.querySelectorAll('[data-wel-sub]').forEach(btn => {
                btn.addEventListener('click', () => {
                    welSubTab = btn.getAttribute('data-wel-sub');
                    window._sgWelSubTab = welSubTab;
                    body.querySelectorAll('[data-wel-sub]').forEach(b => b.classList.toggle('active', b === btn));
                    body.querySelectorAll('[data-wel-pane]').forEach(p => {
                        p.style.display = p.getAttribute('data-wel-pane') === welSubTab ? '' : 'none';
                    });
                });
            });

            body.querySelectorAll('[data-bg-cat]').forEach(btn => {
                btn.addEventListener('click', () => {
                    bgCatFilter = btn.getAttribute('data-bg-cat');
                    window._sgBgCat = bgCatFilter;
                    body.querySelectorAll('[data-bg-cat]').forEach(b => b.classList.toggle('active', b === btn));
                    const gEl = $('w-bg-gallery');
                    if (gEl) { gEl.innerHTML = renderBgGallery(); bindBgPickers(); }
                });
            });

            $('w-sim-human')?.addEventListener('click', () => {
                simIsBot = false;
                $('w-sim-human').classList.add('active');
                $('w-sim-bot').classList.remove('active');
                updateWelcomePreview();
            });
            $('w-sim-bot')?.addEventListener('click', () => {
                simIsBot = true;
                $('w-sim-bot').classList.add('active');
                $('w-sim-human').classList.remove('active');
                updateWelcomePreview();
            });

            const syncModeVisibility = () => {
                const isLeave = previewMode === 'leave';
                $('w-mode-welcome')?.classList.toggle('active', !isLeave);
                $('w-mode-leave')?.classList.toggle('active', isLeave);
                $('w-panel-welcome')?.classList.toggle('hidden', isLeave);
                $('w-panel-leave')?.classList.toggle('hidden', !isLeave);
                $('w-card-bg')?.classList.toggle('hidden', isLeave);
                $('w-lcard-bg')?.classList.toggle('hidden', !isLeave);
                $('w-card-accent')?.classList.toggle('hidden', isLeave);
                $('w-lcard-accent')?.classList.toggle('hidden', !isLeave);
                const gEl = $('w-bg-gallery');
                if (gEl) { gEl.innerHTML = renderBgGallery(); bindBgPickers(); }
                updateWelcomePreview();
            };

            $('w-mode-welcome')?.addEventListener('click', () => { previewMode = 'welcome'; window._sgWelMode = 'welcome'; syncModeVisibility(); });
            $('w-mode-leave')?.addEventListener('click', () => { previewMode = 'leave'; window._sgWelMode = 'leave'; syncModeVisibility(); });

            $('btn-test-welcome')?.addEventListener('click', async () => {
                const isLeave = previewMode === 'leave';
                const chId = isLeave ? ($('w-lchan').value || $('w-chan').value) : $('w-chan').value;
                if (!chId) return toast(isEn ? 'Select a target channel first!' : 'Sélectionnez d\'abord un salon cible !', 'error');
                try {
                    await API.saveGuildSection(activeGuildId, 'welcome', buildWelcomePayload());
                    hideSaveBar();
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', {
                        action: isLeave ? 'test_leave' : 'test_welcome',
                        channelId: chId,
                        username: session.user.globalName || session.user.username,
                        avatarUrl: session.user.avatar
                    });
                    toast(isEn ? '🚀 Live test card sent to Discord!' : '🚀 Carte de test envoyée en direct sur Discord !');
                } catch (err) { toast(err.message, 'error'); }
            });

            body.querySelectorAll('[data-w-tpl]').forEach(btn => {
                btn.addEventListener('click', () => { if ($('w-msg')) $('w-msg').value = btn.getAttribute('data-w-tpl'); emitWelcome(); });
            });
            body.querySelectorAll('[data-wl-tpl]').forEach(btn => {
                btn.addEventListener('click', () => { if ($('w-lmsg')) $('w-lmsg').value = btn.getAttribute('data-wl-tpl'); emitWelcome(); });
            });
            body.querySelectorAll('[data-card-style]').forEach(btn => {
                btn.addEventListener('click', () => {
                    selCardStyle = btn.getAttribute('data-card-style');
                    body.querySelectorAll('[data-card-style]').forEach(b => b.classList.toggle('active', b === btn));
                    emitWelcome();
                });
            });
            body.querySelectorAll('[data-w-theme]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const k = btn.getAttribute('data-w-theme');
                    if (previewMode === 'leave') selLeaveTheme = k;
                    else selTheme = k;
                    body.querySelectorAll('[data-w-theme]').forEach(b => b.classList.toggle('active', b === btn));
                    emitWelcome();
                });
            });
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
            body.querySelectorAll('[data-ar-bot]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const rid = btn.getAttribute('data-ar-bot');
                    if (arBot.has(rid)) { arBot.delete(rid); btn.classList.remove('active'); }
                    else { arBot.add(rid); btn.classList.add('active'); }
                    emitWelcome();
                });
            });
            const rmSelected = new Set();
            body.querySelectorAll('[data-rm-role]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const rid = btn.getAttribute('data-rm-role');
                    if (rmSelected.has(rid)) { rmSelected.delete(rid); btn.classList.remove('active'); }
                    else if (rmSelected.size < 5) { rmSelected.add(rid); btn.classList.add('active'); }
                    else toast(isEn ? 'Max 5 roles per menu.' : 'Maximum 5 rôles par menu.', 'error');
                });
            });
            $('btn-rm-deploy')?.addEventListener('click', async () => {
                const channelId = $('rm-chan')?.value;
                const title = $('rm-title')?.value.trim();
                if (!channelId) return toast(isEn ? 'Choose a channel.' : 'Choisissez un salon.', 'error');
                if (rmSelected.size === 0) return toast(isEn ? 'Select at least 1 role.' : 'Sélectionnez au moins 1 rôle.', 'error');
                try {
                    await API.saveGuildSection(activeGuildId, 'actions', { action: 'deploy_role_menu', channelId, title, roleIds: Array.from(rmSelected) });
                    toast(isEn ? '🎭 Role Menu published to Discord!' : '🎭 Menu de Rôles publié en direct sur Discord !');
                } catch (err) { toast(err.message, 'error'); }
            });
            body.querySelectorAll('[data-gw-end]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const giveawayId = btn.getAttribute('data-gw-end');
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'giveaway_end', giveawayId });
                        toast(`⏹️ Giveaway ${giveawayId} terminé sur Discord !`);
                        renderDashTabBody();
                    } catch (err) { toast(err.message, 'error'); }
                });
            });
            body.querySelectorAll('[data-gw-reroll]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const giveawayId = btn.getAttribute('data-gw-reroll');
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'giveaway_reroll', giveawayId });
                        toast(`🎲 Nouveau gagnant tiré pour ${giveawayId} !`);
                        renderDashTabBody();
                    } catch (err) { toast(err.message, 'error'); }
                });
            });
            return;
        }

        // ------------------------------------------
        // TAB 7: COMMUNITY, AUTO-RESPONDER & QUARANTINE
        // ------------------------------------------
        if (activeTab === 'community') {
            const activeMods = [c.levelChannel, c.starboardChannel, c.birthdayChannel, c.suggestChannel].filter(Boolean).length;
            body.innerHTML = `
                <div class="tk-toolbar">
                    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                        <span class="badge ${c.levelsEnabled ? 'badge-success' : 'badge-danger'}">🏆 XP: ${c.levelsEnabled ? 'ON' : 'OFF'}</span>
                        <span class="badge badge-info">📡 ${activeMods}/4 ${isEn ? 'channels linked' : 'salons liés'}</span>
                        <span class="badge badge-info">🤖 ${(d.autoResponder || []).length}/50 Auto-Responder</span>
                    </div>
                    <button type="button" class="btn btn-primary btn-sm" id="btn-cm-jump-eco">💰 ${isEn ? 'Open Economy, Shop & AFK Voice' : 'Ouvrir Studio Économie & XP Vocal'}</button>
                </div>

                <div class="two-col">
                    <div class="card">
                        <div class="card-header">
                            <div>
                                <h3 class="card-title">🏆 ${isEn ? 'Community Channels & Engagement' : 'Modules Communautaires'}</h3>
                                <div class="muted small">${isEn ? 'Assign channels for Level-Ups, Starboard, Birthdays & Suggestions.' : 'Assignez les salons pour Niveaux, Starboard, Anniversaires et Suggestions.'}</div>
                            </div>
                        </div>
                        <label class="toggle-row" style="margin-bottom:14px">
                            <div>
                                <div class="toggle-title">🏆 ${isEn ? 'XP & Levels System' : 'Système de Niveaux XP'}</div>
                                <div class="toggle-desc">${isEn ? 'Text & Voice XP progression across the server' : 'Progression XP texte et vocal sur tout le serveur'}</div>
                            </div>
                            <input type="checkbox" id="cm-lvl" ${c.levelsEnabled ? 'checked' : ''}>
                        </label>
                        <div class="log-grid-6">
                            <div class="log-tile ${c.levelChannel ? 'configured' : ''}">
                                <div class="log-tile-head"><span>📈 Annonces Niveaux</span><span class="dot-live ${c.levelChannel ? 'on' : ''}"></span></div>
                                <select id="cm-lvl-ch" class="select" style="font-size:0.78rem;padding:6px 28px 6px 9px">${channelOptions(r.textChannels, c.levelChannel)}</select>
                            </div>
                            <div class="log-tile ${c.starboardChannel ? 'configured' : ''}">
                                <div class="log-tile-head"><span>⭐ Starboard</span><span class="dot-live ${c.starboardChannel ? 'on' : ''}"></span></div>
                                <select id="cm-star-ch" class="select" style="font-size:0.78rem;padding:6px 28px 6px 9px;margin-bottom:6px">${channelOptions(r.textChannels, c.starboardChannel)}</select>
                                <div style="display:flex;align-items:center;gap:6px">
                                    <span class="muted small" style="font-size:0.7rem">Seuil ⭐</span>
                                    <input type="number" id="cm-star-th" class="input" min="1" max="50" value="${c.starboardThreshold || 3}" style="width:64px;padding:3px 7px;font-size:0.76rem">
                                </div>
                            </div>
                            <div class="log-tile ${c.birthdayChannel ? 'configured' : ''}">
                                <div class="log-tile-head"><span>🎂 Anniversaires</span><span class="dot-live ${c.birthdayChannel ? 'on' : ''}"></span></div>
                                <select id="cm-bday-ch" class="select" style="font-size:0.78rem;padding:6px 28px 6px 9px">${channelOptions(r.textChannels, c.birthdayChannel)}</select>
                            </div>
                            <div class="log-tile ${c.suggestChannel ? 'configured' : ''}">
                                <div class="log-tile-head"><span>💡 Suggestions</span><span class="dot-live ${c.suggestChannel ? 'on' : ''}"></span></div>
                                <select id="cm-sug-ch" class="select" style="font-size:0.78rem;padding:6px 28px 6px 9px">${channelOptions(r.textChannels, c.suggestChannel)}</select>
                            </div>
                        </div>
                    </div>

                    <div class="card">
                        <div class="card-header">
                            <div>
                                <h3 class="card-title">🤖 Auto-Responder Studio</h3>
                                <div class="muted small">${isEn ? 'Reply automatically when members type specific keywords.' : 'Répond automatiquement dès qu\'un membre écrit un mot-clé.'}</div>
                            </div>
                            <span class="badge badge-info">${(d.autoResponder || []).length}/50</span>
                        </div>
                        <div class="item-list" style="margin-bottom:14px;max-height:220px;overflow-y:auto;padding-right:4px">
                            ${(d.autoResponder || []).length
                                ? d.autoResponder.map(tr => `
                                    <div class="item-row">
                                        <div>
                                            <span class="mono" style="color:var(--accent);font-weight:700">${esc(tr.trigger)}</span>
                                            <span class="badge badge-info" style="margin-left:6px;font-size:0.64rem">${esc(tr.mode)}</span>
                                            <div class="muted small" style="margin-top:3px">${esc(tr.response)}</div>
                                        </div>
                                        <button class="btn btn-danger btn-sm" data-rm-trig="${esc(tr.trigger)}">🗑️</button>
                                    </div>`).join('')
                                : `<p class="muted small">${isEn ? 'No auto-responder triggers yet.' : 'Aucun déclencheur configuré.'}</p>`}
                        </div>
                        <div style="padding-top:12px;border-top:1px solid rgba(255,255,255,0.07)">
                            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;align-items:center">
                                <span class="muted small">⚡ Exemples :</span>
                                <button type="button" class="pill" data-ar-tpl="!support|Besoin d'aide {user} ? Ouvre un ticket dans #support !" style="padding:2px 8px;font-size:0.7rem">!support</button>
                                <button type="button" class="pill" data-ar-tpl="!site|🌐 Panel Web de {server} : https://hiver-protect.github.io/ShieldGuard-wbsite" style="padding:2px 8px;font-size:0.7rem">!site</button>
                                <button type="button" class="pill" data-ar-tpl="!regles|📜 Merci de respecter les règles de {server}, {user} !" style="padding:2px 8px;font-size:0.7rem">!regles</button>
                            </div>
                            <div class="two-col" style="gap:8px;margin-bottom:8px">
                                <input type="text" id="ar-trig" class="input" placeholder="${isEn ? 'Keyword (e.g. !ip)' : 'Mot-clé (ex: !ip)'}">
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

                <!-- ROLE PANEL BUILDER (/rolepanel) -->
                <div class="card">
                    <div class="card-header">
                        <div>
                            <h3 class="card-title">🎭 ${isEn ? 'Interactive Self-Role Panel Studio (/rolepanel)' : 'Studio Panneau de Rôles Interactif (/rolepanel)'}</h3>
                            <div class="muted small">${isEn ? 'Deploy a button panel where members pick up to 5 roles in 1 click. Staff/Admin roles are auto-blocked.' : 'Déployez un panneau à boutons où les membres choisissent jusqu\'à 5 rôles en 1 clic (rôles staff bloqués auto).'}</div>
                        </div>
                        <span class="badge badge-info">MAX 5 RÔLES</span>
                    </div>
                    <div class="form-grid" style="grid-template-columns:1.3fr 1.2fr 90px;gap:10px;margin-bottom:10px">
                        <div class="form-group" style="margin:0"><label class="form-label">📢 Salon cible</label><select id="rp-ch" class="select">${channelOptions(r.textChannels, null, '#')}</select></div>
                        <div class="form-group" style="margin:0"><label class="form-label">🏷️ Titre du panneau</label><input type="text" id="rp-title" class="input" maxlength="100" value="Choisissez vos Rôles"></div>
                        <div class="form-group" style="margin:0"><label class="form-label">🎨 Couleur</label><input type="color" id="rp-color" value="#ED4245" style="width:100%;height:38px;border:none;background:none;cursor:pointer"></div>
                    </div>
                    <div class="form-group" style="margin-bottom:10px">
                        <label class="form-label">📝 Description</label>
                        <input type="text" id="rp-desc" class="input" maxlength="400" value="Cliquez sur un bouton ci-dessous pour obtenir ou retirer le rôle instantanément !" oninput="const t=document.getElementById('rp-prev-desc');if(t)t.textContent=this.value;">
                    </div>
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:#15171C;border:1px solid rgba(255,255,255,0.07);border-radius:10px;padding:8px 12px;margin-bottom:10px"><button type="button" onclick="const c=document.getElementById('rp-color');if(c){c.value='#FFFFFF';c.dispatchEvent(new Event('input'));}const p=document.getElementById('rp-live-preview');if(p)p.style.borderLeftColor='#FFFFFF';" style="width:20px;height:20px;border-radius:50%;border:2px solid rgba(255,255,255,0.2);background:#FFFFFF;cursor:pointer;padding:0"></button><button type="button" onclick="const c=document.getElementById('rp-color');if(c){c.value='#64748B';c.dispatchEvent(new Event('input'));}const p=document.getElementById('rp-live-preview');if(p)p.style.borderLeftColor='#64748B';" style="width:20px;height:20px;border-radius:50%;border:2px solid rgba(255,255,255,0.2);background:#64748B;cursor:pointer;padding:0"></button><button type="button" onclick="const c=document.getElementById('rp-color');if(c){c.value='#F87171';c.dispatchEvent(new Event('input'));}const p=document.getElementById('rp-live-preview');if(p)p.style.borderLeftColor='#F87171';" style="width:20px;height:20px;border-radius:50%;border:2px solid rgba(255,255,255,0.2);background:#F87171;cursor:pointer;padding:0"></button><button type="button" onclick="const c=document.getElementById('rp-color');if(c){c.value='#FB923C';c.dispatchEvent(new Event('input'));}const p=document.getElementById('rp-live-preview');if(p)p.style.borderLeftColor='#FB923C';" style="width:20px;height:20px;border-radius:50%;border:2px solid rgba(255,255,255,0.2);background:#FB923C;cursor:pointer;padding:0"></button><button type="button" onclick="const c=document.getElementById('rp-color');if(c){c.value='#FACC15';c.dispatchEvent(new Event('input'));}const p=document.getElementById('rp-live-preview');if(p)p.style.borderLeftColor='#FACC15';" style="width:20px;height:20px;border-radius:50%;border:2px solid rgba(255,255,255,0.2);background:#FACC15;cursor:pointer;padding:0"></button><button type="button" onclick="const c=document.getElementById('rp-color');if(c){c.value='#4ADE80';c.dispatchEvent(new Event('input'));}const p=document.getElementById('rp-live-preview');if(p)p.style.borderLeftColor='#4ADE80';" style="width:20px;height:20px;border-radius:50%;border:2px solid rgba(255,255,255,0.2);background:#4ADE80;cursor:pointer;padding:0"></button><button type="button" onclick="const c=document.getElementById('rp-color');if(c){c.value='#38BDF8';c.dispatchEvent(new Event('input'));}const p=document.getElementById('rp-live-preview');if(p)p.style.borderLeftColor='#38BDF8';" style="width:20px;height:20px;border-radius:50%;border:2px solid rgba(255,255,255,0.2);background:#38BDF8;cursor:pointer;padding:0"></button><button type="button" onclick="const c=document.getElementById('rp-color');if(c){c.value='#60A5FA';c.dispatchEvent(new Event('input'));}const p=document.getElementById('rp-live-preview');if(p)p.style.borderLeftColor='#60A5FA';" style="width:20px;height:20px;border-radius:50%;border:2px solid rgba(255,255,255,0.2);background:#60A5FA;cursor:pointer;padding:0"></button><button type="button" onclick="const c=document.getElementById('rp-color');if(c){c.value='#A78BFA';c.dispatchEvent(new Event('input'));}const p=document.getElementById('rp-live-preview');if(p)p.style.borderLeftColor='#A78BFA';" style="width:20px;height:20px;border-radius:50%;border:2px solid rgba(255,255,255,0.2);background:#A78BFA;cursor:pointer;padding:0"></button><span class="muted small" style="margin-left:auto">Palette MEE6</span></div>
                    <div id="rp-live-preview" style="background:#15171C;border-left:4px solid #38BDF8;border-radius:8px;padding:12px 14px;margin-bottom:12px">
                        <div style="font-size:0.72rem;color:#9CA3AF;margin-bottom:4px">👁️ Aperçu en direct • ShieldGuard APP</div>
                        <div id="rp-prev-title" style="font-weight:700;color:#FFFFFF;font-size:0.94rem;margin-bottom:4px">Choisissez vos Rôles</div>
                        <div id="rp-prev-desc" style="color:#CBD5E1;font-size:0.82rem;line-height:1.45">Cliquez sur un bouton ci-dessous pour obtenir ou retirer le rôle instantanément !</div>
                    </div>
                    <div class="form-group" style="margin-bottom:12px">
                        <label class="form-label">🎭 ${isEn ? 'Select up to 5 safe roles' : 'Sélectionnez jusqu\'à 5 rôles sûrs'}</label>
                        <div style="display:flex;flex-wrap:wrap;gap:6px;max-height:130px;overflow-y:auto;padding:8px;border-radius:10px;background:rgba(8,12,24,0.6);border:1px solid var(--surface-border)">
                            ${(r.roles || []).filter(ro => !ro.dangerous).map(ro => `
                                <label style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:rgba(255,255,255,0.04);border:1px solid rgba(148,185,255,0.14);font-size:0.76rem;cursor:pointer">
                                    <input type="checkbox" class="rp-role-cb" value="${esc(ro.id)}">
                                    <span style="color:${esc(ro.color || '#e2e8f0')};font-weight:700">@${esc(ro.name)}</span>
                                </label>
                            `).join('') || `<span class="muted small">${isEn ? 'No non-admin roles available.' : 'Aucun rôle non-staff disponible.'}</span>`}
                        </div>
                    </div>
                    <button type="button" class="btn btn-primary btn-full" id="btn-rp-deploy">🚀 ${isEn ? 'Deploy Interactive Role Panel on Discord' : 'Déployer le Panneau de Rôles sur Discord'}</button>
                </div>
            `;

            $('btn-cm-jump-eco')?.addEventListener('click', () => switchDashTab('economy'));
            $('btn-rp-deploy')?.addEventListener('click', async () => {
                const channelId = $('rp-ch')?.value;
                const title = $('rp-title')?.value.trim() || 'Choisissez vos Rôles';
                const description = $('rp-desc')?.value.trim();
                const color = $('rp-color')?.value || '#ED4245';
                const roleIds = [...body.querySelectorAll('.rp-role-cb:checked')].map(el => el.value).slice(0, 5);
                if (!channelId) return toast(isEn ? 'Select a target channel.' : 'Sélectionnez un salon cible.', 'error');
                if (!roleIds.length) return toast(isEn ? 'Check at least 1 role.' : 'Cochez au moins 1 rôle.', 'error');
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'deploy_role_panel', channelId, title, description, color, roleIds });
                    toast(`🎭 Panneau de rôles (${roleIds.length} boutons) déployé sur Discord !`);
                } catch (err) { toast(err.message, 'error'); }
            });

            const emitComm = () => showSaveBar('community', {
                levelsEnabled: $('cm-lvl').checked,
                levelChannel: $('cm-lvl-ch').value || null,
                starboardChannel: $('cm-star-ch').value || null,
                starboardThreshold: Math.max(1, Math.min(50, parseInt($('cm-star-th')?.value, 10) || 3)),
                birthdayChannel: $('cm-bday-ch').value || null,
                suggestChannel: $('cm-sug-ch').value || null
            });
            ['cm-lvl', 'cm-lvl-ch', 'cm-star-ch', 'cm-star-th', 'cm-bday-ch', 'cm-sug-ch'].forEach(id => {
                $(id)?.addEventListener('change', emitComm);
            });

            body.querySelectorAll('[data-ar-tpl]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const [k, resp] = btn.getAttribute('data-ar-tpl').split('|');
                    if ($('ar-trig')) $('ar-trig').value = k;
                    if ($('ar-resp')) $('ar-resp').value = resp;
                });
            });

            const addTrig = async () => {
                const trigger = $('ar-trig').value.trim();
                const response = $('ar-resp').value.trim();
                const mode = $('ar-mode').value;
                if (!trigger || !response) return toast(isEn ? 'Fill keyword and response.' : 'Remplissez mot-clé et réponse.', 'error');
                try {
                    activeGuildData = await API.saveGuildSection(activeGuildId, 'community', { addTrigger: { trigger, response, mode } });
                    toast('✅ Auto-Responder ajouté !');
                    renderDashTabBody();
                } catch (err) { toast(err.message, 'error'); }
            };
            $('btn-add-trig')?.addEventListener('click', addTrig);
            $('ar-resp')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') addTrig(); });

            body.querySelectorAll('[data-rm-trig]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'community', { removeTrigger: btn.getAttribute('data-rm-trig') });
                        toast('🗑️ Déclencheur supprimé.');
                        renderDashTabBody();
                    } catch (err) { toast(err.message, 'error'); }
                });
            });

            // File de Suggestions (Validation Staff Live) + Prochains Anniversaires
            const suggestions = data.suggestions || [];
            const birthdays = data.birthdays || [];
            const extraWrap = document.createElement('div');
            extraWrap.className = 'grid-2';
            extraWrap.style.marginTop = '18px';
            extraWrap.style.gap = '16px';
            extraWrap.innerHTML = `
                <div class="card">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
                        <h3 style="margin:0;font-size:1.05rem">💡 ${isEn ? 'Suggestions Review Queue' : 'File de Suggestions (Staff)'}</h3>
                        <span class="badge badge-info">${suggestions.filter(s => s.status === 'pending').length} ${isEn ? 'pending' : 'en attente'}</span>
                    </div>
                    ${suggestions.length ? `
                        <div style="display:grid;gap:10px;max-height:360px;overflow:auto">
                            ${suggestions.slice(0, 12).map(s => `
                                <div style="padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.07)">
                                    <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;margin-bottom:6px">
                                        <span class="mono small" style="font-weight:700">${esc(s.id)}</span>
                                        <span class="badge ${s.status === 'approved' ? 'badge-success' : (s.status === 'rejected' ? 'badge-danger' : 'badge-warn')}">${esc(s.status)}</span>
                                    </div>
                                    <p class="small" style="margin:0 0 8px;line-height:1.45">${esc(s.content)}</p>
                                    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
                                        <span class="muted small">👍 ${(s.upvotes || []).length} • 👎 ${(s.downvotes || []).length}</span>
                                        ${s.status === 'pending' ? `
                                            <div style="display:flex;gap:6px">
                                                <button class="btn btn-success btn-sm" data-sug-act="approved" data-sug-id="${esc(s.id)}">✅ ${isEn ? 'Approve' : 'Approuver'}</button>
                                                <button class="btn btn-danger btn-sm" data-sug-act="rejected" data-sug-id="${esc(s.id)}">❌ ${isEn ? 'Reject' : 'Refuser'}</button>
                                            </div>
                                        ` : ''}
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    ` : `<p class="muted small" style="margin:0">${isEn ? 'No suggestions submitted yet.' : 'Aucune suggestion enregistrée pour le moment.'}</p>`}
                </div>
                <div class="card">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
                        <h3 style="margin:0;font-size:1.05rem">🎂 ${isEn ? 'Upcoming Birthdays' : 'Prochains Anniversaires'}</h3>
                        <span class="badge badge-info">${birthdays.length}</span>
                    </div>
                    ${birthdays.length ? `
                        <div style="display:grid;gap:8px">
                            ${birthdays.map(b => `
                                <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 12px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06)">
                                    <span style="font-weight:600">🎈 ${esc(b.username)}</span>
                                    <span class="mono small muted">${String(b.day).padStart(2, '0')}/${String(b.month).padStart(2, '0')} ${b.daysUntil === 0 ? '🎉 Aujourd\'hui !' : `(J-${b.daysUntil})`}</span>
                                </div>
                            `).join('')}
                        </div>
                    ` : `<p class="muted small" style="margin:0">${isEn ? 'No upcoming birthdays saved (/birthday set).' : 'Aucun anniversaire enregistré (/birthday set).'}</p>`}
                </div>
            `;
            body.appendChild(extraWrap);
            extraWrap.querySelectorAll('[data-sug-act]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const decision = btn.getAttribute('data-sug-act');
                    const sugId = btn.getAttribute('data-sug-id');
                    const comment = prompt(isEn ? 'Optional staff comment:' : 'Commentaire staff optionnel :') || '';
                    try {
                        activeGuildData = await API.saveGuildSection(activeGuildId, 'actions', { action: 'suggestion_review', suggestionId: sugId, decision, comment });
                        toast(decision === 'approved' ? '✅ Suggestion approuvée !' : '❌ Suggestion refusée.');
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
    // 🔍 QUICK COMMAND PALETTE (Ctrl+K)
    // ==========================================
    function openCmdK() {
        $('cmdk-modal').classList.remove('hidden');
        const inp = $('cmdk-input');
        inp.value = '';
        renderCmdKResults('');
        setTimeout(() => inp.focus(), 20);
    }

    function closeCmdK() {
        $('cmdk-modal').classList.add('hidden');
    }

    let _cmdkList = [];
    let _cmdkIdx = 0;

    function syncCmdkSelection() {
        const box = $('cmdk-results');
        if (!box) return;
        const btns = box.querySelectorAll('.cmdk-item');
        btns.forEach((b, i) => b.classList.toggle('is-selected', i === _cmdkIdx));
        btns[_cmdkIdx]?.scrollIntoView({ block: 'nearest' });
    }

    function renderCmdKResults(query) {
        const isEn = lang === 'en';
        const q = (query || '').trim().toLowerCase();
        const pages = [
            { icon: '🏠', title: isEn ? 'Home' : 'Accueil', sub: '#home', action: () => { window.location.hash = '#home'; } },
            { icon: '👑', title: isEn ? 'Premium, VIP & Lifetime' : 'Premium, VIP & À Vie', sub: '#premium', action: () => { window.location.hash = '#premium'; } },
            { icon: '📡', title: isEn ? 'Live Status & Telemetry' : 'Statut & Télémétrie Live', sub: '#status', action: () => { window.location.hash = '#status'; } },
            { icon: '📜', title: isEn ? 'ShieldGuard v10 Changelog' : 'Nouveautés ShieldGuard v10', sub: '#changelog', action: () => { window.location.hash = '#changelog'; } },
            { icon: '📘', title: isEn ? 'Quick Setup & Guides' : 'Guides & Démarrage Rapide', sub: '#guides', action: () => { window.location.hash = '#guides'; } },
            { icon: '📦', title: isEn ? '54 Slash Commands Explorer' : 'Explorateur 54 Commandes', sub: '#commands', action: () => { window.location.hash = '#commands'; } },
            { icon: '👤', title: isEn ? 'My Profile & Servers' : 'Mon Profil & Mes Serveurs', sub: '#profile', action: () => { window.location.hash = '#profile'; } },
            ...(String(session?.user?.id || '') === '741434579570655332' ? [{ icon: '💎', title: isEn ? 'Owner Command Center (Fleet & Anti-Raid)' : 'Panel Owner Command Center (Flotte & Anti-Raid)', sub: '#owner', action: () => { window.location.hash = '#owner'; } }] : []),
            { icon: '🐛', title: isEn ? 'Report a Bug' : 'Signaler un Bug', sub: isEn ? 'Send directly to ShieldGuard Staff' : 'Envoyer en direct au Staff ShieldGuard', action: openBugReportModal },
            { icon: '🔐', title: isEn ? 'Sign in with Discord' : 'Se connecter avec Discord', sub: 'OAuth2', action: openConnectModal }
        ];

        const dashTabs = activeGuildId ? [
            ['overview', '📊', isEn ? 'Dashboard: Overview' : 'Panel : Vue d\'Ensemble'],
            ['analytics', '📈', isEn ? 'Dashboard: Analytics & Health' : 'Panel : Analytique & Santé'],
            ['virtual', '🖥️', isEn ? 'Dashboard: Virtual Discord' : 'Panel : Client Virtuel Discord'],
            ['security', '🛡️', isEn ? 'Dashboard: Security, Anti-Raid & DLP' : 'Panel : Sécurité, Anti-Raid & DLP'],
            ['captcha', '✅', isEn ? 'Dashboard: Captcha V2 & Verify' : 'Panel : Captcha & Vérif Pro V2'],
            ['members', '👥', isEn ? 'Dashboard: Members & Mod' : 'Panel : Membres & Modération'],
            ['automod', '🤖', isEn ? 'Dashboard: Auto-Mod' : 'Panel : Auto-Modération'],
            ['tickets', '🎫', isEn ? 'Dashboard: Tickets Pro' : 'Panel : Tickets Pro Studio'],
            ['economy', '💰', isEn ? 'Dashboard: Economy & XP' : 'Panel : Économie, Shop & Carte Rang'],
            ['music', '🎵', isEn ? 'Dashboard: Music Studio HD' : 'Panel : Studio Musique HD'],
            ['voicelogs', '🔊', isEn ? 'Dashboard: Voice & 6-Flow Logs' : 'Panel : Vocaux & Logs 6 Flux'],
            ['welcome', '👋', isEn ? 'Dashboard: Welcome HD & Roles' : 'Panel : Cartes Bienvenue & Rôles'],
            ['community', '🏆', isEn ? 'Dashboard: Community' : 'Panel : Communauté & Starboard'],
            ['notifications', '🔔', isEn ? 'Dashboard: Notifications & Alerts' : 'Panel : Notifications & Alertes Live'],
            ['roles_invites', '🎭', isEn ? 'Dashboard: Roles, Invites & Counters' : 'Panel : Rôles, Invites & Compteurs'],
            ['backups', '💾', isEn ? 'Dashboard: Backups & ServerGuard' : 'Panel : Backups, ServerGuard & Scan'],
            ['activity', '🧾', isEn ? 'Dashboard: Audit Journal & Export' : 'Panel : Journal & Export JSON'],
            ['premium_config', '👑', isEn ? 'Dashboard: Premium, VIP & PayPal' : 'Panel : Premium, VIP & PayPal'],
            ['announce', '📢', isEn ? 'Dashboard: Embeds, Polls & Giveaways' : 'Panel : Annonces, Sondages & Giveaways']
        ].map(([tid, icon, title]) => ({
            icon,
            title,
            sub: 'Dashboard',
            action: () => {
                if (typeof window._sgJumpToDashTab === 'function') {
                    window._sgJumpToDashTab(tid);
                } else {
                    localStorage.setItem('sg_pending_dash_tab', tid);
                    window.location.hash = `#dashboard/${activeGuildId}`;
                }
            }
        })) : [];

        const themeActions = [
            ['carbon', '◆', isEn ? 'Carbon Pro Theme' : 'Thème Carbon Pro'],
            ['aurora', '🌅', isEn ? 'Aurora Glass Theme' : 'Thème Aurora Glass'],
            ['frost', '❄️', isEn ? 'Frost Arctic Theme' : 'Thème Frost Arctic'],
            ['emerald', '🌿', isEn ? 'Emerald Dark Theme' : 'Thème Emerald Noir'],
            ['cyber', '⚡', isEn ? 'Cyber Neon Theme' : 'Thème Cyber Néon']
        ].map(([tid, icon, title]) => ({
            icon,
            title,
            sub: isEn ? 'Switch visual theme' : 'Changer le thème visuel',
            action: () => {
                document.documentElement.setAttribute('data-theme', tid);
                localStorage.setItem('sg_site_theme_v5', tid);
                if ($('theme-cycle-ico')) $('theme-cycle-ico').textContent = icon;
                if ($('theme-cycle-lbl')) $('theme-cycle-lbl').textContent = tid.charAt(0).toUpperCase() + tid.slice(1);
                toast(`${icon} ${title} ${isEn ? 'enabled!' : 'activé !'}`);
            }
        }));

        const cmds = CFG.COMMANDS_CATALOG.map(c => ({
            icon: '⚡',
            title: `/${c.name}`,
            sub: isEn ? c.en : c.fr,
            action: () => {
                cmdFilter = 'all';
                cmdQuery = c.name;
                window.location.hash = '#commands';
            }
        }));

        const all = [...dashTabs, ...pages, ...themeActions, ...cmds].filter(item =>
            !q || item.title.toLowerCase().includes(q) || item.sub.toLowerCase().includes(q)
        ).slice(0, 14);
        _cmdkList = all;
        _cmdkIdx = 0;

        const box = $('cmdk-results');
        box.innerHTML = all.length
            ? all.map((it, idx) => `
                <button class="cmdk-item ${idx === 0 ? 'is-selected' : ''}" data-cmdk-idx="${idx}">
                    <span style="display:flex;align-items:center;gap:10px;min-width:0">
                        <span>${it.icon}</span>
                        <strong style="flex-shrink:0">${esc(it.title)}</strong>
                        <span class="muted small" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.sub)}</span>
                    </span>
                    <span class="muted small">↵</span>
                </button>`).join('')
            : `<div class="muted small" style="padding:16px;text-align:center">${isEn ? 'No matching results.' : 'Aucun résultat.'}</div>`;

        box.querySelectorAll('[data-cmdk-idx]').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = parseInt(btn.getAttribute('data-cmdk-idx'), 10);
                closeCmdK();
                all[idx]?.action();
            });
        });
    }

    // ==========================================
    // 👑 PAGE PREMIUM & VIP (BIENTÔT DISPONIBLE)
    // ==========================================
    const SITE_CURRENCIES = {
        CAD: { code: 'CAD', flag: '🇨🇦', symbol: '$', suffix: ' CAD', rate: 1.38, after: true, label: '🇨🇦 CAD' },
        EUR: { code: 'EUR', flag: '🇪🇺', symbol: '€', suffix: '', rate: 0.92, after: true, label: '🇪🇺 EUR' },
        USD: { code: 'USD', flag: '🇺🇸', symbol: '$', suffix: ' USD', rate: 1.00, after: false, label: '🇺🇸 USD' },
        CHF: { code: 'CHF', flag: '🇨🇭', symbol: 'CHF ', suffix: '', rate: 0.88, after: false, label: '🇨🇭 CHF' },
        GBP: { code: 'GBP', flag: '🇬🇧', symbol: '£', suffix: '', rate: 0.79, after: false, label: '🇬🇧 GBP' }
    };
    function detectDefaultCurrency() {
        const saved = localStorage.getItem('sg_currency');
        if (saved && SITE_CURRENCIES[saved]) return saved;
        try {
            const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
            const loc = (navigator.language || '').toLowerCase();
            if (tz.includes('Toronto') || tz.includes('Montreal') || tz.includes('Vancouver') || loc === 'fr-ca' || loc === 'en-ca') return 'CAD';
            if (tz.includes('Zurich') || loc.endsWith('-ch')) return 'CHF';
            if (tz.includes('London') || loc === 'en-gb') return 'GBP';
            if (tz.startsWith('Europe/') || loc === 'fr-fr' || loc === 'fr-be') return 'EUR';
        } catch {}
        return 'CAD';
    }
    let activeCurrency = detectDefaultCurrency();
    function getCurrencyMeta(code = activeCurrency) {
        return SITE_CURRENCIES[code] || SITE_CURRENCIES.CAD;
    }
    function convertUsd(usdVal, code = activeCurrency) {
        const meta = getCurrencyMeta(code);
        return Number((Number(usdVal || 0) * meta.rate).toFixed(2));
    }
    function formatMoney(usdVal, code = activeCurrency) {
        const meta = getCurrencyMeta(code);
        const num = convertUsd(usdVal, code);
        const s = num === 0 ? '0' : num.toFixed(2);
        return meta.after ? `${s}${meta.symbol}${meta.suffix}` : `${meta.symbol}${s}${meta.suffix}`;
    }

    function renderPremium() {
        const root = $('app-root');
        if (!root) return;
        const isEn = lang === 'en';
        let billing = window._sgPremBilling || 'monthly';
        const isWaitlisted = localStorage.getItem('sg_vip_waitlist') === '1';

        const EXCLUSIVE_FEATURES = [
            { ico: '🧠', tag: 'IA', tier: 'PREMIUM', title: isEn ? 'AI Auto-Moderation (GPT/Gemini)' : 'Auto-Modération IA Temps Réel', desc: isEn ? 'Detects toxicity, hidden scams, phishing & hate speech contextually in FR/EN before members even see it.' : 'Détecte la toxicité, arnaques cachées, phishing et harcèlement par contexte en FR/EN avant tout dégât.' },
            { ico: '🤖', tag: 'BRANDING', tier: 'VIP ELITE', title: isEn ? 'Custom Bot Branding (White-Label)' : 'Bot 100% Personnalisé (Nom & Avatar)', desc: isEn ? 'Customize ShieldGuard\'s username, avatar, banner, bio and Discord presence exclusively for your server.' : 'Changez le nom, l\'avatar, la bannière, la bio et le statut Discord du bot exclusivement sur votre serveur.' },
            { ico: '🎧', tag: 'AUDIO DSP', tier: 'PREMIUM', title: isEn ? 'Hi-Fi 320kbps + Live Audio Filters' : 'Audio Hi-Fi 320 kbps & Filtres DSP', desc: isEn ? 'BassBoost, 10-band Equalizer, 8D Spatial, Nightcore, Auto-DJ & unlimited custom playlists (100+ tracks).' : 'BassBoost, Égaliseur 10 bandes, Audio 8D, Nightcore, Auto-DJ IA & playlists custom illimitées.' },
            { ico: '⚡', tag: 'SHARD', tier: 'VIP ELITE', title: isEn ? 'Dedicated Private Shard (<15ms)' : 'Shard Privé Dédié Ultra-Rapide (<15ms)', desc: isEn ? 'Zero shared queue, instant command execution, dedicated CPU & 99.99% uptime SLA.' : 'Zéro file partagée, exécution instantanée, CPU dédié et SLA 99.99% garanti 24/7.' },
            { ico: '🛡️', tag: 'IA DEFENSE', tier: 'VIP ELITE', title: isEn ? 'Predictive Anti-Raid & Global Banlist' : 'Anti-Raid IA Prédictif & Global Banlist', desc: isEn ? 'Blocks known raid networks, self-bots & alt farms across the ShieldGuard network before they join.' : 'Bloque automatiquement les réseaux de raiders et comptes alt connus avant même leur arrivée.' },
            { ico: '💾', tag: 'CLOUD', tier: 'PREMIUM', title: isEn ? 'Scheduled Cloud Backups (Every 6h)' : 'Backups Cloud Auto Planifiées (6h)', desc: isEn ? 'Unlimited encrypted server snapshots with 1-click selective restore (roles, channels or permissions).' : 'Snapshots chiffrés illimités avec restauration sélective (rôles, salons ou permissions en 1 clic).' },
            { ico: '📄', tag: 'TICKETS', tier: 'PREMIUM', title: isEn ? 'Unlimited HTML/PDF Ticket Transcripts' : 'Transcripts Tickets HTML/PDF Illimités', desc: isEn ? 'Permanent cloud web archive of every closed ticket + live staff response-time analytics.' : 'Archive web permanente de chaque ticket fermé + statistiques de temps de réponse du staff.' },
            { ico: '🎨', tag: 'CARDS GIF', tier: 'PREMIUM', title: isEn ? 'Animated GIF Welcome & Rank Cards' : 'Cartes Bienvenue & Rang Animées (GIF)', desc: isEn ? 'Upload custom animated GIFs, custom fonts and multi-layer badges for Welcome & /level rank.' : 'Importez des fonds GIF animés, polices personnalisées et badges VIP pour Bienvenue & /level rank.' },
            { ico: '🔗', tag: 'API', tier: 'VIP ELITE', title: isEn ? 'Private REST API & Custom Webhooks' : 'API Privée & Webhooks (FiveM / Roblox)', desc: isEn ? 'Connect your Tebex store, FiveM server, Roblox game or website directly to ShieldGuard Economy & Roles.' : 'Connectez votre boutique Tebex, serveur FiveM, jeu Roblox ou site web directement à l\'Économie & Rôles.' },
            { ico: '🎙️', tag: 'VOICE AI', tier: 'VIP ELITE', title: isEn ? 'Voice Meeting AI Summary & Priority 24/7' : 'Résumé IA Vocal & Support VIP 24/7', desc: isEn ? 'Automatic staff meeting recaps + direct priority channel with the ShieldGuard dev team.' : 'Résumés automatiques de réunions staff + accès direct prioritaire à l\'équipe ShieldGuard 24/7.' }
        ];

        const draw = () => {
            const cur = getCurrencyMeta(activeCurrency);
            const pBase = billing === 'lifetime' ? 89.99 : (billing === 'yearly' ? 33.74 : (billing === 'weekly' ? 3.00 : 3.74));
            const pOldBase = billing === 'lifetime' ? 119.99 : (billing === 'yearly' ? 44.99 : (billing === 'weekly' ? 0 : 4.99));
            const vBase = billing === 'lifetime' ? 179.99 : (billing === 'yearly' ? 67.49 : (billing === 'weekly' ? 4.49 : 7.49));
            const vOldBase = billing === 'lifetime' ? 249.99 : (billing === 'yearly' ? 89.99 : (billing === 'weekly' ? 5.99 : 9.99));

            const pPrice = formatMoney(pBase);
            const pOld = pOldBase ? formatMoney(pOldBase) : '';
            const vPrice = formatMoney(vBase);
            const vOld = vOldBase ? formatMoney(vOldBase) : '';
            const key7Price = formatMoney(3.00);
            const premLtPrice = formatMoney(89.99);
            const vipLtPrice = formatMoney(179.99);
            const freePrice = formatMoney(0);
            const perLbl = billing === 'lifetime' ? (isEn ? 'one-time • forever' : 'paiement unique • à vie') : (billing === 'yearly' ? (isEn ? '/ year' : '/ an') : (billing === 'weekly' ? (isEn ? '/ 7 days' : '/ 7 jours') : (isEn ? '/ month' : '/ mois')));

            root.innerHTML = `
                <div class="container">
                    <section class="prem-hero">
                        <div class="prem-soon-pill">⚡ ${isEn ? `PAYPAL & CARD LIVE — MULTI-CURRENCY (${cur.code}) & 7-DAY KEY (${key7Price})` : `PAIEMENT PAYPAL / CARTE MULTI-DEVISES (${cur.code}) — CLÉ 7 JOURS À ${key7Price}`}</div>
                        <h1 class="prem-title">${isEn ? 'Unlock ShieldGuard Premium & VIP Elite' : 'Passez au Niveau Supérieur : Premium & VIP'}</h1>
                        <p class="prem-sub">${isEn
                            ? `Pay in your local currency (${cur.flag} ${cur.code}) via PayPal or Card with instant activation across all your servers.`
                            : `Payez directement dans votre devise (${cur.flag} ${cur.code}) par PayPal ou Carte Bancaire avec activation instantanée.`}</p>
                        <div class="prem-billing-toggle">
                            <button type="button" class="prem-bill-btn ${billing === 'weekly' ? 'active' : ''}" data-bill="weekly">🔑 ${isEn ? '7-Day Key' : 'Clé 7 Jours'} <span style="color:#4ADE80;margin-left:4px">${key7Price}</span></button>
                            <button type="button" class="prem-bill-btn ${billing === 'monthly' ? 'active' : ''}" data-bill="monthly">${isEn ? 'Monthly' : 'Mensuel'}</button>
                            <button type="button" class="prem-bill-btn ${billing === 'yearly' ? 'active' : ''}" data-bill="yearly">${isEn ? 'Yearly' : 'Annuel'} <span style="color:#4ADE80;margin-left:4px">-25%</span></button>
                            <button type="button" class="prem-bill-btn ${billing === 'lifetime' ? 'active' : ''}" data-bill="lifetime">💎 ${isEn ? 'Lifetime' : 'À Vie'} <span style="color:#FDE047;margin-left:4px">♾️</span></button>
                        </div>
                        <div class="sg-currency-bar" role="group" aria-label="${isEn ? 'Select currency' : 'Choisir la devise'}">
                            <span class="muted" style="font-size:0.74rem;font-weight:700;margin-right:4px">🌍 ${isEn ? 'Currency:' : 'Devise :'}</span>
                            ${Object.values(SITE_CURRENCIES).map(c => `
                                <button type="button" class="sg-cur-pill ${activeCurrency === c.code ? 'active' : ''}" data-set-currency="${c.code}">${c.label}</button>
                            `).join('')}
                        </div>
                    </section>

                    <!-- CENTRE COMPLET : GÉRER MON ABONNEMENT & SLOTS SERVEURS -->
                    ${(() => {
                        const acc = session?.accountSubscription || { tier: 'starter', maxServers: 1, assignedGuilds: [], expiresAt: null };
                        const isFounder = Boolean(acc.isFounder || session?.user?.isOwner || String(session?.user?.id) === '741434579570655332');
                        const curTier = isFounder ? 'vip' : (acc.tier || 'starter');
                        const isPaid = curTier === 'premium' || curTier === 'vip';
                        const isCancelScheduled = Boolean(acc.cancelAtPeriodEnd && !isFounder && isPaid);
                        const assigned = Array.isArray(acc.assignedGuilds) ? acc.assignedGuilds : [];
                        const maxS = isFounder ? 999 : (acc.maxServers || (curTier === 'vip' ? 10 : (curTier === 'premium' ? 3 : 1)));
                        const slotPct = isFounder ? 100 : Math.min(100, Math.round((assigned.length / Math.max(1, maxS)) * 100));
                        const daysLeft = acc.expiresAt ? Math.max(0, Math.ceil((acc.expiresAt - Date.now()) / 86400000)) : null;
                        const expDateStr = acc.expiresAt ? new Date(acc.expiresAt).toLocaleDateString(isEn ? 'en-US' : 'fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : null;
                        const expLabel = curTier === 'starter'
                            ? (isEn ? 'Free Forever' : 'Gratuit à vie')
                            : (expDateStr
                                ? (isEn ? `${daysLeft}d left • Ends ${expDateStr}` : `${daysLeft}j restants • Jusqu'au ${expDateStr}`)
                                : (isEn ? '♾️ Lifetime (Permanent)' : '♾️ À Vie (Permanent)'));
                        const tierBadge = isFounder
                            ? '<span class="badge" style="background:linear-gradient(135deg,#F59E0B,#FDE047,#38BDF8);color:#090D16;font-weight:900">💎 FONDATEUR OWNER • VIP ♾️</span>'
                            : (isCancelScheduled
                                ? `<span class="badge badge-warning" style="font-weight:900">⏳ ${isEn ? 'CANCELLATION SCHEDULED' : 'ANNULATION PROGRAMMÉE'}</span>`
                                : (curTier === 'vip'
                                    ? `<span class="badge" style="background:linear-gradient(135deg,#F59E0B,#FDE047);color:#090D16;font-weight:900">👑 ${isEn ? 'VIP ELITE ACTIVE' : 'VIP ELITE ACTIF'}</span>`
                                    : (curTier === 'premium'
                                        ? `<span class="badge badge-info" style="font-weight:900">⚡ ${isEn ? 'PREMIUM ACTIVE' : 'PREMIUM ACTIF'}</span>`
                                        : `<span class="badge badge-success">🛡️ ${isEn ? 'STARTER (FREE)' : 'PLAN STARTER (GRATUIT)'}</span>`)));
                        const myBotGuilds = (session?.guilds || []).filter(g => g.botPresent || g.botInGuild);

                        return `
                    <section id="sg-sub-manager-card" class="sg-sub-manager ${curTier === 'vip' ? 'is-vip' : (curTier === 'premium' ? 'is-prem' : '')}">
                        <div class="sg-sub-head">
                            <div style="display:flex;align-items:center;gap:13px;min-width:0">
                                ${session?.user ? `<img src="${esc(session.user.avatar)}" alt="" style="width:44px;height:44px;border-radius:50%;border:2px solid ${curTier === 'vip' ? '#FDE047' : '#38BDF8'};flex-shrink:0">` : '<span style="font-size:1.5rem">👑</span>'}
                                <div style="min-width:0">
                                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:3px">
                                        <h3 style="margin:0;font-size:1.05rem;font-weight:900;color:#fff">${isEn ? 'Manage My Subscription' : 'Gérer mon Abonnement'}</h3>
                                        ${session?.user ? tierBadge : ''}
                                    </div>
                                    <div class="muted small">
                                        ${session?.user
                                            ? `${esc(session.user.globalName || session.user.username)} • ${isCancelScheduled
                                                ? (isEn ? `Perks remain active until ${expDateStr}. You can resume anytime.` : `Vos avantages restent actifs jusqu'au ${expDateStr}. Réactivable à tout moment.`)
                                                : (isEn ? 'Cancel anytime, switch servers in 1 click, zero hidden renewal.' : 'Annulable à tout moment, changement de serveurs en 1 clic, 0 frais caché.')}`
                                            : (isEn ? 'Sign in with Discord to manage your plan, server slots & cancellation.' : 'Connectez-vous avec Discord pour gérer votre abonnement, vos serveurs ou annuler à tout moment.')}
                                    </div>
                                </div>
                            </div>

                            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                                <input type="text" id="prem-page-key" class="input mono" style="width:205px;padding:7px 10px;font-size:0.76rem" placeholder="SG-PREM-... / SG-VIP-...">
                                <button type="button" class="btn btn-secondary btn-sm" id="btn-prem-page-redeem">🔑 ${isEn ? 'Activate Key' : 'Activer Clé'}</button>
                            </div>
                        </div>

                        ${session?.user ? `
                        <div class="sg-sub-kpis">
                            <div class="sg-sub-kpi">
                                <span class="sg-sub-kpi-lbl">${isEn ? 'Current Status' : 'Statut Actuel'}</span>
                                <strong style="color:${isCancelScheduled ? '#FBBF24' : (isPaid ? '#4ADE80' : '#E2E8F0')}">${isCancelScheduled ? (isEn ? 'Ending at period end' : 'Fin à l\'échéance') : (isPaid ? (isEn ? 'Active • Cancel Anytime' : 'Actif • Sans engagement') : (isEn ? 'Free Plan' : 'Plan Gratuit'))}</strong>
                            </div>
                            <div class="sg-sub-kpi">
                                <span class="sg-sub-kpi-lbl">${isEn ? 'Validity & Renewal' : 'Validité & Échéance'}</span>
                                <strong>${expLabel}</strong>
                            </div>
                            <div class="sg-sub-kpi">
                                <div style="display:flex;justify-content:space-between;align-items:center">
                                    <span class="sg-sub-kpi-lbl">${isEn ? 'Server Slots' : 'Slots Serveurs'}</span>
                                    <strong class="mono" style="font-size:0.8rem;color:#38BDF8">${assigned.length} / ${isFounder ? '♾️' : maxS}</strong>
                                </div>
                                <div class="dash-pillar-track" style="margin-top:6px"><div class="dash-pillar-bar" style="width:${slotPct}%;background:${curTier === 'vip' ? '#F5C443' : '#38BDF8'}"></div></div>
                            </div>
                        </div>

                        <div class="sg-sub-actions">
                            <button type="button" class="btn btn-primary btn-sm" id="btn-sub-upgrade-now">⚡ ${isPaid ? (isEn ? 'Extend / Upgrade Plan' : 'Prolonger / Changer d\'offre') : (isEn ? 'Upgrade to Premium / VIP' : 'Passer Premium / VIP')}</button>
                            ${isCancelScheduled ? `<button type="button" class="btn btn-success btn-sm" id="btn-sub-resume">↩️ ${isEn ? 'Resume Subscription' : 'Reprendre mon Abonnement'}</button>` : ''}
                            ${isPaid && !isFounder ? `<button type="button" class="btn btn-danger btn-sm" id="btn-sub-cancel-open">🚫 ${isEn ? 'Cancel Subscription' : 'Annuler mon Abonnement'}</button>` : ''}
                            <a href="https://discord.gg/xzFhXQU9WR" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">💬 ${isEn ? 'Billing Support' : 'Support Facturation'}</a>
                        </div>
                        ` : ''}

                        ${isPaid && myBotGuilds.length ? `
                        <div class="sg-sub-slots-wrap">
                            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
                                <div>
                                    <strong style="font-size:0.88rem;color:#fff">🎛️ ${isEn ? 'Your Active Server Slots' : 'Vos Slots Serveurs Actifs'} (${assigned.length} / ${isFounder ? '♾️' : maxS})</strong>
                                    <div class="muted" style="font-size:0.74rem">${isEn ? 'Enable or transfer your perks between servers in 1 click.' : 'Activez ou transférez vos avantages entre vos serveurs en 1 clic.'}</div>
                                </div>
                            </div>
                            <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(265px,1fr));gap:10px">
                                ${myBotGuilds.map(g => {
                                    const isOn = isFounder || assigned.includes(g.id);
                                    const full = !isFounder && !isOn && assigned.length >= maxS;
                                    return `
                                        <div class="item-row" style="padding:10px 12px;${isOn ? 'border-color:rgba(16,185,129,0.45);background:rgba(16,185,129,0.07)' : ''}">
                                            <div style="display:flex;align-items:center;gap:9px;min-width:0">
                                                ${g.icon ? `<img src="${esc(g.icon)}" style="width:28px;height:28px;border-radius:50%;object-fit:cover" alt="">` : '<span style="font-size:1.1rem">🏰</span>'}
                                                <strong style="font-size:0.82rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(g.name)}</strong>
                                            </div>
                                            <div style="display:flex;gap:5px;align-items:center;flex-shrink:0">
                                                ${isOn ? `<a href="#dashboard/${esc(g.id)}" class="btn btn-secondary btn-sm" style="padding:4px 8px;font-size:0.72rem" title="Dashboard">⚙️</a>` : ''}
                                                ${isFounder
                                                    ? '<span class="badge badge-success" style="font-size:0.66rem">♾️ ON</span>'
                                                    : `<button type="button" class="btn ${isOn ? 'btn-success' : 'btn-secondary'} btn-sm" data-prem-slot-gid="${esc(g.id)}" data-prem-slot-next="${isOn ? 'false' : 'true'}" ${full ? `disabled title="${isEn ? 'Slot limit reached' : 'Limite de slots atteinte'}"` : ''}>
                                                        ${isOn ? (isEn ? '✅ Active' : '✅ Actif') : (full ? (isEn ? 'Full' : 'Complet') : (isEn ? '+ Enable' : '+ Activer'))}
                                                    </button>`}
                                            </div>
                                        </div>
                                    `;
                                }).join('')}
                            </div>
                        </div>
                        ` : ''}
                    </section>`;
                    })()}

                    <!-- 3 ARCHITECTURAL PRICING CARDS -->
                    <section class="prem-grid">
                        <!-- FREE -->
                        <div class="prem-card">
                            <div class="prem-tier-head">
                                <strong style="font-size:1.08rem">🛡️ Starter</strong>
                                ${(!session?.accountSubscription || session.accountSubscription.tier === 'starter') ? `<span class="badge badge-success">✅ ${isEn ? 'YOUR ACTIVE PLAN' : 'VOTRE PLAN ACTIF'}</span>` : '<span class="badge badge-info">INCLUS</span>'}
                            </div>
                            <div class="muted small">${isEn ? 'Everything included today, 100% free.' : 'Déjà inclus aujourd\'hui, 100% gratuit.'}</div>
                            <div class="prem-price-row">
                                <span class="prem-price">${freePrice}</span>
                                <span class="muted small">${isEn ? 'forever' : 'pour toujours'}</span>
                            </div>
                            <ul class="prem-perks">
                                <li><span>✅</span><span>${isEn ? '54+ Bilingual FR/EN Commands & 1-Click Setup' : '54+ Commandes FR/EN & Setup 1-Clic'}</span></li>
                                <li><span>✅</span><span>${isEn ? 'Anti-Raid, Anti-Nuke, DLP & Anti-Scam Crypto/Nitro' : 'Anti-Raid, Anti-Nuke, DLP & Anti-Scam Crypto/Nitro'}</span></li>
                                <li><span>✅</span><span>${isEn ? '48kHz HD Music Studio (15 Playlists + 10 Live Radios)' : 'Studio Musique HD 48kHz (15 Playlists + 10 Radios Live)'}</span></li>
                                <li><span>✅</span><span>${isEn ? 'Components V2 Tickets (6 Templates) & Economy/XP' : 'Tickets Components V2 (6 Modèles) & Économie/XP'}</span></li>
                                <li><span>✅</span><span>${isEn ? 'HD PNG Welcome & Rank Cards + InviteLogger Pro' : 'Cartes PNG HD (Bienvenue/Rang) & InviteLogger Pro'}</span></li>
                                <li><span>✅</span><span>${isEn ? '6-Flow Audit Logs + TempVoice + 1.2s Live Dashboard' : 'Logs 6 Flux + Vocaux Privés + Dashboard Live 1.2s'}</span></li>
                            </ul>
                            <a href="#profile" class="btn btn-secondary btn-full">${isEn ? 'Open Free Dashboard' : 'Ouvrir le Dashboard Gratuit'}</a>
                        </div>

                        <!-- PREMIUM -->
                        <div class="prem-card is-premium">
                            <div class="prem-pop-ribbon">⭐ ${isEn ? 'MOST POPULAR' : 'LE PLUS POPULAIRE'}</div>
                            <div class="prem-tier-head">
                                <strong style="font-size:1.08rem">⚡ Premium</strong>
                                ${session?.accountSubscription?.tier === 'premium' ? `<span class="badge badge-success">✅ ${isEn ? 'YOUR ACTIVE PLAN' : 'VOTRE PLAN ACTIF'}</span>` : (billing === 'lifetime' ? `<span class="badge badge-success">♾️ ${isEn ? 'LIFETIME' : 'À VIE'} • -25%</span>` : '<span class="badge badge-success">🔥 -25%</span>')}
                            </div>
                            <div class="muted small">${isEn ? 'AI moderation, Hi-Fi DSP audio & cloud automation.' : 'Modération IA, Audio Hi-Fi DSP & automatisation Cloud.'}</div>
                            <div class="prem-price-row">
                                <span class="prem-price">${pPrice}</span>${pOld ? `<span class="muted small" style="text-decoration:line-through;opacity:0.65;margin-left:6px">${pOld}</span>` : ""}
                                <span class="muted small">${perLbl}</span>
                            </div>
                            <ul class="prem-perks">
                                <li><span>⚡</span><span><strong>${billing === 'lifetime' ? (isEn ? 'Lifetime Account • Up to 5 servers forever (+2 bonus!)' : 'Compte À Vie • Jusqu\'à 5 serveurs (+2 bonus !)') : (isEn ? 'Account Plan • Up to 3 servers' : 'Abonnement Compte • Jusqu\'à 3 serveurs au choix')}</strong></span></li>
                                ${billing === 'lifetime' ? `<li class="prem-lt-perk"><span>💎</span><span><strong>${isEn ? 'LIFETIME EXCLUSIVE:' : 'EXCLUSIF À VIE :'}</strong> ${isEn ? 'Diamond Lifetime Badge + Beta v11+ Access + Zero Watermark' : 'Badge Diamant À Vie + Accès Bêta v11+ + Zero Watermark'}</span></li>` : ''}
                                <li><span>🧠</span><span>${isEn ? 'AI Auto-Moderation (Anti-Toxicity & Anti-Scam FR/EN)' : 'Auto-Modération IA (Anti-Toxicité & Anti-Scam FR/EN)'}</span></li>
                                <li><span>🎧</span><span>${isEn ? '24/7 AI Auto-DJ + 48kHz Audio Studio & EQ Filters' : 'Auto-DJ IA 24/7 + Audio Studio 48kHz & Filtres EQ'}</span></li>
                                <li><span>💾</span><span>${isEn ? 'Automatic Cloud Backups (every 6h)' : 'Backups Cloud Automatiques (toutes les 6h)'}</span></li>
                                <li><span>📄</span><span>${isEn ? 'Unlimited Cloud HTML Ticket Transcripts' : 'Transcripts Tickets HTML Cloud Illimités'}</span></li>
                                <li><span>🎨</span><span>${isEn ? 'Animated GIF Welcome & Rank Cards' : 'Cartes Bienvenue & Rang Animées (GIF Custom)'}</span></li>
                            </ul>
                            <div style="display:flex;flex-direction:column;gap:8px">
                                <button type="button" class="btn btn-primary btn-full" data-open-paypal="premium">💳 ${isEn ? 'Pay with PayPal / Card' : 'Payer avec PayPal / Carte'} (${pPrice})</button>
                                <button type="button" class="btn btn-secondary btn-full" data-open-paypal-7d="premium" style="border-color:rgba(74,222,128,0.45);color:#4ADE80">🔑 ${isEn ? `Buy 7-Day License Key — ${key7Price}` : `Acheter une Clé 7 Jours — ${key7Price}`}</button>
                            </div>
                        </div>

                        <!-- VIP ELITE -->
                        <div class="prem-card is-vip">
                            <div class="prem-tier-head">
                                <strong style="font-size:1.08rem;color:#FDE047">👑 VIP Elite</strong>
                                ${session?.accountSubscription?.tier === 'vip' ? `<span class="badge" style="background:linear-gradient(135deg,#F59E0B,#FDE047);color:#090D16;font-weight:900">✅ ${isEn ? 'YOUR ACTIVE PLAN' : 'VOTRE PLAN ACTIF'}</span>` : (billing === 'lifetime' ? `<span class="badge" style="background:rgba(245,196,67,0.22);color:#FDE047;border:1px solid rgba(245,196,67,0.5)">💎 ${isEn ? 'LIFETIME' : 'À VIE'} • -28%</span>` : '<span class="badge" style="background:rgba(245,196,67,0.18);color:#FDE047;border:1px solid rgba(245,196,67,0.45)">🔥 -25%</span>')}
                            </div>
                            <div class="muted small">${isEn ? 'Custom bot branding, private shard & API access.' : 'Bot 100% à votre image, Global Banlist & API privée.'}</div>
                            <div class="prem-price-row">
                                <span class="prem-price" style="color:#FDE047">${vPrice}</span>${vOld ? `<span class="muted small" style="text-decoration:line-through;opacity:0.65;margin-left:6px">${vOld}</span>` : ""}
                                <span class="muted small">${perLbl}</span>
                            </div>
                            <ul class="prem-perks">
                                <li><span>👑</span><span><strong>${billing === 'lifetime' ? (isEn ? 'Lifetime Account • Up to 25 servers forever!' : 'Compte À Vie • Jusqu\'à 25 serveurs à vie !') : (isEn ? 'Account Plan • Up to 10 servers' : 'Abonnement Compte • Jusqu\'à 10 serveurs au choix')}</strong></span></li>
                                ${billing === 'lifetime' ? `<li class="prem-lt-perk"><span>💎</span><span><strong>${isEn ? 'LIFETIME EXCLUSIVE:' : 'EXCLUSIF À VIE :'}</strong> ${isEn ? 'Diamond Badge + Zero Watermark + AI Beta v11+ + 2 Free 7d Keys + Priority VIP' : 'Badge Diamant + Zero Watermark + Bêta IA v11+ + 2 Clés 7j offertes + Support VIP'}</span></li>` : ''}
                                <li><span>🤖</span><span><strong>${isEn ? 'Custom Bot Branding' : 'Bot Personnalisé'}</strong> (${isEn ? 'Nickname, Color & Footer' : 'Surnom, Couleur & Footer'})</span></li>
                                <li><span>⚡</span><span>${isEn ? 'Hourly Cloud Auto-Backups + Dedicated Priority' : 'Backups Cloud Auto 1h + Priorité Serveur Dédié'}</span></li>
                                <li><span>🛡️</span><span>${isEn ? 'Predictive AI Anti-Raid + Cross-Server Global Banlist' : 'Anti-Raid IA Prédictif + Global Banlist Inter-Serveurs'}</span></li>
                                <li><span>🔗</span><span>${isEn ? 'Private REST API & Webhooks (Tebex, FiveM, Roblox)' : 'API REST Privée & Webhooks (Tebex, FiveM, Roblox)'}</span></li>
                                <li><span>🎙️</span><span>${isEn ? 'Auto Voice Recap + 24/7 Priority VIP Support' : 'Récapitulatif Vocal Auto + Support VIP Prioritaire 24/7'}</span></li>
                            </ul>
                            <button type="button" class="btn btn-vip-gold btn-full" data-open-paypal="vip">👑 ${isEn ? 'Unlock VIP Elite' : 'Activer VIP Elite'} (${vPrice})</button>
                        </div>
                    </section>

                    <!-- LUXURY LIFETIME SPOTLIGHT BANNER -->
                    <section class="prem-lifetime-banner">
                        <div style="max-width:560px">
                            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px">
                                <span class="badge" style="background:rgba(245,196,67,0.2);color:#FDE047;border:1px solid rgba(245,196,67,0.5)">💎 ${isEn ? 'DIAMOND LIFETIME EDITION' : 'ÉDITION DIAMANT À VIE'}</span>
                                <span class="badge badge-success">♾️ ${isEn ? 'ZERO RENEWAL • FOREVER' : '0 RENOUVELLEMENT • À VIE'}</span>
                            </div>
                            <h2 style="margin:0 0 6px;font-size:1.35rem;font-weight:900;color:#fff">♾️ ${isEn ? 'Pay Once, Keep ShieldGuard Forever' : 'Payez Une Seule Fois, Gardez ShieldGuard À Vie'}</h2>
                            <p class="muted small" style="margin:0;line-height:1.55">
                                ${isEn
                                    ? `Lock in permanent account access with every future update included — unlock 5 servers forever (Premium Lifetime ${premLtPrice}) or 25 servers forever with Zero Watermark, Diamond Lifetime Badge, Beta v11+, 2 Gift Keys & Priority VIP 24/7 (VIP Elite Lifetime ${vipLtPrice}).`
                                    : `Débloquez un accès permanent à vie avec toutes les futures mises à jour incluses — débloquez 5 serveurs à vie (Premium À Vie ${premLtPrice}) ou 25 serveurs à vie avec Zero Watermark, Badge Diamant 💎, Bêta v11+, 2 Clés Cadeaux & Support VIP 24/7 (VIP Elite À Vie ${vipLtPrice}).`}
                            </p>
                        </div>
                        <div class="prem-lifetime-actions">
                            <button type="button" class="btn btn-primary" data-open-lifetime="premium">⚡ ${isEn ? 'Premium Lifetime' : 'Premium À Vie'} — ${premLtPrice}</button>
                            <button type="button" class="btn btn-vip-gold" data-open-lifetime="vip">👑 ${isEn ? 'VIP Elite Lifetime' : 'VIP Elite À Vie'} — ${vipLtPrice}</button>
                        </div>
                    </section>

                    <!-- 6 EXCLUSIVITÉS RÉSERVÉES AU LIFETIME (INDISPONIBLES EN MENSUEL/ANNUEL) -->
                    <div class="section-head" style="margin-bottom:14px">
                        <div>
                            <h2 style="margin:0 0 4px;font-size:1.2rem">💎 ${isEn ? '6 Exclusive Perks Reserved ONLY for Lifetime' : '6 Avantages Exclusifs Réservés Uniquement au Lifetime (À Vie)'}</h2>
                            <div class="muted small">${isEn ? 'Perks you cannot get with Monthly or Yearly subscriptions.' : 'Des avantages uniques que les abonnements mensuels et annuels n\'ont pas.'}</div>
                        </div>
                    </div>
                    <section class="prem-lt-grid">
                        ${[
                            ['♾️', isEn ? 'Bonus Server Slots (5 / 25)' : 'Slots Serveurs Bonus (5 ou 25)', isEn ? 'Unlock 5 servers forever with Premium Lifetime (instead of 3) or 25 servers forever with VIP Lifetime (instead of 10).' : 'Passez de 3 à 5 serveurs à vie en Premium Lifetime, et de 10 à 25 serveurs à vie en VIP Elite Lifetime !'],
                            ['🏅', isEn ? 'Diamond Lifetime Badge 💎' : 'Badge Diamant À Vie 💎', isEn ? 'Permanent exclusive Diamond badge on your Web Dashboard, Topbar, /level rank cards & support tickets.' : 'Badge Diamant exclusif permanent sur votre Dashboard, Topbar, cartes /level rank et tickets support.'],
                            ['🔐', isEn ? 'Full White-Label (Zero Watermark)' : 'Mode Marque Blanche (Zero Watermark)', isEn ? 'Remove ShieldGuard branding from your embeds, announcements & ticket footers — 100% your server identity.' : 'Retirez la signature ShieldGuard sur vos embeds, annonces & tickets — 100 % à l\'image de votre serveur.'],
                            ['🚀', isEn ? 'Lifetime Beta Access (v11, v12+)' : 'Accès Bêta Privé à Vie (v11, v12+)', isEn ? 'Get every future AI feature, module & major ShieldGuard release early with zero extra cost forever.' : 'Accédez en avant-première à tous les futurs modules IA et mises à jour majeures sans jamais repayer.'],
                            ['💾', isEn ? 'Permanent Unlimited Cloud Backups' : 'Backups Cloud MySQL Illimitées', isEn ? 'Never lose a single backup, role or channel configuration with permanent cloud retention.' : 'Conservation permanente illimitée de vos sauvegardes, rôles, salons et configs dans le Cloud MySQL.'],
                            ['🎁', isEn ? '2 Gift Keys + Priority VIP Support' : '2 Clés Cadeaux + Support VIP 24/7', isEn ? 'VIP Lifetime includes 2 free 7-Day keys to gift to friends + dedicated 24/7 priority VIP support.' : 'VIP À Vie inclut 2 clés 7 jours offertes à partager + accès prioritaire 24/7 au support VIP dédié.']
                        ].map(([ico, title, desc]) => `
                            <div class="prem-lt-card">
                                <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
                                    <span style="font-size:1.25rem">${ico}</span>
                                    <strong style="font-size:0.9rem;color:#FEF08A">${title}</strong>
                                </div>
                                <div class="muted small" style="line-height:1.5">${desc}</div>
                            </div>
                        `).join('')}
                    </section>

                    <!-- 10 EXCLUSIVE UPCOMING FEATURES -->
                    <div class="section-head" style="margin-bottom:18px">
                        <div>
                            <h2 style="margin:0 0 4px">🚀 ${isEn ? '10 Exclusive Features Coming to Premium & VIP' : '10 Fonctions Exclusives Débloquées sur votre Compte Premium & VIP'}</h2>
                            <div class="muted small">${isEn ? 'Unlocked instantly across all your Discord servers the second your account is upgraded.' : 'Débloquées instantanément sur votre compte Discord dès l\'activation (sur tous vos serveurs).'}</div>
                        </div>
                    </div>
                    <section class="prem-feat-grid">
                        ${EXCLUSIVE_FEATURES.map(f => `
                            <div class="prem-feat-card">
                                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
                                    <span style="font-size:1.35rem">${f.ico}</span>
                                    <div style="display:flex;gap:5px">
                                        <span class="badge badge-info" style="font-size:0.64rem">${f.tag}</span>
                                        <span class="badge" style="font-size:0.64rem;${f.tier === 'VIP ELITE' ? 'background:rgba(245,196,67,0.16);color:#FDE047;border:1px solid rgba(245,196,67,0.35)' : 'background:rgba(244,63,94,0.14);color:#FDA4AF;border:1px solid rgba(244,63,94,0.3)'}">${f.tier}</span>
                                    </div>
                                </div>
                                <div style="font-weight:700;font-size:0.94rem;color:#fff;margin-bottom:6px">${esc(f.title)}</div>
                                <div class="muted small" style="line-height:1.5">${esc(f.desc)}</div>
                            </div>
                        `).join('')}
                    </section>

                    <!-- COMPARISON MATRIX -->
                    <div class="prem-table-wrap">
                        <table class="prem-table">
                            <thead>
                                <tr>
                                    <th>${isEn ? 'Feature' : 'Fonctionnalité'}</th>
                                    <th>🛡️ Starter</th>
                                    <th>⚡ Premium</th>
                                    <th style="color:#FDE047">👑 VIP Elite</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${[
                                    [isEn ? 'Account-Linked Servers' : 'Serveurs liés au Compte', isEn ? 'Unlimited (Base)' : 'Illimité (Base)', isEn ? '3 Premium Servers' : '3 serveurs Premium', isEn ? '10 VIP Servers' : '10 serveurs VIP'],
                                    [isEn ? 'AI Auto-Moderation (Toxicity & Scam)' : 'Auto-Modération IA (Toxicité & Arnaques)', '—', '✅', '✅'],
                                    [isEn ? 'Audio Quality & Live DSP Filters' : 'Qualité Audio & Filtres DSP (BassBoost/8D)', 'Standard', '320 kbps + DSP', isEn ? '320 kbps + Priority' : '320 kbps + Prioritaire'],
                                    [isEn ? 'Custom Playlists Limit' : 'Playlists Custom par serveur', '15', isEn ? 'Unlimited' : 'Illimitées', isEn ? 'Unlimited' : 'Illimitées'],
                                    [isEn ? 'Cloud Auto-Backups' : 'Backups Cloud Automatiques', isEn ? 'Manual (15)' : 'Manuel (15)', isEn ? 'Auto 6h (Unlimited)' : 'Auto 6h (Illimité)', isEn ? 'Auto 1h + Selective' : 'Auto 1h + Sélectif'],
                                    [isEn ? 'Animated GIF Welcome & Rank Cards' : 'Cartes Bienvenue & Rang GIF Animées', 'PNG HD', '✅ GIF HD', isEn ? '✅ 4K GIF + Fonts' : '✅ GIF 4K + Polices'],
                                    [isEn ? 'Custom Bot Branding (Name & Avatar)' : 'Bot Personnalisé (Nom, Avatar, Statut)', '—', '—', isEn ? '✅ Full' : '✅ Complet'],
                                    [isEn ? 'Dedicated Private Shard (<15ms)' : 'Shard Privé Dédié (<15ms)', '—', '—', '✅ 99.99% SLA'],
                                    [isEn ? 'Private API & FiveM / Roblox Webhooks' : 'API Privée & Webhooks FiveM / Roblox', '—', '—', isEn ? '✅ Unlimited' : '✅ Illimité'],
                                    [isEn ? 'Priority Support 24/7' : 'Support Prioritaire 24/7', 'Standard', isEn ? 'Priority' : 'Prioritaire', '👑 VIP Direct']
                                ].map(([name, a, b, c]) => `
                                    <tr>
                                        <td style="font-weight:600;color:#f4f4f5">${name}</td>
                                        <td class="muted">${a}</td>
                                        <td>${b}</td>
                                        <td style="color:#FDE047;font-weight:600">${c}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>

                    <!-- FAQ ABONNEMENTS & PAIEMENTS -->
                    <section style="margin-top:34px;margin-bottom:26px">
                        <div class="section-head" style="margin-bottom:14px">
                            <div>
                                <h2 style="margin:0 0 4px">❓ ${isEn ? 'Subscriptions & Payments FAQ' : 'Questions Fréquentes — Abonnements & Paiements'}</h2>
                                <div class="muted small">${isEn ? 'Everything you need to know about PayPal, Card payments and instant activation.' : 'Tout savoir sur le paiement sécurisé PayPal, la carte bancaire et l\'activation instantanée.'}</div>
                            </div>
                        </div>
                        <div class="grid-2" style="gap:12px">
                            ${[
                                [isEn ? '⚡ How fast is activation?' : '⚡ En combien de temps mon serveur est activé ?', isEn ? 'Activation is 100% automatic in under 3 seconds right after PayPal confirmation, with an official Discord DM receipt.' : 'L\'activation est 100 % automatique en moins de 3 secondes dès la validation PayPal, accompagnée d\'un reçu officiel par MP Discord.'],
                                [isEn ? '💳 Can I pay by Card without a PayPal account?' : '💳 Puis-je payer par Carte Bancaire sans compte PayPal ?', isEn ? 'Yes! PayPal Smart Checkout accepts Visa, Mastercard & Debit cards directly without creating a PayPal account.' : 'Oui ! PayPal Smart Checkout accepte directement Visa, Mastercard et cartes de débit, même sans compte PayPal.'],
                                [isEn ? '🔒 Are there hidden recurring charges?' : '🔒 Y a-t-il des prélèvements cachés ?', isEn ? 'Never. You pay once for 30 days or 365 days and can renew whenever you want from your Dashboard.' : 'Jamais. Vous payez uniquement pour la durée choisie (30 jours ou 365 jours) et prolongez librement quand vous le souhaitez.'],
                                [isEn ? '🔑 How do license keys work?' : '🔑 Comment utiliser une clé de licence ?', isEn ? 'Enter your key (SG-PREM-... or SG-VIP-...) in the checkout modal, in Dashboard → Premium & VIP, or via /premium activate on Discord.' : 'Entrez votre clé (SG-PREM-... ou SG-VIP-...) dans la fenêtre de paiement, dans Dashboard → Premium & VIP ou via /premium activate sur Discord.']
                            ].map(([q, a]) => `
                                <details class="sg-faq-item">
                                    <summary>${q}</summary>
                                    <p class="muted small" style="margin:8px 0 0;line-height:1.55">${a}</p>
                                </details>
                            `).join('')}
                        </div>
                    </section>

                    <!-- LIVE VIP OPEN BANNER -->
                    <section class="prem-waitlist-banner">
                        <div style="max-width:580px">
                            <div style="font-weight:800;font-size:1.15rem;color:#fff;margin-bottom:4px">👑 ${isEn ? 'ShieldGuard VIP is LIVE — Instant 24/7 Activation!' : 'ShieldGuard VIP est OUVERT — Activation Instantanée 24/7 !'}</div>
                            <div class="muted small">${isEn ? 'Unlock all Pro & Ultimate features right now on your Discord server with automatic activation and priority staff support.' : 'Débloquez toutes les fonctionnalités Pro & Ultimate dès maintenant sur votre serveur Discord avec activation automatique et support prioritaire.'}</div>
                        </div>
                        <div style="display:flex;gap:10px;flex-wrap:wrap">
                            <button type="button" class="btn btn-primary" id="btn-vip-waitlist">👑 ${isEn ? 'Choose a VIP Plan' : 'Activer ShieldGuard VIP'}</button>
                            <a href="https://discord.gg/xzFhXQU9WR" target="_blank" rel="noopener" class="btn btn-secondary">💬 ${isEn ? 'Support Server' : 'Serveur Support'}</a>
                        </div>
                    </section>
                </div>
            `;

            $('btn-sub-upgrade-now')?.addEventListener('click', () => {
                const curT = session?.accountSubscription?.tier === 'premium' ? 'vip' : 'premium';
                openPayPalCheckoutModal(curT, billing, activeGuildId);
            });
            $('btn-sub-resume')?.addEventListener('click', async () => {
                try {
                    const tok = localStorage.getItem('sg_auth_token') || '';
                    const dTok = localStorage.getItem('sg_discord_access_token') || '';
                    const res = await fetch(`${CFG.API_URL}/api/account/resume-subscription`, {
                        method: 'POST',
                        credentials: 'include',
                        headers: {
                            'Content-Type': 'application/json',
                            ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
                            ...(dTok ? { 'X-Discord-Token': dTok } : {})
                        },
                        body: JSON.stringify({})
                    });
                    const data = await res.json();
                    if (!res.ok) throw new Error(data.error || 'Erreur reprise');
                    session.accountSubscription = data.accountSubscription;
                    renderNavbarAuth();
                    toast(isEn ? '✅ Subscription resumed! Your plan stays active.' : '✅ Abonnement repris ! Vos avantages restent actifs.');
                    draw();
                } catch (err) { toast(err.message, 'error'); }
            });
            $('btn-sub-cancel-open')?.addEventListener('click', () => {
                const acc = session?.accountSubscription || {};
                const expDate = acc.expiresAt ? new Date(acc.expiresAt).toLocaleDateString(isEn ? 'en-US' : 'fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : null;
                $('sg-cancel-sub-modal')?.remove();
                const cm = document.createElement('div');
                cm.id = 'sg-cancel-sub-modal';
                cm.className = 'modal-backdrop';
                cm.setAttribute('role', 'dialog');
                cm.setAttribute('aria-modal', 'true');
                document.body.appendChild(cm);
                const closeCm = () => cm.remove();
                cm.addEventListener('click', (e) => { if (e.target === cm) closeCm(); });
                let cancelMode = expDate ? 'period_end' : 'immediate';

                const drawCm = () => {
                    cm.innerHTML = `
                        <div class="modal-card sg-bug-modal" style="max-width:520px !important">
                            <div class="sg-ck-topbar">
                                <div>
                                    <h3 style="margin:0;font-size:1.05rem;font-weight:900;color:#fff">🚫 ${isEn ? 'Cancel My Subscription' : 'Annuler mon Abonnement'}</h3>
                                    <div class="muted" style="font-size:0.74rem">${isEn ? 'You are always in full control — cancel cleanly anytime.' : 'Vous gardez le contrôle total — annulation libre à tout moment.'}</div>
                                </div>
                                <button type="button" class="modal-close" id="close-cancel-sub">&times;</button>
                            </div>
                            <div class="modal-body" style="padding:18px 22px;display:flex;flex-direction:column;gap:12px">
                                ${expDate ? `
                                <button type="button" class="sg-ck-tier-btn ${cancelMode === 'period_end' ? 'active' : ''}" data-cm-mode="period_end">
                                    <strong>⏳ ${isEn ? `Cancel at end of period (${expDate})` : `Annuler à la fin de la période (${expDate})`}</strong>
                                    <span class="muted" style="font-size:0.74rem">${isEn ? 'Recommended: keep 100% of your perks until expiration. You can resume anytime.' : 'Recommandé : gardez 100 % de vos avantages jusqu\'à l\'échéance. Réactivable en 1 clic.'}</span>
                                </button>` : ''}
                                <button type="button" class="sg-ck-tier-btn ${cancelMode === 'immediate' ? 'active' : ''}" data-cm-mode="immediate" style="${cancelMode === 'immediate' ? 'border-color:#EF4444;background:rgba(239,68,68,0.14)' : ''}">
                                    <strong style="color:#FCA5A5">⚡ ${isEn ? 'Cancel immediately' : 'Annuler immédiatement'}</strong>
                                    <span class="muted" style="font-size:0.74rem">${isEn ? 'Switch back to Free Starter right now and release your server slots.' : 'Repasse tout de suite votre compte sur le plan gratuit Starter et libère vos serveurs.'}</span>
                                </button>
                                <div>
                                    <label class="form-label" style="margin-bottom:5px">${isEn ? 'Reason (optional)' : 'Raison (optionnel)'}</label>
                                    <select id="cm-reason" class="select">
                                        <option value="">${isEn ? '— Prefer not to say —' : '— Préfère ne pas répondre —'}</option>
                                        <option value="price">${isEn ? 'Too expensive' : 'Trop cher'}</option>
                                        <option value="not_needed">${isEn ? 'No longer needed' : 'Je n\'en ai plus besoin'}</option>
                                        <option value="testing">${isEn ? 'Just testing' : 'Simple test'}</option>
                                        <option value="other">${isEn ? 'Other' : 'Autre'}</option>
                                    </select>
                                </div>
                                <div style="display:flex;justify-content:flex-end;gap:8px;padding-top:6px">
                                    <button type="button" class="btn btn-secondary" id="btn-cm-keep">${isEn ? 'Keep My Plan' : 'Garder mon Abonnement'}</button>
                                    <button type="button" class="btn btn-danger" id="btn-cm-confirm">${isEn ? 'Confirm Cancellation' : 'Confirmer l\'Annulation'}</button>
                                </div>
                            </div>
                        </div>
                    `;
                    cm.querySelector('#close-cancel-sub')?.addEventListener('click', closeCm);
                    cm.querySelector('#btn-cm-keep')?.addEventListener('click', closeCm);
                    cm.querySelectorAll('[data-cm-mode]').forEach(b => b.addEventListener('click', () => { cancelMode = b.getAttribute('data-cm-mode'); drawCm(); }));
                    cm.querySelector('#btn-cm-confirm')?.addEventListener('click', async () => {
                        const btn = cm.querySelector('#btn-cm-confirm');
                        if (btn) btn.disabled = true;
                        try {
                            const tok = localStorage.getItem('sg_auth_token') || '';
                            const dTok = localStorage.getItem('sg_discord_access_token') || '';
                            const res = await fetch(`${CFG.API_URL}/api/account/cancel-subscription`, {
                                method: 'POST',
                                credentials: 'include',
                                headers: {
                                    'Content-Type': 'application/json',
                                    ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
                                    ...(dTok ? { 'X-Discord-Token': dTok } : {})
                                },
                                body: JSON.stringify({ immediate: cancelMode === 'immediate', reason: cm.querySelector('#cm-reason')?.value || '' })
                            });
                            const data = await res.json();
                            if (!res.ok) throw new Error(data.error || 'Erreur annulation');
                            session.accountSubscription = data.accountSubscription;
                            closeCm();
                            renderNavbarAuth();
                            toast(cancelMode === 'immediate'
                                ? (isEn ? '✅ Subscription cancelled immediately.' : '✅ Abonnement annulé immédiatement.')
                                : (isEn ? `✅ Cancellation scheduled for ${expDate}.` : `✅ Annulation programmée pour le ${expDate}.`));
                            draw();
                        } catch (err) {
                            toast(err.message, 'error');
                            if (btn) btn.disabled = false;
                        }
                    });
                };
                drawCm();
            });
            root.querySelectorAll('[data-bill]').forEach(btn => {
                btn.addEventListener('click', () => {
                    billing = btn.getAttribute('data-bill');
                    window._sgPremBilling = billing;
                    draw();
                });
            });
            root.querySelectorAll('[data-set-currency]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const nextCur = btn.getAttribute('data-set-currency');
                    if (!nextCur || !SITE_CURRENCIES[nextCur]) return;
                    activeCurrency = nextCur;
                    localStorage.setItem('sg_currency', nextCur);
                    draw();
                });
            });
            root.querySelectorAll('[data-open-paypal]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const tier = btn.getAttribute('data-open-paypal');
                    openPayPalCheckoutModal(tier, billing, activeGuildId);
                });
            });
            root.querySelectorAll('[data-open-paypal-7d]').forEach(btn => {
                btn.addEventListener('click', () => {
                    openPayPalCheckoutModal('premium', 'weekly', activeGuildId);
                });
            });
            root.querySelectorAll('[data-open-lifetime]').forEach(btn => {
                btn.addEventListener('click', () => {
                    openPayPalCheckoutModal(btn.getAttribute('data-open-lifetime'), 'lifetime', activeGuildId);
                });
            });
            root.querySelectorAll('[data-prem-slot-gid]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const guildId = btn.getAttribute('data-prem-slot-gid');
                    const active = btn.getAttribute('data-prem-slot-next') === 'true';
                    try {
                        const tok = localStorage.getItem('sg_auth_token') || '';
                        const dTok = localStorage.getItem('sg_discord_access_token') || '';
                        const res = await fetch(`${CFG.API_URL}/api/account/assign-guild`, {
                            method: 'POST',
                            credentials: 'include',
                            headers: {
                                'Content-Type': 'application/json',
                                ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
                                ...(dTok ? { 'X-Discord-Token': dTok } : {})
                            },
                            body: JSON.stringify({ guildId, active })
                        });
                        const data = await res.json();
                        if (!res.ok) throw new Error(data.error || 'Erreur slot serveur');
                        session.accountSubscription = data.accountSubscription;
                        toast(active
                            ? (isEn ? '⚡ Slot activated on this server!' : '⚡ Slot activé sur ce serveur !')
                            : (isEn ? '🔄 Slot freed! You can assign it to another server.' : '🔄 Slot libéré ! Attribuez-le à un autre serveur.'));
                        draw();
                    } catch (err) { toast(err.message, 'error'); }
                });
            });
                        $('btn-prem-page-redeem')?.addEventListener('click', async () => {
                const key = ($('prem-page-key')?.value || '').trim();
                if (!key) return toast(isEn ? 'Enter your license key (SG-PREM-... or SG-VIP-...)' : 'Entrez votre clé de licence (SG-PREM-... ou SG-VIP-...)', 'error');
                if (!session?.user) { openConnectModal(); return; }
                const targetGuild = activeGuildId || session.guilds?.find(g => g.botPresent || g.botInGuild)?.id || session.guilds?.[0]?.id;
                if (!targetGuild) return toast(isEn ? 'Add ShieldGuard to a server first.' : 'Ajoutez ShieldGuard sur un serveur d\'abord.', 'error');
                try {
                    await API.saveGuildSection(targetGuild, 'actions', { action: 'premium_redeem_key', key });
                    toast(isEn ? '🎉 License activated on your account!' : '🎉 Licence activée sur votre compte Discord !');
                    if ($('prem-page-key')) $('prem-page-key').value = '';
                } catch (err) { toast(err.message, 'error'); }
            });
                        $('btn-vip-waitlist')?.addEventListener('click', () => {
                window.scrollTo({ top: 0, behavior: 'smooth' });
            });
        };

        draw();
    }

    // ==========================================
    // 💳 PAYPAL SMART PAYMENTS CHECKOUT (LIVE)
    // ==========================================
    let paypalSdkPromise = null;
    let paypalSdkCurrency = null;
    function loadPayPalSdk(clientId, currency = 'CAD') {
        const curCode = SITE_CURRENCIES[currency]?.code || 'USD';
        if (window.paypal?.Buttons && paypalSdkCurrency === curCode) return Promise.resolve(window.paypal);
        if (paypalSdkPromise && paypalSdkCurrency === curCode) return paypalSdkPromise;
        document.querySelectorAll('script[data-sg-paypal-sdk]').forEach(el => el.remove());
        try { delete window.paypal; } catch { window.paypal = undefined; }
        paypalSdkCurrency = curCode;
        paypalSdkPromise = new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.setAttribute('data-sg-paypal-sdk', curCode);
            s.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&currency=${encodeURIComponent(curCode)}&intent=capture&disable-funding=paylater,credit`;
            s.async = true;
            s.onload = () => (window.paypal?.Buttons ? resolve(window.paypal) : reject(new Error('PayPal SDK indisponible')));
            s.onerror = () => { paypalSdkPromise = null; paypalSdkCurrency = null; reject(new Error('Impossible de charger le SDK PayPal (vérifiez votre bloqueur de pub).')); };
            document.head.appendChild(s);
        });
        return paypalSdkPromise;
    }

    async function openPayPalCheckoutModal(initTier = 'premium', billingCycle = 'monthly', preselectedGuildId = null) {
        const isEn = lang === 'en';
        if (!session?.user) {
            toast(isEn ? '🔐 Please sign in with Discord first to select your server.' : '🔐 Connectez-vous avec Discord pour activer votre abonnement.');
            openConnectModal();
            return;
        }
        const botGuilds = (session.guilds || []).filter(g => g.botPresent || g.botInGuild);
        const allGuilds = botGuilds.length ? botGuilds : (session.guilds || []);
        let selectedGuild = preselectedGuildId || allGuilds[0]?.id || '';
        let tier = initTier === 'vip' ? 'vip' : 'premium';
        let currentCycle = ['weekly', 'monthly', 'yearly', 'lifetime'].includes(billingCycle) ? billingCycle : 'monthly';
        let payTab = 'paypal'; // 'paypal' | 'key'
        let appliedPromo = '';

        const prices = {
            premium: { weekly: 3.00, monthly: 3.74, yearly: 33.74, lifetime: 89.99, label: '⚡ ShieldGuard Premium', accent: '#38BDF8' },
            vip: { weekly: 4.49, monthly: 7.49, yearly: 67.49, lifetime: 179.99, label: '👑 ShieldGuard VIP Elite', accent: '#F5C443' }
        };
        const PROMO_CODES = {
            SHIELD10: { pct: 10, cycles: ['weekly', 'monthly', 'yearly', 'lifetime'] },
            VIP15: { pct: 15, cycles: ['monthly', 'yearly', 'lifetime'] },
            LIFETIME20: { pct: 20, cycles: ['lifetime'] }
        };
        const cachedBilling = API.getCachedStats?.()?.billing || {};
        const clientId = cachedBilling.paypalClientId || CFG.PAYPAL_CLIENT_ID || '';
        const ppEmail = cachedBilling.paypalEmail || CFG.PAYPAL_EMAIL || 'jdp8532@gmail.com';

        $('sg-paypal-modal')?.remove();
        const modal = document.createElement('div');
        modal.id = 'sg-paypal-modal';
        modal.className = 'modal-backdrop';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        document.body.appendChild(modal);
        const closeModal = () => modal.remove();
        modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

        const renderModalContent = async () => {
            const curMeta = getCurrencyMeta(activeCurrency);
            const planMeta = prices[tier] || prices.premium;
            const baseUsd = Number(planMeta[currentCycle] || 3.74);
            const baseNum = convertUsd(baseUsd, curMeta.code);
            const promoObj = PROMO_CODES[appliedPromo];
            const discountPct = (promoObj && promoObj.cycles.includes(currentCycle)) ? promoObj.pct : 0;
            const finalNum = Number((baseNum * (1 - discountPct / 100)).toFixed(2));
            const amount = finalNum.toFixed(2);
            const finalUsd = Number((baseUsd * (1 - discountPct / 100)).toFixed(2));
            const otherRates = ['CAD', 'EUR', 'USD', 'CHF', 'GBP']
                .filter(code => code !== curMeta.code)
                .slice(0, 3)
                .map(code => formatMoney(finalUsd, code))
                .join(' • ');
            const slotsCount = currentCycle === 'lifetime' ? (tier === 'vip' ? 25 : 5) : (tier === 'vip' ? 10 : 3);

            const periodTxt = currentCycle === 'lifetime'
                ? (isEn ? '♾️ Lifetime (One-Time • Forever)' : '♾️ À Vie (Paiement Unique • Permanent)')
                : (currentCycle === 'yearly'
                    ? (isEn ? '1 Year (365 days • -25%)' : '1 An (365 jours • -25%)')
                    : (currentCycle === 'weekly'
                        ? (isEn ? '7-Day Pass / License Key' : 'Clé / Pass 7 Jours')
                        : (isEn ? '1 Month (30 days)' : '1 Mois (30 jours)')));
            const fallbackDirectUrl = `https://www.paypal.com/cgi-bin/webscr?cmd=_xclick&business=${encodeURIComponent(ppEmail)}&item_name=${encodeURIComponent(`${planMeta.label} (${periodTxt})`)}&amount=${encodeURIComponent(amount)}&currency_code=${encodeURIComponent(curMeta.code)}`;

            const discountVal = Number((baseNum - finalNum).toFixed(2));
            const tierPerks = tier === 'vip'
                ? [
                    isEn ? `${slotsCount} Discord servers on your account` : `${slotsCount} serveurs Discord sur votre compte`,
                    isEn ? 'Custom Bot Branding (Name, Avatar, Banner)' : 'Bot 100% Personnalisé (Nom, Avatar, Statut)',
                    isEn ? 'AI Auto-Mod + Predictive Anti-Raid & Global Banlist' : 'Auto-Mod IA + Anti-Raid Prédictif & Global Banlist',
                    isEn ? 'Private REST API (Tebex/FiveM/Roblox) + Hourly Backups' : 'API Privée (Tebex/FiveM/Roblox) + Backups 1h',
                    ...(currentCycle === 'lifetime' ? [isEn ? '💎 Diamond Badge + Zero Watermark + 2 Free 7d Keys' : '💎 Badge Diamant + Zero Watermark + 2 Clés 7j offertes'] : [])
                ]
                : [
                    isEn ? `${slotsCount} Discord servers on your account` : `${slotsCount} serveurs Discord sur votre compte`,
                    isEn ? 'AI Auto-Moderation (Anti-Toxicity & Anti-Scam)' : 'Auto-Modération IA (Anti-Toxicité & Anti-Scam)',
                    isEn ? 'Hi-Fi 320kbps Audio + 10-Band EQ & Auto-DJ 24/7' : 'Audio Hi-Fi 320 kbps + EQ 10 bandes & Auto-DJ 24/7',
                    isEn ? 'Auto Cloud Backups (6h) + Unlimited HTML Transcripts' : 'Backups Cloud Auto (6h) + Transcripts HTML Illimités',
                    ...(currentCycle === 'lifetime' ? [isEn ? '💎 Diamond Badge + Zero Watermark + Beta v11+' : '💎 Badge Diamant + Zero Watermark + Accès Bêta v11+'] : [])
                ];

            modal.innerHTML = `
                <div class="modal-card sg-checkout-studio ${tier === 'vip' ? 'is-vip' : ''}">
                    <div class="sg-ck-topbar">
                        <div style="display:flex;align-items:center;gap:10px;min-width:0">
                            <img src="assets/logo.png" alt="ShieldGuard" style="width:32px;height:32px;border-radius:9px;border:1px solid rgba(56,189,248,0.35)">
                            <div>
                                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                                    <h3 style="margin:0;font-size:1.05rem;font-weight:900;color:${tier === 'vip' ? '#FDE047' : '#fff'}">${isEn ? 'ShieldGuard Secure Checkout' : 'Paiement Sécurisé ShieldGuard'}</h3>
                                    <span class="badge badge-success" style="font-size:0.62rem">🔒 TLS 256-BIT</span>
                                </div>
                                <div class="muted" style="font-size:0.74rem">${isEn ? 'Instant automatic activation (<3s) • Account-linked multi-server license' : 'Activation automatique instantanée (<3s) • Licence compte multi-serveurs'}</div>
                            </div>
                        </div>
                        <button type="button" class="modal-close" id="close-paypal-modal">&times;</button>
                    </div>

                    <div class="sg-ck-grid">
                        <!-- COLONNE GAUCHE : CONFIGURATION DU PACK & AVANTAGES -->
                        <div class="sg-ck-left">
                            <div class="sg-ck-label">1. ${isEn ? 'Choose Your Tier' : 'Choisissez votre Offre'}</div>
                            <div class="sg-ck-tier-row">
                                <button type="button" class="sg-ck-tier-btn ${tier === 'premium' ? 'active' : ''}" data-pp-tier="premium">
                                    <div style="display:flex;justify-content:space-between;align-items:center;width:100%">
                                        <strong>⚡ Premium</strong>
                                        <span class="mono" style="font-size:0.78rem;color:#38BDF8">${formatMoney(prices.premium[currentCycle], curMeta.code)}</span>
                                    </div>
                                    <span class="muted" style="font-size:0.7rem">${currentCycle === 'lifetime' ? '5' : '3'} ${isEn ? 'servers' : 'serveurs'} • IA & Audio DSP</span>
                                </button>
                                <button type="button" class="sg-ck-tier-btn is-vip ${tier === 'vip' ? 'active' : ''}" data-pp-tier="vip">
                                    <div style="display:flex;justify-content:space-between;align-items:center;width:100%">
                                        <strong style="color:#FDE047">👑 VIP Elite</strong>
                                        <span class="mono" style="font-size:0.78rem;color:#FDE047">${formatMoney(prices.vip[currentCycle], curMeta.code)}</span>
                                    </div>
                                    <span class="muted" style="font-size:0.7rem">${currentCycle === 'lifetime' ? '25' : '10'} ${isEn ? 'servers' : 'serveurs'} • White-Label & API</span>
                                </button>
                            </div>

                            <div class="sg-ck-label">2. ${isEn ? 'Billing Cycle' : 'Durée de la Licence'}</div>
                            <div class="sg-ck-cycle-row">
                                <button type="button" class="sg-ck-cycle-btn ${currentCycle === 'weekly' ? 'active' : ''}" data-pp-cycle="weekly">
                                    <strong>🔑 ${isEn ? '7 Days' : '7 Jours'}</strong>
                                    <span>${formatMoney(prices[tier].weekly, curMeta.code)}</span>
                                </button>
                                <button type="button" class="sg-ck-cycle-btn ${currentCycle === 'monthly' ? 'active' : ''}" data-pp-cycle="monthly">
                                    <strong>${isEn ? 'Monthly' : 'Mensuel'}</strong>
                                    <span>${formatMoney(prices[tier].monthly, curMeta.code)}</span>
                                </button>
                                <button type="button" class="sg-ck-cycle-btn ${currentCycle === 'yearly' ? 'active' : ''}" data-pp-cycle="yearly">
                                    <strong>${isEn ? 'Yearly' : 'Annuel'} <em style="color:#4ADE80">-25%</em></strong>
                                    <span>${formatMoney(prices[tier].yearly, curMeta.code)}</span>
                                </button>
                                <button type="button" class="sg-ck-cycle-btn is-lt ${currentCycle === 'lifetime' ? 'active' : ''}" data-pp-cycle="lifetime">
                                    <strong style="color:#FDE047">💎 ${isEn ? 'Lifetime' : 'À Vie'}</strong>
                                    <span>${formatMoney(prices[tier].lifetime, curMeta.code)}</span>
                                </button>
                            </div>

                            <!-- Compte bénéficiaire + 1er serveur -->
                            <div class="sg-ck-account-box">
                                <div style="display:flex;align-items:center;gap:10px;min-width:0">
                                    <img src="${esc(session.user.avatar)}" alt="" style="width:34px;height:34px;border-radius:50%;border:2px solid ${tier === 'vip' ? '#FDE047' : '#38BDF8'};flex-shrink:0">
                                    <div style="min-width:0;flex:1">
                                        <div style="font-weight:800;font-size:0.84rem;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(session.user.globalName || session.user.username)}</div>
                                        <div class="muted" style="font-size:0.71rem">${isEn ? 'Account license' : 'Licence liée au compte'} • <strong style="color:#4ADE80">${slotsCount} ${isEn ? 'server slots' : 'slots serveurs'}</strong></div>
                                    </div>
                                </div>
                                ${allGuilds.length ? `
                                    <div style="display:flex;align-items:center;gap:8px;margin-top:10px;padding-top:9px;border-top:1px solid rgba(255,255,255,0.07)">
                                        <label class="muted" style="font-size:0.73rem;white-space:nowrap">🏰 ${isEn ? '1st server:' : '1er serveur :'}</label>
                                        <select id="pp-guild-select" class="select" style="flex:1;padding:5px 9px;font-size:0.76rem">
                                            ${allGuilds.map(g => `<option value="${esc(g.id)}" ${selectedGuild === g.id ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}
                                        </select>
                                    </div>
                                ` : ''}
                            </div>

                            <!-- Avantages inclus en direct -->
                            <div class="sg-ck-perks-box">
                                <div style="font-size:0.72rem;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;color:#94A3B8;margin-bottom:8px">✨ ${isEn ? 'Included immediately' : 'Débloqué immédiatement'}</div>
                                <ul class="sg-ck-perks">
                                    ${tierPerks.map(p => `<li><span>✓</span><span>${esc(p)}</span></li>`).join('')}
                                </ul>
                            </div>

                            <div class="sg-ck-trust-row">
                                <span>⚡ ${isEn ? 'Instant <3s' : 'Instantané <3s'}</span>
                                <span>🔒 ${isEn ? 'No hidden fees' : '0 frais cachés'}</span>
                                <span>📩 ${isEn ? 'Discord DM receipt' : 'Reçu MP Discord'}</span>
                            </div>
                        </div>

                        <!-- COLONNE DROITE : DEVISE, PROMO, FACTURE & PAIEMENT -->
                        <div class="sg-ck-right">
                            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
                                <div class="sg-ck-label" style="margin:0">🌍 ${isEn ? 'Currency' : 'Devise'}</div>
                                <div style="display:flex;gap:4px;flex-wrap:wrap">
                                    ${Object.values(SITE_CURRENCIES).map(c => `
                                        <button type="button" class="sg-cur-pill ${activeCurrency === c.code ? 'active' : ''}" data-pp-cur="${c.code}" style="padding:3px 8px;font-size:0.69rem">${c.label}</button>
                                    `).join('')}
                                </div>
                            </div>

                            <!-- Mode de paiement -->
                            <div class="pill-group" style="width:100%;display:grid;grid-template-columns:1fr 1fr">
                                <button type="button" class="pill ${payTab === 'paypal' ? 'active' : ''}" data-pp-tab="paypal">💳 ${isEn ? 'PayPal / Card' : 'PayPal / Carte'}</button>
                                <button type="button" class="pill ${payTab === 'key' ? 'active' : ''}" data-pp-tab="key">🔑 ${isEn ? 'License Key' : 'Clé de Licence'}</button>
                            </div>

                            ${payTab === 'paypal' ? `
                                <!-- Code Promo + Boutons rapides 1-clic -->
                                <div>
                                    <div style="display:flex;gap:6px;align-items:center">
                                        <input type="text" id="pp-promo-input" class="input mono" style="flex:1;padding:7px 10px;font-size:0.78rem;text-transform:uppercase" placeholder="🎟️ ${isEn ? 'Promo code (SHIELD10, VIP15...)' : 'Code promo (SHIELD10, VIP15...)'}" value="${esc(appliedPromo)}">
                                        <button type="button" class="btn btn-secondary btn-sm" id="btn-pp-apply-promo">${isEn ? 'Apply' : 'Appliquer'}</button>
                                    </div>
                                    <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:6px">
                                        <button type="button" class="sg-promo-chip ${appliedPromo === 'SHIELD10' ? 'active' : ''}" data-quick-promo="SHIELD10">🎟️ SHIELD10 (-10%)</button>
                                        ${currentCycle !== 'weekly' ? `<button type="button" class="sg-promo-chip ${appliedPromo === 'VIP15' ? 'active' : ''}" data-quick-promo="VIP15">🔥 VIP15 (-15%)</button>` : ''}
                                        ${currentCycle === 'lifetime' ? `<button type="button" class="sg-promo-chip ${appliedPromo === 'LIFETIME20' ? 'active' : ''}" data-quick-promo="LIFETIME20">💎 LIFETIME20 (-20%)</button>` : ''}
                                    </div>
                                </div>

                                <!-- Facture détaillée -->
                                <div class="sg-ck-invoice">
                                    <div class="sg-ck-inv-row">
                                        <span>${esc(planMeta.label)} • ${esc(periodTxt)}</span>
                                        <span class="mono">${baseNum.toFixed(2)} ${curMeta.code}</span>
                                    </div>
                                    ${discountPct > 0 ? `
                                        <div class="sg-ck-inv-row is-disc">
                                            <span>🎟️ ${isEn ? 'Promo' : 'Réduction'} (${esc(appliedPromo)} -${discountPct}%)</span>
                                            <span class="mono">-${discountVal.toFixed(2)} ${curMeta.code}</span>
                                        </div>
                                    ` : ''}
                                    <div class="sg-ck-inv-row">
                                        <span>${isEn ? 'Processing & Renewal Fees' : 'Frais & Renouvellement Caché'}</span>
                                        <span class="mono" style="color:#4ADE80">0.00 ${curMeta.code}</span>
                                    </div>
                                    <div class="sg-ck-inv-total">
                                        <div>
                                            <div style="font-weight:800;color:#fff;font-size:0.9rem">${isEn ? 'Total Due' : 'Total à Payer'}</div>
                                            <div class="muted" style="font-size:0.68rem">≈ ${otherRates}</div>
                                        </div>
                                        <div class="mono" style="font-size:1.45rem;font-weight:900;color:${tier === 'vip' ? '#FDE047' : '#fff'}">${amount} <span style="font-size:0.82rem;opacity:0.8">${curMeta.code}</span></div>
                                    </div>
                                </div>

                                <!-- Avertissement MP Discord Ouverts -->
                                <div style="display:flex;gap:8px;align-items:center;padding:8px 11px;border-radius:10px;background:rgba(245,158,11,0.1);border:1px solid rgba(245,158,11,0.3);font-size:0.74rem;line-height:1.35;color:#fde68a">
                                    <span style="font-size:0.95rem;flex-shrink:0">📩</span>
                                    <span>${isEn
                                        ? 'Keep Discord DMs open to receive your official receipt.'
                                        : 'Gardez vos MP Discord ouverts pour recevoir votre reçu officiel.'}</span>
                                </div>

                                <div id="sg-paypal-buttons" style="min-height:52px;display:flex;flex-direction:column;justify-content:center">
                                    <div class="muted small" style="text-align:center">⏳ ${isEn ? 'Loading official PayPal Smart Buttons...' : 'Chargement des boutons sécurisés PayPal...'}</div>
                                </div>

                                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,0.08);font-size:0.72rem" class="muted">
                                    <span>💳 Visa • Mastercard • PayPal • Debit</span>
                                    <a href="${esc(fallbackDirectUrl)}" target="_blank" rel="noopener" style="color:#60a5fa;text-decoration:none;font-weight:700">🔗 PayPal Direct →</a>
                                </div>
                            ` : `
                                <div class="sg-ck-invoice" style="gap:10px">
                                    <div style="font-weight:800;font-size:0.9rem;color:#fff">🔑 ${isEn ? 'Redeem a ShieldGuard License Key' : 'Activer une Clé de Licence ShieldGuard'}</div>
                                    <p class="muted small" style="margin:0;line-height:1.5">${isEn ? 'Enter your 7-Day, Premium, VIP or Lifetime key below to unlock all perks instantly on your Discord account.' : 'Entrez votre clé 7 Jours, Premium, VIP ou À Vie ci-dessous pour débloquer instantanément tous vos avantages sur votre compte.'}</p>
                                    <input type="text" id="pp-modal-key-input" class="input mono" placeholder="SG-PREM-XXXX-XXXX-XXXX">
                                    <button type="button" class="btn btn-primary btn-full" id="btn-pp-modal-redeem">⚡ ${isEn ? 'Activate Key Instantly' : 'Activer la Clé Instantanément'}</button>
                                </div>
                            `}
                        </div>
                    </div>
                </div>
            `;

            $('close-paypal-modal')?.addEventListener('click', closeModal);
            $('pp-guild-select')?.addEventListener('change', (e) => { selectedGuild = e.target.value; });
            modal.querySelectorAll('[data-pp-tab]').forEach(b => {
                b.addEventListener('click', () => { payTab = b.getAttribute('data-pp-tab'); renderModalContent(); });
            });
            modal.querySelectorAll('[data-pp-tier]').forEach(b => {
                b.addEventListener('click', () => { tier = b.getAttribute('data-pp-tier'); renderModalContent(); });
            });
            modal.querySelectorAll('[data-pp-cycle]').forEach(b => {
                b.addEventListener('click', () => { currentCycle = b.getAttribute('data-pp-cycle'); renderModalContent(); });
            });
            modal.querySelectorAll('[data-pp-cur]').forEach(b => {
                b.addEventListener('click', () => {
                    const nextCur = b.getAttribute('data-pp-cur');
                    if (!nextCur || !SITE_CURRENCIES[nextCur]) return;
                    activeCurrency = nextCur;
                    localStorage.setItem('sg_currency', nextCur);
                    renderModalContent();
                });
            });
            modal.querySelectorAll('[data-quick-promo]').forEach(b => {
                b.addEventListener('click', () => {
                    const code = b.getAttribute('data-quick-promo');
                    appliedPromo = appliedPromo === code ? '' : code;
                    if (appliedPromo) toast(isEn ? `🎟️ Promo ${appliedPromo} applied!` : `🎟️ Code ${appliedPromo} appliqué !`);
                    renderModalContent();
                });
            });
            $('btn-pp-apply-promo')?.addEventListener('click', () => {
                const code = ($('pp-promo-input')?.value || '').trim().toUpperCase();
                if (!code) { appliedPromo = ''; renderModalContent(); return; }
                const p = PROMO_CODES[code];
                if (!p) return toast(isEn ? 'Invalid promo code.' : 'Code promo invalide.', 'error');
                if (!p.cycles.includes(currentCycle)) {
                    return toast(isEn ? `Code ${code} is valid for Lifetime only!` : `Le code ${code} est réservé à l'offre À Vie (Lifetime) !`, 'error');
                }
                appliedPromo = code;
                toast(`🎟️ Code ${code} appliqué (-${p.pct}%) !`);
                renderModalContent();
            });

            if (payTab === 'key') {
                $('btn-pp-modal-redeem')?.addEventListener('click', async () => {
                    const key = $('pp-modal-key-input')?.value.trim();
                    if (!selectedGuild) return toast(isEn ? 'Select a server.' : 'Sélectionnez un serveur.', 'error');
                    if (!key) return toast(isEn ? 'Enter a license key.' : 'Entrez une clé de licence.', 'error');
                    try {
                        await API.saveGuildSection(selectedGuild, 'actions', { action: 'redeem_license_key', key });
                        closeModal();
                        toast(isEn ? '🎉 License activated!' : '🎉 Abonnement activé avec succès !');
                        activeTab = 'premium_config';
                        window.location.hash = `#dashboard/${selectedGuild}`;
                    } catch (err) { toast(err.message, 'error'); }
                });
                return;
            }

            if (!clientId) {
                const box = $('sg-paypal-buttons');
                if (box) box.innerHTML = `<a href="${esc(fallbackDirectUrl)}" target="_blank" rel="noopener" class="btn btn-primary btn-full">💳 ${isEn ? 'Pay via PayPal' : 'Payer via PayPal'} (${amount} ${curMeta.code})</a>`;
                return;
            }

            try {
                const paypal = await loadPayPalSdk(clientId, curMeta.code);
                const box = $('sg-paypal-buttons');
                if (!box) return;
                box.innerHTML = '';
                paypal.Buttons({
                    style: { layout: 'vertical', color: tier === 'vip' ? 'gold' : 'blue', shape: 'rect', label: 'paypal', height: 42 },
                    createOrder: (_data, actions) => {
                        return actions.order.create({
                            purchase_units: [{
                                description: `${planMeta.label} (${periodTxt}) — Guild ${selectedGuild}`,
                                custom_id: `${selectedGuild}:${tier}:${currentCycle}`,
                                amount: { currency_code: curMeta.code, value: amount }
                            }]
                        });
                    },
                    onApprove: async (data, actions) => {
                        try {
                            const details = await actions.order.capture();
                            const tok = localStorage.getItem('sg_auth_token') || '';
                            const dTok = localStorage.getItem('sg_discord_access_token') || '';
                            const capRes = await fetch(`${CFG.API_URL}/api/billing/paypal/capture`, {
                                method: 'POST',
                                credentials: 'include',
                                headers: {
                                    'Content-Type': 'application/json',
                                    ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
                                    ...(dTok ? { 'X-Discord-Token': dTok } : {})
                                },
                                body: JSON.stringify({
                                    orderId: details.id || data.orderID,
                                    guildId: selectedGuild || '',
                                    tier,
                                    billing: currentCycle,
                                    currency: curMeta.code,
                                    promoCode: appliedPromo || '',
                                    payerEmail: details?.payer?.email_address || ''
                                })
                            });
                            const capJson = await capRes.json();
                            if (!capRes.ok) throw new Error(capJson.message || capJson.error || 'Erreur activation');
                            closeModal();
                            toast(isEn ? `🎉 ${planMeta.label} activated! Check your Discord DMs for your receipt.` : `🎉 ${planMeta.label} activé ! Votre reçu officiel a été envoyé en MP Discord.`);
                            if (capJson.accountSubscription) { session.accountSubscription = capJson.accountSubscription; renderNavbarAuth(); }
                            if (selectedGuild) { activeTab = 'premium_config'; window.location.hash = `#dashboard/${selectedGuild}`; } else { window.location.hash = '#profile'; }
                        } catch (err) {
                            toast(err.message, 'error');
                        }
                    },
                    onError: (err) => {
                        toast(isEn ? `PayPal error: ${err?.message || 'Payment cancelled'}` : `Erreur PayPal : ${err?.message || 'Paiement interrompu'}`, 'error');
                    }
                }).render('#sg-paypal-buttons');
            } catch (err) {
                const box = $('sg-paypal-buttons');
                if (box) {
                    box.innerHTML = `
                        <div class="muted small" style="text-align:center;margin-bottom:8px">${esc(err.message)}</div>
                        <a href="${esc(fallbackDirectUrl)}" target="_blank" rel="noopener" class="btn btn-primary btn-full">💳 ${isEn ? 'Pay via PayPal Direct' : 'Payer via PayPal Direct'} ($${amount} USD)</a>
                    `;
                }
            }
        };

        await renderModalContent();
    }

    // ==========================================
    // 🐛 STUDIO SIGNALEMENT DE BUG (ENVOI DIRECT DISCORD)
    // ==========================================
    function openBugReportModal() {
        const isEn = lang === 'en';
        $('sg-bug-modal')?.remove();
        const modal = document.createElement('div');
        modal.id = 'sg-bug-modal';
        modal.className = 'modal-backdrop';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        document.body.appendChild(modal);

        const closeModal = () => modal.remove();
        modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

        const curRoute = window.location.hash || '#home';
        const curTheme = document.documentElement.getAttribute('data-theme') || 'carbon';
        const viewport = `${window.innerWidth}x${window.innerHeight}`;
        let severity = 'medium';

        const sevList = [
            { id: 'low', col: '#10B981', ico: '🟢', label: isEn ? 'Minor' : 'Mineur', sub: isEn ? 'Visual / typo' : 'Visuel / texte' },
            { id: 'medium', col: '#F59E0B', ico: '🟡', label: isEn ? 'Medium' : 'Moyen', sub: isEn ? 'Annoying bug' : 'Bug gênant' },
            { id: 'high', col: '#F97316', ico: '🟠', label: isEn ? 'High' : 'Important', sub: isEn ? 'Feature broken' : 'Fonction cassée' },
            { id: 'critical', col: '#EF4444', ico: '🔴', label: isEn ? 'Critical' : 'Critique', sub: isEn ? 'Crash / 500' : 'Blocage / 500' }
        ];

        modal.innerHTML = `
            <div class="modal-card sg-bug-modal">
                <div class="sg-ck-topbar">
                    <div style="display:flex;align-items:center;gap:10px">
                        <span style="width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:rgba(239,68,68,0.16);border:1px solid rgba(239,68,68,0.4);font-size:1.15rem">🐛</span>
                        <div>
                            <h3 style="margin:0;font-size:1.05rem;font-weight:900;color:#fff">${isEn ? 'Report a Bug to ShieldGuard Staff' : 'Signaler un Bug au Staff ShieldGuard'}</h3>
                            <div class="muted" style="font-size:0.74rem">${isEn ? 'Sent instantly to our official Discord developer channel.' : 'Envoyé instantanément dans le salon officiel des développeurs Discord.'}</div>
                        </div>
                    </div>
                    <button type="button" class="modal-close" id="close-bug-modal">&times;</button>
                </div>

                <div class="modal-body" id="sg-bug-body" style="padding:18px 22px;display:flex;flex-direction:column;gap:13px">
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
                        <div>
                            <label class="form-label" style="margin-bottom:5px">${isEn ? 'Category' : 'Catégorie'}</label>
                            <select id="bug-category" class="select">
                                <option value="website">🌐 ${isEn ? 'Website / Dashboard' : 'Site Web / Dashboard'}</option>
                                <option value="bot">🤖 ${isEn ? 'Discord Bot / Commands' : 'Bot Discord / Commandes'}</option>
                                <option value="security">🛡️ ${isEn ? 'Security / Anti-Raid' : 'Sécurité / Anti-Raid'}</option>
                                <option value="music">🎵 ${isEn ? 'HD Music Studio' : 'Studio Musique HD'}</option>
                                <option value="tickets">🎫 ${isEn ? 'Tickets / Economy' : 'Tickets / Économie'}</option>
                                <option value="billing">👑 ${isEn ? 'Premium / Billing' : 'Premium / Paiement'}</option>
                                <option value="other">✨ ${isEn ? 'Suggestion / Other' : 'Suggestion / Autre'}</option>
                            </select>
                        </div>
                        <div>
                            <label class="form-label" style="margin-bottom:5px">${isEn ? 'Discord Contact (optional)' : 'Votre Pseudo Discord (optionnel)'}</label>
                            <input type="text" id="bug-contact" class="input" maxlength="80" value="${esc(session?.user ? (session.user.globalName || session.user.username) : '')}" placeholder="${isEn ? '@username' : 'ex: @pseudo'}">
                        </div>
                    </div>

                    <div>
                        <label class="form-label" style="margin-bottom:6px">${isEn ? 'Severity' : 'Niveau de gravité'}</label>
                        <div class="sg-bug-sev-grid" id="bug-sev-grid">
                            ${sevList.map(s => `
                                <button type="button" class="sg-bug-sev-btn ${s.id === severity ? 'active' : ''}" data-bug-sev="${s.id}" style="--sev-col:${s.col}">
                                    <strong>${s.ico} ${s.label}</strong>
                                    <span>${s.sub}</span>
                                </button>
                            `).join('')}
                        </div>
                    </div>

                    <div>
                        <label class="form-label" style="margin-bottom:5px">${isEn ? 'Short Title *' : 'Titre du bug *'}</label>
                        <input type="text" id="bug-title" class="input" maxlength="100" placeholder="${isEn ? 'e.g. Button not responding on Tickets page' : 'ex: Un bouton ne répond pas sur la page Tickets'}">
                    </div>

                    <div>
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px">
                            <label class="form-label" style="margin:0">${isEn ? 'Detailed Description & Steps to Reproduce *' : 'Description détaillée & étapes pour reproduire *'}</label>
                            <span class="muted mono" id="bug-desc-cnt" style="font-size:0.68rem">0 / 1500</span>
                        </div>
                        <textarea id="bug-desc" class="textarea" rows="4" maxlength="1500" placeholder="${isEn ? 'Explain what happened, what you expected, and how to reproduce it...' : 'Expliquez ce qui s\'est passé, sur quelle action et ce que vous attendiez...'}"></textarea>
                    </div>

                    <div>
                        <label class="form-label" style="margin-bottom:5px">🖼️ ${isEn ? 'Screenshot URL (optional)' : 'Lien vers une capture d\'écran (optionnel)'}</label>
                        <input type="url" id="bug-screenshot" class="input" maxlength="500" placeholder="https://...">
                    </div>

                    <div class="sg-bug-ctx-strip">
                        <span>🔍 <strong>${isEn ? 'Auto-attached:' : 'Contexte auto :'}</strong></span>
                        <span class="mono">${esc(curRoute)}</span>
                        <span>•</span>
                        <span class="mono">${esc(lang.toUpperCase())}</span>
                        <span>•</span>
                        <span class="mono">${esc(curTheme)}</span>
                        <span>•</span>
                        <span class="mono">${esc(viewport)}</span>
                    </div>

                    <div style="display:flex;justify-content:flex-end;gap:8px;padding-top:6px">
                        <button type="button" class="btn btn-ghost" id="btn-bug-cancel">${isEn ? 'Cancel' : 'Annuler'}</button>
                        <button type="button" class="btn btn-primary" id="btn-bug-submit">🚀 ${isEn ? 'Send Bug Report' : 'Envoyer le Signalement'}</button>
                    </div>
                </div>
            </div>
        `;

        $('close-bug-modal')?.addEventListener('click', closeModal);
        $('btn-bug-cancel')?.addEventListener('click', closeModal);
        $('bug-sev-grid')?.querySelectorAll('[data-bug-sev]').forEach(btn => {
            btn.addEventListener('click', () => {
                severity = btn.getAttribute('data-bug-sev') || 'medium';
                $('bug-sev-grid').querySelectorAll('[data-bug-sev]').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
            });
        });
        $('bug-desc')?.addEventListener('input', (e) => {
            const cnt = $('bug-desc-cnt');
            if (cnt) cnt.textContent = `${e.target.value.length} / 1500`;
        });
        $('btn-bug-submit')?.addEventListener('click', async () => {
            const title = ($('bug-title')?.value || '').trim();
            const description = ($('bug-desc')?.value || '').trim();
            const category = $('bug-category')?.value || 'website';
            const contact = ($('bug-contact')?.value || '').trim();
            const screenshotUrl = ($('bug-screenshot')?.value || '').trim();

            if (title.length < 3) return toast(isEn ? 'Please enter a short title (min 3 chars).' : 'Veuillez saisir un titre (3 caractères minimum).', 'error');
            if (description.length < 8) return toast(isEn ? 'Please describe the bug (min 8 chars).' : 'Veuillez décrire le bug (8 caractères minimum).', 'error');
            if (screenshotUrl && !/^https?:\/\//i.test(screenshotUrl)) return toast(isEn ? 'Screenshot URL must start with https://' : 'Le lien de capture doit commencer par https://', 'error');

            const btn = $('btn-bug-submit');
            if (btn) { btn.disabled = true; btn.textContent = isEn ? '⏳ Sending...' : '⏳ Envoi en cours...'; }
            try {
                const tok = localStorage.getItem('sg_auth_token') || '';
                const dTok = localStorage.getItem('sg_discord_access_token') || '';
                const base = (CFG.API_URL || window.SHIELDGUARD_CONFIG?.API_URL || '').replace(/\/+$/, '');
                const res = await fetch(`${base}/api/bug-report`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
                        ...(dTok ? { 'X-Discord-Token': dTok } : {})
                    },
                    body: JSON.stringify({
                        category,
                        severity,
                        title,
                        description,
                        screenshotUrl,
                        contact,
                        pageUrl: curRoute,
                        viewport,
                        theme: curTheme,
                        lang,
                        guildId: activeGuildId || ''
                    })
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(data.message || data.error || `HTTP ${res.status}`);

                const bodyEl = $('sg-bug-body');
                if (bodyEl) {
                    bodyEl.innerHTML = `
                        <div style="text-align:center;padding:24px 12px;display:flex;flex-direction:column;align-items:center;gap:12px">
                            <div style="width:58px;height:58px;border-radius:50%;display:grid;place-items:center;background:rgba(16,185,129,0.16);border:2px solid #10B981;font-size:1.7rem">✅</div>
                            <h3 style="margin:0;color:#fff;font-size:1.2rem">${isEn ? 'Bug Report Sent Successfully!' : 'Signalement envoyé avec succès !'}</h3>
                            <span class="badge badge-success mono" style="font-size:0.84rem;padding:5px 14px">${esc(data.id || 'BUG-OK')}</span>
                            <p class="muted small" style="margin:0;max-width:420px;line-height:1.55">
                                ${isEn
                                    ? 'Thank you! Your report has been transmitted directly to the ShieldGuard development channel on Discord.'
                                    : 'Merci ! Votre signalement a été transmis en direct dans le salon dédié des développeurs ShieldGuard sur Discord.'}
                            </p>
                            <button type="button" class="btn btn-primary" id="btn-bug-done" style="margin-top:6px">${isEn ? 'Back to Website' : 'Retour au site'}</button>
                        </div>
                    `;
                    $('btn-bug-done')?.addEventListener('click', closeModal);
                }
                toast(isEn ? `🐛 Report ${data.id || ''} sent to Discord!` : `🐛 Signalement ${data.id || ''} envoyé sur Discord !`);
            } catch (err) {
                toast(err.message || (isEn ? 'Failed to send report' : 'Impossible d\'envoyer le signalement'), 'error');
                if (btn) { btn.disabled = false; btn.textContent = isEn ? '🚀 Send Bug Report' : '🚀 Envoyer le Signalement'; }
            }
        });
    }
    window._sgOpenBugModal = openBugReportModal;

    window._sgJumpToDashTab = (tabId, clickedEl) => {
        if (!tabId) return;
        if (tabId === 'cyberdefense') tabId = 'security';
        document.querySelectorAll('.mee6-nav-item').forEach(n => n.classList.remove('active'));
        if (clickedEl) clickedEl.classList.add('active');
        if (activeGuildId && activeGuildData && $('dash-tab-body') && typeof window._sgSwitchDashTab === 'function' && window.location.hash.startsWith('#dashboard/')) {
            window._sgSwitchDashTab(tabId);
            return;
        }
        localStorage.setItem('sg_pending_dash_tab', tabId);
        const targetGid = activeGuildId
            || localStorage.getItem('sg_last_guild_id')
            || (session?.guilds || []).find(g => g.botPresent)?.id
            || null;
        if (targetGid) {
            window.location.hash = `#dashboard/${targetGid}`;
        } else {
            window.location.hash = '#profile';
        }
    };

    // ==========================================
    // 🚦 SPA ROUTER & INIT
    // ==========================================
    // =========================================================================
    //  PANEL OWNER / FONDATEUR COMMAND CENTER (#owner — Verrouillé 741434579570655332)
    // =========================================================================
    async function renderOwnerPanel() {
        const isEn = lang === 'en';
        const FOUNDER_ID = '741434579570655332';
        if (!session?.user || String(session.user.id) !== FOUNDER_ID) {
            appEl.innerHTML = `
                <div class="container" style="padding:72px 20px;max-width:640px;text-align:center">
                    <div class="card" style="padding:36px 28px;border:1px solid rgba(239,68,68,0.35)">
                        <div style="font-size:2.6rem;margin-bottom:10px">🔐</div>
                        <h2 style="margin:0 0 8px;color:#FCA5A5">${isEn ? 'Restricted Founder Area' : 'Zone Réservée au Fondateur'}</h2>
                        <p class="muted" style="margin:0 0 20px">${isEn ? 'This Command Center is strictly locked to the ShieldGuard Bot Founder account.' : 'Ce Command Center est strictement verrouillé au compte Discord Fondateur de ShieldGuard.'}</p>
                        <a href="#home" class="btn btn-primary">${isEn ? 'Back to Home' : 'Retour à l\'Accueil'}</a>
                    </div>
                </div>
            `;
            return;
        }

        const ownerHeaders = () => {
            const h = { 'Content-Type': 'application/json' };
            const tok = API.getToken?.();
            if (tok) h['Authorization'] = `Bearer ${tok}`;
            const dTok = localStorage.getItem('sg_discord_access_token');
            if (dTok) h['X-Discord-Token'] = dTok;
            return h;
        };

        const ownerFetch = async (path, opts = {}) => {
            const res = await fetch(`${CFG.API_URL}${path}`, {
                ...opts,
                credentials: 'include',
                headers: { ...ownerHeaders(), ...(opts.headers || {}) }
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || `HTTP_${res.status}`);
            return data;
        };

        appEl.innerHTML = `
            <div class="container sg-owner-wrap">
                <div class="card" style="padding:40px;text-align:center">
                    <div style="font-size:2rem;margin-bottom:10px">💎</div>
                    <div style="font-weight:800;color:#F8FAFC">${isEn ? 'Loading Founder Fleet Command Center...' : 'Chargement du Command Center Fondateur en temps réel...'}</div>
                </div>
            </div>
        `;

        let overview = null;
        let ownerKeys = [];
        try {
            const [ovRes, keysRes] = await Promise.all([
                ownerFetch('/api/owner/overview'),
                ownerFetch('/api/owner/keys').catch(() => ({ keys: [] }))
            ]);
            overview = ovRes;
            ownerKeys = Array.isArray(keysRes?.keys) ? keysRes.keys : [];
        } catch (err) {
            appEl.innerHTML = `
                <div class="container sg-owner-wrap">
                    <div class="card" style="padding:36px;text-align:center;border:1px solid rgba(239,68,68,0.35)">
                        <h2 style="color:#FCA5A5">⚠️ ${isEn ? 'Unable to load Owner Command Center' : 'Impossible de charger le Panel Owner'}</h2>
                        <p class="muted">${esc(err.message || 'Erreur réseau')}</p>
                        <button type="button" class="btn btn-primary" onclick="location.reload()">🔄 ${isEn ? 'Retry' : 'Réessayer'}</button>
                    </div>
                </div>
            `;
            return;
        }

        let activeTab = 'fleet';
        let fleetSearch = '';
        let fleetFilter = 'all';
        let autoRefreshOn = true;
        if (window._sgOwnerRefreshTimer) {
            clearInterval(window._sgOwnerRefreshTimer);
            window._sgOwnerRefreshTimer = null;
        }

        const runOwnerAction = async (payload, successMsg) => {
            try {
                const res = await ownerFetch('/api/owner/action', {
                    method: 'POST',
                    body: JSON.stringify(payload)
                });
                toast(typeof successMsg === 'function' ? successMsg(res) : (successMsg || '✅ Action exécutée !'));
                return res;
            } catch (err) {
                toast(`❌ ${err.message || 'Erreur'}`, 'error');
                return null;
            }
        };

        const refreshOverview = async () => {
            try {
                const [ovRes, keysRes] = await Promise.all([
                    ownerFetch('/api/owner/overview'),
                    ownerFetch('/api/owner/keys').catch(() => ({ keys: ownerKeys }))
                ]);
                overview = ovRes;
                ownerKeys = Array.isArray(keysRes?.keys) ? keysRes.keys : ownerKeys;
                paintOwnerUI();
            } catch (err) {
                toast(`❌ ${err.message || 'Refresh failed'}`, 'error');
            }
        };

        const paintOwnerUI = () => {
            const sum = overview?.fleetSummary || {};
            const st = overview?.stats || {};
            const guilds = Array.isArray(overview?.guilds) ? overview.guilds : [];
            const globalBans = Array.isArray(overview?.globalBans) ? overview.globalBans : [];
            const threatsTotal = (sum.totalCyberBlocked || 0) + (sum.totalRaidersNeutralized || 0) + (sum.totalWavesBlocked || 0);
            const securedPct = guilds.length ? Math.round((guilds.filter(g => (g.securityScore || 0) >= 70).length / guilds.length) * 100) : 100;

            const filteredGuilds = guilds.filter((g) => {
                if (fleetSearch) {
                    const q = fleetSearch.toLowerCase();
                    if (!String(g.name || '').toLowerCase().includes(q) && !String(g.id || '').includes(q)) return false;
                }
                if (fleetFilter === 'raid') return g.raidActive || g.lockdownActive;
                if (fleetFilter === 'risk') return (g.securityScore || 0) < 70;
                if (fleetFilter === 'vip') return g.planTier === 'vip' || g.planTier === 'premium';
                return true;
            });

            appEl.innerHTML = `
                <div class="container sg-owner-wrap">
                    <div class="sg-owner-hero">
                        <div class="sg-owner-hero-top">
                            <div>
                                <div class="sg-owner-badge-row">
                                    <span class="sg-owner-crown-pill">💎 ${isEn ? 'FOUNDER COMMAND CENTER' : 'COMMAND CENTER FONDATEUR'}</span>
                                    <span class="sg-owner-live-pill"><span class="live-dot"></span> ${overview?.fallback ? (isEn ? 'CACHE MODE' : 'MODE CACHE') : (isEn ? 'BOT LIVE CONNECTED' : 'BOT CONNECTÉ EN DIRECT')}</span>
                                </div>
                                <h1 class="sg-owner-title">${isEn ? 'ShieldGuard Fleet & Anti-Raid Control' : 'Contrôle Global Flotte & Anti-Raid ShieldGuard'}</h1>
                                <p class="sg-owner-sub">${isEn ? 'Monitor, protect, and secure all Discord servers in real time. Block raiders globally across the entire fleet in one click.' : 'Surveillez, sécurisez et protégez tous les serveurs Discord du bot en temps réel. Stoppez les raids et propagez vos Global Bans sur toute la flotte en 1 clic.'}</p>
                            </div>
                            <div class="sg-owner-emergency-bar">
                                <button type="button" class="btn btn-primary sg-owner-btn-shield" id="owner-btn-shield-all">⚡ ${isEn ? 'Arm 100% Shields (ALL)' : 'Armer 100% Boucliers (TOUS)'}</button>
                                <button type="button" class="btn btn-secondary" id="owner-btn-sync-staff">🛡️ ${isEn ? 'Sync Staff Badges' : 'Sync Badge Staff'}</button>
                                <button type="button" class="btn btn-secondary" id="owner-btn-autorefresh" title="${isEn ? 'Toggle 15s live auto-refresh' : 'Activer/Désactiver actualisation auto 15s'}">${autoRefreshOn ? '🟢 Auto 15s' : '⏸️ Auto Off'}</button>
                                <button type="button" class="btn btn-secondary" id="owner-btn-refresh">🔄 ${isEn ? 'Refresh' : 'Actualiser'}</button>
                            </div>
                        </div>

                        <div class="sg-owner-kpis">
                            <div class="sg-owner-kpi">
                                <span class="sg-owner-kpi-lbl">🏰 ${isEn ? 'Total Servers' : 'Serveurs Flotte'}</span>
                                <strong class="sg-owner-kpi-val">${(sum.totalGuilds || guilds.length).toLocaleString()}</strong>
                                <span class="muted small">${securedPct}% ${isEn ? 'secured (>=70)' : 'sécurisés (>=70)'}</span>
                            </div>
                            <div class="sg-owner-kpi">
                                <span class="sg-owner-kpi-lbl">👥 ${isEn ? 'Protected Members' : 'Membres Protégés'}</span>
                                <strong class="sg-owner-kpi-val">${(sum.totalMembers || 0).toLocaleString()}</strong>
                                <span class="muted small">${isEn ? 'Live across Discord' : 'En direct sur Discord'}</span>
                            </div>
                            <div class="sg-owner-kpi ${(sum.activeRaidsCount || 0) > 0 ? 'sg-owner-kpi-alert' : ''}">
                                <span class="sg-owner-kpi-lbl">🚨 ${isEn ? 'Active Raids' : 'Raids Actifs'}</span>
                                <strong class="sg-owner-kpi-val">${sum.activeRaidsCount || 0}</strong>
                                <span class="muted small">${(sum.activeRaidsCount || 0) > 0 ? (isEn ? 'Immediate action!' : 'Intervention requise !') : (isEn ? 'All clear' : 'R.A.S • Calme')}</span>
                            </div>
                            <div class="sg-owner-kpi">
                                <span class="sg-owner-kpi-lbl">🛡️ ${isEn ? 'Threats Blocked' : 'Menaces Stoppées'}</span>
                                <strong class="sg-owner-kpi-val">${threatsTotal.toLocaleString()}</strong>
                                <span class="muted small">${sum.totalWavesBlocked || 0} ${isEn ? 'raid waves' : 'vagues raid'}</span>
                            </div>
                            <div class="sg-owner-kpi">
                                <span class="sg-owner-kpi-lbl">🌐 Global Banlist</span>
                                <strong class="sg-owner-kpi-val">${(sum.globalBanCount || globalBans.length).toLocaleString()}</strong>
                                <span class="muted small">${sum.globalBanBlocks || 0} ${isEn ? 'blocks' : 'blocages'}</span>
                            </div>
                            <div class="sg-owner-kpi">
                                <span class="sg-owner-kpi-lbl">📡 ${isEn ? 'Bot Health' : 'Santé Bot'}</span>
                                <strong class="sg-owner-kpi-val">${st.ping ?? 0}ms</strong>
                                <span class="muted small">RAM ${st.memoryMB ?? 0} MB</span>
                            </div>
                        </div>
                    </div>

                    <div class="sg-owner-tabs" role="tablist">
                        <button type="button" class="sg-owner-tab ${activeTab === 'fleet' ? 'active' : ''}" data-owner-tab="fleet">🏰 ${isEn ? 'Server Fleet' : 'Flotte Serveurs'} <span class="sg-owner-tab-cnt">${guilds.length}</span></button>
                        <button type="button" class="sg-owner-tab ${activeTab === 'globalban' ? 'active' : ''}" data-owner-tab="globalban">🌐 ${isEn ? 'Global Banlist' : 'Global Banlist Inter-Serveurs'} <span class="sg-owner-tab-cnt">${globalBans.length}</span></button>
                        <button type="button" class="sg-owner-tab ${activeTab === 'keys' ? 'active' : ''}" data-owner-tab="keys">🔑 ${isEn ? 'Licenses & Plans' : 'Clés & Plans VIP'} <span class="sg-owner-tab-cnt">${ownerKeys.length}</span></button>
                        <button type="button" class="sg-owner-tab ${activeTab === 'telemetry' ? 'active' : ''}" data-owner-tab="telemetry">📡 ${isEn ? 'System Telemetry' : 'Télémétrie Système'}</button>
                    </div>

                    ${activeTab === 'fleet' ? `
                        <div class="sg-owner-toolbar">
                            <input type="search" id="owner-fleet-search" class="input" style="max-width:340px" value="${esc(fleetSearch)}" placeholder="${isEn ? 'Search server name or Discord ID...' : 'Rechercher un serveur par nom ou ID...'}">
                            <div class="sg-owner-chips">
                                <button type="button" class="sg-owner-chip ${fleetFilter === 'all' ? 'active' : ''}" data-fleet-filter="all">${isEn ? 'All' : 'Tous'} (${guilds.length})</button>
                                <button type="button" class="sg-owner-chip ${fleetFilter === 'raid' ? 'active' : ''}" data-fleet-filter="raid">🚨 ${isEn ? 'Raid / Lock' : 'En Raid / Lock'} (${guilds.filter(g => g.raidActive || g.lockdownActive).length})</button>
                                <button type="button" class="sg-owner-chip ${fleetFilter === 'risk' ? 'active' : ''}" data-fleet-filter="risk">⚠️ ${isEn ? 'Score < 70' : 'Score < 70'} (${guilds.filter(g => (g.securityScore || 0) < 70).length})</button>
                                <button type="button" class="sg-owner-chip ${fleetFilter === 'vip' ? 'active' : ''}" data-fleet-filter="vip">👑 VIP / Prem (${guilds.filter(g => g.planTier === 'vip' || g.planTier === 'premium').length})</button>
                            </div>
                        </div>

                        <div class="sg-owner-fleet-grid">
                            ${filteredGuilds.length ? filteredGuilds.map((g) => {
                                const sc = Math.max(0, Math.min(100, Number(g.securityScore || 0)));
                                const scColor = sc >= 80 ? '#22C55E' : (sc >= 55 ? '#F59E0B' : '#EF4444');
                                const tierCls = g.planTier === 'vip' ? 'sg-tier-vip' : (g.planTier === 'premium' ? 'sg-tier-prem' : 'sg-tier-free');
                                return `
                                    <div class="sg-owner-guild-card ${g.raidActive ? 'is-raid' : ''}">
                                        <div class="sg-owner-guild-head">
                                            <img src="${esc(g.icon || 'assets/logo.png')}" alt="" class="sg-owner-guild-ico">
                                            <div style="min-width:0;flex:1">
                                                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                                                    <strong class="sg-owner-guild-name">${esc(g.name)}</strong>
                                                    <span class="sg-owner-tier-pill ${tierCls}">${g.planTier === 'vip' ? '👑 VIP' : (g.planTier === 'premium' ? '⚡ PREM' : 'STARTER')}</span>
                                                    ${g.raidActive ? `<span class="sg-owner-raid-pill">🚨 RAID ACTIF</span>` : ''}
                                                    ${g.lockdownActive ? `<span class="sg-owner-lock-pill">🔒 LOCKDOWN</span>` : ''}
                                                </div>
                                                <div class="muted small" style="display:flex;gap:10px;flex-wrap:wrap;margin-top:3px">
                                                    <span style="cursor:pointer" data-copy-id="${esc(g.id)}" title="${isEn ? 'Click to copy ID' : 'Cliquer pour copier ID'}">ID: ${esc(g.id)}</span>
                                                    <span>👥 ${(g.memberCount || 0).toLocaleString()}</span>
                                                    <span>💬 ${g.channelsCount || 0}</span>
                                                    <span>🎭 ${g.rolesCount || 0}</span>
                                                </div>
                                            </div>
                                        </div>

                                        <div class="sg-owner-score-row">
                                            <div style="display:flex;justify-content:space-between;font-size:0.78rem;margin-bottom:4px">
                                                <span class="muted">${isEn ? 'Security Score' : 'Score Sécurité'}</span>
                                                <strong style="color:${scColor}">${sc}/100</strong>
                                            </div>
                                            <div class="sg-owner-score-bar"><div style="width:${sc}%;background:${scColor}"></div></div>
                                        </div>

                                        <div class="sg-owner-shield-tags">
                                            <span class="sg-owner-tag ${g.antiRaid ? 'on' : 'off'}">Anti-Raid ${g.antiRaid ? '✓' : '✗'}</span>
                                            <span class="sg-owner-tag ${g.antiNuke ? 'on' : 'off'}">Anti-Nuke ${g.antiNuke ? '✓' : '✗'}</span>
                                            <span class="sg-owner-tag ${g.protectServer ? 'on' : 'off'}">ServerGuard ${g.protectServer ? '✓' : '✗'}</span>
                                            <span class="sg-owner-tag neutral">🛡️ ${(g.cyberBlocked || 0) + (g.raidersNeutralized || 0)} ${isEn ? 'blocked' : 'bloqués'}</span>
                                        </div>

                                        <div class="sg-owner-guild-actions">
                                            <a href="#dashboard/${esc(g.id)}" class="btn btn-sm btn-primary">⚙️ Dashboard</a>
                                            <button type="button" class="btn btn-sm btn-secondary" data-og-action="full_shield_guild" data-og-id="${esc(g.id)}">⚡ Shield 100%</button>
                                            <button type="button" class="btn btn-sm btn-secondary" data-og-action="pause_incidents_guild" data-og-id="${esc(g.id)}" data-og-min="15" title="${isEn ? 'Pause invites & DMs for 15 min' : 'Mettre en pause invitations & MPs 15 min'}">🔒 Pause 15m</button>
                                            <button type="button" class="btn btn-sm btn-secondary" data-og-action="pause_incidents_guild" data-og-id="${esc(g.id)}" data-og-min="0" title="${isEn ? 'Resume invites & DMs' : 'Réactiver invitations & MPs'}">🔓 ${isEn ? 'Resume' : 'Reprendre'}</button>
                                            <button type="button" class="btn btn-sm btn-secondary" data-og-action="grant_guild_plan" data-og-id="${esc(g.id)}">👑 VIP 30j</button>
                                            <button type="button" class="btn btn-sm btn-danger" data-og-action="leave_guild" data-og-id="${esc(g.id)}" data-og-name="${esc(g.name)}">🚪 ${isEn ? 'Leave' : 'Quitter'}</button>
                                        </div>
                                    </div>
                                `;
                            }).join('') : `<div class="card muted" style="grid-column:1/-1;text-align:center;padding:32px">${isEn ? 'No servers match this filter.' : 'Aucun serveur ne correspond à ce filtre.'}</div>`}
                        </div>
                    ` : ''}

                    ${activeTab === 'globalban' ? `
                        <div class="sg-owner-split">
                            <div class="card sg-owner-panel-card">
                                <h3 style="margin:0 0 6px">🚫 ${isEn ? 'Add to Global Banlist (Inter-Server Protection)' : 'Ajouter à la Global Banlist (Protection Inter-Serveurs)'}</h3>
                                <p class="muted small" style="margin:0 0 16px">${isEn ? 'Prevents raiders, scammers, or nukers from attacking any other server protected by ShieldGuard.' : 'Empêche un raider, arnaqueur ou nuker de frapper un autre serveur protégé par ShieldGuard.'}</p>
                                <form id="owner-gban-form" style="display:flex;flex-direction:column;gap:12px">
                                    <div>
                                        <label class="label">${isEn ? 'Target Discord User ID' : 'ID Discord de la menace (17-20 chiffres)'}</label>
                                        <input type="text" id="ogb-userid" class="input" required placeholder="Ex: 123456789012345678">
                                    </div>
                                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
                                        <div>
                                            <label class="label">${isEn ? 'Category' : 'Catégorie'}</label>
                                            <select id="ogb-cat" class="input">
                                                <option value="raider">🚨 Raider</option>
                                                <option value="nuker">💣 Nuker</option>
                                                <option value="scammer">🎣 Scammer / Phishing</option>
                                                <option value="malicious_bot">🤖 Bot Malveillant</option>
                                                <option value="harassment">⚠️ Harcèlement / Dox</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label class="label">${isEn ? 'Severity' : 'Gravité'}</label>
                                            <select id="ogb-sev" class="input">
                                                <option value="critical">🔴 Critique</option>
                                                <option value="high">🟠 Haute</option>
                                                <option value="medium">🟡 Moyenne</option>
                                            </select>
                                        </div>
                                    </div>
                                    <div>
                                        <label class="label">${isEn ? 'Reason' : 'Raison du Global Ban'}</label>
                                        <input type="text" id="ogb-reason" class="input" placeholder="${isEn ? 'Coordinated raid / scam links...' : 'Raid coordonné / liens arnaque / tentative de nuke...'}">
                                    </div>
                                    <label style="display:flex;align-items:center;gap:8px;font-size:0.86rem;color:#F8FAFC;cursor:pointer">
                                        <input type="checkbox" id="ogb-propagate" checked>
                                        <span>⚡ ${isEn ? 'Propagate & ban immediately on ALL servers in the fleet' : 'Propager et bannir immédiatement sur TOUS les serveurs de la flotte'}</span>
                                    </label>
                                    <button type="submit" class="btn btn-danger" style="width:100%">🚫 ${isEn ? 'Execute Global Ban' : 'Exécuter le Global Ban'}</button>
                                </form>
                            </div>

                            <div class="card sg-owner-panel-card">
                                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
                                    <h3 style="margin:0">📋 ${isEn ? 'Active Global Banlist' : 'Liste Noire Globale Active'} (${globalBans.length})</h3>
                                    <span class="badge badge-danger">${sum.globalBanBlocks || 0} ${isEn ? 'blocks' : 'blocages'}</span>
                                </div>
                                <div class="sg-owner-gban-list">
                                    ${globalBans.length ? globalBans.map((b) => `
                                        <div class="sg-owner-gban-row">
                                            <div style="min-width:0;flex:1">
                                                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                                                    <code style="color:#FCA5A5;font-weight:700">${esc(b.userId)}</code>
                                                    <span class="badge badge-danger" style="font-size:0.65rem">${esc(b.category || 'raider')}</span>
                                                    <span class="badge badge-info" style="font-size:0.65rem">${esc(b.severity || 'critical')}</span>
                                                    <span class="muted small">🛡️ ${b.blockedCount || 0} ${isEn ? 'blocks' : 'bloqués'}</span>
                                                </div>
                                                <div class="muted small" style="margin-top:4px">${esc(b.reason || 'Global Ban')}</div>
                                            </div>
                                            <button type="button" class="btn btn-sm btn-secondary" data-gban-remove="${esc(b.userId)}">🗑️ ${isEn ? 'Remove' : 'Retirer'}</button>
                                        </div>
                                    `).join('') : `<div class="muted small" style="text-align:center;padding:28px">${isEn ? 'Global Banlist is currently empty.' : 'Aucune entrée dans la Global Banlist pour le moment.'}</div>`}
                                </div>
                            </div>
                        </div>
                    ` : ''}

                    ${activeTab === 'keys' ? `
                        <div class="sg-owner-split">
                            <div class="card sg-owner-panel-card">
                                <h3 style="margin:0 0 12px">🔑 ${isEn ? 'Generate License Key' : 'Générer une Clé de Licence'}</h3>
                                <form id="owner-keygen-form" style="display:flex;flex-direction:column;gap:12px">
                                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
                                        <div>
                                            <label class="label">${isEn ? 'Plan Tier' : 'Niveau'}</label>
                                            <select id="okg-tier" class="input">
                                                <option value="vip">👑 VIP Elite</option>
                                                <option value="premium">⚡ Premium</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label class="label">${isEn ? 'Duration' : 'Durée'}</label>
                                            <select id="okg-days" class="input">
                                                <option value="30">30 ${isEn ? 'days' : 'jours'}</option>
                                                <option value="90">90 ${isEn ? 'days' : 'jours'}</option>
                                                <option value="365">365 ${isEn ? 'days (1 year)' : 'jours (1 an)'}</option>
                                                <option value="0">♾️ ${isEn ? 'Lifetime' : 'À Vie'}</option>
                                            </select>
                                        </div>
                                    </div>
                                    <div>
                                        <label class="label">${isEn ? 'Internal Note' : 'Note interne (optionnel)'}</label>
                                        <input type="text" id="okg-note" class="input" placeholder="Ex: Giveaway, Partenaire...">
                                    </div>
                                    <button type="submit" class="btn btn-primary" style="width:100%">✨ ${isEn ? 'Generate & Sync Key' : 'Générer & Synchroniser la Clé'}</button>
                                </form>

                                <hr style="border:none;border-top:1px solid rgba(255,255,255,0.08);margin:22px 0">

                                <h3 style="margin:0 0 12px">🎁 ${isEn ? 'Direct Guild Plan Grant' : 'Attribuer un Plan directement à un Serveur'}</h3>
                                <form id="owner-grant-form" style="display:flex;flex-direction:column;gap:12px">
                                    <div>
                                        <label class="label">${isEn ? 'Target Server ID' : 'ID du Serveur Discord'}</label>
                                        <input type="text" id="ogr-gid" class="input" required placeholder="Ex: 1577049234048417885">
                                    </div>
                                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
                                        <div>
                                            <label class="label">${isEn ? 'Plan' : 'Plan'}</label>
                                            <select id="ogr-tier" class="input">
                                                <option value="vip">👑 VIP Elite</option>
                                                <option value="premium">⚡ Premium</option>
                                                <option value="starter">Starter (Reset)</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label class="label">${isEn ? 'Days (0 = Lifetime)' : 'Jours (0 = À Vie)'}</label>
                                            <input type="number" id="ogr-days" class="input" min="0" max="3650" value="30">
                                        </div>
                                    </div>
                                    <button type="submit" class="btn btn-secondary" style="width:100%">👑 ${isEn ? 'Apply Plan Immediately' : 'Appliquer le Plan Immédiatement'}</button>
                                </form>
                            </div>

                            <div class="card sg-owner-panel-card">
                                <h3 style="margin:0 0 14px">📜 ${isEn ? 'Recent License Keys' : 'Clés Générées Récemment'} (${ownerKeys.length})</h3>
                                <div class="sg-owner-gban-list">
                                    ${ownerKeys.length ? ownerKeys.slice(0, 30).map((k) => `
                                        <div class="sg-owner-gban-row">
                                            <div style="min-width:0;flex:1">
                                                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                                                    <code style="color:#FDE047;font-weight:700">${esc(k.key)}</code>
                                                    <span class="badge ${k.tier === 'vip' ? 'badge-warning' : 'badge-info'}" style="font-size:0.65rem">${esc((k.tier || 'vip').toUpperCase())}</span>
                                                    <span class="muted small">${k.durationDays === 0 ? '♾️ À Vie' : `${k.durationDays}j`}</span>
                                                </div>
                                                ${k.note ? `<div class="muted small" style="margin-top:3px">${esc(k.note)}</div>` : ''}
                                            </div>
                                            <button type="button" class="btn btn-sm btn-secondary" data-copy-key="${esc(k.key)}">📋 ${isEn ? 'Copy' : 'Copier'}</button>
                                        </div>
                                    `).join('') : `<div class="muted small" style="text-align:center;padding:28px">${isEn ? 'No keys generated yet.' : 'Aucune clé générée pour le moment.'}</div>`}
                                </div>
                            </div>
                        </div>
                    ` : ''}

                    ${activeTab === 'telemetry' ? `
                        <div class="sg-owner-split">
                            <div class="card sg-owner-panel-card">
                                <h3 style="margin:0 0 14px">📡 ${isEn ? 'Bot Core Telemetry' : 'Télémétrie Cœur du Bot'}</h3>
                                <div class="sg-owner-tel-grid">
                                    <div class="sg-owner-tel-item"><span class="muted small">WebSocket Ping</span><strong>${st.ping ?? 0} ms</strong></div>
                                    <div class="sg-owner-tel-item"><span class="muted small">RAM RSS</span><strong>${st.memoryMB ?? 0} MB</strong></div>
                                    <div class="sg-owner-tel-item"><span class="muted small">Uptime</span><strong>${Math.floor((st.uptimeSec || 0) / 3600)}h ${Math.floor(((st.uptimeSec || 0) % 3600) / 60)}m</strong></div>
                                    <div class="sg-owner-tel-item"><span class="muted small">Node.js</span><strong>${esc(st.nodeVersion || 'v22')}</strong></div>
                                    <div class="sg-owner-tel-item"><span class="muted small">${isEn ? 'Fleet Coverage' : 'Couverture Sécurité'}</span><strong>${securedPct}%</strong></div>
                                    <div class="sg-owner-tel-item"><span class="muted small">${isEn ? 'Low Score Guilds' : 'Serveurs Score < 70'}</span><strong style="color:${(sum.lowScoreCount || 0) > 0 ? '#F59E0B' : '#22C55E'}">${sum.lowScoreCount || 0}</strong></div>
                                </div>
                            </div>
                            <div class="card sg-owner-panel-card">
                                <h3 style="margin:0 0 14px">🚨 ${isEn ? 'Live Raid & Lockdown Watch' : 'Veille Raids & Lockdowns Actifs'}</h3>
                                ${guilds.filter(g => g.raidActive || g.lockdownActive).length ? guilds.filter(g => g.raidActive || g.lockdownActive).map((g) => `
                                    <div class="sg-owner-gban-row">
                                        <div>
                                            <strong>${esc(g.name)}</strong>
                                            <div class="muted small">${g.raidActive ? '🚨 RAID EN COURS' : '🔒 LOCKDOWN'} • ${g.memberCount} membres</div>
                                        </div>
                                        <a href="#dashboard/${esc(g.id)}" class="btn btn-sm btn-danger">⚡ Intervenir</a>
                                    </div>
                                `).join('') : `<div class="muted small" style="text-align:center;padding:32px">✅ ${isEn ? 'No active raid across the entire ShieldGuard fleet.' : 'Aucun raid actif sur l\'ensemble de la flotte ShieldGuard.'}</div>`}
                            </div>
                        </div>
                    ` : ''}
                </div>
            `;

            // Bindings
            document.querySelectorAll('[data-owner-tab]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    activeTab = btn.getAttribute('data-owner-tab');
                    paintOwnerUI();
                });
            });
            $('owner-btn-refresh')?.addEventListener('click', refreshOverview);
            $('owner-btn-autorefresh')?.addEventListener('click', () => {
                autoRefreshOn = !autoRefreshOn;
                paintOwnerUI();
                toast(autoRefreshOn ? '🟢 Actualisation temps réel (15s) activée' : '⏸️ Actualisation automatique mise en pause');
            });
            $('owner-btn-shield-all')?.addEventListener('click', async () => {
                if (!confirm(isEn ? 'Arm 100% of shields (Anti-Raid, Anti-Nuke, ServerGuard, AI-Mod) on ALL servers?' : 'Armer 100% des boucliers (Anti-Raid, Anti-Nuke, ServerGuard, Auto-Mod IA) sur TOUS les serveurs de la flotte ?')) return;
                const r = await runOwnerAction({ action: 'full_shield_all' }, (res) => `⚡ Boucliers 100% armés sur ${res.count || guilds.length} serveur(s) !`);
                if (r) await refreshOverview();
            });
            $('owner-btn-sync-staff')?.addEventListener('click', async () => {
                await runOwnerAction({ action: 'sync_staff_all' }, (res) => `🛡️ Synchronisation du rôle Staff ShieldGuard lancée sur ${res.totalGuilds || guilds.length} serveur(s) !`);
            });
            $('owner-fleet-search')?.addEventListener('input', (e) => {
                fleetSearch = e.target.value;
                paintOwnerUI();
                const el = $('owner-fleet-search');
                if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
            });
            document.querySelectorAll('[data-fleet-filter]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    fleetFilter = btn.getAttribute('data-fleet-filter');
                    paintOwnerUI();
                });
            });
            document.querySelectorAll('[data-copy-id]').forEach((el) => {
                el.addEventListener('click', () => {
                    const id = el.getAttribute('data-copy-id');
                    navigator.clipboard?.writeText(id).catch(() => {});
                    toast(`📋 ID copié : ${id}`);
                });
            });
            document.querySelectorAll('[data-copy-key]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const k = btn.getAttribute('data-copy-key');
                    navigator.clipboard?.writeText(k).catch(() => {});
                    toast(`📋 Clé copiée : ${k}`);
                });
            });
            document.querySelectorAll('[data-og-action]').forEach((btn) => {
                btn.addEventListener('click', async () => {
                    const action = btn.getAttribute('data-og-action');
                    const gid = btn.getAttribute('data-og-id');
                    if (action === 'leave_guild') {
                        const gName = btn.getAttribute('data-og-name') || gid;
                        if (!confirm(isEn ? `Force bot to leave "${gName}"?` : `Forcer ShieldGuard à quitter le serveur "${gName}" ?`)) return;
                        const r = await runOwnerAction({ action, guildId: gid }, `🚪 Bot retiré de "${gName}".`);
                        if (r) await refreshOverview();
                        return;
                    }
                    if (action === 'pause_incidents_guild') {
                        const mins = Number(btn.getAttribute('data-og-min') || 15);
                        const r = await runOwnerAction({ action, guildId: gid, minutes: mins }, mins > 0 ? `🔒 Invitations & MPs mis en pause (${mins}m) !` : '🔓 Invitations & MPs réactivés !');
                        if (r) await refreshOverview();
                        return;
                    }
                    if (action === 'grant_guild_plan') {
                        const r = await runOwnerAction({ action, guildId: gid, tier: 'vip', days: 30 }, '👑 VIP Elite 30 jours attribué au serveur !');
                        if (r) await refreshOverview();
                        return;
                    }
                    const r = await runOwnerAction({ action, guildId: gid }, '⚡ Boucliers 100% armés sur ce serveur !');
                    if (r) await refreshOverview();
                });
            });
            $('owner-gban-form')?.addEventListener('submit', async (e) => {
                e.preventDefault();
                const userId = $('ogb-userid')?.value?.trim();
                const category = $('ogb-cat')?.value || 'raider';
                const severity = $('ogb-sev')?.value || 'critical';
                const reason = $('ogb-reason')?.value?.trim() || 'Raid / Menace inter-serveurs';
                const propagate = Boolean($('ogb-propagate')?.checked);
                const r = await runOwnerAction(
                    { action: 'global_ban_add', userId, category, severity, reason, propagate },
                    (res) => `🚫 Global Ban appliqué ! Propagé sur ${res.bannedGuildsCount || 0}/${res.totalGuilds || 0} serveur(s).`
                );
                if (r) await refreshOverview();
            });
            document.querySelectorAll('[data-gban-remove]').forEach((btn) => {
                btn.addEventListener('click', async () => {
                    const uid = btn.getAttribute('data-gban-remove');
                    const r = await runOwnerAction({ action: 'global_ban_remove', userId: uid }, `✅ ${uid} retiré de la Global Banlist.`);
                    if (r) await refreshOverview();
                });
            });
            $('owner-keygen-form')?.addEventListener('submit', async (e) => {
                e.preventDefault();
                try {
                    const tier = $('okg-tier')?.value || 'vip';
                    const days = Number($('okg-days')?.value ?? 30);
                    const note = $('okg-note')?.value?.trim() || '';
                    const res = await ownerFetch('/api/owner/generate-key', {
                        method: 'POST',
                        body: JSON.stringify({ tier, days, note })
                    });
                    if (res?.key?.key) {
                        navigator.clipboard?.writeText(res.key.key).catch(() => {});
                        toast(`🔑 Clé générée et copiée : ${res.key.key}`);
                    }
                    await refreshOverview();
                } catch (err) {
                    toast(`❌ ${err.message || 'Erreur'}`, 'error');
                }
            });
            $('owner-grant-form')?.addEventListener('submit', async (e) => {
                e.preventDefault();
                const gid = $('ogr-gid')?.value?.trim();
                const tier = $('ogr-tier')?.value || 'vip';
                const days = Number($('ogr-days')?.value ?? 30);
                const r = await runOwnerAction({ action: 'grant_guild_plan', guildId: gid, tier, days }, `👑 Plan ${tier.toUpperCase()} appliqué à ${gid} !`);
                if (r) await refreshOverview();
            });
        };

        paintOwnerUI();
        window._sgOwnerRefreshTimer = setInterval(() => {
            if (!autoRefreshOn) return;
            const h = (window.location.hash || '').split('/')[0].replace('#', '');
            if (h !== 'owner') {
                clearInterval(window._sgOwnerRefreshTimer);
                window._sgOwnerRefreshTimer = null;
                return;
            }
            if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
            refreshOverview();
        }, 15000);
    }

    async function router() {
        hideSaveBar();
        $('mobile-drawer')?.classList.add('hidden');
        document.body.classList.remove('auth-fullscreen');
        const hash = (window.location.hash || '#home').replace(/^#/, '');
        const [route, param] = hash.split('/');
        const publicRoutes = new Set(['commands', 'status', 'premium', 'top-servers', 'changelog', 'guides']);
        if (!session && !publicRoutes.has(route)) return await renderProfile();

        document.querySelectorAll('.nav-link[data-route], .mobile-link[data-route]').forEach(a => {
            const r = a.getAttribute('data-route');
            a.classList.toggle('active', r === route || (route === 'dashboard' && r === 'profile'));
        });

        window.scrollTo({ top: 0, behavior: 'instant' });
        if (route === 'commands') return await renderCommands();
        if (route === 'status') return renderStatus();
        if (route === 'premium') return renderPremium();
        if (route === 'changelog') {
            const isEn = lang === 'en';
            const releases = [
                {
                    ver: 'v10.1.0', cat: 'dashboard', badge: 'LATEST', col: '#10B981', date: isEn ? 'Today' : "Aujourd'hui",
                    title: isEn ? 'Flagship Website v16.0 Overhaul, Ctrl+K Nav & Live Telemetry' : 'Refonte Flagship Site Web v16.0, Ctrl+K Clavier & Télémétrie Live',
                    items: isEn ? [
                        '🖥️ Complete Home, Profile Server Grid, Changelog Studio & Live Dashboard Pillars redesign with 5-theme coherence',
                        '⚡ Automatic GET 5xx retry, upstream live cache fallback & instant RTT Ping Test button on Status page',
                        '⌨️ Full Ctrl+K keyboard navigation (↑/↓/Enter), / quick search focus & Alt+1..7 instant shortcuts'
                    ] : [
                        '🖥️ Refonte complète Accueil (12 Studios + Comparatif + Vitrine V2), Grille Serveurs #profile, Nouveautés & Dashboard',
                        '⚡ Bascule auto sur le cache live en cas de 5xx, retry GET 700 ms & bouton Test Ping API en direct sur Statut Live',
                        '⌨️ Navigation clavier Ctrl+K (↑/↓/Entrée), raccourci / vers la recherche active & navigation instantanée Alt+1..7'
                    ]
                },
                {
                    ver: 'v10.0.5', cat: 'security', badge: 'SECURITY', col: '#38BDF8', date: 'v10.0.5',
                    title: isEn ? 'CyberDefense Pro, Captcha V2 & New Dashboard Studios' : 'CyberDéfense Pro, Captcha V2 & Nouveaux Studios Web',
                    items: isEn ? [
                        '🔐 New CyberDefense & DLP Engine: instant secret-leak deletion (Tokens, Webhooks, GitHub/OpenAI/Stripe/AWS/PEM)',
                        '🦠 Anti-Malware & Anti-Stealer scanner (.exe/.scr/.ps1, double extensions, RLO spoofing) + 30+ IP-Loggers & Punycode',
                        '🛡️ Captcha Pro Components V2 Panel: HD Dark-Cyber PNG generator, Quick Math mode, New Code button & auto channel lock',
                        '🌐 New Website Studios: CyberDefense Pro, Captcha Studio & Live Changelog page + OWASP/WAF/HSTS hardening'
                    ] : [
                        '🔐 Nouveau moteur CyberDéfense & DLP : suppression instantanée des fuites de secrets (Tokens, Webhooks, clés GitHub/OpenAI/Stripe/AWS/PEM)',
                        '🦠 Scanner Anti-Malware & Stealers (.exe/.scr/.ps1, doubles extensions, RLO) + blocage 30+ IP-Loggers & Punycode',
                        '🛡️ Panneau Captcha Pro Components V2 : générateur PNG HD Dark-Cyber, mode Calcul Rapide, bouton Nouveau Code & verrouillage auto du salon',
                        '🌐 Nouveaux Studios sur le Site Web : CyberDéfense Pro, Captcha & Vérif Pro, page Nouveautés + WAF & headers OWASP/HSTS'
                    ]
                },
                {
                    ver: 'v10.0.4', cat: 'security', badge: 'ANTI-RAID', col: '#EF4444', date: 'v10.0.4',
                    title: isEn ? 'Anti-Raid Multi-Vector Pro & Official Staff Badge' : 'Anti-Raid Pro Multi-Vecteurs & Badge Staff Officiel',
                    items: isEn ? [
                        '🚨 Clone-Prefix Botnet & No-Avatar Wave detection + 3-minute Active Post-Wave Shield',
                        '💬 Coordinated Multi-User Chat Raid detector with bulk purge + 15s auto-slowmode + native Discord Invites & DMs pause',
                        '⚙️ /setting Advanced Studio Components V2 with live security score, Anti-Alt, Quarantine Role & instant Web Sync',
                        '🛡️ Auto-created hoisted "🛡️ Staff ShieldGuard" badge role (0 dangerous perms) + 54 unified FR/EN slash commands'
                    ] : [
                        '🚨 Détection des vagues de clones & botnets sans avatar + Bouclier Actif Post-Vague 3 minutes',
                        '💬 Détecteur de Raid Chat Coordonné multi-comptes avec purge en bloc + slowmode d\'urgence 15s + pause native Invites & MPs',
                        '⚙️ Commande /setting Advanced Studio Components V2 avec score live, Anti-Alt, Rôle Quarantaine & Synchro Web immédiate',
                        '🛡️ Rôle officiel "🛡️ Staff ShieldGuard" créé automatiquement (0 permission admin) + refonte propre des 54 commandes FR/EN'
                    ]
                },
                {
                    ver: 'v10.0.0', cat: 'audio', badge: 'CORE', col: '#F5C443', date: 'v10.0.0',
                    title: isEn ? 'ShieldGuard v10.0 Flagship Suite & Hybrid MySQL' : 'Suite Flagship ShieldGuard v10.0 & MySQL Hybride',
                    items: isEn ? [
                        '🗄️ Hybrid MySQL Cloud + Local JSON atomic persistence with 1.2s bidirectional Bot ↔ Website sync',
                        '👑 Account-based Premium, VIP Elite & Lifetime subscriptions (3/10/5/25 server slots) + PayPal & Promo Codes',
                        '🎫 Tickets Pro V2 (6 templates, 10 themes), 48kHz HD Music Studio (15 playlists, 10 live radios) & 10-style PNG Rank Cards'
                    ] : [
                        '🗄️ Persistance hybride MySQL Cloud + JSON atomique avec synchronisation bidirectionnelle 1.2s Bot ↔ Site Web',
                        '👑 Abonnements Compte Premium, VIP Elite & À Vie (slots 3/10/5/25 serveurs) + PayPal & Codes Promo',
                        '🎫 Tickets Pro V2 (6 modèles, 10 thèmes), Studio Musique 48kHz (15 playlists, 10 radios) & Cartes Rang PNG 10 styles'
                    ]
                }
            ];
            $('app-root').innerHTML = `
                <div class="fade-up" style="max-width:1040px;margin:0 auto">
                    <section class="sg-cl-hero">
                        <div style="display:flex;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;gap:14px">
                            <div>
                                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
                                    <span class="badge badge-success">🟢 AUTO-UPDATE 30S</span>
                                    <span class="badge badge-info">ShieldGuard v10.1</span>
                                </div>
                                <h1 style="margin:0 0 6px;font-size:1.6rem;font-weight:900;color:#fff">📜 ${isEn ? 'ShieldGuard Changelog & Live Releases' : 'Nouveautés & Mises à Jour ShieldGuard'}</h1>
                                <div class="muted small">${isEn ? 'Daily deployments synced directly from production GitHub & Discord Bot.' : 'Améliorations quotidiennes sur le Bot Discord, la Cybersécurité et le Dashboard Web.'}</div>
                            </div>
                            <div style="display:flex;gap:8px;flex-wrap:wrap">
                                <a href="#guides" class="btn btn-secondary btn-sm">📘 ${isEn ? 'Guides' : 'Guides'}</a>
                                <a href="https://discord.gg/xzFhXQU9WR" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">💬 Support</a>
                            </div>
                        </div>
                        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:16px;padding-top:14px;border-top:1px solid rgba(255,255,255,0.07)" id="cl-cat-filters">
                            <button type="button" class="pill active" data-cl-cat="all">${isEn ? 'All Releases' : 'Toutes'}</button>
                            <button type="button" class="pill" data-cl-cat="dashboard">🖥️ ${isEn ? 'Web & Dashboard' : 'Site & Dashboard'}</button>
                            <button type="button" class="pill" data-cl-cat="security">🛡️ ${isEn ? 'Security & Anti-Raid' : 'Sécurité & Anti-Raid'}</button>
                            <button type="button" class="pill" data-cl-cat="audio">🎵 ${isEn ? 'Audio, V2 & Core' : 'Audio, V2 & Core'}</button>
                        </div>
                    </section>

                    <div class="sg-cl-timeline" id="cl-timeline">
                        ${releases.map(rel => `
                            <article class="card sg-cl-card" data-cl-item-cat="${rel.cat}" style="border-top:2px solid ${rel.col};--cl-col:${rel.col}">
                                <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px">
                                    <span class="badge badge-info" style="background:${rel.col}22;color:${rel.col};border-color:${rel.col}55;font-family:var(--font-mono)">${rel.ver}</span>
                                    <span class="badge badge-success">${rel.badge}</span>
                                    <h2 style="margin:0;font-size:1.05rem;font-weight:800;color:#fff">${esc(rel.title)}</h2>
                                    <span class="muted mono" style="margin-left:auto;font-size:0.74rem">${esc(rel.date)}</span>
                                </div>
                                <ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:7px;color:#CBD5E1;font-size:0.86rem;line-height:1.5">
                                    ${rel.items.map(it => `<li>${esc(it)}</li>`).join('')}
                                </ul>
                            </article>
                        `).join('')}
                    </div>

                    <div class="card" style="margin-top:22px">
                        <div class="card-header">
                            <div>
                                <h3 class="card-title">🚀 ${isEn ? 'Live Production Feed' : 'Flux Production Live (Derniers Commits)'}</h3>
                                <div class="muted small">${isEn ? 'Automatic updates deployed via Pterodactyl watchdog.' : 'Mises à jour déployées automatiquement en production.'}</div>
                            </div>
                            <a href="#status" class="btn btn-secondary btn-sm">📡 ${isEn ? 'Status' : 'Statut Live'}</a>
                        </div>
                        <div id="cl-live-commits" class="item-list">
                            <div class="muted small" style="padding:10px">${isEn ? 'Loading live commits...' : 'Chargement du flux production...'}</div>
                        </div>
                    </div>
                </div>
            `;
            $('cl-cat-filters')?.querySelectorAll('[data-cl-cat]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const cat = btn.getAttribute('data-cl-cat');
                    $('cl-cat-filters').querySelectorAll('[data-cl-cat]').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    $('cl-timeline')?.querySelectorAll('[data-cl-item-cat]').forEach(card => {
                        const show = cat === 'all' || card.getAttribute('data-cl-item-cat') === cat;
                        card.style.display = show ? '' : 'none';
                    });
                });
            });
            API.getRecentBotUpdates().then(updates => {
                const box = $('cl-live-commits');
                if (!box) return;
                box.innerHTML = updates.length
                    ? updates.slice(0, 6).map(u => `
                        <div class="update-row">
                            <span class="update-sha">${esc(u.sha)}</span>
                            <span class="update-msg" title="${esc(u.message)}">${esc(u.message)}</span>
                            <span class="muted mono" style="font-size:0.72rem;flex-shrink:0">${formatRelativeAgo(u.date)}</span>
                        </div>`).join('')
                    : `<div class="muted small">${isEn ? 'No recent commits.' : 'Aucun commit récent.'}</div>`;
            }).catch(() => {});
            return;
        }
        if (route === 'guides') {
            const isEn = lang === 'en';
            const sections = [
                {
                    step: isEn ? 'STEP 01' : 'ÉTAPE 01',
                    col: '#38BDF8',
                    icon: '⚡',
                    title: isEn ? '60-Second Quick Setup & Role Hierarchy' : 'Démarrage en 60s & Hiérarchie des Rôles',
                    intro: isEn
                        ? 'Deploy all essential shields, logs, welcome cards & economy channels automatically in one clean command.'
                        : 'Déployez automatiquement tous les boucliers essentiels, les logs, la bienvenue et l\'économie en une seule commande.',
                    points: isEn ? [
                        'Place the ShieldGuard role at the very top in Server Settings → Roles so Anti-Nuke & sanctions work everywhere.',
                        'Run /setup once to initialize Logs 6-Flow, Quarantine, Captcha & Welcome defaults.',
                        'Open /setting onglet:... anytime to adjust thresholds or trigger a 1.2s live Web Sync.'
                    ] : [
                        'Placez le rôle ShieldGuard tout en haut dans Paramètres du serveur → Rôles pour activer 100 % des sanctions.',
                        'Exécutez /setup pour créer automatiquement les Logs 6 Flux, la Quarantaine, la Bienvenue et l\'Économie.',
                        'Ouvrez /setting pour ajuster chaque module sur Discord ou en direct depuis le Dashboard Web.'
                    ],
                    cmds: ['/setup', '/setting', '/dashboard', '/logs']
                },
                {
                    step: isEn ? 'STEP 02' : 'ÉTAPE 02',
                    col: '#EF4444',
                    icon: '🛡️',
                    title: isEn ? 'Anti-Raid Pro, CyberDefense DLP & Captcha V2' : 'Anti-Raid Pro, CyberDéfense DLP & Captcha V2',
                    intro: isEn
                        ? 'Multi-vector 24/7 defense against raids, clone botnets, secret leaks, malware files & IP-loggers.'
                        : 'Défense multi-vecteurs 24/7 contre les raids, clones botnets, fuites de tokens/clés, malwares & IP-loggers.',
                    points: isEn ? [
                        'CyberDefense DLP auto-deletes leaked Discord Tokens, Webhooks & API keys, plus .exe/.scr/.ps1 & RLO files.',
                        'Anti-Raid Pro detects clone-prefix waves, coordinated chat raids & pauses Invites + DMs automatically.',
                        'Deploy the Components V2 Captcha Gateway: auto-locks @everyone read-only with HD PNG + Quick Math.'
                    ] : [
                        'CyberDéfense DLP supprime instantanément Tokens Discord, Webhooks, clés API, .exe/.scr/.ps1 et fichiers RLO.',
                        'Anti-Raid Pro bloque vagues de clones, raids chat coordonnés et met en pause Invitations + MPs.',
                        'Déployez le portail Captcha V2 : verrouillage auto du salon (@everyone lecture seule) + Captcha PNG HD & Calcul.'
                    ],
                    cmds: ['/antiraid', '/antialt', '/honeypot', '/protect', '/scan', '/panic']
                },
                {
                    step: isEn ? 'STEP 03' : 'ÉTAPE 03',
                    col: '#F59E0B',
                    icon: '🎫',
                    title: isEn ? 'Tickets Pro V2, 48kHz Music & Economy' : 'Tickets Pro V2, Musique HD 48kHz & Économie',
                    intro: isEn
                        ? 'Turn your server into an interactive community hub with V2 ticket panels, lossless audio & XP cards.'
                        : 'Transformez votre serveur en hub communautaire avec Tickets V2, audio HD 48kHz & cartes de rang PNG.',
                    points: isEn ? [
                        'Choose among 6 distinct Discord Components V2 ticket templates & 10 visual themes from the Web Studio.',
                        'Stream 15 Master Playlists (300 hits), Spotify/YouTube links & 10 Live 24/7 Radios in pure 48kHz.',
                        'Reward active text/voice members with 10 HD PNG Rank Card styles & a custom Role Shop.'
                    ] : [
                        'Choisissez parmi 6 modèles Tickets Components V2 & 10 thèmes visuels dans le Studio Tickets.',
                        'Diffusez 15 Playlists Master (300 hits), vos liens Spotify/YouTube & 10 Radios Live 24/7 en 48kHz pur.',
                        'Récompensez les membres texte/vocal avec 10 styles de Cartes de Rang PNG HD et une Boutique de Rôles.'
                    ],
                    cmds: ['/ticket', '/music', '/level', '/economy', '/shop', '/giveaway']
                },
                {
                    step: isEn ? 'STEP 04' : 'ÉTAPE 04',
                    col: '#10B981',
                    icon: '💎',
                    title: isEn ? 'Backups, Official Staff Badge & Hybrid MySQL' : 'Backups, Badge Staff Officiel & MySQL Hybride',
                    intro: isEn
                        ? 'Protect your structure with full snapshots, role panels, voice counters & cloud persistence.'
                        : 'Protégez votre architecture avec sauvegardes complètes, self-roles, compteurs vocaux & synchro MySQL.',
                    points: isEn ? [
                        'Take up to 15 full snapshots (roles, categories, channels, overwrites) and restore in 1 click.',
                        'Deploy self-assignable Role Panels (/rolepanel) & live Voice Stats Counters (/stats).',
                        'ShieldGuard automatically creates the hoisted "🛡️ Staff ShieldGuard" badge (0 dangerous perms).'
                    ] : [
                        'Créez jusqu\'à 15 sauvegardes complètes (rôles, catégories, salons, permissions) restaurables en 1 clic.',
                        'Déployez des panneaux de rôles interactifs (/rolepanel) et des compteurs vocaux en direct (/stats).',
                        'Le rôle officiel "🛡️ Staff ShieldGuard" (0 permission dangereuse) est créé et attribué automatiquement.'
                    ],
                    cmds: ['/backup', '/quarantine', '/rolepanel', '/invites', '/stats', '/premium']
                }
            ];

            const tips = [
                { col: '#F5C443', icon: '👑', title: isEn ? 'Top Role Priority' : 'Rôle tout en haut', text: isEn ? 'Always keep ShieldGuard above moderated roles.' : 'Placez ShieldGuard au-dessus des rôles modérés.' },
                { col: '#EF4444', icon: '🆘', title: isEn ? '1-Click Panic Mode' : 'Mode Panique 1-Clic', text: isEn ? 'Use /panic or CyberDefense tab during active attacks.' : 'Utilisez /panic ou CyberDéfense en cas d\'attaque.' },
                { col: '#38BDF8', icon: '🛡️', title: isEn ? 'Zero-Perm Staff Badge' : 'Badge Staff 0 Perm', text: isEn ? 'Official Staff role is cosmetic only for maximum safety.' : 'Le rôle Staff ShieldGuard est 100 % cosmétique.' },
                { col: '#10B981', icon: '🔄', title: isEn ? '1.2s Real-Time Sync' : 'Synchro Direct 1.2s', text: isEn ? 'Every Discord & Web edit syncs both ways + MySQL.' : 'Discord ↔ Site Web ↔ MySQL synchronisés en direct.' }
            ];

            const faqs = [
                {
                    q: isEn ? 'Why is role hierarchy important for Anti-Nuke & Captcha?' : 'Pourquoi la hiérarchie des rôles est-elle indispensable ?',
                    a: isEn
                        ? 'Discord forbids bots from assigning roles or sanctioning members whose highest role is above the bot. Moving ShieldGuard to the top guarantees Anti-Nuke, Captcha, Auto-Roles and Quarantine always succeed.'
                        : 'Discord interdit à un bot d\'attribuer un rôle ou sanctionner un membre placé au-dessus de lui. Placer le rôle ShieldGuard tout en haut garantit le bon fonctionnement du Captcha, de l\'Anti-Nuke et de la Quarantaine.'
                },
                {
                    q: isEn ? 'Does the Staff ShieldGuard role give admin permissions?' : 'Le rôle automatique « 🛡️ Staff ShieldGuard » donne-t-il des permissions ?',
                    a: isEn
                        ? 'Never. It is created with 0 permissions (pure cosmetic hoisted badge) so official ShieldGuard staff are clearly identifiable without any security risk to your server.'
                        : 'Non, jamais. Il est créé avec strictement 0 permission (badge visuel uniquement) afin d\'identifier le staff officiel ShieldGuard en toute sécurité.'
                },
                {
                    q: isEn ? 'How do Premium, VIP Elite & Lifetime subscriptions work?' : 'Comment fonctionnent les abonnements Premium, VIP & À Vie ?',
                    a: isEn
                        ? 'Subscriptions are linked directly to your Discord Account. Assign your unlocked server slots (3 Premium, 10 VIP, 5 Premium Lifetime, 25 VIP Lifetime) from the Premium & VIP page anytime.'
                        : 'L\'abonnement est lié directement à votre compte Discord. Vous activez librement vos emplacements de serveurs (3 Premium, 10 VIP, 5 Premium À Vie, 25 VIP À Vie) depuis l\'onglet Premium & VIP.'
                },
                {
                    q: isEn ? 'How do I restore a deleted channel or server snapshot?' : 'Comment restaurer un salon supprimé ou une sauvegarde complète ?',
                    a: isEn
                        ? 'If ServerGuard (/protect) is active, deleted channels/categories are recreated automatically in under 2 seconds. You can also restore any full snapshot from Backups & Guard or /backup restore.'
                        : 'Si ServerGuard (/protect) est activé, les salons et catégories supprimés sont recréés automatiquement en moins de 2 secondes. Sinon, restaurez un snapshot complet depuis Backups & Guard ou /backup.'
                }
            ];

            $('app-root').innerHTML = `
                <div class="fade-up" style="max-width:1180px;margin:0 auto">
                    <section class="sg-guides-hero">
                        <div class="sg-guides-hero-top">
                            <div style="max-width:680px">
                                <span class="badge badge-info" style="margin-bottom:10px;display:inline-flex">📘 ${isEn ? 'OFFICIAL DOCUMENTATION • v10.0' : 'DOCUMENTATION OFFICIELLE • v10.0'}</span>
                                <h1 style="margin:0 0 8px;font-size:1.7rem;font-weight:900;color:#fff;line-height:1.2">
                                    ${isEn ? 'Quick Start Guides & Architecture' : 'Guides & Démarrage Rapide ShieldGuard v10.0'}
                                </h1>
                                <p class="muted small" style="margin:0;line-height:1.55">
                                    ${isEn
                                        ? 'Follow these 4 steps to secure your server in under 60 seconds. Click any slash command badge to copy it to your clipboard.'
                                        : 'Suivez ces 4 étapes pour sécuriser et configurer votre serveur en moins de 60 secondes. Cliquez sur n\'importe quelle commande pour la copier.'}
                                </p>
                            </div>
                            <div style="display:flex;gap:10px;flex-wrap:wrap">
                                <a href="#commands" class="btn btn-primary btn-sm">📦 ${isEn ? 'All 54 Commands' : 'Les 54 Commandes'}</a>
                                <a href="#changelog" class="btn btn-secondary btn-sm">📜 ${isEn ? 'Changelog' : 'Nouveautés v10'}</a>
                                <a href="https://discord.gg/xzFhXQU9WR" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">💬 Support</a>
                            </div>
                        </div>
                        <div class="sg-guides-search-row">
                            <input type="text" id="sg-guides-search" class="input" style="max-width:360px" placeholder="${isEn ? '🔍 Search a guide, feature or /command...' : '🔍 Filtrer un guide, un module ou une /commande...'}">
                            <span class="muted small" id="sg-guides-count">${sections.length} ${isEn ? 'complete guides' : 'guides complets'} • ${faqs.length} FAQ</span>
                        </div>
                    </section>

                    <section class="sg-guides-grid" id="sg-guides-grid">
                        ${sections.map(sec => `
                            <article class="sg-guide-card" style="--gd-col:${sec.col}" data-search="${esc((sec.title + ' ' + sec.intro + ' ' + sec.points.join(' ') + ' ' + sec.cmds.join(' ')).toLowerCase())}">
                                <div class="sg-guide-head">
                                    <div class="sg-guide-ico">${sec.icon}</div>
                                    <div style="min-width:0">
                                        <div class="sg-guide-step">${sec.step}</div>
                                        <h2 style="margin:0;font-size:1.05rem;font-weight:800;color:#fff">${esc(sec.title)}</h2>
                                    </div>
                                </div>
                                <p class="muted small" style="margin:0;line-height:1.5">${esc(sec.intro)}</p>
                                <ul class="sg-guide-steps">
                                    ${sec.points.map((pt, i) => `<li><span class="sg-num">${i + 1}</span><span>${esc(pt)}</span></li>`).join('')}
                                </ul>
                                <div class="sg-guide-chips">
                                    ${sec.cmds.map(cmd => `<button type="button" class="sg-cmd-chip" data-cmd="${esc(cmd)}"><span>${esc(cmd)}</span><span style="opacity:0.75">📋</span></button>`).join('')}
                                </div>
                            </article>
                        `).join('')}
                    </section>

                    <section class="sg-guides-tips">
                        ${tips.map(tp => `
                            <div class="sg-tip-card" style="--tip-col:${tp.col}">
                                <div style="font-weight:800;font-size:0.88rem;color:#fff;margin-bottom:4px">${tp.icon} ${esc(tp.title)}</div>
                                <div class="muted small" style="line-height:1.45">${esc(tp.text)}</div>
                            </div>
                        `).join('')}
                    </section>

                    <section style="margin-bottom:12px">
                        <h3 style="margin:0 0 12px;font-size:1.05rem;font-weight:800;color:#fff">❓ ${isEn ? 'Frequently Asked Questions' : 'Questions Fréquentes (FAQ)'}</h3>
                        <div class="sg-faq-grid" id="sg-faq-grid">
                            ${faqs.map((fq, idx) => `
                                <details class="sg-faq-item" ${idx === 0 ? 'open' : ''} data-search="${esc((fq.q + ' ' + fq.a).toLowerCase())}">
                                    <summary>${esc(fq.q)}</summary>
                                    <div class="sg-faq-body">${esc(fq.a)}</div>
                                </details>
                            `).join('')}
                        </div>
                    </section>
                </div>
            `;

            $('app-root').querySelectorAll('.sg-cmd-chip').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const cmd = btn.getAttribute('data-cmd');
                    try { await navigator.clipboard.writeText(cmd); } catch {}
                    btn.classList.add('is-copied');
                    const prevHtml = btn.innerHTML;
                    btn.innerHTML = `<span>${esc(cmd)}</span><span>✅</span>`;
                    setTimeout(() => { btn.classList.remove('is-copied'); btn.innerHTML = prevHtml; }, 1400);
                    toast(isEn ? `📋 Copied ${cmd}!` : `📋 Commande ${cmd} copiée !`);
                });
            });

            $('sg-guides-search')?.addEventListener('input', (e) => {
                const q = String(e.target.value || '').trim().toLowerCase();
                let visCards = 0;
                $('sg-guides-grid')?.querySelectorAll('.sg-guide-card').forEach(card => {
                    const ok = !q || (card.getAttribute('data-search') || '').includes(q);
                    card.style.display = ok ? '' : 'none';
                    if (ok) visCards++;
                });
                let visFaq = 0;
                $('sg-faq-grid')?.querySelectorAll('.sg-faq-item').forEach(item => {
                    const ok = !q || (item.getAttribute('data-search') || '').includes(q);
                    item.style.display = ok ? '' : 'none';
                    if (ok) visFaq++;
                });
                const cnt = $('sg-guides-count');
                if (cnt) cnt.textContent = `${visCards} ${isEn ? 'guides' : 'guides'} • ${visFaq} FAQ`;
            });
            return;
        }
        if (route === 'top-servers') {
            const isEn = lang === 'en';
            if (!(session?.guilds || []).some(g => g.botPresent)) {
                try { session = await API.getMe(); } catch {}
            }
            const statsTop = API.getStats()?.topGuilds || API.getStats()?.guilds || [];
            const botGuilds = (session?.guilds || []).filter(g => g.botPresent);
            const topList = (statsTop.length ? statsTop : botGuilds)
                .slice()
                .sort((a, b) => (b.memberCount || 0) - (a.memberCount || 0));
            $('app-root').innerHTML = `
                <div class="fade-up" style="max-width:1040px;margin:0 auto">
                    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:18px">
                        <div>
                            <h1 style="margin:0 0 4px;font-size:1.4rem;font-weight:700">🏆 ${isEn ? 'Top Servers' : 'Top Serveurs'}</h1>
                            <div class="muted small">${isEn ? 'Servers protected by ShieldGuard sorted by members' : 'Classement des serveurs équipés de ShieldGuard'}</div>
                        </div>
                        <span class="badge badge-info">${topList.length} ${isEn ? 'active servers' : 'serveurs actifs'}</span>
                    </div>
                    <div style="display:flex;flex-direction:column;gap:10px">
                        ${topList.length ? topList.map((g, idx) => `
                            <div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:14px;padding:12px 16px">
                                <div style="display:flex;align-items:center;gap:12px;min-width:0">
                                    <span style="font-weight:800;font-size:1rem;width:28px;color:${idx === 0 ? '#FACC15' : idx === 1 ? '#CBD5E1' : idx === 2 ? '#FB923C' : '#6B7280'}">#${idx + 1}</span>
                                    <img src="${esc(g.icon || 'assets/logo.png')}" alt="" style="width:38px;height:38px;border-radius:10px;object-fit:cover;flex-shrink:0">
                                    <div style="min-width:0">
                                        <div style="font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(g.name)}</div>
                                        <div class="muted small">👥 ${(g.memberCount || 0).toLocaleString()} ${isEn ? 'members' : 'membres'}</div>
                                    </div>
                                </div>
                            </div>
                        `).join('') : `<div class="card muted small">${isEn ? 'No active servers found.' : 'Aucun serveur actif trouvé.'}</div>`}
                    </div>
                </div>
            `;
            return;
        }
        if (route === 'profile') return await renderProfile();
        if (route === 'owner') return await renderOwnerPanel();
        if (route === 'dashboard' && param) return await renderDashboard(param);
        return renderHome();
    }

    async function bootstrap() {
        API.captureOAuthHash();
        API.onStats(updateLiveTelemetryUI);
        API.connectRealtime();

        // Rendu INSTANTANÉ (<50ms) grâce au cache sessionStorage, puis rafraîchissement temps réel en arrière-plan
        const cachedSession = API.getCachedMe ? API.getCachedMe() : null;
        if (cachedSession) {
            session = cachedSession;
            if (session.profile?.lang) {
                lang = session.profile.lang;
                localStorage.setItem('sg_lang', lang);
            }
            if (session.profile) applyUserTheme(session.profile);
            renderNavbarAuth();
        } else {
            renderNavbarAuth();
        }

        // Rafraîchit la session Discord en arrière-plan sans jamais bloquer l'affichage initial !
        const hasAuthTok = Boolean(API.getToken() || localStorage.getItem('sg_discord_access_token'));
        if (hasAuthTok) {
            API.getMe().then((freshMe) => {
                const prevUid = session?.user?.id || null;
                const nextUid = freshMe?.user?.id || null;
                const prevGCount = (session?.guilds || []).length;
                const nextGCount = (freshMe?.guilds || []).length;
                const prevActiveCount = (session?.guilds || []).filter(g => g.botPresent || g.botInGuild).length;
                const nextActiveCount = (freshMe?.guilds || []).filter(g => g.botPresent || g.botInGuild).length;
                session = freshMe;
                if (session?.profile) {
                    if (session.profile.lang) {
                        lang = session.profile.lang;
                        localStorage.setItem('sg_lang', lang);
                    }
                    applyUserTheme(session.profile);
                }
                renderNavbarAuth();
                if (prevUid !== nextUid || prevGCount !== nextGCount || prevActiveCount !== nextActiveCount) {
                    router();
                }
            }).catch(() => {});
        }

        // Mobile drawer & Ctrl+K
        $('mobile-menu-btn')?.addEventListener('click', () => {
            const drawer = $('mobile-drawer');
            const isHidden = drawer?.classList.toggle('hidden');
            $('mobile-menu-btn')?.setAttribute('aria-expanded', String(!isHidden));
        });
        $('btn-open-cmdk')?.addEventListener('click', openCmdK);
        $('cmdk-modal')?.addEventListener('click', (e) => {
            if (e.target.id === 'cmdk-modal') closeCmdK();
        });
        $('cmdk-input')?.addEventListener('input', (e) => renderCmdKResults(e.target.value));
        $('cmdk-input')?.addEventListener('keydown', (e) => {
            if (!_cmdkList.length) return;
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                _cmdkIdx = (_cmdkIdx + 1) % _cmdkList.length;
                syncCmdkSelection();
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                _cmdkIdx = (_cmdkIdx - 1 + _cmdkList.length) % _cmdkList.length;
                syncCmdkSelection();
            } else if (e.key === 'Enter') {
                e.preventDefault();
                const picked = _cmdkList[_cmdkIdx];
                if (picked) {
                    closeCmdK();
                    picked.action();
                }
            }
        });
        window.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                openCmdK();
            } else if (e.key === 'Escape') {
                closeCmdK();
                closeConnectModal();
            }
        });

        // Global Event Listeners
        document.querySelectorAll('[data-open-bug-modal]').forEach(el => {
            el.addEventListener('click', (e) => {
                e.preventDefault();
                openBugReportModal();
            });
        });
        $('close-connect-modal')?.addEventListener('click', closeConnectModal);
        $('connect-modal')?.addEventListener('click', (e) => {
            if (e.target.id === 'connect-modal') closeConnectModal();
        });

        const STATIC_I18N = {
            fr: {
                'banner.pill': 'Mise à jour continue',
                'banner.text': 'Le site évolue chaque jour — certains ajustements peuvent encore survenir.',
                'banner.report': 'Signaler un bug',
                'nav.home': 'Accueil',
                'nav.commands': 'Commandes',
                'nav.status': 'Statut Live',
                'nav.changelog': 'Nouveautés v10',
                'nav.guides': 'Guides & Setup',
                'nav.support': 'Support',
                'nav.search': 'Rechercher...',
                'nav.online': 'En ligne',
                'nav.login': 'Se connecter',
                'nav.profile': '👤 Mon Profil',
                'sidebar.sync_live': 'Sync Live 1.2s',
                'grp.general': 'GÉNÉRAL',
                'grp.protection': 'PROTECTION',
                'grp.modules': 'MODULES',
                'grp.tools': 'OUTILS',
                'mod.overview': "Vue d'Ensemble",
                'mod.analytics': 'Analytique & Santé',
                'mod.virtual': 'Aperçu Virtuel',
                'mod.security': 'Sécurité & Guard',
                'mod.cyberdefense': 'CyberDéfense Pro',
                'mod.captcha': 'Captcha & Vérif Pro',
                'mod.members': 'Membres & Mod',
                'mod.automod': 'Auto-Modération',
                'mod.tickets': 'Tickets Pro',
                'mod.economy': 'Économie & XP',
                'mod.music': 'Studio Musique HD',
                'mod.voicelogs': 'Vocaux & Logs',
                'mod.welcome': 'Bienvenue & Rôles',
                'mod.community': 'Communauté',
                'mod.notifications': 'Notifications',
                'mod.roles_invites': 'Rôles & Invites',
                'mod.announce': 'Annonces',
                'mod.backups': 'Backups & Guard',
                'mod.activity': 'Journal & Export',
                'nav_home': 'Accueil',
                'nav_commands': 'Commandes',
                'footer_tagline': '<strong>ShieldGuard v10.0</strong> • Suite Sécurité &amp; Musique Discord 24/7',
                'footer_staff_kicker': 'ÉQUIPE OFFICIELLE',
                'footer_staff_title': 'Notre Staff ShieldGuard',
                'footer_staff_sub': 'Synchronisé en direct depuis le serveur Discord officiel ShieldGuard.',
                'footer_staff_cta': 'Rejoindre le Support',
                'footer_status': 'Statut Live',
                'footer_premium': 'Premium & VIP',
                'footer_support': 'Support Discord',
                'save_unsaved': '⚠️ Modifications non enregistrées',
                'save_discard': 'Réinitialiser',
                'save_apply': '💾 Enregistrer en temps réel',
                'modal_login_title': 'Connexion à ShieldGuard',
                'modal_login_sub': 'Connectez votre compte Discord pour accéder à votre profil et gérer vos serveurs en temps réel.',
                'modal_perk_1': 'Authentification officielle <strong>Discord OAuth2</strong>',
                'modal_perk_2': 'Accès exclusif à <strong>vos serveurs administrables</strong>',
                'modal_perk_3': 'Synchronisation <strong>instantanée</strong> avec votre bot',
                'modal_login_btn': 'Se connecter avec Discord',
                'cmdk_placeholder': 'Rechercher une page ou une commande (/ticket, /protect, /backup...)'
            },
            en: {
                'banner.pill': 'Continuous updates',
                'banner.text': 'This site evolves daily — minor adjustments may occasionally occur.',
                'banner.report': 'Report a bug',
                'nav.home': 'Home',
                'nav.commands': 'Commands',
                'nav.status': 'Live Status',
                'nav.changelog': 'Changelog v10',
                'nav.guides': 'Guides & Setup',
                'nav.support': 'Support',
                'nav.search': 'Search...',
                'nav.online': 'Online',
                'nav.login': 'Sign In',
                'nav.profile': '👤 My Profile',
                'sidebar.sync_live': 'Live Sync 1.2s',
                'grp.general': 'GENERAL',
                'grp.protection': 'PROTECTION',
                'grp.modules': 'MODULES',
                'grp.tools': 'TOOLS',
                'mod.overview': 'Overview',
                'mod.analytics': 'Analytics & Health',
                'mod.virtual': 'Virtual Preview',
                'mod.security': 'Security & Guard',
                'mod.cyberdefense': 'CyberDefense Pro',
                'mod.captcha': 'Captcha & Verify Pro',
                'mod.members': 'Members & Mod',
                'mod.automod': 'Auto-Moderation',
                'mod.tickets': 'Tickets Pro',
                'mod.economy': 'Economy & XP',
                'mod.music': 'HD Music Studio',
                'mod.voicelogs': 'Voice & Logs',
                'mod.welcome': 'Welcome & Roles',
                'mod.community': 'Community',
                'mod.notifications': 'Notifications',
                'mod.roles_invites': 'Roles & Invites',
                'mod.announce': 'Announcements',
                'mod.backups': 'Backups & Guard',
                'mod.activity': 'Audit & Export',
                'nav_home': 'Home',
                'nav_commands': 'Commands',
                'footer_tagline': '<strong>ShieldGuard v10.0</strong> • 24/7 Discord Security &amp; HD Music Suite',
                'footer_staff_kicker': 'OFFICIAL TEAM',
                'footer_staff_title': 'Our ShieldGuard Staff',
                'footer_staff_sub': 'Synced live from the official ShieldGuard Discord server.',
                'footer_staff_cta': 'Join Support',
                'footer_status': 'Live Status',
                'footer_premium': 'Premium & VIP',
                'footer_support': 'Discord Support',
                'save_unsaved': '⚠️ Unsaved changes',
                'save_discard': 'Discard',
                'save_apply': '💾 Save in real time',
                'modal_login_title': 'Sign in to ShieldGuard',
                'modal_login_sub': 'Connect your Discord account to access your profile and manage your servers in real time.',
                'modal_perk_1': 'Official <strong>Discord OAuth2</strong> authentication',
                'modal_perk_2': 'Exclusive access to <strong>your manageable servers</strong>',
                'modal_perk_3': '<strong>Instant</strong> real-time sync with your bot',
                'modal_login_btn': 'Sign in with Discord',
                'cmdk_placeholder': 'Search a page or command (/ticket, /protect, /backup...)'
            }
        };

        const applyStaticI18n = () => {
            const dict = STATIC_I18N[lang] || STATIC_I18N.fr;
            document.documentElement.lang = lang;
            document.title = lang === 'en'
                ? 'ShieldGuard v10.0 — 24/7 Discord Security, HD Music & Real-Time Dashboard'
                : 'ShieldGuard v10.0 — Sécurité Discord 24/7, Musique HD & Dashboard Temps Réel';
            document.querySelectorAll('[data-i18n]').forEach(el => {
                const k = el.getAttribute('data-i18n');
                if (k && dict[k]) el.textContent = dict[k];
            });
            document.querySelectorAll('[data-i18n-html]').forEach(el => {
                const k = el.getAttribute('data-i18n-html');
                if (k && dict[k]) el.innerHTML = dict[k];
            });
            document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
                const k = el.getAttribute('data-i18n-placeholder');
                if (k && dict[k]) el.setAttribute('placeholder', dict[k]);
            });
            const lt = $('lang-toggle');
            if (lt) lt.textContent = lang === 'en' ? 'EN' : 'FR';
            const cmdIn = $('cmdk-input');
            if (cmdIn) cmdIn.placeholder = lang === 'en'
                ? 'Search a page, module or command (/ticket, /antialt, /nuke...)'
                : 'Rechercher une page, module ou commande (/ticket, /antialt, /nuke...)';
            const pillName = $('mee6-server-pill-name');
            if (pillName && (pillName.textContent === 'Mes Serveurs' || pillName.textContent === 'My Servers')) {
                pillName.textContent = lang === 'en' ? 'My Servers' : 'Mes Serveurs';
            }
            renderFooterStaff(API.getStats());
        };
        window._sgApplyI18n = applyStaticI18n;
        applyStaticI18n();

        $('lang-toggle')?.addEventListener('click', () => {
            lang = lang === 'fr' ? 'en' : 'fr';
            localStorage.setItem('sg_lang', lang);
            applyStaticI18n();
            renderNavbarAuth();
            router();
            toast(lang === 'en' ? '🇬🇧 Language switched to English!' : '🇫🇷 Langue passée en Français !');
        });

        $('btn-oauth-login')?.addEventListener('click', async () => {
            const btn = $('btn-oauth-login');
            const label = $('btn-oauth-label');
            const prev = label ? label.textContent : '';
            if (btn) btn.disabled = true;
            if (label) label.textContent = lang === 'en' ? 'Connecting to Discord...' : 'Connexion à Discord...';
            try {
                await API.startOAuthLogin();
            } catch (err) {
                toast(err.message, 'error');
                if (btn) btn.disabled = false;
                if (label) label.textContent = prev;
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

        // Synchro bidirectionnelle : toute modif faite sur Discord se reflète sans recharger ni faire sauter le scroll
        API.onGuildUpdated(async (evt) => {
            if (!activeGuildId || evt.guildId !== activeGuildId) return;
            if (!window.location.hash.startsWith('#dashboard/')) return;
            if (draftSection || evt.source === 'web') return;
            const activeEl = document.activeElement;
            if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT')) return;
            try {
                const fresh = await API.getGuildOverview(activeGuildId);
                activeGuildData = fresh;
                const sy = window.scrollY;
                renderDashTabBody();
                window.scrollTo(0, sy);
                if (evt.source === 'discord') {
                    toast(lang === 'en' ? '🔄 Updated live from Discord' : '🔄 Mis à jour en direct depuis Discord');
                }
            } catch {}
        });

        // Après une modif web, repasse le badge en "En direct" sans jamais reconstruire toute la page
        setInterval(async () => {
            if (!activeGuildId || !window.location.hash.startsWith('#dashboard/')) return;
            const chip = $('guild-sync-chip');
            if (!chip || !chip.classList.contains('syncing') || draftSection) return;
            try {
                const fresh = await API.getGuildOverview(activeGuildId);
                if (fresh.syncStatus !== 'syncing') {
                    activeGuildData = fresh;
                    chip.classList.remove('syncing');
                    const txt = $('guild-sync-text');
                    if (txt) txt.textContent = lang === 'en' ? 'Live (just now)' : 'En direct (à l\'instant)';
                }
            } catch {}
        }, 2500);

        // Thème visuel global V6.5 (Carbon / Aurora / Frost / Emerald / Cyber)
        const SITE_THEMES = [
            { id: 'carbon',   ico: '◆',  lbl: 'Carbon' },
            { id: 'aurora',   ico: '🌅', lbl: 'Aurora' },
            { id: 'frost',    ico: '❄️', lbl: 'Frost' },
            { id: 'emerald',  ico: '🌿', lbl: 'Emerald' },
            { id: 'cyber',    ico: '⚡', lbl: 'Cyber' }
        ];
        const applySiteTheme = (themeId) => {
            const th = SITE_THEMES.find(x => x.id === themeId) || SITE_THEMES[0];
            document.documentElement.setAttribute('data-theme', th.id);
            localStorage.setItem('sg_site_theme_v5', th.id);
            if ($('theme-cycle-ico')) $('theme-cycle-ico').textContent = th.ico;
            if ($('theme-cycle-lbl')) $('theme-cycle-lbl').textContent = th.lbl;
            return th;
        };
        applySiteTheme(localStorage.getItem('sg_site_theme_v5') || 'carbon');
        $('btn-theme-cycle')?.addEventListener('click', () => {
            const cur = document.documentElement.getAttribute('data-theme') || 'carbon';
            const idx = SITE_THEMES.findIndex(x => x.id === cur);
            const next = applySiteTheme(SITE_THEMES[(idx + 1) % SITE_THEMES.length].id);
            toast(lang === 'en' ? `${next.ico} ${next.lbl} theme enabled!` : `${next.ico} Thème ${next.lbl} activé !`);
        });

        // Effet Spotlight Curseur fluide 60fps (throttlé rAF pour zéro lag CPU)
        let _spotRaf = 0;
        let _spotEvt = null;
        document.addEventListener('pointermove', (e) => {
            _spotEvt = e;
            if (_spotRaf) return;
            _spotRaf = requestAnimationFrame(() => {
                _spotRaf = 0;
                const ev = _spotEvt;
                if (!ev) return;
                const card = ev.target?.closest?.('.card, .pillar-card, .guild-card, .cmd-card, .bento-card, .dash-bento-tile, .kpi-card, .prem-card, .prem-feat-card, .home-mod-card, .sg-guide-card, .st-kpi-card, .cmd-card-pro, .sg-staff-card, .sg-cl-card, .sg-v2-card, .sg-compare-card');
                if (!card) return;
                const rect = card.getBoundingClientRect();
                card.style.setProperty('--mx', `${Math.round(ev.clientX - rect.left)}px`);
                card.style.setProperty('--my', `${Math.round(ev.clientY - rect.top)}px`);
            });
        }, { passive: true });

        // Scroll-to-Top flottant
        const scrollBtn = $('sg-scroll-top');
        if (scrollBtn) {
            window.addEventListener('scroll', () => {
                scrollBtn.classList.toggle('hidden', window.scrollY < 320);
            }, { passive: true });
            scrollBtn.addEventListener('click', () => {
                window.scrollTo({ top: 0, behavior: 'smooth' });
            });
        }

        router();
    }

    document.addEventListener('DOMContentLoaded', bootstrap);
})();