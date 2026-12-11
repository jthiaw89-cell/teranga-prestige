import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  FileText,
  Loader2,
  MapPin,
  Plus,
  Send,
  SlidersHorizontal,
  Trash2,
  Users,
} from 'lucide-react';
import { readApiJson } from '../lib/apiBase';
import type {
  ProviderIncludedService,
  ProviderQuoteLineItem,
  ProviderScheduleStep,
  ProviderServiceOffer,
  ProviderServiceRequest,
} from '../types';

export type ProviderAiCopilotMode = 'quote' | 'describe' | 'schedule';

interface GeneratedQuoteResult {
  summary: string;
  lineItems: ProviderQuoteLineItem[];
  recommendedTotalFcfa: number;
  paymentTerms: string;
  logisticsConditions: string;
  quoteNotes: string;
}

interface GeneratedDescriptionResult {
  headline: string;
  description: string;
  highlights: string[];
  includedServices: ProviderIncludedService[];
}

interface GeneratedScheduleResult {
  summary: string;
  recommendedCrewCount: number;
  planningDate: string;
  planningStartHour: number;
  planningDurationHours: number;
  phases: ProviderScheduleStep[];
  logisticsRisks: string[];
}

interface ProviderAiCopilotPanelProps {
  authHeaders: Record<string, string>;
  offers: ProviderServiceOffer[];
  requests: ProviderServiceRequest[];
  initialMode?: ProviderAiCopilotMode;
  initialOfferId?: string;
  initialRequestId?: string;
  onApplyQuoteToRequest: (payload: {
    requestId?: string;
    quoteItems: ProviderQuoteLineItem[];
    totalFcfa: number;
    notes: string;
  }) => void;
  onApplyOfferDescription: (
    offerId: string,
    patch: { description: string; includedServices: ProviderIncludedService[] },
  ) => Promise<void>;
  onSavePlanningEntry: (payload: {
    title: string;
    description: string;
    date: string;
    startHour: number;
    durationHours: number;
    location: string;
    requestId?: string;
    schedulePlan: ProviderScheduleStep[];
  }) => Promise<void>;
}

function formatFcfa(n: number): string {
  return `${new Intl.NumberFormat('fr-FR').format(Math.round(n || 0))} FCFA`;
}

export const ProviderAiCopilotPanel: React.FC<ProviderAiCopilotPanelProps> = ({
  authHeaders,
  offers,
  requests,
  initialMode = 'quote',
  initialOfferId,
  initialRequestId,
  onApplyQuoteToRequest,
  onApplyOfferDescription,
  onSavePlanningEntry,
}) => {
  const [mode, setMode] = useState<ProviderAiCopilotMode>(initialMode);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Mode 1: Quote Formulation
  const [selectedQuoteReqId, setSelectedQuoteReqId] = useState<string>(
    initialRequestId || requests[0]?.id || '',
  );
  const [quoteCustomOfferTitle, setQuoteCustomOfferTitle] = useState('');
  const [quoteCustomClient, setQuoteCustomClient] = useState('');
  const [quoteCustomEventType, setQuoteCustomEventType] = useState('');
  const [quoteCustomGuests, setQuoteCustomGuests] = useState(120);
  const [quoteCustomLocation, setQuoteCustomLocation] = useState('Dakar Plateau');
  const [quoteInstructions, setQuoteInstructions] = useState('');
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteResult, setQuoteResult] = useState<GeneratedQuoteResult | null>(null);

  // Mode 2: Service Description
  const [selectedDescOfferId, setSelectedDescOfferId] = useState<string>(
    initialOfferId || offers[0]?.id || '',
  );
  const [descCustomTitle, setDescCustomTitle] = useState('');
  const [descCustomCategory, setDescCustomCategory] = useState('Traiteur & Gastronomie');
  const [descTone, setDescTone] = useState<'CORPORATE_B2B' | 'GALA_VIP' | 'CONFERENCE'>(
    'CORPORATE_B2B',
  );
  const [descExtraNotes, setDescExtraNotes] = useState('');
  const [descLoading, setDescLoading] = useState(false);
  const [descSaving, setDescSaving] = useState(false);
  const [descResult, setDescResult] = useState<GeneratedDescriptionResult | null>(null);

  // Mode 3: Optimized Schedule
  const [selectedSchedReqId, setSelectedSchedReqId] = useState<string>(
    initialRequestId || requests[0]?.id || '',
  );
  const [schedCustomEvent, setSchedCustomEvent] = useState('');
  const [schedCustomDate, setSchedCustomDate] = useState(() =>
    new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
  );
  const [schedCustomLocation, setSchedCustomLocation] = useState('King Fahd Palace, Dakar');
  const [schedCustomGuests, setSchedCustomGuests] = useState(150);
  const [schedTeamSize, setSchedTeamSize] = useState(6);
  const [schedStartHour, setSchedStartHour] = useState('08:30');
  const [schedEndHour, setSchedEndHour] = useState('18:00');
  const [schedNotes, setSchedNotes] = useState('');
  const [schedLoading, setSchedLoading] = useState(false);
  const [schedSaving, setSchedSaving] = useState(false);
  const [schedResult, setSchedResult] = useState<GeneratedScheduleResult | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (initialOfferId) setSelectedDescOfferId(initialOfferId);
  }, [initialOfferId]);

  useEffect(() => {
    if (initialRequestId) {
      setSelectedQuoteReqId(initialRequestId);
      setSelectedSchedReqId(initialRequestId);
    }
  }, [initialRequestId]);

  const activeQuoteReq = useMemo(
    () => requests.find((r) => r.id === selectedQuoteReqId) || null,
    [requests, selectedQuoteReqId],
  );
  const activeQuoteOffer = useMemo(
    () =>
      activeQuoteReq ? offers.find((o) => o.id === activeQuoteReq.offerId) || null : null,
    [offers, activeQuoteReq],
  );

  const activeDescOffer = useMemo(
    () => offers.find((o) => o.id === selectedDescOfferId) || null,
    [offers, selectedDescOfferId],
  );

  const activeSchedReq = useMemo(
    () => requests.find((r) => r.id === selectedSchedReqId) || null,
    [requests, selectedSchedReqId],
  );

  async function handleGenerateQuote() {
    setErrorMsg('');
    setSuccessMsg('');
    setQuoteLoading(true);
    try {
      const payload = activeQuoteReq
        ? {
            offerTitle: activeQuoteReq.offerTitle,
            offerCategory: activeQuoteReq.category,
            basePriceFcfa: activeQuoteOffer?.priceFcfa || activeQuoteReq.amountFcfa,
            includedServices: activeQuoteOffer?.includedServices || [],
            clientCompany: activeQuoteReq.clientCompany,
            clientName: activeQuoteReq.clientName,
            eventType: activeQuoteReq.eventType,
            eventDate: activeQuoteReq.eventDate,
            eventLocation: activeQuoteReq.eventLocation,
            guestCount: activeQuoteReq.guestCount,
            notes: activeQuoteReq.notes,
            extraInstructions: quoteInstructions,
          }
        : {
            offerTitle: quoteCustomOfferTitle || 'Prestation Événementielle Complète',
            clientCompany: quoteCustomClient || 'Entreprise Cliente',
            eventType: quoteCustomEventType || quoteCustomOfferTitle,
            eventLocation: quoteCustomLocation,
            guestCount: quoteCustomGuests,
            extraInstructions: quoteInstructions,
          };

      const res = await fetch('/api/ai/provider-quote', {
        method: 'POST',
        headers: authHeaders,
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const { data, isHtmlOrInvalid, rawStatus } = await readApiJson<{
        quote?: GeneratedQuoteResult;
        error?: string;
      }>(res);
      if (!res.ok || !data?.quote) {
        setErrorMsg(
          data?.error ||
            (isHtmlOrInvalid
              ? `Service IA temporairement indisponible (HTTP ${rawStatus}).`
              : `Impossible de générer le devis détaillé (HTTP ${rawStatus}).`),
        );
        return;
      }
      setQuoteResult(data.quote);
    } catch {
      setErrorMsg('Erreur réseau lors de l’appel à l’assistant devis.');
    } finally {
      setQuoteLoading(false);
    }
  }

  function updateQuoteLine(
    lineId: string,
    patch: Partial<Pick<ProviderQuoteLineItem, 'label' | 'details' | 'quantity' | 'unitPriceFcfa'>>,
  ) {
    setQuoteResult((prev) => {
      if (!prev) return prev;
      const updatedLines = prev.lineItems.map((line) => {
        if (line.id !== lineId) return line;
        const nextQty = Math.max(1, Number(patch.quantity ?? line.quantity));
        const nextPu = Math.max(0, Number(patch.unitPriceFcfa ?? line.unitPriceFcfa));
        return {
          ...line,
          ...patch,
          quantity: nextQty,
          unitPriceFcfa: nextPu,
          totalFcfa: nextQty * nextPu,
        };
      });
      return {
        ...prev,
        lineItems: updatedLines,
        recommendedTotalFcfa: updatedLines.reduce((s, l) => s + l.totalFcfa, 0),
      };
    });
  }

  function removeQuoteLine(lineId: string) {
    setQuoteResult((prev) => {
      if (!prev) return prev;
      const updatedLines = prev.lineItems.filter((l) => l.id !== lineId);
      return {
        ...prev,
        lineItems: updatedLines,
        recommendedTotalFcfa: updatedLines.reduce((s, l) => s + l.totalFcfa, 0),
      };
    });
  }

  function addEmptyQuoteLine() {
    setQuoteResult((prev) => {
      if (!prev) return prev;
      const newLine: ProviderQuoteLineItem = {
        id: `qi-${Date.now()}`,
        label: 'Prestation complémentaire',
        details: 'À préciser',
        quantity: 1,
        unitPriceFcfa: 50000,
        totalFcfa: 50000,
      };
      const updatedLines = [...prev.lineItems, newLine];
      return {
        ...prev,
        lineItems: updatedLines,
        recommendedTotalFcfa: updatedLines.reduce((s, l) => s + l.totalFcfa, 0),
      };
    });
  }

  async function handleGenerateDescription() {
    setErrorMsg('');
    setSuccessMsg('');
    setDescLoading(true);
    try {
      const payload = activeDescOffer
        ? {
            title: activeDescOffer.title,
            category: activeDescOffer.category,
            locationZone: activeDescOffer.locationZone,
            capacityGuests: activeDescOffer.capacityGuests,
            currentDescription: activeDescOffer.description,
            includedServices: activeDescOffer.includedServices,
            tone: descTone,
            extraNotes: descExtraNotes,
          }
        : {
            title: descCustomTitle,
            category: descCustomCategory,
            tone: descTone,
            extraNotes: descExtraNotes,
          };

      const res = await fetch('/api/ai/provider-describe-service', {
        method: 'POST',
        headers: authHeaders,
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const { data, isHtmlOrInvalid, rawStatus } = await readApiJson<{
        proposal?: GeneratedDescriptionResult;
        error?: string;
      }>(res);
      if (!res.ok || !data?.proposal) {
        setErrorMsg(
          data?.error ||
            (isHtmlOrInvalid
              ? `Service IA temporairement indisponible (HTTP ${rawStatus}).`
              : `Impossible de générer la description de service (HTTP ${rawStatus}).`),
        );
        return;
      }
      setDescResult(data.proposal);
    } catch {
      setErrorMsg('Erreur réseau lors de la rédaction IA.');
    } finally {
      setDescLoading(false);
    }
  }

  async function handleApplyDescriptionToOffer() {
    if (!activeDescOffer || !descResult) return;
    setErrorMsg('');
    setSuccessMsg('');
    setDescSaving(true);
    try {
      await onApplyOfferDescription(activeDescOffer.id, {
        description: descResult.description,
        includedServices: descResult.includedServices,
      });
      setSuccessMsg(`Description et services inclus mis à jour sur « ${activeDescOffer.title} ».`);
    } catch {
      setErrorMsg('Impossible d’appliquer la description à l’offre.');
    } finally {
      setDescSaving(false);
    }
  }

  async function handleGenerateSchedule() {
    setErrorMsg('');
    setSuccessMsg('');
    setSchedLoading(true);
    try {
      const payload = activeSchedReq
        ? {
            eventType: activeSchedReq.eventType,
            eventDate: activeSchedReq.eventDate,
            eventLocation: activeSchedReq.eventLocation,
            guestCount: activeSchedReq.guestCount,
            offerTitle: activeSchedReq.offerTitle,
            category: activeSchedReq.category,
            notes: [activeSchedReq.notes, schedNotes].filter(Boolean).join(' · '),
            teamSize: schedTeamSize,
            startHour: schedStartHour,
            endHour: schedEndHour,
          }
        : {
            eventType: schedCustomEvent,
            eventDate: schedCustomDate,
            eventLocation: schedCustomLocation,
            guestCount: schedCustomGuests,
            offerTitle: schedCustomEvent,
            notes: schedNotes,
            teamSize: schedTeamSize,
            startHour: schedStartHour,
            endHour: schedEndHour,
          };

      const res = await fetch('/api/ai/provider-schedule', {
        method: 'POST',
        headers: authHeaders,
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const { data, isHtmlOrInvalid, rawStatus } = await readApiJson<{
        schedule?: GeneratedScheduleResult;
        error?: string;
      }>(res);
      if (!res.ok || !data?.schedule) {
        setErrorMsg(
          data?.error ||
            (isHtmlOrInvalid
              ? `Service IA temporairement indisponible (HTTP ${rawStatus}).`
              : `Impossible de générer le planning optimisé (HTTP ${rawStatus}).`),
        );
        return;
      }
      setSchedResult(data.schedule);
    } catch {
      setErrorMsg('Erreur réseau lors de la planification IA.');
    } finally {
      setSchedLoading(false);
    }
  }

  async function handlePersistScheduleToPlanning() {
    if (!schedResult) return;
    setErrorMsg('');
    setSuccessMsg('');
    setSchedSaving(true);
    try {
      const title = activeSchedReq
        ? `Régie : ${activeSchedReq.eventType} (${activeSchedReq.clientCompany})`
        : `Prestation : ${schedCustomEvent || 'Événement'}`;
      const location = activeSchedReq?.eventLocation || schedCustomLocation;
      const lines = schedResult.phases
        .map((p) => `[${p.timeSlot}] ${p.title} (${p.ownerRole}) — ${p.tasks}`)
        .join('\n');
      const fullDescription = `${schedResult.summary}\nÉquipe recommandée : ${schedResult.recommendedCrewCount} pers.\n\n${lines}`;

      await onSavePlanningEntry({
        title,
        description: fullDescription,
        date: schedResult.planningDate,
        startHour: schedResult.planningStartHour,
        durationHours: schedResult.planningDurationHours,
        location,
        requestId: activeSchedReq?.id,
        schedulePlan: schedResult.phases,
      });
      setSuccessMsg(
        `Planning optimisé enregistré dans votre agenda (${schedResult.planningDate} à ${schedResult.planningStartHour}h)${activeSchedReq ? ' et lié à la mission' : ''}.`,
      );
    } catch {
      setErrorMsg('Impossible d’enregistrer le créneau dans le planning.');
    } finally {
      setSchedSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Segmented Mode Header */}
      <div className="border border-amber-200 dark:border-amber-900/50 bg-gradient-to-r from-amber-50/80 via-white to-orange-50/60 dark:from-amber-950/30 dark:via-gray-900 dark:to-gray-900 rounded-2xl p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-gray-950 flex items-center justify-center shadow-sm">
              <SlidersHorizontal className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
                Assistant IA Prestataire Événementiel
              </h3>
              <p className="text-xs text-gray-600 dark:text-gray-400">
                Chiffrage de devis détaillés, rédaction commerciale et rétroplannings opérationnels
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800">
            <button
              type="button"
              onClick={() => {
                setMode('quote');
                setErrorMsg('');
                setSuccessMsg('');
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
                mode === 'quote'
                  ? 'bg-amber-400 text-gray-950 font-bold shadow-sm'
                  : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-900'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Devis détaillés
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('describe');
                setErrorMsg('');
                setSuccessMsg('');
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
                mode === 'describe'
                  ? 'bg-amber-400 text-gray-950 font-bold shadow-sm'
                  : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Descriptions services
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('schedule');
                setErrorMsg('');
                setSuccessMsg('');
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
                mode === 'schedule'
                  ? 'bg-amber-400 text-gray-950 font-bold shadow-sm'
                  : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-900'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              Plannings optimisés
            </button>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {successMsg}
        </div>
      )}

      {/* MODE 1: FORMULATION DE DEVIS DÉTAILLÉS */}
      {mode === 'quote' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-2xl p-5 space-y-4 h-fit">
            <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100">
              Paramètres du devis
            </h4>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Demande client cible
              </label>
              <select
                value={selectedQuoteReqId}
                onChange={(e) => setSelectedQuoteReqId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-xl"
              >
                {requests.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.clientCompany} — {r.eventType} ({r.guestCount} pers.)
                  </option>
                ))}
                <option value="">Saisie manuelle hors demande</option>
              </select>
            </div>

            {activeQuoteReq ? (
              <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 text-xs space-y-1">
                <div className="font-bold text-gray-900 dark:text-gray-100">
                  {activeQuoteReq.offerTitle}
                </div>
                <div className="text-gray-500 dark:text-gray-400">
                  {activeQuoteReq.eventDate} · {activeQuoteReq.eventLocation} ·{' '}
                  {activeQuoteReq.guestCount} invités
                </div>
                <div className="font-mono text-amber-700 dark:text-amber-300 font-semibold">
                  Base estimée : {formatFcfa(activeQuoteReq.amountFcfa)}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <input
                  type="text"
                  value={quoteCustomClient}
                  onChange={(e) => setQuoteCustomClient(e.target.value)}
                  placeholder="Entreprise cliente (ex: Orange Finances)"
                  className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 rounded-xl"
                />
                <input
                  type="text"
                  value={quoteCustomEventType}
                  onChange={(e) => setQuoteCustomEventType(e.target.value)}
                  placeholder="Type d'événement (ex: Dîner de gala 200 pers.)"
                  className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 rounded-xl"
                />
                <input
                  type="text"
                  value={quoteCustomOfferTitle}
                  onChange={(e) => setQuoteCustomOfferTitle(e.target.value)}
                  placeholder="Prestation proposée"
                  className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 rounded-xl"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={10}
                    value={quoteCustomGuests}
                    onChange={(e) => setQuoteCustomGuests(Number(e.target.value))}
                    placeholder="Invités"
                    className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 rounded-xl"
                  />
                  <input
                    type="text"
                    value={quoteCustomLocation}
                    onChange={(e) => setQuoteCustomLocation(e.target.value)}
                    placeholder="Lieu"
                    className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 rounded-xl"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Directives de chiffrage (optionnel)
              </label>
              <textarea
                rows={3}
                value={quoteInstructions}
                onChange={(e) => setQuoteInstructions(e.target.value)}
                placeholder="Ex: inclure groupe électrogène de secours, équipe montage J-1 et remise 5% fidélité B2B..."
                className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-xl"
              />
            </div>

            <button
              type="button"
              disabled={quoteLoading}
              onClick={() => void handleGenerateQuote()}
              className="w-full py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-500 disabled:opacity-60 text-gray-950 text-xs font-bold inline-flex items-center justify-center gap-2 transition"
            >
              {quoteLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Chiffrage en cours...
                </>
              ) : (
                <>
                  <FileSpreadsheet className="w-4 h-4" />
                  Formuler le devis détaillé
                </>
              )}
            </button>
          </div>

          <div className="lg:col-span-8 border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-2xl p-5 space-y-4">
            {!quoteResult ? (
              <div className="py-12 text-center space-y-2">
                <FileSpreadsheet className="w-8 h-8 text-amber-500 mx-auto" />
                <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                  Aucun devis structuré généré
                </div>
                <p className="text-xs text-gray-500 max-w-md mx-auto">
                  Sélectionnez une demande client puis cliquez sur « Formuler le devis détaillé » pour obtenir des postes chiffrés et conditions B2B.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-gray-100 dark:border-gray-800">
                  <div>
                    <div className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                      Proposition détaillée générée
                    </div>
                    <p className="text-xs text-gray-600 dark:text-gray-300 mt-0.5">
                      {quoteResult.summary}
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-gray-400">Total net estimé</div>
                    <div className="font-display text-lg font-bold tabular-nums text-orange-600 dark:text-orange-400">
                      {formatFcfa(quoteResult.recommendedTotalFcfa)}
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto border border-gray-200 dark:border-gray-800 rounded-xl">
                  <table className="w-full text-xs">
                    <thead className="bg-gray-50 dark:bg-gray-800/60 text-left text-gray-500 uppercase">
                      <tr>
                        <th className="py-2 px-3">Poste / Désignation</th>
                        <th className="py-2 px-2 w-16 text-center">Qté</th>
                        <th className="py-2 px-2 w-28 text-right">PU (FCFA)</th>
                        <th className="py-2 px-3 w-28 text-right">Total</th>
                        <th className="py-2 px-2 w-8" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                      {quoteResult.lineItems.map((line) => (
                        <tr key={line.id}>
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              value={line.label}
                              onChange={(e) => updateQuoteLine(line.id, { label: e.target.value })}
                              className="w-full font-semibold bg-transparent border-b border-transparent focus:border-amber-400 outline-none text-gray-900 dark:text-gray-100"
                            />
                            <input
                              type="text"
                              value={line.details || ''}
                              onChange={(e) => updateQuoteLine(line.id, { details: e.target.value })}
                              className="w-full text-[11px] text-gray-500 bg-transparent outline-none mt-0.5"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              min={1}
                              value={line.quantity}
                              onChange={(e) =>
                                updateQuoteLine(line.id, { quantity: Number(e.target.value) })
                              }
                              className="w-full text-center font-mono px-1.5 py-1 rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              min={0}
                              step={1000}
                              value={line.unitPriceFcfa}
                              onChange={(e) =>
                                updateQuoteLine(line.id, { unitPriceFcfa: Number(e.target.value) })
                              }
                              className="w-full text-right font-mono px-1.5 py-1 rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950"
                            />
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold whitespace-nowrap">
                            {formatFcfa(line.totalFcfa)}
                          </td>
                          <td className="py-2 px-2 text-center">
                            <button
                              type="button"
                              onClick={() => removeQuoteLine(line.id)}
                              title="Supprimer ligne"
                              className="text-gray-400 hover:text-rose-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={addEmptyQuoteLine}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold hover:bg-gray-50 dark:hover:bg-gray-800"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Ajouter une ligne
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800">
                    <div className="font-semibold text-gray-700 dark:text-gray-300 mb-1">
                      Modalités de règlement
                    </div>
                    <p className="text-gray-600 dark:text-gray-400">{quoteResult.paymentTerms}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800">
                    <div className="font-semibold text-gray-700 dark:text-gray-300 mb-1">
                      Logistique & Accès
                    </div>
                    <p className="text-gray-600 dark:text-gray-400">
                      {quoteResult.logisticsConditions}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
                  <button
                    type="button"
                    onClick={() => {
                      const combinedNotes = [
                        quoteResult.quoteNotes,
                        `Règlement : ${quoteResult.paymentTerms}`,
                        quoteResult.logisticsConditions
                          ? `Logistique : ${quoteResult.logisticsConditions}`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' | ');
                      onApplyQuoteToRequest({
                        requestId: activeQuoteReq?.id,
                        quoteItems: quoteResult.lineItems,
                        totalFcfa: quoteResult.recommendedTotalFcfa,
                        notes: combinedNotes,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-gray-950 text-xs font-bold shadow-sm"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {activeQuoteReq
                      ? `Appliquer à la demande de ${activeQuoteReq.clientCompany}`
                      : 'Charger dans l’éditeur de devis'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* MODE 2: RÉDACTION DE DESCRIPTIONS DE SERVICES ÉVÉNEMENTIELS */}
      {mode === 'describe' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-2xl p-5 space-y-4 h-fit">
            <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100">
              Service à valoriser
            </h4>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Prestation du catalogue
              </label>
              <select
                value={selectedDescOfferId}
                onChange={(e) => setSelectedDescOfferId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-xl"
              >
                {offers.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.title} ({o.category})
                  </option>
                ))}
                <option value="">Nouvelle description libre</option>
              </select>
            </div>

            {!activeDescOffer && (
              <div className="space-y-2.5">
                <input
                  type="text"
                  value={descCustomTitle}
                  onChange={(e) => setDescCustomTitle(e.target.value)}
                  placeholder="Titre du service (ex: Traiteur VIP 300 couverts)"
                  className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 rounded-xl"
                />
                <input
                  type="text"
                  value={descCustomCategory}
                  onChange={(e) => setDescCustomCategory(e.target.value)}
                  placeholder="Catégorie événementielle"
                  className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 rounded-xl"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Positionnement éditorial
              </label>
              <select
                value={descTone}
                onChange={(e) =>
                  setDescTone(e.target.value as 'CORPORATE_B2B' | 'GALA_VIP' | 'CONFERENCE')
                }
                className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-xl"
              >
                <option value="CORPORATE_B2B">Corporate B2B (fiabilité & ROI)</option>
                <option value="GALA_VIP">Gala & Réception VIP (prestige)</option>
                <option value="CONFERENCE">Conférence & Séminaire (technique)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Atouts à souligner (optionnel)
              </label>
              <textarea
                rows={3}
                value={descExtraNotes}
                onChange={(e) => setDescExtraNotes(e.target.value)}
                placeholder="Ex: matériel certifié dernière génération, personnel bilingue, couverture Dakar et Saly..."
                className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-xl"
              />
            </div>

            <button
              type="button"
              disabled={descLoading}
              onClick={() => void handleGenerateDescription()}
              className="w-full py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-500 disabled:opacity-60 text-gray-950 text-xs font-bold inline-flex items-center justify-center gap-2 transition"
            >
              {descLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Rédaction en cours...
                </>
              ) : (
                <>
                  <FileText className="w-4 h-4" />
                  Rédiger la fiche service
                </>
              )}
            </button>
          </div>

          <div className="lg:col-span-8 border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-2xl p-5 space-y-4">
            {!descResult ? (
              <div className="py-12 text-center space-y-2">
                <FileText className="w-8 h-8 text-amber-500 mx-auto" />
                <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                  Prêt à enrichir votre catalogue
                </div>
                <p className="text-xs text-gray-500 max-w-md mx-auto">
                  Générez une accroche commerciale, une description détaillée et les postes inclus techniques prêts à être publiés.
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <div className="text-xs font-bold text-amber-700 dark:text-amber-300 uppercase">
                    {descResult.headline}
                  </div>
                  <p className="text-sm leading-relaxed text-gray-800 dark:text-gray-200 bg-gray-50 dark:bg-gray-950 p-4 rounded-xl border border-gray-200 dark:border-gray-800">
                    {descResult.description}
                  </p>
                </div>

                {descResult.highlights.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {descResult.highlights.map((h, i) => (
                      <span
                        key={i}
                        className="px-3 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs font-medium text-emerald-800 dark:text-emerald-200"
                      >
                        {h}
                      </span>
                    ))}
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase text-gray-500">
                    Services inclus générés ({descResult.includedServices.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {descResult.includedServices.map((srv) => (
                      <div
                        key={srv.id}
                        className="p-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950"
                      >
                        <div className="text-xs font-bold text-gray-900 dark:text-gray-100">
                          {srv.name}
                        </div>
                        <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                          {srv.details}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {activeDescOffer && (
                  <div className="flex justify-end pt-2 border-t border-gray-100 dark:border-gray-800">
                    <button
                      type="button"
                      disabled={descSaving}
                      onClick={() => void handleApplyDescriptionToOffer()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm"
                    >
                      {descSaving ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      Appliquer à « {activeDescOffer.title} »
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* MODE 3: PLANNING DE PRESTATION OPTIMISÉ */}
      {mode === 'schedule' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-2xl p-5 space-y-4 h-fit">
            <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100">
              Cadrage logistique
            </h4>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Mission / Demande associée
              </label>
              <select
                value={selectedSchedReqId}
                onChange={(e) => setSelectedSchedReqId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-xl"
              >
                {requests.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.eventDate} · {r.clientCompany} ({r.eventType})
                  </option>
                ))}
                <option value="">Planifier un événement libre</option>
              </select>
            </div>

            {!activeSchedReq && (
              <div className="space-y-2.5">
                <input
                  type="text"
                  value={schedCustomEvent}
                  onChange={(e) => setSchedCustomEvent(e.target.value)}
                  placeholder="Nom de l'événement (ex: Forum Énergie)"
                  className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 rounded-xl"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={schedCustomDate}
                    onChange={(e) => setSchedCustomDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 rounded-xl"
                  />
                  <input
                    type="number"
                    min={10}
                    value={schedCustomGuests}
                    onChange={(e) => setSchedCustomGuests(Number(e.target.value))}
                    placeholder="Invités"
                    className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 rounded-xl"
                  />
                </div>
                <input
                  type="text"
                  value={schedCustomLocation}
                  onChange={(e) => setSchedCustomLocation(e.target.value)}
                  placeholder="Lieu"
                  className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 rounded-xl"
                />
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">
                  Équipe
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={schedTeamSize}
                  onChange={(e) => setSchedTeamSize(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-xs font-mono border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">
                  Début
                </label>
                <input
                  type="text"
                  value={schedStartHour}
                  onChange={(e) => setSchedStartHour(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs font-mono border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">
                  Fin
                </label>
                <input
                  type="text"
                  value={schedEndHour}
                  onChange={(e) => setSchedEndHour(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs font-mono border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Contraintes terrain (optionnel)
              </label>
              <textarea
                rows={2}
                value={schedNotes}
                onChange={(e) => setSchedNotes(e.target.value)}
                placeholder="Ex: accès monte-charge uniquement avant 07h30, balance son avant arrivée VIP..."
                className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-xl"
              />
            </div>

            <button
              type="button"
              disabled={schedLoading}
              onClick={() => void handleGenerateSchedule()}
              className="w-full py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-500 disabled:opacity-60 text-gray-950 text-xs font-bold inline-flex items-center justify-center gap-2 transition"
            >
              {schedLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Optimisation en cours...
                </>
              ) : (
                <>
                  <Calendar className="w-4 h-4" />
                  Suggérer un planning optimisé
                </>
              )}
            </button>
          </div>

          <div className="lg:col-span-8 border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-2xl p-5 space-y-4">
            {!schedResult ? (
              <div className="py-12 text-center space-y-2">
                <Clock className="w-8 h-8 text-amber-500 mx-auto" />
                <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                  Feuille de route & rétroplanning IA
                </div>
                <p className="text-xs text-gray-500 max-w-md mx-auto">
                  Obtenez un séquençage optimisé de l’installation au démontage avec responsables, marges tampons et alertes logistiques.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-gray-100 dark:border-gray-800">
                  <div className="space-y-0.5">
                    <div className="text-xs font-bold text-amber-700 dark:text-amber-300">
                      Séquençage opérationnel recommandé
                    </div>
                    <p className="text-xs text-gray-600 dark:text-gray-300">{schedResult.summary}</p>
                  </div>
                  <div className="flex items-center gap-3 text-xs font-mono">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold">
                      <Users className="w-3.5 h-3.5" />
                      {schedResult.recommendedCrewCount} agents
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 font-semibold">
                      <MapPin className="w-3.5 h-3.5" />
                      {schedResult.planningDate}
                    </span>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {schedResult.phases.map((step) => (
                    <div
                      key={step.id}
                      className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                    >
                      <div className="space-y-1 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200">
                            {step.timeSlot}
                          </span>
                          <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                            {step.phaseLabel}
                          </span>
                          <span className="text-xs font-bold text-gray-900 dark:text-gray-100">
                            {step.title}
                          </span>
                        </div>
                        <p className="text-xs text-gray-600 dark:text-gray-300">{step.tasks}</p>
                        <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                          Contrôle : {step.checkpoint}
                        </div>
                      </div>
                      <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 shrink-0">
                        {step.ownerRole}
                      </span>
                    </div>
                  ))}
                </div>

                {schedResult.logisticsRisks.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Points de vigilance logistique
                    </div>
                    <ul className="list-disc list-inside text-xs text-amber-900 dark:text-amber-200 space-y-0.5">
                      {schedResult.logisticsRisks.map((risk, idx) => (
                        <li key={idx}>{risk}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="flex justify-end pt-2 border-t border-gray-100 dark:border-gray-800">
                  <button
                    type="button"
                    disabled={schedSaving}
                    onClick={() => void handlePersistScheduleToPlanning()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm"
                  >
                    {schedSaving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Calendar className="w-3.5 h-3.5" />
                    )}
                    Enregistrer dans le Planning
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
