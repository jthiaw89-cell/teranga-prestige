import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Award,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileText,
  Layers,
  MapPin,
  MessageSquare,
  Send,
  ShieldCheck,
  Star,
  ThumbsDown,
  ThumbsUp,
  Users,
  X,
} from 'lucide-react';
import type {
  ProviderServiceOffer,
  PublicShowcaseOverviewPayload,
  PublicShowcaseProviderCard,
} from '../types';
import { resolveMediaUrl } from '../lib/mediaAssets';
import { CompanyLogo, ProfileAvatar } from '../components/ui/MediaAvatar';

interface ServiceDetailPageProps {
  liveData: PublicShowcaseOverviewPayload | null;
  onRefreshLiveData?: () => void;
}

interface ServiceReviewItem {
  id: string;
  authorName: string;
  authorOrg: string;
  rating: number;
  dateLabel: string;
  comment: string;
  helpfulCount: number;
}

type SectionTabId = 'apercu' | 'prestations' | 'avis' | 'logistique' | 'prestataire';

const SECTION_TABS: Array<{ id: SectionTabId; label: string }> = [
  { id: 'apercu', label: 'Aperçu' },
  { id: 'prestations', label: 'Prestations incluses' },
  { id: 'avis', label: 'Avis clients' },
  { id: 'logistique', label: 'Logistique & Conditions' },
  { id: 'prestataire', label: 'Prestataire' },
];

function formatFcfa(n: number): string {
  return `${new Intl.NumberFormat('fr-FR').format(Math.round(n))} FCFA`;
}

const SERVICE_HIGHLIGHTS_BY_ID: Record<string, string[]> = {
  'po-1': [
    'Sonorisation line-array calibrée pour plénières et galas jusqu’à 500 convives',
    'Régie DJ et coordination musicale (cocktail corporate, remise de trophées, soirée)',
    'Micros HF de conférence, pupitre officiel et sonorisation multi-zones sans latence',
    'Éclairage scénique architectural aux couleurs de votre institution ou événement',
    'Tests acoustiques J-1 et présence permanente d’ingénieurs son sur site',
    'Équipement autonome avec secours redondant et respect des niveaux hôteliers',
  ],
  'po-2': [
    'Cocktail dînatoire et banquet corporate adapté aux protocoles officiels à Dakar',
    'Brigade complète en tenue de gala (maîtres d’hôtel, serveurs et chefs sur site)',
    'Art de la table haut de gamme (porcelaine, verrerie et nappage coordonné)',
    'Gestion rigoureuse des régimes spécifiques (halal, végétarien, sans allergènes)',
    'Mise en place et service rythmés sur le conducteur horaire de votre événement',
    'Dégustation préparatoire organisée en amont pour votre comité de pilotage',
  ],
  'po-3': [
    'Scénographie sur mesure avec écrans LED grand format et mobilier VIP',
    'Structures d’accueil, arches protocolaires, photobooth institutionnel et signalétique',
    'Composition florale fraîche et espaces lounge (Plateau, Almadies, Diamniadio)',
    'Plan d’implantation validé en amont avec le Portail Organisateur Teranex',
    'Montage anticipé la veille et démontage complet après clôture de l’événement',
    'Coordination directe avec les équipes techniques du centre de congrès ou hôtel',
  ],
  'po-4': [
    'Menu gastronomique Teranga associant spécialités sénégalaises et cuisine internationale',
    'Service à l’assiette ou buffet prestige encadré par des maîtres d’hôtel qualifiés',
    'Vaisselle, verrerie cristal et dressage thématique pour dîners de direction',
    'Boissons d’accueil, pauses café diplomatiques et rafraîchissements en continu',
    'Logistique isotherme et respect strict des normes d’hygiène alimentaire',
    'Dimensionnement modulable de 50 à 500 convives sur Dakar, Saly et Diamniadio',
  ],
};

const SEEDED_REVIEWS_BY_SERVICE: Record<string, ServiceReviewItem[]> = {
  'po-1': [
    {
      id: 'srev-101',
      authorName: 'Ousmane Faye',
      authorOrg: 'Forum Numérique Diamniadio',
      rating: 5,
      dateLabel: 'Il y a 2 semaines',
      comment:
        'Zéro coupure audio pendant notre conférence et excellente ambiance lors du dîner de gala aux Almadies.',
      helpfulCount: 18,
    },
    {
      id: 'srev-102',
      authorName: 'Aïssatou Sall',
      authorOrg: 'Groupe Assurances Sénégal',
      rating: 4,
      dateLabel: 'Il y a 1 mois',
      comment:
        'Équipe technique réactive dès le repérage J-1 et coordination très fluide avec notre maître de cérémonie.',
      helpfulCount: 7,
    },
  ],
  'po-2': [
    {
      id: 'srev-201',
      authorName: 'Mame Diarra Ndiaye',
      authorOrg: 'Banque Ouest-Africaine de Développement',
      rating: 5,
      dateLabel: 'Il y a 3 semaines',
      comment:
        'Service traiteur irréprochable pour 220 invités. Timing parfait entre chaque prise de parole et brigade très attentive.',
      helpfulCount: 15,
    },
    {
      id: 'srev-202',
      authorName: 'Samba Thiam',
      authorOrg: 'Direction Protocole & Relations Publiques',
      rating: 5,
      dateLabel: 'Il y a 1 mois',
      comment:
        'Devis transparent dès la validation du brief sur Teranex et coordination fluide avec notre organisateur interne.',
      helpfulCount: 9,
    },
  ],
  'po-3': [
    {
      id: 'srev-301',
      authorName: 'Ndèye Coumba Kane',
      authorOrg: 'Hôtel King Fahd Palace — Événements',
      rating: 5,
      dateLabel: 'Il y a 3 semaines',
      comment:
        'Rendu scénographique élégant, écrans LED impeccables et signalétique VIP très soignée.',
      helpfulCount: 11,
    },
  ],
  'po-4': [
    {
      id: 'srev-401',
      authorName: 'Benoît Mendy',
      authorOrg: 'Comité d’Entreprise Dakar',
      rating: 5,
      dateLabel: 'Il y a 1 mois',
      comment:
        'Banquet gastronomique remarquable pour notre assemblée annuelle. Présentation soignée et service attentif.',
      helpfulCount: 10,
    },
  ],
};

function buildServiceHighlights(offer: ProviderServiceOffer): string[] {
  if (SERVICE_HIGHLIGHTS_BY_ID[offer.id]) return SERVICE_HIGHLIGHTS_BY_ID[offer.id];
  const fromIncluded = offer.includedServices.map((inc) => `${inc.name} : ${inc.details}`);
  return [
    ...fromIncluded,
    `Intervention dédiée sur la zone ${offer.locationZone} jusqu’à ${offer.capacityGuests} convives`,
    'Devis détaillé en FCFA, conducteur jour J et suivi centralisé dans Teranex',
  ];
}

function buildInitialServiceReviews(offer: ProviderServiceOffer): ServiceReviewItem[] {
  if (SEEDED_REVIEWS_BY_SERVICE[offer.id]) return SEEDED_REVIEWS_BY_SERVICE[offer.id];
  return [
    {
      id: `srev-auto-${offer.id}`,
      authorName: 'Direction Événements & Protocole',
      authorOrg: 'Client vérifié Teranex',
      rating: 5,
      dateLabel: 'Récemment',
      comment: `Prestation ${offer.title} assurée avec professionnalisme par ${offer.companyName} (${offer.providerName}), respect des délais et devis conforme.`,
      helpfulCount: 5,
    },
  ];
}

export const ServiceDetailPage: React.FC<ServiceDetailPageProps> = ({
  liveData,
  onRefreshLiveData,
}) => {
  const { serviceId } = useParams<{ serviceId: string }>();

  const allServices = liveData?.providerServices || [];
  const featuredProviders = liveData?.featuredProviders || [];

  const offer = useMemo(
    () => allServices.find((s) => s.id === serviceId) || null,
    [allServices, serviceId],
  );

  const provider: PublicShowcaseProviderCard | null = useMemo(() => {
    if (!offer) return null;
    return (
      featuredProviders.find((p) => p.id === offer.providerId) || {
        id: offer.providerId,
        name: offer.providerName,
        companyName: offer.companyName,
        roleTitle: 'Directeur de Production Événementielle',
        city: offer.locationZone,
        avatarUrl: offer.providerAvatarUrl,
        companyLogoUrl: offer.companyLogoUrl,
        servicesCount: allServices.filter((s) => s.providerId === offer.providerId).length || 1,
        categories: [offer.category],
      }
    );
  }, [allServices, featuredProviders, offer]);

  // Navigation & UI state
  const [activeTab, setActiveTab] = useState<SectionTabId>('apercu');
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [heroImageFailed, setHeroImageFailed] = useState(false);
  const [openIncludedIds, setOpenIncludedIds] = useState<Record<string, boolean>>({});
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);

  // Interactive reviews state
  const [reviews, setReviews] = useState<ServiceReviewItem[]>([]);
  const [reviewFilter, setReviewFilter] = useState<'latest' | 'highest' | '5' | '4'>('latest');
  const [helpfulVotes, setHelpfulVotes] = useState<Record<string, 'up' | 'down' | null>>({});
  const [showAllReviews, setShowAllReviews] = useState(false);
  const [reviewFormOpen, setReviewFormOpen] = useState(false);
  const [newReviewName, setNewReviewName] = useState('');
  const [newReviewOrg, setNewReviewOrg] = useState('');
  const [newReviewRating, setNewReviewRating] = useState(5);
  const [newReviewComment, setNewReviewComment] = useState('');

  // Matchmaking / Quote Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [clientName, setClientName] = useState('');
  const [clientCompany, setClientCompany] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [eventType, setEventType] = useState('Séminaire & Dîner de Gala');
  const [eventDate, setEventDate] = useState('2026-12-22');
  const [eventLocation, setEventLocation] = useState('Dakar, Almadies');
  const [guestCount, setGuestCount] = useState<number>(180);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<{
    requestReference?: string;
    message: string;
    providerName: string;
    companyName: string;
    offerTitle: string;
    eventDate: string;
    guestCount: number;
  } | null>(null);

  // Reset per-service state on route change
  useEffect(() => {
    setHeroImageFailed(false);
    setDescriptionExpanded(false);
    setShowAllReviews(false);
    setReviewFormOpen(false);
    setModalOpen(false);
    if (offer) {
      const initialOpen: Record<string, boolean> = {};
      offer.includedServices.forEach((inc, idx) => {
        initialOpen[inc.id] = idx < 2;
      });
      setOpenIncludedIds(initialOpen);
      setReviews(buildInitialServiceReviews(offer));
      setGuestCount(Math.min(offer.capacityGuests || 150, 200));
      setEventLocation(offer.locationZone || 'Dakar, Almadies');
    }
  }, [offer?.id]);

  // Track active section tab & scroll-to-top button visibility on scroll
  useEffect(() => {
    function handleScroll() {
      setShowScrollTop(window.scrollY > 420);
      const offset = 180;
      let current: SectionTabId = 'apercu';
      for (const tab of SECTION_TABS) {
        const el = document.getElementById(tab.id);
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.top <= offset) {
            current = tab.id;
          }
        }
      }
      setActiveTab(current);
    }
    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener('scroll', handleScroll);
  }, [offer?.id]);

  if (!liveData) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 space-y-8 animate-pulse">
        <div className="h-64 rounded-3xl bg-slate-200" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-8 space-y-4">
            <div className="h-8 bg-slate-200 rounded w-2/3" />
            <div className="h-32 bg-slate-100 rounded" />
          </div>
          <div className="lg:col-span-4 h-72 bg-slate-200 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (!offer) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center space-y-5">
        <Briefcase className="w-12 h-12 text-[#D68910] mx-auto" />
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A]">
          Prestation événementielle introuvable
        </h1>
        <p className="text-sm text-slate-600">
          Cette prestation n’est plus active ou a été archivée par le prestataire. Retrouvez toutes nos offres vérifiées dans le catalogue Événementiel.
        </p>
        <Link
          to="/evenementiel"
          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#0B1F3A] text-white text-sm font-bold hover:bg-[#13325c] transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Retour aux prestations événementielles
        </Link>
      </div>
    );
  }

  const activeOffer = offer;
  const highlights = buildServiceHighlights(activeOffer);
  const resolvedCover = resolveMediaUrl(activeOffer.images?.[0]);
  const allExpanded =
    activeOffer.includedServices.length > 0 &&
    activeOffer.includedServices.every((inc) => openIncludedIds[inc.id]);

  const ratingStats = [5, 4, 3, 2, 1].map((star) => {
    const count = reviews.filter((r) => Math.round(r.rating) === star).length;
    const pct = reviews.length > 0 ? Math.round((count / reviews.length) * 100) : star === 5 ? 85 : 0;
    return { star, pct };
  });

  const averageRating =
    reviews.length > 0
      ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)
      : '4.9';

  const filteredReviews = reviews
    .filter((r) => {
      if (reviewFilter === '5') return r.rating === 5;
      if (reviewFilter === '4') return r.rating === 4;
      return true;
    })
    .slice()
    .sort((a, b) => {
      if (reviewFilter === 'highest') return b.rating - a.rating;
      return 0;
    });

  const displayedReviews = showAllReviews ? filteredReviews : filteredReviews.slice(0, 4);
  const otherServices = allServices.filter((s) => s.id !== activeOffer.id).slice(0, 4);

  function scrollToSection(id: SectionTabId) {
    setActiveTab(id);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function toggleAllIncluded() {
    const target = !allExpanded;
    const next: Record<string, boolean> = {};
    activeOffer.includedServices.forEach((inc) => {
      next[inc.id] = target;
    });
    setOpenIncludedIds(next);
  }

  function handleVoteHelpful(reviewId: string, vote: 'up' | 'down') {
    setHelpfulVotes((prev) => ({
      ...prev,
      [reviewId]: prev[reviewId] === vote ? null : vote,
    }));
  }

  function handleAddReview(e: React.FormEvent) {
    e.preventDefault();
    if (!newReviewName.trim() || !newReviewComment.trim()) return;
    const created: ServiceReviewItem = {
      id: `srev-user-${Date.now()}`,
      authorName: newReviewName.trim(),
      authorOrg: newReviewOrg.trim() || 'Organisateur Teranex',
      rating: newReviewRating,
      dateLabel: 'À l’instant',
      comment: newReviewComment.trim(),
      helpfulCount: 1,
    };
    setReviews((prev) => [created, ...prev]);
    setNewReviewName('');
    setNewReviewOrg('');
    setNewReviewRating(5);
    setNewReviewComment('');
    setReviewFormOpen(false);
    setShowAllReviews(true);
  }

  function openQuoteModal(prefillNote?: string) {
    setSubmitError(null);
    setSubmitSuccess(null);
    if (prefillNote) setNotes(prefillNote);
    setModalOpen(true);
  }

  async function handleMatchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch('/api/public/provider-service-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          offerId: activeOffer.id,
          clientName,
          clientCompany,
          clientEmail,
          clientPhone,
          eventType,
          eventDate,
          eventLocation,
          guestCount,
          notes,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        requestReference?: string;
        message?: string;
        providerName?: string;
        companyName?: string;
      };
      if (!res.ok) {
        setSubmitError(data.error || 'Impossible de transmettre la demande.');
        return;
      }
      setSubmitSuccess({
        requestReference: data.requestReference,
        message:
          data.message ||
          `Votre demande a bien été reçue par le Responsable Événementiel Teranex, qui la transmet au prestataire ${activeOffer.companyName} pour chiffrage détaillé.`,
        providerName: data.providerName || activeOffer.providerName,
        companyName: data.companyName || activeOffer.companyName,
        offerTitle: activeOffer.title,
        eventDate,
        guestCount,
      });
      setNotes('');
      onRefreshLiveData?.();
    } catch {
      setSubmitError('Erreur réseau lors de l’envoi de votre demande.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="bg-[#FAF7F2] pb-20">
      {/* 1. HERO SOMBRE IDENTITAIRE DE LA PRESTATION */}
      <section className="bg-gradient-to-br from-[#071426] via-[#0B1F3A] to-[#4b2d07] text-white py-10 lg:py-14 border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* Colonne gauche Hero (8 cols) */}
          <div className="lg:col-span-8 space-y-5">
            <nav aria-label="Fil d'Ariane" className="flex items-center gap-2 text-xs text-slate-300">
              <Link to="/evenementiel" className="hover:text-white transition">
                Événementiel
              </Link>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-slate-300 truncate">{activeOffer.category}</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-slate-100 font-medium truncate">{activeOffer.title}</span>
            </nav>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-[#F5C15C]">
              <span>{activeOffer.category}</span>
              <span aria-hidden="true">·</span>
              <span>{activeOffer.locationZone}</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#6ee7b7]">
                {activeOffer.status === 'PUBLISHED' ? 'Prestataire disponible' : 'Sur demande'}
              </span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold leading-[1.14] tracking-tight text-white text-balance">
              {activeOffer.title}
            </h1>

            <p className="text-base sm:text-[17px] text-slate-200 leading-[1.6] max-w-3xl">
              {activeOffer.description}
            </p>

            {/* Barre de faits clés */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 text-xs text-slate-200 pt-1">
              <button
                type="button"
                onClick={() => scrollToSection('avis')}
                className="inline-flex items-center gap-1.5 hover:text-white transition"
              >
                <span className="font-mono tabular-nums font-bold text-[#F5C15C]">
                  {averageRating}
                </span>
                <span className="inline-flex items-center gap-0.5 text-[#F5C15C]">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star key={n} className="w-3.5 h-3.5 fill-current" />
                  ))}
                </span>
                <span className="underline underline-offset-4 text-slate-300 font-mono tabular-nums">
                  {reviews.length} avis ({activeOffer.requestsCount} réservations)
                </span>
              </button>

              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                <Users className="w-3.5 h-3.5 text-[#F5C15C]" />
                Jusqu’à {activeOffer.capacityGuests} convives
              </span>

              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#F5C15C]" />
                {activeOffer.locationZone}
              </span>

              <span className="inline-flex items-center gap-1.5">
                <ClipboardCheck className="w-3.5 h-3.5 text-[#6ee7b7]" />
                {activeOffer.includedServices.length} poste
                {activeOffer.includedServices.length > 1 ? 's' : ''} inclus
              </span>
            </div>

            {/* Bloc Prestataire / Agence */}
            <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
              <button
                type="button"
                onClick={() => scrollToSection('prestataire')}
                className="inline-flex items-center gap-3 text-left group"
              >
                <ProfileAvatar
                  src={activeOffer.providerAvatarUrl}
                  name={activeOffer.providerName}
                  size="md"
                  tone="amber"
                />
                <div>
                  <div className="text-[11px] text-slate-300">Proposé par l’agence</div>
                  <div className="text-sm font-bold text-white group-hover:text-[#F5C15C] transition">
                    {activeOffer.companyName} · {activeOffer.providerName}
                  </div>
                </div>
              </button>

              <Link
                to="/evenementiel"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Toutes les prestations
              </Link>
            </div>
          </div>

          {/* Aperçu média à droite du Hero (4 cols) */}
          <div className="lg:col-span-4">
            <div className="rounded-2xl overflow-hidden bg-white border border-white/15 shadow-2xl">
              <div className="relative aspect-[16/10] bg-gradient-to-br from-[#071426] via-[#132e54] to-[#5e3808]">
                {resolvedCover && !heroImageFailed ? (
                  <img
                    src={resolvedCover}
                    alt={activeOffer.title}
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImageFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-white">
                    <Briefcase className="w-10 h-10 text-[#F5C15C] mb-2" />
                    <span className="text-sm font-semibold">{activeOffer.title}</span>
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#071426]/85 via-[#071426]/20 to-transparent" />
                <div className="absolute bottom-3 left-3.5 right-3.5 flex items-end justify-between gap-2 text-white">
                  <span className="text-xs font-medium text-slate-200 truncate">
                    {activeOffer.category}
                  </span>
                  <div className="text-right shrink-0">
                    {activeOffer.referencePriceFcfa &&
                      activeOffer.referencePriceFcfa > activeOffer.priceFcfa && (
                        <div className="text-[11px] font-mono tabular-nums text-slate-300 line-through">
                          {formatFcfa(activeOffer.referencePriceFcfa)}
                        </div>
                      )}
                    <div className="text-sm font-extrabold font-mono tabular-nums text-[#F5C15C]">
                      À partir de {formatFcfa(activeOffer.priceFcfa)}
                    </div>
                  </div>
                </div>
              </div>
              <div className="px-4 py-2.5 bg-slate-50 text-xs text-[#0B1F3A] flex items-center justify-between gap-2 border-t border-slate-200">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0F9D73]" />
                  Prestataire vérifié Teranex
                </span>
                <span className="font-mono tabular-nums font-bold text-[#0B1F3A]">
                  {activeOffer.locationZone}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. BARRE D'ONGLETS FIXE AU SCROLL */}
      <div className="sticky top-[58px] lg:top-[64px] z-30 bg-white border-b border-slate-200 shadow-2xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-4">
          <nav
            aria-label="Sections de la prestation"
            className="flex items-center gap-6 overflow-x-auto no-scrollbar"
          >
            {SECTION_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => scrollToSection(tab.id)}
                  className={`py-3.5 text-sm whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    isActive
                      ? 'border-[#0B1F3A] text-[#0B1F3A] font-bold'
                      : 'border-transparent text-slate-600 hover:text-[#0B1F3A] font-medium'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <div className="hidden md:flex items-center gap-3 shrink-0 py-2">
            <span className="text-xs font-mono tabular-nums font-bold text-[#0B1F3A]">
              À partir de {formatFcfa(activeOffer.priceFcfa)}
            </span>
            <button
              type="button"
              onClick={() => openQuoteModal()}
              className="px-3.5 py-1.5 rounded-lg bg-[#D68910] hover:bg-[#b8750b] text-white text-xs font-bold transition whitespace-nowrap"
            >
              Demander un devis
            </button>
          </div>
        </div>
      </div>

      {/* 3. CORPS PRINCIPAL EN 2 COLONNES + CARTE LATÉRALE STICKY AU SCROLL */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* COLONNE PRINCIPALE GAUCHE (8 cols) */}
        <div className="lg:col-span-8 space-y-12 order-2 lg:order-1">
          {/* SECTION 1 : APERÇU — POINTS FORTS */}
          <section id="apercu" className="scroll-mt-[132px] space-y-5 pb-10 border-b border-slate-200">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#0B1F3A]/5 text-[#0B1F3A] flex items-center justify-center shrink-0">
                <Award className="w-4 h-4" />
              </div>
              <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">
                Ce que garantit cette prestation
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {highlights.map((item) => (
                <div key={item} className="flex items-start gap-2.5 text-sm text-slate-700 leading-relaxed">
                  <CheckCircle2 className="w-4 h-4 text-[#0F9D73] shrink-0 mt-1" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </section>

          {/* SECTION 2 : PRESTATIONS INCLUSES & LIVRABLES (ACCORDÉON DÉTAILLÉ) */}
          <section
            id="prestations"
            className="scroll-mt-[132px] space-y-5 pb-10 border-b border-slate-200"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#0B1F3A]/5 text-[#0B1F3A] flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">
                Détail des prestations incluses
              </h2>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
                <span>
                  <strong>{activeOffer.includedServices.length}</strong> poste
                  {activeOffer.includedServices.length > 1 ? 's' : ''} inclus
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Capacité max <strong>{activeOffer.capacityGuests}</strong> convives
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Zone <strong>{activeOffer.locationZone}</strong>
                </span>
              </div>

              {activeOffer.includedServices.length > 0 && (
                <button
                  type="button"
                  onClick={toggleAllIncluded}
                  className="text-xs font-bold text-[#0B1F3A] hover:text-[#D68910] transition whitespace-nowrap"
                >
                  {allExpanded ? 'Tout réduire' : 'Tout développer'}
                </button>
              )}
            </div>

            <div className="space-y-3">
              {activeOffer.includedServices.map((inc, idx) => {
                const isOpen = Boolean(openIncludedIds[inc.id]);
                return (
                  <div
                    key={inc.id}
                    className="rounded-xl border border-slate-200 bg-white overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setOpenIncludedIds((prev) => ({
                          ...prev,
                          [inc.id]: !prev[inc.id],
                        }))
                      }
                      aria-expanded={isOpen}
                      className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50/80 transition"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-[11px] font-mono tabular-nums font-semibold text-slate-700 shrink-0">
                          0{idx + 1}
                        </span>
                        <span className="text-sm font-bold text-[#0B1F3A] truncate">
                          {inc.name}
                        </span>
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-500 transition-transform shrink-0 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {isOpen && (
                      <div className="border-t border-slate-200 px-5 py-4 bg-[#FAF7F2]/60 space-y-2 text-xs text-slate-700 leading-relaxed">
                        <p>{inc.details}</p>
                        <div className="flex flex-wrap items-center gap-4 pt-1 text-[11px] text-slate-500">
                          <span className="inline-flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#0F9D73]" />
                            Inclus dans le forfait de départ (à partir de {formatFcfa(activeOffer.priceFcfa)})
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-[#D68910]" />
                            Ajustable sur devis selon votre cahier des charges
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Étapes standard d'exécution Teranex */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-[#D68910]">
                  Séquencement opérationnel inclus
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-lg bg-[#FAF7F2] p-3.5 space-y-1">
                    <div className="font-bold text-[#0B1F3A]">J-7 à J-2 · Préparation</div>
                    <p className="text-slate-600 leading-relaxed">
                      Validation du devis FCFA, visite technique du lieu et ajustement des effectifs.
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#FAF7F2] p-3.5 space-y-1">
                    <div className="font-bold text-[#0B1F3A]">Jour J · Déploiement</div>
                    <p className="text-slate-600 leading-relaxed">
                      Installation anticipée, exécution sous conducteur horaire et point de contrôle organisateur.
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#FAF7F2] p-3.5 space-y-1">
                    <div className="font-bold text-[#0B1F3A]">J+1 · Clôture &amp; Facture</div>
                    <p className="text-slate-600 leading-relaxed">
                      Démontage soigné, compte-rendu d’intervention et facturation certifiée dans Teranex.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 3 : AVIS CLIENTS & ÉVALUATIONS */}
          <section id="avis" className="scroll-mt-[132px] space-y-6 pb-10 border-b border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#0B1F3A]/5 text-[#0B1F3A] flex items-center justify-center shrink-0">
                  <MessageSquare className="w-4 h-4" />
                </div>
                <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">
                  Avis des organisateurs &amp; clients
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setReviewFormOpen((v) => !v)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-[#0B1F3A] transition"
              >
                {reviewFormOpen ? 'Fermer le formulaire' : 'Laisser un avis'}
              </button>
            </div>

            {reviewFormOpen && (
              <form
                onSubmit={handleAddReview}
                className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    value={newReviewName}
                    onChange={(e) => setNewReviewName(e.target.value)}
                    placeholder="Votre nom complet *"
                    className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs text-[#0B1F3A]"
                  />
                  <input
                    type="text"
                    value={newReviewOrg}
                    onChange={(e) => setNewReviewOrg(e.target.value)}
                    placeholder="Entreprise ou institution"
                    className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs text-[#0B1F3A]"
                  />
                  <select
                    value={newReviewRating}
                    onChange={(e) => setNewReviewRating(Number(e.target.value))}
                    aria-label="Votre note"
                    className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs text-[#0B1F3A]"
                  >
                    <option value={5}>5 étoiles — Excellent</option>
                    <option value={4}>4 étoiles — Très satisfait</option>
                    <option value={3}>3 étoiles — Correct</option>
                  </select>
                </div>
                <textarea
                  rows={2}
                  required
                  value={newReviewComment}
                  onChange={(e) => setNewReviewComment(e.target.value)}
                  placeholder="Partagez votre expérience avec ce prestataire (ponctualité, qualité de service, tenue du budget)..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs text-[#0B1F3A]"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-[#D68910] hover:bg-[#b8750b] text-white text-xs font-bold transition"
                  >
                    Publier mon avis
                  </button>
                </div>
              </form>
            )}

            <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                <div className="md:col-span-4 text-center md:border-r md:border-slate-200 md:pr-6 space-y-1.5">
                  <div className="text-5xl font-extrabold font-mono tabular-nums text-[#0B1F3A]">
                    {averageRating}
                  </div>
                  <div className="flex items-center justify-center gap-1 text-[#D9A441]">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star key={n} className="w-4 h-4 fill-current" />
                    ))}
                  </div>
                  <div className="text-xs text-slate-500 font-mono tabular-nums">
                    {reviews.length} avis vérifiés · {activeOffer.requestsCount} dossiers traités
                  </div>
                </div>

                <div className="md:col-span-8 space-y-2">
                  {ratingStats.map((row) => (
                    <div key={row.star} className="flex items-center gap-3 text-xs">
                      <span className="w-14 text-slate-600 font-medium shrink-0">
                        {row.star} étoile{row.star > 1 ? 's' : ''}
                      </span>
                      <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#D9A441]"
                          style={{ width: `${row.pct}%` }}
                        />
                      </div>
                      <span className="w-10 text-right font-mono tabular-nums text-slate-500">
                        {row.pct} %
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <label htmlFor="service-review-filter" className="text-xs text-slate-500">
                  Filtrer les avis
                </label>
                <select
                  id="service-review-filter"
                  value={reviewFilter}
                  onChange={(e) =>
                    setReviewFilter(e.target.value as 'latest' | 'highest' | '5' | '4')
                  }
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-[#0B1F3A]"
                >
                  <option value="latest">Les plus récents</option>
                  <option value="highest">Note la plus élevée</option>
                  <option value="5">5 étoiles uniquement</option>
                  <option value="4">4 étoiles uniquement</option>
                </select>
              </div>

              <div className="divide-y divide-slate-100">
                {displayedReviews.map((rev) => {
                  const vote = helpfulVotes[rev.id] || null;
                  const displayCount = rev.helpfulCount + (vote === 'up' ? 1 : 0);
                  return (
                    <div key={rev.id} className="py-5 first:pt-2 last:pb-0 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-[#0B1F3A] text-white text-xs font-bold flex items-center justify-center shrink-0">
                            {rev.authorName
                              .split(' ')
                              .map((p) => p[0])
                              .slice(0, 2)
                              .join('')
                              .toUpperCase()}
                          </div>
                          <div>
                            <div className="text-sm font-bold text-[#0B1F3A]">{rev.authorName}</div>
                            <div className="text-xs text-slate-500">{rev.authorOrg}</div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-0.5 text-[#D9A441]">
                            {Array.from({ length: rev.rating }).map((_, idx) => (
                              <Star key={idx} className="w-3.5 h-3.5 fill-current" />
                            ))}
                          </span>
                          <span>·</span>
                          <span>{rev.dateLabel}</span>
                        </div>
                      </div>

                      <p className="text-sm text-slate-700 leading-relaxed">{rev.comment}</p>

                      <div className="flex items-center gap-3 text-xs text-slate-500">
                        <span>Cet avis vous a-t-il été utile ?</span>
                        <button
                          type="button"
                          onClick={() => handleVoteHelpful(rev.id, 'up')}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded border transition ${
                            vote === 'up'
                              ? 'border-[#0F9D73] bg-[#0F9D73]/10 text-[#0F9D73] font-semibold'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <ThumbsUp className="w-3 h-3" />
                          <span className="font-mono tabular-nums">{displayCount}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleVoteHelpful(rev.id, 'down')}
                          aria-label="Avis peu utile"
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded border transition ${
                            vote === 'down'
                              ? 'border-rose-400 bg-rose-50 text-rose-600'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <ThumbsDown className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {filteredReviews.length > 4 && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAllReviews((v) => !v)}
                    className="w-full py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-[#0B1F3A] transition"
                  >
                    {showAllReviews
                      ? 'Réduire la liste des avis'
                      : `Afficher tous les avis (${filteredReviews.length})`}
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* SECTION 4 : LOGISTIQUE, DESCRIPTION & CONDITIONS */}
          <section
            id="logistique"
            className="scroll-mt-[132px] space-y-5 pb-10 border-b border-slate-200"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#0B1F3A]/5 text-[#0B1F3A] flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">
                Logistique, zone d’intervention &amp; modalités
              </h2>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 text-sm text-slate-700 leading-relaxed">
              <p className="font-semibold text-[#D68910]">
                {activeOffer.title} est orchestré par {activeOffer.companyName} pour les événements institutionnels, séminaires, galas et cérémonies officielles sur la zone {activeOffer.locationZone}.
              </p>

              <p>{activeOffer.description}</p>

              {descriptionExpanded && (
                <div className="space-y-3 pt-2 text-slate-600">
                  <p>
                    Dès validation de votre demande de devis sur Teranex, votre dossier est attribué dans l’Espace Prestataires avec un numéro de référence dédié. Les échanges entre votre équipe organisatrice et {activeOffer.providerName} sont centralisés dans la messagerie temps réel de la plateforme.
                  </p>
                  <p>
                    La facturation s’effectue en FCFA selon les règles OHADA avec émission du devis chiffré, bon de commande validé et facture définitive suivie par votre direction administrative et financière.
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={() => setDescriptionExpanded((v) => !v)}
                className="text-xs font-bold text-[#D68910] hover:underline inline-flex items-center gap-1"
              >
                {descriptionExpanded ? 'Réduire les conditions' : 'Lire toutes les modalités'}
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${
                    descriptionExpanded ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1.5">
                <div className="text-xs font-semibold text-slate-500">Zone couverte</div>
                <div className="text-sm font-bold text-[#0B1F3A]">{activeOffer.locationZone}</div>
                <p className="text-xs text-slate-600">
                  Déplacement matériel et équipes inclus dans le périmètre régional.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1.5">
                <div className="text-xs font-semibold text-slate-500">Capacité recommandée</div>
                <div className="text-sm font-bold font-mono tabular-nums text-[#0B1F3A]">
                  Jusqu’à {activeOffer.capacityGuests} convives
                </div>
                <p className="text-xs text-slate-600">
                  Dimensionnement modulable sur mesure pour vos grands rassemblements.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1.5">
                <div className="text-xs font-semibold text-slate-500">Délai de réservation</div>
                <div className="text-sm font-bold text-[#0B1F3A]">Recommandé : 7 à 15 jours</div>
                <p className="text-xs text-slate-600">
                  Possibilité d’intervention express selon disponibilité de la brigade.
                </p>
              </div>
            </div>
          </section>

          {/* SECTION 5 : PROFIL DU PRESTATAIRE */}
          {provider && (
            <section id="prestataire" className="scroll-mt-[132px] space-y-5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#0B1F3A]/5 text-[#0B1F3A] flex items-center justify-center shrink-0">
                  <Building2 className="w-4 h-4" />
                </div>
                <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">
                  À propos du prestataire
                </h2>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 flex flex-col sm:flex-row items-start gap-5">
                <div className="flex items-center gap-3 shrink-0">
                  <ProfileAvatar
                    src={provider.avatarUrl}
                    name={provider.name}
                    size="lg"
                    tone="amber"
                    shape="rounded"
                  />
                  <CompanyLogo
                    src={provider.companyLogoUrl}
                    name={provider.companyName}
                    size="md"
                  />
                </div>
                <div className="space-y-3 flex-1 min-w-0">
                  <div>
                    <h3 className="text-xl font-bold text-[#0B1F3A]">{provider.companyName}</h3>
                    <div className="text-sm text-[#D68910] font-semibold">
                      {provider.name} · {provider.roleTitle}
                    </div>
                    <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
                      <span>{provider.city}</span>
                      <span>·</span>
                      <span>
                        {provider.servicesCount} prestation{provider.servicesCount > 1 ? 's' : ''} au catalogue
                      </span>
                      <span>·</span>
                      <span>{activeOffer.requestsCount} dossiers réalisés</span>
                    </div>
                  </div>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Partenaire événementiel agréé sur Teranex, spécialisé en{' '}
                    {provider.categories.join(', ')}. Chaque prestation fait l’objet d’un suivi budgétaire FCFA transparent et d’une coordination directe avec vos équipes.
                  </p>
                  <div className="flex flex-wrap gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => openQuoteModal()}
                      className="px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#13325c] text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                    >
                      Solliciter {provider.companyName}
                      <Send className="w-3.5 h-3.5" />
                    </button>
                    <Link
                      to="/evenementiel"
                      className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0B1F3A] transition"
                    >
                      Voir tout le catalogue prestataires
                    </Link>
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>

        {/* CARTE LATÉRALE STICKY À DROITE (4 cols) */}
        <aside className="lg:col-span-4 order-1 lg:order-2 lg:sticky lg:top-[128px] z-20">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-md space-y-5">
            <div className="space-y-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Tarif indicatif · À partir de
              </div>
              <div className="flex items-baseline gap-2.5 flex-wrap">
                <span className="text-3xl font-extrabold font-mono tabular-nums text-[#0B1F3A]">
                  {formatFcfa(activeOffer.priceFcfa)}
                </span>
                {activeOffer.referencePriceFcfa &&
                  activeOffer.referencePriceFcfa > activeOffer.priceFcfa && (
                    <span className="text-sm font-mono tabular-nums text-slate-400 line-through">
                      {formatFcfa(activeOffer.referencePriceFcfa)}
                    </span>
                  )}
              </div>
              <div className="text-xs text-slate-500">
                Estimation à partir de {formatFcfa(activeOffer.priceFcfa)} pour {activeOffer.capacityGuests} convives · Ajustable sur devis
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => openQuoteModal()}
                className="w-full py-3.5 px-4 rounded-xl bg-[#D68910] hover:bg-[#b8750b] text-white text-sm font-bold shadow-sm inline-flex items-center justify-center gap-2 transition"
              >
                Demander un devis personnalisé
                <Send className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  openQuoteModal(
                    `Souhait de visite technique / repérage sur site avec ${activeOffer.companyName}.`,
                  )
                }
                className="w-full py-3 px-4 rounded-xl border border-[#0B1F3A] text-[#0B1F3A] hover:bg-[#0B1F3A] hover:text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition"
              >
                Planifier un repérage sur site
                <Calendar className="w-4 h-4" />
              </button>
            </div>

            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-[#0B1F3A]">
                Cette prestation comprend :
              </div>
              <ul className="space-y-2.5 text-xs text-slate-700">
                <li className="flex items-center gap-2.5">
                  <Users className="w-4 h-4 text-[#D68910] shrink-0" />
                  <span>
                    Capacité jusqu’à{' '}
                    <strong className="font-mono tabular-nums">
                      {activeOffer.capacityGuests}
                    </strong>{' '}
                    convives
                  </span>
                </li>
                <li className="flex items-center gap-2.5">
                  <MapPin className="w-4 h-4 text-[#D68910] shrink-0" />
                  <span>Zone d’intervention : {activeOffer.locationZone}</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Layers className="w-4 h-4 text-[#D68910] shrink-0" />
                  <span>
                    <span className="font-mono tabular-nums">
                      {activeOffer.includedServices.length}
                    </span>{' '}
                    poste{activeOffer.includedServices.length > 1 ? 's' : ''} inclus dans le forfait
                  </span>
                </li>
                <li className="flex items-center gap-2.5">
                  <ClipboardCheck className="w-4 h-4 text-[#D68910] shrink-0" />
                  <span>Devis chiffré &amp; conducteur horaire J-J</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <MessageSquare className="w-4 h-4 text-[#D68910] shrink-0" />
                  <span>Messagerie directe avec {activeOffer.providerName}</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-[#D68910] shrink-0" />
                  <span>Facturation FCFA &amp; suivi Portail Organisateur</span>
                </li>
              </ul>
            </div>
          </div>
        </aside>
      </div>

      {/* 4. BANNIÈRE FINALE DE CONVERSION & AUTRES PRESTATIONS */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-12 pt-4">
        <div className="rounded-3xl bg-[#071426] text-white p-8 sm:p-12 text-center space-y-5 shadow-xl">
          <h2 className="font-display text-2xl sm:text-4xl font-bold max-w-3xl mx-auto text-balance">
            Réservez {activeOffer.title} avec {activeOffer.companyName}
          </h2>
          <p className="text-base text-slate-300 leading-[1.6] max-w-2xl mx-auto">
            Transmettez votre date, votre lieu et le nombre d’invités : votre brief est immédiatement routé vers l’Espace Prestataires pour confirmation et édition du devis.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => openQuoteModal()}
              className="px-6 py-3.5 rounded-xl bg-[#D68910] hover:bg-[#b8750b] text-white text-sm font-bold inline-flex items-center gap-2 transition"
            >
              Demander un devis maintenant
              <ArrowRight className="w-4 h-4" />
            </button>
            <Link
              to="/connexion?space=intranet&target=events"
              className="px-6 py-3.5 rounded-xl border border-white/25 hover:bg-white/10 text-white text-sm font-semibold transition"
            >
              Piloter depuis le Portail Organisateur
            </Link>
          </div>
          <div className="text-xs text-slate-400">
            Réponse directe du prestataire sous 24 h · Devis détaillé en FCFA sans engagement
          </div>
        </div>

        {otherServices.length > 0 && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-4">
              <h3 className="font-display text-xl sm:text-2xl font-bold text-[#0B1F3A]">
                Autres prestations événementielles disponibles
              </h3>
              <Link
                to="/evenementiel"
                className="text-xs font-bold text-[#D68910] hover:underline inline-flex items-center gap-1"
              >
                Tout voir
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {otherServices.map((other) => (
                <Link
                  key={other.id}
                  to={`/evenementiel/prestation/${other.id}`}
                  className="group rounded-2xl border border-slate-200 bg-white overflow-hidden hover:shadow-md transition flex flex-col justify-between p-5 space-y-3"
                >
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#D68910]">{other.category}</div>
                    <div className="text-sm font-bold text-[#0B1F3A] group-hover:text-[#D68910] transition line-clamp-2">
                      {other.title}
                    </div>
                    <div className="text-xs text-slate-500">
                      {other.companyName} · {other.locationZone}
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs gap-2">
                    <span className="font-mono tabular-nums font-bold text-[#0B1F3A]">
                      À partir de {formatFcfa(other.priceFcfa)}
                    </span>
                    <span className="font-semibold text-[#D68910] inline-flex items-center gap-1">
                      Voir <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* BOUTON FLOTTANT RETOUR EN HAUT LORS DU SCROLL */}
      {showScrollTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Revenir en haut de la page"
          className="fixed bottom-20 right-5 z-30 w-11 h-11 rounded-full bg-[#0B1F3A] hover:bg-[#13325c] text-white shadow-lg flex items-center justify-center transition"
        >
          <ArrowUp className="w-5 h-5" />
        </button>
      )}

      {/* MODALE DE DEMANDE DE DEVIS SYNCHRONISÉE AVEC L'ESPACE PRESTATAIRES */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#071426]/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-labelledby="service-detail-quote-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="w-full max-w-2xl max-h-[calc(100vh-1.5rem)] sm:max-h-[90vh] rounded-2xl sm:rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden flex flex-col">
            <div className="shrink-0 bg-[#0B1F3A] text-white px-5 sm:px-6 py-4 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#F5C15C]">
                  Coordination Responsable Événementiel · {activeOffer.companyName}
                </div>
                <h3
                  id="service-detail-quote-title"
                  className="text-base sm:text-lg font-bold mt-0.5 leading-snug"
                >
                  Demander un devis pour « {activeOffer.title} »
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Reçue par le Responsable Événementiel Teranex, transmise au prestataire pour chiffrage détaillé avant envoi de votre devis final.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fermer la fenêtre"
                className="shrink-0 p-1.5 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 sm:p-6">
              {submitSuccess ? (
                <div className="py-3 space-y-5 text-center">
                  <div className="w-12 h-12 rounded-2xl bg-[#0F9D73]/10 text-[#0F9D73] flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div className="space-y-2">
                    {submitSuccess.requestReference && (
                      <div className="inline-block px-3 py-1 rounded-lg bg-[#FAF7F2] border border-slate-200 font-mono text-xs font-bold text-[#0B1F3A]">
                        Référence : {submitSuccess.requestReference}
                      </div>
                    )}
                    <h4 className="text-xl font-bold text-[#0B1F3A]">
                      Demande reçue par le Responsable Événementiel
                    </h4>
                    <p className="text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
                      {submitSuccess.message}
                    </p>
                  </div>

                  <div className="rounded-2xl bg-[#FAF7F2] border border-slate-200 p-4 text-left text-xs space-y-1.5 max-w-md mx-auto">
                    <div>
                      <span className="text-slate-500">Prestation : </span>
                      <strong className="text-[#0B1F3A]">{submitSuccess.offerTitle}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Prestataire concerné : </span>
                      <strong className="text-[#0B1F3A]">
                        {submitSuccess.providerName} ({submitSuccess.companyName})
                      </strong>
                    </div>
                    <div className="font-mono tabular-nums">
                      <span className="text-slate-500 font-sans">Date &amp; Convives : </span>
                      <strong className="text-[#0B1F3A]">
                        {submitSuccess.eventDate} · {submitSuccess.guestCount} personnes
                      </strong>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#13325c] transition"
                    >
                      Revenir à la fiche prestation
                    </button>
                    <Link
                      to="/evenementiel"
                      onClick={() => setModalOpen(false)}
                      className="px-5 py-2.5 rounded-xl border border-[#D68910] text-[#D68910] text-xs font-bold hover:bg-[#D68910] hover:text-white transition"
                    >
                      Suivre mon devis depuis Événementiel →
                    </Link>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleMatchSubmit} className="space-y-3.5">
                  <div className="rounded-xl bg-[#FAF7F2] border border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="text-slate-500">Tarif indicatif : </span>
                      <strong className="font-mono tabular-nums text-[#0B1F3A]">
                        À partir de {formatFcfa(activeOffer.priceFcfa)}
                      </strong>
                    </div>
                    <span className="text-slate-600">{activeOffer.locationZone}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                        Nom et prénom *
                      </label>
                      <input
                        type="text"
                        required
                        value={clientName}
                        onChange={(e) => setClientName(e.target.value)}
                        placeholder="Ex. Fatou Kiné Gueye"
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-[#0B1F3A]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                        Organisation ou Entreprise
                      </label>
                      <input
                        type="text"
                        value={clientCompany}
                        onChange={(e) => setClientCompany(e.target.value)}
                        placeholder="Ex. Groupe Sonatel / Particulier"
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-[#0B1F3A]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                        E-mail de réponse *
                      </label>
                      <input
                        type="email"
                        required
                        value={clientEmail}
                        onChange={(e) => setClientEmail(e.target.value)}
                        placeholder="contact@entreprise.sn"
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-[#0B1F3A]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                        Téléphone / WhatsApp
                      </label>
                      <input
                        type="tel"
                        value={clientPhone}
                        onChange={(e) => setClientPhone(e.target.value)}
                        placeholder="+221 77 000 00 00"
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-[#0B1F3A]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                        Type d’événement
                      </label>
                      <input
                        type="text"
                        value={eventType}
                        onChange={(e) => setEventType(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-[#0B1F3A]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                        Date souhaitée *
                      </label>
                      <input
                        type="date"
                        required
                        value={eventDate}
                        onChange={(e) => setEventDate(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-[#0B1F3A]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                        Nombre d’invités
                      </label>
                      <input
                        type="number"
                        min={10}
                        max={10000}
                        value={guestCount}
                        onChange={(e) => setGuestCount(Number(e.target.value) || 50)}
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-[#0B1F3A] font-mono tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                      Lieu de l’événement *
                    </label>
                    <input
                      type="text"
                      required
                      value={eventLocation}
                      onChange={(e) => setEventLocation(e.target.value)}
                      placeholder="Ex. CICAD Diamniadio, King Fahd Palace Almadies..."
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-[#0B1F3A]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                      Précisions sur votre besoin
                    </label>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Contraintes horaires, exigences protocolaires, configuration de salle ou options attendues..."
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-[#0B1F3A]"
                    />
                  </div>

                  {submitError && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-700 font-medium">
                      {submitError}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                    <span className="text-xs text-slate-500">
                      Dossier pris en charge par le Responsable Événementiel Teranex.
                    </span>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setModalOpen(false)}
                        className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Annuler
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="px-5 py-2.5 rounded-xl bg-[#D68910] hover:bg-[#b8750b] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-2 transition"
                      >
                        {submitting ? 'Transmission...' : 'Envoyer ma demande de devis'}
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
