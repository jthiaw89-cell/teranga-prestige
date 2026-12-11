import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Award,
  Bell,
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  FileCheck2,
  FileText,
  FolderOpen,
  GraduationCap,
  Layers,
  LayoutGrid,
  List,
  Lock,
  MapPin,
  Network,
  QrCode,
  Scale,
  Search,
  Send,
  Server,
  ShieldCheck,
  Star,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type {
  InstructorCourse,
  ProviderServiceOffer,
  PublicDemoOfferChoice,
  PublicShowcaseInstructorCard,
  PublicShowcaseOverviewPayload,
  PublicShowcaseProviderCard,
  TrainingModality,
} from '../types';
import { resolveMediaUrl } from '../lib/mediaAssets';
import { downloadCommercialDocumentPdf } from '../lib/commercialDocumentPdf';
import { CompanyLogo, ProfileAvatar } from '../components/ui/MediaAvatar';
import LogoCloudSwap from '../components/ui/logo-clouds';
import {
  EVENT_TIMELINE_STEPS,
  PRICING_FAQ,
  PRICING_TIERS,
  SECURITY_COMPARISON,
  VITRINE_IMAGES,
} from './vitrineData';
import {
  DeploymentProcessSection,
  InteractiveNoCodeCustomizer,
  VitrinePhotoFrame,
} from './VitrineInteractiveWidgets';

interface PageDataProps {
  liveData: PublicShowcaseOverviewPayload | null;
  onRefreshLiveData?: () => void;
}

function formatFcfa(n: number): string {
  return `${new Intl.NumberFormat('fr-FR').format(Math.round(n))} FCFA`;
}

/* =========================================================================
   1. PAGE D'ACCUEIL
   ========================================================================= */
export const HomePage: React.FC<PageDataProps> = () => {
  return (
    <div className="overflow-x-hidden bg-[#FAF7F2] space-y-14 lg:space-y-20 pb-12">
      <div>
        {/* HERO PLEIN ÉCRAN (MODÈLE PHOTOGRAPHIQUE AVEC 2 BOUTONS D'ACTIONS) */}
        <section className="relative overflow-hidden bg-[#061121] text-white">
          <div className="relative h-64 sm:h-80 lg:h-auto lg:w-[60%] lg:absolute lg:inset-y-0 lg:right-0">
            <img
              src={VITRINE_IMAGES.executiveOffice}
              alt="Équipe de direction africaine collaborant dans un espace de travail moderne"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center"
            />
            <div className="hidden lg:block absolute inset-0 bg-gradient-to-r from-[#061121] via-[#061121]/75 to-transparent" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#061121] via-[#061121]/35 to-transparent" />
          </div>

          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 pt-4 pb-12 sm:py-16 lg:py-24 space-y-8">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45 }}
              className="max-w-2xl space-y-5"
            >
              <div className="text-xs sm:text-sm font-semibold text-slate-200 tracking-wide">
                Sénégal &amp; Afrique francophone · Excellence · Élégance · Résultats
              </div>

              <h1 className="font-display text-3xl sm:text-5xl lg:text-[3.35rem] font-bold tracking-tight leading-[1.08] text-balance">
                <span className="text-white block">Un seul espace souverain</span>
                <span className="text-[#F5C15C] block">
                  pour votre bureau, vos événements et vos formations
                </span>
              </h1>

              <p className="text-base sm:text-[17px] text-slate-200 leading-[1.6] max-w-xl">
                Teranex remplace les notes sur WhatsApp, les plannings sur tableur et les visas papier par une <strong className="font-semibold text-white">plateforme unifiée</strong> conçue pour les <strong className="font-semibold text-white">directions générales, RH, DSI</strong> et institutions.
              </p>
            </motion.div>

            {/* 2 BOUTONS D'ACTIONS */}
            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              <Link
                to="/demander-une-demo"
                className="min-h-[48px] inline-flex items-center justify-center px-6 py-3.5 rounded-xl bg-[#D68910] hover:bg-[#b8750b] text-white text-sm font-bold shadow-lg transition whitespace-nowrap shrink-0"
              >
                Demander une démo
              </Link>

              <Link
                to="/contact"
                className="min-h-[48px] inline-flex items-center justify-center px-6 py-3.5 rounded-xl bg-[#0B1F3A]/85 hover:bg-[#102b4f]/95 border border-white/20 backdrop-blur-sm text-white text-sm font-bold transition whitespace-nowrap shrink-0"
              >
                Contactez nous
              </Link>
            </div>
          </div>

          <div className="relative z-10 h-1.5 w-full grid grid-cols-3 bg-white/10">
            <div className="bg-[#D9A441]" />
            <div />
            <div />
          </div>
        </section>

      {/* BANDEAU DE CONFIANCE */}
      <section className="bg-white border-b border-slate-200 py-4 sm:py-5">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-nowrap lg:items-center lg:justify-between gap-3 lg:gap-3 xl:gap-5 text-xs xl:text-[13px] font-semibold text-[#0B1F3A]">
          <span className="inline-flex items-center gap-2 lg:whitespace-nowrap">
            <Lock className="w-4 h-4 shrink-0 text-[#D68910]" />
            <span>Données cloisonnées par organisation</span>
          </span>
          <span className="inline-flex items-center gap-2 lg:whitespace-nowrap">
            <Scale className="w-4 h-4 shrink-0 text-[#0F9D73]" />
            <span>Conforme à la loi sénégalaise n° 2008-12 &amp; CDP</span>
          </span>
          <span className="inline-flex items-center gap-2 lg:whitespace-nowrap">
            <Server className="w-4 h-4 shrink-0 text-[#0B1F3A]" />
            <span>Hébergement mutualisé, dédié ou souverain</span>
          </span>
          <span className="inline-flex items-center gap-2 lg:whitespace-nowrap">
            <Clock className="w-4 h-4 shrink-0 text-[#F26B4E]" />
            <span>Optimisé mobile &amp; réseaux 3G/4G dès 360 px</span>
          </span>
        </div>
      </section>
      </div>

      {/* ===================================================================
          LES 3 OFFRES TERANEX EN MODE ZIG-ZAG AVEC ESPACEMENT ENTRE SECTIONS
         =================================================================== */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-14 lg:space-y-20">
        {/* OFFRE 01 : BUREAU NUMÉRIQUE (TEXTE À GAUCHE · IMAGE À DROITE) */}
        <article
          id="offre-bureau-numerique"
          className="relative overflow-hidden rounded-3xl bg-[#061121] text-white shadow-2xl border border-slate-800"
        >
          <div className="relative h-56 sm:h-72 lg:h-auto lg:w-[55%] lg:absolute lg:inset-y-0 lg:right-0">
            <img
              src={VITRINE_IMAGES.heroTeam}
              alt="Équipe de direction collaborant dans le Bureau Numérique Teranex à Dakar"
              loading="lazy"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center"
            />
            <div className="hidden lg:block absolute inset-0 bg-gradient-to-r from-[#061121] via-[#061121]/65 to-transparent" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#061121] via-[#061121]/30 to-transparent" />
          </div>

          <div className="relative z-10 px-6 sm:px-10 lg:px-14 pt-4 pb-10 sm:py-12 lg:py-16 space-y-8">
            <div className="max-w-xl mr-auto space-y-4">
              <div className="text-xs sm:text-sm font-semibold text-slate-200 tracking-wide">
                Offre 01 · Bureau Numérique &amp; Intranet d’Entreprise
              </div>

              <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold leading-[1.08] tracking-tight text-balance">
                <span className="text-white block">Bureau Numérique,</span>
                <span className="text-[#F26B4E] block">RH &amp; circuits de direction</span>
              </h2>

              <p className="text-base sm:text-[17px] text-slate-200 leading-[1.6]">
                Teranex déploie un <strong className="font-semibold text-white">siège social numérique</strong> à vos couleurs : gestion des <strong className="font-semibold text-white">congés sénégalais</strong>, plannings d’équipe, <strong className="font-semibold text-white">notes de service tracées</strong>, coffre-fort GED et validations hiérarchiques sans papier.
              </p>
            </div>

            <div className="max-w-xl mr-auto flex flex-wrap items-center gap-3.5 pt-2">
              <Link
                to="/bureau-numerique"
                className="min-h-[46px] inline-flex items-center justify-center px-6 py-3 rounded-xl bg-[#F26B4E] hover:bg-[#df593d] text-white text-sm font-bold shadow-lg transition whitespace-nowrap shrink-0"
              >
                Découvrir
              </Link>

              <Link
                to="/connexion?space=intranet&target=dashboard"
                className="min-h-[46px] inline-flex items-center justify-center px-6 py-3 rounded-xl bg-[#0B1F3A]/85 hover:bg-[#102b4f]/95 border border-white/20 backdrop-blur-sm text-white text-sm font-bold transition whitespace-nowrap shrink-0"
              >
                Explorer
              </Link>
            </div>
          </div>

          <div className="relative z-10 h-1.5 w-full grid grid-cols-3 bg-white/10">
            <div className="bg-[#F26B4E]" />
            <div />
            <div />
          </div>
        </article>

        {/* OFFRE 02 : ÉVÉNEMENTIEL (IMAGE À GAUCHE · TEXTE À DROITE — ZIG-ZAG) */}
        <article
          id="offre-evenementiel"
          className="relative overflow-hidden rounded-3xl bg-[#061121] text-white shadow-2xl border border-slate-800"
        >
          <div className="relative h-56 sm:h-72 lg:h-auto lg:w-[55%] lg:absolute lg:inset-y-0 lg:left-0">
            <img
              src={VITRINE_IMAGES.conferenceSummit}
              alt="Conférence institutionnelle et cérémonie officielle pilotée sur Teranex"
              loading="lazy"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center"
            />
            <div className="hidden lg:block absolute inset-0 bg-gradient-to-l from-[#061121] via-[#061121]/65 to-transparent" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#061121] via-[#061121]/30 to-transparent" />
          </div>

          <div className="relative z-10 px-6 sm:px-10 lg:px-14 pt-4 pb-10 sm:py-12 lg:py-16 space-y-8">
            <div className="max-w-xl lg:ml-auto space-y-4">
              <div className="text-xs sm:text-sm font-semibold text-slate-200 tracking-wide">
                Offre 02 · Événementiel, Protocole &amp; Prestataires
              </div>

              <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold leading-[1.08] tracking-tight text-balance">
                <span className="text-white block">Événementiel,</span>
                <span className="text-[#F5C15C] block">séminaires &amp; cérémonies officielles</span>
              </h2>

              <p className="text-base sm:text-[17px] text-slate-200 leading-[1.6]">
                Orchestrez vos <strong className="font-semibold text-white">sommets, galas et réunions de direction</strong> de bout en bout : <strong className="font-semibold text-white">invitations VIP &amp; check-in QR code</strong>, appels à devis prestataires et <strong className="font-semibold text-white">suivi budgétaire en FCFA</strong>.
              </p>
            </div>

            <div className="max-w-xl lg:ml-auto flex flex-wrap items-center gap-3.5 pt-2">
              <Link
                to="/evenementiel"
                className="min-h-[46px] inline-flex items-center justify-center px-6 py-3 rounded-xl bg-[#D68910] hover:bg-[#bd770a] text-white text-sm font-bold shadow-lg transition whitespace-nowrap shrink-0"
              >
                Découvrir
              </Link>

              <Link
                to="/connexion?space=intranet&target=events"
                className="min-h-[46px] inline-flex items-center justify-center px-6 py-3 rounded-xl bg-[#0B1F3A]/85 hover:bg-[#102b4f]/95 border border-white/20 backdrop-blur-sm text-white text-sm font-bold transition whitespace-nowrap shrink-0"
              >
                Explorer
              </Link>
            </div>
          </div>

          <div className="relative z-10 h-1.5 w-full grid grid-cols-3 bg-white/10">
            <div />
            <div className="bg-[#D9A441]" />
            <div />
          </div>
        </article>

        {/* OFFRE 03 : FORMATION EN LIGNE (TEXTE À GAUCHE · IMAGE À DROITE) */}
        <article
          id="offre-formation"
          className="relative overflow-hidden rounded-3xl bg-[#061121] text-white shadow-2xl border border-slate-800"
        >
          <div className="relative h-56 sm:h-72 lg:h-auto lg:w-[55%] lg:absolute lg:inset-y-0 lg:right-0">
            <img
              src={VITRINE_IMAGES.trainingWorkshop}
              alt="Session de formation professionnelle et certification sur Teranex"
              loading="lazy"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center"
            />
            <div className="hidden lg:block absolute inset-0 bg-gradient-to-r from-[#061121] via-[#061121]/65 to-transparent" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#061121] via-[#061121]/30 to-transparent" />
          </div>

          <div className="relative z-10 px-6 sm:px-10 lg:px-14 pt-4 pb-10 sm:py-12 lg:py-16 space-y-8">
            <div className="max-w-xl mr-auto space-y-4">
              <div className="text-xs sm:text-sm font-semibold text-slate-200 tracking-wide">
                Offre 03 · Formation en Ligne, Émargement &amp; Certifications
              </div>

              <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold leading-[1.08] tracking-tight text-balance">
                <span className="text-white block">Formation en ligne,</span>
                <span className="text-[#34D399] block">parcours &amp; attestations certifiées</span>
              </h2>

              <p className="text-base sm:text-[17px] text-slate-200 leading-[1.6]">
                Pilotez votre <strong className="font-semibold text-white">plan de formation annuel</strong> en salle comme à distance : <strong className="font-semibold text-white">émargement numérique horodaté</strong>, suivi des compétences, coordination des formateurs et délivrance d’<strong className="font-semibold text-white">attestations QR vérifiables</strong>.
              </p>
            </div>

            <div className="max-w-xl mr-auto flex flex-wrap items-center gap-3.5 pt-2">
              <Link
                to="/formation"
                className="min-h-[46px] inline-flex items-center justify-center px-6 py-3 rounded-xl bg-[#0F9D73] hover:bg-[#0c8561] text-white text-sm font-bold shadow-lg transition whitespace-nowrap shrink-0"
              >
                Découvrir
              </Link>

              <Link
                to="/connexion?space=intranet&target=training"
                className="min-h-[46px] inline-flex items-center justify-center px-6 py-3 rounded-xl bg-[#0B1F3A]/85 hover:bg-[#102b4f]/95 border border-white/20 backdrop-blur-sm text-white text-sm font-bold transition whitespace-nowrap shrink-0"
              >
                Explorer
              </Link>
            </div>
          </div>

          <div className="relative z-10 h-1.5 w-full grid grid-cols-3 bg-white/10">
            <div />
            <div />
            <div className="bg-[#0F9D73]" />
          </div>
        </article>
      </section>

      {/* NOS CLIENTS */}
      <LogoCloudSwap
        eyebrow="Nos clients"
        title="Ils pilotent leurs équipes, événements et formations sur Teranex"
        subtitle="Banques UEMOA, assurances, groupes hôteliers, cabinets et institutions publiques nous accordent leur confiance au quotidien."
      />

      {/* ENGAGEMENTS & CHIFFRES CLÉS */}
      <section className="bg-[#071426] text-white py-20 lg:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <div className="text-xs font-mono font-bold uppercase tracking-widest text-[#D9A441]">
                Engagements de service
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold mt-1">
                Des objectifs mesurables dès le premier trimestre
              </h2>
            </div>
            <Link
              to="/securite"
              className="text-xs font-bold text-[#D9A441] hover:underline inline-flex items-center gap-1"
            >
              Consulter nos garanties sécurité &amp; CDP
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              { val: '99,9 %', label: 'Objectif de disponibilité SLA (offre Premium & Institutionnelle)' },
              { val: '48 h', label: 'Délai cible de paramétrage initial de votre espace dédié' },
              { val: '100 %', label: 'Traçabilité horodatée sur chaque validation et émargement' },
              { val: '3 000 FCFA', label: 'Tarif de départ par utilisateur / mois (formule Standard)' },
            ].map((item) => (
              <div key={item.val} className="rounded-2xl border border-white/10 bg-white/5 p-6">
                <div className="text-3xl font-bold font-mono tabular-nums text-[#D9A441]">
                  {item.val}
                </div>
                <p className="text-xs text-slate-300 mt-2 leading-relaxed">{item.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* COMMENT DÉMARRER EN 4 ÉTAPES */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10 lg:py-16 space-y-14">
        <DeploymentProcessSection />

        {/* CTA FINAL */}
        <div className="rounded-3xl bg-gradient-to-r from-[#0B1F3A] to-[#133563] text-white p-8 sm:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-2xl">
          <div className="space-y-2 max-w-xl">
            <h3 className="font-display text-2xl sm:text-3xl font-bold">
              Planifiez une démonstration adaptée à votre organisation
            </h3>
            <p className="text-slate-200 text-sm sm:text-base">
              Nos consultants à Dakar vous présentent vos futurs circuits en 30 minutes, sur vos propres cas d’usage.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Link
              to="/demander-une-demo"
              className="px-6 py-3.5 rounded-xl bg-[#D68910] hover:bg-[#b8750b] text-white text-sm font-bold inline-flex items-center justify-center whitespace-nowrap"
            >
              Demander une démo
            </Link>
            <Link
              to="/connexion"
              className="px-5 py-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-semibold inline-flex items-center justify-center whitespace-nowrap"
            >
              Tester la plateforme
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};

/* =========================================================================
   2. PAGE BUREAU NUMÉRIQUE — LANDING PAGE COMPLÈTE
   ========================================================================= */
export const BureauNumeriquePage: React.FC = () => {
  const [moduleFilter, setModuleFilter] = useState<'ALL' | 'RH' | 'DIR' | 'OPS'>('ALL');
  const [activeFlowKey, setActiveFlowKey] = useState<'CONGE' | 'MISSION' | 'NOTE' | 'ENGAGEMENT'>('CONGE');
  const [activeProfileIdx, setActiveProfileIdx] = useState(0);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const modules: Array<{
    num: string;
    category: 'RH' | 'DIR' | 'OPS';
    categoryLabel: string;
    icon: React.FC<{ className?: string }>;
    title: string;
    desc: string;
    proof: string;
  }> = [
    {
      num: '01',
      category: 'DIR',
      categoryLabel: 'Direction & Annuaire',
      icon: Users,
      title: 'Portail collaborateur & Annuaire',
      desc: 'Fiches par direction, organigramme hiérarchique clair et accès direct aux services internes sur mobile comme sur ordinateur.',
      proof: 'Recherche instantanée par pôle et fonction',
    },
    {
      num: '02',
      category: 'RH',
      categoryLabel: 'RH & Absences',
      icon: Calendar,
      title: 'Congés & absences (calendrier sénégalais)',
      desc: 'Jours fériés légaux du Sénégal préchargés (Tabaski, Korité, 4 Avril, Magal), calcul automatique des soldes et vue par service.',
      proof: 'Zéro double saisie pour la DRH',
    },
    {
      num: '03',
      category: 'RH',
      categoryLabel: 'RH & Terrains',
      icon: Layers,
      title: 'Plannings glisser-déposer',
      desc: 'Affectation hebdomadaire des équipes, gestion des permanences multi-sites et replanification immédiate sans tableur.',
      proof: 'Vue consolidée sur site et en mission',
    },
    {
      num: '04',
      category: 'DIR',
      categoryLabel: 'Communication officielle',
      icon: FileText,
      title: 'Notes de service avec accusés de lecture',
      desc: 'Diffusion officielle ciblée par direction avec suivi nominatif des lectures confirmées et relances ciblées.',
      proof: 'Taux de lecture mesuré en temps réel',
    },
    {
      num: '05',
      category: 'OPS',
      categoryLabel: 'Circuits & Visas',
      icon: FileCheck2,
      title: 'Demandes & circuits de validation',
      desc: 'Congés, ordres de mission, achats ou véhicules : chaque visa suit votre organigramme sans perte de dossier.',
      proof: 'Chaîne Agent → N+1 → DRH → DG',
    },
    {
      num: '06',
      category: 'DIR',
      categoryLabel: 'Archives & Conformité',
      icon: FolderOpen,
      title: 'Gestion électronique des documents (GED)',
      desc: 'Classement sécurisé des contrats, PV, statuts et actes administratifs avec historique d’accès horodaté.',
      proof: 'Exports ouverts et réversibles 24h/24',
    },
    {
      num: '07',
      category: 'OPS',
      categoryLabel: 'Alertes & Réactivité',
      icon: Bell,
      title: 'Notifications multicanales',
      desc: 'Alertes in-app, courrier électronique et notifications navigateur dès qu’un dossier attend votre signature.',
      proof: 'Relances automatiques avant expiration',
    },
    {
      num: '08',
      category: 'OPS',
      categoryLabel: 'Pilotage Exécutif',
      icon: Building2,
      title: 'Tableau de bord de direction',
      desc: 'Indicateurs consolidés sur l’absentéisme, les délais de signature, la charge des services et les engagements FCFA.',
      proof: 'Cockpit temps réel DG & Secrétariat Général',
    },
  ];

  const filteredModules =
    moduleFilter === 'ALL' ? modules : modules.filter((m) => m.category === moduleFilter);

  const operationalImpact = [
    {
      domain: 'Communication & directives',
      before: 'Notes de service diffusées sur WhatsApp sans preuve de lecture ni archivage centralisé.',
      after: 'Publication officielle ciblée par direction avec accusé de lecture nominatif et relance automatique.',
      metric: '98 % de lecture tracée',
    },
    {
      domain: 'Congés, absences & missions',
      before: 'Fiches papier ou tableurs bloqués 7 à 10 jours entre chefs de service, DRH et Direction.',
      after: 'Calcul automatique selon les jours fériés sénégalais et validation hiérarchique en deux clics.',
      metric: 'Visa moyen < 4 heures',
    },
    {
      domain: 'Patrimoine documentaire (GED)',
      before: 'Contrats, PV et arrêtés dispersés sur des postes individuels ou messageries personnelles.',
      after: 'Coffre-fort documentaire cloisonné par habilitation avec journal d’audit complet.',
      metric: '100 % auditable',
    },
  ];

  const workflows: Record<
    'CONGE' | 'MISSION' | 'NOTE' | 'ENGAGEMENT',
    {
      label: string;
      ref: string;
      summary: string;
      sla: string;
      output: string;
      steps: Array<{ actor: string; role: string; action: string }>;
    }
  > = {
    CONGE: {
      label: 'Demande de congé',
      ref: 'RH-CONGE-SN',
      summary: 'Décompte automatique des jours ouvrés hors fêtes légales sénégalaises et vérification du chevauchement d’équipe.',
      sla: 'Traitement cible < 4 h',
      output: 'Solde mis à jour & planning équipe synchronisé',
      steps: [
        { actor: '01 · Collaborateur', role: 'Saisie mobile ou web', action: 'Sélection des dates avec calcul instantané du solde restant.' },
        { actor: '02 · Chef de service', role: 'Visa N+1', action: 'Contrôle de la continuité de service sur le planning hebdomadaire.' },
        { actor: '03 · Direction RH', role: 'Validation & barème', action: 'Vérification réglementaire et mise à jour du registre annuel.' },
        { actor: '04 · Archive GED', role: 'Titre de congé', action: 'Notification à l’agent et archivage PDF horodaté.' },
      ],
    },
    MISSION: {
      label: 'Ordre de mission',
      ref: 'OM-DEPLACEMENT',
      summary: 'Préparation de mission intérieure (Saint-Louis, Touba, Ziguinchor) ou sous-régionale UEMOA avec barème forfaitaire.',
      sla: 'Visa complet sous 24 h',
      output: 'Ordre de mission signé + avance FCFA engagée',
      steps: [
        { actor: '01 · Demandeur', role: 'Objet & itinéraire', action: 'Renseignement du motif, dates et estimation des indemnités FCFA.' },
        { actor: '02 · Manager', role: 'Opportunité terrain', action: 'Validation de la mission et affectation du remplaçant éventuel.' },
        { actor: '03 · DAGE / Finance', role: 'Contrôle budgétaire', action: 'Vérification du barème interne et réservation de la ligne de crédit.' },
        { actor: '04 · Direction Générale', role: 'Signature finale', action: 'Génération de l’ordre de mission officiel et archivage GED.' },
      ],
    },
    NOTE: {
      label: 'Note de service',
      ref: 'NOTE-DIR-2026',
      summary: 'Diffusion officielle d’une directive institutionnelle avec suivi nominatif des lectures et pièces jointes sécurisées.',
      sla: 'Diffusion instantanée',
      output: 'Journal nominatif des accusés de lecture',
      steps: [
        { actor: '01 · Secrétariat Général', role: 'Rédaction & ciblage', action: 'Choix des directions destinataires ou de l’ensemble du personnel.' },
        { actor: '02 · Direction Générale', role: 'Approbation', action: 'Relecture et autorisation de publication avec horodatage.' },
        { actor: '03 · Multicanal', role: 'Alertes ciblées', action: 'Envoi simultané sur le portail web, mobile et par courrier électronique.' },
        { actor: '04 · Suivi conformité', role: 'Accusés de lecture', action: 'Tableau de taux de lecture et relance en un clic des retardataires.' },
      ],
    },
    ENGAGEMENT: {
      label: 'Engagement & achat',
      ref: 'ACHAT-FCFA',
      summary: 'Validation structurée des besoins internes ou demandes de matériel avant émission de bon de commande.',
      sla: 'Traçabilité budgétaire 100 %',
      output: 'Dossier complet prêt pour règlement',
      steps: [
        { actor: '01 · Service demandeur', role: 'Expression du besoin', action: 'Dépôt du descriptif, devis comparatif en FCFA et urgence.' },
        { actor: '02 · Responsable pôle', role: 'Validation technique', action: 'Confirmation de la conformité au plan d’action trimestriel.' },
        { actor: '03 · Contrôle / DAGE', role: 'Visa budgétaire', action: 'Imputation analytique et vérification de la disponibilité budgétaire.' },
        { actor: '04 · Direction Générale', role: 'Ordonnancement', action: 'Accord final enregistré dans le journal d’audit immuable.' },
      ],
    },
  };

  const profiles = [
    {
      role: 'Direction Générale & Secrétaire Général',
      shortRole: 'Direction Générale',
      headline: 'Pilotez l’ensemble de l’organisation depuis un cockpit clair',
      benefit: 'Vue synthétique en temps réel sur les dossiers critiques, notes lues et indicateurs consolidés.',
      actions: [
        'Valider les ordres de mission et engagements stratégiques même en déplacement',
        'Mesurer immédiatement le taux de lecture de chaque note de service officielle',
        'Suivre les délais moyens de traitement par direction ou agence régionale',
      ],
    },
    {
      role: 'Direction des Ressources Humaines',
      shortRole: 'Direction RH',
      headline: 'Éliminez les ressaisies et sécurisez le calendrier légal',
      benefit: 'Zéro double saisie des congés, suivi des soldes, ordres de mission et habilitations à jour.',
      actions: [
        'Appliquer automatiquement les jours fériés sénégalais dans chaque décompte de congé',
        'Centraliser les dossiers administratifs, contrats et attestations dans la GED',
        'Exporter en un clic les états d’absences mensuels pour la paie',
      ],
    },
    {
      role: 'Managers & Chefs de Service',
      shortRole: 'Managers',
      headline: 'Gardez la visibilité sur vos équipes sans réunions superflues',
      benefit: 'Visas en un clic même sur smartphone 3G/4G, vision claire des présences et charge de l’équipe.',
      actions: [
        'Ajuster le planning hebdomadaire et les permanences par simple glisser-déposer',
        'Détecter tout chevauchement de congés avant d’accorder votre visa N+1',
        'Recevoir une alerte ciblée uniquement lorsqu’une décision vous incombe',
      ],
    },
    {
      role: 'Collaborateurs & Agents',
      shortRole: 'Collaborateurs',
      headline: 'Un seul point d’entrée simple, rapide et transparent',
      benefit: 'Demandes déposées en moins d’une minute avec réponse tracée et documents accessibles 24h/24.',
      actions: [
        'Consulter son solde de congés à jour et déposer une demande depuis son téléphone',
        'Suivre en direct l’avancement de son dossier (N+1 → DRH → DG)',
        'Retrouver l’annuaire interne et les notes officielles sans fouiller ses e-mails',
      ],
    },
    {
      role: 'DSI & Administrateurs',
      shortRole: 'DSI & Sécurité',
      headline: 'Gouvernance fine, cloisonnement strict et audit complet',
      benefit: 'Gestion fine des rôles, double authentification, marque blanche et journal d’audit immuable.',
      actions: [
        'Cloisonner strictement les accès par direction, filiale ou niveau d’habilitation',
        'Activer la double authentification (2FA) et contrôler les sessions actives',
        'Garantir la conformité Loi n° 2008-12 & CDP avec réversibilité contractuelle',
      ],
    },
  ];

  const bureauFaqs = [
    {
      q: 'En combien de temps notre Bureau Numérique est-il opérationnel ?',
      a: 'Le paramétrage initial est réalisé sous 48 heures après cadrage de vos directions et circuits hiérarchiques. L’import de votre annuaire CSV, la personnalisation à vos couleurs et la prise en main par profil s’achèvent dès la première semaine.',
    },
    {
      q: 'Comment sont pris en compte les jours fériés sénégalais dans les congés ?',
      a: 'Le calendrier légal du Sénégal (4 Avril, 1er Mai, Korité, Tabaski, Tamkharit, Magal de Touba, Maouloud, etc.) est préchargé. Lorsqu’un agent saisit ses dates, le décompte exclut automatiquement ces jours selon votre régime interne.',
    },
    {
      q: 'L’interface fonctionne-t-elle pour les agents sur le terrain en 3G/4G ?',
      a: 'Oui. Chaque écran du Bureau Numérique est optimisé dès 360 px de largeur avec des échanges légers pour permettre à un manager ou agent en mission à l’intérieur du pays de consulter une note ou de déposer un visa sur réseau mobile standard.',
    },
    {
      q: 'Pouvons-nous activer l’Événementiel ou la Formation en ligne ultérieurement ?',
      a: 'Tout à fait. Votre espace Bureau Numérique partage la même base utilisateurs et la même charte que les modules Événementiel et Formation. Vous activez ces briques à votre rythme sans aucune migration de comptes.',
    },
    {
      q: 'Que deviennent nos archives et documents GED en cas d’audit ou de changement ?',
      a: 'Vous conservez la maîtrise totale de vos données : les documents GED, historiques de validations et référentiels collaborateurs sont exportables à tout moment dans des formats standards et ouverts.',
    },
  ];

  const activeWorkflow = workflows[activeFlowKey];
  const selectedProfile = profiles[activeProfileIdx];

  return (
    <div className="overflow-x-hidden bg-[#FAF7F2] space-y-16 lg:space-y-24 pb-16">
      {/* ===================================================================
          1. HERO PHOTOGRAPHIQUE EXÉCUTIF + BANDEAU DE CONFIANCE
         =================================================================== */}
      <div>
        <section className="bg-gradient-to-br from-[#071426] via-[#0B1F3A] to-[#4a2214] text-white py-14 lg:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
              <h1 className="font-display text-3xl sm:text-5xl font-bold leading-[1.12] tracking-tight text-balance">
                Le bureau numérique de votre direction
              </h1>

              <p className="text-slate-200 text-base sm:text-[17px] leading-[1.6] max-w-2xl">
                Structurez vos ressources humaines, congés sénégalais, plannings, notes de service, procès-verbaux et archives GED dans un espace privé configuré à vos couleurs, conçu pour les circuits hiérarchiques exigeants.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <button
                  type="button"
                  onClick={() => document.getElementById('modules-bureau')?.scrollIntoView({ behavior: 'smooth' })}
                  className="px-6 py-3.5 rounded-xl bg-[#D68910] hover:bg-[#b8750b] text-white text-sm font-bold inline-flex items-center gap-2 transition whitespace-nowrap shrink-0 shadow-lg"
                >
                  Découvrir les modules
                  <ArrowRight className="w-4 h-4" />
                </button>
                <Link
                  to="/contact?offre=BUREAU_NUMERIQUE"
                  className="px-6 py-3.5 rounded-xl border border-white/25 hover:bg-white/10 text-white text-sm font-semibold inline-flex items-center gap-2 transition whitespace-nowrap shrink-0"
                >
                  Demander une démo
                </Link>
              </div>

              <div className="pt-5 border-t border-white/15 flex flex-wrap items-start gap-x-8 sm:gap-x-10 gap-y-4 max-w-2xl">
                <div className="space-y-0.5">
                  <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#F5C15C] whitespace-nowrap leading-tight">
                    48 h
                  </div>
                  <div className="text-xs text-slate-300 whitespace-nowrap">Déploiement initial</div>
                </div>
                <div className="space-y-0.5">
                  <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-white whitespace-nowrap leading-tight">
                    100 %
                  </div>
                  <div className="text-xs text-slate-300 whitespace-nowrap">Traçabilité des visas</div>
                </div>
                <div className="space-y-0.5">
                  <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#6ee7b7] whitespace-nowrap leading-tight">
                    {modules.length}
                  </div>
                  <div className="text-xs text-slate-300 whitespace-nowrap">Modules métier intégrés</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 flex flex-col">
              <div className="relative rounded-3xl overflow-hidden border border-white/15 shadow-2xl flex-1 min-h-[280px]">
                <VitrinePhotoFrame
                  src={VITRINE_IMAGES.executiveOffice}
                  alt="Bureau de direction moderne équipé du Bureau Numérique Teranex à Dakar"
                  className="w-full h-full min-h-[280px]"
                />
              </div>
            </div>
          </div>
        </section>

        {/* BANDEAU DE CONFIANCE */}
        <section className="bg-white border-b border-slate-200 py-5">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-4 text-xs sm:text-sm font-semibold text-[#0B1F3A]">
            <span className="inline-flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#F26B4E]" />
              Jours fériés du Sénégal préchargés
            </span>
            <span className="inline-flex items-center gap-2">
              <Scale className="w-4 h-4 text-[#0F9D73]" />
              Conforme Loi sénégalaise n° 2008-12 &amp; CDP
            </span>
            <span className="inline-flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#D68910]" />
              Cloisonnement strict par direction &amp; 2FA
            </span>
            <span className="inline-flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#0B1F3A]" />
              Fluide sur mobile 3G/4G dès 360 px
            </span>
          </div>
        </section>
      </div>

      {/* ===================================================================
          2. AVANT / APRÈS : IMPACT OPÉRATIONNEL MESURABLE
         =================================================================== */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
        <div className="space-y-2">
          <div className="text-xs font-mono font-bold uppercase tracking-widest text-[#F26B4E]">
            Impact mesurable au quotidien
          </div>
          <h2 className="font-display text-2xl sm:text-3xl lg:text-[2rem] font-bold text-[#0B1F3A] lg:whitespace-nowrap">
            Remplacez les circuits informels par une gouvernance tracée
          </h2>
          <p className="text-base sm:text-[17px] text-slate-600 leading-[1.6] max-w-3xl">
            Conçu avec des directions générales et RH basées à Dakar, le Bureau Numérique met fin aux pertes d’information entre services.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {operationalImpact.map((item) => (
            <div
              key={item.domain}
              className="rounded-2xl border border-slate-200 bg-white p-6 flex flex-col justify-between gap-6 shadow-sm"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <h3 className="font-display text-base font-bold text-[#0B1F3A]">{item.domain}</h3>
                  <span className="text-xs font-mono font-bold text-[#0F9D73] tabular-nums whitespace-nowrap">
                    {item.metric}
                  </span>
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    Avant · Fonctionnement dispersé
                  </div>
                  <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">{item.before}</p>
                </div>

                <div className="rounded-xl bg-[#FAF7F2] border border-slate-200/80 p-4 space-y-1.5">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[#0F9D73] font-bold">
                    Avec Teranex · Processus unifié
                  </div>
                  <p className="text-xs sm:text-sm text-[#0B1F3A] font-medium leading-relaxed">
                    {item.after}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ===================================================================
          3. ARCHITECTURE DES 8 MODULES INTERCONNECTÉS (AVEC FILTRES)
         =================================================================== */}
      <section id="modules-bureau" className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8 scroll-mt-24">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="flex-1 min-w-0 space-y-2">
            <div className="text-xs font-mono font-bold uppercase tracking-widest text-[#D68910]">
              Suite modulaire unifiée
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A] lg:whitespace-nowrap">
              Huit modules interconnectés sans couture
            </h2>
            <p className="text-base sm:text-[17px] text-slate-600 leading-[1.6] max-w-2xl">
              Chaque demande, note ou document alimente automatiquement l’annuaire, le planning et le coffre-fort GED sans double saisie.
            </p>
          </div>

          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filtrer les modules">
            {(
              [
                { id: 'ALL', label: 'Tous (8)' },
                { id: 'RH', label: 'RH & Plannings' },
                { id: 'DIR', label: 'Direction & GED' },
                { id: 'OPS', label: 'Visas & Pilotage' },
              ] as const
            ).map((tab) => {
              const isActive = moduleFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setModuleFilter(tab.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                    isActive
                      ? 'bg-[#0B1F3A] text-white shadow-sm'
                      : 'bg-white border border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {filteredModules.map((m) => {
            const Icon = m.icon;
            return (
              <div
                key={m.title}
                className="rounded-2xl border border-slate-200 bg-white p-6 flex flex-col justify-between gap-5 shadow-xs hover:shadow-md hover:border-slate-300 transition"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-10 h-10 rounded-xl bg-[#0B1F3A] text-[#D9A441] flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="font-mono text-xs font-bold text-slate-400 tabular-nums">
                      {m.num} · {m.categoryLabel}
                    </span>
                  </div>
                  <div className="space-y-2">
                    <h3 className="font-display text-base font-bold text-[#0B1F3A] leading-snug">
                      {m.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{m.desc}</p>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center gap-2 text-xs font-semibold text-[#0F9D73]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{m.proof}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ===================================================================
          4. CIRCUITS HIÉRARCHIQUES INTERACTIFS (AGENT → N+1 → DRH → DG)
         =================================================================== */}
      <section className="bg-[#071426] text-white py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-2xl space-y-2">
              <div className="text-xs font-mono font-bold uppercase tracking-widest text-[#D9A441]">
                Respect strict de votre organigramme
              </div>
              <h2 className="font-display text-3xl sm:text-4xl font-bold text-balance">
                Des circuits de validation adaptés aux usages sénégalais
              </h2>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                Sélectionnez un type de dossier pour observer le cheminement des visas, les contrôles automatiques et les pièces produites.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {(['CONGE', 'MISSION', 'NOTE', 'ENGAGEMENT'] as const).map((key) => {
                const active = activeFlowKey === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveFlowKey(key)}
                    className={`px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                      active
                        ? 'bg-[#F26B4E] text-white shadow-md'
                        : 'bg-white/10 text-slate-200 hover:bg-white/15'
                    }`}
                  >
                    {workflows[key].label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-[#0B1F3A]/80 p-6 sm:p-8 space-y-8">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-6">
              <div className="space-y-1.5 max-w-2xl">
                <div className="text-xs font-mono text-[#F5C15C] uppercase tracking-wider">
                  Modèle {activeWorkflow.ref} · {activeWorkflow.sla}
                </div>
                <h3 className="font-display text-xl sm:text-2xl font-bold text-white">
                  {activeWorkflow.label}
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {activeWorkflow.summary}
                </p>
              </div>
              <div className="rounded-xl bg-white/5 border border-white/10 px-4 py-3 shrink-0">
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                  Résultat garanti
                </div>
                <div className="text-xs sm:text-sm font-semibold text-emerald-300 mt-0.5">
                  {activeWorkflow.output}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {activeWorkflow.steps.map((step) => (
                <div
                  key={step.actor}
                  className="rounded-2xl border border-white/10 bg-white/5 p-5 space-y-2.5"
                >
                  <div className="text-xs font-mono font-bold text-[#F5C15C]">{step.actor}</div>
                  <div className="text-sm font-bold text-white">{step.role}</div>
                  <p className="text-xs text-slate-300 leading-relaxed">{step.action}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================
          5. BÉNÉFICES PAR PROFIL UTILISATEUR
         =================================================================== */}
      <section className="bg-white border-y border-slate-200 py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
          <div className="space-y-2">
            <div className="text-xs font-mono font-bold uppercase tracking-widest text-[#0B1F3A]">
              Adoption rapide par métier
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A] lg:whitespace-nowrap">
              Un espace pensé pour chaque niveau de responsabilité
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 flex flex-col gap-2">
              {profiles.map((p, idx) => {
                const isSelected = idx === activeProfileIdx;
                return (
                  <button
                    key={p.role}
                    type="button"
                    onClick={() => setActiveProfileIdx(idx)}
                    className={`text-left p-4 rounded-2xl border transition flex items-center justify-between gap-3 ${
                      isSelected
                        ? 'bg-[#0B1F3A] border-[#0B1F3A] text-white shadow-lg'
                        : 'bg-[#FAF7F2] border-slate-200 text-[#0B1F3A] hover:border-slate-300'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate">{p.role}</div>
                      <div
                        className={`text-xs mt-0.5 line-clamp-1 ${
                          isSelected ? 'text-slate-300' : 'text-slate-600'
                        }`}
                      >
                        {p.benefit}
                      </div>
                    </div>
                    <ArrowRight
                      className={`w-4 h-4 shrink-0 ${
                        isSelected ? 'text-[#F5C15C]' : 'text-slate-400'
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-7 rounded-3xl border border-slate-200 bg-[#FAF7F2] p-6 sm:p-8 space-y-6">
              <div className="space-y-2 border-b border-slate-200/80 pb-5">
                <div className="text-xs font-mono font-bold uppercase tracking-wider text-[#D68910]">
                  Profil sélectionné · {selectedProfile.shortRole}
                </div>
                <h3 className="font-display text-xl sm:text-2xl font-bold text-[#0B1F3A]">
                  {selectedProfile.headline}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">{selectedProfile.benefit}</p>
              </div>

              <ul className="space-y-3">
                {selectedProfile.actions.map((act) => (
                  <li key={act} className="flex items-start gap-3 text-sm text-[#0B1F3A]">
                    <CheckCircle2 className="w-5 h-5 text-[#0F9D73] shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{act}</span>
                  </li>
                ))}
              </ul>

              <div className="pt-2 flex flex-wrap gap-3">
                <Link
                  to="/connexion?space=intranet&target=dashboard"
                  className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#13325b] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition"
                >
                  Explorer cet espace en démo
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/contact?offre=BUREAU_NUMERIQUE"
                  className="px-4 py-2.5 rounded-xl border border-slate-300 hover:bg-white text-[#0B1F3A] text-xs sm:text-sm font-semibold transition"
                >
                  Planifier un atelier métier
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================
          7. PERSONNALISATION SANS CODE + GARANTIES & TARIF D'ENTRÉE
         =================================================================== */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-12">
        <InteractiveNoCodeCustomizer />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3 shadow-xs">
            <div className="w-10 h-10 rounded-xl bg-[#FAF7F2] text-[#F26B4E] flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
            <h3 className="font-display text-lg font-bold text-[#0B1F3A]">
              Mise en service en 48 h à 5 jours
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Reprise structurée de votre annuaire CSV, paramétrage de vos circuits de validation et ateliers de prise en main à Dakar ou à distance.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3 shadow-xs">
            <div className="w-10 h-10 rounded-xl bg-[#FAF7F2] text-[#0F9D73] flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h3 className="font-display text-lg font-bold text-[#0B1F3A]">
              Conformité Loi 2008-12 &amp; Réversibilité
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Cloisonnement strict par organisation, journal d’audit horodaté et exports ouverts de vos documents GED à tout instant.
            </p>
            <Link
              to="/securite"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F9D73] hover:underline pt-1"
            >
              Voir l’architecture sécurité
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#0B1F3A] text-white p-6 space-y-3 shadow-md">
            <div className="w-10 h-10 rounded-xl bg-white/10 text-[#F5C15C] flex items-center justify-center">
              <Wallet className="w-5 h-5" />
            </div>
            <div className="text-xs font-mono uppercase tracking-wider text-[#F5C15C]">
              Formule Standard Bureau Numérique
            </div>
            <div className="font-display text-2xl font-extrabold tabular-nums">
              À partir de 3 000 FCFA
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Par utilisateur et par mois. Évolutive sans migration vers les formules Premium (Suite 3 modules) ou Institutionnelle.
            </p>
            <Link
              to="/tarifs"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#F5C15C] hover:underline pt-1"
            >
              Comparer toutes les formules FCFA
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </section>

      {/* ===================================================================
          8. QUESTIONS FRÉQUENTES BUREAU NUMÉRIQUE
         =================================================================== */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="text-center space-y-2">
          <div className="text-xs font-mono font-bold uppercase tracking-widest text-[#D68910]">
            Questions fréquentes
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A]">
            Tout savoir avant de déployer votre Bureau Numérique
          </h2>
        </div>

        <div className="space-y-3">
          {bureauFaqs.map((item, idx) => {
            const isOpen = openFaqIdx === idx;
            return (
              <div
                key={item.q}
                className="rounded-2xl border border-slate-200 bg-white overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                  className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 hover:bg-slate-50/70 transition"
                >
                  <span className="text-sm sm:text-base font-bold text-[#0B1F3A]">{item.q}</span>
                  <ChevronDown
                    className={`w-5 h-5 text-slate-500 shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-6 pb-5 text-xs sm:text-sm text-slate-600 leading-relaxed border-t border-slate-100 pt-3">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* ===================================================================
          9. BANNIÈRE CTA FINALE
         =================================================================== */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="rounded-3xl bg-gradient-to-r from-[#0B1F3A] to-[#133563] text-white p-8 sm:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-2xl">
          <div className="space-y-2 max-w-xl">
            <div className="text-xs font-mono uppercase tracking-widest text-[#F5C15C]">
              Accompagnement Teranga Prestige · Dakar
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-balance">
              Passez votre Bureau Numérique en démonstration avec vos propres circuits
            </h2>
            <p className="text-slate-200 text-sm sm:text-base">
              En 30 minutes, nous modélisons votre organigramme, vos règles de congés sénégalais et votre coffre-fort GED.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Link
              to="/contact?offre=BUREAU_NUMERIQUE"
              className="px-6 py-3.5 rounded-xl bg-[#F26B4E] hover:bg-[#df593d] text-white text-sm font-bold inline-flex items-center gap-2 transition"
            >
              Demander une démo Bureau Numérique
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/connexion?space=intranet&target=dashboard"
              className="px-5 py-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-semibold transition"
            >
              Accéder à l’espace démo →
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};

/* =========================================================================
   3. PAGE ÉVÉNEMENTIEL — LANDING PAGE SERVICES & MISE EN RELATION
   ========================================================================= */
const ServiceCoverMedia: React.FC<{
  imageUrl?: string;
  title: string;
  category: string;
}> = ({ imageUrl, title, category }) => {
  const resolved = resolveMediaUrl(imageUrl);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [resolved]);

  return (
    <div className="relative aspect-[16/10] w-full overflow-hidden bg-gradient-to-br from-[#0B1F3A] via-[#173056] to-[#5e3808]">
      {resolved && !failed ? (
        <img
          src={resolved}
          alt={`${title} — ${category}`}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-white/90">
          <Briefcase className="w-8 h-8 text-[#D9A441] mb-2" />
          <span className="text-sm font-semibold text-balance">{title}</span>
        </div>
      )}
      <div className="absolute top-3 left-3">
        <span className="inline-flex items-center gap-1.5 rounded-md bg-white/95 backdrop-blur-sm px-2.5 py-1 text-[11px] font-semibold text-[#0B1F3A] shadow-sm">
          <Briefcase className="w-3.5 h-3.5 text-[#D68910]" />
          {category}
        </span>
      </div>
    </div>
  );
};

export const EvenementielPage: React.FC<PageDataProps> = ({ liveData, onRefreshLiveData }) => {
  const events = liveData?.featuredEvents || [];
  const allServices = liveData?.providerServices || [];
  const featuredProviders = liveData?.featuredProviders || [];

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedProviderId, setSelectedProviderId] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'recommended' | 'capacity_desc'>('recommended');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  // Matchmaking / Quote Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedOfferId, setSelectedOfferId] = useState<string>('');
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

  // Public Client Quote Tracking Modal State
  const [trackModalOpen, setTrackModalOpen] = useState(false);
  const [trackRef, setTrackRef] = useState('');
  const [trackEmail, setTrackEmail] = useState('');
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackResult, setTrackResult] = useState<{
    requestReference: string;
    stage: string;
    stageLabel: string;
    offerTitle: string;
    category: string;
    companyName: string;
    clientName: string;
    clientCompany: string;
    eventType: string;
    eventDate: string;
    eventLocation: string;
    guestCount: number;
    isFinalQuoteReady: boolean;
    finalQuoteNumber?: string | null;
    finalQuoteSentAt?: string | null;
    finalQuoteNotes?: string | null;
    finalClientTotalFcfa?: number | null;
    clientQuoteItems?: Array<{
      id: string;
      label: string;
      details?: string;
      quantity: number;
      unitPriceFcfa: number;
      totalFcfa: number;
    }>;
  } | null>(null);

  const categories = Array.from(
    new Set(
      (liveData?.serviceCategories?.length
        ? liveData.serviceCategories
        : allServices.map((s) => s.category)
      ).filter(Boolean),
    ),
  );

  const selectedProviderObj = featuredProviders.find((p) => p.id === selectedProviderId) || null;

  const filteredServices = allServices
    .filter((offer) => {
      if (selectedCategory !== 'ALL' && offer.category !== selectedCategory) return false;
      if (selectedProviderId !== 'ALL' && offer.providerId !== selectedProviderId) return false;
      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        offer.title.toLowerCase().includes(q) ||
        offer.description.toLowerCase().includes(q) ||
        offer.category.toLowerCase().includes(q) ||
        offer.locationZone.toLowerCase().includes(q) ||
        offer.companyName.toLowerCase().includes(q) ||
        offer.providerName.toLowerCase().includes(q) ||
        offer.includedServices.some(
          (inc) => inc.name.toLowerCase().includes(q) || inc.details.toLowerCase().includes(q),
        )
      );
    })
    .slice()
    .sort((a, b) => {
      if (sortBy === 'capacity_desc') return b.capacityGuests - a.capacityGuests;
      return b.requestsCount - a.requestsCount;
    });

  const activeModalOffer: ProviderServiceOffer | null =
    allServices.find((s) => s.id === selectedOfferId) || allServices[0] || null;

  function scrollToCatalogue() {
    const el = document.getElementById('services-catalogue');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function openMatchModal(offer?: ProviderServiceOffer | null) {
    const chosen = offer || allServices[0] || null;
    setSelectedOfferId(chosen?.id || '');
    setGuestCount(chosen ? Math.min(chosen.capacityGuests, 200) : 150);
    setSubmitError(null);
    setSubmitSuccess(null);
    setModalOpen(true);
  }

  function handleSelectProviderShowcase(provider: PublicShowcaseProviderCard) {
    setSelectedProviderId(provider.id);
    setSelectedCategory('ALL');
    scrollToCatalogue();
  }

  function handleContactProvider(provider: PublicShowcaseProviderCard) {
    const firstOffer = allServices.find((s) => s.providerId === provider.id) || allServices[0] || null;
    openMatchModal(firstOffer);
  }

  function handleResetFilters() {
    setSearchQuery('');
    setSelectedCategory('ALL');
    setSelectedProviderId('ALL');
    setSortBy('recommended');
  }

  async function handleMatchSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeModalOffer) {
      setSubmitError('Aucune prestation sélectionnée.');
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch('/api/public/provider-service-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          offerId: activeModalOffer.id,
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
          `Votre demande a été reçue par le Responsable Événementiel Teranex, qui la transmet au prestataire ${activeModalOffer.companyName}.`,
        providerName: data.providerName || activeModalOffer.providerName,
        companyName: data.companyName || activeModalOffer.companyName,
        offerTitle: activeModalOffer.title,
        eventDate,
        guestCount,
      });
      if (data.requestReference) {
        setTrackRef(data.requestReference);
        setTrackEmail(clientEmail);
      }
      setNotes('');
      onRefreshLiveData?.();
    } catch {
      setSubmitError('Erreur réseau lors de l’envoi de votre demande.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTrackLookup(e?: React.FormEvent, overrideRef?: string, overrideEmail?: string) {
    if (e) e.preventDefault();
    const refToUse = (overrideRef ?? trackRef).trim();
    const emailToUse = (overrideEmail ?? trackEmail).trim();
    if (!refToUse || !emailToUse) {
      setTrackError('Veuillez saisir la référence du dossier et votre adresse e-mail.');
      return;
    }
    setTrackLoading(true);
    setTrackError(null);
    try {
      const res = await fetch(
        `/api/public/provider-service-requests/track?ref=${encodeURIComponent(refToUse)}&email=${encodeURIComponent(emailToUse)}`,
      );
      const data = (await res.json()) as {
        error?: string;
        tracking?: NonNullable<typeof trackResult>;
      };
      if (!res.ok || !data.tracking) {
        setTrackResult(null);
        setTrackError(data.error || 'Dossier introuvable.');
        return;
      }
      setTrackResult(data.tracking);
    } catch {
      setTrackError('Erreur réseau lors de la consultation du dossier.');
    } finally {
      setTrackLoading(false);
    }
  }

  return (
    <div className="space-y-16 pb-20">
      {/* 1. HERO LANDING PAGE SERVICES ÉVÉNEMENTIELS */}
      <section className="bg-gradient-to-br from-[#071426] via-[#0B1F3A] to-[#5e3808] text-white py-14 lg:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
            <h1 className="font-display text-3xl sm:text-5xl font-bold leading-[1.12] tracking-tight text-balance">
              Vos prestataires événementiels en direct
            </h1>

            <p className="text-slate-200 text-base sm:text-[17px] leading-[1.6] max-w-2xl">
              Comparez les prestations de traiteurs, sonorisation, animation DJ et scénographie à Dakar, Diamniadio et Saly. Sollicitez directement les organisateurs et recevez un devis structuré en FCFA.
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-1">
              <button
                type="button"
                onClick={scrollToCatalogue}
                className="px-6 py-3.5 rounded-xl bg-[#D68910] hover:bg-[#b8750b] text-white text-sm font-bold inline-flex items-center gap-2 transition whitespace-nowrap shrink-0 shadow-lg"
              >
                Explorer les prestations
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => openMatchModal(allServices[0] || null)}
                className="px-6 py-3.5 rounded-xl border border-white/25 hover:bg-white/10 text-white text-sm font-semibold inline-flex items-center gap-2 transition whitespace-nowrap shrink-0"
              >
                Demander un devis sur mesure
              </button>
            </div>

            <div className="pt-5 border-t border-white/15 grid grid-cols-3 gap-6 max-w-xl">
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-[#F5C15C]">
                  {allServices.length}
                </div>
                <div className="text-xs text-slate-300">Services disponibles</div>
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-white">
                  {featuredProviders.length}
                </div>
                <div className="text-xs text-slate-300">Prestataires vérifiés</div>
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-[#6ee7b7]">
                  {events.length}
                </div>
                <div className="text-xs text-slate-300">Événements pilotés</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col">
            <div className="relative rounded-3xl overflow-hidden border border-white/15 shadow-2xl flex-1 min-h-[280px]">
              <VitrinePhotoFrame
                src={VITRINE_IMAGES.conferenceSummit}
                alt="Conférence institutionnelle et réception événementielle orchestrée sur Teranex"
                className="w-full h-full min-h-[280px]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2. CATALOGUE COMPLET DES SERVICES DES PRESTATAIRES */}
      <section id="services-catalogue" className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6 scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-[#D68910]">
              Catalogue en direct des prestataires partenaires
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A]">
              Toutes les prestations événementielles disponibles
            </h2>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-600">
            {filteredServices.length} prestation{filteredServices.length > 1 ? 's' : ''} affichée
            {filteredServices.length > 1 ? 's' : ''} sur {allServices.length}
          </div>
        </div>

        {/* Barre de recherche, catégories, tri et sélecteur grille/liste */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[230px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher un service, traiteur, sonorisation, Dakar..."
                aria-label="Rechercher une prestation événementielle"
                className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-[#0B1F3A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D68910]/40 focus:border-[#D68910]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Effacer la recherche"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              aria-label="Filtrer par catégorie"
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#D68910]/40"
            >
              <option value="ALL">Catégories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              value={selectedProviderId}
              onChange={(e) => setSelectedProviderId(e.target.value)}
              aria-label="Filtrer par prestataire"
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#D68910]/40"
            >
              <option value="ALL">Prestataires ({featuredProviders.length})</option>
              {featuredProviders.map((prov) => (
                <option key={prov.id} value={prov.id}>
                  {prov.companyName} ({prov.servicesCount})
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'recommended' | 'capacity_desc')
              }
              aria-label="Trier les prestations"
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#D68910]/40"
            >
              <option value="recommended">Les plus demandées</option>
              <option value="capacity_desc">Capacité d’accueil</option>
            </select>

            <div className="ml-auto inline-flex items-center rounded-xl border border-slate-200 bg-white p-1">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Affichage en grille"
                title="Affichage en grille (4 par ligne)"
                className={`p-2 rounded-lg transition ${
                  viewMode === 'grid'
                    ? 'bg-slate-100 text-[#0B1F3A]'
                    : 'text-slate-400 hover:text-slate-700'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="Affichage en liste"
                title="Affichage en liste"
                className={`p-2 rounded-lg transition ${
                  viewMode === 'list'
                    ? 'bg-slate-100 text-[#0B1F3A]'
                    : 'text-slate-400 hover:text-slate-700'
                }`}
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>

          {(selectedProviderObj || selectedCategory !== 'ALL' || searchQuery) && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {selectedProviderObj && (
                <button
                  type="button"
                  onClick={() => setSelectedProviderId('ALL')}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white border border-slate-200 font-semibold text-[#0B1F3A] hover:bg-slate-50"
                >
                  Prestataire : {selectedProviderObj.companyName}
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-xs font-semibold text-[#D68910] hover:underline"
              >
                Réinitialiser les filtres
              </button>
            </div>
          )}
        </div>

        {/* Grille 4 prestations par ligne sans détails sur les cartes (ou vue liste) */}
        {!liveData ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="rounded-2xl border border-slate-200 bg-white overflow-hidden animate-pulse"
              >
                <div className="aspect-[16/10] bg-slate-200" />
                <div className="p-5 space-y-3">
                  <div className="h-4 bg-slate-200 rounded w-5/6" />
                  <div className="h-3 bg-slate-200 rounded w-1/2" />
                  <div className="h-9 bg-slate-100 rounded w-full" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredServices.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-3">
            <Briefcase className="w-8 h-8 text-slate-400 mx-auto" />
            <h3 className="text-lg font-bold text-[#0B1F3A]">
              Aucune prestation ne correspond à votre recherche
            </h3>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Modifiez vos mots-clés ou réinitialisez les filtres pour afficher l’ensemble des offres des prestataires.
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#13325c] transition"
            >
              Afficher toutes les prestations
            </button>
          </div>
        ) : viewMode === 'list' ? (
          <div className="space-y-4">
            {filteredServices.map((offer) => (
              <article
                key={offer.id}
                className="group rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col md:flex-row transition-shadow hover:shadow-md"
              >
                <Link
                  to={`/evenementiel/prestation/${offer.id}`}
                  className="block md:w-72 shrink-0"
                >
                  <ServiceCoverMedia
                    imageUrl={offer.images?.[0]}
                    title={offer.title}
                    category={offer.category}
                  />
                </Link>
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-slate-500">
                      {offer.companyName} · {offer.providerName}
                    </div>
                    <h3 className="text-lg font-bold text-[#0B1F3A] leading-snug">
                      <Link
                        to={`/evenementiel/prestation/${offer.id}`}
                        className="hover:text-[#D68910] transition-colors"
                      >
                        {offer.title}
                      </Link>
                    </h3>
                    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 pt-1">
                      <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                        <Users className="w-3.5 h-3.5 text-slate-400" />
                        Jusqu’à {offer.capacityGuests} convives
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        {offer.locationZone}
                      </span>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-sm font-bold text-[#0B1F3A]">
                      Sur devis
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openMatchModal(offer)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D68910] hover:bg-[#b8750b] text-white text-xs font-bold transition whitespace-nowrap"
                      >
                        Demander un devis
                      </button>
                      <Link
                        to={`/evenementiel/prestation/${offer.id}`}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 bg-white hover:border-[#0B1F3A] hover:bg-slate-50 text-xs font-semibold text-[#0B1F3A] transition whitespace-nowrap"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                        Voir
                      </Link>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {filteredServices.map((offer) => (
              <article
                key={offer.id}
                className="group rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col transition-all hover:shadow-md"
              >
                <Link to={`/evenementiel/prestation/${offer.id}`} className="block">
                  <ServiceCoverMedia
                    imageUrl={offer.images?.[0]}
                    title={offer.title}
                    category={offer.category}
                  />
                </Link>

                <div className="p-5 flex-1 flex flex-col">
                  <h3 className="text-[15px] font-bold text-[#0B1F3A] leading-snug line-clamp-2 min-h-[42px]">
                    <Link
                      to={`/evenementiel/prestation/${offer.id}`}
                      className="hover:text-[#D68910] transition-colors"
                    >
                      {offer.title}
                    </Link>
                  </h3>

                  <div className="text-xs font-medium text-slate-600 mt-2 truncate">
                    {offer.companyName}
                  </div>

                  <div className="flex items-center gap-3 text-xs text-slate-500 mt-3 flex-1 items-end">
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums shrink-0">
                      <Users className="w-3.5 h-3.5 text-slate-400" />
                      {offer.capacityGuests} inv.
                    </span>
                    <span className="inline-flex items-center gap-1 truncate">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{offer.locationZone}</span>
                    </span>
                  </div>

                  <div className="pt-3.5 mt-3.5 border-t border-slate-100 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0B1F3A]">
                        Sur devis
                      </span>
                      <Link
                        to={`/evenementiel/prestation/${offer.id}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3A] hover:text-[#D68910] transition whitespace-nowrap shrink-0"
                      >
                        Voir <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                    <button
                      type="button"
                      onClick={() => openMatchModal(offer)}
                      className="w-full py-2 px-3 rounded-lg bg-[#D68910] hover:bg-[#b8750b] text-white text-xs font-bold transition"
                    >
                      Demander un devis
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* 3. COMMENT FONCTIONNE LA MISE EN RELATION */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
        <div className="space-y-2">
          <div className="text-xs font-semibold text-[#D68910]">
            Fonctionnement en 3 étapes
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A] lg:whitespace-nowrap">
            De la recherche de prestataire au déroulement le jour J
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            {
              num: '01.',
              title: 'Comparez les prestations validées',
              desc: 'Consultez les fiches détaillées (prestations sur devis), capacités d’accueil et prestations incluses validées par le Responsable Événementiel Teranex.',
            },
            {
              num: '02.',
              title: 'Transmettez votre besoin',
              desc: 'Votre demande est reçue par le Responsable Événementiel qui l’oriente vers le prestataire concerné pour un chiffrage poste par poste.',
            },
            {
              num: '03.',
              title: 'Recevez votre devis final & suivi',
              desc: 'Le Responsable Événementiel consolide le devis détaillé, applique les conditions finales et vous transmet votre devis officiel en FCFA.',
            },
          ].map((step) => (
            <div
              key={step.num}
              className="rounded-2xl border border-slate-200 bg-white p-6 space-y-2.5"
            >
              <div className="text-xl font-extrabold font-mono tabular-nums text-[#D68910]">
                {step.num}
              </div>
              <h3 className="text-lg font-bold text-[#0B1F3A]">{step.title}</h3>
              <p className="text-sm text-slate-600 leading-relaxed">{step.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 4. PRESTATAIRES & ORGANISATEURS VÉRIFIÉS */}
      {featuredProviders.length > 0 && (
        <section className="bg-white border-y border-slate-200 py-14">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-[#D68910]">
                  Réseau des partenaires agréés
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A]">
                  Prestataires événementiels vérifiés sur Teranex
                </h2>
              </div>
              <Link
                to="/connexion?space=provider&target=provider"
                className="text-xs font-bold text-[#D68910] hover:underline whitespace-nowrap"
              >
                Rejoindre le réseau prestataires →
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {featuredProviders.map((prov) => (
                <div
                  key={prov.id}
                  className="rounded-2xl border border-slate-200 bg-[#FAF7F2] p-6 flex flex-col justify-between gap-5"
                >
                  <div className="flex items-start gap-4">
                    <ProfileAvatar
                      src={prov.avatarUrl}
                      name={prov.name}
                      size="lg"
                      tone="amber"
                      shape="rounded"
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center gap-2.5">
                        <h3 className="text-base font-bold text-[#0B1F3A] truncate">
                          {prov.companyName}
                        </h3>
                        <CompanyLogo src={prov.companyLogoUrl} name={prov.companyName} size="xs" />
                      </div>
                      <div className="text-xs text-slate-600">
                        {prov.name} · {prov.roleTitle}
                      </div>
                      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5">
                        <span>{prov.city}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums font-semibold text-[#0B1F3A]">
                          {prov.servicesCount} prestation{prov.servicesCount > 1 ? 's' : ''}
                        </span>
                        {prov.categories.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{prov.categories.join(', ')}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => handleSelectProviderShowcase(prov)}
                      className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0B1F3A] text-xs font-semibold transition whitespace-nowrap shrink-0"
                    >
                      Voir ses prestations
                    </button>
                    <button
                      type="button"
                      onClick={() => handleContactProvider(prov)}
                      className="px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#13325c] text-white text-xs font-bold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                    >
                      Contacter ce prestataire
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 5. DOUBLE APPEL À L'ACTION — PRESTATAIRES & ORGANISATEURS */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="rounded-3xl bg-[#0B1F3A] text-white p-8 sm:p-10 grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
          <div className="space-y-3">
            <div className="text-xs font-semibold text-[#F5C15C]">
              Pour les prestataires événementiels
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold leading-snug text-balance">
              Publiez vos offres de traiteur, sonorisation, décoration ou animation sur Teranex.
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Recevez les demandes qualifiées de directions générales, institutions et clients privés, éditez vos devis FCFA et discutez directement avec les organisateurs.
            </p>
            <div className="pt-2">
              <Link
                to="/connexion?space=provider&target=provider"
                className="px-5 py-3 rounded-xl bg-[#D68910] hover:bg-[#b8750b] text-white text-sm font-bold inline-flex items-center gap-2 transition whitespace-nowrap shrink-0"
              >
                Accéder à l’Espace Prestataires
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/5 p-6 space-y-3">
            <div className="text-xs font-semibold text-[#6ee7b7]">
              Pour les organisateurs internes &amp; institutions
            </div>
            <h3 className="text-xl font-bold">
              Centralisez invitations VIP, check-in QR code et budget événementiel.
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              Le Portail Organisateur relie votre rétroplanning, la billetterie d’accueil et les commandes passées auprès des prestataires du catalogue.
            </p>
            <div className="pt-1 flex flex-wrap gap-3">
              <Link
                to="/connexion?space=intranet&target=events"
                className="px-4 py-2.5 rounded-xl bg-white text-[#0B1F3A] hover:bg-slate-100 text-xs font-bold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
              >
                Ouvrir le Portail Organisateur
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <Link
                to="/contact?offre=EVENEMENTIEL"
                className="px-4 py-2.5 rounded-xl border border-white/25 hover:bg-white/10 text-white text-xs font-semibold transition whitespace-nowrap shrink-0"
              >
                Demander une démo entreprise
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 6. ÉVÉNEMENTS SYNCHRONISÉS DE LA PLATEFORME */}
      {events.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-[#F26B4E]">
                Synchronisé avec le Portail Organisateur
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A] mt-1">
                Événements actuellement en cours de préparation
              </h2>
            </div>
            <Link
              to="/connexion?space=intranet&target=events"
              className="text-xs font-bold text-[#D68910] hover:underline"
            >
              Gérer ces événements dans le portail →
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {events.map((ev) => (
              <div
                key={ev.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3"
              >
                <div className="text-xs font-mono tabular-nums font-bold text-[#D68910]">
                  {ev.date}
                </div>
                <h3 className="text-base font-bold text-[#0B1F3A] leading-snug">{ev.title}</h3>
                <div className="text-xs text-slate-600 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{ev.venue}</span>
                </div>
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs font-mono tabular-nums">
                  <span>
                    Inscrits : <strong>{ev.registered}</strong>/{ev.capacity}
                  </span>
                  <span className="text-[#0F9D73] font-bold">{ev.status}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 7. LES 10 TEMPS D'UN ÉVÉNEMENT MAÎTRISÉ */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
        <div className="max-w-2xl space-y-2">
          <div className="text-xs font-semibold text-[#D68910]">
            Cycle complet de bout en bout
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A]">
            Les 10 temps d’un événement maîtrisé
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {EVENT_TIMELINE_STEPS.map((st, i) => (
            <motion.div
              key={st.num}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.35, delay: i * 0.04 }}
              className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2"
            >
              <div className="text-lg font-extrabold font-mono tabular-nums text-[#D68910]">
                {st.num}
              </div>
              <div className="text-sm font-bold text-[#0B1F3A]">{st.title}</div>
              <p className="text-xs text-slate-600 leading-relaxed">{st.desc}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* MODALE DE MISE EN RELATION CLIENT <-> PRESTATAIRE */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="matchmaking-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="w-full max-w-2xl max-h-[calc(100vh-1.5rem)] sm:max-h-[90vh] rounded-2xl sm:rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden flex flex-col">
            <div className="shrink-0 bg-[#0B1F3A] text-white px-5 sm:px-6 py-4 flex items-start justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="text-xs font-semibold text-[#F5C15C]">
                  Coordination Responsable Événementiel Teranex
                </div>
                <h2 id="matchmaking-modal-title" className="text-base sm:text-lg font-bold">
                  Demander un devis sur mesure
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
                    {submitSuccess.requestReference && (
                      <div className="inline-block px-3 py-1 rounded-lg bg-[#FAF7F2] border border-slate-200 font-mono text-xs font-bold text-[#0B1F3A]">
                        Référence dossier : {submitSuccess.requestReference}
                      </div>
                    )}
                    <h3 className="text-xl font-bold text-[#0B1F3A]">
                      Demande reçue par le Responsable Événementiel
                    </h3>
                    <p className="text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
                      {submitSuccess.message} Votre dossier pour « {submitSuccess.offerTitle} » (
                      {submitSuccess.eventDate} · {submitSuccess.guestCount} convives) sera transmis à{' '}
                      <strong>{submitSuccess.companyName}</strong> pour chiffrage détaillé, puis finalisé par le Responsable Événementiel.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#13325c] transition"
                    >
                      Retour au catalogue
                    </button>
                    {submitSuccess.requestReference && (
                      <button
                        type="button"
                        onClick={() => {
                          const ref = submitSuccess.requestReference || '';
                          setModalOpen(false);
                          setTrackRef(ref);
                          setTrackModalOpen(true);
                          void handleTrackLookup(undefined, ref, clientEmail);
                        }}
                        className="px-5 py-2.5 rounded-xl border border-[#D68910] text-[#D68910] text-xs font-bold hover:bg-[#D68910] hover:text-white transition"
                      >
                        Suivre mon dossier →
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <form onSubmit={(e) => void handleMatchSubmit(e)} className="space-y-4">
                  {/* Prestation sélectionnée (switchable) */}
                  <div className="rounded-2xl border border-slate-200 bg-[#FAF7F2] p-4 space-y-3">
                    <label
                      htmlFor="match-offer-select"
                      className="block text-xs font-semibold text-[#0B1F3A]"
                    >
                      Prestation événementielle choisie
                    </label>
                    <select
                      id="match-offer-select"
                      value={activeModalOffer?.id || ''}
                      onChange={(e) => setSelectedOfferId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium text-[#0B1F3A]"
                    >
                      {allServices.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title} — {s.companyName} (Sur devis)
                        </option>
                      ))}
                    </select>
                    {activeModalOffer && (
                      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 pt-1">
                        <div className="flex items-center gap-2.5">
                          <ProfileAvatar
                            src={activeModalOffer.providerAvatarUrl}
                            name={activeModalOffer.providerName}
                            size="sm"
                            tone="amber"
                          />
                          <span>
                            Prestataire :{' '}
                            <strong className="text-[#0B1F3A]">
                              {activeModalOffer.providerName}
                            </strong>{' '}
                            ({activeModalOffer.companyName})
                          </span>
                        </div>
                        <span className="font-bold text-[#D68910]">
                          Sur devis
                        </span>
                      </div>
                    )}
                  </div>

                  {submitError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700"
                    >
                      {submitError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Votre nom complet *
                      </label>
                      <input
                        type="text"
                        required
                        value={clientName}
                        onChange={(e) => setClientName(e.target.value)}
                        placeholder="Ex. Aminata Fall"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#D68910]/40"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Entreprise / Organisation (ou Particulier)
                      </label>
                      <input
                        type="text"
                        value={clientCompany}
                        onChange={(e) => setClientCompany(e.target.value)}
                        placeholder="Ex. Groupe Horizon Dakar"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#D68910]/40"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        E-mail professionnel ou personnel *
                      </label>
                      <input
                        type="email"
                        required
                        value={clientEmail}
                        onChange={(e) => setClientEmail(e.target.value)}
                        placeholder="aminata.fall@entreprise.sn"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#D68910]/40"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Téléphone / WhatsApp *
                      </label>
                      <input
                        type="tel"
                        required
                        value={clientPhone}
                        onChange={(e) => setClientPhone(e.target.value)}
                        placeholder="+221 77 000 00 00"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#D68910]/40"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Nature de l’événement *
                      </label>
                      <input
                        type="text"
                        required
                        value={eventType}
                        onChange={(e) => setEventType(e.target.value)}
                        placeholder="Gala, Séminaire, Conférence, Cérémonie..."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#D68910]/40"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Lieu / Quartier / Ville *
                      </label>
                      <input
                        type="text"
                        required
                        value={eventLocation}
                        onChange={(e) => setEventLocation(e.target.value)}
                        placeholder="CICAD Diamniadio, Almadies, Plateau..."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#D68910]/40"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Date souhaitée *
                      </label>
                      <input
                        type="date"
                        required
                        value={eventDate}
                        onChange={(e) => setEventDate(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#D68910]/40"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Nombre estimé de convives *
                      </label>
                      <input
                        type="number"
                        min={10}
                        max={5000}
                        required
                        value={guestCount}
                        onChange={(e) => setGuestCount(Number(e.target.value) || 50)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono tabular-nums text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#D68910]/40"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Précisions logistiques, horaires ou options attendues
                    </label>
                    <textarea
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Ex. Cocktail d’accueil à 18h30, 4 micros HF pour table ronde, service VIP pour 30 invités d’honneur..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#D68910]/40"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition"
                    >
                      Annuler
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-5 py-2.5 rounded-xl bg-[#D68910] hover:bg-[#b8750b] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-2 transition"
                    >
                      {submitting ? 'Transmission en cours...' : 'Envoyer ma demande de devis'}
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODALE SUIVI & CONSULTATION DEVIS FINAL CLIENT */}
      {trackModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="track-quote-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          onClick={(e) => {
            if (e.target === e.currentTarget) setTrackModalOpen(false);
          }}
        >
          <div className="w-full max-w-2xl max-h-[calc(100vh-1.5rem)] sm:max-h-[90vh] rounded-2xl sm:rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden flex flex-col">
            <div className="shrink-0 bg-[#0B1F3A] text-white px-5 sm:px-6 py-4 flex items-start justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="text-xs font-semibold text-[#F5C15C]">
                  Espace Client · Suivi de demande &amp; Devis final
                </div>
                <h2 id="track-quote-modal-title" className="text-base sm:text-lg font-bold">
                  Consulter l’avancement de mon devis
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
                onSubmit={(e) => void handleTrackLookup(e)}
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
                    placeholder="Ex. DEM-EVT-2026-021"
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
                    placeholder="contact@entreprise.sn"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-[#0B1F3A]"
                  />
                </div>
                <div className="sm:col-span-2 flex items-end">
                  <button
                    type="submit"
                    disabled={trackLoading}
                    className="w-full py-2 px-3 rounded-xl bg-[#D68910] hover:bg-[#b8750b] text-white text-xs font-bold transition"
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
                      <div className="text-xs font-mono font-bold text-[#D68910]">
                        {trackResult.requestReference}
                        {trackResult.finalQuoteNumber ? ` · Devis ${trackResult.finalQuoteNumber}` : ''}
                      </div>
                      <h3 className="text-base font-bold text-[#0B1F3A] mt-0.5">
                        {trackResult.offerTitle} — {trackResult.eventType}
                      </h3>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {trackResult.companyName} · {trackResult.eventDate} · {trackResult.eventLocation} ·{' '}
                        {trackResult.guestCount} convives
                      </div>
                    </div>
                    <span className="px-3 py-1 rounded-lg bg-[#0B1F3A]/5 text-[#0B1F3A] text-xs font-bold">
                      {trackResult.stageLabel}
                    </span>
                  </div>

                  {trackResult.isFinalQuoteReady && trackResult.finalClientTotalFcfa ? (
                    <div className="space-y-3">
                      <div className="text-xs font-bold text-[#0F9D73]">
                        Votre devis final officiel établi par le Responsable Événementiel Teranex :
                      </div>
                      {trackResult.clientQuoteItems && trackResult.clientQuoteItems.length > 0 && (
                        <div className="overflow-x-auto border border-slate-200 rounded-xl">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                              <tr>
                                <th className="py-2 px-3">Prestation</th>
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
                          {trackResult.finalQuoteNotes || 'Validité 15 jours · Coordination TERANGA PRESTIGE incluse.'}
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="text-right">
                            <div className="text-[11px] text-slate-500">Montant Total TTC</div>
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
                                docNumber: trackResult.finalQuoteNumber || trackResult.requestReference,
                                date: new Date().toISOString().slice(0, 10),
                                dueLabel: 'Validité :',
                                dueDateOrValidity: '15 jours',
                                reference: trackResult.requestReference,
                                subject: `${trackResult.offerTitle} — ${trackResult.eventType}`,
                                client: {
                                  name: trackResult.companyName,
                                  company: trackResult.companyName,
                                  address: trackEmail,
                                  city: trackResult.eventLocation || 'Sénégal',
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
                                          label: trackResult.offerTitle,
                                          details: trackResult.eventType,
                                          quantity: 1,
                                          unitPriceHt: htSum,
                                          totalHt: htSum,
                                        },
                                      ],
                                totals: { ht: htSum, tva, ttc },
                                notes: trackResult.finalQuoteNotes ?? undefined,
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
                      Votre demande est en cours de traitement. Le Responsable Événementiel coordonne le chiffrage détaillé avec le prestataire et vous mettra à disposition votre devis final ici dès validation.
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

/* =========================================================================
   4. PAGE FORMATION EN LIGNE — LANDING PAGE MODULES & MISE EN RELATION
   ========================================================================= */
const MODALITY_LABELS: Record<TrainingModality, string> = {
  EN_LIGNE: '100% En ligne',
  PRESENTIEL: 'Présentiel',
  HYBRIDE: 'Hybride',
};

const LEVEL_LABELS: Record<string, string> = {
  TOUS_NIVEAUX: 'Tous niveaux',
  DEBUTANT: 'Fondamentaux',
  INTERMEDIAIRE: 'Intermédiaire',
  AVANCE: 'Avancé / Direction',
};

const LESSON_TYPE_LABELS: Record<string, string> = {
  VIDEO: 'Vidéo',
  PDF: 'Support PDF',
  WORD: 'Modèle Word',
  AUDIO: 'Audio',
  TEXTE: 'Fiche mémo',
  ATELIER: 'Atelier pratique',
};

const CourseCoverMedia: React.FC<{
  imageUrl?: string;
  title: string;
  modality: TrainingModality;
}> = ({ imageUrl, title, modality }) => {
  const resolved = resolveMediaUrl(imageUrl);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [resolved]);

  return (
    <div className="relative aspect-[16/10] w-full overflow-hidden bg-gradient-to-br from-[#071426] via-[#0B1F3A] to-[#0a4a39]">
      {resolved && !failed ? (
        <img
          src={resolved}
          alt={`${title} — ${MODALITY_LABELS[modality]}`}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-white/90">
          <GraduationCap className="w-8 h-8 text-[#6ee7b7] mb-2" />
          <span className="text-sm font-semibold text-balance">{title}</span>
        </div>
      )}
      <div className="absolute top-3 left-3">
        <span className="inline-flex items-center gap-1.5 rounded-md bg-white/95 backdrop-blur-sm px-2.5 py-1 text-[11px] font-semibold text-[#0B1F3A] shadow-sm">
          <GraduationCap className="w-3.5 h-3.5 text-[#0B1F3A]" />
          {MODALITY_LABELS[modality]}
        </span>
      </div>
    </div>
  );
};

export const FormationPage: React.FC<PageDataProps> = ({ liveData, onRefreshLiveData }) => {
  const allCourses = liveData?.trainingCourses || [];
  const featuredInstructors = liveData?.featuredInstructors || [];

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedModality, setSelectedModality] = useState<string>('ALL');
  const [selectedInstructorId, setSelectedInstructorId] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'popular' | 'rating_desc'>('popular');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  // Matchmaking Modal State (Formateur <-> Particulier / Entreprise)
  const [modalOpen, setModalOpen] = useState(false);
  const [audienceType, setAudienceType] = useState<'PARTICULIER' | 'ENTREPRISE'>('ENTREPRISE');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [selectedModalInstructorId, setSelectedModalInstructorId] = useState<string>('');
  const [requesterName, setRequesterName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [requesterEmail, setRequesterEmail] = useState('');
  const [requesterPhone, setRequesterPhone] = useState('');
  const [supportType, setSupportType] = useState('Accompagnement individuel / Coaching exécutif');
  const [functionRole, setFunctionRole] = useState('Diplomate');
  const [requestModality, setRequestModality] = useState<TrainingModality>('HYBRIDE');
  const [participantsCount, setParticipantsCount] = useState<number>(10);
  const [desiredStartDate, setDesiredStartDate] = useState('2026-12-15');
  const [locationOrCity, setLocationOrCity] = useState('Dakar Plateau / En ligne');
  const [objectives, setObjectives] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<{
    reference: string;
    message: string;
    instructorName: string;
    courseTitle: string;
    audienceType: 'PARTICULIER' | 'ENTREPRISE';
    participantsCount: number;
  } | null>(null);

  // Suivi & consultation devis final client (Formation)
  const [trackModalOpen, setTrackModalOpen] = useState(false);
  const [trackRef, setTrackRef] = useState('');
  const [trackEmail, setTrackEmail] = useState('');
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackResult, setTrackResult] = useState<{
    reference: string;
    title: string;
    organizationName: string;
    requesterName: string;
    courseTitle?: string;
    instructorName?: string;
    modality: TrainingModality;
    participantsCount: number;
    desiredStartDate: string;
    locationOrCity: string;
    stage: string;
    stageLabel: string;
    finalQuoteNumber?: string;
    finalClientTotalFcfa?: number;
    finalQuoteSentAt?: string;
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

  const categories = Array.from(
    new Set(
      (liveData?.courseCategories?.length
        ? liveData.courseCategories
        : allCourses.map((c) => c.category)
      ).filter(Boolean),
    ),
  );

  const totalModulesCount = allCourses.reduce(
    (sum, c) => sum + (c.chapters ? c.chapters.length : 0),
    0,
  );
  const totalLessonsCount = allCourses.reduce(
    (sum, c) =>
      sum +
      (c.chapters ? c.chapters.reduce((s2, ch) => s2 + (ch.lessons ? ch.lessons.length : 0), 0) : 0),
    0,
  );
  const totalEnrolledCount = allCourses.reduce((sum, c) => sum + (c.enrolledCount || 0), 0);

  const selectedInstructorObj =
    featuredInstructors.find((inst) => inst.id === selectedInstructorId) || null;

  const filteredCourses = allCourses
    .filter((course) => {
      if (selectedCategory !== 'ALL' && course.category !== selectedCategory) return false;
      if (selectedModality !== 'ALL' && course.modality !== selectedModality) return false;
      if (selectedInstructorId !== 'ALL' && course.instructorId !== selectedInstructorId) {
        return false;
      }
      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        course.title.toLowerCase().includes(q) ||
        course.description.toLowerCase().includes(q) ||
        course.category.toLowerCase().includes(q) ||
        course.instructorName.toLowerCase().includes(q) ||
        (course.locationOrPlatform || '').toLowerCase().includes(q) ||
        course.chapters.some(
          (ch) =>
            ch.title.toLowerCase().includes(q) ||
            ch.description.toLowerCase().includes(q) ||
            ch.lessons.some((les) => les.title.toLowerCase().includes(q)),
        )
      );
    })
    .slice()
    .sort((a, b) => {
      if (sortBy === 'rating_desc') return b.rating - a.rating;
      return b.enrolledCount - a.enrolledCount;
    });

  const activeModalCourse: InstructorCourse | null =
    selectedCourseId === 'CUSTOM'
      ? null
      : allCourses.find((c) => c.id === selectedCourseId) || allCourses[0] || null;
  const isDiplomateModalCourse = activeModalCourse?.id === 'ic-5';

  const activeModalInstructor: PublicShowcaseInstructorCard | null =
    featuredInstructors.find(
      (i) => i.id === (activeModalCourse?.instructorId || selectedModalInstructorId),
    ) ||
    featuredInstructors[0] ||
    null;

  function scrollToCatalogue() {
    const el = document.getElementById('modules-catalogue');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function openTrainingModal(options: {
    audience?: 'PARTICULIER' | 'ENTREPRISE';
    course?: InstructorCourse | null;
    instructorId?: string;
  }) {
    const nextAudience = options.audience || 'ENTREPRISE';
    const chosenCourse =
      options.course !== undefined
        ? options.course
        : options.instructorId
          ? allCourses.find((c) => c.instructorId === options.instructorId) || allCourses[0] || null
          : allCourses[0] || null;

    setAudienceType(nextAudience);
    setSelectedCourseId(chosenCourse ? chosenCourse.id : 'CUSTOM');
    setSelectedModalInstructorId(
      options.instructorId || chosenCourse?.instructorId || featuredInstructors[0]?.id || '',
    );
    if (chosenCourse?.id === 'ic-5') {
      setSupportType(
        nextAudience === 'PARTICULIER'
          ? 'Accompagnement individuel / Coaching exécutif'
          : 'Accompagnement de cabinet & direction',
      );
      setFunctionRole('Diplomate');
    }
    setRequestModality(chosenCourse?.modality || 'HYBRIDE');
    setParticipantsCount(nextAudience === 'PARTICULIER' ? 1 : 12);
    setLocationOrCity(
      nextAudience === 'PARTICULIER' ? 'En ligne / Dakar' : 'Dakar Plateau / Intra-entreprise',
    );
    setSubmitError(null);
    setSubmitSuccess(null);
    setModalOpen(true);
  }

  function handleSwitchAudience(nextAudience: 'PARTICULIER' | 'ENTREPRISE') {
    setAudienceType(nextAudience);
    if (nextAudience === 'PARTICULIER' && participantsCount > 5) {
      setParticipantsCount(1);
    } else if (nextAudience === 'ENTREPRISE' && participantsCount < 2) {
      setParticipantsCount(12);
    }
  }

  function handleSelectInstructorShowcase(instructor: PublicShowcaseInstructorCard) {
    setSelectedInstructorId(instructor.id);
    setSelectedCategory('ALL');
    setSelectedModality('ALL');
    scrollToCatalogue();
  }

  function handleResetFilters() {
    setSearchQuery('');
    setSelectedCategory('ALL');
    setSelectedModality('ALL');
    setSelectedInstructorId('ALL');
    setSortBy('popular');
  }

  async function handleTrainingSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    try {
      const effectiveAudience =
        isDiplomateModalCourse && supportType === 'Accompagnement individuel / Coaching exécutif'
          ? 'PARTICULIER'
          : isDiplomateModalCourse
            ? 'ENTREPRISE'
            : audienceType;
      const res = await fetch('/api/public/training-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audienceType: effectiveAudience,
          courseId: selectedCourseId || 'CUSTOM',
          instructorId: activeModalInstructor?.id,
          requesterName,
          organizationName,
          requesterEmail,
          requesterPhone,
          supportType: isDiplomateModalCourse ? supportType : undefined,
          functionRole: isDiplomateModalCourse ? functionRole : undefined,
          modality: requestModality,
          participantsCount:
            isDiplomateModalCourse && effectiveAudience === 'PARTICULIER' ? 1 : participantsCount,
          desiredStartDate,
          locationOrCity,
          objectives,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        message?: string;
        instructorName?: string;
        courseTitle?: string;
        request?: { reference: string };
      };
      if (!res.ok) {
        setSubmitError(data.error || 'Impossible de transmettre votre demande.');
        return;
      }
      const refCode = data.request?.reference || 'DEM-FRM-2026';
      setSubmitSuccess({
        reference: refCode,
        message:
          data.message ||
          'Votre demande a bien été reçue par le Responsable de Formation, qui la transmet au formateur pour établissement de votre devis détaillé.',
        instructorName: data.instructorName || activeModalInstructor?.name || 'Formateur Teranex',
        courseTitle: data.courseTitle || activeModalCourse?.title || 'Parcours sur mesure',
        audienceType,
        participantsCount,
      });
      setTrackRef(refCode);
      setTrackEmail(requesterEmail.trim());
      setObjectives('');
      onRefreshLiveData?.();
    } catch {
      setSubmitError('Erreur réseau lors de l’envoi de votre demande.');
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
    <div className="space-y-16 pb-20">
      {/* 1. HERO LANDING PAGE FORMATION */}
      <section className="bg-gradient-to-br from-[#071426] via-[#0B1F3A] to-[#0a4a39] text-white py-14 lg:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
            <h1 className="font-display text-3xl sm:text-5xl font-bold leading-[1.12] tracking-tight text-balance">
              Vos formations avec formateurs certifiés
            </h1>

            <p className="text-slate-200 text-base sm:text-[17px] leading-[1.6] max-w-2xl">
              Particuliers en perfectionnement ou entreprises déployant leur plan de formation : parcourez chaque programme module par module, comparez les modalités en ligne ou à Dakar et échangez directement avec votre formateur.
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-1">
              <button
                type="button"
                onClick={() => openTrainingModal({ audience: 'PARTICULIER' })}
                className="px-5 py-3.5 rounded-xl border border-white/25 hover:bg-white/10 text-white text-sm font-semibold transition whitespace-nowrap shrink-0"
              >
                Inscription Particulier
              </button>
              <button
                type="button"
                onClick={() => openTrainingModal({ audience: 'ENTREPRISE' })}
                className="px-5 py-3.5 rounded-xl border border-[#6ee7b7]/40 hover:bg-[#0F9D73]/20 text-[#6ee7b7] text-sm font-semibold transition whitespace-nowrap shrink-0"
              >
                Cohorte Entreprise
              </button>
            </div>

            <div className="pt-5 border-t border-white/15 flex flex-wrap items-start gap-x-8 sm:gap-x-10 gap-y-4 max-w-2xl">
              <div className="space-y-0.5">
                <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#6ee7b7] whitespace-nowrap leading-tight">
                  {allCourses.length} parcours · {totalModulesCount} modules
                </div>
                <div className="text-xs text-slate-300 whitespace-nowrap">
                  <span className="font-mono tabular-nums">{totalLessonsCount}</span> séquences détaillées
                </div>
              </div>
              <div className="space-y-0.5">
                <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-white leading-tight">
                  {featuredInstructors.length}
                </div>
                <div className="text-xs text-slate-300 whitespace-nowrap">Formateurs certifiés</div>
              </div>
              <div className="space-y-0.5">
                <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#F5C15C] leading-tight">
                  {totalEnrolledCount}
                </div>
                <div className="text-xs text-slate-300 whitespace-nowrap">Apprenants formés</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col">
            <div className="relative rounded-3xl overflow-hidden border border-white/15 shadow-2xl flex-1 min-h-[280px]">
              <VitrinePhotoFrame
                src={VITRINE_IMAGES.trainingWorkshop}
                alt="Atelier de formation professionnelle et certification B2B à Dakar"
                className="w-full h-full min-h-[280px]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2. CATALOGUE COMPLET DE TOUS LES MODULES DE FORMATION */}
      <section id="modules-catalogue" className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6 scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-[#0F9D73]">
              Catalogue complet synchronisé avec l’Espace Formateur
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A]">
              Tous les programmes et modules de formation
            </h2>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-600">
            {filteredCourses.length} programme{filteredCourses.length > 1 ? 's' : ''} affiché
            {filteredCourses.length > 1 ? 's' : ''} sur {allCourses.length}
          </div>
        </div>

        {/* Barre de recherche, catégories, tri et sélecteur grille/liste (modèle référence) */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[230px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher un module..."
                aria-label="Rechercher un module de formation"
                className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-[#0B1F3A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F9D73]/40 focus:border-[#0F9D73]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Effacer la recherche"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              aria-label="Filtrer par catégorie"
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0F9D73]/40"
            >
              <option value="ALL">Catégories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              value={selectedModality}
              onChange={(e) => setSelectedModality(e.target.value)}
              aria-label="Filtrer par modalité"
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0F9D73]/40"
            >
              <option value="ALL">Modalités</option>
              <option value="EN_LIGNE">En ligne</option>
              <option value="HYBRIDE">Hybride</option>
              <option value="PRESENTIEL">Présentiel</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'popular' | 'rating_desc')
              }
              aria-label="Trier les formations"
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0F9D73]/40"
            >
              <option value="popular">Ordre par popularité</option>
              <option value="rating_desc">Meilleures notes</option>
            </select>

            {/* Sélecteur Vue Grille / Vue Liste */}
            <div className="ml-auto inline-flex items-center rounded-xl border border-slate-200 bg-white p-1">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Affichage en grille"
                title="Affichage en grille (4 par ligne)"
                className={`p-2 rounded-lg transition ${
                  viewMode === 'grid'
                    ? 'bg-slate-100 text-[#0B1F3A]'
                    : 'text-slate-400 hover:text-slate-700'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="Affichage en liste"
                title="Affichage en liste"
                className={`p-2 rounded-lg transition ${
                  viewMode === 'list'
                    ? 'bg-slate-100 text-[#0B1F3A]'
                    : 'text-slate-400 hover:text-slate-700'
                }`}
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>

          {(selectedInstructorObj ||
            selectedCategory !== 'ALL' ||
            selectedModality !== 'ALL' ||
            searchQuery) && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {selectedInstructorObj && (
                <button
                  type="button"
                  onClick={() => setSelectedInstructorId('ALL')}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white border border-slate-200 font-semibold text-[#0B1F3A] hover:bg-slate-50"
                >
                  Formateur : {selectedInstructorObj.name}
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-xs font-semibold text-[#0F9D73] hover:underline"
              >
                Réinitialiser les filtres
              </button>
            </div>
          )}
        </div>

        {/* Grille 4 modules par ligne (ou vue liste) */}
        {!liveData ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="rounded-2xl border border-slate-200 bg-white overflow-hidden animate-pulse"
              >
                <div className="aspect-[16/10] bg-slate-200" />
                <div className="p-5 space-y-3">
                  <div className="h-4 bg-slate-200 rounded w-5/6" />
                  <div className="h-3 bg-slate-200 rounded w-1/2" />
                  <div className="h-10 bg-slate-100 rounded w-full" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredCourses.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-3">
            <BookOpen className="w-8 h-8 text-slate-400 mx-auto" />
            <h3 className="text-lg font-bold text-[#0B1F3A]">
              Aucun module de formation ne correspond à vos critères
            </h3>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Modifiez vos filtres ou réinitialisez l’affichage pour consulter tous les modules disponibles.
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#13325c] transition"
            >
              Afficher tous les modules
            </button>
          </div>
        ) : viewMode === 'list' ? (
          <div className="space-y-4">
            {filteredCourses.map((course) => {
              const lessonCount = course.chapters.reduce(
                (acc, ch) => acc + (ch.lessons ? ch.lessons.length : 0),
                0,
              );
              const estimatedReviews = Math.max(4, Math.round(course.enrolledCount * 0.25));
              return (
                <article
                  key={course.id}
                  className="group rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col md:flex-row transition-shadow hover:shadow-md"
                >
                  <Link
                    to={`/formation/cours/${course.id}`}
                    className="block md:w-72 shrink-0"
                  >
                    <CourseCoverMedia
                      imageUrl={course.images?.[0]}
                      title={course.title}
                      modality={course.modality}
                    />
                  </Link>
                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-slate-500">
                          {course.category} · {course.instructorName}
                        </span>
                        {course.targetAudience && (
                          <span className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                            {course.targetAudience}
                          </span>
                        )}
                      </div>
                      <h3 className="text-lg font-bold text-[#0B1F3A] leading-snug">
                        <Link
                          to={`/formation/cours/${course.id}`}
                          className="hover:text-[#0F9D73] transition-colors"
                        >
                          {course.title}
                        </Link>
                      </h3>
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="font-bold font-mono tabular-nums text-[#0B1F3A]">
                          {course.rating.toFixed(1)}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-[#F59E0B]">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Star key={n} className="w-3.5 h-3.5 fill-current" />
                          ))}
                        </span>
                        <span className="text-slate-500 font-mono tabular-nums">
                          ({estimatedReviews} avis)
                        </span>
                      </div>
                      <p className="text-sm text-slate-600 line-clamp-2 leading-relaxed">
                        {course.description}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-4 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                          <BookOpen className="w-3.5 h-3.5 text-slate-400" />
                          {lessonCount} leçon{lessonCount > 1 ? 's' : ''}
                        </span>
                        <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          {course.estimatedDuration}
                        </span>
                        <span className="font-bold text-[#0B1F3A]">
                          Sur devis
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            openTrainingModal({ audience: 'ENTREPRISE', course })
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F9D73] hover:bg-[#0c825f] text-white text-xs font-bold transition whitespace-nowrap"
                        >
                          {course.ctaLabel || 'Demander un devis'}
                        </button>
                        <Link
                          to={`/formation/cours/${course.id}`}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 bg-white hover:border-[#0B1F3A] hover:bg-slate-50 text-xs font-semibold text-[#0B1F3A] transition whitespace-nowrap"
                        >
                          <ArrowRight className="w-3.5 h-3.5" />
                          Voir le cours
                        </Link>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {filteredCourses.map((course) => {
              const lessonCount = course.chapters.reduce(
                (acc, ch) => acc + (ch.lessons ? ch.lessons.length : 0),
                0,
              );
              const estimatedReviews = Math.max(4, Math.round(course.enrolledCount * 0.25));
              return (
                <article
                  key={course.id}
                  className="group rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col transition-all hover:shadow-md"
                >
                  <Link to={`/formation/cours/${course.id}`} className="block">
                    <CourseCoverMedia
                      imageUrl={course.images?.[0]}
                      title={course.title}
                      modality={course.modality}
                    />
                  </Link>

                  <div className="p-5 flex-1 flex flex-col">
                    <h3 className="text-[15px] font-bold text-[#0B1F3A] leading-snug line-clamp-2 min-h-[42px]">
                      <Link
                        to={`/formation/cours/${course.id}`}
                        className="hover:text-[#0F9D73] transition-colors"
                      >
                        {course.title}
                      </Link>
                    </h3>

                    <div className="flex items-center gap-1.5 mt-2 text-xs">
                      <span className="font-bold font-mono tabular-nums text-[#0B1F3A]">
                        {course.rating.toFixed(1)}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-[#F59E0B]">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star key={n} className="w-3.5 h-3.5 fill-current" />
                        ))}
                      </span>
                      <span className="text-slate-500 font-mono tabular-nums truncate">
                        ({estimatedReviews} avis)
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed line-clamp-2 mt-2.5 flex-1">
                      {course.description}
                    </p>

                    {course.targetAudience && (
                      <div className="mt-2.5 text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md line-clamp-1">
                        {course.targetAudience}
                      </div>
                    )}

                    <div className="flex items-center gap-4 text-xs text-slate-500 mt-3">
                      <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                        <BookOpen className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        {lessonCount} leçon{lessonCount > 1 ? 's' : ''}
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-mono tabular-nums truncate">
                        <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        {course.estimatedDuration}
                      </span>
                    </div>

                    <div className="pt-3.5 mt-3.5 border-t border-slate-100 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#0B1F3A] truncate">
                          Sur devis
                        </span>
                        <Link
                          to={`/formation/cours/${course.id}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3A] hover:text-[#0F9D73] transition whitespace-nowrap shrink-0"
                        >
                          Voir le cours <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          openTrainingModal({ audience: 'ENTREPRISE', course })
                        }
                        className="w-full py-2 px-3 rounded-lg bg-[#0F9D73] hover:bg-[#0c825f] text-white text-xs font-bold transition"
                      >
                        {course.ctaLabel || 'Demander un devis'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. DOUBLE PARCOURS PARTICULIERS & ENTREPRISES */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
        <div className="space-y-2">
          <div className="text-xs font-semibold text-[#0F9D73]">
            Une place de formation ouverte à deux publics
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A] lg:whitespace-nowrap">
            Inscription individuelle ou déploiement sur mesure en entreprise
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="text-xs font-semibold text-[#0F9D73]">
                01. Particuliers &amp; Cadres en évolution
              </div>
              <h3 className="text-xl font-bold text-[#0B1F3A]">
                Accès immédiat aux modules certifiants en ligne ou à Dakar
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Développez des compétences directement monnayables sur le marché sénégalais et UEMOA (Cloud souverain, SYSCOHADA révisé, Cybersécurité CDP, Protocole). Demandez un devis adapté à votre parcours, posez vos questions au formateur et recevez votre attestation vérifiable par QR code.
              </p>
            </div>
            <div>
              <button
                type="button"
                onClick={() => openTrainingModal({ audience: 'PARTICULIER' })}
                className="px-4 py-2.5 rounded-xl bg-[#0F9D73] hover:bg-[#0c825f] text-white text-xs font-bold inline-flex items-center gap-2 transition whitespace-nowrap shrink-0"
              >
                M’inscrire en tant que particulier
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="text-xs font-semibold text-[#0B1F3A]">
                02. Entreprises, Banques &amp; Institutions
              </div>
              <h3 className="text-xl font-bold text-[#0B1F3A]">
                Cohortes dédiées, émargement numérique et suivi des habilitations
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Commandez une session intra-entreprise ou un parcours hybride pour 5 à 200 collaborateurs. Le formateur adapte ses chapitres à votre contexte métier, transmet un devis en FCFA et synchronise les feuilles de présence dans le Portail Responsable Formation.
              </p>
            </div>
            <div>
              <button
                type="button"
                onClick={() => openTrainingModal({ audience: 'ENTREPRISE' })}
                className="px-4 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#13325c] text-white text-xs font-bold inline-flex items-center gap-2 transition whitespace-nowrap shrink-0"
              >
                Demander une cohorte entreprise
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 4. FORMATEURS CERTIFIÉS SUR TERANEX */}
      {featuredInstructors.length > 0 && (
        <section className="bg-white border-y border-slate-200 py-14">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-[#0F9D73]">
                  Corps professoral &amp; experts métiers
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A]">
                  Formateurs certifiés disponibles sur Teranex
                </h2>
              </div>
              <Link
                to="/connexion?space=instructor&target=instructor"
                className="text-xs font-bold text-[#0F9D73] hover:underline whitespace-nowrap"
              >
                Rejoindre en tant que formateur →
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {featuredInstructors.map((inst) => (
                <div
                  key={inst.id}
                  className="rounded-2xl border border-slate-200 bg-[#FAF7F2] p-6 flex flex-col justify-between gap-5"
                >
                  <div className="flex items-start gap-4">
                    <ProfileAvatar
                      src={inst.avatarUrl}
                      name={inst.name}
                      size="lg"
                      tone="emerald"
                      shape="rounded"
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <h3 className="text-base font-bold text-[#0B1F3A]">{inst.name}</h3>
                      <div className="text-xs text-slate-600 leading-relaxed">
                        {inst.specialty}
                      </div>
                      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5">
                        <span>{inst.city}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums font-semibold text-[#0B1F3A]">
                          {inst.coursesCount} programme{inst.coursesCount > 1 ? 's' : ''}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {inst.totalEnrolled} apprenants
                        </span>
                      </div>
                      {inst.categories.length > 0 && (
                        <div className="text-xs text-slate-600 pt-1">
                          Domaines : {inst.categories.join(' · ')}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => handleSelectInstructorShowcase(inst)}
                      className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0B1F3A] text-xs font-semibold transition whitespace-nowrap shrink-0"
                    >
                      Voir ses modules
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        openTrainingModal({
                          audience: 'ENTREPRISE',
                          instructorId: inst.id,
                        })
                      }
                      className="px-4 py-2 rounded-xl bg-[#0F9D73] hover:bg-[#0c825f] text-white text-xs font-bold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                    >
                      Contacter ce formateur
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 5. PARCOURS CONNECTÉ AUX RH, ÉMARGEMENT & ATTESTATIONS */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-6 space-y-4">
          <div className="text-xs font-semibold text-[#0F9D73]">
            Suivi pédagogique &amp; conformité RH
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A] text-balance">
            Un parcours relié aux plannings, à l’émargement et aux dossiers RH
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Une session validée bloque automatiquement le créneau dans le planning du collaborateur, transmet sa convocation, enregistre sa signature numérique le jour de la formation et met à jour ses habilitations dans la GED.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            {[
              { icon: BookOpen, text: 'Plan de formation annuel budgété en FCFA' },
              { icon: QrCode, text: 'Émargement numérique & attestation QR vérifiable' },
              { icon: Award, text: 'Suivi des habilitations & alertes de recyclage' },
              { icon: GraduationCap, text: 'Portails Formateur, Apprenant & DRH connectés' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.text}
                  className="p-3.5 rounded-xl bg-white border border-slate-200 flex items-center gap-2.5 text-xs font-semibold text-[#0B1F3A]"
                >
                  <Icon className="w-4 h-4 text-[#0F9D73] shrink-0" />
                  <span>{item.text}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            {
              step: '01 · Inscription',
              desc: 'Inscription individuelle ou demande de cohorte entreprise validée par le Responsable Formation.',
            },
            {
              step: '02 · Convocation',
              desc: 'Lien de visioconférence ou adresse de salle à Dakar transmis automatiquement aux participants.',
            },
            {
              step: '03 · Émargement',
              desc: 'Feuille de présence numérique signée en direct avec horodatage infalsifiable.',
            },
            {
              step: '04 · Attestation QR',
              desc: 'Certificat nominatif PDF vérifiable par QR code et archivé dans l’espace apprenant.',
            },
          ].map((card) => (
            <div
              key={card.step}
              className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1.5"
            >
              <div className="text-xs font-mono font-bold text-[#0F9D73]">{card.step}</div>
              <p className="text-xs text-slate-700 leading-relaxed">{card.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 6. DOUBLE APPEL À L'ACTION — FORMATEURS & RESPONSABLES FORMATION */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="rounded-3xl bg-[#0B1F3A] text-white p-8 sm:p-10 grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
          <div className="space-y-3">
            <div className="text-xs font-semibold text-[#6ee7b7]">
              Pour les formateurs &amp; cabinets experts
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold leading-snug text-balance">
              Publiez vos modules vidéo, supports PDF et ateliers présentiels sur Teranex.
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Recevez les demandes d’inscription de particuliers et de directions RH, éditez vos devis et conventionnements FCFA et échangez en temps réel avec vos apprenants.
            </p>
            <div className="pt-2 flex flex-wrap gap-3">
              <Link
                to="/connexion?space=instructor&target=instructor"
                className="px-5 py-3 rounded-xl bg-[#0F9D73] hover:bg-[#0c825f] text-white text-sm font-bold inline-flex items-center gap-2 transition whitespace-nowrap shrink-0"
              >
                Accéder à l’Espace Formateur
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/connexion?space=learner&target=learner"
                className="px-4 py-3 rounded-xl border border-white/25 hover:bg-white/10 text-white text-xs font-semibold transition whitespace-nowrap shrink-0"
              >
                Espace Apprenant →
              </Link>
            </div>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/5 p-6 space-y-3">
            <div className="text-xs font-semibold text-[#F5C15C]">
              Pour les Responsables Formation &amp; DRH
            </div>
            <h3 className="text-xl font-bold">
              Pilotez votre plan annuel, vos sessions et l’émargement numérique depuis un portail dédié.
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              Centralisez les sollicitations issues de la vitrine, suivez les budgets engagés en FCFA et délivrez vos attestations QR code.
            </p>
            <div className="pt-1 flex flex-wrap gap-3">
              <Link
                to="/connexion?space=intranet&target=training"
                className="px-4 py-2.5 rounded-xl bg-white text-[#0B1F3A] hover:bg-slate-100 text-xs font-bold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
              >
                Portail Responsable Formation
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <Link
                to="/contact?offre=FORMATION"
                className="px-4 py-2.5 rounded-xl border border-white/25 hover:bg-white/10 text-white text-xs font-semibold transition whitespace-nowrap shrink-0"
              >
                Demander une démo DRH
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* MODALE DE MISE EN RELATION FORMATEUR <-> PARTICULIER / ENTREPRISE */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="training-match-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="w-full max-w-2xl max-h-[calc(100vh-1.5rem)] sm:max-h-[90vh] rounded-2xl sm:rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden flex flex-col">
            <div className="shrink-0 bg-[#0B1F3A] text-white px-5 sm:px-6 py-4 flex items-start justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="text-xs font-semibold text-[#6ee7b7]">
                  Mise en relation directe Formateur ↔ Particulier / Entreprise
                </div>
                <h2 id="training-match-modal-title" className="text-base sm:text-lg font-bold">
                  {audienceType === 'PARTICULIER'
                    ? 'Inscription individuelle & contact formateur'
                    : 'Demande de session ou devis entreprise'}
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
                      {submitSuccess.message} Votre dossier pour « {submitSuccess.courseTitle} » (
                      {submitSuccess.audienceType === 'PARTICULIER'
                        ? 'Inscription individuelle'
                        : `Cohorte ${submitSuccess.participantsCount} participants`}
                      ) sera transmis au formateur {submitSuccess.instructorName} pour chiffrage détaillé, puis validé par le Responsable de Formation avant envoi du devis final.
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
                      Retour au catalogue
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={(e) => void handleTrainingSubmit(e)} className="space-y-4">
                  {/* Sélecteur d'audience Particulier / Entreprise */}
                  {!isDiplomateModalCourse ? (
                    <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#FAF7F2] border border-slate-200">
                      <button
                        type="button"
                        onClick={() => handleSwitchAudience('PARTICULIER')}
                        className={`py-2 px-3 rounded-lg text-xs font-bold transition ${
                          audienceType === 'PARTICULIER'
                            ? 'bg-[#0F9D73] text-white shadow-xs'
                            : 'text-slate-600 hover:text-[#0B1F3A]'
                        }`}
                      >
                        Particulier / Apprenant individuel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSwitchAudience('ENTREPRISE')}
                        className={`py-2 px-3 rounded-lg text-xs font-bold transition ${
                          audienceType === 'ENTREPRISE'
                            ? 'bg-[#0B1F3A] text-white shadow-xs'
                            : 'text-slate-600 hover:text-[#0B1F3A]'
                        }`}
                      >
                        Entreprise / Institution (Groupe)
                      </button>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-amber-50/70 px-4 py-2.5 text-xs font-semibold text-amber-900">
                      Demande dédiée Diplomate performance · Réservé aux politiciens, cadres et directeurs
                    </div>
                  )}

                  {/* Choix du module/parcours */}
                  <div className="rounded-2xl border border-slate-200 bg-[#FAF7F2] p-4 space-y-3">
                    <label
                      htmlFor="training-course-select"
                      className="block text-xs font-semibold text-[#0B1F3A]"
                    >
                      Module ou parcours de formation souhaité
                    </label>
                    <select
                      id="training-course-select"
                      value={selectedCourseId || activeModalCourse?.id || 'CUSTOM'}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedCourseId(val);
                        const match = allCourses.find((c) => c.id === val);
                        if (match) {
                          setSelectedModalInstructorId(match.instructorId);
                          setRequestModality(match.modality);
                        }
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium text-[#0B1F3A]"
                    >
                      {allCourses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title} — {c.instructorName} (Sur devis)
                        </option>
                      ))}
                      <option value="CUSTOM">Parcours sur mesure (programme personnalisé)</option>
                    </select>

                    {activeModalInstructor && (
                      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 pt-1">
                        <div className="flex items-center gap-2.5">
                          <ProfileAvatar
                            src={activeModalInstructor.avatarUrl}
                            name={activeModalInstructor.name}
                            size="sm"
                            tone="emerald"
                          />
                          <span>
                            Formateur référent :{' '}
                            <strong className="text-[#0B1F3A]">
                              {activeModalInstructor.name}
                            </strong>
                          </span>
                        </div>
                        {activeModalCourse && (
                          <span className="font-bold text-[#0F9D73]">
                            Tarification : Sur devis
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {submitError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700"
                    >
                      {submitError}
                    </div>
                  )}

                  {isDiplomateModalCourse ? (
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
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0F9D73]/40"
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
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0F9D73]/40"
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
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0F9D73]/40"
                        >
                          <option value="Diplomate">Diplomate</option>
                          <option value="Cadre">Cadre</option>
                          <option value="Autorité">Autorité</option>
                          <option value="Projet politique">Projet politique</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Votre nom complet *
                        </label>
                        <input
                          type="text"
                          required
                          value={requesterName}
                          onChange={(e) => setRequesterName(e.target.value)}
                          placeholder="Ex. Cheikh Diallo"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0F9D73]/40"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Adresse e-mail *
                        </label>
                        <input
                          type="email"
                          required
                          value={requesterEmail}
                          onChange={(e) => setRequesterEmail(e.target.value)}
                          placeholder="nom@institution.sn"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0F9D73]/40"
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
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0F9D73]/40"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Modalité souhaitée *
                        </label>
                        <select
                          value={requestModality}
                          onChange={(e) => setRequestModality(e.target.value as TrainingModality)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0F9D73]/40"
                        >
                          <option value="HYBRIDE">Hybride (Visio + Présentiel)</option>
                          <option value="PRESENTIEL">Présentiel (Dakar / Sur site)</option>
                          <option value="EN_LIGNE">100% En ligne</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Date de démarrage souhaitée *
                        </label>
                        <input
                          type="date"
                          required
                          value={desiredStartDate}
                          onChange={(e) => setDesiredStartDate(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0F9D73]/40"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Votre nom complet *
                        </label>
                        <input
                          type="text"
                          required
                          value={requesterName}
                          onChange={(e) => setRequesterName(e.target.value)}
                          placeholder="Ex. Moussa Ndiaye"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0F9D73]/40"
                        />
                      </div>

                      {audienceType === 'ENTREPRISE' ? (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Entreprise / Institution *
                          </label>
                          <input
                            type="text"
                            required
                            value={organizationName}
                            onChange={(e) => setOrganizationName(e.target.value)}
                            placeholder="Ex. Banque Atlantique Sénégal"
                            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0F9D73]/40"
                          />
                        </div>
                      ) : (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Profil / Fonction actuelle
                          </label>
                          <input
                            type="text"
                            value={organizationName}
                            onChange={(e) => setOrganizationName(e.target.value)}
                            placeholder="Ex. Auditeur comptable, Étudiant, Indépendant"
                            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0F9D73]/40"
                          />
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Adresse e-mail *
                        </label>
                        <input
                          type="email"
                          required
                          value={requesterEmail}
                          onChange={(e) => setRequesterEmail(e.target.value)}
                          placeholder="moussa.ndiaye@exemple.sn"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0F9D73]/40"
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
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0F9D73]/40"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Modalité souhaitée *
                        </label>
                        <select
                          value={requestModality}
                          onChange={(e) => setRequestModality(e.target.value as TrainingModality)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0F9D73]/40"
                        >
                          <option value="EN_LIGNE">100% En ligne</option>
                          <option value="HYBRIDE">Hybride (Visio + Présentiel)</option>
                          <option value="PRESENTIEL">Présentiel (Dakar / Sur site)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {audienceType === 'PARTICULIER'
                            ? 'Nombre de places *'
                            : 'Nombre de participants *'}
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={audienceType === 'PARTICULIER' ? 5 : 500}
                          required
                          value={participantsCount}
                          onChange={(e) => setParticipantsCount(Math.max(1, Number(e.target.value) || 1))}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono tabular-nums text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0F9D73]/40"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Date de démarrage souhaitée *
                        </label>
                        <input
                          type="date"
                          required
                          value={desiredStartDate}
                          onChange={(e) => setDesiredStartDate(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0F9D73]/40"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Ville / Lieu *
                        </label>
                        <input
                          type="text"
                          required
                          value={locationOrCity}
                          onChange={(e) => setLocationOrCity(e.target.value)}
                          placeholder="Dakar Plateau, Diamniadio ou En ligne"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0F9D73]/40"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Objectifs pédagogiques ou disponibilités horaires
                    </label>
                    <textarea
                      rows={3}
                      value={objectives}
                      onChange={(e) => setObjectives(e.target.value)}
                      placeholder="Ex. Préparation à l'audit interne T1 2027, besoin de sessions le samedi ou en intra-entreprise..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#0F9D73]/40"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition"
                    >
                      Annuler
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-5 py-2.5 rounded-xl bg-[#0F9D73] hover:bg-[#0c825f] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-2 transition"
                    >
                      {submitting
                        ? 'Transmission en cours...'
                        : isDiplomateModalCourse
                          ? 'Envoyer la demande de prestation'
                          : audienceType === 'PARTICULIER'
                            ? 'Envoyer mon inscription au formateur'
                            : 'Transmettre la demande de cohorte'}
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
          aria-labelledby="track-training-quote-modal-title"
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
                <h2 id="track-training-quote-modal-title" className="text-base sm:text-lg font-bold">
                  Consulter l’avancement de mon devis formation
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
                    placeholder="contact@entreprise.sn"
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

/* =========================================================================
   5. PAGE POURQUOI TERANEX / SÉCURITÉ
   ========================================================================= */
export const SecuritePage: React.FC = () => {
  const pillars = [
    {
      icon: Lock,
      title: 'Cloisonnement strict par organisation',
      desc: 'Chaque entreprise ou institution évolue dans son espace isolé : utilisateurs, workflows, documents GED et comptabilité ne se mélangent jamais.',
    },
    {
      icon: ShieldCheck,
      title: 'Chiffrement & Double authentification',
      desc: 'Flux chiffrés HTTPS/TLS, mots de passe sécurisés, contrôle d’accès par rôle (RBAC) et validation 2FA sur les espaces sensibles.',
    },
    {
      icon: FileText,
      title: 'Journal d’audit complet',
      desc: 'Chaque connexion, visa hiérarchique, modification budgétaire ou délivrance d’attestation est consigné avec auteur et horodatage.',
    },
    {
      icon: Scale,
      title: 'Conformité Loi n° 2008-12 & CDP',
      desc: 'Architecture documentée pour faciliter vos démarches auprès de la Commission de Protection des Données Personnelles du Sénégal.',
    },
    {
      icon: Server,
      title: 'Hébergement mutualisé, dédié ou souverain',
      desc: 'Choisissez le niveau d’isolement adapté à votre charte informatique, jusqu’au déploiement sur infrastructure nationale souveraine.',
    },
    {
      icon: Network,
      title: 'Réversibilité totale des données',
      desc: 'À tout moment, exportez l’ensemble de vos documents, registres d’audit et référentiels sans dépendance technique captive.',
    },
  ];

  return (
    <div className="space-y-16 pb-20">
      <section className="bg-[#071426] text-white py-16 lg:py-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 text-center space-y-4">
          <div className="text-xs font-mono font-bold uppercase tracking-widest text-[#D9A441]">
            Sécurité · Souveraineté · Conformité
          </div>
          <h1 className="font-display text-3xl sm:text-5xl font-bold">
            Pensé pour l’exigence des DSI, banques et institutions publiques
          </h1>
          <p className="text-slate-300 text-base max-w-2xl mx-auto">
            Teranex associe une expérience fluide sur mobile à des garanties techniques adaptées au cadre réglementaire sénégalais et ouest-africain.
          </p>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {pillars.map((p) => {
          const Icon = p.icon;
          return (
            <div key={p.title} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-[#0B1F3A] text-[#D9A441] flex items-center justify-center">
                <Icon className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-[#0B1F3A]">{p.title}</h3>
              <p className="text-sm text-slate-600 leading-relaxed">{p.desc}</p>
            </div>
          );
        })}
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A]">
          Teranex face aux suites généralistes internationales
        </h2>
        <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#0B1F3A] text-white text-xs uppercase tracking-wider">
                <th className="py-3.5 px-5">Critère</th>
                <th className="py-3.5 px-5 text-[#D9A441]">Teranex</th>
                <th className="py-3.5 px-5 text-slate-300">Outils généralistes étrangers</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {SECURITY_COMPARISON.map((row) => (
                <tr key={row.criterion}>
                  <td className="py-4 px-5 font-bold text-[#0B1F3A]">{row.criterion}</td>
                  <td className="py-4 px-5 text-[#0F9D73] font-semibold">{row.teranex}</td>
                  <td className="py-4 px-5 text-slate-500">{row.international}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

/* =========================================================================
   6. PAGE OFFRES ET TARIFS
   ========================================================================= */
export const TarifsPage: React.FC = () => {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="space-y-16 pb-20">
      <section className="bg-[#0B1F3A] text-white py-16">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center space-y-3">
          <div className="text-xs font-mono font-bold uppercase tracking-widest text-[#D9A441]">
            Tarification transparente en FCFA
          </div>
          <h1 className="font-display text-3xl sm:text-5xl font-bold">
            Des formules adaptées à la taille de votre organisation
          </h1>
          <p className="text-slate-300 text-base">
            Démarrez avec un socle Standard clair et évoluez à votre rythme vers le sur-mesure et l’hébergement souverain.
          </p>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
        {PRICING_TIERS.map((tier) => (
          <div
            key={tier.id}
            className={`rounded-3xl bg-white p-7 flex flex-col justify-between border ${
              tier.recommended
                ? 'border-slate-200 shadow-xl'
                : 'border-slate-200 shadow-xs'
            }`}
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-2xl font-bold text-[#0B1F3A]">{tier.name}</h2>
                {tier.recommended && (
                  <span className="px-2.5 py-1 rounded-lg bg-[#D68910] text-white text-[11px] font-bold">
                    Recommandée
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">{tier.audience}</p>
              <div className="pt-2 pb-4 border-b border-slate-100">
                <div className="text-2xl font-extrabold font-mono text-[#0B1F3A]">{tier.price}</div>
                <div className="text-xs text-slate-500 mt-0.5">{tier.unit}</div>
              </div>
              <ul className="space-y-2.5">
                {tier.features.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-xs text-slate-700 leading-relaxed">
                    <Check className="w-4 h-4 shrink-0 mt-0.5" style={{ color: tier.accent }} />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-6 space-y-2">
              <Link
                to="/contact"
                className="w-full py-3 rounded-xl text-center text-sm font-bold text-white block transition hover:opacity-90"
                style={{ backgroundColor: tier.accent }}
              >
                {tier.ctaLabel}
              </Link>
              <div className="text-[11px] text-center text-slate-500">
                Frais de mise en service établis sur devis.
              </div>
            </div>
          </div>
        ))}
      </section>

      {/* FAQ Accordéon */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 space-y-5">
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A]">
          Questions fréquentes
        </h2>
        <div className="space-y-3">
          {PRICING_FAQ.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q} className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 font-bold text-sm text-[#0B1F3A]"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 transition-transform ${
                      isOpen ? 'rotate-180 text-[#D68910]' : 'text-slate-400'
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-6 pb-5 text-sm text-slate-600 leading-relaxed border-t border-slate-100 pt-3">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};

/* =========================================================================
   7. PAGE À PROPOS — ÉDITORIAL & CITATIONS EN FRAUNCES
   ========================================================================= */
export const AProposPage: React.FC = () => {
  return (
    <div className="space-y-16 pb-20">
      <section className="bg-[#0B1F3A] text-white py-16 lg:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-5">
            <div className="text-xs font-mono font-semibold uppercase tracking-widest text-[#D9A441]">
              À propos · Teranga Prestige Digital
            </div>
            <h1 className="font-serif text-3xl sm:text-5xl lg:text-[3.35rem] font-semibold leading-[1.1] tracking-tight text-balance">
              Excellence · Élégance · Résultats, portés par la teranga
            </h1>
            <p className="text-slate-200 text-base sm:text-[17px] leading-[1.6]">
              Né de l’expérience terrain de Teranga Prestige en conseil, ingénierie événementielle et formation professionnelle au Sénégal, Teranex traduit la culture d’hospitalité et d’exigence en un outil numérique fiable au service des organisations africaines.
            </p>
          </div>
          <div className="lg:col-span-6">
            <VitrinePhotoFrame
              src={VITRINE_IMAGES.heroTeam}
              alt="Équipe dirigeante et consultants Teranga Prestige à Dakar"
              className="rounded-3xl aspect-[16/10] shadow-2xl border border-white/15"
            />
          </div>
        </div>
      </section>

      <section className="max-w-5xl mx-auto px-4 sm:px-6">
        <figure className="rounded-3xl border border-slate-200 bg-white px-6 py-8 sm:px-12 sm:py-10 space-y-4 shadow-xs text-center">
          <blockquote className="font-serif italic text-xl sm:text-2xl lg:text-[1.65rem] text-[#0B1F3A] leading-[1.6] text-balance">
            « La souveraineté numérique d’une organisation commence par la sérénité de ses équipes : quand chaque visa, chaque note officielle et chaque attestation circulent avec justesse, la technologie s’efface devant la confiance. »
          </blockquote>
          <figcaption className="text-xs sm:text-sm font-semibold uppercase tracking-widest text-[#D68910]">
            Direction Teranga Prestige Digital · Dakar
          </figcaption>
        </figure>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 md:grid-cols-3 gap-6">
        {[
          {
            title: 'Excellence opérationnelle',
            desc: 'Des circuits clairs où chaque validation, présence ou dépense laisse une trace fiable et immédiatement exploitable.',
          },
          {
            title: 'Élégance d’usage',
            desc: 'Des interfaces claires, chaleureuses et sans friction pour donner envie aux équipes terrain comme aux directions de les adopter.',
          },
          {
            title: 'Résultats mesurables',
            desc: 'Délais de signature divisés, zéro perte de note interne, budget événementiel tenu et habilitations à jour.',
          },
        ].map((v) => (
          <div key={v.title} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-2.5">
            <h3 className="font-display text-lg font-bold text-[#0B1F3A]">{v.title}</h3>
            <p className="text-base text-slate-600 leading-[1.6]">{v.desc}</p>
          </div>
        ))}
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 rounded-3xl bg-white border border-slate-200 p-8 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-4">
          <div className="text-xs font-mono font-semibold uppercase tracking-widest text-[#0F9D73]">
            Accompagnement au changement
          </div>
          <h2 className="font-serif text-2xl sm:text-4xl font-semibold text-[#0B1F3A] leading-[1.15] text-balance">
            Un logiciel ne suffit pas sans l’humain qui l’ancre dans les usages
          </h2>
          <p className="text-base sm:text-[17px] text-slate-600 leading-[1.6]">
            Avec les équipes de Teranga Prestige, chaque déploiement inclut la revue de vos procédures existantes, le paramétrage fidèle de vos organigrammes, des ateliers pratiques à Dakar ou en visioconférence et un suivi trimestriel auprès de vos managers.
          </p>
          <Link
            to="/contact"
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#13325c]"
          >
            Rencontrer notre équipe à Dakar
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
        <div className="lg:col-span-5">
          <VitrinePhotoFrame
            src={VITRINE_IMAGES.trainingWorkshop}
            alt="Session d'accompagnement au changement avec les collaborateurs"
            className="rounded-2xl aspect-[4/3]"
          />
        </div>
      </section>
    </div>
  );
};

/* =========================================================================
   8. PAGE CONTACT / DEMANDER UNE DÉMO (DIRECTEMENT CONNECTÉE AU DASHBOARD)
   ========================================================================= */
export const ContactDemoPage: React.FC<{ defaultMode?: 'demo' | 'contact' }> = ({
  defaultMode = 'demo',
}) => {
  const [searchParams] = useSearchParams();
  const initialOfferParam = searchParams.get('offre');
  const isContactMode = defaultMode === 'contact' && !initialOfferParam;
  const initialOffer: PublicDemoOfferChoice =
    initialOfferParam === 'BUREAU_NUMERIQUE' ||
    initialOfferParam === 'EVENEMENTIEL' ||
    initialOfferParam === 'FORMATION'
      ? initialOfferParam
      : 'SUITE_COMPLETE';

  const [fullName, setFullName] = useState('');
  const [organization, setOrganization] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [offer, setOffer] = useState<PublicDemoOfferChoice>(initialOffer);
  const [organizationSize, setOrganizationSize] = useState('51 - 200 collaborateurs');
  const [message, setMessage] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  useEffect(() => {
    setOffer(initialOffer);
  }, [initialOffer]);

  useEffect(() => {
    setSubmittedRef(null);
    setError('');
  }, [defaultMode]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/public/demo-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          organization,
          roleTitle,
          email,
          phone,
          offer,
          organizationSize,
          message,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        request?: { reference: string };
      };
      if (!res.ok) {
        setError(data.error || 'Veuillez vérifier les champs renseignés.');
        return;
      }
      setSubmittedRef(data.request?.reference || 'DEMO-TRX-2026');
    } catch {
      setError('Connexion temporairement indisponible. Merci de réessayer.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
      <div className="lg:col-span-5 space-y-6">
        <div className="text-xs font-mono font-bold uppercase tracking-widest text-[#D68910]">
          {isContactMode
            ? 'Contactez nous · Dakar & Afrique francophone'
            : 'Demande de démonstration personnalisée'}
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#0B1F3A] leading-tight text-balance">
          {isContactMode
            ? 'Échangez directement avec l’équipe Teranex'
            : 'Échangeons sur les besoins concrets de votre organisation'}
        </h1>
        <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
          {isContactMode
            ? 'Une question commerciale, un projet institutionnel ou un besoin d’accompagnement sur mesure ? Notre équipe basée à Dakar Plateau vous répond sous 24 heures ouvrées.'
            : 'Dès validation de ce formulaire, votre demande est transmise directement au tableau de bord Direction et CRM de notre plateforme pour planifier un créneau sous 24 heures ouvrées.'}
        </p>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3 text-sm">
          <div className="font-bold text-[#0B1F3A]">Siège &amp; Conseil — Dakar Plateau</div>
          <div className="text-slate-600">contact@teranex.sn · +221 33 821 44 00</div>
          <div className="text-xs text-[#0F9D73] font-semibold">
            {isContactMode
              ? 'Accueil du lundi au vendredi de 8h30 à 18h00 (GMT) ou sur rendez-vous.'
              : 'Démonstrations sur site à Dakar ou en visioconférence sur toute l’Afrique francophone.'}
          </div>
          <div className="pt-2 border-t border-slate-100">
            <Link
              to={isContactMode ? '/demander-une-demo' : '/contact'}
              className="text-xs font-bold text-[#D68910] hover:underline inline-flex items-center gap-1"
            >
              {isContactMode
                ? 'Plutôt planifier une démonstration en direct →'
                : 'Accéder aux informations de contact direct →'}
            </Link>
          </div>
        </div>
      </div>

      <div className="lg:col-span-7">
        {submittedRef ? (
          <div className="rounded-3xl border border-slate-200 bg-white p-8 sm:p-10 shadow-xl space-y-5">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-[#0F9D73] flex items-center justify-center">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <div className="text-xs font-mono font-bold text-[#0F9D73]">
                DOSSIER {submittedRef} ENREGISTRÉ
              </div>
              <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">
                Merci {fullName}, {isContactMode ? 'votre message est bien reçu' : 'votre demande de démo est bien reçue'}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Les équipes Direction &amp; Conseil de Teranex à Dakar ont été notifiées dans la plateforme. Un consultant vous contactera très rapidement sur <strong>{email}</strong> ou au <strong>{phone}</strong>.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                to="/connexion"
                className="px-5 py-3 rounded-xl bg-[#0B1F3A] text-white text-xs font-bold inline-flex items-center gap-2"
              >
                Explorer la plateforme en attendant
                <ArrowRight className="w-4 h-4" />
              </Link>
              <button
                type="button"
                onClick={() => {
                  setSubmittedRef(null);
                  setMessage('');
                }}
                className="px-5 py-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
              >
                {isContactMode ? 'Envoyer un autre message' : 'Envoyer une autre demande'}
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xl space-y-4"
          >
            <h2 className="text-xl font-bold text-[#0B1F3A]">
              {isContactMode ? 'Envoyer un message à notre équipe' : 'Planifier votre démonstration'}
            </h2>

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nom complet *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ex. Aminata Diallo"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#D68910]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Entreprise / Institution *
                </label>
                <input
                  type="text"
                  required
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  placeholder="Ex. Banque Régionale UEMOA"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#D68910]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Fonction
                </label>
                <input
                  type="text"
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  placeholder="DG, DRH, DSI, Secrétaire Général..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#D68910]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Taille de l’effectif
                </label>
                <select
                  aria-label="Taille de l'effectif"
                  value={organizationSize}
                  onChange={(e) => setOrganizationSize(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:border-[#D68910]"
                >
                  <option value="10 - 50 collaborateurs">10 - 50 collaborateurs</option>
                  <option value="51 - 200 collaborateurs">51 - 200 collaborateurs</option>
                  <option value="201 - 500 collaborateurs">201 - 500 collaborateurs</option>
                  <option value="Plus de 500 collaborateurs">Plus de 500 collaborateurs</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  E-mail professionnel *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="prenom.nom@organisation.sn"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#D68910]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Téléphone / WhatsApp *
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+221 77 000 00 00"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#D68910]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Solution prioritaire
              </label>
              <select
                aria-label="Solution prioritaire"
                value={offer}
                onChange={(e) => setOffer(e.target.value as PublicDemoOfferChoice)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:border-[#D68910]"
              >
                <option value="SUITE_COMPLETE">Suite complète Teranex (3 pôles)</option>
                <option value="BUREAU_NUMERIQUE">Bureau Numérique (Intranet, RH, GED)</option>
                <option value="EVENEMENTIEL">Pilotage Événementiel</option>
                <option value="FORMATION">Formation en ligne &amp; Attestations QR</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Contexte ou objectifs prioritaires
              </label>
              <textarea
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Ex. Dématérialiser les demandes de congés et notes de service pour 180 agents..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#D68910]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 rounded-xl bg-[#D68910] hover:bg-[#b8750b] disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition"
            >
              <Send className="w-4 h-4" />
              {submitting
                ? 'Transmission en cours...'
                : isContactMode
                ? 'Envoyer mon message'
                : 'Envoyer ma demande de démonstration'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
