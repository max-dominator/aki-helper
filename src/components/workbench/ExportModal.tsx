import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Copy, Check, Download, Printer, Share2 } from 'lucide-react';
import type { AnalysisResult } from '../../types/brief';
import {
  buildClientChatMessage,
  buildEmailDraft,
  buildJsonAuditBundle,
  buildMarkdownBrief,
  buildPlainTextSummary,
} from '../../engine/exporter';
import { canNativeShare, shareOrCopyText } from '../../utils/share';
import { soundEngine } from '../../audio/soundEngine';

type ExportFormat = 'chat' | 'email' | 'markdown' | 'plain' | 'json';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  result: AnalysisResult;
  onNotifyCopy: (label: string) => void;
}

const FORMATS: Array<{ id: ExportFormat; label: string; ext: string }> = [
  { id: 'chat', label: 'Message', ext: 'txt' },
  { id: 'email', label: 'Email', ext: 'txt' },
  { id: 'markdown', label: 'Markdown', ext: 'md' },
  { id: 'plain', label: 'Plain text', ext: 'txt' },
  { id: 'json', label: 'JSON', ext: 'json' },
];

export function ExportModal({ open, onClose, result, onNotifyCopy }: ExportModalProps) {
  const [format, setFormat] = useState<ExportFormat>('chat');
  const [copied, setCopied] = useState(false);

  const output = useMemo(() => {
    switch (format) {
      case 'chat':
        return buildClientChatMessage(result);
      case 'email':
        return buildEmailDraft(result);
      case 'markdown':
        return buildMarkdownBrief(result);
      case 'plain':
        return buildPlainTextSummary(result);
      case 'json':
        return buildJsonAuditBundle(result);
    }
  }, [format, result]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(output);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = output;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    soundEngine.copySuccess();
    onNotifyCopy(`Copied ${FORMATS.find((f) => f.id === format)?.label}`);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleDownload = () => {
    soundEngine.confirmLock();
    const meta = FORMATS.find((f) => f.id === format)!;
    const blob = new Blob([output], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aki-helper-${format}.${meta.ext}`;
    a.click();
    URL.revokeObjectURL(url);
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
            className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-6 shadow-xl"
          >
            <div className="flex items-center justify-between pb-3.5 border-b border-[var(--border)]">
              <h2 className="text-base font-semibold text-[var(--ink)]">Export</h2>
              <button
                type="button"
                onClick={onClose}
                className="rounded-full p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface)] hover:text-[var(--ink)] cursor-pointer"
                aria-label="Close export modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex flex-wrap gap-4 border-b border-[var(--border)]">
              {FORMATS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    soundEngine.panelSwitch();
                    setFormat(f.id);
                    setCopied(false);
                  }}
                  className={`-mb-px border-b-[1.5px] pb-2 text-xs font-medium transition-colors cursor-pointer ${
                    format === f.id
                      ? 'border-[var(--ink)] text-[var(--ink)]'
                      : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <pre className="mt-4 flex-1 overflow-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 font-mono text-xs leading-relaxed text-[var(--ink)] whitespace-pre-wrap break-words">
              {output}
            </pre>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={() => {
                  soundEngine.buttonPress();
                  onClose();
                  window.setTimeout(() => window.print(), 180);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface)] cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                Print PDF
              </button>

              <div className="flex flex-wrap items-center gap-2">
                {canNativeShare() && (
                  <button
                    type="button"
                    onClick={async () => {
                      soundEngine.copySuccess();
                      const res = await shareOrCopyText('Aki Helper Export', output);
                      onNotifyCopy(res === 'shared' ? 'Opened share sheet' : 'Copied');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ok)] px-3 py-2 text-xs font-medium text-white cursor-pointer"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    Share
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface)] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Save .{FORMATS.find((f) => f.id === format)?.ext}
                </button>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--btn-bg)] px-4 py-2 text-xs font-medium text-[var(--btn-fg)] hover:bg-[var(--btn-hover)] cursor-pointer"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
