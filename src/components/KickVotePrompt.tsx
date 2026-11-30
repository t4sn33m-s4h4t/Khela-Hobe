import { useEffect, useState } from 'react';
import { useGameStore } from '../game/store';
import { kickTally } from '../game/kick';

/**
 * The vote-to-kick prompt (multiplayer only). Shows the live tally and the
 * seconds left; the target cannot vote on their own kick.
 */
export function KickVotePrompt() {
  const room = useGameStore((s) => s.room);
  const game = useGameStore((s) => s.game);
  const castKickVoteAction = useGameStore((s) => s.castKickVoteAction);
  const [now, setNow] = useState(() => Date.now());

  const vote = room?.kickVote;
  useEffect(() => {
    if (!vote) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [vote]);

  if (!vote || !game || !room) return null;
  const me = room.mySeat;
  const target = game.players[vote.targetId];
  const tally = kickTally(vote, game.playerCount);
  const iVoted = vote.yes.includes(me) || vote.no.includes(me);
  const isTarget = vote.targetId === me;
  const secsLeft = Math.max(0, Math.ceil((vote.endsAt - now) / 1000));

  return (
    <div
      className="fixed bottom-24 left-1/2 z-50 w-[min(92vw,420px)] -translate-x-1/2 rounded-2xl border border-danger/60 bg-surface p-4 shadow-2xl"
      role="alertdialog"
      aria-label={`Vote to kick ${target?.name ?? 'this player'}`}
    >
      <h3 className="font-display text-base font-extrabold text-ink">
        Vote to kick {target?.name ?? 'this player'}?
      </h3>
      <p className="mt-1 text-sm text-muted">
        <span className="font-bold text-ink">{tally.yes} yes</span> · {tally.no} no ·{' '}
        {tally.abstain} yet to vote · needs {tally.needed} yes · {secsLeft}s left
      </p>
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-ink/10">
        <div
          className="h-full rounded-full bg-danger transition-all"
          style={{ width: `${Math.min(100, (tally.yes / tally.needed) * 100)}%` }}
        />
      </div>
      {isTarget ? (
        <p className="mt-3 text-sm font-semibold text-ink">
          You cannot vote on your own kick.
        </p>
      ) : iVoted ? (
        <p className="mt-3 text-sm text-muted">Your vote is in.</p>
      ) : (
        <div className="mt-3 flex gap-2">
          <button
            onClick={() => castKickVoteAction(true)}
            className="h-11 flex-1 rounded-xl bg-danger text-sm font-bold text-white transition hover:opacity-90"
          >
            Yes, kick
          </button>
          <button
            onClick={() => castKickVoteAction(false)}
            className="h-11 flex-1 rounded-xl border border-line text-sm font-bold text-ink/85 transition hover:bg-ink/5"
          >
            No, keep
          </button>
        </div>
      )}
    </div>
  );
}
