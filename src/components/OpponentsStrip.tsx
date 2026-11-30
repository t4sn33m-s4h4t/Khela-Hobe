import { useGameStore } from '../game/store';
import { Avatar } from '../game/avatar';
import { getCard } from '../game/cards';
import { ROUNDS_PER_GAME } from '../game/engine';

/** One chip per player: avatar, name, cards in hand, round-win pips. */
export function OpponentsStrip() {
  const game = useGameStore((s) => s.game);
  if (!game) return null;

  return (
    <div className="border-b border-line bg-bg/60 px-2 py-2 sm:px-4">
      <div className="mx-auto flex max-w-[1200px] gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {game.players.map((p) => {
          const isTurn = game.currentTurn === p.id && game.phase === 'play';
          const lastPlayed = game.playedThisRound.find((c) => c.ownerId === p.id);
          const avatarCard = lastPlayed
            ? getCard(lastPlayed.cardId)
            : p.hand.length > 0
              ? getCard(p.hand[0])
              : null;
          return (
            <div
              key={p.id}
              className={`flex min-w-[148px] flex-1 items-center gap-2 rounded-xl border px-2.5 py-1.5 transition ${
                isTurn
                  ? 'border-accent bg-accent/15 shadow-[0_0_16px_rgba(124,92,255,0.35)]'
                  : 'border-line bg-ink/[0.03]'
              }`}
            >
              <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full ring-2 ring-ink/20">
                {avatarCard ? (
                  <Avatar config={avatarCard.avatar} className="h-full w-full" title={p.name} />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-cardface text-sm font-bold text-ink">
                    {p.name.slice(0, 1)}
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold text-ink">
                  {p.name}
                  {p.isHuman && <span className="ml-1 text-[10px] font-bold uppercase text-accent">You</span>}
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-muted">
                  <span>{p.hand.length} card{p.hand.length === 1 ? '' : 's'}</span>
                  <span className="flex items-center gap-0.5" aria-label={`${p.roundWins} round wins`}>
                    {Array.from({ length: ROUNDS_PER_GAME }, (_, i) => (
                      <span
                        key={i}
                        className={`h-1.5 w-1.5 rounded-full ${i < p.roundWins ? 'bg-amber' : 'bg-ink/20'}`}
                      />
                    ))}
                  </span>
                </div>
              </div>
              {isTurn && (
                <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink">
                  Turn
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
