/**
 * @file api.js
 * @description Client temps réel (SSE + REST + OAuth2) avec bascule fluide entre Bot API Live et Sandbox Interactif local.
 */

window.ShieldGuardAPI = (() => {
    const LS_API_URL = 'sg_api_url';
    const LS_TOKEN = 'sg_auth_token';
    const LS_DEMO = 'sg_demo_state';

    let eventSource = null;
    let demoTicker = null;
    let statsListeners = [];
    let currentStats = {
        status: 'online',
        version: '6.0.0',
        botName: 'ShieldGuard',
        servers: 128,
        members: 48620,
        channels: 3420,
        commands: 33,
        events: 25,
        ping: 34,
        uptimeMs: 432000000,
        ramBotMB: 68,
        ramHostPercent: 32,
        cpuLoad: 0.24,
        nodeVersion: 'v22.x',
        inviteUrl: window.SHIELDGUARD_CONFIG.DEFAULT_INVITE_URL,
        supportUrl: window.SHIELDGUARD_CONFIG.SUPPORT_URL,
        mode: 'demo',
        timestamp: Date.now()
    };

    function getApiUrl() {
        const saved = localStorage.getItem(LS_API_URL);
        if (saved !== null) return saved.trim().replace(/\/+$/, '');
        return (window.SHIELDGUARD_CONFIG.DEFAULT_API_URL || '').replace(/\/+$/, '');
    }

    function setApiUrl(url) {
        const clean = (url || '').trim().replace(/\/+$/, '');
        localStorage.setItem(LS_API_URL, clean);
        connectRealtime();
    }

    function getToken() {
        return localStorage.getItem(LS_TOKEN) || '';
    }

    function setToken(tok) {
        if (tok) localStorage.setItem(LS_TOKEN, tok);
        else localStorage.removeItem(LS_TOKEN);
    }

    function isLiveApiConfigured() {
        return Boolean(getApiUrl());
    }

    function computeDemoAudit(gConf, tConf) {
        const checks = [
            { key: 'antiRaid', pts: 15, ok: Boolean(gConf.antiRaid) },
            { key: 'antiNuke', pts: 15, ok: Boolean(gConf.antiNuke) },
            { key: 'antiBot', pts: 10, ok: Boolean(gConf.antiBot) },
            { key: 'antiLink', pts: 10, ok: Boolean(gConf.antiLink) },
            { key: 'antiSpam', pts: 10, ok: Boolean(gConf.antiSpam) },
            { key: 'protectServer', pts: 15, ok: Boolean(gConf.protectServer) },
            { key: 'honeypot', pts: 10, ok: Boolean(gConf.honeypotChannel) },
            { key: 'logs', pts: 15, ok: Boolean(gConf.logChannel || Object.values(gConf.advancedLogs || {}).some(Boolean)) }
        ];
        const score = checks.reduce((s, c) => s + (c.ok ? c.pts : 0), 0);
        return { score, checks, hasTickets: Boolean(tConf?.categoryId) };
    }

    function loadDemoState() {
        try {
            const raw = localStorage.getItem(LS_DEMO);
            if (!raw) return null;
            return JSON.parse(raw);
        } catch {
            return null;
        }
    }

    function saveDemoState(state) {
        localStorage.setItem(LS_DEMO, JSON.stringify(state));
    }

    function startDemoSession(username) {
        const state = window.SHIELDGUARD_CONFIG.createDemoData(username);
        saveDemoState(state);
        setToken('');
        return { user: state.user, profile: state.profile, guilds: state.guilds, mode: 'demo' };
    }

    function isDemoLoggedIn() {
        return Boolean(loadDemoState());
    }

    function logout() {
        const apiUrl = getApiUrl();
        const tok = getToken();
        if (apiUrl && tok) {
            fetch(`${apiUrl}/api/auth/logout`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${tok}` }
            }).catch(() => {});
        }
        setToken('');
        localStorage.removeItem(LS_DEMO);
    }

    function captureOAuthHash() {
        const hash = window.location.hash || '';
        const match = hash.match(/sg_token=([^&]+)/);
        if (match) {
            setToken(decodeURIComponent(match[1]));
            localStorage.removeItem(LS_DEMO);
            window.location.hash = '#profile';
            return true;
        }
        return false;
    }

    async function apiFetch(path, options = {}) {
        const base = getApiUrl();
        if (!base) throw new Error('NO_API_URL');
        const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
        const tok = getToken();
        if (tok) headers.Authorization = `Bearer ${tok}`;
        const res = await fetch(`${base}${path}`, { ...options, headers });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || data.error || `HTTP ${res.status}`);
        return data;
    }

    async function testConnection(url) {
        const clean = (url || '').trim().replace(/\/+$/, '');
        if (!clean) throw new Error('URL vide');
        const res = await fetch(`${clean}/api/stats`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.json();
    }

    function startOAuthLogin(urlOverride) {
        const base = (urlOverride || getApiUrl()).trim().replace(/\/+$/, '');
        if (!base) throw new Error('Renseignez d\'abord l\'URL publique de votre bot ShieldGuard.');
        setApiUrl(base);
        const returnTo = `${window.location.origin}${window.location.pathname}`;
        window.location.href = `${base}/api/auth/discord?returnTo=${encodeURIComponent(returnTo)}`;
    }

    // ==========================================
    // 📡 TEMPS RÉEL (SSE + HEARTBEAT)
    // ==========================================
    function onStats(cb) {
        statsListeners.push(cb);
        cb(currentStats);
    }

    function emitStats(stats) {
        currentStats = stats;
        for (const cb of statsListeners) {
            try { cb(stats); } catch {}
        }
    }

    function connectRealtime() {
        if (eventSource) {
            try { eventSource.close(); } catch {}
            eventSource = null;
        }
        if (demoTicker) {
            clearInterval(demoTicker);
            demoTicker = null;
        }

        const base = getApiUrl();
        if (base) {
            try {
                eventSource = new EventSource(`${base}/api/stream`);
                eventSource.addEventListener('stats', (e) => {
                    try {
                        const parsed = JSON.parse(e.data);
                        emitStats({ ...parsed, mode: 'live' });
                    } catch {}
                });
                eventSource.onerror = () => {
                    emitStats({ ...currentStats, mode: 'demo' });
                };
                return;
            } catch {}
        }

        // Simulation télémétrie douce si aucune API distante n'est encore renseignée
        emitStats({ ...currentStats, mode: 'demo' });
        demoTicker = setInterval(() => {
            const jitter = Math.floor(Math.random() * 9) - 4;
            emitStats({
                ...currentStats,
                ping: Math.max(24, Math.min(58, (currentStats.ping || 34) + jitter)),
                uptimeMs: (currentStats.uptimeMs || 0) + 5000,
                timestamp: Date.now(),
                mode: 'demo'
            });
        }, 5000);
    }

    // ==========================================
    // 👤 AUTH & PROFIL
    // ==========================================
    async function getMe() {
        if (getToken() && getApiUrl()) {
            try {
                const live = await apiFetch('/api/auth/me');
                return { ...live, mode: 'live' };
            } catch {
                setToken('');
            }
        }
        const demo = loadDemoState();
        if (demo) {
            // Met à jour les scores d'audit démo en direct
            for (const g of demo.guilds) {
                const detail = demo.guildDetails[g.id];
                if (detail) {
                    const audit = computeDemoAudit(detail.config, detail.tickets);
                    g.securityScore = audit.score;
                }
            }
            return { user: demo.user, profile: demo.profile, guilds: demo.guilds, mode: 'demo' };
        }
        return null;
    }

    async function updateProfile(patch) {
        if (getToken() && getApiUrl()) {
            const res = await apiFetch('/api/profile', { method: 'PATCH', body: JSON.stringify(patch) });
            return res.profile;
        }
        const demo = loadDemoState();
        if (!demo) throw new Error('Not logged in');
        demo.profile = { ...demo.profile, ...patch, updatedAt: Date.now() };
        saveDemoState(demo);
        return demo.profile;
    }

    // ==========================================
    // 🏰 SERVEURS & CONFIGURATION TEMPS RÉEL
    // ==========================================
    async function getGuildOverview(guildId) {
        if (getToken() && getApiUrl()) {
            return await apiFetch(`/api/guilds/${guildId}`);
        }
        const demo = loadDemoState();
        const detail = demo?.guildDetails?.[guildId];
        if (!detail) throw new Error('Serveur introuvable');
        detail.audit = computeDemoAudit(detail.config, detail.tickets);
        return JSON.parse(JSON.stringify(detail));
    }

    async function saveGuildSection(guildId, section, payload) {
        if (getToken() && getApiUrl()) {
            const res = await apiFetch(`/api/guilds/${guildId}/${section}`, {
                method: 'PATCH',
                body: JSON.stringify(payload)
            });
            return res.data;
        }
        const demo = loadDemoState();
        const detail = demo?.guildDetails?.[guildId];
        if (!detail) throw new Error('Serveur introuvable');

        if (section === 'security' || section === 'automod' || section === 'voice-logs') {
            detail.config = { ...detail.config, ...payload };
            if (payload.advancedLogs) {
                detail.config.advancedLogs = { ...(detail.config.advancedLogs || {}), ...payload.advancedLogs };
            }
        } else if (section === 'tickets') {
            detail.tickets = { ...detail.tickets, ...payload };
        } else if (section === 'welcome') {
            const { autoroles, ...wRest } = payload;
            detail.welcome = { ...detail.welcome, ...wRest };
            if (autoroles) detail.config.autoroles = autoroles;
        } else if (section === 'community') {
            const { addTrigger, removeTrigger, ...cRest } = payload;
            detail.config = { ...detail.config, ...cRest };
            if (addTrigger?.trigger && addTrigger?.response) {
                const clean = addTrigger.trigger.trim().toLowerCase();
                detail.autoResponder = detail.autoResponder.filter(t => t.trigger !== clean);
                detail.autoResponder.push({ trigger: clean, response: addTrigger.response, mode: addTrigger.mode || 'exact' });
            }
            if (removeTrigger) {
                detail.autoResponder = detail.autoResponder.filter(t => t.trigger !== removeTrigger);
            }
        } else if (section === 'actions') {
            if (payload.action === 'full_shield') {
                Object.assign(detail.config, {
                    antiRaid: true, raidThreshold: 4, antiNuke: true, antiBot: true,
                    antiLink: true, antiSpam: true, antiMention: true, protectServer: true,
                    warnTiers: 'strict', nightMode: 'auto'
                });
            } else if (payload.action === 'toggle_lockdown') {
                detail.lockdownActive = !detail.lockdownActive;
            } else if (payload.action === 'create_backup') {
                detail.backups.unshift({
                    id: `bkp-${Math.random().toString(16).slice(2, 8)}`,
                    name: `Snapshot Web`,
                    createdAt: Date.now(),
                    channels: detail.guild.channelCount,
                    roles: detail.guild.roleCount
                });
            }
        }

        detail.audit = computeDemoAudit(detail.config, detail.tickets);
        const gCard = demo.guilds.find(g => g.id === guildId);
        if (gCard) gCard.securityScore = detail.audit.score;
        saveDemoState(demo);
        return JSON.parse(JSON.stringify(detail));
    }

    async function getCommands() {
        if (getApiUrl()) {
            try {
                const live = await apiFetch('/api/commands');
                if (Array.isArray(live.commands) && live.commands.length > 0) {
                    return live.commands.map(c => {
                        const meta = window.SHIELDGUARD_CONFIG.COMMANDS_CATALOG.find(m => m.name === c.name);
                        return {
                            name: c.name,
                            cat: meta?.cat || 'config',
                            fr: c.description,
                            en: c.descriptionEn || c.description,
                            subs: (c.subcommands || []).map(s => s.name)
                        };
                    });
                }
            } catch {}
        }
        return window.SHIELDGUARD_CONFIG.COMMANDS_CATALOG;
    }

    return {
        getApiUrl,
        setApiUrl,
        isLiveApiConfigured,
        getToken,
        captureOAuthHash,
        testConnection,
        startOAuthLogin,
        startDemoSession,
        isDemoLoggedIn,
        logout,
        connectRealtime,
        onStats,
        getStats: () => currentStats,
        getMe,
        updateProfile,
        getGuildOverview,
        saveGuildSection,
        getCommands
    };
})();
