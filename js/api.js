/**
 * @file api.js
 * @description Client 100% temps réel (SSE 3s + Vraie connexion Discord OAuth2 serveur & directe + Profils & Serveurs réels).
 */

window.ShieldGuardAPI = (() => {
    const LS_TOKEN = 'sg_auth_token';
    const LS_DISCORD_TOKEN = 'sg_discord_access_token';
    const LS_PROFILE_LOCAL = 'sg_user_profile_prefs';
    const SS_ME_CACHE = 'sg_me_cache_v1';
    const LS_STATS_CACHE = 'sg_stats_cache_v1';

    function readCachedStats() {
        try {
            const raw = JSON.parse(localStorage.getItem(LS_STATS_CACHE) || 'null');
            if (raw && raw.ts && (Date.now() - raw.ts) < 30 * 60 * 1000 && raw.data) return raw.data;
        } catch {}
        return null;
    }
    function writeCachedStats(data) {
        try {
            if (!data || !data.servers) return;
            localStorage.setItem(LS_STATS_CACHE, JSON.stringify({ ts: Date.now(), data }));
        } catch {}
    }
    function getCachedMe() {
        try {
            if (!getToken() && !getDiscordToken()) return null;
            const raw = JSON.parse(sessionStorage.getItem(SS_ME_CACHE) || 'null');
            if (raw && raw.ts && (Date.now() - raw.ts) < 10 * 60 * 1000 && raw.data?.user) return raw.data;
        } catch {}
        return null;
    }
    function setCachedMe(data) {
        try {
            if (data?.user) sessionStorage.setItem(SS_ME_CACHE, JSON.stringify({ ts: Date.now(), data }));
            else sessionStorage.removeItem(SS_ME_CACHE);
        } catch {}
    }

    let eventSource = null;
    let pollTimer = null;
    let tickTimer = null;
    let sseErrorCount = 0;
    let backendOffline = false;
    let statsListeners = [];
    let guildListeners = [];
    let pingHistory = [];

    let currentStats = {
        status: 'connecting',
        version: window.SHIELDGUARD_CONFIG.VERSION,
        botName: 'ShieldGuard',
        botId: window.SHIELDGUARD_CONFIG.DISCORD_CLIENT_ID || null,
        avatar: null,
        banner: null,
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
        supportGuild: null,
        oauthConfigured: false,
        connected: false,
        botSynced: false,
        source: null,
        lastSyncAt: null,
        pingHistory: [],
        ...(readCachedStats() || {})
    };

    function getApiUrl() {
        return (window.SHIELDGUARD_CONFIG.API_URL || '').trim().replace(/\/+$/, '');
    }

    function getToken() { return localStorage.getItem(LS_TOKEN) || ''; }
    function setToken(tok) {
        if (tok) localStorage.setItem(LS_TOKEN, tok);
        else localStorage.removeItem(LS_TOKEN);
    }

    function getDiscordToken() { return localStorage.getItem(LS_DISCORD_TOKEN) || ''; }
    function setDiscordToken(tok) {
        if (tok) localStorage.setItem(LS_DISCORD_TOKEN, tok);
        else localStorage.removeItem(LS_DISCORD_TOKEN);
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
        setDiscordToken('');
        setCachedMe(null);
    }

    /**
     * Capture le retour Discord OAuth2 :
     * - #sg_token=... (flux serveur Render /api/auth/callback)
     * - #access_token=... (flux direct Discord OAuth2 Implicit Grant)
     */
    function captureOAuthHash() {
        const hash = (window.location.hash || '').replace(/^#/, '');
        if (!hash) return false;
        const params = new URLSearchParams(hash);

        if (params.get('sg_token')) {
            setToken(params.get('sg_token'));
            setDiscordToken('');
            window.location.hash = '#profile';
            return true;
        }
        if (params.get('access_token')) {
            setDiscordToken(params.get('access_token'));
            setToken('');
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
        const dTok = getDiscordToken();
        if (tok) headers.Authorization = `Bearer ${tok}`;
        if (dTok) headers['X-Discord-Token'] = dTok;

        const method = String(options.method || 'GET').toUpperCase();
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), options.timeoutMs || 15000);
        try {
            const res = await fetch(`${base}${path}`, { ...options, headers, signal: ctrl.signal });
            const data = await res.json().catch(() => ({}));
            if (res.status >= 500 && method === 'GET' && !options._retried) {
                clearTimeout(timer);
                await new Promise(r => setTimeout(r, 700));
                return apiFetch(path, { ...options, _retried: true });
            }
            if (!res.ok) {
                const rawErr = String(data.message || data.error || `HTTP ${res.status}`);
                if (rawErr === 'INTERNAL_SERVER_ERROR' || rawErr === 'INTERNAL_ERROR') {
                    throw new Error('Le serveur redémarre ou synchronise, réessayez dans quelques secondes.');
                }
                throw new Error(rawErr);
            }
            return data;
        } catch (err) {
            if (err.name === 'AbortError') throw new Error('Le serveur met trop de temps à répondre (réveil Render en cours, réessayez).');
            throw err;
        } finally {
            clearTimeout(timer);
        }
    }

    /**
     * Lance la vraie connexion Discord OAuth2 (jamais d'erreur "Cannot GET /api/auth/discord")
     */
    async function startOAuthLogin() {
        const base = getApiUrl();
        let health = null;

        if (base) {
            try {
                const res = await fetch(`${base}/api/health`, { cache: 'no-store' });
                if (res.ok) health = await res.json();
            } catch {}
        }

        // 1. Flux OAuth2 serveur complet (Render avec DISCORD_CLIENT_ID + DISCORD_CLIENT_SECRET)
        if (health?.ok && health?.oauthConfigured) {
            const returnTo = `${window.location.origin}${window.location.pathname}`;
            window.location.href = `${base}/api/auth/discord?returnTo=${encodeURIComponent(returnTo)}`;
            return;
        }

        // 2. Flux OAuth2 Discord officiel direct (fonctionne même sans CLIENT_SECRET, sur Render, GitHub Pages ou Live Server)
        const clientId = (
            window.SHIELDGUARD_CONFIG.DISCORD_CLIENT_ID ||
            health?.discordClientId ||
            currentStats.botId ||
            ''
        ).trim();

        if (clientId && /^\d{17,20}$/.test(clientId)) {
            const redirectUri = `${window.location.origin}${window.location.pathname}`;
            const oauthUrl = new URL('https://discord.com/oauth2/authorize');
            oauthUrl.searchParams.set('client_id', clientId);
            oauthUrl.searchParams.set('redirect_uri', redirectUri);
            oauthUrl.searchParams.set('response_type', 'token');
            oauthUrl.searchParams.set('scope', 'identify guilds');
            window.location.href = oauthUrl.toString();
            return;
        }

        throw new Error(
            'Ajoutez DISCORD_CLIENT_ID et DISCORD_CLIENT_SECRET dans les variables Render (ou DISCORD_CLIENT_ID dans js/config.js) pour activer la connexion Discord.'
        );
    }

    // ==========================================
    // 📡 TEMPS RÉEL 100% VRAI (SSE 3s + live-stats.json)
    // ==========================================
    function onStats(cb) {
        statsListeners.push(cb);
        cb(currentStats);
    }

    function onGuildUpdated(cb) {
        guildListeners.push(cb);
    }

    function emitStats(next) {
        currentStats = next;
        writeCachedStats(currentStats);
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
            botId: raw.botId || currentStats.botId,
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
        if (eventSource) { try { eventSource.close(); } catch {} eventSource = null; }
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
        if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
        sseErrorCount = 0;
        backendOffline = false;

        tickTimer = setInterval(() => {
            if (document.visibilityState === 'visible' && currentStats.connected && currentStats.startedAt) {
                emitStats({ ...currentStats, uptimeMs: Math.max(0, Date.now() - currentStats.startedAt) });
            }
        }, 5000);

        const base = getApiUrl();
        const startPolling = () => {
            if (pollTimer) return;
            pollTimer = setInterval(async () => {
                if (document.visibilityState !== 'visible') return;
                if (!base) {
                    await fetchSnapshotFallback();
                    return;
                }
                try {
                    const r = await fetch(`${base}/api/stats`, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
                    if (r.ok) {
                        const data = await r.json();
                        if (data && typeof data === 'object' && data.botSynced !== false && (data.servers > 1 || data.members > 15)) {
                            backendOffline = false;
                            ingestRealStats({ ...data, apiOffline: false, apiErrorStatus: null }, 'poll');
                            return;
                        }
                    }
                } catch {}
                await fetchSnapshotFallback();
            }, 5000);
        };

        const openSse = () => {
            if (!base || backendOffline) return;
            try {
                eventSource = new EventSource(`${base}/api/stream`);
                eventSource.addEventListener('stats', (e) => {
                    sseErrorCount = 0;
                    backendOffline = false;
                    try { ingestRealStats(JSON.parse(e.data), 'sse'); } catch {}
                });
                eventSource.addEventListener('guild_updated', (e) => {
                    sseErrorCount = 0;
                    try {
                        const evt = JSON.parse(e.data);
                        for (const cb of guildListeners) { try { cb(evt); } catch {} }
                    } catch {}
                });
                eventSource.onerror = () => {
                    sseErrorCount += 1;
                    fetchSnapshotFallback();
                    if (sseErrorCount >= 2 && eventSource) {
                        try { eventSource.close(); } catch {}
                        eventSource = null;
                        startPolling();
                    }
                };
            } catch {
                startPolling();
            }
        };

        if (base) {
            fetch(`${base}/api/stats`, { cache: 'no-store', signal: AbortSignal.timeout(5000) })
                .then(r => {
                    if (!r.ok) {
                        const err = new Error(`HTTP ${r.status}`);
                        err.status = r.status;
                        throw err;
                    }
                    return r.json();
                })
                .then(data => {
                    if (data && typeof data === 'object') {
                        ingestRealStats({ ...data, apiOffline: false, apiErrorStatus: null }, 'sse');
                        openSse();
                    } else {
                        fetchSnapshotFallback();
                    }
                })
                .catch((err) => {
                    backendOffline = true;
                    emitStats({
                        ...currentStats,
                        apiOffline: true,
                        apiErrorStatus: err?.status || 503
                    });
                    fetchSnapshotFallback();
                });
        } else {
            fetchSnapshotFallback();
        }

        pollTimer = setInterval(() => {
            if (currentStats.source !== 'sse') fetchSnapshotFallback();
        }, 30000);

        if (!window._sgOnlineBound) {
            window._sgOnlineBound = true;
            window.addEventListener('online', () => {
                connectRealtime();
            });
        }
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
    // 👤 VRAI PROFIL DISCORD & VRAIS SERVEURS
    // ==========================================
    function loadLocalProfile(userId) {
        try {
            const all = JSON.parse(localStorage.getItem(LS_PROFILE_LOCAL) || '{}');
            return all[userId] || { lang: 'fr', accent: '#ED4245', compact: false, bio: '', pinnedGuilds: [] };
        } catch {
            return { lang: 'fr', accent: '#ED4245', compact: false, bio: '', pinnedGuilds: [] };
        }
    }

    function saveLocalProfile(userId, patch) {
        try {
            const all = JSON.parse(localStorage.getItem(LS_PROFILE_LOCAL) || '{}');
            all[userId] = { ...(all[userId] || {}), ...patch, updatedAt: Date.now() };
            localStorage.setItem(LS_PROFILE_LOCAL, JSON.stringify(all));
            return all[userId];
        } catch {
            return patch;
        }
    }

    function hasManagePerm(permStr) {
        try {
            const bits = BigInt(permStr || '0');
            return (bits & 0x8n) === 0x8n || (bits & 0x20n) === 0x20n;
        } catch {
            return false;
        }
    }

    async function getMe(forceRefresh = false) {
        const enrichWithLiveGuilds = (meObj) => {
            if (!meObj || !Array.isArray(meObj.guilds)) return meObj;
            const activeMap = new Map((currentStats.activeGuilds || []).map(ag => [ag.id, ag]));
            if (activeMap.size > 0) {
                meObj.guilds = meObj.guilds.map(g => {
                    const live = activeMap.get(g.id);
                    if (!live) return { ...g, botInGuild: Boolean(g.botPresent || g.botInGuild) };
                    return {
                        ...g,
                        botPresent: true,
                        botInGuild: true,
                        memberCount: g.memberCount ?? live.memberCount ?? null,
                        securityScore: g.securityScore ?? live.securityScore ?? null
                    };
                }).sort((a, b) => Number(Boolean(b.botPresent || b.botInGuild)) - Number(Boolean(a.botPresent || a.botInGuild)) || String(a.name || '').localeCompare(String(b.name || '')));
            }
            return meObj;
        };

        // 1. Session serveur (/api/auth/me) + bascule auto vers X-Discord-Token si sg_token expiré
        if ((getToken() || getDiscordToken()) && getApiUrl()) {
            const path = forceRefresh ? '/api/auth/me?refresh=1' : '/api/auth/me';
            try {
                let me = await apiFetch(path);
                if (me?.sessionToken) setToken(me.sessionToken);
                me = enrichWithLiveGuilds(me);
                if (me?.user && Array.isArray(me.guilds) && me.guilds.some(g => g.botPresent || g.botInGuild)) {
                    setCachedMe(me);
                    return me;
                }
                if (me?.user && Array.isArray(me.guilds) && me.guilds.length > 0 && !getDiscordToken()) {
                    return me;
                }
                if (me?.user && !getDiscordToken()) return me;
            } catch (err) {
                const hadTok = Boolean(getToken());
                if (hadTok) setToken('');
                if (hadTok && getDiscordToken()) {
                    try {
                        let me = await apiFetch(path);
                        if (me?.sessionToken) setToken(me.sessionToken);
                        me = enrichWithLiveGuilds(me);
                        if (me?.user && Array.isArray(me.guilds) && me.guilds.some(g => g.botPresent || g.botInGuild)) {
                            setCachedMe(me);
                            return me;
                        }
                        if (me?.user && Array.isArray(me.guilds) && me.guilds.length > 0) return me;
                    } catch {}
                }
            }
        }

        // 2. Fallback direct vers l'API officielle Discord v10 avec le vrai token OAuth2 de l'utilisateur
        const dTok = getDiscordToken();
        if (dTok) {
            try {
                const [uRes, gRes] = await Promise.all([
                    fetch('https://discord.com/api/v10/users/@me', { headers: { Authorization: `Bearer ${dTok}` } }),
                    fetch('https://discord.com/api/v10/users/@me/guilds', { headers: { Authorization: `Bearer ${dTok}` } })
                ]);
                if (!uRes.ok) {
                    if (uRes.status === 401) setDiscordToken('');
                    return null;
                }
                const user = await uRes.json();
                const guildsRaw = gRes.ok ? await gRes.json() : [];
                const clientId = window.SHIELDGUARD_CONFIG.DISCORD_CLIENT_ID || currentStats.botId || '';
                const inviteBase = clientId
                    ? `https://discord.com/oauth2/authorize?client_id=${clientId}&permissions=8&scope=bot%20applications.commands`
                    : window.SHIELDGUARD_CONFIG.SUPPORT_URL;

                const activeMap = new Map((currentStats.activeGuilds || []).map(ag => [ag.id, ag]));
                const guilds = (Array.isArray(guildsRaw) ? guildsRaw : [])
                    .filter(g => g.owner || hasManagePerm(g.permissions || g.permissions_new))
                    .map(g => {
                        const live = activeMap.get(g.id);
                        return {
                            id: g.id,
                            name: g.name,
                            icon: g.icon ? `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=128` : null,
                            owner: Boolean(g.owner),
                            botPresent: Boolean(live),
                            botInGuild: Boolean(live),
                            memberCount: live?.memberCount ?? null,
                            securityScore: live?.securityScore ?? null,
                            inviteUrl: clientId ? `${inviteBase}&guild_id=${g.id}` : inviteBase
                        };
                    })
                    .sort((a, b) => Number(b.botPresent) - Number(a.botPresent) || a.name.localeCompare(b.name));

                const isFounder = String(user.id) === '741434579570655332';
                const me = {
                    user: {
                        id: user.id,
                        username: user.username,
                        globalName: user.global_name || user.username,
                        isOwner: isFounder,
                        avatar: user.avatar
                            ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=256`
                            : `https://cdn.discordapp.com/embed/avatars/${Number(BigInt(user.id) % 6n)}.png`,
                        bannerColor: user.banner_color || '#ED4245'
                    },
                    profile: loadLocalProfile(user.id),
                    accountSubscription: isFounder
                        ? { tier: 'vip', isFounder: true, isLifetime: true, maxServers: 999, assignedGuilds: guilds.filter(g => g.botPresent).map(g => g.id), expiresAt: null, source: 'founder' }
                        : { tier: 'starter', maxServers: 1, assignedGuilds: [], expiresAt: null },
                    guilds
                };
                if (guilds.some(g => g.botPresent)) setCachedMe(me);
                return me;
            } catch {
                return null;
            }
        }
        return null;
    }

    async function updateProfile(patch, userId = null) {
        if ((getToken() || getDiscordToken()) && getApiUrl()) {
            try {
                const res = await apiFetch('/api/profile', { method: 'PATCH', body: JSON.stringify(patch) });
                return res.profile;
            } catch {}
        }
        if (userId) return saveLocalProfile(userId, patch);
        return patch;
    }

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
                            cat: c.cat || meta?.cat || 'config',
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
        onGuildUpdated,
        getStats: () => currentStats,
        getRecentBotUpdates,
        getCachedMe,
        getMe,
        updateProfile,
        getGuildOverview,
        saveGuildSection,
        getCommands
    };
})();
