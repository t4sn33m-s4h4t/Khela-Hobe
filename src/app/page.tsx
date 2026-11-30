'use client';

import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useGameStore, botPlayCard, botVote } from '../game/store';
import { TURN_MS } from '../game/kick';
import { TopBar } from '../components/TopBar';
import { OpponentsStrip } from '../components/OpponentsStrip';
import { Arena } from '../components/Arena';
import { PlayerHand } from '../components/PlayerHand';
import { MatchLog, MatchLogPanel } from '../components/MatchLog';
import { ChatPanel, RailResizeHandle, SheetResizeHandle } from '../components/ChatPanel';
import { InstructionBanner } from '../components/InstructionBanner';
import { KickVotePrompt } from '../components/KickVotePrompt';
import { SetupScreen } from '../components/SetupScreen';
import { GameOverScreen } from '../components/GameOverScreen';
import { CollectionGrid } from '../components/CollectionGrid';
import { RulesModal } from '../components/RulesModal';

/**
 * The single game scheduler effect. It watches the game state and schedules
 * exactly one timeout for the next action (bot play, bot vote, crowd draw,
 * duel advance, next round, away-player auto-play/vote). It runs in bot mode
 * and on the multiplayer host; clients never advance the game locally —
 * they render whatever state the host sends. Every callback re-checks the
 * generation token (gameId), so a timeout from a previous game can never act
 * on a new one, and the cleanup clears the pending timeout on every state
 * change.
 */
function useGameScheduler() {
  const game = useGameStore((s) => s.game);
  const room = useGameStore((s) => s.room);

  useEffect(() => {
    if (!game) return;
    if (room?.mode === 'client') return; // the host drives the game
    const gameId = game.gameId;
    const alive = () => useGameStore.getState().game?.gameId === gameId;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = (ms: number, fn: () => void) => {
      timer = setTimeout(() => {
        if (alive()) fn();
      }, ms);
    };
    const store = () => useGameStore.getState();

    if (game.phase === 'dealing') {
      schedule(1100, () => store().finishDealing());
    } else if (game.phase === 'play' && game.currentTurn !== null) {
      const p = game.players[game.currentTurn];
      if (p && p.away) {
        schedule(800, () => store().autoPlayPlayer(p.id));
      } else if (p && !p.isHuman) {
        schedule(700 + Math.random() * 500, () => {
          const g = store().game;
          if (!g || g.phase !== 'play' || g.currentTurn !== p.id) return;
          const cardId = botPlayCard(g);
          if (cardId) {
            store().playCardAs(p.id, cardId);
            if (Math.random() < 0.3) store().botBanter('play', p.id);
          }
        });
      }
    } else if (game.phase === 'arena') {
      schedule(1000, () => store().beginDuels());
    } else if ((game.phase === 'duel' || game.phase === 'finalDuel') && game.currentDuel) {
      const duel = game.currentDuel;
      if (duel.crowd && !duel.winnerCardId) {
        schedule(900, () => store().crowdDraw());
      } else if (!duel.winnerCardId) {
        const pending = duel.panel.filter(
          (id) => !duel.votes.some((v) => v.voterId === id && !v.speaker),
        );
        const awayPending = pending.filter((id) => game.players[id]?.away);
        const botPending = pending.filter(
          (id) => !game.players[id]?.isHuman && !game.players[id]?.away,
        );
        if (awayPending.length > 0) {
          const voterId = awayPending[0];
          schedule(600, () => store().autoVotePlayer(voterId));
        } else if (botPending.length > 0) {
          const voterId = botPending[0];
          schedule(400 + Math.random() * 500, () => {
            const g = store().game;
            if (!g || !g.currentDuel || g.currentDuel.winnerCardId) return;
            const pick = botVote(g, voterId);
            if (pick) {
              store().castVoteAs(voterId, pick);
              if (Math.random() < 0.2) store().botBanter('vote', voterId);
            }
          });
        }
      }
    } else if (game.phase === 'duelResult') {
      schedule(1500, () => store().advanceDuel());
    } else if (game.phase === 'roundEnd') {
      schedule(1900, () => store().nextRound());
    } else if (game.phase === 'finalDuel' && !game.currentDuel) {
      schedule(900, () => store().beginFinalDuel());
    }

    return () => clearTimeout(timer);
  }, [game, room]);
}

/**
 * The 2-minute turn timer. When the turn or duel changes, the deadline
 * resets to now + 2 minutes (solo + host; clients use the host's deadline).
 * A 500ms tick expires the turn (solo: auto-play; host: kick the idle
 * player) and resolves expired kick votes.
 */
function useTurnTimer() {
  const game = useGameStore((s) => s.game);
  const room = useGameStore((s) => s.room);
  const turnDeadline = useGameStore((s) => s.turnDeadline);
  const keyRef = useRef('');

  useEffect(() => {
    if (!game) return;
    if (room?.mode === 'client') return;
    const key = `${game.phase}|${game.round}|${game.currentTurn}|${game.currentDuel?.a.cardId ?? ''}-${game.currentDuel?.b.cardId ?? ''}`;
    if (key !== keyRef.current) {
      keyRef.current = key;
      const s = useGameStore.getState();
      if (game.phase === 'play' || game.phase === 'duel' || game.phase === 'finalDuel') {
        s.setTurnDeadline(Date.now() + TURN_MS);
      } else {
        s.setTurnDeadline(null);
      }
    }
  }, [game, room]);

  useEffect(() => {
    if (!game || !turnDeadline) return;
    if (room?.mode === 'client') return;
    const t = setInterval(() => {
      const s = useGameStore.getState();
      if (!s.game) return;
      if (s.room?.kickVote && Date.now() >= s.room.kickVote.endsAt) {
        s.resolveKickVote();
      }
      if (s.turnDeadline && Date.now() >= s.turnDeadline) {
        s.expireTurn();
      }
    }, 500);
    return () => clearInterval(t);
  }, [game, turnDeadline, room]);
}

export default function Home() {
  const game = useGameStore((s) => s.game);
  const theme = useGameStore((s) => s.settings.theme);
  const room = useGameStore((s) => s.room);
  const chatSize = useGameStore((s) => s.chatSize);
  const showChat = useGameStore((s) => s.ui.showChat);
  const toSetup = useGameStore((s) => s.toSetup);
  useGameScheduler();
  useTurnTimer();

  if (!game) {
    return (
      <div data-theme={theme} className="min-h-dvh bg-bg font-sans text-ink">
        <TopBar />
        <SetupScreen />
        <CollectionGrid />
        <RulesModal />
      </div>
    );
  }

  return (
    <div
      data-theme={theme}
      className="flex min-h-dvh flex-col bg-bg font-sans text-ink"
      style={{ '--rail-w': `${chatSize.width}px` } as React.CSSProperties}
    >
      <TopBar />
      <OpponentsStrip />
      <main className="flex flex-1 flex-col xl:mr-[var(--rail-w)]">
        <InstructionBanner />
        <Arena />
        <div className="flex-1" />
        <PlayerHand />
      </main>

      {/* desktop right rail: chat on top, match log below */}
      <aside className="fixed bottom-0 right-0 top-14 z-20 hidden w-[var(--rail-w)] flex-col border-l border-line bg-surface xl:flex">
        <div className="relative min-h-0 flex-1">
          <ChatPanel />
          <RailResizeHandle />
        </div>
        <div className="h-[38%] min-h-0 shrink-0 border-t border-line">
          <MatchLogPanel />
        </div>
      </aside>

      <MatchLog />
      {/* mobile chat sheet */}
      <AnimatePresence>
        {showChat && (
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            className="fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border-t border-line bg-surface shadow-2xl xl:hidden"
            style={{ height: chatSize.height }}
          >
            <SheetResizeHandle />
            <div className="h-[calc(100%-24px)]">
              <ChatPanel />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <KickVotePrompt />
      <GameOverScreen />
      <CollectionGrid />
      <RulesModal />

      {room?.hostLeft && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4"
          role="alertdialog"
          aria-label="Host left"
        >
          <div className="w-full max-w-[400px] rounded-3xl border border-line bg-surface p-6 text-center">
            <h2 className="font-display text-2xl font-extrabold text-ink">
              Host left — game over
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              The host left the room, so the game has ended. Start a fresh
              game against the bots.
            </p>
            <button
              onClick={toSetup}
              className="mt-5 h-12 w-full rounded-xl bg-accent text-sm font-bold text-ink transition hover:bg-[#6A4DF0]"
            >
              Restart vs bots
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
