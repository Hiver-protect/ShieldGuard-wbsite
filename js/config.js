/**
 * @file config.js
 * @description Configuration globale du site ShieldGuard, catalogue des 33 commandes et données démo interactives.
 */

window.SHIELDGUARD_CONFIG = {
    BOT_NAME: 'ShieldGuard',
    VERSION: '10.0.0',
    SUPPORT_URL: 'https://discord.gg/xzFhXQU9WR',
    DEFAULT_INVITE_URL: 'https://discord.gg/xzFhXQU9WR',
    PAYPAL_EMAIL: 'jdp8532@gmail.com',
    PAYPAL_CLIENT_ID: 'BAAZDTQjCuct8y8KB8G8NOMNbBlGYpu2Qk-T8gwAhajcD7jm0bO9ElfXU290CvCsHOQfk0jYHeatRmFul4',
    PAYPAL_CURRENCY: 'USD',
    // ID public de votre application Discord (Portail Développeur Discord -> General Information -> Application ID)
    // Auto-détecté aussi en temps réel dès que le bot est synchronisé avec Render !
    DISCORD_CLIENT_ID: '',
    // URL du backend temps réel (auto-détectée sur Vercel / port Node ; sur Live Server 5500 ou GitHub Pages, pointe sur Vercel ou URL ?api=...)
    RENDER_API_URL: 'https://shield-guard-wbsite.vercel.app',
    API_URL: (() => {
        try {
            const qApi = new URLSearchParams(window.location.search).get('api');
            if (qApi && /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(qApi.trim())) {
                localStorage.setItem('sg_custom_api_url', qApi.trim().replace(/\/+$/, ''));
            } else if (qApi === 'reset') {
                localStorage.removeItem('sg_custom_api_url');
            }
            const savedApi = localStorage.getItem('sg_custom_api_url');
            if (savedApi && /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(savedApi)) return savedApi;
        } catch {}
        const host = window.location.hostname;
        const port = window.location.port;
        if (host.endsWith('github.io') || host.endsWith('pages.dev') || host.endsWith('netlify.app') || port === '5500' || port === '5501' || window.location.protocol === 'file:') {
            return 'https://shield-guard-wbsite.vercel.app';
        }
        return window.location.origin;
    })(),
    // Flux public des stats temps réel publiées par le bot (branche live-data)
    LIVE_STATS_JSON_URL: 'https://raw.githubusercontent.com/Hiver-protect/ShieldGuard-wbsite/live-data/live-stats.json',
    // Flux public temps réel des dernières mises à jour du bot
    BOT_COMMITS_API_URL: 'https://api.github.com/repos/Hiver-protect/LvProtect/commits?per_page=4',

    ACCENT_PRESETS: [
        { name: 'Crimson', hex: '#ED4245', rgb: '237, 66, 69' },
        { name: 'Blurple', hex: '#5865F2', rgb: '88, 101, 242' },
        { name: 'Emerald', hex: '#2ECC71', rgb: '46, 204, 113' },
        { name: 'Amber', hex: '#F39C12', rgb: '243, 156, 18' },
        { name: 'Violet', hex: '#9B59B6', rgb: '155, 89, 182' },
        { name: 'Cyan', hex: '#00BCD4', rgb: '0, 188, 212' }
    ],

    COMMANDS_CATALOG: [
        { name: 'security', cat: 'security', fr: 'Audit sécurité /100 en 8 piliers, Full Shield 100% et statut global', en: '8-pillar /100 security audit, 1-click Full Shield & status', subs: ['audit', 'shield', 'status'] },
        { name: 'protect', cat: 'security', fr: 'Protection anti-suppression salons, catégories, rôles & rollback permissions', en: 'Anti-delete channels, categories, roles & permission rollback', subs: ['server', 'channel', 'category', 'whitelist', 'status'] },
        { name: 'quarantine', cat: 'security', fr: 'Isolement de membres suspects avec sauvegarde/restauration automatique des rôles', en: 'Isolate suspicious members with automatic role backup & restore', subs: ['setup', 'add', 'release', 'list'] },
        { name: 'automod', cat: 'security', fr: 'Mots interdits, âge minimum de compte et exemptions salons/rôles', en: 'Badwords filter, minimum account age & channel/role bypasses', subs: ['badword', 'bypass-channel', 'bypass-role', 'min-age', 'status'] },
        { name: 'honeypot', cat: 'security', fr: 'Salon piège anti-selfbots et raiders avec bannissement instantané', en: 'Instant anti-selfbot & raider trap channel', subs: ['auto-setup', 'set', 'status', 'disable'] },
        { name: 'antialt', cat: 'security', fr: 'Détection Double Compte & Ban Evasion (score /100, scan serveur, quarantaine auto)', en: 'Alt Account & Ban Evasion Detection (/100 risk score, server scan, auto quarantine)', subs: ['config', 'check', 'scan', 'whitelist'] },
        { name: 'panic', cat: 'security', fr: 'Mode Urgence Raid : verrouille tout le serveur en 1 clic et coupe les raids', en: 'Emergency Raid Lockdown: lock the entire server in 1 click', subs: [] },
        { name: 'scan', cat: 'security', fr: 'Scan sécurité profond des permissions dangereuses @everyone et rôles Admin', en: 'Deep security scan of dangerous @everyone permissions & admin roles', subs: [] },
        { name: 'nuke', cat: 'mod', fr: 'Clone et recrée instantanément un salon propre pour effacer un raid', en: 'Clone and recreate a clean channel instantly to wipe a raid', subs: [] },
        { name: 'lock', cat: 'mod', fr: 'Verrouille un salon textuel contre l\'écriture des membres', en: 'Lock a text channel against member messages', subs: [] },
        { name: 'unlock', cat: 'mod', fr: 'Déverrouille un salon textuel précédemment bloqué', en: 'Unlock a previously locked text channel', subs: [] },
        { name: 'slowmode', cat: 'mod', fr: 'Définit le mode lent (slowmode) sur un salon en secondes', en: 'Set channel slowmode delay in seconds', subs: [] },
        { name: 'clear', cat: 'mod', fr: 'Supprime en masse jusqu\'à 100 messages récents dans un salon', en: 'Bulk delete up to 100 recent messages in a channel', subs: [] },
        { name: 'music', cat: 'voice', fr: 'Studio Musique HD 48kHz, 15 playlists, 10 radios live 24/7 & panneau interactif', en: '48kHz HD Music Studio, 15 playlists, 10 live 24/7 radios & interactive panel', subs: ['play', 'pause', 'skip', 'stop', 'queue', 'volume', 'panel', '247'] },
        { name: 'afk', cat: 'community', fr: 'Définit votre statut AFK avec réponse automatique aux mentions', en: 'Set your AFK status with automatic mention replies', subs: [] },
        { name: 'remind', cat: 'community', fr: 'Programme un rappel personnel livré en temps réel sur Discord', en: 'Schedule a personal reminder delivered live on Discord', subs: [] },
        { name: 'backup', cat: 'security', fr: 'Sauvegardes complètes du serveur avec autocomplétion et restauration sécurisée', en: 'Full server snapshots with autocomplete & safe restore', subs: ['create', 'list', 'info', 'load', 'delete'] },
        { name: 'ticket', cat: 'tickets', fr: 'Système Tickets Pro : auto-setup, studio custom live, catégories et transcriptions', en: 'Pro Ticketing: auto-setup, live custom studio, categories & transcripts', subs: ['auto-setup', 'setup', 'custom', 'panel', 'category-add', 'category-remove', 'category-list', 'category-reset', 'stats', 'add', 'remove', 'rename', 'close'] },
        { name: 'voice', cat: 'voice', fr: 'Vocaux privés automatiques (Join-to-Create) + panneau permanent 10 boutons', en: 'Auto Join-to-Create private voice rooms + 10-button control hub', subs: ['setup', 'set', 'panel', 'status', 'disable'] },
        { name: 'logs', cat: 'voice', fr: 'Logs avancés en 6 catégories dédiées (Messages, Membres, Vocal, Mod, Serveur, Sécurité)', en: '6-category advanced audit logs (Messages, Members, Voice, Mod, Server, Security)', subs: ['auto-setup', 'set', 'toggle', 'status'] },
        { name: 'invites', cat: 'voice', fr: 'Suivi des invitations temps réel (Valides/Partis/Alts) et Top 10', en: 'Real-time invite tracker (Regular/Left/Fake) & Top 10 leaderboard', subs: ['check', 'leaderboard', 'reset'] },
        { name: 'stats', cat: 'voice', fr: 'Compteurs vocaux auto-actualisés en haut du serveur (Membres, Humains, Boosts)', en: 'Auto-updating server voice stat counters', subs: ['setup', 'refresh', 'disable'] },
        { name: 'userinfo', cat: 'voice', fr: 'Fiche complète du membre : compte, rôles, niveau, boosts et invitations', en: 'Full member card: account, roles, level, boosts and invites', subs: [] },
        { name: 'serverinfo', cat: 'voice', fr: 'Fiche complète du serveur avec score sécurité, boosts et salons', en: 'Complete server overview with security score, boosts & channels', subs: [] },
        { name: 'level', cat: 'community', fr: 'Niveaux XP, 10 styles de cartes de rang HD, XP vocal, Top 10 et rôles récompenses', en: 'XP levels, 10 HD rank card styles, voice XP, Top 10 & role rewards', subs: ['rank', 'style', 'leaderboard', 'reward', 'channel', 'toggle', 'voice-xp', 'afk-voice', 'reset'] },
        { name: 'starboard', cat: 'community', fr: 'Hall of Fame automatique des meilleurs messages étoilés ⭐', en: 'Automatic ⭐ Hall of Fame for top community messages', subs: ['setup', 'status', 'disable'] },
        { name: 'suggest', cat: 'community', fr: 'Boîte à suggestions avec votes en direct, fil auto et réponses staff', en: 'Live voting suggestions with auto threads & staff review', subs: ['setup', 'send', 'approve', 'reject'] },
        { name: 'autoresponder', cat: 'community', fr: 'Réponses automatiques personnalisées par mots-clés avec variables dynamiques', en: 'Custom keyword auto-responses with dynamic variables', subs: ['add', 'remove', 'list', 'clear'] },
        { name: 'birthday', cat: 'community', fr: 'Célébrations automatiques annuelles des anniversaires du serveur', en: 'Automatic annual server birthday celebrations', subs: ['set', 'remove', 'upcoming', 'channel'] },
        { name: 'giveaway', cat: 'community', fr: 'Giveaways persistants avec compte à rebours, rôle requis et reroll', en: 'Persistent giveaways with countdown, required role & reroll', subs: ['start', 'end', 'reroll', 'list'] },
        { name: 'poll', cat: 'community', fr: 'Sondages interactifs en direct avec barres de pourcentage temps réel', en: 'Interactive live polls with real-time percentage bars', subs: ['create', 'end'] },
        { name: 'fun', cat: 'community', fr: 'Mini-jeux communautaires : 8ball, pile/face, multi-dés, PFC, évaluateur', en: 'Community mini-games: 8ball, coinflip, dice roll, RPS, meter', subs: ['8ball', 'coinflip', 'roll', 'rps', 'rate'] },
        { name: 'rolepanel', cat: 'community', fr: 'Panneaux de rôles auto-attribuables par boutons sécurisés', en: 'Secure self-assignable button role panels', subs: ['create'] },
        { name: 'announce', cat: 'community', fr: 'Créateur d\'annonces stylisées avec embed, couleur et mention optionnelle', en: 'Styled announcement builder with custom embed & optional ping', subs: [] },
        { name: 'economy', cat: 'community', fr: 'Économie serveur complète : portefeuille, daily, travail, classement & virements', en: 'Full server economy: balance, daily, work, leaderboard & transfers', subs: ['balance', 'daily', 'work', 'pay', 'leaderboard'] },
        { name: 'shop', cat: 'community', fr: 'Boutique de rôles et articles achetables en ShieldCoins', en: 'Role & item shop purchasable with ShieldCoins', subs: ['list', 'buy', 'add', 'remove'] },
        { name: 'setup', cat: 'config', fr: 'Assistant complet de configuration rapide du serveur en quelques clics', en: 'Complete quick server setup wizard in a few clicks', subs: [] },
        { name: 'panic', cat: 'security', fr: 'Bouton rouge d\'urgence Anti-Raid : Shield 100 % + verrouillage total des salons', en: 'Anti-Raid Emergency button: 100% shields + full text channel lockdown', subs: [] },
        { name: 'antiraid', cat: 'security', fr: 'Contrôle rapide Anti-Raid & Anti-Nuke (statut, mode MAX 100 %, seuil)', en: 'Quick Anti-Raid & Anti-Nuke control (status, MAX 100%, threshold)', subs: ['status', 'max', 'threshold'] },
        { name: 'scan', cat: 'security', fr: 'Scanner complet des vulnérabilités (rôles admin, @everyone, hiérarchie bot)', en: 'Full server vulnerability scanner (admin roles, @everyone perms, hierarchy)', subs: [] },
        { name: 'remind', cat: 'community', fr: 'Rappels personnels persistants livrés automatiquement', en: 'Persistent personal reminders delivered automatically', subs: ['set', 'list', 'cancel'] },
        { name: 'afk', cat: 'community', fr: 'Statut AFK intelligent avec alerte automatique lors des mentions', en: 'Smart AFK status with automatic mention notifications', subs: [] },
        { name: 'utility', cat: 'community', fr: 'Boîte à outils : ping, avatar, bannière, snipe et lien d\'invitation', en: 'Utility toolkit: ping, avatar, banner, snipe & invite link', subs: ['ping', 'avatar', 'banner', 'snipe', 'invite'] },
        { name: 'moderation', cat: 'mod', fr: 'Suite complète de 16 outils : ban, kick, mute, warn, purge, lock, lockdown, whois...', en: 'Complete 16-tool moderation suite: ban, kick, mute, warn, purge, lock, lockdown...', subs: ['ban', 'unban', 'kick', 'mute', 'unmute', 'warn', 'warns', 'clearwarns', 'purge', 'lock', 'unlock-channel', 'lockdown', 'unlock', 'slowmode', 'renew', 'whois'] },
        { name: 'clear', cat: 'mod', fr: 'Suppression rapide de 1 à 100 messages (avec filtre membre optionnel)', en: 'Fast bulk delete of 1 to 100 messages (with optional user filter)', subs: [] },
        { name: 'nuke', cat: 'mod', fr: 'Réinitialise complètement un salon (clone + supprime) pour nettoyer un raid en 1 clic', en: 'Completely reset a channel (clone + delete) to wipe a raid in 1 click', subs: [] },
        { name: 'slowmode', cat: 'mod', fr: 'Régler rapidement le mode lent (slowmode) d\'un salon (0s à 6h)', en: 'Quickly set channel slowmode (0s to 6h)', subs: [] },
        { name: 'music', cat: 'voice', fr: 'Lecteur Musique HD 48kHz 100% complet, 15 Playlists (300 hits), DSP EQ & Radios 24/7', en: 'Full-track 48kHz HD Music Player, 15 Playlists (300 hits), DSP EQ & 24/7 Radios', subs: ['play', 'playlist', 'nowplaying', 'volume', 'shuffle', 'loop', 'filter', 'pause', 'resume', 'skip', 'stop', 'queue', '247', 'leave'] },
        { name: 'avatar', cat: 'community', fr: 'Afficher l\'avatar HD d\'un membre avec liens PNG/JPG/WEBP', en: 'Display a member\'s HD avatar with PNG/JPG/WEBP links', subs: [] },
        { name: 'banner', cat: 'community', fr: 'Afficher la bannière de profil HD d\'un membre', en: 'Display a member\'s HD profile banner', subs: [] },
        { name: 'ping', cat: 'config', fr: 'Afficher la latence WebSocket, l\'uptime et la RAM en direct', en: 'Show live WebSocket latency, uptime and RAM', subs: [] },
        { name: 'lock', cat: 'mod', fr: 'Verrouiller immédiatement le salon actuel pour @everyone', en: 'Immediately lock the current channel for @everyone', subs: [] },
        { name: 'unlock', cat: 'mod', fr: 'Déverrouiller immédiatement le salon actuel pour @everyone', en: 'Immediately unlock the current channel for @everyone', subs: [] },
        { name: 'nick', cat: 'mod', fr: 'Changer ou réinitialiser rapidement le pseudo d\'un membre', en: 'Quickly change or reset a member\'s nickname', subs: [] },
        { name: 'roleinfo', cat: 'community', fr: 'Fiche complète d\'un rôle (couleur, membres, position, statut sécurité)', en: 'Complete role info card (color, members, position, security)', subs: [] },
        { name: 'channelinfo', cat: 'community', fr: 'Fiche complète d\'un salon (ID, catégorie, slowmode, NSFW, création)', en: 'Complete channel info card (ID, category, slowmode, NSFW)', subs: [] },
        { name: 'addrole', cat: 'mod', fr: 'Attribuer rapidement un rôle à un membre (sécurité hiérarchique)', en: 'Quickly assign a role with hierarchy checks', subs: [] },
        { name: 'removerole', cat: 'mod', fr: 'Retirer un rôle à un membre en toute sécurité', en: 'Safely remove a role from a member', subs: [] },
        { name: 'autoroles', cat: 'config', fr: 'Attribution automatique de rôles à l\'arrivée des membres et des bots', en: 'Automatic role assignment on member and bot join', subs: ['add', 'remove', 'list', 'clear'] },
        { name: 'setting', cat: 'config', fr: 'Panneau de configuration interactif multi-onglets directement sur Discord', en: 'Interactive multi-tab configuration dashboard directly in Discord', subs: [] },
        { name: 'dashboard', cat: 'config', fr: 'Ouvrir le panel web temps réel synchronisé bidirectionnellement avec ce serveur', en: 'Open the real-time bidirectionally synced web dashboard for this server', subs: [] },
        { name: 'premium', cat: 'config', fr: 'Centre de contrôle Premium / VIP Elite : slots serveurs, Auto-Mod IA, Scanner VIP & Branding', en: 'Premium & VIP Elite Control Center: server slots, AI Mod, VIP Scan & Branding', subs: ['status', 'servers', 'aimod', 'scan', 'branding', 'backup', 'activate', 'recap', 'generate', 'grant', 'revoke'] },
        { name: 'language', cat: 'config', fr: 'Basculer le serveur entre Français et Anglais instantanément', en: 'Switch server language between French and English instantly', subs: [] },
        { name: 'help', cat: 'config', fr: 'Centre d\'aide interactif bilingue par catégories', en: 'Interactive bilingual command center by category', subs: [] }
    ]
};

