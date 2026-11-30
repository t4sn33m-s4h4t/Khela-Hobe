import { AnimatePresence, motion } from 'motion/react';
import { useGameStore } from '../game/store';
import { getCard } from '../game/cards';
import { teamForPlayer } from '../game/teams';
import { tally, expectedBallots, canVote, type DuelState } from '../game/engine';
import { PlayingCard } from './PlayingCard';
import { TurnTimer } from './TurnTimer';
import { sfx } from '../game/sound';

/** The centre stage: played cards, duels, voting, round banners. */
export function Arena() {
  const game = useGameStore((s) => s.game);
  if (!game) return null;

  const phase = game.phase;

  if (phase === 'duel' || phase === 'finalDuel' || phase === 'duelResult') {
    return <DuelStage key="duel" />;
  }

  if (phase === 'roundEnd') {
    const winner = game.players[game.roundWinnerId ?? -1];
    const cardId = game.playedThisRound.find((c) => c.ownerId === game.roundWinnerId)?.cardId;
    return (
      <section className="mx-auto flex w-full max-w-[1200px] flex-col items-center justify-center px-3 py-6 sm:py-10" aria-live="polite">
        <motion.div
          initial={{ y: 16, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          className="flex flex-col items-center text-center"
        >
          <div className="text-xs font-bold uppercase tracking-[0.2em] text-amber">
            Round {game.round} winner
          </div>
          <h2 className="mt-2 font-display text-3xl font-extrabold text-ink sm:text-4xl">
            {winner?.name ?? '—'}
          </h2>
          {cardId && (
            <div className="mt-4">
              <PlayingCard card={getCard(cardId)} size="arena" winner />
            </div>
          )}
          <p className="mt-4 text-sm text-muted">
            {game.round >= 6 ? 'Final round complete — deciding the champion…' : 'Next round starting…'}
          </p>
        </motion.div>
      </section>
    );
  }

  // play / arena / dealing: show the cards played so far this round.
  // A card appears face-up the moment it is played — for everyone.
  return (
    <section className="mx-auto flex w-full max-w-[1200px] flex-col items-center justify-center px-3 py-4 sm:py-8">
      <div className="flex min-h-[150px] flex-wrap items-start justify-center gap-2 sm:min-h-[210px] sm:gap-3">
        <AnimatePresence>
          {game.playedThisRound.map((pc) => {
            const card = getCard(pc.cardId);
            const owner = game.players[pc.ownerId];
            const team = game.teamMode ? teamForPlayer(game.teamByPlayer, pc.ownerId) : null;
            return (
              <motion.div
                key={pc.cardId}
                layoutId={`card-${pc.cardId}`}
                initial={{ y: -24, opacity: 0, rotate: -4 }}
                animate={{ y: 0, opacity: 1, rotate: 0 }}
                exit={{ opacity: 0 }}
                transition={{ type: 'spring', stiffness: 300, damping: 25 }}
                className="flex flex-col items-center gap-1.5"
              >
                <PlayingCard card={card} size="hand" />
                <span className="max-w-[104px] truncate text-center text-[11px] font-medium text-muted sm:max-w-[150px]">
                  {owner?.name}
                </span>
                {team && (
                  <span
                    className="rounded-full px-1.5 py-px text-[9px] font-bold uppercase tracking-wide"
                    style={{ backgroundColor: `${team.color}26`, color: team.color }}
                  >
                    {team.short}
                  </span>
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>
        {game.playedThisRound.length === 0 && (
          <div className="flex h-[146px] w-[104px] items-center justify-center rounded-[10px] border-2 border-dashed border-line text-center text-xs text-ink/40 sm:h-[210px] sm:w-[150px]">
            The arena awaits
            <br />
            the first card
          </div>
        )}
      </div>

      {/* deck pile indicator */}
      <div className="mt-3 flex items-center gap-2 text-xs text-muted">
        <span className="inline-block h-3 w-3 rounded-sm bg-cardface ring-1 ring-ink/20" />
        {game.deck.length} cards left in the deck
      </div>
    </section>
  );
}

function DuelStage() {
  const game = useGameStore((s) => s.game);
  const castVote = useGameStore((s) => s.castVote);
  const mySeat = useGameStore((s) => s.room?.mySeat ?? 0);
  if (!game || !game.currentDuel) return null;
  const duel = game.currentDuel;
  const isResult = game.phase === 'duelResult';
  const isFinal = game.phase === 'finalDuel';
  const cardA = getCard(duel.a.cardId);
  const cardB = getCard(duel.b.cardId);
  const t = tally(duel);
  const expected = expectedBallots(duel);
  const humanVoted = duel.votes.some((v) => v.voterId === mySeat && !v.speaker);
  const humanOwnsA = duel.a.ownerId === mySeat;
  const humanOwnsB = duel.b.ownerId === mySeat;
  const humanInPanel = duel.panel.includes(mySeat);
  const isSpeaker = duel.speakerId === mySeat;
  const canVoteNow = !isResult && humanInPanel && !humanVoted;
  const votedForA = humanVoted && duel.votes.some((v) => v.voterId === mySeat && v.cardId === cardA.id);
  const votedForB = humanVoted && duel.votes.some((v) => v.voterId === mySeat && v.cardId === cardB.id);

  const voteFor = (cardId: string) => {
    if (!canVote(game, mySeat, cardId)) return;
    sfx.click();
    castVote(cardId);
  };

  return (
    <section className="mx-auto flex w-full max-w-[1200px] flex-col items-center px-3 py-4 sm:py-6" aria-live="polite">
      <div className="mb-3 flex flex-wrap items-center justify-center gap-2 text-center">
        {isSpeaker && !isResult && (
          <span className="rounded-full bg-amber/20 px-3 py-1 text-xs font-bold uppercase tracking-[0.15em] text-amber">
            ★ You are the Speaker — your vote counts twice
          </span>
        )}
        {canVoteNow && (
          <span className="flex items-center gap-2 rounded-full bg-accent/20 px-3 py-1 text-xs font-bold uppercase tracking-[0.15em] text-accent">
            Tap a card to vote
            <TurnTimer size={28} />
          </span>
        )}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={`${duel.a.cardId}-${duel.b.cardId}`}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.25 }}
          className="flex items-center justify-center gap-2 sm:gap-6"
        >
          <DuelCard
            card={cardA}
            ownerName={game.players[duel.a.ownerId]?.name}
            team={game.teamMode ? teamForPlayer(game.teamByPlayer, duel.a.ownerId) : null}
            votes={t.a}
            expected={expected}
            winner={isResult && duel.winnerCardId === cardA.id}
            loser={isResult && duel.winnerCardId !== cardA.id}
            ownCard={humanOwnsA}
            votable={canVoteNow}
            votedFor={votedForA}
            onVote={() => voteFor(cardA.id)}
          />

          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1.15 }}
            transition={{ type: 'spring', stiffness: 400, damping: 22 }}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber font-display text-sm font-extrabold text-[#14161F] shadow-[0_0_24px_rgba(255,176,32,0.5)] sm:h-14 sm:w-14 sm:text-base"
          >
            VS
          </motion.div>

          <DuelCard
            card={cardB}
            ownerName={game.players[duel.b.ownerId]?.name}
            team={game.teamMode ? teamForPlayer(game.teamByPlayer, duel.b.ownerId) : null}
            votes={t.b}
            expected={expected}
            winner={isResult && duel.winnerCardId === cardB.id}
            loser={isResult && duel.winnerCardId !== cardB.id}
            ownCard={humanOwnsB}
            votable={canVoteNow}
            votedFor={votedForB}
            onVote={() => voteFor(cardB.id)}
          />
        </motion.div>
      </AnimatePresence>

      {/* ---- voting / crowd ---- */}
      <div className="mt-5 w-full max-w-[560px]">
        {duel.crowd ? (
          <CrowdPanel duel={duel} isResult={isResult} />
        ) : (
          <div className="text-center text-xs text-muted">
            {duel.votes.length} / {expected} ballots in
            {duel.speakerId !== null && (
              <span className="ml-2 text-amber">★ Speaker casting vote included</span>
            )}
            {!humanInPanel && !isResult && (
              <span className="ml-2">— you own a duelling card, so you sit this vote out.</span>
            )}
            {humanVoted && !isResult && <span className="ml-2">— your vote is in.</span>}
          </div>
        )}
      </div>
    </section>
  );
}

function DuelCard({
  card,
  ownerName,
  team,
  votes,
  expected,
  winner,
  loser,
  ownCard,
  votable,
  votedFor,
  onVote,
}: {
  card: ReturnType<typeof getCard>;
  ownerName?: string;
  team: ReturnType<typeof teamForPlayer>;
  votes: number;
  expected: number;
  winner: boolean;
  loser: boolean;
  ownCard: boolean;
  votable: boolean;
  votedFor: boolean;
  onVote: () => void;
}) {
  const pct = expected > 0 ? Math.round((votes / expected) * 100) : 0;
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative">
        <PlayingCard
          card={card}
          size="arena"
          layoutId={`card-${card.id}`}
          winner={winner}
          flipped={loser}
          dimmed={loser || ownCard}
          votable={votable}
          votedFor={votedFor}
          onClick={votable ? onVote : undefined}
        />
        {/* live vote count on the card */}
        <span
          className="absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full bg-accent text-xs font-bold tabular-nums text-ink shadow-lg ring-2 ring-bg"
          aria-label={`${votes} votes for ${card.name}`}
        >
          {votes}
        </span>
        {ownCard && (
          <span className="absolute left-1/2 top-2 -translate-x-1/2 whitespace-nowrap rounded-full bg-ink/85 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-bg">
            Your card
          </span>
        )}
        {votedFor && (
          <span className="absolute -left-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full bg-amber text-sm font-bold text-[#14161F] shadow-lg ring-2 ring-bg">
            ✓
          </span>
        )}
      </div>
      <span className="text-xs font-medium text-muted">{ownerName}</span>
      {team && (
        <span
          className="rounded-full px-1.5 py-px text-[9px] font-bold uppercase tracking-wide"
          style={{ backgroundColor: `${team.color}26`, color: team.color }}
        >
          {team.short}
        </span>
      )}
      <span className="h-1.5 w-[132px] overflow-hidden rounded-full bg-ink/10 sm:w-[208px]">
        <motion.span
          className="block h-full rounded-full bg-accent"
          animate={{ width: `${pct}%` }}
          transition={{ type: 'spring', stiffness: 200, damping: 25 }}
        />
      </span>
    </div>
  );
}

function CrowdPanel({ duel, isResult }: { duel: DuelState; isResult: boolean }) {
  const winnerCard = duel.winnerCardId ? getCard(duel.winnerCardId) : null;
  return (
    <div className="rounded-2xl border border-line bg-ink/[0.04] px-4 py-3 text-center">
      <div className="text-xs font-bold uppercase tracking-[0.15em] text-muted">
        No neutral voters — the crowd decides
      </div>
      {duel.reveals.length > 0 ? (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
          {duel.reveals.map((id, i) => (
            <span
              key={`${id}-${i}`}
              className="rounded-full bg-ink/10 px-2 py-1 text-xs font-medium text-ink/85"
            >
              {getCard(id).name} · {getCard(id).chip}
            </span>
          ))}
        </div>
      ) : (
        <div className="mt-2 text-sm text-muted">Revealing the crowd&apos;s pick…</div>
      )}
      {isResult && winnerCard && (
        <div className="mt-2 text-sm font-bold text-amber">
          The crowd backs {winnerCard.name}!
        </div>
      )}
    </div>
  );
}
