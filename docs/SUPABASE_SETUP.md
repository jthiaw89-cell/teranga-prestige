# Guide de Configuration Supabase (PostgreSQL, RLS, Auth & Storage)

## 1. Création du projet Supabase

1. Connectez-vous sur [app.supabase.com](https://app.supabase.com) et créez un nouveau projet dans la région la plus proche de vos utilisateurs (ex. `eu-west-1` ou `eu-west-3`).
2. Notez dans **Project Settings > API** :
   - `Project URL` → `SUPABASE_URL` & `VITE_SUPABASE_URL`
   - `anon public` key → `SUPABASE_ANON_KEY` & `VITE_SUPABASE_ANON_KEY`
   - `service_role` secret key → `SUPABASE_SERVICE_ROLE_KEY` (**strictement côté serveur backend, ne jamais exposer dans Vite !**)
3. Notez dans **Project Settings > Database** l'URI PostgreSQL (Pooler ou Direct) → `DATABASE_URL`.

## 2. Exécution des migrations SQL dans l'ordre

Exécutez les 4 scripts SQL présents dans `supabase/migrations/` dans le **SQL Editor** de Supabase (ou via Supabase CLI `supabase db push`) :

1. `supabase/migrations/001_saas_core_multi_tenant.sql`
   - Crée les tables `organizations`, `organization_settings`, `organization_modules`, `profiles`, `user_preferences`, `user_sessions`, `roles`, `permissions`, `role_permissions`, `organization_members`, `member_role_assignments` (avec contraintes composites anti-fuite inter-tenant) et `organization_invitations`.
2. `supabase/migrations/002_saas_billing_audit_docs_notif.sql`
   - Crée les tables commerciales SaaS (`plans`, `subscriptions`, `subscription_events`, `saas_invoices`, `saas_payments`), la traçabilité (`audit_logs`, `security_events`, `login_events`), la GED (`document_categories`, `documents`), les notifications (`notifications`, `notification_preferences`), les réglages techniques (`system_settings`, `feature_flags`) et les tables métiers isolées par `organization_id`.
3. `supabase/migrations/003_rls_and_security_functions.sql`
   - Déploie les fonctions `SECURITY DEFINER` sécurisées (`is_saas_admin()`, `is_org_member(uuid)`, `has_org_role(uuid, text[])`, `has_org_permission(uuid, text)`) et active le **Row Level Security (RLS)** sur toutes les tables.
4. `supabase/migrations/004_storage_and_seed.sql`
   - Crée le bucket privé `org-files`, active les politiques RLS sur `storage.objects` pour isoler les chemins `organizations/{organization_id}/...` et insère le catalogue des permissions, plans SaaS et feature flags.

## 3. Configuration de Supabase Auth

Dans **Authentication > URL Configuration** :
- **Site URL** : `https://app.MON-DOMAINE.COM`
- **Redirect URLs** :
  - `https://app.MON-DOMAINE.COM/**`
  - `http://localhost:3000/**` (pour le développement local)

Dans **Authentication > Providers > Email** :
- Activez **Confirm email** pour valider les adresses e-mail à l'inscription.
- Configurez votre serveur SMTP personnalisé (ou Resend / Brevo / Postmark) dans **Project Settings > Authentication > SMTP Settings** pour une délivrabilité optimale des invitations et réinitialisations de mots de passe.

## 4. Promotion du premier Super Admin SaaS

Après création de votre compte utilisateur principal via l'interface ou Supabase Auth, exécutez dans le SQL Editor :

```sql
UPDATE public.profiles
SET is_saas_admin = TRUE,
    saas_role = 'SUPERADMIN',
    account_status = 'ACTIVE'
WHERE LOWER(email) = 'votre-email-admin@mon-domaine.com';
```

> Aucun utilisateur standard ne peut modifier ses propres champs `is_saas_admin` ou `saas_role` grâce à la politique RLS `profiles_update_self_safe`.
