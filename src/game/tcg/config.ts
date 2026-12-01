/**
 * Khela Hobe TCG — single config file.
 *
 * Every tunable number for packs, economy, decks and battles lives here.
 * The dev panel (/tcg/dev) can override these values at runtime; overrides
 * are stored in localStorage and merged over these defaults.
 */

import type { Edition, Rarity } from './types';

export type PackType = 'basic' | 'premium' | 'legendary' | 'event';

export interface PackDef {
  id: PackType;
  name: string;
  description: string;
  cardsPerPack: number;
  price: number; // coins (0 = free starter)
  /** rarity weights (must sum to 1) */
  rates: Record<Rarity, number>;
  /** guaranteed minimum rarity for at least one card in the pack */
  guarantee: Rarity | null;
  accent: string;
}

export const PACKS: Record<PackType, PackDef> = {
  basic: {
    id: 'basic',
    name: 'Basic Pack',
    description: 'The everyday pack. Mostly Commons, with a real shot at Rare and Epic.',
    cardsPerPack: 5,
    price: 100,
    rates: { Common: 0.6, Rare: 0.25, Epic: 0.1, Legendary: 0.04, Mythic: 0.01 },
    guarantee: null,
    accent: '#9AA3C0',
  },
  premium: {
    id: 'premium',
    name: 'Premium Pack',
    description: 'At least one Rare or better in every pack.',
    cardsPerPack: 5,
    price: 250,
    rates: { Common: 0.4, Rare: 0.35, Epic: 0.17, Legendary: 0.07, Mythic: 0.01 },
    guarantee: 'Rare',
    accent: '#38BDF8',
  },
  legendary: {
    id: 'legendary',
    name: 'Legendary Pack',
    description: 'At least one Epic or better in every pack. The big one.',
    cardsPerPack: 5,
    price: 600,
    rates: { Common: 0.2, Rare: 0.35, Epic: 0.3, Legendary: 0.12, Mythic: 0.03 },
    guarantee: 'Epic',
    accent: '#FFB020',
  },
  event: {
    id: 'event',
    name: 'Special Event Pack',
    description: 'Limited-time event pack with boosted Epic+ rates.',
    cardsPerPack: 5,
    price: 400,
    rates: { Common: 0.3, Rare: 0.3, Epic: 0.25, Legendary: 0.12, Mythic: 0.03 },
    guarantee: 'Rare',
    accent: '#F2555A',
  },
};

/** Edition roll weights — cosmetic only, identical stats. Must sum to 1. */
export const EDITION_RATES: Record<Edition, number> = {
  Standard: 0.7,
  'Alternate Art': 0.15,
  'Full Art': 0.08,
  Holographic: 0.05,
  'Secret Art': 0.015,
  'Limited Edition': 0.005,
};

export const ECONOMY = {
  startingCoins: 0,
  /** free starter pack type granted to every new player */
  starterPack: 'basic' as PackType,
  dailyLoginCoins: 100,
  battleWinCoins: 50,
  battleLossCoins: 15,
  /** max coins earnable per day from repeatable battle rewards (anti-farm) */
  dailyBattleCoinCap: 300,
  /** max coins earnable per day from repeatable mission rewards */
  dailyMissionCoinCap: 200,
  missionRewards: { winBattle: 40, openPack: 30, winTwoBattles: 80 } as Record<string, number>,
  weeklyChallengeCoins: 300,
  /** duplicate card dust: coins back when a pack gives a 4th+ copy of a card */
  duplicateRefund: 10,
};

export const DECK_RULES = {
  deckSize: 20,
  maxCopiesPerCard: 3,
  startingHand: 5,
  drawPerTurn: 1,
};

export const BATTLE_RULES = {
  normalTeamSize: 3,
  startingEnergy: 3,
  energyPerTurn: 2,
  maxEnergy: 10,
  switchCost: 2,
  /** a single hit can never deal more than this share of the target's max HP */
  maxDamageShare: 0.35,
  /** base damage added to every attack before modifiers */
  baseDamage: 8,
  /** defence soaks this share of incoming attack */
  defenceFactor: 0.7,
  /** rally / transform attack boosts never stack past this total */
  maxAttackBoostPct: 50,
  /** bot difficulty: noise added to the bot's move scoring */
  botNoise: 2,
};

export interface EquipmentDef {
  kind: 'heal' | 'attack' | 'defence' | 'energy';
  label: string;
  power: number;
  /** roll weight — powerful effects are rarer */
  weight: number;
}

/** Equipment opportunities: each player rolls independently every round. */
export const EQUIPMENT_TABLE: EquipmentDef[] = [
  { kind: 'heal', label: 'First-Aid Kit — heal 12 HP', power: 12, weight: 30 },
  { kind: 'heal', label: 'Rally Snack — heal 25 HP', power: 25, weight: 12 },
  { kind: 'attack', label: 'Megaphone — +15% attack this round', power: 15, weight: 28 },
  { kind: 'attack', label: 'Campaign Banner — +30% attack this round', power: 30, weight: 10 },
  { kind: 'defence', label: 'Security Detail — block 10 damage', power: 10, weight: 26 },
  { kind: 'defence', label: 'Press Shield — block 20 damage', power: 20, weight: 9 },
  { kind: 'energy', label: 'Strong Tea — +2 energy', power: 2, weight: 24 },
  { kind: 'energy', label: 'Full Rally — +4 energy', power: 4, weight: 8 },
];

export interface MissionDef {
  id: string;
  label: string;
  target: number;
  period: 'daily' | 'weekly';
  reward: number;
}

export const MISSIONS: MissionDef[] = [
  { id: 'winBattle', label: 'Win 1 battle', target: 1, period: 'daily', reward: 40 },
  { id: 'openPack', label: 'Open 1 pack', target: 1, period: 'daily', reward: 30 },
  { id: 'winTwoBattles', label: 'Win 2 battles', target: 2, period: 'daily', reward: 80 },
  { id: 'weeklyWins', label: 'Win 5 battles this week', target: 5, period: 'weekly', reward: 300 },
];

export const RANKED_START_RATING = 1000;
/** Rating change per ranked battle vs a bot. */
export const RANKED_K = 24;

/** Merge dev-panel overrides (stored in the TCG save) over a pack definition. */
export function effectivePackDef(pack: PackType, overrides: Record<string, unknown>): PackDef {
  const base = PACKS[pack];
  const o = overrides[`pack:${pack}`] as Partial<PackDef> | undefined;
  if (!o) return base;
  return { ...base, ...o, rates: { ...base.rates, ...(o.rates ?? {}) } };
}

/** Merge dev-panel overrides over the economy config. */
export function effectiveEconomy(overrides: Record<string, unknown>): typeof ECONOMY {
  const o = overrides.economy as Partial<typeof ECONOMY> | undefined;
  return o ? { ...ECONOMY, ...o } : ECONOMY;
}
