import React, { useEffect, useState } from 'react';
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';
import {
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  FileCheck2,
  GraduationCap,
  Lock,
  Palette,
  Send,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { PublicShowcaseOverviewPayload } from '../types';
import { DEPLOYMENT_STEPS, VITRINE_IMAGES } from './vitrineData';

/**
 * Hero 3D Parallax Interactive Mockup Stack built strictly with authentic HTML/CSS/SVG platform telemetry.
 */
export const HeroMockupComposition: React.FC<{
  liveData: PublicShowcaseOverviewPayload | null;
}> = ({ liveData }) => {
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const rotateY = useSpring(useTransform(mouseX, [-300, 300], [-6, 6]), {
    stiffness: 180,
    damping: 22,
  });
  const rotateX = useSpring(useTransform(mouseY, [-240, 240], [5, -5]), {
    stiffness: 180,
    damping: 22,
  });

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    mouseX.set(e.clientX - rect.left - rect.width / 2);
    mouseY.set(e.clientY - rect.top - rect.height / 2);
  }

  function handleMouseLeave() {
    mouseX.set(0);
    mouseY.set(0);
  }

  const orgCount = liveData?.stats.activeOrganizationsCount ?? 6;
  const courseCount = liveData?.stats.publishedCoursesCount ?? 6;
  const eventCount = liveData?.stats.activeEventsCount ?? 4;
  const firstCourse = liveData?.featuredCourses[0];
  const firstEvent = liveData?.featuredEvents[0];

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="relative w-full max-w-[600px] mx-auto select-none perspective-[1200px]"
    >
      <motion.div
        style={{ rotateX, rotateY, transformStyle: 'preserve-3d' }}
        className="relative space-y-3"
      >
        {/* Main Executive Dashboard Card */}
        <div className="rounded-2xl border border-white/15 bg-[#0B1F3A]/95 backdrop-blur-md p-4 sm:p-5 shadow-2xl text-white">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-white p-0.5 shrink-0 flex items-center justify-center overflow-hidden">
                <img
                  src={VITRINE_IMAGES.logoTeranex}
                  alt="Teranex"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">Cockpit Direction · Dakar</div>
                <div className="text-[10px] text-slate-300 font-mono">
                  {orgCount} entités actives · Temps réel
                </div>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded bg-[#0F9D73]/25 text-[#6ee7b7] font-mono text-[10px] font-semibold">
              Loi 2008-12 OK
            </span>
          </div>

          {/* 3 Modules Live Strip */}
          <div className="grid grid-cols-3 gap-2.5 mt-3.5">
            <div className="rounded-xl bg-white/5 border border-white/10 p-2.5">
              <div className="text-[10px] text-slate-300">À traiter</div>
              <div className="text-lg font-bold font-mono tabular-nums mt-0.5">4 dossiers</div>
              <div className="text-[10px] text-[#D9A441] mt-0.5">2 congés · 2 visas</div>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/10 p-2.5">
              <div className="text-[10px] text-slate-300">Événements</div>
              <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
                {eventCount} actifs
              </div>
              <div className="text-[10px] text-amber-300 truncate mt-0.5">
                {firstEvent ? firstEvent.venue : 'Diamniadio CICAD'}
              </div>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/10 p-2.5">
              <div className="text-[10px] text-slate-300">Formations</div>
              <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
                {courseCount} cours
              </div>
              <div className="text-[10px] text-emerald-300 mt-0.5">Émargement QR</div>
            </div>
          </div>

          {/* Inbox & Schedule Split inside Mockup */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3.5">
            <div className="rounded-xl bg-[#071426]/80 border border-white/10 p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-200">
                <span>Boîte « À traiter »</span>
                <span className="font-mono text-[10px] text-[#D9A441]">Priorité haute</span>
              </div>
              <div className="p-2 rounded-lg bg-white/5 flex items-center justify-between gap-2 text-[11px]">
                <div className="min-w-0">
                  <div className="font-medium truncate">Demande congé · A. Diagne</div>
                  <div className="text-[10px] text-slate-400">5 jours ouvrés · Après Korité</div>
                </div>
                <span className="px-2 py-0.5 rounded bg-[#0F9D73] text-white text-[10px] font-semibold shrink-0">
                  Viser
                </span>
              </div>
              <div className="p-2 rounded-lg bg-white/5 flex items-center justify-between gap-2 text-[11px]">
                <div className="min-w-0">
                  <div className="font-medium truncate">Note Direction #2026-14</div>
                  <div className="text-[10px] text-slate-400">Accusés : 94% lus</div>
                </div>
                <span className="px-2 py-0.5 rounded bg-[#D68910]/25 text-[#D9A441] text-[10px] font-semibold shrink-0">
                  Suivi
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-[#071426]/80 border border-white/10 p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-200">
                <span>Agenda Formation &amp; Équipe</span>
                <Calendar className="w-3.5 h-3.5 text-[#0F9D73]" />
              </div>
              <div className="p-2 rounded-lg bg-[#0F9D73]/15 border border-[#0F9D73]/30 text-[11px]">
                <div className="font-semibold text-emerald-200 truncate">
                  {firstCourse ? firstCourse.title : 'Cloud Souverain & Cybersécurité'}
                </div>
                <div className="text-[10px] text-emerald-300/80 mt-0.5">
                  {firstCourse ? firstCourse.instructorName : 'Ibrahima Diallo'} · QR prêt
                </div>
              </div>
              <div className="p-2 rounded-lg bg-[#D68910]/15 border border-[#D68910]/30 text-[11px]">
                <div className="font-semibold text-amber-200 truncate">
                  {firstEvent ? firstEvent.title : 'Forum Économique Dakar'}
                </div>
                <div className="text-[10px] text-amber-200/80 mt-0.5">
                  {firstEvent ? `${firstEvent.registered}/${firstEvent.capacity} inscrits` : '185/250 VIP'}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Floating Secondary Pill Card */}
        <motion.div
          initial={{ y: 8 }}
          animate={{ y: [0, -5, 0] }}
          transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
          className="sm:ml-10 rounded-xl border border-amber-200/60 bg-[#FAF7F2] text-[#0B1F3A] p-3 shadow-xl flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#0B1F3A] text-[#D9A441] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold truncate">Attestation &amp; Émargement instantanés</div>
              <div className="text-[11px] text-slate-600 truncate">
                Chaque signature horodatée génère un dossier conforme aux audits internes.
              </div>
            </div>
          </div>
          <span className="font-mono text-[11px] font-bold text-[#0F9D73] shrink-0">24h/24</span>
        </motion.div>
      </motion.div>
    </div>
  );
};

/**
 * Interactive Scrollytelling "Comment ça marche" + Clickable Workflow Demo
 */
const STORY_STEPS = [
  {
    step: 'Étape 01',
    title: 'La demande part du collaborateur en 20 secondes',
    text: 'Fini les fiches papier égarées : depuis son smartphone ou son poste, l’agent dépose sa demande de congé ou de mission. Les jours fériés du Sénégal sont déjà pris en compte.',
    actor: 'Awa Diagne · Cheffe de Projet',
    statusLabel: 'Soumise · Solde vérifié (18 j restants)',
    statusColor: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  {
    step: 'Étape 02',
    title: 'Le circuit hiérarchique alerte le responsable concerné',
    text: 'Le manager direct reçoit une notification Web et e-mail ciblée, visualise immédiatement l’impact sur le planning de son équipe et vise le dossier en un clic.',
    actor: 'Fatou Binetou Sarr · Manager',
    statusLabel: 'Visa N+1 accordé · Aucun chevauchement d’équipe',
    statusColor: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    step: 'Étape 03',
    title: 'Le dossier s’archive, le planning se met à jour',
    text: 'Les Ressources Humaines reçoivent l’acte validé dans la GED, le planning collectif est actualisé et le collaborateur reçoit sa confirmation horodatée.',
    actor: 'Direction RH & Audit',
    statusLabel: 'Validée définitivement · Archivée au coffre-fort GED',
    statusColor: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
];

export const ScrollytellingWorkflowSection: React.FC = () => {
  const [activeStep, setActiveStep] = useState(0);
  const current = STORY_STEPS[activeStep];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      <div className="lg:col-span-6 space-y-4">
        {STORY_STEPS.map((st, idx) => {
          const active = idx === activeStep;
          return (
            <motion.button
              key={st.step}
              type="button"
              onClick={() => setActiveStep(idx)}
              whileInView={{ opacity: 1, x: 0 }}
              initial={{ opacity: 0.7, x: -10 }}
              viewport={{ amount: 0.6 }}
              onViewportEnter={() => setActiveStep(idx)}
              className={`w-full text-left p-5 rounded-2xl border transition-all ${
                active
                  ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] shadow-lg'
                  : 'bg-white text-[#0B1F3A] border-slate-200 hover:border-[#D68910]'
              }`}
            >
              <div
                className={`text-xs font-mono font-bold uppercase tracking-wider ${
                  active ? 'text-[#D9A441]' : 'text-[#D68910]'
                }`}
              >
                {st.step}
              </div>
              <h3 className="text-lg font-bold mt-1">{st.title}</h3>
              <p className={`text-sm mt-2 leading-relaxed ${active ? 'text-slate-200' : 'text-slate-600'}`}>
                {st.text}
              </p>
            </motion.button>
          );
        })}
      </div>

      <div className="lg:col-span-6 lg:sticky lg:top-28">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xl space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Aperçu en direct du dossier #CONG-2026-089
              </div>
              <div className="text-base font-bold text-[#0B1F3A] mt-0.5">
                Circuit de validation hiérarchique
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-md bg-[#FAF7F2] border border-amber-200 font-mono text-xs font-bold text-[#D68910]">
              {current.step}
            </span>
          </div>

          <div className="p-4 rounded-2xl bg-[#FAF7F2] border border-slate-200 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Demande de congé annuel · 5 jours ouvrés</span>
              <span className="font-mono">Dakar Plateau</span>
            </div>
            <div className="text-sm font-bold text-[#0B1F3A]">
              Période du 14 au 18 décembre 2026 (hors jours fériés)
            </div>
            <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold ${current.statusColor}`}>
              <CheckCircle2 className="w-3.5 h-3.5" />
              {current.statusLabel}
            </div>
          </div>

          {/* Interactive Stepper Progress */}
          <div className="space-y-2.5">
            {STORY_STEPS.map((st, idx) => {
              const done = idx <= activeStep;
              return (
                <div
                  key={st.step}
                  className={`flex items-center justify-between gap-3 p-3 rounded-xl border text-xs ${
                    done
                      ? 'border-emerald-200 bg-emerald-50/60 text-emerald-900'
                      : 'border-slate-100 bg-slate-50 text-slate-400'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center font-mono font-bold text-[11px] ${
                        done ? 'bg-[#0F9D73] text-white' : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      {done ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                    </span>
                    <span className="font-semibold">{st.actor}</span>
                  </div>
                  <span className="font-mono text-[11px]">{done ? 'Traité' : 'En attente'}</span>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-slate-500">
              Cliquez sur une étape ou utilisez le bouton :
            </span>
            <button
              type="button"
              onClick={() => setActiveStep((prev) => (prev + 1) % STORY_STEPS.length)}
              className="px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#13325c] text-white text-xs font-semibold transition"
            >
              Simuler l’étape suivante →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * Interactive No-Code Branding Customizer Demo (shows how an institution changes color & logo live)
 */
const BRAND_PRESETS = [
  {
    id: 'teranex',
    orgName: 'Banque Atlantique Dakar',
    primary: '#0B1F3A',
    accent: '#D68910',
    tagline: 'Portail Interne Direction & Réseau d’Agences',
  },
  {
    id: 'emeraude',
    orgName: 'Ministère de la Transformation',
    primary: '#0F5C45',
    accent: '#D9A441',
    tagline: 'Intranet Secrétariat Général & Courrier',
  },
  {
    id: 'terre',
    orgName: 'Hôtel Teranga Prestige',
    primary: '#7C2D12',
    accent: '#F26B4E',
    tagline: 'Plannings Équipes, Congés & Réceptions VIP',
  },
];

export const InteractiveNoCodeCustomizer: React.FC = () => {
  const [presetIdx, setPresetIdx] = useState(0);
  const [customTitle, setCustomTitle] = useState('');
  const preset = BRAND_PRESETS[presetIdx];
  const displayName = customTitle.trim() || preset.orgName;

  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
      <div className="lg:col-span-5 space-y-5">
        <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#D68910]">
          <Palette className="w-4 h-4" />
          Personnalisation sans code
        </div>
        <h3 className="text-2xl sm:text-3xl font-bold text-[#0B1F3A] leading-tight">
          Vos couleurs, votre logo, votre domaine en deux minutes
        </h3>
        <p className="text-sm text-slate-600 leading-relaxed">
          Chaque organisation cliente dispose d’un espace cloisonné à son identité institutionnelle. Testez le sélecteur ci-dessous pour prévisualiser l’espace de vos collaborateurs.
        </p>

        <div className="space-y-3">
          <div className="text-xs font-semibold text-slate-700">Choisir une charte type :</div>
          <div className="flex flex-wrap gap-2">
            {BRAND_PRESETS.map((p, idx) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setPresetIdx(idx);
                  setCustomTitle('');
                }}
                className={`px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition ${
                  idx === presetIdx
                    ? 'border-[#0B1F3A] bg-[#0B1F3A] text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                }`}
              >
                <span
                  className="w-3 h-3 rounded-full border border-white/50"
                  style={{ backgroundColor: p.accent }}
                />
                {p.orgName.split(' ')[0]}
              </button>
            ))}
          </div>

          <div className="pt-1">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nom de votre institution (aperçu en direct) :
            </label>
            <input
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder={preset.orgName}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-[#0B1F3A] bg-[#FAF7F2] focus:outline-none focus:border-[#D68910]"
            />
          </div>
        </div>
      </div>

      {/* Live Preview Window */}
      <div className="lg:col-span-7">
        <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-lg bg-slate-50">
          <div
            className="px-5 py-4 text-white flex items-center justify-between gap-3 transition-colors duration-300"
            style={{ backgroundColor: preset.primary }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-sm text-white shrink-0"
                style={{ backgroundColor: preset.accent }}
              >
                {displayName.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold truncate">{displayName}</div>
                <div className="text-[11px] text-white/80 truncate">{preset.tagline}</div>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-white/15 text-[11px] font-mono shrink-0">
              Espace privé
            </span>
          </div>

          <div className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white">
            <div className="p-3.5 rounded-xl border border-slate-100 bg-slate-50/70">
              <div className="text-[11px] text-slate-500">Notes de service</div>
              <div className="text-base font-bold font-mono text-[#0B1F3A] mt-1">12 publiées</div>
              <div className="text-[11px] mt-1 font-semibold" style={{ color: preset.accent }}>
                98% d’accusés de lecture
              </div>
            </div>
            <div className="p-3.5 rounded-xl border border-slate-100 bg-slate-50/70">
              <div className="text-[11px] text-slate-500">Congés validés</div>
              <div className="text-base font-bold font-mono text-[#0B1F3A] mt-1">Sous 24 h</div>
              <div className="text-[11px] text-emerald-700 mt-1 font-semibold">
                Jours fériés Sénégal actifs
              </div>
            </div>
            <div className="p-3.5 rounded-xl border border-slate-100 bg-slate-50/70">
              <div className="text-[11px] text-slate-500">Habilitations</div>
              <div className="text-base font-bold font-mono text-[#0B1F3A] mt-1">100% tracées</div>
              <div className="text-[11px] text-slate-600 mt-1 font-semibold">
                Attestations QR prêtes
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * Interactive Mini Team Calendar + Clickable Validation Demo for Bureau Numérique Page
 */
export const BureauInteractiveDemos: React.FC = () => {
  const [selectedDay, setSelectedDay] = useState<'Lun 14' | 'Mar 15' | 'Mer 16' | 'Jeu 17' | 'Ven 18'>('Mar 15');
  const [leaveDecision, setLeaveDecision] = useState<'PENDING' | 'APPROVED' | 'RETURNED'>('PENDING');

  const scheduleByDay: Record<string, Array<{ team: string; task: string; status: string }>> = {
    'Lun 14': [
      { team: 'Direction Financière', task: 'Clôture mensuelle SYSCOHADA', status: 'Présentiel · Plateau' },
      { team: 'Pôle Événementiel', task: 'Repérage technique CICAD Diamniadio', status: 'Mission terrain' },
    ],
    'Mar 15': [
      { team: 'Direction RH', task: 'Comité validation congés décembre', status: 'Salle Conseil 10h' },
      { team: 'DSI & Sécurité', task: 'Revue sauvegardes & habilitations', status: 'En ligne' },
    ],
    'Mer 16': [
      { team: 'Équipe Formation', task: 'Cohorte Cloud Souverain (Émargement QR)', status: 'Hybride · 25 inscrits' },
      { team: 'Accueil & Protocole', task: 'Briefing délégation partenaire', status: 'Présentiel' },
    ],
    'Jeu 17': [
      { team: 'Direction Générale', task: 'Note de service Budget 2027', status: 'Envoi + Accusés' },
      { team: 'Achats & DAGE', task: 'Visas bons de commande prestataires', status: 'Circuit N+2' },
    ],
    'Ven 18': [
      { team: 'Toutes directions', task: 'Point hebdomadaire d’avancement', status: 'Visio 09h30' },
      { team: 'Auditeurs internes', task: 'Export journal GED hebdomadaire', status: 'Archivage' },
    ],
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Mini Interactive Team Calendar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-mono uppercase tracking-wider text-[#D68910]">
              Démonstration interactive
            </div>
            <h4 className="text-lg font-bold text-[#0B1F3A] mt-0.5">
              Planning hebdomadaire multi-équipes
            </h4>
          </div>
          <Calendar className="w-5 h-5 text-[#0B1F3A]" />
        </div>

        <div className="grid grid-cols-5 gap-1.5">
          {(['Lun 14', 'Mar 15', 'Mer 16', 'Jeu 17', 'Ven 18'] as const).map((day) => (
            <button
              key={day}
              type="button"
              onClick={() => setSelectedDay(day)}
              className={`py-2 px-1 rounded-xl text-xs font-semibold transition ${
                selectedDay === day
                  ? 'bg-[#0B1F3A] text-white shadow-xs'
                  : 'bg-[#FAF7F2] text-slate-700 hover:bg-amber-50'
              }`}
            >
              {day}
            </button>
          ))}
        </div>

        <div className="space-y-2.5">
          {scheduleByDay[selectedDay].map((row) => (
            <div
              key={row.task}
              className="p-3.5 rounded-xl border border-slate-100 bg-slate-50/70 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#0B1F3A]">{row.team}</div>
                <div className="text-xs text-slate-600 mt-0.5">{row.task}</div>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-mono text-slate-700 shrink-0">
                {row.status}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Interactive Validation Demo */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-mono uppercase tracking-wider text-[#0F9D73]">
              Circuit cliquable
            </div>
            <h4 className="text-lg font-bold text-[#0B1F3A] mt-0.5">
              Simuler une décision hiérarchique
            </h4>
          </div>
          <FileCheck2 className="w-5 h-5 text-[#0F9D73]" />
        </div>

        <div className="p-4 rounded-xl bg-[#FAF7F2] border border-amber-200/70 space-y-1.5">
          <div className="text-xs font-mono text-slate-500">ORDRE DE MISSION #OM-2026-042</div>
          <div className="text-sm font-bold text-[#0B1F3A]">
            Déplacement Dakar → Saint-Louis · Audit Agence Régionale (2 jours)
          </div>
          <div className="text-xs text-slate-600">
            Demandeur : Moussa Ndiaye · Indemnités calculées selon barème interne : 95 000 FCFA
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setLeaveDecision('APPROVED')}
            className="px-4 py-2 rounded-xl bg-[#0F9D73] hover:bg-[#0c825f] text-white text-xs font-semibold transition"
          >
            Accorder le visa hiérarchique
          </button>
          <button
            type="button"
            onClick={() => setLeaveDecision('RETURNED')}
            className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
          >
            Demander un complément
          </button>
          {leaveDecision !== 'PENDING' && (
            <button
              type="button"
              onClick={() => setLeaveDecision('PENDING')}
              className="text-xs font-semibold text-slate-500 hover:text-[#0B1F3A] ml-auto"
            >
              Réinitialiser
            </button>
          )}
        </div>

        <div
          className={`p-3 rounded-xl border text-xs font-medium flex items-center gap-2 ${
            leaveDecision === 'APPROVED'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : leaveDecision === 'RETURNED'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-slate-50 border-slate-200 text-slate-600'
          }`}
        >
          {leaveDecision === 'APPROVED' ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-[#0F9D73] shrink-0" />
              Visa enregistré : notification envoyée à l’agent et bon de déplacement archivé en GED.
            </>
          ) : leaveDecision === 'RETURNED' ? (
            <>
              <Clock className="w-4 h-4 text-[#D68910] shrink-0" />
              Dossier retourné au demandeur avec commentaire horodaté dans le journal d’audit.
            </>
          ) : (
            <>
              <Bell className="w-4 h-4 text-slate-400 shrink-0" />
              En attente de décision du Directeur ou Manager concerné.
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export const VitrinePhotoFrame: React.FC<{
  src: string;
  alt: string;
  className?: string;
  overlayGradient?: string;
}> = ({ src, alt, className = 'aspect-[16/10]', overlayGradient }) => {
  const [failed, setFailed] = useState(false);

  return (
    <div
      className={`relative overflow-hidden bg-gradient-to-br from-[#0B1F3A] via-[#122e54] to-[#1a3c6b] ${className}`}
    >
      {!failed ? (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center text-white/80 p-6 text-center">
          <Users className="w-8 h-8 text-[#D9A441] mb-2" />
          <span className="text-xs font-medium">{alt}</span>
        </div>
      )}
      {overlayGradient && <div className={`absolute inset-0 pointer-events-none ${overlayGradient}`} />}
    </div>
  );
};

export const DeploymentProcessSection: React.FC = () => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (prefersReducedMotion || isPaused) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % DEPLOYMENT_STEPS.length);
    }, 4500);
    return () => clearInterval(timer);
  }, [isPaused, prefersReducedMotion]);

  const activeStep = DEPLOYMENT_STEPS[activeIndex];
  const progressFraction = (activeIndex + 1) / DEPLOYMENT_STEPS.length;

  return (
    <div
      className="space-y-8"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      {/* Header + Progress Summary */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="max-w-2xl space-y-3">
          <div className="text-xs font-mono font-bold uppercase tracking-widest text-[#0F9D73]">
            Mise en œuvre accompagnée · Méthode Dakar &amp; UEMOA
          </div>
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#0B1F3A] text-balance leading-tight">
            Démarrez sans bouleverser vos équipes
          </h2>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Un déploiement progressif en quatre jalons maîtrisés, avec reprise de vos règles métier et prise en main adaptée à chaque direction.
          </p>
        </div>

        <div className="shrink-0 text-xs font-mono font-bold tabular-nums text-[#0B1F3A]">
          Étape {activeStep.step} / 04
        </div>
      </div>

      {/* Desktop Architectural Timeline Rail */}
      <div className="hidden lg:block relative px-8 pt-2">
        <div className="relative h-0.5 w-full bg-slate-200 overflow-hidden rounded-full">
          <motion.div
            className="h-full w-full origin-left bg-gradient-to-r from-[#F26B4E] via-[#D68910] to-[#0F9D73]"
            animate={{ scaleX: progressFraction }}
            transition={
              prefersReducedMotion
                ? { duration: 0 }
                : { duration: 0.45, ease: [0.16, 1, 0.3, 1] }
            }
          />
        </div>
      </div>

      {/* 4 Interactive Animated Process Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        {DEPLOYMENT_STEPS.map((st, idx) => {
          const isActive = idx === activeIndex;

          return (
            <motion.button
              key={st.step}
              type="button"
              onClick={() => setActiveIndex(idx)}
              onFocus={() => {
                setIsPaused(true);
                setActiveIndex(idx);
              }}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              whileHover={prefersReducedMotion ? undefined : { y: -6 }}
              transition={
                prefersReducedMotion
                  ? { duration: 0 }
                  : { duration: 0.42, delay: idx * 0.08, ease: [0.16, 1, 0.3, 1] }
              }
              className={`group relative overflow-hidden rounded-2xl border text-left p-6 pb-8 flex flex-col gap-4 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D68910] ${
                isActive
                  ? 'bg-[#0B1F3A] border-[#0B1F3A] text-white shadow-2xl'
                  : 'bg-white border-slate-200 text-[#0B1F3A] hover:border-slate-300 shadow-sm hover:shadow-lg'
              }`}
            >
              <span
                className="font-mono text-2xl font-extrabold tabular-nums tracking-tight"
                style={{ color: st.accent }}
              >
                {st.step}
              </span>

              <div className="space-y-2">
                <h3
                  className={`font-display text-base sm:text-lg font-bold leading-snug ${
                    isActive ? 'text-white' : 'text-[#0B1F3A]'
                  }`}
                >
                  {st.title}
                </h3>
                <p
                  className={`text-sm leading-relaxed ${
                    isActive ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  {st.detail}
                </p>
              </div>

              {/* Bottom Animated Progress Underline */}
              <motion.span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-1 origin-left"
                style={{ backgroundColor: st.accent }}
                initial={false}
                animate={{ scaleX: isActive ? 1 : 0.18, opacity: isActive ? 1 : 0.45 }}
                transition={
                  prefersReducedMotion
                    ? { duration: 0 }
                    : { duration: 0.3, ease: [0.16, 1, 0.3, 1] }
                }
              />
            </motion.button>
          );
        })}
      </div>
    </div>
  );
};
