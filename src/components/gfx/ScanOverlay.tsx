import { motion, AnimatePresence } from 'framer-motion';

interface ScanOverlayProps {
  visible: boolean;
  label: string;
}

export function ScanOverlay({ visible, label }: ScanOverlayProps) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center backdrop-blur-[3px]"
          style={{ backgroundColor: 'var(--scrim)' }}
          aria-live="polite"
        >
          {/* Sweep line */}
          <div
            className="fixed inset-x-0 top-0 h-[1.5px] animate-ruler-sweep"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, var(--accent) 30%, var(--ok) 65%, transparent 100%)',
              boxShadow: '0 0 28px 6px color-mix(in srgb, var(--accent) 35%, transparent)',
            }}
          />

          <motion.div
            initial={{ scale: 0.94, y: 10, opacity: 0, filter: 'blur(6px)' }}
            animate={{ scale: 1, y: 0, opacity: 1, filter: 'blur(0px)' }}
            exit={{ scale: 0.97, y: -6, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="flex items-center gap-3 rounded-full border border-[var(--border)] bg-[var(--bg)]/92 px-5 py-2.5 text-sm font-medium text-[var(--ink)] shadow-xl backdrop-blur-md"
          >
            {/* Spinner */}
            <span className="relative flex h-4 w-4 items-center justify-center">
              <span
                className="absolute inset-0 rounded-full border-2 border-transparent animate-spin"
                style={{ borderTopColor: 'var(--accent)', borderRightColor: 'var(--ok)' }}
              />
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: 'var(--accent)' }}
              />
            </span>
            <span>{label}</span>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
