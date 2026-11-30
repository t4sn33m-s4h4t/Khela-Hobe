import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useGameStore } from '../game/store';
import type { LogKind } from '../game/engine';
import { IconClose } from './icons';

/**
 * One colour per entry kind (theme-aware CSS vars, see globals.css):
 * round wins & champions = amber, votes & duel results = violet,
 * kicks & warnings = red, joining & leaving = sky blue,
 * chat = neutral, system/info = muted.
 */
const KIND_COLOR: Record<LogKind, string> = {
  info: 'var(--log-info)',
  round: 'var(--log-round)',
  champion: 'var(--log-round)',
  vote: 'var(--log-vote)',
  duel: 'var(--log-vote)',
  kick: 'var(--log-kick)',
  warning: 'var(--log-kick)',
  join: 'var(--log-join)',
  leave: 'var(--log-join)',
  chat: 'var(--log-chat)',
};

const LEGEND: { label: string; color: string }[] = [
  { label: 'Round & champion', color: 'var(--log-round)' },
  { label: 'Votes & duels', color: 'var(--log-vote)' },
  { label: 'Kicks & warnings', color: 'var(--log-kick)' },
  { label: 'Join & leave', color: 'var(--log-join)' },
  { label: 'Chat', color: 'var(--log-chat)' },
  { label: 'Info', color: 'var(--log-info)' },
];

/** The log panel body — used in the desktop rail and the mobile sheet. */
export function MatchLogPanel() {
  const game = useGameStore((s) => s.game);
  const listRef = useRef<HTMLDivElement>(null);

  const log = game?.log ?? [];

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [log.length]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h3 className="font-display text-sm font-bold uppercase tracking-[0.12em] text-ink">
          Match log
        </h3>
      </div>
      {/* legend */}
      <div className="flex flex-wrap gap-x-3 gap-y-1 border-b border-line px-4 py-2">
        {LEGEND.map((item) => (
          <span key={item.label} className="flex items-center gap-1 text-[11px] text-muted">
            <span
              className="inline-block h-2 w-2 rounded-full"
              style={{ backgroundColor: item.color }}
            />
            {item.label}
          </span>
        ))}
      </div>
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-2" aria-live="polite">
        {log.length === 0 && <p className="py-2 text-sm text-muted">No events yet.</p>}
        {log.map((entry) => (
          <p
            key={entry.id}
            className="flex items-start gap-2 border-b border-line py-1.5 pl-2 text-[13px] leading-snug"
            style={{ borderLeft: `3px solid ${KIND_COLOR[entry.kind]}` }}
          >
            <span
              className="mt-[5px] h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: KIND_COLOR[entry.kind] }}
            />
            <span style={{ color: KIND_COLOR[entry.kind] }}>{entry.text}</span>
          </p>
        ))}
      </div>
    </div>
  );
}

/** Mobile / tablet bottom sheet. On desktop the panel lives in the right rail. */
export function MatchLog() {
  const showLog = useGameStore((s) => s.ui.showLog);
  const setUi = useGameStore((s) => s.setUi);

  return (
    <AnimatePresence>
      {showLog && (
        <motion.div
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'spring', stiffness: 300, damping: 30 }}
          className="fixed inset-x-0 bottom-0 z-50 h-[55dvh] rounded-t-2xl border-t border-line bg-surface shadow-2xl xl:hidden"
        >
          <div className="flex justify-end px-4 pt-2">
            <button
              className="flex h-8 w-8 items-center justify-center rounded-lg text-ink/70 hover:bg-ink/10"
              onClick={() => setUi({ showLog: false })}
              aria-label="Close match log"
            >
              <IconClose />
            </button>
          </div>
          <div className="h-[calc(100%-40px)]">
            <MatchLogPanel />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
