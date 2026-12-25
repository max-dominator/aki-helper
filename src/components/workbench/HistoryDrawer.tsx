import { motion, AnimatePresence } from 'framer-motion';
import { X, Trash2, Clock } from 'lucide-react';
import type { SavedBriefEntry } from '../../types/brief';
import { soundEngine } from '../../audio/soundEngine';

interface HistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  entries: SavedBriefEntry[];
  activeId: string | null;
  onSelect: (entry: SavedBriefEntry) => void;
  onDelete: (id: string) => void;
}

function formatRelative(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function HistoryDrawer({
  open,
  onClose,
  entries,
  activeId,
  onSelect,
  onDelete,
}: HistoryDrawerProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="no-print fixed inset-0 z-50 flex justify-end backdrop-blur-[2px]"
          style={{ backgroundColor: 'var(--scrim)' }}
          onClick={onClose}
        >
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 420, damping: 38 }}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-sm flex-col border-l border-[var(--border)] bg-[var(--bg)] shadow-2xl safe-pt safe-pb"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)]">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-[var(--ink-secondary)]" />
                <h2 className="text-sm font-semibold text-[var(--ink)]">Saved briefs</h2>
                <span className="font-mono text-xs text-[var(--ink-muted)]">{entries.length}</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-full p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface)] hover:text-[var(--ink)] cursor-pointer"
                aria-label="Close history"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-3 py-3">
              {entries.length === 0 ? (
                <p className="px-2 py-8 text-center text-xs text-[var(--ink-muted)]">
                  Analyzed briefs are saved locally here so you can switch between clients anytime.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border)]">
                  {entries.map((entry) => {
                    const isActive = entry.id === activeId;
                    const dotColor =
                      entry.clarityScore >= 65
                        ? 'var(--ok)'
                        : entry.clarityScore >= 35
                          ? 'var(--warn)'
                          : 'var(--err)';
                    return (
                      <div
                        key={entry.id}
                        className={`group flex items-start gap-2 rounded-lg px-3 py-3 transition-colors ${
                          isActive ? 'bg-[var(--surface)]' : 'hover:bg-[var(--surface)]/65'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.panelSwitch();
                            onSelect(entry);
                            onClose();
                          }}
                          className="flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div className="truncate text-[13.5px] font-medium text-[var(--ink)]">
                            {entry.title}
                          </div>
                          <div className="mt-1 flex items-center gap-2 text-[11px] text-[var(--ink-muted)]">
                            <span
                              className="inline-block h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: dotColor }}
                            />
                            <span className="font-mono tabular-nums">{entry.clarityScore}%</span>
                            <span>·</span>
                            <span>
                              {entry.engineUsed === 'gemini-verified' ? 'Gemini' : 'Local'}
                            </span>
                            <span>·</span>
                            <span>{formatRelative(entry.updatedAt)}</span>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.deleteItem();
                            onDelete(entry.id);
                          }}
                          className="opacity-60 sm:opacity-0 sm:group-hover:opacity-100 rounded p-1.5 text-[var(--ink-muted)] hover:text-[var(--err)] cursor-pointer shrink-0"
                          aria-label={`Delete ${entry.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
