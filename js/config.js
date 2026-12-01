/**
 * @file config.js
 * @description Configuration globale du site ShieldGuard, catalogue des 33 commandes et données démo interactives.
 */

window.SHIELDGUARD_CONFIG = {
    BOT_NAME: 'ShieldGuard',
    VERSION: '6.0.0',
    SUPPORT_URL: 'https://discord.gg/xzFhXQU9WR',
    DEFAULT_INVITE_URL: 'https://discord.com/oauth2/authorize?client_id=123456789012345678&permissions=8&scope=bot%20applications.commands',
    // Si hébergé sur le même serveur que le bot, utilise automatiquement l'origine courante ; sinon surchargeable via localStorage
    DEFAULT_API_URL: (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
        ? window.location.origin
        : '',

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
        { name: 'backup', cat: 'security', fr: 'Sauvegardes complètes du serveur avec autocomplétion et restauration sécurisée', en: 'Full server snapshots with autocomplete & safe restore', subs: ['create', 'list', 'info', 'load', 'delete'] },
        { name: 'ticket', cat: 'tickets', fr: 'Système Tickets Pro : auto-setup, studio custom live, catégories et transcriptions', en: 'Pro Ticketing: auto-setup, live custom studio, categories & transcripts', subs: ['auto-setup', 'setup', 'custom', 'panel', 'category-add', 'category-remove', 'category-list', 'category-reset', 'stats', 'add', 'remove', 'rename', 'close'] },
        { name: 'voice', cat: 'voice', fr: 'Vocaux privés automatiques (Join-to-Create) + panneau permanent 10 boutons', en: 'Auto Join-to-Create private voice rooms + 10-button control hub', subs: ['setup', 'set', 'panel', 'status', 'disable'] },
        { name: 'logs', cat: 'voice', fr: 'Logs avancés en 6 catégories dédiées (Messages, Membres, Vocal, Mod, Serveur, Sécurité)', en: '6-category advanced audit logs (Messages, Members, Voice, Mod, Server, Security)', subs: ['auto-setup', 'set', 'toggle', 'status'] },
        { name: 'invites', cat: 'voice', fr: 'Suivi des invitations temps réel (Valides/Partis/Alts) et Top 10', en: 'Real-time invite tracker (Regular/Left/Fake) & Top 10 leaderboard', subs: ['check', 'leaderboard', 'reset'] },
        { name: 'stats', cat: 'voice', fr: 'Compteurs vocaux auto-actualisés en haut du serveur (Membres, Humains, Boosts)', en: 'Auto-updating server voice stat counters', subs: ['setup', 'refresh', 'disable'] },
        { name: 'serverinfo', cat: 'voice', fr: 'Fiche complète du serveur avec score sécurité, boosts et salons', en: 'Complete server overview with security score, boosts & channels', subs: [] },
        { name: 'level', cat: 'community', fr: 'Niveaux XP, cartes de rang stylisées, Top 10 et rôles récompenses auto', en: 'XP levels, styled rank cards, Top 10 & automatic role rewards', subs: ['rank', 'leaderboard', 'reward', 'channel', 'toggle', 'reset'] },
        { name: 'starboard', cat: 'community', fr: 'Hall of Fame automatique des meilleurs messages étoilés ⭐', en: 'Automatic ⭐ Hall of Fame for top community messages', subs: ['setup', 'status', 'disable'] },
        { name: 'suggest', cat: 'community', fr: 'Boîte à suggestions avec votes en direct, fil auto et réponses staff', en: 'Live voting suggestions with auto threads & staff review', subs: ['setup', 'send', 'approve', 'reject'] },
        { name: 'autoresponder', cat: 'community', fr: 'Réponses automatiques personnalisées par mots-clés avec variables dynamiques', en: 'Custom keyword auto-responses with dynamic variables', subs: ['add', 'remove', 'list', 'clear'] },
        { name: 'birthday', cat: 'community', fr: 'Célébrations automatiques annuelles des anniversaires du serveur', en: 'Automatic annual server birthday celebrations', subs: ['set', 'remove', 'upcoming', 'channel'] },
        { name: 'giveaway', cat: 'community', fr: 'Giveaways persistants avec compte à rebours, rôle requis et reroll', en: 'Persistent giveaways with countdown, required role & reroll', subs: ['start', 'end', 'reroll', 'list'] },
        { name: 'poll', cat: 'community', fr: 'Sondages interactifs en direct avec barres de pourcentage temps réel', en: 'Interactive live polls with real-time percentage bars', subs: ['create', 'end'] },
        { name: 'fun', cat: 'community', fr: 'Mini-jeux communautaires : 8ball, pile/face, multi-dés, PFC, évaluateur', en: 'Community mini-games: 8ball, coinflip, dice roll, RPS, meter', subs: ['8ball', 'coinflip', 'roll', 'rps', 'rate'] },
        { name: 'rolepanel', cat: 'community', fr: 'Panneaux de rôles auto-attribuables par boutons sécurisés', en: 'Secure self-assignable button role panels', subs: ['create'] },
        { name: 'announce', cat: 'community', fr: 'Créateur d\'annonces stylisées avec embed, couleur et mention optionnelle', en: 'Styled announcement builder with custom embed & optional ping', subs: [] },
        { name: 'remind', cat: 'community', fr: 'Rappels personnels persistants livrés automatiquement', en: 'Persistent personal reminders delivered automatically', subs: ['set', 'list', 'cancel'] },
        { name: 'afk', cat: 'community', fr: 'Statut AFK intelligent avec alerte automatique lors des mentions', en: 'Smart AFK status with automatic mention notifications', subs: [] },
        { name: 'utility', cat: 'community', fr: 'Boîte à outils : ping, avatar, bannière, snipe et lien d\'invitation', en: 'Utility toolkit: ping, avatar, banner, snipe & invite link', subs: ['ping', 'avatar', 'banner', 'snipe', 'invite'] },
        { name: 'moderation', cat: 'mod', fr: 'Suite complète de 16 outils : ban, kick, mute, warn, purge, lock, lockdown, whois...', en: 'Complete 16-tool moderation suite: ban, kick, mute, warn, purge, lock, lockdown...', subs: ['ban', 'unban', 'kick', 'mute', 'unmute', 'warn', 'warns', 'clearwarns', 'purge', 'lock', 'unlock-channel', 'lockdown', 'unlock', 'slowmode', 'renew', 'whois'] },
        { name: 'addrole', cat: 'mod', fr: 'Attribuer rapidement un rôle à un membre (sécurité hiérarchique)', en: 'Quickly assign a role with hierarchy checks', subs: [] },
        { name: 'removerole', cat: 'mod', fr: 'Retirer un rôle à un membre en toute sécurité', en: 'Safely remove a role from a member', subs: [] },
        { name: 'autoroles', cat: 'config', fr: 'Attribution automatique de rôles à l\'arrivée des membres et des bots', en: 'Automatic role assignment on member and bot join', subs: ['add', 'remove', 'list', 'clear'] },
        { name: 'setting', cat: 'config', fr: 'Panneau de configuration interactif multi-onglets directement sur Discord', en: 'Interactive multi-tab configuration dashboard directly in Discord', subs: [] },
        { name: 'language', cat: 'config', fr: 'Basculer le serveur entre Français et Anglais instantanément', en: 'Switch server language between French and English instantly', subs: [] },
        { name: 'changelog', cat: 'config', fr: 'Consulter les dernières mises à jour de ShieldGuard', en: 'View latest ShieldGuard releases and updates', subs: [] },
        { name: 'help', cat: 'config', fr: 'Centre d\'aide interactif bilingue par catégories', en: 'Interactive bilingual command center by category', subs: [] }
    ],

    createDemoData(username = 'Admin') {
        const cleanName = (username || 'Admin').trim().slice(0, 24) || 'Admin';
        const userId = '104829384719283746';
        return {
            user: {
                id: userId,
                username: cleanName.toLowerCase().replace(/\s+/g, '_'),
                globalName: cleanName,
                avatar: `https://api.dicebear.com/9.x/identicon/svg?seed=${encodeURIComponent(cleanName)}`,
                bannerColor: '#ED4245'
            },
            profile: {
                lang: 'fr',
                accent: '#ED4245',
                compact: false,
                bio: 'Administrateur Discord protégé par ShieldGuard v6.0',
                pinnedGuilds: ['901000000000000001']
            },
            guilds: [
                { id: '901000000000000001', name: `${cleanName}'s Community HQ`, icon: null, owner: true, botPresent: true, memberCount: 1420, securityScore: 85 },
                { id: '901000000000000002', name: 'Gaming Squad FR', icon: null, owner: true, botPresent: true, memberCount: 486, securityScore: 60 },
                { id: '901000000000000003', name: 'Projet Dev & Design', icon: null, owner: false, botPresent: false, memberCount: 192, securityScore: null }
            ],
            guildDetails: {
                '901000000000000001': {
                    guild: { id: '901000000000000001', name: `${cleanName}'s Community HQ`, icon: null, memberCount: 1420, boostCount: 14, boostTier: 3, channelCount: 42, roleCount: 28, ownerId: userId },
                    lockdownActive: false,
                    config: {
                        lang: 'fr', timezone: 'Europe/Paris', nightMode: 'auto',
                        antiRaid: true, raidThreshold: 4, antiNuke: true, antiBot: true,
                        antiLink: true, antiSpam: true, antiMention: true, protectServer: true,
                        warnTiers: 'strict', honeypotChannel: 'ch_honey', logChannel: 'ch_logs_sec',
                        advancedLogs: { messages: 'ch_logs_msg', members: 'ch_logs_mem', voice: 'ch_logs_vc', moderation: 'ch_logs_mod', server: 'ch_logs_srv', security: 'ch_logs_sec' },
                        tempVoiceHub: 'vc_hub', tempVoiceCategory: 'cat_vc', tempVoicePanelChannel: 'ch_vc_panel',
                        autoroles: { members: ['r_mem'], bots: ['r_bot'] },
                        badWords: ['free-nitro', 'scam-link', 'phishing'],
                        minAccountAgeDays: 3, automodBypassChannels: [], automodBypassRoles: ['r_staff'],
                        levelsEnabled: true, levelChannel: 'ch_levels', starboardChannel: 'ch_star', starboardThreshold: 3, birthdayChannel: 'ch_bday', suggestChannel: 'ch_sug'
                    },
                    welcome: {
                        enabled: true, channelId: 'ch_welcome',
                        message: '👋 **Bienvenue {user} sur {server} !**\nTu es notre **{count}e** membre protégé par ShieldGuard.',
                        color: '#ED4245', image: '',
                        leaveEnabled: true, leaveChannelId: 'ch_leave',
                        leaveMessage: '👋 **{tag}** a quitté **{server}**. Bonne continuation !', leaveColor: '#E74C3C'
                    },
                    tickets: {
                        categoryId: 'cat_tickets', supportRoleId: 'r_support', logChannelId: 'ch_logs_tickets',
                        panelChannelId: 'ch_tickets_panel', panelStyle: 'menu',
                        panelTitle: '🎫 Centre de Support & Assistance',
                        panelDescription: 'Bienvenue sur le support officiel de **{server}**.\nSélectionnez une catégorie ci-dessous pour ouvrir un ticket privé avec {support}.',
                        panelColor: '#ED4245', panelBanner: '', panelThumbnail: 'auto',
                        panelFooter: 'ShieldGuard Tickets • Support 24/7',
                        welcomeMessage: '👋 Bonjour {user}, bienvenue dans votre ticket **#{number}** ({category}) !',
                        maxTicketsPerUser: 2, ticketCounter: 148,
                        categories: [
                            { id: 'support', label: 'Support Général', description: 'Questions, aide technique & assistance', emoji: '🛠️', prefix: 'support', color: '#5865F2', buttonStyle: 'Primary', roleId: 'r_support' },
                            { id: 'report', label: 'Signalement / Plainte', description: 'Signaler un membre, arnaque ou raid', emoji: '🚨', prefix: 'report', color: '#ED4245', buttonStyle: 'Danger', roleId: 'r_staff' },
                            { id: 'partner', label: 'Partenariat & VIP', description: 'Collaborations, partenariats & boutique', emoji: '🤝', prefix: 'partner', color: '#2ECC71', buttonStyle: 'Success', roleId: null },
                            { id: 'other', label: 'Autre Demande', description: 'Toute autre demande privée', emoji: '💬', prefix: 'ticket', color: '#F39C12', buttonStyle: 'Secondary', roleId: null }
                        ]
                    },
                    autoResponder: [
                        { trigger: 'ip', response: '🌐 Rejoins notre serveur sur **play.shieldguard.gg** !', mode: 'exact' },
                        { trigger: 'support', response: '🎫 Besoin d\'aide {user} ? Ouvre un ticket dans <#ch_tickets_panel> !', mode: 'contains' }
                    ],
                    quarantine: [],
                    backups: [
                        { id: 'bkp-a8f31c', name: 'Sauvegarde Quotidienne', createdAt: Date.now() - 3600000 * 6, channels: 42, roles: 28 },
                        { id: 'bkp-9d4e20', name: 'Avant Event Noel', createdAt: Date.now() - 86400000 * 2, channels: 40, roles: 26 }
                    ],
                    topInvites: [
                        { userId: '111', tag: 'Alex#0001', regular: 28, left: 2, fake: 0, total: 26 },
                        { userId: '222', tag: 'Maya#0404', regular: 19, left: 1, fake: 0, total: 18 }
                    ],
                    topLevels: [
                        { userId: '111', level: 24, xp: 14200 },
                        { userId: '222', level: 19, xp: 9850 }
                    ],
                    resources: {
                        textChannels: [
                            { id: 'ch_welcome', name: '👋・bienvenue' }, { id: 'ch_leave', name: '🚪・departs' },
                            { id: 'ch_tickets_panel', name: '📩・ouvrir-un-ticket' }, { id: 'ch_logs_tickets', name: '📜・logs-tickets' },
                            { id: 'ch_honey', name: '🍯・honeypot-trap' }, { id: 'ch_vc_panel', name: '🎛️・interface-vocale' },
                            { id: 'ch_logs_msg', name: '💬・logs-messages' }, { id: 'ch_logs_mem', name: '👥・logs-membres' },
                            { id: 'ch_logs_vc', name: '🔊・logs-vocal' }, { id: 'ch_logs_mod', name: '⚖️・logs-moderation' },
                            { id: 'ch_logs_srv', name: '🏰・logs-serveur' }, { id: 'ch_logs_sec', name: '🛡️・logs-securite' },
                            { id: 'ch_levels', name: '🏆・niveaux' }, { id: 'ch_star', name: '⭐・starboard' },
                            { id: 'ch_bday', name: '🎂・anniversaires' }, { id: 'ch_sug', name: '💡・suggestions' }
                        ],
                        voiceChannels: [{ id: 'vc_hub', name: '➕・Créer un Vocal' }, { id: 'vc_lounge', name: '🔊・Salon Principal' }],
                        categories: [{ id: 'cat_tickets', name: '🎫・SUPPORT & TICKETS' }, { id: 'cat_vc', name: '🔊・VOCAUX PRIVÉS' }],
                        roles: [
                            { id: 'r_staff', name: '⚔️ Staff', color: '#ED4245' },
                            { id: 'r_support', name: '🛡️ Support', color: '#5865F2' },
                            { id: 'r_mem', name: '👤 Membre', color: '#2ECC71' },
                            { id: 'r_bot', name: '🤖 Bots', color: '#95A5A6' }
                        ]
                    }
                },
                '901000000000000002': {
                    guild: { id: '901000000000000002', name: 'Gaming Squad FR', icon: null, memberCount: 486, boostCount: 5, boostTier: 1, channelCount: 19, roleCount: 12, ownerId: userId },
                    lockdownActive: false,
                    config: {
                        lang: 'fr', timezone: 'Europe/Paris', nightMode: false,
                        antiRaid: true, raidThreshold: 6, antiNuke: true, antiBot: true,
                        antiLink: false, antiSpam: true, antiMention: false, protectServer: false,
                        warnTiers: 'normal', honeypotChannel: null, logChannel: 'ch2_logs',
                        advancedLogs: {}, tempVoiceHub: 'vc2_hub', tempVoiceCategory: 'cat2_vc', tempVoicePanelChannel: null,
                        autoroles: { members: ['r2_mem'], bots: [] },
                        badWords: [], minAccountAgeDays: 0, automodBypassChannels: [], automodBypassRoles: [],
                        levelsEnabled: true, levelChannel: null, starboardChannel: null, starboardThreshold: 3, birthdayChannel: null, suggestChannel: null
                    },
                    welcome: { enabled: true, channelId: 'ch2_gen', message: '👋 Bienvenue {user} dans la squad !', color: '#5865F2', image: '', leaveEnabled: false, leaveChannelId: null, leaveMessage: '', leaveColor: '#E74C3C' },
                    tickets: {
                        categoryId: 'cat2_t', supportRoleId: 'r2_mod', logChannelId: 'ch2_logs',
                        panelChannelId: 'ch2_gen', panelStyle: 'buttons',
                        panelTitle: '🎮 Support Gaming Squad',
                        panelDescription: 'Cliquez sur un bouton pour contacter un modérateur.',
                        panelColor: '#5865F2', panelBanner: '', panelThumbnail: 'auto',
                        panelFooter: 'Gaming Squad • ShieldGuard Tickets',
                        welcomeMessage: 'Salut {user}, comment peut-on t\'aider ?',
                        maxTicketsPerUser: 1, ticketCounter: 27,
                        categories: [
                            { id: 'support', label: 'Aide Joueur', description: 'Support tournois & vocal', emoji: '🎮', prefix: 'aide', color: '#5865F2', buttonStyle: 'Primary', roleId: 'r2_mod' },
                            { id: 'report', label: 'Signaler un Tricheur', description: 'Plainte anti-cheat', emoji: '🚨', prefix: 'report', color: '#ED4245', buttonStyle: 'Danger', roleId: 'r2_mod' }
                        ]
                    },
                    autoResponder: [],
                    quarantine: [],
                    backups: [],
                    topInvites: [],
                    topLevels: [],
                    resources: {
                        textChannels: [{ id: 'ch2_gen', name: '💬・general' }, { id: 'ch2_logs', name: '📜・logs' }],
                        voiceChannels: [{ id: 'vc2_hub', name: '➕・Créer un Vocal' }],
                        categories: [{ id: 'cat2_t', name: '🎫・Tickets' }, { id: 'cat2_vc', name: '🔊・Vocaux' }],
                        roles: [{ id: 'r2_mod', name: '🛡️ Modérateur', color: '#5865F2' }, { id: 'r2_mem', name: '🎮 Joueur', color: '#2ECC71' }]
                    }
                }
            }
        };
    }
};
