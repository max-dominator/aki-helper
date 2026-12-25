import { useState } from 'react';
import { Copy, Check, Plus, Trash2, Share2, Mail, MessageSquareText } from 'lucide-react';
import type { AnalysisResult, ClientQuestion } from '../../types/brief';
import { buildClientChatMessage, buildEmailDraft } from '../../engine/exporter';
import { canNativeShare, shareOrCopyText } from '../../utils/share';
import { soundEngine } from '../../audio/soundEngine';

interface QuestionsPanelProps {
  result: AnalysisResult;
  onChangeQuestions: (next: ClientQuestion[]) => void;
  onNotifyCopy: (label: string) => void;
  onRecordAnswer?: (question: ClientQuestion, answer: string) => void;
  onDeleteQuestion?: (question: ClientQuestion) => void;
}

export function QuestionsPanel({
  result,
  onChangeQuestions,
  onNotifyCopy,
  onRecordAnswer,
  onDeleteQuestion,
}: QuestionsPanelProps) {
  const [newQ, setNewQ] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [answeringId, setAnsweringId] = useState<string | null>(null);
  const [answerDraft, setAnswerDraft] = useState('');

  const questions = result.questions;

  const copyText = async (text: string, label: string, key?: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    soundEngine.copySuccess();
    onNotifyCopy(label);
    if (key) {
      setCopiedId(key);
      window.setTimeout(() => setCopiedId(null), 1600);
    }
  };

  const toggleInclude = (id: string) => {
    soundEngine.buttonPress();
    onChangeQuestions(
      questions.map((q) => (q.id === id ? { ...q, included: !q.included } : q))
    );
  };

  const addCustom = () => {
    const clean = newQ.trim();
    if (!clean) {
      soundEngine.errorTone();
      return;
    }
    soundEngine.confirmLock();
    onChangeQuestions([
      {
        id: `q-custom-${Date.now()}`,
        priority: 'high',
        category: 'deliverable',
        text: clean,
        linkedItemId: null,
        linkedQuote: null,
        included: true,
      },
      ...questions,
    ]);
    setNewQ('');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--ink-secondary)]">
          {questions.filter((q) => q.included).length} selected to send to the client
        </p>

        <div className="flex flex-wrap gap-1.5">
          {canNativeShare() && (
            <button
              type="button"
              onClick={async () => {
                soundEngine.copySuccess();
                const res = await shareOrCopyText(
                  'Aki Helper — Questions to clarify',
                  buildClientChatMessage(result)
                );
                onNotifyCopy(res === 'shared' ? 'Opened share sheet' : 'Copied message');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ok)] px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
            >
              <Share2 className="h-3.5 w-3.5" />
              Share
            </button>
          )}
          <button
            type="button"
            onClick={() => copyText(buildClientChatMessage(result), 'Copied message', 'chat')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--btn-bg)] px-3 py-1.5 text-xs font-medium text-[var(--btn-fg)] hover:bg-[var(--btn-hover)] cursor-pointer"
          >
            {copiedId === 'chat' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            Copy message
          </button>
          <button
            type="button"
            onClick={() => copyText(buildEmailDraft(result), 'Copied email draft', 'email')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface)] cursor-pointer"
          >
            {copiedId === 'email' ? <Check className="h-3.5 w-3.5 text-[var(--ok)]" /> : <Mail className="h-3.5 w-3.5" />}
            Email
          </button>
        </div>
      </div>

      <div className="divide-y divide-[var(--border)] border-t border-b border-[var(--border)]">
        {questions.map((q) => (
          <div
            key={q.id}
            className={`group flex items-start gap-3 py-3 transition-opacity ${
              q.included ? '' : 'opacity-45'
            }`}
          >
            <input
              type="checkbox"
              checked={q.included}
              onChange={() => toggleInclude(q.id)}
              className="mt-1.5 h-4 w-4 accent-[var(--ink)] cursor-pointer shrink-0"
              aria-label="Include question"
            />
            <div className="flex-1 min-w-0">
              <textarea
                value={q.text}
                onChange={(e) =>
                  onChangeQuestions(
                    questions.map((item) =>
                      item.id === q.id ? { ...item, text: e.target.value } : item
                    )
                  )
                }
                rows={2}
                style={{ fieldSizing: 'content' } as React.CSSProperties}
                className="w-full resize-none bg-transparent text-base sm:text-[14px] leading-relaxed text-[var(--ink)] focus:outline-none min-h-[2.4rem]"
              />
              {q.linkedQuote && (
                <p className="mt-0.5 text-[11px] text-[var(--ink-muted)] truncate">
                  Re: “{q.linkedQuote}”
                </p>
              )}

              {q.answerNote && answeringId !== q.id && (
                <div className="mt-1.5 inline-flex items-start gap-1.5 rounded-md bg-[var(--ok-soft)] px-2.5 py-1 text-xs text-[var(--ok)]">
                  <Check className="mt-0.5 h-3 w-3 shrink-0" />
                  <span>{q.answerNote}</span>
                </div>
              )}

              {answeringId === q.id ? (
                <div className="mt-2 flex flex-col sm:flex-row gap-1.5">
                  <input
                    autoFocus
                    value={answerDraft}
                    onChange={(e) => setAnswerDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && answerDraft.trim()) {
                        soundEngine.confirmLock();
                        onRecordAnswer?.(q, answerDraft.trim());
                        setAnsweringId(null);
                        setAnswerDraft('');
                      }
                      if (e.key === 'Escape') setAnsweringId(null);
                    }}
                    placeholder="Type client's answer…"
                    className="flex-1 rounded-md border border-[var(--accent)] bg-[var(--surface)] px-2.5 py-1.5 text-base sm:text-xs text-[var(--ink)] focus:outline-none"
                  />
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (!answerDraft.trim()) return;
                        soundEngine.confirmLock();
                        onRecordAnswer?.(q, answerDraft.trim());
                        setAnsweringId(null);
                        setAnswerDraft('');
                      }}
                      className="rounded-md bg-[var(--ok)] px-2.5 py-1.5 text-xs font-medium text-white cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnsweringId(null)}
                      className="rounded-md border border-[var(--border)] px-2 py-1.5 text-xs text-[var(--ink-muted)] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                onRecordAnswer && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.buttonPress();
                      setAnsweringId(q.id);
                      setAnswerDraft(q.answerNote ?? '');
                    }}
                    className="mt-1 inline-flex items-center gap-1 text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                  >
                    <MessageSquareText className="h-3 w-3" />
                    {q.answerNote ? 'Edit answer' : 'Record answer'}
                  </button>
                )
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                soundEngine.deleteItem();
                if (onDeleteQuestion) onDeleteQuestion(q);
                else onChangeQuestions(questions.filter((item) => item.id !== q.id));
              }}
              className="opacity-65 sm:opacity-0 sm:group-hover:opacity-100 rounded p-1.5 text-[var(--ink-muted)] hover:text-[var(--err)] cursor-pointer shrink-0"
              aria-label="Remove question"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>

      <div className="flex gap-2">
        <input
          value={newQ}
          onChange={(e) => setNewQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && addCustom()}
          placeholder="Add a question…"
          className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-base sm:text-sm text-[var(--ink)] placeholder:text-[var(--placeholder)] focus:border-[var(--accent)] focus:outline-none"
        />
        <button
          type="button"
          onClick={addCustom}
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-3.5 py-2 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface)] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          Add
        </button>
      </div>
    </div>
  );
}
