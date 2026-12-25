import { useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import type { DeliverableItem } from '../../types/brief';
import { soundEngine } from '../../audio/soundEngine';

interface ChecklistEditorProps {
  deliverables: DeliverableItem[];
  onChange: (next: DeliverableItem[]) => void;
  onConfirmCelebration: () => void;
}

export function ChecklistEditor({
  deliverables,
  onChange,
  onConfirmCelebration,
}: ChecklistEditorProps) {
  const [newTitle, setNewTitle] = useState('');

  const addItem = () => {
    const clean = newTitle.trim();
    if (!clean) {
      soundEngine.errorTone();
      return;
    }
    soundEngine.confirmLock();
    onChange([
      ...deliverables,
      {
        id: `del-custom-${Date.now()}`,
        title: clean,
        status: 'confirmed',
        owner: 'builder',
        completed: false,
        sourceItemId: null,
        quote: null,
      },
    ]);
    setNewTitle('');
  };

  const toggleDone = (id: string) => {
    const target = deliverables.find((d) => d.id === id);
    if (!target) return;
    if (!target.completed) {
      soundEngine.confirmLock();
      onConfirmCelebration();
    } else {
      soundEngine.buttonPress();
    }
    onChange(deliverables.map((d) => (d.id === id ? { ...d, completed: !d.completed } : d)));
  };

  const cycleOwner = (id: string) => {
    soundEngine.buttonPress();
    const order: DeliverableItem['owner'][] = ['builder', 'client', 'tbc'];
    onChange(
      deliverables.map((d) =>
        d.id === id
          ? { ...d, owner: order[(order.indexOf(d.owner) + 1) % order.length] }
          : d
      )
    );
  };

  const remove = (id: string) => {
    soundEngine.deleteItem();
    onChange(deliverables.filter((d) => d.id !== id));
  };

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between">
        <h3 className="text-sm font-semibold text-[var(--ink)]">Deliverables checklist</h3>
        <span className="font-mono text-xs text-[var(--ink-muted)] tabular-nums">
          {deliverables.filter((d) => d.completed).length}/{deliverables.length} done
        </span>
      </div>

      <div className="divide-y divide-[var(--border)] border-t border-b border-[var(--border)]">
        {deliverables.map((item) => (
          <div key={item.id} className="group flex items-start gap-3 py-2.5">
            <button
              type="button"
              onClick={() => toggleDone(item.id)}
              className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-[4px] border transition-colors cursor-pointer ${
                item.completed
                  ? 'border-[var(--ok)] bg-[var(--ok)] text-white'
                  : 'border-[var(--border-strong)] hover:border-[var(--ink)]'
              }`}
              aria-label={item.completed ? 'Mark incomplete' : 'Mark complete'}
            >
              {item.completed && <Check className="h-3 w-3" strokeWidth={2.8} />}
            </button>

            <div className="flex-1 min-w-0">
              <input
                value={item.title}
                onChange={(e) =>
                  onChange(
                    deliverables.map((d) =>
                      d.id === item.id ? { ...d, title: e.target.value } : d
                    )
                  )
                }
                className={`w-full bg-transparent text-[14px] focus:outline-none ${
                  item.completed ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink)]'
                }`}
              />
              <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[var(--ink-muted)]">
                {item.status === 'tbc' && (
                  <span className="text-[var(--warn)]">To be confirmed</span>
                )}
                <button
                  type="button"
                  onClick={() => cycleOwner(item.id)}
                  className="hover:text-[var(--ink)] cursor-pointer"
                >
                  {item.owner === 'tbc' ? 'Unassigned' : item.owner}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => remove(item.id)}
              className="opacity-65 sm:opacity-0 sm:group-hover:opacity-100 rounded p-1 text-[var(--ink-muted)] hover:text-[var(--err)] cursor-pointer shrink-0"
              aria-label="Remove item"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>

      <div className="flex gap-2 pt-2">
        <input
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && addItem()}
          placeholder="Add deliverable…"
          className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-base sm:text-sm text-[var(--ink)] placeholder:text-[var(--placeholder)] focus:border-[var(--accent)] focus:outline-none"
        />
        <button
          type="button"
          onClick={addItem}
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-3.5 py-2 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface)] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          Add
        </button>
      </div>
    </div>
  );
}
