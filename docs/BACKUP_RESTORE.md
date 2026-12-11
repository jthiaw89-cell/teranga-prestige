# Guide de Sauvegarde & Restauration

## 1. Base de données PostgreSQL (Supabase)

- **Sauvegardes automatiques Supabase** : Activez les sauvegardes quotidiennes (*Daily Backups*) ou PITR (*Point-in-Time Recovery*) dans **Supabase Dashboard > Database > Backups**.
- **Export logique manuel (`pg_dump`)** :
  ```bash
  pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges -f backup_teranga_$(date +%Y%m%d).dump
  ```
- **Restauration (`pg_restore`)** :
  ```bash
  pg_restore --dbname="$DATABASE_URL" --clean --if-exists --no-owner backup_teranga_YYYYMMDD.dump
  ```

## 2. Stockage Fichiers (Supabase Storage)

- Le bucket privé `org-files` organise chaque document sous `organizations/{organization_id}/...`.
- Utilisez un script de synchronisation périodique (via `supabase.storage.from('org-files').list(...)` avec `SUPABASE_SERVICE_ROLE_KEY`) vers un stockage froid S3/Wasabi ou un archivage local N0C.

## 3. Portabilité par Entreprise (RGPD / Audit)

- Chaque administrateur d'organisation peut déclencher un export JSON complet de portabilité depuis **Bureau Numérique > Paramètres & Admin Organisation > Export Portabilité** ainsi que des instantanés dans **API, Webhooks & Sauvegardes**.
- En mode local/secours (`server/.data/`), sauvegardez périodiquement le dossier `server/.data/` sur PlanetHoster N0C (ce dossier est exclu de Git via `.gitignore`).
