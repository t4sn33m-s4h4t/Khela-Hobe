import { useGameStore } from '../game/store';
import { Portrait } from '../game/avatar';
import { getCard } from '../game/cards';
import { teamForPlayer } from '../game/teams';
import { ROUNDS_PER_GAME } from '../game/engine';
import { TurnTimer } from './TurnTimer';

/** One chip per player: avatar, name, team, cards in hand, round-win pips. */
export function OpponentsStrip() {
  const game = useGameStore((s) => s.game);
  const room = useGameStore((s) => s.room);
  const requestKickVote = useGameStore((s) => s.requestKickVote);
  if (!game) return null;

  const mySeat = room?.mySeat ?? 0;
  const isMultiplayer = room !== null;
  const kickVoteActive = room?.kickVote !== null && room?.kickVote !== undefined;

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
          const team = game.teamMode ? teamForPlayer(game.teamByPlayer, p.id) : null;
          const onCooldown =
            room?.kickCooldowns[p.id] !== undefined &&
            Date.now() < (room.kickCooldowns[p.id] ?? 0);
          const canKick =
            isMultiplayer &&
            p.id !== mySeat &&
            p.isHuman &&
            !p.away &&
            !p.kicked &&
            !kickVoteActive &&
            !onCooldown;
          return (
            <div
              key={p.id}
              className={`flex min-w-[148px] flex-1 items-center gap-2 rounded-xl border px-2.5 py-1.5 transition ${
                isTurn
                  ? 'border-accent bg-accent/15 shadow-[0_0_16px_rgba(124,92,255,0.35)]'
                  : 'border-line bg-ink/[0.03]'
              } ${p.away ? 'opacity-60' : ''}`}
            >
              <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full ring-2 ring-ink/20">
                {avatarCard ? (
                  <Portrait cardId={avatarCard.id} config={avatarCard.avatar} className="h-full w-full" title={p.name} />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-cardface text-sm font-bold text-ink">
                    {p.name.slice(0, 1)}
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold text-ink">
                  {p.name}
                  {p.id === mySeat && <span className="ml-1 text-[10px] font-bold uppercase text-accent">You</span>}
                  {p.kicked && (
                    <span className="ml-1 rounded-full bg-danger/20 px-1.5 py-px text-[9px] font-bold uppercase text-danger">
                      Kicked
                    </span>
                  )}
                  {p.away && !p.kicked && (
                    <span className="ml-1 rounded-full bg-ink/10 px-1.5 py-px text-[9px] font-bold uppercase text-muted">
                      Away
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-muted">
                  {team && (
                    <span
                      className="shrink-0 rounded-full px-1.5 py-px text-[9px] font-bold uppercase tracking-wide"
                      style={{ backgroundColor: `${team.color}26`, color: team.color }}
                    >
                      {team.short}
                    </span>
                  )}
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
                <>
                  <TurnTimer size={34} />
                  <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink">
                    Turn
                  </span>
                </>
              )}
              {canKick && (
                <button
                  onClick={() => requestKickVote(p.id)}
                  title={`Start a vote to kick ${p.name} (needs 60% yes)`}
                  className="shrink-0 rounded-full border border-danger/50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-danger transition hover:bg-danger/15"
                >
                  Vote to kick
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
