import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight,
  CheckCircle2,
  Sparkles,
  ArrowLeft,
  ListChecks,
  MessageSquare,
  FileText,
  Share2,
  Loader2,
  ClipboardPaste,
  Upload,
  X,
  RotateCcw,
} from 'lucide-react';
import type {
  AnalysisResult,
  BriefCategory,
  BriefStatus,
  CanonicalBriefFields,
  ClientQuestion,
  DeliverableItem,
  FxQuality,
  SavedBriefEntry,
  ThemeMode,
  WorkbenchTab,
} from './types/brief';
import { analyzeRequest, computeMetrics } from './engine/analyzer';
import {
  analyzeWithGemini,
  getSavedGeminiKey,
  getSavedGeminiModel,
  saveGeminiKey,
  saveGeminiModel,
  type GeminiModel,
} from './engine/gemini';
import { buildMarkdownBrief, buildClientChatMessage } from './engine/exporter';
import { shareOrCopyText } from './utils/share';
import { loadHistory, removeFromHistory, upsertHistory } from './utils/history';
import { soundEngine } from './audio/soundEngine';
import { BriefCgiScene } from './components/cgi/BriefCgiScene';
import { AmbientBackdrop } from './components/cgi/AmbientBackdrop';
import { ScanOverlay } from './components/gfx/ScanOverlay';
import { ParticleBurst } from './components/gfx/ParticleBurst';
import { AnimatedNumber } from './components/gfx/AnimatedNumber';
import { TopBar } from './components/workbench/TopBar';
import { SourcePane } from './components/workbench/SourcePane';
import { BriefPane } from './components/workbench/BriefPane';
import { ExportModal } from './components/workbench/ExportModal';
import { SettingsModal } from './components/workbench/SettingsModal';
import { HistoryDrawer } from './components/workbench/HistoryDrawer';

const STORAGE_KEY = 'briefready_saved_analysis_v1';
const THEME_KEY = 'briefready_theme_v1';

const CATEGORY_TO_FIELD: Partial<Record<BriefCategory, keyof CanonicalBriefFields>> = {
  deliverable: 'projectTitle',
  audience: 'targetUsers',
  pages: 'pagesOrScope',
  feature: 'keyFeatures',
  content: 'contentProvider',
  responsibility: 'contentProvider',
  brand: 'brandAssets',
  platform: 'platformOrTech',
  integration: 'platformOrTech',
  deadline: 'deadline',
  budget: 'budget',
  acceptance: 'definitionOfDone',
  constraint: 'constraints',
};

interface ToastState {
  msg: string;
  undo?: () => void;
}

export default function App() {
  const [inputText, setInputText] = useState<string>('');
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // Ignore
    }
    return 'light';
  });
  const [geminiKey, setGeminiKey] = useState<string>(() => getSavedGeminiKey());
  const [rememberKey, setRememberKey] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem('briefready_gemini_key_v1'));
    } catch {
      return false;
    }
  });
  const [geminiModel, setGeminiModel] = useState<GeminiModel>(() => getSavedGeminiModel());
  const [useGemini, setUseGemini] = useState<boolean>(() => Boolean(getSavedGeminiKey()));

  const [history, setHistory] = useState<SavedBriefEntry[]>(() => loadHistory());
  const [historyOpen, setHistoryOpen] = useState(false);

  const [result, setResult] = useState<AnalysisResult | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved) as AnalysisResult;
    } catch {
      // Ignore
    }
    return null;
  });
  const [mode, setMode] = useState<'landing' | 'workbench'>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) ? 'workbench' : 'landing';
    } catch {
      return 'landing';
    }
  });
  const [tab, setTab] = useState<WorkbenchTab>('findings');
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [fxQuality, setFxQuality] = useState<FxQuality>(() => {
    if (typeof window !== 'undefined') {
      const mobile =
        window.innerWidth < 768 || window.matchMedia?.('(pointer: coarse)').matches;
      return mobile ? 'balanced' : 'high';
    }
    return 'high';
  });
  const [sfxMuted, setSfxMuted] = useState<boolean>(() => soundEngine.isMuted());
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeLabel, setAnalyzeLabel] = useState('Analyzing request…');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [burstKey, setBurstKey] = useState(0);
  const [rippleKey, setRippleKey] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#111110' : '#FFFFFF');
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      if (result) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(result));
        setHistory(upsertHistory(result));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Ignore
    }
  }, [result]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExportOpen(false);
        setSettingsOpen(false);
        setHistoryOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const metrics = useMemo(() => (result ? computeMetrics(result) : null), [result]);
  const activeItem = result?.items.find((i) => i.id === activeItemId) ?? null;

  const clarityDelta =
    result && typeof result.previousClarity === 'number' && metrics
      ? metrics.clarityScore - result.previousClarity
      : null;

  const notify = (msg: string, undo?: () => void) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ msg, undo });
    toastTimerRef.current = window.setTimeout(() => setToast(null), undo ? 4800 : 2400);
  };

  const triggerBurst = () => {
    setBurstKey((k) => k + 1);
    setRippleKey((r) => r + 1);
  };

  const runAnalysis = async (
    textToAnalyze: string,
    opts: { forceGemini?: boolean; previousClarity?: number; preserveId?: string } = {}
  ) => {
    const clean = textToAnalyze.trim();
    if (!clean) {
      soundEngine.errorTone();
      notify('Paste a project request first');
      return;
    }

    const wantGemini = Boolean(opts.forceGemini || useGemini);
    if (wantGemini && !geminiKey.trim()) {
      soundEngine.flagAlert();
      setSettingsOpen(true);
      notify('Add a Gemini API key to use Gemini');
      return;
    }

    setErrorBanner(null);
    soundEngine.unlock();
    soundEngine.scanStart();
    setRippleKey((r) => r + 1);
    setAnalyzing(true);
    setAnalyzeLabel(wantGemini ? `Analyzing with ${geminiModel}…` : 'Reviewing request…');

    try {
      let nextResult: AnalysisResult;
      if (wantGemini && geminiKey.trim()) {
        nextResult = await analyzeWithGemini(clean, geminiKey, geminiModel);
      } else {
        await new Promise((r) => window.setTimeout(r, 380));
        nextResult = analyzeRequest(clean);
      }

      if (opts.preserveId) nextResult.id = opts.preserveId;
      if (typeof opts.previousClarity === 'number') {
        nextResult.previousClarity = opts.previousClarity;
      }

      setResult(nextResult);
      setInputText(clean);
      setMode('workbench');
      setTab('findings');
      setActiveItemId(nextResult.items.find((i) => i.span !== null)?.id ?? null);
      const nextScore = computeMetrics(nextResult).clarityScore;
      soundEngine.scanComplete(nextScore);

      if (typeof opts.previousClarity === 'number') {
        const diff = nextScore - opts.previousClarity;
        notify(
          diff > 0
            ? `Brief updated (+${diff}% clarity)`
            : 'Brief updated from client reply'
        );
        if (diff > 0) triggerBurst();
      } else if (wantGemini) {
        notify(`Analyzed with ${geminiModel}`);
      }
    } catch (err) {
      soundEngine.errorTone();
      const msg = err instanceof Error ? err.message : 'Gemini call failed';
      setErrorBanner(`${msg} — showing local review instead.`);
      const fallback = analyzeRequest(clean);
      if (opts.preserveId) fallback.id = opts.preserveId;
      if (typeof opts.previousClarity === 'number') {
        fallback.previousClarity = opts.previousClarity;
      }
      setResult(fallback);
      setInputText(clean);
      setMode('workbench');
      setActiveItemId(fallback.items.find((i) => i.span !== null)?.id ?? null);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAddClientReply = (replyText: string) => {
    if (!result || !metrics) return;
    const turnNum = (result.sourceText.match(/\n\nClient reply #\d+:/g)?.length ?? 0) + 2;
    const combined = `${result.sourceText}\n\nClient reply #${turnNum - 1}:\n${replyText.trim()}`;
    void runAnalysis(combined, {
      previousClarity: metrics.clarityScore,
      preserveId: result.id,
    });
  };

  const handleRecordAnswer = (question: ClientQuestion, answer: string) => {
    if (!result) return;
    triggerBurst();
    const fieldKey = CATEGORY_TO_FIELD[question.category];
    const nextFields = { ...result.fields };
    if (fieldKey) {
      const existing = nextFields[fieldKey];
      nextFields[fieldKey] = {
        ...existing,
        value: existing.status === 'confirmed' && existing.value ? `${existing.value}; ${answer}` : answer,
        status: 'confirmed',
        editedByHuman: true,
      };
    }

    const nextItems = result.items.map((item) =>
      (question.linkedItemId && item.id === question.linkedItemId) ||
      (item.category === question.category && item.status !== 'confirmed')
        ? {
            ...item,
            status: 'confirmed' as BriefStatus,
            detail: `${item.detail} — Client confirmed: "${answer}"`,
            verification: item.span ? item.verification : 'human-confirmed',
            humanEdited: true,
          }
        : item
    );

    const nextQuestions = result.questions.map((q) =>
      q.id === question.id ? { ...q, answerNote: answer, included: false } : q
    );

    setResult({
      ...result,
      fields: nextFields,
      items: nextItems,
      questions: nextQuestions,
    });
    notify('Saved answer & updated draft brief');
  };

  const handleDeleteQuestion = (question: ClientQuestion) => {
    if (!result) return;
    const prev = result;
    setResult({
      ...result,
      questions: result.questions.filter((q) => q.id !== question.id),
    });
    notify('Removed question', () => {
      soundEngine.buttonPress();
      setResult(prev);
    });
  };

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        notify('Clipboard is empty');
        return;
      }
      soundEngine.buttonPress();
      setInputText(text);
    } catch {
      soundEngine.errorTone();
      notify('Paste blocked — use Ctrl+V');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      soundEngine.buttonPress();
      setInputText(text.slice(0, 20000));
      notify(`Loaded ${file.name}`);
    } catch {
      soundEngine.errorTone();
      notify('Could not read file');
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveGemini = (
    key: string,
    model: GeminiModel,
    remember: boolean,
    enableNow: boolean
  ) => {
    setGeminiKey(key);
    setGeminiModel(model);
    setRememberKey(remember);
    saveGeminiKey(key, remember);
    saveGeminiModel(model);
    setUseGemini(enableNow && Boolean(key));
  };

  const handleReclassifyItem = (id: string, nextStatus: BriefStatus) => {
    if (!result) return;
    if (nextStatus === 'confirmed') {
      soundEngine.confirmLock();
      triggerBurst();
    } else {
      soundEngine.buttonPress();
    }
    setResult({
      ...result,
      items: result.items.map((item) =>
        item.id === id
          ? {
              ...item,
              status: nextStatus,
              verification:
                nextStatus === 'confirmed'
                  ? item.span
                    ? 'verified'
                    : 'human-confirmed'
                  : nextStatus === 'missing'
                    ? 'gap'
                    : item.span
                      ? 'verified'
                      : 'gap',
              humanEdited: true,
            }
          : item
      ),
    });
  };

  const handleUpdateField = (
    key: keyof CanonicalBriefFields,
    value: string | null,
    status: 'confirmed' | 'tbc'
  ) => {
    if (!result) return;
    if (status === 'confirmed') triggerBurst();
    setResult({
      ...result,
      fields: {
        ...result.fields,
        [key]: { ...result.fields[key], value, status, editedByHuman: true },
      },
    });
  };

  const handleToggleSfx = () => {
    const next = !sfxMuted;
    setSfxMuted(next);
    soundEngine.setMuted(next);
  };

  return (
    <div className="relative min-h-[100dvh] bg-[var(--bg)] text-[var(--ink)] flex flex-col safe-pt">
      <AmbientBackdrop
        theme={theme}
        fxQuality={fxQuality}
        analyzing={analyzing}
        rippleTrigger={rippleKey}
      />

      <div className="relative z-10 flex min-h-[100dvh] flex-col">
        <TopBar
          mode={mode}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          useGemini={useGemini}
          hasGeminiKey={Boolean(geminiKey)}
          historyCount={history.length}
          onOpenHistory={() => setHistoryOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenExport={mode === 'workbench' ? () => setExportOpen(true) : undefined}
          onBackHome={() => {
            setInputText('');
            setMode('landing');
          }}
        />

        <main className="no-print flex-1">
          <AnimatePresence mode="wait" initial={false}>
            {mode === 'landing' ? (
              <motion.section
                key="landing"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, filter: 'blur(4px)', scale: 0.99 }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="mx-auto flex max-w-[740px] flex-col justify-center px-4 sm:px-6 pt-14 sm:pt-20 pb-20"
              >
                <div className="space-y-3 text-center">
                  <motion.h1
                    initial={{ opacity: 0, y: 16, filter: 'blur(8px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                    className="text-3xl sm:text-[44px] font-semibold tracking-[-0.03em] leading-[1.08] text-[var(--ink)]"
                  >
                    Turn vague requests into clear briefs.
                  </motion.h1>
                  <motion.p
                    initial={{ opacity: 0, y: 12, filter: 'blur(4px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    transition={{ duration: 0.6, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
                    className="mx-auto max-w-lg text-[15px] leading-relaxed text-[var(--ink-secondary)]"
                  >
                    Paste any client chat or email to see what is confirmed, what is unclear, and
                    what questions to ask before work begins.
                  </motion.p>
                </div>

                {/* Request input */}
                <motion.div
                  initial={{ opacity: 0, y: 18, scale: 0.985 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.65, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
                  className={`composer-frame mt-9 rounded-2xl border border-[var(--border)] bg-[var(--surface)]/80 backdrop-blur-xl p-4 sm:p-5 space-y-3 ${
                    analyzing ? 'is-analyzing' : ''
                  }`}
                  style={{ boxShadow: 'var(--sheet-shadow)' }}
                >
                  <textarea
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                        void runAnalysis(inputText);
                      }
                    }}
                    rows={5}
                    placeholder="Paste a client request, chat message, or email…"
                    className="w-full resize-none bg-transparent font-serif text-[17.5px] leading-[1.68] text-[var(--ink)] placeholder:text-[var(--placeholder)] focus:outline-none"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {/* Engine switch */}
                      <div className="inline-flex rounded-full border border-[var(--border)] bg-[var(--bg)] p-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.buttonPress();
                            setUseGemini(false);
                          }}
                          className={`rounded-full px-3 py-1 font-medium transition-colors cursor-pointer ${
                            !useGemini
                              ? 'bg-[var(--btn-bg)] text-[var(--btn-fg)]'
                              : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                          }`}
                        >
                          Local
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.buttonPress();
                            if (!geminiKey.trim()) {
                              setSettingsOpen(true);
                            } else {
                              setUseGemini(true);
                            }
                          }}
                          className={`inline-flex items-center gap-1 rounded-full px-3 py-1 font-medium transition-colors cursor-pointer ${
                            useGemini && geminiKey
                              ? 'bg-[var(--accent)] text-white'
                              : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                          }`}
                        >
                          <Sparkles className="h-3 w-3" />
                          Gemini
                        </button>
                      </div>

                      {/* Paste / Upload / Clear */}
                      {!inputText ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void handlePasteClipboard()}
                            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs text-[var(--ink-secondary)] hover:bg-[var(--bg)] hover:text-[var(--ink)] cursor-pointer"
                            title="Paste from clipboard"
                          >
                            <ClipboardPaste className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Paste</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs text-[var(--ink-secondary)] hover:bg-[var(--bg)] hover:text-[var(--ink)] cursor-pointer"
                            title="Upload .txt, .md, or .eml file"
                          >
                            <Upload className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Upload</span>
                          </button>
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept=".txt,.md,.eml,.csv,text/plain"
                            onChange={handleFileUpload}
                            className="hidden"
                          />
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.buttonPress();
                            setInputText('');
                          }}
                          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                          Clear
                        </button>
                      )}
                    </div>

                    <motion.button
                      type="button"
                      disabled={analyzing}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => void runAnalysis(inputText)}
                      className="btn-sheen inline-flex w-full sm:w-auto items-center justify-center gap-1.5 rounded-full bg-[var(--btn-bg)] px-5 py-2.5 sm:py-2 text-sm font-medium text-[var(--btn-fg)] hover:bg-[var(--btn-hover)] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {analyzing ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <>
                          Analyze
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </motion.button>
                  </div>
                </motion.div>
              </motion.section>
            ) : (
              result &&
              metrics && (
                <motion.section
                  key="workbench"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  className="mx-auto max-w-[1200px] px-4 sm:px-6 pt-6 pb-24 lg:pb-12 space-y-6"
                >
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.buttonPress();
                          setInputText('');
                          setMode('landing');
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        New request
                      </button>

                      <div className="flex items-center gap-3 text-xs">
                        <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                          {result.engineUsed === 'gemini-verified'
                            ? `${geminiModel} · ${metrics.verifiedQuotes}/${metrics.totalQuotes} verified`
                            : `Local · ${metrics.verifiedQuotes}/${metrics.totalQuotes} verified`}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void runAnalysis(result.sourceText, {
                              forceGemini: true,
                              preserveId: result.id,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer"
                        >
                          <Sparkles className="h-3 w-3" />
                          {result.engineUsed === 'gemini-verified'
                            ? 'Re-run Gemini'
                            : 'Ask Gemini'}
                        </button>
                      </div>
                    </div>

                    {errorBanner && (
                      <div className="rounded-lg bg-[var(--warn-soft)] px-3.5 py-2 text-xs text-[var(--warn)]">
                        {errorBanner}
                      </div>
                    )}

                    {/* Readiness summary and optional 3D preview */}
                    <div className="flex flex-wrap items-center justify-between gap-4 border-y border-[var(--border)] py-4">
                      <div className="space-y-2 flex-1 min-w-[240px]">
                        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
                          <div className="flex items-baseline gap-2">
                            <span className="text-xl font-semibold tracking-tight text-[var(--ink)] tabular-nums">
                              <AnimatedNumber value={metrics.clarityScore} suffix="% clear" />
                            </span>
                            {clarityDelta !== null && clarityDelta !== 0 && (
                              <motion.span
                                key={clarityDelta}
                                initial={{ scale: 0.7, opacity: 0, y: 4 }}
                                animate={{ scale: 1, opacity: 1, y: 0 }}
                                className="font-mono text-xs font-medium tabular-nums"
                                style={{
                                  color: clarityDelta > 0 ? 'var(--ok)' : 'var(--err)',
                                }}
                              >
                                {clarityDelta > 0 ? `+${clarityDelta}%` : `${clarityDelta}%`}
                              </motion.span>
                            )}
                          </div>
                          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-secondary)]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[var(--ok)]" />
                            <AnimatedNumber value={metrics.confirmedCount} /> confirmed
                          </span>
                          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-secondary)]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[var(--warn)]" />
                            <AnimatedNumber value={metrics.unclearCount} /> unclear
                          </span>
                          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-secondary)]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[var(--err)]" />
                            <AnimatedNumber value={metrics.missingCount} /> missing
                          </span>
                        </div>

                        <div className="h-1.5 w-full max-w-md overflow-hidden rounded-full bg-[var(--border)]">
                          <motion.div
                            className="progress-shimmer h-full rounded-full"
                            initial={{ width: 0 }}
                            animate={{ width: `${metrics.clarityScore}%` }}
                            transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                            style={{
                              backgroundColor:
                                metrics.clarityScore >= 65
                                  ? 'var(--ok)'
                                  : metrics.clarityScore >= 35
                                    ? 'var(--warn)'
                                    : 'var(--err)',
                            }}
                          />
                        </div>
                      </div>

                      {fxQuality !== 'eco' && (
                        <div className="hidden md:block h-[76px] w-[140px] shrink-0">
                          <BriefCgiScene
                            clarityScore={metrics.clarityScore}
                            confirmedCount={metrics.confirmedCount}
                            unclearCount={metrics.unclearCount}
                            missingCount={metrics.missingCount}
                            scanning={analyzing}
                            fxQuality={fxQuality}
                            theme={theme}
                            activeStatus={activeItem?.status ?? null}
                            compact
                            className="h-full w-full"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Two-column review layout */}
                  <div className="grid items-start gap-8 lg:grid-cols-12 lg:gap-10">
                    <div className="lg:col-span-5">
                      <SourcePane
                        sourceText={result.sourceText}
                        items={result.items}
                        vagueFlags={result.vagueFlags}
                        activeItemId={activeItemId}
                        onSelectItem={setActiveItemId}
                        onReanalyze={(text) =>
                          void runAnalysis(text, { preserveId: result.id })
                        }
                        onAddClientReply={handleAddClientReply}
                      />
                    </div>
                    <div className="lg:col-span-7 min-w-0">
                      <BriefPane
                        result={result}
                        tab={tab}
                        onChangeTab={setTab}
                        activeItemId={activeItemId}
                        onSelectItem={setActiveItemId}
                        onReclassifyItem={handleReclassifyItem}
                        onUpdateField={handleUpdateField}
                        onChangeDeliverables={(deliverables: DeliverableItem[]) =>
                          setResult({ ...result, deliverables })
                        }
                        onChangeQuestions={(questions: ClientQuestion[]) =>
                          setResult({ ...result, questions })
                        }
                        onRecordAnswer={handleRecordAnswer}
                        onDeleteQuestion={handleDeleteQuestion}
                        onNotifyCopy={notify}
                        onConfirmCelebration={triggerBurst}
                      />
                    </div>
                  </div>
                </motion.section>
              )
            )}
          </AnimatePresence>
        </main>

        {result && (
          <article className="print-only p-8 font-sans text-black">
            <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">
              {buildMarkdownBrief(result)}
            </pre>
          </article>
        )}

        {/* Mobile bottom nav */}
        {mode === 'workbench' && result && (
          <nav
            aria-label="Mobile review navigation"
            className="no-print lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur-md safe-pb"
          >
            <div className="grid grid-cols-4 h-14">
              {(
                [
                  { id: 'findings', label: 'Review', icon: FileText },
                  { id: 'brief', label: 'Brief', icon: ListChecks },
                  { id: 'questions', label: 'Questions', icon: MessageSquare },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      soundEngine.panelSwitch();
                      setTab(id);
                      document
                        .getElementById('brief-desk')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
                      active ? 'text-[var(--ink)]' : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={async () => {
                  soundEngine.copySuccess();
                  const outcome = await shareOrCopyText(
                    'Aki Helper — Questions to clarify',
                    buildClientChatMessage(result)
                  );
                  notify(outcome === 'shared' ? 'Opened share sheet' : 'Copied message');
                }}
                className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-[var(--ok)] cursor-pointer"
              >
                <Share2 className="h-4 w-4" />
                <span>Share</span>
              </button>
            </div>
          </nav>
        )}

        <ScanOverlay visible={analyzing} label={analyzeLabel} />
        <ParticleBurst triggerKey={burstKey} color={theme === 'dark' ? '#4FC284' : '#157347'} />

        {result && (
          <ExportModal
            open={exportOpen}
            onClose={() => setExportOpen(false)}
            result={result}
            onNotifyCopy={notify}
          />
        )}

        <HistoryDrawer
          open={historyOpen}
          onClose={() => setHistoryOpen(false)}
          entries={history}
          activeId={result?.id ?? null}
          onSelect={(entry) => {
            setResult(entry.result);
            setMode('workbench');
            setTab('findings');
            setActiveItemId(entry.result.items.find((i) => i.span !== null)?.id ?? null);
          }}
          onDelete={(id) => {
            const removed = history.find((e) => e.id === id);
            setHistory(removeFromHistory(id));
            if (result?.id === id) {
              setResult(null);
              setMode('landing');
            }
            if (removed) {
              notify(`Deleted "${removed.title}"`, () => {
                setHistory(upsertHistory(removed.result));
              });
            }
          }}
        />

        <SettingsModal
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          apiKey={geminiKey}
          rememberKey={rememberKey}
          model={geminiModel}
          onSaveGemini={handleSaveGemini}
          sfxMuted={sfxMuted}
          onToggleSfx={handleToggleSfx}
          fxQuality={fxQuality}
          onChangeFx={setFxQuality}
          rejectedCount={result?.rejectedClaims.length ?? 0}
        />

        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              className="no-print fixed bottom-20 lg:bottom-6 left-1/2 z-50 -translate-x-1/2 flex items-center gap-2.5 rounded-full bg-[var(--btn-bg)] px-4 py-2 text-xs font-medium text-[var(--btn-fg)] shadow-lg whitespace-nowrap"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--ok)]" />
              <span>{toast.msg}</span>
              {toast.undo && (
                <button
                  type="button"
                  onClick={() => {
                    toast.undo?.();
                    setToast(null);
                  }}
                  className="ml-1 inline-flex items-center gap-1 border-l border-current/25 pl-2.5 font-semibold underline-offset-2 hover:underline cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  Undo
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
