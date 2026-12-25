import type {
  AnalysisResult,
  BriefCategory,
  BriefFieldValue,
  BriefItem,
  BriefStatus,
  CanonicalBriefFields,
  ClientQuestion,
  DeliverableItem,
  QuestionPriority,
  RejectedClaim,
  VagueFlag,
} from '../types/brief';
import { verifyQuoteSpan } from './spanVerifier';
import { analyzeRequest } from './analyzer';

export type GeminiModel = 'gemini-3.5-flash-lite' | 'gemini-3.6-flash';

export const GEMINI_MODELS: Array<{ id: GeminiModel; label: string; note: string }> = [
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', note: 'Recommended default (fast)' },
  { id: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash', note: 'Deeper reasoning' },
];

const KEY_STORAGE = 'briefready_gemini_key_v1';
const MODEL_STORAGE = 'briefready_gemini_model_v2';

export function getEnvGeminiKey(): string {
  const k = import.meta.env?.VITE_GEMINI_API_KEY;
  return typeof k === 'string' ? k.trim() : '';
}

export function getSavedGeminiKey(): string {
  const envKey = getEnvGeminiKey();
  if (envKey) return envKey;
  try {
    return localStorage.getItem(KEY_STORAGE)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function saveGeminiKey(key: string, remember: boolean): void {
  try {
    if (remember && key.trim()) {
      localStorage.setItem(KEY_STORAGE, key.trim());
    } else {
      localStorage.removeItem(KEY_STORAGE);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getSavedGeminiModel(): GeminiModel {
  try {
    const val = localStorage.getItem(MODEL_STORAGE);
    if (val === 'gemini-3.5-flash-lite' || val === 'gemini-3.6-flash') {
      return val;
    }
    // Clear legacy deprecated model selection if present
    localStorage.removeItem('briefready_gemini_model_v1');
  } catch {
    // Ignore
  }
  return 'gemini-3.5-flash-lite';
}

export function saveGeminiModel(model: GeminiModel): void {
  try {
    localStorage.setItem(MODEL_STORAGE, model);
  } catch {
    // Ignore
  }
}

interface RawGeminiPayload {
  summary?: string;
  items?: Array<{
    category: BriefCategory;
    title: string;
    detail: string;
    status: BriefStatus;
    quote: string | null;
    rationale: string;
    questionHint?: string;
  }>;
  vagueTerms?: Array<{
    term: string;
    whyVague: string;
    clarifiesWith: string;
  }>;
  deliverables?: Array<{
    title: string;
    status: 'confirmed' | 'tbc';
    owner: 'client' | 'builder' | 'tbc';
  }>;
  questions?: Array<{
    priority: QuestionPriority;
    category: BriefCategory;
    text: string;
    linkedQuote?: string | null;
  }>;
}

const VALID_CATEGORIES = new Set<BriefCategory>([
  'deliverable',
  'feature',
  'pages',
  'content',
  'deadline',
  'budget',
  'audience',
  'platform',
  'constraint',
  'responsibility',
  'acceptance',
  'brand',
  'integration',
]);

const RESPONSE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          category: { type: 'string', enum: Array.from(VALID_CATEGORIES) },
          title: { type: 'string' },
          detail: { type: 'string' },
          status: { type: 'string', enum: ['confirmed', 'unclear', 'missing'] },
          quote: { type: ['string', 'null'] },
          rationale: { type: 'string' },
          questionHint: { type: 'string' },
        },
        required: ['category', 'title', 'detail', 'status', 'quote', 'rationale'],
      },
    },
    vagueTerms: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          term: { type: 'string' },
          whyVague: { type: 'string' },
          clarifiesWith: { type: 'string' },
        },
        required: ['term', 'whyVague', 'clarifiesWith'],
      },
    },
    deliverables: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          status: { type: 'string', enum: ['confirmed', 'tbc'] },
          owner: { type: 'string', enum: ['client', 'builder', 'tbc'] },
        },
        required: ['title', 'status', 'owner'],
      },
    },
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          priority: { type: 'string', enum: ['critical', 'high', 'normal'] },
          category: { type: 'string', enum: Array.from(VALID_CATEGORIES) },
          text: { type: 'string' },
          linkedQuote: { type: ['string', 'null'] },
        },
        required: ['priority', 'category', 'text'],
      },
    },
  },
  required: ['summary', 'items', 'deliverables', 'questions'],
};

function safeCategory(cat: string | undefined): BriefCategory {
  if (cat && VALID_CATEGORIES.has(cat as BriefCategory)) {
    return cat as BriefCategory;
  }
  return 'deliverable';
}

function safeStatus(s: string | undefined): BriefStatus {
  if (s === 'confirmed' || s === 'unclear' || s === 'missing') return s;
  return 'unclear';
}

function extractTextFromResponse(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const obj = data as Record<string, unknown>;

  // Interactions API: output_text convenience field
  if (typeof obj.output_text === 'string' && obj.output_text.trim()) {
    return obj.output_text;
  }

  // Interactions API: outputs array of content/step objects
  if (Array.isArray(obj.outputs)) {
    const texts: string[] = [];
    for (const entry of obj.outputs) {
      if (!entry || typeof entry !== 'object') continue;
      const e = entry as Record<string, unknown>;
      if (e.type === 'text' && typeof e.text === 'string') {
        texts.push(e.text);
      } else if (typeof e.text === 'string' && e.type !== 'thought') {
        texts.push(e.text);
      } else if (Array.isArray(e.content)) {
        for (const part of e.content) {
          if (part && typeof part === 'object') {
            const p = part as Record<string, unknown>;
            if (typeof p.text === 'string') texts.push(p.text);
          }
        }
      }
    }
    if (texts.length > 0) return texts.join('\n').trim();
  }

  // Interactions API: nested output object
  if (obj.output && typeof obj.output === 'object') {
    const out = obj.output as Record<string, unknown>;
    if (typeof out.text === 'string' && out.text.trim()) return out.text;
  }

  // Legacy generateContent fallback shape
  if (Array.isArray(obj.candidates)) {
    const first = obj.candidates[0] as Record<string, unknown> | undefined;
    const content = first?.content as Record<string, unknown> | undefined;
    const parts = content?.parts;
    if (Array.isArray(parts)) {
      const textPart = parts.find(
        (p) => p && typeof p === 'object' && typeof (p as Record<string, unknown>).text === 'string'
      ) as Record<string, unknown> | undefined;
      if (textPart && typeof textPart.text === 'string') return textPart.text;
    }
  }

  return '';
}

function parseLooseJson(rawText: string): RawGeminiPayload {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned) as RawGeminiPayload;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as RawGeminiPayload;
    }
    throw new Error('Gemini did not return valid JSON.');
  }
}

async function readErrorMessage(res: Response): Promise<string> {
  try {
    const json = (await res.json()) as { error?: { message?: string } };
    return json?.error?.message ? `: ${json.error.message}` : '';
  } catch {
    return '';
  }
}

async function callGeminiInteractions(
  prompt: string,
  apiKey: string,
  model: GeminiModel
): Promise<string> {
  const endpoint = 'https://generativelanguage.googleapis.com/v1beta/interactions';
  const headers = {
    'Content-Type': 'application/json',
    'x-goog-api-key': apiKey,
  };

  // Attempt 1: Interactions API with structured JSON response_format
  const res1 = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      input: prompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: RESPONSE_JSON_SCHEMA,
      },
    }),
  });

  if (res1.ok) {
    const data = await res1.json();
    const txt = extractTextFromResponse(data);
    if (txt) return txt;
  }

  // Attempt 2: Interactions API with prompt-only JSON (handles schema subset quirks)
  if (res1.status === 400 || res1.status === 422) {
    const res2 = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        input: prompt,
      }),
    });
    if (res2.ok) {
      const data = await res2.json();
      const txt = extractTextFromResponse(data);
      if (txt) return txt;
    }
  }

  // Attempt 3: generateContent fallback (legacy endpoint compatibility without deprecated sampling params)
  const gcUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;
  const res3 = await fetch(gcUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json' },
    }),
  });

  if (res3.ok) {
    const data = await res3.json();
    const txt = extractTextFromResponse(data);
    if (txt) return txt;
  }

  const detail = (await readErrorMessage(res1)) || (await readErrorMessage(res3));
  throw new Error(`Gemini (${model}) returned HTTP ${res1.status}${detail}`);
}

function buildFieldsFromItems(items: BriefItem[], summaryText?: string): CanonicalBriefFields {
  const fromCats = (
    key: keyof CanonicalBriefFields,
    label: string,
    cats: BriefCategory[]
  ): BriefFieldValue => {
    const confirmed = items.filter((i) => cats.includes(i.category) && i.status === 'confirmed');
    if (confirmed.length === 0) {
      return { key, label, value: null, status: 'tbc', quote: null };
    }
    return {
      key,
      label,
      value: confirmed.map((i) => i.title).join('; '),
      status: 'confirmed',
      quote: confirmed[0].quote,
    };
  };

  const hasConfirmed = items.some((i) => i.status === 'confirmed');

  return {
    projectTitle: fromCats('projectTitle', 'Deliverable', ['deliverable']),
    summary: {
      key: 'summary',
      label: 'Summary',
      value:
        summaryText?.trim() ||
        (hasConfirmed
          ? items
              .filter((i) => i.status === 'confirmed')
              .slice(0, 3)
              .map((i) => i.title)
              .join(' · ')
          : null),
      status: hasConfirmed ? 'confirmed' : 'tbc',
      quote: items.find((i) => i.status === 'confirmed')?.quote ?? null,
    },
    targetUsers: fromCats('targetUsers', 'Target users', ['audience']),
    pagesOrScope: fromCats('pagesOrScope', 'Pages / scope', ['pages']),
    keyFeatures: fromCats('keyFeatures', 'Features', ['feature']),
    contentProvider: fromCats('contentProvider', 'Content owner', ['responsibility', 'content']),
    brandAssets: fromCats('brandAssets', 'Brand & style', ['brand']),
    platformOrTech: fromCats('platformOrTech', 'Stack & platform', ['platform', 'integration']),
    deadline: fromCats('deadline', 'Deadline', ['deadline']),
    budget: fromCats('budget', 'Budget', ['budget']),
    definitionOfDone: fromCats('definitionOfDone', 'Definition of done', ['acceptance']),
    constraints: fromCats('constraints', 'Constraints', ['constraint']),
  };
}

// Gemini analyzer using the Interactions API (/v1beta/interactions).
// Every confirmed or unclear quote must still pass verifyQuoteSpan().
export async function analyzeWithGemini(
  rawSourceText: string,
  apiKey: string,
  model: GeminiModel = 'gemini-3.5-flash-lite'
): Promise<AnalysisResult> {
  const sourceText = rawSourceText.trim();
  const key = apiKey.trim();
  if (!key) {
    throw new Error('Add your Gemini API key in Settings first.');
  }

  const prompt = `You are Aki Helper, a calm, strict project-brief reviewer for freelancers and small teams.
Analyze the client's pasted project request and return ONLY valid JSON matching this exact shape (no markdown fences, no extra text):
{
  "summary": "1 concise sentence summarizing ONLY explicitly confirmed facts. No guesses.",
  "items": [
    {
      "category": "deliverable | feature | pages | content | deadline | budget | audience | platform | constraint | responsibility | acceptance | brand | integration",
      "title": "Short clear title (max 10 words)",
      "detail": "Concise factual explanation without inventing details",
      "status": "confirmed | unclear | missing",
      "quote": "EXACT verbatim substring copied character-for-character from the request for confirmed/unclear items, or null for missing",
      "rationale": "1 short sentence explaining why it has that status",
      "questionHint": "Short direct question for the client if unclear or missing, else empty string"
    }
  ],
  "vagueTerms": [
    {
      "term": "EXACT word/phrase from the request like modern, simple, ASAP, quickly, affordable",
      "whyVague": "Short reason it creates ambiguity",
      "clarifiesWith": "Short question that settles it"
    }
  ],
  "deliverables": [
    {
      "title": "Concise deliverable checklist line",
      "status": "confirmed | tbc",
      "owner": "client | builder | tbc"
    }
  ],
  "questions": [
    {
      "priority": "critical | high | normal",
      "category": "same category enum",
      "text": "Short polite direct question ready to send to the client",
      "linkedQuote": "EXACT substring from the request or null"
    }
  ]
}

Strict rules:
- NEVER invent pages, deadlines, tech stacks, budgets, or features not stated.
- Keep "questions" short and prioritized (max 7 crisp questions).
- For every confirmed or unclear item, "quote" MUST appear verbatim in the request.
- Always check missing core decisions (pages/scope, features, audience, content ownership, brand/style, deadline, budget, platform/hosting, definition of done).

CLIENT PROJECT REQUEST:
"""
${sourceText}
"""`;

  const rawJsonText = await callGeminiInteractions(prompt, key, model);
  if (!rawJsonText.trim()) {
    throw new Error('Gemini returned an empty response.');
  }

  const parsed = parseLooseJson(rawJsonText);
  const baseline = analyzeRequest(sourceText);

  const verifiedItems: BriefItem[] = [];
  const rejectedClaims: RejectedClaim[] = [];

  (parsed.items ?? []).forEach((f, idx) => {
    const status = safeStatus(f.status);
    const category = safeCategory(f.category);

    if (status === 'missing') {
      verifiedItems.push({
        id: `gm-item-${idx}-${Date.now()}`,
        category,
        title: f.title?.trim() || 'Missing decision',
        detail: f.detail?.trim() || 'To be confirmed.',
        status: 'missing',
        quote: null,
        span: null,
        verification: 'gap',
        rationale: f.rationale?.trim() || 'Not specified in the request.',
        questionHint: f.questionHint?.trim() ?? '',
        humanEdited: false,
        sourceEngine: 'gemini',
      });
      return;
    }

    const span = verifyQuoteSpan(sourceText, f.quote);
    if (!span) {
      rejectedClaims.push({
        id: `rej-${idx}-${Date.now()}`,
        title: f.title?.trim() || 'Claim',
        claimedQuote: f.quote ?? '(empty quote)',
        reason: 'Quote was not found verbatim in the original request.',
      });
      return;
    }

    verifiedItems.push({
      id: `gm-item-${idx}-${Date.now()}`,
      category,
      title: f.title?.trim() || span.matchedText,
      detail: f.detail?.trim() || '',
      status,
      quote: span.matchedText,
      span,
      verification: 'verified',
      rationale: f.rationale?.trim() || '',
      questionHint: f.questionHint?.trim() ?? '',
      humanEdited: false,
      sourceEngine: 'gemini',
    });
  });

  if (verifiedItems.length === 0) {
    return { ...baseline, rejectedClaims };
  }

  const statusOrder = { confirmed: 0, unclear: 1, missing: 2 };
  verifiedItems.sort((a, b) => statusOrder[a.status] - statusOrder[b.status]);

  const vagueFlags: VagueFlag[] = [];
  (parsed.vagueTerms ?? []).forEach((vt, idx) => {
    const span = verifyQuoteSpan(sourceText, vt.term);
    if (!span) return;
    if (vagueFlags.some((f) => span.start < f.end && span.end > f.start)) return;
    vagueFlags.push({
      id: `gm-vague-${idx}`,
      term: span.matchedText,
      start: span.start,
      end: span.end,
      category: 'scope',
      whyVague: vt.whyVague?.trim() || 'Subjective term needing clarification.',
      clarifiesWith: vt.clarifiesWith?.trim() || 'Could you clarify what this means specifically?',
      severity: 'high',
    });
  });

  const deliverables: DeliverableItem[] =
    Array.isArray(parsed.deliverables) && parsed.deliverables.length > 0
      ? parsed.deliverables.map((d, idx) => ({
          id: `gm-del-${idx}-${Date.now()}`,
          title: d.title?.trim() || 'Deliverable',
          status: d.status === 'confirmed' ? 'confirmed' : 'tbc',
          owner: d.owner === 'client' || d.owner === 'builder' ? d.owner : 'tbc',
          completed: false,
          sourceItemId: null,
          quote: null,
        }))
      : baseline.deliverables;

  const questions: ClientQuestion[] =
    Array.isArray(parsed.questions) && parsed.questions.length > 0
      ? parsed.questions.slice(0, 8).map((q, idx) => {
          const validSpan = verifyQuoteSpan(sourceText, q.linkedQuote);
          return {
            id: `gm-q-${idx}-${Date.now()}`,
            priority:
              q.priority === 'critical' || q.priority === 'high' || q.priority === 'normal'
                ? q.priority
                : 'high',
            category: safeCategory(q.category),
            text: q.text?.trim() || '',
            linkedItemId: null,
            linkedQuote: validSpan ? validSpan.matchedText : null,
            included: idx < 7,
          };
        })
      : baseline.questions;

  return {
    id: `gemini-${Date.now()}`,
    sourceText,
    items: verifiedItems,
    vagueFlags: vagueFlags.length > 0 ? vagueFlags : baseline.vagueFlags,
    deliverables,
    questions: questions.filter((q) => q.text.length > 0),
    fields: buildFieldsFromItems(verifiedItems, parsed.summary),
    rejectedClaims,
    engineUsed: 'gemini-verified',
    analyzedAt: new Date().toISOString(),
  };
}
