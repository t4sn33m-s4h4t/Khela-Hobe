import { AnimatePresence, motion } from 'motion/react';
import { useGameStore } from '../game/store';
import { getCard } from '../game/cards';
import { tally, expectedBallots, type DuelState } from '../game/engine';
import { PlayingCard } from './PlayingCard';
import { Avatar } from '../game/avatar';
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
  const currentTurnName =
    game.currentTurn !== null ? game.players[game.currentTurn]?.name : null;
  return (
    <section className="mx-auto flex w-full max-w-[1200px] flex-col items-center justify-center px-3 py-4 sm:py-8">
      <div className="mb-3 flex h-7 items-center text-sm text-muted" aria-live="polite">
        {phase === 'dealing' && 'Dealing cards…'}
        {phase === 'play' &&
          (currentTurnName
            ? game.currentTurn === 0
              ? 'Your turn — play a card from your hand.'
              : `Waiting for ${currentTurnName} to play…`
            : '')}
        {phase === 'arena' && 'All cards are in — the face-offs begin!'}
      </div>

      <div className="flex min-h-[150px] flex-wrap items-start justify-center gap-2 sm:min-h-[210px] sm:gap-3">
        <AnimatePresence>
          {game.playedThisRound.map((pc) => {
            const card = getCard(pc.cardId);
            const owner = game.players[pc.ownerId];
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
  if (!game || !game.currentDuel) return null;
  const duel = game.currentDuel;
  const isResult = game.phase === 'duelResult';
  const isFinal = game.phase === 'finalDuel';
  const cardA = getCard(duel.a.cardId);
  const cardB = getCard(duel.b.cardId);
  const t = tally(duel);
  const expected = expectedBallots(duel);
  const humanVoted = duel.votes.some((v) => v.voterId === 0 && !v.speaker);
  const humanOwnsA = duel.a.ownerId === 0;
  const humanOwnsB = duel.b.ownerId === 0;
  const humanInPanel = duel.panel.includes(0);
  const isSpeaker = duel.speakerId === 0;

  const voteFor = (cardId: string) => {
    if (isResult || humanVoted || !humanInPanel) return;
    sfx.click();
    castVote(cardId);
  };

  return (
    <section className="mx-auto flex w-full max-w-[1200px] flex-col items-center px-3 py-4 sm:py-6" aria-live="polite">
      <div className="mb-3 text-center">
        <span className="rounded-full bg-accent/20 px-3 py-1 text-xs font-bold uppercase tracking-[0.15em] text-accent">
          {isFinal ? 'Final face-off' : 'Face-off'}
        </span>
        {isSpeaker && !isResult && (
          <span className="ml-2 rounded-full bg-amber/20 px-3 py-1 text-xs font-bold uppercase tracking-[0.15em] text-amber">
            ★ You are the Speaker — your vote counts twice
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
          <div className="flex flex-col items-center gap-2">
            <PlayingCard
              card={cardA}
              size="arena"
              layoutId={`card-${cardA.id}`}
              winner={isResult && duel.winnerCardId === cardA.id}
              flipped={isResult && duel.winnerCardId !== cardA.id}
              dimmed={isResult && duel.winnerCardId !== cardA.id}
            />
            <span className="text-xs font-medium text-muted">
              {game.players[duel.a.ownerId]?.name}
            </span>
          </div>

          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1.15 }}
            transition={{ type: 'spring', stiffness: 400, damping: 22 }}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber font-display text-sm font-extrabold text-[#14161F] shadow-[0_0_24px_rgba(255,176,32,0.5)] sm:h-14 sm:w-14 sm:text-base"
          >
            VS
          </motion.div>

          <div className="flex flex-col items-center gap-2">
            <PlayingCard
              card={cardB}
              size="arena"
              layoutId={`card-${cardB.id}`}
              winner={isResult && duel.winnerCardId === cardB.id}
              flipped={isResult && duel.winnerCardId !== cardB.id}
              dimmed={isResult && duel.winnerCardId !== cardB.id}
            />
            <span className="text-xs font-medium text-muted">
              {game.players[duel.b.ownerId]?.name}
            </span>
          </div>
        </motion.div>
      </AnimatePresence>

      {/* ---- voting / crowd ---- */}
      <div className="mt-5 w-full max-w-[560px]">
        {duel.crowd ? (
          <CrowdPanel duel={duel} isResult={isResult} />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <VoteButton
                card={cardA}
                count={t.a}
                total={expected}
                disabled={isResult || !humanInPanel || humanOwnsA || humanVoted}
                votedFor={humanVoted && duel.votes.some((v) => v.voterId === 0 && v.cardId === cardA.id)}
                label={humanOwnsA ? 'Your card' : 'Vote'}
                onVote={() => voteFor(cardA.id)}
              />
              <VoteButton
                card={cardB}
                count={t.b}
                total={expected}
                disabled={isResult || !humanInPanel || humanOwnsB || humanVoted}
                votedFor={humanVoted && duel.votes.some((v) => v.voterId === 0 && v.cardId === cardB.id)}
                label={humanOwnsB ? 'Your card' : 'Vote'}
                onVote={() => voteFor(cardB.id)}
              />
            </div>
            <div className="mt-2 text-center text-xs text-muted">
              {duel.votes.length} / {expected} ballots in
              {duel.speakerId !== null && (
                <span className="ml-2 text-amber">★ Speaker casting vote included</span>
              )}
              {!humanInPanel && !isResult && (
                <span className="ml-2">— you own a duelling card, so you sit this vote out.</span>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function VoteButton({
  card,
  count,
  total,
  disabled,
  votedFor,
  label,
  onVote,
}: {
  card: ReturnType<typeof getCard>;
  count: number;
  total: number;
  disabled: boolean;
  votedFor: boolean;
  label: string;
  onVote: () => void;
}) {
  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
  return (
    <button
      onClick={onVote}
      disabled={disabled}
      className={`flex min-h-12 flex-col gap-1.5 rounded-2xl border px-3 py-2.5 text-left transition focus-visible:outline-2 focus-visible:outline-accent ${
        votedFor
          ? 'border-accent bg-accent/20'
          : disabled
            ? 'cursor-not-allowed border-line bg-ink/[0.03] opacity-60'
            : 'border-line bg-ink/[0.06] hover:border-accent hover:bg-accent/10 active:scale-[0.98]'
      }`}
      aria-label={`Vote for ${card.name}, ${count} votes so far`}
    >
      <span className="flex items-center gap-2">
        <span className="h-8 w-8 shrink-0 overflow-hidden rounded-full ring-2 ring-ink/25">
          <Avatar config={card.avatar} className="h-full w-full" title={card.name} />
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink">{card.name}</span>
        <span className="shrink-0 rounded-full bg-ink/10 px-2 py-0.5 text-xs font-bold tabular-nums text-ink">
          {count}
        </span>
        {votedFor && <span className="shrink-0 text-sm text-accent">✓</span>}
      </span>
      <span className="h-1.5 w-full overflow-hidden rounded-full bg-ink/10">
        <motion.span
          className="block h-full rounded-full bg-accent"
          animate={{ width: `${pct}%` }}
          transition={{ type: 'spring', stiffness: 200, damping: 25 }}
        />
      </span>
      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
        {votedFor ? 'Your vote is in' : label}
      </span>
    </button>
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
