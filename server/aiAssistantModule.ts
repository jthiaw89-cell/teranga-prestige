import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { Express, Request, Response } from 'express';
import type {
  CourseLessonType,
  CourseLevel,
  CoursePricingModel,
  InstructorChapter,
  ProviderIncludedService,
  ProviderQuoteLineItem,
  ProviderScheduleStep,
  TrainingModality,
} from './db.js';

export interface AiAssistantActor {
  id: string;
  space: string;
  role: string;
  name: string;
  email: string;
  organizationId: string;
  organizationName: string;
}

export interface AiAssistantDeps {
  getActiveActor: (req: Request) => AiAssistantActor | null;
  addAuditLog: (entry: {
    actorId: string;
    actorName: string;
    actorSpace: 'intranet' | 'accounting' | 'learner' | 'instructor' | 'provider' | 'superadmin';
    action: string;
    target: string;
    details: string;
    severity: 'INFO' | 'WARNING' | 'CRITICAL';
  }) => void;
}

const MODEL_NAME = 'gemini-4-hydrogen';

const COURSE_CATEGORIES = [
  'Formations & Masterclasses',
  'Ingénierie Numérique & Cloud',
  'Finance & Conformité',
  'Événementiel Corporate',
  'Management & Leadership',
] as const;

const PROVIDER_CATEGORIES = [
  'Traiteur & Gastronomie',
  'Animateur & DJ',
  'Sonorisation & Éclairage',
  'Décoration & Scénographie',
  'Conférence & Séminaire',
  'Photographie & Vidéo',
  'Sécurité & Protocole',
  'Logistique & Chapiteaux',
] as const;

const COURSE_LEVELS: CourseLevel[] = ['TOUS_NIVEAUX', 'DEBUTANT', 'INTERMEDIAIRE', 'AVANCE'];
const PRICING_MODELS: CoursePricingModel[] = ['ONE_TIME', 'B2B_LICENSE', 'SUBSCRIPTION', 'FREE'];
const MODALITIES: TrainingModality[] = ['EN_LIGNE', 'HYBRIDE', 'PRESENTIEL'];
const LESSON_TYPES: CourseLessonType[] = ['VIDEO', 'PDF', 'WORD', 'AUDIO', 'TEXTE', 'ATELIER'];

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getErrorStatusAndMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err || 'Erreur inconnue');
  const lower = raw.toLowerCase();
  const statusMatch = raw.match(/\b(400|401|403|404|429|500|503)\b/);
  const parsedStatus = statusMatch ? Number(statusMatch[1]) : 500;

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('api keys are not supported') ||
    lower.includes('unauthenticated') ||
    lower.includes('invalid authentication credentials') ||
    parsedStatus === 401 ||
    (parsedStatus === 400 && lower.includes('api key'))
  ) {
    return {
      status: parsedStatus === 401 ? 401 : 400,
      message: 'Clé API Gemini invalide ou refusée. Vérifiez GEMINI_API_KEY dans le panneau Settings > Secrets.',
    };
  }
  if (lower.includes('permission_denied') || parsedStatus === 403) {
    return {
      status: 403,
      message: 'Accès refusé par l’API Gemini (403). Vérifiez votre clé API dans le panneau Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || parsedStatus === 429) {
    return {
      status: 429,
      message: 'Quota Gemini dépassé (429). Réessayez dans un instant ou vérifiez votre quota dans Settings > Secrets.',
    };
  }
  if (lower.includes('not_found') || parsedStatus === 404) {
    return {
      status: 404,
      message: `Modèle Gemini introuvable (${MODEL_NAME}).`,
    };
  }
  return {
    status: parsedStatus >= 400 && parsedStatus < 600 ? parsedStatus : 502,
    message: `L’assistant IA n’a pas pu générer la réponse : ${raw}`,
  };
}

const FALLBACK_MODEL_NAME = 'gemini-2.5-flash';

async function generateWithRetry(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI['models']['generateContent']>[0],
): Promise<string> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    const modelToUse = attempt >= 1 ? FALLBACK_MODEL_NAME : params.model;
    try {
      const response = await ai.models.generateContent({
        ...params,
        model: modelToUse,
      });
      const text = (response.text ?? '').trim();
      if (!text) {
        throw new Error('Réponse vide reçue du modèle Gemini.');
      }
      return text;
    } catch (err) {
      lastError = err;
      const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
      const isTransient =
        msg.includes('429') ||
        msg.includes('503') ||
        msg.includes('404') ||
        msg.includes('high demand') ||
        msg.includes('unavailable') ||
        msg.includes('timeout') ||
        msg.includes('fetch');
      if (!isTransient || attempt === 2) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 450 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

const COURSE_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: 'Titre professionnel et accrocheur de la formation.' },
    category: {
      type: Type.STRING,
      description: `Catégorie exacte parmi: ${COURSE_CATEGORIES.join(' | ')}`,
    },
    pricingModel: {
      type: Type.STRING,
      description: 'Modèle tarifaire parmi: ONE_TIME | B2B_LICENSE | SUBSCRIPTION | FREE',
    },
    priceFcfa: { type: Type.INTEGER, description: 'Tarif en FCFA adapté au marché B2B sénégalais (ex: 75000).' },
    promoPriceFcfa: { type: Type.INTEGER, description: 'Tarif barré optionnel supérieur au prix, ou 0 si aucun.' },
    description: { type: Type.STRING, description: 'Description complète des objectifs, prérequis et bénéfices apprenants (2 à 4 phrases).' },
    level: { type: Type.STRING, description: 'Niveau parmi: TOUS_NIVEAUX | DEBUTANT | INTERMEDIAIRE | AVANCE' },
    estimatedDuration: { type: Type.STRING, description: 'Durée totale lisible (ex: "12h 30min" ou "3 jours (21h)").' },
    modality: { type: Type.STRING, description: 'Modalité parmi: EN_LIGNE | HYBRIDE | PRESENTIEL' },
    locationOrPlatform: { type: Type.STRING, description: 'Lieu ou plateforme (ex: "Campus Teranga Dakar Plateau" ou "Plateforme E-learning Teranga").' },
    promoBadge: { type: Type.STRING, description: 'Badge court optionnel (ex: "Certifiant B2B", "Nouveau").' },
    coverKey: { type: Type.STRING, description: 'Visuel suggéré parmi: cloud | finance | events' },
    chapters: {
      type: Type.ARRAY,
      description: 'Liste structurée des chapitres de la formation.',
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: 'Titre du chapitre.' },
          description: { type: Type.STRING, description: 'Objectifs pédagogiques du chapitre.' },
          lessons: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING, description: 'Titre de la leçon.' },
                type: { type: Type.STRING, description: 'Type parmi: VIDEO | PDF | WORD | AUDIO | TEXTE | ATELIER' },
                durationMinutes: { type: Type.INTEGER, description: 'Durée estimée en minutes (entre 10 et 90).' },
                textContent: { type: Type.STRING, description: 'Synthèse pédagogique ou contenu structuré de la leçon.' },
                isFreePreview: { type: Type.BOOLEAN, description: 'True pour 1 à 2 leçons introductives.' },
              },
              required: ['title', 'type', 'durationMinutes', 'textContent', 'isFreePreview'],
            },
          },
        },
        required: ['title', 'description', 'lessons'],
      },
    },
  },
  required: [
    'title',
    'category',
    'pricingModel',
    'priceFcfa',
    'description',
    'level',
    'estimatedDuration',
    'modality',
    'locationOrPlatform',
    'coverKey',
    'chapters',
  ],
};

const OFFER_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: 'Intitulé commercial premium de la prestation.' },
    category: {
      type: Type.STRING,
      description: `Catégorie exacte parmi: ${PROVIDER_CATEGORIES.join(' | ')}`,
    },
    priceFcfa: { type: Type.INTEGER, description: 'Tarif net de la prestation en FCFA (ex: 450000).' },
    referencePriceFcfa: { type: Type.INTEGER, description: 'Tarif de référence barré supérieur au prix ou 0 si aucun.' },
    description: { type: Type.STRING, description: 'Présentation détaillée des équipements, savoir-faire et bénéfices client.' },
    locationZone: { type: Type.STRING, description: 'Zones d’intervention (ex: "Dakar, Diamniadio, Saly, Thiès").' },
    capacityGuests: { type: Type.INTEGER, description: 'Capacité d’accueil recommandée en nombre de participants.' },
    coverKey: { type: Type.STRING, description: 'Visuel suggéré parmi: traiteur | dj | decor' },
    includedServices: {
      type: Type.ARRAY,
      description: 'Liste détaillée de 4 à 6 prestations incluses dans le forfait.',
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING, description: 'Intitulé du service inclus.' },
          details: { type: Type.STRING, description: 'Détails techniques, logistiques ou quantitatifs.' },
        },
        required: ['name', 'details'],
      },
    },
  },
  required: [
    'title',
    'category',
    'priceFcfa',
    'description',
    'locationZone',
    'capacityGuests',
    'coverKey',
    'includedServices',
  ],
};

interface RawCourseResponse {
  title?: string;
  category?: string;
  pricingModel?: string;
  priceFcfa?: number;
  promoPriceFcfa?: number;
  description?: string;
  level?: string;
  estimatedDuration?: string;
  modality?: string;
  locationOrPlatform?: string;
  promoBadge?: string;
  coverKey?: string;
  chapters?: Array<{
    title?: string;
    description?: string;
    lessons?: Array<{
      title?: string;
      type?: string;
      durationMinutes?: number;
      textContent?: string;
      isFreePreview?: boolean;
    }>;
  }>;
}

interface RawOfferResponse {
  title?: string;
  category?: string;
  priceFcfa?: number;
  referencePriceFcfa?: number;
  description?: string;
  locationZone?: string;
  capacityGuests?: number;
  coverKey?: string;
  includedServices?: Array<{
    name?: string;
    details?: string;
  }>;
}

function normalizeCoursePayload(raw: RawCourseResponse) {
  const stamp = Date.now();
  const category = COURSE_CATEGORIES.includes(raw.category as (typeof COURSE_CATEGORIES)[number])
    ? (raw.category as string)
    : COURSE_CATEGORIES[0];
  const pricingModel = PRICING_MODELS.includes(raw.pricingModel as CoursePricingModel)
    ? (raw.pricingModel as CoursePricingModel)
    : 'ONE_TIME';
  const level = COURSE_LEVELS.includes(raw.level as CourseLevel)
    ? (raw.level as CourseLevel)
    : 'TOUS_NIVEAUX';
  const modality = MODALITIES.includes(raw.modality as TrainingModality)
    ? (raw.modality as TrainingModality)
    : 'EN_LIGNE';
  const priceFcfa =
    pricingModel === 'FREE' ? 0 : Math.max(5000, Math.round(Number(raw.priceFcfa || 45000) / 500) * 500);
  const rawPromo = Number(raw.promoPriceFcfa || 0);
  const promoPriceFcfa = rawPromo > priceFcfa ? Math.round(rawPromo / 500) * 500 : undefined;

  const chapters: InstructorChapter[] = Array.isArray(raw.chapters)
    ? raw.chapters.slice(0, 8).map((ch, cIdx) => ({
        id: `ch-${stamp}-${cIdx + 1}`,
        title: (ch.title || `Module ${cIdx + 1}`).trim(),
        description: (ch.description || '').trim(),
        lessons: Array.isArray(ch.lessons)
          ? ch.lessons.slice(0, 8).map((l, lIdx) => {
              const type = LESSON_TYPES.includes(l.type as CourseLessonType)
                ? (l.type as CourseLessonType)
                : 'TEXTE';
              return {
                id: `il-${stamp}-${cIdx + 1}-${lIdx + 1}`,
                title: (l.title || `Leçon ${lIdx + 1}`).trim(),
                type,
                durationMinutes: Math.max(5, Math.min(180, Math.round(Number(l.durationMinutes || 25)))),
                resourceUrl: '',
                fileName: '',
                textContent: (l.textContent || '').trim(),
                isFreePreview: Boolean(l.isFreePreview),
              };
            })
          : [],
      }))
    : [];

  const coverKey =
    raw.coverKey === 'finance' || raw.coverKey === 'events' || raw.coverKey === 'cloud'
      ? raw.coverKey
      : category.includes('Finance')
        ? 'finance'
        : category.includes('Événementiel')
          ? 'events'
          : 'cloud';

  return {
    title: (raw.title || 'Formation Professionnelle').trim(),
    category,
    pricingModel,
    priceFcfa,
    promoPriceFcfa,
    description: (raw.description || '').trim(),
    level,
    estimatedDuration: (raw.estimatedDuration || '6h 00min').trim(),
    modality,
    locationOrPlatform: (
      raw.locationOrPlatform ||
      (modality === 'EN_LIGNE'
        ? 'Plateforme E-learning Teranga'
        : 'Campus Teranga Dakar Plateau')
    ).trim(),
    promoBadge: (raw.promoBadge || '').trim(),
    coverKey,
    chapters,
  };
}

function normalizeOfferPayload(raw: RawOfferResponse) {
  const stamp = Date.now();
  const category = PROVIDER_CATEGORIES.includes(
    raw.category as (typeof PROVIDER_CATEGORIES)[number],
  )
    ? (raw.category as string)
    : PROVIDER_CATEGORIES[0];
  const priceFcfa = Math.max(10000, Math.round(Number(raw.priceFcfa || 250000) / 5000) * 5000);
  const rawRef = Number(raw.referencePriceFcfa || 0);
  const referencePriceFcfa = rawRef > priceFcfa ? Math.round(rawRef / 5000) * 5000 : undefined;
  const capacityGuests = Math.max(10, Math.min(10000, Math.round(Number(raw.capacityGuests || 100))));

  const includedServices: ProviderIncludedService[] = Array.isArray(raw.includedServices)
    ? raw.includedServices.slice(0, 10).map((srv, idx) => ({
        id: `ps-${stamp}-${idx + 1}`,
        name: (srv.name || `Prestation ${idx + 1}`).trim(),
        details: (srv.details || '').trim(),
      }))
    : [];

  const coverKey =
    raw.coverKey === 'dj' || raw.coverKey === 'decor' || raw.coverKey === 'traiteur'
      ? raw.coverKey
      : category.includes('DJ') || category.includes('Sonorisation')
        ? 'dj'
        : category.includes('Décoration') || category.includes('Logistique')
          ? 'decor'
          : 'traiteur';

  return {
    title: (raw.title || 'Prestation Événementielle').trim(),
    category,
    priceFcfa,
    referencePriceFcfa,
    description: (raw.description || '').trim(),
    locationZone: (raw.locationZone || 'Dakar, Diamniadio, Saly').trim(),
    capacityGuests,
    coverKey,
    includedServices,
  };
}

export function registerAiAssistantModule(app: Express, deps: AiAssistantDeps): void {
  function requireAiBusinessActor(req: Request, res: Response) {
    const actor = deps.getActiveActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Authentification requise pour utiliser l’assistant IA.' });
      return null;
    }
    if (actor.space === 'superadmin') {
      res.status(403).json({
        error: 'Accès interdit au Superadmin : assistant IA métier réservé aux équipes, formateurs et prestataires.',
      });
      return null;
    }
    return actor;
  }

  function canGenerateCourse(actor: { space: string; role: string }): boolean {
    return (
      actor.space === 'instructor' ||
      (actor.space === 'intranet' && ['OWNER', 'DIRECTION', 'MANAGER'].includes(actor.role))
    );
  }

  function canGenerateOffer(actor: { space: string; role: string }): boolean {
    return (
      actor.space === 'provider' ||
      (actor.space === 'intranet' && ['OWNER', 'DIRECTION', 'MANAGER'].includes(actor.role))
    );
  }

  app.post('/api/ai/generate-course', async (req: Request, res: Response) => {
    const actor = requireAiBusinessActor(req, res);
    if (!actor) return;
    if (!canGenerateCourse(actor)) {
      return res.status(403).json({ error: 'Assistant pédagogique réservé aux formateurs et responsables formation.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error:
          'Clé API Gemini non configurée côté serveur. Ajoutez GEMINI_API_KEY dans Settings > Secrets.',
      });
    }

    const {
      prompt,
      category,
      level,
      modality,
      chaptersCount,
      audience,
    } = req.body as {
      prompt?: string;
      category?: string;
      level?: CourseLevel;
      modality?: TrainingModality;
      chaptersCount?: number;
      audience?: string;
    };

    if (!prompt?.trim()) {
      return res.status(400).json({ error: 'Décrivez la formation à générer par l’IA.' });
    }

    const targetChapters = Math.max(2, Math.min(6, Number(chaptersCount || 3)));
    const userInstructions = [
      `Demande du formateur : ${prompt.trim()}`,
      category ? `Catégorie souhaitée : ${category}` : '',
      level ? `Niveau souhaité : ${level}` : '',
      modality ? `Modalité souhaitée : ${modality}` : '',
      audience ? `Public cible : ${audience.trim()}` : '',
      `Structure attendue : ${targetChapters} chapitres complets avec 2 à 4 leçons variées par chapitre (VIDEO, PDF, WORD, TEXTE, ATELIER), des durées réalistes et un contenu pédagogique riche rédigé en français professionnel adapté au contexte sénégalais et UEMOA (tarifs en FCFA).`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const jsonText = await generateWithRetry(ai, {
        model: MODEL_NAME,
        contents: userInstructions,
        config: {
          systemInstruction:
            'Tu es un ingénieur pédagogique senior expert en formation professionnelle B2B en Afrique de l’Ouest (Sénégal / UEMOA). Tu conçois des programmes de cours structurés, concrets, prêts à être publiés en français avec des tarifs réalistes en FCFA.',
          responseMimeType: 'application/json',
          responseSchema: COURSE_RESPONSE_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const parsed = JSON.parse(jsonText) as RawCourseResponse;
      const draft = normalizeCoursePayload(parsed);

      deps.addAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorSpace:
          actor.space === 'instructor' || actor.space === 'intranet'
            ? actor.space
            : 'instructor',
        action: 'AI_COURSE_GENERATED',
        target: draft.title,
        details: `Cours généré par Gemini (${draft.chapters.length} chapitres).`,
        severity: 'INFO',
      });

      return res.json({ draft });
    } catch (err) {
      const { status, message } = getErrorStatusAndMessage(err);
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai/generate-offer', async (req: Request, res: Response) => {
    const actor = requireAiBusinessActor(req, res);
    if (!actor) return;
    if (!canGenerateOffer(actor)) {
      return res.status(403).json({ error: 'Assistant offres événementielles réservé aux prestataires et organisateurs.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error:
          'Clé API Gemini non configurée côté serveur. Ajoutez GEMINI_API_KEY dans Settings > Secrets.',
      });
    }

    const {
      prompt,
      category,
      locationZone,
      capacityGuests,
      budgetHintFcfa,
    } = req.body as {
      prompt?: string;
      category?: string;
      locationZone?: string;
      capacityGuests?: number;
      budgetHintFcfa?: number;
    };

    if (!prompt?.trim()) {
      return res.status(400).json({ error: 'Décrivez la prestation à générer par l’IA.' });
    }

    const userInstructions = [
      `Demande du prestataire : ${prompt.trim()}`,
      category ? `Catégorie souhaitée : ${category}` : '',
      locationZone ? `Zone d'intervention : ${locationZone.trim()}` : '',
      capacityGuests ? `Capacité visée : ${capacityGuests} invités/participants` : '',
      budgetHintFcfa ? `Budget indicatif cible : ${budgetHintFcfa} FCFA` : '',
      'Génère une fiche commerciale complète en français professionnel adaptée au marché événementiel B2B/VIP au Sénégal (Dakar, Diamniadio, Saly) avec 4 à 6 services inclus précis et un tarif cohérent en FCFA.',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const jsonText = await generateWithRetry(ai, {
        model: MODEL_NAME,
        contents: userInstructions,
        config: {
          systemInstruction:
            'Tu es un directeur commercial événementiel B2B expert au Sénégal. Tu rédiges des offres de prestations claires, chiffrées en FCFA, avec des engagements logistiques et techniques détaillés.',
          responseMimeType: 'application/json',
          responseSchema: OFFER_RESPONSE_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const parsed = JSON.parse(jsonText) as RawOfferResponse;
      const draft = normalizeOfferPayload(parsed);

      deps.addAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorSpace:
          actor.space === 'provider' || actor.space === 'intranet'
            ? actor.space
            : 'provider',
        action: 'AI_OFFER_GENERATED',
        target: draft.title,
        details: `Prestation générée par Gemini (${draft.includedServices.length} services inclus).`,
        severity: 'INFO',
      });

      return res.json({ draft });
    } catch (err) {
      const { status, message } = getErrorStatusAndMessage(err);
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai/refine-draft', async (req: Request, res: Response) => {
    const actor = requireAiBusinessActor(req, res);
    if (!actor) return;

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error:
          'Clé API Gemini non configurée côté serveur. Ajoutez GEMINI_API_KEY dans Settings > Secrets.',
      });
    }

    const { kind, draft, instruction } = req.body as {
      kind?: 'course' | 'offer';
      draft?: Record<string, unknown>;
      instruction?: string;
    };

    if (kind !== 'course' && kind !== 'offer') {
      return res.status(400).json({ error: 'Type de brouillon invalide (course ou offer attendu).' });
    }
    if (kind === 'course' && !canGenerateCourse(actor)) {
      return res.status(403).json({ error: 'Affinage de cours réservé aux formateurs et responsables formation.' });
    }
    if (kind === 'offer' && !canGenerateOffer(actor)) {
      return res.status(403).json({ error: 'Affinage de prestation réservé aux prestataires et organisateurs.' });
    }
    if (!instruction?.trim() || !draft) {
      return res.status(400).json({ error: 'Instruction d’affinage et brouillon requis.' });
    }

    try {
      const promptText = [
        `Brouillon actuel (${kind === 'course' ? 'Formation' : 'Prestation'}) :`,
        JSON.stringify(draft),
        '',
        `Instruction de modification demandée : ${instruction.trim()}`,
        'Applique précisément cette demande tout en conservant la cohérence globale, les tarifs en FCFA et le français professionnel.',
      ].join('\n');

      const jsonText = await generateWithRetry(ai, {
        model: MODEL_NAME,
        contents: promptText,
        config: {
          systemInstruction:
            kind === 'course'
              ? 'Tu es un ingénieur pédagogique B2B. Tu améliores et adaptes un brouillon de formation selon les consignes du formateur.'
              : 'Tu es un directeur commercial événementiel B2B. Tu améliores et adaptes une fiche de prestation selon les consignes du prestataire.',
          responseMimeType: 'application/json',
          responseSchema: kind === 'course' ? COURSE_RESPONSE_SCHEMA : OFFER_RESPONSE_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      if (kind === 'course') {
        const normalized = normalizeCoursePayload(JSON.parse(jsonText) as RawCourseResponse);
        return res.json({ draft: normalized });
      } else {
        const normalized = normalizeOfferPayload(JSON.parse(jsonText) as RawOfferResponse);
        return res.json({ draft: normalized });
      }
    } catch (err) {
      const { status, message } = getErrorStatusAndMessage(err);
      return res.status(status).json({ error: message });
    }
  });

  // =========================================================================
  // ASSISTANT IA PRESTATAIRES : DEVIS DÉTAILLÉS, DESCRIPTIONS & PLANNINGS
  // =========================================================================

  const PROVIDER_QUOTE_SCHEMA = {
    type: Type.OBJECT,
    properties: {
      summary: {
        type: Type.STRING,
        description: 'Synthèse exécutive de la proposition commerciale (1 à 2 phrases).',
      },
      lineItems: {
        type: Type.ARRAY,
        description: 'Entre 4 et 7 lignes détaillées composant le devis en FCFA.',
        items: {
          type: Type.OBJECT,
          properties: {
            label: { type: Type.STRING, description: 'Désignation claire du poste ou forfait.' },
            details: { type: Type.STRING, description: 'Spécifications techniques, personnel ou portée.' },
            quantity: { type: Type.INTEGER, description: 'Quantité (entier >= 1).' },
            unitPriceFcfa: { type: Type.INTEGER, description: 'Prix unitaire en FCFA (multiple de 1000).' },
          },
          required: ['label', 'details', 'quantity', 'unitPriceFcfa'],
        },
      },
      paymentTerms: {
        type: Type.STRING,
        description: 'Conditions de règlement adaptées au B2B Sénégal (ex: 50% acompte à la commande, 50% J-3).',
      },
      logisticsConditions: {
        type: Type.STRING,
        description: 'Précisions d’accès, montage, énergie, validité du devis.',
      },
      quoteNotes: {
        type: Type.STRING,
        description: 'Note globale prête à être envoyée au client sur le devis.',
      },
    },
    required: ['summary', 'lineItems', 'paymentTerms', 'logisticsConditions', 'quoteNotes'],
  };

  const PROVIDER_DESCRIBE_SCHEMA = {
    type: Type.OBJECT,
    properties: {
      headline: {
        type: Type.STRING,
        description: 'Accroche commerciale percutante de 10 à 18 mots.',
      },
      description: {
        type: Type.STRING,
        description: 'Description événementielle structurée et persuasive (3 à 5 phrases en français).',
      },
      highlights: {
        type: Type.ARRAY,
        description: '3 à 4 points forts différenciants.',
        items: { type: Type.STRING },
      },
      includedServices: {
        type: Type.ARRAY,
        description: '4 à 6 services inclus précis avec détails quantitatifs/techniques.',
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING, description: 'Intitulé du poste inclus.' },
            details: { type: Type.STRING, description: 'Détails opérationnels ou quantitatifs.' },
          },
          required: ['name', 'details'],
        },
      },
    },
    required: ['headline', 'description', 'highlights', 'includedServices'],
  };

  const PROVIDER_SCHEDULE_SCHEMA = {
    type: Type.OBJECT,
    properties: {
      summary: {
        type: Type.STRING,
        description: 'Stratégie de déploiement et logique temporelle de la prestation.',
      },
      recommendedCrewCount: {
        type: Type.INTEGER,
        description: 'Nombre total d’intervenants / techniciens recommandé.',
      },
      planningStartHour: {
        type: Type.INTEGER,
        description: 'Heure de début principale sur l’agenda (entier entre 8 et 19).',
      },
      planningDurationHours: {
        type: Type.INTEGER,
        description: 'Durée du bloc principal sur l’agenda (entier entre 1 et 8).',
      },
      phases: {
        type: Type.ARRAY,
        description: '5 à 7 étapes chronologiques (préparation, transport/montage, balance/tests, exécution live, démontage).',
        items: {
          type: Type.OBJECT,
          properties: {
            timeSlot: { type: Type.STRING, description: 'Créneau horaire (ex: "J-1 · 15:00" ou "08:00 - 10:30").' },
            phaseLabel: { type: Type.STRING, description: 'Phase (ex: "Préparation", "Installation", "Prestation Live", "Repli").' },
            title: { type: Type.STRING, description: 'Titre concis de l’étape.' },
            ownerRole: { type: Type.STRING, description: 'Responsable (ex: "Chef de projet", "Régisseur son", "Maître d’hôtel").' },
            tasks: { type: Type.STRING, description: 'Actions concrètes à réaliser sur ce créneau.' },
            checkpoint: { type: Type.STRING, description: 'Point de contrôle / validation avant étape suivante.' },
          },
          required: ['timeSlot', 'phaseLabel', 'title', 'ownerRole', 'tasks', 'checkpoint'],
        },
      },
      logisticsRisks: {
        type: Type.ARRAY,
        description: '2 à 3 risques logistiques anticipés et mesures d’atténuation.',
        items: { type: Type.STRING },
      },
    },
    required: [
      'summary',
      'recommendedCrewCount',
      'planningStartHour',
      'planningDurationHours',
      'phases',
      'logisticsRisks',
    ],
  };

  app.post('/api/ai/provider-quote', async (req: Request, res: Response) => {
    const actor = requireAiBusinessActor(req, res);
    if (!actor) return;
    if (!canGenerateOffer(actor)) {
      return res.status(403).json({ error: 'Assistant devis réservé aux prestataires et organisateurs.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error:
          'Clé API Gemini non configurée côté serveur. Ajoutez GEMINI_API_KEY dans Settings > Secrets.',
      });
    }

    const {
      offerTitle,
      offerCategory,
      basePriceFcfa,
      includedServices,
      clientCompany,
      clientName,
      eventType,
      eventDate,
      eventLocation,
      guestCount,
      notes,
      extraInstructions,
    } = req.body as {
      offerTitle?: string;
      offerCategory?: string;
      basePriceFcfa?: number;
      includedServices?: Array<{ name?: string; details?: string }>;
      clientCompany?: string;
      clientName?: string;
      eventType?: string;
      eventDate?: string;
      eventLocation?: string;
      guestCount?: number;
      notes?: string;
      extraInstructions?: string;
    };

    if (!eventType?.trim() && !offerTitle?.trim()) {
      return res.status(400).json({ error: 'Précisez au moins la prestation ou le type d’événement.' });
    }

    const servicesSummary = Array.isArray(includedServices) && includedServices.length > 0
      ? includedServices.map((s) => `- ${s.name || ''}: ${s.details || ''}`).join('\n')
      : 'Aucun détail catalogue pré-rempli.';

    const promptText = [
      `Client : ${(clientCompany || 'Client B2B').trim()} (contact : ${(clientName || 'Direction Événements').trim()})`,
      `Événement : ${(eventType || 'Prestation événementielle').trim()}`,
      eventDate ? `Date prévue : ${eventDate}` : '',
      eventLocation ? `Lieu : ${eventLocation}` : '',
      guestCount ? `Nombre de participants : ${guestCount}` : '',
      offerTitle ? `Prestation catalogue : ${offerTitle} (${offerCategory || 'Événementiel'})` : '',
      basePriceFcfa ? `Tarif catalogue de référence : ${basePriceFcfa} FCFA` : '',
      `Services inclus dans l'offre :\n${servicesSummary}`,
      notes ? `Contexte / brief client : ${notes.trim()}` : '',
      extraInstructions ? `Directives spécifiques du prestataire : ${extraInstructions.trim()}` : '',
      'Formule un devis détaillé, réaliste pour le marché B2B sénégalais (Dakar / Diamniadio / Saly) avec des lignes cohérentes (prestation principale, main-d’œuvre / régie, transport / logistique, options pertinentes) et un total aligné sur le volume d’invités et le tarif de référence.',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const jsonText = await generateWithRetry(ai, {
        model: MODEL_NAME,
        contents: promptText,
        config: {
          systemInstruction:
            'Tu es un directeur de production et chiffreur événementiel senior au Sénégal. Tu rédiges des devis B2B détaillés, rigoureux et transparents en FCFA.',
          responseMimeType: 'application/json',
          responseSchema: PROVIDER_QUOTE_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const raw = JSON.parse(jsonText) as {
        summary?: string;
        lineItems?: Array<{
          label?: string;
          details?: string;
          quantity?: number;
          unitPriceFcfa?: number;
        }>;
        paymentTerms?: string;
        logisticsConditions?: string;
        quoteNotes?: string;
      };

      const stamp = Date.now();
      const lineItems: ProviderQuoteLineItem[] = (Array.isArray(raw.lineItems) ? raw.lineItems : [])
        .slice(0, 10)
        .map((item, idx) => {
          const quantity = Math.max(1, Math.round(Number(item.quantity || 1)));
          const unitPriceFcfa = Math.max(1000, Math.round(Number(item.unitPriceFcfa || 50000) / 500) * 500);
          return {
            id: `qi-${stamp}-${idx + 1}`,
            label: (item.label || `Poste ${idx + 1}`).trim(),
            details: (item.details || '').trim(),
            quantity,
            unitPriceFcfa,
            totalFcfa: quantity * unitPriceFcfa,
          };
        });

      const recommendedTotalFcfa = lineItems.reduce((sum, l) => sum + l.totalFcfa, 0);

      deps.addAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorSpace: actor.space === 'provider' ? 'provider' : 'intranet',
        action: 'AI_PROVIDER_QUOTE_GENERATED',
        target: `${clientCompany || 'Client'} — ${eventType || offerTitle || 'Devis'}`,
        details: `Devis détaillé IA généré (${lineItems.length} lignes, ${recommendedTotalFcfa} FCFA).`,
        severity: 'INFO',
      });

      return res.json({
        quote: {
          summary: (raw.summary || '').trim(),
          lineItems,
          recommendedTotalFcfa,
          paymentTerms: (raw.paymentTerms || '50% à la confirmation, 50% 48h avant l’événement.').trim(),
          logisticsConditions: (raw.logisticsConditions || '').trim(),
          quoteNotes: (raw.quoteNotes || '').trim(),
        },
      });
    } catch (err) {
      const { status, message } = getErrorStatusAndMessage(err);
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai/provider-describe-service', async (req: Request, res: Response) => {
    const actor = requireAiBusinessActor(req, res);
    if (!actor) return;
    if (!canGenerateOffer(actor)) {
      return res.status(403).json({ error: 'Assistant catalogue réservé aux prestataires et organisateurs.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error:
          'Clé API Gemini non configurée côté serveur. Ajoutez GEMINI_API_KEY dans Settings > Secrets.',
      });
    }

    const {
      title,
      category,
      locationZone,
      capacityGuests,
      currentDescription,
      includedServices,
      tone,
      extraNotes,
    } = req.body as {
      title?: string;
      category?: string;
      locationZone?: string;
      capacityGuests?: number;
      currentDescription?: string;
      includedServices?: Array<{ name?: string; details?: string }>;
      tone?: 'CORPORATE_B2B' | 'GALA_VIP' | 'CONFERENCE';
      extraNotes?: string;
    };

    if (!title?.trim()) {
      return res.status(400).json({ error: 'Indiquez le titre ou le thème de la prestation à décrire.' });
    }

    const toneLabel =
      tone === 'GALA_VIP'
        ? 'Élégant, exclusif, orienté prestige et expérience invités (Gala / VIP)'
        : tone === 'CONFERENCE'
          ? 'Structuré, technique, orienté fiabilité audiovisuelle et accueil conférenciers'
          : 'Professionnel, persuasif, orienté ROI et sérénité logistique B2B';

    const existingServicesText = Array.isArray(includedServices) && includedServices.length > 0
      ? includedServices.map((s) => `- ${s.name || ''}: ${s.details || ''}`).join('\n')
      : 'À structurer intégralement.';

    const promptText = [
      `Intitulé de la prestation : ${title.trim()}`,
      category ? `Catégorie : ${category}` : '',
      locationZone ? `Zone d’intervention : ${locationZone.trim()}` : '',
      capacityGuests ? `Capacité d’accueil : ${capacityGuests} participants` : '',
      `Registre éditorial souhaité : ${toneLabel}`,
      currentDescription ? `Description actuelle à enrichir : ${currentDescription.trim()}` : '',
      `Services inclus actuels :\n${existingServicesText}`,
      extraNotes ? `Précisions / points à mettre en avant : ${extraNotes.trim()}` : '',
      'Rédige une description commerciale irréprochable en français et détaille 4 à 6 postes concrets de services inclus (matériel, équipe, installation, suivi qualité).',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const jsonText = await generateWithRetry(ai, {
        model: MODEL_NAME,
        contents: promptText,
        config: {
          systemInstruction:
            'Tu es un directeur marketing événementiel B2B expert en rédaction de fiches catalogue haut de gamme pour l’Afrique de l’Ouest.',
          responseMimeType: 'application/json',
          responseSchema: PROVIDER_DESCRIBE_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const raw = JSON.parse(jsonText) as {
        headline?: string;
        description?: string;
        highlights?: string[];
        includedServices?: Array<{ name?: string; details?: string }>;
      };

      const stamp = Date.now();
      const normalizedServices: ProviderIncludedService[] = (
        Array.isArray(raw.includedServices) ? raw.includedServices : []
      )
        .slice(0, 8)
        .map((s, idx) => ({
          id: `ps-${stamp}-${idx + 1}`,
          name: (s.name || `Prestation ${idx + 1}`).trim(),
          details: (s.details || '').trim(),
        }));

      deps.addAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorSpace: actor.space === 'provider' ? 'provider' : 'intranet',
        action: 'AI_PROVIDER_DESCRIPTION_GENERATED',
        target: title.trim(),
        details: `Description événementielle IA générée (${normalizedServices.length} postes inclus).`,
        severity: 'INFO',
      });

      return res.json({
        proposal: {
          headline: (raw.headline || '').trim(),
          description: (raw.description || '').trim(),
          highlights: (Array.isArray(raw.highlights) ? raw.highlights : [])
            .map((h) => String(h || '').trim())
            .filter(Boolean)
            .slice(0, 5),
          includedServices: normalizedServices,
        },
      });
    } catch (err) {
      const { status, message } = getErrorStatusAndMessage(err);
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai/provider-schedule', async (req: Request, res: Response) => {
    const actor = requireAiBusinessActor(req, res);
    if (!actor) return;
    if (!canGenerateOffer(actor)) {
      return res.status(403).json({ error: 'Assistant planning prestataire réservé aux prestataires et organisateurs.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error:
          'Clé API Gemini non configurée côté serveur. Ajoutez GEMINI_API_KEY dans Settings > Secrets.',
      });
    }

    const {
      eventType,
      eventDate,
      eventLocation,
      guestCount,
      offerTitle,
      category,
      notes,
      teamSize,
      startHour,
      endHour,
    } = req.body as {
      eventType?: string;
      eventDate?: string;
      eventLocation?: string;
      guestCount?: number;
      offerTitle?: string;
      category?: string;
      notes?: string;
      teamSize?: number;
      startHour?: string;
      endHour?: string;
    };

    if (!eventType?.trim() && !offerTitle?.trim()) {
      return res.status(400).json({ error: 'Précisez le type d’événement ou la prestation à planifier.' });
    }

    const promptText = [
      `Prestation : ${(offerTitle || 'Prestation événementielle').trim()} (${category || 'Événementiel'})`,
      `Événement : ${(eventType || 'Événement B2B').trim()}`,
      eventDate ? `Date cible : ${eventDate}` : '',
      eventLocation ? `Lieu : ${eventLocation}` : '',
      guestCount ? `Volume participants : ${guestCount} invités` : '',
      teamSize ? `Effectif équipe disponible : ${teamSize} personnes` : '',
      startHour || endHour ? `Fenêtre client souhaitée : ${startHour || '09:00'} à ${endHour || '18:00'}` : '',
      notes ? `Contraintes & brief : ${notes.trim()}` : '',
      'Propose un planning d’exécution optimisé intégrant marges tampons (trafic Dakar/Diamniadio, installation, tests techniques/sécurité, déroulé live, démontage et debrief) avec responsables et points de contrôle.',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const jsonText = await generateWithRetry(ai, {
        model: MODEL_NAME,
        contents: promptText,
        config: {
          systemInstruction:
            'Tu es un régisseur général événementiel senior. Tu conçois des rétroplannings et feuilles de route réalistes, sans temps mort critique ni goulet d’étranglement logistique.',
          responseMimeType: 'application/json',
          responseSchema: PROVIDER_SCHEDULE_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const raw = JSON.parse(jsonText) as {
        summary?: string;
        recommendedCrewCount?: number;
        planningStartHour?: number;
        planningDurationHours?: number;
        phases?: Array<{
          timeSlot?: string;
          phaseLabel?: string;
          title?: string;
          ownerRole?: string;
          tasks?: string;
          checkpoint?: string;
        }>;
        logisticsRisks?: string[];
      };

      const stamp = Date.now();
      const phases: ProviderScheduleStep[] = (Array.isArray(raw.phases) ? raw.phases : [])
        .slice(0, 10)
        .map((p, idx) => ({
          id: `sch-${stamp}-${idx + 1}`,
          timeSlot: (p.timeSlot || `Étape ${idx + 1}`).trim(),
          phaseLabel: (p.phaseLabel || 'Exécution').trim(),
          title: (p.title || `Phase ${idx + 1}`).trim(),
          ownerRole: (p.ownerRole || 'Chef de projet').trim(),
          tasks: (p.tasks || '').trim(),
          checkpoint: (p.checkpoint || 'Validation régisseur').trim(),
        }));

      const validDate =
        eventDate && /^\d{4}-\d{2}-\d{2}$/.test(eventDate.trim())
          ? eventDate.trim()
          : new Date().toISOString().slice(0, 10);

      const planningStartHour = Math.max(8, Math.min(19, Math.round(Number(raw.planningStartHour ?? 9))));
      const planningDurationHours = Math.max(1, Math.min(8, Math.round(Number(raw.planningDurationHours ?? 4))));
      const recommendedCrewCount = Math.max(1, Math.min(100, Math.round(Number(raw.recommendedCrewCount ?? (teamSize || 4)))));

      deps.addAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorSpace: actor.space === 'provider' ? 'provider' : 'intranet',
        action: 'AI_PROVIDER_SCHEDULE_GENERATED',
        target: `${eventType || offerTitle || 'Prestation'} (${validDate})`,
        details: `Planning optimisé IA généré (${phases.length} phases, équipe ${recommendedCrewCount} pers.).`,
        severity: 'INFO',
      });

      return res.json({
        schedule: {
          summary: (raw.summary || '').trim(),
          recommendedCrewCount,
          planningDate: validDate,
          planningStartHour,
          planningDurationHours,
          phases,
          logisticsRisks: (Array.isArray(raw.logisticsRisks) ? raw.logisticsRisks : [])
            .map((r) => String(r || '').trim())
            .filter(Boolean)
            .slice(0, 5),
        },
      });
    } catch (err) {
      const { status, message } = getErrorStatusAndMessage(err);
      return res.status(status).json({ error: message });
    }
  });
}
