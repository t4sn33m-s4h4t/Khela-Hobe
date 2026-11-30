import { create } from 'zustand';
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
  type Difficulty,
  type GameState,
} from './engine';
import { loadSettings, saveSettings, loadStats, saveStats, type Settings, type Stats } from '../lib/storage';
import { sfx } from './sound';

export interface UiState {
  selectedCardId: string | null;
  showCollection: boolean;
  showRules: boolean;
  detailCardId: string | null;
  showLog: boolean;
}

interface GameStore {
  game: GameState | null;
  settings: Settings;
  stats: Stats;
  ui: UiState;
  /** card ids the human played this match (for the favourite-card stat) */
  humanPlayed: string[];
  startGame: (playerCount: number, difficulty: Difficulty) => void;
  finishDealing: () => void;
  playCard: (cardId: string) => void;
  playCardAs: (playerId: number, cardId: string) => void;
  beginDuels: () => void;
  castVote: (cardId: string) => void;
  castVoteAs: (voterId: number, cardId: string) => void;
  crowdDraw: () => void;
  advanceDuel: () => void;
  nextRound: () => void;
  beginFinalDuel: () => void;
  rematch: () => void;
  toSetup: () => void;
  setSettings: (patch: Partial<Settings>) => void;
  setUi: (patch: Partial<UiState>) => void;
  selectCard: (id: string | null) => void;
}

const rng = () => Math.random();

function recordGameOver(get: () => GameStore, set: (p: Partial<GameStore>) => void) {
  const { game, stats, humanPlayed } = get();
  if (!game || game.phase !== 'gameOver' || game.championId === null) return;
  const humanWon = game.championId === 0;
  const roundsWon = game.players[0]?.roundWins ?? 0;
  const fav = humanPlayed.length
    ? humanPlayed.sort(
        (a, b) =>
          humanPlayed.filter((x) => x === b).length - humanPlayed.filter((x) => x === a).length,
      )[0]
    : stats.favouriteCardId;
  const nextStats: Stats = {
    gamesPlayed: stats.gamesPlayed + 1,
    wins: stats.wins + (humanWon ? 1 : 0),
    roundsWon: stats.roundsWon + roundsWon,
    favouriteCardId: fav,
    lastPlayed: new Date().toISOString(),
  };
  saveStats(nextStats);
  set({ stats: nextStats });
}

export const useGameStore = create<GameStore>()((set, get) => ({
  game: null,
  settings: loadSettings(),
  stats: loadStats(),
  ui: {
    selectedCardId: null,
    showCollection: false,
    showRules: false,
    detailCardId: null,
    showLog: false,
  },
  humanPlayed: [],

  startGame: (playerCount, difficulty) => {
    const gameId = Date.now();
    const game = createGame(playerCount, difficulty, rng, gameId);
    set({
      game,
      humanPlayed: [],
      ui: { ...get().ui, selectedCardId: null, showCollection: false, showRules: false },
    });
    sfx.init();
  },

  finishDealing: () => {
    const { game } = get();
    if (!game) return;
    set({ game: finishDealing(game) });
  },

  playCard: (cardId) => {
    const { game } = get();
    if (!game || game.currentTurn !== 0) return;
    get().playCardAs(0, cardId);
  },

  playCardAs: (playerId, cardId) => {
    const { game, settings } = get();
    if (!game) return;
    const next = playCard(game, playerId, cardId);
    if (next === game) return;
    if (settings.sound) sfx.play();
    set((s) => ({
      game: next,
      humanPlayed: playerId === 0 ? [...s.humanPlayed, cardId] : s.humanPlayed,
      ui: { ...s.ui, selectedCardId: null },
    }));
  },

  beginDuels: () => {
    const { game } = get();
    if (!game) return;
    set({ game: beginDuels(game) });
  },

  castVote: (cardId) => {
    const { game } = get();
    if (!game || !game.currentDuel) return;
    get().castVoteAs(0, cardId);
  },

  castVoteAs: (voterId, cardId) => {
    const { game, settings } = get();
    if (!game) return;
    const next = castVote(game, voterId, cardId);
    if (next === game) return;
    if (settings.sound) sfx.vote();
    set({ game: next });
    if (next.phase === 'duelResult' && settings.sound) sfx.win();
  },

  crowdDraw: () => {
    const { game, settings } = get();
    if (!game) return;
    const next = crowdDraw(game, rng);
    if (next === game) return;
    if (settings.sound) sfx.vote();
    set({ game: next });
  },

  advanceDuel: () => {
    const { game, settings } = get();
    if (!game) return;
    const next = advanceDuel(game);
    if (next === game) return;
    if (next.phase === 'roundEnd' && settings.sound) sfx.round();
    set({ game: next });
    recordGameOver(get, set);
  },

  nextRound: () => {
    const { game } = get();
    if (!game) return;
    const next = nextRound(game);
    if (next === game) return;
    set({ game: next });
    recordGameOver(get, set);
  },

  beginFinalDuel: () => {
    const { game } = get();
    if (!game) return;
    set({ game: beginFinalDuel(game, rng) });
  },

  rematch: () => {
    const { game, settings } = get();
    if (!game) return;
    get().startGame(game.playerCount, game.difficulty);
    void settings;
  },

  toSetup: () => {
    set({ game: null, humanPlayed: [] });
  },

  setSettings: (patch) => {
    const settings = { ...get().settings, ...patch };
    saveSettings(settings);
    set({ settings });
  },

  setUi: (patch) => set((s) => ({ ui: { ...s.ui, ...patch } })),

  selectCard: (id) => set((s) => ({ ui: { ...s.ui, selectedCardId: id } })),
}));

/* ------------------------------------------------------------------ */
/* bot helpers (used by the scheduler in page.tsx)                     */
/* ------------------------------------------------------------------ */

export function botPlayCard(game: GameState): string | null {
  const p = game.players[game.currentTurn ?? -1];
  if (!p || p.isHuman || p.hand.length === 0) return null;
  return botChooseCard(p.hand, game.round, rng);
}

export function botVote(game: GameState, voterId: number): string | null {
  const duel = game.currentDuel;
  if (!duel || duel.winnerCardId || duel.crowd) return null;
  return botChooseVote(duel, game.difficulty, game, rng);
}
