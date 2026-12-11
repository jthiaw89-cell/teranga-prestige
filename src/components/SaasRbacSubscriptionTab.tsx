import React, { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  Building2,
  CheckCircle2,
  Copy,
  CreditCard,
  FileUp,
  KeyRound,
  MailPlus,
  Plus,
  RefreshCw,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { buildAuthHeaders, setActiveOrganizationId } from '../lib/authHeaders';
import type { AuthSessionSummary } from '../types';

interface Props {
  session: AuthSessionSummary;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

interface SaasPermissionItem {
  code: string;
  moduleKey: string;
  action: string;
  description: string;
  isSaasOnly?: boolean;
}

interface SaasRoleItem {
  id: string;
  organizationId: string | null;
  code: string;
  name: string;
  description: string;
  isSystem: boolean;
  permissionCodes: string[];
}

interface SaasMemberItem {
  id: string;
  organizationId: string;
  userId: string;
  email: string;
  name: string;
  legacyRole: string;
  roleIds: string[];
  status: 'ACTIVE' | 'SUSPENDED' | 'INVITED';
  title?: string;
  joinedAt: string;
}

interface SaasInvitationItem {
  id: string;
  email: string;
  roleCode: string;
  status: 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED';
  invitedByName: string;
  expiresAt: string;
}

interface SaasPlanItem {
  id: string;
  code: 'STARTER' | 'BUSINESS' | 'ENTERPRISE' | 'ONG_IMPACT';
  name: string;
  description: string;
  priceFcfa: number;
  maxUsers: number;
  maxStorageMb: number;
}

interface SaasSubscriptionItem {
  id: string;
  planCode: SaasPlanItem['code'];
  planName: string;
  status: string;
  billingCycle: string;
  currentPeriodEnd: string;
  seatsLimit: number;
  storageLimitMb: number;
}

interface SaasDocItem {
  id: string;
  title: string;
  docKind: string;
  storagePath: string;
  sizeBytes: number;
  createdAt: string;
}

export const SaasRbacSubscriptionTab: React.FC<Props> = ({ session, onNotice, onError }) => {
  const [subTab, setSubTab] = useState<'members_invites' | 'roles_matrix' | 'billing_storage'>(
    'members_invites',
  );
  const [loading, setLoading] = useState(true);

  const [members, setMembers] = useState<SaasMemberItem[]>([]);
  const [roles, setRoles] = useState<SaasRoleItem[]>([]);
  const [permissions, setPermissions] = useState<SaasPermissionItem[]>([]);
  const [invitations, setInvitations] = useState<SaasInvitationItem[]>([]);
  const [plans, setPlans] = useState<SaasPlanItem[]>([]);
  const [subscription, setSubscription] = useState<SaasSubscriptionItem | null>(null);
  const [usage, setUsage] = useState<{
    activeMembers: number;
    seatsLimit: number;
    usedStorageMb: number;
    storageLimitMb: number;
  } | null>(null);
  const [docs, setDocs] = useState<SaasDocItem[]>([]);

  // Invite form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRoleCode, setInviteRoleCode] = useState('EMPLOYEE');
  const [lastInviteUrl, setLastInviteUrl] = useState('');

  // Custom role form
  const [roleName, setRoleName] = useState('');
  const [roleDesc, setRoleDesc] = useState('');
  const [selectedPerms, setSelectedPerms] = useState<string[]>([
    'clients.view',
    'invoices.view',
    'documents.view',
    'reports.view',
  ]);

  // New organization form
  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgSector, setNewOrgSector] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const headers = buildAuthHeaders(session.space, false);
      const [rolesRes, membersRes, invRes, plansRes, subRes, docsRes] = await Promise.allSettled([
        fetch('/api/saas/roles', { headers, credentials: 'include' }),
        fetch('/api/saas/members', { headers, credentials: 'include' }),
        fetch('/api/saas/invitations', { headers, credentials: 'include' }),
        fetch('/api/saas/plans', { headers, credentials: 'include' }),
        fetch('/api/saas/subscription', { headers, credentials: 'include' }),
        fetch('/api/saas/storage/documents', { headers, credentials: 'include' }),
      ]);

      if (rolesRes.status === 'fulfilled' && rolesRes.value.ok) {
        const d = await rolesRes.value.json();
        setRoles(d.roles || []);
        setPermissions(d.permissions || []);
      }
      if (membersRes.status === 'fulfilled' && membersRes.value.ok) {
        const d = await membersRes.value.json();
        setMembers(d.members || []);
      }
      if (invRes.status === 'fulfilled' && invRes.value.ok) {
        const d = await invRes.value.json();
        setInvitations(d.invitations || []);
      }
      if (plansRes.status === 'fulfilled' && plansRes.value.ok) {
        const d = await plansRes.value.json();
        setPlans(d.plans || []);
      }
      if (subRes.status === 'fulfilled' && subRes.value.ok) {
        const d = await subRes.value.json();
        setSubscription(d.subscription || null);
        setUsage(d.usage || null);
      }
      if (docsRes.status === 'fulfilled' && docsRes.value.ok) {
        const d = await docsRes.value.json();
        setDocs(d.documents || []);
      }
    } catch {
      onError('Impossible de charger la gouvernance RBAC et abonnement.');
    } finally {
      setLoading(false);
    }
  }, [session.space, onError]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleSendInvite(e: React.FormEvent) {
    e.preventDefault();
    setLastInviteUrl('');
    const res = await fetch('/api/saas/invitations', {
      method: 'POST',
      headers: buildAuthHeaders(session.space, true),
      credentials: 'include',
      body: JSON.stringify({ email: inviteEmail, roleCode: inviteRoleCode }),
    });
    const payload = await res.json();
    if (!res.ok) {
      onError(payload.error || 'Invitation impossible.');
      return;
    }
    setInviteEmail('');
    setLastInviteUrl(payload.inviteUrl || '');
    onNotice(`Invitation envoyée à ${payload.invitation?.email}.`);
    await loadAll();
  }

  async function handleToggleMemberStatus(member: SaasMemberItem) {
    const nextStatus = member.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';
    const res = await fetch(`/api/saas/members/${member.id}/status`, {
      method: 'PATCH',
      headers: buildAuthHeaders(session.space, true),
      credentials: 'include',
      body: JSON.stringify({ status: nextStatus }),
    });
    const payload = await res.json();
    if (!res.ok) {
      onError(payload.error || 'Modification du statut impossible.');
      return;
    }
    onNotice(`Accès de ${member.name} mis à jour (${nextStatus}).`);
    await loadAll();
  }

  async function handleAssignRole(memberId: string, roleId: string) {
    const res = await fetch('/api/saas/roles/assign', {
      method: 'POST',
      headers: buildAuthHeaders(session.space, true),
      credentials: 'include',
      body: JSON.stringify({ memberId, roleIds: [roleId] }),
    });
    const payload = await res.json();
    if (!res.ok) {
      onError(payload.error || 'Attribution du rôle impossible.');
      return;
    }
    onNotice('Rôle attribué au collaborateur.');
    await loadAll();
  }

  async function handleCreateRole(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/saas/roles', {
      method: 'POST',
      headers: buildAuthHeaders(session.space, true),
      credentials: 'include',
      body: JSON.stringify({
        name: roleName,
        description: roleDesc,
        permissionCodes: selectedPerms,
      }),
    });
    const payload = await res.json();
    if (!res.ok) {
      onError(payload.error || 'Création du rôle impossible.');
      return;
    }
    setRoleName('');
    setRoleDesc('');
    onNotice(`Rôle personnalisé "${payload.role?.name}" créé.`);
    await loadAll();
  }

  async function handleCreateOrganization(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/saas/organizations', {
      method: 'POST',
      headers: buildAuthHeaders(session.space, true),
      credentials: 'include',
      body: JSON.stringify({ name: newOrgName, sector: newOrgSector }),
    });
    const payload = await res.json();
    if (!res.ok) {
      onError(payload.error || 'Création de l’organisation impossible.');
      return;
    }
    if (payload.organization?.id) {
      setActiveOrganizationId(payload.organization.id);
    }
    setNewOrgName('');
    setNewOrgSector('');
    onNotice(`Nouvelle organisation "${payload.organization?.name}" créée et activée.`);
    await loadAll();
  }

  async function handleChangePlan(planCode: SaasPlanItem['code']) {
    const res = await fetch('/api/saas/subscription/change-plan', {
      method: 'POST',
      headers: buildAuthHeaders(session.space, true),
      credentials: 'include',
      body: JSON.stringify({ planCode, billingCycle: 'MONTHLY' }),
    });
    const payload = await res.json();
    if (!res.ok) {
      onError(payload.error || 'Changement de plan impossible.');
      return;
    }
    onNotice(`Abonnement mis à jour vers ${payload.subscription?.planName}.`);
    await loadAll();
  }

  async function handleRegisterDocument(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await fetch('/api/saas/storage/upload-url', {
      method: 'POST',
      headers: buildAuthHeaders(session.space, true),
      credentials: 'include',
      body: JSON.stringify({
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        docKind: 'DOCUMENT',
        title: file.name,
      }),
    });
    const payload = await res.json();
    if (!res.ok) {
      onError(payload.error || 'Enregistrement du document impossible.');
      return;
    }
    if (payload.signedUploadUrl) {
      await fetch(payload.signedUploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      });
    }
    onNotice(`Document "${file.name}" indexé dans le coffre privé de l’organisation.`);
    await loadAll();
  }

  async function handleDeleteDocument(id: string) {
    const res = await fetch(`/api/saas/storage/documents/${id}`, {
      method: 'DELETE',
      headers: buildAuthHeaders(session.space, false),
      credentials: 'include',
    });
    if (res.ok) {
      onNotice('Document supprimé.');
      await loadAll();
    }
  }

  if (loading && members.length === 0) {
    return (
      <div className="h-56 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 animate-pulse" />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 p-1 rounded-lg bg-gray-100 dark:bg-gray-950 border border-gray-200 dark:border-gray-800">
          {(
            [
              { id: 'members_invites', label: 'Membres & Invitations', icon: Users },
              { id: 'roles_matrix', label: 'Rôles & Permissions RBAC', icon: Shield },
              { id: 'billing_storage', label: 'Abonnement SaaS & Coffre Fichiers', icon: CreditCard },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`min-h-[34px] px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 ${
                  subTab === t.id
                    ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 shadow-xs'
                    : 'text-gray-600 dark:text-gray-400'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          className="min-h-[34px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold inline-flex items-center gap-1.5 text-gray-700 dark:text-gray-200"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Synchroniser</span>
        </button>
      </div>

      {subTab === 'members_invites' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="space-y-4">
            <form
              onSubmit={(e) => void handleSendInvite(e)}
              className="p-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 space-y-3 text-xs"
            >
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
                <MailPlus className="w-4 h-4 text-teal-600" /> Inviter un collaborateur
              </h3>
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="collaborateur@entreprise.sn"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100"
              />
              <select
                value={inviteRoleCode}
                onChange={(e) => setInviteRoleCode(e.target.value)}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.code}>
                    {r.name} ({r.code})
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold"
              >
                Générer lien d’invitation
              </button>
              {lastInviteUrl && (
                <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-1">
                  <div className="font-semibold text-emerald-800 dark:text-emerald-300">
                    Lien sécurisé (expire dans 7 jours) :
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      readOnly
                      value={lastInviteUrl}
                      className="flex-1 text-[11px] bg-white dark:bg-gray-900 px-2 py-1 rounded border border-emerald-200 dark:border-emerald-800 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(lastInviteUrl);
                        onNotice('Lien d’invitation copié.');
                      }}
                      className="p-1.5 rounded bg-emerald-600 text-white"
                      title="Copier"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </form>

            <form
              onSubmit={(e) => void handleCreateOrganization(e)}
              className="p-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 space-y-3 text-xs"
            >
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-blue-600" /> Créer une nouvelle entreprise
              </h3>
              <input
                type="text"
                required
                value={newOrgName}
                onChange={(e) => setNewOrgName(e.target.value)}
                placeholder="Nom de la filiale / entreprise"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100"
              />
              <input
                type="text"
                value={newOrgSector}
                onChange={(e) => setNewOrgSector(e.target.value)}
                placeholder="Secteur d’activité (ex. Conseil, BTP...)"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100"
              />
              <button
                type="submit"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
              >
                Créer & basculer dessus
              </button>
            </form>
          </div>

          <div className="lg:col-span-2 space-y-4">
            <div className="p-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 space-y-3">
              <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                Membres actifs de l’organisation ({members.length})
              </h3>
              <div className="divide-y divide-gray-100 dark:divide-gray-800">
                {members.map((m) => (
                  <div
                    key={m.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-gray-900 dark:text-gray-100">
                        {m.name}{' '}
                        <span
                          className={`ml-1.5 px-2 py-0.5 rounded text-[10px] font-bold ${
                            m.status === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                          }`}
                        >
                          {m.status}
                        </span>
                      </div>
                      <div className="text-gray-500 dark:text-gray-400">
                        {m.email} · {m.title || m.legacyRole}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={m.roleIds[0] || ''}
                        onChange={(e) => void handleAssignRole(m.id, e.target.value)}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 text-xs"
                      >
                        {roles.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => void handleToggleMemberStatus(m)}
                        className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 ${
                          m.status === 'SUSPENDED'
                            ? 'bg-emerald-600 text-white'
                            : 'border border-rose-200 text-rose-600 dark:border-rose-800 dark:text-rose-400'
                        }`}
                      >
                        {m.status === 'SUSPENDED' ? (
                          <>
                            <UserCheck className="w-3.5 h-3.5" /> Réactiver
                          </>
                        ) : (
                          <>
                            <Ban className="w-3.5 h-3.5" /> Suspendre
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {invitations.length > 0 && (
              <div className="p-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 space-y-2.5">
                <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                  Invitations récentes ({invitations.length})
                </h3>
                <div className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
                  {invitations.map((inv) => (
                    <div key={inv.id} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-gray-900 dark:text-gray-100">
                          {inv.email}
                        </span>
                        <span className="ml-2 text-gray-500">· Rôle {inv.roleCode}</span>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-800 font-mono text-[10px]">
                        {inv.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'roles_matrix' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={(e) => void handleCreateRole(e)}
            className="p-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 space-y-3 text-xs h-fit"
          >
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-teal-600" /> Créer un rôle personnalisé
            </h3>
            <input
              type="text"
              required
              value={roleName}
              onChange={(e) => setRoleName(e.target.value)}
              placeholder="Ex. Contrôleur de Gestion"
              className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
            />
            <input
              type="text"
              value={roleDesc}
              onChange={(e) => setRoleDesc(e.target.value)}
              placeholder="Description du périmètre"
              className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
            />
            <div className="max-h-60 overflow-y-auto space-y-1.5 border border-gray-200 dark:border-gray-800 rounded-lg p-2.5">
              {permissions.map((perm) => {
                const checked = selectedPerms.includes(perm.code);
                return (
                  <label key={perm.code} className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedPerms((prev) =>
                          prev.includes(perm.code)
                            ? prev.filter((p) => p !== perm.code)
                            : [...prev, perm.code],
                        )
                      }
                      className="mt-0.5"
                    />
                    <span>
                      <strong className="font-mono text-[11px]">{perm.code}</strong>
                      <span className="block text-[11px] text-gray-500">{perm.description}</span>
                    </span>
                  </label>
                );
              })}
            </div>
            <button
              type="submit"
              className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold"
            >
              Enregistrer le rôle
            </button>
          </form>

          <div className="lg:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4 h-fit">
            {roles.map((r) => (
              <div
                key={r.id}
                className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-sm text-gray-900 dark:text-gray-100">{r.name}</div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-800">
                    {r.isSystem ? 'SYSTÈME' : 'PERSONNALISÉ'}
                  </span>
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400">{r.description}</p>
                <div className="flex flex-wrap gap-1 pt-1">
                  {r.permissionCodes.map((p) => (
                    <span
                      key={p}
                      className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/30 text-teal-700 dark:text-teal-300"
                    >
                      {p}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'billing_storage' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" /> Abonnement SaaS actif
              </h3>
              {subscription && (
                <span className="px-2.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                  {subscription.planName} · {subscription.status}
                </span>
              )}
            </div>

            {usage && (
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800">
                  <div className="text-gray-500">Utilisateurs actifs</div>
                  <div className="text-base font-bold font-mono mt-0.5">
                    {usage.activeMembers} / {usage.seatsLimit}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800">
                  <div className="text-gray-500">Stockage utilisé</div>
                  <div className="text-base font-bold font-mono mt-0.5">
                    {usage.usedStorageMb} Mo / {usage.storageLimitMb} Mo
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                Changer de formule SaaS :
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {plans.map((p) => {
                  const isCurrent = subscription?.planCode === p.code;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={isCurrent}
                      onClick={() => void handleChangePlan(p.code)}
                      className={`p-3 rounded-lg border text-left text-xs transition ${
                        isCurrent
                          ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20'
                          : 'border-gray-200 dark:border-gray-800 hover:border-teal-500'
                      }`}
                    >
                      <div className="flex items-center justify-between font-bold">
                        <span>{p.name}</span>
                        {isCurrent && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                      </div>
                      <div className="font-mono text-teal-700 dark:text-teal-300 mt-0.5">
                        {p.priceFcfa.toLocaleString('fr-FR')} FCFA / mois
                      </div>
                      <div className="text-[11px] text-gray-500 mt-1">
                        {p.maxUsers} utilisateurs · {Math.round(p.maxStorageMb / 1024)} Go
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="p-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-blue-600" /> Coffre Documents Privé (Storage RLS)
              </h3>
              <label className="min-h-[34px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                <FileUp className="w-3.5 h-3.5" />
                <span>Téléverser</span>
                <input type="file" className="hidden" onChange={(e) => void handleRegisterDocument(e)} />
              </label>
            </div>
            <div className="text-xs text-gray-500">
              Chemin isolé : <span className="font-mono">organizations/{session.organizationId}/...</span>
            </div>
            <div className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
              {docs.length === 0 ? (
                <div className="py-6 text-center text-gray-400">
                  Aucun fichier enregistré dans le coffre privé pour cette organisation.
                </div>
              ) : (
                docs.map((d) => (
                  <div key={d.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold truncate text-gray-900 dark:text-gray-100">
                        {d.title}
                      </div>
                      <div className="text-[11px] text-gray-500 font-mono truncate">
                        {d.storagePath}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteDocument(d.id)}
                      className="p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded"
                      title="Supprimer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
