import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import type { Express, Request, Response } from 'express';
import type {
  LearningArtifactKind,
  LearningAudioBriefing,
  LearningAudioSegment,
  LearningChatMessage,
  LearningChatMode,
  LearningCitation,
  LearningCompetencyTracker,
  LearningFlashcard,
  LearningNotebookRecord,
  LearningOverviewPayload,
  LearningQuizQuestion,
  LearningResearchNote,
  LearningSourceChunk,
  LearningSourceRecord,
  LearningSourceType,
  LearningStudyArtifact,
  LearningWorkflowStage,
} from '../src/types.js';
import { getCahierCollections } from './cahierModules.js';
import { registerModulePersistence } from './persistence.js';

export interface LearningActorContext {
  id: string;
  space: 'intranet' | 'accounting' | 'learner' | 'instructor' | 'provider' | 'client' | 'superadmin';
  role: string;
  name: string;
  email: string;
  organizationId: string;
  organizationName: string;
}

export interface RegisterLearningStudioDeps {
  getActiveActor: (req: Request) => LearningActorContext | null;
  resolveTokenActor?: (req: Request) => LearningActorContext | null;
  addAuditLog: (entry: {
    actorId: string;
    actorName: string;
    actorSpace: LearningActorContext['space'];
    action: string;
    target: string;
    details: string;
    severity: 'INFO' | 'WARNING' | 'CRITICAL';
  }) => void;
}

const TEXT_MODEL = 'gemini-4-hydrogen';
const TTS_DUO_MODEL = 'gemini-3.8-flash-tts';
const TTS_SOLO_MODEL = 'gemini-3.8-flash-lite-tts';

const notebooksStore: LearningNotebookRecord[] = [];
const audioBinaryStore = new Map<string, Buffer>();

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

function getGeminiError(err: unknown): { status: number; message: string } {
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
      message: 'Clé API Gemini invalide ou refusée. Vérifiez GEMINI_API_KEY dans Settings > Secrets.',
    };
  }
  if (lower.includes('permission_denied') || parsedStatus === 403) {
    return {
      status: 403,
      message: 'Accès refusé par l’API Gemini (403). Vérifiez votre clé API dans Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || parsedStatus === 429) {
    return {
      status: 429,
      message: 'Quota Gemini dépassé (429). Réessayez dans un instant.',
    };
  }
  if (lower.includes('not_found') || parsedStatus === 404) {
    return {
      status: 404,
      message: `Modèle Gemini indisponible : ${raw}`,
    };
  }
  return {
    status: parsedStatus >= 400 && parsedStatus < 600 ? parsedStatus : 502,
    message: `Erreur du moteur IA : ${raw}`,
  };
}

const FALLBACK_TEXT_MODEL = 'gemini-2.5-flash';

async function generateTextWithRetry(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI['models']['generateContent']>[0],
): Promise<string> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    const modelToUse = attempt >= 1 ? FALLBACK_TEXT_MODEL : params.model;
    try {
      const response = await ai.models.generateContent({
        ...params,
        model: modelToUse,
      });
      const text = (response.text ?? '').trim();
      if (!text) {
        throw new Error('Réponse vide retournée par Gemini.');
      }
      return text;
    } catch (err) {
      lastErr = err;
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
      await new Promise((r) => setTimeout(r, 450 * Math.pow(2, attempt)));
    }
  }
  throw lastErr;
}

// ============================================================================
// CHUNKING & HYBRID RAG RETRIEVAL
// ============================================================================

function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
}

function buildSourceChunks(sourceId: string, rawText: string, defaultSection = 'Extrait'): LearningSourceChunk[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const paragraphs = normalized.split(/\n{2,}/);
  const chunks: LearningSourceChunk[] = [];
  let buffer = '';
  let currentSection = defaultSection;
  let idx = 1;

  const flush = () => {
    const trimmed = buffer.trim();
    if (!trimmed) return;
    chunks.push({
      id: `${sourceId}-chk-${idx}`,
      sourceId,
      index: idx,
      sectionLabel: currentSection,
      content: trimmed,
      charCount: trimmed.length,
    });
    idx += 1;
    // keep lightweight 140-char overlap tail for cross-boundary continuity
    buffer = trimmed.length > 180 ? trimmed.slice(-140) : '';
  };

  for (const para of paragraphs) {
    const cleanPara = para.trim();
    if (!cleanPara) continue;
    const headingMatch = cleanPara.match(/^(?:#{1,3}\s+|Section\s+\d+\s*[:—-]|Page\s+\d+\s*[:—-])(.{2,80})$/im);
    if (headingMatch && cleanPara.length < 110) {
      if (buffer.trim().length > 260) flush();
      currentSection = cleanPara.replace(/^#{1,3}\s+/, '').slice(0, 72);
    }

    if (buffer.length + cleanPara.length + 2 > 950 && buffer.trim().length > 220) {
      flush();
    }
    buffer = buffer ? `${buffer}\n\n${cleanPara}` : cleanPara;

    while (buffer.length > 1150) {
      const slicePoint = buffer.lastIndexOf('.', 920);
      const cutAt = slicePoint > 420 ? slicePoint + 1 : 900;
      const head = buffer.slice(0, cutAt).trim();
      chunks.push({
        id: `${sourceId}-chk-${idx}`,
        sourceId,
        index: idx,
        sectionLabel: currentSection,
        content: head,
        charCount: head.length,
      });
      idx += 1;
      buffer = buffer.slice(Math.max(0, cutAt - 140)).trim();
    }
  }
  flush();

  return chunks;
}

const FRENCH_STOPWORDS = new Set([
  'le', 'la', 'les', 'un', 'une', 'des', 'du', 'de', 'd', 'et', 'ou', 'en', 'dans', 'pour',
  'par', 'sur', 'avec', 'sans', 'sous', 'ce', 'cet', 'cette', 'ces', 'qui', 'que', 'quoi',
  'dont', 'est', 'sont', 'etre', 'avoir', 'au', 'aux', 'se', 'sa', 'son', 'ses', 'leur',
  'leurs', 'nous', 'vous', 'ils', 'elles', 'je', 'tu', 'il', 'elle', 'on', 'plus', 'moins',
  'pas', 'ne', 'comment', 'pourquoi', 'quel', 'quelle', 'quels', 'quelles', 'tout', 'tous',
  'toutes', 'the', 'and', 'for', 'with', 'from', 'that', 'this', 'what', 'how',
]);

function tokenizeQuery(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 && !FRENCH_STOPWORDS.has(t));
}

function retrieveGroundedChunks(
  sources: LearningSourceRecord[],
  query: string,
  mode: LearningChatMode,
  maxTotalChars = 26000,
): Array<{ source: LearningSourceRecord; chunk: LearningSourceChunk; score: number }> {
  const totalRawChars = sources.reduce((acc, s) => acc + s.rawText.length, 0);
  const allEntries: Array<{ source: LearningSourceRecord; chunk: LearningSourceChunk; score: number }> = [];

  if (totalRawChars <= maxTotalChars) {
    // Small/medium curated corpus fits cleanly in full without truncation
    for (const source of sources) {
      for (const chunk of source.chunks) {
        allEntries.push({ source, chunk, score: 100 });
      }
    }
    return allEntries;
  }

  const tokens = tokenizeQuery(query);
  for (const source of sources) {
    for (const chunk of source.chunks) {
      const normalizedContent = `${chunk.sectionLabel} ${chunk.content}`
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      let score = 0;
      for (const tok of tokens) {
        let pos = normalizedContent.indexOf(tok);
        let hits = 0;
        while (pos !== -1 && hits < 5) {
          hits += 1;
          pos = normalizedContent.indexOf(tok, pos + tok.length);
        }
        score += hits * (tok.length > 5 ? 3 : 2);
      }
      // Slight positional boost for introductory overview chunks
      if (chunk.index <= 2) score += 1.5;
      allEntries.push({ source, chunk, score });
    }
  }

  const picked = new Map<string, { source: LearningSourceRecord; chunk: LearningSourceChunk; score: number }>();

  // For comparison / cross-source / strict grounding, ensure at least top 2 chunks from EACH source
  const minPerSource = mode === 'COMPARER_SOURCES' || mode === 'TRANSVERSAL' ? 3 : 2;
  for (const source of sources) {
    const perSourceSorted = allEntries
      .filter((e) => e.source.id === source.id)
      .sort((a, b) => b.score - a.score || a.chunk.index - b.chunk.index)
      .slice(0, minPerSource);
    for (const item of perSourceSorted) {
      picked.set(item.chunk.id, item);
    }
  }

  const globalSorted = [...allEntries].sort((a, b) => b.score - a.score);
  let usedChars = Array.from(picked.values()).reduce((sum, item) => sum + item.chunk.charCount, 0);
  for (const item of globalSorted) {
    if (picked.has(item.chunk.id)) continue;
    if (usedChars + item.chunk.charCount > maxTotalChars) break;
    picked.set(item.chunk.id, item);
    usedChars += item.chunk.charCount;
  }

  return Array.from(picked.values()).sort(
    (a, b) => a.source.id.localeCompare(b.source.id) || a.chunk.index - b.chunk.index,
  );
}

// ============================================================================
// SSRF-SAFE URL & YOUTUBE INGESTION
// ============================================================================

function isPrivateOrDisallowedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // Cloud metadata & link-local
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
    if (a === 192 && b === 168) return true; // RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // Multicast / reserved
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fe80:')) return true; // Link-local
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // Unique local
    if (lower.startsWith('::ffff:')) {
      const mapped = lower.slice(7);
      if (net.isIPv4(mapped)) return isPrivateOrDisallowedIp(mapped);
    }
    return false;
  }
  return true;
}

async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('URL invalide. Vérifiez le format (ex: https://exemple.com/article).');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Seuls les protocoles HTTP et HTTPS sont autorisés.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Les identifiants intégrés dans l’URL ne sont pas autorisés.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('Hôte réseau privé ou interne non autorisé.');
  }
  if (net.isIP(hostname)) {
    if (isPrivateOrDisallowedIp(hostname)) {
      throw new Error('Adresse IP privée ou réservée interdite.');
    }
    return parsed;
  }
  const addresses = await dns.lookup(hostname, { all: true });
  if (!addresses.length) {
    throw new Error('Impossible de résoudre le nom de domaine fourni.');
  }
  for (const addr of addresses) {
    if (isPrivateOrDisallowedIp(addr.address)) {
      throw new Error('Le domaine cible pointe vers une adresse réseau privée non autorisée.');
    }
  }
  return parsed;
}

async function fetchExternalUrlSafely(rawUrl: string): Promise<{ finalUrl: string; htmlOrText: string; contentType: string }> {
  let currentUrl = await assertSafeExternalUrl(rawUrl);

  for (let redirects = 0; redirects < 3; redirects++) {
    const response = await fetch(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
      headers: {
        'User-Agent': 'Teranex-Learning-Fetcher/1.0 (+https://teranga-prestige.sn)',
        Accept: 'text/html,application/xhtml+xml,text/plain,application/json;q=0.9',
      },
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) break;
      const resolvedNext = new URL(location, currentUrl).toString();
      currentUrl = await assertSafeExternalUrl(resolvedNext);
      continue;
    }

    if (!response.ok) {
      throw new Error(`Le site distant a retourné le statut HTTP ${response.status}.`);
    }

    const contentType = (response.headers.get('content-type') || 'text/plain').toLowerCase();
    const text = await response.text();
    const capped = text.slice(0, 1_500_000);
    return {
      finalUrl: currentUrl.toString(),
      htmlOrText: capped,
      contentType,
    };
  }
  throw new Error('Trop de redirections HTTP lors du chargement de la source.');
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

function extractReadableTextFromHtml(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]).replace(/\s+/g, ' ').trim() : '';

  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<\/(p|div|h1|h2|h3|h4|li|tr|section|article|blockquote)>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const text = decodeHtmlEntities(stripped)
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { title, text };
}

function extractYoutubeVideoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (host === 'youtu.be') {
      return parsed.pathname.slice(1).split('/')[0] || null;
    }
    if (host.endsWith('youtube.com')) {
      if (parsed.pathname.startsWith('/watch')) {
        return parsed.searchParams.get('v');
      }
      const parts = parsed.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
        return parts[1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

// ============================================================================
// STARTER GOAL-ORIENTED NOTEBOOKS (SEED PER ORG)
// ============================================================================

function makeStarterSource(
  notebookId: string,
  idx: number,
  input: {
    title: string;
    type: LearningSourceType;
    authorOrOrigin: string;
    url?: string;
    summary: string;
    rawText: string;
    qualityScore: number;
  },
): LearningSourceRecord {
  const id = `${notebookId}-src-${idx}`;
  const chunks = buildSourceChunks(id, input.rawText, input.title);
  return {
    id,
    notebookId,
    title: input.title,
    type: input.type,
    authorOrOrigin: input.authorOrOrigin,
    url: input.url,
    summary: input.summary,
    rawText: input.rawText,
    wordCount: countWords(input.rawText),
    chunksCount: chunks.length,
    chunks,
    qualityScore: input.qualityScore,
    addedByUserId: 'system-seed',
    addedByName: 'Bibliothèque Teranex',
    createdAt: '2026-11-18T09:00:00Z',
  };
}

function createStarterNotebooksForOrg(
  organizationId: string,
  ownerUserId: string,
  ownerName: string,
): LearningNotebookRecord[] {
  const stamp = organizationId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 18) || 'org';

  // Carnet 1 : SQL & Analyse de données (exactement aligné avec l'exemple du cahier des charges)
  const nb1Id = `nb-${stamp}-sql-data`;
  const nb1Sources: LearningSourceRecord[] = [
    makeStarterSource(nb1Id, 1, {
      title: 'Documentation SQL PostgreSQL — CTE, Jointures & Fenêtrage',
      type: 'DOC_TECHNIQUE',
      authorOrOrigin: 'Référentiel Ingénierie Data PostgreSQL',
      summary: 'Guide technique de référence sur les jointures relationnelles (INNER, LEFT), les CTE (WITH) et les fonctions de fenêtrage analytiques (OVER, PARTITION BY, RANK).',
      qualityScore: 96,
      rawText: [
        'Section 1 : Fondamentaux des jointures relationnelles',
        'En SQL analytique, INNER JOIN ne conserve que les lignes ayant une correspondance dans les deux tables. À l’inverse, LEFT JOIN préserve l’intégralité des lignes de la table de gauche même en l’absence de correspondance à droite (valeurs NULL). Une erreur fréquente des débutants consiste à filtrer sur une colonne de la table droite dans la clause WHERE après un LEFT JOIN, ce qui annule l’effet du LEFT JOIN et le transforme silencieusement en INNER JOIN.',
        '',
        'Section 2 : Lisibilité avec les CTE (Common Table Expressions)',
        'La clause WITH permet de décomposer une requête complexe en étapes nommées et testables. Pour un Data Analyst, les CTE remplacent avantageusement les sous-requêtes imbriquées car elles séparent la préparation des données (nettoyage, dédoublonnage) du calcul final des indicateurs.',
        '',
        'Section 3 : Fonctions de fenêtrage (Window Functions)',
        'Contrairement à GROUP BY qui réduit le nombre de lignes, une fonction de fenêtrage calcule une agrégation ou un classement sur une fenêtre de lignes tout en conservant le grain individuel. Exemple : SUM(montant) OVER (PARTITION BY departement ORDER BY date_facture) calcule un cumul progressif par département sans écraser les lignes de détail. ROW_NUMBER() et DENSE_RANK() sont essentiels pour dédoublonner ou identifier le top 3 par catégorie.',
      ].join('\n'),
    }),
    makeStarterSource(nb1Id, 2, {
      title: 'Notes de cours — Modélisation en Étoile & Qualité Data Analyst',
      type: 'NOTES_COURS',
      authorOrOrigin: 'Institut Teranga Formation · Cohorte Data',
      summary: 'Cours structuré sur la séparation tables de faits / dimensions, la gestion des valeurs nulles et les compétences indispensables du Data Analyst.',
      qualityScore: 92,
      rawText: [
        'Section 1 : Prérequis et modélisation en étoile',
        'Avant d’écrire du SQL avancé ou de bâtir un tableau de bord Power BI, l’analyste doit comprendre le schéma en étoile : une table de faits centrale (ventes, inscriptions, écritures comptables) reliée à des tables de dimensions descriptives (temps, client, produit, agence). Ce modèle garantit des calculs fiables sans double comptage.',
        '',
        'Section 2 : Compétences essentielles du Data Analyst moderne',
        'Un Data Analyst opérationnel maîtrise trois piliers : (1) l’extraction et la transformation fiable des données via SQL (requêtes, jointures, qualité des données), (2) la compréhension métier pour traduire une question de direction en KPI vérifiable, et (3) la restitution claire via Power BI ou Excel sans surcharger les visuels.',
        '',
        'Section 3 : Pièges fréquents sur les métriques',
        'Toujours vérifier la granularité avant d’agréger : additionner une colonne de montant après une jointure 1-à-plusieurs gonfle artificiellement le chiffre d’affaires. Utiliser COALESCE() pour traiter explicitement les valeurs NULL dans les moyennes et ratios.',
      ].join('\n'),
    }),
    makeStarterSource(nb1Id, 3, {
      title: 'Rapport Comparatif — SQL, Excel & Power BI en Entreprise',
      type: 'RAPPORT',
      authorOrOrigin: 'Observatoire Compétences Numériques UEMOA 2026',
      summary: 'Comparaison terrain sur l’usage complémentaire d’Excel, SQL et Power BI dans les équipes finance et opérations.',
      qualityScore: 94,
      rawText: [
        'Section 1 : Complémentarité plutôt que concurrence',
        'Bien que certains managers opposent Excel à Power BI ou SQL, les études terrain montrent qu’ils couvrent des maillons différents : SQL interroge et fiabilise la donnée source à grande échelle (millions de lignes) ; Power BI automatise les tableaux de bord récurrents et le modèle relationnel ; Excel reste irremplaçable pour la simulation financière rapide et le contrôle ponctuel.',
        '',
        'Section 2 : Consensus et divergences sur la montée en compétence',
        'Les trois référentiels s’accordent sur le fait que SQL et l’esprit critique sur la qualité des données constituent le socle non négociable d’un Data Analyst. En revanche, ce rapport sectoriel met davantage l’accent sur la narration métier (data storytelling) et la gouvernance des accès que les manuels purement techniques, qui privilégient l’optimisation des index et plans d’exécution.',
        '',
        'Section 3 : Recommandation d’apprentissage progressif',
        'Commencer par maîtriser SELECT, WHERE, GROUP BY et LEFT JOIN sur des cas réels, puis apprendre la modélisation en étoile dans Power BI avant d’aborder les fonctions de fenêtrage et le DAX avancé.',
      ].join('\n'),
    }),
  ];

  const nb1: LearningNotebookRecord = {
    id: nb1Id,
    organizationId,
    ownerUserId,
    ownerName,
    isSharedWithOrg: true,
    title: 'Apprentissage du SQL & Analyse de Données',
    domain: 'Data & Business Intelligence',
    objective: 'Maîtriser SQL analytique, modélisation en étoile et complémentarité SQL / Excel / Power BI pour produire des indicateurs fiables.',
    targetOutcome: 'Réussir le quiz de révision (score >= 85%) et concevoir un tableau de bord KPI sans erreur de jointure.',
    currentWorkflowStage: 'COMPARER',
    completedStages: ['COLLECTER', 'ORGANISER', 'QUESTIONS_GLOBALES', 'THEMES_CLES'],
    sources: nb1Sources,
    messages: [
      {
        id: `${nb1Id}-msg-1`,
        role: 'assistant',
        mode: 'RAG_STRICT',
        content:
          'Carnet initialisé autour de votre objectif **Apprentissage du SQL & Analyse de Données**. Trois sources complémentaires sont indexées (Documentation SQL, Notes de cours Modélisation, Rapport comparatif SQL/Excel/Power BI).\n\nVous pouvez immédiatement :\n- Demander les **5 concepts clés pour débutant**\n- Activer le mode **Tuteur Pas-à-Pas** pour apprendre concept par concept\n- Lancer une **Comparaison multi-sources** ou générer un **Quiz progressif** et une **Synthèse Audio**.',
        sourceIdsUsed: nb1Sources.map((s) => s.id),
        citations: [
          {
            sourceId: nb1Sources[0].id,
            sourceTitle: nb1Sources[0].title,
            sourceType: nb1Sources[0].type,
            sectionLabel: 'Section 1 : Fondamentaux des jointures',
            excerpt: 'Filtrer sur la table droite dans WHERE après un LEFT JOIN annule l’effet du LEFT JOIN.',
          },
          {
            sourceId: nb1Sources[2].id,
            sourceTitle: nb1Sources[2].title,
            sourceType: nb1Sources[2].type,
            sectionLabel: 'Section 2 : Consensus et divergences',
            excerpt: 'SQL et l’esprit critique sur la qualité des données constituent le socle non négociable d’un Data Analyst.',
          },
        ],
        followUpPrompts: [
          'Expliquer les 5 concepts clés de ces sources, comme si j’étais débutant.',
          'Comparez la manière dont ces 3 sources abordent les compétences d’un Data Analyst.',
          'Enseigne-moi les jointures et fonctions de fenêtrage étape par étape.',
        ],
        createdAt: '2026-11-18T09:05:00Z',
      },
    ],
    artifacts: [
      {
        id: `${nb1Id}-art-flash-1`,
        kind: 'FLASHCARDS',
        title: 'Cartes mémo — Fondamentaux SQL & Modélisation',
        contentMarkdown: 'Jeu initial de révision active extrait des 3 sources du carnet.',
        sourceTitles: nb1Sources.map((s) => s.title),
        flashcards: [
          {
            id: 'fc-sql-1',
            front: 'Quel piège transforme un LEFT JOIN en INNER JOIN sans message d’erreur ?',
            back: 'Ajouter une condition sur une colonne de la table de droite dans la clause WHERE au lieu de la clause ON.',
            hint: 'Pensez aux valeurs NULL filtrées après la jointure.',
            sourceTitle: nb1Sources[0].title,
            status: 'EN_COURS',
          },
          {
            id: 'fc-sql-2',
            front: 'Quelle différence clé sépare GROUP BY d’une fonction de fenêtrage (OVER) ?',
            back: 'GROUP BY agrège et réduit le nombre de lignes retournées, tandis que OVER calcule sur une fenêtre tout en conservant chaque ligne individuelle.',
            hint: 'Granularité des lignes conservée.',
            sourceTitle: nb1Sources[0].title,
            status: 'MAITRISE',
          },
          {
            id: 'fc-sql-3',
            front: 'À quoi sert un schéma en étoile avant de créer des visuels Power BI ?',
            back: 'Séparer une table de faits numérique centrale des tables de dimensions descriptives pour éviter les doubles comptages.',
            hint: 'Faits vs Dimensions.',
            sourceTitle: nb1Sources[1].title,
            status: 'A_REVOIR',
          },
          {
            id: 'fc-sql-4',
            front: 'Comment SQL, Excel et Power BI se complètent-ils selon le rapport sectoriel ?',
            back: 'SQL extrait et fiabilise à grande échelle, Power BI automatise les tableaux de bord récurrents, Excel sert aux simulations financières rapides.',
            hint: 'Trois maillons complémentaires.',
            sourceTitle: nb1Sources[2].title,
            status: 'A_REVOIR',
          },
        ],
        createdAt: '2026-11-18T09:10:00Z',
        updatedAt: '2026-11-18T09:10:00Z',
      },
    ],
    notes: [
      {
        id: `${nb1Id}-note-1`,
        title: 'Règle d’or anti-double comptage',
        content: 'Toujours contrôler la cardinalité (1-n vs n-n) des tables avant d’exécuter un SUM() après un JOIN. Isoler l’agrégation dans une CTE dédiée.',
        category: 'INSIGHT',
        pinned: true,
        sourceTitles: [nb1Sources[0].title, nb1Sources[1].title],
        createdAt: '2026-11-18T09:15:00Z',
        updatedAt: '2026-11-18T09:15:00Z',
      },
    ],
    audioBriefings: [],
    competency: {
      masteredConcepts: [
        'Distinction INNER JOIN vs LEFT JOIN',
        'Rôle de lisibilité des CTE (WITH)',
        'Fonctions de fenêtrage OVER (PARTITION BY)',
      ],
      missingConcepts: [
        'Gestion explicite des valeurs NULL via COALESCE()',
        'Choix entre ROW_NUMBER() et DENSE_RANK() en dédoublonnage',
        'Optimisation des plans d’exécution & indexation',
      ],
      overlappingConcepts: [
        'Qualité des données & contrôle de granularité (cité dans les 3 sources)',
        'Complémentarité SQL + modélisation métier + restitution BI',
      ],
      nextTopics: [
        'Exercices pratiques de dédoublonnage avec CTE + ROW_NUMBER()',
        'Modélisation en étoile appliquée aux données commerciales FCFA',
      ],
      practicePrompts: [
        'Crée un quiz SQL progressif de 15 questions du niveau débutant à avancé.',
        'Remets en question l’idée qu’Excel doit être entièrement remplacé par Power BI.',
      ],
      readinessPct: 62,
      updatedAt: '2026-11-18T09:20:00Z',
    },
    createdAt: '2026-11-18T09:00:00Z',
    updatedAt: '2026-11-18T09:20:00Z',
  };

  // Carnet 2 : Gouvernance SYSCOHADA & Marchés Publics UEMOA
  const nb2Id = `nb-${stamp}-syscohada-audit`;
  const nb2Sources: LearningSourceRecord[] = [
    makeStarterSource(nb2Id, 1, {
      title: 'Manuel Pratique — Clôture SYSCOHADA Révisé & Piste d’Audit',
      type: 'LIVRE',
      authorOrOrigin: 'Éditions Comptables UEMOA',
      summary: 'Procédures de révision des comptes de tiers (401/411), cut-off, TVA collectée/déductible et justification des immobilisations.',
      qualityScore: 95,
      rawText: [
        'Section 1 : Principe de séparation des exercices (Cut-off)',
        'Selon le SYSCOHADA révisé, chaque produit et chaque charge doit être rattaché à l’exercice qui le concerne indépendamment de sa date d’encaissement ou de décaissement. Les factures non parvenues (FNP) et charges constatées d’avance (CCA) doivent être documentées par des bons de livraison ou ordres de mission validés.',
        '',
        'Section 2 : Rapprochement tiers et TVA (DGID)',
        'Les comptes clients (411) et fournisseurs (401) doivent être lettrés mensuellement. Toute créance supérieure à 12 mois fait l’objet d’une analyse de provision pour dépréciation. En matière de TVA, l’exigibilité sur les prestations de services suit strictement le régime applicable et doit concorder avec les déclarations mensuelles.',
      ].join('\n'),
    }),
    makeStarterSource(nb2Id, 2, {
      title: 'Rapport d’Audit Interne — Contrôle des Ordres de Mission & Dépenses',
      type: 'RAPPORT',
      authorOrOrigin: 'Direction Contrôle & Audit Interne',
      summary: 'Recommandations issues des audits annuels sur la justification des avances de mission, l’archivage GED et la séparation des tâches.',
      qualityScore: 91,
      rawText: [
        'Section 1 : Séparation des fonctions (DAGE / Ordonnateur / Comptable)',
        'Un point critique relevé lors des audits concerne le cumul entre l’initiation d’une dépense, le visa budgétaire et la liquidation comptable. La gouvernance impose trois niveaux de visa distincts avec horodatage et archivage des pièces justificatives au coffre-fort GED.',
        '',
        'Section 2 : Apurement des avances de mission',
        'Aucune nouvelle avance de per diem ne doit être débloquée tant que le rapport de mission précédent et les reçus d’hébergement ou de péage n’ont pas été déposés et rapprochés en comptabilité sous 7 jours ouvrés.',
      ].join('\n'),
    }),
  ];

  const nb2: LearningNotebookRecord = {
    id: nb2Id,
    organizationId,
    ownerUserId,
    ownerName,
    isSharedWithOrg: true,
    title: 'Conformité SYSCOHADA & Audit des Dépenses',
    domain: 'Finance, Audit & Gouvernance',
    objective: 'Sécuriser les contrôles de clôture comptable SYSCOHADA et l’audit des circuits d’engagement et de mission.',
    targetOutcome: 'Disposer d’une checklist d’audit prête et réussir l’évaluation de conformité interne.',
    currentWorkflowStage: 'QUESTIONS_GLOBALES',
    completedStages: ['COLLECTER', 'ORGANISER'],
    sources: nb2Sources,
    messages: [],
    artifacts: [],
    notes: [],
    audioBriefings: [],
    competency: {
      masteredConcepts: ['Séparation des exercices (Cut-off)', 'Lettrage mensuel 401 / 411'],
      missingConcepts: ['Traitement des provisions sur créances douteuses > 12 mois', 'Rapprochement automatique GED & écritures de mission'],
      overlappingConcepts: ['Traçabilité documentaire obligatoire avant validation financière'],
      nextTopics: ['Comparer les exigences du Manuel SYSCOHADA avec les constats du Rapport d’Audit'],
      practicePrompts: [
        'Quelles affirmations sur le contrôle des pièces sont étayées par les deux sources ?',
        'Génère une FAQ de conformité clôture & missions basée uniquement sur ces sources.',
      ],
      readinessPct: 45,
      updatedAt: '2026-11-18T10:00:00Z',
    },
    createdAt: '2026-11-18T10:00:00Z',
    updatedAt: '2026-11-18T10:00:00Z',
  };

  return [nb1, nb2];
}

function ensureOrgStarterNotebooks(actor: LearningActorContext): void {
  const existing = notebooksStore.filter((nb) => nb.organizationId === actor.organizationId);
  if (existing.length > 0) return;
  const seeded = createStarterNotebooksForOrg(actor.organizationId, actor.id, actor.name);
  notebooksStore.push(...seeded);
}

// ============================================================================
// STRUCTURED SCHEMAS FOR GEMINI
// ============================================================================

const RAG_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    answer: {
      type: Type.STRING,
      description: 'Réponse claire, structurée en Markdown léger (listes, gras, titres courts) rédigée en français professionnel.',
    },
    citations: {
      type: Type.ARRAY,
      description: 'Citations précises reliant chaque affirmation importante à sa source exacte.',
      items: {
        type: Type.OBJECT,
        properties: {
          sourceTitle: { type: Type.STRING, description: 'Titre exact de la source citée.' },
          sectionLabel: { type: Type.STRING, description: 'Section ou repère dans la source.' },
          excerpt: { type: Type.STRING, description: 'Courte citation ou passage fidèle justifiant l’affirmation (15 à 35 mots).' },
        },
        required: ['sourceTitle', 'sectionLabel', 'excerpt'],
      },
    },
    verifiedMultiSourceClaims: {
      type: Type.ARRAY,
      description: 'Affirmations étayées simultanément par au moins 2 sources distinctes (si pertinent).',
      items: {
        type: Type.OBJECT,
        properties: {
          claim: { type: Type.STRING, description: 'Affirmation corroborée par plusieurs sources.' },
          sourceTitles: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['claim', 'sourceTitles'],
      },
    },
    criticalQuestions: {
      type: Type.ARRAY,
      description: '2 à 3 questions stimulantes, hypothèses implicites ou angles manquants identifiés.',
      items: { type: Type.STRING },
    },
    tutorCheckQuestion: {
      type: Type.STRING,
      description: 'En mode Tuteur Pas-à-Pas uniquement : une question courte de vérification de compréhension posée à l’apprenant avant de passer au concept suivant.',
    },
    followUpPrompts: {
      type: Type.ARRAY,
      description: '3 suggestions pertinentes de prochaine question à poser.',
      items: { type: Type.STRING },
    },
  },
  required: ['answer', 'citations', 'followUpPrompts'],
};

const FLASHCARDS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    summaryMarkdown: { type: Type.STRING },
    cards: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          front: { type: Type.STRING, description: 'Question ou concept au recto.' },
          back: { type: Type.STRING, description: 'Réponse claire et précise au verso.' },
          hint: { type: Type.STRING, description: 'Indice court facultatif.' },
          sourceTitle: { type: Type.STRING, description: 'Titre exact de la source correspondante.' },
        },
        required: ['front', 'back', 'sourceTitle'],
      },
    },
  },
  required: ['title', 'summaryMarkdown', 'cards'],
};

const QUIZ_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    summaryMarkdown: { type: Type.STRING },
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          difficulty: { type: Type.STRING, description: 'DEBUTANT | INTERMEDIAIRE | AVANCE' },
          question: { type: Type.STRING },
          options: {
            type: Type.ARRAY,
            description: 'Exactement 4 propositions distinctes.',
            items: { type: Type.STRING },
          },
          correctIndex: { type: Type.INTEGER, description: 'Index (0 à 3) de la bonne réponse.' },
          explanation: { type: Type.STRING, description: 'Explication pédagogique sourcée.' },
          sourceTitle: { type: Type.STRING, description: 'Titre exact de la source de référence.' },
        },
        required: ['difficulty', 'question', 'options', 'correctIndex', 'explanation', 'sourceTitle'],
      },
    },
  },
  required: ['title', 'summaryMarkdown', 'questions'],
};

const COMPETENCY_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    masteredConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
    missingConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
    overlappingConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
    nextTopics: { type: Type.ARRAY, items: { type: Type.STRING } },
    practicePrompts: { type: Type.ARRAY, items: { type: Type.STRING } },
    readinessPct: { type: Type.INTEGER, description: 'Score de maîtrise estimé entre 10 et 100.' },
  },
  required: [
    'masteredConcepts',
    'missingConcepts',
    'overlappingConcepts',
    'nextTopics',
    'practicePrompts',
    'readinessPct',
  ],
};

const AUDIO_SCRIPT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: 'Titre engageant de la synthèse audio.' },
    durationLabel: { type: Type.STRING, description: 'Durée estimée lisible (ex: "2 min 15 s").' },
    segments: {
      type: Type.ARRAY,
      description: '8 à 12 répliques naturelles fidèles aux sources.',
      items: {
        type: Type.OBJECT,
        properties: {
          speaker: { type: Type.STRING, description: 'Amina ou Moussa (ou Amina uniquement si solo).' },
          text: { type: Type.STRING, description: 'Réplique fluide orale en français.' },
        },
        required: ['speaker', 'text'],
      },
    },
  },
  required: ['title', 'durationLabel', 'segments'],
};

// ============================================================================
// MODULE REGISTRATION
// ============================================================================

export function registerLearningStudioModule(
  app: Express,
  deps: RegisterLearningStudioDeps,
): void {
  function requireLearningActor(req: Request, res: Response): LearningActorContext | null {
    const actor = deps.getActiveActor(req) || deps.resolveTokenActor?.(req) || null;
    if (!actor) {
      res.status(401).json({ error: 'Authentification requise pour accéder à Documentation & Apprentissage.' });
      return null;
    }
    if (actor.space === 'superadmin') {
      res.status(403).json({
        error: 'Accès interdit au Superadmin : le module Documentation & Apprentissage est réservé aux organisations et apprenants.',
      });
      return null;
    }
    if (actor.space === 'accounting' && actor.role === 'READ_ONLY') {
      res.status(403).json({
        error: 'Accès restreint : le profil Audit Externe (lecture seule) n’a pas accès à Documentation & Apprentissage.',
      });
      return null;
    }
    return actor;
  }

  function getAccessibleNotebooks(actor: LearningActorContext): LearningNotebookRecord[] {
    return notebooksStore.filter(
      (nb) =>
        nb.organizationId === actor.organizationId &&
        (nb.ownerUserId === actor.id || nb.isSharedWithOrg),
    );
  }

  function findNotebookForActor(actor: LearningActorContext, notebookId: string): LearningNotebookRecord | null {
    const list = getAccessibleNotebooks(actor);
    return list.find((nb) => nb.id === notebookId) || null;
  }

  function sanitizeNotebookForResponse(nb: LearningNotebookRecord): LearningNotebookRecord {
    return {
      ...nb,
      audioBriefings: nb.audioBriefings.map((b) => ({
        ...b,
        hasAudio: audioBinaryStore.has(b.id) || b.hasAudio,
      })),
    };
  }

  function buildOverviewPayload(actor: LearningActorContext): LearningOverviewPayload {
    const notebooks = getAccessibleNotebooks(actor).map(sanitizeNotebookForResponse);
    const cahier = getCahierCollections();
    const gedCatalog = cahier.gedDocuments
      .filter((g) => g.organizationId === actor.organizationId || g.organizationId === 'global' || g.ownerUserId === actor.id)
      .slice(0, 40)
      .map((g) => ({
        id: g.id,
        reference: g.reference,
        title: g.title,
        category: g.category,
        fileName: g.fileName || `${g.reference}.pdf`,
        classification: g.classification,
      }));

    const totalSources = notebooks.reduce((s, n) => s + n.sources.length, 0);
    const totalArtifacts = notebooks.reduce((s, n) => s + n.artifacts.length, 0);
    const totalAudioBriefings = notebooks.reduce((s, n) => s + n.audioBriefings.length, 0);
    const avgReadinessPct =
      notebooks.length > 0
        ? Math.round(notebooks.reduce((s, n) => s + (n.competency?.readinessPct ?? 0), 0) / notebooks.length)
        : 0;

    return {
      notebooks,
      gedCatalog,
      stats: {
        totalNotebooks: notebooks.length,
        totalSources,
        totalArtifacts,
        totalAudioBriefings,
        avgReadinessPct,
      },
    };
  }

  // 1. OVERVIEW
  app.get('/api/learning-studio/overview', (req: Request, res: Response) => {
    const actor = requireLearningActor(req, res);
    if (!actor) return;
    return res.json(buildOverviewPayload(actor));
  });

  // 2. CREATE NOTEBOOK ("Un carnet par objectif")
  app.post('/api/learning-studio/notebooks', (req: Request, res: Response) => {
    const actor = requireLearningActor(req, res);
    if (!actor) return;

    const { title, domain, objective, targetOutcome, isSharedWithOrg } = req.body as {
      title?: string;
      domain?: string;
      objective?: string;
      targetOutcome?: string;
      isSharedWithOrg?: boolean;
    };

    if (!title?.trim() || !objective?.trim()) {
      return res.status(400).json({ error: 'Titre et objectif d’apprentissage requis.' });
    }

    const now = new Date().toISOString();
    const nb: LearningNotebookRecord = {
      id: `nb-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      organizationId: actor.organizationId,
      ownerUserId: actor.id,
      ownerName: actor.name,
      isSharedWithOrg: Boolean(isSharedWithOrg ?? true),
      title: title.trim(),
      domain: (domain || 'Recherche & Apprentissage').trim(),
      objective: objective.trim(),
      targetOutcome: (targetOutcome || 'Maîtriser les concepts clés et valider les quiz de révision.').trim(),
      currentWorkflowStage: 'COLLECTER',
      completedStages: [],
      sources: [],
      messages: [],
      artifacts: [],
      notes: [],
      audioBriefings: [],
      competency: {
        masteredConcepts: [],
        missingConcepts: ['Ajoutez vos premières sources ciblées pour analyser votre couverture.'],
        overlappingConcepts: [],
        nextTopics: ['Collecter 2 à 4 sources fiables liées à cet objectif'],
        practicePrompts: [
          'Expliquer les cinq concepts clés de ce document, comme si j’étais débutant.',
          'Quels sont les concepts préalables nécessaires pour bien comprendre ces éléments ?',
        ],
        readinessPct: 10,
        updatedAt: now,
      },
      createdAt: now,
      updatedAt: now,
    };

    notebooksStore.unshift(nb);
    deps.addAuditLog({
      actorId: actor.id,
      actorName: actor.name,
      actorSpace: actor.space,
      action: 'LEARNING_NOTEBOOK_CREATED',
      target: nb.title,
      details: `Nouveau carnet d’apprentissage créé : ${nb.objective}`,
      severity: 'INFO',
    });

    return res.status(201).json({
      notebook: sanitizeNotebookForResponse(nb),
      overview: buildOverviewPayload(actor),
    });
  });

  // 3. UPDATE NOTEBOOK WORKFLOW STAGE / METADATA
  app.patch('/api/learning-studio/notebooks/:notebookId', (req: Request, res: Response) => {
    const actor = requireLearningActor(req, res);
    if (!actor) return;
    const nb = findNotebookForActor(actor, req.params.notebookId);
    if (!nb) return res.status(404).json({ error: 'Carnet introuvable.' });

    const {
      title,
      domain,
      objective,
      targetOutcome,
      currentWorkflowStage,
      completedStages,
      isSharedWithOrg,
    } = req.body as {
      title?: string;
      domain?: string;
      objective?: string;
      targetOutcome?: string;
      currentWorkflowStage?: LearningWorkflowStage;
      completedStages?: LearningWorkflowStage[];
      isSharedWithOrg?: boolean;
    };

    if (title?.trim()) nb.title = title.trim();
    if (domain?.trim()) nb.domain = domain.trim();
    if (objective?.trim()) nb.objective = objective.trim();
    if (targetOutcome?.trim()) nb.targetOutcome = targetOutcome.trim();
    if (typeof isSharedWithOrg === 'boolean') nb.isSharedWithOrg = isSharedWithOrg;
    if (currentWorkflowStage) {
      nb.currentWorkflowStage = currentWorkflowStage;
      if (!nb.completedStages.includes(currentWorkflowStage)) {
        nb.completedStages.push(currentWorkflowStage);
      }
    }
    if (Array.isArray(completedStages)) {
      nb.completedStages = completedStages;
    }
    nb.updatedAt = new Date().toISOString();

    return res.json({
      notebook: sanitizeNotebookForResponse(nb),
      overview: buildOverviewPayload(actor),
    });
  });

  // 4. DELETE NOTEBOOK
  app.delete('/api/learning-studio/notebooks/:notebookId', (req: Request, res: Response) => {
    const actor = requireLearningActor(req, res);
    if (!actor) return;
    const nb = findNotebookForActor(actor, req.params.notebookId);
    if (!nb) return res.status(404).json({ error: 'Carnet introuvable.' });
    if (nb.ownerUserId !== actor.id && !['OWNER', 'DIRECTION', 'MANAGER'].includes(actor.role)) {
      return res.status(403).json({ error: 'Seul le propriétaire ou la direction peut supprimer ce carnet.' });
    }

    const idx = notebooksStore.findIndex((x) => x.id === nb.id);
    if (idx !== -1) {
      for (const b of nb.audioBriefings) {
        audioBinaryStore.delete(b.id);
      }
      notebooksStore.splice(idx, 1);
    }
    return res.json({ overview: buildOverviewPayload(actor) });
  });

  // 5. ADD CURATED SOURCE (TEXTE, FICHIER PDF/TXT/MD/CSV, SITE WEB SSRF-SAFE, YOUTUBE, OU IMPORT GED)
  app.post('/api/learning-studio/notebooks/:notebookId/sources', async (req: Request, res: Response) => {
    const actor = requireLearningActor(req, res);
    if (!actor) return;
    const nb = findNotebookForActor(actor, req.params.notebookId);
    if (!nb) return res.status(404).json({ error: 'Carnet introuvable.' });

    const {
      ingestMode,
      type,
      title,
      authorOrOrigin,
      rawText,
      url,
      fileName,
      fileDataUrl,
      gedDocId,
    } = req.body as {
      ingestMode?: 'TEXT' | 'FILE' | 'URL' | 'GED';
      type?: LearningSourceType;
      title?: string;
      authorOrOrigin?: string;
      rawText?: string;
      url?: string;
      fileName?: string;
      fileDataUrl?: string;
      gedDocId?: string;
    };

    const allowedTypes: LearningSourceType[] = [
      'LIVRE',
      'ARTICLE_RECHERCHE',
      'PDF',
      'SITE_WEB',
      'YOUTUBE',
      'NOTES_COURS',
      'RAPPORT',
      'DOC_TECHNIQUE',
    ];
    let resolvedType: LearningSourceType = allowedTypes.includes(type as LearningSourceType)
      ? (type as LearningSourceType)
      : 'NOTES_COURS';
    let resolvedTitle = (title || '').trim();
    let resolvedOrigin = (authorOrOrigin || actor.name).trim();
    let resolvedText = (rawText || '').trim();
    let resolvedUrl = url?.trim();
    let resolvedFileName = fileName?.trim();
    let resolvedGedId = gedDocId?.trim();

    try {
      if (ingestMode === 'GED' && resolvedGedId) {
        const cahier = getCahierCollections();
        const gedDoc = cahier.gedDocuments.find((d) => d.id === resolvedGedId);
        if (!gedDoc) {
          return res.status(404).json({ error: 'Document GED introuvable.' });
        }
        if (
          gedDoc.organizationId !== actor.organizationId &&
          gedDoc.organizationId !== 'global' &&
          gedDoc.ownerUserId !== actor.id
        ) {
          return res.status(403).json({ error: 'Accès interdit à ce document GED.' });
        }
        resolvedTitle = resolvedTitle || gedDoc.title;
        resolvedOrigin = `GED · ${gedDoc.reference} (${gedDoc.ownerName})`;
        resolvedFileName = gedDoc.fileName || `${gedDoc.reference}.pdf`;
        if (!type) resolvedType = resolvedFileName.toLowerCase().endsWith('.pdf') ? 'PDF' : 'RAPPORT';

        const storedBin = cahier.gedVersionBinaries.get(`${gedDoc.id}:v${gedDoc.currentVersion}`);
        if (storedBin) {
          if (storedBin.mimeType.includes('pdf') || storedBin.fileName.toLowerCase().endsWith('.pdf')) {
            const ai = getGeminiClient();
            if (!ai) {
              return res.status(503).json({
                error: 'Clé API Gemini requise côté serveur pour extraire le contenu d’un PDF GED.',
              });
            }
            const extracted = await generateTextWithRetry(ai, {
              model: TEXT_MODEL,
              contents: [
                {
                  inlineData: {
                    mimeType: 'application/pdf',
                    data: storedBin.buffer.toString('base64'),
                  },
                },
                {
                  text: 'Extrais fidèlement et intégralement le texte structuré de ce document PDF en conservant les titres de sections/pages pour une indexation RAG. N’ajoute aucun commentaire hors du document.',
                },
              ],
            });
            resolvedText = extracted;
          } else if (
            storedBin.mimeType.startsWith('text/') ||
            /\.(txt|md|csv|json)$/i.test(storedBin.fileName)
          ) {
            resolvedText = storedBin.buffer.toString('utf-8').slice(0, 120_000);
          }
        }
        if (!resolvedText) {
          resolvedText = [
            `Document GED Référence : ${gedDoc.reference}`,
            `Titre : ${gedDoc.title}`,
            `Catégorie : ${gedDoc.category} · Classification : ${gedDoc.classification}`,
            `Dossier : ${gedDoc.folderId} · Propriétaire : ${gedDoc.ownerName}`,
            `Tags : ${gedDoc.tags.join(', ')}`,
            `Versions : ${gedDoc.versions.map((v) => `v${v.version}: ${v.changeNote}`).join(' | ')}`,
          ].join('\n');
        }
      } else if (ingestMode === 'FILE' && fileDataUrl && resolvedFileName) {
        const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(fileDataUrl);
        if (!match) {
          return res.status(400).json({ error: 'Contenu du fichier invalide.' });
        }
        const mime = (match[1] || '').toLowerCase();
        const isBase64 = Boolean(match[2]);
        const payload = match[3] || '';
        const buf = isBase64
          ? Buffer.from(payload, 'base64')
          : Buffer.from(decodeURIComponent(payload), 'utf-8');

        if (buf.length === 0) return res.status(400).json({ error: 'Le fichier est vide.' });
        if (buf.length > 12 * 1024 * 1024) {
          return res.status(400).json({ error: 'Fichier trop volumineux (limite 12 Mo).' });
        }

        const lowerName = resolvedFileName.toLowerCase();
        if (lowerName.endsWith('.pdf') || mime === 'application/pdf') {
          resolvedType = type || 'PDF';
          const ai = getGeminiClient();
          if (!ai) {
            return res.status(503).json({
              error: 'Clé API Gemini non configurée côté serveur pour extraire ce PDF. Configurez GEMINI_API_KEY ou collez le texte.',
            });
          }
          resolvedText = await generateTextWithRetry(ai, {
            model: TEXT_MODEL,
            contents: [
              {
                inlineData: {
                  mimeType: 'application/pdf',
                  data: buf.toString('base64'),
                },
              },
              {
                text: 'Extrais intégralement et proprement le texte de ce PDF en conservant les titres de sections (ex: "Section 1 : ...") et tableaux lisibles pour une base RAG. Ne résume pas et n’invente rien.',
              },
            ],
          });
        } else if (/\.(txt|md|csv|json|log)$/i.test(lowerName) || mime.startsWith('text/')) {
          resolvedText = buf.toString('utf-8').slice(0, 140_000);
        } else {
          return res.status(400).json({
            error: 'Formats de fichier pris en charge : PDF, TXT, Markdown (.md), CSV ou JSON.',
          });
        }
        if (!resolvedTitle) {
          resolvedTitle = resolvedFileName.replace(/\.[^/.]+$/, '');
        }
      } else if (ingestMode === 'URL' && resolvedUrl) {
        const videoId = extractYoutubeVideoId(resolvedUrl);
        if (videoId || resolvedType === 'YOUTUBE') {
          resolvedType = 'YOUTUBE';
          const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(resolvedUrl)}&format=json`;
          let ytTitle = resolvedTitle;
          let ytAuthor = resolvedOrigin;
          try {
            const { htmlOrText } = await fetchExternalUrlSafely(oembedUrl);
            const meta = JSON.parse(htmlOrText) as { title?: string; author_name?: string };
            if (!ytTitle && meta.title) ytTitle = meta.title;
            if (meta.author_name) ytAuthor = `YouTube · ${meta.author_name}`;
          } catch {
            // fallback to fetching page metadata directly if oEmbed unavailable
            try {
              const page = await fetchExternalUrlSafely(resolvedUrl);
              const extracted = extractReadableTextFromHtml(page.htmlOrText);
              if (!ytTitle && extracted.title) ytTitle = extracted.title.replace(/\s*-\s*YouTube$/i, '');
            } catch {
              // ignore if user supplied notes manually
            }
          }
          resolvedTitle = ytTitle || `Vidéo YouTube (${videoId || 'lien'})`;
          resolvedOrigin = ytAuthor;
          if (!resolvedText) {
            return res.status(400).json({
              error:
                'Pour garantir un RAG fidèle sur YouTube, collez la transcription ou les points clés de la vidéo dans le champ texte (titre et chaîne récupérés automatiquement).',
            });
          }
        } else {
          resolvedType = type || 'SITE_WEB';
          const { finalUrl, htmlOrText, contentType } = await fetchExternalUrlSafely(resolvedUrl);
          resolvedUrl = finalUrl;
          if (contentType.includes('html')) {
            const extracted = extractReadableTextFromHtml(htmlOrText);
            if (!resolvedTitle) {
              resolvedTitle = extracted.title || new URL(finalUrl).hostname;
            }
            if (!resolvedText) {
              resolvedText = extracted.text.slice(0, 80_000);
            }
          } else {
            if (!resolvedText) {
              resolvedText = htmlOrText.slice(0, 80_000);
            }
          }
          if (!resolvedOrigin || resolvedOrigin === actor.name) {
            resolvedOrigin = new URL(finalUrl).hostname;
          }
        }
      }

      if (!resolvedTitle) {
        return res.status(400).json({ error: 'Indiquez un titre pour cette source.' });
      }
      if (!resolvedText || resolvedText.length < 40) {
        return res.status(400).json({
          error: 'Le contenu extrait est trop court (minimum 40 caractères). Collez un texte plus complet ou vérifiez la source.',
        });
      }

      const sourceId = `src-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const chunks = buildSourceChunks(sourceId, resolvedText, resolvedTitle);
      const wordCount = countWords(resolvedText);
      const qualityScore = Math.min(98, Math.max(55, 60 + Math.round(Math.min(wordCount, 2500) / 80)));

      let summary = resolvedText.slice(0, 260).replace(/\s+/g, ' ').trim();
      if (summary.length === 260) summary += '…';

      // Optional crisp 1-sentence summary enrichment if Gemini is configured
      const ai = getGeminiClient();
      if (ai && resolvedText.length > 250) {
        try {
          summary = await generateTextWithRetry(ai, {
            model: TEXT_MODEL,
            contents: `Résume en 2 phrases précises en français l'apport de cette source pour l'objectif "${nb.objective}" :\n\n${resolvedText.slice(0, 6000)}`,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          });
        } catch {
          // keep clean snippet summary if optional summary enrichment fails
        }
      }

      const sourceRecord: LearningSourceRecord = {
        id: sourceId,
        notebookId: nb.id,
        title: resolvedTitle,
        type: resolvedType,
        authorOrOrigin: resolvedOrigin,
        url: resolvedUrl,
        gedDocId: resolvedGedId,
        fileName: resolvedFileName,
        summary,
        rawText: resolvedText,
        wordCount,
        chunksCount: chunks.length,
        chunks,
        qualityScore,
        addedByUserId: actor.id,
        addedByName: actor.name,
        createdAt: new Date().toISOString(),
      };

      nb.sources.unshift(sourceRecord);
      if (!nb.completedStages.includes('COLLECTER')) {
        nb.completedStages.push('COLLECTER');
      }
      if (nb.sources.length >= 2 && !nb.completedStages.includes('ORGANISER')) {
        nb.completedStages.push('ORGANISER');
      }
      nb.updatedAt = new Date().toISOString();

      deps.addAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorSpace: actor.space,
        action: 'LEARNING_SOURCE_ADDED',
        target: `${nb.title} · ${sourceRecord.title}`,
        details: `Source ${sourceRecord.type} indexée (${chunks.length} segments, ${wordCount} mots).`,
        severity: 'INFO',
      });

      return res.status(201).json({
        source: sourceRecord,
        notebook: sanitizeNotebookForResponse(nb),
        overview: buildOverviewPayload(actor),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de l’ingestion de la source.';
      return res.status(400).json({ error: msg });
    }
  });

  // 6. DELETE SOURCE
  app.delete('/api/learning-studio/notebooks/:notebookId/sources/:sourceId', (req: Request, res: Response) => {
    const actor = requireLearningActor(req, res);
    if (!actor) return;
    const nb = findNotebookForActor(actor, req.params.notebookId);
    if (!nb) return res.status(404).json({ error: 'Carnet introuvable.' });

    const idx = nb.sources.findIndex((s) => s.id === req.params.sourceId);
    if (idx === -1) return res.status(404).json({ error: 'Source introuvable.' });

    nb.sources.splice(idx, 1);
    nb.updatedAt = new Date().toISOString();
    return res.json({
      notebook: sanitizeNotebookForResponse(nb),
      overview: buildOverviewPayload(actor),
    });
  });

  // 7. RAG QUERY / PERSONAL TUTOR / COMPARISON / CROSS-SOURCE / DEVIL'S ADVOCATE
  app.post('/api/learning-studio/notebooks/:notebookId/query', async (req: Request, res: Response) => {
    const actor = requireLearningActor(req, res);
    if (!actor) return;
    const nb = findNotebookForActor(actor, req.params.notebookId);
    if (!nb) return res.status(404).json({ error: 'Carnet introuvable.' });

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Clé API Gemini non configurée côté serveur. Ajoutez GEMINI_API_KEY dans Settings > Secrets.',
      });
    }

    const { prompt, mode, selectedSourceIds } = req.body as {
      prompt?: string;
      mode?: LearningChatMode;
      selectedSourceIds?: string[];
    };

    if (!prompt?.trim()) {
      return res.status(400).json({ error: 'Saisissez votre question ou sélectionnez une consigne.' });
    }

    const activeSources =
      Array.isArray(selectedSourceIds) && selectedSourceIds.length > 0
        ? nb.sources.filter((s) => selectedSourceIds.includes(s.id))
        : nb.sources;

    if (activeSources.length === 0) {
      return res.status(400).json({
        error: 'Sélectionnez ou ajoutez au moins une source dans ce carnet avant d’interroger le moteur RAG.',
      });
    }

    const activeMode: LearningChatMode = mode || 'RAG_STRICT';
    if (activeMode === 'COMPARER_SOURCES' && activeSources.length < 2) {
      return res.status(400).json({
        error: 'Sélectionnez au moins 2 sources dans la colonne Sources pour effectuer une comparaison multi-sources.',
      });
    }

    const retrieved = retrieveGroundedChunks(activeSources, prompt.trim(), activeMode);
    const corpusContext = retrieved
      .map(
        (r) =>
          `[SOURCE: "${r.source.title}" | TYPE: ${r.source.type} | SECTION: "${r.chunk.sectionLabel}"]\n${r.chunk.content}`,
      )
      .join('\n\n---\n\n');

    const recentHistory = nb.messages
      .slice(-6)
      .map((m) => `${m.role === 'user' ? 'Apprenant' : 'Assistant'}: ${m.content.slice(0, 700)}`)
      .join('\n\n');

    const modeDirectives: Record<LearningChatMode, string> = {
      RAG_STRICT:
        'MODE RÉPONSE FONDÉE STRICTEMENT SUR LES SOURCES : Réponds EXCLUSIVEMENT à partir des extraits de sources ci-dessous. Chaque affirmation importante doit être justifiée dans "citations" avec le titre exact de la source et un passage fidèle. Si une information n’apparaît pas dans ces sources, dis-le explicitement sans inventer de connaissances externes.',
      TUTEUR_PAS_A_PAS:
        'MODE TUTEUR PERSONNEL PAS-À-PAS : Enseigne étape par étape. N’explique qu’UN seul concept clé à la fois à partir des sources, illustre-le avec un exemple concret tiré des sources, corrige avec bienveillance si l’utilisateur vient de répondre à ta question précédente (en signalant ses éventuelles lacunes), puis termine impérativement en posant une question de vérification courte dans "tutorCheckQuestion" avant de passer au concept suivant.',
      COMPARER_SOURCES:
        'MODE COMPARAISON MULTI-SOURCES : Compare rigoureusement comment chacune des sources sélectionnées traite la question. Structure ta réponse en : (1) Points d’accord entre les sources, (2) Points de divergence ou nuances méthodologiques, (3) Perspectives distinctes propres à chaque source. Cite explicitement chaque source.',
      TRANSVERSAL:
        'MODE ANALYSE TRANSVERSALE : Dégage les tendances et idées directrices à travers l’ensemble des sources sélectionnées plutôt que de les résumer séparément. Renseigne impérativement "verifiedMultiSourceClaims" avec les affirmations confirmées par au moins 2 sources distinctes.',
      ESPRIT_CRITIQUE:
        'MODE ESPRIT CRITIQUE & AVOCAT DU DIABLE : Remets en question les conclusions des sources. Identifie : (1) les hypothèses implicites formulées par les auteurs, (2) les angles morts ou preuves manquantes, (3) les contre-arguments ou risques opérationnels crédibles. Remplis "criticalQuestions" avec 3 questions exigeantes de réflexion.',
    };

    const systemInstruction = [
      'Tu es le moteur RAG et Tuteur Pédagogique de Teranex (« Documentation & Apprentissage »).',
      `Objectif du carnet : ${nb.title} — ${nb.objective}`,
      `Résultat visé : ${nb.targetOutcome}`,
      modeDirectives[activeMode],
      'Ne cite jamais de source qui ne figure pas dans le corpus fourni.',
    ].join('\n');

    const userContent = [
      recentHistory ? `Historique récent de la session :\n${recentHistory}\n\n===\n` : '',
      `Corpus de sources sélectionnées (${activeSources.length} source(s)) :\n${corpusContext}`,
      '',
      `=== DEMANDE DE L'UTILISATEUR ===`,
      prompt.trim(),
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const jsonText = await generateTextWithRetry(ai, {
        model: TEXT_MODEL,
        contents: userContent,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: RAG_RESPONSE_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const parsed = JSON.parse(jsonText) as {
        answer?: string;
        citations?: Array<{ sourceTitle?: string; sectionLabel?: string; excerpt?: string }>;
        verifiedMultiSourceClaims?: Array<{ claim?: string; sourceTitles?: string[] }>;
        criticalQuestions?: string[];
        tutorCheckQuestion?: string;
        followUpPrompts?: string[];
      };

      const now = new Date().toISOString();
      const userMsg: LearningChatMessage = {
        id: `lmsg-${Date.now()}-u`,
        role: 'user',
        mode: activeMode,
        content: prompt.trim(),
        sourceIdsUsed: activeSources.map((s) => s.id),
        citations: [],
        createdAt: now,
      };

      const mappedCitations: LearningCitation[] = (Array.isArray(parsed.citations) ? parsed.citations : [])
        .map((c) => {
          const titleLower = (c.sourceTitle || '').trim().toLowerCase();
          const matchedSource =
            activeSources.find((s) => s.title.toLowerCase() === titleLower) ||
            activeSources.find((s) => s.title.toLowerCase().includes(titleLower) || titleLower.includes(s.title.toLowerCase())) ||
            activeSources[0];
          return {
            sourceId: matchedSource.id,
            sourceTitle: matchedSource.title,
            sourceType: matchedSource.type,
            sectionLabel: (c.sectionLabel || 'Extrait').trim(),
            excerpt: (c.excerpt || '').trim(),
          };
        })
        .filter((c) => Boolean(c.excerpt));

      const verifiedClaims = (Array.isArray(parsed.verifiedMultiSourceClaims) ? parsed.verifiedMultiSourceClaims : [])
        .filter((v) => v.claim?.trim() && Array.isArray(v.sourceTitles) && v.sourceTitles.length > 0)
        .map((v) => ({
          claim: String(v.claim).trim(),
          sourceTitles: (v.sourceTitles || []).map((t) => String(t).trim()).filter(Boolean),
        }));

      const tutorStepCount =
        activeMode === 'TUTEUR_PAS_A_PAS'
          ? nb.messages.filter((m) => m.role === 'assistant' && m.mode === 'TUTEUR_PAS_A_PAS').length + 1
          : undefined;

      const assistantMsg: LearningChatMessage = {
        id: `lmsg-${Date.now()}-a`,
        role: 'assistant',
        mode: activeMode,
        content: (parsed.answer || '').trim(),
        sourceIdsUsed: activeSources.map((s) => s.id),
        citations: mappedCitations,
        verifiedMultiSourceClaims: verifiedClaims.length > 0 ? verifiedClaims : undefined,
        criticalQuestions: Array.isArray(parsed.criticalQuestions)
          ? parsed.criticalQuestions.map((q) => String(q).trim()).filter(Boolean).slice(0, 4)
          : undefined,
        tutorCheckQuestion: parsed.tutorCheckQuestion?.trim() || undefined,
        tutorStepIndex: tutorStepCount,
        followUpPrompts: Array.isArray(parsed.followUpPrompts)
          ? parsed.followUpPrompts.map((p) => String(p).trim()).filter(Boolean).slice(0, 3)
          : undefined,
        createdAt: new Date().toISOString(),
      };

      nb.messages.push(userMsg, assistantMsg);

      // Advance research workflow tracker automatically based on mode used
      const stageMap: Record<LearningChatMode, LearningWorkflowStage> = {
        RAG_STRICT: 'QUESTIONS_GLOBALES',
        TRANSVERSAL: 'THEMES_CLES',
        COMPARER_SOURCES: 'COMPARER',
        ESPRIT_CRITIQUE: 'QUESTIONNER',
        TUTEUR_PAS_A_PAS: 'REVISER',
      };
      const unlockedStage = stageMap[activeMode];
      if (!nb.completedStages.includes(unlockedStage)) {
        nb.completedStages.push(unlockedStage);
      }
      nb.currentWorkflowStage = unlockedStage;
      nb.updatedAt = new Date().toISOString();

      return res.json({
        messages: [userMsg, assistantMsg],
        notebook: sanitizeNotebookForResponse(nb),
      });
    } catch (err) {
      const { status, message } = getGeminiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // 8. GENERATE STUDY ARTIFACTS (GUIDE D'ÉTUDE, FAQ, FLASHCARDS, QUIZ PROGRESSIF, SYNTHÈSE, NOTES STRUCTURÉES)
  app.post('/api/learning-studio/notebooks/:notebookId/artifacts', async (req: Request, res: Response) => {
    const actor = requireLearningActor(req, res);
    if (!actor) return;
    const nb = findNotebookForActor(actor, req.params.notebookId);
    if (!nb) return res.status(404).json({ error: 'Carnet introuvable.' });

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Clé API Gemini non configurée côté serveur. Ajoutez GEMINI_API_KEY dans Settings > Secrets.',
      });
    }

    const { kind, selectedSourceIds, questionCount, customFocus } = req.body as {
      kind?: LearningArtifactKind;
      selectedSourceIds?: string[];
      questionCount?: number;
      customFocus?: string;
    };

    const allowedKinds: LearningArtifactKind[] = [
      'GUIDE_ETUDE',
      'FAQ',
      'FLASHCARDS',
      'QUIZ',
      'SYNTHESE',
      'NOTES_STRUCTUREES',
    ];
    if (!kind || !allowedKinds.includes(kind)) {
      return res.status(400).json({ error: 'Type de support d’apprentissage invalide.' });
    }

    const activeSources =
      Array.isArray(selectedSourceIds) && selectedSourceIds.length > 0
        ? nb.sources.filter((s) => selectedSourceIds.includes(s.id))
        : nb.sources;

    if (activeSources.length === 0) {
      return res.status(400).json({ error: 'Sélectionnez au moins une source pour générer ce support.' });
    }

    const chunks = retrieveGroundedChunks(activeSources, `${kind} ${customFocus || nb.objective}`, 'TRANSVERSAL', 28000);
    const corpus = chunks
      .map((r) => `[SOURCE: "${r.source.title}" | SECTION: "${r.chunk.sectionLabel}"]\n${r.chunk.content}`)
      .join('\n\n---\n\n');

    const now = new Date().toISOString();

    try {
      if (kind === 'FLASHCARDS') {
        const jsonText = await generateTextWithRetry(ai, {
          model: TEXT_MODEL,
          contents: [
            `Objectif du carnet : ${nb.title} — ${nb.objective}`,
            customFocus ? `Priorité demandée : ${customFocus}` : '',
            'Génère 12 cartes mémo (flashcards) rigoureuses à partir des sources ci-dessous. Chaque carte doit tester un concept précis, un piège ou une règle pratique et mentionner le titre exact de sa source.',
            '',
            corpus,
          ]
            .filter(Boolean)
            .join('\n'),
          config: {
            systemInstruction: 'Tu génères des cartes mémo de révision active fondées uniquement sur les sources fournies.',
            responseMimeType: 'application/json',
            responseSchema: FLASHCARDS_SCHEMA,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });

        const raw = JSON.parse(jsonText) as {
          title?: string;
          summaryMarkdown?: string;
          cards?: Array<{ front?: string; back?: string; hint?: string; sourceTitle?: string }>;
        };

        const flashcards: LearningFlashcard[] = (Array.isArray(raw.cards) ? raw.cards : []).map((c, idx) => ({
          id: `fc-${Date.now()}-${idx + 1}`,
          front: (c.front || '').trim(),
          back: (c.back || '').trim(),
          hint: c.hint?.trim() || undefined,
          sourceTitle: (c.sourceTitle || activeSources[0].title).trim(),
          status: 'A_REVOIR',
        }));

        const artifact: LearningStudyArtifact = {
          id: `art-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          kind: 'FLASHCARDS',
          title: (raw.title || `Cartes mémo — ${nb.title}`).trim(),
          contentMarkdown: (raw.summaryMarkdown || '').trim(),
          flashcards,
          sourceTitles: activeSources.map((s) => s.title),
          createdAt: now,
          updatedAt: now,
        };
        nb.artifacts.unshift(artifact);
        if (!nb.completedStages.includes('REVISER')) nb.completedStages.push('REVISER');
        nb.updatedAt = now;
        return res.status(201).json({ artifact, notebook: sanitizeNotebookForResponse(nb) });
      }

      if (kind === 'QUIZ') {
        const targetCount = Math.max(5, Math.min(30, Number(questionCount || 12)));
        const jsonText = await generateTextWithRetry(ai, {
          model: TEXT_MODEL,
          contents: [
            `Objectif du carnet : ${nb.title} — ${nb.objective}`,
            customFocus ? `Focus spécifique : ${customFocus}` : '',
            `Crée un test de révision progressif composé d’exactement ${targetCount} questions QCM basées uniquement sur ces sources. Commence par des questions DEBUTANT (premier tiers), puis INTERMEDIAIRE (deuxième tiers), puis AVANCE (dernier tiers). Chaque question doit avoir 4 choix, un correctIndex (0 à 3) exact et une explication sourcée.`,
            '',
            corpus,
          ]
            .filter(Boolean)
            .join('\n'),
          config: {
            systemInstruction:
              'Tu es un concepteur d’évaluations progressives rigoureuses fondées strictement sur les sources fournies.',
            responseMimeType: 'application/json',
            responseSchema: QUIZ_SCHEMA,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });

        const raw = JSON.parse(jsonText) as {
          title?: string;
          summaryMarkdown?: string;
          questions?: Array<{
            difficulty?: string;
            question?: string;
            options?: string[];
            correctIndex?: number;
            explanation?: string;
            sourceTitle?: string;
          }>;
        };

        const quizQuestions: LearningQuizQuestion[] = (Array.isArray(raw.questions) ? raw.questions : []).map(
          (q, idx) => {
            const diff =
              q.difficulty === 'DEBUTANT' || q.difficulty === 'INTERMEDIAIRE' || q.difficulty === 'AVANCE'
                ? q.difficulty
                : idx < targetCount / 3
                  ? 'DEBUTANT'
                  : idx < (targetCount * 2) / 3
                    ? 'INTERMEDIAIRE'
                    : 'AVANCE';
            const opts = Array.isArray(q.options) && q.options.length >= 2 ? q.options.slice(0, 4) : ['Option A', 'Option B', 'Option C', 'Option D'];
            const correctIdx = Math.max(0, Math.min(opts.length - 1, Number(q.correctIndex ?? 0)));
            return {
              id: `qq-${Date.now()}-${idx + 1}`,
              difficulty: diff,
              question: (q.question || `Question ${idx + 1}`).trim(),
              options: opts.map((o) => String(o).trim()),
              correctIndex: correctIdx,
              explanation: (q.explanation || '').trim(),
              sourceTitle: (q.sourceTitle || activeSources[0].title).trim(),
            };
          },
        );

        const artifact: LearningStudyArtifact = {
          id: `art-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          kind: 'QUIZ',
          title: (raw.title || `Quiz progressif (${quizQuestions.length} questions) — ${nb.title}`).trim(),
          contentMarkdown: (raw.summaryMarkdown || '').trim(),
          quizQuestions,
          sourceTitles: activeSources.map((s) => s.title),
          createdAt: now,
          updatedAt: now,
        };
        nb.artifacts.unshift(artifact);
        if (!nb.completedStages.includes('REVISER')) nb.completedStages.push('REVISER');
        nb.updatedAt = now;
        return res.status(201).json({ artifact, notebook: sanitizeNotebookForResponse(nb) });
      }

      const kindPrompts: Record<Exclude<LearningArtifactKind, 'FLASHCARDS' | 'QUIZ'>, string> = {
        GUIDE_ETUDE:
          'Rédige un Guide d’Étude complet et progressif comprenant : (1) Prérequis indispensables, (2) Concepts clés expliqués clairement avec exemples tirés des sources, (3) Pièges courants, (4) Plan de révision pratique et citations des sources.',
        FAQ:
          'Rédige une FAQ exhaustive (10 à 12 questions critiques et réponses sourcées) couvrant les zones d’ombre, cas limites et décisions pratiques issus des sources.',
        SYNTHESE:
          'Rédige une Synthèse exécutive comparative mettant en évidence les points de convergence entre les sources, les nuances importantes et les recommandations directement actionnables.',
        NOTES_STRUCTUREES:
          'Transforme ces sources en Notes Structurées claires prêtes à mémoriser (plan hiérarchisé, définitions clés, tableaux comparatifs en texte, aide-mémoire).',
      };

      const kindLabels: Record<Exclude<LearningArtifactKind, 'FLASHCARDS' | 'QUIZ'>, string> = {
        GUIDE_ETUDE: 'Guide d’étude',
        FAQ: 'FAQ Sourcée',
        SYNTHESE: 'Synthèse exécutive',
        NOTES_STRUCTUREES: 'Notes structurées',
      };

      const contentMarkdown = await generateTextWithRetry(ai, {
        model: TEXT_MODEL,
        contents: [
          `Objectif du carnet : ${nb.title} — ${nb.objective}`,
          customFocus ? `Consigne spécifique : ${customFocus}` : '',
          kindPrompts[kind],
          '',
          corpus,
        ]
          .filter(Boolean)
          .join('\n'),
        config: {
          systemInstruction:
            'Tu produis des supports pédagogiques de très haute qualité en français, fondés exclusivement sur les sources fournies, avec citations explicites [Source: Titre].',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const artifact: LearningStudyArtifact = {
        id: `art-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        kind,
        title: `${kindLabels[kind]} — ${nb.title}`,
        contentMarkdown,
        sourceTitles: activeSources.map((s) => s.title),
        createdAt: now,
        updatedAt: now,
      };
      nb.artifacts.unshift(artifact);
      if (!nb.completedStages.includes('NOTES')) nb.completedStages.push('NOTES');
      nb.updatedAt = now;

      return res.status(201).json({ artifact, notebook: sanitizeNotebookForResponse(nb) });
    } catch (err) {
      const { status, message } = getGeminiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // 9. UPDATE FLASHCARD MASTERY
  app.patch(
    '/api/learning-studio/notebooks/:notebookId/artifacts/:artifactId/flashcards/:cardId',
    (req: Request, res: Response) => {
      const actor = requireLearningActor(req, res);
      if (!actor) return;
      const nb = findNotebookForActor(actor, req.params.notebookId);
      if (!nb) return res.status(404).json({ error: 'Carnet introuvable.' });

      const artifact = nb.artifacts.find((a) => a.id === req.params.artifactId);
      const card = artifact?.flashcards?.find((c) => c.id === req.params.cardId);
      if (!card) return res.status(404).json({ error: 'Carte mémo introuvable.' });

      const { status } = req.body as { status?: LearningFlashcard['status'] };
      if (status && ['A_REVOIR', 'EN_COURS', 'MAITRISE'].includes(status)) {
        card.status = status;
        artifact!.updatedAt = new Date().toISOString();
        nb.updatedAt = artifact!.updatedAt;
      }
      return res.json({ notebook: sanitizeNotebookForResponse(nb) });
    },
  );

  // 10. DELETE ARTIFACT
  app.delete('/api/learning-studio/notebooks/:notebookId/artifacts/:artifactId', (req: Request, res: Response) => {
    const actor = requireLearningActor(req, res);
    if (!actor) return;
    const nb = findNotebookForActor(actor, req.params.notebookId);
    if (!nb) return res.status(404).json({ error: 'Carnet introuvable.' });

    const idx = nb.artifacts.findIndex((a) => a.id === req.params.artifactId);
    if (idx === -1) return res.status(404).json({ error: 'Support introuvable.' });
    nb.artifacts.splice(idx, 1);
    nb.updatedAt = new Date().toISOString();
    return res.json({ notebook: sanitizeNotebookForResponse(nb) });
  });

  // 11. RESEARCH NOTES CRUD
  app.post('/api/learning-studio/notebooks/:notebookId/notes', (req: Request, res: Response) => {
    const actor = requireLearningActor(req, res);
    if (!actor) return;
    const nb = findNotebookForActor(actor, req.params.notebookId);
    if (!nb) return res.status(404).json({ error: 'Carnet introuvable.' });

    const { title, content, category, sourceTitles, pinned } = req.body as {
      title?: string;
      content?: string;
      category?: LearningResearchNote['category'];
      sourceTitles?: string[];
      pinned?: boolean;
    };

    if (!title?.trim() || !content?.trim()) {
      return res.status(400).json({ error: 'Titre et contenu de la note requis.' });
    }

    const now = new Date().toISOString();
    const note: LearningResearchNote = {
      id: `note-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      title: title.trim(),
      content: content.trim(),
      category: category || 'NOTE',
      pinned: Boolean(pinned ?? true),
      sourceTitles: Array.isArray(sourceTitles) ? sourceTitles : [],
      createdAt: now,
      updatedAt: now,
    };
    nb.notes.unshift(note);
    if (!nb.completedStages.includes('NOTES')) nb.completedStages.push('NOTES');
    nb.updatedAt = now;
    return res.status(201).json({ note, notebook: sanitizeNotebookForResponse(nb) });
  });

  app.delete('/api/learning-studio/notebooks/:notebookId/notes/:noteId', (req: Request, res: Response) => {
    const actor = requireLearningActor(req, res);
    if (!actor) return;
    const nb = findNotebookForActor(actor, req.params.notebookId);
    if (!nb) return res.status(404).json({ error: 'Carnet introuvable.' });

    const idx = nb.notes.findIndex((n) => n.id === req.params.noteId);
    if (idx === -1) return res.status(404).json({ error: 'Note introuvable.' });
    nb.notes.splice(idx, 1);
    nb.updatedAt = new Date().toISOString();
    return res.json({ notebook: sanitizeNotebookForResponse(nb) });
  });

  // 12. STRATEGIC AUDIO SYNTHESIS (SCRIPT GEMINI + GEMINI 3.8 TTS WAV GENERATION)
  app.post('/api/learning-studio/notebooks/:notebookId/audio', async (req: Request, res: Response) => {
    const actor = requireLearningActor(req, res);
    if (!actor) return;
    const nb = findNotebookForActor(actor, req.params.notebookId);
    if (!nb) return res.status(404).json({ error: 'Carnet introuvable.' });

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Clé API Gemini non configurée côté serveur. Ajoutez GEMINI_API_KEY dans Settings > Secrets.',
      });
    }

    const { format, focusPrompt, selectedSourceIds } = req.body as {
      format?: 'DUO_DISCUSSION' | 'SOLO_EXPLICATION';
      focusPrompt?: string;
      selectedSourceIds?: string[];
    };

    const activeSources =
      Array.isArray(selectedSourceIds) && selectedSourceIds.length > 0
        ? nb.sources.filter((s) => selectedSourceIds.includes(s.id))
        : nb.sources;

    if (activeSources.length === 0) {
      return res.status(400).json({ error: 'Sélectionnez au moins une source pour générer la synthèse audio.' });
    }

    const resolvedFormat = format === 'SOLO_EXPLICATION' ? 'SOLO_EXPLICATION' : 'DUO_DISCUSSION';
    const chunks = retrieveGroundedChunks(
      activeSources,
      focusPrompt?.trim() || nb.objective,
      'COMPARER_SOURCES',
      20000,
    );
    const corpus = chunks
      .map((r) => `[SOURCE: "${r.source.title}"]\n${r.chunk.content}`)
      .join('\n\n---\n\n');

    try {
      const scriptPrompt =
        resolvedFormat === 'DUO_DISCUSSION'
          ? [
              `Objectif du carnet : ${nb.title} — ${nb.objective}`,
              focusPrompt?.trim() ? `Angle demandé : ${focusPrompt.trim()}` : '',
              'Rédige le script d’une discussion audio pédagogique vivante en français entre deux animateurs : "Amina" (pédagogue structurée) et "Moussa" (esprit curieux et pragmatique).',
              'Contraintes : 8 à 10 répliques courtes (total ~240 à 320 mots), fidèles exclusivement aux sources fournies, mettant en avant les concepts clés, les pièges et les comparaisons entre sources.',
              '',
              corpus,
            ]
              .filter(Boolean)
              .join('\n')
          : [
              `Objectif du carnet : ${nb.title} — ${nb.objective}`,
              focusPrompt?.trim() ? `Angle demandé : ${focusPrompt.trim()}` : '',
              'Rédige une explication audio claire en français par une narratrice ("Amina") résumant l’essentiel, les prérequis et les points de vigilance pour réviser efficacement en déplacement.',
              'Contraintes : 4 à 6 paragraphes oraux fluides (total ~200 à 280 mots), fidèles aux sources.',
              '',
              corpus,
            ]
              .filter(Boolean)
              .join('\n');

      const scriptJson = await generateTextWithRetry(ai, {
        model: TEXT_MODEL,
        contents: scriptPrompt,
        config: {
          systemInstruction:
            'Tu écris des scripts audio pédagogiques naturels, clairs et rigoureusement fondés sur les sources fournies.',
          responseMimeType: 'application/json',
          responseSchema: AUDIO_SCRIPT_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const parsedScript = JSON.parse(scriptJson) as {
        title?: string;
        durationLabel?: string;
        segments?: Array<{ speaker?: string; text?: string }>;
      };

      const segments: LearningAudioSegment[] = (Array.isArray(parsedScript.segments) ? parsedScript.segments : [])
        .map((seg, idx) => ({
          speaker:
            resolvedFormat === 'DUO_DISCUSSION'
              ? seg.speaker?.toLowerCase().includes('moussa') || idx % 2 === 1
                ? 'Moussa'
                : 'Amina'
              : 'Amina',
          text: (seg.text || '').trim(),
        }))
        .filter((s) => s.text.length > 0);

      if (segments.length === 0) {
        return res.status(502).json({ error: 'Impossible de générer le script audio.' });
      }

      let wavBase64: string | undefined;

      if (resolvedFormat === 'DUO_DISCUSSION') {
        const ttsResponse = await ai.models.generateContent({
          model: TTS_DUO_MODEL,
          contents: [
            {
              role: 'user',
              parts: segments.map((seg) => ({
                text: `${seg.speaker}: ${seg.text}`,
                speechMetadata: {
                  speaker: seg.speaker,
                  style:
                    seg.speaker === 'Amina'
                      ? 'Formatrice experte, claire, posée et chaleureuse en français'
                      : 'Analyste curieux, dynamique et pragmatique en français',
                },
              })),
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              multiSpeakerVoiceConfig: {
                speakerVoiceConfigs: [
                  {
                    speaker: 'Amina',
                    voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
                  },
                  {
                    speaker: 'Moussa',
                    voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } },
                  },
                ],
              },
            },
          },
        });
        wavBase64 = ttsResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      } else {
        const ttsResponse = await ai.models.generateContent({
          model: TTS_SOLO_MODEL,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: segments.map((s) => s.text).join('\n\n'),
                  speechMetadata: {
                    style: 'Narratrice pédagogique claire et posée en français',
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: 'Kore' },
              },
            },
          },
        });
        wavBase64 = ttsResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      }

      if (!wavBase64) {
        return res.status(502).json({ error: 'Le modèle TTS n’a retourné aucun flux audio.' });
      }

      const audioId = `audb-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      audioBinaryStore.set(audioId, Buffer.from(wavBase64, 'base64'));

      const briefing: LearningAudioBriefing = {
        id: audioId,
        title: (parsedScript.title || `Synthèse Audio — ${nb.title}`).trim(),
        format: resolvedFormat,
        durationLabel: (parsedScript.durationLabel || '2 min 00 s').trim(),
        focusPrompt: (focusPrompt || nb.objective).trim(),
        sourceTitles: activeSources.map((s) => s.title),
        scriptSegments: segments,
        hasAudio: true,
        mimeType: 'audio/wav',
        listenStepsDone: {
          lire: true,
          comprendre: false,
          discuter: false,
          memoriser: false,
        },
        createdAt: new Date().toISOString(),
      };

      nb.audioBriefings.unshift(briefing);
      nb.updatedAt = briefing.createdAt;

      deps.addAuditLog({
        actorId: actor.id,
        actorName: actor.name,
        actorSpace: actor.space,
        action: 'LEARNING_AUDIO_GENERATED',
        target: briefing.title,
        details: `Synthèse audio ${resolvedFormat} générée (${segments.length} séquences).`,
        severity: 'INFO',
      });

      return res.status(201).json({ briefing, notebook: sanitizeNotebookForResponse(nb) });
    } catch (err) {
      const { status, message } = getGeminiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // 13. STREAM OR DOWNLOAD AUDIO WAV
  app.get('/api/learning-studio/notebooks/:notebookId/audio/:audioId/wav', (req: Request, res: Response) => {
    const actor = requireLearningActor(req, res);
    if (!actor) return;
    const nb = findNotebookForActor(actor, req.params.notebookId);
    if (!nb) return res.status(404).json({ error: 'Carnet introuvable.' });

    const briefing = nb.audioBriefings.find((b) => b.id === req.params.audioId);
    if (!briefing) return res.status(404).json({ error: 'Synthèse audio introuvable.' });

    const buf = audioBinaryStore.get(briefing.id);
    if (!buf) return res.status(404).json({ error: 'Fichier audio expiré ou introuvable.' });

    const isDownload = req.query.download === '1';
    const safeFile = `${briefing.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48) || 'synthese'}.wav`;
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Content-Length', String(buf.length));
    res.setHeader(
      'Content-Disposition',
      `${isDownload ? 'attachment' : 'inline'}; filename="${safeFile}"`,
    );
    return res.send(buf);
  });

  // 14. UPDATE AUDIO LEARNING STEPS ("Lire → Comprendre → Discuter → Mémoriser")
  app.patch('/api/learning-studio/notebooks/:notebookId/audio/:audioId/steps', (req: Request, res: Response) => {
    const actor = requireLearningActor(req, res);
    if (!actor) return;
    const nb = findNotebookForActor(actor, req.params.notebookId);
    if (!nb) return res.status(404).json({ error: 'Carnet introuvable.' });

    const briefing = nb.audioBriefings.find((b) => b.id === req.params.audioId);
    if (!briefing) return res.status(404).json({ error: 'Synthèse audio introuvable.' });

    const { step, done } = req.body as {
      step?: keyof LearningAudioBriefing['listenStepsDone'];
      done?: boolean;
    };
    if (step && step in briefing.listenStepsDone && typeof done === 'boolean') {
      briefing.listenStepsDone[step] = done;
      nb.updatedAt = new Date().toISOString();
    }
    return res.json({ notebook: sanitizeNotebookForResponse(nb) });
  });

  // 15. REFRESH COMPETENCY & PROJECT TRACKER
  app.post('/api/learning-studio/notebooks/:notebookId/competency/refresh', async (req: Request, res: Response) => {
    const actor = requireLearningActor(req, res);
    if (!actor) return;
    const nb = findNotebookForActor(actor, req.params.notebookId);
    if (!nb) return res.status(404).json({ error: 'Carnet introuvable.' });

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Clé API Gemini non configurée côté serveur. Ajoutez GEMINI_API_KEY dans Settings > Secrets.',
      });
    }

    if (nb.sources.length === 0) {
      return res.status(400).json({ error: 'Ajoutez au moins une source pour analyser votre progression.' });
    }

    const sourceSummary = nb.sources
      .map((s) => `- ${s.title} (${s.type}): ${s.summary}\nExtraits: ${s.rawText.slice(0, 1800)}`)
      .join('\n\n');
    const interactions = nb.messages
      .slice(-10)
      .map((m) => `${m.role === 'user' ? 'Question/Réponse Apprenant' : 'Retour Assistant'}: ${m.content.slice(0, 350)}`)
      .join('\n');

    try {
      const jsonText = await generateTextWithRetry(ai, {
        model: TEXT_MODEL,
        contents: [
          `Carnet : ${nb.title}`,
          `Objectif : ${nb.objective}`,
          `Résultat visé : ${nb.targetOutcome}`,
          `Sources indexées (${nb.sources.length}) :\n${sourceSummary}`,
          interactions ? `\nHistorique d'apprentissage :\n${interactions}` : '',
          '\nÉvalue la progression : (1) masteredConcepts (ce qui est acquis/couvert), (2) missingConcepts (lacunes ou concepts non encore approfondis), (3) overlappingConcepts (idées qui se recoupent entre plusieurs sources), (4) nextTopics (prochains sujets à étudier), (5) practicePrompts (questions d’entraînement ciblées), (6) readinessPct (10..100).',
        ]
          .filter(Boolean)
          .join('\n'),
        config: {
          systemInstruction:
            'Tu es un coach pédagogique et évaluateur de compétences rigoureux. Réponds en français concis.',
          responseMimeType: 'application/json',
          responseSchema: COMPETENCY_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const parsed = JSON.parse(jsonText) as Partial<LearningCompetencyTracker>;
      nb.competency = {
        masteredConcepts: (parsed.masteredConcepts || []).map((x) => String(x).trim()).filter(Boolean).slice(0, 6),
        missingConcepts: (parsed.missingConcepts || []).map((x) => String(x).trim()).filter(Boolean).slice(0, 6),
        overlappingConcepts: (parsed.overlappingConcepts || []).map((x) => String(x).trim()).filter(Boolean).slice(0, 5),
        nextTopics: (parsed.nextTopics || []).map((x) => String(x).trim()).filter(Boolean).slice(0, 5),
        practicePrompts: (parsed.practicePrompts || []).map((x) => String(x).trim()).filter(Boolean).slice(0, 4),
        readinessPct: Math.max(10, Math.min(100, Math.round(Number(parsed.readinessPct ?? 50)))),
        updatedAt: new Date().toISOString(),
      };
      nb.updatedAt = nb.competency.updatedAt;

      return res.json({ notebook: sanitizeNotebookForResponse(nb) });
    } catch (err) {
      const { status, message } = getGeminiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // 16. PERSISTENCE HOOKS
  registerModulePersistence('learning_studio', {
    getState: () => ({
      notebooksStore,
      audioBinaries: Array.from(audioBinaryStore.entries()).map(([k, buf]) => [
        k,
        buf.toString('base64'),
      ]),
    }),
    restoreState: (data) => {
      if (Array.isArray(data.notebooksStore)) {
        notebooksStore.splice(
          0,
          notebooksStore.length,
          ...(data.notebooksStore as LearningNotebookRecord[]),
        );
      }
      if (Array.isArray(data.audioBinaries)) {
        audioBinaryStore.clear();
        for (const [k, b64] of data.audioBinaries as [string, string][]) {
          if (typeof b64 === 'string' && b64.length > 0) {
            audioBinaryStore.set(k, Buffer.from(b64, 'base64'));
          }
        }
      }
    },
  });
}

export function getLearningStudioCollections() {
  return {
    notebooksStore,
    audioBinaryStore,
    buildSourceChunks,
    countWords,
  };
}

