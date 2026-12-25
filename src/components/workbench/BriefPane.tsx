import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, ShieldAlert } from 'lucide-react';
import type {
  AnalysisResult,
  BriefItem,
  BriefStatus,
  CanonicalBriefFields,
  ClientQuestion,
  DeliverableItem,
  WorkbenchTab,
} from '../../types/brief';
import { formatSpanCoord } from '../../engine/spanVerifier';
import { BriefSummaryCard } from './BriefSummaryCard';
import { ChecklistEditor } from './ChecklistEditor';
import { QuestionsPanel } from './QuestionsPanel';
import { soundEngine } from '../../audio/soundEngine';

interface BriefPaneProps {
  result: AnalysisResult;
  tab: WorkbenchTab;
  onChangeTab: (tab: WorkbenchTab) => void;
  activeItemId: string | null;
  onSelectItem: (id: string | null) => void;
  onReclassifyItem: (id: string, status: BriefStatus) => void;
  onUpdateField: (
    key: keyof CanonicalBriefFields,
    value: string | null,
    status: 'confirmed' | 'tbc'
  ) => void;
  onChangeDeliverables: (next: DeliverableItem[]) => void;
  onChangeQuestions: (next: ClientQuestion[]) => void;
  onRecordAnswer?: (question: ClientQuestion, answer: string) => void;
  onDeleteQuestion?: (question: ClientQuestion) => void;
  onNotifyCopy: (label: string) => void;
  onConfirmCelebration: () => void;
}

const DOT_COLOR: Record<BriefStatus, string> = {
  confirmed: 'var(--ok)',
  unclear: 'var(--warn)',
  missing: 'var(--err)',
};

export function BriefPane({
  result,
  tab,
  onChangeTab,
  activeItemId,
  onSelectItem,
  onReclassifyItem,
  onUpdateField,
  onChangeDeliverables,
  onChangeQuestions,
  onRecordAnswer,
  onDeleteQuestion,
  onNotifyCopy,
  onConfirmCelebration,
}: BriefPaneProps) {
  const [filter, setFilter] = useState<'all' | BriefStatus>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const visibleItems =
    filter === 'all' ? result.items : result.items.filter((i) => i.status === filter);

  const tabs: Array<{ id: WorkbenchTab; label: string; count: number }> = [
    { id: 'findings', label: 'Review', count: result.items.length },
    { id: 'brief', label: 'Brief', count: result.deliverables.length },
    {
      id: 'questions',
      label: 'Questions',
      count: result.questions.filter((q) => q.included).length,
    },
  ];

  const toggleRow = (item: BriefItem) => {
    const nextOpen = expandedId === item.id ? null : item.id;
    setExpandedId(nextOpen);
    onSelectItem(item.id);
    if (item.status === 'confirmed') soundEngine.buttonPress();
    else soundEngine.flagAlert();
  };

  return (
    <section id="brief-desk" className="min-w-0 scroll-mt-16">
      {/* Clean 3-tab underline bar */}
      <div className="no-scrollbar flex items-center gap-6 overflow-x-auto border-b border-[var(--border)]">
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                soundEngine.panelSwitch();
                onChangeTab(t.id);
              }}
              className={`relative -mb-px shrink-0 whitespace-nowrap pb-3 text-sm font-medium transition-colors cursor-pointer ${
                active ? 'text-[var(--ink)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              <span>{t.label}</span>
              <span className="ml-1.5 font-mono text-[11px] opacity-65 tabular-nums">
                {t.count}
              </span>
              {active && (
                <motion.span
                  layoutId="clean-tab-line"
                  transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                  className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[var(--ink)]"
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-5">
        <AnimatePresence mode="wait">
          {tab === 'findings' && (
            <motion.div
              key="findings"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              className="space-y-4"
            >
              {/* Status filter */}
              <div className="flex flex-wrap items-center gap-4 text-xs">
                {(['all', 'confirmed', 'unclear', 'missing'] as const).map((s) => {
                  const count =
                    s === 'all'
                      ? result.items.length
                      : result.items.filter((i) => i.status === s).length;
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        soundEngine.buttonPress();
                        setFilter(s);
                      }}
                      className={`inline-flex items-center gap-1.5 capitalize transition-colors cursor-pointer ${
                        filter === s
                          ? 'font-semibold text-[var(--ink)]'
                          : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {s !== 'all' && (
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: DOT_COLOR[s] }}
                        />
                      )}
                      {s}
                      <span className="font-mono text-[10.5px] opacity-70">{count}</span>
                    </button>
                  );
                })}
              </div>

              {result.rejectedClaims.length > 0 && (
                <div className="flex items-start gap-2 rounded-lg bg-[var(--err-soft)] px-3.5 py-2.5 text-xs text-[var(--err)]">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    Held back {result.rejectedClaims.length} unverified Gemini{' '}
                    {result.rejectedClaims.length === 1 ? 'claim' : 'claims'} whose quote did not
                    appear verbatim in the source text.
                  </span>
                </div>
              )}

              {/* Findings list (click row to expand) */}
              <div className="divide-y divide-[var(--border)] border-t border-b border-[var(--border)]">
                {visibleItems.map((item) => {
                  const isOpen = expandedId === item.id;
                  const isActive = activeItemId === item.id;
                  return (
                    <div
                      key={item.id}
                      onMouseEnter={() => {
                        if (item.span) onSelectItem(item.id);
                      }}
                      className={`transition-colors ${
                        isOpen || isActive ? 'bg-[var(--surface)]/75' : 'hover:bg-[var(--surface)]/50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleRow(item)}
                        className="flex w-full items-start gap-3 px-2 sm:px-3 py-3.5 text-left cursor-pointer"
                      >
                        <span
                          className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: DOT_COLOR[item.status] }}
                          title={item.status}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-[14px] font-medium text-[var(--ink)] leading-snug">
                              {item.title}
                            </span>
                            <span className="hidden sm:inline shrink-0 text-[11px] capitalize text-[var(--ink-muted)]">
                              {item.status}
                            </span>
                          </div>
                          {item.quote && !isOpen && (
                            <p className="mt-0.5 truncate font-serif italic text-[13.5px] text-[var(--ink-secondary)]">
                              “{item.quote}”
                            </p>
                          )}
                        </div>
                        <ChevronDown
                          className={`mt-1 h-4 w-4 shrink-0 text-[var(--ink-muted)] transition-transform ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      <AnimatePresence initial={false}>
                        {isOpen && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.16 }}
                            className="overflow-hidden"
                          >
                            <div className="pl-7 pr-3 pb-4 space-y-2.5 text-[13px] text-[var(--ink-secondary)]">
                              <p className="leading-relaxed">{item.detail}</p>
                              {item.quote && (
                                <blockquote
                                  className="border-l-2 pl-3 font-serif italic text-[14.5px] text-[var(--ink)]"
                                  style={{ borderColor: DOT_COLOR[item.status] }}
                                >
                                  “{item.quote}”
                                  <span className="ml-2 not-italic font-mono text-[10px] text-[var(--ink-muted)]">
                                    {formatSpanCoord(item.span)}
                                  </span>
                                </blockquote>
                              )}
                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <span className="text-[11px] text-[var(--ink-muted)]">Status:</span>
                                {(['confirmed', 'unclear', 'missing'] as BriefStatus[]).map((s) => (
                                  <button
                                    key={s}
                                    type="button"
                                    onClick={() => onReclassifyItem(item.id, s)}
                                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                                      item.status === s
                                        ? 'bg-[var(--btn-bg)] text-[var(--btn-fg)]'
                                        : 'border border-[var(--border)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                                    }`}
                                  >
                                    {s}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          )}

          {tab === 'brief' && (
            <motion.div
              key="brief"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              className="space-y-8"
            >
              <BriefSummaryCard fields={result.fields} onUpdateField={onUpdateField} />
              <ChecklistEditor
                deliverables={result.deliverables}
                onChange={onChangeDeliverables}
                onConfirmCelebration={onConfirmCelebration}
              />
            </motion.div>
          )}

          {tab === 'questions' && (
            <motion.div
              key="questions"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
            >
              <QuestionsPanel
                result={result}
                onChangeQuestions={onChangeQuestions}
                onNotifyCopy={onNotifyCopy}
                onRecordAnswer={onRecordAnswer}
                onDeleteQuestion={onDeleteQuestion}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
