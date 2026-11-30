/**
 * Khela Hobe — the phase-driven instruction banner.
 *
 * Pure function: given the game state and the viewer's player id, it says
 * what to do right now. The banner component just renders this text, so the
 * wording is unit-tested here and can never drift from the actual phase.
 */

import { getCard } from './cards';
import { teamForPlayer } from './teams';
import type { GameState } from './engine';

export function getInstruction(game: GameState | null, viewerId: number): string {
  if (!game) return 'Choose your players and press Start the game';

  const team = game.teamMode ? teamForPlayer(game.teamByPlayer, viewerId) : null;
  const teamPrefix = team ? `Team ${team.short}, ` : '';

  switch (game.phase) {
    case 'setup':
      return 'Choose your players and press Start the game';
    case 'dealing':
      return 'Dealing cards…';
    case 'play': {
      if (game.currentTurn === viewerId) {
        return team
          ? `Team ${team.short}, your turn — tap a card to play it`
          : 'Your turn — tap a card to play it';
      }
      const name = game.players[game.currentTurn ?? -1]?.name ?? 'Someone';
      return `Waiting for ${name} to play…`;
    }
    case 'arena':
      return 'All cards are in — voting starts next';
    case 'duel':
    case 'finalDuel': {
      const duel = game.currentDuel;
      if (!duel) return 'Final duel — vote for the champion';
      if (duel.crowd) return 'No neutral voters — the crowd decides!';
      const voted = duel.votes.some((v) => v.voterId === viewerId && !v.speaker);
      if (voted) return 'Your vote is in — waiting for the other voters…';
      const owns = duel.a.ownerId === viewerId || duel.b.ownerId === viewerId;
      if (owns) return 'You own a duelling card — sit this vote out';
      if (duel.panel.includes(viewerId)) {
        return game.phase === 'finalDuel'
          ? 'Final duel — tap the card you think should be champion'
          : 'Vote — tap the card you think is most powerful';
      }
      return 'Voting is under way…';
    }
    case 'duelResult': {
      const duel = game.currentDuel;
      const winner = duel?.winnerCardId ? getCard(duel.winnerCardId).name : 'Nobody';
      return `${winner} wins the duel!`;
    }
    case 'roundEnd': {
      const winner = game.players[game.roundWinnerId ?? -1];
      return `Round over — ${winner?.name ?? 'someone'} takes the round`;
    }
    case 'gameOver': {
      const champion = game.players[game.championId ?? -1];
      return `Game over — ${champion?.name ?? 'someone'} is the champion!`;
    }
    default:
      return 'Khela Hobe!';
  }
}
