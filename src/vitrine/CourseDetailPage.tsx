import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  FileText,
  Globe,
  GraduationCap,
  Headphones,
  Infinity as InfinityIcon,
  Layers,
  MapPin,
  MessageSquare,
  MonitorSmartphone,
  Play,
  PlayCircle,
  QrCode,
  Send,
  ShieldCheck,
  Star,
  ThumbsDown,
  ThumbsUp,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import type {
  InstructorCourse,
  InstructorLesson,
  PublicShowcaseInstructorCard,
  PublicShowcaseOverviewPayload,
  TrainingModality,
} from '../types';
import { resolveMediaUrl } from '../lib/mediaAssets';
import { downloadCommercialDocumentPdf } from '../lib/commercialDocumentPdf';
import { ProfileAvatar } from '../components/ui/MediaAvatar';

interface CourseDetailPageProps {
  liveData: PublicShowcaseOverviewPayload | null;
  onRefreshLiveData?: () => void;
}

interface CourseReviewItem {
  id: string;
  authorName: string;
  authorOrg: string;
  rating: number;
  dateLabel: string;
  comment: string;
  helpfulCount: number;
}

type SectionTabId = 'apercu' | 'contenu' | 'avis' | 'description' | 'auteur';

const SECTION_TABS: Array<{ id: SectionTabId; label: string }> = [
  { id: 'apercu', label: 'Aperçu' },
  { id: 'contenu', label: 'Contenu' },
  { id: 'avis', label: 'Avis' },
  { id: 'description', label: 'Description' },
  { id: 'auteur', label: 'Formateur' },
];

const MODALITY_LABELS: Record<TrainingModality, string> = {
  EN_LIGNE: '100 % En ligne',
  PRESENTIEL: 'Présentiel',
  HYBRIDE: 'Hybride (Visio + Présentiel)',
};

const LEVEL_LABELS: Record<string, string> = {
  TOUS_NIVEAUX: 'Tous niveaux',
  DEBUTANT: 'Fondamentaux',
  INTERMEDIAIRE: 'Intermédiaire',
  AVANCE: 'Avancé / Direction',
};

const LESSON_TYPE_LABELS: Record<string, string> = {
  VIDEO: 'Vidéo',
  PDF: 'Document PDF',
  WORD: 'Modèle Word',
  AUDIO: 'Audio',
  TEXTE: 'Fiche mémo',
  ATELIER: 'Atelier pratique',
};

function formatFcfa(n: number): string {
  return `${new Intl.NumberFormat('fr-FR').format(Math.round(n))} FCFA`;
}

function getLessonIcon(type: string) {
  switch (type) {
    case 'VIDEO':
      return PlayCircle;
    case 'AUDIO':
      return Headphones;
    case 'ATELIER':
      return Wrench;
    default:
      return FileText;
  }
}

const COURSE_OUTCOMES_BY_ID: Record<string, string[]> = {
  'ic-1': [
    'Concevoir une architecture cloud souveraine conforme aux exigences de la CDP Sénégal',
    'Mettre en place le cloisonnement multi-organisations et le contrôle d’accès par rôles',
    'Sécuriser les échanges applicatifs et appliquer la règle de sauvegarde chiffrée 3-2-1',
    'Rédiger un cahier des charges sécurité B2B prêt pour les appels d’offres UEMOA',
    'Déployer des workflows numériques fiables adaptés aux contraintes réseaux locales',
    'Préparer la documentation d’audit technique pour les directions informatiques',
  ],
  'ic-2': [
    'Paramétrer le plan comptable SYSCOHADA révisé (classes 1 à 8) sans erreur d’imputation',
    'Automatiser le suivi des journaux auxiliaires (Ventes, Achats, Banque, Caisse)',
    'Maîtriser les écritures d’inventaire, les rapprochements bancaires et le contrôle TVA',
    'Produire la liasse fiscale et les notes annexes conformes aux normes OHADA',
    'Exploiter les modèles Word et études de cas corrigées en séance présentielle',
    'Fiabiliser la clôture annuelle devant les commissaires aux comptes',
  ],
  'ic-3': [
    'Orchestrer le protocole officiel, l’accueil VIP et le placement des tables d’honneur',
    'Structurer la régie technique et la coordination sécurité sur de grands sites (CICAD)',
    'Piloter l’accréditation des délégations, de la presse et des partenaires institutionnels',
    'Gérer le conducteur minute par minute et anticiper les aléas le jour J',
    'Élaborer les checklists terrain et plans de salle exploitables par toute l’équipe',
    'Évaluer la prestation des fournisseurs audiovisuels et traiteurs',
  ],
  'ic-4': [
    'Identifier les obligations légales des responsables de traitement auprès de la CDP',
    'Conduire un audit complet des habilitations, mots de passe et journaux d’accès',
    'Mettre en œuvre un plan de réponse aux incidents de sécurité informatique',
    'Encadrer les contrats de sous-traitance et la réversibilité des données',
    'Sensibiliser les équipes métiers aux risques d’hameçonnage et fuites de données',
    'Préparer le dossier de conformité Loi n° 2008-12 pour la direction générale',
  ],
  'ic-5': [
    'Maîtriser la posture d’intervention diplomatique et le protocole institutionnel de haut niveau',
    'Conduire des négociations stratégiques et désamorcer les crises publiques ou organisationnelles',
    'Structurer un engagement territorial de proximité : concertation citoyenne, jeunesse et économie locale',
    'Piloter la médiation foncière, communautaire et inter-acteurs avec méthode et fermeté',
    'Appliquer la discipline d’exécution rapide et la reddition de comptes budgétaire transparente',
    'Produire des bilans d’impact vérifiables alignés sur le leadership d’action citoyenne et exécutive',
  ],
};

const SEEDED_REVIEWS_BY_COURSE: Record<string, CourseReviewItem[]> = {
  'ic-1': [
    {
      id: 'rev-101',
      authorName: 'Awa Diagne',
      authorOrg: 'Sonatel Business SA',
      rating: 5,
      dateLabel: 'Il y a 2 semaines',
      comment:
        'Programme très concret sur l’isolation des données et les exigences CDP. Le modèle de cahier des charges Word nous a servi dès la semaine suivante.',
      helpfulCount: 14,
    },
    {
      id: 'rev-102',
      authorName: 'Mamadou Lamine Sow',
      authorOrg: 'Banque Atlantique Dakar',
      rating: 5,
      dateLabel: 'Il y a 1 mois',
      comment:
        'Excellente pédagogie d’Ibrahima Diallo. Les explications sur la politique de sauvegarde 3-2-1 et les accès multi-filiales sont immédiatement applicables.',
      helpfulCount: 9,
    },
    {
      id: 'rev-103',
      authorName: 'Cheikh Omar Bâ',
      authorOrg: 'Consultant IT Indépendant',
      rating: 4,
      dateLabel: 'Il y a 2 mois',
      comment:
        'Contenu clair et adapté au contexte sénégalais. L’accès asynchrone m’a permis de suivre chaque séquence entre deux missions.',
      helpfulCount: 5,
    },
  ],
  'ic-2': [
    {
      id: 'rev-201',
      authorName: 'Khadim Ndiaye',
      authorOrg: 'Senelec Digital',
      rating: 5,
      dateLabel: 'Il y a 3 semaines',
      comment:
        'L’atelier présentiel au Plateau sur la liasse fiscale SYSCOHADA révisée a levé toutes nos zones d’ombre avant la clôture annuelle.',
      helpfulCount: 12,
    },
    {
      id: 'rev-202',
      authorName: 'Aminata Diallo',
      authorOrg: 'Direction Financière',
      rating: 5,
      dateLabel: 'Il y a 1 mois',
      comment:
        'Parcours très structuré pour une équipe comptable complète. Le format hybride évite d’immobiliser tout le service pendant une semaine.',
      helpfulCount: 8,
    },
  ],
  'ic-3': [
    {
      id: 'rev-301',
      authorName: 'Mariama Bâ',
      authorOrg: 'Port Autonome de Dakar',
      rating: 5,
      dateLabel: 'Il y a 1 mois',
      comment:
        'La mise en situation autour des accréditations VIP et du protocole d’honneur est d’une grande utilité pour nos forums internationaux.',
      helpfulCount: 7,
    },
  ],
  'ic-4': [
    {
      id: 'rev-401',
      authorName: 'Fatou Kiné Gueye',
      authorOrg: 'Assurances Teranga',
      rating: 5,
      dateLabel: 'Il y a 2 semaines',
      comment:
        'Ndeye Fatou Mbaye maîtrise parfaitement la réglementation CDP Sénégal. Grille d’audit immédiatement exploitable par nos équipes.',
      helpfulCount: 11,
    },
  ],
  'ic-5': [
    {
      id: 'rev-501',
      authorName: 'Mamadou Moustapha Ndiaye',
      authorOrg: 'Direction de Cabinet Institutionnel',
      rating: 5,
      dateLabel: 'Il y a 1 semaine',
      comment:
        'Intervention remarquable d’Alyaya Dia. Les protocoles de médiation et la méthode d’exécution rapide orientée résultats répondent exactement aux réalités des décideurs publics.',
      helpfulCount: 15,
    },
    {
      id: 'rev-502',
      authorName: 'Sokhna Fatou Diop',
      authorOrg: 'Directrice Générale Adjointe · Dakar',
      rating: 5,
      dateLabel: 'Il y a 3 semaines',
      comment:
        'Programme exigeant réservé aux cadres dirigeants et élus. L’étude de cas sur la reddition de comptes et le dialogue de terrain est directement transposable.',
      helpfulCount: 10,
    },
  ],
};

function buildCourseOutcomes(course: InstructorCourse): string[] {
  if (COURSE_OUTCOMES_BY_ID[course.id]) return COURSE_OUTCOMES_BY_ID[course.id];
  const fromChapters = course.chapters.map(
    (ch) => `Maîtriser ${ch.title.replace(/^Chapitre\s+\d+\s*:\s*/i, '')} (${ch.description})`,
  );
  return [
    ...fromChapters,
    `Appliquer les compétences clés de ${course.category} dans un contexte professionnel`,
    'Valider les exercices pratiques et obtenir l’attestation nominative vérifiable par QR code',
  ];
}

function buildInitialReviews(course: InstructorCourse): CourseReviewItem[] {
  if (SEEDED_REVIEWS_BY_COURSE[course.id]) return SEEDED_REVIEWS_BY_COURSE[course.id];
  return [
    {
      id: `rev-auto-${course.id}`,
      authorName: 'Participant vérifié',
      authorOrg: 'Teranga Prestige Formation',
      rating: Math.round(course.rating || 5),
      dateLabel: 'Récemment',
      comment: `Formation ${course.title} très bien structurée par ${course.instructorName}, avec des supports directement utilisables sur le terrain.`,
      helpfulCount: 4,
    },
  ];
}

export const CourseDetailPage: React.FC<CourseDetailPageProps> = ({
  liveData,
  onRefreshLiveData,
}) => {
  const { courseId } = useParams<{ courseId: string }>();

  const allCourses = liveData?.trainingCourses || [];
  const featuredInstructors = liveData?.featuredInstructors || [];

  const course = useMemo(
    () => allCourses.find((c) => c.id === courseId) || null,
    [allCourses, courseId],
  );

  const instructor: PublicShowcaseInstructorCard | null = useMemo(() => {
    if (!course) return null;
    return (
      featuredInstructors.find((i) => i.id === course.instructorId) || {
        id: course.instructorId,
        name: course.instructorName,
        specialty: `${course.category} · Formateur Teranex`,
        city: 'Dakar, Sénégal',
        avatarUrl: course.instructorAvatarUrl,
        coursesCount: allCourses.filter((c) => c.instructorId === course.instructorId).length || 1,
        totalEnrolled: course.enrolledCount,
        categories: [course.category],
        modalities: [course.modality],
      }
    );
  }, [allCourses, course, featuredInstructors]);

  // Navigation & UI state
  const [activeTab, setActiveTab] = useState<SectionTabId>('apercu');
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [heroImageFailed, setHeroImageFailed] = useState(false);
  const [openChapterIds, setOpenChapterIds] = useState<Record<string, boolean>>({});
  const [showAllChapters, setShowAllChapters] = useState(false);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);

  // Interactive reviews state
  const [reviews, setReviews] = useState<CourseReviewItem[]>([]);
  const [reviewFilter, setReviewFilter] = useState<'latest' | 'highest' | '5' | '4'>('latest');
  const [helpfulVotes, setHelpfulVotes] = useState<Record<string, 'up' | 'down' | null>>({});
  const [showAllReviews, setShowAllReviews] = useState(false);
  const [reviewFormOpen, setReviewFormOpen] = useState(false);
  const [newReviewName, setNewReviewName] = useState('');
  const [newReviewOrg, setNewReviewOrg] = useState('');
  const [newReviewRating, setNewReviewRating] = useState(5);
  const [newReviewComment, setNewReviewComment] = useState('');

  // Preview lesson modal
  const [previewLesson, setPreviewLesson] = useState<InstructorLesson | null>(null);

  // Matchmaking / enrollment modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [audienceType, setAudienceType] = useState<'PARTICULIER' | 'ENTREPRISE'>('PARTICULIER');
  const [requesterName, setRequesterName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [requesterEmail, setRequesterEmail] = useState('');
  const [requesterPhone, setRequesterPhone] = useState('');
  const [supportType, setSupportType] = useState('Accompagnement individuel / Coaching exécutif');
  const [functionRole, setFunctionRole] = useState('Diplomate');
  const [requestModality, setRequestModality] = useState<TrainingModality>('EN_LIGNE');
  const [participantsCount, setParticipantsCount] = useState<number>(1);
  const [desiredStartDate, setDesiredStartDate] = useState('2026-12-15');
  const [locationOrCity, setLocationOrCity] = useState('Dakar / En ligne');
  const [objectives, setObjectives] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<{
    reference: string;
    message: string;
    instructorName: string;
  } | null>(null);

  const [trackModalOpen, setTrackModalOpen] = useState(false);
  const [trackRef, setTrackRef] = useState('');
  const [trackEmail, setTrackEmail] = useState('');
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackResult, setTrackResult] = useState<{
    reference: string;
    title: string;
    organizationName: string;
    desiredStartDate: string;
    locationOrCity: string;
    participantsCount: number;
    stageLabel: string;
    finalQuoteNumber?: string;
    finalClientTotalFcfa?: number;
    finalQuoteNotes?: string;
    clientQuoteItems?: Array<{
      id: string;
      label: string;
      details?: string;
      quantity: number;
      unitPriceFcfa: number;
      totalFcfa: number;
    }>;
    isFinalQuoteReady: boolean;
  } | null>(null);

  // Reset per-course UI when route courseId changes
  useEffect(() => {
    setHeroImageFailed(false);
    setShowAllChapters(false);
    setDescriptionExpanded(false);
    setShowAllReviews(false);
    setReviewFormOpen(false);
    setPreviewLesson(null);
    setModalOpen(false);
    if (course) {
      const initialOpen: Record<string, boolean> = {};
      if (course.chapters[0]) {
        initialOpen[course.chapters[0].id] = true;
      }
      setOpenChapterIds(initialOpen);
      setReviews(buildInitialReviews(course));
      setRequestModality(course.modality);
      setAudienceType(course.pricingModel === 'B2B_LICENSE' ? 'ENTREPRISE' : 'PARTICULIER');
      setParticipantsCount(course.pricingModel === 'B2B_LICENSE' ? 10 : 1);
    }
  }, [course?.id]);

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
  }, [course?.id]);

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

  if (!course) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center space-y-5">
        <GraduationCap className="w-12 h-12 text-[#0F9D73] mx-auto" />
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A]">
          Programme de formation introuvable
        </h1>
        <p className="text-sm text-slate-600">
          Ce module n’existe pas ou n’est plus publié dans le catalogue actuel. Consultez la liste complète de nos formations disponibles.
        </p>
        <Link
          to="/formation"
          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#0B1F3A] text-white text-sm font-bold hover:bg-[#13325c] transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Retour au catalogue Formation
        </Link>
      </div>
    );
  }

  const activeCourse = course;
  const isDiplomateCourse = activeCourse.id === 'ic-5';

  const totalLessons = activeCourse.chapters.reduce(
    (sum, ch) => sum + (ch.lessons ? ch.lessons.length : 0),
    0,
  );
  const textLessonsCount = activeCourse.chapters.reduce(
    (sum, ch) =>
      sum +
      ch.lessons.filter((l) => l.type === 'PDF' || l.type === 'WORD' || l.type === 'TEXTE').length,
    0,
  );
  const freePreviewLesson =
    activeCourse.chapters.flatMap((ch) => ch.lessons).find((l) => l.isFreePreview) ||
    activeCourse.chapters[0]?.lessons[0] ||
    null;

  const outcomes = buildCourseOutcomes(activeCourse);
  const allExpanded =
    activeCourse.chapters.length > 0 && activeCourse.chapters.every((ch) => openChapterIds[ch.id]);
  const visibleChapters = showAllChapters ? activeCourse.chapters : activeCourse.chapters.slice(0, 4);
  const resolvedCover = resolveMediaUrl(activeCourse.images?.[0]);

  const ratingStats = [5, 4, 3, 2, 1].map((star) => {
    const count = reviews.filter((r) => Math.round(r.rating) === star).length;
    const pct = reviews.length > 0 ? Math.round((count / reviews.length) * 100) : star === 5 ? 85 : 0;
    return { star, pct };
  });

  const averageRating =
    reviews.length > 0
      ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)
      : activeCourse.rating.toFixed(1);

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
  const otherCourses = allCourses.filter((c) => c.id !== activeCourse.id).slice(0, 3);

  function scrollToSection(id: SectionTabId) {
    setActiveTab(id);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function toggleAllChapters() {
    const target = !allExpanded;
    const next: Record<string, boolean> = {};
    activeCourse.chapters.forEach((ch) => {
      next[ch.id] = target;
    });
    setOpenChapterIds(next);
    if (target) setShowAllChapters(true);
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
    const created: CourseReviewItem = {
      id: `rev-user-${Date.now()}`,
      authorName: newReviewName.trim(),
      authorOrg: newReviewOrg.trim() || 'Apprenant Teranex',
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

  function openEnrollModal(targetAudience: 'PARTICULIER' | 'ENTREPRISE') {
    setAudienceType(targetAudience);
    setParticipantsCount(targetAudience === 'PARTICULIER' ? 1 : 10);
    if (activeCourse.id === 'ic-5') {
      setSupportType(
        targetAudience === 'PARTICULIER'
          ? 'Accompagnement individuel / Coaching exécutif'
          : 'Accompagnement de cabinet & direction',
      );
      setFunctionRole('Diplomate');
    }
    setLocationOrCity(
      targetAudience === 'PARTICULIER'
        ? activeCourse.locationOrPlatform || 'En ligne / Dakar'
        : 'Dakar Plateau / Intra-entreprise',
    );
    setSubmitError(null);
    setSubmitSuccess(null);
    setModalOpen(true);
  }

  async function handleMatchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    try {
      const effectiveAudience =
        isDiplomateCourse && supportType === 'Accompagnement individuel / Coaching exécutif'
          ? 'PARTICULIER'
          : isDiplomateCourse
            ? 'ENTREPRISE'
            : audienceType;
      const res = await fetch('/api/public/training-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audienceType: effectiveAudience,
          courseId: activeCourse.id,
          instructorId: activeCourse.instructorId,
          requesterName,
          organizationName,
          requesterEmail,
          requesterPhone,
          supportType: isDiplomateCourse ? supportType : undefined,
          functionRole: isDiplomateCourse ? functionRole : undefined,
          modality: requestModality,
          participantsCount:
            isDiplomateCourse && effectiveAudience === 'PARTICULIER' ? 1 : participantsCount,
          desiredStartDate,
          locationOrCity,
          objectives,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        message?: string;
        instructorName?: string;
        request?: { reference: string };
      };
      if (!res.ok) {
        setSubmitError(data.error || 'Impossible de transmettre la demande.');
        return;
      }
      const refCode = data.request?.reference || 'DEM-FRM-2026';
      setSubmitSuccess({
        reference: refCode,
        message:
          data.message ||
          `Votre demande a bien été reçue par le Responsable de Formation, qui la transmet à ${activeCourse.instructorName} pour établissement du devis détaillé.`,
        instructorName: data.instructorName || activeCourse.instructorName,
      });
      setTrackRef(refCode);
      setTrackEmail(requesterEmail.trim());
      setObjectives('');
      onRefreshLiveData?.();
    } catch {
      setSubmitError('Erreur réseau lors de l’envoi de votre inscription.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTrackTrainingQuote(e?: React.FormEvent, overrideRef?: string, overrideEmail?: string) {
    e?.preventDefault();
    const refVal = (overrideRef ?? trackRef).trim();
    const emailVal = (overrideEmail ?? trackEmail).trim();
    if (!refVal || !emailVal) return;
    setTrackLoading(true);
    setTrackError(null);
    try {
      const qs = new URLSearchParams({ ref: refVal, email: emailVal });
      const res = await fetch(`/api/public/training-requests/track?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setTrackError(data.error || 'Dossier de formation introuvable.');
        setTrackResult(null);
        return;
      }
      setTrackResult(data.tracking);
    } catch {
      setTrackError('Impossible de vérifier votre devis pour le moment.');
    } finally {
      setTrackLoading(false);
    }
  }

  return (
    <div className="bg-[#FAF7F2] pb-20">
      {/* 1. HERO SOMBRE IDENTITAIRE DU COURS (ALIGNÉ SUR LE MODÈLE DE RÉFÉRENCE) */}
      <section className="bg-gradient-to-br from-[#071426] via-[#0B1F3A] to-[#122e54] text-white py-10 lg:py-14 border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* Colonne gauche Hero (8 cols) */}
          <div className="lg:col-span-8 space-y-5">
            {/* Fil d'Ariane */}
            <nav aria-label="Fil d'Ariane" className="flex items-center gap-2 text-xs text-slate-300">
              <Link to="/formation" className="hover:text-white transition">
                Formations
              </Link>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-slate-100 font-medium truncate">{course.title}</span>
            </nav>

            {/* Métadonnées concises sans empilement excessif */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-[#6ee7b7]">
              <span>{course.category}</span>
              <span aria-hidden="true">·</span>
              <span>{MODALITY_LABELS[course.modality]}</span>
              <span aria-hidden="true">·</span>
              <span>{LEVEL_LABELS[course.level] || course.level}</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#F5C15C]">
                {course.status === 'PUBLISHED' ? 'Session ouverte' : 'Sur demande entreprise'}
              </span>
              {course.targetAudience && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-[#F5C15C] font-bold">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    {course.targetAudience}
                  </span>
                </>
              )}
            </div>

            <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold leading-[1.14] tracking-tight text-white text-balance">
              {course.title}
            </h1>

            <p className="text-base sm:text-[17px] text-slate-200 leading-[1.6] max-w-3xl">
              {course.description}
            </p>

            {/* Barre de faits clés (note, durée, leçons, langue, certificat) */}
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
                  {reviews.length} avis ({course.enrolledCount} inscrits)
                </span>
              </button>

              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                <Clock className="w-3.5 h-3.5 text-[#6ee7b7]" />
                {course.estimatedDuration}
              </span>

              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                <BookOpen className="w-3.5 h-3.5 text-[#6ee7b7]" />
                {course.chapters.length} module{course.chapters.length > 1 ? 's' : ''} ·{' '}
                {totalLessons} séquences
              </span>

              <span className="inline-flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-[#6ee7b7]" />
                Français
              </span>

              <span className="inline-flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5 text-[#F5C15C]" />
                Attestation QR incluse
              </span>
            </div>

            {/* Bloc Formateur / Auteur en bas du Hero */}
            <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
              <button
                type="button"
                onClick={() => scrollToSection('auteur')}
                className="inline-flex items-center gap-3 text-left group"
              >
                <ProfileAvatar
                  src={course.instructorAvatarUrl}
                  name={course.instructorName}
                  size="md"
                  tone="emerald"
                />
                <div>
                  <div className="text-[11px] text-slate-300">Animé par</div>
                  <div className="text-sm font-bold text-white group-hover:text-[#6ee7b7] transition">
                    {course.instructorName}
                  </div>
                </div>
              </button>

              <Link
                to="/formation"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Tous les modules
              </Link>
            </div>
          </div>

          {/* Aperçu média à droite du Hero (4 cols — défile hors écran lors du scroll, laissant la carte d'inscription coller proprement en dessous de la barre d'onglets) */}
          <div className="lg:col-span-4">
            <div className="rounded-2xl overflow-hidden bg-white border border-white/15 shadow-2xl">
              <div className="relative aspect-[16/10] bg-gradient-to-br from-[#071426] via-[#132e54] to-[#0a4a39]">
                {resolvedCover && !heroImageFailed ? (
                  <img
                    src={resolvedCover}
                    alt={course.title}
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImageFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-white">
                    <GraduationCap className="w-10 h-10 text-[#6ee7b7] mb-2" />
                    <span className="text-sm font-semibold">{course.title}</span>
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#071426]/80 via-[#071426]/20 to-transparent" />
                {freePreviewLesson && (
                  <button
                    type="button"
                    onClick={() => setPreviewLesson(freePreviewLesson)}
                    className="absolute bottom-3 left-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white text-[#0B1F3A] hover:bg-slate-100 text-xs font-bold shadow-md transition"
                  >
                    <Play className="w-3.5 h-3.5 fill-current text-[#0F9D73]" />
                    Aperçu d’une séquence
                  </button>
                )}
                <div className="absolute bottom-3 right-3 text-right text-white">
                  <div className="text-sm font-extrabold text-[#6ee7b7]">
                    Sur devis
                  </div>
                </div>
              </div>
              {course.nextSessionDate && (
                <div className="px-4 py-2.5 bg-slate-50 text-xs text-[#0B1F3A] flex items-center justify-between gap-2 border-t border-slate-200">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Calendar className="w-3.5 h-3.5 text-[#0F9D73]" />
                    Prochaine session
                  </span>
                  <span className="font-mono tabular-nums font-bold">{course.nextSessionDate}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 2. BARRE D'ONGLETS FIXE AU SCROLL (EXACTEMENT SOUS LE HEADER PRINCIPAL) */}
      <div className="sticky top-[58px] lg:top-[64px] z-30 bg-white border-b border-slate-200 shadow-2xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-4">
          <nav
            aria-label="Sections de la formation"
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
            <span className="text-xs font-bold text-[#0B1F3A]">
              Sur devis
            </span>
            <button
              type="button"
              onClick={() => openEnrollModal(audienceType)}
              className="px-3.5 py-1.5 rounded-lg bg-[#0F9D73] hover:bg-[#0c825f] text-white text-xs font-bold transition whitespace-nowrap"
            >
              {course.ctaLabel || 'Demander un devis'}
            </button>
          </div>
        </div>
      </div>

      {/* 3. CORPS PRINCIPAL EN 2 COLONNES + CARTE LATÉRALE STICKY AU SCROLL */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* COLONNE PRINCIPALE GAUCHE (8 cols) */}
        <div className="lg:col-span-8 space-y-12 order-2 lg:order-1">
          {/* SECTION 1 : APERÇU — CE QUI EST INCLUS */}
          <section id="apercu" className="scroll-mt-[132px] space-y-5 pb-10 border-b border-slate-200">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#0B1F3A]/5 text-[#0B1F3A] flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4" />
              </div>
              <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">
                Ce que vous maîtriserez dans ce programme
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {outcomes.map((item) => (
                <div key={item} className="flex items-start gap-2.5 text-sm text-slate-700 leading-relaxed">
                  <CheckCircle2 className="w-4 h-4 text-[#0F9D73] shrink-0 mt-1" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </section>

          {/* SECTION 2 : CONTENU DÉTAILLÉ DU COURS (ACCORDÉON DES MODULES & SÉQUENCES) */}
          <section id="contenu" className="scroll-mt-[132px] space-y-5 pb-10 border-b border-slate-200">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#0B1F3A]/5 text-[#0B1F3A] flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">
                Contenu de la formation
              </h2>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
                <span>
                  <strong>{course.chapters.length}</strong> module
                  {course.chapters.length > 1 ? 's' : ''}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong>{totalLessons}</strong> séquence{totalLessons > 1 ? 's' : ''}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong>{course.estimatedDuration}</strong> au total
                </span>
                {textLessonsCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      <strong>{textLessonsCount}</strong> support{textLessonsCount > 1 ? 's' : ''} PDF/Word
                    </span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={toggleAllChapters}
                className="text-xs font-bold text-[#0B1F3A] hover:text-[#0F9D73] transition whitespace-nowrap"
              >
                {allExpanded ? 'Tout réduire' : 'Tout développer'}
              </button>
            </div>

            <div className="space-y-3">
              {visibleChapters.map((chapter, idx) => {
                const isOpen = Boolean(openChapterIds[chapter.id]);
                const chapterMinutes = chapter.lessons.reduce(
                  (sum, l) => sum + (l.durationMinutes || 0),
                  0,
                );
                return (
                  <div
                    key={chapter.id}
                    className="rounded-xl border border-slate-200 bg-white overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setOpenChapterIds((prev) => ({
                          ...prev,
                          [chapter.id]: !prev[chapter.id],
                        }))
                      }
                      aria-expanded={isOpen}
                      className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50/80 transition"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-sm font-bold text-[#0B1F3A]">
                          {chapter.title}
                        </div>
                        <div className="text-xs text-slate-500 truncate">{chapter.description}</div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-xs font-mono tabular-nums text-slate-500 hidden sm:inline">
                          {chapter.lessons.length} séq. · {chapterMinutes} min
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-[11px] font-mono tabular-nums font-semibold text-slate-700">
                          0{idx + 1}
                        </span>
                        <ChevronDown
                          className={`w-4 h-4 text-slate-500 transition-transform ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </div>
                    </button>

                    {isOpen && (
                      <div className="border-t border-slate-200 divide-y divide-slate-100 bg-white">
                        {chapter.lessons.map((lesson) => {
                          const Icon = getLessonIcon(lesson.type);
                          return (
                            <div
                              key={lesson.id}
                              className="px-5 py-3 flex items-center justify-between gap-3 text-xs hover:bg-[#FAF7F2]/60 transition"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <Icon className="w-4 h-4 text-[#0B1F3A] shrink-0" />
                                <span className="font-medium text-slate-800 truncate">
                                  {lesson.title}
                                </span>
                                {lesson.isFreePreview && (
                                  <button
                                    type="button"
                                    onClick={() => setPreviewLesson(lesson)}
                                    className="text-[11px] font-bold text-[#0F9D73] hover:underline whitespace-nowrap shrink-0"
                                  >
                                    Aperçu gratuit
                                  </button>
                                )}
                              </div>
                              <div className="flex items-center gap-3 shrink-0 text-slate-500 font-mono tabular-nums">
                                <span className="hidden sm:inline">
                                  {LESSON_TYPE_LABELS[lesson.type] || lesson.type}
                                </span>
                                <span>{lesson.durationMinutes} min</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              {course.chapters.length > 4 && !showAllChapters && (
                <button
                  type="button"
                  onClick={() => setShowAllChapters(true)}
                  className="w-full py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-[#0B1F3A] transition"
                >
                  Afficher tous les modules ({course.chapters.length})
                </button>
              )}
            </div>
          </section>

          {/* SECTION 3 : AVIS & ÉVALUATIONS */}
          <section id="avis" className="scroll-mt-[132px] space-y-6 pb-10 border-b border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#0B1F3A]/5 text-[#0B1F3A] flex items-center justify-center shrink-0">
                  <MessageSquare className="w-4 h-4" />
                </div>
                <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">
                  Avis des apprenants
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
                    placeholder="Entreprise ou fonction"
                    className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs text-[#0B1F3A]"
                  />
                  <select
                    value={newReviewRating}
                    onChange={(e) => setNewReviewRating(Number(e.target.value))}
                    aria-label="Votre note"
                    className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs text-[#0B1F3A]"
                  >
                    <option value={5}>5 étoiles — Excellent</option>
                    <option value={4}>4 étoiles — Très utile</option>
                    <option value={3}>3 étoiles — Satisfaisant</option>
                  </select>
                </div>
                <textarea
                  rows={2}
                  required
                  value={newReviewComment}
                  onChange={(e) => setNewReviewComment(e.target.value)}
                  placeholder="Partagez votre retour sur la clarté des modules et l’accompagnement du formateur..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs text-[#0B1F3A]"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-[#0F9D73] hover:bg-[#0c825f] text-white text-xs font-bold transition"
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
                    {reviews.length} avis vérifiés · {course.enrolledCount} inscrits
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
                <label htmlFor="review-filter" className="text-xs text-slate-500">
                  Filtrer les avis
                </label>
                <select
                  id="review-filter"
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
                {displayedReviews.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    Aucun avis ne correspond à ce filtre.
                  </p>
                ) : (
                  displayedReviews.map((rev) => {
                    const vote = helpfulVotes[rev.id] || null;
                    const displayedHelpful = rev.helpfulCount + (vote === 'up' ? 1 : 0);
                    return (
                      <div key={rev.id} className="py-5 first:pt-2 last:pb-2 flex items-start gap-4">
                        <ProfileAvatar name={rev.authorName} size="md" tone="blue" />
                        <div className="flex-1 min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="text-sm font-bold text-[#0B1F3A]">
                                {rev.authorName}
                              </span>
                              <span className="text-xs text-slate-500 ml-2">· {rev.authorOrg}</span>
                            </div>
                            <span className="text-xs text-slate-400">{rev.dateLabel}</span>
                          </div>
                          <div className="flex items-center gap-0.5 text-[#D9A441]">
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Star
                                key={n}
                                className={`w-3.5 h-3.5 ${
                                  n <= rev.rating ? 'fill-current' : 'text-slate-200'
                                }`}
                              />
                            ))}
                          </div>
                          <p className="text-sm text-slate-700 leading-relaxed">{rev.comment}</p>
                          <div className="flex items-center gap-3 pt-1 text-xs text-slate-500">
                            <span>Cet avis vous a-t-il été utile ?</span>
                            <button
                              type="button"
                              onClick={() => handleVoteHelpful(rev.id, 'up')}
                              aria-label="Avis utile"
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border transition ${
                                vote === 'up'
                                  ? 'border-[#0F9D73] bg-emerald-50 text-[#0F9D73] font-semibold'
                                  : 'border-slate-200 hover:bg-slate-50 text-slate-600'
                              }`}
                            >
                              <ThumbsUp className="w-3 h-3" />
                              <span className="font-mono tabular-nums">{displayedHelpful}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleVoteHelpful(rev.id, 'down')}
                              aria-label="Avis peu utile"
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border transition ${
                                vote === 'down'
                                  ? 'border-rose-300 bg-rose-50 text-rose-600 font-semibold'
                                  : 'border-slate-200 hover:bg-slate-50 text-slate-600'
                              }`}
                            >
                              <ThumbsDown className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {filteredReviews.length > 4 && (
                <div className="pt-2 text-right">
                  <button
                    type="button"
                    onClick={() => setShowAllReviews((v) => !v)}
                    className="text-xs font-bold text-[#0B1F3A] hover:text-[#0F9D73] transition"
                  >
                    {showAllReviews
                      ? 'Voir moins d’avis'
                      : `Voir tous les avis (${filteredReviews.length})`}
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* SECTION 4 : DESCRIPTION DÉTAILLÉE & APERÇU ATTESTATION QR */}
          <section
            id="description"
            className="scroll-mt-[132px] space-y-5 pb-10 border-b border-slate-200"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#0B1F3A]/5 text-[#0B1F3A] flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">Description</h2>
            </div>

            <div className="space-y-4">
              <p className="text-base font-bold text-[#D68910]">
                Parcours structuré étape par étape pour passer immédiatement de la théorie à la pratique opérationnelle.
              </p>

              <h3 className="text-lg font-bold text-[#0B1F3A]">
                Présentation pédagogique &amp; public concerné
              </h3>

              {course.targetAudience && (
                <div className="rounded-xl border border-slate-200 bg-amber-50/70 px-4 py-3 flex items-center gap-2.5 text-xs font-bold text-amber-900">
                  <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Public réservé : {course.targetAudience}</span>
                </div>
              )}

              <p className="text-sm text-slate-700 leading-relaxed">
                {course.description} Animée par {course.instructorName}, cette formation en modalité{' '}
                <strong>{MODALITY_LABELS[course.modality].toLowerCase()}</strong> ({course.locationOrPlatform || 'Plateforme Teranex'}){' '}
                {course.targetAudience
                  ? `s’adresse spécifiquement au public suivant : ${course.targetAudience.toLowerCase()}.`
                  : 's’adresse aussi bien aux particuliers qu’aux équipes d’entreprises et d’institutions au Sénégal et en Afrique de l’Ouest.'}
              </p>

              {descriptionExpanded && (
                <div className="space-y-3 text-sm text-slate-700 leading-relaxed">
                  <p>
                    Chaque module combine des apports méthodologiques ciblés, des modèles documentaires prêts à l’emploi et des mises en situation réelles. Les apprenants disposent d’un canal direct pour poser leurs questions au formateur et conservent l’ensemble de leurs supports dans leur espace personnel.
                  </p>
                  <p>
                    Pour les entreprises et institutions, le parcours peut être intégré au plan annuel de formation avec suivi nominatif des présences par émargement numérique et consolidation budgétaire en FCFA.
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={() => setDescriptionExpanded((v) => !v)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-[#0B1F3A] transition"
              >
                {descriptionExpanded ? 'Réduire la description' : 'Lire la suite'}
              </button>
            </div>

            {(course.referenceLabel || course.referenceSummary || course.referencePhotoUrl) && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex flex-col md:flex-row md:items-center gap-5">
                  {(course.referencePhotoUrl || isDiplomateCourse) && (
                    <div className="w-full md:w-64 lg:w-72 aspect-video rounded-xl overflow-hidden border border-slate-200 bg-slate-100 shrink-0">
                      <img
                        src={
                          resolveMediaUrl(
                            course.referencePhotoUrl ||
                              '/assets/aistudio/bureau-signature_4d957096.webp',
                          ) || '/assets/aistudio/bureau-signature_4d957096.webp'
                        }
                        alt="Matar Diène — Engagement citoyen & leadership d'action"
                        className="w-full h-full object-cover object-[50%_18%]"
                      />
                    </div>
                  )}
                  <div className="flex-1 min-w-0 space-y-2.5">
                    <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#0F9D73]">
                      <Globe className="w-4 h-4 shrink-0" />
                      <span>{course.referenceLabel || 'Référence officielle de la formation'}</span>
                    </div>
                    {course.referenceSummary && (
                      <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                        {course.referenceSummary}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Carte Aperçu Attestation officielle TERANGA PRESTIGE */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col sm:flex-row items-center gap-5">
              <div className="w-full sm:w-56 rounded-xl border border-slate-200 bg-white relative overflow-hidden shrink-0 grid grid-cols-12 min-h-[112px] shadow-xs">
                <div className="col-span-4 bg-[#0D1E3D] border-r-[3px] border-[#C89840] flex items-center justify-center p-2">
                  <img
                    src="/assets/aistudio/WhatsApp_Image_2026-11-28_at_13.53.58_e5bf24e5.jpeg"
                    alt="Teranga Prestige"
                    className="w-14 h-14 object-contain"
                  />
                </div>
                <div className="col-span-8 p-3 flex flex-col justify-between bg-white">
                  <div className="text-center space-y-1">
                    <div className="font-editorial text-[11px] font-bold tracking-wider text-[#C89840]">
                      ATTESTATION
                    </div>
                    <div className="text-[10px] font-bold text-[#0B1F3A] line-clamp-2">
                      {course.title}
                    </div>
                  </div>
                  <div className="mt-2 pt-1.5 border-t border-slate-100 flex items-center justify-between text-[9px] text-slate-500">
                    <span className="font-mono">{totalLessons} séquences</span>
                    <QrCode className="w-3.5 h-3.5 text-[#0D1E3D]" />
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <h4 className="text-base font-bold text-[#0B1F3A]">
                  Attestation nominative vérifiable par QR code
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  À l’issue du parcours et de la validation de l’émargement, votre attestation officielle PDF dotée d’un code QR d’authenticité est générée et archivée automatiquement dans votre Espace Apprenant et le dossier RH.
                </p>
              </div>
            </div>
          </section>

          {/* SECTION 5 : FORMATEUR & AUTEUR */}
          {instructor && (
            <section id="auteur" className="scroll-mt-[132px] space-y-5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#0B1F3A]/5 text-[#0B1F3A] flex items-center justify-center shrink-0">
                  <UserCheck className="w-4 h-4" />
                </div>
                <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">Formateur</h2>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 flex flex-col sm:flex-row items-start gap-5">
                <ProfileAvatar
                  src={instructor.avatarUrl}
                  name={instructor.name}
                  size="xl"
                  tone="emerald"
                  shape="rounded"
                />
                <div className="flex-1 space-y-2.5">
                  <div>
                    <h3 className="text-lg font-bold text-[#0B1F3A]">{instructor.name}</h3>
                    <div className="text-xs font-medium text-[#0F9D73]">
                      {instructor.specialty} · {instructor.city}
                    </div>
                  </div>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Expert praticien ({instructor.specialty}) accompagnant les directions générales, décideurs publics et organisations au Sénégal et dans l’espace UEMOA. {instructor.coursesCount} programme
                    {instructor.coursesCount > 1 ? 's' : ''} actif
                    {instructor.coursesCount > 1 ? 's' : ''} sur Teranex avec{' '}
                    <span className="font-mono tabular-nums font-semibold text-[#0B1F3A]">
                      {instructor.totalEnrolled}
                    </span>{' '}
                    apprenants formés.
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => openEnrollModal('ENTREPRISE')}
                      className="px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#13325c] text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                    >
                      {course.ctaLabel || 'Contacter ce formateur'}
                      <Send className="w-3.5 h-3.5" />
                    </button>
                    <Link
                      to="/formation"
                      className="px-4 py-2 rounded-xl border border-slate-300 text-[#0B1F3A] text-xs font-semibold hover:bg-slate-50 transition"
                    >
                      Voir tous ses modules
                    </Link>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* BANDEAU SOMBRE FINAL DE CONVERSION (FIDÈLE À LA CAPTURE 1) */}
          <section className="rounded-2xl bg-[#0B1F3A] text-white p-8 space-y-4">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-balance">
              {course.title}
            </h2>
            <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">
              {course.description}
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <button
                type="button"
                onClick={() => openEnrollModal(course.pricingModel === 'B2B_LICENSE' ? 'ENTREPRISE' : 'PARTICULIER')}
                className="px-6 py-3 rounded-xl bg-[#0F9D73] hover:bg-[#0c825f] text-white text-sm font-bold inline-flex items-center gap-2 transition"
              >
                {course.ctaLabel || 'S’inscrire maintenant'}
                <ArrowRight className="w-4 h-4" />
              </button>
              <span className="text-xs text-slate-300">
                {course.targetAudience
                  ? `${course.targetAudience} · Attestation QR incluse`
                  : 'Inscription individuelle ou déploiement entreprise · Attestation QR incluse'}
              </span>
            </div>
          </section>

          {/* AUTRES PROGRAMMES DISPONIBLES */}
          {otherCourses.length > 0 && (
            <section className="space-y-4 pt-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-lg font-bold text-[#0B1F3A]">
                  Autres modules de formation disponibles
                </h3>
                <Link
                  to="/formation"
                  className="text-xs font-bold text-[#0F9D73] hover:underline"
                >
                  Tout le catalogue →
                </Link>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {otherCourses.map((other) => (
                  <Link
                    key={other.id}
                    to={`/formation/cours/${other.id}`}
                    className="rounded-2xl border border-slate-200 bg-white p-4 hover:shadow-md transition flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-[#0F9D73]">
                        {other.category}
                      </div>
                      <div className="text-sm font-bold text-[#0B1F3A] line-clamp-2">
                        {other.title}
                      </div>
                      <div className="text-xs text-slate-500">
                        {other.instructorName} · {other.estimatedDuration}
                      </div>
                    </div>
                    <div className="text-xs font-bold text-[#0B1F3A] pt-2 border-t border-slate-100">
                      Sur devis
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* COLONNE LATÉRALE DROITE STICKY AU SCROLL (4 cols — EXACTEMENT COMME LA CAPTURE 2) */}
        <aside className="lg:col-span-4 lg:sticky lg:top-[128px] z-20 order-1 lg:order-2">
          <div className="rounded-2xl bg-white border border-slate-200 shadow-lg p-6 space-y-5">
            {/* Prix & Bascule rapide Particulier / Entreprise */}
            <div className="space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <div className="text-2xl font-extrabold text-[#0B1F3A]">
                    Sur devis
                  </div>
                </div>
                <span className="text-xs font-semibold text-[#0F9D73]">
                  {course.pricingModel === 'B2B_LICENSE' ? 'Licence / Groupe' : 'Sur mesure'}
                </span>
              </div>

              <div className="space-y-2">
                {course.ctaLabel ? (
                  <>
                    <button
                      type="button"
                      onClick={() => openEnrollModal('ENTREPRISE')}
                      className="w-full py-3.5 px-4 rounded-xl bg-[#0F9D73] hover:bg-[#0c825f] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition"
                    >
                      {course.ctaLabel}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEnrollModal('PARTICULIER')}
                      className="w-full py-3 px-4 rounded-xl border border-[#0B1F3A] text-[#0B1F3A] hover:bg-[#0B1F3A] hover:text-white text-xs font-bold inline-flex items-center justify-center transition"
                    >
                      Inscription individuelle (Élu / Directeur)
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => openEnrollModal('PARTICULIER')}
                      className="w-full py-3.5 px-4 rounded-xl bg-[#0F9D73] hover:bg-[#0c825f] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition"
                    >
                      Demander un devis (Particulier)
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEnrollModal('ENTREPRISE')}
                      className="w-full py-3 px-4 rounded-xl border border-[#0B1F3A] text-[#0B1F3A] hover:bg-[#0B1F3A] hover:text-white text-xs font-bold inline-flex items-center justify-center transition"
                    >
                      Demander un devis entreprise
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Liste "CE PROGRAMME COMPREND :" (fidèle à la capture 2) */}
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Ce programme comprend :
              </div>
              <ul className="space-y-2.5 text-xs text-slate-700">
                {course.targetAudience && (
                  <li className="flex items-center gap-3 font-semibold text-[#0B1F3A]">
                    <ShieldCheck className="w-4 h-4 text-[#0F9D73] shrink-0" />
                    <span>{course.targetAudience}</span>
                  </li>
                )}
                <li className="flex items-center gap-3">
                  <Clock className="w-4 h-4 text-slate-500 shrink-0" />
                  <span className="font-mono tabular-nums">
                    {course.estimatedDuration} de formation guidée
                  </span>
                </li>
                <li className="flex items-center gap-3">
                  <InfinityIcon className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>
                    {course.modality === 'EN_LIGNE'
                      ? 'Accès illimité aux ressources 24/7'
                      : `Format ${MODALITY_LABELS[course.modality].toLowerCase()}`}
                  </span>
                </li>
                <li className="flex items-center gap-3">
                  <MonitorSmartphone className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Compatible ordinateur, tablette et mobile</span>
                </li>
                <li className="flex items-center gap-3">
                  <Award className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Attestation officielle avec QR code</span>
                </li>
                <li className="flex items-center gap-3">
                  <FileText className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>
                    {course.chapters.length} modules · {totalLessons} séquences &amp; supports
                  </span>
                </li>
                {course.locationOrPlatform && (
                  <li className="flex items-center gap-3">
                    <MapPin className="w-4 h-4 text-slate-500 shrink-0" />
                    <span className="truncate">{course.locationOrPlatform}</span>
                  </li>
                )}
                <li className="flex items-center gap-3">
                  <Globe className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Français</span>
                </li>
              </ul>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
              <Link
                to="/connexion?space=learner&target=learner"
                className="font-semibold text-[#0B1F3A] hover:underline"
              >
                Déjà inscrit ? Espace Apprenant →
              </Link>
              <button
                type="button"
                onClick={() => scrollToSection('auteur')}
                className="font-semibold text-[#0F9D73] hover:underline"
              >
                Voir le formateur
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* BOUTON FLOTTANT RETOUR EN HAUT (CONFORME À LA CAPTURE 2) */}
      {showScrollTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Revenir en haut de la page"
          className="fixed bottom-20 right-5 z-30 w-11 h-11 rounded-full bg-[#0B1F3A] hover:bg-[#13325c] text-white shadow-xl flex items-center justify-center border border-white/15 transition"
        >
          <ArrowUp className="w-4 h-4" />
        </button>
      )}

      {/* MODALE D'APERÇU D'UNE SÉQUENCE GRATUITE */}
      {previewLesson && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="lesson-preview-title"
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewLesson(null);
          }}
        >
          <div className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="bg-[#0B1F3A] text-white px-6 py-4 flex items-center justify-between gap-4">
              <div>
                <div className="text-[11px] font-semibold text-[#6ee7b7]">
                  Aperçu gratuit du programme
                </div>
                <h3 id="lesson-preview-title" className="text-base font-bold">
                  {previewLesson.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewLesson(null)}
                aria-label="Fermer l’aperçu"
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 font-mono tabular-nums">
                <span>Format : {LESSON_TYPE_LABELS[previewLesson.type] || previewLesson.type}</span>
                <span aria-hidden="true">·</span>
                <span>Durée : {previewLesson.durationMinutes} min</span>
              </div>
              <div className="rounded-xl bg-[#FAF7F2] border border-slate-200 p-4 text-sm text-slate-700 leading-relaxed">
                {previewLesson.textContent ||
                  `Cette séquence de « ${course.title} » animée par ${course.instructorName} couvre les bases pratiques et inclut le support ${previewLesson.fileName || 'pédagogique complet'} dès votre inscription.`}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setPreviewLesson(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Fermer
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewLesson(null);
                    openEnrollModal(course.pricingModel === 'B2B_LICENSE' ? 'ENTREPRISE' : 'PARTICULIER');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#0F9D73] hover:bg-[#0c825f] text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  {course.ctaLabel || 'Demander un devis pour ce cours'}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODALE DE MISE EN RELATION FORMATEUR <-> PARTICULIER / ENTREPRISE */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="course-match-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="w-full max-w-2xl max-h-[calc(100vh-1.5rem)] sm:max-h-[90vh] rounded-2xl sm:rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden flex flex-col">
            <div className="shrink-0 bg-[#0B1F3A] text-white px-5 sm:px-6 py-4 flex items-start justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="text-xs font-semibold text-[#6ee7b7]">
                  {course.ctaLabel
                    ? `${course.ctaLabel} · Assignée à ${course.instructorName}`
                    : 'Mise en relation directe Formateur ↔ Particulier / Entreprise'}
                </div>
                <h2 id="course-match-modal-title" className="text-base sm:text-lg font-bold">
                  {course.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fermer la fenêtre"
                className="shrink-0 p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4 flex-1 overflow-y-auto">
              {submitSuccess ? (
                <div className="space-y-5 py-4 text-center">
                  <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-[#0F9D73] mx-auto flex items-center justify-center">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                  <div className="space-y-2">
                    <div className="text-xs font-mono font-bold text-[#0F9D73]">
                      Référence : {submitSuccess.reference}
                    </div>
                    <h3 className="text-xl font-bold text-[#0B1F3A]">
                      Demande reçue par le Responsable de Formation
                    </h3>
                    <p className="text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
                      {submitSuccess.message} Le dossier sera transmis au formateur {submitSuccess.instructorName} pour établissement du devis détaillé, puis finalisé par le Responsable de Formation.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setModalOpen(false);
                        setTrackModalOpen(true);
                        void handleTrackTrainingQuote(undefined, submitSuccess.reference, requesterEmail);
                      }}
                      className="px-5 py-2.5 rounded-xl bg-[#0F9D73] text-white text-xs font-bold hover:bg-[#0c825f] transition whitespace-nowrap"
                    >
                      Suivre mon devis
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#13325c] transition whitespace-nowrap"
                    >
                      Revenir au programme
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={(e) => void handleMatchSubmit(e)} className="space-y-4">
                  {!isDiplomateCourse ? (
                    <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#FAF7F2] border border-slate-200">
                      <button
                        type="button"
                        onClick={() => {
                          setAudienceType('PARTICULIER');
                          setParticipantsCount(1);
                        }}
                        className={`py-2 px-3 rounded-lg text-xs font-bold transition ${
                          audienceType === 'PARTICULIER'
                            ? 'bg-[#0F9D73] text-white shadow-xs'
                            : 'text-slate-600 hover:text-[#0B1F3A]'
                        }`}
                      >
                        Particulier / Individuel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAudienceType('ENTREPRISE');
                          setParticipantsCount((prev) => (prev < 2 ? 10 : prev));
                        }}
                        className={`py-2 px-3 rounded-lg text-xs font-bold transition ${
                          audienceType === 'ENTREPRISE'
                            ? 'bg-[#0B1F3A] text-white shadow-xs'
                            : 'text-slate-600 hover:text-[#0B1F3A]'
                        }`}
                      >
                        Entreprise / Institution
                      </button>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-amber-50/70 px-4 py-2.5 flex items-center gap-2 text-xs font-semibold text-amber-900">
                      <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
                      <span>
                        Demande dédiée — {course.targetAudience || 'Politiciens, cadres et directeurs'}
                      </span>
                    </div>
                  )}

                  {submitError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700"
                    >
                      {submitError}
                    </div>
                  )}

                  {isDiplomateCourse ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Numéro téléphone *
                        </label>
                        <input
                          type="tel"
                          required
                          value={requesterPhone}
                          onChange={(e) => setRequesterPhone(e.target.value)}
                          placeholder="+221 77 000 00 00"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Type d’accompagnement *
                        </label>
                        <select
                          required
                          value={supportType}
                          onChange={(e) => setSupportType(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-[#0B1F3A]"
                        >
                          <option value="Accompagnement individuel / Coaching exécutif">
                            Accompagnement individuel / Coaching exécutif
                          </option>
                          <option value="Accompagnement de cabinet & direction">
                            Accompagnement de cabinet &amp; direction
                          </option>
                          <option value="Intervention diplomatique & médiation stratégique">
                            Intervention diplomatique &amp; médiation stratégique
                          </option>
                          <option value="Séminaire équipe / Projet politique">
                            Séminaire équipe / Projet politique
                          </option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Fonction *
                        </label>
                        <select
                          required
                          value={functionRole}
                          onChange={(e) => setFunctionRole(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-[#0B1F3A]"
                        >
                          <option value="Diplomate">Diplomate</option>
                          <option value="Cadre">Cadre</option>
                          <option value="Autorité">Autorité</option>
                          <option value="Projet politique">Projet politique</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Nom complet *
                        </label>
                        <input
                          type="text"
                          required
                          value={requesterName}
                          onChange={(e) => setRequesterName(e.target.value)}
                          placeholder="Ex. Cheikh Diallo"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          E-mail *
                        </label>
                        <input
                          type="email"
                          required
                          value={requesterEmail}
                          onChange={(e) => setRequesterEmail(e.target.value)}
                          placeholder="nom@institution.sn"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Cabinet / Institution / Organisation
                        </label>
                        <input
                          type="text"
                          value={organizationName}
                          onChange={(e) => setOrganizationName(e.target.value)}
                          placeholder="Ex. Ministère, Direction Générale, Mouvement..."
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Modalité *
                        </label>
                        <select
                          value={requestModality}
                          onChange={(e) => setRequestModality(e.target.value as TrainingModality)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-[#0B1F3A]"
                        >
                          <option value="HYBRIDE">Hybride</option>
                          <option value="PRESENTIEL">Présentiel</option>
                          <option value="EN_LIGNE">100 % En ligne</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Date souhaitée *
                        </label>
                        <input
                          type="date"
                          required
                          value={desiredStartDate}
                          onChange={(e) => setDesiredStartDate(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A]"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Nom complet *
                        </label>
                        <input
                          type="text"
                          required
                          value={requesterName}
                          onChange={(e) => setRequesterName(e.target.value)}
                          placeholder="Ex. Awa Diagne"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {audienceType === 'ENTREPRISE'
                            ? 'Entreprise / Institution *'
                            : 'Fonction / Profil'}
                        </label>
                        <input
                          type="text"
                          required={audienceType === 'ENTREPRISE'}
                          value={organizationName}
                          onChange={(e) => setOrganizationName(e.target.value)}
                          placeholder={
                            audienceType === 'ENTREPRISE'
                              ? 'Ex. Sonatel Business SA'
                              : 'Ex. Auditeur, Indépendant...'
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          E-mail *
                        </label>
                        <input
                          type="email"
                          required
                          value={requesterEmail}
                          onChange={(e) => setRequesterEmail(e.target.value)}
                          placeholder="nom@entreprise.sn"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Téléphone / WhatsApp *
                        </label>
                        <input
                          type="tel"
                          required
                          value={requesterPhone}
                          onChange={(e) => setRequesterPhone(e.target.value)}
                          placeholder="+221 77 000 00 00"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Modalité *
                        </label>
                        <select
                          value={requestModality}
                          onChange={(e) => setRequestModality(e.target.value as TrainingModality)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-[#0B1F3A]"
                        >
                          <option value="EN_LIGNE">100 % En ligne</option>
                          <option value="HYBRIDE">Hybride</option>
                          <option value="PRESENTIEL">Présentiel</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {audienceType === 'PARTICULIER' ? 'Places *' : 'Participants *'}
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={audienceType === 'PARTICULIER' ? 5 : 500}
                          required
                          value={participantsCount}
                          onChange={(e) => setParticipantsCount(Math.max(1, Number(e.target.value) || 1))}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono tabular-nums text-[#0B1F3A]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Date souhaitée *
                        </label>
                        <input
                          type="date"
                          required
                          value={desiredStartDate}
                          onChange={(e) => setDesiredStartDate(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Lieu / Ville *
                        </label>
                        <input
                          type="text"
                          required
                          value={locationOrCity}
                          onChange={(e) => setLocationOrCity(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A]"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Message au formateur / Besoins spécifiques
                    </label>
                    <textarea
                      rows={3}
                      value={objectives}
                      onChange={(e) => setObjectives(e.target.value)}
                      placeholder="Précisez vos attentes ou contraintes horaires..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A]"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50"
                    >
                      Annuler
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-5 py-2.5 rounded-xl bg-[#0F9D73] hover:bg-[#0c825f] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-2 transition"
                    >
                      {submitting
                        ? 'Envoi en cours...'
                        : course.ctaLabel
                          ? 'Envoyer la demande de prestation'
                          : 'Envoyer la demande au formateur'}
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODALE SUIVI & CONSULTATION DEVIS FINAL FORMATION */}
      {trackModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="course-track-quote-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          onClick={(e) => {
            if (e.target === e.currentTarget) setTrackModalOpen(false);
          }}
        >
          <div className="w-full max-w-2xl max-h-[calc(100vh-1.5rem)] sm:max-h-[90vh] rounded-2xl sm:rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden flex flex-col">
            <div className="shrink-0 bg-[#0B1F3A] text-white px-5 sm:px-6 py-4 flex items-start justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="text-xs font-semibold text-[#6ee7b7]">
                  Espace Client · Suivi de demande de formation &amp; Devis final
                </div>
                <h2 id="course-track-quote-modal-title" className="text-base sm:text-lg font-bold">
                  Suivre ma demande et consulter mon devis final
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setTrackModalOpen(false)}
                aria-label="Fermer"
                className="shrink-0 p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-5 flex-1 overflow-y-auto">
              <form
                onSubmit={(e) => void handleTrackTrainingQuote(e)}
                className="grid grid-cols-1 sm:grid-cols-12 gap-3 p-4 rounded-2xl bg-[#FAF7F2] border border-slate-200"
              >
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Référence dossier *
                  </label>
                  <input
                    type="text"
                    required
                    value={trackRef}
                    onChange={(e) => setTrackRef(e.target.value)}
                    placeholder="Ex. DEM-FRM-2026-042"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono text-[#0B1F3A]"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    E-mail utilisé lors de la demande *
                  </label>
                  <input
                    type="email"
                    required
                    value={trackEmail}
                    onChange={(e) => setTrackEmail(e.target.value)}
                    placeholder="nom@entreprise.sn"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-[#0B1F3A]"
                  />
                </div>
                <div className="sm:col-span-2 flex items-end">
                  <button
                    type="submit"
                    disabled={trackLoading}
                    className="w-full py-2 px-3 rounded-xl bg-[#0F9D73] hover:bg-[#0c825f] text-white text-xs font-bold transition"
                  >
                    {trackLoading ? '…' : 'Vérifier'}
                  </button>
                </div>
              </form>

              {trackError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
                  {trackError}
                </div>
              )}

              {trackResult && (
                <div className="space-y-4 rounded-2xl border border-slate-200 p-5 bg-white">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div>
                      <div className="text-xs font-mono font-bold text-[#0F9D73]">
                        {trackResult.reference}
                        {trackResult.finalQuoteNumber ? ` · Devis ${trackResult.finalQuoteNumber}` : ''}
                      </div>
                      <h3 className="text-base font-bold text-[#0B1F3A] mt-0.5">
                        {trackResult.title}
                      </h3>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {trackResult.organizationName} · {trackResult.desiredStartDate} ·{' '}
                        {trackResult.locationOrCity} · {trackResult.participantsCount} participant(s)
                      </div>
                    </div>
                    <span className="text-xs font-bold text-[#0B1F3A]">
                      {trackResult.stageLabel}
                    </span>
                  </div>

                  {trackResult.isFinalQuoteReady && trackResult.finalClientTotalFcfa ? (
                    <div className="space-y-3">
                      <div className="text-xs font-bold text-[#0F9D73]">
                        Votre devis final officiel établi par le Responsable de Formation Teranex :
                      </div>
                      {trackResult.clientQuoteItems && trackResult.clientQuoteItems.length > 0 && (
                        <div className="overflow-x-auto border border-slate-200 rounded-xl">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                              <tr>
                                <th className="py-2 px-3">Prestation pédagogique</th>
                                <th className="py-2 px-3 text-right">Qté</th>
                                <th className="py-2 px-3 text-right">P.U.</th>
                                <th className="py-2 px-3 text-right">Total</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {trackResult.clientQuoteItems.map((it) => (
                                <tr key={it.id}>
                                  <td className="py-2 px-3">
                                    <div className="font-semibold text-[#0B1F3A]">{it.label}</div>
                                    {it.details && <div className="text-[11px] text-slate-500">{it.details}</div>}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono tabular-nums">{it.quantity}</td>
                                  <td className="py-2 px-3 text-right font-mono tabular-nums">
                                    {formatFcfa(it.unitPriceFcfa)}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono tabular-nums font-bold">
                                    {formatFcfa(it.totalFcfa)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-[#FAF7F2] border border-slate-200">
                        <div className="text-xs text-slate-600">
                          {trackResult.finalQuoteNotes || 'Validité 30 jours · Coordination & attestations QR TERANGA PRESTIGE incluses.'}
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="text-right">
                            <div className="text-[11px] text-slate-500">Montant Total Net</div>
                            <div className="text-lg font-extrabold font-mono tabular-nums text-[#0B1F3A]">
                              {formatFcfa(trackResult.finalClientTotalFcfa)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const items = trackResult.clientQuoteItems || [];
                              const ttc = trackResult.finalClientTotalFcfa || 0;
                              const htSum = items.reduce((s, i) => s + i.totalFcfa, 0) || ttc;
                              const tva = Math.max(0, ttc - htSum);
                              void downloadCommercialDocumentPdf({
                                docType: 'DEVIS',
                                docNumber: trackResult.finalQuoteNumber || trackResult.reference,
                                date: new Date().toISOString().slice(0, 10),
                                dueLabel: 'Validité :',
                                dueDateOrValidity: '30 jours',
                                reference: trackResult.reference,
                                subject: `${trackResult.title} (${trackResult.participantsCount} participant(s))`,
                                client: {
                                  name: trackResult.organizationName,
                                  company: trackResult.organizationName,
                                  address: trackEmail,
                                  city: trackResult.locationOrCity || 'Sénégal',
                                  email: trackEmail,
                                },
                                lines:
                                  items.length > 0
                                    ? items.map((it) => ({
                                        label: it.label,
                                        details: it.details,
                                        quantity: it.quantity,
                                        unitPriceHt: it.unitPriceFcfa,
                                        totalHt: it.totalFcfa,
                                      }))
                                    : [
                                        {
                                          label: trackResult.title,
                                          quantity: 1,
                                          unitPriceHt: htSum,
                                          totalHt: htSum,
                                        },
                                      ],
                                totals: { ht: htSum, tva, ttc },
                                notes: trackResult.finalQuoteNotes,
                              });
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0B1E33] hover:bg-[#132f4f] text-white text-xs font-bold transition"
                          >
                            <Download className="w-3.5 h-3.5 text-[#E2B963]" />
                            Devis PDF
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-[#FAF7F2] border border-slate-200 p-4 text-xs text-slate-600 leading-relaxed">
                      Votre demande est en cours de traitement. Le Responsable de Formation coordonne le chiffrage détaillé avec le formateur et vous mettra à disposition votre devis final ici dès validation.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
