# Déploiement sur PlanetHoster N0C (Sous-domaines `app.` & `api.`)

Cette application est structurée pour être hébergée proprement sur **PlanetHoster N0C** avec séparation claire entre le Frontend statique et le Backend Node.js persistant.

---

## 1. Préparation DNS & SSL dans N0C

1. Dans le panneau **N0C > Domaines > Gestion des sous-domaines**, créez deux sous-domaines :
   - `app.MON-DOMAINE.COM` → pointant vers un répertoire dédié (ex. `/public_html/app`)
   - `api.MON-DOMAINE.COM` → configuré pour l'application Node.js
2. Activez les certificats **Let's Encrypt SSL** sur les deux sous-domaines.

---

## 2. Déploiement du Backend Node.js (`api.MON-DOMAINE.COM`)

1. Envoyez le dépôt sur le serveur (hors dossier public web, ex. `/home/UTILISATEUR/teranga-api`).
2. Dans **N0C > Langages > Node.js** :
   - **Version Node.js** : `20.x` ou `22.x`
   - **Répertoire de l'application** : `/home/UTILISATEUR/teranga-api`
   - **URL / Domaine** : `https://api.MON-DOMAINE.COM`
   - **Fichier de démarrage (Startup file)** : `server.js`
   - **Mode** : `Production`
3. Ajoutez les variables d'environnement (voir `backend/.env.example`) dans l'interface N0C ou un fichier `.env` protégé (`chmod 600 .env`) :
   ```ini
   NODE_ENV=production
   PORT=3000
   TRUST_PROXY=true
   FRONTEND_URL=https://app.MON-DOMAINE.COM
   APP_ORIGIN=https://app.MON-DOMAINE.COM
   API_URL=https://api.MON-DOMAINE.COM
   SUPABASE_URL=https://VOTRE-PROJET.supabase.co
   SUPABASE_ANON_KEY=VOTRE_CLE_ANON
   SUPABASE_SERVICE_ROLE_KEY=VOTRE_CLE_SERVICE_ROLE
   DATABASE_URL=postgresql://...
   GEMINI_API_KEY=...
   ```
4. Cliquez sur **Exécuter `npm install`** puis démarrez/redémarrez l'application Node.js.
5. Vérifiez que l'API répond :
   - `https://api.MON-DOMAINE.COM/health` → doit retourner `{"ok":true,"status":"healthy",...}`
   - `https://api.MON-DOMAINE.COM/api/health` → doit retourner `200 OK` en JSON.

---

## 3. Build & Déploiement du Frontend React (`app.MON-DOMAINE.COM`)

1. Sur votre machine locale ou CI, créez un fichier `.env.production` (non commité) basé sur `frontend/.env.example` :
   ```ini
   VITE_API_URL=https://api.MON-DOMAINE.COM
   VITE_API_BASE_URL=https://api.MON-DOMAINE.COM
   VITE_SUPABASE_URL=https://VOTRE-PROJET.supabase.co
   VITE_SUPABASE_ANON_KEY=VOTRE_CLE_ANON
   ```
2. Compilez le frontend :
   ```bash
   npm run build
   ```
3. Copiez **tout le contenu** du dossier `dist/` (y compris le fichier `.htaccess` généré automatiquement depuis `public/.htaccess`) dans le répertoire racine de `app.MON-DOMAINE.COM` (ex. `/public_html/app`).
4. Vérifiez dans le navigateur :
   - Ouverture de `https://app.MON-DOMAINE.COM` sans erreur CORS dans la console.
   - Rafraîchissement d'une route SPA et reconnexion après rechargement.

---

## 4. Configurations manuelles externes à compléter

- Renseigner vos vraies clés **Supabase** (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`) dans `.env` / N0C.
- Exécuter les 4 fichiers `supabase/migrations/001..004.sql` dans Supabase SQL Editor.
- Renseigner si besoin `GEMINI_API_KEY`, `SIGNATUREAPI_API_KEY` et les secrets webhooks paiement (`STRIPE_WEBHOOK_SECRET`, `FLUTTERWAVE_WEBHOOK_SECRET`, `PAYDUNYA_WEBHOOK_SECRET`).
- Configurer vos enregistrements SMTP Supabase pour l'envoi des e-mails de vérification et d'invitation.
