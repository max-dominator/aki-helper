import { useState } from 'react';
import { Check, PencilLine, X } from 'lucide-react';
import type { BriefFieldValue, CanonicalBriefFields } from '../../types/brief';
import { soundEngine } from '../../audio/soundEngine';

interface BriefSummaryCardProps {
  fields: CanonicalBriefFields;
  onUpdateField: (
    key: keyof CanonicalBriefFields,
    value: string | null,
    status: 'confirmed' | 'tbc'
  ) => void;
}

export function BriefSummaryCard({ fields, onUpdateField }: BriefSummaryCardProps) {
  const [editingKey, setEditingKey] = useState<keyof CanonicalBriefFields | null>(null);
  const [draftVal, setDraftVal] = useState('');

  const list = Object.values(fields);

  const openEdit = (field: BriefFieldValue) => {
    soundEngine.buttonPress();
    setEditingKey(field.key);
    setDraftVal(field.value ?? '');
  };

  const commitEdit = (key: keyof CanonicalBriefFields) => {
    const trimmed = draftVal.trim();
    if (!trimmed) {
      soundEngine.flagAlert();
      onUpdateField(key, null, 'tbc');
    } else {
      soundEngine.confirmLock();
      onUpdateField(key, trimmed, 'confirmed');
    }
    setEditingKey(null);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between">
        <h3 className="text-sm font-semibold text-[var(--ink)]">Draft brief</h3>
        <span className="text-xs text-[var(--ink-muted)]">Only confirmed details filled</span>
      </div>

      <div className="divide-y divide-[var(--border)] border-t border-b border-[var(--border)]">
        {list.map((field) => {
          const isEditing = editingKey === field.key;
          const isConfirmed = field.status === 'confirmed' && !!field.value;

          return (
            <div
              key={field.key}
              className="group flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-5 py-3"
            >
              <div className="sm:w-36 shrink-0 pt-0.5 text-xs text-[var(--ink-muted)]">
                {field.label}
              </div>

              <div className="flex-1 min-w-0">
                {isEditing ? (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <input
                      autoFocus
                      value={draftVal}
                      onChange={(e) => setDraftVal(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitEdit(field.key);
                        if (e.key === 'Escape') setEditingKey(null);
                      }}
                      placeholder="Leave blank for To be confirmed"
                      className="flex-1 rounded-md border border-[var(--accent)] bg-[var(--surface)] px-2.5 py-1.5 text-base sm:text-sm text-[var(--ink)] focus:outline-none"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => commitEdit(field.key)}
                        className="inline-flex items-center gap-1 rounded-md bg-[var(--btn-bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--btn-fg)] cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingKey(null)}
                        className="rounded-md p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                        aria-label="Cancel edit"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    {isConfirmed ? (
                      <p className="text-[14px] text-[var(--ink)] leading-snug">{field.value}</p>
                    ) : (
                      <span className="text-[13px] text-[var(--err)]">To be confirmed</span>
                    )}
                    <button
                      type="button"
                      onClick={() => openEdit(field)}
                      className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 rounded p-1.5 sm:p-1 text-[var(--ink-muted)] hover:text-[var(--ink)] transition-opacity cursor-pointer shrink-0"
                      aria-label={`Edit ${field.label}`}
                    >
                      <PencilLine className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
