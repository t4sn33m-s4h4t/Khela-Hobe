/**
 * Khela Hobe TCG — persistence.
 *
 * One versioned localStorage key: `khela-hobe:tcg:v1`. The shape mirrors
 * the future server tables (users, card_instances, decks, battles,
 * transactions, missions, ratings) so a backend can sync it later.
 * Corrupt data never crashes the game — it falls back to a fresh state.
 */

import { starterDeckCardIds, starterPack } from './packs';
import { uid, type TcgState } from './types';
import { ECONOMY } from './config';

export const TCG_STORAGE_KEY = 'khela-hobe:tcg:v1';

export function freshState(): TcgState {
  const now = new Date().toISOString();
  return {
    version: 1,
    user: {
      userId: uid('user'),
      displayName: 'You',
      coins: ECONOMY.startingCoins,
      createdAt: now,
      lastLoginDate: null,
      loginStreak: 0,
      dailyCoinLedger: {},
    },
    card_instances: [],
    decks: [],
    activeDeckId: null,
    battles: [],
    transactions: [],
    missions: [],
    ratings: { rating: 1000, wins: 0, losses: 0 },
    starterGranted: false,
    starterPackOpened: false,
    configOverrides: {},
  };
}

/** Grant the starter pack + starter deck exactly once. */
export function grantStarter(state: TcgState, rng: () => number): TcgState {
  if (state.starterGranted) return state;
  const packCards = starterPack(rng);
  const deckCardIds = starterDeckCardIds(rng);
  const now = new Date().toISOString();
  // The starter deck reuses the starter pack's copies where possible and
  // grants the rest as fresh Standard copies.
  const instances = [...packCards];
  const deckInstances: string[] = [];
  for (const cardId of deckCardIds) {
    const existing = instances.find((c) => c.cardId === cardId && !deckInstances.includes(c.instanceId));
    if (existing) {
      deckInstances.push(existing.instanceId);
    } else {
      const inst = {
        instanceId: uid('card'),
        cardId,
        rarity: 'Common' as const,
        edition: 'Standard' as const,
        acquiredAt: now,
        history: ['Starter deck'],
      };
      instances.push(inst);
      deckInstances.push(inst.instanceId);
    }
  }
  const deck = {
    deckId: uid('deck'),
    name: 'Starter Deck',
    cards: deckInstances,
    createdAt: now,
    updatedAt: now,
  };
  return {
    ...state,
    card_instances: instances,
    decks: [deck],
    activeDeckId: deck.deckId,
    starterGranted: true,
    transactions: [
      {
        txId: uid('tx'),
        kind: 'starter' as const,
        amount: 0,
        note: 'Starter pack + Starter Deck granted',
        at: now,
      },
      ...state.transactions,
    ],
  };
}

export function loadTcgState(): TcgState {
  try {
    if (typeof window === 'undefined') return freshState();
    const raw = window.localStorage.getItem(TCG_STORAGE_KEY);
    if (!raw) return freshState();
    const parsed = JSON.parse(raw) as Partial<TcgState>;
    if (parsed.version !== 1) return freshState();
    return { ...freshState(), ...parsed };
  } catch {
    return freshState();
  }
}

export function saveTcgState(state: TcgState): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(TCG_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage full or unavailable — the game still works in-memory.
  }
}

/** Serialize / parse helpers used by the persistence round-trip test. */
export function serializeState(state: TcgState): string {
  return JSON.stringify(state);
}

export function parseState(raw: string): TcgState {
  const parsed = JSON.parse(raw) as Partial<TcgState>;
  if (parsed.version !== 1) throw new Error('Unsupported TCG save version');
  return { ...freshState(), ...parsed };
}
