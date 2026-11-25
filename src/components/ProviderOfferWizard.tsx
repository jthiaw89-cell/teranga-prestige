import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Check,
  Edit3,
  ImagePlus,
  Loader2,
  MapPin,
  Plus,
  Save,
  SlidersHorizontal,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { buildAuthHeaders } from '../lib/authHeaders';
import serviceTraiteurImg from '../assets/images/service_traiteur_gala_1794941483603.jpg';
import serviceDjImg from '../assets/images/service_dj_sonorisation_1794941483737.jpg';
import serviceDecorImg from '../assets/images/service_decor_scenographie_1794941483444.jpg';
import type {
  ProviderIncludedService,
  ProviderOfferStatus,
  ProviderServiceOffer,
} from '../types';

export const PROVIDER_STUDIO_COVERS = [
  { label: 'Traiteur & Gastronomie', url: serviceTraiteurImg },
  { label: 'Animateur DJ & Sonorisation', url: serviceDjImg },
  { label: 'Scénographie & Décor', url: serviceDecorImg },
];

export const PROVIDER_CATEGORIES = [
  'Traiteur & Gastronomie',
  'Animateur & DJ',
  'Sonorisation & Éclairage',
  'Décoration & Scénographie',
  'Conférence & Séminaire',
  'Photographie & Vidéo',
  'Sécurité & Protocole',
  'Logistique & Chapiteaux',
];

export interface ProviderOfferDraft {
  id?: string;
  title: string;
  category: string;
  priceFcfa: number;
  referencePriceFcfa?: number;
  description: string;
  locationZone: string;
  capacityGuests: number;
  includedServices: ProviderIncludedService[];
  images: string[];
  status: ProviderOfferStatus;
}

interface Props {
  initialOffer?: ProviderServiceOffer | null;
  saving?: boolean;
  openAiAssistant?: boolean;
  authHeaders?: Record<string, string>;
  onCancel: () => void;
  onSave: (draft: ProviderOfferDraft, status: ProviderOfferStatus) => Promise<void>;
}

function createEmptyService(): ProviderIncludedService {
  return {
    id: `ps-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    name: '',
    details: '',
  };
}

async function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxWidth = 960;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = reject;
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export const ProviderOfferWizard: React.FC<Props> = ({
  initialOffer,
  saving = false,
  openAiAssistant = false,
  authHeaders,
  onCancel,
  onSave,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [formError, setFormError] = useState('');
  const [imageUrlInput, setImageUrlInput] = useState('');
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  // AI Assistant state
  const [aiOpen, setAiOpen] = useState<boolean>(openAiAssistant);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiZone, setAiZone] = useState('Dakar, Diamniadio, Saly');
  const [aiCapacity, setAiCapacity] = useState<number>(150);
  const [aiBudgetHint, setAiBudgetHint] = useState<string>('');
  const [aiRefineText, setAiRefineText] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiSuccess, setAiSuccess] = useState('');

  const [draft, setDraft] = useState<ProviderOfferDraft>(() => {
    if (initialOffer) {
      return {
        id: initialOffer.id,
        title: initialOffer.title,
        category: initialOffer.category,
        priceFcfa: initialOffer.priceFcfa,
        referencePriceFcfa: initialOffer.referencePriceFcfa,
        description: initialOffer.description,
        locationZone: initialOffer.locationZone,
        capacityGuests: initialOffer.capacityGuests,
        includedServices: structuredClone(initialOffer.includedServices),
        images: [...initialOffer.images],
        status: initialOffer.status,
      };
    }

    return {
      title: '',
      category: PROVIDER_CATEGORIES[0],
      priceFcfa: 250000,
      referencePriceFcfa: undefined,
      description: '',
      locationZone: 'Dakar, Thiès, Saly',
      capacityGuests: 100,
      includedServices: [createEmptyService()],
      images: [],
      status: 'DRAFT',
    };
  });

  function addService() {
    setDraft((prev) => ({
      ...prev,
      includedServices: [...prev.includedServices, createEmptyService()],
    }));
  }

  function removeService(serviceId: string) {
    setDraft((prev) => ({
      ...prev,
      includedServices: prev.includedServices.filter((s) => s.id !== serviceId),
    }));
  }

  function updateService(serviceId: string, patch: Partial<ProviderIncludedService>) {
    setDraft((prev) => ({
      ...prev,
      includedServices: prev.includedServices.map((s) =>
        s.id === serviceId ? { ...s, ...patch } : s,
      ),
    }));
  }

  async function handleImageFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    const remaining = Math.max(0, 4 - draft.images.length);
    const slice = Array.from(files).slice(0, remaining);
    const compressed: string[] = [];
    for (const f of slice) {
      try {
        const dataUrl = await compressImageToDataUrl(f);
        compressed.push(dataUrl);
      } catch {
        // ignore invalid image
      }
    }
    if (compressed.length > 0) {
      setDraft((prev) => ({ ...prev, images: [...prev.images, ...compressed].slice(0, 4) }));
    }
  }

  function handleAddImageUrl() {
    const clean = imageUrlInput.trim();
    if (!clean || draft.images.length >= 4) return;
    setDraft((prev) => ({ ...prev, images: [...prev.images, clean].slice(0, 4) }));
    setImageUrlInput('');
  }

  function handleRemoveImage(idx: number) {
    setDraft((prev) => ({ ...prev, images: prev.images.filter((_, i) => i !== idx) }));
  }

  async function handleSubmitOffer(targetStatus: ProviderOfferStatus) {
    setFormError('');
    if (!draft.title.trim()) {
      setFormError('Veuillez renseigner le nom de l’événement / prestation à l’étape 1.');
      setStep(1);
      return;
    }
    await onSave(draft, targetStatus);
  }

  function resolveProviderCoverByKey(coverKey?: string): string {
    if (coverKey === 'dj') return PROVIDER_STUDIO_COVERS[1].url;
    if (coverKey === 'decor') return PROVIDER_STUDIO_COVERS[2].url;
    return PROVIDER_STUDIO_COVERS[0].url;
  }

  async function handleGenerateWithAi() {
    if (!aiPrompt.trim()) {
      setAiError('Décrivez la prestation événementielle ou B2B à générer.');
      return;
    }
    setAiError('');
    setAiSuccess('');
    setAiLoading(true);
    try {
      const headers = { ...buildAuthHeaders('provider'), ...(authHeaders || {}) };
      const res = await fetch('/api/ai/generate-offer', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          prompt: aiPrompt.trim(),
          category: draft.category,
          locationZone: aiZone.trim() || draft.locationZone,
          capacityGuests: aiCapacity || draft.capacityGuests,
          budgetHintFcfa: aiBudgetHint ? Number(aiBudgetHint) : undefined,
        }),
      });
      const data = (await res.json()) as {
        draft?: ProviderOfferDraft & { coverKey?: string };
        error?: string;
      };
      if (!res.ok || !data.draft) {
        setAiError(data.error || 'Génération IA impossible pour le moment.');
        return;
      }
      const generated = data.draft;
      const suggestedCover = resolveProviderCoverByKey(generated.coverKey);
      setDraft((prev) => ({
        ...prev,
        title: generated.title || prev.title,
        category: generated.category || prev.category,
        priceFcfa: generated.priceFcfa ?? prev.priceFcfa,
        referencePriceFcfa: generated.referencePriceFcfa,
        description: generated.description || prev.description,
        locationZone: generated.locationZone || prev.locationZone,
        capacityGuests: generated.capacityGuests ?? prev.capacityGuests,
        includedServices:
          Array.isArray(generated.includedServices) && generated.includedServices.length > 0
            ? generated.includedServices
            : prev.includedServices,
        images: prev.images.length > 0 ? prev.images : [suggestedCover],
      }));
      setAiSuccess(
        `Prestation structurée par l’IA (${generated.includedServices?.length || 0} services inclus).`,
      );
    } catch {
      setAiError('Connexion au service IA impossible.');
    } finally {
      setAiLoading(false);
    }
  }

  async function handleRefineWithAi() {
    if (!aiRefineText.trim()) return;
    setAiError('');
    setAiSuccess('');
    setAiLoading(true);
    try {
      const headers = { ...buildAuthHeaders('provider'), ...(authHeaders || {}) };
      const res = await fetch('/api/ai/refine-draft', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          kind: 'offer',
          draft,
          instruction: aiRefineText.trim(),
        }),
      });
      const data = (await res.json()) as {
        draft?: ProviderOfferDraft & { coverKey?: string };
        error?: string;
      };
      if (!res.ok || !data.draft) {
        setAiError(data.error || 'Affinage IA impossible.');
        return;
      }
      const refined = data.draft;
      setDraft((prev) => ({
        ...prev,
        title: refined.title || prev.title,
        category: refined.category || prev.category,
        priceFcfa: refined.priceFcfa ?? prev.priceFcfa,
        referencePriceFcfa: refined.referencePriceFcfa,
        description: refined.description || prev.description,
        locationZone: refined.locationZone || prev.locationZone,
        capacityGuests: refined.capacityGuests ?? prev.capacityGuests,
        includedServices:
          Array.isArray(refined.includedServices) && refined.includedServices.length > 0
            ? refined.includedServices
            : prev.includedServices,
      }));
      setAiRefineText('');
      setAiSuccess('Fiche prestation mise à jour par l’IA.');
    } catch {
      setAiError('Connexion au service IA impossible.');
    } finally {
      setAiLoading(false);
    }
  }

  const steps: { id: 1 | 2 | 3 | 4; label: string }[] = [
    { id: 1, label: '1. Détails' },
    { id: 2, label: '2. Prestation & logistique' },
    { id: 3, label: '3. Médias & visuels' },
    { id: 4, label: '4. Publication' },
  ];

  const coverPreview = draft.images[0] || PROVIDER_STUDIO_COVERS[0].url;

  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-sm overflow-hidden">
      {/* Top 4-Step Tab Navigation */}
      <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
        {steps.map((s) => {
          const isActive = step === s.id;
          const isCompleted = step > s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setStep(s.id)}
              className={`py-3.5 px-4 text-xs sm:text-sm font-semibold text-center border-b-2 transition-colors whitespace-nowrap ${
                isActive
                  ? 'border-orange-500 text-orange-600 dark:text-orange-400'
                  : isCompleted
                  ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
                  : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
              }`}
            >
              {s.label}
            </button>
          );
        })}
      </div>

      {formError && (
        <div className="mx-6 mt-5 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {formError}
        </div>
      )}

      {/* Assistant IA Prestataire */}
      <div className="mx-6 mt-5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 overflow-hidden">
        <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-amber-500 text-gray-950 flex items-center justify-center shrink-0">
              <Briefcase className="w-4 h-4" />
            </div>
            <span className="text-xs sm:text-sm font-bold text-gray-900 dark:text-gray-100">
              Assistant IA — Concepteur de prestations
            </span>
          </div>
          <button
            type="button"
            onClick={() => setAiOpen((o) => !o)}
            className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-gray-900 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-900/30 transition"
          >
            {aiOpen ? 'Masquer l’assistant' : 'Ouvrir l’assistant IA'}
          </button>
        </div>

        {aiOpen && (
          <div className="px-4 pb-4 pt-2 border-t border-amber-200/70 dark:border-amber-900/40 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {[
                'Traiteur Gala Corporate VIP (200 personnes)',
                'Sonorisation, LED & Régie Conférence CICAD',
                'Scénographie & Décoration Sommet Économique',
                'Pause-café & Déjeuner Séminaire Entreprise',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAiPrompt(preset)}
                  className="px-2.5 py-1 rounded-lg border border-amber-200 dark:border-amber-800 bg-white dark:bg-gray-900 hover:border-amber-400 text-[11px] font-medium text-gray-700 dark:text-gray-300"
                >
                  {preset}
                </button>
              ))}
            </div>

            <textarea
              rows={2}
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              placeholder="Décrivez la prestation souhaitée (type d’événement, équipements inclus, zone, budget)..."
              className="w-full px-3.5 py-2 text-xs sm:text-sm border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-xl focus:outline-none focus:border-amber-500"
            />

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
              <div className="sm:col-span-4">
                <input
                  type="text"
                  value={aiZone}
                  onChange={(e) => setAiZone(e.target.value)}
                  placeholder="Zone (Dakar, Saly...)"
                  aria-label="Zone d'intervention"
                  className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <input
                  type="number"
                  min={10}
                  value={aiCapacity}
                  onChange={(e) => setAiCapacity(Number(e.target.value) || 50)}
                  placeholder="Invités"
                  aria-label="Capacité invités"
                  className="w-full px-3 py-2 text-xs font-mono border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                />
              </div>
              <div className="sm:col-span-3">
                <input
                  type="number"
                  min={0}
                  step={10000}
                  value={aiBudgetHint}
                  onChange={(e) => setAiBudgetHint(e.target.value)}
                  placeholder="Budget cible FCFA"
                  aria-label="Budget indicatif"
                  className="w-full px-3 py-2 text-xs font-mono border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                />
              </div>
              <div className="sm:col-span-3 flex justify-end">
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => void handleGenerateWithAi()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-500 text-gray-950 text-xs font-bold shadow-sm disabled:opacity-50 transition whitespace-nowrap"
                >
                  {aiLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                  )}
                  {aiLoading ? 'Génération...' : 'Générer l’offre'}
                </button>
              </div>
            </div>

            {(draft.title.trim() || draft.includedServices.some((s) => s.name.trim())) && (
              <div className="pt-2 border-t border-amber-200/60 dark:border-amber-900/40 flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={aiRefineText}
                  onChange={(e) => setAiRefineText(e.target.value)}
                  placeholder="Affiner l’offre (ex. Adapte pour 300 convives avec service VIP...)"
                  className="flex-1 px-3 py-1.5 text-xs border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-lg"
                />
                <button
                  type="button"
                  disabled={aiLoading || !aiRefineText.trim()}
                  onClick={() => void handleRefineWithAi()}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-gray-900 hover:bg-amber-100 dark:hover:bg-amber-900/30 text-xs font-semibold text-amber-800 dark:text-amber-300 disabled:opacity-50 whitespace-nowrap"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Affiner
                </button>
              </div>
            )}

            {aiError && (
              <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {aiError}
              </div>
            )}

            {aiSuccess && (
              <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <Check className="w-4 h-4 shrink-0" />
                  {aiSuccess}
                </span>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="text-emerald-800 dark:text-emerald-200 underline whitespace-nowrap"
                >
                  Voir les services inclus
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="p-6 sm:p-8 space-y-6">
        {/* ÉTAPE 1 : DÉTAILS */}
        {step === 1 && (
          <div className="max-w-4xl mx-auto space-y-5">
            <div>
              <label className="block text-xs font-semibold text-gray-800 dark:text-gray-200 mb-1.5">
                Nom de l’événement / prestation <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={draft.title}
                onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                placeholder="Ex. Sonorisation complète pour conférence ou Traiteur Gala VIP"
                className="w-full px-4 py-2.5 text-sm border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-xl focus:outline-none focus:border-orange-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-800 dark:text-gray-200 mb-1.5">
                Catégorie <span className="text-rose-500">*</span>
              </label>
              <select
                value={draft.category}
                onChange={(e) => setDraft((p) => ({ ...p, category: e.target.value }))}
                className="w-full px-4 py-2.5 text-sm border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-xl focus:outline-none focus:border-orange-500"
              >
                {PROVIDER_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-800 dark:text-gray-200 mb-1.5">
                  Tarif indicatif « à partir de » (FCFA)
                </label>
                <input
                  type="number"
                  min={0}
                  step={5000}
                  value={draft.priceFcfa}
                  onChange={(e) => setDraft((p) => ({ ...p, priceFcfa: Number(e.target.value) }))}
                  placeholder="Ex. 250000"
                  className="w-full px-4 py-2.5 text-sm font-mono border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-xl focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-800 dark:text-gray-200 mb-1.5">
                  Prix de référence barré (FCFA){' '}
                  <span className="font-normal text-gray-400">Optionnel</span>
                </label>
                <input
                  type="number"
                  min={0}
                  step={5000}
                  value={draft.referencePriceFcfa ?? ''}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      referencePriceFcfa: e.target.value ? Number(e.target.value) : undefined,
                    }))
                  }
                  placeholder="Ex. 300000"
                  className="w-full px-4 py-2.5 text-sm font-mono border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-xl focus:outline-none focus:border-orange-500"
                />
              </div>
            </div>
          </div>
        )}

        {/* ÉTAPE 2 : PRESTATION & LOGISTIQUE (SANS DATE DE DÉBUT NI DATE DE FIN) */}
        {step === 2 && (
          <div className="max-w-4xl mx-auto space-y-6">
            <h3 className="text-base font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
              <Briefcase className="w-5 h-5 text-orange-500" />
              Prestation & logistique
            </h3>

            <div>
              <label className="block text-xs font-semibold text-gray-800 dark:text-gray-200 mb-1.5">
                Description et bénéfices client
              </label>
              <textarea
                rows={4}
                value={draft.description}
                onChange={(e) => setDraft((p) => ({ ...p, description: e.target.value }))}
                placeholder="Décrivez votre prestation événementielle, les équipements fournis, la qualité de service et les bénéfices pour les organisateurs..."
                className="w-full px-4 py-3 text-sm border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-xl focus:outline-none focus:border-orange-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-800 dark:text-gray-200 mb-1.5">
                  Lieu / zone d’intervention
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={draft.locationZone}
                    onChange={(e) => setDraft((p) => ({ ...p, locationZone: e.target.value }))}
                    placeholder="Ex. Dakar, Thiès, Diamniadio, Saly"
                    className="w-full pl-10 pr-4 py-2.5 text-sm border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-xl focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-800 dark:text-gray-200 mb-1.5">
                  Capacité / nombre de participants
                </label>
                <div className="relative">
                  <Users className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="number"
                    min={10}
                    value={draft.capacityGuests}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, capacityGuests: Number(e.target.value) || 0 }))
                    }
                    placeholder="100"
                    className="w-full pl-10 pr-4 py-2.5 text-sm font-mono border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-xl focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>
            </div>

            {/* Services inclus */}
            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                Services inclus ({draft.includedServices.length})
              </h4>
              <button
                type="button"
                onClick={addService}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-500 text-gray-950 text-xs font-bold shadow-sm transition whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Ajouter un service
              </button>
            </div>

            <div className="space-y-3">
              {draft.includedServices.length === 0 ? (
                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
                  Aucun service.
                </div>
              ) : (
                draft.includedServices.map((srv, idx) => (
                  <div
                    key={srv.id}
                    className="border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950 rounded-2xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-start"
                  >
                    <div className="md:col-span-5">
                      <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                        Service {idx + 1}
                      </label>
                      <input
                        type="text"
                        value={srv.name}
                        onChange={(e) => updateService(srv.id, { name: e.target.value })}
                        placeholder="Ex. Installation son et lumière"
                        className="w-full px-3.5 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 rounded-xl"
                      />
                    </div>
                    <div className="md:col-span-6">
                      <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                        Détails
                      </label>
                      <textarea
                        rows={2}
                        value={srv.details}
                        onChange={(e) => updateService(srv.id, { details: e.target.value })}
                        placeholder="Matériel, durée, options..."
                        className="w-full px-3.5 py-2 text-sm border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 rounded-xl"
                      />
                    </div>
                    <div className="md:col-span-1 flex md:justify-end md:pt-6">
                      <button
                        type="button"
                        onClick={() => removeService(srv.id)}
                        title="Supprimer ce service"
                        className="p-2 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20 transition"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ÉTAPE 3 : MÉDIAS & VISUELS */}
        {step === 3 && (
          <div className="max-w-4xl mx-auto space-y-5">
            <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">
              Médias & visuels de présentation
            </h3>

            <div>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                className="hidden"
                onChange={(e) => void handleImageFiles(e.target.files)}
              />
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 hover:bg-gray-50 dark:hover:bg-gray-800 text-xs font-semibold text-gray-800 dark:text-gray-200 shadow-sm"
              >
                <Upload className="w-4 h-4" />
                Importer des photos
              </button>
            </div>

            <div
              onClick={() => imageInputRef.current?.click()}
              className="border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-2xl p-8 text-center cursor-pointer hover:border-orange-400 dark:hover:border-orange-500 transition bg-gray-50/40 dark:bg-gray-950/40"
            >
              <ImagePlus className="w-8 h-8 text-orange-500 mx-auto mb-2" />
              <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                PNG, JPG ou WebP · jusqu’à 4 images
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={imageUrlInput}
                onChange={(e) => setImageUrlInput(e.target.value)}
                placeholder="Ajouter une image par URL (https://...)"
                className="flex-1 px-4 py-2.5 text-sm border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 rounded-xl"
              />
              <button
                type="button"
                onClick={handleAddImageUrl}
                className="px-4 py-2.5 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-xs font-semibold text-gray-800 dark:text-gray-200 whitespace-nowrap"
              >
                Ajouter URL
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-gray-500 dark:text-gray-400">
                Ou sélectionner un visuel événementiel Teranga :
              </div>
              <div className="flex flex-wrap gap-2">
                {PROVIDER_STUDIO_COVERS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={draft.images.length >= 4 || draft.images.includes(preset.url)}
                    onClick={() =>
                      setDraft((p) => ({ ...p, images: [...p.images, preset.url].slice(0, 4) }))
                    }
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 hover:border-orange-400 text-xs font-medium text-gray-700 dark:text-gray-300 disabled:opacity-40"
                  >
                    <img
                      src={preset.url}
                      alt={preset.label}
                      referrerPolicy="no-referrer"
                      className="w-5 h-5 rounded object-cover"
                    />
                    + {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {draft.images.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
                {draft.images.map((imgSrc, idx) => (
                  <div
                    key={`${imgSrc.slice(0, 24)}-${idx}`}
                    className="relative rounded-xl overflow-hidden border border-gray-200 dark:border-gray-800 aspect-[4/3] bg-gray-100 dark:bg-gray-800"
                  >
                    <img
                      src={imgSrc}
                      alt={`Visuel ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    {idx === 0 && (
                      <span className="absolute left-2 bottom-2 px-2 py-0.5 rounded bg-black/75 text-white text-[11px] font-semibold">
                        Couverture
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemoveImage(idx)}
                      aria-label="Retirer l'image"
                      className="absolute right-2 top-2 w-6 h-6 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shadow"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ÉTAPE 4 : PUBLICATION */}
        {step === 4 && (
          <div className="max-w-4xl mx-auto space-y-6">
            <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">
              Récapitulatif & mise en ligne
            </h3>

            <div className="p-6 rounded-2xl bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 space-y-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Aperçu de votre événement / service
              </div>

              <div className="max-w-md mx-auto bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 overflow-hidden shadow-sm">
                <div className="relative aspect-[16/10] bg-gray-200 dark:bg-gray-800">
                  <img
                    src={coverPreview}
                    alt={draft.title || 'Aperçu prestation'}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 text-xs font-semibold">
                      {draft.category}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
                      <MapPin className="w-3.5 h-3.5" />
                      {draft.locationZone || 'Dakar'}
                    </span>
                  </div>

                  <h4 className="text-lg font-bold text-gray-900 dark:text-gray-100">
                    {draft.title.trim() || 'Nom de votre prestation'}
                  </h4>

                  <div className="pt-3 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between gap-3">
                    <div className="text-xs text-gray-500 dark:text-gray-400 font-mono">
                      Jusqu’à {draft.capacityGuests} pers. · {draft.includedServices.length} services inclus
                    </div>
                    <div className="text-right">
                      {draft.referencePriceFcfa && draft.referencePriceFcfa > draft.priceFcfa && (
                        <div className="text-[11px] font-mono line-through text-gray-400">
                          {new Intl.NumberFormat('fr-FR').format(draft.referencePriceFcfa)} FCFA
                        </div>
                      )}
                      <div className="text-sm font-bold font-mono text-orange-600 dark:text-orange-400">
                        À partir de {new Intl.NumberFormat('fr-FR').format(draft.priceFcfa)} FCFA
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
              Votre offre sera transmise au <strong>Responsable Événementiel</strong> pour validation avant sa mise en ligne sur le site vitrine public.
            </div>
          </div>
        )}
      </div>

      {/* Footer matching screenshots */}
      <div className="px-6 py-4 bg-gray-50 dark:bg-gray-950 border-t border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-semibold text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            Annuler
          </button>
          {step > 1 && (
            <button
              type="button"
              onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : s))}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-semibold text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Précédent
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSubmitOffer('DRAFT')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 hover:bg-gray-100 dark:hover:bg-gray-800 text-xs font-semibold text-gray-800 dark:text-gray-200 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            Enregistrer en brouillon
          </button>

          {step < 4 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s < 4 ? ((s + 1) as 1 | 2 | 3 | 4) : s))}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-gray-950 text-xs font-bold shadow-sm transition"
            >
              Continuer
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSubmitOffer('PENDING_VALIDATION')}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              {saving
                ? 'Envoi pour validation...'
                : initialOffer
                ? 'Mettre à jour & soumettre pour validation'
                : 'Soumettre pour validation & publication Vitrine'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
