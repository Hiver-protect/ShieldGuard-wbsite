/**
 * @file server.js
 * @description Serveur Web Node.js temps réel pour Render (Frontend + SSE 3s + Discord OAuth2 + Profils Utilisateurs + Proxy/Sync Bot ShieldGuard). Zéro dépendance externe.
 */

const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = __dirname;
const DATA_DIR = path.join(ROOT_DIR, 'data');
const PROFILES_FILE = path.join(DATA_DIR, 'profiles.json');
const GUILD_SETTINGS_FILE = path.join(DATA_DIR, 'guild_settings.json');
const SUPPORT_URL = 'https://discord.gg/xzFhXQU9WR';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const SESSION_SECRET = process.env.SESSION_SECRET
    || crypto.createHash('sha256').update(process.env.DISCORD_CLIENT_SECRET || 'shieldguard-render-secret').digest('hex');

const sseClients = new Set();
const sessions = new Map();
const oauthStates = new Map();

// État temps réel poussé par le bot ShieldGuard (POST /api/push-stats) ou récupéré via BOT_API_URL
let liveBotStats = null;
let liveBotGuilds = new Map(); // guildId -> { id, name, icon, memberCount, securityScore, overview... }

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
        pinnedGuilds: [],
        updatedAt: null
    };
}

function saveProfilePrefs(userId, patch) {
    const all = readJsonSafe(PROFILES_FILE, {});
    const cur = getProfilePrefs(userId);
    const accent = /^#[0-9a-fA-F]{6}$/.test(patch.accent || '') ? patch.accent : cur.accent;
    const updated = {
        lang: patch.lang === 'en' ? 'en' : (patch.lang === 'fr' ? 'fr' : cur.lang),
        accent,
        compact: typeof patch.compact === 'boolean' ? patch.compact : cur.compact,
        bio: typeof patch.bio === 'string' ? patch.bio.trim().slice(0, 220) : cur.bio,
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
    const sid = crypto.randomBytes(24).toString('hex');
    const sig = crypto.createHmac('sha256', SESSION_SECRET).update(sid).digest('hex').slice(0, 24);
    sessions.set(sid, {
        user,
        guilds,
        createdAt: Date.now(),
        expiresAt: Date.now() + SESSION_TTL_MS
    });
    return `${sid}.${sig}`;
}

function getSession(req) {
    let token = null;
    const auth = req.headers.authorization || '';
    if (auth.startsWith('Bearer ')) token = auth.slice(7).trim();
    else if (req.headers.cookie) {
        const m = req.headers.cookie.match(/(?:^|;\s*)sg_session=([^;]+)/);
        if (m) token = decodeURIComponent(m[1]);
    }
    if (!token || !token.includes('.')) return null;
    const [sid, sig] = token.split('.');
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(sid).digest('hex').slice(0, 24);
    if (sig !== expected) return null;
    const sess = sessions.get(sid);
    if (!sess) return null;
    if (Date.now() > sess.expiresAt) {
        sessions.delete(sid);
        return null;
    }
    return { sid, ...sess };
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
    const clientId = liveBotStats?.botId || process.env.DISCORD_CLIENT_ID || '123456789012345678';
    const base = `https://discord.com/oauth2/authorize?client_id=${clientId}&permissions=8&scope=bot%20applications.commands`;
    return guildId ? `${base}&guild_id=${guildId}` : base;
}

// ==========================================
// 📡 POLLING OPTIONNEL VERS BOT_API_URL + SSE
// ==========================================
function broadcastStats() {
    if (!liveBotStats || sseClients.size === 0) return;
    const payload = {
        ...liveBotStats,
        uptimeMs: liveBotStats.startedAt ? Math.max(0, Date.now() - liveBotStats.startedAt) : liveBotStats.uptimeMs
    };
    const frame = `event: stats\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of sseClients) {
        try { res.write(frame); } catch { sseClients.delete(res); }
    }
}

async function pollUpstreamBot() {
    const upstream = (process.env.BOT_API_URL || '').trim().replace(/\/+$/, '');
    if (!upstream) return;
    try {
        const res = await fetch(`${upstream}/api/stats`);
        if (res.ok) {
            liveBotStats = await res.json();
            broadcastStats();
        }
    } catch {}
}

setInterval(() => {
    pollUpstreamBot();
    broadcastStats();
}, 3000).unref();

// ==========================================
// 🌐 HELPERS HTTP
// ==========================================
function setCors(req, res) {
    const origin = req.headers.origin;
    if (origin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Credentials', 'true');
    } else {
        res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Sync-Secret');
}

function sendJson(req, res, code, data) {
    setCors(req, res);
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(data));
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
            try { resolve(JSON.parse(body)); } catch { reject(new Error('Invalid JSON')); }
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

    // 1. HEALTH CHECK RENDER
    if (req.method === 'GET' && pathname === '/api/health') {
        return sendJson(req, res, 200, { ok: true, hasLiveBot: Boolean(liveBotStats), timestamp: Date.now() });
    }

    // 2. RÉCEPTION DES VRAIES STATS EN TEMPS RÉEL DEPUIS LE BOT PTERODACTYL
    if (req.method === 'POST' && pathname === '/api/push-stats') {
        const expectedSecret = (process.env.SYNC_SECRET || '').trim();
        const providedSecret = (req.headers['x-sync-secret'] || '').trim();
        if (expectedSecret && providedSecret !== expectedSecret) {
            return sendJson(req, res, 403, { error: 'INVALID_SYNC_SECRET' });
        }
        try {
            const body = await readJson(req);
            if (body && typeof body.servers === 'number') {
                liveBotStats = { ...body, timestamp: Date.now() };
                if (Array.isArray(body.guildSummaries)) {
                    liveBotGuilds = new Map(body.guildSummaries.map(g => [g.id, g]));
                }
                broadcastStats();
            }
            return sendJson(req, res, 200, { ok: true });
        } catch (err) {
            return sendJson(req, res, 400, { error: err.message });
        }
    }

    // 3. GET STATS LIVE
    if (req.method === 'GET' && pathname === '/api/stats') {
        if (!liveBotStats) {
            return sendJson(req, res, 503, { error: 'WAITING_FOR_BOT_SYNC' });
        }
        return sendJson(req, res, 200, {
            ...liveBotStats,
            uptimeMs: liveBotStats.startedAt ? Math.max(0, Date.now() - liveBotStats.startedAt) : liveBotStats.uptimeMs
        });
    }

    // 4. FLUX SSE TEMPS RÉEL
    if (req.method === 'GET' && pathname === '/api/stream') {
        res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            'Connection': 'keep-alive'
        });
        if (liveBotStats) {
            const payload = {
                ...liveBotStats,
                uptimeMs: liveBotStats.startedAt ? Math.max(0, Date.now() - liveBotStats.startedAt) : liveBotStats.uptimeMs
            };
            res.write(`event: stats\ndata: ${JSON.stringify(payload)}\n\n`);
        } else {
            res.write(`: connected\n\n`);
        }
        sseClients.add(res);
        req.on('close', () => sseClients.delete(res));
        return;
    }

    // 5. COMMANDES (proxy vers BOT_API_URL si dispo)
    if (req.method === 'GET' && pathname === '/api/commands') {
        const upstream = (process.env.BOT_API_URL || '').trim().replace(/\/+$/, '');
        if (upstream) {
            try {
                const r = await fetch(`${upstream}/api/commands`);
                if (r.ok) return sendJson(req, res, 200, await r.json());
            } catch {}
        }
        return sendJson(req, res, 200, { count: 0, commands: [] });
    }

    // 6. DISCORD OAUTH2 LOGIN
    if (req.method === 'GET' && pathname === '/api/auth/discord') {
        const clientId = process.env.DISCORD_CLIENT_ID || liveBotStats?.botId;
        const clientSecret = process.env.DISCORD_CLIENT_SECRET;
        const redirectUri = process.env.DISCORD_REDIRECT_URI || `${baseUrl}/api/auth/callback`;
        const returnTo = url.searchParams.get('returnTo') || `${baseUrl}/`;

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

            res.writeHead(302, {
                'Set-Cookie': `sg_session=${encodeURIComponent(sessionToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`,
                Location: target.toString()
            });
            return res.end();
        } catch (err) {
            return sendJson(req, res, 500, { error: err.message });
        }
    }

    // 8. AUTH ME
    if (req.method === 'GET' && pathname === '/api/auth/me') {
        const sess = getSession(req);
        if (!sess) return sendJson(req, res, 401, { error: 'UNAUTHORIZED' });

        const manageable = (sess.guilds || [])
            .filter(g => g.owner || hasManagePerm(g.permissions))
            .map(g => {
                const live = liveBotGuilds.get(g.id);
                return {
                    id: g.id,
                    name: live?.name || g.name,
                    icon: live?.icon || (g.icon ? `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=128` : null),
                    owner: Boolean(g.owner),
                    botPresent: Boolean(live),
                    memberCount: live?.memberCount || null,
                    securityScore: live?.securityScore ?? null,
                    inviteUrl: getInviteUrl(g.id)
                };
            })
            .sort((a, b) => Number(b.botPresent) - Number(a.botPresent) || a.name.localeCompare(b.name));

        return sendJson(req, res, 200, {
            user: {
                id: sess.user.id,
                username: sess.user.username,
                globalName: sess.user.global_name || sess.user.username,
                avatar: sess.user.avatar
                    ? `https://cdn.discordapp.com/avatars/${sess.user.id}/${sess.user.avatar}.png?size=256`
                    : `https://cdn.discordapp.com/embed/avatars/${Number(BigInt(sess.user.id) % 6n)}.png`,
                bannerColor: sess.user.banner_color || '#ED4245'
            },
            profile: getProfilePrefs(sess.user.id),
            guilds: manageable
        });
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
        const sess = getSession(req);
        if (!sess) return sendJson(req, res, 401, { error: 'UNAUTHORIZED' });
        const body = await readJson(req);
        return sendJson(req, res, 200, { ok: true, profile: saveProfilePrefs(sess.user.id, body) });
    }

    // 11. GESTION SERVEURS (/api/guilds/:id...) — Proxy direct vers BOT_API_URL si configuré
    const guildMatch = pathname.match(/^\/api\/guilds\/(\d{17,20})(?:\/([a-z-]+))?$/);
    if (guildMatch) {
        const sess = getSession(req);
        if (!sess) return sendJson(req, res, 401, { error: 'UNAUTHORIZED' });
        const guildId = guildMatch[1];
        const canManage = (sess.guilds || []).some(g => g.id === guildId && (g.owner || hasManagePerm(g.permissions)));
        if (!canManage) return sendJson(req, res, 403, { error: 'FORBIDDEN' });

        const upstream = (process.env.BOT_API_URL || '').trim().replace(/\/+$/, '');
        if (upstream) {
            try {
                const body = req.method === 'GET' ? undefined : JSON.stringify(await readJson(req));
                const upRes = await fetch(`${upstream}${pathname}`, {
                    method: req.method,
                    headers: {
                        'Content-Type': 'application/json',
                        ...(req.headers.authorization ? { Authorization: req.headers.authorization } : {})
                    },
                    body
                });
                const upData = await upRes.json().catch(() => ({}));
                return sendJson(req, res, upRes.status, upData);
            } catch (err) {
                return sendJson(req, res, 502, { error: 'BOT_API_UNREACHABLE', message: err.message });
            }
        }

        // Sauvegarde locale Render en attente de synchro BOT_API_URL
        const store = readJsonSafe(GUILD_SETTINGS_FILE, {});
        const liveG = liveBotGuilds.get(guildId);
        if (!liveG) return sendJson(req, res, 404, { error: 'BOT_NOT_IN_GUILD', inviteUrl: getInviteUrl(guildId) });

        if (req.method === 'GET') {
            return sendJson(req, res, 200, store[guildId] || liveG.overview || { guild: liveG, config: {}, welcome: {}, tickets: {}, resources: { textChannels: [], voiceChannels: [], categories: [], roles: [] } });
        }
        const body = await readJson(req);
        store[guildId] = { ...(store[guildId] || liveG.overview || {}), lastUpdated: Date.now(), pendingPatch: body };
        writeJsonAtomic(GUILD_SETTINGS_FILE, store);
        return sendJson(req, res, 200, { ok: true, data: store[guildId] });
    }

    // 12. FICHIERS STATIQUES FRONTEND
    let relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    if (relPath.startsWith('data/') || relPath === 'server.js' || relPath === 'package.json') {
        return sendJson(req, res, 404, { error: 'NOT_FOUND' });
    }
    const fullPath = path.normalize(path.join(ROOT_DIR, relPath));
    if (fullPath.startsWith(ROOT_DIR) && fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
        const ext = path.extname(fullPath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
        return fs.createReadStream(fullPath).pipe(res);
    }

    // SPA Fallback -> index.html
    const indexPath = path.join(ROOT_DIR, 'index.html');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return fs.createReadStream(indexPath).pipe(res);
}

const server = http.createServer((req, res) => {
    handleRequest(req, res).catch(err => {
        console.error('HTTP Error:', err);
        if (!res.headersSent) sendJson(req, res, 500, { error: 'INTERNAL_ERROR' });
    });
});

if (require.main === module) {
    server.listen(PORT, '0.0.0.0', () => {
        console.log(`🛡️ ShieldGuard Website & Real-Time Server running on port ${PORT}`);
    });
}

module.exports = { server, handleRequest };
