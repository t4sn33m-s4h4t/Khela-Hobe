import { AnimatePresence, motion } from 'motion/react';
import { useGameStore } from '../game/store';
import { IconClose } from './icons';

const STEPS = [
  {
    title: '1. Pick your players',
    body: 'Choose 2–10 players. You play against computer opponents who fill the other seats. Everyone gets 6 cards from the 60-card deck.',
  },
  {
    title: '2. Play one card per round',
    body: 'Each round, everyone plays one politician into the arena, one by one. The card shows only a photo and a name — no stats, no points. The card IS the argument.',
  },
  {
    title: '3. Duels decide everything',
    body: 'The arena cards fight in head-to-head duels. Everyone except the two card owners votes for the politician they think is more powerful.',
  },
  {
    title: '4. A vote can never tie',
    body: 'Every duel is decided by an odd number of ballots. If the voter panel is even, the Speaker (last round’s winner) casts one extra gold casting vote. In 2-player games the crowd decides by revealing deck cards.',
  },
  {
    title: '5. Take the round, take the crown',
    body: 'The duel winner’s card stays in the bracket until one card remains — its owner wins the round. Most round wins after 6 rounds is champion. A tie at the top is settled by one final duel.',
  },
];

/** How-to-play modal, reachable from setup and the top bar. */
export function RulesModal() {
  const show = useGameStore((s) => s.ui.showRules);
  const setUi = useGameStore((s) => s.setUi);
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setUi({ showRules: false })}
          role="dialog"
          aria-label="How to play"
        >
          <motion.div
            initial={{ scale: 0.94, y: 12 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.94, y: 12 }}
            transition={{ type: 'spring', stiffness: 300, damping: 25 }}
            className="max-h-[85dvh] w-full max-w-[560px] overflow-y-auto rounded-3xl border border-line bg-surface p-5 sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-extrabold text-ink">How to play</h2>
              <button
                onClick={() => setUi({ showRules: false })}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-line text-ink/80 hover:bg-ink/10"
                aria-label="Close rules"
              >
                <IconClose />
              </button>
            </div>
            <div className="mt-4 space-y-4">
              {STEPS.map((s) => (
                <div key={s.title}>
                  <h3 className="text-[15px] font-bold text-ink">{s.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted">{s.body}</p>
                </div>
              ))}
            </div>
            <p className="mt-5 rounded-xl bg-ink/[0.04] p-3 text-xs leading-relaxed text-ink/50">
              A work of satire. Real photos and illustrated portraits of public
              figures for a game of opinion — the humour is about slogans,
              speeches and election drama, never about real wrongdoing. Played
              for fun, never for money.
            </p>
            <button
              onClick={() => setUi({ showRules: false })}
              className="mt-4 h-12 w-full rounded-xl bg-accent text-sm font-bold text-ink hover:bg-[#6A4DF0]"
            >
              Got it
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
