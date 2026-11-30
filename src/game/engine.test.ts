import { describe, it, expect } from 'vitest';
import {
  createGame,
  finishDealing,
  playCard,
  beginDuels,
  castVote,
  crowdDraw,
  advanceDuel,
  nextRound,
  beginFinalDuel,
  botChooseCard,
  botChooseVote,
  computePanel,
  expectedBallots,
  ROUNDS_PER_GAME,
  CARDS_PER_HAND,
  type GameState,
  type Rng,
} from './engine';
import { ALL_CARD_IDS, getCard } from './cards';

/** Deterministic RNG for tests (mulberry32). */
function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function startGame(playerCount: number, seed = 1): GameState {
  const rng = seededRng(seed);
  let g = createGame(playerCount, 'normal', rng, 1);
  g = finishDealing(g);
  return g;
}

/** Drive one full game with bots only; returns the finished state. */
function simulateGame(playerCount: number, seed: number): GameState {
  const rng = seededRng(seed);
  let g = createGame(playerCount, 'normal', rng, 1);
  g = finishDealing(g);
  let guard = 0;
  while (g.phase !== 'gameOver') {
    if (++guard > 5000) throw new Error(`Game did not finish (phase ${g.phase})`);
    if (g.phase === 'play' && g.currentTurn !== null) {
      const p = g.players[g.currentTurn];
      g = playCard(g, p.id, botChooseCard(p.hand, g.round, rng));
    } else if (g.phase === 'arena') {
      g = beginDuels(g);
    } else if ((g.phase === 'duel' || g.phase === 'finalDuel') && g.currentDuel) {
      const duel = g.currentDuel;
      if (duel.crowd) {
        g = crowdDraw(g, rng);
      } else {
        for (const voterId of duel.panel) {
          const cur = g.currentDuel;
          if (!cur || cur.winnerCardId) break;
          const pick = botChooseVote(cur, 'normal', g, rng);
          g = castVote(g, voterId, pick);
        }
      }
    } else if (g.phase === 'duelResult') {
      g = advanceDuel(g);
    } else if (g.phase === 'roundEnd') {
      g = nextRound(g);
    } else if (g.phase === 'finalDuel' && !g.currentDuel) {
      g = beginFinalDuel(g, rng);
    } else {
      throw new Error(`Stuck in phase ${g.phase}`);
    }
  }
  return g;
}

describe('deck and dealing', () => {
  it('has exactly 60 unique cards', () => {
    expect(ALL_CARD_IDS.length).toBe(60);
    expect(new Set(ALL_CARD_IDS).size).toBe(60);
  });

  it.each([2, 3, 4, 5, 6, 7, 8, 9, 10])(
    'deals 6 unique cards to each of %i players',
    (n) => {
      const g = startGame(n, n * 7);
      expect(g.players.length).toBe(n);
      const all = g.players.flatMap((p) => p.hand);
      expect(all.length).toBe(n * CARDS_PER_HAND);
      expect(new Set(all).size).toBe(all.length);
      expect(g.deck.length).toBe(60 - n * CARDS_PER_HAND);
      expect(g.players.every((p) => p.hand.length === CARDS_PER_HAND)).toBe(true);
    },
  );
});

describe('the no-tie voting system', () => {
  it('every duel has an odd ballot count for player counts 3–10', () => {
    for (let n = 3; n <= 10; n++) {
      const g = startGame(n, n);
      // Test every possible owner pair.
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const { panel, speakerId, crowd } = computePanel(g, {
            a: { cardId: 'mujib', ownerId: i, playedOrder: 0 },
            b: { cardId: 'zia', ownerId: j, playedOrder: 1 },
          });
          expect(crowd).toBe(false);
          const total = panel.length + (speakerId !== null ? 1 : 0);
          expect(total % 2).toBe(1);
          // The panel is every non-owner, exactly once.
          expect(panel.length).toBe(n - 2);
          expect(new Set(panel).size).toBe(panel.length);
          // The Speaker is never an owner.
          if (speakerId !== null) {
            expect([i, j]).not.toContain(speakerId);
            expect(panel).toContain(speakerId);
          }
        }
      }
    }
  });

  it('2-player games use the crowd, never a ballot panel', () => {
    const g = startGame(2, 3);
    const { panel, speakerId, crowd } = computePanel(g, {
      a: { cardId: 'mujib', ownerId: 0, playedOrder: 0 },
      b: { cardId: 'zia', ownerId: 1, playedOrder: 1 },
    });
    expect(crowd).toBe(true);
    expect(panel).toEqual([]);
    expect(speakerId).toBeNull();
  });

  it('no 3-voter duel can tie, for every possible vote combination', () => {
    const rng = seededRng(42);
    const base = startGame(5, 42);
    // Force a 3-voter duel: owners 0 and 1, panel [2,3,4].
    const duelState: GameState = {
      ...base,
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
    // All 2^3 vote combinations.
    for (let mask = 0; mask < 8; mask++) {
      let g = duelState;
      for (let v = 0; v < 3; v++) {
        const pick = (mask >> v) & 1 ? 'zia' : 'mujib';
        g = castVote(g, 2 + v, pick);
      }
      expect(g.phase).toBe('duelResult');
      expect(g.currentDuel?.winnerCardId).toMatch(/^(mujib|zia)$/);
    }
    void rng;
  });

  it('the Speaker casting ballot is recorded as its own ballot', () => {
    const base = startGame(4, 9); // 4 players → panel of 2 (even) → Speaker added
    const duelState: GameState = {
      ...base,
      phase: 'duel',
      duelQueue: [],
      currentDuel: {
        a: { cardId: 'mujib', ownerId: 0, playedOrder: 0 },
        b: { cardId: 'zia', ownerId: 1, playedOrder: 1 },
        votes: [],
        panel: [2, 3],
        speakerId: 2,
        crowd: false,
        reveals: [],
        winnerCardId: null,
      },
    };
    let g = castVote(duelState, 2, 'mujib');
    // Speaker's vote appears twice: normal + gold casting ballot.
    expect(g.currentDuel?.votes.length).toBe(2);
    expect(g.currentDuel?.votes.filter((v) => v.speaker).length).toBe(1);
    expect(expectedBallots(g.currentDuel!)).toBe(3);
    g = castVote(g, 3, 'zia');
    expect(g.phase).toBe('duelResult');
    expect(g.currentDuel?.winnerCardId).toBe('mujib'); // 2–1
  });
});

describe('crowd draw (2-player)', () => {
  it('always terminates and picks a duelling card', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const rng = seededRng(seed);
      let g = startGame(2, seed);
      // Play one card each to reach a duel.
      g = playCard(g, 0, g.players[0].hand[0]);
      g = playCard(g, 1, g.players[1].hand[0]);
      g = beginDuels(g);
      expect(g.currentDuel?.crowd).toBe(true);
      g = crowdDraw(g, rng);
      expect(g.phase).toBe('duelResult');
      expect([g.currentDuel?.a.cardId, g.currentDuel?.b.cardId]).toContain(
        g.currentDuel?.winnerCardId,
      );
    }
  });

  it('terminates even when the deck is empty (reshuffle + fallback)', () => {
    const rng = seededRng(7);
    let g = startGame(2, 7);
    g = playCard(g, 0, g.players[0].hand[0]);
    g = playCard(g, 1, g.players[1].hand[0]);
    g = beginDuels(g);
    // Drain the deck and discard completely.
    g = { ...g, deck: [], discard: [] };
    g = crowdDraw(g, rng);
    expect(g.phase).toBe('duelResult');
    // First-played card wins the fallback.
    expect(g.currentDuel?.winnerCardId).toBe(g.currentDuel?.a.cardId);
  });
});

describe('full games', () => {
  it.each([2, 3, 5, 10])(
    'a simulated %i-player game ends with exactly one champion',
    (n) => {
      for (let seed = 1; seed <= 5; seed++) {
        const g = simulateGame(n, seed * 13 + n);
        expect(g.phase).toBe('gameOver');
        expect(g.championId).not.toBeNull();
        const wins = g.players.map((p) => p.roundWins);
        expect(wins.reduce((a, b) => a + b, 0)).toBe(ROUNDS_PER_GAME);
        expect(g.players[g.championId!].roundWins).toBe(Math.max(...wins));
      }
    },
  );

  it('a full 5-player game plays 6 rounds', () => {
    const g = simulateGame(5, 99);
    expect(g.round).toBe(ROUNDS_PER_GAME);
    expect(g.log.length).toBeGreaterThan(50);
  });
});

describe('bot AI', () => {
  it('plays lowest fame early and highest fame late', () => {
    const rng = seededRng(5);
    const hand = ['mujib', 'tabith', 'yunus', 'adeeb']; // fame 3,1,3,1
    const early = botChooseCard(hand, 2, rng);
    expect(getCard(early).fame).toBe(1);
    const late = botChooseCard(hand, 6, rng);
    expect(getCard(late).fame).toBe(3);
  });

  it('bot votes only for a duelling card', () => {
    const g = startGame(5, 3);
    const duel = {
      a: { cardId: 'mujib', ownerId: 0, playedOrder: 0 },
      b: { cardId: 'zia', ownerId: 1, playedOrder: 1 },
      votes: [],
      panel: [2, 3, 4],
      speakerId: null,
      crowd: false,
      reveals: [],
      winnerCardId: null,
    };
    for (let i = 0; i < 50; i++) {
      const pick = botChooseVote(duel, 'normal', g, seededRng(i));
      expect(['mujib', 'zia']).toContain(pick);
    }
  });
});

describe('invalid actions are no-ops', () => {
  it('playing out of turn, a card not in hand, or in the wrong phase changes nothing', () => {
    const g = startGame(3, 1);
    const wrongTurn = playCard(g, 1, g.players[1].hand[0]);
    expect(wrongTurn).toBe(g);
    const wrongCard = playCard(g, 0, 'not-a-card');
    expect(wrongCard).toBe(g);
    const inSetup = playCard({ ...g, phase: 'setup' }, 0, g.players[0].hand[0]);
    expect(inSetup.phase).toBe('setup');
  });

  it('voting for your own card or twice is rejected', () => {
    const base = startGame(5, 11);
    const duelState = {
      ...base,
      phase: 'duel' as const,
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
    // Owner 0 is not in the panel.
    expect(castVote(duelState, 0, 'mujib')).toBe(duelState);
    const once = castVote(duelState, 2, 'mujib');
    expect(castVote(once, 2, 'zia')).toBe(once);
  });
});
