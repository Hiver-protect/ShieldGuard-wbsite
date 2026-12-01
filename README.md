# 🛡️ ShieldGuard v6.0 — Site Web Officiel & Dashboard Temps Réel

Interface web officielle et panneau de gestion en temps réel pour le bot Discord **ShieldGuard**.

## ✨ Fonctionnalités

- **⚡ Télémétrie Temps Réel (SSE)** : Serveurs, membres protégés, latence WebSocket, RAM, uptime et statut en direct.
- **👤 Profil Utilisateur Personnel (Discord OAuth2)** : Chaque utilisateur se connecte avec son compte Discord, personnalise son profil (langue FR/EN, couleur d'accent, bio, mode compact, serveurs épinglés) et retrouve uniquement **ses propres serveurs administrables**.
- **🎛️ Panel Complet de Gestion par Serveur** :
  - **📊 Vue d'Ensemble & Audit Sécurité (/100)** : jauge en direct, Full Shield 100% en 1 clic, Lockdown, création de Backups.
  - **🛡️ Sécurité & ServerGuard** : Anti-Raid, Anti-Nuke, Anti-Bot, Anti-Lien, Anti-Spam, Anti-Mention, Honeypot, Mode Nuit, Fuseau horaire & Langue.
  - **🤖 Auto-Modération** : mots interdits, âge minimum de compte, salons & rôles exemptés.
  - **🎫 Studio Tickets Pro Live** : personnalisation complète + **aperçu Discord en temps réel** (Menu Déroulant / Boutons, couleurs, bannière, catégories personnalisées) + synchronisation en direct sur Discord !
  - **🔊 Vocaux Privés & 📜 Logs 6 Flux** : configuration du Hub TempVoice et des 6 salons de logs.
  - **👋 Bienvenue, Départs & Auto-Rôles** : éditeur avec aperçu Discord live et rôles automatiques.
  - **🏆 Communauté** : Niveaux XP, Starboard, Anniversaires, éditeur CRUD Auto-Responder, Quarantaine & Backups.
- **🧪 Mode Sandbox Interactif intégré** : permet de tester l'intégralité du profil et du dashboard immédiatement sans configuration.

## 🚀 Connexion au Bot ShieldGuard en Temps Réel

1. Dans le fichier `.env` de votre bot ShieldGuard (`LvProtect`), configurez :
   ```env
   WEB_ENABLED=true
   WEB_PORT=3000
   WEB_URL=https://hiver-protect.github.io/ShieldGuard-wbsite/
   DISCORD_CLIENT_ID=votre_client_id
   DISCORD_CLIENT_SECRET=votre_client_secret
   DISCORD_REDIRECT_URI=https://votre-api-bot/api/auth/callback
   ```
2. Ajoutez `DISCORD_REDIRECT_URI` dans **Discord Developer Portal → OAuth2 → Redirects**.
3. Sur le site web, cliquez sur **Se connecter**, renseignez l'URL de votre bot et cliquez sur **Se connecter avec Discord** !
