# 🛡️ ShieldGuard v7.0 — Site Web Officiel & Dashboard Temps Réel

Interface web officielle et panneau de gestion en temps réel pour le bot Discord **ShieldGuard v7.0**.

## 🌐 Hébergement Gratuit Sans Limite 5 Go

- **Frontend principal (100 Go/mois gratuits)** : déployé automatiquement sur **GitHub Pages** (`https://hiver-protect.github.io/ShieldGuard-wbsite/`) via `.github/workflows/pages.yml`.
- **Relais API / Mode Direct Bot** : optimisé en **Delta Sync MD5 + Gzip + Cache ETag** (-95% de bande passante). Si un relais gratuit (Render 5 Go) atteint son quota mensuel, le bot intègre déjà son propre serveur Web/API complet sur `WEB_PORT` (`3000`), connectable en 1 clic depuis **Statut → Relais API Temps Réel** ou `?api=https://votre-url`.

## ✨ Fonctionnalités v7.0

- **⚡ Télémétrie Temps Réel (SSE + Delta Sync)** : Serveurs, membres protégés, latence WebSocket, RAM, uptime et statut en direct des 12 moteurs.
- **🎵 Studio Musique HD 48kHz** : 15 Playlists Master (300 hits), Top 10 Radios Live, Playlists Custom, import Spotify/YouTube & filtres DSP.
- **👑 Suite Premium & VIP Elite** : Auto-Modération IA Temps Réel (anti-évasion & escalade), Scanner Global Banlist VIP, Backups Cloud Auto (6h/1h), Transcripts HTML Pro, Branding VIP, Cartes GIF, API Privée FiveM/Roblox & Paiements PayPal Live (-25% pendant 3 mois).
- **🎛️ Panel Complet de Gestion par Serveur** : Sécurité & ServerGuard, Auto-Modération, Captcha, Studio Tickets Pro V3, Économie & Cartes de Rang (10 styles), Bienvenue & Départs (10 thèmes + 30 fonds HD), Vocaux Privés & Logs 6 Flux, Client Discord Virtuel.

## 🚀 Connexion au Bot ShieldGuard en Temps Réel

1. Dans le fichier `.env` de votre bot ShieldGuard (`LvProtect`), configurez :
   ```env
   WEB_ENABLED=true
   WEB_PORT=3000
   WEB_URL=https://hiver-protect.github.io/ShieldGuard-wbsite
   WEBSITE_SYNC_URL=https://votre-relais-api
   DISCORD_CLIENT_ID=votre_client_id
   DISCORD_CLIENT_SECRET=votre_client_secret
   DISCORD_REDIRECT_URI=https://votre-relais-api/api/auth/callback
   ```
2. Ou connectez n'importe quel relais Node (`website/server.js` sur Koyeb / Railway / VPS, ou directement l'API du bot) depuis l'onglet **Statut → Relais API Temps Réel**.
