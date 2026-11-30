import { motion } from 'motion/react';
import { useGameStore } from '../game/store';
import { getCard } from '../game/cards';
import { teamForPlayer } from '../game/teams';
import { PlayingCard } from './PlayingCard';
import { sfx } from '../game/sound';

/** The local player's hand: an overlapping fan, tap to select, tap Play to play. */
export function PlayerHand() {
  const game = useGameStore((s) => s.game);
  const selectedCardId = useGameStore((s) => s.ui.selectedCardId);
  const selectCard = useGameStore((s) => s.selectCard);
  const playCard = useGameStore((s) => s.playCard);
  const mySeat = useGameStore((s) => s.room?.mySeat ?? 0);
  if (!game) return null;

  const human = game.players[mySeat];
  const isTurn = game.phase === 'play' && game.currentTurn === mySeat;
  const hand = human.hand;
  const selected = selectedCardId ? getCard(selectedCardId) : null;
  const n = hand.length;
  const team = game.teamMode ? teamForPlayer(game.teamByPlayer, mySeat) : null;

  return (
    <section className="sticky bottom-0 z-30 border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] pt-2 backdrop-blur">
      {/* mobile preview slot: the selected card, enlarged */}
      {selected && (
        <div className="mb-2 flex items-center justify-center gap-3 sm:hidden">
          <PlayingCard card={selected} size="arena" />
          <div className="flex flex-col gap-2">
            <div className="max-w-[150px] text-sm font-bold text-ink">{selected.name}</div>
            <button
              onClick={() => {
                sfx.click();
                playCard(selected.id);
              }}
              disabled={!isTurn}
              className="h-12 rounded-xl bg-accent px-4 text-sm font-bold text-ink transition hover:bg-[#6A4DF0] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isTurn ? 'Play this card' : 'Wait for your turn'}
            </button>
          </div>
        </div>
      )}

      <div className="mx-auto flex max-w-[1200px] flex-col items-center px-2">
        <div className="mb-1 flex h-5 items-center gap-2 text-xs font-medium text-muted" aria-live="polite">
          {team && (
            <span
              className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide"
              style={{ backgroundColor: `${team.color}26`, color: team.color }}
            >
              Team {team.short}
            </span>
          )}
          {game.phase === 'play' &&
            (isTurn
              ? 'Your turn — tap a card, then Play.'
              : `Waiting for ${game.players[game.currentTurn ?? 0]?.name}…`)}
          {game.phase !== 'play' && game.phase !== 'dealing' && 'Your hand'}
          {game.phase === 'dealing' && 'Dealing…'}
        </div>

        <div className="flex items-end justify-center pb-2 pt-1">
          {hand.map((cardId, i) => {
            const card = getCard(cardId);
            const isSelected = selectedCardId === cardId;
            const rotation = n > 1 ? (i - (n - 1) / 2) * 3 : 0;
            return (
              <motion.div
                key={cardId}
                layoutId={`card-${cardId}`}
                initial={{ y: 40, opacity: 0, rotate: rotation }}
                animate={{
                  y: isSelected ? -18 : 0,
                  opacity: 1,
                  rotate: isSelected ? 0 : rotation,
                  scale: isSelected ? 1.06 : 1,
                }}
                transition={{ type: 'spring', stiffness: 300, damping: 25 }}
                style={{ transformOrigin: 'bottom center', zIndex: isSelected ? 20 : i }}
                className={i === 0 ? '' : '-ml-[51px] sm:-ml-[86px]'}
              >
                <PlayingCard
                  card={card}
                  size="hand"
                  selected={isSelected}
                  playable={isTurn}
                  onClick={() => {
                    sfx.click();
                    selectCard(isSelected ? null : cardId);
                  }}
                />
              </motion.div>
            );
          })}
          {hand.length === 0 && (
            <div className="py-6 text-sm text-muted">No cards left in hand.</div>
          )}
        </div>

        {/* desktop play bar */}
        {selected && (
          <div className="mb-2 hidden items-center gap-3 sm:flex">
            <span className="text-sm font-semibold text-ink">
              Selected: {selected.name}
            </span>
            <button
              onClick={() => {
                sfx.click();
                playCard(selected.id);
              }}
              disabled={!isTurn}
              className="h-12 rounded-xl bg-accent px-6 text-sm font-bold text-ink transition hover:bg-[#6A4DF0] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isTurn ? 'Play this card' : 'Wait for your turn'}
            </button>
            <button
              onClick={() => selectCard(null)}
              className="h-12 rounded-xl border border-line px-4 text-sm font-semibold text-ink/80 hover:bg-ink/5"
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
