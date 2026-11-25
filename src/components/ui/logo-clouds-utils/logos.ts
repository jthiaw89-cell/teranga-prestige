import type { LucideIcon } from 'lucide-react';
import {
  Briefcase,
  Building2,
  Compass,
  GraduationCap,
  Hotel,
  Landmark,
  Scale,
  ShieldCheck,
} from 'lucide-react';

export interface ClientLogoSpec {
  Icon: LucideIcon;
  name: string;
  sector: string;
  color: string;
}

export const LOGOS: ClientLogoSpec[] = [
  {
    Icon: Hotel,
    name: 'Teranga Prestige',
    sector: 'Hôtellerie & Réceptions',
    color: '#D68910',
  },
  {
    Icon: Landmark,
    name: 'Banque Plateau',
    sector: 'Banque UEMOA',
    color: '#0B1F3A',
  },
  {
    Icon: Scale,
    name: 'Pôle Transformation',
    sector: 'Secteur Public',
    color: '#0F9D73',
  },
  {
    Icon: ShieldCheck,
    name: 'Corniche Assurances',
    sector: 'Assurances',
    color: '#F26B4E',
  },
  {
    Icon: Compass,
    name: 'Dakar Port & Flux',
    sector: 'Logistique Maritime',
    color: '#0B1F3A',
  },
  {
    Icon: Building2,
    name: 'Saly Congrès',
    sector: 'Séminaires & Forums',
    color: '#D68910',
  },
  {
    Icon: GraduationCap,
    name: 'Institut Numérique',
    sector: 'Formation Continue',
    color: '#0F9D73',
  },
  {
    Icon: Briefcase,
    name: 'Cap-Vert Conseil',
    sector: 'Cabinet & Audit',
    color: '#F26B4E',
  },
];
