import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Sparkles, Check, Volume2, VolumeX, Box } from 'lucide-react';
import {
  GEMINI_MODELS,
  getEnvGeminiKey,
  type GeminiModel,
} from '../../engine/gemini';
import type { FxQuality } from '../../types/brief';
import { soundEngine } from '../../audio/soundEngine';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  apiKey: string;
  rememberKey: boolean;
  model: GeminiModel;
  onSaveGemini: (key: string, model: GeminiModel, remember: boolean, enableNow: boolean) => void;
  sfxMuted: boolean;
  onToggleSfx: () => void;
  fxQuality: FxQuality;
  onChangeFx: (q: FxQuality) => void;
  rejectedCount: number;
}

export function SettingsModal({
  open,
  onClose,
  apiKey,
  rememberKey,
  model,
  onSaveGemini,
  sfxMuted,
  onToggleSfx,
  fxQuality,
  onChangeFx,
  rejectedCount,
}: SettingsModalProps) {
  const [draftKey, setDraftKey] = useState(apiKey);
  const [draftModel, setDraftModel] = useState<GeminiModel>(model);
  const [draftRemember, setDraftRemember] = useState(rememberKey);
  const [savedToast, setSavedToast] = useState(false);

  const hasEnvKey = Boolean(getEnvGeminiKey());

  useEffect(() => {
    if (open) {
      setDraftKey(apiKey);
      setDraftModel(model);
      setDraftRemember(rememberKey);
      setSavedToast(false);
    }
  }, [open, apiKey, model, rememberKey]);

  const handleSave = (enable: boolean) => {
    soundEngine.confirmLock();
    onSaveGemini(draftKey.trim(), draftModel, draftRemember, enable && Boolean(draftKey.trim()));
    setSavedToast(true);
    window.setTimeout(() => {
      setSavedToast(false);
      onClose();
    }, 550);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-[2px]"
          style={{ backgroundColor: 'var(--scrim)' }}
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 6 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[88vh] overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-6 shadow-xl"
          >
            <div className="flex items-center justify-between pb-4 border-b border-[var(--border)]">
              <h2 className="text-base font-semibold text-[var(--ink)]">Settings</h2>
              <button
                type="button"
                onClick={onClose}
                className="rounded-full p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface)] hover:text-[var(--ink)] cursor-pointer"
                aria-label="Close settings"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-6">
              {/* Gemini Configuration */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-medium text-[var(--ink)]">
                  <Sparkles className="h-4 w-4 text-[var(--accent)]" />
                  <span>Gemini AI Engine</span>
                </div>
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                  Optional. Aki Helper runs offline locally by default. Connect your Gemini API key
                  for deeper analysis — every quote is still verified verbatim against the source
                  text ({rejectedCount} unverified held back this session).
                </p>

                {hasEnvKey && (
                  <div className="rounded-lg bg-[var(--ok-soft)] px-3 py-2 text-xs text-[var(--ok)]">
                    API key detected from <code>.env.local</code> (<code>VITE_GEMINI_API_KEY</code>).
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="gemini-key" className="text-xs font-medium text-[var(--ink-secondary)]">
                    Gemini API key
                  </label>
                  <input
                    id="gemini-key"
                    type="password"
                    value={draftKey}
                    onChange={(e) => setDraftKey(e.target.value)}
                    placeholder="AIza..."
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-mono text-base sm:text-xs text-[var(--ink)] placeholder:text-[var(--placeholder)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="gemini-model" className="text-xs font-medium text-[var(--ink-secondary)]">
                    Model
                  </label>
                  <select
                    id="gemini-model"
                    value={draftModel}
                    onChange={(e) => setDraftModel(e.target.value as GeminiModel)}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-base sm:text-xs text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                  >
                    {GEMINI_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label} — {m.note}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center gap-2 text-xs text-[var(--ink-secondary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={draftRemember}
                    onChange={(e) => setDraftRemember(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[var(--ink)]"
                  />
                  Remember key in this browser (localStorage)
                </label>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleSave(true)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--btn-bg)] px-4 py-2 text-xs font-medium text-[var(--btn-fg)] hover:bg-[var(--btn-hover)] cursor-pointer"
                  >
                    {savedToast ? <Check className="h-3.5 w-3.5" /> : null}
                    {savedToast ? 'Saved' : draftKey.trim() ? 'Save & use Gemini' : 'Save'}
                  </button>
                  {draftKey.trim() && !hasEnvKey && (
                    <button
                      type="button"
                      onClick={() => {
                        setDraftKey('');
                        onSaveGemini('', draftModel, false, false);
                      }}
                      className="rounded-lg border border-[var(--border)] px-3 py-2 text-xs text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {/* Audio & 3D preferences */}
              <div className="border-t border-[var(--border)] pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-medium text-[var(--ink)]">
                    {sfxMuted ? (
                      <VolumeX className="h-4 w-4 text-[var(--ink-muted)]" />
                    ) : (
                      <Volume2 className="h-4 w-4 text-[var(--ink-secondary)]" />
                    )}
                    <span>Sound & haptics</span>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleSfx}
                    className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-[var(--ink)] cursor-pointer"
                  >
                    {sfxMuted ? 'Off' : 'On'}
                  </button>
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-medium text-[var(--ink)]">
                    <Box className="h-4 w-4 text-[var(--ink-secondary)]" />
                    <span>3D desk preview</span>
                  </div>
                  <div className="flex rounded-full border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[11px]">
                    {(['high', 'balanced', 'eco'] as FxQuality[]).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => {
                          soundEngine.buttonPress();
                          onChangeFx(q);
                        }}
                        className={`rounded-full px-2.5 py-0.5 capitalize cursor-pointer ${
                          fxQuality === q
                            ? 'bg-[var(--bg)] font-medium text-[var(--ink)] shadow-xs'
                            : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        {q === 'eco' ? 'Off' : q === 'balanced' ? 'Lite' : 'On'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Privacy & stack note */}
              <p className="border-t border-[var(--border)] pt-3 text-[11px] text-[var(--ink-muted)] leading-relaxed">
                Local mode never sends text anywhere. Gemini mode sends your pasted request directly
                from your browser to Google&apos;s Gemini API using your key. Built with React,
                TypeScript, Three.js, Framer Motion &amp; Web Audio API.
              </p>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
