/**
 * @file api.js
 * @description Client 100% temps réel (SSE 3s + live-stats.json + REST + Discord OAuth2) — Zéro fausse statistique.
 */

window.ShieldGuardAPI = (() => {
    const LS_TOKEN = 'sg_auth_token';

    let eventSource = null;
    let pollTimer = null;
    let tickTimer = null;
    let statsListeners = [];
    let pingHistory = [];

    let currentStats = {
        status: 'connecting',
        version: window.SHIELDGUARD_CONFIG.VERSION,
        botName: 'ShieldGuard',
        avatar: null,
        servers: null,
        members: null,
        channels: null,
        commands: window.SHIELDGUARD_CONFIG.COMMANDS_CATALOG.length,
        events: 25,
        ping: null,
        uptimeMs: null,
        startedAt: null,
        ramBotMB: null,
        ramHostPercent: null,
        cpuLoad: null,
        nodeVersion: null,
        inviteUrl: window.SHIELDGUARD_CONFIG.DEFAULT_INVITE_URL,
        supportUrl: window.SHIELDGUARD_CONFIG.SUPPORT_URL,
        connected: false,
        source: null, // 'sse' | 'snapshot' | null
        lastSyncAt: null,
        pingHistory: []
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
    // 📡 TEMPS RÉEL 100% VRAI (SSE 3s + live-stats.json)
    // ==========================================
    function onStats(cb) {
        statsListeners.push(cb);
        cb(currentStats);
    }

    function emitStats(next) {
        currentStats = next;
        for (const cb of statsListeners) {
            try { cb(currentStats); } catch {}
        }
    }

    function ingestRealStats(raw, source) {
        if (!raw || typeof raw !== 'object') return;
        const pingVal = typeof raw.ping === 'number' ? Math.max(0, Math.round(raw.ping)) : null;
        if (pingVal !== null) {
            pingHistory.push(pingVal);
            if (pingHistory.length > 20) pingHistory = pingHistory.slice(-20);
        }

        const startedAt = typeof raw.startedAt === 'number'
            ? raw.startedAt
            : (typeof raw.uptimeMs === 'number' && typeof raw.timestamp === 'number' ? raw.timestamp - raw.uptimeMs : currentStats.startedAt);

        const uptimeMs = startedAt ? Math.max(0, Date.now() - startedAt) : (raw.uptimeMs ?? null);

        emitStats({
            ...currentStats,
            ...raw,
            ping: pingVal,
            startedAt,
            uptimeMs,
            connected: true,
            source,
            lastSyncAt: raw.timestamp || Date.now(),
            pingHistory: [...pingHistory]
        });
    }

    async function fetchSnapshotFallback() {
        const url = window.SHIELDGUARD_CONFIG.LIVE_STATS_JSON_URL;
        if (!url) return false;
        try {
            const res = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
            if (!res.ok) return false;
            const data = await res.json();
            if (data && typeof data.servers === 'number') {
                ingestRealStats(data, 'snapshot');
                return true;
            }
        } catch {}
        return false;
    }

    function connectRealtime() {
        if (eventSource) {
            try { eventSource.close(); } catch {}
            eventSource = null;
        }
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
        if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }

        // Ticker 1s pour mettre à jour l'uptime en continu à partir du vrai startedAt + l'âge de synchro
        tickTimer = setInterval(() => {
            if (currentStats.connected && currentStats.startedAt) {
                emitStats({
                    ...currentStats,
                    uptimeMs: Math.max(0, Date.now() - currentStats.startedAt)
                });
            }
        }, 1000);

        const base = getApiUrl();
        if (base) {
            // 1. Fetch immédiat /api/stats puis flux SSE 3s en direct
            fetch(`${base}/api/stats`, { cache: 'no-store' })
                .then(r => r.ok ? r.json() : null)
                .then(data => { if (data) ingestRealStats(data, 'sse'); })
                .catch(() => {});

            try {
                eventSource = new EventSource(`${base}/api/stream`);
                eventSource.addEventListener('stats', (e) => {
                    try {
                        ingestRealStats(JSON.parse(e.data), 'sse');
                    } catch {}
                });
                eventSource.onerror = () => {
                    fetchSnapshotFallback();
                };
            } catch {}
        }

        // 2. Fallback live-data/live-stats.json (toutes les 15s si SSE direct non connecté)
        fetchSnapshotFallback();
        pollTimer = setInterval(() => {
            if (currentStats.source !== 'sse') {
                fetchSnapshotFallback();
            }
        }, 15000);
    }

    // ==========================================
    // 🔄 FLUX RÉEL DES DERNIÈRES MISES À JOUR DU BOT
    // ==========================================
    async function getRecentBotUpdates() {
        const url = window.SHIELDGUARD_CONFIG.BOT_COMMITS_API_URL;
        if (!url) return [];
        try {
            const res = await fetch(url, { cache: 'no-store' });
            if (!res.ok) return [];
            const commits = await res.json();
            if (!Array.isArray(commits)) return [];
            return commits.map(c => ({
                sha: (c.sha || '').slice(0, 7),
                message: (c.commit?.message || '').split('\n')[0],
                date: c.commit?.author?.date || null
            }));
        } catch {
            return [];
        }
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
        getRecentBotUpdates,
        getMe,
        updateProfile,
        getGuildOverview,
        saveGuildSection,
        getCommands
    };
})();
