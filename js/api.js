/**
 * @file api.js
 * @description Client temps réel (SSE + REST + Discord OAuth2) pour ShieldGuard Web Dashboard.
 */

window.ShieldGuardAPI = (() => {
    const LS_TOKEN = 'sg_auth_token';

    let eventSource = null;
    let heartbeatTimer = null;
    let statsListeners = [];
    let currentStats = {
        status: 'online',
        version: '6.0.0',
        botName: 'ShieldGuard',
        servers: 0,
        members: 0,
        channels: 0,
        commands: 33,
        events: 25,
        ping: 32,
        uptimeMs: 0,
        ramBotMB: 64,
        ramHostPercent: 28,
        cpuLoad: 0.2,
        nodeVersion: 'v22.x',
        inviteUrl: window.SHIELDGUARD_CONFIG.DEFAULT_INVITE_URL,
        supportUrl: window.SHIELDGUARD_CONFIG.SUPPORT_URL,
        connected: false,
        timestamp: Date.now()
    };

    function getApiUrl() {
        return (window.SHIELDGUARD_CONFIG.API_URL || '').trim().replace(/\/+$/, '');
    }

    function getToken() {
        return localStorage.getItem(LS_TOKEN) || '';
    }

    function setToken(tok) {
        if (tok) localStorage.setItem(LS_TOKEN, tok);
        else localStorage.removeItem(LS_TOKEN);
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
    }

    function captureOAuthHash() {
        const hash = window.location.hash || '';
        const match = hash.match(/sg_token=([^&]+)/);
        if (match) {
            setToken(decodeURIComponent(match[1]));
            window.location.hash = '#profile';
            return true;
        }
        return false;
    }

    async function apiFetch(path, options = {}) {
        const base = getApiUrl();
        if (!base) throw new Error('API_UNAVAILABLE');
        const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
        const tok = getToken();
        if (tok) headers.Authorization = `Bearer ${tok}`;
        const res = await fetch(`${base}${path}`, { ...options, headers });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || data.error || `HTTP ${res.status}`);
        return data;
    }

    function startOAuthLogin() {
        const base = getApiUrl();
        if (!base) {
            throw new Error('Configurez API_URL dans js/config.js (URL de votre serveur ShieldGuard).');
        }
        const returnTo = `${window.location.origin}${window.location.pathname}`;
        window.location.href = `${base}/api/auth/discord?returnTo=${encodeURIComponent(returnTo)}`;
    }

    // ==========================================
    // 📡 TEMPS RÉEL (SSE)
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
        if (heartbeatTimer) {
            clearInterval(heartbeatTimer);
            heartbeatTimer = null;
        }

        const base = getApiUrl();
        if (base) {
            try {
                eventSource = new EventSource(`${base}/api/stream`);
                eventSource.addEventListener('stats', (e) => {
                    try {
                        const parsed = JSON.parse(e.data);
                        emitStats({ ...parsed, connected: true });
                    } catch {}
                });
                eventSource.onerror = () => {
                    emitStats({ ...currentStats, connected: false });
                };
                return;
            } catch {}
        }

        emitStats({ ...currentStats, connected: false });
    }

    // ==========================================
    // 👤 AUTH & PROFIL
    // ==========================================
    async function getMe() {
        if (!getToken() || !getApiUrl()) return null;
        try {
            return await apiFetch('/api/auth/me');
        } catch {
            setToken('');
            return null;
        }
    }

    async function updateProfile(patch) {
        const res = await apiFetch('/api/profile', { method: 'PATCH', body: JSON.stringify(patch) });
        return res.profile;
    }

    // ==========================================
    // 🏰 SERVEURS & CONFIGURATION TEMPS RÉEL
    // ==========================================
    async function getGuildOverview(guildId) {
        return await apiFetch(`/api/guilds/${guildId}`);
    }

    async function saveGuildSection(guildId, section, payload) {
        const res = await apiFetch(`/api/guilds/${guildId}/${section}`, {
            method: 'PATCH',
            body: JSON.stringify(payload)
        });
        return res.data;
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
        getToken,
        captureOAuthHash,
        startOAuthLogin,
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
