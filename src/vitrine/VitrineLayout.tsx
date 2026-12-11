import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion, useScroll, useSpring } from 'motion/react';
import {
  ArrowRight,
  Lock,
  Menu,
  MessageCircle,
  Phone,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { AuthSessionSummary } from '../types';
import { VITRINE_IMAGES } from './vitrineData';

interface VitrineLayoutProps {
  session: AuthSessionSummary | null;
  children: React.ReactNode;
}

const MAIN_NAV_LINKS = [
  { to: '/bureau-numerique', label: 'Bureau numérique', matchPrefix: '/bureau-numerique' },
  { to: '/evenementiel', label: 'Événementiel', matchPrefix: '/evenementiel' },
  { to: '/formation', label: 'Formation', matchPrefix: '/formation' },
  { to: '/a-propos', label: 'À propos', matchPrefix: '/a-propos' },
];

export const VitrineLayout: React.FC<VitrineLayoutProps> = ({ session, children }) => {
  const { pathname } = useLocation();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 160, damping: 28, restDelta: 0.001 });

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="vitrine-shell min-h-screen flex flex-col bg-[#FAF7F2] text-[#0B1F3A] selection:bg-[#D68910]/20">
      {/* Reading Progress Bar */}
      <motion.div
        style={{ scaleX }}
        className="fixed top-0 left-0 right-0 h-[3px] bg-gradient-to-r from-[#D68910] via-[#0F9D73] to-[#F26B4E] origin-left z-50"
      />

      {/* Sticky Header */}
      <header
        className={`sticky top-0 z-40 transition-all duration-300 border-b ${
          scrolled
            ? 'bg-[#071426]/95 backdrop-blur-md border-white/10 py-2.5 shadow-lg text-white'
            : 'bg-[#0B1F3A] border-white/10 py-3.5 text-white'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-3 shrink-0 group">
            <div className="w-10 h-10 rounded-xl bg-white p-1 flex items-center justify-center shadow-sm overflow-hidden">
              <img
                src={VITRINE_IMAGES.logoTeranex}
                alt="Teranex"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <div className="font-display font-bold text-lg tracking-tight text-white leading-none">
                Teranex
              </div>
              <div className="text-[10px] tracking-[0.16em] uppercase text-[#D9A441] mt-1">
                Excellence · Élégance · Résultats
              </div>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium">
            {MAIN_NAV_LINKS.map((item) => {
              const isActive =
                pathname === item.to || pathname.startsWith(`${item.matchPrefix}/`);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`whitespace-nowrap hover:text-[#D9A441] transition ${
                    isActive ? 'text-[#D9A441] font-semibold' : 'text-slate-200'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Header Actions (Connected directly to Platform) */}
          <div className="hidden lg:flex items-center gap-3 shrink-0">
            <Link
              to="/portail-client"
              className="px-3 py-2 rounded-xl border border-[#D9A441]/50 hover:border-[#D9A441] text-xs font-semibold text-[#D9A441] transition whitespace-nowrap"
            >
              Portail client
            </Link>
            <Link
              to={session ? '/app' : '/connexion'}
              className="px-3.5 py-2 rounded-xl border border-white/20 hover:border-[#D9A441] text-xs font-semibold text-white inline-flex items-center gap-1.5 transition"
            >
              <Lock className="w-3.5 h-3.5 text-[#D9A441]" />
              {session ? `Mon espace (${session.name.split(' ')[0]})` : 'Accéder à la plateforme'}
            </Link>
            <Link
              to="/demander-une-demo"
              className="px-4 py-2.5 rounded-xl bg-[#D68910] hover:bg-[#b8750b] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition"
            >
              Demander une démo
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Mobile Menu Trigger */}
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
            className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-white/15 text-white"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="lg:hidden border-t border-white/10 bg-[#071426] px-4 py-5 space-y-4">
            <div className="space-y-1">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#D9A441] px-2">
                Navigation
              </div>
              {MAIN_NAV_LINKS.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className="block px-3 py-2.5 rounded-xl text-sm font-semibold text-white hover:bg-white/10"
                >
                  {item.label}
                </Link>
              ))}
            </div>
            <div className="pt-2 grid grid-cols-1 gap-2.5">
              <Link
                to="/portail-client"
                className="w-full py-3 rounded-xl border border-[#D9A441]/60 text-center text-sm font-semibold text-[#D9A441]"
              >
                Portail client (Devis &amp; Commandes)
              </Link>
              <Link
                to={session ? '/app' : '/connexion'}
                className="w-full py-3 rounded-xl border border-white/25 text-center text-sm font-semibold text-white"
              >
                {session ? `Accéder à mon espace (${session.name})` : 'Se connecter à la plateforme'}
              </Link>
              <Link
                to="/demander-une-demo"
                className="w-full py-3 rounded-xl bg-[#D68910] text-center text-sm font-bold text-white"
              >
                Demander une démonstration
              </Link>
            </div>
          </div>
        )}
      </header>

      {/* Main Route Page Content */}
      <main className="flex-1">{children}</main>

      {/* Institutional Dark Navy Footer */}
      <footer className="bg-[#071426] text-slate-300 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-4 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white p-1 flex items-center justify-center overflow-hidden">
                <img
                  src={VITRINE_IMAGES.logoTeranex}
                  alt="Logo Teranex"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <div className="font-display font-bold text-lg text-white">Teranex</div>
                <div className="text-[11px] uppercase tracking-widest text-[#D9A441]">
                  Excellence · Élégance · Résultats
                </div>
              </div>
            </div>
            <p className="text-sm text-slate-400 leading-relaxed">
              Plateforme SaaS africaine conçue à Dakar avec Teranga Prestige pour doter les entreprises, institutions et grands groupes d’un bureau numérique souverain, d’un pilotage événementiel et d’un pôle formation.
            </p>
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#0F9D73]">
              <ShieldCheck className="w-4 h-4" />
              Conforme Loi sénégalaise n° 2008-12 &amp; CDP
            </div>
          </div>

          <div className="lg:col-span-3 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-white">Solutions</div>
            <ul className="space-y-2 text-sm">
              <li>
                <Link to="/bureau-numerique" className="hover:text-[#D9A441] transition">
                  Bureau numérique
                </Link>
              </li>
              <li>
                <Link to="/evenementiel" className="hover:text-[#D9A441] transition">
                  Événementiel
                </Link>
              </li>
              <li>
                <Link to="/formation" className="hover:text-[#D9A441] transition">
                  Formation
                </Link>
              </li>
              <li>
                <Link to="/securite" className="hover:text-[#D9A441] transition">
                  Sécurité &amp; Souveraineté
                </Link>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-2 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-white">Entreprise</div>
            <ul className="space-y-2 text-sm">
              <li>
                <Link to="/tarifs" className="hover:text-[#D9A441] transition">
                  Tarifs
                </Link>
              </li>
              <li>
                <Link to="/a-propos" className="hover:text-[#D9A441] transition">
                  À propos &amp; Teranga Prestige
                </Link>
              </li>
              <li>
                <Link to="/demander-une-demo" className="hover:text-[#D9A441] transition">
                  Demander une démo
                </Link>
              </li>
              <li>
                <Link to="/portail-client" className="text-[#D9A441] hover:underline font-semibold">
                  Portail Client →
                </Link>
              </li>
              <li>
                <Link to="/connexion" className="hover:text-[#D9A441] transition">
                  Portail Connexion →
                </Link>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-3 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-white">
              Dakar · Afrique francophone
            </div>
            <div className="text-sm text-slate-400 space-y-1.5">
              <div>Plateau, Dakar — Sénégal</div>
              <div>contact@teranex.sn</div>
              <div className="inline-flex items-center gap-1.5 font-mono text-white">
                <Phone className="w-3.5 h-3.5 text-[#D9A441]" />
                +221 33 821 44 00
              </div>
            </div>
            <Link
              to="/contact"
              className="mt-2 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D68910] hover:bg-[#b8750b] text-white text-xs font-bold transition"
            >
              Échanger avec un conseiller
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        <div className="border-t border-white/10 py-5 px-4 sm:px-6 text-xs text-slate-500 max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>© 2026 Teranex · Teranga Prestige Digital. Tous droits réservés.</span>
          <span>Sénégal · Côte d’Ivoire · Bénin · Togo · Mali · Guinée</span>
        </div>
      </footer>

      {/* Discrete Direct Contact Floating Button */}
      <Link
        to="/contact"
        aria-label="Contacter l'équipe Teranex pour une démonstration"
        className="fixed bottom-5 right-5 z-30 inline-flex items-center gap-2 px-4 py-3 rounded-full bg-[#0F9D73] hover:bg-[#0c825f] text-white text-xs font-bold shadow-xl transition-transform hover:scale-105"
      >
        <MessageCircle className="w-4 h-4" />
        <span className="hidden sm:inline">Parler à Dakar</span>
      </Link>
    </div>
  );
};
