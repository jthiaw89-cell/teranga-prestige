-- ============================================================================
-- Migration 004 : Supabase Storage Privé + Seed Plans, Permissions & Flags
-- ============================================================================

-- 1. Bucket privé multi-tenant : organizations/{organization_id}/documents|invoices|contracts|images|attachments/...
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'org-files',
  'org-files',
  FALSE,
  26214400, -- 25 MB max par fichier
  ARRAY[
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/svg+xml',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/csv',
    'text/plain'
  ]
)
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.storage_object_org_id(object_name TEXT)
RETURNS UUID
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  parts TEXT[];
  raw_org TEXT;
BEGIN
  parts := string_to_array(object_name, '/');
  IF array_length(parts, 1) < 3 OR parts[1] <> 'organizations' THEN
    RETURN NULL;
  END IF;
  raw_org := parts[2];
  IF raw_org ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN raw_org::uuid;
  END IF;
  RETURN NULL;
END;
$$;

DROP POLICY IF EXISTS org_files_select ON storage.objects;
CREATE POLICY org_files_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'org-files'
    AND (
      public.is_saas_admin()
      OR (
        public.storage_object_org_id(name) IS NOT NULL
        AND public.has_org_permission(public.storage_object_org_id(name), 'documents.view')
      )
    )
  );

DROP POLICY IF EXISTS org_files_insert ON storage.objects;
CREATE POLICY org_files_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'org-files'
    AND (
      public.is_saas_admin()
      OR (
        public.storage_object_org_id(name) IS NOT NULL
        AND public.has_org_permission(public.storage_object_org_id(name), 'documents.upload')
      )
    )
  );

DROP POLICY IF EXISTS org_files_delete ON storage.objects;
CREATE POLICY org_files_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'org-files'
    AND (
      public.is_saas_admin()
      OR (
        public.storage_object_org_id(name) IS NOT NULL
        AND public.has_org_permission(public.storage_object_org_id(name), 'documents.delete')
      )
    )
  );

-- 2. Catalogue complet des permissions granulaires
INSERT INTO public.permissions (code, module_key, action, description, is_saas_only) VALUES
  ('clients.view', 'crm', 'view', 'Consulter les clients, prospects et fournisseurs', FALSE),
  ('clients.manage', 'crm', 'manage', 'Créer, modifier ou archiver les fiches CRM', FALSE),
  ('users.view', 'employees', 'view', 'Consulter la liste des membres de l’entreprise', FALSE),
  ('users.invite', 'employees', 'invite', 'Inviter de nouveaux collaborateurs', FALSE),
  ('users.manage', 'employees', 'manage', 'Gérer les membres, statuts et suspensions', FALSE),
  ('roles.manage', 'org_admin', 'manage', 'Créer et modifier les rôles et permissions', FALSE),
  ('invoices.view', 'crm', 'view', 'Consulter devis, commandes et factures', FALSE),
  ('invoices.create', 'crm', 'create', 'Créer et modifier les devis et factures', FALSE),
  ('invoices.validate', 'crm', 'validate', 'Valider et comptabiliser les factures', FALSE),
  ('accounting.view', 'accounting', 'view', 'Consulter journaux, grand livre et états SYSCOHADA', FALSE),
  ('accounting.manage', 'accounting', 'manage', 'Saisir écritures comptables et déclarations fiscales', FALSE),
  ('hr.view', 'hr', 'view', 'Consulter dossiers RH, congés et pointages', FALSE),
  ('hr.manage', 'hr', 'manage', 'Valider congés, fiches de paie et dossiers employés', FALSE),
  ('documents.view', 'ged', 'view', 'Consulter les documents privés de l’entreprise', FALSE),
  ('documents.upload', 'ged', 'upload', 'Téléverser des documents dans le coffre entreprise', FALSE),
  ('documents.manage', 'ged', 'manage', 'Modifier métadonnées et classements documentaires', FALSE),
  ('documents.delete', 'ged', 'delete', 'Supprimer des documents archivés', FALSE),
  ('contracts.view', 'contracts', 'view', 'Consulter contrats et PV', FALSE),
  ('contracts.manage', 'contracts', 'manage', 'Rédiger et signer des contrats et PV', FALSE),
  ('reports.view', 'reports', 'view', 'Consulter les rapports d’activité et tableaux de bord', FALSE),
  ('reports.export', 'reports', 'export', 'Exporter rapports PDF et statistiques', FALSE),
  ('settings.manage', 'settings', 'manage', 'Gérer paramètres, marque blanche et modules entreprise', FALSE),
  ('billing.view', 'org_admin', 'view', 'Consulter abonnement et factures SaaS de l’entreprise', FALSE),
  ('billing.manage', 'org_admin', 'manage', 'Gérer le plan et les moyens de paiement', FALSE),
  ('audit.view', 'org_admin', 'view', 'Consulter le journal d’audit de l’organisation', FALSE),
  ('saas.tenants.manage', 'superadmin', 'manage', 'Gérer toutes les organisations clientes du SaaS', TRUE),
  ('saas.billing.manage', 'superadmin', 'manage', 'Superviser abonnements, paiements et revenus SaaS', TRUE),
  ('saas.support.manage', 'superadmin', 'manage', 'Superviser tickets support et santé plateforme', TRUE)
ON CONFLICT (code) DO NOTHING;

-- 3. Plans SaaS initiaux (Tarifs indicatifs FCFA & EUR)
INSERT INTO public.plans (code, name, description, billing_period, price_fcfa, price_eur_cents, max_users, max_storage_mb, included_modules, features) VALUES
  (
    'STARTER',
    'Starter PME',
    'Idéal pour démarrer avec Bureau Numérique, CRM et Facturation personnalisée.',
    'MONTHLY',
    49000,
    7500,
    10,
    5120,
    '["crm","doc_templates","ged","tasks","planning","comms","notifications","settings"]'::jsonb,
    '{"customBranding": true, "apiAccess": false, "prioritySupport": false}'::jsonb
  ),
  (
    'BUSINESS',
    'Business Pro',
    'Suite complète ERP + Comptabilité SYSCOHADA + RH/Paie + Contrats & Signatures.',
    'MONTHLY',
    149000,
    22900,
    50,
    25600,
    '["crm","doc_templates","accounting","hr","employees","missions","reports","pv","contracts","workflows","ged","learning","comms","operations","tasks","planning","marketing","notifications","settings","org_admin"]'::jsonb,
    '{"customBranding": true, "apiAccess": true, "prioritySupport": true}'::jsonb
  ),
  (
    'ENTERPRISE',
    'Enterprise Multi-Sites',
    'Multi-filiales, Événementiel, Formation B2B, API & Webhooks dédiés.',
    'MONTHLY',
    299000,
    45900,
    250,
    102400,
    '["crm","doc_templates","accounting","hr","employees","missions","reports","pv","contracts","workflows","ged","learning","comms","operations","tasks","planning","marketing","events","training","notifications","settings","org_admin"]'::jsonb,
    '{"customBranding": true, "apiAccess": true, "prioritySupport": true, "dedicatedOnboarding": true}'::jsonb
  ),
  (
    'ONG_IMPACT',
    'ONG & Bailleurs Impact',
    'Gestion Projets humanitaires, Bailleurs, Terrain, Conformité & Redevabilité.',
    'MONTHLY',
    125000,
    19000,
    100,
    51200,
    '["pack_ngo","crm","doc_templates","accounting","hr","missions","reports","contracts","ged","workflows","comms","tasks","planning","notifications","settings","org_admin"]'::jsonb,
    '{"customBranding": true, "donorPortal": true, "apiAccess": true}'::jsonb
  )
ON CONFLICT (code) DO NOTHING;

-- 4. Feature Flags & System Settings initiaux
INSERT INTO public.feature_flags (key, description, is_global_enabled) VALUES
  ('supabase_storage_documents', 'Stockage documentaire privé multi-tenant via Supabase Storage', TRUE),
  ('dynamic_rbac_matrix', 'Personnalisation avancée des rôles et permissions par entreprise', TRUE),
  ('billing_webhooks', 'Activation synchronisation paiements Stripe/Flutterwave/PayDunya', TRUE),
  ('internal_esignature', 'Parapheur de signature électronique souverain intégré', TRUE)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.system_settings (key, value, description) VALUES
  ('platform_identity', '{"name": "Teranga Prestige Digital", "defaultCurrency": "XOF", "defaultLocale": "fr-SN"}'::jsonb, 'Identité par défaut de la plateforme SaaS')
ON CONFLICT (key) DO NOTHING;
