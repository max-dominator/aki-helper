import { useMemo, useState } from 'react';
import { PencilLine, Check, X, MessageSquarePlus } from 'lucide-react';
import type { BriefItem, VagueFlag } from '../../types/brief';
import { formatSpanCoord } from '../../engine/spanVerifier';
import { soundEngine } from '../../audio/soundEngine';

interface SourcePaneProps {
  sourceText: string;
  items: BriefItem[];
  vagueFlags: VagueFlag[];
  activeItemId: string | null;
  onSelectItem: (id: string | null) => void;
  onReanalyze: (newText: string) => void;
  onAddClientReply: (replyText: string) => void;
}

interface TextSegment {
  start: number;
  end: number;
  text: string;
  item?: BriefItem;
}

function buildSegments(sourceText: string, items: BriefItem[]): TextSegment[] {
  const candidates = items
    .filter((i) => i.span !== null)
    .map((item) => ({
      start: item.span!.start,
      end: item.span!.end,
      priority: item.status === 'unclear' ? 2 : 1,
      item,
    }))
    .sort((a, b) => a.start - b.start || b.priority - a.priority || a.end - b.end);

  const chosen: typeof candidates = [];
  for (const c of candidates) {
    if (!chosen.some((prev) => c.start < prev.end && c.end > prev.start)) {
      chosen.push(c);
    }
  }
  chosen.sort((a, b) => a.start - b.start);

  const segments: TextSegment[] = [];
  let cursor = 0;
  for (const c of chosen) {
    if (c.start > cursor) {
      segments.push({ start: cursor, end: c.start, text: sourceText.slice(cursor, c.start) });
    }
    segments.push({
      start: c.start,
      end: c.end,
      text: sourceText.slice(c.start, c.end),
      item: c.item,
    });
    cursor = c.end;
  }
  if (cursor < sourceText.length) {
    segments.push({ start: cursor, end: sourceText.length, text: sourceText.slice(cursor) });
  }
  return segments;
}

export function SourcePane({
  sourceText,
  items,
  vagueFlags,
  activeItemId,
  onSelectItem,
  onReanalyze,
  onAddClientReply,
}: SourcePaneProps) {
  const [editing, setEditing] = useState(false);
  const [replyOpen, setReplyOpen] = useState(false);
  const [draft, setDraft] = useState(sourceText);
  const [replyDraft, setReplyDraft] = useState('');

  const segments = useMemo(() => buildSegments(sourceText, items), [sourceText, items]);
  const activeItem = items.find((i) => i.id === activeItemId) ?? null;

  const commitEdit = () => {
    const clean = draft.trim();
    if (!clean) {
      soundEngine.errorTone();
      return;
    }
    setEditing(false);
    onReanalyze(clean);
  };

  const commitReply = () => {
    const clean = replyDraft.trim();
    if (!clean) {
      soundEngine.errorTone();
      return;
    }
    setReplyDraft('');
    setReplyOpen(false);
    onAddClientReply(clean);
  };

  return (
    <section className="space-y-4 lg:sticky lg:top-20">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-medium uppercase tracking-[0.06em] text-[var(--ink-muted)]">
          Original request
        </h2>

        {!editing ? (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                soundEngine.buttonPress();
                setReplyOpen((v) => !v);
              }}
              className="inline-flex items-center gap-1 text-xs text-[var(--accent)] hover:opacity-80 transition-opacity cursor-pointer"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              Add reply
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.buttonPress();
                setDraft(sourceText);
                setReplyOpen(false);
                setEditing(true);
              }}
              className="inline-flex items-center gap-1 text-xs text-[var(--ink-secondary)] hover:text-[var(--ink)] transition-colors cursor-pointer"
            >
              <PencilLine className="h-3.5 w-3.5" />
              Edit
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="inline-flex items-center gap-1 text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              Cancel
            </button>
            <button
              type="button"
              onClick={commitEdit}
              className="inline-flex items-center gap-1 rounded-md bg-[var(--btn-bg)] px-2.5 py-1 text-xs font-medium text-[var(--btn-fg)] cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" />
              Re-analyze
            </button>
          </div>
        )}
      </div>

      {editing ? (
        <textarea
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={8}
          className="w-full resize-y rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-4 font-serif text-[17px] leading-[1.7] text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
        />
      ) : (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 font-serif text-[17.5px] leading-[1.82] text-[var(--ink)] whitespace-pre-wrap break-words">
          {segments.map((seg, idx) => {
            if (!seg.item) return <span key={`${seg.start}-${idx}`}>{seg.text}</span>;
            const isActive = seg.item.id === activeItemId;
            const cls =
              seg.item.status === 'confirmed' ? 'mark-confirmed' : 'mark-unclear';
            return (
              <mark
                key={`${seg.start}-${idx}`}
                data-span-id={seg.item.id}
                onMouseEnter={() => {
                  soundEngine.hoverTick();
                  onSelectItem(seg.item!.id);
                }}
                onClick={() => {
                  soundEngine.buttonPress();
                  onSelectItem(seg.item!.id);
                }}
                className={`${cls} bg-transparent text-inherit cursor-pointer ${
                  isActive ? 'is-active' : ''
                }`}
              >
                {seg.text}
              </mark>
            );
          })}
        </div>
      )}

      {/* Client follow-up reply loop */}
      {replyOpen && !editing && (
        <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] p-3.5 space-y-2.5">
          <div className="text-xs font-medium text-[var(--ink)]">
            Paste the client&apos;s follow-up reply
          </div>
          <textarea
            autoFocus
            value={replyDraft}
            onChange={(e) => setReplyDraft(e.target.value)}
            rows={3}
            placeholder="e.g. 5 pages, ₹50,000 fixed, launch May 20, I'll send photos Monday."
            className="w-full resize-none rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-base sm:text-sm text-[var(--ink)] placeholder:text-[var(--placeholder)] focus:border-[var(--accent)] focus:outline-none"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setReplyOpen(false);
                setReplyDraft('');
              }}
              className="px-2.5 py-1 text-xs text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={commitReply}
              className="inline-flex items-center gap-1 rounded-md bg-[var(--btn-bg)] px-3 py-1.5 text-xs font-medium text-[var(--btn-fg)] cursor-pointer"
            >
              Update brief
            </button>
          </div>
        </div>
      )}

      {/* Selected quote note */}
      <div className="min-h-[44px] text-xs text-[var(--ink-secondary)] leading-relaxed">
        {activeItem && activeItem.span ? (
          <div className="flex items-start gap-2.5">
            <span
              className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
              style={{
                backgroundColor:
                  activeItem.status === 'confirmed' ? 'var(--ok)' : 'var(--warn)',
              }}
            />
            <div className="flex-1 min-w-0">
              <span className="font-medium text-[var(--ink)]">{activeItem.title}</span>
              <span className="mx-1.5 text-[var(--ink-muted)]">·</span>
              <span className="font-mono text-[10.5px] text-[var(--ink-muted)]">
                {formatSpanCoord(activeItem.span)}
              </span>
              {activeItem.rationale && (
                <p className="mt-0.5 text-[var(--ink-secondary)]">{activeItem.rationale}</p>
              )}
            </div>
          </div>
        ) : vagueFlags.length > 0 ? (
          <p className="text-[var(--ink-muted)]">
            {vagueFlags.length} vague {vagueFlags.length === 1 ? 'word' : 'words'} detected (
            {vagueFlags
              .slice(0, 4)
              .map((v) => `“${v.term}”`)
              .join(', ')}
            {vagueFlags.length > 4 ? '…' : ''}). Select an item to inspect its source quote.
          </p>
        ) : (
          <p className="text-[var(--ink-muted)]">
            Select any item on the right to highlight its exact quote here.
          </p>
        )}
      </div>
    </section>
  );
}
