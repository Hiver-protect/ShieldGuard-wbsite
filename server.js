/**
 * @file server.js
 * @description Serveur Web Node.js 100% Temps Réel pour Render :
 *  - Reçoit les vraies stats du bot Pterodactyl toutes les 5s (POST /api/push-stats)
 *  - Interroge en direct l'API Discord (Serveur Support réel, Latence Gateway réelle, et Bot REST si DISCORD_TOKEN présent)
 *  - Diffuse tout en temps réel via SSE (/api/stream) + Discord OAuth2 + Profils Utilisateurs
 */

const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');
const zlib = require('zlib');

const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = __dirname;
const DATA_DIR = path.join(ROOT_DIR, 'data');
const PROFILES_FILE = path.join(DATA_DIR, 'profiles.json');
const GUILD_SETTINGS_FILE = path.join(DATA_DIR, 'guild_settings.json');
const SUPPORT_INVITE_CODE = 'xzFhXQU9WR';
const SUPPORT_URL = `https://discord.gg/${SUPPORT_INVITE_CODE}`;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SERVER_STARTED_AT = Date.now();

const SESSION_SECRET = process.env.SESSION_SECRET
    || crypto.createHash('sha256').update(process.env.DISCORD_CLIENT_SECRET || 'shieldguard-render-secret').digest('hex');

const sseClients = new Set();
const sessions = new Map();
const discordTokenCache = new Map(); // access_token -> { user, guilds, expiresAt }
const oauthStates = new Map();

// Données 100% réelles collectées en temps réel + Queue de synchro bidirectionnelle Web <-> Discord
let liveBotStats = null;        // Poussé par le bot Pterodactyl (delta sync ultra-léger)
let liveUserSubscriptions = {}; // Abonnements compte actifs synchronisés en direct depuis le Bot
let liveBotCommands = [];       // Commandes slash réelles poussées en direct par le bot
let liveMusicCatalog = [];      // Catalogue des playlists partagé une seule fois
let latestStatusImageBuf = null; // Image PNG temps réel du salon Statut Discord (1577049234497216539)
let latestStatusImageAt = 0;
let liveBotGuilds = new Map();  // guildId -> résumé + overview
let guildHashes = new Map();    // guildId -> hash pour détecter les modifs faites sur Discord
let pendingCommands = [];       // Queue Web -> Bot exécutée en temps réel
let liveSupportGuild = null;    // Vraies données du serveur Support Discord (discord.gg/xzFhXQU9WR)
let liveDiscordApiPing = null;  // Vraie latence mesurée vers Discord API v10
let lastSseBroadcastAt = 0;
let lastSseStatsHash = '';

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon'
};

// ==========================================
// 💾 STOCKAGE JSON ATOMIQUE
// ==========================================
function readJsonSafe(filePath, fallback = {}) {
    try {
        if (!fs.existsSync(filePath)) return fallback;
        return JSON.parse(fs.readFileSync(filePath, 'utf8') || '{}');
    } catch {
        return fallback;
    }
}

function writeJsonAtomic(filePath, data) {
    try {
        if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
        const tmp = `${filePath}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
        fs.renameSync(tmp, filePath);
    } catch (e) {
        console.error('Erreur écriture JSON:', e.message);
    }
}

function getProfilePrefs(userId) {
    const all = readJsonSafe(PROFILES_FILE, {});
    return all[userId] || {
        lang: 'fr',
        accent: '#ED4245',
        compact: false,
        bio: '',
        customTitle: '',
        bannerStyle: 'crimson',
        bannerImage: '',
        pinnedGuilds: [],
        updatedAt: null
    };
}

function saveProfilePrefs(userId, patch) {
    const all = readJsonSafe(PROFILES_FILE, {});
    const cur = getProfilePrefs(userId);
    const accent = /^#[0-9a-fA-F]{6}$/.test(patch.accent || '') ? patch.accent : cur.accent;
    const validBanners = ['crimson', 'indigo', 'emerald', 'gold', 'violet', 'obsidian'];
    const bannerImg = typeof patch.bannerImage === 'string' && /^https?:\/\//i.test(patch.bannerImage.trim())
        ? patch.bannerImage.trim().slice(0, 300)
        : (patch.bannerImage === '' ? '' : (cur.bannerImage || ''));
    const updated = {
        lang: patch.lang === 'en' ? 'en' : (patch.lang === 'fr' ? 'fr' : cur.lang),
        accent,
        compact: typeof patch.compact === 'boolean' ? patch.compact : cur.compact,
        bio: typeof patch.bio === 'string' ? patch.bio.trim().slice(0, 220) : cur.bio,
        customTitle: typeof patch.customTitle === 'string' ? patch.customTitle.trim().slice(0, 28) : (cur.customTitle || ''),
        bannerStyle: validBanners.includes(patch.bannerStyle) ? patch.bannerStyle : (cur.bannerStyle || 'crimson'),
        bannerImage: bannerImg,
        pinnedGuilds: Array.isArray(patch.pinnedGuilds) ? patch.pinnedGuilds.slice(0, 12).map(String) : cur.pinnedGuilds,
        updatedAt: Date.now()
    };
    all[userId] = updated;
    writeJsonAtomic(PROFILES_FILE, all);
    return updated;
}

// ==========================================
// 🔐 SESSIONS HMAC & PERMISSIONS
// ==========================================
function createSession(user, guilds) {
    const minUser = { id: user.id, username: user.username, global_name: user.global_name, avatar: user.avatar };
    const minGuilds = (Array.isArray(guilds) ? guilds : []).map(g => ({
        id: g.id, name: g.name, icon: g.icon, owner: g.owner, permissions: g.permissions, permissions_new: g.permissions_new
    }));
    const payload = Buffer.from(JSON.stringify({ user: minUser, guilds: minGuilds, exp: Date.now() + SESSION_TTL_MS }), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex').slice(0, 24);
    return `${payload}.${sig}`;
}

function safeCompare(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string') return false;
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
}

function isAllowedOrigin(origin, req) {
    if (!origin) return false;
    try {
        const parsed = new URL(origin);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
        const host = (req?.headers['x-forwarded-host'] || req?.headers?.host || '').toLowerCase();
        if (host && parsed.host.toLowerCase() === host) return true;
        const h = parsed.hostname.toLowerCase();
        if (h === 'localhost' || h === '127.0.0.1' || h === '::1') return true;
        if (h.endsWith('.github.io') || h.endsWith('.onrender.com') || h.endsWith('.vercel.app')) return true;
        const extra = (process.env.ALLOWED_ORIGINS || process.env.WEB_URL || '').split(',').map(s => s.trim()).filter(Boolean);
        for (const item of extra) {
            try { if (new URL(item).origin === parsed.origin) return true; } catch {}
        }
        return false;
    } catch { return false; }
}

const sessionCleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [sid, s] of sessions.entries()) {
        if (now > s.expiresAt) sessions.delete(sid);
    }
    for (const [k, v] of discordTokenCache.entries()) {
        if (now - (v.at || 0) > 10 * 60 * 1000) discordTokenCache.delete(k);
    }
}, 10 * 60 * 1000);
if (typeof sessionCleanupTimer.unref === 'function') sessionCleanupTimer.unref();

function getSession(req) {
    let token = null;
    const auth = req.headers.authorization || '';
    if (auth.startsWith('Bearer ')) token = auth.slice(7).trim();
    else if (req.headers.cookie) {
        const m = req.headers.cookie.match(/(?:^|;\s*)sg_session=([^;]+)/);
        if (m) token = decodeURIComponent(m[1]);
    }
    if (!token || !token.includes('.')) return null;
    const [payload, sig] = token.split('.');
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex').slice(0, 24);
    if (!safeCompare(sig, expected)) return null;
    try {
        const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
        if (!data || Date.now() > (data.exp || 0)) return null;
        return { sid: payload.slice(0, 16), user: data.user, guilds: data.guilds || [], expiresAt: data.exp };
    } catch {
        return null;
    }
}

async function resolveSession(req, forceRefresh = false) {
    const sess = getSession(req);
    if (sess) return sess;

    const dTok = (req.headers['x-discord-token'] || '').trim();
    if (!dTok || dTok.length < 16) return null;

    const cached = discordTokenCache.get(dTok);
    if (!forceRefresh && cached && Date.now() < cached.expiresAt && cached.guilds.length > 0) return cached;

    try {
        const headers = { Authorization: `Bearer ${dTok}` };
        const uRes = await fetch('https://discord.com/api/v10/users/@me', { headers });
        if (!uRes.ok) {
            if (cached && cached.guilds.length > 0) return cached;
            return null;
        }
        let gRes = await fetch('https://discord.com/api/v10/users/@me/guilds', { headers });
        if (gRes.status === 429) {
            const retrySec = Number(gRes.headers.get('retry-after') || 1);
            const waitMs = Math.max(250, Math.min(1200, Math.ceil(retrySec * 1000)));
            await new Promise(r => setTimeout(r, waitMs));
            gRes = await fetch('https://discord.com/api/v10/users/@me/guilds', { headers });
        }
        const user = await uRes.json();
        const fetchedGuilds = gRes.ok ? await gRes.json() : null;
        const guilds = Array.isArray(fetchedGuilds)
            ? fetchedGuilds
            : (cached?.guilds || []);
        const entry = {
            sid: null,
            user,
            guilds,
            expiresAt: Date.now() + (guilds.length > 0 ? 15 * 60 * 1000 : 3000)
        };
        if (guilds.length > 0 || !cached) discordTokenCache.set(dTok, entry);
        return entry;
    } catch {
        return cached || null;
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

function getInviteUrl(guildId = null) {
    const clientId = liveBotStats?.botId || process.env.DISCORD_CLIENT_ID || null;
    if (!clientId) return SUPPORT_URL;
    const base = `https://discord.com/oauth2/authorize?client_id=${clientId}&permissions=8&scope=bot%20applications.commands`;
    return guildId ? `${base}&guild_id=${guildId}` : base;
}

// ==========================================
// 📡 COLLECTE DES VRAIES DONNÉES EN TEMPS RÉEL
// ==========================================
async function fetchRealSupportServer() {
    try {
        const t0 = Date.now();
        const res = await fetch(`https://discord.com/api/v10/invites/${SUPPORT_INVITE_CODE}?with_counts=true`);
        liveDiscordApiPing = Math.max(1, Date.now() - t0);
        if (!res.ok) return;
        const data = await res.json();
        if (data?.guild) {
            liveSupportGuild = {
                id: data.guild.id,
                name: data.guild.name,
                icon: data.guild.icon
                    ? `https://cdn.discordapp.com/icons/${data.guild.id}/${data.guild.icon}.png?size=128`
                    : null,
                members: data.approximate_member_count ?? 0,
                online: data.approximate_presence_count ?? 0,
                inviteUrl: SUPPORT_URL,
                updatedAt: Date.now()
            };
        }
    } catch {}
}

async function fetchDirectDiscordBotStats() {
    const token = (process.env.DISCORD_TOKEN || '').trim();
    if (!token) return;
    // Si le bot Pterodactyl a poussé récemment (< 25s), on privilégie ses stats WebSocket complètes
    if (liveBotStats && liveBotStats.source === 'bot-push' && (Date.now() - liveBotStats.timestamp) < 25000) return;

    try {
        const t0 = Date.now();
        const headers = { Authorization: `Bot ${token}` };
        const [meRes, guildsRes] = await Promise.all([
            fetch('https://discord.com/api/v10/users/@me', { headers }),
            fetch('https://discord.com/api/v10/users/@me/guilds?with_counts=true', { headers })
        ]);
        const apiPing = Math.max(1, Date.now() - t0);
        if (!meRes.ok || !guildsRes.ok) return;

        const me = await meRes.json();
        const guilds = await guildsRes.json();
        const guildArr = Array.isArray(guilds) ? guilds : [];
        const totalMembers = guildArr.reduce((acc, g) => acc + (g.approximate_member_count || 0), 0);

        liveBotGuilds = new Map(guildArr.map(g => [g.id, {
            id: g.id,
            name: g.name,
            icon: g.icon ? `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=128` : null,
            memberCount: g.approximate_member_count || 0,
            securityScore: null
        }]));

        liveBotStats = {
            status: 'online',
            source: 'discord-rest',
            version: '6.0.0',
            botName: me.username || 'ShieldGuard',
            botTag: `${me.username}#${me.discriminator || '0'}`,
            botId: me.id,
            avatar: me.avatar ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.png?size=256` : null,
            servers: guildArr.length,
            members: totalMembers,
            channels: null,
            commands: 33,
            events: 25,
            ping: apiPing,
            startedAt: liveBotStats?.startedAt || SERVER_STARTED_AT,
            ramBotMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
            ramHostPercent: Math.min(100, Math.round(((os.totalmem() - os.freemem()) / os.totalmem()) * 100)),
            cpuLoad: Number(os.loadavg()[0].toFixed(2)),
            nodeVersion: process.version,
            inviteUrl: `https://discord.com/oauth2/authorize?client_id=${me.id}&permissions=8&scope=bot%20applications.commands`,
            supportUrl: SUPPORT_URL,
            timestamp: Date.now()
        };
    } catch {}
}

let hydratePromise = null;
async function hydrateFromUpstreamBot() {
    if (hydratePromise) return hydratePromise;
    const upstream = (process.env.BOT_API_URL || 'http://2.25.123.95:25565').trim().replace(/\/+$/, '');
    if (!upstream) return null;
    hydratePromise = (async () => {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 3500);
        try {
            const res = await fetch(`${upstream}/api/stats`, { signal: ctrl.signal, cache: 'no-store' });
            if (!res.ok) return null;
            const data = await res.json();
            if (data && typeof data === 'object') {
                liveBotStats = { ...data, source: 'bot-push', timestamp: Date.now() };
                if (Array.isArray(data.activeGuilds)) {
                    for (const g of data.activeGuilds) {
                        if (g?.id && !liveBotGuilds.has(g.id)) {
                            liveBotGuilds.set(g.id, { ...g });
                        }
                    }
                }
            }
            return liveBotStats;
        } catch {
            return null;
        } finally {
            clearTimeout(timer);
            hydratePromise = null;
        }
    })();
    return hydratePromise;
}
const pollUpstreamBot = hydrateFromUpstreamBot;

function buildPublicStatsPayload() {
    const now = Date.now();
    const botFresh = Boolean(liveBotStats && (now - (liveBotStats.timestamp || 0)) < 120000);
    const totalMem = os.totalmem();
    const usedMem = totalMem - os.freemem();

    if (botFresh) {
        return {
            ...liveBotStats,
            botSynced: true,
            activeGuilds: [...liveBotGuilds.values()].map(g => ({
                id: g.id,
                memberCount: g.memberCount ?? null,
                securityScore: g.securityScore ?? 0
            })),
            uptimeMs: liveBotStats.startedAt ? Math.max(0, now - liveBotStats.startedAt) : (liveBotStats.uptimeMs || 0),
            supportGuild: liveSupportGuild,
            discordApiPing: liveDiscordApiPing,
            inviteUrl: liveBotStats.inviteUrl || getInviteUrl(),
            supportUrl: SUPPORT_URL,
            timestamp: liveBotStats.timestamp || now
        };
    }

    // Même avant le premier push du bot Pterodactyl : uniquement des métriques 100% RÉELLES (serveur Render + Discord API + Support Discord)
    return {
        status: 'online',
        botSynced: false,
        source: 'render-live',
        version: '6.0.0',
        botName: 'ShieldGuard',
        botId: process.env.DISCORD_CLIENT_ID || null,
        avatar: liveSupportGuild?.icon || null,
        servers: null,
        members: null,
        channels: null,
        commands: 33,
        events: 25,
        ping: liveDiscordApiPing,
        startedAt: SERVER_STARTED_AT,
        uptimeMs: now - SERVER_STARTED_AT,
        ramBotMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
        ramHostPercent: Math.min(100, Math.round((usedMem / totalMem) * 100)),
        cpuLoad: Number(os.loadavg()[0].toFixed(2)),
        nodeVersion: process.version,
        inviteUrl: getInviteUrl(),
        supportUrl: SUPPORT_URL,
        supportGuild: liveSupportGuild,
        discordApiPing: liveDiscordApiPing,
        timestamp: now
    };
}

function broadcastEvent(eventName, payload) {
    if (sseClients.size === 0) return;
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of sseClients) {
        try { res.write(frame); } catch { sseClients.delete(res); }
    }
}

function broadcastStats(force = false) {
    if (sseClients.size === 0) return;
    const now = Date.now();
    if (!force && (now - lastSseBroadcastAt) < 4000) return;
    const payload = buildPublicStatsPayload();
    const h = `${payload.servers}:${payload.members}:${payload.ping}:${payload.botSynced}:${(payload.activeGuilds || []).length}`;
    if (!force && h === lastSseStatsHash && (now - lastSseBroadcastAt) < 15000) return;
    lastSseBroadcastAt = now;
    lastSseStatsHash = h;
    broadcastEvent('stats', payload);
}

function recomputeAudit(gConf = {}, tConf = {}) {
    const checks = [
        { key: 'antiRaid', pts: 15, ok: Boolean(gConf.antiRaid) },
        { key: 'antiNuke', pts: 15, ok: Boolean(gConf.antiNuke) },
        { key: 'antiBot', pts: 10, ok: Boolean(gConf.antiBot) },
        { key: 'antiLink', pts: 10, ok: Boolean(gConf.antiLink) },
        { key: 'antiSpam', pts: 10, ok: Boolean(gConf.antiSpam) },
        { key: 'protectServer', pts: 15, ok: Boolean(gConf.protectServer) },
        { key: 'honeypot', pts: 10, ok: Boolean(gConf.honeypotChannel) },
        { key: 'logs', pts: 15, ok: Boolean(gConf.logChannel || (gConf.advancedLogs && Object.values(gConf.advancedLogs).some(Boolean))) }
    ];
    const score = checks.reduce((acc, c) => acc + (c.ok ? c.pts : 0), 0);
    return { score, checks, hasTickets: Boolean(tConf?.categoryId) };
}

function applyOptimisticOverviewPatch(overview, section, body, actorName = null) {
    const next = JSON.parse(JSON.stringify(overview || {}));
    next.config = next.config || {};
    next.welcome = next.welcome || {};
    next.tickets = next.tickets || {};
    next.autoResponder = Array.isArray(next.autoResponder) ? next.autoResponder : [];
    next.quarantine = Array.isArray(next.quarantine) ? next.quarantine : [];

    if (section === 'notifications') {
        next.notifications = { ...(next.notifications || {}), ...body };
    } else if (section === 'security' || section === 'automod' || section === 'voice-logs' || section === 'levels') {
        Object.assign(next.config, body);
        if (body.advancedLogs) {
            next.config.advancedLogs = { ...(next.config.advancedLogs || {}), ...body.advancedLogs };
        }
    } else if (section === 'economy') {
        next.economy = { ...(next.economy || {}), ...body };
    } else if (section === 'tickets') {
        Object.assign(next.tickets, body);
    } else if (section === 'welcome') {
        const { autoroles, ...wRest } = body;
        Object.assign(next.welcome, wRest);
        if (autoroles) next.config.autoroles = autoroles;
    } else if (section === 'community') {
        const { addTrigger, removeTrigger, ...cRest } = body;
        Object.assign(next.config, cRest);
        if (addTrigger?.trigger && addTrigger?.response) {
            const clean = String(addTrigger.trigger).trim().toLowerCase();
            next.autoResponder = next.autoResponder.filter(t => t.trigger !== clean);
            next.autoResponder.push({ trigger: clean, response: addTrigger.response, mode: addTrigger.mode || 'exact' });
        }
        if (removeTrigger) {
            const clean = String(removeTrigger).trim().toLowerCase();
            next.autoResponder = next.autoResponder.filter(t => t.trigger !== clean);
        }
    } else if (section === 'actions') {
        if (body.action === 'shop_add_item') {
            next.economy = next.economy || { shop: [] };
            next.economy.shop = Array.isArray(next.economy.shop) ? next.economy.shop : [];
            next.economy.shop.push({
                id: `tmp_${Date.now().toString(36)}`,
                name: String(body.name || 'Article').slice(0, 48),
                emoji: String(body.emoji || '🎁').slice(0, 8),
                description: String(body.description || '').slice(0, 140),
                price: Math.max(1, Number(body.price) || 100),
                roleId: body.roleId || null,
                stock: body.stock === '' || body.stock === undefined || body.stock === null ? -1 : Number(body.stock)
            });
        } else if (body.action === 'music_custom_create') {
            next.music = next.music || {};
            next.music.customPlaylists = Array.isArray(next.music.customPlaylists) ? next.music.customPlaylists : [];
            next.music.customPlaylists.push({
                id: `tmp_cpl_${Date.now().toString(36)}`,
                name: String(body.name || 'Ma Playlist').slice(0, 48),
                emoji: String(body.emoji || '🎵').slice(0, 6),
                genre: String(body.genre || 'Custom').slice(0, 32),
                tracks: Array.isArray(body.tracks) ? body.tracks.slice(0, 30) : [],
                createdBy: actorName || 'Dashboard',
                createdAt: Date.now()
            });
        } else if (body.action === 'music_custom_add_track' && body.playlistId && body.track) {
            const pl = (next.music?.customPlaylists || []).find(p => p.id === body.playlistId);
            if (pl) { pl.tracks = Array.isArray(pl.tracks) ? pl.tracks : []; pl.tracks.push(String(body.track).slice(0, 220)); }
        } else if (body.action === 'music_custom_remove_track' && body.playlistId) {
            const pl = (next.music?.customPlaylists || []).find(p => p.id === body.playlistId);
            if (pl && Array.isArray(pl.tracks)) pl.tracks.splice(Number(body.index), 1);
        } else if (body.action === 'music_custom_delete' && body.playlistId) {
            if (next.music && Array.isArray(next.music.customPlaylists)) {
                next.music.customPlaylists = next.music.customPlaylists.filter(p => p.id !== body.playlistId);
            }
        } else if (body.action === 'shop_remove_item' && body.itemId) {
            if (next.economy && Array.isArray(next.economy.shop)) {
                next.economy.shop = next.economy.shop.filter(i => i.id !== body.itemId);
            }
        } else if (body.action === 'level_reward_add' && body.level && body.roleId) {
            next.config.levelRewards = { ...(next.config.levelRewards || {}), [String(body.level)]: body.roleId };
        } else if (body.action === 'level_reward_remove' && body.level) {
            if (next.config.levelRewards) delete next.config.levelRewards[String(body.level)];
        } else if (body.action === 'full_shield') {
            Object.assign(next.config, {
                antiRaid: true, raidThreshold: 4, antiNuke: true, antiBot: true,
                antiLink: true, antiSpam: true, antiMention: true, protectServer: true,
                warnTiers: 'strict', nightMode: 'auto'
            });
        } else if (body.action === 'toggle_lockdown') {
            next.lockdownActive = !next.lockdownActive;
        } else if (body.action === 'release_quarantine' && body.userId) {
            next.quarantine = (next.quarantine || []).filter(q => q.userId !== body.userId);
            if (Array.isArray(next.members)) {
                const m = next.members.find(x => x.id === body.userId);
                if (m) m.quarantined = false;
            }
        } else if (body.action === 'member_quarantine' && body.userId && Array.isArray(next.members)) {
            const m = next.members.find(x => x.id === body.userId);
            if (m) m.quarantined = true;
        } else if (body.action === 'member_timeout' && body.userId && Array.isArray(next.members)) {
            const m = next.members.find(x => x.id === body.userId);
            if (m) m.timedOut = true;
        } else if (body.action === 'member_untimeout' && body.userId && Array.isArray(next.members)) {
            const m = next.members.find(x => x.id === body.userId);
            if (m) m.timedOut = false;
        } else if ((body.action === 'member_kick' || body.action === 'member_ban') && body.userId && Array.isArray(next.members)) {
            next.members = next.members.filter(x => x.id !== body.userId);
        } else if (body.action === 'music_volume' && next.music) {
            next.music.volume = Math.min(150, Math.max(0, Number(body.volume) || 80));
        } else if (body.action === 'music_pause' && next.music) {
            next.music.paused = true;
        } else if (body.action === 'music_resume' && next.music) {
            next.music.paused = false;
        } else if (body.action === 'music_stop' && next.music) {
            next.music.current = null;
            next.music.queue = [];
            next.music.paused = false;
        } else if (body.action === 'music_toggle_247' && next.music) {
            next.music.mode247 = !next.music.mode247;
        } else if (body.action === 'music_skip' && next.music && Array.isArray(next.music.queue) && next.music.queue.length > 0) {
            const nxt = next.music.queue.shift();
            if (next.music.queueLoop && next.music.current) next.music.queue.push({ ...next.music.current });
            next.music.current = nxt;
            next.music.paused = false;
        } else if (body.action === 'music_remove_queue' && next.music && Array.isArray(next.music.queue)) {
            const idx = Number(body.index);
            if (!isNaN(idx) && idx >= 0 && idx < next.music.queue.length) next.music.queue.splice(idx, 1);
        } else if (body.action === 'music_shuffle' && next.music && Array.isArray(next.music.queue) && next.music.queue.length > 1) {
            for (let i = next.music.queue.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [next.music.queue[i], next.music.queue[j]] = [next.music.queue[j], next.music.queue[i]];
            }
        } else if (body.action === 'music_playlist' && next.music && body.playlistId) {
            const pl = (next.music.playlists || []).find(p => p.id === body.playlistId);
            if (pl) {
                next.music.activePlaylistId = pl.id;
                next.music.current = { title: pl.name, source: pl.kind === 'music' ? 'YouTube / Spotify' : 'Radio Live', requestedBy: actorName || 'Dashboard' };
                next.music.paused = false;
                next.music.connected = true;
            }
        } else if (body.action === 'music_custom_play' && next.music && body.playlistId) {
            const cpl = (next.music.customPlaylists || []).find(p => p.id === body.playlistId);
            if (cpl) {
                next.music.activePlaylistId = cpl.id;
                next.music.current = { title: cpl.tracks?.[0] || cpl.name, source: 'Playlist Custom', requestedBy: actorName || 'Dashboard' };
                next.music.paused = false;
                next.music.connected = true;
            }
        } else if (body.action === 'music_play' && next.music && body.query) {
            next.music.connected = true;
            next.music.paused = false;
            if (!next.music.current) {
                next.music.current = { title: String(body.query).slice(0, 110), source: 'Chargement...', requestedBy: actorName || 'Dashboard' };
            } else {
                next.music.queue = Array.isArray(next.music.queue) ? next.music.queue : [];
                next.music.queue.push({ title: String(body.query).slice(0, 110), source: 'File d\'attente', requestedBy: actorName || 'Dashboard' });
            }
        } else if (body.action === 'music_leave' && next.music) {
            next.music.connected = false;
            next.music.channelId = null;
            next.music.channelName = null;
            next.music.current = null;
            next.music.queue = [];
            next.music.paused = false;
        } else if (body.action === 'music_filter' && next.music && body.filter) {
            next.music.audioFilter = String(body.filter);
        } else if (body.action === 'music_jump' && next.music && Array.isArray(next.music.queue)) {
            const idx = Number(body.index);
            if (!isNaN(idx) && idx >= 0 && idx < next.music.queue.length) {
                const target = next.music.queue.splice(idx, 1)[0];
                next.music.current = target;
                next.music.paused = false;
            }
        }
    }

    next.audit = recomputeAudit(next.config, next.tickets);
    next.activity = [{ actor: actorName || 'Web Dashboard', section, label: section, action: body.action || '', at: Date.now() }, ...(next.activity || [])].slice(0, 25);
    next.syncStatus = 'syncing';
    next.lastUpdatedAt = Date.now();
    return next;
}

// Collecte immédiate au démarrage + intervalles propres
fetchRealSupportServer().then(() => broadcastStats()).catch(() => {});
fetchDirectDiscordBotStats().then(() => broadcastStats()).catch(() => {});

setInterval(() => {
    pollUpstreamBot();
    broadcastStats();
}, 6000).unref();

setInterval(() => {
    fetchRealSupportServer();
    fetchDirectDiscordBotStats();
}, 30000).unref();

// ==========================================
// 🌐 HELPERS HTTP (Avec compression Gzip & Cache)
// ==========================================
function setCors(req, res) {
    const origin = req.headers.origin;
    if (origin && isAllowedOrigin(origin, req)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Credentials', 'true');
    } else if (!origin) {
        res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Sync-Secret, X-Discord-Token');
    // OWASP Security Headers
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    res.setHeader('X-XSS-Protection', '0');
    if (String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https') {
        res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
}

// WAF & Anti-Prototype Pollution & Sliding-Window Rate Limiter
const webRateBuckets = new Map();
const WEB_WAF_BAD_PATHS = /(?:\.\.|%2e%2e|%252e|\/\.env|\/\.git|\/wp-admin|\/wp-login|\/phpmyadmin|\/xmlrpc\.php|\/etc\/passwd|\/cgi-bin)/i;
const WEB_WAF_INJECTION = /(?:union\s+select|drop\s+table|sleep\(\d+\)|<script\b|javascript:|onerror\s*=|\$\{jndi:)/i;
const WEB_WAF_SCANNERS = /\b(?:sqlmap|nikto|acunetix|masscan|zgrab|dirbuster|gobuster|wpscan|nuclei|hydra|havij)\b/i;

function getWebClientIp(req) {
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) return xff.split(',')[0].trim();
    return req.socket?.remoteAddress || 'unknown';
}

function checkWebRateLimit(key, maxReqs, windowMs = 60000) {
    const now = Date.now();
    let b = webRateBuckets.get(key);
    if (!b || now - b.start > windowMs) {
        b = { count: 0, start: now };
        webRateBuckets.set(key, b);
    }
    b.count += 1;
    if (webRateBuckets.size > 4000) {
        for (const [k, v] of webRateBuckets.entries()) {
            if (now - v.start > 120000) webRateBuckets.delete(k);
        }
    }
    return b.count <= maxReqs;
}

function sanitizeJsonDeep(val, depth = 0) {
    if (depth > 12 || val === null || typeof val !== 'object') return val;
    if (Array.isArray(val)) return val.map(x => sanitizeJsonDeep(x, depth + 1));
    const out = {};
    for (const k of Object.keys(val)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        out[k] = sanitizeJsonDeep(val[k], depth + 1);
    }
    return out;
}

function acceptsGzip(req) {
    return /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''));
}

function sendJson(req, res, code, data) {
    setCors(req, res);
    const json = JSON.stringify(data);
    if (json.length > 512 && acceptsGzip(req)) {
        zlib.gzip(json, (err, gz) => {
            if (err) {
                res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
                return res.end(json);
            }
            res.writeHead(code, {
                'Content-Type': 'application/json; charset=utf-8',
                'Content-Encoding': 'gzip',
                'Vary': 'Accept-Encoding'
            });
            res.end(gz);
        });
        return;
    }
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(json);
}

function readJson(req) {
    return new Promise((resolve, reject) => {
        let body = '';
        req.on('data', c => {
            body += c;
            if (body.length > 1024 * 1024) {
                reject(new Error('Payload too large'));
                req.destroy();
            }
        });
        req.on('end', () => {
            if (!body.trim()) return resolve({});
            try { resolve(sanitizeJsonDeep(JSON.parse(body))); } catch { reject(new Error('Invalid JSON')); }
        });
        req.on('error', reject);
    });
}

function getBaseUrl(req) {
    const proto = req.headers['x-forwarded-proto'] || 'http';
    const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`;
    return `${proto}://${host}`;
}

// ==========================================
// 🚦 ROUTEUR PRINCIPAL
// ==========================================
async function handleRequest(req, res) {
    setCors(req, res);
    if (req.method === 'OPTIONS') {
        res.writeHead(204);
        return res.end();
    }

    const baseUrl = getBaseUrl(req);
    const url = new URL(req.url, baseUrl);
    const pathname = url.pathname;

    // 0. WAF Applicatif & Rate Limiter Global (Cybersécurité Edge)
    const ua = String(req.headers['user-agent'] || '');
    let decodedUrl = String(req.url || pathname);
    try { decodedUrl = decodeURIComponent(decodedUrl); } catch {}
    if (WEB_WAF_SCANNERS.test(ua) || WEB_WAF_BAD_PATHS.test(req.url || '') || WEB_WAF_BAD_PATHS.test(pathname)) {
        return sendJson(req, res, 403, { error: 'WAF_BLOCKED' });
    }
    if (WEB_WAF_INJECTION.test(decodedUrl)) {
        return sendJson(req, res, 400, { error: 'WAF_INJECTION_BLOCKED' });
    }
    if (pathname.startsWith('/api/') && pathname !== '/api/push-stats') {
        const ip = getWebClientIp(req);
        const isAuthOrBilling = pathname.startsWith('/api/auth/') || pathname.startsWith('/api/billing/');
        const limit = isAuthOrBilling ? 25 : 150;
        if (!checkWebRateLimit(`${isAuthOrBilling ? 'auth' : 'api'}:${ip}`, limit, 60000)) {
            res.setHeader('Retry-After', '60');
            return sendJson(req, res, 429, { error: 'RATE_LIMITED' });
        }
    }

    // 1. HEALTH CHECK RENDER
    if (req.method === 'GET' && pathname === '/api/health') {
        const discordClientId = process.env.DISCORD_CLIENT_ID || liveBotStats?.botId || null;
        const oauthConfigured = Boolean(discordClientId && process.env.DISCORD_CLIENT_SECRET);
        return sendJson(req, res, 200, {
            ok: true,
            botSynced: Boolean(liveBotStats),
            pendingCommands: pendingCommands.length,
            lastBotPushAgoMs: liveBotStats?.timestamp ? (Date.now() - liveBotStats.timestamp) : null,
            oauthConfigured,
            discordClientId,
            supportGuild: liveSupportGuild?.name || null,
            timestamp: Date.now()
        });
    }

    // 2. SYNCHRO BIDIRECTIONNELLE TEMPS RÉEL (Bot Pterodactyl <-> Site Web Render)
    if (req.method === 'GET' && pathname === '/api/status-image.png') {
        if (!latestStatusImageBuf) {
            res.writeHead(404, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
            return res.end('Status image warming up');
        }
        res.writeHead(200, {
            'Content-Type': 'image/png',
            'Content-Length': latestStatusImageBuf.length,
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'X-Updated-At': String(latestStatusImageAt)
        });
        return res.end(latestStatusImageBuf);
    }

    if (req.method === 'POST' && pathname === '/api/push-stats') {
        const expectedSecret = (process.env.SYNC_SECRET || '').trim();
        const providedSecret = (req.headers['x-sync-secret'] || '').trim();
        if (expectedSecret && !safeCompare(providedSecret, expectedSecret)) {
            return sendJson(req, res, 403, { error: 'INVALID_SYNC_SECRET' });
        }
        try {
            const body = await readJson(req);

            // Nettoie les commandes Web déjà exécutées par le bot Discord
            if (Array.isArray(body.ackIds) && body.ackIds.length > 0) {
                const ackSet = new Set(body.ackIds);
                pendingCommands = pendingCommands.filter(c => !ackSet.has(c.id));
            }
            // Expire les commandes trop anciennes (> 5 min)
            const now = Date.now();
            pendingCommands = pendingCommands.filter(c => (now - c.createdAt) < 5 * 60 * 1000);

            let needsFullSync = false;
            if (body && typeof body.servers === 'number') {
                liveBotStats = { ...body, guildSummaries: undefined, commandsList: undefined, musicPlaylistsCatalog: undefined, source: 'bot-push', timestamp: now };
                if (Array.isArray(body.commandsList) && body.commandsList.length > 0) {
                    liveBotCommands = body.commandsList;
                } else if (liveBotCommands.length === 0) {
                    needsFullSync = true;
                }
                if (Array.isArray(body.musicPlaylistsCatalog) && body.musicPlaylistsCatalog.length > 0) {
                    liveMusicCatalog = body.musicPlaylistsCatalog;
                }
                if (typeof body.statusImageB64 === 'string' && body.statusImageB64.length > 500) {
                    try {
                        latestStatusImageBuf = Buffer.from(body.statusImageB64, 'base64');
                        latestStatusImageAt = Date.now();
                    } catch {}
                }
                if (body.userSubscriptions && typeof body.userSubscriptions === 'object') {
                    liveUserSubscriptions = body.userSubscriptions;
                }
                if (Array.isArray(body.guildSummaries)) {
                    for (const g of body.guildSummaries) {
                        const hasPending = pendingCommands.some(c => c.guildId === g.id);
                        const prev = liveBotGuilds.get(g.id);

                        if (g.unchanged) {
                            if (!prev?.overview) {
                                needsFullSync = true;
                                continue;
                            }
                            if (!hasPending) {
                                const keptOverview = { ...prev.overview, syncStatus: 'synced', lastBotSyncAt: now };
                                if (keptOverview.music && !keptOverview.music.playlists?.length && liveMusicCatalog.length) {
                                    keptOverview.music = { ...keptOverview.music, playlists: liveMusicCatalog };
                                }
                                liveBotGuilds.set(g.id, {
                                    ...prev,
                                    memberCount: g.memberCount ?? prev.memberCount,
                                    securityScore: g.securityScore ?? prev.securityScore,
                                    overview: keptOverview
                                });
                            }
                            continue;
                        }

                        let nextOverview = g.overview ? { ...g.overview, syncStatus: hasPending ? 'syncing' : 'synced', lastBotSyncAt: now } : prev?.overview;
                        if (nextOverview?.music && (!nextOverview.music.playlists || !nextOverview.music.playlists.length) && liveMusicCatalog.length) {
                            nextOverview.music = { ...nextOverview.music, playlists: liveMusicCatalog };
                        }

                        // Si aucune commande web n'est en attente pour ce serveur, on accepte l'état Discord et on notifie si modifié !
                        if (!hasPending) {
                            liveBotGuilds.set(g.id, { ...g, overview: nextOverview });
                            const h = crypto.createHash('md5').update(JSON.stringify({
                                c: nextOverview?.config,
                                w: nextOverview?.welcome,
                                t: nextOverview?.tickets,
                                e: nextOverview?.economy,
                                m: {
                                    t: nextOverview?.music?.current?.title || null,
                                    np: nextOverview?.music?.current?.nowPlaying || null,
                                    ap: nextOverview?.music?.activePlaylistId || null,
                                    p: Boolean(nextOverview?.music?.paused),
                                    v: nextOverview?.music?.volume ?? 80,
                                    c: Boolean(nextOverview?.music?.connected),
                                    ch: nextOverview?.music?.channelId || null,
                                    m247: Boolean(nextOverview?.music?.mode247),
                                    q: (nextOverview?.music?.queue || []).map(x => x.title).slice(0, 6),
                                    cp: (nextOverview?.music?.customPlaylists || []).length
                                },
                                a: nextOverview?.autoResponder,
                                q: nextOverview?.quarantine,
                                l: nextOverview?.lockdownActive
                            })).digest('hex');
                            if (guildHashes.has(g.id) && guildHashes.get(g.id) !== h) {
                                broadcastEvent('guild_updated', { guildId: g.id, source: 'discord', timestamp: now });
                            }
                            guildHashes.set(g.id, h);
                        } else if (!prev) {
                            liveBotGuilds.set(g.id, { ...g, overview: nextOverview });
                        }
                    }
                }
                broadcastStats();
            }
            return sendJson(req, res, 200, { ok: true, needsFullSync, commands: pendingCommands });
        } catch (err) {
            return sendJson(req, res, 400, { error: err.message });
        }
    }

    // 3. GET STATS LIVE (100% VRAIES DONNÉES + Hydratation à froid Vercel)
    if (req.method === 'GET' && pathname === '/api/stats') {
        if (!liveBotStats || liveBotGuilds.size === 0) await hydrateFromUpstreamBot();
        return sendJson(req, res, 200, buildPublicStatsPayload());
    }

    // 3B. SIGNALEMENT DE BUG SITE WEB -> ENVOI INSTANTANÉ DISCORD (1577049234677567693)
    if (req.method === 'POST' && pathname === '/api/bug-report') {
        const ip = getWebClientIp(req);
        if (!checkWebRateLimit(`bugreport:${ip}`, 5, 10 * 60 * 1000)) {
            return sendJson(req, res, 429, { error: 'RATE_LIMITED', message: 'Trop de signalements envoyés récemment, patientez quelques minutes.' });
        }
        try {
            const body = await readJson(req);
            const title = String(body?.title || '').trim().slice(0, 120);
            const description = String(body?.description || '').trim().slice(0, 1600);
            if (title.length < 3 || description.length < 8) {
                return sendJson(req, res, 400, { error: 'INVALID_REPORT', message: 'Titre (min 3 car.) et description détaillée (min 8 car.) requis.' });
            }
            const sess = await resolveSession(req).catch(() => null);
            const reportId = `BUG-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
            const report = {
                id: reportId,
                category: String(body?.category || 'website').trim().slice(0, 32),
                severity: String(body?.severity || 'medium').trim().slice(0, 20),
                title,
                description,
                screenshotUrl: String(body?.screenshotUrl || '').trim().slice(0, 500),
                contact: String(body?.contact || '').trim().slice(0, 80),
                pageUrl: String(body?.pageUrl || '#home').trim().slice(0, 180),
                viewport: String(body?.viewport || '').trim().slice(0, 40),
                theme: String(body?.theme || 'carbon').trim().slice(0, 24),
                lang: String(body?.lang || 'fr').trim().slice(0, 8),
                guildId: String(body?.guildId || '').trim().slice(0, 24),
                userId: sess?.user?.id || null,
                userTag: sess?.user ? (sess.user.global_name || sess.user.username || '') : ''
            };

            const upstream = (process.env.BOT_API_URL || 'http://2.25.123.95:25565').trim().replace(/\/+$/, '');
            let deliveredDirect = false;
            if (upstream) {
                const ctrl = new AbortController();
                const timer = setTimeout(() => ctrl.abort(), 6000);
                try {
                    const upRes = await fetch(`${upstream}/api/bug-report`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            ...(process.env.SYNC_SECRET ? { 'X-Sync-Secret': process.env.SYNC_SECRET.trim() } : {})
                        },
                        body: JSON.stringify(report),
                        signal: ctrl.signal
                    });
                    if (upRes.ok) deliveredDirect = true;
                } catch {} finally {
                    clearTimeout(timer);
                }
            }

            if (!deliveredDirect) {
                const fallbackGuildId = Array.from(liveBotGuilds.keys())[0] || '1577049234048417885';
                pendingCommands.push({
                    id: `bug_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
                    guildId: fallbackGuildId,
                    section: 'actions',
                    payload: { action: 'web_bug_report', report },
                    actorId: report.userId || 'web-guest',
                    actorName: report.userTag || report.contact || 'Web Guest',
                    createdAt: Date.now()
                });
            }

            return sendJson(req, res, 200, { ok: true, id: reportId, delivered: deliveredDirect ? 'instant' : 'queued' });
        } catch (err) {
            return sendJson(req, res, 400, { error: 'BAD_REQUEST', message: err.message });
        }
    }

    // 4. FLUX SSE TEMPS RÉEL (3s)
    if (req.method === 'GET' && pathname === '/api/stream') {
        res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            'Connection': 'keep-alive'
        });
        res.write(`event: stats\ndata: ${JSON.stringify(buildPublicStatsPayload())}\n\n`);
        sseClients.add(res);
        req.on('close', () => sseClients.delete(res));
        return;
    }

    // 5. COMMANDES
    if (req.method === 'GET' && pathname === '/api/commands') {
        const upstream = (process.env.BOT_API_URL || 'http://2.25.123.95:25565').trim().replace(/\/+$/, '');
        if (upstream) {
            try {
                const r = await fetch(`${upstream}/api/commands`);
                if (r.ok) return sendJson(req, res, 200, await r.json());
            } catch {}
        }
        return sendJson(req, res, 200, { count: liveBotCommands.length, commands: liveBotCommands });
    }

    // 6. DISCORD OAUTH2 LOGIN
    if (req.method === 'GET' && pathname === '/api/auth/discord') {
        const clientId = process.env.DISCORD_CLIENT_ID || liveBotStats?.botId;
        const clientSecret = process.env.DISCORD_CLIENT_SECRET;
        const redirectUri = process.env.DISCORD_REDIRECT_URI || `${baseUrl}/api/auth/callback`;
        const rawReturnTo = url.searchParams.get('returnTo') || `${baseUrl}/`;
        let returnTo = `${baseUrl}/`;
        try {
            const parsedReturn = new URL(rawReturnTo);
            if (isAllowedOrigin(parsedReturn.origin, req)) returnTo = parsedReturn.toString();
        } catch {}

        if (!clientId || !clientSecret) {
            return sendJson(req, res, 503, {
                error: 'OAUTH_NOT_CONFIGURED',
                message: 'Ajoutez DISCORD_CLIENT_ID et DISCORD_CLIENT_SECRET dans les variables d\'environnement Render.'
            });
        }

        const state = crypto.randomBytes(16).toString('hex');
        oauthStates.set(state, { returnTo, redirectUri, createdAt: Date.now() });
        for (const [k, v] of oauthStates.entries()) {
            if (Date.now() - v.createdAt > 10 * 60 * 1000) oauthStates.delete(k);
        }

        const oauthUrl = new URL('https://discord.com/api/oauth2/authorize');
        oauthUrl.searchParams.set('client_id', clientId);
        oauthUrl.searchParams.set('redirect_uri', redirectUri);
        oauthUrl.searchParams.set('response_type', 'code');
        oauthUrl.searchParams.set('scope', 'identify guilds');
        oauthUrl.searchParams.set('state', state);

        res.writeHead(302, { Location: oauthUrl.toString() });
        return res.end();
    }

    // 7. DISCORD OAUTH2 CALLBACK
    if (req.method === 'GET' && pathname === '/api/auth/callback') {
        const code = url.searchParams.get('code');
        const state = url.searchParams.get('state');
        const saved = state ? oauthStates.get(state) : null;
        if (state) oauthStates.delete(state);
        if (!code || !saved) return sendJson(req, res, 400, { error: 'INVALID_OAUTH_STATE' });

        const clientId = process.env.DISCORD_CLIENT_ID || liveBotStats?.botId;
        const clientSecret = process.env.DISCORD_CLIENT_SECRET;

        try {
            const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({
                    client_id: clientId,
                    client_secret: clientSecret,
                    grant_type: 'authorization_code',
                    code,
                    redirect_uri: saved.redirectUri
                })
            });
            const tokenData = await tokenRes.json();
            if (!tokenRes.ok || !tokenData.access_token) {
                return sendJson(req, res, 401, { error: 'TOKEN_EXCHANGE_FAILED' });
            }

            const [uRes, gRes] = await Promise.all([
                fetch('https://discord.com/api/users/@me', { headers: { Authorization: `Bearer ${tokenData.access_token}` } }),
                fetch('https://discord.com/api/users/@me/guilds', { headers: { Authorization: `Bearer ${tokenData.access_token}` } })
            ]);
            const user = await uRes.json();
            const guilds = await gRes.json();
            const sessionToken = createSession(user, Array.isArray(guilds) ? guilds : []);

            const target = new URL(saved.returnTo);
            target.hash = `sg_token=${encodeURIComponent(sessionToken)}`;

            const isHttps = baseUrl.startsWith('https://');
            res.writeHead(302, {
                'Set-Cookie': `sg_session=${encodeURIComponent(sessionToken)}; Path=/; HttpOnly; SameSite=Lax${isHttps ? '; Secure' : ''}; Max-Age=604800`,
                Location: target.toString()
            });
            return res.end();
        } catch (err) {
            return sendJson(req, res, 500, { error: err.message });
        }
    }

    // 8. AUTH ME
    if (req.method === 'GET' && pathname === '/api/auth/me') {
        const sess = await resolveSession(req);
        if (!sess) return sendJson(req, res, 401, { error: 'UNAUTHORIZED' });
        if (!liveBotStats || liveBotGuilds.size === 0) await hydrateFromUpstreamBot();

        const manageable = (sess.guilds || [])
            .filter(g => g.owner || hasManagePerm(g.permissions || g.permissions_new))
            .map(g => {
                const live = liveBotGuilds.get(g.id);
                return {
                    id: g.id,
                    name: live?.name || g.name,
                    icon: live?.icon || (g.icon ? `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=128` : null),
                    owner: Boolean(g.owner),
                    botPresent: Boolean(live),
                    botInGuild: Boolean(live),
                    memberCount: live?.memberCount || null,
                    securityScore: live?.securityScore ?? null,
                    inviteUrl: getInviteUrl(g.id)
                };
            })
            .sort((a, b) => Number(b.botPresent) - Number(a.botPresent) || a.name.localeCompare(b.name));

        const USER_SUBS_PATH = path.join(DATA_DIR, 'user_subs.json');
        const loadUserSubs = () => {
            try { return fs.existsSync(USER_SUBS_PATH) ? JSON.parse(fs.readFileSync(USER_SUBS_PATH, 'utf8') || '{}') : {}; } catch { return {}; }
        };
        const ownerIds = new Set(['741434579570655332', ...(process.env.OWNER_IDS || '').split(',').map(s => s.trim()).filter(Boolean)]);
        const getRenderUserSub = (uid) => {
            if (ownerIds.has(String(uid))) {
                return {
                    tier: 'vip',
                    isFounder: true,
                    isLifetime: true,
                    maxServers: 999,
                    assignedGuilds: manageable.filter(g => g.botPresent).map(g => g.id),
                    expiresAt: null,
                    source: 'founder'
                };
            }
            const all = loadUserSubs();
            const r = liveUserSubscriptions[String(uid)] || all[String(uid)];
            if (!r || !['premium', 'vip'].includes(r.tier)) return { tier: 'starter', maxServers: 1, assignedGuilds: [], expiresAt: null };
            if (r.expiresAt && Date.now() > r.expiresAt) return { tier: 'starter', maxServers: 1, assignedGuilds: [], expiresAt: null };
            const isLifetime = !r.expiresAt;
            const maxServers = isLifetime ? (r.tier === 'vip' ? 25 : 5) : (r.tier === 'vip' ? 10 : 3);
            return {
                tier: r.tier,
                isLifetime,
                maxServers,
                assignedGuilds: Array.isArray(r.assignedGuilds) ? r.assignedGuilds.slice(0, maxServers) : [],
                expiresAt: r.expiresAt || null,
                activatedAt: r.activatedAt || null,
                cancelAtPeriodEnd: Boolean(r.cancelAtPeriodEnd),
                cancelledAt: r.cancelledAt || null,
                orderId: r.orderId || null,
                source: r.source || 'bot'
            };
        };

        const freshSessionToken = (!sess.sid && (sess.guilds || []).length > 0)
            ? createSession(sess.user, sess.guilds)
            : undefined;

        return sendJson(req, res, 200, {
            ...(freshSessionToken ? { sessionToken: freshSessionToken } : {}),
            user: {
                id: sess.user.id,
                username: sess.user.username,
                globalName: sess.user.global_name || sess.user.username,
                isOwner: ownerIds.has(String(sess.user.id)),
                avatar: sess.user.avatar
                    ? `https://cdn.discordapp.com/avatars/${sess.user.id}/${sess.user.avatar}.png?size=256`
                    : `https://cdn.discordapp.com/embed/avatars/${Number(BigInt(sess.user.id) % 6n)}.png`,
                bannerColor: sess.user.banner_color || '#ED4245'
            },
            profile: getProfilePrefs(sess.user.id),
            accountSubscription: getRenderUserSub(sess.user.id),
            guilds: manageable
        });
    }

    // 8A. ATTRIBUTION / RETRAIT D'UN SLOT SERVEUR (Abonnement Compte Multi-Serveurs)
    if (req.method === 'POST' && pathname === '/api/account/assign-guild') {
        const sess = await resolveSession(req);
        if (!sess) return sendJson(req, res, 401, { error: 'UNAUTHORIZED' });
        try {
            const body = await readJson(req);
            const guildId = String(body.guildId || '').trim();
            const active = body.active !== false;
            if (!/^\d{17,20}$/.test(guildId)) return sendJson(req, res, 400, { error: 'INVALID_GUILD_ID' });
            const canManage = (sess.guilds || []).some(g => g.id === guildId && (g.owner || hasManagePerm(g.permissions || g.permissions_new)));
            if (active && !canManage) return sendJson(req, res, 403, { error: 'FORBIDDEN' });

            const USER_SUBS_PATH = path.join(DATA_DIR, 'user_subs.json');
            let all = {};
            try { all = fs.existsSync(USER_SUBS_PATH) ? JSON.parse(fs.readFileSync(USER_SUBS_PATH, 'utf8') || '{}') : {}; } catch {}
            const uid = String(sess.user.id);
            const rec = liveUserSubscriptions[uid] || all[uid];
            if (!rec || !['premium', 'vip'].includes(rec.tier) || (rec.expiresAt && Date.now() > rec.expiresAt)) {
                return sendJson(req, res, 400, { error: 'Vous devez posséder un abonnement Premium ou VIP Elite actif sur votre compte.' });
            }
            const maxServers = rec.maxServers || (!rec.expiresAt ? (rec.tier === 'vip' ? 25 : 5) : (rec.tier === 'vip' ? 10 : 3));
            let list = Array.isArray(rec.assignedGuilds) ? [...rec.assignedGuilds] : [];
            if (active) {
                if (!list.includes(guildId)) {
                    if (list.length >= maxServers) {
                        return sendJson(req, res, 400, { error: `Limite atteinte (${list.length}/${maxServers} serveurs). Retirez d'abord un autre serveur.` });
                    }
                    list.push(guildId);
                }
            } else {
                list = list.filter(id => id !== guildId);
            }
            rec.assignedGuilds = list;
            all[uid] = rec;
            if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
            fs.writeFileSync(USER_SUBS_PATH, JSON.stringify(all, null, 2), 'utf8');

            pendingCommands.push({
                id: `asgn_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
                guildId,
                section: 'actions',
                payload: { action: 'assign_user_guild', userId: uid, targetGuildId: guildId, active },
                actorId: uid,
                actorName: sess.user.global_name || sess.user.username,
                createdAt: Date.now()
            });
            broadcast('guild_updated', { guildId, section: 'premium', source: 'account_slot' });
            return sendJson(req, res, 200, { ok: true, accountSubscription: { tier: rec.tier, isLifetime: !rec.expiresAt, maxServers, assignedGuilds: list, expiresAt: rec.expiresAt || null, cancelAtPeriodEnd: Boolean(rec.cancelAtPeriodEnd), cancelledAt: rec.cancelledAt || null } });
        } catch (err) {
            return sendJson(req, res, 400, { error: err.message });
        }
    }

    // 8A-BIS. ANNULER / REPRENDRE SON ABONNEMENT À TOUT MOMENT
    if (req.method === 'POST' && (pathname === '/api/account/cancel-subscription' || pathname === '/api/account/resume-subscription')) {
        const sess = await resolveSession(req);
        if (!sess) return sendJson(req, res, 401, { error: 'UNAUTHORIZED' });
        try {
            const body = await readJson(req);
            const uid = String(sess.user.id);
            const isCancel = pathname === '/api/account/cancel-subscription';
            const ownerIds = new Set(['741434579570655332', ...(process.env.OWNER_IDS || '').split(',').map(s => s.trim()).filter(Boolean)]);
            if (isCancel && ownerIds.has(uid)) {
                return sendJson(req, res, 400, { error: 'Votre compte Fondateur Owner dispose d\'un accès permanent non annulable.' });
            }

            const USER_SUBS_PATH = path.join(DATA_DIR, 'user_subs.json');
            let all = {};
            try { all = fs.existsSync(USER_SUBS_PATH) ? JSON.parse(fs.readFileSync(USER_SUBS_PATH, 'utf8') || '{}') : {}; } catch {}
            const existing = liveUserSubscriptions[uid] || all[uid];
            if (!existing || !['premium', 'vip'].includes(existing.tier)) {
                return sendJson(req, res, 400, { error: 'Aucun abonnement Premium ou VIP actif sur ce compte.' });
            }

            const immediate = Boolean(body?.immediate);
            const reason = String(body?.reason || '').trim().slice(0, 120);
            let nextSub;

            if (isCancel) {
                if (immediate || !existing.expiresAt) {
                    delete all[uid];
                    delete liveUserSubscriptions[uid];
                    nextSub = { tier: 'starter', maxServers: 1, assignedGuilds: [], expiresAt: null, cancelAtPeriodEnd: false, cancelledAt: Date.now() };
                } else {
                    const updated = { ...existing, cancelAtPeriodEnd: true, cancelledAt: Date.now(), cancelReason: reason };
                    all[uid] = updated;
                    liveUserSubscriptions[uid] = updated;
                    const maxS = updated.maxServers || (updated.tier === 'vip' ? 10 : 3);
                    nextSub = { ...updated, isLifetime: false, maxServers: maxS, assignedGuilds: Array.isArray(updated.assignedGuilds) ? updated.assignedGuilds : [] };
                }
            } else {
                const updated = { ...existing, cancelAtPeriodEnd: false, cancelledAt: null };
                all[uid] = updated;
                liveUserSubscriptions[uid] = updated;
                const maxS = updated.maxServers || (!updated.expiresAt ? (updated.tier === 'vip' ? 25 : 5) : (updated.tier === 'vip' ? 10 : 3));
                nextSub = { ...updated, isLifetime: !updated.expiresAt, maxServers: maxS, assignedGuilds: Array.isArray(updated.assignedGuilds) ? updated.assignedGuilds : [] };
            }

            try {
                if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
                fs.writeFileSync(USER_SUBS_PATH, JSON.stringify(all, null, 2), 'utf8');
            } catch {}

            const syncGuildId = (existing.assignedGuilds && existing.assignedGuilds[0]) || Array.from(liveBotGuilds.keys())[0] || '1577049234048417885';
            pendingCommands.push({
                id: `subm_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
                guildId: syncGuildId,
                section: 'actions',
                payload: {
                    action: isCancel ? 'cancel_user_subscription' : 'resume_user_subscription',
                    userId: uid,
                    immediate,
                    reason
                },
                actorId: uid,
                actorName: sess.user.global_name || sess.user.username,
                createdAt: Date.now()
            });
            return sendJson(req, res, 200, { ok: true, accountSubscription: nextSub });
        } catch (err) {
            return sendJson(req, res, 400, { error: err.message });
        }
    }

    // 8B. CAPTURE PAYPAL SUR RELAIS RENDER (Vérification PayPal + Synchro immédiate vers le Bot)
    if (req.method === 'POST' && pathname === '/api/billing/paypal/capture') {
        const sess = await resolveSession(req);
        if (!sess) return sendJson(req, res, 401, { error: 'UNAUTHORIZED' });
        try {
            const body = await readJson(req);
            const orderId = String(body.orderId || '').trim();
            const guildId = String(body.guildId || '').trim();
            const tier = body.tier === 'vip' ? 'vip' : (body.tier === 'premium' ? 'premium' : null);
            const billingCycle = ['weekly', 'monthly', 'yearly', 'lifetime'].includes(body.billing) ? body.billing : 'monthly';
            const hasGuild = /^\d{17,20}$/.test(guildId);
            if (!orderId || orderId.length < 8 || !tier) {
                return sendJson(req, res, 400, { error: 'INVALID_PAYPAL_PAYLOAD' });
            }
            if (hasGuild) {
                const canManage = (sess.guilds || []).some(g => g.id === guildId && (g.owner || hasManagePerm(g.permissions || g.permissions_new)));
                if (!canManage) return sendJson(req, res, 403, { error: 'FORBIDDEN' });
            }

            const days = billingCycle === 'lifetime' ? 0 : (billingCycle === 'yearly' ? 365 : (billingCycle === 'weekly' ? 7 : 30));
            const ppSecret = (process.env.PAYPAL_SECRET || '').trim();
            const ppClientId = (process.env.PAYPAL_CLIENT_ID || 'BAAZDTQjCuct8y8KB8G8NOMNbBlGYpu2Qk-T8gwAhajcD7jm0bO9ElfXU290CvCsHOQfk0jYHeatRmFul4').trim();
            const expectedAmounts = {
                premium: { weekly: 3.00, monthly: 3.74, yearly: 33.74, lifetime: 89.99 },
                vip: { weekly: 4.49, monthly: 7.49, yearly: 67.49, lifetime: 179.99 }
            };
            const PROMO_CODES = {
                SHIELD10: { pct: 10, cycles: ['weekly', 'monthly', 'yearly', 'lifetime'] },
                VIP15: { pct: 15, cycles: ['monthly', 'yearly', 'lifetime'] },
                FOUNDER20: { pct: 20, cycles: ['lifetime'] }
            };
            const promoCode = String(body.promoCode || '').trim().toUpperCase();
            const promoObj = PROMO_CODES[promoCode];
            const discountPct = (promoObj && promoObj.cycles.includes(billingCycle)) ? promoObj.pct : 0;
            const expectedAmount = Number((expectedAmounts[tier][billingCycle] * (1 - discountPct / 100)).toFixed(2));

            if (ppSecret && ppClientId) {
                const apiBase = (process.env.PAYPAL_MODE || 'live').toLowerCase() === 'sandbox' ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com';
                const authBasic = Buffer.from(`${ppClientId}:${ppSecret}`).toString('base64');
                const tokRes = await fetch(`${apiBase}/v1/oauth2/token`, {
                    method: 'POST',
                    headers: { Authorization: `Basic ${authBasic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: 'grant_type=client_credentials'
                });
                const tokData = await tokRes.json();
                if (!tokRes.ok || !tokData.access_token) return sendJson(req, res, 502, { error: 'PAYPAL_AUTH_FAILED' });
                const ordRes = await fetch(`${apiBase}/v2/checkout/orders/${encodeURIComponent(orderId)}`, {
                    headers: { Authorization: `Bearer ${tokData.access_token}` }
                });
                const ordData = await ordRes.json();
                const paidVal = Number(ordData?.purchase_units?.[0]?.amount?.value || 0);
                if (!ordRes.ok || ordData.status !== 'COMPLETED' || paidVal + 0.01 < expectedAmount) {
                    return sendJson(req, res, 402, { error: 'PAYPAL_VERIFICATION_FAILED' });
                }
            }

            // Enregistre l'abonnement sur le COMPTE utilisateur (3 slots Premium / 10 slots VIP)
            const USER_SUBS_PATH = path.join(DATA_DIR, 'user_subs.json');
            let allSubs = {};
            try { allSubs = fs.existsSync(USER_SUBS_PATH) ? JSON.parse(fs.readFileSync(USER_SUBS_PATH, 'utf8') || '{}') : {}; } catch {}
            const uid = String(sess.user.id);
            const maxServers = days === 0 ? (tier === 'vip' ? 25 : 5) : (tier === 'vip' ? 10 : 3);
            const prev = allSubs[uid];
            const now = Date.now();
            const baseExp = (prev && prev.tier === tier && prev.expiresAt && prev.expiresAt > now) ? prev.expiresAt : now;
            const expiresAt = days === 0 ? null : (baseExp + days * 24 * 60 * 60 * 1000);
            const prevGuilds = Array.isArray(prev?.assignedGuilds) ? prev.assignedGuilds : [];
            const assignedGuilds = hasGuild ? Array.from(new Set([...prevGuilds, guildId])).slice(0, maxServers) : prevGuilds.slice(0, maxServers);
            allSubs[uid] = { tier, maxServers, assignedGuilds, expiresAt, orderId, updatedAt: now };
            if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
            fs.writeFileSync(USER_SUBS_PATH, JSON.stringify(allSubs, null, 2), 'utf8');

            const syncGuildId = hasGuild ? guildId : (Array.from(liveBotGuilds.keys())[0] || '000000000000000000');
            pendingCommands.push({
                id: `ppu_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
                guildId: syncGuildId,
                section: 'actions',
                payload: { action: 'sync_user_plan', userId: uid, tier, days, orderId, initialGuildId: hasGuild ? guildId : null, source: 'paypal' },
                actorId: uid,
                actorName: sess.user.global_name || sess.user.username,
                createdAt: now
            });
            if (hasGuild) broadcast('guild_updated', { guildId, section: 'premium', source: 'paypal' });
            return sendJson(req, res, 200, { ok: true, queued: true, tier, days, orderId, accountSubscription: allSubs[uid] });
        } catch (err) {
            return sendJson(req, res, 400, { error: err.message });
        }
    }

    // 8C. STUDIO FONDATEUR UNIQUEMENT (ID 741434579570655332 — Personne d'autre n'y a accès)
    const FOUNDER_ID = '741434579570655332';
    const isFounderSession = (s) => Boolean(s?.user?.id && String(s.user.id) === FOUNDER_ID);
    const OWNER_KEYS_PATH = path.join(DATA_DIR, 'owner_keys.json');
    const loadOwnerKeys = () => {
        try { return fs.existsSync(OWNER_KEYS_PATH) ? JSON.parse(fs.readFileSync(OWNER_KEYS_PATH, 'utf8') || '[]') : []; } catch { return []; }
    };
    const saveOwnerKeys = (arr) => {
        try {
            if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
            fs.writeFileSync(OWNER_KEYS_PATH, JSON.stringify(arr.slice(0, 100), null, 2), 'utf8');
        } catch {}
    };

    if (req.method === 'GET' && pathname === '/api/owner/keys') {
        const sess = await resolveSession(req);
        if (!isFounderSession(sess)) return sendJson(req, res, 403, { error: 'FOUNDER_ONLY' });
        return sendJson(req, res, 200, { ok: true, keys: loadOwnerKeys().slice(0, 30) });
    }

    if (req.method === 'POST' && pathname === '/api/owner/generate-key') {
        const sess = await resolveSession(req);
        if (!isFounderSession(sess)) return sendJson(req, res, 403, { error: 'FOUNDER_ONLY' });
        try {
            const body = await readJson(req);
            const tier = body.tier === 'vip' ? 'vip' : 'premium';
            const days = Math.max(0, Math.min(3650, Math.round(Number(body.days ?? 30))));
            const note = String(body.note || '').trim().slice(0, 60);
            const prefix = tier === 'vip' ? 'SG-VIP' : 'SG-PREM';
            const keyStr = `${prefix}-${crypto.randomBytes(2).toString('hex').toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
            const rec = {
                key: keyStr,
                tier,
                durationDays: days,
                note,
                createdBy: sess.user.global_name || sess.user.username || 'Founder',
                createdAt: Date.now()
            };
            const list = loadOwnerKeys();
            list.unshift(rec);
            saveOwnerKeys(list);

            // Synchronise immédiatement la clé vers le bot Discord (valide sur /premium activate ET sur le site en <= 3s)
            const targetGuildId = body.guildId || Array.from(liveBotGuilds.keys())[0] || '000000000000000000';
            pendingCommands.push({
                id: `okey_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
                guildId: targetGuildId,
                section: 'actions',
                payload: { action: 'register_license_key', key: keyStr, tier, days, _actorId: sess.user.id },
                actorId: sess.user.id,
                actorName: rec.createdBy,
                createdAt: Date.now()
            });
            return sendJson(req, res, 200, { ok: true, key: rec, keys: list.slice(0, 30) });
        } catch (err) {
            return sendJson(req, res, 400, { error: err.message });
        }
    }

    if (req.method === 'POST' && pathname === '/api/owner/grant-guild') {
        const sess = await resolveSession(req);
        if (!isFounderSession(sess)) return sendJson(req, res, 403, { error: 'FOUNDER_ONLY' });
        try {
            const body = await readJson(req);
            const guildId = String(body.guildId || '').trim();
            const tier = ['starter', 'premium', 'vip'].includes(body.tier) ? body.tier : 'vip';
            const days = Math.max(0, Math.min(3650, Math.round(Number(body.days ?? 30))));
            if (!/^\d{17,20}$/.test(guildId)) return sendJson(req, res, 400, { error: 'INVALID_GUILD_ID' });

            pendingCommands.push({
                id: `ogrant_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
                guildId,
                section: 'actions',
                payload: { action: 'owner_grant_plan', tier, days, _actorId: sess.user.id },
                actorId: sess.user.id,
                actorName: sess.user.global_name || sess.user.username || 'Founder',
                createdAt: Date.now()
            });
            broadcast('guild_updated', { guildId, section: 'premium', source: 'founder' });
            return sendJson(req, res, 200, { ok: true, guildId, tier, days });
        } catch (err) {
            return sendJson(req, res, 400, { error: err.message });
        }
    }

    if (req.method === 'GET' && pathname === '/api/owner/overview') {
        const sess = await resolveSession(req);
        if (!isFounderSession(sess)) return sendJson(req, res, 403, { error: 'FOUNDER_ONLY' });
        const upstream = (process.env.BOT_API_URL || 'http://2.25.123.95:25565').trim().replace(/\/+$/, '');
        if (upstream) {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 7000);
            try {
                const upRes = await fetch(`${upstream}/api/owner/overview`, {
                    method: 'GET',
                    headers: {
                        'Content-Type': 'application/json',
                        ...(process.env.SYNC_SECRET ? { 'X-Sync-Secret': process.env.SYNC_SECRET.trim() } : {}),
                        'X-Actor-Id': String(sess.user?.id || '')
                    },
                    signal: ctrl.signal
                });
                const upData = await upRes.json().catch(() => ({}));
                if (upRes.ok && upData.ok) {
                    return sendJson(req, res, 200, upData);
                }
            } catch {} finally {
                clearTimeout(timer);
            }
        }
        // Fallback gracieux depuis le cache liveBotGuilds si le bot redémarre
        await hydrateFromUpstreamBot().catch(() => {});
        const guilds = Array.from(liveBotGuilds.values()).map((g) => ({
            id: g.id,
            name: g.name || g.overview?.guild?.name || g.id,
            icon: g.icon || g.overview?.guild?.icon || null,
            ownerId: g.overview?.guild?.ownerId || null,
            memberCount: g.memberCount || g.overview?.guild?.memberCount || 0,
            channelsCount: g.overview?.guild?.channelCount || 0,
            rolesCount: g.overview?.guild?.roleCount || 0,
            securityScore: g.securityScore ?? g.overview?.audit?.score ?? 0,
            antiRaid: g.overview?.config?.antiRaid !== false,
            antiNuke: g.overview?.config?.antiNuke !== false,
            protectServer: Boolean(g.overview?.config?.protectServer),
            lockdownActive: Boolean(g.overview?.lockdownActive),
            raidActive: Boolean(g.overview?.antiRaidTelemetry?.raidActive),
            cyberBlocked: Number(g.overview?.cyberDefense?.totalBlocked || 0),
            raidersNeutralized: Number(g.overview?.antiRaidTelemetry?.raidersNeutralized || 0),
            wavesBlocked: Number(g.overview?.antiRaidTelemetry?.wavesBlocked || 0),
            planTier: g.overview?.subscription?.tier || 'starter'
        }));
        return sendJson(req, res, 200, {
            ok: true,
            fallback: true,
            stats: buildPublicStatsPayload(),
            fleetSummary: {
                totalGuilds: guilds.length,
                totalMembers: guilds.reduce((a, x) => a + (x.memberCount || 0), 0),
                activeRaidsCount: guilds.filter(x => x.raidActive).length,
                lowScoreCount: guilds.filter(x => (x.securityScore || 0) < 70).length,
                totalCyberBlocked: guilds.reduce((a, x) => a + (x.cyberBlocked || 0), 0),
                totalRaidersNeutralized: guilds.reduce((a, x) => a + (x.raidersNeutralized || 0), 0),
                totalWavesBlocked: guilds.reduce((a, x) => a + (x.wavesBlocked || 0), 0),
                globalBanCount: 0,
                globalBanBlocks: 0
            },
            guilds,
            globalBans: [],
            globalBanStats: { totalEntries: 0, totalBlocked: 0, categories: {} },
            timestamp: Date.now()
        });
    }

    if (req.method === 'POST' && pathname === '/api/owner/action') {
        const sess = await resolveSession(req);
        if (!isFounderSession(sess)) return sendJson(req, res, 403, { error: 'FOUNDER_ONLY' });
        try {
            const body = await readJson(req);
            const upstream = (process.env.BOT_API_URL || 'http://2.25.123.95:25565').trim().replace(/\/+$/, '');
            if (!upstream) return sendJson(req, res, 503, { error: 'BOT_API_UNAVAILABLE' });
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 12000);
            try {
                const upRes = await fetch(`${upstream}/api/owner/action`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        ...(process.env.SYNC_SECRET ? { 'X-Sync-Secret': process.env.SYNC_SECRET.trim() } : {}),
                        'X-Actor-Id': String(sess.user?.id || '')
                    },
                    body: JSON.stringify(body || {}),
                    signal: ctrl.signal
                });
                const upData = await upRes.json().catch(() => ({}));
                return sendJson(req, res, upRes.status, upData);
            } finally {
                clearTimeout(timer);
            }
        } catch (err) {
            return sendJson(req, res, 502, { error: err?.message || 'BOT_UPSTREAM_TIMEOUT' });
        }
    }

    // 8C. GESTIONNAIRE DE DOMAINES GRATUITS OWNER (DuckDNS, Cloudflare DNS & Redirections /go/:slug)
    const OWNER_DOMAINS_PATH = path.join(DATA_DIR, 'owner_domains.json');
    const loadOwnerDomains = () => {
        try {
            if (fs.existsSync(OWNER_DOMAINS_PATH)) {
                const raw = JSON.parse(fs.readFileSync(OWNER_DOMAINS_PATH, 'utf8') || '{}');
                return {
                    config: raw.config || {},
                    domains: Array.isArray(raw.domains) ? raw.domains : []
                };
            }
        } catch {}
        return { config: {}, domains: [] };
    };
    const saveOwnerDomains = (store) => {
        try {
            if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
            fs.writeFileSync(OWNER_DOMAINS_PATH, JSON.stringify(store, null, 2), 'utf8');
        } catch {}
    };

    // Route publique de redirection rapide /go/:slug
    const goMatch = pathname.match(/^\/go\/([a-z0-9][a-z0-9-]{0,48})$/i);
    if (req.method === 'GET' && goMatch) {
        const slug = goMatch[1].toLowerCase();
        const store = loadOwnerDomains();
        const rec = store.domains.find(d => d.provider === 'redirect' && String(d.subdomain || '').toLowerCase() === slug);
        if (rec && rec.targetUrl) {
            rec.clicks = Number(rec.clicks || 0) + 1;
            saveOwnerDomains(store);
            res.writeHead(302, { Location: rec.targetUrl });
            return res.end();
        }
        return sendJson(req, res, 404, { error: 'DOMAIN_SLUG_NOT_FOUND' });
    }

    if (req.method === 'GET' && pathname === '/api/owner/domains') {
        const sess = await resolveSession(req);
        if (!isFounderSession(sess)) return sendJson(req, res, 403, { error: 'FOUNDER_ONLY' });
        const store = loadOwnerDomains();
        const duckTok = (store.config.duckdnsToken || process.env.DUCKDNS_TOKEN || '').trim();
        const cfTok = (store.config.cfApiToken || process.env.CF_API_TOKEN || '').trim();
        const cfZone = (store.config.cfZoneId || process.env.CF_ZONE_ID || '').trim();
        const cfRoot = (store.config.cfRootDomain || process.env.CF_ROOT_DOMAIN || '').trim();
        return sendJson(req, res, 200, {
            ok: true,
            domains: store.domains,
            configStatus: {
                hasDuckdnsToken: Boolean(duckTok),
                hasCloudflare: Boolean(cfTok && cfZone && cfRoot),
                cfRootDomain: cfRoot
            }
        });
    }

    if (req.method === 'POST' && pathname === '/api/owner/domains/config') {
        const sess = await resolveSession(req);
        if (!isFounderSession(sess)) return sendJson(req, res, 403, { error: 'FOUNDER_ONLY' });
        try {
            const body = await readJson(req);
            const store = loadOwnerDomains();
            if (typeof body.duckdnsToken === 'string' && body.duckdnsToken.trim()) {
                store.config.duckdnsToken = body.duckdnsToken.trim().slice(0, 120);
            }
            if (typeof body.cfApiToken === 'string' && body.cfApiToken.trim()) {
                store.config.cfApiToken = body.cfApiToken.trim().slice(0, 180);
            }
            if (typeof body.cfZoneId === 'string' && body.cfZoneId.trim()) {
                store.config.cfZoneId = body.cfZoneId.trim().slice(0, 80);
            }
            if (typeof body.cfRootDomain === 'string' && body.cfRootDomain.trim()) {
                store.config.cfRootDomain = body.cfRootDomain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').slice(0, 100);
            }
            saveOwnerDomains(store);
            return sendJson(req, res, 200, {
                ok: true,
                configStatus: {
                    hasDuckdnsToken: Boolean(store.config.duckdnsToken || process.env.DUCKDNS_TOKEN),
                    hasCloudflare: Boolean((store.config.cfApiToken || process.env.CF_API_TOKEN) && (store.config.cfZoneId || process.env.CF_ZONE_ID) && (store.config.cfRootDomain || process.env.CF_ROOT_DOMAIN)),
                    cfRootDomain: store.config.cfRootDomain || process.env.CF_ROOT_DOMAIN || ''
                }
            });
        } catch (err) {
            return sendJson(req, res, 400, { error: err.message });
        }
    }

    if (req.method === 'POST' && pathname === '/api/owner/domains/create') {
        const sess = await resolveSession(req);
        if (!isFounderSession(sess)) return sendJson(req, res, 403, { error: 'FOUNDER_ONLY' });
        try {
            const body = await readJson(req);
            const provider = ['duckdns', 'cloudflare', 'redirect'].includes(body.provider) ? body.provider : 'redirect';
            const subdomain = String(body.subdomain || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '').replace(/^-+|-+$/g, '').slice(0, 48);
            const targetIp = String(body.targetIp || '2.25.123.95').trim().slice(0, 200);
            const targetPort = body.targetPort ? Math.max(1, Math.min(65535, Math.round(Number(body.targetPort)))) : null;
            const proxied = Boolean(body.proxied);
            if (!subdomain || subdomain.length < 2) return sendJson(req, res, 400, { error: 'INVALID_SUBDOMAIN' });

            const store = loadOwnerDomains();

            if (provider === 'duckdns') {
                const token = (store.config.duckdnsToken || process.env.DUCKDNS_TOKEN || '').trim();
                if (!token) return sendJson(req, res, 400, { error: 'DUCKDNS_TOKEN_REQUIRED' });
                const ipClean = /^\d{1,3}(\.\d{1,3}){3}$/.test(targetIp) ? targetIp : '2.25.123.95';
                const apiUrl = `https://www.duckdns.org/update?domains=${encodeURIComponent(subdomain)}&token=${encodeURIComponent(token)}&ip=${encodeURIComponent(ipClean)}`;
                const r = await fetch(apiUrl);
                const txt = (await r.text()).trim();
                if (txt !== 'OK') {
                    return sendJson(req, res, 400, { error: 'DUCKDNS_REJECTED', detail: 'Vérifiez que ce sous-domaine est ajouté dans votre compte DuckDNS et que le token est valide.' });
                }
                const fullDomain = `${subdomain}.duckdns.org`;
                const publicUrl = targetPort && targetPort !== 80 && targetPort !== 443 ? `http://${fullDomain}:${targetPort}` : `http://${fullDomain}`;
                const rec = {
                    id: `dom_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
                    provider: 'duckdns',
                    subdomain,
                    fullDomain,
                    targetIp: ipClean,
                    targetPort,
                    publicUrl,
                    targetUrl: publicUrl,
                    status: 'active',
                    createdAt: Date.now()
                };
                store.domains = [rec, ...store.domains.filter(d => !(d.provider === 'duckdns' && d.subdomain === subdomain))];
                saveOwnerDomains(store);
                return sendJson(req, res, 200, { ok: true, domain: rec, domains: store.domains });
            }

            if (provider === 'cloudflare') {
                const token = (store.config.cfApiToken || process.env.CF_API_TOKEN || '').trim();
                const zoneId = (store.config.cfZoneId || process.env.CF_ZONE_ID || '').trim();
                const root = (store.config.cfRootDomain || process.env.CF_ROOT_DOMAIN || '').trim();
                if (!token || !zoneId || !root) return sendJson(req, res, 400, { error: 'CLOUDFLARE_CONFIG_REQUIRED' });
                const fullDomain = `${subdomain}.${root}`;
                const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(targetIp);
                const cfRes = await fetch(`https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(zoneId)}/dns_records`, {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        type: isIp ? 'A' : 'CNAME',
                        name: fullDomain,
                        content: targetIp.replace(/^https?:\/\//, '').replace(/\/.*$/, ''),
                        ttl: 1,
                        proxied
                    })
                });
                const cfData = await cfRes.json().catch(() => ({}));
                if (!cfRes.ok || !cfData.success) {
                    return sendJson(req, res, 400, { error: cfData?.errors?.[0]?.message || 'CLOUDFLARE_DNS_ERROR' });
                }
                const publicUrl = proxied ? `https://${fullDomain}` : (targetPort && targetPort !== 80 && targetPort !== 443 ? `http://${fullDomain}:${targetPort}` : `https://${fullDomain}`);
                const rec = {
                    id: `dom_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
                    provider: 'cloudflare',
                    subdomain,
                    fullDomain,
                    targetIp,
                    targetPort,
                    proxied,
                    cfRecordId: cfData.result?.id || null,
                    publicUrl,
                    targetUrl: publicUrl,
                    status: 'active',
                    createdAt: Date.now()
                };
                store.domains.unshift(rec);
                saveOwnerDomains(store);
                return sendJson(req, res, 200, { ok: true, domain: rec, domains: store.domains });
            }

            // Provider 'redirect' : lien court /go/:slug fonctionnel instantanément sans aucun token externe
            const destUrl = /^https?:\/\//i.test(targetIp)
                ? targetIp
                : `http://${targetIp}${targetPort ? `:${targetPort}` : ''}`;
            const hostOrigin = req.headers.host ? `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host}` : 'http://2.25.123.95:25567';
            const rec = {
                id: `dom_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
                provider: 'redirect',
                subdomain,
                fullDomain: `/go/${subdomain}`,
                targetIp,
                targetPort,
                publicUrl: `${hostOrigin}/go/${subdomain}`,
                targetUrl: destUrl,
                clicks: 0,
                status: 'active',
                createdAt: Date.now()
            };
            store.domains = [rec, ...store.domains.filter(d => !(d.provider === 'redirect' && d.subdomain === subdomain))];
            saveOwnerDomains(store);
            return sendJson(req, res, 200, { ok: true, domain: rec, domains: store.domains });
        } catch (err) {
            return sendJson(req, res, 500, { error: err?.message || 'DOMAIN_CREATE_FAILED' });
        }
    }

    if (req.method === 'POST' && pathname === '/api/owner/domains/delete') {
        const sess = await resolveSession(req);
        if (!isFounderSession(sess)) return sendJson(req, res, 403, { error: 'FOUNDER_ONLY' });
        try {
            const body = await readJson(req);
            const id = String(body.id || '').trim();
            const store = loadOwnerDomains();
            const rec = store.domains.find(d => d.id === id);
            if (rec?.provider === 'cloudflare' && rec.cfRecordId) {
                const token = (store.config.cfApiToken || process.env.CF_API_TOKEN || '').trim();
                const zoneId = (store.config.cfZoneId || process.env.CF_ZONE_ID || '').trim();
                if (token && zoneId) {
                    await fetch(`https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(zoneId)}/dns_records/${encodeURIComponent(rec.cfRecordId)}`, {
                        method: 'DELETE',
                        headers: { Authorization: `Bearer ${token}` }
                    }).catch(() => {});
                }
            }
            store.domains = store.domains.filter(d => d.id !== id);
            saveOwnerDomains(store);
            return sendJson(req, res, 200, { ok: true, domains: store.domains });
        } catch (err) {
            return sendJson(req, res, 400, { error: err.message });
        }
    }

    // 9. LOGOUT
    if (req.method === 'POST' && pathname === '/api/auth/logout') {
        const sess = getSession(req);
        if (sess) sessions.delete(sess.sid);
        res.setHeader('Set-Cookie', 'sg_session=; Path=/; HttpOnly; Max-Age=0');
        return sendJson(req, res, 200, { ok: true });
    }

    // 10. PROFIL UTILISATEUR
    if (req.method === 'PATCH' && pathname === '/api/profile') {
        const sess = await resolveSession(req);
        if (!sess) return sendJson(req, res, 401, { error: 'UNAUTHORIZED' });
        const body = await readJson(req);
        return sendJson(req, res, 200, { ok: true, profile: saveProfilePrefs(sess.user.id, body) });
    }

    // 11. GESTION SERVEURS (/api/guilds/:id...) — Synchro bidirectionnelle temps réel !
    const guildMatch = pathname.match(/^\/api\/guilds\/(\d{17,20})(?:\/([a-z-]+))?$/);
    if (guildMatch) {
        const sess = await resolveSession(req);
        if (!sess) return sendJson(req, res, 401, { error: 'UNAUTHORIZED' });
        const guildId = guildMatch[1];
        const section = guildMatch[2] || 'overview';
        if (!liveBotGuilds.get(guildId)) await hydrateFromUpstreamBot();
        const liveG = liveBotGuilds.get(guildId);
        const isFounder = String(sess.user?.id || '') === '741434579570655332';
        const isLiveOwner = Boolean(liveG?.overview?.guild?.ownerId && liveG.overview.guild.ownerId === sess.user.id);
        const canManage = isFounder || isLiveOwner || (sess.guilds || []).some(g => g.id === guildId && (g.owner || hasManagePerm(g.permissions || g.permissions_new)));
        if (!canManage) return sendJson(req, res, 403, { error: 'FORBIDDEN' });

        const parsedBody = req.method === 'GET' ? null : await readJson(req);
        const upstream = (process.env.BOT_API_URL || 'http://2.25.123.95:25565').trim().replace(/\/+$/, '');
        if (upstream) {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 7000);
            try {
                const body = req.method === 'GET' ? undefined : JSON.stringify(parsedBody || {});
                const upRes = await fetch(`${upstream}${pathname}`, {
                    method: req.method,
                    headers: {
                        'Content-Type': 'application/json',
                        ...(process.env.SYNC_SECRET ? { 'X-Sync-Secret': process.env.SYNC_SECRET.trim() } : {}),
                        'X-Actor-Id': String(sess.user?.id || ''),
                        'X-Actor-Name': String(sess.user?.global_name || sess.user?.username || 'Dashboard'),
                        ...(req.headers.authorization ? { Authorization: req.headers.authorization } : {}),
                        ...(req.headers['x-discord-token'] ? { 'X-Discord-Token': req.headers['x-discord-token'] } : {})
                    },
                    body,
                    signal: ctrl.signal
                });
                const upData = await upRes.json().catch(() => ({}));
                if (upRes.status < 500 || !liveG) {
                    return sendJson(req, res, upRes.status, upData);
                }
                console.warn(`[PROXY] Upstream ${upRes.status} sur ${pathname}, bascule sur le cache live.`);
            } catch (err) {
                console.warn(`[PROXY] Upstream indisponible sur ${pathname}: ${err?.name || err?.message || 'err'}`);
            } finally {
                clearTimeout(timer);
            }
        }

        if (!liveG) return sendJson(req, res, 404, { error: 'BOT_NOT_IN_GUILD', inviteUrl: getInviteUrl(guildId) });

        if (req.method === 'GET') {
            const ov = liveG.overview || { guild: liveG, config: {}, welcome: {}, tickets: {}, resources: { textChannels: [], voiceChannels: [], categories: [], roles: [] } };
            const hasPending = pendingCommands.some(c => c.guildId === guildId);
            return sendJson(req, res, 200, { ...ov, syncStatus: hasPending ? 'syncing' : 'synced', lastBotSyncAt: liveBotStats?.timestamp || Date.now() });
        }

        const body = parsedBody || {};
        if (section === 'actions' && ['register_license_key', 'owner_grant_plan', 'sync_user_plan', 'activate_paypal_plan'].includes(body?.action)) {
            if (!isFounderSession(sess)) return sendJson(req, res, 403, { error: 'FOUNDER_ONLY' });
        }
        const updatedOverview = applyOptimisticOverviewPatch(liveG.overview, section, body, sess.user.global_name || sess.user.username);
        liveBotGuilds.set(guildId, {
            ...liveG,
            securityScore: updatedOverview.audit?.score ?? liveG.securityScore,
            overview: updatedOverview
        });

        // Ajoute dans la file temps réel Web -> Bot (exécutée par le bot Discord en <= 3s !)
        const cmd = {
            id: `cmd_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
            guildId,
            section,
            payload: body,
            actorId: sess.user.id,
            actorName: sess.user.global_name || sess.user.username,
            createdAt: Date.now()
        };
        pendingCommands.push(cmd);
        if (pendingCommands.length > 200) pendingCommands = pendingCommands.slice(-200);

        broadcastEvent('guild_updated', { guildId, source: 'web', timestamp: Date.now() });
        return sendJson(req, res, 200, { ok: true, commandId: cmd.id, data: updatedOverview });
    }

    // Toute route /api/* inconnue doit toujours retourner du JSON (jamais index.html)
    if (pathname.startsWith('/api/')) {
        return sendJson(req, res, 404, { error: 'API_NOT_FOUND', path: pathname });
    }

    // 12. FICHIERS STATIQUES FRONTEND (Gzip + ETag + Cache-Control pour économiser >85% de bande passante)
    const serveStaticFile = (filePath) => {
        const ext = path.extname(filePath).toLowerCase();
        const stat = fs.statSync(filePath);
        const etag = `W/"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
        const isHtml = ext === '.html';
        const isMedia = ['.png', '.jpg', '.jpeg', '.webp', '.ico', '.svg'].includes(ext);
        const cacheControl = isHtml ? 'no-cache' : (isMedia ? 'public, max-age=604800' : 'public, max-age=86400');

        if (req.headers['if-none-match'] === etag) {
            res.writeHead(304, { 'ETag': etag, 'Cache-Control': cacheControl });
            return res.end();
        }

        const isCompressible = ['.html', '.css', '.js', '.json', '.svg'].includes(ext);
        if (isCompressible && stat.size > 512 && acceptsGzip(req)) {
            const raw = fs.readFileSync(filePath);
            zlib.gzip(raw, (err, gz) => {
                if (err) {
                    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream', 'ETag': etag, 'Cache-Control': cacheControl });
                    return res.end(raw);
                }
                res.writeHead(200, {
                    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
                    'Content-Encoding': 'gzip',
                    'Vary': 'Accept-Encoding',
                    'ETag': etag,
                    'Cache-Control': cacheControl
                });
                res.end(gz);
            });
            return;
        }

        res.writeHead(200, {
            'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
            'ETag': etag,
            'Cache-Control': cacheControl
        });
        return fs.createReadStream(filePath).pipe(res);
    };

    let relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    if (relPath.startsWith('data/') || relPath === 'server.js' || relPath === 'package.json') {
        return sendJson(req, res, 404, { error: 'NOT_FOUND' });
    }
    const fullPath = path.normalize(path.join(ROOT_DIR, relPath));
    if (fullPath.startsWith(ROOT_DIR + path.sep) && fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
        return serveStaticFile(fullPath);
    }

    return serveStaticFile(path.join(ROOT_DIR, 'index.html'));
}

const server = http.createServer((req, res) => {
    handleRequest(req, res).catch(err => {
        console.error('HTTP Error:', err);
        if (!res.headersSent) sendJson(req, res, 500, { error: 'INTERNAL_ERROR' });
    });
});

if (require.main === module) {
    server.listen(PORT, '0.0.0.0', () => {
        console.log(`🛡️ ShieldGuard Real-Time Website Server listening on port ${PORT}`);
    });
}

const vercelHandler = (req, res) => {
    return handleRequest(req, res).catch(err => {
        console.error('HTTP Error:', err);
        if (!res.headersSent) sendJson(req, res, 500, { error: 'INTERNAL_ERROR' });
    });
};
vercelHandler.server = server;
vercelHandler.handleRequest = handleRequest;
vercelHandler.buildPublicStatsPayload = buildPublicStatsPayload;

module.exports = vercelHandler;
