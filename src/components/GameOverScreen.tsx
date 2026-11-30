import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { useGameStore } from '../game/store';
import { getCard } from '../game/cards';
import { teamForPlayer } from '../game/teams';
import { PlayingCard } from './PlayingCard';
import { IconCopy, IconTrophy } from './icons';

/** Champion screen: winner card, final standings, rematch / share. */
export function GameOverScreen() {
  const game = useGameStore((s) => s.game);
  const room = useGameStore((s) => s.room);
  const rematch = useGameStore((s) => s.rematch);
  const toSetup = useGameStore((s) => s.toSetup);
  const startLobbyGame = useGameStore((s) => s.startLobbyGame);
  const [copied, setCopied] = useState(false);
  if (!game || game.phase !== 'gameOver' || game.championId === null) return null;

  const mySeat = room?.mySeat ?? 0;
  const isHost = room?.mode === 'host';
  const champion = game.players[game.championId];
  const humanWon = game.championId === mySeat;
  const standings = [...game.players].sort((a, b) => b.roundWins - a.roundWins);
  const champCardId =
    game.playedThisRound.find((c) => c.ownerId === game.championId)?.cardId ??
    game.discard[game.discard.length - 1];
  const champTeam = game.teamMode ? teamForPlayer(game.teamByPlayer, game.championId) : null;

  // Round wins per team (in team mode each player is one team).
  const teamStandings = game.teamMode
    ? [...game.players]
        .map((p) => ({ team: teamForPlayer(game.teamByPlayer, p.id), wins: p.roundWins }))
        .filter((t): t is { team: NonNullable<ReturnType<typeof teamForPlayer>>; wins: number } => t.team !== null)
        .sort((a, b) => b.wins - a.wins)
    : [];

  // Deterministic confetti pieces (no Math.random in render).
  const confetti = useMemo(
    () =>
      Array.from({ length: 30 }, (_, i) => ({
        left: (i * 37 + 11) % 100,
        delay: ((i * 13) % 10) / 12,
        color: ['#7C5CFF', '#FFB020', '#F2F3F7', '#38BDF8'][i % 4],
        size: 6 + (i % 3) * 3,
      })),
    [],
  );

  const shareText = () => {
    const lines = [
      `🏆 Khela Hobe — ${champion.name} is the champion!`,
      ...(champTeam ? [`Team: ${champTeam.name}`] : []),
      ...standings.map(
        (p, i) =>
          `${i + 1}. ${p.name}${game.teamMode ? ` (${teamForPlayer(game.teamByPlayer, p.id)?.short ?? ''})` : ''} — ${p.roundWins} round${p.roundWins === 1 ? '' : 's'}`,
      ),
      `Played with ${game.playerCount} players. Can you beat the vote?`,
    ];
    return lines.join('\n');
  };

  const copyResult = async () => {
    try {
      await navigator.clipboard.writeText(shareText());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable — nothing to do.
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-50 overflow-y-auto bg-bg/97 backdrop-blur"
    >
      {/* confetti */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        {confetti.map((c, i) => (
          <motion.span
            key={i}
            className="absolute top-0 block rounded-sm"
            style={{ left: `${c.left}%`, width: c.size, height: c.size * 1.4, backgroundColor: c.color }}
            initial={{ y: -20, opacity: 1, rotate: 0 }}
            animate={{ y: '105vh', opacity: 0.6, rotate: 360 }}
            transition={{ duration: 2.4, delay: c.delay, ease: 'easeIn' }}
          />
        ))}
      </div>

      <div className="relative mx-auto flex w-full max-w-[640px] flex-col items-center px-4 pb-10 pt-10">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-amber/15 text-amber">
          <IconTrophy />
        </span>
        <h2 className="mt-3 text-center font-display text-3xl font-extrabold text-ink sm:text-4xl">
          {humanWon ? 'You are the champion!' : `${champion.name} takes the crown`}
        </h2>
        {champTeam && (
          <p className="mt-2">
            <span
              className="rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide"
              style={{ backgroundColor: `${champTeam.color}26`, color: champTeam.color }}
            >
              Team {champTeam.name}
            </span>
          </p>
        )}
        <p className="mt-1 text-sm text-muted">
          {game.playerCount} players · 6 rounds · decided by the vote
        </p>

        {champCardId && (
          <motion.div
            initial={{ scale: 0.8, rotate: -4, opacity: 0 }}
            animate={{ scale: 1, rotate: 0, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 200, damping: 20, delay: 0.15 }}
            className="mt-6"
          >
            <PlayingCard card={getCard(champCardId)} size="modal" winner />
          </motion.div>
        )}

        <div className="mt-6 w-full rounded-2xl border border-line bg-surface p-4">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.15em] text-muted">
            Final standings{game.teamMode ? ' — round wins per team' : ''}
          </h3>
          {standings.map((p, i) => {
            const team = game.teamMode ? teamForPlayer(game.teamByPlayer, p.id) : null;
            return (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-2 border-b border-line py-2 text-sm last:border-0 ${
                  i === 0 ? 'font-bold text-ink' : 'text-ink/80'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate">
                    {i + 1}. {p.name}
                    {p.id === mySeat && <span className="ml-1 text-[10px] font-bold uppercase text-accent">You</span>}
                    {i === 0 && <span className="ml-2 text-amber">★ Champion</span>}
                  </span>
                  {team && (
                    <span
                      className="shrink-0 rounded-full px-1.5 py-px text-[9px] font-bold uppercase tracking-wide"
                      style={{ backgroundColor: `${team.color}26`, color: team.color }}
                    >
                      {team.short}
                    </span>
                  )}
                </span>
                <span className="shrink-0 tabular-nums">
                  {p.roundWins} win{p.roundWins === 1 ? '' : 's'}
                </span>
              </div>
            );
          })}
          {game.teamMode && teamStandings.length > 0 && (
            <p className="mt-2 text-xs text-muted">
              Best team: {teamStandings[0].team.name} — {teamStandings[0].wins} round win
              {teamStandings[0].wins === 1 ? '' : 's'}.
            </p>
          )}
        </div>

        <div className="mt-5 flex w-full flex-col gap-2 sm:flex-row">
          {room ? (
            <>
              {isHost ? (
                <button
                  onClick={startLobbyGame}
                  className="h-14 flex-1 rounded-2xl bg-accent font-display text-base font-extrabold text-ink transition hover:bg-[#6A4DF0]"
                >
                  New game (same room)
                </button>
              ) : (
                <p className="flex h-14 flex-1 items-center justify-center rounded-2xl border border-line text-sm font-semibold text-muted">
                  Waiting for the host to start a new game…
                </p>
              )}
            </>
          ) : (
            <button
              onClick={rematch}
              className="h-14 flex-1 rounded-2xl bg-accent font-display text-base font-extrabold text-ink transition hover:bg-[#6A4DF0]"
            >
              Rematch
            </button>
          )}
          <button
            onClick={copyResult}
            className="flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl border border-line text-sm font-bold text-ink/85 transition hover:bg-ink/5"
          >
            <IconCopy /> {copied ? 'Copied!' : 'Copy result'}
          </button>
          <button
            onClick={toSetup}
            className="h-14 flex-1 rounded-2xl border border-line text-sm font-bold text-ink/85 transition hover:bg-ink/5"
          >
            {room ? 'Leave room' : 'Change players'}
          </button>
        </div>
      </div>
    </motion.div>
  );
}
