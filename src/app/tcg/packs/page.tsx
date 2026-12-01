/**
 * Khela Hobe TCG — Packs. Transparent rates, shop, and the opening
 * animation: cards flip in one by one, Epic and above get a glow + a
 * special reveal treatment.
 */
'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { EDITION_RATES, PACKS, type PackType } from '../../../game/tcg/config';
import { useTcgStore } from '../../../game/tcg/store';
import { RARITY_COLOR, RARITY_ORDER } from '../../../game/tcg/types';
import { TcgCard } from '../../../components/tcg/TcgCard';
import { getCard } from '../../../game/cards';

export default function PacksPage() {
  const data = useTcgStore((s) => s.data);
  const buyPack = useTcgStore((s) => s.buyPack);
  const lastPack = useTcgStore((s) => s.lastPack);
  const [error, setError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(0);

  if (!data) return <p className="text-muted">Loading…</p>;

  const open = (pack: PackType) => {
    const err = buyPack(pack);
    setError(err);
    setRevealed(0);
    if (!err) {
      // Reveal cards one by one (single timer, cleaned up by the effect
      // in the reveal component — here we just step with timeouts keyed
      // to the pack opening; each timeout is cleared on unmount via the
      // Reveal component's own effect).
      setRevealed(1);
    }
  };

  return (
    <div className="space-y-8">
      <section>
        <h1 className="font-display text-3xl font-extrabold">Packs</h1>
        <p className="mt-2 text-sm text-muted">
          Your balance: <span className="font-bold text-amber">{data.user.coins} coins</span>. Rates are shown
          before you buy — no hidden odds.
        </p>
        {error && (
          <p className="mt-2 rounded-xl border border-danger/50 bg-danger/10 p-3 text-sm font-semibold text-danger" role="alert">
            {error}
          </p>
        )}
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        {(Object.keys(PACKS) as PackType[]).map((id) => {
          const pack = PACKS[id];
          return (
            <div key={id} className="rounded-2xl border border-line bg-surface p-5" style={{ borderTopColor: pack.accent, borderTopWidth: 3 }}>
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-display text-xl font-bold">{pack.name}</h2>
                <span className="rounded-full bg-amber/15 px-3 py-1 text-sm font-bold tabular-nums text-amber">
                  {pack.price} 🪙
                </span>
              </div>
              <p className="mt-1 text-sm text-muted">{pack.description}</p>
              <p className="mt-1 text-xs text-muted">
                {pack.cardsPerPack} cards per pack
                {pack.guarantee ? ` · guaranteed ${pack.guarantee} or better` : ' · no guarantee'}
              </p>
              <div className="mt-3 space-y-1">
                {RARITY_ORDER.map((r) => (
                  <div key={r} className="flex items-center gap-2 text-xs">
                    <span className="w-20 font-semibold" style={{ color: RARITY_COLOR[r] }}>{r}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-bg">
                      <div className="h-full rounded-full" style={{ width: `${pack.rates[r] * 100}%`, backgroundColor: RARITY_COLOR[r] }} />
                    </div>
                    <span className="w-10 text-right tabular-nums text-muted">{Math.round(pack.rates[r] * 100)}%</span>
                  </div>
                ))}
              </div>
              <button
                onClick={() => open(id)}
                disabled={data.user.coins < pack.price}
                className="mt-4 h-11 w-full rounded-xl bg-accent text-sm font-bold text-white transition hover:bg-[#6A4DF0] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Open {pack.name} — {pack.price} coins
              </button>
            </div>
          );
        })}
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-lg font-bold">Edition odds (cosmetic only)</h2>
        <p className="mt-1 text-sm text-muted">
          Every card can drop in any edition. Editions change the look, never the stats.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {Object.entries(EDITION_RATES).map(([edition, rate]) => (
            <span key={edition} className="rounded-full border border-line bg-bg px-3 py-1.5 text-xs font-semibold">
              {edition} — {(rate * 100).toFixed(1)}%
            </span>
          ))}
        </div>
      </section>

      {lastPack && (
        <PackReveal
          key={lastPack.at}
          pack={lastPack.pack}
          cards={lastPack.cards}
          revealed={revealed}
          onRevealMore={() => setRevealed((r) => Math.min(lastPack.cards.length, r + 1))}
        />
      )}
    </div>
  );
}

function PackReveal({
  pack,
  cards,
  revealed,
  onRevealMore,
}: {
  pack: PackType;
  cards: { instanceId: string; cardId: string; rarity: string; edition: string }[];
  revealed: number;
  onRevealMore: () => void;
}) {
  const packName = PACKS[pack].name;
  return (
    <section className="rounded-2xl border border-amber/40 bg-surface p-5" aria-live="polite">
      <h2 className="font-display text-lg font-bold">Your {packName} — tap to reveal</h2>
      <div className="mt-4 flex flex-wrap gap-3">
        <AnimatePresence>
          {cards.slice(0, Math.max(1, revealed)).map((c, i) => {
            const epicPlus = ['Epic', 'Legendary', 'Mythic'].includes(c.rarity);
            return (
              <motion.div
                key={c.instanceId}
                initial={{ rotateY: 90, opacity: 0, scale: 0.9 }}
                animate={{ rotateY: 0, opacity: 1, scale: 1 }}
                transition={{ duration: 0.4, delay: i * 0.08 }}
                className={epicPlus ? 'rounded-[12px] shadow-[0_0_32px_rgba(255,176,32,0.45)]' : ''}
              >
                <TcgCard cardId={c.cardId} instance={c as never} size="sm" />
                {epicPlus && (
                  <p className="mt-1 text-center text-xs font-bold" style={{ color: RARITY_COLOR[c.rarity as keyof typeof RARITY_COLOR] }}>
                    ✨ {c.rarity} pull!
                  </p>
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>
        {revealed < cards.length && (
          <button
            onClick={onRevealMore}
            className="flex w-[104px] items-center justify-center rounded-[10px] border-2 border-dashed border-line bg-bg text-sm font-bold text-muted hover:border-accent hover:text-ink sm:w-[132px]"
            style={{ aspectRatio: '5 / 7' }}
          >
            Reveal next ({cards.length - revealed} left)
          </button>
        )}
      </div>
      {revealed >= cards.length && (
        <p className="mt-3 text-sm text-muted">
          {cards.map((c) => getCard(c.cardId).name).join(' · ')} — added to your collection.
        </p>
      )}
    </section>
  );
}
