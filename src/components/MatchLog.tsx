import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useGameStore } from '../game/store';
import { IconClose } from './icons';

/** Chronological match log. Right rail on ≥1280px, bottom sheet below. */
export function MatchLog() {
  const game = useGameStore((s) => s.game);
  const showLog = useGameStore((s) => s.ui.showLog);
  const setUi = useGameStore((s) => s.setUi);
  const listRef = useRef<HTMLDivElement>(null);

  const log = game?.log ?? [];

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [log.length]);

  const body = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h3 className="font-display text-sm font-bold uppercase tracking-[0.12em] text-ink">
          Match log
        </h3>
        <button
          className="flex h-8 w-8 items-center justify-center rounded-lg text-ink/70 hover:bg-ink/10 xl:hidden"
          onClick={() => setUi({ showLog: false })}
          aria-label="Close match log"
        >
          <IconClose />
        </button>
      </div>
      <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-2" aria-live="polite">
        {log.length === 0 && <p className="py-2 text-sm text-muted">No events yet.</p>}
        {log.map((entry) => (
          <p key={entry.id} className="border-b border-line py-1.5 text-[13px] leading-snug text-ink/80">
            {entry.text}
          </p>
        ))}
      </div>
    </div>
  );

  return (
    <>
      {/* desktop right rail */}
      <aside className="fixed right-0 top-14 bottom-0 z-20 hidden w-[300px] border-l border-line bg-surface xl:block">
        {body}
      </aside>

      {/* mobile / tablet bottom sheet */}
      <AnimatePresence>
        {showLog && (
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            className="fixed inset-x-0 bottom-0 z-50 h-[55dvh] rounded-t-2xl border-t border-line bg-surface shadow-2xl xl:hidden"
          >
            {body}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
