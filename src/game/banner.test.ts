import { describe, it, expect } from 'vitest';
import { getInstruction } from './banner';
import {
  createGame,
  finishDealing,
  playCard,
  castVote,
  advanceDuel,
  type GameState,
} from './engine';

/** Build a game in the duel phase, owners 0 and 1, panel [2,3,4]. */
function duelGame(): GameState {
  const rng = () => 0.5;
  let g = createGame(5, 'normal', rng, 1);
  g = finishDealing(g);
  g = {
    ...g,
    phase: 'duel',
    playedThisRound: [
      { cardId: 'mujib', ownerId: 0, playedOrder: 0 },
      { cardId: 'zia', ownerId: 1, playedOrder: 1 },
    ],
    duelQueue: [],
    currentDuel: {
      a: { cardId: 'mujib', ownerId: 0, playedOrder: 0 },
      b: { cardId: 'zia', ownerId: 1, playedOrder: 1 },
      votes: [],
      panel: [2, 3, 4],
      speakerId: null,
      crowd: false,
      reveals: [],
      winnerCardId: null,
    },
  };
  return g;
}

describe('instruction banner text per phase', () => {
  it('setup says to choose players and start', () => {
    expect(getInstruction(null, 0)).toBe(
      'Choose your players and press Start the game',
    );
  });

  it('dealing says cards are being dealt', () => {
    const g = createGame(5, 'normal', () => 0.5, 1);
    expect(getInstruction(g, 0)).toBe('Dealing cards…');
  });

  it('play turn tells the viewer to play, others to wait', () => {
    let g = finishDealing(createGame(5, 'normal', () => 0.5, 1));
    expect(getInstruction(g, 0)).toBe('Your turn — tap a card to play it');
    expect(getInstruction(g, 2)).toBe('Waiting for You to play…');
    g = playCard(g, 0, g.players[0].hand[0]);
    expect(getInstruction(g, 0)).toBe('Waiting for Rafi to play…');
  });

  it('arena says voting starts next', () => {
    let g = finishDealing(createGame(2, 'normal', () => 0.5, 1));
    g = playCard(g, 0, g.players[0].hand[0]);
    g = playCard(g, 1, g.players[1].hand[0]);
    expect(g.phase).toBe('arena');
    expect(getInstruction(g, 0)).toBe('All cards are in — voting starts next');
  });

  it('duel tells a panel voter to tap a card', () => {
    const g = duelGame();
    expect(getInstruction(g, 2)).toBe(
      'Vote — tap the card you think is most powerful',
    );
  });

  it('duel tells a card owner to sit out, and a voter who voted to wait', () => {
    const g = duelGame();
    expect(getInstruction(g, 0)).toBe('You own a duelling card — sit this vote out');
    const voted = castVote(g, 2, 'mujib');
    expect(getInstruction(voted, 2)).toBe(
      'Your vote is in — waiting for the other voters…',
    );
  });

  it('duel result names the winning card', () => {
    let g = duelGame();
    g = castVote(g, 2, 'mujib');
    g = castVote(g, 3, 'mujib');
    g = castVote(g, 4, 'zia');
    expect(g.phase).toBe('duelResult');
    expect(getInstruction(g, 0)).toBe('Sheikh Mujibur Rahman wins the duel!');
  });

  it('round end names the round winner', () => {
    let g = duelGame();
    g = castVote(g, 2, 'mujib');
    g = castVote(g, 3, 'mujib');
    g = castVote(g, 4, 'zia');
    // advance past the duel result into round end
    g = advanceDuel(g);
    expect(g.phase).toBe('roundEnd');
    expect(getInstruction(g, 0)).toBe('Round over — You takes the round');
  });

  it('game over names the champion', () => {
    let g = finishDealing(createGame(2, 'normal', () => 0.5, 1));
    g = { ...g, phase: 'gameOver', championId: 1 };
    expect(getInstruction(g, 0)).toBe('Game over — Rafi is the champion!');
  });

  it('team mode names the team in the turn banner', () => {
    const g = finishDealing(
      createGame(2, 'normal', () => 0.5, 1, { teamPicks: ['bnp', 'bal'] }),
    );
    expect(g.teamMode).toBe(true);
    expect(getInstruction(g, 0)).toBe('Team BNP, your turn — tap a card to play it');
  });

  it('never mentions a face-off', () => {
    const phases: GameState[] = [duelGame()];
    for (const g of phases) {
      expect(getInstruction(g, 0).toLowerCase()).not.toContain('face-off');
    }
  });
});
