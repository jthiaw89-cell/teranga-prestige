import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, HeartHandshake, Printer, ShieldCheck } from 'lucide-react';
import type { NgoDonation, NgoDonationCampaign } from '../types';
import { formatDateFr, formatMoney } from '../components/ngo/ngoUtils';

export const PublicDonationPage: React.FC = () => {
  const [orgName, setOrgName] = useState('ONG Teranga Solidarité');
  const [campaigns, setCampaigns] = useState<NgoDonationCampaign[]>([]);
  const [recentDonations, setRecentDonations] = useState<
    Array<{
      id: string;
      receiptNumber: string;
      campaignTitle: string;
      donorName: string;
      amountFcfa: number;
      paymentMethod: string;
      donatedAt: string;
    }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [selectedCampaignId, setSelectedCampaignId] = useState('');
  const [donorName, setDonorName] = useState('');
  const [donorEmail, setDonorEmail] = useState('');
  const [donorPhone, setDonorPhone] = useState('');
  const [amountFcfa, setAmountFcfa] = useState('25000');
  const [paymentMethod, setPaymentMethod] = useState<NgoDonation['paymentMethod']>('WAVE');
  const [anonymous, setAnonymous] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<NgoDonation | null>(null);

  const loadCampaigns = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/v1/ngo/public/campaigns');
      if (!res.ok) return;
      const data = (await res.json()) as {
        organizationName: string;
        campaigns: NgoDonationCampaign[];
        recentDonations: typeof recentDonations;
      };
      setOrgName(data.organizationName || 'ONG Teranga Solidarité');
      setCampaigns(data.campaigns || []);
      setRecentDonations(data.recentDonations || []);
      if (data.campaigns?.[0] && !selectedCampaignId) {
        setSelectedCampaignId(data.campaigns[0].id);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedCampaignId]);

  useEffect(() => {
    void loadCampaigns();
  }, [loadCampaigns]);

  async function handleDonate(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/v1/ngo/public/donate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          campaignId: selectedCampaignId,
          donorName: donorName.trim(),
          donorEmail: donorEmail.trim(),
          donorPhone: donorPhone.trim(),
          amountFcfa: Number(amountFcfa),
          paymentMethod,
          anonymous,
        }),
      });
      const payload = (await res.json()) as {
        error?: string;
        donation?: NgoDonation;
      };
      if (!res.ok || !payload.donation) {
        setError(payload.error || 'Paiement refusé.');
        return;
      }
      setReceipt(payload.donation);
      await loadCampaigns();
    } catch {
      setError('Erreur réseau.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 dark:border-gray-800 pb-5">
        <div className="flex items-center gap-3">
          <HeartHandshake className="w-7 h-7 text-blue-600 dark:text-blue-400" />
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
              Campagnes de Dons — {orgName}
            </h1>
            <div className="text-xs text-gray-500 dark:text-gray-400">
              Wave · Orange Money · Carte bancaire · Reçu fiscal numéroté
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          <ShieldCheck className="w-4 h-4" />
          <span>Traçabilité financière vérifiée</span>
        </div>
      </div>

      {receipt && (
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-emerald-800 dark:text-emerald-200 font-bold text-base">
              <CheckCircle2 className="w-5 h-5" />
              <span>Reçu de don {receipt.receiptNumber}</span>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-semibold text-gray-800 dark:text-gray-100 inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimer le reçu</span>
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <div className="text-gray-500 dark:text-gray-400">Campagne</div>
              <div className="font-semibold text-gray-900 dark:text-gray-100">{receipt.campaignTitle}</div>
            </div>
            <div>
              <div className="text-gray-500 dark:text-gray-400">Donateur</div>
              <div className="font-semibold text-gray-900 dark:text-gray-100">{receipt.donorName}</div>
            </div>
            <div>
              <div className="text-gray-500 dark:text-gray-400">Montant</div>
              <div className="font-mono tabular-nums font-bold text-gray-900 dark:text-gray-100">
                {formatMoney(receipt.amountFcfa)}
              </div>
            </div>
            <div>
              <div className="text-gray-500 dark:text-gray-400">Mode · Date</div>
              <div className="font-mono tabular-nums text-gray-900 dark:text-gray-100">
                {receipt.paymentMethod} · {formatDateFr(receipt.donatedAt)}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Campaigns List */}
        <div className="lg:col-span-7 space-y-4">
          {loading ? (
            <div className="h-44 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 animate-pulse" />
          ) : (
            campaigns.map((camp) => {
              const pct = Math.min(100, Math.round((camp.raisedFcfa / Math.max(1, camp.goalFcfa)) * 100));
              const active = selectedCampaignId === camp.id;
              return (
                <button
                  key={camp.id}
                  type="button"
                  onClick={() => setSelectedCampaignId(camp.id)}
                  className={`w-full text-left rounded-xl border p-5 space-y-3 transition-colors ${
                    active
                      ? 'border-gray-300 dark:border-gray-700 bg-blue-50/40 dark:bg-blue-950/20'
                      : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:border-gray-300'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-gray-900 dark:text-gray-100">
                      {camp.title}
                    </h2>
                    <span className="text-xs font-mono tabular-nums text-blue-600 dark:text-blue-400 font-semibold">
                      {camp.coverRegion} · Échéance {formatDateFr(camp.endDate)}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
                    <div
                      className="h-full bg-blue-600 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-gray-600 dark:text-gray-300">
                    <span>
                      Collecté : <strong>{formatMoney(camp.raisedFcfa)}</strong> / {formatMoney(camp.goalFcfa)}
                    </span>
                    <span>
                      {pct}% · {camp.donorsCount} donateurs
                    </span>
                  </div>
                </button>
              );
            })
          )}

          {/* Recent public donations */}
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden">
            <div className="px-5 py-3 border-b border-gray-200 dark:border-gray-800 text-xs font-semibold text-gray-900 dark:text-gray-100">
              Derniers dons enregistrés
            </div>
            <div className="divide-y divide-gray-100 dark:divide-gray-800">
              {recentDonations.map((d) => (
                <div key={d.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-semibold text-gray-900 dark:text-gray-100">{d.donorName}</div>
                    <div className="text-gray-500 dark:text-gray-400 font-mono">
                      {d.receiptNumber} · {d.paymentMethod} · {formatDateFr(d.donatedAt)}
                    </div>
                  </div>
                  <span className="font-mono tabular-nums font-bold text-gray-900 dark:text-gray-100">
                    {formatMoney(d.amountFcfa)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Donation Checkout Form */}
        <form
          onSubmit={(e) => void handleDonate(e)}
          className="lg:col-span-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 space-y-4 h-fit"
        >
          <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
            Effectuer un don
          </h3>
          {error && (
            <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}
          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">Campagne</label>
              <select
                value={selectedCampaignId}
                onChange={(e) => setSelectedCampaignId(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100"
              >
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">Montant (FCFA)</label>
              <div className="grid grid-cols-4 gap-1.5 mb-2">
                {['10000', '25000', '50000', '100000'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAmountFcfa(preset)}
                    className={`py-2 rounded-lg border text-xs font-mono tabular-nums font-semibold ${
                      amountFcfa === preset
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 text-gray-700 dark:text-gray-300'
                    }`}
                  >
                    {Number(preset).toLocaleString('fr-FR')}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={500}
                required
                value={amountFcfa}
                onChange={(e) => setAmountFcfa(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono tabular-nums text-gray-900 dark:text-gray-100"
              />
            </div>
            <div>
              <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">Moyen de paiement</label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'WAVE', label: 'Wave' },
                    { id: 'ORANGE_MONEY', label: 'Orange Money' },
                    { id: 'CARTE', label: 'Carte' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id)}
                    className={`py-2 rounded-lg border text-xs font-semibold ${
                      paymentMethod === m.id
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300'
                        : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">Nom / Organisation</label>
              <input
                type="text"
                disabled={anonymous}
                value={donorName}
                onChange={(e) => setDonorName(e.target.value)}
                placeholder="Ex. Aminata Ndiaye"
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 disabled:opacity-60"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="email"
                value={donorEmail}
                onChange={(e) => setDonorEmail(e.target.value)}
                placeholder="Email (reçu)"
                className="min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950"
              />
              <input
                type="text"
                value={donorPhone}
                onChange={(e) => setDonorPhone(e.target.value)}
                placeholder="Téléphone"
                className="min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 font-mono"
              />
            </div>
            <label className="flex items-center gap-2 text-gray-700 dark:text-gray-300 cursor-pointer">
              <input
                type="checkbox"
                checked={anonymous}
                onChange={(e) => setAnonymous(e.target.checked)}
              />
              <span>Don anonyme</span>
            </label>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[42px] px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold"
          >
            {submitting ? 'Traitement...' : `Valider le don (${formatMoney(Number(amountFcfa || 0))})`}
          </button>
        </form>
      </div>
    </div>
  );
};
