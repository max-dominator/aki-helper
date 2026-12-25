export type BriefStatus = 'confirmed' | 'unclear' | 'missing';

export type BriefCategory =
  | 'deliverable'
  | 'feature'
  | 'pages'
  | 'content'
  | 'deadline'
  | 'budget'
  | 'audience'
  | 'platform'
  | 'constraint'
  | 'responsibility'
  | 'acceptance'
  | 'brand'
  | 'integration';

export interface SpanOffset {
  start: number;
  end: number;
  matchType: 'exact' | 'case-insensitive' | 'normalized';
  matchedText: string;
}

export type VerificationState =
  | 'verified'
  | 'unverified'
  | 'human-confirmed'
  | 'gap';

export interface BriefItem {
  id: string;
  category: BriefCategory;
  title: string;
  detail: string;
  status: BriefStatus;
  quote: string | null;
  span: SpanOffset | null;
  verification: VerificationState;
  rationale: string;
  questionHint: string;
  humanEdited: boolean;
  sourceEngine: 'local' | 'gemini' | 'human';
  historyNote?: string;
}

export interface VagueFlag {
  id: string;
  term: string;
  start: number;
  end: number;
  category: 'timeline' | 'aesthetic' | 'scope' | 'budget' | 'quality' | 'hedge';
  whyVague: string;
  clarifiesWith: string;
  severity: 'high' | 'medium';
}

export interface DeliverableItem {
  id: string;
  title: string;
  status: 'confirmed' | 'tbc';
  owner: 'client' | 'builder' | 'tbc';
  completed: boolean;
  sourceItemId: string | null;
  quote: string | null;
  notes?: string;
}

export type QuestionPriority = 'critical' | 'high' | 'normal';

export interface ClientQuestion {
  id: string;
  priority: QuestionPriority;
  category: BriefCategory;
  text: string;
  linkedItemId: string | null;
  linkedQuote: string | null;
  included: boolean;
  answerNote?: string;
}

export interface BriefFieldValue {
  label: string;
  key: keyof CanonicalBriefFields;
  value: string | null;
  status: 'confirmed' | 'tbc';
  quote: string | null;
  editedByHuman?: boolean;
}

export interface CanonicalBriefFields {
  projectTitle: BriefFieldValue;
  summary: BriefFieldValue;
  targetUsers: BriefFieldValue;
  pagesOrScope: BriefFieldValue;
  keyFeatures: BriefFieldValue;
  contentProvider: BriefFieldValue;
  brandAssets: BriefFieldValue;
  platformOrTech: BriefFieldValue;
  deadline: BriefFieldValue;
  budget: BriefFieldValue;
  definitionOfDone: BriefFieldValue;
  constraints: BriefFieldValue;
}

export interface RejectedClaim {
  id: string;
  title: string;
  claimedQuote: string;
  reason: string;
}

export interface ThreadMessage {
  id: string;
  label: string;
  text: string;
  addedAt: string;
}

export interface AnalysisResult {
  id: string;
  sourceText: string;
  thread?: ThreadMessage[];
  previousClarity?: number;
  items: BriefItem[];
  vagueFlags: VagueFlag[];
  deliverables: DeliverableItem[];
  questions: ClientQuestion[];
  fields: CanonicalBriefFields;
  rejectedClaims: RejectedClaim[];
  engineUsed: 'local' | 'gemini-verified';
  analyzedAt: string;
}

export interface SavedBriefEntry {
  id: string;
  title: string;
  clarityScore: number;
  engineUsed: AnalysisResult['engineUsed'];
  updatedAt: string;
  result: AnalysisResult;
}

export interface AnalysisMetrics {
  clarityScore: number;
  confirmedCount: number;
  unclearCount: number;
  missingCount: number;
  vagueCount: number;
  verifiedQuotes: number;
  totalQuotes: number;
  rejectedCount: number;
  checklistConfirmed: number;
  checklistTotal: number;
  includedQuestions: number;
}

export type FxQuality = 'high' | 'balanced' | 'eco';

export type ThemeMode = 'light' | 'dark';

export type WorkbenchTab = 'findings' | 'brief' | 'questions' | 'export';
