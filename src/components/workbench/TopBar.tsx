import { Sun, Moon, Settings2, Download, Sparkles, Clock } from 'lucide-react';
import type { ThemeMode } from '../../types/brief';
import { soundEngine } from '../../audio/soundEngine';

interface TopBarProps {
  mode: 'landing' | 'workbench';
  theme: ThemeMode;
  onToggleTheme: () => void;
  useGemini: boolean;
  hasGeminiKey: boolean;
  historyCount: number;
  onOpenHistory: () => void;
  onOpenSettings: () => void;
  onOpenExport?: () => void;
  onBackHome?: () => void;
}

export function TopBar({
  mode,
  theme,
  onToggleTheme,
  useGemini,
  hasGeminiKey,
  historyCount,
  onOpenHistory,
  onOpenSettings,
  onOpenExport,
  onBackHome,
}: TopBarProps) {
  return (
    <header
      className="no-print sticky top-0 z-40 border-b border-[var(--border)] backdrop-blur-md"
      style={{ backgroundColor: 'var(--header-bg)' }}
    >
      <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between gap-3 px-4 sm:px-6">
        {/* Brand */}
        <button
          type="button"
          onClick={() => {
            soundEngine.buttonPress();
            onBackHome?.();
          }}
          className="flex items-center gap-2 text-left cursor-pointer group"
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] bg-[var(--btn-bg)] text-[var(--btn-fg)] font-serif text-[13px] font-medium leading-none">
            A
          </span>
          <span className="text-[15px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
            Aki Helper
          </span>
        </button>

        {/* Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {historyCount > 0 && (
            <button
              type="button"
              onClick={() => {
                soundEngine.panelSwitch();
                onOpenHistory();
              }}
              className="inline-flex h-9 min-w-[36px] sm:h-8 items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] transition-colors cursor-pointer"
              aria-label="Open saved briefs"
              title="Saved briefs"
            >
              <Clock className="h-3.5 w-3.5" />
              <span className="font-mono text-[11px] tabular-nums">{historyCount}</span>
            </button>
          )}

          {/* Settings */}
          <button
            type="button"
            onClick={() => {
              soundEngine.buttonPress();
              onOpenSettings();
            }}
            className={`inline-flex h-9 min-w-[36px] sm:h-8 items-center justify-center gap-1.5 rounded-full border px-2.5 sm:px-3 text-xs font-medium transition-colors cursor-pointer ${
              useGemini && hasGeminiKey
                ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
            }`}
            title="Configure Gemini API, sound, and 3D visual"
          >
            {useGemini && hasGeminiKey ? (
              <Sparkles className="h-3.5 w-3.5" />
            ) : (
              <Settings2 className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">
              {useGemini && hasGeminiKey ? 'Gemini' : 'Settings'}
            </span>
          </button>

          {/* Theme toggle */}
          <button
            type="button"
            onClick={() => {
              soundEngine.buttonPress();
              onToggleTheme();
            }}
            className="inline-flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)] transition-colors cursor-pointer"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>

          {/* Export */}
          {mode === 'workbench' && onOpenExport && (
            <button
              type="button"
              onClick={() => {
                soundEngine.panelSwitch();
                onOpenExport();
              }}
              className="inline-flex h-9 min-w-[36px] sm:h-8 items-center justify-center gap-1.5 rounded-full bg-[var(--btn-bg)] px-2.5 sm:px-3.5 text-xs font-medium text-[var(--btn-fg)] hover:bg-[var(--btn-hover)] transition-colors cursor-pointer"
              aria-label="Export"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Export</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
