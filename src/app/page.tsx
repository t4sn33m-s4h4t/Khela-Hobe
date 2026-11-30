'use client';

import { useEffect } from 'react';
import { useGameStore, botPlayCard, botVote } from '../game/store';
import { TopBar } from '../components/TopBar';
import { OpponentsStrip } from '../components/OpponentsStrip';
import { Arena } from '../components/Arena';
import { PlayerHand } from '../components/PlayerHand';
import { MatchLog } from '../components/MatchLog';
import { SetupScreen } from '../components/SetupScreen';
import { GameOverScreen } from '../components/GameOverScreen';
import { CollectionGrid } from '../components/CollectionGrid';
import { RulesModal } from '../components/RulesModal';

/**
 * The single bot-scheduler effect. It watches the game state and schedules
 * exactly one timeout for the next bot action (bot play, bot vote, crowd
 * draw, duel advance, next round). Every callback re-checks the generation
 * token (gameId), so a timeout from a previous game can never act on a new
 * one, and the cleanup clears the pending timeout on every state change.
 */
function useBotScheduler() {
  const game = useGameStore((s) => s.game);

  useEffect(() => {
    if (!game) return;
    const gameId = game.gameId;
    const alive = () => useGameStore.getState().game?.gameId === gameId;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = (ms: number, fn: () => void) => {
      timer = setTimeout(() => {
        if (alive()) fn();
      }, ms);
    };

    if (game.phase === 'dealing') {
      schedule(1100, () => useGameStore.getState().finishDealing());
    } else if (game.phase === 'play' && game.currentTurn !== null) {
      const p = game.players[game.currentTurn];
      if (p && !p.isHuman) {
        schedule(700 + Math.random() * 500, () => {
          const g = useGameStore.getState().game;
          if (!g || g.phase !== 'play' || g.currentTurn !== p.id) return;
          const cardId = botPlayCard(g);
          if (cardId) useGameStore.getState().playCardAs(p.id, cardId);
        });
      }
    } else if (game.phase === 'arena') {
      schedule(1000, () => useGameStore.getState().beginDuels());
    } else if ((game.phase === 'duel' || game.phase === 'finalDuel') && game.currentDuel) {
      const duel = game.currentDuel;
      if (duel.crowd && !duel.winnerCardId) {
        schedule(900, () => useGameStore.getState().crowdDraw());
      } else if (!duel.winnerCardId) {
        const pending = duel.panel.filter(
          (id) => !duel.votes.some((v) => v.voterId === id && !v.speaker),
        );
        const botPending = pending.filter((id) => !game.players[id].isHuman);
        if (botPending.length > 0) {
          const voterId = botPending[0];
          schedule(400 + Math.random() * 500, () => {
            const g = useGameStore.getState().game;
            if (!g || !g.currentDuel || g.currentDuel.winnerCardId) return;
            const pick = botVote(g, voterId);
            if (pick) useGameStore.getState().castVoteAs(voterId, pick);
          });
        }
      }
    } else if (game.phase === 'duelResult') {
      schedule(1500, () => useGameStore.getState().advanceDuel());
    } else if (game.phase === 'roundEnd') {
      schedule(1900, () => useGameStore.getState().nextRound());
    } else if (game.phase === 'finalDuel' && !game.currentDuel) {
      schedule(900, () => useGameStore.getState().beginFinalDuel());
    }

    return () => clearTimeout(timer);
  }, [game]);
}

export default function Home() {
  const game = useGameStore((s) => s.game);
  const theme = useGameStore((s) => s.settings.theme);
  useBotScheduler();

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
    <div data-theme={theme} className="flex min-h-dvh flex-col bg-bg font-sans text-ink">
      <TopBar />
      <OpponentsStrip />
      <main className="flex flex-1 flex-col xl:mr-[300px]">
        <Arena />
        <div className="flex-1" />
        <PlayerHand />
      </main>
      <MatchLog />
      <GameOverScreen />
      <CollectionGrid />
      <RulesModal />
    </div>
  );
}
