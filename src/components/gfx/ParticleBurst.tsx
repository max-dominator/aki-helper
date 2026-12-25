import { motion, AnimatePresence } from 'framer-motion';

interface ParticleBurstProps {
  triggerKey: number;
  color?: string;
}

const ANGLES = [0, 45, 95, 145, 190, 238, 285, 325];

export function ParticleBurst({ triggerKey, color = '#146C43' }: ParticleBurstProps) {
  return (
    <AnimatePresence>
      {triggerKey > 0 && (
        <div
          key={triggerKey}
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center"
          aria-hidden="true"
        >
          <div className="relative h-0 w-0">
            {/* Expanding stamp ring */}
            <motion.span
              className="absolute -left-5 -top-5 block h-10 w-10 rounded-full border"
              style={{ borderColor: color }}
              initial={{ scale: 0.4, opacity: 0.7 }}
              animate={{ scale: 2.1, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
            />
            {ANGLES.map((deg, idx) => {
              const rad = (deg * Math.PI) / 180;
              const dist = 34 + (idx % 2) * 14;
              return (
                <motion.span
                  key={deg}
                  className="absolute block h-1 w-1 rounded-full"
                  style={{ backgroundColor: color }}
                  initial={{ x: 0, y: 0, scale: 1, opacity: 0.85 }}
                  animate={{
                    x: Math.cos(rad) * dist,
                    y: Math.sin(rad) * dist,
                    scale: 0,
                    opacity: 0,
                  }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                />
              );
            })}
          </div>
        </div>
      )}
    </AnimatePresence>
  );
}
