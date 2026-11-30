import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useGameStore } from '../game/store';
import { CARDS, GROUPS, GROUP_META, type CardData, type GroupId } from '../game/cards';
import { PlayingCard } from './PlayingCard';
import { Portrait } from '../game/avatar';
import { PHOTOS } from '../game/photos';
import { IconClose, IconSearch } from './icons';

/** Searchable, filterable grid of all 60 cards + detail modal. */
export function CollectionGrid() {
  const show = useGameStore((s) => s.ui.showCollection);
  const setUi = useGameStore((s) => s.setUi);
  const detailCardId = useGameStore((s) => s.ui.detailCardId);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<GroupId | 'All'>('All');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CARDS.filter(
      (c) =>
        (group === 'All' || c.group === group) &&
        (q === '' || c.name.toLowerCase().includes(q)),
    );
  }, [query, group]);

  const detailCard = detailCardId ? CARDS.find((c) => c.id === detailCardId) : null;

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex flex-col bg-bg/97 backdrop-blur"
          role="dialog"
          aria-label="Card collection"
        >
          <div className="flex items-center gap-3 border-b border-line px-4 py-3">
            <h2 className="font-display text-lg font-extrabold text-ink">
              The deck <span className="text-muted">· 60 cards</span>
            </h2>
            <button
              onClick={() => setUi({ showCollection: false })}
              className="ml-auto flex h-10 w-10 items-center justify-center rounded-xl border border-line text-ink/80 hover:bg-ink/10"
              aria-label="Close collection"
            >
              <IconClose />
            </button>
          </div>

          <div className="border-b border-line px-4 py-3">
            <div className="mx-auto flex max-w-[900px] flex-col gap-2 sm:flex-row sm:items-center">
              <label className="flex h-12 flex-1 items-center gap-2 rounded-xl border border-line bg-ink/[0.04] px-3">
                <IconSearch />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search a politician…"
                  className="w-full bg-transparent text-sm text-ink placeholder:text-ink/40 focus:outline-none"
                />
              </label>
              <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {(['All', ...GROUPS] as const).map((g) => (
                  <button
                    key={g}
                    onClick={() => setGroup(g)}
                    className={`h-9 shrink-0 rounded-full px-3 text-xs font-bold transition ${
                      group === g
                        ? 'bg-accent text-ink'
                        : 'border border-line text-muted hover:bg-ink/5'
                    }`}
                  >
                    {g === 'All' ? 'All' : GROUP_META[g].label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-4">
            <div className="mx-auto grid max-w-[900px] grid-cols-2 justify-items-center gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {filtered.map((card) => (
                <PlayingCard
                  key={card.id}
                  card={card}
                  size="collection"
                  onClick={() => setUi({ detailCardId: card.id })}
                />
              ))}
            </div>
            {filtered.length === 0 && (
              <p className="py-10 text-center text-sm text-muted">
                No cards match “{query}”.
              </p>
            )}

            {/* photo credits */}
            <details className="mx-auto mt-6 max-w-[900px] rounded-2xl border border-line bg-surface p-4">
              <summary className="cursor-pointer text-sm font-bold text-ink">
                Photo credits — real portraits from Wikimedia Commons
              </summary>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                {Object.keys(PHOTOS).length} of the 60 cards show a real photo of the
                person, sourced from Wikipedia / Wikimedia Commons under a free
                license and embedded from the Wikimedia thumbnail service. The
                remaining cards use the illustrated portrait because no suitable
                free photo exists. No AI-generated images of real people are used.
                The full source and license list is in CREDITS.md in the repo.
              </p>
              <ul className="mt-3 space-y-1 text-xs text-ink/80">
                {Object.entries(PHOTOS).map(([id, p]) => {
                  if (!p) return null;
                  const card = CARDS.find((c) => c.id === id);
                  return (
                    <li key={id}>
                      <a
                        href={p.page}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-accent underline"
                      >
                        {card?.name ?? id}
                      </a>{' '}
                      — {p.license}
                      {p.artist ? ` · ${p.artist}` : ''}
                    </li>
                  );
                })}
              </ul>
            </details>
          </div>

          {/* detail modal */}
          <AnimatePresence>
            {detailCard && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4"
                onClick={() => setUi({ detailCardId: null })}
              >
                <motion.div
                  initial={{ scale: 0.92, y: 12 }}
                  animate={{ scale: 1, y: 0 }}
                  exit={{ scale: 0.92, y: 12 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 25 }}
                  className="flex max-h-[90dvh] flex-col items-center overflow-y-auto rounded-3xl border border-line bg-surface p-5 sm:flex-row sm:gap-5 sm:p-6"
                  onClick={(e) => e.stopPropagation()}
                  role="dialog"
                  aria-label={detailCard.name}
                >
                  <PlayingCard card={detailCard} size="modal" />
                  <div className="mt-4 max-w-[280px] text-center sm:mt-0 sm:text-left">
                    <div className="flex items-center justify-center gap-2 sm:justify-start">
                      <span className="h-8 w-8 overflow-hidden rounded-full ring-2 ring-ink/25">
                        <Portrait cardId={detailCard.id} config={detailCard.avatar} className="h-full w-full" title={detailCard.name} />
                      </span>
                      <span
                        className="rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide"
                        style={{ backgroundColor: `${detailCard.color}26`, color: detailCard.color }}
                      >
                        {detailCard.chip}
                      </span>
                    </div>
                    <h3 className="mt-2 font-display text-2xl font-extrabold text-ink">
                      {detailCard.name}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted">{detailCard.bio}</p>
                    <button
                      onClick={() => setUi({ detailCardId: null })}
                      className="mt-4 h-11 rounded-xl border border-line px-5 text-sm font-bold text-ink/85 hover:bg-ink/5"
                    >
                      Close
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export type { CardData };
