import logoTeranexImg from '../assets/images/logo_company_teranex_1795100810852.jpg';
import heroTeamImg from '../assets/images/vitrine_hero_dakar_team_1795378817366.jpg';
import dakarSkylineImg from '../assets/images/vitrine_dakar_skyline_1795378816770.jpg';
import conferenceSummitImg from '../assets/images/vitrine_conference_summit_1795378816334.jpg';
import trainingWorkshopImg from '../assets/images/vitrine_training_workshop_1795378817226.jpg';
import executiveOfficeImg from '../assets/images/vitrine_executive_office_1795378817117.jpg';

export const VITRINE_IMAGES = {
  logoTeranex: logoTeranexImg,
  heroTeam: heroTeamImg,
  dakarSkyline: dakarSkylineImg,
  conferenceSummit: conferenceSummitImg,
  trainingWorkshop: trainingWorkshopImg,
  executiveOffice: executiveOfficeImg,
};

export interface OfferSummary {
  id: 'bureau' | 'evenementiel' | 'formation';
  slug: string;
  tag: string;
  title: string;
  subtitle: string;
  summary: string;
  image: string;
  imageAlt: string;
  accentHex: string;
  badgeBgClass: string;
  highlights: string[];
  portalTarget: { space: string; target: string; label: string };
}

export const OFFERS_DATA: OfferSummary[] = [
  {
    id: 'bureau',
    slug: '/bureau-numerique',
    tag: 'Offre 01 · Bureau Numérique',
    title: 'Votre siège social numérique, configuré à vos couleurs',
    subtitle: 'RH, congés sénégalais, plannings, notes de service, GED et circuits de validation.',
    summary:
      'Centralisez les demandes hiérarchiques, les notes de direction avec accusé de lecture et les dossiers collaborateurs dans un espace clos, personnalisé sans code à votre charte.',
    image: executiveOfficeImg,
    imageAlt: 'Direction et équipes collaborant dans le Bureau Numérique Teranex à Dakar',
    accentHex: '#0B1F3A',
    badgeBgClass: 'bg-[#0B1F3A] text-white',
    highlights: [
      'Calendrier légal sénégalais préchargé (Tabaski, Korité, 4 Avril, Magal)',
      'Notes de service avec suivi nominatif des accusés de lecture',
      'Circuits hiérarchiques multi-niveaux : Agent → Manager → DRH → DG',
    ],
    portalTarget: { space: 'intranet', target: 'dashboard', label: 'Ouvrir l’Intranet Direction' },
  },
  {
    id: 'evenementiel',
    slug: '/evenementiel',
    tag: 'Offre 02 · Événementiel',
    title: 'Pilotez séminaires, cérémonies et voyages officiels avec rigueur',
    subtitle: 'De l’invitation protocolaire à l’émargement QR code et au bilan budgétaire.',
    summary:
      'Orchestrez la logistique, les prestataires traiteurs ou audiovisuels, le rétroplanning des équipes et l’accueil des invités VIP depuis un poste de commandement unique.',
    image: conferenceSummitImg,
    imageAlt: 'Conférence officielle et organisation événementielle pilotée sur Teranex',
    accentHex: '#D68910',
    badgeBgClass: 'bg-[#D68910] text-white',
    highlights: [
      'Check-in rapide par QR code et gestion des tables VIP / protocolaires',
      'Appels à devis, commandes et facturation directe avec vos prestataires',
      'Rétroplanning par équipe et contrôle budgétaire prévu / engagé / soldé',
    ],
    portalTarget: {
      space: 'intranet',
      target: 'events',
      label: 'Ouvrir le Portail Organisateur',
    },
  },
  {
    id: 'formation',
    slug: '/formation',
    tag: 'Offre 03 · Formation en ligne',
    title: 'Planifiez, émergez et certifiez les compétences de vos équipes',
    subtitle: 'Catalogue interne, plan annuel, émargement numérique et attestations QR code.',
    summary:
      'Reliez le plan de formation annuel aux réalités du terrain : convocation des apprenants, feuille de présence numérique, renouvellement des habilitations et suivi des formateurs.',
    image: trainingWorkshopImg,
    imageAlt: 'Session de formation professionnelle et atelier pratique certifié',
    accentHex: '#0F9D73',
    badgeBgClass: 'bg-[#0F9D73] text-white',
    highlights: [
      'Émargement numérique en salle ou à distance avec horodatage infalsifiable',
      'Génération immédiate d’attestations officielles vérifiables par QR code',
      'Alertes automatiques sur les habilitations réglementaires à renouveler',
    ],
    portalTarget: {
      space: 'intranet',
      target: 'training',
      label: 'Ouvrir le Portail Formation',
    },
  },
];

export const KEY_TARGETS = [
  'Directions Générales & Secrétariats Généraux',
  'Banques, Assurances & Institutions Financières UEMOA',
  'Ministères, Agences Publiques & Collectivités',
  'Hôtels de Prestige, Groupes Industriels & PME en croissance',
];

export const PROBLEM_VS_SOLUTION = [
  {
    before: 'Notes de service perdues dans des groupes WhatsApp non archivés',
    after: 'Annonces officielles tracées avec accusés de lecture nominatifs et relances automatiques',
    domain: 'Communication interne',
  },
  {
    before: 'Demandes de congés papier qui circulent de bureau en bureau pendant 10 jours',
    after: 'Validation hiérarchique en 2 clics avec calcul automatique du solde et jours fériés du Sénégal',
    domain: 'Ressources Humaines',
  },
  {
    before: 'Tableurs multiples et devis dispersés pour organiser un séminaire ou forum',
    after: 'Portail événementiel unifié : invités, QR badges, prestataires et budget consolidé en FCFA',
    domain: 'Événementiel',
  },
  {
    before: 'Feuilles de présence papier scannées et habilitations expirées découvertes trop tard',
    after: 'Émargement numérique, attestations QR vérifiables et alertes de renouvellement à J-60',
    domain: 'Formation & Conformité',
  },
];

export const BENTO_CAPABILITIES = [
  {
    title: 'Multi-organisations natif',
    detail: 'Basculez entre filiales, directions ou établissements depuis une identité unique cloisonnée.',
    metric: '100% cloisonné',
    accent: '#0B1F3A',
  },
  {
    title: 'Notifications multicanales',
    detail: 'Alertes in-app, courrier électronique et notifications web dès qu’un dossier exige votre signature.',
    metric: 'Push · E-mail',
    accent: '#D68910',
  },
  {
    title: 'Comptabilité & Budget FCFA',
    detail: 'Suivi natif en Francs CFA des engagements, factures prestataires et coûts pédagogiques.',
    metric: 'Zone UEMOA',
    accent: '#0F9D73',
  },
  {
    title: 'Mobile-first sur 3G/4G',
    detail: 'Interface légère conçue dès 360 px pour les équipes sur le terrain, en mission ou en déplacement.',
    metric: '< 450 ms',
    accent: '#F26B4E',
  },
  {
    title: 'Coffre-fort documentaire (GED)',
    detail: 'Statuts, contrats, PV, convocations et ordres de mission classés et horodatés.',
    metric: 'Audit complet',
    accent: '#0B1F3A',
  },
  {
    title: 'Personnalisation sans code',
    detail: 'Importez votre logo, ajustez votre couleur d’accent et renommez votre portail en moins de 2 minutes.',
    metric: 'Marque propre',
    accent: '#D68910',
  },
];

export interface DeploymentStepItem {
  step: string;
  timeframe: string;
  title: string;
  detail: string;
  deliverable: string;
  accent: string;
  checklist: string[];
}

export const DEPLOYMENT_STEPS: DeploymentStepItem[] = [
  {
    step: '01',
    timeframe: 'Sous 48 heures',
    title: 'Cadrage avec Teranga Prestige',
    detail:
      'Cartographie de vos directions, circuits de signature hiérarchiques et règles RH / congés.',
    deliverable: 'Matrice des visas & pôles',
    accent: '#F26B4E',
    checklist: [
      'Audit des circuits Agent → Manager → DRH → DG',
      'Paramétrage du calendrier légal sénégalais (Tabaski, Korité, 4 Avril)',
      'Cloisonnement multi-directions et définition des rôles',
    ],
  },
  {
    step: '02',
    timeframe: 'Jour 3 · Sans code',
    title: 'Configuration à votre marque',
    detail:
      'Mise en place de votre logo, vos couleurs institutionnelles, votre annuaire et vos barèmes.',
    deliverable: 'Espace privé à votre charte',
    accent: '#D68910',
    checklist: [
      'Intégration de votre blason ou logo institutionnel sans déformation',
      'Import sécurisé de l’annuaire collaborateurs et des soldes de congés',
      'Activation des modèles de notes de service, devis FCFA et attestations QR',
    ],
  },
  {
    step: '03',
    timeframe: 'Jour 5 · Sur site ou en ligne',
    title: 'Prise en main guidée à Dakar',
    detail:
      'Ateliers pratiques par profil (Direction, Managers, RH, Formateurs, Organisateurs).',
    deliverable: 'Équipes opérationnelles',
    accent: '#0F9D73',
    checklist: [
      'Sessions courtes de 45 min adaptées à chaque métier sans jargon technique',
      'Tests en conditions réelles sur mobile 3G/4G dès 360 px et poste bureau',
      'Remise des guides d’usage synthétiques pour les nouveaux arrivants',
    ],
  },
  {
    step: '04',
    timeframe: 'Suivi continu · SLA 99,9 %',
    title: 'Ouverture & accompagnement',
    detail:
      'Support prioritaire à Dakar, bilans trimestriels d’usage et déploiement progressif de nouveaux pôles.',
    deliverable: 'Pilotage & réversibilité totale',
    accent: '#38BDF8',
    checklist: [
      'Assistance prioritaire directe avec vos référents Teranga Prestige',
      'Revue trimestrielle des délais de validation et taux de participation',
      'Exports comptables, RH et GED ouverts et récupérables à tout instant',
    ],
  },
];

export const EVENT_TIMELINE_STEPS = [
  { num: '01', title: 'Cadrage & création', desc: 'Lieu, capacité, budget plafond et équipe pilote.' },
  { num: '02', title: 'Invitations ciblées', desc: 'Listes VIP, partenaires institutionnels et presse.' },
  { num: '03', title: 'Inscriptions en ligne', desc: 'Confirmation de présence et attribution des tables.' },
  { num: '04', title: 'Programme & conducteurs', desc: 'Séquences minutées par salle et intervenant.' },
  { num: '05', title: 'Salles & prestataires', desc: 'Appels à devis traiteur, son, scène et protocole.' },
  { num: '06', title: 'Tâches & rétroplanning', desc: 'Jalons assignés avec suivi d’achèvement en direct.' },
  { num: '07', title: 'Rappels J-7 et J-1', desc: 'Convocations, plans d’accès et badges envoyés.' },
  { num: '08', title: 'Check-in QR code', desc: 'Accueil fluide sans file d’attente à l’entrée.' },
  { num: '09', title: 'Suivi budgétaire', desc: 'Engagements, factures fournisseurs et règlements FCFA.' },
  { num: '10', title: 'Bilan de direction', desc: 'Taux de présence réel et rapport consolidé exportable.' },
];

export const PRICING_TIERS = [
  {
    id: 'standard',
    name: 'Standard',
    audience: 'PME, cabinets et hôtels en structuration',
    price: 'À partir de 3 000 FCFA',
    unit: 'par utilisateur / mois',
    accent: '#0B1F3A',
    recommended: false,
    ctaLabel: 'Demander une démo Standard',
    features: [
      'Bureau Numérique complet (RH, congés Sénégal, GED, notes de service)',
      'Circuits de validation hiérarchiques jusqu’à 3 niveaux',
      'Tableau de bord de direction & exports CSV',
      'Hébergement mutualisé sécurisé & sauvegardes quotidiennes',
      'Personnalisation logo & couleur principale',
    ],
  },
  {
    id: 'premium',
    name: 'Premium',
    audience: 'Groupes, banques, assurances & réseaux multi-sites',
    price: 'Sur devis personnalisé',
    unit: 'Suite unifiée 3 modules',
    accent: '#D68910',
    recommended: true,
    ctaLabel: 'Planifier un chiffrage Premium',
    features: [
      'Tout Standard + modules Événementiel & Formation en ligne complets',
      'Portails dédiés Formateurs, Apprenants & Prestataires externes',
      'Messagerie temps réel sécurisée & émargement QR code',
      'Double authentification (2FA) & journal d’audit détaillé',
      'Engagement de disponibilité SLA 99,9 % & support prioritaire Dakar',
    ],
  },
  {
    id: 'institutionnelle',
    name: 'Institutionnelle',
    audience: 'Ministères, agences d’État & grands établissements publics',
    price: 'Sur devis institutionnel',
    unit: 'Déploiement souverain',
    accent: '#0F9D73',
    recommended: false,
    ctaLabel: 'Contacter le pôle Institutions',
    features: [
      'Instance dédiée ou déploiement sur infrastructure souveraine nationale',
      'Conformité approfondie Loi sénégalaise n° 2008-12 & dossier CDP',
      'Cloisonnement multi-directions et workflows DAGE / Secrétariat Général',
      'Accompagnement au changement sur site avec Teranga Prestige',
      'Réversibilité contractuelle garantie à tout moment (exports ouverts)',
    ],
  },
];

export const PRICING_FAQ = [
  {
    q: 'Y a-t-il des frais de mise en service ?',
    a: 'Oui, des frais de mise en service sont établis sur devis selon la taille de votre organisation, le nombre de circuits de validation à modéliser, la reprise de votre annuaire et les sessions de formation sur site.',
  },
  {
    q: 'Pouvons-nous démarrer uniquement avec le Bureau Numérique avant d’activer la Formation ou l’Événementiel ?',
    a: 'Tout à fait. Chaque organisation peut activer la suite par paliers et ajouter les modules Événementiel ou Formation en ligne ultérieurement sans migration de comptes.',
  },
  {
    q: 'Comment sont gérés les jours fériés et règles de congés du Sénégal ?',
    a: 'Le calendrier légal sénégalais est préchargé et actualisé (Tabaski, Korité, Tamkharit, Magal de Touba, 4 Avril, 1er Mai, etc.). Les décomptes excluent automatiquement ces jours selon votre régime interne.',
  },
  {
    q: 'Nos données restent-elles accessibles si nous décidons d’exporter nos archives ?',
    a: 'Teranex garantit une réversibilité complète : vos documents GED, historiques d’émargement, journaux d’audit et référentiels restent exportables en formats standards (CSV, PDF, archives structurées).',
  },
];

export const SECURITY_COMPARISON = [
  {
    criterion: 'Adaptation juridique & calendaire (Sénégal / UEMOA)',
    teranex: 'Calendrier fériés local, gestion FCFA, circuits DAGE / Direction adaptés',
    international: 'Modèles génériques pensés pour l’Europe ou l’Amérique du Nord',
  },
  {
    criterion: 'Conformité Loi n° 2008-12 & CDP',
    teranex: 'Journal d’audit immuable, cloisonnement strict par organisation et documentation CDP',
    international: 'Règles standardisées loin des attentes des autorités sénégalaises',
  },
  {
    criterion: 'Coût total & facturation en FCFA',
    teranex: 'Tarification transparente à partir de 3 000 FCFA / mois, sans surprise de change',
    international: 'Licences cumulées en USD/EUR par module (RH + LMS + Événementiel)',
  },
  {
    criterion: 'Accompagnement humain sur place',
    teranex: 'Équipes basées à Dakar (Teranga Prestige) pour le cadrage et la conduite du changement',
    international: 'Support par tickets distants, souvent sans contexte local',
  },
];
