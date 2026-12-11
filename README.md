# Teranga Prestige Digital — Plateforme SaaS Multi-Entreprises

Application web SaaS complète (Bureau Numérique, CRM & Facturation personnalisée, Comptabilité SYSCOHADA & Déclarations Fiscales, RH/Paie, GED, Contrats & Parapheur Électronique, Événementiel, Formation Pro, Pack ONG) construite avec **React + Vite + TypeScript**, **Node.js + Express**, **Supabase (PostgreSQL + Auth + Storage + RLS)** et prête pour un déploiement sur **PlanetHoster N0C**.

---

## 1. Architecture Technique

- **Frontend (`app.MON-DOMAINE.COM`)** : React 19, Vite 8, TypeScript, Tailwind CSS, React Router, client Supabase navigateur avec rafraîchissement automatique de session, sélecteur multi-organisations persistant.
- **Backend (`api.MON-DOMAINE.COM`)** : Node.js, Express, API REST modulaire par domaine métier (`server/`), couche SaaS multi-tenant & RBAC (`server/saas/`), middleware d'authentification mixte (sessions applicatives + JWT Supabase vérifié côté serveur), contrôle des permissions dynamiques, limitation de requêtes, journalisation d'audit/sécurité, gestion d'erreurs normalisée.
- **Base de données & Stockage** : Supabase PostgreSQL (architecture *Shared Database / Shared Schema* avec `organization_id` UUID et Row Level Security stricte) + Bucket privé Supabase Storage (`org-files`).

---

## 2. Démarrage Local

```bash
# 1. Installer les dépendances
npm install

# 2. Copier et configurer les variables d'environnement
cp .env.example .env

# 3. Lancer le serveur de développement (Frontend + API sur port 3000)
npm run dev
```

> **Note** : Si `SUPABASE_URL` et `DATABASE_URL` ne sont pas encore renseignés en local, l'application démarre tout de même proprement avec persistance locale pour le développement et les tests. En production sur PlanetHoster N0C, renseignez impérativement vos variables Supabase.

---

## 3. Scripts Utiles

| Commande | Description |
| :--- | :--- |
| `npm run dev` | Lance l'API Express et Vite sur le port `3000` |
| `npm run build` | Génère le build statique du frontend dans `dist/` |
| `npm start` | Démarre l'API en mode production via `server.js` |
| `npm run lint` | Vérifie TypeScript Frontend + Backend (`tsc --noEmit`) |
| `npm test` | Exécute la suite de tests API et isolation sécurité multi-tenant |

---

## 4. Documentation Détaillée

- [Configuration Supabase (PostgreSQL, Migrations SQL, RLS, Auth & Storage)](./docs/SUPABASE_SETUP.md)
- [Déploiement PlanetHoster N0C (Sous-domaines `app.` & `api.`)](./docs/PLANETHOSTER_N0C_DEPLOY.md)
- [Procédures de Sauvegarde & Restauration](./docs/BACKUP_RESTORE.md)
